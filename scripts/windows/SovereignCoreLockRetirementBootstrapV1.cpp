// Distinct immutable zero-argument Core package/guard bootstrap. No task,
// compiler, arbitrary path/command, observer operation or Core start surface.
#include "SovereignOwnerObservationNativeSupportV1.h"
#include <cstdio>
#include <winternl.h>
#include <objbase.h>
namespace Package=SovereignCoreRetirementPackageV1;
using namespace OwnerObserverNativeV1;
namespace {
// This one coordination-directory handle intentionally survives C++ cleanup
// until process exit. It never supplies authority; it prevents stale namespace
// reuse between managed guard cleanup and the actual native terminal boundary.
HANDLE coordinationDirectoryUntilExit=INVALID_HANDLE_VALUE;
void BindCoordinationNamespace(Pins& pins) {
  const std::wstring directory=Package::OwnerDirectory;
#ifdef CORE_RETIREMENT_FIXTURE_V1
  const std::wstring expected=std::wstring(Package::SourceRoot)+L"\\fixture-workspace\\status\\source-mutation-lease-operation.lock";
#else
  const std::wstring expected=L"C:\\Users\\Stephan Callear\\Documents\\Stephanos-openclaw-workspace\\status\\source-mutation-lease-operation.lock";
#endif
  Require(directory==expected,"CORE_BOOTSTRAP_ORIGINAL_SOURCE_FENCE_REQUIRED");pins.PinDirectories(directory+L"\\boundary",false);
  coordinationDirectoryUntilExit=CreateFileW(directory.c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
  Require(coordinationDirectoryUntilExit!=INVALID_HANDLE_VALUE,"CORE_BOOTSTRAP_ORIGINAL_SOURCE_NAMESPACE_UNPROVEN");auto info=Inspect(coordinationDirectoryUntilExit,true);
  const ULONGLONG index=(static_cast<ULONGLONG>(info.nFileIndexHigh)<<32)|info.nFileIndexLow;
  Require(std::to_string(info.dwVolumeSerialNumber)==Ascii(Package::OwnerDirectoryDev)&&std::to_string(index)==Ascii(Package::OwnerDirectoryIno),"CORE_BOOTSTRAP_ORIGINAL_SOURCE_IDENTITY_CHANGED");
}
std::wstring Security() {
#ifdef CORE_RETIREMENT_FIXTURE_V1
  return L"O:"+std::wstring(Package::OperatorSid)+L"G:"+Package::OperatorSid+L"D:P(A;OICI;FA;;;"+Package::OperatorSid+L")(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)";
#else
  return L"O:BAG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;"+std::wstring(Package::OperatorSid)+L")";
#endif
}
void CheckPackageAcl(HANDLE file) {
#ifdef CORE_RETIREMENT_FIXTURE_V1
  PSID owner=nullptr;PACL acl=nullptr;PSECURITY_DESCRIPTOR raw=nullptr;
  Require(GetSecurityInfo(file,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,&owner,nullptr,&acl,nullptr,&raw)==ERROR_SUCCESS,"CORE_FIXTURE_ACL_UNPROVEN");
  LocalMemory memory;memory.value=raw;SECURITY_DESCRIPTOR_CONTROL control{};DWORD revision=0;
  Require(owner && SidText(owner)==Package::OperatorSid && acl && GetSecurityDescriptorControl(raw,&control,&revision) && (control&SE_DACL_PROTECTED),"CORE_FIXTURE_ACL_UNPROVEN");
#else
  CheckAcl(file);
#endif
}
void CreateDirectoryPinned(const std::wstring& path,Pins& pins,bool fresh) {
  LocalMemory descriptor;Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(Security().c_str(),SDDL_REVISION_1,reinterpret_cast<PSECURITY_DESCRIPTOR*>(&descriptor.value),nullptr),"CORE_PACKAGE_DESCRIPTOR_UNPROVEN");
  SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),descriptor.value,FALSE};
  if(!CreateDirectoryW(path.c_str(),&security))Require(!fresh && GetLastError()==ERROR_ALREADY_EXISTS,"CORE_PACKAGE_CREATE_COLLISION");
  Handle directory(CreateFileW(path.c_str(),GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
  Require(directory.Valid(),"CORE_PACKAGE_DIRECTORY_UNPROVEN");Inspect(directory.value,true);CheckPackageAcl(directory.value);pins.files.push_back(std::move(directory));
}
void WritePinned(const std::wstring& path,const unsigned char* bytes,size_t size,const std::string& digest,Pins& pins) {
  Require(size>0 && size<=8u*1024u*1024u && Sha256(bytes,size)==digest,"CORE_PACKAGE_BYTES_UNPROVEN");
  LocalMemory descriptor;Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(Security().c_str(),SDDL_REVISION_1,reinterpret_cast<PSECURITY_DESCRIPTOR*>(&descriptor.value),nullptr),"CORE_PACKAGE_DESCRIPTOR_UNPROVEN");
  SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),descriptor.value,FALSE};
  {Handle output(CreateFileW(path.c_str(),GENERIC_READ|GENERIC_WRITE,FILE_SHARE_READ,&security,CREATE_NEW,FILE_ATTRIBUTE_NORMAL|FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_WRITE_THROUGH,nullptr));
    Require(output.Valid(),"CORE_PACKAGE_FILE_COLLISION");CheckPackageAcl(output.value);Inspect(output.value,false,8u*1024u*1024u);
    size_t offset=0;while(offset<size){DWORD count=0;Require(WriteFile(output.value,bytes+offset,static_cast<DWORD>(size-offset),&count,nullptr) && count>0,"CORE_PACKAGE_WRITE_UNPROVEN");offset+=count;}
    Require(FlushFileBuffers(output.value)!=FALSE && Sha256(ReadPinned(output.value,8u*1024u*1024u))==digest,"CORE_PACKAGE_READBACK_UNPROVEN");}
  auto retained=pins.PinFile(path,8u*1024u*1024u,false);CheckPackageAcl(retained);
}
std::string Birth() {
  FILETIME created{},exited{},kernel{},user{};Require(GetProcessTimes(GetCurrentProcess(),&created,&exited,&kernel,&user)!=FALSE,"CORE_BOOTSTRAP_BIRTH_UNPROVEN");
  ULARGE_INTEGER value{};value.LowPart=created.dwLowDateTime;value.HighPart=created.dwHighDateTime;return std::to_string(value.QuadPart);
}
std::string Boot() {
  using Query=NTSTATUS(NTAPI*)(SYSTEM_INFORMATION_CLASS,PVOID,ULONG,PULONG);
  auto module=GetModuleHandleW(L"ntdll.dll");Require(module!=nullptr,"CORE_BOOTSTRAP_BOOT_UNPROVEN");
  auto query=reinterpret_cast<Query>(GetProcAddress(module,"NtQuerySystemInformation"));Require(query!=nullptr,"CORE_BOOTSTRAP_BOOT_UNPROVEN");
  unsigned char bytes[32]{};ULONG returned=0;Require(query(static_cast<SYSTEM_INFORMATION_CLASS>(90),bytes,32,&returned)==0 && returned==32,"CORE_BOOTSTRAP_BOOT_UNPROVEN");
  GUID guid{};memcpy(&guid,bytes,sizeof(guid));wchar_t text[40]{};Require(StringFromGUID2(guid,text,40)>0,"CORE_BOOTSTRAP_BOOT_UNPROVEN");
  std::string output;for(wchar_t c:text){if(c==0)break;if(c==L'{'||c==L'}'||c==L'-')continue;output.push_back(static_cast<char>(towlower(c)));}Require(Hex(output,32),"CORE_BOOTSTRAP_BOOT_UNPROVEN");return output;
}
void ValidateSource(Pins& pins) {
  Require(Package::SourceMemberCount>0 && Package::SourceMemberCount<=64,"CORE_BOOTSTRAP_SOURCE_BOUND");
  const std::wstring root=std::wstring(Package::SourceRoot)+L"\\";
  Require(TrimLine(ReadText(pins,root+L".git\\HEAD",4096,false))=="ref: refs/heads/main" &&
    TrimLine(ReadText(pins,root+L".git\\refs\\heads\\main",4096,false))==Ascii(Package::SourceHead) &&
    TrimLine(ReadText(pins,root+L".git\\refs\\remotes\\origin\\main",4096,false))==Ascii(Package::SourceHead),"CORE_BOOTSTRAP_CURRENT_MAIN_UNPROVEN");
  std::wstring previous;
  for(size_t i=0;i<Package::SourceMemberCount;i++){auto row=Package::SourceMembers[i];std::wstring relative=row.Path?row.Path:L"";
    Require(!relative.empty() && relative.size()<=240 && relative.find(L"..") ==std::wstring::npos && relative.find(L'\\')==std::wstring::npos && relative.find(L':')==std::wstring::npos &&
      relative.front()!=L'/' && relative.back()!=L'/' && relative.find(L"//")==std::wstring::npos && (relative.rfind(L"scripts/",0)==0||relative.rfind(L"shared/",0)==0) &&
      (previous.empty()||previous<relative) && row.GitBlobSha && Hex(row.GitBlobSha,40) && row.MaterializedSha256 && Hex(row.MaterializedSha256,64),"CORE_BOOTSTRAP_SOURCE_MEMBER_UNPROVEN");
    previous=relative;std::replace(relative.begin(),relative.end(),L'/',L'\\');Require(PinHash(pins,root+relative,2u*1024u*1024u,false)==row.MaterializedSha256,"CORE_BOOTSTRAP_SOURCE_CHANGED");
  }
}
std::string Quote(const std::wstring& value){std::string result="\"";for(char c:Ascii(value)){if(c=='\\'||c=='\"')result.push_back('\\');Require(static_cast<unsigned char>(c)>=32,"CORE_BOOTSTRAP_RECEIPT_TEXT_UNPROVEN");result.push_back(c);}return result+'\"';}
}
int wmain(int argc,wchar_t**) {
  bool effect=false;
  try {
    Require(argc==1,"CORE_RETIREMENT_ZERO_ARGUMENTS_REQUIRED");RequireSupportedOs();Require(SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32)!=FALSE,"CORE_BOOTSTRAP_DLL_POLICY_UNPROVEN");
#ifndef CORE_RETIREMENT_FIXTURE_V1
    CheckOperator(Package::OperatorSid);
#endif
    auto deadline=StartOwnProcessDeadline(60000);Pins pins;
    const auto self=ModulePath();Require(SamePath(self,Package::BootstrapPath),"CORE_BOOTSTRAP_ENTRY_PATH_UNPROVEN");
    auto selfHash=PinHash(pins,self,16u*1024u*1024u,false);ValidateSource(pins);BindCoordinationNamespace(pins);
    Require(Sha256(Package::GuardImage,Package::GuardImageSize)==Package::GuardSha256 && Hex(Package::ManifestSha256,64),"CORE_BOOTSTRAP_GUARD_BINDING_UNPROVEN");
    const std::wstring root=Package::ProtectedRoot;
#ifndef CORE_RETIREMENT_FIXTURE_V1
    const std::wstring expected=L"C:\\Program Files\\Stephanos\\CoreRetirementV1\\"+std::wstring(Package::SourceHead)+L"-"+Package::PackageNonce;
    Require(SamePath(root,expected),"CORE_BOOTSTRAP_TARGET_UNPROVEN");pins.PinDirectories(L"C:\\Program Files\\read-only-boundary",true);
    for(const auto& ancestor:{std::wstring(L"C:\\Program Files\\Stephanos"),std::wstring(L"C:\\Program Files\\Stephanos\\CoreRetirementV1")}){
      DWORD attributes=GetFileAttributesW(ancestor.c_str()),error=GetLastError();if(attributes!=INVALID_FILE_ATTRIBUTES)pins.PinDirectories(ancestor+L"\\boundary",true);else Require(error==ERROR_FILE_NOT_FOUND||error==ERROR_PATH_NOT_FOUND,"CORE_BOOTSTRAP_ANCESTOR_UNKNOWN");}
    effect=true;CreateDirectoryPinned(L"C:\\Program Files\\Stephanos",pins,false);CreateDirectoryPinned(L"C:\\Program Files\\Stephanos\\CoreRetirementV1",pins,false);
#else
    effect=true;
#endif
    CreateDirectoryPinned(root,pins,true);CreateDirectoryPinned(root+L"\\retired",pins,true);
    WritePinned(root+L"\\core-retirement-guard.exe",Package::GuardImage,Package::GuardImageSize,Package::GuardSha256,pins);
    std::string receipt="{\"SchemaVersion\":\"stephanos.core-retirement-installation.v1\",\"SourceHead\":"+Quote(Package::SourceHead)+",\"SourceTree\":"+Quote(Package::SourceTree)+",\"OperatorSid\":"+Quote(Package::OperatorSid)+
      ",\"PackageNonce\":"+Quote(Package::PackageNonce)+",\"ManifestSha256\":\""+Package::ManifestSha256+"\",\"GuardSha256\":\""+Package::GuardSha256+"\",\"BootstrapSha256\":\""+selfHash+
      "\",\"BootstrapPath\":"+Quote(self)+",\"BootstrapProcessId\":"+std::to_string(GetCurrentProcessId())+",\"BootstrapBirthFileTime\":\""+Birth()+"\",\"BootstrapBootGuid\":\""+Boot()+"\"}";
    WritePinned(root+L"\\installation.json",reinterpret_cast<const unsigned char*>(receipt.data()),receipt.size(),Sha256(reinterpret_cast<const unsigned char*>(receipt.data()),receipt.size()),pins);
    DWORD result=RunObserverInJob(root+L"\\core-retirement-guard.exe",root);
    Require(result==0,"CORE_BOOTSTRAP_GUARD_HELD");std::fputs("CORE_RETIREMENT_NATIVE_TERMINAL;guardExited=true;coreStartRequested=false;runtimeQualified=false\n",stdout);return 0;
  }catch(const std::exception& error){std::fprintf(stderr,"CORE_RETIREMENT_HELD:%s;packageEffect=%s;coreStartRequested=false;runtimeQualified=false\n",error.what(),effect?"PARTIAL_RETAINED":"NONE");return 2;}
}
