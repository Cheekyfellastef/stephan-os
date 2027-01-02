// A fixed on-demand read-only capability of the existing Sovereign caretaker.
// Transport consumption never releases custody, authorizes startup or completes
// a repair. Production has no fixture switch, caller PID, path or command input.
namespace Stephanos.Sovereign.OwnerObservation {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.Globalization;
  using System.IO;
  using System.IO.Pipes;
  using System.Runtime.InteropServices;
  using System.Reflection;
  using System.Security.AccessControl;
  using System.Security.Cryptography;
  using System.Security.Principal;
  using System.Text;
  using System.Text.RegularExpressions;
  using System.Threading.Tasks;
  using System.Threading;
  using System.Web.Script.Serialization;
  using Microsoft.Win32.SafeHandles;

  internal static class ObserverWireV1 {
    internal const int MaximumFrame=16384,SessionMs=30000,MaximumMatchingRows=128;
    internal const string Prefix="STEPHANOS_OWNER_OBSERVATION_V1";
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool CancelIoEx(SafePipeHandle pipe,IntPtr overlapped);
    internal static string RandomNonce() {byte[] bytes=new byte[32];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(bytes);return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
    internal static bool Hex(string value,int count) {return Regex.IsMatch(value??"","\\A[a-f0-9]{"+count+"}\\z",RegexOptions.CultureInvariant);}
    internal static string[] Parse(string text,int fields) {
      NativeOwnerObservationV1.Require(text!=null && text.Length>0 && text.Length<=MaximumFrame,"OWNER_OBSERVATION_FRAME_BOUND");
      foreach(char c in text)NativeOwnerObservationV1.Require(c>=32 && c<=126,"OWNER_OBSERVATION_FRAME_ASCII");
      string[] parts=text.Split('|');NativeOwnerObservationV1.Require(parts.Length==fields && parts[0]==Prefix,"OWNER_OBSERVATION_FRAME_SHAPE");return parts;
    }
    internal static void Complete(IAsyncResult pending,int milliseconds,Action<IAsyncResult> end,IDisposable owner) {
      Exception failure=null;
      var task=Task.Factory.FromAsync(pending,delegate(IAsyncResult result){try{end(result);}catch(Exception error){failure=error;}});
      if(milliseconds<=0 || !task.Wait(milliseconds)){
        var pipe=owner as PipeStream;if(pipe!=null){CancelIoEx(pipe.SafePipeHandle,IntPtr.Zero);task.Wait(1000);}
        owner.Dispose();throw new ObservationDeniedV1("OWNER_OBSERVATION_IO_DEADLINE");
      }
      if(failure!=null)throw new ObservationDeniedV1("OWNER_OBSERVATION_IO_FAILED");
    }
    static byte[] Read(PipeStream pipe,int count,Stopwatch clock) {
      byte[] bytes=new byte[count];int offset=0;
      while(offset<count){int received=0;
        Complete(pipe.BeginRead(bytes,offset,count-offset,null,null),Math.Min(5000,SessionMs-(int)clock.ElapsedMilliseconds),
          delegate(IAsyncResult value){received=pipe.EndRead(value);},pipe);
        NativeOwnerObservationV1.Require(received>0,"OWNER_OBSERVATION_DISCONNECTED");offset+=received;
      }return bytes;
    }
    internal static string ReadFrame(PipeStream pipe,Stopwatch clock) {
      int length=BitConverter.ToInt32(Read(pipe,4,clock),0);
      NativeOwnerObservationV1.Require(length>0 && length<=MaximumFrame,"OWNER_OBSERVATION_FRAME_BOUND");
      return new UTF8Encoding(false,true).GetString(Read(pipe,length,clock));
    }
    internal static void WriteFrame(PipeStream pipe,string value,Stopwatch clock) {
      byte[] bytes=new UTF8Encoding(false,true).GetBytes(value);
      NativeOwnerObservationV1.Require(bytes.Length>0 && bytes.Length<=MaximumFrame,"OWNER_OBSERVATION_FRAME_BOUND");
      byte[] frame=new byte[bytes.Length+4];Buffer.BlockCopy(BitConverter.GetBytes(bytes.Length),0,frame,0,4);Buffer.BlockCopy(bytes,0,frame,4,bytes.Length);
      Complete(pipe.BeginWrite(frame,0,frame.Length,null,null),Math.Min(5000,SessionMs-(int)clock.ElapsedMilliseconds),delegate(IAsyncResult pending){pipe.EndWrite(pending);},pipe);
    }
  }
  // Source-fixed machine activation. No ProgID/CLSID registry lookup and no
  // caller-selected module, class, interface or task. All RCWs are released
  // before the retained system module can be unloaded.
  internal sealed class OwnerMachineTaskServiceV1 : IDisposable {
    [ComImport,Guid("00000001-0000-0000-C000-000000000046"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ClassFactory {
      [PreserveSig]int CreateInstance(IntPtr outer,ref Guid iid,[MarshalAs(UnmanagedType.Interface)]out object result);
      [PreserveSig]int LockServer([MarshalAs(UnmanagedType.Bool)]bool value);
    }
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]delegate int ClassObject(ref Guid clsid,ref Guid iid,out IntPtr result);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]delegate int CanUnload();
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern IntPtr LoadLibraryExW(string path,IntPtr file,uint flags);
    [DllImport("kernel32.dll",CharSet=CharSet.Ansi,SetLastError=true)]static extern IntPtr GetProcAddress(IntPtr module,string name);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern uint GetModuleFileNameW(IntPtr module,StringBuilder path,uint size);
    [DllImport("kernel32.dll")]static extern bool FreeLibrary(IntPtr module);
    [DllImport("ole32.dll")]static extern int CoInitializeEx(IntPtr reserved,uint flags);
    [DllImport("ole32.dll")]static extern void CoUninitialize();
    readonly List<object> objects=new List<object>();IntPtr module;bool initialized,disposed;
    internal object Service {get;private set;}
    OwnerMachineTaskServiceV1() {}
    object Track(object value) {
      if(value!=null && Marshal.IsComObject(value)) {
        bool seen=false;foreach(object existing in objects)if(Object.ReferenceEquals(existing,value)){seen=true;break;}
        if(!seen)objects.Add(value);
      }return value;
    }
    internal static OwnerMachineTaskServiceV1 Open(ObserverContextV1 context) {
      var owner=new OwnerMachineTaskServiceV1();IntPtr raw=IntPtr.Zero;
      try {
        context.PinMachineTaskModule();int hr=CoInitializeEx(IntPtr.Zero,0);
        NativeOwnerObservationV1.Require(hr==0 || hr==1 || hr==unchecked((int)0x80010106),"OWNER_OBSERVATION_MACHINE_COM_APARTMENT_UNPROVEN");owner.initialized=hr==0 || hr==1;
        owner.module=LoadLibraryExW(@"C:\Windows\System32\taskschd.dll",IntPtr.Zero,0x800);
        NativeOwnerObservationV1.Require(owner.module!=IntPtr.Zero,"OWNER_OBSERVATION_MACHINE_TASK_MODULE_UNPROVEN");
        var path=new StringBuilder(1024);uint length=GetModuleFileNameW(owner.module,path,1024);
        NativeOwnerObservationV1.Require(length>0 && length<1024 && String.Equals(path.ToString(),@"C:\Windows\System32\taskschd.dll",StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_MACHINE_TASK_IMAGE_UNPROVEN");
        IntPtr entry=GetProcAddress(owner.module,"DllGetClassObject");NativeOwnerObservationV1.Require(entry!=IntPtr.Zero,"OWNER_OBSERVATION_MACHINE_FACTORY_UNPROVEN");
        var get=(ClassObject)Marshal.GetDelegateForFunctionPointer(entry,typeof(ClassObject));
        var clsid=new Guid("0F87369F-A4E5-4CFC-BD3E-73E6154572DD");var factoryId=new Guid("00000001-0000-0000-C000-000000000046");
        NativeOwnerObservationV1.Require(get(ref clsid,ref factoryId,out raw)>=0 && raw!=IntPtr.Zero,"OWNER_OBSERVATION_MACHINE_FACTORY_UNPROVEN");
        var factory=(ClassFactory)owner.Track(Marshal.GetObjectForIUnknown(raw));Marshal.Release(raw);raw=IntPtr.Zero;
        var serviceId=new Guid("2FABA4C7-4DA9-4013-9697-20CC3FD40F85");object service;
        NativeOwnerObservationV1.Require(factory.CreateInstance(IntPtr.Zero,ref serviceId,out service)>=0 && service!=null,"OWNER_OBSERVATION_MACHINE_TASK_SERVICE_UNPROVEN");
        owner.Service=owner.Track(service);return owner;
      }catch {if(raw!=IntPtr.Zero)Marshal.Release(raw);owner.Dispose();throw;}
    }
    internal object Property(object target,string name,params object[] args) {
      NativeOwnerObservationV1.Require(!disposed,"OWNER_OBSERVATION_MACHINE_TASK_SCOPE_CLOSED");
      return Track(target.GetType().InvokeMember(name,BindingFlags.GetProperty,null,target,args));
    }
    internal object Call(object target,string name,params object[] args) {
      NativeOwnerObservationV1.Require(!disposed,"OWNER_OBSERVATION_MACHINE_TASK_SCOPE_CLOSED");
      return Track(target.GetType().InvokeMember(name,BindingFlags.InvokeMethod|BindingFlags.OptionalParamBinding,null,target,args));
    }
    public void Dispose() {
      if(disposed)return;disposed=true;bool released=true;
      for(int index=objects.Count-1;index>=0;index--)try {if(Marshal.IsComObject(objects[index]))Marshal.FinalReleaseComObject(objects[index]);}catch{released=false;}
      objects.Clear();Service=null;
      // Failed release retains the module until this bounded client exits.
      if(initialized){CoUninitialize();initialized=false;}
      if(released && module!=IntPtr.Zero) {
        IntPtr entry=GetProcAddress(module,"DllCanUnloadNow");
        if(entry!=IntPtr.Zero && ((CanUnload)Marshal.GetDelegateForFunctionPointer(entry,typeof(CanUnload)))()==0){FreeLibrary(module);module=IntPtr.Zero;}
      }
      NativeOwnerObservationV1.Require(released,"OWNER_OBSERVATION_MACHINE_TASK_RELEASE_UNPROVEN");
    }
  }
  internal static class ObserverPipeNativeV1 {
    internal const int ClientRights=0x00120083;
    [StructLayout(LayoutKind.Sequential)] struct SecurityAttributes {internal int Length;internal IntPtr Descriptor;internal int Inherit;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern SafePipeHandle CreateNamedPipeW(string name,uint openMode,uint pipeMode,uint instances,uint outSize,uint inSize,uint timeout,ref SecurityAttributes security);
    [DllImport("kernel32.dll",SetLastError=true)] internal static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe,out uint pid);
    [DllImport("kernel32.dll",SetLastError=true)] internal static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe,out uint pid);
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool DuplicateHandle(IntPtr sourceProcess,IntPtr source,IntPtr targetProcess,out IntPtr target,uint rights,bool inherit,uint options);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint rights,out IntPtr token);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,out uint data,uint size,out uint returned);
    [DllImport("advapi32.dll",SetLastError=true)] static extern uint GetSecurityInfo(SafePipeHandle handle,uint kind,uint information,out IntPtr owner,out IntPtr group,out IntPtr dacl,out IntPtr sacl,out IntPtr descriptor);
    [DllImport("advapi32.dll")] static extern uint GetSecurityDescriptorLength(IntPtr descriptor);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
    internal static NamedPipeServerStream CreateServer(ObserverContextV1 context) {
      // Normal operator can connect/read/write, never create another instance,
      // change DACL/owner, or admit a remote client. BA ownership is observed.
      var security=new PipeSecurity();security.SetSecurityDescriptorSddlForm("O:BAD:P(A;;0x00120083;;;"+context.Manifest.OperatorSid+")");
      byte[] bytes=security.GetSecurityDescriptorBinaryForm();IntPtr data=Marshal.AllocHGlobal(bytes.Length);
      try {
        Marshal.Copy(bytes,0,data,bytes.Length);var attributes=new SecurityAttributes {Length=Marshal.SizeOf(typeof(SecurityAttributes)),Descriptor=data,Inherit=0};
        var handle=CreateNamedPipeW(@"\\.\pipe\"+context.PipeName,3|0x00080000|0x40000000,8,1,ObserverWireV1.MaximumFrame,ObserverWireV1.MaximumFrame,5000,ref attributes);
        if(handle.IsInvalid){handle.Dispose();throw new ObservationDeniedV1("OWNER_OBSERVATION_FIRST_LOCAL_PIPE_UNPROVEN");}
        try {VerifySecurity(handle,context.Manifest.OperatorSid);return new NamedPipeServerStream(PipeDirection.InOut,true,false,handle);}
        catch {handle.Dispose();throw;}
      } finally {Marshal.FreeHGlobal(data);}
    }
    internal static void VerifySecurity(SafePipeHandle handle,string sid) {
      IntPtr owner,group,dacl,sacl,data;
      NativeOwnerObservationV1.Require(GetSecurityInfo(handle,6,5,out owner,out group,out dacl,out sacl,out data)==0,"OWNER_OBSERVATION_PIPE_SECURITY_UNPROVEN");
      try {
        uint length=GetSecurityDescriptorLength(data);NativeOwnerObservationV1.Require(length>=20 && length<=4096,"OWNER_OBSERVATION_PIPE_SECURITY_BOUND");
        byte[] bytes=new byte[(int)length];Marshal.Copy(data,bytes,0,bytes.Length);var actual=new RawSecurityDescriptor(bytes,0);
        NativeOwnerObservationV1.Require(actual.Owner!=null && actual.Owner.Value=="S-1-5-32-544" &&
          (actual.ControlFlags&ControlFlags.DiscretionaryAclProtected)!=0 && actual.DiscretionaryAcl!=null && actual.DiscretionaryAcl.Count==1,
          "OWNER_OBSERVATION_PIPE_OWNER_DACL_UNPROVEN");
        var ace=actual.DiscretionaryAcl[0] as CommonAce;
        NativeOwnerObservationV1.Require(ace!=null && !ace.IsCallback && ace.AceFlags==AceFlags.None && ace.AceQualifier==AceQualifier.AccessAllowed &&
          ace.SecurityIdentifier.Value==sid && ace.AccessMask==ClientRights,"OWNER_OBSERVATION_PIPE_DACL_UNPROVEN");
      } finally {LocalFree(data);}
    }
    internal static RetainedProcessV1 VerifyClient(NamedPipeServerStream pipe,ObserverContextV1 context) {
      uint pid;NativeOwnerObservationV1.Require(GetNamedPipeClientProcessId(pipe.SafePipeHandle,out pid) && pid>0,"OWNER_OBSERVATION_CLIENT_PID_UNPROVEN");
      var client=NativeOwnerObservationV1.Retain(pid,context.Manifest.OperatorSid);
      try {
        NativeOwnerObservationV1.Require((client.CaretakerClientCommand || client.KeeperCommand) && String.Equals(client.Image,context.Helper,StringComparison.OrdinalIgnoreCase) && NativeOwnerObservationV1.LimitedOperator(client.Handle,context.Manifest.OperatorSid,true),
          "OWNER_OBSERVATION_FIXED_LIMITED_CARETAKER_REQUIRED");
        if(client.CaretakerClientCommand)NativeOwnerObservationV1.BindCaretakerParent(client,context.Manifest.OperatorSid);
        NativeOwnerObservationV1.Revalidate(client);return client;
      } catch {client.Dispose();throw;}
    }
    internal static string DuplicateSelfHandles(RetainedProcessV1 client) {
      // The target PID is obtained only from the actual local pipe, then bound
      // to retained image/birth/token. The only duplicated objects are SELF's
      // query+synchronize process handle and SELF's query-only primary token.
      NativeOwnerObservationV1.Revalidate(client);
      IntPtr target=OpenProcess(0x101040,false,client.Pid),token=IntPtr.Zero,processCopy=IntPtr.Zero,tokenCopy=IntPtr.Zero;
      NativeOwnerObservationV1.Require(target!=IntPtr.Zero,"OWNER_OBSERVATION_CLIENT_DUP_TARGET_UNPROVEN");
      try {
        NativeOwnerObservationV1.Require(NativeOwnerObservationV1.DuplicateTargetMatches(target,client) && OpenProcessToken(GetCurrentProcess(),8,out token) &&
          DuplicateHandle(GetCurrentProcess(),GetCurrentProcess(),target,out processCopy,0x101000,false,0) &&
          DuplicateHandle(GetCurrentProcess(),token,target,out tokenCopy,8,false,0),"OWNER_OBSERVATION_SELF_DUPLICATION_UNPROVEN");
        NativeOwnerObservationV1.Revalidate(client);
        return processCopy.ToInt64().ToString("x",CultureInfo.InvariantCulture)+"|"+tokenCopy.ToInt64().ToString("x",CultureInfo.InvariantCulture);
      } finally {if(token!=IntPtr.Zero)NativeOwnerObservationV1.CloseHandle(token);NativeOwnerObservationV1.CloseHandle(target);}
    }
    internal static bool VerifyServerToken(IntPtr token,string sid) {
      uint elevated,returned,type;
      NativeOwnerObservationV1.Require(GetTokenInformation(token,8,out type,4,out returned) && returned==4 && type==1 &&
        GetTokenInformation(token,20,out elevated,4,out returned) && returned==4 && elevated==1,"OWNER_OBSERVATION_SERVER_TOKEN_UNPROVEN");
      using(var identity=new WindowsIdentity(token))return identity.User!=null && identity.User.Value==sid &&
        NativeOwnerObservationV1.EnabledAdministrator(token);
    }
    internal static string DuplicateFixedLauncherHandles(RetainedProcessV1 client,RetainedProcessV1 server,ObserverContextV1 context) {
      NativeOwnerObservationV1.Require(server.HighOperatorRequired && server.Parent!=null && server.Parent.HighOperatorRequired &&
        String.Equals(server.Parent.Image,context.Launcher,StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_FIXED_LAUNCHER_DUPLICATION_REFUSED");
      NativeOwnerObservationV1.RevalidateOwner(server,context.Manifest.OperatorSid);NativeOwnerObservationV1.RevalidateOwner(client,context.Manifest.OperatorSid);
      IntPtr target=OpenProcess(0x101040,false,client.Pid),token=IntPtr.Zero,processCopy=IntPtr.Zero,tokenCopy=IntPtr.Zero;
      NativeOwnerObservationV1.Require(target!=IntPtr.Zero,"OWNER_OBSERVATION_CLIENT_DUP_TARGET_UNPROVEN");
      try {
        NativeOwnerObservationV1.Require(NativeOwnerObservationV1.DuplicateTargetMatches(target,client) && OpenProcessToken(server.Parent.Handle,8,out token) &&
          DuplicateHandle(GetCurrentProcess(),server.Parent.Handle,target,out processCopy,0x101000,false,0) &&
          DuplicateHandle(GetCurrentProcess(),token,target,out tokenCopy,8,false,0),"OWNER_OBSERVATION_FIXED_LAUNCHER_DUPLICATION_UNPROVEN");
        NativeOwnerObservationV1.RevalidateOwner(server,context.Manifest.OperatorSid);NativeOwnerObservationV1.RevalidateOwner(client,context.Manifest.OperatorSid);
        return processCopy.ToInt64().ToString("x",CultureInfo.InvariantCulture)+"|"+tokenCopy.ToInt64().ToString("x",CultureInfo.InvariantCulture);
      }finally {if(token!=IntPtr.Zero)NativeOwnerObservationV1.CloseHandle(token);NativeOwnerObservationV1.CloseHandle(target);}
    }
  }
  internal sealed class OwnerObservationSourceChunksV1 : IDisposable {
    readonly string artifact,current,invocation,nonce,boot;readonly MemoryStream bytes=new MemoryStream();int count,received;
    internal bool Complete {get{return count>0 && received==count;}}
    internal OwnerObservationSourceChunksV1(string artifactHead,string currentHead,string invocationIdentity,string sessionNonce,string bootIdentity) {
      artifact=artifactHead;current=currentHead;invocation=invocationIdentity;nonce=sessionNonce;boot=bootIdentity;
    }
    internal void Accept(string[] frame) {
      int declared=0,index=received+1;
      NativeOwnerObservationV1.Require(!Complete && index<=350 && frame!=null && frame.Length==10 && frame[0]==ObserverWireV1.Prefix && frame[1]=="SOURCE" &&
        frame[2]==artifact && frame[3]==current && frame[4]==invocation && frame[5]==nonce && frame[6]==boot && frame[7]==index.ToString(CultureInfo.InvariantCulture) &&
        Int32.TryParse(frame[8],NumberStyles.None,CultureInfo.InvariantCulture,out declared) && declared>0 && declared<=350 && declared.ToString(CultureInfo.InvariantCulture)==frame[8],"OWNER_OBSERVATION_SOURCE_CHUNK_IDENTITY");
      if(index==1)count=declared;
      NativeOwnerObservationV1.Require(count==declared && index<=count && frame[9]!=null && frame[9].Length<=12000,"OWNER_OBSERVATION_SOURCE_CHUNK_SEQUENCE");
      byte[] chunk;
      try {chunk=Convert.FromBase64String(frame[9]);}catch {throw new ObservationDeniedV1("OWNER_OBSERVATION_SOURCE_CHUNK_ENCODING");}
      NativeOwnerObservationV1.Require(chunk.Length>0 && chunk.Length<=9000 && (index==count || chunk.Length==9000) && Convert.ToBase64String(chunk)==frame[9] && bytes.Length+chunk.Length<=3145728,"OWNER_OBSERVATION_SOURCE_CHUNK_BOUND");
      foreach(byte value in chunk)NativeOwnerObservationV1.Require(value>=32 && value<=126,"OWNER_OBSERVATION_SOURCE_CHUNK_ASCII");
      bytes.Write(chunk,0,chunk.Length);received=index;
    }
    internal string Raw {get{NativeOwnerObservationV1.Require(Complete,"OWNER_OBSERVATION_SOURCE_CHUNK_INCOMPLETE");return Encoding.ASCII.GetString(bytes.ToArray());}}
    public void Dispose(){bytes.Dispose();}
  }
  public sealed class OwnerObservationRowV1 {
    public int ProcessId {get;internal set;}
    public long CreationFileTime {get;internal set;}
    public string Role {get;internal set;}
  }
  public sealed class OwnerObservationResultV1 {
    public bool Complete {get;internal set;}
    public string Domain {get;internal set;}
    public string SourceHead {get;internal set;}
    public string ArtifactSourceHead {get;internal set;}
    public string CurrentSourceTree {get;internal set;}
    public string ArtifactSourceTree {get;internal set;}
    public string ObservedAtUtc {get;internal set;}
    public string CensusSha256 {get;internal set;}
    public OwnerObservationRowV1[] MatchingProcesses {get;internal set;}
    public bool ExecutionAuthority {get{return false;}}
    public bool CustodyReleased {get{return false;}}
  }
  internal sealed class BoundedObservationClientLifetimeV1 : IDisposable {
    readonly Timer timer;
    internal BoundedObservationClientLifetimeV1(int milliseconds) {
      NativeOwnerObservationV1.Require(milliseconds>0 && milliseconds<=33000,"OWNER_OBSERVATION_CLIENT_DEADLINE_REFUSED");
      timer=new Timer(delegate(object state){Environment.Exit(2);},null,milliseconds,Timeout.Infinite);
    }
    public void Dispose(){timer.Dispose();}
  }
  public sealed class OwnerObservationSessionV1 : IDisposable {
    ObserverContextV1 context;NamedPipeClientStream pipe;RetainedProcessV1 server;IntPtr token=IntPtr.Zero,parentToken=IntPtr.Zero;
    readonly Stopwatch clock=Stopwatch.StartNew();string nonce,invocation;int sequence;bool disposed,signedKeeper,finished;
    OwnerObservationSessionV1() {}
    static IntPtr ParseHandle(string raw) {ulong value=0;NativeOwnerObservationV1.Require(Regex.IsMatch(raw??"","\\A[a-f0-9]{1,16}\\z") &&
      UInt64.TryParse(raw,NumberStyles.HexNumber,CultureInfo.InvariantCulture,out value) && value>0 && value<Int64.MaxValue,"OWNER_OBSERVATION_SELF_HANDLE_FRAME");return new IntPtr((long)value);}
    public static OwnerObservationSessionV1 Open() {
      var session=new OwnerObservationSessionV1();
      try {
        session.context=ObserverContextV1.Open();
        using(var identity=WindowsIdentity.GetCurrent())NativeOwnerObservationV1.Require(!new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator),"OWNER_OBSERVATION_LIMITED_CLIENT_REQUIRED");
        string sourceProof=ObserverGitSourceProofV1.CollectCurrent(session.context.CurrentHead,session.context.Manifest.Files);
        session.context.BindSource(sourceProof);
        session.context.VerifyFixedTask();
        session.pipe=new NamedPipeClientStream(".",session.context.PipeName,(PipeAccessRights)ObserverPipeNativeV1.ClientRights,PipeOptions.Asynchronous,TokenImpersonationLevel.Identification,HandleInheritability.None);
        try {session.pipe.Connect(250);}catch(TimeoutException){session.pipe.Dispose();RunFixedObservationTask();
          session.pipe=new NamedPipeClientStream(".",session.context.PipeName,(PipeAccessRights)ObserverPipeNativeV1.ClientRights,PipeOptions.Asynchronous,TokenImpersonationLevel.Identification,HandleInheritability.None);session.pipe.Connect(5000);}
        ObserverPipeNativeV1.VerifySecurity(session.pipe.SafePipeHandle,session.context.Manifest.OperatorSid);
        uint pid;NativeOwnerObservationV1.Require(ObserverPipeNativeV1.GetNamedPipeServerProcessId(session.pipe.SafePipeHandle,out pid) && pid>0,"OWNER_OBSERVATION_SERVER_PID_UNPROVEN");
        using(var self=NativeOwnerObservationV1.Retain((uint)Process.GetCurrentProcess().Id,session.context.Manifest.OperatorSid)) {
          session.signedKeeper=self.KeeperCommand && String.Equals(self.Image,session.context.Helper,StringComparison.OrdinalIgnoreCase);
          NativeOwnerObservationV1.Require(self.CaretakerClientCommand || session.signedKeeper,"OWNER_OBSERVATION_FIXED_CLIENT_REQUIRED");
          if(self.CaretakerClientCommand)NativeOwnerObservationV1.BindCaretakerParent(self,session.context.Manifest.OperatorSid);
          session.invocation=Invocation(self,session.context.Manifest.SourceHead);
        }
        string[] hello=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(session.pipe,session.clock),13);
        NativeOwnerObservationV1.Require(hello[1]=="HELLO" && hello[2]==session.context.Manifest.SourceHead && hello[3]==session.context.CurrentHead && hello[4]==session.invocation &&
          ObserverWireV1.Hex(hello[5],64) && hello[12]==session.context.Boot,"OWNER_OBSERVATION_HELLO_UNPROVEN");
        var retained=NativeOwnerObservationV1.AdoptSelfHandle(ParseHandle(hello[6]),pid);
        session.server=retained;
        NativeOwnerObservationV1.Require(String.Equals(retained.Image,session.context.Helper,StringComparison.OrdinalIgnoreCase) &&
          retained.Birth.ToString(CultureInfo.InvariantCulture)==hello[10],"OWNER_OBSERVATION_SERVER_IMAGE_BIRTH_UNPROVEN");
        // Only after kernel-peer process identity + protected installed bytes
        // are verified may the corresponding fixed helper's token be adopted.
        IntPtr token=ParseHandle(hello[7]);
        NativeOwnerObservationV1.Require(ObserverPipeNativeV1.VerifyServerToken(token,session.context.Manifest.OperatorSid),"OWNER_OBSERVATION_SERVER_TOKEN_UNPROVEN");
        session.token=token;
        // Parent PID is read from the actual retained kernel peer, never from
        // HELLO. A direct managed elevation or an unrelated launcher cannot
        // substitute a handle to a different live native process.
        retained.Parent=NativeOwnerObservationV1.AdoptSelfHandle(ParseHandle(hello[8]),NativeOwnerObservationV1.ParentPid(retained.Handle));
        string[] parentArgs=NativeOwnerObservationV1.Arguments(NativeOwnerObservationV1.ReadCommand(retained.Parent.Handle));
        NativeOwnerObservationV1.Require(String.Equals(retained.Parent.Image,session.context.Launcher,StringComparison.OrdinalIgnoreCase) &&
          retained.Parent.Birth<=retained.Birth && retained.Parent.Birth.ToString(CultureInfo.InvariantCulture)==hello[11] && parentArgs.Length==1 &&
          String.Equals(parentArgs[0],session.context.Launcher,StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_NATIVE_LAUNCHER_PARENT_UNPROVEN");
        IntPtr parentToken=ParseHandle(hello[9]);
        NativeOwnerObservationV1.Require(ObserverPipeNativeV1.VerifyServerToken(parentToken,session.context.Manifest.OperatorSid),"OWNER_OBSERVATION_LAUNCHER_TOKEN_UNPROVEN");
        session.parentToken=parentToken;session.nonce=hello[5];session.SendSourceProof(sourceProof);session.Check();return session;
      } catch {session.Dispose();throw;}
    }
    internal static string Invocation(RetainedProcessV1 client,string head) {
      return (client.KeeperCommand?"keeper-":"caretaker-")+head+"-"+
        (client.Parent==null?"":client.Parent.Birth.ToString("x",CultureInfo.InvariantCulture)+"-")+client.Birth.ToString("x",CultureInfo.InvariantCulture);
    }
    void SendSourceProof(string raw) {
      NativeOwnerObservationV1.Require(raw!=null && raw.Length>0 && raw.Length<=3145728,"OWNER_OBSERVATION_SOURCE_WIRE_BOUND");
      int count=(raw.Length+8999)/9000;NativeOwnerObservationV1.Require(count<=350,"OWNER_OBSERVATION_SOURCE_CHUNK_BOUND");
      for(int index=1;index<=count;index++) {
        Check();int start=(index-1)*9000;string chunk=raw.Substring(start,Math.Min(9000,raw.Length-start));
        ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|SOURCE|"+context.Manifest.SourceHead+"|"+context.CurrentHead+"|"+invocation+"|"+nonce+"|"+context.Boot+"|"+index+"|"+count+"|"+Convert.ToBase64String(Encoding.ASCII.GetBytes(chunk)),clock);
      }
      string[] bound=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(pipe,clock),9);Check();
      NativeOwnerObservationV1.Require(bound[1]=="SOURCE_BOUND" && bound[2]==context.Manifest.SourceHead && bound[3]==context.CurrentHead && bound[4]==invocation &&
        bound[5]==nonce && bound[6]==context.Boot && bound[7]==context.SourceProofDigest && bound[8]==context.CurrentTree,"OWNER_OBSERVATION_SOURCE_BINDING_UNPROVEN");
    }
    static void RunFixedObservationTask() {
      // Starts one already-installed, exact task. ACK is never observation.
      var start=new ProcessStartInfo(@"C:\Windows\System32\schtasks.exe","/Run /TN \"Stephanos Sovereign Owner Observer V1\"") {
        UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true
      };
      using(var child=Process.Start(start)) {
        if(child==null || !child.WaitForExit(3000) || child.ExitCode!=0)throw new ObservationDeniedV1("OWNER_OBSERVATION_FIXED_TASK_WAKE_UNPROVEN");
      }
    }
    void Check() {
      NativeOwnerObservationV1.Require(!disposed && pipe!=null && pipe.IsConnected && clock.ElapsedMilliseconds<ObserverWireV1.SessionMs && sequence<128,"OWNER_OBSERVATION_SESSION_EXPIRED");
      context.Revalidate();NativeOwnerObservationV1.Revalidate(server);
      NativeOwnerObservationV1.Require(ObserverPipeNativeV1.VerifyServerToken(token,context.Manifest.OperatorSid),"OWNER_OBSERVATION_SERVER_TOKEN_CHANGED");
      NativeOwnerObservationV1.Revalidate(server.Parent);
      NativeOwnerObservationV1.Require(NativeOwnerObservationV1.ParentPid(server.Handle)==server.Parent.Pid && server.Parent.Birth<=server.Birth &&
        ObserverPipeNativeV1.VerifyServerToken(parentToken,context.Manifest.OperatorSid),"OWNER_OBSERVATION_NATIVE_LAUNCHER_PARENT_CHANGED");
    }
    public OwnerObservationResultV1 Observe(string domain) {
      NativeOwnerObservationV1.Require(signedKeeper?domain=="SIGNED_EXECUTOR":(domain=="GOVERNOR" || domain=="CORE" || domain=="COMMANDER"),"OWNER_OBSERVATION_DOMAIN_REFUSED");
      Check();int next=++sequence;ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|"+invocation+"|"+nonce+"|"+next+"|"+domain,clock);
      string[] frame=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(pipe,clock),8);Check();
      NativeOwnerObservationV1.Require(frame[1]==invocation && frame[2]==nonce && frame[3]==next.ToString(CultureInfo.InvariantCulture) && frame[4]==domain,"OWNER_OBSERVATION_RESPONSE_IDENTITY_MISMATCH");
      NativeOwnerObservationV1.Require(frame[5]=="PASS","OWNER_OBSERVATION_NATIVE_HOLD_"+frame[6]);
      DateTime when;NativeOwnerObservationV1.Require(DateTime.TryParseExact(frame[6],"O",CultureInfo.InvariantCulture,DateTimeStyles.RoundtripKind,out when) && when.Kind==DateTimeKind.Utc &&
        DateTime.UtcNow>=when && (DateTime.UtcNow-when).TotalMilliseconds<=1500,"OWNER_OBSERVATION_RESPONSE_STALE");
      var json=new JavaScriptSerializer {MaxJsonLength=ObserverWireV1.MaximumFrame,RecursionLimit=5};
      var payload=json.Deserialize<ObserverPayloadV1>(frame[7]);
      NativeOwnerObservationV1.Require(payload!=null && ObserverWireV1.Hex(payload.Digest,64) && payload.Rows!=null && payload.Rows.Length<=ObserverWireV1.MaximumMatchingRows,"OWNER_OBSERVATION_RESPONSE_SHAPE");
      var seen=new HashSet<int>();foreach(var row in payload.Rows)NativeOwnerObservationV1.Require(row!=null && row.ProcessId>0 && row.CreationFileTime>0 && row.Role==domain && seen.Add(row.ProcessId),"OWNER_OBSERVATION_RESPONSE_ROW_UNPROVEN");
      var matches=new List<OwnerObservationRowV1>();foreach(var row in payload.Rows)matches.Add(new OwnerObservationRowV1 {ProcessId=row.ProcessId,CreationFileTime=row.CreationFileTime,Role=row.Role});
      return new OwnerObservationResultV1 {Complete=true,Domain=domain,SourceHead=context.CurrentHead,ArtifactSourceHead=context.Manifest.SourceHead,CurrentSourceTree=context.CurrentTree,ArtifactSourceTree=context.Manifest.SourceTree,ObservedAtUtc=when.ToString("O"),CensusSha256=payload.Digest,MatchingProcesses=matches.ToArray()};
    }
    internal sealed class ObserverWireRowV1 {public int ProcessId;public long CreationFileTime;public string Role;}
    internal sealed class ObserverPayloadV1 {public string Digest;public ObserverWireRowV1[] Rows;}
    internal string PrivateContext() {Check();return context.CurrentHead+"|"+context.Manifest.SourceHead+"|"+invocation+"|"+nonce+"|"+context.Boot;}
    public void Finish() {
      Check();NativeOwnerObservationV1.Require(!finished,"OWNER_OBSERVATION_FINISH_REPEATED");
        ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|"+invocation+"|"+nonce+"|"+(++sequence)+"|FINISH",clock);
        string[] final=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(pipe,clock),5);
        NativeOwnerObservationV1.Require(final[1]==invocation && final[2]==nonce && final[3]==sequence.ToString(CultureInfo.InvariantCulture) && final[4]=="FINISHED","OWNER_OBSERVATION_FINISH_UNPROVEN");
      finished=true;
    }
    public void Dispose() {
      if(disposed)return;
      try {if(!finished && pipe!=null && pipe.IsConnected && nonce!=null && clock.ElapsedMilliseconds<ObserverWireV1.SessionMs)Finish();}catch { /* Cleanup grants no terminal proof. */ }
      disposed=true;
      if(pipe!=null)pipe.Dispose();if(server!=null)server.Dispose();if(token!=IntPtr.Zero){NativeOwnerObservationV1.CloseHandle(token);token=IntPtr.Zero;}if(parentToken!=IntPtr.Zero){NativeOwnerObservationV1.CloseHandle(parentToken);parentToken=IntPtr.Zero;}if(context!=null)context.Dispose();
    }
  }
  public static class OwnerObservationEntryV1 {
    public static int Main(string[] args) {
      if(args.Length==1 && args[0]=="--signed-executor-client-v1")return KeepClient(true);
      if(args.Length==1 && args[0]=="--caretaker-client-v1")return KeepClient(false);
      if(args.Length!=0)return 2;
      try {Serve();return 0;}catch(ObservationDeniedV1 error){Console.WriteLine("OWNER_OBSERVATION_HOLD="+error.Code);return 2;}
      catch {Console.WriteLine("OWNER_OBSERVATION_HOLD=OWNER_OBSERVATION_UNPROVEN");return 2;}
    }
    static int KeepClient(bool signed) {
      string prefix=signed?"STEPHANOS_SIGNED_EXECUTOR_V1":"STEPHANOS_CARETAKER_OBSERVATION_V1";
      using(var deadline=new BoundedObservationClientLifetimeV1(33000))
      try {using(var session=OwnerObservationSessionV1.Open()) {
        string binding=session.PrivateContext();Console.WriteLine(prefix+"|READY|"+binding);Console.Out.Flush();
        for(int next=1;next<=64;next++) {
          var input=Console.In.ReadLineAsync();NativeOwnerObservationV1.Require(input.Wait(5000),"OWNER_OBSERVATION_KEEPER_INPUT_DEADLINE");
          string command=input.Result;NativeOwnerObservationV1.Require(command!=null && command.Length<=64,"OWNER_OBSERVATION_KEEPER_COMMAND_BOUND");
          if(command=="FINISH|"+next) {session.Finish();Console.WriteLine(prefix+"|FINISHED|"+binding+"|"+next);Console.Out.Flush();return 0;}
          string domain="SIGNED_EXECUTOR";
          if(signed)NativeOwnerObservationV1.Require(command=="OBSERVE|"+next,"OWNER_OBSERVATION_KEEPER_COMMAND_REFUSED");
          else {string[] parts=command.Split('|');NativeOwnerObservationV1.Require(parts.Length==3 && parts[0]=="OBSERVE" && parts[1]==next.ToString(CultureInfo.InvariantCulture) && (parts[2]=="GOVERNOR" || parts[2]=="CORE" || parts[2]=="COMMANDER"),"OWNER_OBSERVATION_KEEPER_COMMAND_REFUSED");domain=parts[2];}
          var result=session.Observe(domain);NativeOwnerObservationV1.Require(result.Complete && (!signed || result.MatchingProcesses.Length==0),"OWNER_OBSERVATION_SIGNED_EXECUTOR_PRESENT");
          if(signed)Console.WriteLine(prefix+"|ABSENT|"+binding+"|"+next+"|"+result.ObservedAtUtc+"|"+result.CensusSha256);
          else Console.WriteLine(prefix+"|OBSERVED|"+binding+"|"+next+"|"+domain+"|"+result.ObservedAtUtc+"|"+new JavaScriptSerializer().Serialize(result));
          Console.Out.Flush();
        }throw new ObservationDeniedV1("OWNER_OBSERVATION_KEEPER_BOUND");
      }}catch(ObservationDeniedV1 error){Console.WriteLine(prefix+"|HOLD|"+error.Code);return 2;}
      catch{Console.WriteLine(prefix+"|HOLD|OWNER_OBSERVATION_KEEPER_UNPROVEN");return 2;}
    }
    static void ReceiveSourceProof(ObserverContextV1 context,NamedPipeServerStream pipe,Stopwatch clock,RetainedProcessV1 client,RetainedProcessV1 server,string invocation,string nonce) {
      using(var chunks=new OwnerObservationSourceChunksV1(context.Manifest.SourceHead,context.CurrentHead,invocation,nonce,context.Boot)) {
        for(int index=1;index<=350;index++) {
          string[] frame=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(pipe,clock),10);
          context.RevalidateUnbound();NativeOwnerObservationV1.RevalidateOwner(server,context.Manifest.OperatorSid);NativeOwnerObservationV1.RevalidateOwner(client,context.Manifest.OperatorSid);
          chunks.Accept(frame);
          if(chunks.Complete) {
            context.BindSource(chunks.Raw);
            ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|SOURCE_BOUND|"+context.Manifest.SourceHead+"|"+context.CurrentHead+"|"+invocation+"|"+nonce+"|"+context.Boot+"|"+context.SourceProofDigest+"|"+context.CurrentTree,clock);return;
          }
        }throw new ObservationDeniedV1("OWNER_OBSERVATION_SOURCE_CHUNK_BOUND");
      }
    }
    static void Serve() {
      using(var context=ObserverContextV1.Open())using(var identity=WindowsIdentity.GetCurrent()) {
        NativeOwnerObservationV1.Require(new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator),"OWNER_OBSERVATION_PROTECTED_OBSERVER_TOKEN_REQUIRED");
        using(var nativeServer=NativeOwnerObservationV1.BindServerLauncher(context))
        using(var pipe=ObserverPipeNativeV1.CreateServer(context)) {
          var clock=Stopwatch.StartNew();ObserverWireV1.Complete(pipe.BeginWaitForConnection(null,null),5000,pipe.EndWaitForConnection,pipe);
          using(var client=ObserverPipeNativeV1.VerifyClient(pipe,context)) {
            string nonce=ObserverWireV1.RandomNonce();string handles=ObserverPipeNativeV1.DuplicateSelfHandles(client)+"|"+ObserverPipeNativeV1.DuplicateFixedLauncherHandles(client,nativeServer,context);
            string invocation=OwnerObservationSessionV1.Invocation(client,context.Manifest.SourceHead);
            long birth=Process.GetCurrentProcess().StartTime.ToUniversalTime().ToFileTimeUtc();
            ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|HELLO|"+context.Manifest.SourceHead+"|"+context.CurrentHead+"|"+invocation+"|"+nonce+"|"+handles+"|"+birth+"|"+nativeServer.Parent.Birth+"|"+context.Boot,clock);
            ReceiveSourceProof(context,pipe,clock,client,nativeServer,invocation,nonce);
            int sequence=0;NativeCensusV1 retainedCensus=null;
            try {while(clock.ElapsedMilliseconds<ObserverWireV1.SessionMs && sequence<128) {
              string[] frame=ObserverWireV1.Parse(ObserverWireV1.ReadFrame(pipe,clock),5);
              NativeOwnerObservationV1.Require(frame[1]==invocation && frame[2]==nonce && frame[3]==(++sequence).ToString(CultureInfo.InvariantCulture) &&
                (frame[4]=="FINISH" || (client.KeeperCommand?frame[4]=="SIGNED_EXECUTOR":(frame[4]=="GOVERNOR" || frame[4]=="CORE" || frame[4]=="COMMANDER"))),"OWNER_OBSERVATION_REQUEST_IDENTITY_MISMATCH");
              context.Revalidate();NativeOwnerObservationV1.RevalidateOwner(nativeServer,context.Manifest.OperatorSid);NativeOwnerObservationV1.RevalidateOwner(client,context.Manifest.OperatorSid);
              if(frame[4]=="FINISH") {ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|"+invocation+"|"+nonce+"|"+sequence+"|FINISHED",clock);break;}
              try {
                var census=NativeOwnerObservationV1.Capture(context.Manifest.OperatorSid);
                try {
                  context.Revalidate();NativeOwnerObservationV1.RevalidateOwner(nativeServer,context.Manifest.OperatorSid);NativeOwnerObservationV1.RevalidateOwner(client,context.Manifest.OperatorSid);
                  var rows=new List<OwnerObservationSessionV1.ObserverWireRowV1>();
                  foreach(var row in census.Rows)if(row.Role==frame[4]) {
                    NativeOwnerObservationV1.Require(rows.Count<ObserverWireV1.MaximumMatchingRows && row.Pid>0 && row.Pid<=Int32.MaxValue && row.Birth>0,"OWNER_OBSERVATION_RESPONSE_SHAPE");
                    rows.Add(new OwnerObservationSessionV1.ObserverWireRowV1 {ProcessId=(int)row.Pid,CreationFileTime=row.Birth,Role=row.Role});
                  }
                  string payload=new JavaScriptSerializer().Serialize(new OwnerObservationSessionV1.ObserverPayloadV1 {Digest=census.Digest,Rows=rows.ToArray()});
                  string response=ObserverWireV1.Prefix+"|"+invocation+"|"+nonce+"|"+sequence+"|"+frame[4]+"|PASS|"+census.ObservedAtUtc.ToString("O")+"|"+payload;
                  int responseBytes=new UTF8Encoding(false,true).GetByteCount(response);
                  NativeOwnerObservationV1.Require(responseBytes>0 && responseBytes<=ObserverWireV1.MaximumFrame,"OWNER_OBSERVATION_FRAME_BOUND");
                  if(retainedCensus!=null)retainedCensus.Dispose();retainedCensus=census;census=null;
                  ObserverWireV1.WriteFrame(pipe,response,clock);
                } finally {if(census!=null)census.Dispose();}
              }catch(ObservationDeniedV1 error) {
                ObserverWireV1.WriteFrame(pipe,ObserverWireV1.Prefix+"|"+invocation+"|"+nonce+"|"+sequence+"|"+frame[4]+"|HOLD|"+error.Code+"|{}",clock);
              }
            }} finally {if(retainedCensus!=null)retainedCensus.Dispose();}
          }
        }
      }
    }
  }
}
