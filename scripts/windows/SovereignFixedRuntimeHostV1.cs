// One fixed precompiled helper entry for the existing Commander/worker boundary.
// Installation, qualification, request authority and operation success are distinct.
namespace Stephanos.Sovereign {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.Globalization;
  using System.IO;
  using System.Runtime.InteropServices;
  using System.Text;
  using System.Text.RegularExpressions;
  using System.Threading;
  using System.Threading.Tasks;
  using System.Web.Script.Serialization;

  public sealed class FixedRuntimeRequestV1 {
    public string SchemaVersion="", RequestId="", Profile="", RuntimeSourceHead="";
    public string InstallationSourceHead="", SourceProofSha256="";
    public int OwnerPid;
    public string TaskFrameBase64="", TaskBindingSha256="";
  }
  public static class FixedRuntimeHostV1 {
    public static int Main(string[] args) {
      if(args.Length==1 && args[0]=="--inspect-v1") return CoreJobCustodyV1.InspectFixedRuntimeHostV1();
      if(args.Length!=0) return 2;
      return CoreJobCustodyV1.RunFixedRuntimeHostV1();
    }
  }
  public static partial class CoreJobCustodyV1 {
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct RUNTIME_PROCESS_ENTRY_V1 {
      public uint Size,Usage,Pid;
      public UIntPtr Heap;
      public uint Module,Threads,ParentPid;
      public int BasePriority;
      public uint Flags;
      [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string Name;
    }
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern bool Process32FirstW(IntPtr snapshot,ref RUNTIME_PROCESS_ENTRY_V1 row);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern bool Process32NextW(IntPtr snapshot,ref RUNTIME_PROCESS_ENTRY_V1 row);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode,EntryPoint="QueryFullProcessImageNameW")]
    static extern bool RuntimeOwnerImageV1(IntPtr process,uint flags,StringBuilder image,ref uint length);


    // Internal, uncalled evidence prerequisite only. Existing authenticated
    // fixed-runtime owner/profile is still required. No new wire Profile,
    // caller PID/path, recovery action, signer or authority is introduced.
    sealed class CoreOrphanLockRecordV1 {
      internal uint Pid; internal string SourceHead,StartedAtUtc;
    }
    sealed class CoreOrphanNativeObservationV1 {
      internal string State="HOLD",Reason="CORE_NATIVE_EVIDENCE_UNPROVEN";
      internal string LockSha256="",FileIdentitySha256="",CurrentHead="",BootUtc="";
      internal int PotentialNodeCount;
      internal bool ObservationsStable,LockRetainedDuringObservation;
      // A stable sampled census is not an authenticated process-role census.
      // No historical owner birth or continuously held retirement handle.
      internal readonly bool NativeEvidenceAuthenticated=false,HistoricalOwnerBirthAuthenticated=false,
        CoreAbsentProven=false,ExclusiveNativeFileCustodyProven=false,
        LockRetirementAllowed=false,CoreStartAllowed=false,RecoveryAuthority=false;
    }
    sealed class CoreOrphanNodePinV1 {
      internal uint Pid; internal IntPtr Handle; internal long Birth; internal string Image;
    }
    const string CoreOrphanNodeImageV1=@"C:\Program Files\nodejs\node.exe";

