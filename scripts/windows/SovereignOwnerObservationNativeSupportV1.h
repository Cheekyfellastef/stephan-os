#pragma once
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <aclapi.h>
#include <sddl.h>
#include <bcrypt.h>
#include <winternl.h>
#include <algorithm>
#include <cstdint>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

// Shared Win32 mechanics only. Production entrypoints supply every fixed path,
// image and deadline; no command-line path/PID/command adapter exists.
namespace OwnerObserverNativeV1 {
struct Failure : std::runtime_error { explicit Failure(const char* code) : std::runtime_error(code) {} };
inline void Require(bool value,const char* code) { if(!value) throw Failure(code); }
struct Handle {
  HANDLE value=INVALID_HANDLE_VALUE;
  Handle()=default;
  explicit Handle(HANDLE v):value(v) {}
  Handle(const Handle&)=delete;
  Handle& operator=(const Handle&)=delete;
  Handle(Handle&& other) noexcept:value(other.value) { other.value=INVALID_HANDLE_VALUE; }
  Handle& operator=(Handle&& other) noexcept {
    if(this!=&other){Close();value=other.value;other.value=INVALID_HANDLE_VALUE;}return *this;
  }
  ~Handle(){Close();}
  void Close(){if(value!=INVALID_HANDLE_VALUE && value!=nullptr)CloseHandle(value);value=INVALID_HANDLE_VALUE;}
  bool Valid() const{return value!=INVALID_HANDLE_VALUE && value!=nullptr;}
};
struct LocalMemory {
  HLOCAL value=nullptr;
  ~LocalMemory(){if(value)LocalFree(value);}
};
inline bool Hex(const std::string& value,size_t length) {
  return value.size()==length && std::all_of(value.begin(),value.end(),[](char c){return (c>='0'&&c<='9')||(c>='a'&&c<='f');});
}
inline std::string Ascii(const std::wstring& value) {
  Require(value.size()<32768,"OWNER_NATIVE_TEXT_BOUND");std::string result;
  for(wchar_t c:value){Require(c>=0x20 && c<=0x7e,"OWNER_NATIVE_ASCII_REQUIRED");result.push_back(static_cast<char>(c));}return result;
}
inline std::wstring Wide(const std::string& value) {
  Require(value.size()<32768,"OWNER_NATIVE_TEXT_BOUND");std::wstring result;
  for(unsigned char c:value){Require(c>=0x20 && c<=0x7e,"OWNER_NATIVE_ASCII_REQUIRED");result.push_back(static_cast<wchar_t>(c));}return result;
}
inline std::wstring ModulePath() {
  wchar_t value[32768]{};DWORD length=GetModuleFileNameW(nullptr,value,32768);
  Require(length>0 && length<32768,"OWNER_NATIVE_IMAGE_PATH_UNPROVEN");return std::wstring(value,length);
}
inline std::wstring Parent(const std::wstring& path) {
  auto offset=path.find_last_of(L'\\');Require(offset!=std::wstring::npos,"OWNER_NATIVE_PARENT_UNPROVEN");
  return offset==2?path.substr(0,3):path.substr(0,offset);
}
inline bool SamePath(const std::wstring& left,const std::wstring& right) {
  return CompareStringOrdinal(left.c_str(),-1,right.c_str(),-1,TRUE)==CSTR_EQUAL;
}
inline void RequireSupportedOs() {
  using VersionFunction=LONG (WINAPI*)(PRTL_OSVERSIONINFOW);
  auto raw=GetProcAddress(GetModuleHandleW(L"ntdll.dll"),"RtlGetVersion");VersionFunction function=nullptr;
  static_assert(sizeof(function)==sizeof(raw),"Windows function-pointer ABI");std::memcpy(&function,&raw,sizeof(function));
  RTL_OSVERSIONINFOW version{};version.dwOSVersionInfoSize=sizeof(version);
  Require(function && function(&version)==0 && (version.dwMajorVersion>10
    || (version.dwMajorVersion==10 && version.dwBuildNumber>=14393)),"OWNER_NATIVE_OS_UNSUPPORTED");
}
inline std::wstring SidText(PSID sid) {
  Require(sid && IsValidSid(sid),"OWNER_NATIVE_SID_UNPROVEN");LPWSTR text=nullptr;
  Require(ConvertSidToStringSidW(sid,&text)!=FALSE,"OWNER_NATIVE_SID_UNPROVEN");
  LocalMemory memory;memory.value=text;return std::wstring(text);
}
inline bool TrustedSid(PSID sid,bool osAncestor) {
  auto value=SidText(sid);
  return value==L"S-1-5-18" || value==L"S-1-5-32-544"
    || (osAncestor && value==L"S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464");
}
enum class AclRole {ProtectedPackage,OsAncestor,TrustedDependency};
inline void CheckSecurityDescriptor(PSECURITY_DESCRIPTOR descriptor,AclRole role) {
  Require(role==AclRole::ProtectedPackage || role==AclRole::OsAncestor || role==AclRole::TrustedDependency,"OWNER_NATIVE_ACL_ROLE_UNPROVEN");
  const bool osAncestor=role==AclRole::OsAncestor,allowInstaller=role!=AclRole::ProtectedPackage;
  SECURITY_DESCRIPTOR_CONTROL control{};DWORD revision=0;PSID owner=nullptr;PACL dacl=nullptr;BOOL present=FALSE,defaulted=FALSE;
  Require(descriptor && IsValidSecurityDescriptor(descriptor) && GetSecurityDescriptorLength(descriptor)>=20
    && GetSecurityDescriptorLength(descriptor)<=65536 && GetSecurityDescriptorControl(descriptor,&control,&revision)
    && GetSecurityDescriptorOwner(descriptor,&owner,&defaulted) && owner && TrustedSid(owner,allowInstaller),"OWNER_NATIVE_PROTECTED_OWNER_REQUIRED");
  Require(GetSecurityDescriptorDacl(descriptor,&present,&dacl,&defaulted) && present && dacl && IsValidAcl(dacl),"OWNER_NATIVE_DACL_REQUIRED");
  if(role==AclRole::ProtectedPackage)Require((control&SE_DACL_PROTECTED)!=0,"OWNER_NATIVE_PROTECTED_DACL_REQUIRED");
  const DWORD mutation=osAncestor?0x500d0150u:0x500d0156u;
  for(DWORD index=0;index<dacl->AceCount;++index){
    void* raw=nullptr;Require(GetAce(dacl,index,&raw)!=FALSE,"OWNER_NATIVE_ACL_SHAPE_UNPROVEN");
    auto header=static_cast<ACE_HEADER*>(raw);
    Require(header->AceSize>=16 && (header->AceFlags&~0x1fu)==0 &&
      (header->AceType==ACCESS_ALLOWED_ACE_TYPE || header->AceType==ACCESS_DENIED_ACE_TYPE),"OWNER_NATIVE_ACL_TYPE_UNPROVEN");
    auto ace=static_cast<ACCESS_ALLOWED_ACE*>(raw);auto sid=reinterpret_cast<BYTE*>(&ace->SidStart);
    Require(sid[1]<=SID_MAX_SUB_AUTHORITIES && 8u+static_cast<unsigned>(sid[1])*4u<=header->AceSize-8u
      && IsValidSid(sid),"OWNER_NATIVE_ACL_SID_UNPROVEN");
    if(header->AceType==ACCESS_DENIED_ACE_TYPE)continue;
    if(role!=AclRole::ProtectedPackage && (header->AceFlags&INHERIT_ONLY_ACE)!=0)continue;
    Require((ace->Mask&mutation)==0 || TrustedSid(sid,allowInstaller),"OWNER_NATIVE_PROTECTED_WRITER_REQUIRED");
  }
}
inline void CheckAcl(HANDLE file,bool osAncestor=false) {
  PSID owner=nullptr;PACL dacl=nullptr;PSECURITY_DESCRIPTOR descriptor=nullptr;
  Require(GetSecurityInfo(file,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,
    &owner,nullptr,&dacl,nullptr,&descriptor)==ERROR_SUCCESS,"OWNER_NATIVE_ACL_READ_UNPROVEN");
  LocalMemory memory;memory.value=descriptor;
  CheckSecurityDescriptor(descriptor,osAncestor?AclRole::OsAncestor:AclRole::ProtectedPackage);
}
inline BY_HANDLE_FILE_INFORMATION Inspect(HANDLE handle,bool directory,DWORD maximum=32u*1024u*1024u) {
  BY_HANDLE_FILE_INFORMATION info{};
  Require(GetFileInformationByHandle(handle,&info)!=FALSE && (info.dwFileAttributes&FILE_ATTRIBUTE_REPARSE_POINT)==0
    && ((info.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY)!=0)==directory,"OWNER_NATIVE_FILE_TYPE_UNPROVEN");
  if(!directory)Require(info.nNumberOfLinks==1 && info.nFileSizeHigh==0 && info.nFileSizeLow<=maximum,
    "OWNER_NATIVE_FILE_BOUND_UNPROVEN");return info;
}
struct Pins {
  std::vector<Handle> files;
  HANDLE PinFile(const std::wstring& path,DWORD maximum,bool protectedFile) {
    Handle file(CreateFileW(path.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,
      FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
    Require(file.Valid(),"OWNER_NATIVE_FILE_PIN_UNPROVEN");Inspect(file.value,false,maximum);
    if(protectedFile)CheckAcl(file.value);HANDLE result=file.value;files.push_back(std::move(file));return result;
  }
  void PinDirectories(const std::wstring& file,bool protectedPath) {
    Require(file.size()>3 && file[1]==L':' && file[2]==L'\\' && file.find(L':',2)==std::wstring::npos
      && file.find(L"..") == std::wstring::npos && file.find(L'/')==std::wstring::npos,"OWNER_NATIVE_PATH_UNPROVEN");
    std::vector<std::wstring> parents;auto current=Parent(file);
    while(true){parents.push_back(current);if(current.size()==3)break;current=Parent(current);}
    for(auto it=parents.rbegin();it!=parents.rend();++it){
      Handle directory(CreateFileW(it->c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
      Require(directory.Valid(),"OWNER_NATIVE_ANCESTOR_PIN_UNPROVEN");Inspect(directory.value,true);
      if(protectedPath)CheckAcl(directory.value,*it==L"C:\\" || SamePath(*it,L"C:\\Program Files"));
      files.push_back(std::move(directory));
    }
  }
};
inline void PinExistingProtectedObserverAncestors(Pins& pins) {
  // Preflight fixed target ancestors before any installer effect.
  pins.PinDirectories(L"C:\\Program Files\\read-only-preflight-boundary",true);
  for(const auto* root:{L"C:\\Program Files\\Stephanos",L"C:\\Program Files\\Stephanos\\SovereignOwnerObserverV1"}){
    DWORD attributes=GetFileAttributesW(root),error=GetLastError();
    if(attributes!=INVALID_FILE_ATTRIBUTES)pins.PinDirectories(std::wstring(root)+L"\\read-only-preflight-boundary",true);
    else Require(error==ERROR_FILE_NOT_FOUND || error==ERROR_PATH_NOT_FOUND,"OWNER_NATIVE_EXISTING_ANCESTOR_UNKNOWN");
  }
}
inline std::vector<unsigned char> ReadPinned(HANDLE file,DWORD maximum) {
  auto info=Inspect(file,false,maximum);LARGE_INTEGER zero{};
  Require(SetFilePointerEx(file,zero,nullptr,FILE_BEGIN)!=FALSE,"OWNER_NATIVE_READ_POSITION_UNPROVEN");
  std::vector<unsigned char> bytes(info.nFileSizeLow);DWORD position=0;
  while(position<info.nFileSizeLow){DWORD count=0;
    Require(ReadFile(file,bytes.data()+position,info.nFileSizeLow-position,&count,nullptr) && count>0,
      "OWNER_NATIVE_READ_UNPROVEN");position+=count;}
  unsigned char extra=0;DWORD count=0;Require(ReadFile(file,&extra,1,&count,nullptr) && count==0,
    "OWNER_NATIVE_READ_CHANGED");auto after=Inspect(file,false,maximum);
  Require(info.dwVolumeSerialNumber==after.dwVolumeSerialNumber && info.nFileIndexHigh==after.nFileIndexHigh
    && info.nFileIndexLow==after.nFileIndexLow && info.nFileSizeLow==after.nFileSizeLow
    && CompareFileTime(&info.ftLastWriteTime,&after.ftLastWriteTime)==0,"OWNER_NATIVE_READ_CHANGED");return bytes;
}
inline std::string Sha256(const unsigned char* bytes,size_t length) {
  Require(length<=32u*1024u*1024u,"OWNER_NATIVE_HASH_BOUND");BCRYPT_ALG_HANDLE algorithm=nullptr;BCRYPT_HASH_HANDLE hash=nullptr;
  try {
    Require(BCryptOpenAlgorithmProvider(&algorithm,BCRYPT_SHA256_ALGORITHM,nullptr,0)>=0,"OWNER_NATIVE_HASH_UNPROVEN");
    DWORD size=0,returned=0;Require(BCryptGetProperty(algorithm,BCRYPT_OBJECT_LENGTH,reinterpret_cast<PUCHAR>(&size),sizeof(size),&returned,0)>=0
      && returned==sizeof(size) && size<=65536,"OWNER_NATIVE_HASH_UNPROVEN");std::vector<unsigned char> object(size);
    Require(BCryptCreateHash(algorithm,&hash,object.data(),size,nullptr,0,0)>=0,"OWNER_NATIVE_HASH_UNPROVEN");
    if(length)Require(BCryptHashData(hash,const_cast<PUCHAR>(bytes),static_cast<ULONG>(length),0)>=0,"OWNER_NATIVE_HASH_UNPROVEN");
    unsigned char digest[32]{};Require(BCryptFinishHash(hash,digest,sizeof(digest),0)>=0,"OWNER_NATIVE_HASH_UNPROVEN");
    BCryptDestroyHash(hash);hash=nullptr;BCryptCloseAlgorithmProvider(algorithm,0);algorithm=nullptr;
    static constexpr char digits[]="0123456789abcdef";std::string result;result.reserve(64);
    for(unsigned char value:digest){result.push_back(digits[value>>4]);result.push_back(digits[value&15]);}return result;
  }catch(...){if(hash)BCryptDestroyHash(hash);if(algorithm)BCryptCloseAlgorithmProvider(algorithm,0);throw;}
}
inline std::string Sha256(const std::vector<unsigned char>& bytes){return Sha256(bytes.data(),bytes.size());}
inline std::string PinHash(Pins& pins,const std::wstring& path,DWORD maximum,bool protectedFile) {
  pins.PinDirectories(path,protectedFile);return Sha256(ReadPinned(pins.PinFile(path,maximum,protectedFile),maximum));
}
inline std::string ReadText(Pins& pins,const std::wstring& path,DWORD maximum,bool protectedFile) {
  pins.PinDirectories(path,protectedFile);auto bytes=ReadPinned(pins.PinFile(path,maximum,protectedFile),maximum);
  Require(std::all_of(bytes.begin(),bytes.end(),[](unsigned char c){return c==10 || c==13 || (c>=32&&c<=126);}),
    "OWNER_NATIVE_TEXT_UNPROVEN");return std::string(bytes.begin(),bytes.end());
}
inline std::string TrimLine(std::string value) {
  while(!value.empty() && (value.back()=='\n'||value.back()=='\r'))value.pop_back();return value;
}
inline void CheckOperator(const std::wstring& expected) {
  Handle token;HANDLE raw=nullptr;Require(OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&raw)!=FALSE,"OWNER_NATIVE_TOKEN_UNPROVEN");token=Handle(raw);
  DWORD length=0;GetTokenInformation(token.value,TokenUser,nullptr,0,&length);
  Require(length>0 && length<=16384,"OWNER_NATIVE_TOKEN_BOUND");std::vector<unsigned char> user(length);
  Require(GetTokenInformation(token.value,TokenUser,user.data(),length,&length)!=FALSE
    && SidText(reinterpret_cast<TOKEN_USER*>(user.data())->User.Sid)==expected,"OWNER_NATIVE_OPERATOR_CHANGED");
  TOKEN_ELEVATION elevation{};Require(GetTokenInformation(token.value,TokenElevation,&elevation,sizeof(elevation),&length)
    && elevation.TokenIsElevated!=0,"OWNER_NATIVE_HIGH_TOKEN_REQUIRED");
  TOKEN_ELEVATION_TYPE kind{};Require(GetTokenInformation(token.value,TokenElevationType,&kind,sizeof(kind),&length)
    && kind==TokenElevationTypeFull,"OWNER_NATIVE_FULL_OPERATOR_TOKEN_REQUIRED");
  DWORD session=0;Require(ProcessIdToSessionId(GetCurrentProcessId(),&session) && session>0,"OWNER_NATIVE_INTERACTIVE_OPERATOR_REQUIRED");
  HANDLE threadToken=nullptr;
  if(OpenThreadToken(GetCurrentThread(),TOKEN_QUERY,TRUE,&threadToken)){CloseHandle(threadToken);throw Failure("OWNER_NATIVE_IMPERSONATION_REFUSED");}
  Require(GetLastError()==ERROR_NO_TOKEN,"OWNER_NATIVE_THREAD_TOKEN_UNPROVEN");
  BYTE administrators[SECURITY_MAX_SID_SIZE]{};DWORD sidSize=sizeof(administrators);BOOL administrator=FALSE;
  Require(CreateWellKnownSid(WinBuiltinAdministratorsSid,nullptr,administrators,&sidSize)
    && CheckTokenMembership(nullptr,administrators,&administrator) && administrator,"OWNER_NATIVE_ADMINISTRATOR_REQUIRED");
}
inline std::string Receipt(const std::wstring& head,const std::wstring& tree,const std::wstring& sid,
  const std::string& observer,const std::string& launcher,const std::string& manifest) {
  Require(Hex(Ascii(head),40)&&Hex(Ascii(tree),40)&&Hex(observer,64)&&Hex(launcher,64)&&Hex(manifest,64),"OWNER_NATIVE_PACKAGE_IDENTITY_UNPROVEN");
  PSID parsed=nullptr;Require(ConvertStringSidToSidW(sid.c_str(),&parsed)!=FALSE,"OWNER_NATIVE_PACKAGE_SID_UNPROVEN");
  LocalMemory memory;memory.value=parsed;Require(SidText(parsed)==sid,"OWNER_NATIVE_PACKAGE_SID_UNPROVEN");
  return "{\"SchemaVersion\":\"stephanos.owner-observer-installation.v1\",\"SourceHead\":\""+Ascii(head)
    +"\",\"SourceTree\":\""+Ascii(tree)+"\",\"OperatorSid\":\""+Ascii(sid)+"\",\"HelperSha256\":\""+observer
    +"\",\"LauncherSha256\":\""+launcher+"\",\"ManifestSha256\":\""+manifest+"\"}";
}
inline bool JobEmpty(HANDLE job) {
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION info{};DWORD returned=0;
  Require(QueryInformationJobObject(job,JobObjectBasicAccountingInformation,&info,sizeof(info),&returned)
    && returned==sizeof(info),"OWNER_NATIVE_JOB_ACCOUNTING_UNPROVEN");return info.ActiveProcesses==0;
}
// This watchdog can terminate only SELF. The installer has no compiler or
// child process; a stuck COM call must not outlive its approval parent pins.
inline DWORD WINAPI OwnDeadlineThread(void* value) {
  Sleep(static_cast<DWORD>(reinterpret_cast<ULONG_PTR>(value)));ExitProcess(124);
}
inline Handle StartOwnProcessDeadline(DWORD milliseconds) {
  Require(milliseconds>0 && milliseconds<=60000,"OWNER_NATIVE_SELF_DEADLINE_BOUND");
  Handle thread(CreateThread(nullptr,0,OwnDeadlineThread,reinterpret_cast<void*>(static_cast<ULONG_PTR>(milliseconds)),0,nullptr));
  Require(thread.Valid(),"OWNER_NATIVE_SELF_DEADLINE_UNPROVEN");return thread;
}
// Private source fixture calls the same launch transaction with owned test
// images. The production zero-argument entry supplies only its fixed observer.
inline DWORD RunObserverInJob(const std::wstring& executable,const std::wstring& cwd,DWORD budget=33000) {
  Require(budget>0 && budget<=33000,"OWNER_NATIVE_DEADLINE_UNPROVEN");
  const ULONGLONG started=GetTickCount64();
  auto remaining=[&](){ULONGLONG used=GetTickCount64()-started;return used<budget?static_cast<DWORD>(budget-used):0u;};
  Handle job(CreateJobObjectW(nullptr,nullptr));Require(job.Valid(),"OWNER_NATIVE_JOB_UNPROVEN");
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
  limits.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE|JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
  limits.BasicLimitInformation.ActiveProcessLimit=1;
  Require(SetInformationJobObject(job.value,JobObjectExtendedLimitInformation,&limits,sizeof(limits)),"OWNER_NATIVE_JOB_LIMITS_UNPROVEN");
  SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),nullptr,TRUE};HANDLE read=nullptr,write=nullptr;
  Require(CreatePipe(&read,&write,&security,0)!=FALSE,"OWNER_NATIVE_PIPE_UNPROVEN");Handle outputRead(read),outputWrite(write);
  Require(SetHandleInformation(outputRead.value,HANDLE_FLAG_INHERIT,0)!=FALSE,"OWNER_NATIVE_PIPE_CUSTODY_UNPROVEN");
  Require(CreatePipe(&read,&write,&security,0)!=FALSE,"OWNER_NATIVE_PIPE_UNPROVEN");Handle inputRead(read),inputWrite(write);
  Require(SetHandleInformation(inputWrite.value,HANDLE_FLAG_INHERIT,0)!=FALSE,"OWNER_NATIVE_PIPE_CUSTODY_UNPROVEN");
  SIZE_T bytes=0;InitializeProcThreadAttributeList(nullptr,2,0,&bytes);
  Require(bytes>0 && bytes<=65536,"OWNER_NATIVE_ATTRIBUTE_BOUND");std::vector<unsigned char> storage(bytes);
  auto attributes=reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
  Require(InitializeProcThreadAttributeList(attributes,2,0,&bytes)!=FALSE,"OWNER_NATIVE_ATTRIBUTES_UNPROVEN");
  struct Attributes {LPPROC_THREAD_ATTRIBUTE_LIST value;~Attributes(){DeleteProcThreadAttributeList(value);}} cleanup{attributes};
  HANDLE jobValue=job.value;HANDLE inherited[2]{inputRead.value,outputWrite.value};
  Require(UpdateProcThreadAttribute(attributes,0,PROC_THREAD_ATTRIBUTE_JOB_LIST,&jobValue,sizeof(jobValue),nullptr,nullptr)
    && UpdateProcThreadAttribute(attributes,0,PROC_THREAD_ATTRIBUTE_HANDLE_LIST,inherited,sizeof(inherited),nullptr,nullptr),
    "OWNER_NATIVE_ATOMIC_CUSTODY_UNPROVEN");
  STARTUPINFOEXW startup{};startup.StartupInfo.cb=sizeof(startup);startup.StartupInfo.dwFlags=STARTF_USESTDHANDLES;
  startup.StartupInfo.hStdInput=inputRead.value;startup.StartupInfo.hStdOutput=outputWrite.value;startup.StartupInfo.hStdError=outputWrite.value;
  startup.lpAttributeList=attributes;PROCESS_INFORMATION pi{};
  std::wstring command=L"\""+executable+L"\"";
  // Fresh fixed environment before CLR initialization; no inherited profiler,
  // startup hook, APPDOMAIN_MANAGER, command or user module variables.
  const wchar_t environment[]=L"PATH=C:\\Windows\\System32\0SystemRoot=C:\\Windows\0WINDIR=C:\\Windows\0\0";
  Require(CreateProcessW(executable.c_str(),&command[0],nullptr,nullptr,TRUE,
    EXTENDED_STARTUPINFO_PRESENT|CREATE_SUSPENDED|CREATE_UNICODE_ENVIRONMENT|CREATE_NO_WINDOW,
    const_cast<wchar_t*>(environment),cwd.c_str(),&startup.StartupInfo,&pi)!=FALSE,"OWNER_NATIVE_CHILD_CREATE_UNPROVEN");
  Handle process(pi.hProcess),thread(pi.hThread);outputWrite.Close();inputRead.Close();inputWrite.Close();
  BOOL member=FALSE;
  try {
    Require(IsProcessInJob(process.value,job.value,&member) && member,"OWNER_NATIVE_CHILD_MEMBERSHIP_UNPROVEN");
    Require(ResumeThread(thread.value)!=static_cast<DWORD>(-1),"OWNER_NATIVE_CHILD_RESUME_UNPROVEN");thread.Close();
    // Reserve terminal cleanup inside the same whole-operation budget.
    DWORD available=remaining(),cleanupBudget=std::min<DWORD>(2000,budget/2);
    Require(available>cleanupBudget,"OWNER_NATIVE_DEADLINE_BEFORE_RESUME");
    DWORD wait=WaitForSingleObject(process.value,available-cleanupBudget);
    if(wait!=WAIT_OBJECT_0){Require(TerminateJobObject(job.value,124)!=FALSE,"OWNER_NATIVE_JOB_TERMINATION_UNPROVEN");
      Require(WaitForSingleObject(process.value,remaining())==WAIT_OBJECT_0,"OWNER_NATIVE_CHILD_TERMINAL_UNPROVEN");
      while(!JobEmpty(job.value) && remaining()>0)Sleep(std::min<DWORD>(25,remaining()));
      Require(JobEmpty(job.value),"OWNER_NATIVE_DESCENDANTS_UNPROVEN");
      throw Failure("OWNER_NATIVE_CHILD_DEADLINE");}
    DWORD code=1;Require(GetExitCodeProcess(process.value,&code)!=FALSE,"OWNER_NATIVE_CHILD_EXIT_UNPROVEN");
    while(!JobEmpty(job.value) && remaining()>0)Sleep(std::min<DWORD>(25,remaining()));
    Require(JobEmpty(job.value) && remaining()>0,"OWNER_NATIVE_DESCENDANTS_UNPROVEN");
    DWORD outputAvailable=0;BOOL peek=PeekNamedPipe(outputRead.value,nullptr,0,nullptr,&outputAvailable,nullptr);
    Require((peek || GetLastError()==ERROR_BROKEN_PIPE) && outputAvailable<=16384,"OWNER_NATIVE_OUTPUT_BOUND");
    return code;
  }catch(...){TerminateJobObject(job.value,125);WaitForSingleObject(process.value,remaining());throw;}
}
}
