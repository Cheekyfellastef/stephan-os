// TEST ONLY. This launcher admits one fixed disposable source-fixture recipe.
// Restricted CI tokens and these receipts confer no installed/runtime authority.
namespace Stephanos.Sovereign.Fixtures {
 using System; using System.Collections.Generic; using System.Diagnostics; using System.IO;
 using System.Reflection; using System.Runtime.InteropServices; using System.Security.Cryptography;
 using System.Security.Principal; using System.Text; using System.Threading; using System.Threading.Tasks;
 using System.Web.Script.Serialization; using Microsoft.Win32.SafeHandles;
 public static class SovereignCoreSourceCiLauncherV1 {
  const string Resource="Stephanos.CoreSourceCi.ManifestV1";
  const string PowerShell=@"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe";
  const int DeadlineMilliseconds=1200000, OutputMaximum=64*1024*1024;
  static readonly List<IDisposable> retained=new List<IDisposable>();
  static readonly List<IntPtr> retainedHandles=new List<IntPtr>();
  public static bool CustodyUnresolved { get; private set; }
  [StructLayout(LayoutKind.Sequential)] struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct STARTUPINFO {
   public int cb; public string reserved,desktop,title; public uint x,y,xsize,ysize,xchars,ychars,fill,flags;
   public ushort show,reserved2; public IntPtr reservedBytes,input,output,error;
  }
  [StructLayout(LayoutKind.Sequential)] struct STARTUPINFOEX { public STARTUPINFO start; public IntPtr attributes; }
  [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr process,thread; public uint pid,tid; }
  [StructLayout(LayoutKind.Sequential)] struct SECURITY_ATTRIBUTES { public int length; public IntPtr descriptor; public int inherit; }
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr value);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateFileW(string path,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetFileInformationByHandle(IntPtr handle,IntPtr information);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObjectW(IntPtr security,string name);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr information,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,IntPtr information,uint size,out uint returned);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool IsProcessInJob(IntPtr process,IntPtr job,out bool member);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr job,uint code);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool CreatePipe(out IntPtr read,out IntPtr write,ref SECURITY_ATTRIBUTES security,uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,int flags,ref IntPtr bytes);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list,uint flags,IntPtr attribute,IntPtr value,IntPtr size,IntPtr previous,IntPtr returned);
  [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcessW(string image,StringBuilder command,IntPtr processSecurity,IntPtr threadSecurity,bool inherit,uint flags,IntPtr environment,string cwd,ref STARTUPINFOEX startup,out PROCESS_INFORMATION process);
  [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcessAsUserW(IntPtr token,string image,StringBuilder command,IntPtr processSecurity,IntPtr threadSecurity,bool inherit,uint flags,IntPtr environment,string cwd,ref STARTUPINFOEX startup,out PROCESS_INFORMATION process);
  [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
  [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenThreadToken(IntPtr thread,uint access,bool self,out IntPtr token);
  [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,IntPtr information,uint size,out uint returned);
  [DllImport("advapi32.dll",SetLastError=true)] static extern bool CreateRestrictedToken(IntPtr original,uint flags,uint disabledCount,ref SID_AND_ATTRIBUTES disabled,uint deletedPrivilegeCount,IntPtr deletedPrivileges,uint restrictedCount,IntPtr restrictedSids,out IntPtr token);
  [DllImport("advapi32.dll",SetLastError=true)] static extern bool IsTokenRestricted(IntPtr token);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
  static void Need(bool value,string code){if(!value)throw new InvalidOperationException("CORE_SOURCE_CI_"+code);}
  static void Close(ref IntPtr value){if(value!=IntPtr.Zero&&value!=new IntPtr(-1)){Need(CloseHandle(value),"HANDLE_CLOSE");value=IntPtr.Zero;}}
  static IntPtr Memory(int size){var p=Marshal.AllocHGlobal(size);for(int i=0;i<size;i++)Marshal.WriteByte(p,i,0);return p;}
  static string Digest(Stream stream){using(var hash=SHA256.Create()){stream.Position=0;var result=BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant();stream.Position=0;return result;}}
  static string LocalPath(string value){Need(value!=null&&value.Length>3&&value.Length<=240&&value.IndexOfAny(new[]{'\r','\n','\0','"'})<0&&System.Text.RegularExpressions.Regex.IsMatch(value,@"^[A-Za-z]:\\")&&!value.Contains("/"),"LOCAL_PATH");Need(Path.GetFullPath(value)==value,"CANONICAL_PATH");return value;}
  static bool AllowedNode(string value){return String.Equals(value,@"C:\Program Files\nodejs\node.exe",StringComparison.OrdinalIgnoreCase)||System.Text.RegularExpressions.Regex.IsMatch(value,@"^C:\\hostedtoolcache\\windows\\node\\[0-9]+\.[0-9]+\.[0-9]+\\x64\\node\.exe$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);}
  static string TextDigest(string text){using(var stream=new MemoryStream(new UTF8Encoding(false,true).GetBytes(text)))return Digest(stream);}
  static bool AllowedPython(string image,string role){
   string expected=role=="CANONICAL_READ_ONLY_PACKAGE"?@"C:\Program Files\Stephanos\BuildRuntimes\Python-3.14.10-amd64-v1\python.exe":role=="TEST_ONLY_TEMP_PACKAGE"?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Temp\StephanosSourceFixturePython-3.14.10-v1\python.exe"):"";
   return expected.Length>0&&String.Equals(LocalPath(image),expected,StringComparison.OrdinalIgnoreCase);
  }
  static Dictionary<string,object> Manifest(){
   using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(Resource)){
    Need(stream!=null&&stream.Length>0&&stream.Length<=32768,"RESOURCE");var bytes=new byte[(int)stream.Length];Need(stream.Read(bytes,0,bytes.Length)==bytes.Length,"RESOURCE_READ");
    var value=new JavaScriptSerializer().DeserializeObject(new UTF8Encoding(false,true).GetString(bytes)) as Dictionary<string,object>;
    Need(value!=null&&value.Count==9,"MANIFEST_KEYS");foreach(var key in new[]{"repositoryRoot","nodeImage","nodeSha256","sourceHead","pythonImage","pythonSha256","pythonManifestJson","pythonManifestSha256","pythonRole"})Need(value.ContainsKey(key)&&value[key] is string,"MANIFEST_FIELDS");
    var root=LocalPath((string)value["repositoryRoot"]);Need(!root.EndsWith("\\",StringComparison.Ordinal),"ROOT_PATH");
    Need(AllowedNode(LocalPath((string)value["nodeImage"]))&&System.Text.RegularExpressions.Regex.IsMatch((string)value["nodeSha256"],"^[a-f0-9]{64}$")&&System.Text.RegularExpressions.Regex.IsMatch((string)value["sourceHead"],"^[a-f0-9]{40}$"),"MANIFEST_IDENTITY");
    Need(AllowedPython((string)value["pythonImage"],(string)value["pythonRole"])&&System.Text.RegularExpressions.Regex.IsMatch((string)value["pythonSha256"],"^[a-f0-9]{64}$"),"PYTHON_IDENTITY");return value;
   }
  }
  static void PinParents(string file,List<IDisposable> pins){
   var stack=new Stack<string>();for(string path=Path.GetDirectoryName(file);!String.IsNullOrEmpty(path);path=Path.GetDirectoryName(path))stack.Push(path);
   while(stack.Count>0){var path=stack.Pop();var raw=CreateFileW(path,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);var pin=new SafeFileHandle(raw,true);pins.Add(pin);var info=Memory(52);
    try{Need(!pin.IsInvalid&&GetFileInformationByHandle(raw,info)&&(Marshal.ReadInt32(info,0)&0x410)==0x10,"ANCESTOR_PIN");}finally{Marshal.FreeHGlobal(info);}}
  }
  static FileStream PinFile(string path,List<IDisposable> pins,int maximum){
   PinParents(path,pins);var raw=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);var pin=new SafeFileHandle(raw,true);pins.Add(pin);var info=Memory(52);
   try{Need(!pin.IsInvalid&&GetFileInformationByHandle(raw,info)&&(Marshal.ReadInt32(info,0)&0x410)==0&&Marshal.ReadInt32(info,32)==0&&Marshal.ReadInt32(info,40)>=1,"FILE_PIN");}finally{Marshal.FreeHGlobal(info);}
   var stream=new FileStream(pin,FileAccess.Read);pins.Add(stream);Need(stream.Length>0&&stream.Length<=maximum,"FILE_BOUND");return stream;
  }
  sealed class PythonInput { public FileStream Stream;public string Name,Sha256;public int Bytes; }
  static List<PythonInput> PinPython(Dictionary<string,object> value,List<IDisposable> pins){
   string text=(string)value["pythonManifestJson"],root=Path.GetDirectoryName((string)value["pythonImage"]);
   Need(TextDigest(text)==(string)value["pythonManifestSha256"]&&TextDigest(text.Replace("\r\n","\n"))=="cd4d94e5bbb28e644113013617363541d957bd50c403ca37ed4b56fe42ef8e92","PYTHON_MANIFEST_DIGEST");
   var manifest=new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string,object>;
   Need(manifest!=null&&manifest.Count==8&&(string)manifest["schemaVersion"]=="stephanos.starfield-python-runtime.v1"&&(string)manifest["version"]=="3.14.10"&&(string)manifest["archiveSha256"]=="90905e64a840557d8c1bc4f5b74db3d7ee85e3ffb217611cac1c7813acea4159","PYTHON_MANIFEST");
   var files=manifest["files"] as object[];Need(files!=null&&files.Length==37&&Directory.GetFileSystemEntries(root).Length==37,"PYTHON_NAMESPACE");
   var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);var result=new List<PythonInput>();long total=0;
   foreach(var item in files){
    var row=item as Dictionary<string,object>;Need(row!=null&&row.Count==3&&row.ContainsKey("name")&&row["name"] is string&&row.ContainsKey("sha256")&&row["sha256"] is string&&row.ContainsKey("bytes")&&row["bytes"] is int,"PYTHON_MEMBER");
    string name=(string)row["name"],hash=(string)row["sha256"];int length=(int)row["bytes"];
    Need(System.Text.RegularExpressions.Regex.IsMatch(name,"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$")&&!name.Contains("..")&&names.Add(name)&&System.Text.RegularExpressions.Regex.IsMatch(hash,"^[a-f0-9]{64}$")&&length>0&&length<=16777216,"PYTHON_MEMBER_BOUNDS");
    var stream=PinFile(Path.Combine(root,name),pins,16777216);Need(stream.Length==length&&Digest(stream)==hash,"PYTHON_MEMBER_HASH");
    if(name=="python.exe")Need(hash==(string)value["pythonSha256"],"PYTHON_IMAGE_HASH");
    result.Add(new PythonInput{Stream=stream,Name=name,Sha256=hash,Bytes=length});total+=length;
   }
   Need(total==24450611&&names.Contains("python.exe")&&names.Contains("python314._pth"),"PYTHON_CLOSURE");return result;
  }
  static void RevalidatePython(List<PythonInput> inputs,string image){Need(inputs.Count==37&&Directory.GetFileSystemEntries(Path.GetDirectoryName(image)).Length==37,"PYTHON_FINAL_NAMESPACE");foreach(var input in inputs)Need(input.Stream.Length==input.Bytes&&Digest(input.Stream)==input.Sha256,"PYTHON_FINAL_HASH");}
  static IntPtr TokenInfo(IntPtr token,int kind){uint size;GetTokenInformation(token,kind,IntPtr.Zero,0,out size);Need(size>0&&size<=65536,"TOKEN_BOUND");var p=Memory((int)size);if(!GetTokenInformation(token,kind,p,size,out size)){Marshal.FreeHGlobal(p);throw new InvalidOperationException("CORE_SOURCE_CI_TOKEN_READ");}return p;}
  static int TokenNumber(IntPtr token,int kind){var p=TokenInfo(token,kind);try{return Marshal.ReadInt32(p);}finally{Marshal.FreeHGlobal(p);}}
  static string TokenSid(IntPtr token){var p=TokenInfo(token,1);try{return new SecurityIdentifier(Marshal.ReadIntPtr(p)).Value;}finally{Marshal.FreeHGlobal(p);}}
  static bool EnabledAdministrators(IntPtr token){var p=TokenInfo(token,2);try{int count=Marshal.ReadInt32(p);Need(count>=0&&count<=256,"GROUP_COUNT");for(int i=0;i<count;i++){var entry=new IntPtr(p.ToInt64()+8+16L*i);var sid=new SecurityIdentifier(Marshal.ReadIntPtr(entry));uint flags=(uint)Marshal.ReadInt32(entry,8);if(sid.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid)&&(flags&4)!=0&&(flags&16)==0)return true;}return false;}finally{Marshal.FreeHGlobal(p);}}
  static void NoThreadToken(IntPtr thread){IntPtr token;bool found=OpenThreadToken(thread,8,true,out token);if(found){Close(ref token);Need(false,"IMPERSONATION_REFUSED");}Need(Marshal.GetLastWin32Error()==1008,"THREAD_TOKEN_UNKNOWN");}
  static string Quote(string value){var result=new StringBuilder("\"");int slashes=0;foreach(char c in value){if(c=='\\'){slashes++;continue;}if(c=='"'){result.Append('\\',slashes*2+1).Append(c);slashes=0;continue;}result.Append('\\',slashes).Append(c);slashes=0;}return result.Append('\\',slashes*2).Append('"').ToString();}
  static string EnvironmentBlock(string node,string python){
   var values=new SortedDictionary<string,string>(StringComparer.OrdinalIgnoreCase){{"SystemRoot",@"C:\Windows"},{"WINDIR",@"C:\Windows"},{"SystemDrive","C:"},{"ProgramFiles",@"C:\Program Files"},{"ProgramFiles(x86)",@"C:\Program Files (x86)"},{"ProgramData",@"C:\ProgramData"},{"PATH",Path.GetDirectoryName(python)+";"+Path.GetDirectoryName(node)+@";C:\Program Files\Git\cmd;C:\Windows\System32"},{"PATHEXT",".EXE"},{"STEPHANOS_SOURCE_FIXTURE_PYTHON_IMAGE",python},{"TEMP",Path.GetTempPath().TrimEnd('\\')},{"TMP",Path.GetTempPath().TrimEnd('\\')}};
   foreach(var key in new[]{"USERPROFILE","USERNAME","USERDOMAIN","APPDATA","LOCALAPPDATA"}){var value=System.Environment.GetEnvironmentVariable(key);Need(!String.IsNullOrEmpty(value)&&value.Length<=1024&&value.IndexOf('\0')<0,"ENVIRONMENT_VALUE");values.Add(key,value);}
   var block=new StringBuilder();foreach(var row in values)block.Append(row.Key).Append('=').Append(row.Value).Append('\0');return block.Append('\0').ToString();
  }
  static bool Empty(IntPtr job){var info=Memory(48);try{uint returned;Need(QueryInformationJobObject(job,1,info,48,out returned)&&returned==48,"ACCOUNTING");return Marshal.ReadInt32(info,40)==0;}finally{Marshal.FreeHGlobal(info);}}
  static bool WaitEmpty(IntPtr job){var clock=Stopwatch.StartNew();while(clock.ElapsedMilliseconds<5000){if(Empty(job))return true;Thread.Sleep(25);}return false;}
  static Task<byte[]> Drain(IntPtr raw,Action<int> account,List<IDisposable> readers){var safe=new SafeFileHandle(raw,true);var stream=new FileStream(safe,FileAccess.Read,4096,false);readers.Add(stream);return Task.Factory.StartNew(()=>{using(var output=new MemoryStream()){var block=new byte[8192];int count;while((count=stream.Read(block,0,block.Length))>0){account(count);output.Write(block,0,count);}return output.ToArray();}},CancellationToken.None,TaskCreationOptions.LongRunning,TaskScheduler.Default);}
  static int Run(){
   Need(IntPtr.Size==8,"X64_REQUIRED");NoThreadToken(GetCurrentThread());bool outer;Need(IsProcessInJob(GetCurrentProcess(),IntPtr.Zero,out outer)&&outer,"OUTER_JOB_REQUIRED");
   var manifest=Manifest();string root=(string)manifest["repositoryRoot"],node=(string)manifest["nodeImage"],python=(string)manifest["pythonImage"],child=Path.Combine(root,@"scripts\windows\sovereign-core-source-fixtures-child-v1.ps1");
   var pins=new List<IDisposable>();var readers=new List<IDisposable>();var memory=new List<IntPtr>();
   IntPtr parentToken=IntPtr.Zero,restricted=IntPtr.Zero,job=IntPtr.Zero,attributes=IntPtr.Zero,environment=IntPtr.Zero,outRead=IntPtr.Zero,outWrite=IntPtr.Zero,errorRead=IntPtr.Zero,errorWrite=IntPtr.Zero,inputRead=IntPtr.Zero,inputWrite=IntPtr.Zero;
   var process=new PROCESS_INFORMATION();bool attributesReady=false,created=false,terminal=false,empty=false;Task<byte[]> stdout=null,stderr=null;bool restrict=false;string sid="",childHash="";
   try{
    var nodePin=PinFile(node,pins,128*1024*1024);Need(Digest(nodePin)==(string)manifest["nodeSha256"],"NODE_HASH");var pythonPins=PinPython(manifest,pins);
    foreach(var name in new[]{"owned_job.py","native_build.py","governor_owner_fixture.py"})PinFile(Path.Combine(root,@"scripts\windows\starfield-native-build",name),pins,262144);
    childHash=Digest(PinFile(child,pins,1024*1024));PinFile(PowerShell,pins,4*1024*1024);
    string image=Assembly.GetExecutingAssembly().Location;if(!String.IsNullOrEmpty(image))PinFile(image,pins,2*1024*1024);
    Need(OpenProcessToken(GetCurrentProcess(),0x000b,out parentToken),"PARENT_TOKEN");Need(TokenNumber(parentToken,8)==1,"PARENT_PRIMARY");sid=TokenSid(parentToken);restrict=TokenNumber(parentToken,20)!=0||EnabledAdministrators(parentToken);
    if(restrict){var ba=new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);var bytes=new byte[ba.BinaryLength];ba.GetBinaryForm(bytes,0);var baMemory=Memory(bytes.Length);memory.Add(baMemory);Marshal.Copy(bytes,0,baMemory,bytes.Length);var disabled=new SID_AND_ATTRIBUTES{Sid=baMemory,Attributes=0};Need(CreateRestrictedToken(parentToken,1|4,1,ref disabled,0,IntPtr.Zero,0,IntPtr.Zero,out restricted),"RESTRICTED_PRIMARY_CREATE");Need(IsTokenRestricted(restricted),"RESTRICTION_UNPROVEN");}
    job=CreateJobObjectW(IntPtr.Zero,null);Need(job!=IntPtr.Zero,"CHILD_JOB");var limits=Memory(144);memory.Add(limits);Marshal.WriteInt32(limits,16,0x2008);Marshal.WriteInt32(limits,40,128);Need(SetInformationJobObject(job,9,limits,144),"CHILD_JOB_LIMITS");
    var security=new SECURITY_ATTRIBUTES{length=Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES)),inherit=1};Need(CreatePipe(out outRead,out outWrite,ref security,0)&&CreatePipe(out errorRead,out errorWrite,ref security,0)&&CreatePipe(out inputRead,out inputWrite,ref security,0),"PIPES");
    Need(SetHandleInformation(outRead,1,0)&&SetHandleInformation(errorRead,1,0)&&SetHandleInformation(inputWrite,1,0),"PIPE_INHERITANCE");IntPtr bytesNeeded=IntPtr.Zero;InitializeProcThreadAttributeList(IntPtr.Zero,2,0,ref bytesNeeded);Need(bytesNeeded.ToInt64()>0&&bytesNeeded.ToInt64()<=65536,"ATTRIBUTE_BOUND");attributes=Memory(bytesNeeded.ToInt32());memory.Add(attributes);Need(InitializeProcThreadAttributeList(attributes,2,0,ref bytesNeeded),"ATTRIBUTES");attributesReady=true;
    var jobList=Memory(8);memory.Add(jobList);Marshal.WriteIntPtr(jobList,job);var handleList=Memory(24);memory.Add(handleList);Marshal.WriteIntPtr(handleList,0,inputRead);Marshal.WriteIntPtr(handleList,8,outWrite);Marshal.WriteIntPtr(handleList,16,errorWrite);
    Need(UpdateProcThreadAttribute(attributes,0,new IntPtr(0x2000d),jobList,new IntPtr(8),IntPtr.Zero,IntPtr.Zero)&&UpdateProcThreadAttribute(attributes,0,new IntPtr(0x20002),handleList,new IntPtr(24),IntPtr.Zero,IntPtr.Zero),"ATOMIC_CHILD_CUSTODY");
    var startup=new STARTUPINFOEX();startup.start.cb=Marshal.SizeOf(typeof(STARTUPINFOEX));startup.start.flags=0x100;startup.start.input=inputRead;startup.start.output=outWrite;startup.start.error=errorWrite;startup.attributes=attributes;
    environment=Marshal.StringToHGlobalUni(EnvironmentBlock(node,python));memory.Add(environment);var command=new StringBuilder(Quote(PowerShell)+" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "+Quote(child)+" -NodeImage "+Quote(node));Need(command.Length<32760,"COMMAND_BOUND");
    uint flags=0x08080404;bool launched=restrict?CreateProcessAsUserW(restricted,PowerShell,command,IntPtr.Zero,IntPtr.Zero,true,flags,environment,root,ref startup,out process):CreateProcessW(PowerShell,command,IntPtr.Zero,IntPtr.Zero,true,flags,environment,root,ref startup,out process);Need(launched,"CHILD_CREATE");created=true;
    bool member;Need(IsProcessInJob(process.process,job,out member)&&member,"CHILD_JOB_MEMBERSHIP");IntPtr childToken;Need(OpenProcessToken(process.process,8,out childToken),"CHILD_TOKEN");try{Need(TokenNumber(childToken,8)==1&&TokenNumber(childToken,20)==0&&!EnabledAdministrators(childToken)&&TokenSid(childToken)==sid,"CHILD_NORMAL_PRIMARY_UNPROVEN");}finally{Close(ref childToken);}NoThreadToken(process.thread);
    Close(ref outWrite);Close(ref errorWrite);Close(ref inputRead);Close(ref inputWrite);int total=0;Action<int> account=count=>Need(Interlocked.Add(ref total,count)<=OutputMaximum,"OUTPUT_BOUND");stdout=Drain(outRead,account,readers);outRead=IntPtr.Zero;stderr=Drain(errorRead,account,readers);errorRead=IntPtr.Zero;
    Need(ResumeThread(process.thread)!=UInt32.MaxValue,"CHILD_RESUME");Close(ref process.thread);var clock=Stopwatch.StartNew();while(true){uint wait=WaitForSingleObject(process.process,100);if(wait==0){terminal=true;break;}Need(wait==258,"CHILD_WAIT");Need(clock.ElapsedMilliseconds<DeadlineMilliseconds,"CHILD_DEADLINE");Need(!stdout.IsFaulted&&!stderr.IsFaulted,"OUTPUT_DRAIN");}
    uint exit;Need(GetExitCodeProcess(process.process,out exit),"CHILD_EXIT");Need(TerminateJobObject(job,125),"CHILD_SUBTREE_RETIREMENT");empty=WaitEmpty(job);Need(empty,"CHILD_DESCENDANTS_UNPROVEN");Need(stdout.Wait(5000)&&stderr.Wait(5000),"OUTPUT_TERMINAL");
    var output=stdout.Result;Console.OpenStandardOutput().Write(output,0,output.Length);var error=stderr.Result;Console.OpenStandardError().Write(error,0,error.Length);
    RevalidatePython(pythonPins,python);
    Console.WriteLine(new JavaScriptSerializer().Serialize(new{schemaVersion="stephanos.core-source-ci-launcher.v1",sourceHead=(string)manifest["sourceHead"],parentTokenBranch=restrict?"RESTRICTED_PRIMARY":"ALREADY_NORMAL_PRIMARY",childPrimary=true,childElevationZero=true,childEnabledAdministrators=false,childSameSid=true,childThreadImpersonation=false,atomicOwnedJob=true,childTerminal=true,jobEmpty=true,childExitCode=exit,outputBytes=total,nodeImage=node,nodeSha256=(string)manifest["nodeSha256"],childScriptSha256=childHash,pythonImage=python,pythonSha256=(string)manifest["pythonSha256"],pythonManifestSha256=(string)manifest["pythonManifestSha256"],pythonRole=(string)manifest["pythonRole"],pythonClosureMembers=37,sourceOnly=true,installed=false,runtimeQualificationGranted=false,osOperatorQualificationGranted=false}));return exit==0?0:1;
   }finally{
    if(created&&!empty){try{if(job!=IntPtr.Zero)TerminateJobObject(job,126);terminal=WaitForSingleObject(process.process,5000)==0;empty=job!=IntPtr.Zero&&WaitEmpty(job);}catch{empty=false;}}
    if(created&&(!terminal||!empty)){CustodyUnresolved=true;retained.AddRange(pins);retained.AddRange(readers);foreach(var h in new[]{parentToken,restricted,job,process.process,process.thread,outRead,outWrite,errorRead,errorWrite,inputRead,inputWrite})if(h!=IntPtr.Zero)retainedHandles.Add(h);}
    else{foreach(var item in readers)item.Dispose();foreach(var item in pins)item.Dispose();Close(ref process.thread);Close(ref process.process);Close(ref parentToken);Close(ref restricted);Close(ref outRead);Close(ref outWrite);Close(ref errorRead);Close(ref errorWrite);Close(ref inputRead);Close(ref inputWrite);Close(ref job);}
    if(attributesReady)DeleteProcThreadAttributeList(attributes);foreach(var p in memory)Marshal.FreeHGlobal(p);
   }
  }
  public static int Main(string[] arguments){try{Need(arguments!=null&&arguments.Length==0,"ZERO_ARGUMENTS_REQUIRED");return Run();}catch(Exception error){Console.Error.WriteLine(error.Message.StartsWith("CORE_SOURCE_CI_",StringComparison.Ordinal)?error.Message:"CORE_SOURCE_CI_FIXTURE_FAILED");return 1;}}
 }
}