    static string CoreOrphanFixedLockPathV1(FixedRuntimeIdentityPinsV1 installed) {
      // The existing installed identity supplies the exact profile basis.
      // No environment or caller-supplied path participates.
      string profile=Path.GetDirectoryName(Path.GetDirectoryName(Path.GetDirectoryName(RuntimeSourceRootV1)));
      Require(!String.IsNullOrEmpty(profile) && Path.Combine(profile,@"Documents\GitHub\stephan-os")==RuntimeSourceRootV1);
      using(var principal=System.Security.Principal.WindowsIdentity.GetCurrent()) {
        Require(installed!=null && !String.IsNullOrEmpty(installed.OperatorSid) &&
          principal.User.Value==installed.OperatorSid &&
          !new System.Security.Principal.WindowsPrincipal(principal).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator));
        using(var registry=Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine,Microsoft.Win32.RegistryView.Registry64))
        using(var profileKey=registry.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\"+principal.User.Value,false)) {
          string configured=profileKey==null?null:profileKey.GetValue("ProfileImagePath",null,Microsoft.Win32.RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
          Require(configured==profile || (profile.StartsWith(@"C:\",StringComparison.Ordinal) &&
            configured=="%SystemDrive%"+profile.Substring(2)));
        }
      }
      return Path.Combine(profile,@"AppData\Local\Stephanos\stephanos-core-daemon.lock.json");
    }
    static CoreOrphanLockRecordV1 ParseCoreOrphanLockRecordV1(byte[] raw) {
      if(raw==null||raw.Length<2||raw.Length>4096)return null;
      try {
        var text=new UTF8Encoding(false,true).GetString(raw);
        // Exact JSON.stringify order and ASCII fields of incumbent Core
        // acquisition. No JSON duplicate keys/escapes or alternative schema.
        var m=Regex.Match(text,@"\A\{""schemaVersion"":""stephanos\.core-daemon-lock\.v1"",""pid"":([1-9][0-9]{0,9}),""sourceHead"":""([a-f0-9]{40})"",""startedAtUtc"":""([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z)""\}\z");
        uint pid;DateTime started;
        if(!m.Success||!UInt32.TryParse(m.Groups[1].Value,NumberStyles.None,CultureInfo.InvariantCulture,out pid)||pid==0||
          !DateTime.TryParseExact(m.Groups[3].Value,"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out started)||
          started.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture)!=m.Groups[3].Value)return null;
        return new CoreOrphanLockRecordV1 {Pid=pid,SourceHead=m.Groups[2].Value,StartedAtUtc=m.Groups[3].Value};
      } catch {return null;}
    }
    static bool CoreOrphanFileShapeV1(uint attributes,uint links,uint sizeHigh,uint sizeLow,uint volume,uint indexHigh,uint indexLow) {
      return (attributes&0x410)==0 && links==1 && sizeHigh==0 && sizeLow>=2 && sizeLow<=4096 &&
        volume!=0 && (indexHigh!=0||indexLow!=0);
    }
    static bool CoreOrphanFileStableV1(FILE_INFO a,FILE_INFO b) {
      return CoreOrphanFileShapeV1(a.attributes,a.links,a.sizeHigh,a.sizeLow,a.volume,a.indexHigh,a.indexLow)&&
        CoreOrphanFileShapeV1(b.attributes,b.links,b.sizeHigh,b.sizeLow,b.volume,b.indexHigh,b.indexLow)&&
        a.attributes==b.attributes&&a.creation==b.creation&&a.write==b.write&&a.volume==b.volume&&
        a.indexHigh==b.indexHigh&&a.indexLow==b.indexLow&&a.sizeLow==b.sizeLow;
    }
    static byte[] ReadCoreOrphanLockPinnedV1(FileStream stream,out FILE_INFO info) {
      info=new FILE_INFO();
      Require(stream!=null && !stream.SafeFileHandle.IsClosed && GetFileInformationByHandle(stream.SafeFileHandle,out info));
      Require(CoreOrphanFileShapeV1(info.attributes,info.links,info.sizeHigh,info.sizeLow,info.volume,info.indexHigh,info.indexLow));
      byte[] raw=new byte[(int)info.sizeLow];stream.Position=0;
      for(int offset=0;offset<raw.Length;) {
        int read=stream.Read(raw,offset,raw.Length-offset);Require(read>0);offset+=read;
      }
      Require(stream.ReadByte()==-1);
      FILE_INFO after;Require(GetFileInformationByHandle(stream.SafeFileHandle,out after)&&CoreOrphanFileStableV1(info,after));
      return raw;
    }
    static Dictionary<uint,string> CoreOrphanToolhelpCensusV1(Stopwatch clock) {
      IntPtr snapshot=CreateToolhelp32Snapshot(2,0);
      if(snapshot==new IntPtr(-1))throw new InvalidOperationException("CORE_CENSUS_SNAPSHOT_UNPROVEN");
      try {
        var rows=new Dictionary<uint,string>();
        var row=new RUNTIME_PROCESS_ENTRY_V1 {Size=(uint)Marshal.SizeOf(typeof(RUNTIME_PROCESS_ENTRY_V1))};
        Require(Process32FirstW(snapshot,ref row));
        for(int i=0;i<4096;i++) {
          Require(clock.ElapsedMilliseconds<3000 && !String.IsNullOrEmpty(row.Name)&&row.Name.Length<260&&
            row.Name.IndexOfAny(new[]{'\r','\n','\0','\\','/'})<0&&!rows.ContainsKey(row.Pid));
          rows.Add(row.Pid,row.Name);
          if(!Process32NextW(snapshot,ref row)) {
            Require(Marshal.GetLastWin32Error()==18); // ERROR_NO_MORE_FILES only
            return rows;
          }
        }
        throw new InvalidOperationException("CORE_CENSUS_BOUND_EXCEEDED");
      } finally {CloseHandle(snapshot);}
    }
    static bool CoreOrphanCensusStableV1(Dictionary<uint,string> a,Dictionary<uint,string> b) {
      if(a==null||b==null||a.Count==0||a.Count!=b.Count)return false;
      foreach(var row in a) {string second;if(!b.TryGetValue(row.Key,out second)||second!=row.Value)return false;}
      return true;
    }
    static bool CoreOrphanImageBirthShapeV1(string name,string image,long birth,long boot,long capture) {
      return String.Equals(name,"node.exe",StringComparison.OrdinalIgnoreCase)&&
        String.Equals(image,CoreOrphanNodeImageV1,StringComparison.OrdinalIgnoreCase)&&
        birth>0&&boot>0&&birth>=boot&&birth<=capture;
    }
    static string CoreOrphanImageV1(IntPtr handle) {
      var text=new StringBuilder(32768);uint length=(uint)text.Capacity;
      Require(RuntimeOwnerImageV1(handle,0,text,ref length)&&length>0&&length<text.Capacity&&length==(uint)text.Length);
      return text.ToString();
    }
    static CoreOrphanNativeObservationV1 ObserveCoreOrphanInputsFromInstalledIdentityV1(FixedRuntimeIdentityPinsV1 installed) {
      var result=new CoreOrphanNativeObservationV1();
      var processPins=new List<CoreOrphanNodePinV1>();var clock=Stopwatch.StartNew();
      try {
        // Only existing actual installed/prior-boot fixed source identity can
        // reach this private helper in a future separately reviewed owner.
        // It is deliberately absent from every current host dispatch.
        if(installed==null||installed.Files.Count<RuntimeSourceMemberLimitV1||
          installed.Directories.Count==0||!RuntimeHexV1(installed.ExecutionHead,40)||
          !RuntimeHexV1(installed.ExecutionTree,40)||!RuntimeHexV1(installed.SourceProofSha256,64)||
          !RuntimeHexV1(installed.GitClosureSha256,64)||!RuntimeHexV1(installed.MachineHash,64))
          {result.Reason="CORE_NATIVE_INSTALLED_IDENTITY_REQUIRED";return result;}
        foreach(var handle in installed.Files)Require(handle!=null&&!handle.SafeFileHandle.IsClosed&&!handle.SafeFileHandle.IsInvalid);
        foreach(var handle in installed.Directories)Require(handle!=null&&!handle.IsClosed&&!handle.IsInvalid);
        DateTime boot=RuntimeInstantV1(installed.BootStartedAtUtc);
        Require(boot<DateTime.UtcNow);
        string path=CoreOrphanFixedLockPathV1(installed);
        using(var pins=new FixedRuntimeIdentityPinsV1()) {
          RuntimePinParentsV1(path,pins);
          // Read-only share-read lease excludes writers/deletion while
          // observations run. Never DELETE access / disposition / rename.
          using(var h=CreateFileW(path,0x80000000u,1u,IntPtr.Zero,3,0x00200000,IntPtr.Zero)) {
          if(h.IsInvalid){result.Reason="CORE_NATIVE_LOCK_READ_PIN_UNPROVEN";return result;}
          using(var lockFile=new FileStream(h,FileAccess.Read,4096,false)) {
            FILE_INFO first,second;byte[] raw=ReadCoreOrphanLockPinnedV1(lockFile,out first);
            var record=ParseCoreOrphanLockRecordV1(raw);
            if(record==null){result.Reason="CORE_NATIVE_LOCK_RECORD_UNPROVEN";return result;}
            DateTime started=RuntimeInstantV1(record.StartedAtUtc);
            if(started<boot||DateTime.FromFileTimeUtc(first.creation)<started||
              first.write<first.creation||DateTime.FromFileTimeUtc(first.write)>DateTime.UtcNow)
              {result.Reason="CORE_NATIVE_LOCK_TIME_UNPROVEN";return result;}
            long beforeCapture=DateTime.UtcNow.ToFileTimeUtc();
            var before=CoreOrphanToolhelpCensusV1(clock);
            if(before.ContainsKey(record.Pid)){result.Reason="CORE_NATIVE_OWNER_PID_PRESENT";return result;}
            foreach(var row in before) {
              if(!String.Equals(row.Value,"node.exe",StringComparison.OrdinalIgnoreCase))continue;
              Require(processPins.Count<128&&clock.ElapsedMilliseconds<3000);
              IntPtr process=RuntimeOpenProcessV1(0x101000,false,row.Key);
              if(process==IntPtr.Zero){result.Reason="CORE_NATIVE_NODE_CUSTODY_OPAQUE";return result;}
              var retained=new CoreOrphanNodePinV1 {Pid=row.Key,Handle=process};processPins.Add(retained);
              long exited,kernel,user;
              Require(RuntimeProcessTimesV1(process,out retained.Birth,out exited,out kernel,out user)&&
                WaitForSingleObject(process,0)==0x102&&exited==0);
              retained.Image=CoreOrphanImageV1(process);
              if(!CoreOrphanImageBirthShapeV1(row.Value,retained.Image,retained.Birth,boot.ToFileTimeUtc(),beforeCapture))
                {result.Reason="CORE_NATIVE_NODE_IMAGE_BIRTH_UNPROVEN";return result;}
              // Even exact image/birth is NOT command-line / role identity.
            }
            var after=CoreOrphanToolhelpCensusV1(clock);
            if(after.ContainsKey(record.Pid)||!CoreOrphanCensusStableV1(before,after))
              {result.Reason="CORE_NATIVE_CENSUS_CHANGED";return result;}
            foreach(var retained in processPins) {
              long born,exited,kernel,user;
              Require(RuntimeProcessTimesV1(retained.Handle,out born,out exited,out kernel,out user)&&
                born==retained.Birth&&exited==0&&WaitForSingleObject(retained.Handle,0)==0x102&&
                CoreOrphanImageV1(retained.Handle)==retained.Image);
            }
            byte[] again=ReadCoreOrphanLockPinnedV1(lockFile,out second);
            if(clock.ElapsedMilliseconds>=3000||!CoreOrphanFileStableV1(first,second)||
              RuntimeHashV1(raw)!=RuntimeHashV1(again))
              {result.Reason="CORE_NATIVE_LOCK_OR_WINDOW_CHANGED";return result;}
            result.LockSha256=RuntimeHashV1(raw);
            result.FileIdentitySha256=RuntimeHashV1(Encoding.ASCII.GetBytes(first.volume.ToString("x8")+
              first.indexHigh.ToString("x8")+first.indexLow.ToString("x8")));
            result.CurrentHead=installed.ExecutionHead;result.BootUtc=installed.BootStartedAtUtc;
            result.PotentialNodeCount=processPins.Count;result.ObservationsStable=true;
            result.LockRetainedDuringObservation=true;
            // Even an empty exact-name candidate set cannot classify renamed
            // runtimes or prove absence between samples. No historical birth
            // is derived from lock timestamps; handle is not retained for a
            // later action. No authority or claim is ever produced.
            result.Reason="CORE_NATIVE_ROLE_HISTORY_AND_EXCLUSIVE_RETIREMENT_UNPROVEN";
            return result;
          }
          }
        }
      } catch {result.Reason="CORE_NATIVE_READ_ONLY_EVIDENCE_UNPROVEN";return result;}
      finally {for(int i=processPins.Count-1;i>=0;i--)CloseHandle(processPins[i].Handle);}
    }

