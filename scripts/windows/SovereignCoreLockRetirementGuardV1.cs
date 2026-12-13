// Fixed Core retirement guard. Source/entry/parent/owner evidence is acquired
// from protected package/native handles, never from caller incident JSON.
namespace Stephanos.Sovereign.CoreRetirement {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.IO;
  using System.Runtime.InteropServices;
  using System.Security.AccessControl;
  using System.Security.Cryptography;
  using System.Text;
  using System.Text.RegularExpressions;
  using Microsoft.Win32.SafeHandles;
  using Stephanos.Sovereign.OwnerObservation;

  internal sealed class CoreRetirementDeniedV1 : Exception {
    internal CoreRetirementDeniedV1(string code):base(code){}
  }
  internal static class CoreRetirementPolicyV1 {
    internal static void Require(bool value,string code){if(!value)throw new CoreRetirementDeniedV1(code);}
    internal static string Digest(byte[] bytes){using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();}
  }
  internal sealed class CoreRetirementIncidentV1 {
    internal readonly string LockPath,ArchiveRoot,Digest,FileIdentity,CurrentHead,CurrentTree,OperatorSid,BootGuid;
    internal readonly DateTime CreatedUtc,WrittenUtc,BootUtc,NotBeforeUtc,ExpiresUtc;
    internal readonly bool Fixture;
    readonly CoreRetirementProtectedContextV1 context;
    private CoreRetirementIncidentV1(string path,string archive,string digest,string identity,string head,string tree,string sid,string boot,
      DateTime created,DateTime written,DateTime bootUtc,DateTime notBefore,DateTime expires,bool fixture,CoreRetirementProtectedContextV1 binding){
      LockPath=path;ArchiveRoot=archive;Digest=digest;FileIdentity=identity;CurrentHead=head;CurrentTree=tree;OperatorSid=sid;BootGuid=boot;
      CreatedUtc=created;WrittenUtc=written;BootUtc=bootUtc;NotBeforeUtc=notBefore;ExpiresUtc=expires;Fixture=fixture;context=binding;
    }
    internal void Validate(){
      CoreRetirementPolicyV1.Require(Regex.IsMatch(Digest??"","\\A[a-f0-9]{64}\\z") && Regex.IsMatch(CurrentHead??"","\\A[a-f0-9]{40}\\z") &&
        Regex.IsMatch(CurrentTree??"","\\A[a-f0-9]{40}\\z") && Regex.IsMatch(FileIdentity??"","\\A[a-f0-9]{8}:[a-f0-9]{16}\\z") &&
        Regex.IsMatch(BootGuid??"","\\A[a-f0-9]{32}\\z") && !String.IsNullOrEmpty(OperatorSid),"CORE_RETIREMENT_INCIDENT_UNPROVEN");
      foreach(var time in new[]{CreatedUtc,WrittenUtc,BootUtc,NotBeforeUtc,ExpiresUtc})CoreRetirementPolicyV1.Require(time.Kind==DateTimeKind.Utc,"CORE_RETIREMENT_INCIDENT_TIME_UNPROVEN");
      CoreRetirementPolicyV1.Require(ExpiresUtc>NotBeforeUtc && (ExpiresUtc-NotBeforeUtc).TotalMinutes<=15,"CORE_RETIREMENT_INCIDENT_WINDOW_UNPROVEN");
#if !CORE_RETIREMENT_FIXTURE_V1
      CoreRetirementPolicyV1.Require(!Fixture,"CORE_RETIREMENT_FIXTURE_CONTEXT_REFUSED");
#endif
      CoreRetirementPolicyV1.Require(Fixture||context!=null,"CORE_RETIREMENT_PROTECTED_CONTEXT_REQUIRED");
      if(context!=null)context.AssertSource(this);
    }
    internal static CoreRetirementIncidentV1 CaptureCurrent(StephanosCoreLockRecoveryV1 handle,CoreRetirementProtectedContextV1 binding){
      CoreRetirementPolicyV1.Require(handle!=null&&binding!=null,"CORE_RETIREMENT_EXCLUSIVE_CAPTURE_REQUIRED");binding.AssertSource(null);var boot=CoreRetirementBootV1.Read();
      // Selection is the current fixed preboot lock under this exclusive
      // handle. This does not assert continuity with a pre-UAC file tuple.
      return new CoreRetirementIncidentV1(binding.FixedLockPath,binding.ArchiveRoot,handle.Digest,handle.FileIdentity,binding.SourceHead,binding.SourceTree,binding.OperatorSid,
        boot.Guid,handle.CreatedUtc,handle.WrittenUtc,boot.BootUtc,binding.PreparedAtUtc,binding.ExpiresAtUtc,binding.IsFixture,binding);
    }
#if CORE_RETIREMENT_FIXTURE_V1
    internal static CoreRetirementIncidentV1 ForFixture(string path,string archive,string digest,string identity,DateTime created,DateTime written,DateTime boot,DateTime now){
      return new CoreRetirementIncidentV1(path,archive,digest,identity,new string('a',40),new string('b',40),"S-1-5-21-1-2-3-1000",new string('c',32),created,written,boot,now.AddSeconds(-1),now.AddMinutes(1),true,null);
    }
#endif
  }
  internal interface ICoreRetirementCaptureV1 : IDisposable {
    DateTime NowUtc{get;} DateTime BootUtc{get;} string BootGuid{get;} string Digest{get;}
    bool Complete{get;} int CoreCount{get;} bool OldPidPresent{get;}
    void Revalidate();
  }
  internal interface ICoreRetirementEvidenceV1 {
    void AssertSource(CoreRetirementIncidentV1 incident);
    ICoreRetirementCaptureV1 Capture(int internallyParsedOldPid);
  }
  internal sealed class CoreRetirementBootV1 {
    internal string Guid;internal DateTime BootUtc,NowUtc;
    [DllImport("ntdll.dll")]static extern int NtQuerySystemInformation(int kind,IntPtr buffer,uint size,out uint returned);
    internal static CoreRetirementBootV1 Read(){
      string guid=NativeOwnerObservationV1.Boot();var buffer=Marshal.AllocHGlobal(48);
      try{
        uint returned;CoreRetirementPolicyV1.Require(NtQuerySystemInformation(3,buffer,48,out returned)==0 && returned==48,"CORE_RETIREMENT_BOOT_TIME_UNPROVEN");
        var boot=DateTime.FromFileTimeUtc(Marshal.ReadInt64(buffer,0));var now=DateTime.FromFileTimeUtc(Marshal.ReadInt64(buffer,8));
        CoreRetirementPolicyV1.Require(boot.Year>=2000 && boot<now && Math.Abs((DateTime.UtcNow-now).TotalSeconds)<5 && guid==NativeOwnerObservationV1.Boot(),"CORE_RETIREMENT_BOOT_CHANGED");
        return new CoreRetirementBootV1{Guid=guid,BootUtc=boot,NowUtc=now};
      }finally{Marshal.FreeHGlobal(buffer);}
    }
  }
  internal static class CoreRetirementAnyPidV1 {
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]struct Entry {
      internal uint Size,Usage,Pid;internal UIntPtr Heap;internal uint Module,Threads,Parent;internal int Priority;internal uint Flags;
      [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]internal string Name;
    }
    [DllImport("kernel32.dll",SetLastError=true)]static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool Process32FirstW(IntPtr snapshot,ref Entry row);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool Process32NextW(IntPtr snapshot,ref Entry row);
    static HashSet<uint> Snapshot(){
      IntPtr snapshot=CreateToolhelp32Snapshot(2,0);
      CoreRetirementPolicyV1.Require(snapshot!=IntPtr.Zero && snapshot!=new IntPtr(-1),"CORE_RETIREMENT_ANY_PID_INVENTORY_UNPROVEN");
      try{
        var result=new HashSet<uint>();var row=new Entry{Size=(uint)Marshal.SizeOf(typeof(Entry))};
        CoreRetirementPolicyV1.Require(Process32FirstW(snapshot,ref row),"CORE_RETIREMENT_ANY_PID_INVENTORY_UNPROVEN");
        do{CoreRetirementPolicyV1.Require(result.Count<4096 && result.Add(row.Pid),"CORE_RETIREMENT_ANY_PID_INVENTORY_BOUND");row.Size=(uint)Marshal.SizeOf(typeof(Entry));}while(Process32NextW(snapshot,ref row));
        CoreRetirementPolicyV1.Require(Marshal.GetLastWin32Error()==18,"CORE_RETIREMENT_ANY_PID_INVENTORY_UNPROVEN");return result;
      }finally{NativeOwnerObservationV1.CloseHandle(snapshot);}
    }
    internal static bool Present(int internallyParsedPid){
      CoreRetirementPolicyV1.Require(internallyParsedPid>0,"CORE_RETIREMENT_OLD_PID_INVALID");
      var first=Snapshot();var second=Snapshot();
      // Presence of any image, including a reused foreign PID, remains HOLD.
      if(first.Contains((uint)internallyParsedPid)||second.Contains((uint)internallyParsedPid))return true;
      CoreRetirementPolicyV1.Require(first.SetEquals(second),"CORE_RETIREMENT_ANY_PID_INVENTORY_CHANGED");return false;
    }
  }
  internal sealed class CoreRetirementNativeCaptureV1 : ICoreRetirementCaptureV1 {
    readonly string sid;readonly int oldPid;readonly NativeCensusV1 census;readonly CoreRetirementBootV1 boot;readonly bool oldPresent;
    internal CoreRetirementNativeCaptureV1(string operatorSid,int internallyParsedPid){
      sid=operatorSid;oldPid=internallyParsedPid;boot=CoreRetirementBootV1.Read();census=NativeOwnerObservationV1.Capture(sid);
      try{oldPresent=CoreRetirementAnyPidV1.Present(oldPid);Revalidate();}catch{census.Dispose();throw;}
    }
    public DateTime NowUtc{get{return boot.NowUtc;}} public DateTime BootUtc{get{return boot.BootUtc;}} public string BootGuid{get{return boot.Guid;}}
    public string Digest{get{return census.Digest;}} public bool Complete{get{return true;}}
    public int CoreCount{get{int count=0;foreach(var row in census.Rows)if(row.Role=="CORE")count++;return count;}}
    public bool OldPidPresent{get{return oldPresent;}}
    public void Revalidate(){
      var current=CoreRetirementBootV1.Read();CoreRetirementPolicyV1.Require(current.Guid==boot.Guid && current.BootUtc==boot.BootUtc &&
        (current.NowUtc-boot.NowUtc).TotalSeconds>=0 && (current.NowUtc-boot.NowUtc).TotalSeconds<=10,"CORE_RETIREMENT_CAPTURE_EXPIRED_OR_BOOT_CHANGED");
      foreach(var row in census.Rows)NativeOwnerObservationV1.RevalidateOwner(row,sid);
      CoreRetirementPolicyV1.Require(CoreRetirementAnyPidV1.Present(oldPid)==oldPresent,"CORE_RETIREMENT_OLD_PID_CHANGED");
    }
    public void Dispose(){census.Dispose();}
  }
  internal sealed class CoreRetirementArchiveV1 : IDisposable {
    readonly FileStream stream;readonly List<SafeFileHandle> pins=new List<SafeFileHandle>();readonly bool fixture;string identity;
    [StructLayout(LayoutKind.Sequential)]struct Info {
      internal uint Attributes;internal System.Runtime.InteropServices.ComTypes.FILETIME Created,Accessed,Written;
      internal uint Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandle(SafeFileHandle handle,out Info info);
    static string Inspect(SafeFileHandle handle,bool directory){Info info=new Info();CoreRetirementPolicyV1.Require(!handle.IsInvalid && GetFileInformationByHandle(handle,out info) &&
      (info.Attributes&0x400)==0 && ((info.Attributes&0x10)!=0)==directory && (directory || (info.Links==1 && info.SizeHigh==0 && info.SizeLow<=4096)),"CORE_RETIREMENT_ARCHIVE_OBJECT_UNPROVEN");return info.Volume.ToString("x8")+":"+info.IndexHigh.ToString("x8")+info.IndexLow.ToString("x8");}
    internal CoreRetirementArchiveV1(CoreRetirementIncidentV1 incident,byte[] bytes){
      fixture=incident.Fixture;
#if !CORE_RETIREMENT_FIXTURE_V1
      CoreRetirementPolicyV1.Require(!fixture,"CORE_RETIREMENT_FIXTURE_CONTEXT_REFUSED");
#endif
      var paths=new Stack<string>();for(string parent=incident.ArchiveRoot;!String.IsNullOrEmpty(parent);parent=Path.GetDirectoryName(parent))paths.Push(parent);
      try{
        while(paths.Count>0){string path=paths.Pop();var handle=CreateFileW(path,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);pins.Add(handle);
          Inspect(handle,true);
          if(!incident.Fixture)OwnerObservationAclPolicyV1.VerifyFileSystem(Directory.GetAccessControl(path),(path==@"C:\"||path==@"C:\Program Files")?"os-ancestor":"package");
        }
        string archive=Path.Combine(incident.ArchiveRoot,incident.Digest+".json");
        var security=new FileSecurity();
#if CORE_RETIREMENT_FIXTURE_V1
        if(fixture){
          string sid=System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
          security.SetSecurityDescriptorSddlForm("O:"+sid+"G:"+sid+"D:P(A;;FA;;;"+sid+")(A;;FA;;;SY)(A;;FA;;;BA)");
        }else
#endif
        {
          security.SetSecurityDescriptorSddlForm("O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)");
        }
        stream=new FileStream(archive,FileMode.CreateNew,FileSystemRights.ReadData|FileSystemRights.WriteData|FileSystemRights.ReadAttributes|FileSystemRights.ReadPermissions|FileSystemRights.Synchronize,FileShare.Read,4096,FileOptions.WriteThrough,security);
        identity=Inspect(stream.SafeFileHandle,false);
        stream.Write(bytes,0,bytes.Length);stream.Flush(true);Revalidate(bytes);
      }catch{Dispose();throw;}
    }
    internal void Revalidate(byte[] expected){
      CoreRetirementPolicyV1.Require(stream!=null && stream.Length==expected.Length,"CORE_RETIREMENT_ARCHIVE_READBACK_UNPROVEN");
      CoreRetirementPolicyV1.Require(Inspect(stream.SafeFileHandle,false)==identity,"CORE_RETIREMENT_ARCHIVE_IDENTITY_CHANGED");
#if CORE_RETIREMENT_FIXTURE_V1
      if(fixture)CoreRetirementPolicyV1.Require(stream.GetAccessControl().AreAccessRulesProtected,"CORE_RETIREMENT_FIXTURE_ARCHIVE_DACL_UNPROVEN");else
#endif
      OwnerObservationAclPolicyV1.VerifyFileSystem(stream.GetAccessControl(),"package");
      stream.Position=0;
      var actual=new byte[expected.Length];int offset=0;while(offset<actual.Length){int read=stream.Read(actual,offset,actual.Length-offset);CoreRetirementPolicyV1.Require(read>0,"CORE_RETIREMENT_ARCHIVE_READBACK_UNPROVEN");offset+=read;}
      CoreRetirementPolicyV1.Require(CoreRetirementPolicyV1.Digest(actual)==CoreRetirementPolicyV1.Digest(expected),"CORE_RETIREMENT_ARCHIVE_READBACK_UNPROVEN");
    }
    public void Dispose(){if(stream!=null)stream.Dispose();for(int index=pins.Count-1;index>=0;index--)pins[index].Dispose();pins.Clear();}
  }
  internal static class CoreLockRetirementEngineV1 {
    static int LockPid(string text,out DateTime started){
      // This is precisely the daemon's finite JSON.stringify wire grammar.
      // Duplicate/unknown/escaped keys, alternate numbers and trailing bytes
      // cannot be normalized by a permissive JSON serializer.
      var match=Regex.Match(text??"","\\A\\{\"schemaVersion\":\"stephanos\\.core-daemon-lock\\.v1\",\"pid\":([1-9][0-9]{0,9}),\"sourceHead\":\"[a-f0-9]{40}\",\"startedAtUtc\":\"([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z)\"\\}\\z",RegexOptions.CultureInvariant);
      int pid;CoreRetirementPolicyV1.Require(match.Success && Int32.TryParse(match.Groups[1].Value,out pid) && pid>0,"CORE_RETIREMENT_LOCK_SCHEMA_UNPROVEN");
      CoreRetirementPolicyV1.Require(DateTime.TryParseExact(match.Groups[2].Value,"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.AssumeUniversal|System.Globalization.DateTimeStyles.AdjustToUniversal,out started),"CORE_RETIREMENT_LOCK_TIME_UNPROVEN");return Int32.Parse(match.Groups[1].Value,System.Globalization.CultureInfo.InvariantCulture);
    }
    static void Verify(CoreRetirementIncidentV1 incident,StephanosCoreLockRecoveryV1 handle,ICoreRetirementCaptureV1 capture,DateTime started){
      CoreRetirementPolicyV1.Require(handle.Digest==incident.Digest && handle.FileIdentity==incident.FileIdentity && handle.CreatedUtc==incident.CreatedUtc && handle.WrittenUtc==incident.WrittenUtc,"CORE_RETIREMENT_LOCK_CHANGED");
      CoreRetirementPolicyV1.Require(capture.Complete && capture.CoreCount==0 && !capture.OldPidPresent,"CORE_RETIREMENT_PROCESS_ABSENCE_UNPROVEN");
      CoreRetirementPolicyV1.Require(capture.BootGuid==incident.BootGuid && capture.BootUtc==incident.BootUtc && capture.NowUtc>=incident.NotBeforeUtc && capture.NowUtc<=incident.ExpiresUtc &&
        started<capture.BootUtc && handle.CreatedUtc<capture.BootUtc && handle.WrittenUtc<capture.BootUtc,"CORE_RETIREMENT_PREBOOT_OR_CURRENT_INCIDENT_UNPROVEN");capture.Revalidate();
    }
    internal static void Retire(CoreRetirementIncidentV1 incident,ICoreRetirementEvidenceV1 evidence){
      CoreRetirementPolicyV1.Require(incident!=null && evidence!=null,"CORE_RETIREMENT_INGRESS_UNPROVEN");incident.Validate();evidence.AssertSource(incident);
      using(var handle=new StephanosCoreLockRecoveryV1(incident.LockPath))RetireAcquired(incident,evidence,handle);
    }
    internal static void RetireCurrent(CoreRetirementProtectedContextV1 context){
      CoreRetirementPolicyV1.Require(context!=null,"CORE_RETIREMENT_PROTECTED_CONTEXT_REQUIRED");context.AssertSource(null);
      using(var handle=new StephanosCoreLockRecoveryV1(context.FixedLockPath)){
        var incident=CoreRetirementIncidentV1.CaptureCurrent(handle,context);
        RetireAcquired(incident,context,handle);
      }
    }
    static void RetireAcquired(CoreRetirementIncidentV1 incident,ICoreRetirementEvidenceV1 evidence,StephanosCoreLockRecoveryV1 handle){
      incident.Validate();DateTime started;int oldPid=LockPid(handle.Text,out started);byte[] bytes=new UTF8Encoding(false,true).GetBytes(handle.Text);
      using(var before=evidence.Capture(oldPid)){
        Verify(incident,handle,before,started);
        using(var archive=new CoreRetirementArchiveV1(incident,bytes)){
          evidence.AssertSource(incident);
          using(var after=evidence.Capture(oldPid)){
            Verify(incident,handle,after,started);CoreRetirementPolicyV1.Require(before.Digest==after.Digest,"CORE_RETIREMENT_CENSUS_CHANGED");
            archive.Revalidate(bytes);evidence.AssertSource(incident);before.Revalidate();after.Revalidate();
            var context=evidence as CoreRetirementProtectedContextV1;if(context!=null){context.BeforeCommitFixtureGate();context.VerifyCommitBoundary();}
            handle.Commit(incident.Digest);handle.Dispose();
            // Archive and source/owner pins survive exact old-object close.
          }
        }
      }
    }
  }
  public static class SovereignCoreLockRetirementGuardEntryV1 {
    static void Report(string message){
      Console.WriteLine(message);
#if CORE_RETIREMENT_FIXTURE_V1
      string folder=Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location),root=Path.GetDirectoryName(folder);
      if(Path.GetFileName(folder)=="package"&&Path.GetFileName(root).StartsWith("stph-core-entry-fixture-",StringComparison.Ordinal)&&
        Path.GetDirectoryName(root)==Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),@"AppData\Local\Temp")&&
        (File.GetAttributes(root)&FileAttributes.ReparsePoint)==0&&(File.GetAttributes(folder)&FileAttributes.ReparsePoint)==0)
        File.WriteAllText(Path.Combine(folder,"fixture-result.txt"),message,new UTF8Encoding(false));
#endif
    }
    [STAThread] public static int Main(string[] arguments){
      try{
        CoreRetirementPolicyV1.Require(arguments!=null && arguments.Length==0,"CORE_RETIREMENT_ZERO_ARGUMENTS_REQUIRED");
        using(var context=CoreRetirementProtectedContextV1.Open())CoreLockRetirementEngineV1.RetireCurrent(context);
        Report("CORE_RETIREMENT_RETIRED;lockRetired=true;coreStartRequested=false;runtimeQualified=false");return 0;
      }catch(CoreRetirementDeniedV1 error){Report("CORE_RETIREMENT_HELD:"+error.Message+";lockRetired=UNPROVEN;coreStartRequested=false;runtimeQualified=false");return 2;}
      catch(ObservationDeniedV1 error){Report("CORE_RETIREMENT_HELD:"+error.Code+";lockRetired=UNPROVEN;coreStartRequested=false;runtimeQualified=false");return 2;}
      catch{Report("CORE_RETIREMENT_HELD:CORE_RETIREMENT_RUNTIME_EVIDENCE_UNPROVEN;lockRetired=UNPROVEN;coreStartRequested=false;runtimeQualified=false");return 2;}
    }
  }
}
