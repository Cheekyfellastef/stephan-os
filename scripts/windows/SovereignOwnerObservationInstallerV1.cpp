#include "SovereignOwnerObservationNativeSupportV1.h"
#include <taskschd.h>
#include <oleauto.h>
#include <cstdio>

namespace Package=SovereignOwnerObservationPackageV1;
using namespace OwnerObserverNativeV1;
namespace {
template<class T> struct Com {
  T* value=nullptr;
  ~Com(){if(value)value->Release();}
  T** Out(){Require(!value,"OWNER_NATIVE_COM_REUSE_REFUSED");return &value;}
  T* operator->() const{return value;}
};
struct Text {
  BSTR value=nullptr;
  explicit Text(const std::wstring& text):value(SysAllocStringLen(text.data(),static_cast<UINT>(text.size()))) {
    Require(value!=nullptr,"OWNER_NATIVE_COM_ALLOCATION_FAILED");
  }
  Text()=default;
  ~Text(){if(value)SysFreeString(value);}
  std::wstring String() const{return value?std::wstring(value,SysStringLen(value)):L"";}
};
struct Variant {
  VARIANT value;
  Variant(){VariantInit(&value);}
  explicit Variant(const std::wstring& text):Variant(){value.vt=VT_BSTR;value.bstrVal=SysAllocString(text.c_str());Require(value.bstrVal!=nullptr,"OWNER_NATIVE_COM_ALLOCATION_FAILED");}
  ~Variant(){VariantClear(&value);}
};
inline void ComOk(HRESULT result,const char* code){Require(SUCCEEDED(result),code);}
std::wstring Security(const std::wstring& sid) {
  return L"O:BAG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;"+sid+L")";
}
void CreateProtectedDirectory(const std::wstring& path,Pins& pins,const std::wstring& sid,bool requireNew) {
  LocalMemory descriptor;
  Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(Security(sid).c_str(),SDDL_REVISION_1,
    reinterpret_cast<PSECURITY_DESCRIPTOR*>(&descriptor.value),nullptr)!=FALSE,"OWNER_NATIVE_DIRECTORY_SECURITY_UNPROVEN");
  SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),descriptor.value,FALSE};
  if(!CreateDirectoryW(path.c_str(),&security))Require(!requireNew && GetLastError()==ERROR_ALREADY_EXISTS,"OWNER_NATIVE_DIRECTORY_COLLISION");
  pins.PinDirectories(path+L"\\retained-boundary",true);
}
void WriteProtectedFile(const std::wstring& path,const unsigned char* bytes,size_t length,const std::string& expected,
  Pins& pins,const std::wstring& sid) {
  Require(length>0 && length<=8u*1024u*1024u && Sha256(bytes,length)==expected,"OWNER_NATIVE_PACKAGE_BYTES_UNPROVEN");
  LocalMemory descriptor;Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(Security(sid).c_str(),SDDL_REVISION_1,
    reinterpret_cast<PSECURITY_DESCRIPTOR*>(&descriptor.value),nullptr)!=FALSE,"OWNER_NATIVE_FILE_SECURITY_UNPROVEN");
  SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES),descriptor.value,FALSE};
  {
    Handle file(CreateFileW(path.c_str(),GENERIC_READ|GENERIC_WRITE,FILE_SHARE_READ,&security,CREATE_NEW,
      FILE_ATTRIBUTE_NORMAL|FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_WRITE_THROUGH,nullptr));
    Require(file.Valid(),"OWNER_NATIVE_FILE_COLLISION_OR_CREATE_REFUSED");CheckAcl(file.value);Inspect(file.value,false);
    size_t offset=0;
    while(offset<length){DWORD written=0;auto count=static_cast<DWORD>(std::min<size_t>(65536,length-offset));
      Require(WriteFile(file.value,bytes+offset,count,&written,nullptr) && written>0 && written<=count,"OWNER_NATIVE_WRITE_UNPROVEN");offset+=written;}
    Require(FlushFileBuffers(file.value)!=FALSE,"OWNER_NATIVE_FLUSH_UNPROVEN");
    Require(Sha256(ReadPinned(file.value,8u*1024u*1024u))==expected,"OWNER_NATIVE_WRITE_READBACK_UNPROVEN");
  }
  Require(PinHash(pins,path,8u*1024u*1024u,true)==expected,"OWNER_NATIVE_FINAL_IMAGE_CHANGED");
}
void ValidateSource(Pins& pins) {
  Require(Package::SourceMemberCount>0 && Package::SourceMemberCount<=64,"OWNER_NATIVE_SOURCE_COUNT_UNPROVEN");
  const std::wstring root=L"C:\\Users\\Stephan Callear\\Documents\\GitHub\\stephan-os\\";
  Require(TrimLine(ReadText(pins,root+L".git\\HEAD",4096,false))=="ref: refs/heads/main"
    && TrimLine(ReadText(pins,root+L".git\\refs\\heads\\main",4096,false))==Ascii(Package::SourceHead)
    && TrimLine(ReadText(pins,root+L".git\\refs\\remotes\\origin\\main",4096,false))==Ascii(Package::SourceHead),
    "OWNER_NATIVE_CURRENT_MAIN_UNPROVEN");
  std::wstring previous;
  for(size_t index=0;index<Package::SourceMemberCount;++index){
    const auto& row=Package::SourceMembers[index];std::wstring relative=row.Path?row.Path:L"";
    Require(!relative.empty() && relative.size()<=240 && relative.find(L"..") == std::wstring::npos
      && relative.find(L'\\')==std::wstring::npos && relative.find(L':')==std::wstring::npos
      && relative.front()!=L'/' && relative.back()!=L'/' && relative.find(L"//")==std::wstring::npos
      && (relative.rfind(L"scripts/",0)==0 || relative.rfind(L"shared/",0)==0)
      && (previous.empty() || previous<relative) && row.GitBlobSha && Hex(row.GitBlobSha,40)
      && row.MaterializedSha256 && Hex(row.MaterializedSha256,64),"OWNER_NATIVE_SOURCE_MEMBER_UNPROVEN");
    previous=relative;std::replace(relative.begin(),relative.end(),L'/',L'\\');
    Require(PinHash(pins,root+relative,2u*1024u*1024u,false)==row.MaterializedSha256,"OWNER_NATIVE_SOURCE_BYTES_CHANGED");
  }
}
std::wstring TaskSecurity(const std::wstring& sid){return L"O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;GRGX;;;"+sid+L")";}
void CheckTaskSecurity(const std::wstring& actual,const std::wstring& expected) {
  LocalMemory a,b;Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(actual.c_str(),SDDL_REVISION_1,
    reinterpret_cast<PSECURITY_DESCRIPTOR*>(&a.value),nullptr) && ConvertStringSecurityDescriptorToSecurityDescriptorW(expected.c_str(),SDDL_REVISION_1,
    reinterpret_cast<PSECURITY_DESCRIPTOR*>(&b.value),nullptr),"OWNER_NATIVE_TASK_SECURITY_UNPROVEN");
  PSID ao=nullptr,bo=nullptr,ag=nullptr,bg=nullptr;BOOL defaulted=FALSE,present=FALSE;PACL aa=nullptr,ba=nullptr;
  Require(GetSecurityDescriptorOwner(a.value,&ao,&defaulted) && GetSecurityDescriptorOwner(b.value,&bo,&defaulted)
    && GetSecurityDescriptorGroup(a.value,&ag,&defaulted) && GetSecurityDescriptorGroup(b.value,&bg,&defaulted)
    && ao && bo && ag && bg && EqualSid(ao,bo) && EqualSid(ag,bg),"OWNER_NATIVE_TASK_OWNER_CHANGED");
  SECURITY_DESCRIPTOR_CONTROL control{};DWORD revision=0;Require(GetSecurityDescriptorControl(a.value,&control,&revision)
    && (control&SE_DACL_PROTECTED)!=0,"OWNER_NATIVE_TASK_DACL_UNPROTECTED");
  Require(GetSecurityDescriptorDacl(a.value,&present,&aa,&defaulted) && present && aa
    && GetSecurityDescriptorDacl(b.value,&present,&ba,&defaulted) && present && ba
    && aa->AceCount==ba->AceCount && aa->AceCount==3,"OWNER_NATIVE_TASK_DACL_CHANGED");
  std::vector<std::wstring> left,right;
  for(DWORD index=0;index<3;++index){for(auto pair:{std::make_pair(aa,&left),std::make_pair(ba,&right)}){
    void* raw=nullptr;Require(GetAce(pair.first,index,&raw)!=FALSE,"OWNER_NATIVE_TASK_ACE_UNPROVEN");
    auto ace=static_cast<ACCESS_ALLOWED_ACE*>(raw);Require(ace->Header.AceType==ACCESS_ALLOWED_ACE_TYPE && ace->Header.AceFlags==0,"OWNER_NATIVE_TASK_ACE_UNPROVEN");
    pair.second->push_back(SidText(&ace->SidStart)+L":"+std::to_wstring(ace->Mask));}}
  std::sort(left.begin(),left.end());std::sort(right.begin(),right.end());Require(left==right,"OWNER_NATIVE_TASK_RIGHTS_CHANGED");
}
void ValidateTask(IRegisteredTask* task,const std::wstring& launcher,const std::wstring& version,const std::wstring& sid) {
  Com<ITaskDefinition> definition;ComOk(task->get_Definition(definition.Out()),"OWNER_NATIVE_TASK_READBACK_UNPROVEN");
  Com<IActionCollection> actions;ComOk(definition->get_Actions(actions.Out()),"OWNER_NATIVE_TASK_ACTION_UNPROVEN");
  LONG count=0;ComOk(actions->get_Count(&count),"OWNER_NATIVE_TASK_ACTION_UNPROVEN");Require(count==1,"OWNER_NATIVE_TASK_ACTION_COUNT_CHANGED");
  Com<IAction> action;ComOk(actions->get_Item(1,action.Out()),"OWNER_NATIVE_TASK_ACTION_UNPROVEN");TASK_ACTION_TYPE kind{};
  ComOk(action->get_Type(&kind),"OWNER_NATIVE_TASK_ACTION_UNPROVEN");Require(kind==TASK_ACTION_EXEC,"OWNER_NATIVE_TASK_ACTION_TYPE_CHANGED");
  Com<IExecAction> exec;ComOk(action->QueryInterface(IID_PPV_ARGS(exec.Out())),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");
  Text path,args,cwd;ComOk(exec->get_Path(&path.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");ComOk(exec->get_Arguments(&args.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");
  ComOk(exec->get_WorkingDirectory(&cwd.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");Require(path.String()==launcher && args.String().empty() && cwd.String()==version,"OWNER_NATIVE_TASK_EXEC_CHANGED");
  Com<ITriggerCollection> triggers;ComOk(definition->get_Triggers(triggers.Out()),"OWNER_NATIVE_TASK_TRIGGERS_UNPROVEN");
  ComOk(triggers->get_Count(&count),"OWNER_NATIVE_TASK_TRIGGERS_UNPROVEN");Require(count==0,"OWNER_NATIVE_TASK_TRIGGER_PRESENT");
  Com<IPrincipal> principal;ComOk(definition->get_Principal(principal.Out()),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");Text user;
  TASK_LOGON_TYPE logon{};TASK_RUNLEVEL_TYPE level{};ComOk(principal->get_UserId(&user.value),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");
  ComOk(principal->get_LogonType(&logon),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");ComOk(principal->get_RunLevel(&level),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");
  Require(user.String()==sid && logon==TASK_LOGON_INTERACTIVE_TOKEN && level==TASK_RUNLEVEL_HIGHEST,"OWNER_NATIVE_TASK_PRINCIPAL_CHANGED");
  Com<ITaskSettings> settings;ComOk(definition->get_Settings(settings.Out()),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
  VARIANT_BOOL enabled=VARIANT_FALSE,hidden=VARIANT_FALSE,demand=VARIANT_FALSE;TASK_INSTANCES_POLICY instances{};Text limit;
  ComOk(settings->get_Enabled(&enabled),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");ComOk(settings->get_Hidden(&hidden),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
  ComOk(settings->get_AllowDemandStart(&demand),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");ComOk(settings->get_MultipleInstances(&instances),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
  ComOk(settings->get_ExecutionTimeLimit(&limit.value),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
  Require(enabled==VARIANT_TRUE && hidden==VARIANT_TRUE && demand==VARIANT_TRUE && instances==TASK_INSTANCES_IGNORE_NEW
    && limit.String()==L"PT35S","OWNER_NATIVE_TASK_SETTINGS_CHANGED");
  Text descriptor;ComOk(task->GetSecurityDescriptor(OWNER_SECURITY_INFORMATION|GROUP_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,&descriptor.value),"OWNER_NATIVE_TASK_SECURITY_READBACK_UNPROVEN");
  CheckTaskSecurity(descriptor.String(),TaskSecurity(sid));
}
}

#ifndef SOVEREIGN_OWNER_OBSERVER_NATIVE_FIXTURE
int wmain(int argc,wchar_t**) {
  bool effect=false,comInitialized=false;
  try {
    Require(argc==1,"OWNER_NATIVE_INSTALL_ZERO_ARGUMENTS_REQUIRED");RequireSupportedOs();
    Require(SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32)!=FALSE,"OWNER_NATIVE_DLL_POLICY_UNPROVEN");CheckOperator(Package::OperatorSid);
    auto ownDeadline=StartOwnProcessDeadline(60000);
    const std::wstring sid=Package::OperatorSid,version=std::wstring(L"C:\\Program Files\\Stephanos\\SovereignOwnerObserverV1\\")+Package::SourceHead;
    auto receipt=Receipt(Package::SourceHead,Package::SourceTree,sid,Package::ObserverSha256,Package::LauncherSha256,Package::ManifestSha256);
    Require(Package::InstallationReceiptSize==receipt.size() && std::equal(receipt.begin(),receipt.end(),Package::InstallationReceipt)
      && Sha256(Package::InstallationReceipt,Package::InstallationReceiptSize)==Package::InstallationReceiptSha256
      && Sha256(Package::ObserverImage,Package::ObserverImageSize)==Package::ObserverSha256
      && Sha256(Package::LauncherImage,Package::LauncherImageSize)==Package::LauncherSha256,"OWNER_NATIVE_PACKAGE_BINDING_UNPROVEN");
    Pins pins;pins.PinDirectories(ModulePath(),false);pins.PinFile(ModulePath(),16u*1024u*1024u,false);ValidateSource(pins);
    PinExistingProtectedObserverAncestors(pins);
    ComOk(CoInitializeEx(nullptr,COINIT_MULTITHREADED),"OWNER_NATIVE_COM_INITIALIZATION_FAILED");comInitialized=true;
    ComOk(CoInitializeSecurity(nullptr,-1,nullptr,nullptr,RPC_C_AUTHN_LEVEL_PKT_PRIVACY,
      RPC_C_IMP_LEVEL_IMPERSONATE,nullptr,0,nullptr),"OWNER_NATIVE_COM_SECURITY_UNPROVEN");
    {
      Com<ITaskService> scheduler;ComOk(CoCreateInstance(CLSID_TaskScheduler,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(scheduler.Out())),"OWNER_NATIVE_TASK_SERVICE_UNPROVEN");
      Variant empty;ComOk(scheduler->Connect(empty.value,empty.value,empty.value,empty.value),"OWNER_NATIVE_TASK_CONNECT_UNPROVEN");
      Com<ITaskFolder> folder;Text root(L"\\");ComOk(scheduler->GetFolder(root.value,folder.Out()),"OWNER_NATIVE_TASK_FOLDER_UNPROVEN");
      Text taskName(L"Stephanos Sovereign Owner Observer V1");Com<IRegisteredTask> existing;
      HRESULT lookup=folder->GetTask(taskName.value,existing.Out());Require(FAILED(lookup) && lookup==HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND),"OWNER_NATIVE_TASK_COLLISION_OR_UNKNOWN");
      DWORD attributes=GetFileAttributesW(version.c_str()),pathError=GetLastError();
      Require(attributes==INVALID_FILE_ATTRIBUTES && (pathError==ERROR_FILE_NOT_FOUND || pathError==ERROR_PATH_NOT_FOUND),"OWNER_NATIVE_VERSION_COLLISION_OR_UNKNOWN");
      effect=true;CreateProtectedDirectory(L"C:\\Program Files\\Stephanos",pins,sid,false);
      CreateProtectedDirectory(L"C:\\Program Files\\Stephanos\\SovereignOwnerObserverV1",pins,sid,false);
      CreateProtectedDirectory(version,pins,sid,true);
      WriteProtectedFile(version+L"\\observer.exe",Package::ObserverImage,Package::ObserverImageSize,Package::ObserverSha256,pins,sid);
      WriteProtectedFile(version+L"\\observer-launcher.exe",Package::LauncherImage,Package::LauncherImageSize,Package::LauncherSha256,pins,sid);
      WriteProtectedFile(version+L"\\installation.json",Package::InstallationReceipt,Package::InstallationReceiptSize,Package::InstallationReceiptSha256,pins,sid);
      Com<ITaskDefinition> definition;ComOk(scheduler->NewTask(0,definition.Out()),"OWNER_NATIVE_TASK_DEFINITION_UNPROVEN");
      Com<IPrincipal> principal;ComOk(definition->get_Principal(principal.Out()),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");Text user(sid);
      ComOk(principal->put_UserId(user.value),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");ComOk(principal->put_LogonType(TASK_LOGON_INTERACTIVE_TOKEN),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");
      ComOk(principal->put_RunLevel(TASK_RUNLEVEL_HIGHEST),"OWNER_NATIVE_TASK_PRINCIPAL_UNPROVEN");
      Com<ITaskSettings> settings;ComOk(definition->get_Settings(settings.Out()),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
      ComOk(settings->put_Enabled(VARIANT_TRUE),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");ComOk(settings->put_Hidden(VARIANT_TRUE),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
      ComOk(settings->put_AllowDemandStart(VARIANT_TRUE),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");ComOk(settings->put_MultipleInstances(TASK_INSTANCES_IGNORE_NEW),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
      Text deadline(L"PT35S");ComOk(settings->put_ExecutionTimeLimit(deadline.value),"OWNER_NATIVE_TASK_SETTINGS_UNPROVEN");
      Com<IActionCollection> actions;ComOk(definition->get_Actions(actions.Out()),"OWNER_NATIVE_TASK_ACTIONS_UNPROVEN");Com<IAction> action;
      ComOk(actions->Create(TASK_ACTION_EXEC,action.Out()),"OWNER_NATIVE_TASK_ACTIONS_UNPROVEN");Com<IExecAction> exec;
      ComOk(action->QueryInterface(IID_PPV_ARGS(exec.Out())),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");Text launcher(version+L"\\observer-launcher.exe"),cwd(version),arguments(L"");
      ComOk(exec->put_Path(launcher.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");ComOk(exec->put_Arguments(arguments.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");
      ComOk(exec->put_WorkingDirectory(cwd.value),"OWNER_NATIVE_TASK_EXEC_UNPROVEN");Variant account(sid),security(TaskSecurity(sid));Com<IRegisteredTask> task;
      // Create only; prevent Task Scheduler from adding a principal write ACE.
      ComOk(folder->RegisterTaskDefinition(taskName.value,definition.value,TASK_CREATE|TASK_DONT_ADD_PRINCIPAL_ACE,
        account.value,empty.value,TASK_LOGON_INTERACTIVE_TOKEN,security.value,task.Out()),"OWNER_NATIVE_TASK_CREATE_UNPROVEN");
      Text sd(TaskSecurity(sid));ComOk(task->SetSecurityDescriptor(sd.value,TASK_DONT_ADD_PRINCIPAL_ACE),"OWNER_NATIVE_TASK_SECURITY_UNPROVEN");
      Com<IRegisteredTask> readback;ComOk(folder->GetTask(taskName.value,readback.Out()),"OWNER_NATIVE_TASK_READBACK_UNPROVEN");
      ValidateTask(readback.value,launcher.String(),version,sid);
    }
    CoUninitialize();comInitialized=false;
    std::printf("SOVEREIGN_OWNER_OBSERVER_INSTALLED_V1={\"installed\":true,\"sourceHead\":\"%s\",\"taskDefinitionVerified\":true,\"compilerLaunched\":false,\"runtimeQualificationGranted\":false,\"custodyReleased\":false}\n",Ascii(Package::SourceHead).c_str());return 0;
  }catch(const std::exception& error){if(comInitialized)CoUninitialize();std::fprintf(stderr,"OWNER_OBSERVER_NATIVE_INSTALL_HELD:%s:%s\n",effect?"PARTIAL_ARTIFACTS_RETAINED":"NO_EFFECT",error.what());return 1;}
  catch(...){if(comInitialized)CoUninitialize();std::fprintf(stderr,"OWNER_OBSERVER_NATIVE_INSTALL_HELD:%s:UNKNOWN\n",effect?"PARTIAL_ARTIFACTS_RETAINED":"NO_EFFECT");return 1;}
}
#endif