    static int RuntimeActualParentV1() {
      IntPtr snapshot=CreateToolhelp32Snapshot(2,0);
      if(snapshot==new IntPtr(-1)) throw new InvalidOperationException("RUNTIME_PARENT_SNAPSHOT_UNPROVEN");
      try {
        var row=new RUNTIME_PROCESS_ENTRY_V1 { Size=(uint)Marshal.SizeOf(typeof(RUNTIME_PROCESS_ENTRY_V1)) };
        Require(Process32FirstW(snapshot,ref row)); int self=Process.GetCurrentProcess().Id;
        for(int count=0;count<65536;count++) {
          if(row.Pid==(uint)self && row.ParentPid>0 && row.ParentPid<=Int32.MaxValue) return (int)row.ParentPid;
          if(!Process32NextW(snapshot,ref row)) break;
        }
        throw new InvalidOperationException("RUNTIME_PARENT_IDENTITY_UNPROVEN");
      } finally { CloseHandle(snapshot); }
    }
    static string RuntimeBoundedLineV1(int maximum) {
      var text=new StringBuilder();
      while(true) {
        int next=Console.In.Read();
        if(next<0) return null;
        if(next==10) return text.ToString();
        if(next==13) continue;
        if(text.Length>=maximum) throw new InvalidOperationException("RUNTIME_INPUT_BOUND_EXCEEDED");
        text.Append((char)next);
      }
    }
    static string RuntimeReadLineV1(int maximum,int timeoutMs) {
      if(timeoutMs<1) throw new InvalidOperationException("RUNTIME_INPUT_DEADLINE");
      var read=Task.Factory.StartNew(delegate { return RuntimeBoundedLineV1(maximum); },
        CancellationToken.None,TaskCreationOptions.LongRunning,TaskScheduler.Default);
      if(!read.Wait(timeoutMs)) throw new InvalidOperationException("RUNTIME_INPUT_DEADLINE");
      return read.Result;
    }
    static FixedRuntimeRequestV1 ParseFixedRuntimeRequestV1(string raw) {
      if(raw==null || Encoding.UTF8.GetByteCount(raw)>32768)
        throw new InvalidOperationException("RUNTIME_FRAME_UNPROVEN");
      // Closed fixed-runtime fields/values are ASCII and need no JSON escapes.
      // Reject encoded property aliases before the JSON dictionary normalizes
      // two raw field names to the same executable Profile.
      if(raw.IndexOf('\\')>=0)
        throw new InvalidOperationException("RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN");
      var parser=new JavaScriptSerializer { MaxJsonLength=32768,RecursionLimit=4 };
      var objectValue=RuntimeObjectV1(parser.DeserializeObject(raw));
      string[] keys={"SchemaVersion","RequestId","Profile","RuntimeSourceHead","OwnerPid",
        "TaskFrameBase64","TaskBindingSha256","InstallationSourceHead","SourceProofSha256"};
      var seen=new HashSet<string>(StringComparer.Ordinal);
      foreach(Match match in Regex.Matches(raw,@"""([A-Za-z0-9]+)""\s*:")) {
        if(!seen.Add(match.Groups[1].Value)) throw new InvalidOperationException("RUNTIME_FRAME_DUPLICATE_FIELD");
      }
      if(objectValue.Count!=keys.Length || seen.Count!=keys.Length)
        throw new InvalidOperationException("RUNTIME_FRAME_SHAPE_UNPROVEN");
      foreach(string key in keys) if(!seen.Contains(key) || !objectValue.ContainsKey(key))
        throw new InvalidOperationException("RUNTIME_FRAME_SHAPE_UNPROVEN");
      long owner=RuntimeIntegerV1(objectValue,"OwnerPid");
      var frame=new FixedRuntimeRequestV1 {
        SchemaVersion=RuntimeStringV1(objectValue,"SchemaVersion"),
        RequestId=RuntimeStringV1(objectValue,"RequestId"),Profile=RuntimeStringV1(objectValue,"Profile"),
        RuntimeSourceHead=RuntimeStringV1(objectValue,"RuntimeSourceHead"),
        InstallationSourceHead=RuntimeStringV1(objectValue,"InstallationSourceHead"),
        SourceProofSha256=RuntimeStringV1(objectValue,"SourceProofSha256"),
        OwnerPid=owner>0 && owner<=Int32.MaxValue?(int)owner:0,
        TaskFrameBase64=RuntimeStringV1(objectValue,"TaskFrameBase64"),
        TaskBindingSha256=RuntimeStringV1(objectValue,"TaskBindingSha256") };
      if(frame.SchemaVersion!="stephanos.fixed-runtime-request.v1" ||
        !Regex.IsMatch(frame.RequestId,@"^[a-z0-9][a-z0-9._-]{7,79}$") ||
        !RuntimeHexV1(frame.RuntimeSourceHead,40) || !RuntimeHexV1(frame.InstallationSourceHead,40) ||
        !RuntimeHexV1(frame.SourceProofSha256,64) || frame.OwnerPid<=0 ||
        (frame.Profile!="MAINTENANCE_GOAL_BUILDER_V1" && frame.Profile!="SPATIAL_WORKSPACE_PREPARE_V1" && frame.Profile!="SOURCE_TASK_V1" &&
          frame.Profile!="CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1") ||
        frame.TaskFrameBase64.Length>24000 || !RuntimeHexV1(frame.TaskBindingSha256,64))
        throw new InvalidOperationException("RUNTIME_FRAME_IDENTITY_UNPROVEN");
      byte[] body=Convert.FromBase64String(frame.TaskFrameBase64);
      if(body.Length>16384 || Convert.ToBase64String(body)!=frame.TaskFrameBase64 ||
        RuntimeHashV1(body)!=frame.TaskBindingSha256 ||
        (frame.Profile!="SOURCE_TASK_V1" && body.Length!=0))
        throw new InvalidOperationException("RUNTIME_TASK_BINDING_UNPROVEN");
      return frame;
    }
    static void RuntimeFixedEnvironmentV1() {
      var fixedValues=new Dictionary<string,string> {
        {"USERPROFILE",@"C:\Users\Stephan Callear"},{"HOMEDRIVE","C:"},{"HOMEPATH",@"\Users\Stephan Callear"},
        {"APPDATA",@"C:\Users\Stephan Callear\AppData\Roaming"},{"LOCALAPPDATA",@"C:\Users\Stephan Callear\AppData\Local"},
        {"PROGRAMDATA",@"C:\ProgramData"},{"SYSTEMDRIVE","C:"},{"SYSTEMROOT",@"C:\Windows"},{"WINDIR",@"C:\Windows"},
        {"TEMP",@"C:\Users\Stephan Callear\AppData\Local\Temp"},{"TMP",@"C:\Users\Stephan Callear\AppData\Local\Temp"} };
      foreach(var row in fixedValues) Environment.SetEnvironmentVariable(row.Key,row.Value);
    }
    static string RuntimeMaintenanceOperationV1(string profile) {
      if(profile=="MAINTENANCE_GOAL_BUILDER_V1") return "repair-goal-builder-flow";
      if(profile=="SPATIAL_WORKSPACE_PREPARE_V1") return "prepare-spatial-workspace";
      throw new InvalidOperationException("RUNTIME_MAINTENANCE_PROFILE_UNPROVEN");
    }
    static string RuntimeTaskArgumentsV1(FixedRuntimeRequestV1 frame) {
      if(frame.Profile=="SOURCE_TASK_V1")
        return Quote(Path.Combine(RuntimeSourceRootV1,"scripts","sovereign-fixed-runtime-source-task-v1.mjs"));
      RuntimeMaintenanceOperationV1(frame.Profile);
      if(frame.Profile=="SPATIAL_WORKSPACE_PREPARE_V1") {
        if(!RuntimeHexV1(frame.RuntimeSourceHead,40))
          throw new InvalidOperationException("RUNTIME_SOURCE_HEAD_UNPROVEN");
        // No caller-selected path, executable, arguments, or persistent launcher.
        return Quote(Path.Combine(RuntimeSourceRootV1,"scripts","sovereign-commander-spatial-workspace.mjs"))
          +" --expected-main "+frame.RuntimeSourceHead;
      }
      return Quote(Path.Combine(RuntimeSourceRootV1,"scripts","sovereign-commander-goal-builder-repair.mjs"));
    }
    static bool RuntimeSpatialPreparationReportV1(Dictionary<string,object> report,string sourceHead,bool ok) {
      if(RuntimeStringV1(report,"actionId")!="prepare-spatial-workspace" ||
        RuntimeStringV1(report,"sourceHead")!=sourceHead) return false;
      string buildId=RuntimeStringV1(report,"buildId"),blocker=RuntimeStringV1(report,"blocker");
      if(buildId!="" && !RuntimeHexV1(buildId,64)) return false;
      foreach(string key in new string[]{"installationVerified","uiReady","helperProbePassed","nativeProbePassed",
        "existingHostPreserved","createdProbeStopped","hostRunningAfter","mutationAttempted","readyForOperatorLaunch",
        "interactiveAcceptance","voiceAcceptance","headsetAcceptance"}) {
        object value;if(!report.TryGetValue(key,out value) || !(value is bool)) return false;
      }
      if((bool)report["interactiveAcceptance"] || (bool)report["voiceAcceptance"] || (bool)report["headsetAcceptance"])
        return false;
      if(blocker=="SPATIAL_PREPARE_PROBE_STOP_UNPROVEN" && (bool)report["createdProbeStopped"])
        return false;
      if(!ok) return Regex.IsMatch(blocker,@"^[A-Z][A-Z0-9_]{0,95}$") && !(bool)report["readyForOperatorLaunch"];
      return RuntimeHexV1(buildId,64) && blocker=="" && (bool)report["installationVerified"] &&
        (bool)report["uiReady"] && (bool)report["helperProbePassed"] && (bool)report["nativeProbePassed"] &&
        (bool)report["createdProbeStopped"] && (bool)report["readyForOperatorLaunch"] &&
        (bool)report["mutationAttempted"] && !(bool)report["existingHostPreserved"] && !(bool)report["hostRunningAfter"];
    }
    static void ProjectRuntimeTaskEvidenceV1(FixedRuntimeReceiptV1 receipt,FixedRuntimeStageV1 stage) {
      receipt.TaskStage=stage; receipt.TaskRootCreated=stage.Launched;
      receipt.TaskResumed=stage.ResumeConfirmed; receipt.TaskLifecycle=stage.RootLifecycle;
      receipt.ExecutionCustodyReleased=stage.ExecutionCustodyReleased;
      receipt.TaskExecuted=false; receipt.OperationOk=false; receipt.Reason=stage.Reason;
      if(!stage.ResumeConfirmed ||
        !stage.ParentBindingAccepted || !stage.NormalRootExit || !stage.OutputComplete) return;
      bool source=receipt.Profile=="SOURCE_TASK_V1";
      bool spatial=receipt.Profile=="SPATIAL_WORKSPACE_PREPARE_V1";
      string marker=source?"SOVEREIGN_RUNTIME_SOURCE_PROPOSAL_V1=":spatial?"SOVEREIGN_SPATIAL_WORKSPACE_RESULT=":"SOVEREIGN_COMMANDER_GOAL_BUILDER_REPAIR_RESULT=";
      string[] lines=stage.Output.Trim().Split('\n'); int markers=0;
      foreach(string line in lines) if(line.Trim().StartsWith(marker,StringComparison.Ordinal)) markers++;
      string terminal=lines.Length==0?"":lines[lines.Length-1].Trim();
      if(markers!=1 || !terminal.StartsWith(marker,StringComparison.Ordinal)) {
        receipt.Reason="ACTION_TERMINAL_PROTOCOL_UNPROVEN"; return;
      }
      try {
        var report=RuntimeObjectV1(new JavaScriptSerializer { MaxJsonLength=32768,RecursionLimit=32 }
          .DeserializeObject(terminal.Substring(marker.Length)));
        object result;
        if(RuntimeStringV1(report,"schemaVersion")!=(source?"stephanos.fixed-source-task-proposal-reference.v1":spatial?"stephanos.spatial-workspace-readiness.v1":"stephanos.sovereign-commander-goal-builder-repair.v1") ||
          !report.TryGetValue(source?"success":"ok",out result) || !(result is bool) ||
          stage.ExitCode!=((bool)result?0u:2u)) {
          receipt.Reason="ACTION_TERMINAL_PROTOCOL_UNPROVEN"; return;
        }
        if(source && (RuntimeStringV1(report,"requestId")!=receipt.RequestId ||
          RuntimeStringV1(report,"claimSha256")!=receipt.ClaimSha256)) {
          receipt.Reason="ACTION_TERMINAL_SOURCE_BINDING_UNPROVEN";return;
        }
        if(spatial && !RuntimeSpatialPreparationReportV1(report,receipt.RuntimeSourceHead,(bool)result)) {
          receipt.Reason="ACTION_TERMINAL_SPATIAL_BINDING_UNPROVEN";return;
        }
        receipt.TaskExecuted=true; receipt.TaskLifecycle="ENTRY_REPORTED";
        receipt.OperationOk=stage.OperationOk && (bool)result;
      } catch { receipt.Reason="ACTION_TERMINAL_PROTOCOL_UNPROVEN"; }
    }
    internal static int InspectFixedRuntimeHostV1() {
      // A read-only inventory, not an execution or enrolment endpoint.
      // The original parent still owns admission and reservation adjudication.
      try {
        string sourceProof=RuntimeReadLineV1(3145728,10000);
        using(var pins=OpenFixedRuntimeIdentityForSourceV1(sourceProof)) {
          var custody=ReadRuntimeCustodyV1(pins);
          bool sameMachine=custody.MachineHash==pins.MachineHash;
          bool bootOrdered=RuntimeInstantV1(custody.BootStartedAtUtc)<=RuntimeInstantV1(pins.BootStartedAtUtc);
          bool idle=sameMachine && bootOrdered && custody.Phase=="IDLE" && !RuntimeCurrentBootFenceExistsV1(pins);
          Console.WriteLine("SOVEREIGN_RUNTIME_INVENTORY_V1="+new JavaScriptSerializer().Serialize(new {
            SchemaVersion="stephanos.fixed-runtime-inventory.v1",Ok=true,SourceHead=pins.ExecutionHead,
            SourceTree=pins.ExecutionTree,InstallationSourceHead=pins.SourceHead,InstallationSourceTree=pins.SourceTree,
            SourceProofSha256=pins.SourceProofSha256,GitClosureSha256=pins.GitClosureSha256,
            HelperSha256=pins.HelperSha256,ManifestSha256=pins.ManifestSha256,
            BootStartedAtUtc=pins.BootStartedAtUtc,AuthenticatedCustodyPhase=custody.Phase,
            AuthenticatedCustodyIdle=idle,CustodyRecordSha256=custody.RecordSha256,NativeRecordId=custody.NativeRecordId,Profiles=new string[]{"MAINTENANCE_GOAL_BUILDER_V1","SPATIAL_WORKSPACE_PREPARE_V1","SOURCE_TASK_V1","CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1"},
            RuntimeActivationGranted=false,MutationAttempted=false }));
          return 0;
        }
      } catch(Exception error) {
        string reason=Regex.IsMatch(error.Message??"","^[A-Z][A-Z0-9_]{0,95}$")?
          error.Message:"FIXED_RUNTIME_INSPECTION_UNPROVEN";
        Console.WriteLine("SOVEREIGN_RUNTIME_INVENTORY_V1="+new JavaScriptSerializer().Serialize(new {
          SchemaVersion="stephanos.fixed-runtime-inventory.v1",Ok=false,Reason=reason,
          Profiles=new string[0],RuntimeActivationGranted=false,MutationAttempted=false }));
        return 2;
      }
    }
    internal static int RunFixedRuntimeHostV1() {
      var receipt=new FixedRuntimeReceiptV1(); var clock=Stopwatch.StartNew();
      IntPtr owner=IntPtr.Zero,launcher=IntPtr.Zero,job=IntPtr.Zero;
      FixedRuntimeIdentityPinsV1 pins=null;
      try {
        string raw=RuntimeReadLineV1(32768,10000);
        var frame=ParseFixedRuntimeRequestV1(raw);
        receipt.RequestId=frame.RequestId; receipt.Profile=frame.Profile;
        receipt.RuntimeSourceHead=frame.RuntimeSourceHead;
        receipt.InstallationSourceHead=frame.InstallationSourceHead;receipt.SourceProofSha256=frame.SourceProofSha256;
        receipt.FrameSha256=RuntimeHashV1(Encoding.UTF8.GetBytes(raw));
        receipt.OwnerPid=frame.OwnerPid; receipt.LauncherPid=frame.OwnerPid;
        if(RuntimeActualParentV1()!=frame.OwnerPid)
          throw new InvalidOperationException("RUNTIME_ACTUAL_PARENT_UNPROVEN");
        // Capture the real parent birth through a held OS handle. The only
        // creator of this request's private stdin pipe must acknowledge it.
        owner=RuntimeOpenProcessV1(0x101000,false,(uint)frame.OwnerPid);
        if(owner==IntPtr.Zero || WaitForSingleObject(owner,0)!=258)
          throw new InvalidOperationException("RUNTIME_PARENT_HANDLE_UNPROVEN");
        long born,exited,kernel,user;
        Require(RuntimeProcessTimesV1(owner,out born,out exited,out kernel,out user));
        launcher=RuntimeOwnerHandleV1(frame.OwnerPid,born);
        receipt.OwnerCreatedAtUtc=DateTime.FromFileTimeUtc(born).ToString("O");
        receipt.LauncherCreatedAtUtc=receipt.OwnerCreatedAtUtc;
        var image=new StringBuilder(32768); uint imageLength=32768;
        Require(RuntimeOwnerImageV1(owner,0,image,ref imageLength));
        if(!String.Equals(image.ToString(),@"C:\Program Files\nodejs\node.exe",StringComparison.OrdinalIgnoreCase))
          throw new InvalidOperationException("RUNTIME_CANONICAL_PARENT_IMAGE_UNPROVEN");
        string sourceProof=RuntimeReadLineV1(3145728,10000);
        if(sourceProof==null || RuntimeHashV1(Encoding.UTF8.GetBytes(sourceProof))!=frame.SourceProofSha256)
          throw new InvalidOperationException("RUNTIME_SOURCE_PROOF_BINDING_UNPROVEN");
        pins=OpenFixedRuntimeIdentityForSourceV1(sourceProof);
        if(frame.RuntimeSourceHead!=pins.ExecutionHead || frame.InstallationSourceHead!=pins.SourceHead ||
          frame.SourceProofSha256!=pins.SourceProofSha256)
          throw new InvalidOperationException("RUNTIME_INSTALLED_SOURCE_HEAD_CHANGED");
        receipt.SourceHeadMatched=true;
        var custody=ReadRuntimeCustodyV1(pins);
        receipt.CustodyRecordSha256=custody.RecordSha256; receipt.NativeRecordId=custody.NativeRecordId;
        bool source=frame.Profile=="SOURCE_TASK_V1";
        bool spatial=frame.Profile=="SPATIAL_WORKSPACE_PREPARE_V1";
        bool mailboxNativeEvidence=frame.Profile=="CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1";
        if(custody.MachineHash!=pins.MachineHash ||
          (source?RuntimeInstantV1(custody.BootStartedAtUtc)>RuntimeInstantV1(pins.BootStartedAtUtc):
            RuntimeInstantV1(custody.BootStartedAtUtc)!=RuntimeInstantV1(pins.BootStartedAtUtc)))
          throw new InvalidOperationException("RUNTIME_CURRENT_BOOT_CUSTODY_UNPROVEN");
        FixedRuntimeSourceBindingV1 sourceBinding=null;
        if(source) {
          if(custody.Phase!="IDLE" || RuntimeCurrentBootFenceExistsV1(pins)) throw new InvalidOperationException("RUNTIME_SOURCE_CUSTODY_NOT_IDLE");
          sourceBinding=RuntimeSourceBindingV1(frame,pins,born);
          receipt.ActionId=sourceBinding.ActionId;receipt.MissionId=sourceBinding.MissionId;receipt.ClaimSha256=sourceBinding.ClaimSha256;
        }
        // Source integration may expose the fixed profile, but execution remains
        // impossible until the dedicated rotation signer/enrollment is commissioned.
        // This fence is deliberately before Job creation and before any child launch.
        if(mailboxNativeEvidence) throw new InvalidOperationException("NATIVE_ROTATION_PRODUCER_UNQUALIFIED");
        if(!source && (custody.Phase!="ACTIVE" || custody.OwnerPid!=frame.OwnerPid ||
          custody.ReservationId!=frame.RequestId || custody.Operation!=RuntimeMaintenanceOperationV1(frame.Profile)))
          throw new InvalidOperationException("RUNTIME_EXACT_MAINTENANCE_OWNER_UNPROVEN");
        RuntimeFixedEnvironmentV1();
        job=CreateJobObjectW(IntPtr.Zero,IntPtr.Zero); Require(job!=IntPtr.Zero);
        var limits=new EXTENDED_LIMIT(); limits.basic.flags=0x2000|0x400|0x8; limits.basic.activeLimit=16;
        Require(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(EXTENDED_LIMIT))));
        Task<string> cancellation=null;
        int deadline=source?RuntimeSourceDeadlineMsV1:spatial?225000:145000;
        byte[] taskInput=source?Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new {
          schemaVersion="stephanos.fixed-source-task-input.v1",requestId=frame.RequestId,
          actionId=sourceBinding.ActionId,missionId=sourceBinding.MissionId,claimSha256=sourceBinding.ClaimSha256,
          frameSha256=receipt.FrameSha256,sourceHead=pins.ExecutionHead,
          remainingMs=(int)Math.Max(0,deadline-clock.ElapsedMilliseconds-30000) })):new byte[0];
        receipt.TaskStage=RunRuntimeStageV1(job,frame.Profile,
          @"C:\Program Files\nodejs\node.exe",
          RuntimeTaskArgumentsV1(frame),
          RuntimeSourceRootV1,taskInput,clock,deadline,owner,launcher,
          delegate { return cancellation!=null && cancellation.IsCompleted; },null,
          delegate(FixedRuntimeStageV1 root) {
            var prepared=new { SchemaVersion="stephanos.fixed-runtime-prepared.v1",RequestId=frame.RequestId,
              FrameSha256=receipt.FrameSha256,Profile=frame.Profile,RuntimeSourceHead=frame.RuntimeSourceHead,
              InstallationSourceHead=pins.SourceHead,SourceProofSha256=pins.SourceProofSha256,
              OwnerPid=frame.OwnerPid,OwnerCreatedAtUtc=receipt.OwnerCreatedAtUtc,
              RootPid=root.RootPid,RootCreatedAtUtc=root.RootCreatedAtUtc,
              HelperSha256=pins.HelperSha256,ManifestSha256=pins.ManifestSha256,
              CustodyRecordSha256=custody.RecordSha256,NativeRecordId=custody.NativeRecordId };
            Console.WriteLine("SOVEREIGN_RUNTIME_PREPARED_V1="+new JavaScriptSerializer().Serialize(prepared));
            Console.Out.Flush();
            int remaining=(int)Math.Min(5000,Math.Max(0,deadline-clock.ElapsedMilliseconds));
            string acknowledgement=RuntimeReadLineV1(512,remaining);
            string expected="ACK "+receipt.FrameSha256+" "+frame.OwnerPid.ToString(CultureInfo.InvariantCulture)+" "+receipt.OwnerCreatedAtUtc+" "+root.RootPid.ToString(CultureInfo.InvariantCulture)+" "+root.RootCreatedAtUtc;
            if(acknowledgement!=expected) return false;
            cancellation=Task.Factory.StartNew(delegate { return RuntimeBoundedLineV1(512); },
              CancellationToken.None,TaskCreationOptions.LongRunning,TaskScheduler.Default);
            return true;
          });
        ProjectRuntimeTaskEvidenceV1(receipt,receipt.TaskStage);
      } catch(Exception error) {
        receipt.OperationOk=false;
        receipt.Reason=Regex.IsMatch(error.Message??"","^[A-Z][A-Z0-9_]{0,95}$")?
          error.Message:"FIXED_RUNTIME_HELPER_UNPROVEN";
        if(job!=IntPtr.Zero) {
          try {
            Require(TerminateJobObject(job,82)); var drain=Stopwatch.StartNew(); var accounting=new CoreJobReceiptV1();
            while(!Empty(job,accounting) && drain.ElapsedMilliseconds<5000) Thread.Sleep(10);
            receipt.ExecutionCustodyReleased=Empty(job,accounting);
          } catch { receipt.ExecutionCustodyReleased=false; }
        }
      } finally {
        receipt.ElapsedMilliseconds=clock.ElapsedMilliseconds;
        if(job!=IntPtr.Zero) CloseHandle(job);
        if(owner!=IntPtr.Zero) CloseHandle(owner);
        if(launcher!=IntPtr.Zero) CloseHandle(launcher);
        if(pins!=null) pins.Dispose();
      }
      string terminal=new JavaScriptSerializer { MaxJsonLength=262144 }.Serialize(receipt);
      if(Encoding.UTF8.GetByteCount(terminal)>262144) return 2;
      Console.WriteLine("SOVEREIGN_RUNTIME_TERMINAL_V1="+terminal); Console.Out.Flush();
      return receipt.OperationOk?0:2;
    }
  }
}
