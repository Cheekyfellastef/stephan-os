#include "SovereignOwnerObservationNativeSupportV1.h"
#include <cstdio>

namespace Package=SovereignOwnerObservationPackageV1;
using namespace OwnerObserverNativeV1;

#ifndef SOVEREIGN_OWNER_OBSERVER_NATIVE_FIXTURE
int wmain(int argc,wchar_t**) {
  try {
    Require(argc==1,"OWNER_NATIVE_LAUNCH_ZERO_ARGUMENTS_REQUIRED");RequireSupportedOs();
    Require(SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32)!=FALSE,"OWNER_NATIVE_DLL_POLICY_UNPROVEN");
    CheckOperator(Package::OperatorSid);
    const std::wstring version=std::wstring(L"C:\\Program Files\\Stephanos\\SovereignOwnerObserverV1\\")+Package::SourceHead;
    const auto launcher=version+L"\\observer-launcher.exe",observer=version+L"\\observer.exe";
    Require(SamePath(ModulePath(),launcher),"OWNER_NATIVE_LAUNCH_IMAGE_UNPROVEN");
    Pins pins;
    auto selfHash=PinHash(pins,launcher,8u*1024u*1024u,true);
    Require(PinHash(pins,observer,8u*1024u*1024u,true)==Package::ObserverSha256,"OWNER_NATIVE_OBSERVER_IMAGE_CHANGED");
    Require(ReadText(pins,version+L"\\installation.json",16384,true)
      ==Receipt(Package::SourceHead,Package::SourceTree,Package::OperatorSid,Package::ObserverSha256,selfHash,Package::ManifestSha256),
      "OWNER_NATIVE_INSTALLATION_BINDING_UNPROVEN");
    // Parent/image/receipt handles remain live through the exact child's end.
    DWORD code=RunObserverInJob(observer,version);
    Require(code==0,"OWNER_NATIVE_OBSERVER_FAILED");return 0;
  }catch(const std::exception& error){std::fprintf(stderr,"OWNER_OBSERVER_NATIVE_LAUNCH_HELD:%s\n",error.what());return 1;}
  catch(...){std::fprintf(stderr,"OWNER_OBSERVER_NATIVE_LAUNCH_HELD:UNKNOWN\n");return 1;}
}
#endif
