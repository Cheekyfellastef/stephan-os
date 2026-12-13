namespace Stephanos.Sovereign.CoreRetirement {
  using System;
  using System.Diagnostics;
  using System.IO;
  using System.Reflection;
  using System.Runtime.InteropServices;
  using System.Text;
  using Microsoft.Win32.SafeHandles;
  internal static class SovereignCoreRetirementGuardFixturesV1 {
    static int assertions;
    static readonly DateTime Boot=new DateTime(2026,1,2,0,0,0,DateTimeKind.Utc),Now=new DateTime(2026,1,3,0,0,0,DateTimeKind.Utc);
    static void Assert(bool value,string code){if(!value)throw new Exception(code);assertions++;}
    static void Denied(Action action,string code){bool denied=false;try{action();}catch(CoreRetirementDeniedV1){denied=true;}catch(IOException){denied=true;}catch(UnauthorizedAccessException){denied=true;}Assert(denied,code);}
    static string Record(int pid){return "{\"schemaVersion\":\"stephanos.core-daemon-lock.v1\",\"pid\":"+pid+",\"sourceHead\":\""+new string('d',40)+"\",\"startedAtUtc\":\"2026-01-01T00:00:00.000Z\"}";}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CreateHardLinkW(string link,string existing,IntPtr security);
    [StructLayout(LayoutKind.Sequential)]struct RootInfo {
      internal uint Attributes;internal System.Runtime.InteropServices.ComTypes.FILETIME Created,Accessed,Written;
      internal uint Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandle(SafeFileHandle handle,out RootInfo info);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle,StringBuilder output,uint size,uint flags);
    static string PhysicalDirectory(SafeFileHandle handle,out string identity){
      RootInfo info=new RootInfo();Assert(!handle.IsInvalid && GetFileInformationByHandle(handle,out info) && (info.Attributes&0x410)==0x10,"FIXTURE_PHYSICAL_DIRECTORY_UNPROVEN");
      var path=new StringBuilder(4096);uint size=GetFinalPathNameByHandleW(handle,path,4096,0);Assert(size>0 && size<4096,"FIXTURE_PHYSICAL_DIRECTORY_PATH_UNPROVEN");
      identity=info.Volume.ToString("x8")+":"+info.IndexHigh.ToString("x8")+info.IndexLow.ToString("x8");return path.ToString().TrimEnd('\\');
    }
    sealed class Fixture : IDisposable {
      internal readonly string Root,Lock,Archive;internal readonly CoreRetirementIncidentV1 Incident;internal readonly byte[] Bytes;
      readonly SafeFileHandle rootPin;readonly string rootIdentity,rootPhysical;
      internal Fixture(string text){
        Root=Path.Combine(Path.GetTempPath(),"stph-core-retirement-fixture-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(Root);
        rootPin=CreateFileW(Root,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);rootPhysical=PhysicalDirectory(rootPin,out rootIdentity);
        Lock=Path.Combine(Root,"stephanos-core-daemon.lock.json");Archive=Path.Combine(Root,"retired");Directory.CreateDirectory(Archive);Bytes=new UTF8Encoding(false,true).GetBytes(text);File.WriteAllBytes(Lock,Bytes);
        File.SetCreationTimeUtc(Lock,new DateTime(2026,1,1,0,0,0,DateTimeKind.Utc));File.SetLastWriteTimeUtc(Lock,new DateTime(2026,1,1,0,0,0,DateTimeKind.Utc));
        using(var handle=new StephanosCoreLockRecoveryV1(Lock))Incident=CoreRetirementIncidentV1.ForFixture(Lock,Archive,handle.Digest,handle.FileIdentity,handle.CreatedUtc,handle.WrittenUtc,Boot,Now);
      }
      public void Dispose(){
        string currentIdentity;Assert(PhysicalDirectory(rootPin,out currentIdentity)==rootPhysical && currentIdentity==rootIdentity,"FIXTURE_CLEANUP_ROOT_IDENTITY_CHANGED");
        using(var temp=CreateFileW(Path.GetTempPath(),0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero)){
          string tempIdentity;string physicalTemp=PhysicalDirectory(temp,out tempIdentity);
          Assert(String.Equals(Path.GetDirectoryName(rootPhysical),physicalTemp,StringComparison.OrdinalIgnoreCase) && Path.GetFileName(rootPhysical).StartsWith("stph-core-retirement-fixture-",StringComparison.Ordinal),"FIXTURE_CLEANUP_OUTSIDE_PHYSICAL_TEMP");
        }
        var pending=new System.Collections.Generic.Stack<string>();pending.Push(Root);
        while(pending.Count>0){string directory=pending.Pop();foreach(string child in Directory.GetFileSystemEntries(directory)){
          Assert(Path.GetFullPath(child).StartsWith(Path.GetFullPath(Root)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase) && (File.GetAttributes(child)&FileAttributes.ReparsePoint)==0,"FIXTURE_CLEANUP_DESCENDANT_UNSAFE");
          if(Directory.Exists(child))pending.Push(child);
        }}
        // The real root handle denies replacement throughout validation. Close
        // it only after verifying this private physical subtree, then remove it.
        rootPin.Dispose();Directory.Delete(Root,true);
      }
    }
    sealed class Capture : ICoreRetirementCaptureV1 {
      internal bool IsComplete=true,Present;internal int Count;internal string Census=new string('e',64),Guid=new string('c',32);internal DateTime BootTime=Boot;internal bool RevalidationDenied;internal Action OnDispose;
      public DateTime NowUtc{get{return Now;}} public DateTime BootUtc{get{return BootTime;}} public string BootGuid{get{return Guid;}} public string Digest{get{return Census;}}
      public bool Complete{get{return IsComplete;}}public int CoreCount{get{return Count;}}public bool OldPidPresent{get{return Present;}}
      public void Revalidate(){if(RevalidationDenied)throw new CoreRetirementDeniedV1("CORE_RETIREMENT_FIXTURE_REVALIDATION_DENIED");}
      public void Dispose(){if(OnDispose!=null)OnDispose();}
    }
    sealed class Evidence : ICoreRetirementEvidenceV1 {
      internal string Fault;internal int Captures,SourceReads,Disposals;internal Fixture Fixture;internal Action LastSource,AfterCaptureDispose;
      public void AssertSource(CoreRetirementIncidentV1 incident){
        SourceReads++;if(Fault=="source-change" && SourceReads==2)throw new CoreRetirementDeniedV1("CORE_RETIREMENT_FIXTURE_SOURCE_CHANGED");
        if(SourceReads==3 && LastSource!=null)LastSource();
      }
      public ICoreRetirementCaptureV1 Capture(int oldPid){
        Assert(oldPid==53,"OLD_PID_WAS_NOT_PARSED_FROM_EXCLUSIVE_LOCK");Captures++;var value=new Capture();
        if(Fault=="incomplete")value.IsComplete=false;
        if(Fault=="live-core" || (Fault=="new-core" && Captures==2))value.Count=1;
        if(Fault=="foreign-reused-pid")value.Present=true;
        if(Fault=="boot-guid-change" && Captures==2)value.Guid=new string('f',32);
        if(Fault=="boot-time-change" && Captures==2)value.BootTime=Boot.AddMinutes(1);
        if(Fault=="census-change" && Captures==2)value.Census=new string('f',64);
        if(Fault=="retained-identity-change")value.RevalidationDenied=true;
        value.OnDispose=delegate{Disposals++;if(AfterCaptureDispose!=null)AfterCaptureDispose();};return value;
      }
    }
    static void ExpectOriginal(Fixture value){Assert(File.ReadAllText(value.Lock)==Encoding.UTF8.GetString(value.Bytes),"REFUSAL_CHANGED_ORIGINAL_LOCK");}
    static void WxAttempt(string path,bool expectedSuccess){
      // A real Node child exercises the daemon's existing open('wx') primitive.
      var start=new ProcessStartInfo(@"C:\Program Files\nodejs\node.exe");start.UseShellExecute=false;start.CreateNoWindow=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;
      start.WorkingDirectory=Path.GetDirectoryName(path);start.EnvironmentVariables.Clear();start.EnvironmentVariables["SystemRoot"]=@"C:\Windows";start.EnvironmentVariables["WINDIR"]=@"C:\Windows";start.EnvironmentVariables["PATH"]=@"C:\Windows\System32";
      string script="const fs=require('fs');try{const f=fs.openSync(process.argv[1],'wx');fs.writeFileSync(f,'successor-lock');fs.closeSync(f);process.exit(0)}catch(e){process.exit(e.code==='EEXIST'||e.code==='EACCES'||e.code==='EPERM'?17:19)}";
      start.Arguments="-e \""+script+"\" \""+path+"\"";
      using(var child=Process.Start(start)){if(!child.WaitForExit(5000)){child.Kill();child.WaitForExit(2000);throw new Exception("OWN_WX_CHILD_DEADLINE");}Assert(child.ExitCode==(expectedSuccess?0:17),"WX_BOUNDARY_DISPOSITION_MISMATCH");}
    }
    public static int Main(){
      try{
        var disposition=typeof(StephanosCoreLockRecoveryV1).GetNestedType("Disposition",BindingFlags.NonPublic);Assert(Marshal.SizeOf(disposition)==1,"CLASSIC_DISPOSITION_NOT_BOOLEAN_ONE_BYTE");
        var stamp=CoreRetirementBootV1.Read();Assert(stamp.BootUtc<stamp.NowUtc && stamp.Guid.Length==32,"NATIVE_BOOT_TIME_AND_GUID_NOT_DISTINCT");
        Assert(CoreRetirementAnyPidV1.Present(Process.GetCurrentProcess().Id),"ANY_IMAGE_OWN_FIXTURE_PID_MISCLASSIFIED_ABSENT");
        foreach(string fault in new[]{"incomplete","live-core","new-core","foreign-reused-pid","boot-guid-change","boot-time-change","census-change","retained-identity-change","source-change"}){
          using(var value=new Fixture(Record(53))){var evidence=new Evidence{Fault=fault,Fixture=value};Denied(delegate{CoreLockRetirementEngineV1.Retire(value.Incident,evidence);},"FAULT_ACCEPTED_"+fault);ExpectOriginal(value);Assert(evidence.Disposals==evidence.Captures,"CAPTURE_HANDLES_NOT_CLOSED_"+fault);}
        }
        foreach(string malformed in new[]{Record(53)+"\n",Record(53)+"{}",Record(53).Replace("\"pid\":53","\"pid\":53,\"pid\":53"),Record(53).Replace("\"pid\":53","\"pid\":53,\"other\":true"),Record(53).Replace("\"pid\"","\"p\\u0069d\""),Record(53).Replace("\"pid\":53","\"pid\":5.3e1"),Record(53).Replace("\"pid\":53","\"pid\":2147483648"),Record(53).Replace("2026-01-01","2026-02-30"),Record(53).Replace(new string('d',40),new string('D',40))}){
          using(var value=new Fixture(malformed)){var evidence=new Evidence{Fixture=value};Denied(delegate{CoreLockRetirementEngineV1.Retire(value.Incident,evidence);},"NONCANONICAL_LOCK_ACCEPTED");Assert(evidence.Captures==0,"MALFORMED_LOCK_REACHED_PROCESS_PROOF");ExpectOriginal(value);}
        }
        using(var value=new Fixture(Record(53))){
          string archive=Path.Combine(value.Archive,value.Incident.Digest+".json");File.WriteAllText(archive,"existing evidence");
          Denied(delegate{CoreLockRetirementEngineV1.Retire(value.Incident,new Evidence{Fixture=value});},"EXISTING_ARCHIVE_OVERWRITTEN");ExpectOriginal(value);Assert(File.ReadAllText(archive)=="existing evidence","ARCHIVE_CHANGED_ON_REFUSAL");
        }
        using(var value=new Fixture(Record(53))){using(var archive=new CoreRetirementArchiveV1(value.Incident,value.Bytes)){
          string path=Path.Combine(value.Archive,value.Incident.Digest+".json");Assert(File.GetAccessControl(path).AreAccessRulesProtected,"FIXTURE_ARCHIVE_DACL_NOT_PROTECTED");
          Denied(delegate{File.WriteAllText(path,"overwrite");},"ARCHIVE_WRITE_PIN_NOT_HELD");Denied(delegate{File.Move(path,path+".moved");},"ARCHIVE_RENAME_PIN_NOT_HELD");
          var wrong=(byte[])value.Bytes.Clone();wrong[0]^=1;Denied(delegate{archive.Revalidate(wrong);},"ARCHIVE_READBACK_MISMATCH_ACCEPTED");
        }ExpectOriginal(value);}
        using(var value=new Fixture(Record(53))){using(var handle=new StephanosCoreLockRecoveryV1(value.Lock)){
          string link=value.Lock+".hardlink";Assert(CreateHardLinkW(link,value.Lock,IntPtr.Zero),"REAL_HARDLINK_FIXTURE_CREATION_FAILED");
          Denied(delegate{handle.Commit(value.Incident.Digest);},"FINAL_LOCK_HARDLINK_NOT_RECHECKED");File.Delete(link);
        }ExpectOriginal(value);}
        using(var value=new Fixture(Record(53))){
          var evidence=new Evidence{Fixture=value};bool successor=false;
          evidence.LastSource=delegate{
            WxAttempt(value.Lock,false);
            string path=Path.Combine(value.Archive,value.Incident.Digest+".json");Denied(delegate{File.Move(path,path+".moved");},"ARCHIVE_UNPINNED_BEFORE_LOCK_RETIREMENT");
          };
          evidence.AfterCaptureDispose=delegate{if(!successor){WxAttempt(value.Lock,true);successor=true;string path=Path.Combine(value.Archive,value.Incident.Digest+".json");Denied(delegate{File.Move(path,path+".moved");},"ARCHIVE_UNPINNED_BEFORE_OLD_OBJECT_CLOSED");}};
          CoreLockRetirementEngineV1.Retire(value.Incident,evidence);
          Assert(successor && File.ReadAllText(value.Lock)=="successor-lock","SUCCESSOR_LOCK_NOT_PRESERVED");Assert(evidence.Disposals==2,"SUCCESS_CAPTURES_NOT_CLOSED");
          Assert(File.ReadAllText(Path.Combine(value.Archive,value.Incident.Digest+".json"))==Encoding.UTF8.GetString(value.Bytes),"DURABLE_ARCHIVE_NOT_EXACT");
        }
        Assert(SovereignCoreLockRetirementGuardEntryV1.Main(new string[0])==2,"PRODUCTION_INGRESS_NOT_HELD");
        Console.WriteLine("CORE_RETIREMENT_GUARD_FIXTURES_PASS;assertions="+assertions+";hardlinkCreatedWhileExclusive=true;realNodeWxBeforeAndAfter=true;fixtureProtectedDacl=true;productionArchiveProtection=UNPROVEN;installed=false;runtimeQualified=false");return 0;
      }catch(Exception error){Console.Error.WriteLine("CORE_RETIREMENT_GUARD_FIXTURES_FAILED:"+error.GetType().Name+":"+error.Message);return 1;}
    }
  }
}
