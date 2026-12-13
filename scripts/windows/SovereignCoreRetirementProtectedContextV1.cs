// Fixed Core package/source/parent and canonical coordination adapter. This
// does not create a lease, qualify an action, authenticate operator consent or
// replace the existing qualified caller's original request/owner correlation.
namespace Stephanos.Sovereign.CoreRetirement {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.IO;
  using System.Reflection;
  using System.Runtime.InteropServices;
  using System.Security.Principal;
  using System.Text;
  using System.Text.RegularExpressions;
  using System.Web.Script.Serialization;
  using Microsoft.Win32.SafeHandles;
  using Stephanos.Sovereign.OwnerObservation;

  internal sealed class CoreRetirementProtectedContextV1 : IDisposable,ICoreRetirementEvidenceV1 {
    internal const string Selector="CURRENT_FIXED_PREBOOT_LOCK_WITH_EXPECTED_BYTES";
    internal static readonly string[] RequiredSourcePaths={
      "scripts/windows/SovereignOwnerObservationNativeV1.cs","scripts/windows/SovereignOwnerObservationIdentityV1.cs","scripts/windows/SovereignOwnerObservationPipeV1.cs",
      "scripts/windows/SovereignOwnerObservationNativeSupportV1.h","scripts/windows/StephanosCoreLockRecoveryV1.cs","scripts/windows/SovereignCoreLockRetirementGuardV1.cs",
      "scripts/windows/SovereignCoreRetirementProtectedContextV1.cs","scripts/windows/SovereignCoreLockRetirementBootstrapV1.cpp","scripts/sovereign-core-retirement-artifact-v1.mjs",
      "scripts/build-sovereign-core-retirement-artifacts-v1.mjs","scripts/windows/build-sovereign-core-retirement-native-v1.ps1","scripts/windows/build-sovereign-owner-observer-native-v1.ps1",
      "shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs"
    };
    readonly List<IDisposable> pins=new List<IDisposable>();readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=4194304,RecursionLimit=10};
    Dictionary<string,object> manifest,receipt;ObserverSourceMemberV1[] members;RetainedProcessV1 self,parent;CoreRetirementOriginalOwnerFenceV1 owner;
    string manifestHash,sourceRoot,head,tree,sid,packageRoot,boot;DateTime prepared,expires;bool disposed;
    internal string FixedLockPath{get;private set;}
    internal string ArchiveRoot{get{return Path.Combine(packageRoot,"retired");}}
    internal string SourceHead{get{return head;}}internal string SourceTree{get{return tree;}}internal string OperatorSid{get{return sid;}}
    internal DateTime PreparedAtUtc{get{return prepared;}}internal DateTime ExpiresAtUtc{get{return expires;}}
    internal bool IsFixture{get{
#if CORE_RETIREMENT_FIXTURE_V1
      return Field(manifest,"SchemaVersion")=="stephanos.core-retirement-manifest.fixture.v1";
#else
      return false;
#endif
    }}
    [StructLayout(LayoutKind.Sequential)]internal struct Info {
      internal uint Attributes;internal System.Runtime.InteropServices.ComTypes.FILETIME Created,Accessed,Written;internal uint Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]internal static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]internal static extern bool GetFileInformationByHandle(SafeFileHandle handle,out Info info);
    static void Require(bool value,string code){CoreRetirementPolicyV1.Require(value,code);}
    internal static string Identity(Info info){return info.Volume.ToString("x8")+":"+info.IndexHigh.ToString("x8")+info.IndexLow.ToString("x8");}
    internal static Info Inspect(SafeFileHandle handle,bool directory){Info info=new Info();Require(!handle.IsInvalid && GetFileInformationByHandle(handle,out info) && (info.Attributes&0x400)==0 && ((info.Attributes&0x10)!=0)==directory && (directory||info.Links==1),"CORE_CONTEXT_OBJECT_UNPROVEN");return info;}
    internal static byte[] Bytes(FileStream stream,int maximum){Require(stream.Length>0 && stream.Length<=maximum,"CORE_CONTEXT_READ_BOUND");stream.Position=0;var bytes=new byte[(int)stream.Length];int offset=0;while(offset<bytes.Length){int read=stream.Read(bytes,offset,bytes.Length-offset);Require(read>0,"CORE_CONTEXT_READ_UNPROVEN");offset+=read;}Require(stream.ReadByte()==-1,"CORE_CONTEXT_READ_CHANGED");return bytes;}
    static string Text(byte[] bytes){return new UTF8Encoding(false,true).GetString(bytes);}
    internal static Dictionary<string,object> Object(JavaScriptSerializer json,byte[] bytes,string[] keys,bool newline){
      string raw=Text(bytes);var value=json.DeserializeObject(raw) as Dictionary<string,object>;Require(value!=null && value.Count==keys.Length,"CORE_CONTEXT_CLOSED_SCHEMA_REQUIRED");
      var parts=new List<string>();foreach(string key in keys){Require(value.ContainsKey(key),"CORE_CONTEXT_CLOSED_SCHEMA_REQUIRED");parts.Add(json.Serialize(key)+":"+json.Serialize(value[key]));}
      Require(raw=="{"+String.Join(",",parts.ToArray())+"}"+(newline?"\n":""),"CORE_CONTEXT_NONCANONICAL_JSON");return value;
    }
    internal static string Field(Dictionary<string,object> row,string key){object value;Require(row.TryGetValue(key,out value)&&value is string,"CORE_CONTEXT_FIELD_TYPE");return (string)value;}
    internal static int Integer(Dictionary<string,object> row,string key){object value;Require(row.TryGetValue(key,out value)&&value is int,"CORE_CONTEXT_FIELD_TYPE");return (int)value;}
    static bool Hex(string value,int length){return Regex.IsMatch(value??"","\\A[a-f0-9]{"+length+"}\\z",RegexOptions.CultureInvariant);}
    static DateTime Time(string value){DateTime result;Require(Regex.IsMatch(value??"","\\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z\\z") && DateTime.TryParseExact(value,"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.AssumeUniversal|System.Globalization.DateTimeStyles.AdjustToUniversal,out result),"CORE_CONTEXT_TIME_UNPROVEN");return DateTime.ParseExact(value,"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.AssumeUniversal|System.Globalization.DateTimeStyles.AdjustToUniversal);}
    void Parents(string file,bool package){var paths=new Stack<string>();for(string p=Path.GetDirectoryName(Path.GetFullPath(file));!String.IsNullOrEmpty(p);p=Path.GetDirectoryName(p))paths.Push(p);while(paths.Count>0){string p=paths.Pop();var handle=CreateFileW(p,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);pins.Add(handle);Inspect(handle,true);if(package)CheckPackageAcl(p,true);}}
    void CheckPackageAcl(string path,bool directory){
      var acl=directory?(System.Security.AccessControl.FileSystemSecurity)Directory.GetAccessControl(path):File.GetAccessControl(path);
#if CORE_RETIREMENT_FIXTURE_V1
      if(Field(manifest,"SchemaVersion")=="stephanos.core-retirement-manifest.fixture.v1"){
        if(path==packageRoot||path.StartsWith(packageRoot+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))Require(acl.AreAccessRulesProtected && acl.GetOwner(typeof(SecurityIdentifier)).Value==sid,"CORE_FIXTURE_PACKAGE_ACL_UNPROVEN");return;
      }
#endif
      OwnerObservationAclPolicyV1.VerifyFileSystem(acl,(path==@"C:\"||path==@"C:\Program Files")?"os-ancestor":"package");
    }
    byte[] Read(string path,int maximum,bool package){Parents(path,package);var handle=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);pins.Add(handle);var info=Inspect(handle,false);Require(info.SizeHigh==0 && info.SizeLow>0 && info.SizeLow<=maximum,"CORE_CONTEXT_READ_BOUND");var stream=new FileStream(handle,FileAccess.Read);pins.Add(stream);if(package)CheckPackageAcl(path,false);return Bytes(stream,maximum);}
    void CheckSource(){
      Require(Text(Read(Path.Combine(sourceRoot,@".git\HEAD"),4096,false)).TrimEnd('\r','\n')=="ref: refs/heads/main" &&
        Text(Read(Path.Combine(sourceRoot,@".git\refs\heads\main"),4096,false)).TrimEnd('\r','\n')==head &&
        Text(Read(Path.Combine(sourceRoot,@".git\refs\remotes\origin\main"),4096,false)).TrimEnd('\r','\n')==head,"CORE_CONTEXT_CURRENT_MAIN_UNPROVEN");
      foreach(var member in members)Require(CoreRetirementPolicyV1.Digest(Read(Path.Combine(sourceRoot,member.Path.Replace('/',Path.DirectorySeparatorChar)),2097152,false))==member.Sha256,"CORE_CONTEXT_SOURCE_CHANGED");
    }
    internal static CoreRetirementProtectedContextV1 Open(){var value=new CoreRetirementProtectedContextV1();try{value.Initialize();return value;}catch{value.Dispose();throw;}}
    void Initialize(){
      byte[] data;using(var resource=Assembly.GetExecutingAssembly().GetManifestResourceStream("Stephanos.CoreRetirement.ManifestV1")){
        Require(resource!=null && resource.Length>0 && resource.Length<=4194304,"CORE_CONTEXT_EMBEDDED_MANIFEST_REQUIRED");data=new byte[(int)resource.Length];int offset=0;while(offset<data.Length){int n=resource.Read(data,offset,data.Length-offset);Require(n>0,"CORE_CONTEXT_MANIFEST_READ_UNPROVEN");offset+=n;}}
      manifestHash=CoreRetirementPolicyV1.Digest(data);
      manifest=Object(json,data,new[]{"SchemaVersion","SourceHead","SourceTree","OperatorSid","PackageNonce","PreparedAtUtc","ExpiresAtUtc","SelectorPolicy","ProvenanceGoalId","ProvenanceParentGoalId","SourceRoot","BootstrapPath","ProtectedRoot","OriginalSourceFence","Files","SourceProof","SourceProofSha256"},false);
      head=Field(manifest,"SourceHead");tree=Field(manifest,"SourceTree");sid=Field(manifest,"OperatorSid");sourceRoot=Field(manifest,"SourceRoot");packageRoot=Field(manifest,"ProtectedRoot");
      string nonce=Field(manifest,"PackageNonce");Require(Hex(head,40)&&Hex(tree,40)&&Hex(nonce,32)&&Regex.IsMatch(sid,"\\AS-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+\\z")&&Field(manifest,"SelectorPolicy")==Selector && Integer(manifest,"ProvenanceGoalId")==2961&&Integer(manifest,"ProvenanceParentGoalId")==2002,"CORE_CONTEXT_MANIFEST_BINDING_UNPROVEN");
      prepared=Time(Field(manifest,"PreparedAtUtc"));expires=Time(Field(manifest,"ExpiresAtUtc"));Require(expires>prepared&&(expires-prepared).TotalMinutes<=15,"CORE_CONTEXT_WINDOW_UNPROVEN");
      bool fixture=false;
#if CORE_RETIREMENT_FIXTURE_V1
      fixture=Field(manifest,"SchemaVersion")=="stephanos.core-retirement-manifest.fixture.v1";
#endif
      Require(fixture||Field(manifest,"SchemaVersion")=="stephanos.core-retirement-manifest.v1","CORE_CONTEXT_ROLE_UNPROVEN");
      Require(fixture||(sourceRoot==NativeOwnerObservationV1.SourceRoot && packageRoot==@"C:\Program Files\Stephanos\CoreRetirementV1\"+head+"-"+nonce &&
        Field(manifest,"BootstrapPath")==@"C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-"+head+"-"+nonce+@"\core-retirement-bootstrap.exe"),"CORE_CONTEXT_FIXED_PATHS_UNPROVEN");
      if(fixture)Require(Path.GetFileName(sourceRoot).StartsWith("stph-core-entry-fixture-",StringComparison.Ordinal)&&Path.GetFullPath(sourceRoot)==sourceRoot && Path.GetDirectoryName(packageRoot)==sourceRoot,"CORE_CONTEXT_FIXTURE_CONTAINMENT_UNPROVEN");
      using(var identity=WindowsIdentity.GetCurrent())Require(identity.User!=null && identity.User.Value==sid && identity.ImpersonationLevel==TokenImpersonationLevel.None,"CORE_CONTEXT_ACTUAL_OPERATOR_UNPROVEN");
      var files=manifest["Files"] as object[];Require(files!=null&&files.Length==RequiredSourcePaths.Length,"CORE_CONTEXT_COMPLETE_CLOSURE_REQUIRED");
      members=new ObserverSourceMemberV1[files.Length];var seen=new HashSet<string>(StringComparer.Ordinal);string previous="";
      for(int i=0;i<files.Length;i++){var row=files[i] as Dictionary<string,object>;Require(row!=null&&row.Count==3&&row.ContainsKey("Path")&&row.ContainsKey("GitBlobSha")&&row.ContainsKey("Sha256"),"CORE_CONTEXT_SOURCE_MEMBER_REQUIRED");
        string path=Field(row,"Path");Require(Array.IndexOf(RequiredSourcePaths,path)>=0&&seen.Add(path)&&(i==0||StringComparer.Ordinal.Compare(previous,path)<0)&&Hex(Field(row,"GitBlobSha"),40)&&Hex(Field(row,"Sha256"),64),"CORE_CONTEXT_SOURCE_MEMBER_UNPROVEN");previous=path;members[i]=new ObserverSourceMemberV1{Path=path,GitBlobSha=Field(row,"GitBlobSha"),Sha256=Field(row,"Sha256")};}
      string raw=Field(manifest,"SourceProof");Require(CoreRetirementPolicyV1.Digest(Encoding.ASCII.GetBytes(raw))==Field(manifest,"SourceProofSha256"),"CORE_CONTEXT_SOURCE_PROOF_CHANGED");
      var proof=ObserverGitSourceProofV1.Verify(raw,head,members);Require(proof.Tree==tree,"CORE_CONTEXT_SOURCE_TREE_UNPROVEN");CheckSource();
      receipt=Object(json,Read(Path.Combine(packageRoot,"installation.json"),16384,true),new[]{"SchemaVersion","SourceHead","SourceTree","OperatorSid","PackageNonce","ManifestSha256","GuardSha256","BootstrapSha256","BootstrapPath","BootstrapProcessId","BootstrapBirthFileTime","BootstrapBootGuid"},false);
      Require(Field(receipt,"SchemaVersion")=="stephanos.core-retirement-installation.v1"&&Field(receipt,"SourceHead")==head&&Field(receipt,"SourceTree")==tree&&Field(receipt,"OperatorSid")==sid&&Field(receipt,"PackageNonce")==nonce&&Field(receipt,"ManifestSha256")==manifestHash&&Field(receipt,"BootstrapPath")==Field(manifest,"BootstrapPath"),"CORE_CONTEXT_RECEIPT_BINDING_UNPROVEN");
      self=NativeOwnerObservationV1.Retain((uint)Process.GetCurrentProcess().Id,sid);parent=NativeOwnerObservationV1.Retain(NativeOwnerObservationV1.ParentPid(self.Handle),sid);
      Require(String.Equals(self.Image,Path.Combine(packageRoot,"core-retirement-guard.exe"),StringComparison.OrdinalIgnoreCase)&&NativeOwnerObservationV1.Arguments(NativeOwnerObservationV1.ReadCommand(self.Handle)).Length==1&&
        String.Equals(parent.Image,Field(manifest,"BootstrapPath"),StringComparison.OrdinalIgnoreCase)&&NativeOwnerObservationV1.Arguments(NativeOwnerObservationV1.ReadCommand(parent.Handle)).Length==1&&parent.Pid==(uint)Integer(receipt,"BootstrapProcessId")&&parent.Birth.ToString(System.Globalization.CultureInfo.InvariantCulture)==Field(receipt,"BootstrapBirthFileTime")&&parent.Birth<=self.Birth,"CORE_CONTEXT_KERNEL_PARENT_UNPROVEN");
      Require(CoreRetirementPolicyV1.Digest(Read(self.Image,8388608,true))==Field(receipt,"GuardSha256")&&CoreRetirementPolicyV1.Digest(Read(parent.Image,16777216,false))==Field(receipt,"BootstrapSha256"),"CORE_CONTEXT_LOADED_IMAGES_UNPROVEN");
      Require(fixture?(NativeOwnerObservationV1.LimitedOperator(self.Handle,sid,true)&&NativeOwnerObservationV1.LimitedOperator(parent.Handle,sid,true)):(NativeOwnerObservationV1.HighOperator(self.Handle,sid)&&NativeOwnerObservationV1.HighOperator(parent.Handle,sid)),"CORE_CONTEXT_PARENT_TOKEN_UNPROVEN");
      self.HighOperatorRequired=!fixture;parent.HighOperatorRequired=!fixture;boot=NativeOwnerObservationV1.Boot();Require(boot==Field(receipt,"BootstrapBootGuid"),"CORE_CONTEXT_BOOT_UNPROVEN");
      string profile=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);Require(!String.IsNullOrEmpty(profile),"CORE_CONTEXT_OPERATOR_PROFILE_UNPROVEN");
      FixedLockPath=fixture?Path.Combine(sourceRoot,@"fixture-state\stephanos-core-daemon.lock.json"):Path.Combine(profile,@"AppData\Local\Stephanos\stephanos-core-daemon.lock.json");
      string workspace=fixture?Path.Combine(sourceRoot,"fixture-workspace"):Path.Combine(profile,@"Documents\Stephanos-openclaw-workspace");
      owner=new CoreRetirementOriginalOwnerFenceV1(workspace,sid,manifest["OriginalSourceFence"] as Dictionary<string,object>);AssertSource(null);
    }
    void VerifyParticipants(){NativeOwnerObservationV1.RevalidateOwner(self,sid);NativeOwnerObservationV1.RevalidateOwner(parent,sid);Require(NativeOwnerObservationV1.ParentPid(self.Handle)==parent.Pid,"CORE_CONTEXT_PARENT_CHANGED");
#if CORE_RETIREMENT_FIXTURE_V1
      if(IsFixture)Require(NativeOwnerObservationV1.LimitedOperator(self.Handle,sid,true)&&NativeOwnerObservationV1.LimitedOperator(parent.Handle,sid,true),"CORE_FIXTURE_PARTICIPANT_TOKEN_CHANGED");
#endif
    }
    public void AssertSource(CoreRetirementIncidentV1 incident){Require(!disposed,"CORE_CONTEXT_DISPOSED");var stamp=CoreRetirementBootV1.Read();Require(stamp.Guid==boot&&stamp.NowUtc>=prepared&&stamp.NowUtc<=expires,"CORE_CONTEXT_SOURCE_WINDOW_OR_BOOT_CHANGED");
      VerifyParticipants();
      owner.Revalidate();CheckSource();if(incident!=null)Require(incident.CurrentHead==head&&incident.CurrentTree==tree&&incident.OperatorSid==sid,"CORE_CONTEXT_INCIDENT_SOURCE_CHANGED");}
    internal void VerifyCommitBoundary(){
      Require(!disposed,"CORE_CONTEXT_DISPOSED");var stamp=CoreRetirementBootV1.Read();Require(stamp.Guid==boot&&stamp.NowUtc>=prepared&&stamp.NowUtc<=expires,"CORE_CONTEXT_SOURCE_WINDOW_OR_BOOT_CHANGED");
      VerifyParticipants();owner.Revalidate();
    }
    internal void BeforeCommitFixtureGate(){
#if CORE_RETIREMENT_FIXTURE_V1
      if(IsFixture){string gate=Path.Combine(sourceRoot,"fixture-before-commit.gate");if(File.Exists(gate)){
        using(var ready=new FileStream(Path.Combine(sourceRoot,"fixture-before-commit.ready"),FileMode.CreateNew,FileAccess.Write,FileShare.Read)){
          byte[] marker=Encoding.ASCII.GetBytes("COMPILE_BOUND_TIMING_FIXTURE;processCensus=CONTROLLED;runtimeQualified=false");ready.Write(marker,0,marker.Length);ready.Flush(true);}
        var clock=Stopwatch.StartNew();while(File.Exists(gate)&&clock.ElapsedMilliseconds<12000)System.Threading.Thread.Sleep(20);
        Require(!File.Exists(gate),"CORE_FIXTURE_FINAL_GATE_DEADLINE");
      }}
#endif
    }
    public ICoreRetirementCaptureV1 Capture(int internallyParsedOldPid){
#if CORE_RETIREMENT_FIXTURE_V1
      if(Field(manifest,"SchemaVersion")=="stephanos.core-retirement-manifest.fixture.v1")return new CoreRetirementEntryFixtureCaptureV1(internallyParsedOldPid);
#endif
      return new CoreRetirementNativeCaptureV1(sid,internallyParsedOldPid);
    }
    public void Dispose(){disposed=true;if(owner!=null)owner.Dispose();if(parent!=null)parent.Dispose();if(self!=null)self.Dispose();for(int i=pins.Count-1;i>=0;i--)pins[i].Dispose();pins.Clear();}
  }
  internal sealed class CoreRetirementOriginalOwnerFenceV1 : IDisposable {
    readonly List<IDisposable> pins=new List<IDisposable>();readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=65536,RecursionLimit=8};
    readonly string directory,ownerPath,leasePath,directoryId,ownerId,sid,leaseSelector;readonly Dictionary<string,object> expected;readonly SafeFileHandle directoryHandle;
    readonly FileStream ownerStream,leaseStream;readonly string leaseId;readonly RetainedProcessV1 process;bool disposed;
    static void Require(bool value,string code){CoreRetirementPolicyV1.Require(value,code);}
    static string Field(Dictionary<string,object> row,string key){return CoreRetirementProtectedContextV1.Field(row,key);}
    static int Number(Dictionary<string,object> row,string key){return CoreRetirementProtectedContextV1.Integer(row,key);}
    SafeFileHandle Open(string path,bool isDirectory){
      // Directory pins deny namespace reuse. The leaf allows marker unlink
      // and metadata heartbeat, so genuine owner loss remains observable.
      var handle=CoreRetirementProtectedContextV1.CreateFileW(path,0x80000000,isDirectory?3u:5u,IntPtr.Zero,3,isDirectory?0x02200000u:0x00200000u,IntPtr.Zero);
      pins.Add(handle);CoreRetirementProtectedContextV1.Inspect(handle,isDirectory);return handle;
    }
    static string Id(SafeFileHandle handle,bool directory){return CoreRetirementProtectedContextV1.Identity(CoreRetirementProtectedContextV1.Inspect(handle,directory));}
    Dictionary<string,object> ReadOwner(FileStream stream){return CoreRetirementProtectedContextV1.Object(json,CoreRetirementProtectedContextV1.Bytes(stream,4096),new[]{"schemaVersion","token","pid","hostname","acquiredAtUtc","processStartedAtUtc"},true);}
    internal CoreRetirementOriginalOwnerFenceV1(string workspace,string operatorSid,Dictionary<string,object> selector){
      Require(selector!=null&&selector.Count==2&&selector.ContainsKey("ownership")&&selector.ContainsKey("sourceLeaseSha256"),"CORE_ORIGINAL_SOURCE_FENCE_MISSING");
      sid=operatorSid;leaseSelector=Field(selector,"sourceLeaseSha256");var ownership=selector["ownership"] as Dictionary<string,object>;
      Require(ownership!=null&&ownership.Count==4&&ownership.ContainsKey("directoryPath")&&ownership.ContainsKey("ownerFileName")&&ownership.ContainsKey("directoryIdentity")&&ownership.ContainsKey("record"),"CORE_ORIGINAL_SOURCE_SELECTOR_UNPROVEN");
      directory=Path.Combine(workspace,@"status\source-mutation-lease-operation.lock");Require(Field(ownership,"directoryPath")==directory,"CORE_ORIGINAL_SOURCE_FIXED_NAMESPACE_REQUIRED");
      expected=ownership["record"] as Dictionary<string,object>;var identity=ownership["directoryIdentity"] as Dictionary<string,object>;
      Require(expected!=null&&expected.Count==6&&identity!=null&&identity.Count==2,"CORE_ORIGINAL_SOURCE_SELECTOR_UNPROVEN");
      string token=Field(expected,"token");int pid=Number(expected,"pid");Require(pid>0&&Regex.IsMatch(token,"\\A"+pid+"-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\z")&&Field(expected,"schemaVersion")=="stephanos.execution-receipt-lock.v1"&&Field(ownership,"ownerFileName")=="owner-"+token+".json","CORE_ORIGINAL_SOURCE_TOKEN_UNPROVEN");
      ownerPath=Path.Combine(directory,Field(ownership,"ownerFileName"));leasePath=Path.Combine(workspace,@"status\source-mutation-lease-current.json");
      try{
        var parents=new Stack<string>();for(string p=directory;!String.IsNullOrEmpty(p);p=Path.GetDirectoryName(p))parents.Push(p);while(parents.Count>0)Open(parents.Pop(),true);
        directoryHandle=Open(directory,true);var info=CoreRetirementProtectedContextV1.Inspect(directoryHandle,true);directoryId=CoreRetirementProtectedContextV1.Identity(info);
        ulong index=((ulong)info.IndexHigh<<32)|info.IndexLow;Require(Field(identity,"dev")==info.Volume.ToString(System.Globalization.CultureInfo.InvariantCulture)&&Field(identity,"ino")==index.ToString(System.Globalization.CultureInfo.InvariantCulture),"CORE_ORIGINAL_SOURCE_DIRECTORY_IDENTITY_CHANGED");
        var handle=Open(ownerPath,false);ownerId=Id(handle,false);ownerStream=new FileStream(handle,FileAccess.Read);pins.Add(ownerStream);
        Require(json.Serialize(ReadOwner(ownerStream))==json.Serialize(expected),"CORE_ORIGINAL_SOURCE_OWNER_RECORD_CHANGED");
        process=NativeOwnerObservationV1.Retain((uint)pid,sid);
        DateTime acquired,started;Require(DateTime.TryParse(Field(expected,"acquiredAtUtc"),System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.AdjustToUniversal|System.Globalization.DateTimeStyles.AssumeUniversal,out acquired)&&
          DateTime.TryParse(Field(expected,"processStartedAtUtc"),System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.AdjustToUniversal|System.Globalization.DateTimeStyles.AssumeUniversal,out started)&&
          process.Birth<=acquired.ToFileTimeUtc()&&Math.Abs((DateTime.FromFileTimeUtc(process.Birth)-started).TotalSeconds)<1&&Field(expected,"hostname")==Environment.MachineName.ToLowerInvariant()&&
          String.Equals(Path.GetFileName(process.Image),"node.exe",StringComparison.OrdinalIgnoreCase)&&NativeOwnerObservationV1.LimitedOperator(process.Handle,sid,true),"CORE_ORIGINAL_SOURCE_ACTUAL_OWNER_UNPROVEN");
        if(leaseSelector!="ABSENT"){
          Require(Regex.IsMatch(leaseSelector,"\\A[a-f0-9]{64}\\z"),"CORE_ORIGINAL_SOURCE_LEASE_SELECTOR_UNPROVEN");
          var lease=CoreRetirementProtectedContextV1.CreateFileW(leasePath,0x80000000,5,IntPtr.Zero,3,0x00200000,IntPtr.Zero);pins.Add(lease);leaseId=Id(lease,false);leaseStream=new FileStream(lease,FileAccess.Read);pins.Add(leaseStream);
          Require(CoreRetirementPolicyV1.Digest(CoreRetirementProtectedContextV1.Bytes(leaseStream,65536))==leaseSelector,"CORE_ORIGINAL_SOURCE_LEASE_CHANGED");
        }
        Revalidate();
      }catch{Dispose();throw;}
    }
    public void Revalidate(){
      Require(!disposed,"CORE_ORIGINAL_SOURCE_FENCE_DISPOSED");NativeOwnerObservationV1.RevalidateOwner(process,sid);Require(NativeOwnerObservationV1.LimitedOperator(process.Handle,sid,true),"CORE_ORIGINAL_SOURCE_OWNER_TOKEN_CHANGED");
      Require(Id(directoryHandle,true)==directoryId,"CORE_ORIGINAL_SOURCE_DIRECTORY_CHANGED");
      using(var current=CoreRetirementProtectedContextV1.CreateFileW(directory,0x80000000,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero))Require(Id(current,true)==directoryId,"CORE_ORIGINAL_SOURCE_NAMESPACE_RELEASED_OR_CHANGED");
      using(var current=CoreRetirementProtectedContextV1.CreateFileW(ownerPath,0x80000000,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero))Require(Id(current,false)==ownerId,"CORE_ORIGINAL_SOURCE_OWNER_FILE_RELEASED_OR_CHANGED");
      Require(json.Serialize(ReadOwner(ownerStream))==json.Serialize(expected),"CORE_ORIGINAL_SOURCE_TOKEN_OR_OWNER_CHANGED");
      if(leaseSelector=="ABSENT"){
        using(var probe=CoreRetirementProtectedContextV1.CreateFileW(leasePath,0x80000000,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero))Require(probe.IsInvalid&&Marshal.GetLastWin32Error()==2,"CORE_ORIGINAL_SOURCE_LEASE_NOT_ABSENT");
      }else{
        using(var current=CoreRetirementProtectedContextV1.CreateFileW(leasePath,0x80000000,7,IntPtr.Zero,3,0x00200000,IntPtr.Zero))Require(Id(current,false)==leaseId,"CORE_ORIGINAL_SOURCE_LEASE_REPLACED");
        Require(CoreRetirementPolicyV1.Digest(CoreRetirementProtectedContextV1.Bytes(leaseStream,65536))==leaseSelector,"CORE_ORIGINAL_SOURCE_LEASE_CHANGED");
      }
    }
    public void Dispose(){disposed=true;if(process!=null)process.Dispose();for(int i=pins.Count-1;i>=0;i--)pins[i].Dispose();pins.Clear();}
  }
