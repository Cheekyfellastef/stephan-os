// Disposable source harness only. No installer, task/profile mutation or
// protected image execution is linked into this fixture entrypoint.
#include "../SovereignOwnerObservationNativeSupportV1.h"
#include <cstdio>
using namespace OwnerObserverNativeV1;
struct AclPolicyCaseV1 {const char* Name;const wchar_t* Sddl;const unsigned char* Binary;size_t BinarySize;AclRole Role;bool Expected;};
// BEGIN SHARED ACL VECTORS V1
static const unsigned char AclPolicyBinaryV1_21[]={0x01,0x00,0x04,0x90,0x14,0x00,0x00,0x00,0x24,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x30,0x00,0x00,0x00,0x01,0x02,0x00,0x00,0x00,0x00,0x00,0x05,0x20,0x00,0x00,0x00,0x20,0x02,0x00,0x00,0x01,0x01,0x00,0x00,0x00,0x00,0x00,0x05,0x12,0x00,0x00,0x00,0x02,0x00,0x20,0x00,0x01,0x00,0x00,0x00,0x00,0x40,0x18,0x00,0x00,0x00,0x00,0x80,0x01,0x02,0x00,0x00,0x00,0x00,0x00,0x05,0x20,0x00,0x00,0x00,0x21,0x02,0x00,0x00};
static const AclPolicyCaseV1 AclPolicyCasesV1[]={
 {"package exact protected grants",L"O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;GRGX;;;BU)",nullptr,0,AclRole::ProtectedPackage,true},
 {"package system owner",L"O:SYG:SYD:P(A;;FA;;;SY)(A;;GRGX;;;BU)",nullptr,0,AclRole::ProtectedPackage,true},
 {"package empty protected DACL denies access",L"O:BAG:SYD:P",nullptr,0,AclRole::ProtectedPackage,true},
 {"package NULL DACL",L"O:BAG:SYD:NO_ACCESS_CONTROL",nullptr,0,AclRole::ProtectedPackage,false},
 {"package protected NULL DACL",L"O:BAG:SYD:PNO_ACCESS_CONTROL",nullptr,0,AclRole::ProtectedPackage,false},
 {"package missing DACL",L"O:BAG:SY",nullptr,0,AclRole::ProtectedPackage,false},
 {"package inherited unprotected safe grants",L"O:BAG:SYD:(A;ID;FA;;;BA)(A;ID;GRGX;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package untrusted owner",L"O:S-1-5-21-1-2-3-4G:SYD:P(A;;FA;;;BA)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package TrustedInstaller owner is not package authority",L"O:S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464G:SYD:P(A;;FA;;;BA)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user data write",L"O:BAG:SYD:P(A;;0x2;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user append write",L"O:BAG:SYD:P(A;;0x4;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user generic write",L"O:BAG:SYD:P(A;;GW;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user delete",L"O:BAG:SYD:P(A;;SD;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user DACL write",L"O:BAG:SYD:P(A;;WD;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user ownership write",L"O:BAG:SYD:P(A;;WO;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package user attribute write",L"O:BAG:SYD:P(A;;0x100;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package inherit-only untrusted writer",L"O:BAG:SYD:P(A;OICIIO;FA;;;CO)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package deny-only grants nothing",L"O:BAG:SYD:P(D;;FA;;;BU)(A;;FA;;;BA)",nullptr,0,AclRole::ProtectedPackage,true},
 {"package deny cannot excuse untrusted allow",L"O:BAG:SYD:P(D;;FA;;;BU)(A;;GW;;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package object ACE unsupported",L"O:BAG:SYD:P(OA;;GR;00000000-0000-0000-0000-000000000001;;BU)",nullptr,0,AclRole::ProtectedPackage,false},
 {"package callback ACE unsupported",L"O:BAG:SYD:P(XA;;GR;;;BU;(@User.Title == \"x\"))",nullptr,0,AclRole::ProtectedPackage,false},
 {"package audit flag unsupported",nullptr,AclPolicyBinaryV1_21,sizeof(AclPolicyBinaryV1_21),AclRole::ProtectedPackage,false},
 {"OS ancestor trusted inherited shape",L"O:S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464G:SYD:(A;ID;FA;;;BA)(A;OICIIO;FA;;;CO)(A;;GRGX;;;BU)",nullptr,0,AclRole::OsAncestor,true},
 {"OS ancestor permits sibling creation only",L"O:BAG:SYD:(A;;0x6;;;BU)",nullptr,0,AclRole::OsAncestor,true},
 {"OS ancestor forbids delete-child",L"O:BAG:SYD:(A;;0x40;;;BU)",nullptr,0,AclRole::OsAncestor,false},
 {"OS ancestor forbids generic write",L"O:BAG:SYD:(A;;GW;;;BU)",nullptr,0,AclRole::OsAncestor,false},
 {"OS ancestor NULL DACL",L"O:BAG:SYD:NO_ACCESS_CONTROL",nullptr,0,AclRole::OsAncestor,false},
 {"OS ancestor unsupported inherit-only object ACE",L"O:BAG:SYD:(OA;IO;GR;00000000-0000-0000-0000-000000000001;;BU)",nullptr,0,AclRole::OsAncestor,false},
 {"OS tool trusted inherited shape",L"O:S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464G:SYD:(A;ID;FA;;;SY)(A;ID;FA;;;BA)(A;ID;GRGX;;;BU)(A;OICIIO;FA;;;CO)",nullptr,0,AclRole::TrustedDependency,true},
 {"OS tool inherited users read",L"O:BAG:SYD:(A;ID;GRGX;;;BU)(A;ID;FA;;;BA)",nullptr,0,AclRole::TrustedDependency,true},
 {"OS tool untrusted effective write",L"O:BAG:SYD:(A;ID;0x2;;;BU)",nullptr,0,AclRole::TrustedDependency,false},
 {"OS tool NULL DACL",L"O:BAG:SYD:NO_ACCESS_CONTROL",nullptr,0,AclRole::TrustedDependency,false},
 {"OS tool missing DACL",L"O:BAG:SY",nullptr,0,AclRole::TrustedDependency,false},
 {"OS tool object inherit-only unsupported",L"O:BAG:SYD:(OA;IO;GR;00000000-0000-0000-0000-000000000001;;BU)",nullptr,0,AclRole::TrustedDependency,false},
 {"OS tool callback deny unsupported",L"O:BAG:SYD:(XD;;FA;;;BU;(@User.Title == \"x\"))",nullptr,0,AclRole::TrustedDependency,false},
 {"unknown role never falls through",L"O:BAG:SYD:P(A;;FA;;;BA)",nullptr,0,static_cast<AclRole>(99),false},
};
// END SHARED ACL VECTORS V1
void CheckAclPolicyCasesV1() {
  for(const auto& row:AclPolicyCasesV1){
    LocalMemory descriptor;bool accepted=false;
    bool parsed=false;
    if(row.Sddl)parsed=ConvertStringSecurityDescriptorToSecurityDescriptorW(row.Sddl,SDDL_REVISION_1,
      reinterpret_cast<PSECURITY_DESCRIPTOR*>(&descriptor.value),nullptr)!=FALSE;
    else {
      Require(row.Binary && row.BinarySize>=20 && row.BinarySize<=4096,"FIXTURE_ACL_BINARY_BOUND");
      descriptor.value=LocalAlloc(LMEM_FIXED,row.BinarySize);Require(descriptor.value!=nullptr,"FIXTURE_ACL_BINARY_ALLOCATION");
      std::memcpy(descriptor.value,row.Binary,row.BinarySize);parsed=true;
    }
    Require(parsed,"FIXTURE_ACL_DESCRIPTOR_PARSE_FAILED");
    try{CheckSecurityDescriptor(descriptor.value,row.Role);accepted=true;}catch(const Failure&){}
    if(accepted!=row.Expected){std::fprintf(stderr,"ACL_VECTOR_MISMATCH:%s\n",row.Name);throw Failure("FIXTURE_ACL_POLICY_VECTOR_FAILED");}
  }
}
int wmain(int argc,wchar_t**) {
  try {
    RequireSupportedOs();
    auto self=ModulePath();Require(argc==1,"FIXTURE_ZERO_ARGUMENTS_REQUIRED");
    const bool childImage=self.find(L"owner-observer-native-child-fixture.exe")!=std::wstring::npos;
    const bool deadlineImage=self.find(L"owner-observer-native-deadline-fixture.exe")!=std::wstring::npos;
    const bool ownDeadlineImage=self.find(L"owner-observer-native-own-deadline-fixture.exe")!=std::wstring::npos;
    if(!childImage && !deadlineImage && !ownDeadlineImage){
        Require(self.find(L"owner-observer-native-fixtures.exe")!=std::wstring::npos,"FIXTURE_PARENT_PATH_UNPROVEN");
        CheckAclPolicyCasesV1();
        const unsigned char abc[]{'a','b','c'};
        Require(Sha256(abc,sizeof(abc))=="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad","FIXTURE_HASH_VECTOR_FAILED");
        bool redirected=false;
        try{Pins links;links.PinDirectories(Parent(self)+L"\\fixture-junction\\blocked",false);}
        catch(const Failure& failure){redirected=std::string(failure.what())=="OWNER_NATIVE_FILE_TYPE_UNPROVEN";}
        Require(redirected,"FIXTURE_REPARSE_NOT_REFUSED");
        auto parent=Parent(self)+L"\\pinned-fixture-parent",file=parent+L"\\marker.txt";
        Require(CreateDirectoryW(parent.c_str(),nullptr)!=FALSE,"FIXTURE_PARENT_COLLISION");
        {Handle marker(CreateFileW(file.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr));
          Require(marker.Valid(),"FIXTURE_FILE_CREATE_FAILED");DWORD written=0;
          Require(WriteFile(marker.value,abc,sizeof(abc),&written,nullptr) && written==sizeof(abc),"FIXTURE_FILE_WRITE_FAILED");}
        {
          Pins retained;retained.PinDirectories(file,false);auto pin=retained.PinFile(file,4096,false);
          Require(Sha256(ReadPinned(pin,4096))==Sha256(abc,sizeof(abc)),"FIXTURE_PIN_READ_FAILED");
          Require(!MoveFileExW(parent.c_str(),(parent+L"-moved").c_str(),0),"FIXTURE_PARENT_RENAME_NOT_DENIED");
          Handle writer(CreateFileW(file.c_str(),GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,0,nullptr));
          Require(!writer.Valid(),"FIXTURE_PINNED_WRITE_NOT_DENIED");
          if(CreateHardLinkW((parent+L"\\alias.txt").c_str(),file.c_str(),nullptr)){
            bool alias=false;try{ReadPinned(pin,4096);}catch(const Failure& failure){alias=std::string(failure.what())=="OWNER_NATIVE_FILE_BOUND_UNPROVEN";}
            Require(alias,"FIXTURE_HARDLINK_NOT_REFUSED");
          }
        }
        Pins preflight;PinExistingProtectedObserverAncestors(preflight);
        SetEnvironmentVariableW(L"STEPHANOS_NATIVE_FIXTURE_PARENT",L"1");
        SetEnvironmentVariableW(L"COR_ENABLE_PROFILING",L"1");
        SetEnvironmentVariableW(L"DOTNET_STARTUP_HOOKS",L"C:\\untrusted-fixture-only.dll");
        // The child cannot rely on inherited environment to select a mode.
        // A distinct, source-owned copy name selects its harmless child path.
        auto child=Parent(self)+L"\\owner-observer-native-child-fixture.exe";
        Require(CopyFileW(self.c_str(),child.c_str(),TRUE)!=FALSE,"FIXTURE_CHILD_COPY_COLLISION");
        DWORD code=RunObserverInJob(child,Parent(self),2000);
        Require(code==0,"FIXTURE_CHILD_FAILED");
        auto delayed=Parent(self)+L"\\owner-observer-native-deadline-fixture.exe";
        Require(CopyFileW(self.c_str(),delayed.c_str(),TRUE)!=FALSE,"FIXTURE_CHILD_COPY_COLLISION");
        bool bounded=false;auto begin=GetTickCount64();
        try{RunObserverInJob(delayed,Parent(self),700);}catch(const Failure& failure){
          bounded=std::string(failure.what())=="OWNER_NATIVE_CHILD_DEADLINE";
        }
        Require(bounded && GetTickCount64()-begin<1500,"FIXTURE_DEADLINE_CLEANUP_UNPROVEN");
        auto ownDelayed=Parent(self)+L"\\owner-observer-native-own-deadline-fixture.exe";
        Require(CopyFileW(self.c_str(),ownDelayed.c_str(),TRUE)!=FALSE,"FIXTURE_CHILD_COPY_COLLISION");
        Require(RunObserverInJob(ownDelayed,Parent(self),2000)==124,"FIXTURE_SELF_DEADLINE_UNPROVEN");
        std::printf("OWNER_OBSERVER_NATIVE_FIXTURES_PASS\n");return 0;
    }
    Require(childImage || deadlineImage || ownDeadlineImage,"FIXTURE_CHILD_PATH_UNPROVEN");
    Require(GetEnvironmentVariableW(L"COR_ENABLE_PROFILING",nullptr,0)==0
      && GetEnvironmentVariableW(L"DOTNET_STARTUP_HOOKS",nullptr,0)==0
      && GetEnvironmentVariableW(L"STEPHANOS_NATIVE_FIXTURE_PARENT",nullptr,0)==0,"FIXTURE_INHERITED_ENVIRONMENT");
    HANDLE job=nullptr;BOOL inJob=FALSE;Require(IsProcessInJob(GetCurrentProcess(),job,&inJob) && inJob,"FIXTURE_CHILD_JOB_MISSING");
    if(deadlineImage){Sleep(5000);return 99;}
    if(ownDeadlineImage){auto ownDeadline=StartOwnProcessDeadline(75);Sleep(5000);return 98;}
    STARTUPINFOW startup{};startup.cb=sizeof(startup);PROCESS_INFORMATION pi{};std::wstring command=L"\""+self+L"\"";
    BOOL started=CreateProcessW(self.c_str(),&command[0],nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,Parent(self).c_str(),&startup,&pi);
    if(started){CloseHandle(pi.hThread);CloseHandle(pi.hProcess);throw Failure("FIXTURE_DESCENDANT_ESCAPED_LIMIT");}
    return 0;
  }catch(const std::exception& error){std::fprintf(stderr,"OWNER_NATIVE_FIXTURE_HELD:%s\n",error.what());return 1;}
}
