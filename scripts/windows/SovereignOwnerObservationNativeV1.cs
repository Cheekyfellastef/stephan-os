// Read-only native census for the existing Sovereign lifecycle owner.
// Compiled only into the separately installed protected observation adapter.
// No caller-selected PID, path, command, process control or privilege enablement.
namespace Stephanos.Sovereign.OwnerObservation {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.Globalization;
  using System.IO;
  using System.Runtime.InteropServices;
  using System.Security.Principal;
  using System.Security.Cryptography;
  using System.Text;
  using System.Text.RegularExpressions;

  internal sealed class ObservationDeniedV1 : Exception {
    internal readonly string Code;
    internal ObservationDeniedV1(string code) : base(code) { Code=code; }
  }
  internal sealed class RetainedProcessV1 : IDisposable {
    internal IntPtr Handle;
    internal uint Pid;
    internal long Birth;
    internal string Image,CommandHash,Role;
    internal bool LimitedOperator,CaretakerCommand,KeeperCommand,CaretakerClientCommand,HighOperatorRequired;
    internal RetainedProcessV1 Parent;
    public void Dispose() { if(Parent!=null){Parent.Dispose();Parent=null;}if(Handle!=IntPtr.Zero) { NativeOwnerObservationV1.CloseHandle(Handle); Handle=IntPtr.Zero; } }
  }
  internal sealed class NativeCensusV1 : IDisposable {
    internal readonly List<RetainedProcessV1> Rows=new List<RetainedProcessV1>();
    internal string Digest;
    internal DateTime ObservedAtUtc;
    public void Dispose() { foreach(var row in Rows)row.Dispose(); Rows.Clear(); }
  }
  internal static class NativeOwnerObservationV1 {
    internal const string SourceRoot=@"C:\Users\Stephan Callear\Documents\GitHub\stephan-os";
    internal const string PowerShell=@"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe";
    internal const string Node=@"C:\Program Files\nodejs\node.exe";
    internal const string Governor=SourceRoot+@"\scripts\windows\run-vr-resource-governor.ps1";
    internal const string Caretaker=SourceRoot+@"\scripts\windows\run-sovereign-commander-hidden.ps1";
    internal const string Core=SourceRoot+@"\scripts\stephanos-core-daemon.mjs";
    internal const string Commander=SourceRoot+@"\scripts\sovereign-commander-http.mjs";
    internal const string SignedBridge=SourceRoot+@"\scripts\windows\invoke-openclaw-github-operator-bridge.ps1";
    internal const string SignedOperator=SourceRoot+@"\scripts\openclaw-github-operator.mjs";
    internal const string SignedProcessing=@"C:\Users\Stephan Callear\Documents\OpenClaw-Standalone\mission-runner\orchestrator\worker-queue\openclaw-signed\processing\";
    const uint QueryAndSynchronize=0x101000;
    // Independent fixed census resource budgets. No truncation or requester-selected cap.
    internal const int CensusMaximumOsRows=4096, CensusMaximumCandidates=512, CensusRetainBatchWidth=32;
    internal static void AssertCensusCandidateBudget(int totalRows,int candidateRows) {
      Require(totalRows>=1 && totalRows<=CensusMaximumOsRows,"OWNER_OBSERVATION_CENSUS_UNPROVEN");
      Require(candidateRows>=0 && candidateRows<=CensusMaximumCandidates && candidateRows<=totalRows,"OWNER_OBSERVATION_CENSUS_BOUND");
    }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct ProcessEntry {
      internal uint Size,Usage,Pid; internal UIntPtr Heap;
      internal uint Module,Threads,ParentPid; internal int Priority; internal uint Flags;
      [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] internal string Name;
    }
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot,ref ProcessEntry row);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot,ref ProcessEntry row);
    [DllImport("kernel32.dll",SetLastError=true)] internal static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint GetProcessId(IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr process,uint milliseconds);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetProcessTimes(IntPtr process,out long birth,out long exited,out long kernel,out long user);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr process,uint flags,StringBuilder image,ref uint size);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process,int kind,IntPtr data,uint size,out uint returned);
    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int kind,IntPtr data,uint size,out uint returned);
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CommandLineToArgvW(string command,out int count);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr data);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,out uint data,uint size,out uint returned);
    [DllImport("advapi32.dll",EntryPoint="GetTokenInformation",SetLastError=true)] static extern bool GetTokenBuffer(IntPtr token,int kind,IntPtr data,uint size,out uint returned);

    internal static void Require(bool value,string code) { if(!value)throw new ObservationDeniedV1(code); }
    internal static string Hash(byte[] bytes) { using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant(); }
    internal static string HashText(string value) { return Hash(Encoding.UTF8.GetBytes(value)); }
    internal static void Deadline(Stopwatch clock) { Require(clock!=null && clock.ElapsedMilliseconds<=5000,"OWNER_OBSERVATION_CENSUS_DEADLINE"); }
    internal static string Boot() {
      IntPtr data=Marshal.AllocHGlobal(32);
      try {
        for(int i=0;i<32;i+=8)Marshal.WriteInt64(data,i,0);
        uint returned;
        Require(NtQuerySystemInformation(90,data,32,out returned)==0 && returned==32 &&
          (Marshal.ReadInt32(data,16)==1 || Marshal.ReadInt32(data,16)==2),"OWNER_OBSERVATION_BOOT_UNPROVEN");
        byte[] bytes=new byte[16];Marshal.Copy(data,bytes,0,16);var boot=new Guid(bytes);
        Require(boot!=Guid.Empty,"OWNER_OBSERVATION_BOOT_UNPROVEN");return boot.ToString("N");
      } finally { Marshal.FreeHGlobal(data); }
    }
    static Dictionary<uint,string> Snapshot(Stopwatch clock) {
      IntPtr snapshot=CreateToolhelp32Snapshot(2,0);
      Require(snapshot!=IntPtr.Zero && snapshot!=new IntPtr(-1),"OWNER_OBSERVATION_CENSUS_UNPROVEN");
      try {
        var row=new ProcessEntry {Size=(uint)Marshal.SizeOf(typeof(ProcessEntry))};
        Require(Process32FirstW(snapshot,ref row),"OWNER_OBSERVATION_CENSUS_UNPROVEN");
        var result=new Dictionary<uint,string>();var seen=new HashSet<uint>();int count=0;
        while(true) {
          Deadline(clock);
          Require(++count<=CensusMaximumOsRows && seen.Add(row.Pid) && !String.IsNullOrWhiteSpace(row.Name),"OWNER_OBSERVATION_CENSUS_UNPROVEN");
          string name=row.Name.ToLowerInvariant();
          if(name=="powershell.exe" || name=="node.exe") {
            Require(row.Pid>0,"OWNER_OBSERVATION_CENSUS_BOUND");AssertCensusCandidateBudget(count,result.Count+1);result.Add(row.Pid,name);
          }
          row.Size=(uint)Marshal.SizeOf(typeof(ProcessEntry));
          if(!Process32NextW(snapshot,ref row)) {Require(Marshal.GetLastWin32Error()==18,"OWNER_OBSERVATION_CENSUS_UNPROVEN");break;}
        }
        return result;
      } finally { CloseHandle(snapshot); }
    }
    internal static string ReadCommand(IntPtr handle) {
      IntPtr data=Marshal.AllocHGlobal(65536);byte[] bytes=null;
      try {
        for(int i=0;i<65536;i+=8)Marshal.WriteInt64(data,i,0);
        uint actual;
        Require(NtQueryInformationProcess(handle,60,data,65536,out actual)==0 && actual>=16 && actual<=65536,"OWNER_OBSERVATION_COMMAND_UNPROVEN");
        ushort length=(ushort)Marshal.ReadInt16(data),maximum=(ushort)Marshal.ReadInt16(data,2);
        ulong start=(ulong)data.ToInt64(),pointer=(ulong)Marshal.ReadIntPtr(data,8).ToInt64();
        Require(length>0 && length%2==0 && maximum%2==0 && length<=maximum && Marshal.ReadInt32(data,4)==0 &&
          start<=UInt64.MaxValue-actual && pointer>=start+16 && pointer<=start+actual && maximum<=start+actual-pointer,"OWNER_OBSERVATION_COMMAND_UNPROVEN");
        bytes=new byte[length];Marshal.Copy(new IntPtr((long)pointer),bytes,0,length);
        string command=new UnicodeEncoding(false,false,true).GetString(bytes);
        Require(!String.IsNullOrWhiteSpace(command) && command.IndexOf('\0')<0,"OWNER_OBSERVATION_COMMAND_UNPROVEN");return command;
      } finally { if(bytes!=null)Array.Clear(bytes,0,bytes.Length);for(int i=0;i<65536;i+=8)Marshal.WriteInt64(data,i,0);Marshal.FreeHGlobal(data); }
    }
    internal static string Image(IntPtr handle) {
      var image=new StringBuilder(1024);uint size=1024;
      Require(QueryFullProcessImageNameW(handle,0,image,ref size) && size>0 && size<1024,"OWNER_OBSERVATION_IMAGE_UNPROVEN");return image.ToString();
    }
    internal static bool LimitedOperator(IntPtr process,string sid,bool requireLimited) {
      IntPtr token;
      Require(OpenProcessToken(process,8,out token),"OWNER_OBSERVATION_TOKEN_UNPROVEN");
      try {
        uint elevated,returned;
        Require(GetTokenInformation(token,20,out elevated,4,out returned) && returned==4 && elevated<=1,"OWNER_OBSERVATION_TOKEN_UNPROVEN");
        using(var identity=new WindowsIdentity(token)) {
          bool same=identity.User!=null && identity.User.Value==sid;
          return same && (!requireLimited || (elevated==0 && !EnabledAdministrator(token)));
        }
      } finally { CloseHandle(token); }
    }
    internal static bool EnabledAdministrator(IntPtr token) {
      uint needed;bool first=GetTokenBuffer(token,2,IntPtr.Zero,0,out needed);
      Require(!first && Marshal.GetLastWin32Error()==122 && needed>=8 && needed<=65536,"OWNER_OBSERVATION_GROUPS_UNPROVEN");
      IntPtr data=Marshal.AllocHGlobal((int)needed);
      try {
        uint actual;Require(GetTokenBuffer(token,2,data,needed,out actual) && actual==needed,"OWNER_OBSERVATION_GROUPS_UNPROVEN");
        uint count=(uint)Marshal.ReadInt32(data);Require(count>0 && count<=4096 && 8UL+count*16UL<=needed,"OWNER_OBSERVATION_GROUPS_UNPROVEN");
        ulong begin=(ulong)data.ToInt64(),end=begin+needed;bool administrator=false;
        for(uint i=0;i<count;i++) {
          IntPtr sid=Marshal.ReadIntPtr(data,8+(int)i*16);ulong pointer=(ulong)sid.ToInt64();
          Require(pointer>=begin+8+count*16UL && pointer<=end-8,"OWNER_OBSERVATION_GROUP_SID_UNPROVEN");
          int subAuthorities=Marshal.ReadByte(sid,1);Require(Marshal.ReadByte(sid)==1 && subAuthorities<=15 && (ulong)(8+subAuthorities*4)<=end-pointer,"OWNER_OBSERVATION_GROUP_SID_UNPROVEN");
          uint attributes=(uint)Marshal.ReadInt32(data,16+(int)i*16);
          if(new SecurityIdentifier(sid).Value=="S-1-5-32-544" && (attributes&4)!=0 && (attributes&16)==0)administrator=true;
        }return administrator;
      }finally {Marshal.FreeHGlobal(data);}
    }
    internal static bool HighOperator(IntPtr process,string sid) {
      IntPtr token;Require(OpenProcessToken(process,8,out token),"OWNER_OBSERVATION_HIGH_TOKEN_UNPROVEN");
      try {uint elevated,type=0,returned;Require(GetTokenInformation(token,20,out elevated,4,out returned) && returned==4 && GetTokenInformation(token,8,out type,4,out returned) && returned==4,"OWNER_OBSERVATION_HIGH_TOKEN_UNPROVEN");
        using(var identity=new WindowsIdentity(token))return type==1 && elevated==1 && identity.User!=null && identity.User.Value==sid && EnabledAdministrator(token);
      }finally {CloseHandle(token);}
    }
    internal static RetainedProcessV1 BindServerLauncher(ObserverContextV1 context) {
      var self=Retain((uint)Process.GetCurrentProcess().Id,context.Manifest.OperatorSid);
      try {Require(String.Equals(self.Image,context.Helper,StringComparison.OrdinalIgnoreCase) && Arguments(ReadCommand(self.Handle)).Length==1 && HighOperator(self.Handle,context.Manifest.OperatorSid),"OWNER_OBSERVATION_SERVER_FIXED_HIGH_ENTRY_UNPROVEN");
        var parent=Retain(ParentPid(self.Handle),context.Manifest.OperatorSid);self.Parent=parent;
        string[] args=Arguments(ReadCommand(parent.Handle));
        Require(String.Equals(parent.Image,context.Launcher,StringComparison.OrdinalIgnoreCase) && args.Length==1 && SamePath(args[0],context.Launcher) && parent.Birth<=self.Birth && HighOperator(parent.Handle,context.Manifest.OperatorSid),"OWNER_OBSERVATION_NATIVE_LAUNCHER_PARENT_UNPROVEN");
        self.HighOperatorRequired=true;parent.HighOperatorRequired=true;RevalidateOwner(self,context.Manifest.OperatorSid);return self;
      }catch{self.Dispose();throw;}
    }
    static bool ExactCommand(string command,string image,string tail) {
      string normalized=command.TrimEnd(' ','\t');
      return String.Equals(normalized,'"'+image+"\" "+tail,StringComparison.OrdinalIgnoreCase) ||
        String.Equals(normalized,image+' '+tail,StringComparison.OrdinalIgnoreCase);
    }
    internal static bool IsCaretaker(string image,string command) {
      if(!String.Equals(image,PowerShell,StringComparison.OrdinalIgnoreCase))return false;
      string tail="-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \""+Caretaker+"\"";
      foreach(string suffix in new[]{""," -RequireCapabilityVersion 2026-10-18-island-action-contract-v6"}) {
        if(ExactCommand(command,PowerShell,tail+suffix) || ExactCommand(command,"powershell.exe",tail+suffix))return true;
      }
      return false;
    }
    internal static string[] Arguments(string command) {
      int count;IntPtr memory=CommandLineToArgvW(command,out count);
      Require(memory!=IntPtr.Zero && count>0 && count<=32,"OWNER_OBSERVATION_ARGUMENTS_UNPROVEN");
      try {var result=new string[count];for(int i=0;i<count;i++)result[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory,i*IntPtr.Size));return result;}
      finally {LocalFree(memory);}
    }
    static bool SamePath(string left,string right) {return String.Equals(left.Replace('/','\\'),right,StringComparison.OrdinalIgnoreCase);}
    static bool Request(string value) {
      if(value==null || !value.StartsWith(SignedProcessing,StringComparison.OrdinalIgnoreCase))return false;
      string leaf=value.Substring(SignedProcessing.Length);
      return Regex.IsMatch(leaf,@"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\.json\.request\.json\z",RegexOptions.CultureInvariant) &&
        String.Equals(Path.GetFullPath(value),value,StringComparison.OrdinalIgnoreCase);
    }
    internal static bool IsKeeper(string image,string command) {
      string[] args=Arguments(command);
      return args.Length==2 && args[1]=="--signed-executor-client-v1" &&
        SamePath(args[0],image) && image.StartsWith(ObserverContextV1.ProtectedRoot+"\\",StringComparison.OrdinalIgnoreCase) &&
        Path.GetFileName(image)=="observer.exe";
    }
    internal static bool IsCaretakerClient(string image,string command) {
      string[] args=Arguments(command);
      return args.Length==2 && args[1]=="--caretaker-client-v1" && SamePath(args[0],image) &&
        image.StartsWith(ObserverContextV1.ProtectedRoot+"\\",StringComparison.OrdinalIgnoreCase) && Path.GetFileName(image)=="observer.exe";
    }
    internal static uint ParentPid(IntPtr handle) {
      IntPtr data=Marshal.AllocHGlobal(48);
      try {uint returned;Require(NtQueryInformationProcess(handle,0,data,48,out returned)==0 && returned==48,"OWNER_OBSERVATION_PARENT_METADATA_UNPROVEN");
        long parent=Marshal.ReadIntPtr(data,40).ToInt64();Require(parent>0 && parent<=UInt32.MaxValue,"OWNER_OBSERVATION_PARENT_METADATA_UNPROVEN");return (uint)parent;
      }finally {Marshal.FreeHGlobal(data);}
    }
    internal static void BindCaretakerParent(RetainedProcessV1 child,string sid) {
      Require(child.CaretakerClientCommand && child.Parent==null,"OWNER_OBSERVATION_CARETAKER_PARENT_REFUSED");
      var parent=Retain(ParentPid(child.Handle),sid);
      try {Require(parent.CaretakerCommand && parent.Birth<=child.Birth && parent.Pid!=child.Pid && LimitedOperator(parent.Handle,sid,true),"OWNER_OBSERVATION_CARETAKER_PARENT_UNPROVEN");
        RevalidateOwner(parent,sid);Require(ParentPid(child.Handle)==parent.Pid,"OWNER_OBSERVATION_CARETAKER_PARENT_CHANGED");child.Parent=parent;parent=null;
      }finally {if(parent!=null)parent.Dispose();}
    }
    internal static string Classify(string image,string command) {
      if(command.IndexOf("invoke-openclaw-github-operator-bridge.ps1",StringComparison.OrdinalIgnoreCase)>=0 ||
         command.IndexOf("openclaw-github-operator.mjs",StringComparison.OrdinalIgnoreCase)>=0) {
        string[] args=Arguments(command);bool exact=false;
        if(String.Equals(image,PowerShell,StringComparison.OrdinalIgnoreCase) && args.Length==10)
          exact=(SamePath(args[0],PowerShell) || String.Equals(args[0],"powershell.exe",StringComparison.OrdinalIgnoreCase)) &&
            args[1]=="-NoProfile" && args[2]=="-ExecutionPolicy" && args[3]=="Bypass" && args[4]=="-File" &&
            SamePath(args[5],SignedBridge) && args[6]=="-RequestPath" && Request(args[7]) && args[8]=="-StephanosRepositoryRoot" && SamePath(args[9],SourceRoot);
        if(String.Equals(image,Node,StringComparison.OrdinalIgnoreCase) && args.Length==3)
          exact=(SamePath(args[0],Node) || String.Equals(args[0],"node.exe",StringComparison.OrdinalIgnoreCase)) && SamePath(args[1],SignedOperator) && Request(args[2]);
        Require(exact,"OWNER_OBSERVATION_SIGNED_EXECUTOR_COMMAND_MISMATCH");return "SIGNED_EXECUTOR";
      }
      if(command.IndexOf("run-vr-resource-governor.ps1",StringComparison.OrdinalIgnoreCase)>=0) {
        Require(String.Equals(image,PowerShell,StringComparison.OrdinalIgnoreCase) && ExactCommand(command,PowerShell,
          "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \""+Governor+"\" -Action Watch"),"OWNER_OBSERVATION_GOVERNOR_COMMAND_MISMATCH");return "GOVERNOR";
      }
      foreach(var pair in new[]{new[]{Core,"CORE"},new[]{Commander,"COMMANDER"}}) {
        if(command.IndexOf(Path.GetFileName(pair[0]),StringComparison.OrdinalIgnoreCase)<0)continue;
        Require(String.Equals(image,Node,StringComparison.OrdinalIgnoreCase) && ExactCommand(command,Node,'"'+pair[0]+'"'),"OWNER_OBSERVATION_NODE_COMMAND_MISMATCH");return pair[1];
      }
      return "OTHER";
    }
    internal static RetainedProcessV1 Retain(uint pid,string operatorSid) {
      var row=new RetainedProcessV1 {Pid=pid,Handle=OpenProcess(QueryAndSynchronize,false,pid)};
      if(row.Handle==IntPtr.Zero)throw new ObservationDeniedV1(Marshal.GetLastWin32Error()==5?"OWNER_OBSERVATION_NATIVE_ACCESS_DENIED":"OWNER_OBSERVATION_NATIVE_OPEN_UNPROVEN");
      try {
        long exited,kernel,user;
        Require(GetProcessId(row.Handle)==pid && WaitForSingleObject(row.Handle,0)==258 &&
          GetProcessTimes(row.Handle,out row.Birth,out exited,out kernel,out user) && row.Birth>0,"OWNER_OBSERVATION_PROCESS_UNPROVEN");
        row.Image=Image(row.Handle);string command=ReadCommand(row.Handle);
        row.CommandHash=HashText(command);row.Role=Classify(row.Image,command);row.CaretakerCommand=IsCaretaker(row.Image,command);row.KeeperCommand=IsKeeper(row.Image,command);row.CaretakerClientCommand=IsCaretakerClient(row.Image,command);command=null;
        row.LimitedOperator=row.Role=="OTHER" || LimitedOperator(row.Handle,operatorSid,true);
        Require(row.LimitedOperator,"OWNER_OBSERVATION_MATCHING_OWNER_TOKEN_MISMATCH");return row;
      } catch {row.Dispose();throw;}
    }
    internal static RetainedProcessV1 AdoptSelfHandle(IntPtr handle,uint kernelPeerPid) {
      // A received numeric handle is untrusted until native type/PID checks
      // establish it is this pipe peer's process. Never close an arbitrary
      // received handle on a malformed/unverified frame.
      Require(handle!=IntPtr.Zero && handle!=new IntPtr(-1) && GetProcessId(handle)==kernelPeerPid,
        "OWNER_OBSERVATION_SELF_HANDLE_UNPROVEN");
      var row=new RetainedProcessV1 {Handle=handle,Pid=kernelPeerPid};
      try {
        long exited,kernel,user;
        Require(WaitForSingleObject(handle,0)==258 && GetProcessTimes(handle,out row.Birth,out exited,out kernel,out user) && row.Birth>0,
          "OWNER_OBSERVATION_SELF_HANDLE_UNPROVEN");
        row.Image=Image(handle);string command=ReadCommand(handle);row.CommandHash=HashText(command);row.Role="OTHER";command=null;return row;
      } catch {row.Dispose();throw;}
    }
    internal static void Revalidate(RetainedProcessV1 row) {
      long birth,exited,kernel,user;
      Require(row.Handle!=IntPtr.Zero && GetProcessId(row.Handle)==row.Pid && WaitForSingleObject(row.Handle,0)==258 &&
        GetProcessTimes(row.Handle,out birth,out exited,out kernel,out user) && birth==row.Birth &&
        String.Equals(Image(row.Handle),row.Image,StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_IDENTITY_CHANGED");
      string command=ReadCommand(row.Handle);
      Require(HashText(command)==row.CommandHash && Classify(row.Image,command)==row.Role,"OWNER_OBSERVATION_COMMAND_CHANGED");command=null;
    }
    internal static void RevalidateOwner(RetainedProcessV1 row,string operatorSid) {
      Revalidate(row);
      Require(row.HighOperatorRequired?HighOperator(row.Handle,operatorSid):((row.Role=="OTHER" && !row.CaretakerCommand && !row.KeeperCommand && !row.CaretakerClientCommand) || LimitedOperator(row.Handle,operatorSid,true)),"OWNER_OBSERVATION_MATCHING_OWNER_TOKEN_CHANGED");
      if(row.Parent!=null){Require(ParentPid(row.Handle)==row.Parent.Pid && row.Parent.Birth<=row.Birth,"OWNER_OBSERVATION_CARETAKER_PARENT_CHANGED");RevalidateOwner(row.Parent,operatorSid);}
    }
    internal static bool DuplicateTargetMatches(IntPtr handle,RetainedProcessV1 row) {
      long birth,exited,kernel,user;
      return handle!=IntPtr.Zero && GetProcessId(handle)==row.Pid && WaitForSingleObject(handle,0)==258 &&
        GetProcessTimes(handle,out birth,out exited,out kernel,out user) && birth==row.Birth &&
        String.Equals(Image(handle),row.Image,StringComparison.OrdinalIgnoreCase) && HashText(ReadCommand(handle))==row.CommandHash;
    }
    internal static void AssertSameCensusCandidates(Dictionary<uint,string> first,Dictionary<uint,string> next) {
      Require(first!=null && next!=null && first.Count==next.Count && first.Count<=CensusMaximumCandidates,"OWNER_OBSERVATION_CENSUS_CHANGED");
      foreach(var candidate in first) {
        string name;Require(candidate.Key>0 && (candidate.Value=="node.exe" || candidate.Value=="powershell.exe") && next.TryGetValue(candidate.Key,out name) && name==candidate.Value,"OWNER_OBSERVATION_CENSUS_CHANGED");
      }
    }
    internal static NativeCensusV1 Capture(string operatorSid) {
      var census=new NativeCensusV1();var clock=Stopwatch.StartNew();string boot=Boot();
      try {
        var first=Snapshot(clock);
        // Work is staged in bounded batches; all query handles remain retained until the consumer boundary.
        // Prior/replacement censuses may coexist, so per-generation bound is not a global handle-count claim.
        Require(first.Count<=CensusMaximumCandidates,"OWNER_OBSERVATION_CENSUS_BOUND");
        var pids=new List<uint>(first.Keys);pids.Sort();
        for(int offset=0;offset<pids.Count;offset+=CensusRetainBatchWidth) {
          Deadline(clock);int end=Math.Min(pids.Count,offset+CensusRetainBatchWidth);
          for(int index=offset;index<end;index++) {
            Deadline(clock);uint pid=pids[index];Require(census.Rows.Count<CensusMaximumCandidates,"OWNER_OBSERVATION_CENSUS_BOUND");
            RetainedProcessV1 row=null;
            try {
              row=Retain(pid,operatorSid);
              Require(String.Equals(Path.GetFileName(row.Image),first[pid],StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_CENSUS_CHANGED");
              census.Rows.Add(row);row=null;
            } finally {if(row!=null)row.Dispose();}
          }
        }
        Require(census.Rows.Count==first.Count,"OWNER_OBSERVATION_CENSUS_UNPROVEN");
        var second=Snapshot(clock);
        AssertSameCensusCandidates(first,second);
        foreach(var row in census.Rows) {
          Require(second.ContainsKey(row.Pid) && second[row.Pid]==first[row.Pid],"OWNER_OBSERVATION_CENSUS_CHANGED");
          RevalidateOwner(row,operatorSid);Deadline(clock);
        }
        Require(boot==Boot(),"OWNER_OBSERVATION_BOOT_CHANGED");
        census.Rows.Sort((a,b)=>a.Pid.CompareTo(b.Pid));var text=new StringBuilder();
        foreach(var row in census.Rows) {Deadline(clock);text.Append(row.Pid.ToString(CultureInfo.InvariantCulture)).Append('|').Append(row.Birth).Append('|').Append(row.Role).Append('|').Append(row.CommandHash).Append('\n');}
        census.Digest=HashText(text.ToString());Deadline(clock);
        // A third bounded snapshot follows full retained identity revalidation and digest work.
        // This narrows, but cannot eliminate, process creation/exit races: observation is a sampled window, not atomic absence.
        var final=Snapshot(clock);AssertSameCensusCandidates(first,final);Deadline(clock);
        foreach(var row in census.Rows) {
          Deadline(clock);
          Require(row.Handle!=IntPtr.Zero && GetProcessId(row.Handle)==row.Pid && WaitForSingleObject(row.Handle,0)==258,"OWNER_OBSERVATION_IDENTITY_CHANGED");
        }
        Require(boot==Boot(),"OWNER_OBSERVATION_BOOT_CHANGED");Deadline(clock);
        census.ObservedAtUtc=DateTime.UtcNow;return census;
      } catch {census.Dispose();throw;}
    }
  }
}