#if CORE_RETIREMENT_FIXTURE_V1
  // Actual native package/parent/source/boot/owner/lock checks remain active;
  // process census alone is controlled in this compile-bound fixture role.
  internal sealed class CoreRetirementEntryFixtureCaptureV1 : ICoreRetirementCaptureV1 {
    readonly CoreRetirementBootV1 boot=CoreRetirementBootV1.Read();
    internal CoreRetirementEntryFixtureCaptureV1(int value){CoreRetirementPolicyV1.Require(value==Int32.MaxValue,"CORE_FIXTURE_CENSUS_DOMAIN_REFUSED");}
    public DateTime NowUtc{get{return boot.NowUtc;}}public DateTime BootUtc{get{return boot.BootUtc;}}public string BootGuid{get{return boot.Guid;}}
    public string Digest{get{return new string('e',64);}}public bool Complete{get{return true;}}public int CoreCount{get{return 0;}}public bool OldPidPresent{get{return false;}}
    public void Revalidate(){var current=CoreRetirementBootV1.Read();CoreRetirementPolicyV1.Require(current.Guid==boot.Guid&&current.BootUtc==boot.BootUtc,"CORE_FIXTURE_NATIVE_BOOT_CHANGED");}
    public void Dispose(){}
  }
#endif
}
