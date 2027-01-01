// Separate test entry; never included in the installed source closure.
namespace Stephanos.Sovereign.OwnerObservation {
 using System;using System.Diagnostics;using System.IO;using System.IO.Pipes;
 using System.Security.Principal;using System.Threading;using System.Threading.Tasks;using System.Web.Script.Serialization;
 internal static class OwnerObservationNativeFixturesV1 {
  static int passed;
  static void Check(bool condition,string code){if(!condition)throw new Exception(code);passed++;}
  static void Denied(Action action,string prefix){try{action();}catch(ObservationDeniedV1 error){Check(error.Code.StartsWith(prefix,StringComparison.Ordinal),"wrong-typed-denial");return;}throw new Exception("expected-typed-denial");}
  static string Quote(string value){return "\""+value+"\"";}
  static void Classification() {
   string governor=Quote(NativeOwnerObservationV1.PowerShell)+" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "+Quote(NativeOwnerObservationV1.Governor)+" -Action Watch";
   Check(NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.PowerShell,governor)=="GOVERNOR","fixed-governor");
   foreach(string path in new[]{NativeOwnerObservationV1.Governor.Replace('\\','/'),@"scripts\windows\run-vr-resource-governor.ps1",@"C:\alternate\run-vr-resource-governor.ps1"}) {
    string command=governor.Replace(NativeOwnerObservationV1.Governor,path);
    Denied(()=>NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.PowerShell,command),"OWNER_OBSERVATION_GOVERNOR_COMMAND_MISMATCH");
   }
   foreach(string path in new[]{NativeOwnerObservationV1.Core,NativeOwnerObservationV1.Commander}) {
    string command=Quote(NativeOwnerObservationV1.Node)+" "+Quote(path);
    Check(NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.Node,command)==(path==NativeOwnerObservationV1.Core?"CORE":"COMMANDER"),"fixed-node-domain");
    foreach(string changed in new[]{path.Replace('\\','/'),"scripts\\"+Path.GetFileName(path),"C:\\alternate\\"+Path.GetFileName(path)}) {
     string invalid=command.Replace(path,changed);
     Denied(()=>NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.Node,invalid),"OWNER_OBSERVATION_NODE_COMMAND_MISMATCH");
    }
   }
   Check(NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.Node,"node.exe unrelated.mjs")=="OTHER","bounded-other");
  }
  static void Serializer() {
   var json=new JavaScriptSerializer();var input=new OwnerObservationSessionV1.ObserverPayloadV1 {Digest=new string('a',64),Rows=new[]{new OwnerObservationSessionV1.ObserverWireRowV1 {ProcessId=17,CreationFileTime=1234,Role="GOVERNOR"}}};
   var output=json.Deserialize<OwnerObservationSessionV1.ObserverPayloadV1>(json.Serialize(input));
   Check(output.Digest==input.Digest && output.Rows.Length==1 && output.Rows[0].ProcessId==17 && output.Rows[0].CreationFileTime==1234 && output.Rows[0].Role=="GOVERNOR","real-serializer-roundtrip");
  }
  static void TaskSecurity() {
   string sid="S-1-5-21-1-2-3-4",grants="(A;;FA;;;SY)(A;;FA;;;BA)(A;;GRGX;;;"+sid+")";
   ObserverContextV1.VerifyTaskSecurity("O:BAG:SYD:P"+grants,sid);passed++;
   ObserverContextV1.VerifyTaskSecurity("O:BAG:SYD:P(A;;GRGX;;;"+sid+")(A;;FA;;;BA)(A;;FA;;;SY)",sid);passed++;
   foreach(string value in new[]{"O:SYG:SYD:P"+grants,"O:BAG:SYD:"+grants,"O:BAG:SYD:P"+grants+"(A;;FA;;;BU)","O:BAG:SYD:P"+grants.Replace("GRGX","FA"),"O:BAG:SYD:P"+grants.Replace("(A;;FA;;;BA)","(D;;FA;;;BA)")})
    Denied(()=>ObserverContextV1.VerifyTaskSecurity(value,sid),"OWNER_OBSERVATION_FIXED_TASK_");
  }
  static string[] SourceFrame(string body,int index=1,int count=1) {
   return new[]{ObserverWireV1.Prefix,"SOURCE",new string('a',40),new string('b',40),"invocation",new string('c',64),new string('d',32),index.ToString(),count.ToString(),Convert.ToBase64String(System.Text.Encoding.ASCII.GetBytes(body))};
  }
  static OwnerObservationSourceChunksV1 SourceChunks() {return new OwnerObservationSourceChunksV1(new string('a',40),new string('b',40),"invocation",new string('c',64),new string('d',32));}
  static void Chunking() {
   using(var chunks=SourceChunks()) {
    chunks.Accept(SourceFrame(new string('x',9000),1,2));Check(!chunks.Complete,"partial-source-is-not-complete");
    Denied(()=>{string value=chunks.Raw;},"OWNER_OBSERVATION_SOURCE_CHUNK_INCOMPLETE");
    chunks.Accept(SourceFrame("tail",2,2));Check(chunks.Complete && chunks.Raw==new string('x',9000)+"tail","source-roundtrip-holds-current-and-artifact-separately");
    Denied(()=>chunks.Accept(SourceFrame("again",3,3)),"OWNER_OBSERVATION_SOURCE_CHUNK_IDENTITY");
   }
   for(int field=0;field<=8;field++)using(var chunks=SourceChunks()) {
    string[] frame=SourceFrame("data");frame[field]="foreign";
    Denied(()=>chunks.Accept(frame),"OWNER_OBSERVATION_SOURCE_CHUNK_IDENTITY");
   }
   foreach(string count in new[]{"0","351","+1","01"})using(var chunks=SourceChunks()) {
    string[] frame=SourceFrame("data");frame[8]=count;
    Denied(()=>chunks.Accept(frame),"OWNER_OBSERVATION_SOURCE_CHUNK_IDENTITY");
   }
   foreach(string body in new[]{"!",Convert.ToBase64String(new byte[]{10}),Convert.ToBase64String(new byte[9001])})using(var chunks=SourceChunks()) {
    string[] frame=SourceFrame("data");frame[9]=body;
    Denied(()=>chunks.Accept(frame),"OWNER_OBSERVATION_SOURCE_CHUNK_");
   }
   using(var chunks=SourceChunks()) {
    for(int index=1;index<350;index++)chunks.Accept(SourceFrame(new string('x',9000),index,350));
    Denied(()=>chunks.Accept(SourceFrame(new string('x',9000),350,350)),"OWNER_OBSERVATION_SOURCE_CHUNK_BOUND");
   }
  }
  static void SignedClassification() {
   string request=NativeOwnerObservationV1.SignedProcessing+"original-action.json.request.json";
   string node=Quote(NativeOwnerObservationV1.Node)+" "+Quote(NativeOwnerObservationV1.SignedOperator)+" "+Quote(request);
   Check(NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.Node,node)=="SIGNED_EXECUTOR","orphan-signed-node");
   string bridge=Quote(NativeOwnerObservationV1.PowerShell)+" -NoProfile -ExecutionPolicy Bypass -File "+Quote(NativeOwnerObservationV1.SignedBridge)+" -RequestPath "+Quote(request)+" -StephanosRepositoryRoot "+Quote(NativeOwnerObservationV1.SourceRoot);
   Check(NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.PowerShell,bridge)=="SIGNED_EXECUTOR","fixed-signed-bridge");
   foreach(string invalid in new[]{node+" --extra",node.Replace(NativeOwnerObservationV1.SignedOperator,"scripts\\openclaw-github-operator.mjs"),node.Replace(request,request.Replace("processing\\","processing\\..\\"))})
    Denied(()=>NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.Node,invalid),"OWNER_OBSERVATION_SIGNED_EXECUTOR_COMMAND_MISMATCH");
   Denied(()=>NativeOwnerObservationV1.Classify(NativeOwnerObservationV1.PowerShell,bridge.Replace(NativeOwnerObservationV1.SourceRoot,"C:\\alternate")),"OWNER_OBSERVATION_SIGNED_EXECUTOR_COMMAND_MISMATCH");
  }
  static void RetainedIdentity() {
   string sid;using(var identity=WindowsIdentity.GetCurrent())sid=identity.User.Value;
   using(var self=NativeOwnerObservationV1.Retain((uint)Process.GetCurrentProcess().Id,sid)) {
    NativeOwnerObservationV1.Revalidate(self);Check(self.Handle!=IntPtr.Zero && self.Birth>0,"retained-self-native");
    long birth=self.Birth;self.Birth++;
    Denied(()=>NativeOwnerObservationV1.Revalidate(self),"OWNER_OBSERVATION_IDENTITY_CHANGED");self.Birth=birth;
    string commandHash=self.CommandHash;self.CommandHash=new string('0',64);
    Denied(()=>NativeOwnerObservationV1.Revalidate(self),"OWNER_OBSERVATION_COMMAND_CHANGED");self.CommandHash=commandHash;
    string boot=NativeOwnerObservationV1.Boot();Check(boot==NativeOwnerObservationV1.Boot(),"actual-boot-stable");
    Check(!NativeOwnerObservationV1.LimitedOperator(self.Handle,"S-1-5-21-1-2-3-4",false),"actual-wrong-sid-refused");
    Denied(()=>NativeOwnerObservationV1.BindCaretakerParent(self,sid),"OWNER_OBSERVATION_CARETAKER_PARENT_REFUSED");
    string copies=ObserverPipeNativeV1.DuplicateSelfHandles(self);string[] fields=copies.Split('|');
    IntPtr processCopy=new IntPtr(Int64.Parse(fields[0],System.Globalization.NumberStyles.HexNumber));
    IntPtr tokenCopy=new IntPtr(Int64.Parse(fields[1],System.Globalization.NumberStyles.HexNumber));
    Denied(()=>NativeOwnerObservationV1.AdoptSelfHandle(processCopy,self.Pid+1),"OWNER_OBSERVATION_SELF_HANDLE_UNPROVEN");
    try {using(var adopted=NativeOwnerObservationV1.AdoptSelfHandle(processCopy,self.Pid)) {processCopy=IntPtr.Zero;Check(adopted.Birth==self.Birth && adopted.Image==self.Image,"native-self-only-handle-duplication");}
     bool admin;using(var identity=WindowsIdentity.GetCurrent())admin=new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
     Check(NativeOwnerObservationV1.LimitedOperator(self.Handle,sid,true)==!admin,"actual-query-only-limited-token-classification");
     Check(NativeOwnerObservationV1.EnabledAdministrator(tokenCopy)==admin,"actual-query-only-native-token-group-membership");
     if(admin)Check(ObserverPipeNativeV1.VerifyServerToken(tokenCopy,sid),"actual-admin-token-query");
     else Denied(()=>ObserverPipeNativeV1.VerifyServerToken(tokenCopy,sid),"OWNER_OBSERVATION_SERVER_TOKEN_UNPROVEN");
    }finally {if(processCopy!=IntPtr.Zero)NativeOwnerObservationV1.CloseHandle(processCopy);NativeOwnerObservationV1.CloseHandle(tokenCopy);}
    using(var parent=NativeOwnerObservationV1.Retain(NativeOwnerObservationV1.ParentPid(self.Handle),sid))Check(parent.Birth<=self.Birth,"actual-kernel-parent-precedes-child");
    using(var context=new ObserverContextV1()) {
     context.Manifest=new ObserverManifestV1 {OperatorSid=sid};context.Helper=self.Image;context.Launcher=ObserverContextV1.ProtectedRoot+"\\fixture-not-a-launcher.exe";
     bool held=false;try{using(var invalid=NativeOwnerObservationV1.BindServerLauncher(context)) {}}
     catch(ObservationDeniedV1 error){held=error.Code=="OWNER_OBSERVATION_SERVER_FIXED_HIGH_ENTRY_UNPROVEN" || error.Code=="OWNER_OBSERVATION_NATIVE_LAUNCHER_PARENT_UNPROVEN";}
     Check(held,"direct-managed-entry-without-fixed-native-parent-refused");
    }
   }
   var start=new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,"--fixture-child") {UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true};
   using(var child=Process.Start(start))try {
    using(var retained=NativeOwnerObservationV1.Retain((uint)child.Id,sid)) {
     Check(NativeOwnerObservationV1.ParentPid(retained.Handle)==(uint)Process.GetCurrentProcess().Id,"actual-query-limited-other-process-parent");
     child.StandardInput.WriteLine("FINISH");Check(child.WaitForExit(2000),"fixture-child-exited");
     Denied(()=>NativeOwnerObservationV1.Revalidate(retained),"OWNER_OBSERVATION_IDENTITY_CHANGED");
    }
   }finally {if(!child.HasExited){child.Kill();child.WaitForExit(2000);}}
   start.Arguments="--fixture-deadline";
   using(var child=Process.Start(start))try {
    using(var retained=NativeOwnerObservationV1.Retain((uint)child.Id,sid)) {
     // Deliberately do not deliver this pair to the child. The same production
     // client deadline exits even without HELLO/input and the OS closes copies.
     ObserverPipeNativeV1.DuplicateSelfHandles(retained);
     Check(child.WaitForExit(2500) && child.ExitCode==2,"actual-bounded-client-exit-with-undelivered-self-copies");
     Denied(()=>NativeOwnerObservationV1.Revalidate(retained),"OWNER_OBSERVATION_IDENTITY_CHANGED");
    }
   }finally {if(!child.HasExited){child.Kill();child.WaitForExit(2000);}}
  }
  static void AncestorPins() {
   string root=Path.Combine(Path.GetTempPath(),"stephanos-observer-pin-fixture-"+Guid.NewGuid().ToString("N")),moved=root+"-moved";
   Directory.CreateDirectory(root);Directory.CreateDirectory(Path.Combine(root,"child"));
   try {using(var context=new ObserverContextV1()) {
    context.Parents(Path.Combine(root,"child","member"));bool denied=false;
    try {Directory.Move(root,moved);}catch(IOException){denied=true;}catch(UnauthorizedAccessException){denied=true;}
    Check(denied,"actual-real-read-parent-rename-exclusion");
   }}finally {if(Directory.Exists(Path.Combine(root,"child")))Directory.Delete(Path.Combine(root,"child"));if(Directory.Exists(root))Directory.Delete(root);if(Directory.Exists(Path.Combine(moved,"child")))Directory.Delete(Path.Combine(moved,"child"));if(Directory.Exists(moved))Directory.Delete(moved);}
  }
  static void CurrentRefPins() {
   string root=Path.Combine(Path.GetTempPath(),"stephanos-observer-ref-fixture-"+Guid.NewGuid().ToString("N")),path=Path.Combine(root,"main");
   Directory.CreateDirectory(root);File.WriteAllText(path,new string('a',40)+"\n");
   try {
    using(var context=new ObserverContextV1()) {
     Check(System.Text.Encoding.UTF8.GetString(context.Read(path,4096)).Trim()==new string('a',40),"actual-current-ref-read");
     bool held=false;try{File.WriteAllText(path,new string('b',40)+"\n");}catch(IOException){held=true;}catch(UnauthorizedAccessException){held=true;}
     Check(held,"actual-current-ref-replacement-denied-through-use");
     context.Dispose();Denied(()=>context.RevalidateUnbound(),"OWNER_OBSERVATION_SOURCE_PINS_CLOSED");
    }
    File.WriteAllText(path,new string('b',40)+"\n");
    using(var next=new ObserverContextV1())Check(System.Text.Encoding.UTF8.GetString(next.Read(path,4096)).Trim()==new string('b',40),"new-current-ref-is-observed-after-prior-session");
   }finally {if(File.Exists(path))File.Delete(path);if(Directory.Exists(root))Directory.Delete(root);}
  }
  static void MachineTaskFactory() {
   bool normal;using(var identity=WindowsIdentity.GetCurrent())normal=!new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
   using(var context=new ObserverContextV1()) {
    var machine=OwnerMachineTaskServiceV1.Open(context);
    try {
     machine.Call(machine.Service,"Connect",Type.Missing,Type.Missing,Type.Missing,Type.Missing);
     Check(Convert.ToBoolean(machine.Property(machine.Service,"Connected")),"actual-machine-only-task-service-connected");
     object folder=machine.Call(machine.Service,"GetFolder","\\");
     Check((string)machine.Property(folder,"Path")=="\\","actual-machine-only-root-folder-read");
    }finally {machine.Dispose();}
    Denied(()=>machine.Property(machine.Service,"Connected"),"OWNER_OBSERVATION_MACHINE_TASK_SCOPE_CLOSED");
   }
   Console.WriteLine("OWNER_OBSERVATION_MACHINE_FACTORY_FIXTURE_V1=PASS;normalTokenObserved="+(normal?"true":"false")+";taskMutation=false;installedAuthentication=false");
  }
  static void WithPipe(Action<NamedPipeServerStream,NamedPipeClientStream> action) {
   string name="Stephanos.OwnerObservation.NativeFixture."+Guid.NewGuid().ToString("N");
   using(var server=new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous))
   using(var client=new NamedPipeClientStream(".",name,PipeDirection.InOut,PipeOptions.Asynchronous)) {
    var waiting=server.BeginWaitForConnection(null,null);client.Connect(1000);ObserverWireV1.Complete(waiting,1000,server.EndWaitForConnection,server);action(server,client);
   }
  }
  static void Wire() {
   string frame=ObserverWireV1.Prefix+"|FINISH|a|1|FINISHED";
   WithPipe((server,client)=>{
    var sent=Task.Factory.StartNew(()=>ObserverWireV1.WriteFrame(client,frame,Stopwatch.StartNew()));
    Check(ObserverWireV1.ReadFrame(server,Stopwatch.StartNew())==frame,"real-pipe-frame-roundtrip");Check(sent.Wait(1000),"real-pipe-write-completed");
    Denied(()=>ObserverPipeNativeV1.VerifySecurity(server.SafePipeHandle,WindowsIdentity.GetCurrent().User.Value),"OWNER_OBSERVATION_PIPE_OWNER_DACL_UNPROVEN");
   });
   Denied(()=>ObserverWireV1.Parse("not-a-frame",5),"OWNER_OBSERVATION_FRAME_SHAPE");
   Denied(()=>ObserverWireV1.Parse(ObserverWireV1.Prefix+"|a|b|c|\n",5),"OWNER_OBSERVATION_FRAME_ASCII");
   WithPipe((server,client)=>{
    var writer=Task.Factory.StartNew(()=>{byte[] length=BitConverter.GetBytes(ObserverWireV1.MaximumFrame+1);client.Write(length,0,4);});
    Denied(()=>ObserverWireV1.ReadFrame(server,Stopwatch.StartNew()),"OWNER_OBSERVATION_FRAME_BOUND");
    Check(writer.Wait(1000),"invalid-length-writer-drained");
   });
   WithPipe((server,client)=>{
    var writer=Task.Factory.StartNew(()=>{byte[] length=BitConverter.GetBytes(40);client.Write(length,0,4);client.WriteByte(65);client.Dispose();});
    Denied(()=>ObserverWireV1.ReadFrame(server,Stopwatch.StartNew()),"OWNER_OBSERVATION_DISCONNECTED");
    Check(writer.Wait(1000),"partial-frame-writer-drained");
   });
   WithPipe((server,client)=>{
    byte[] data=new byte[4];var pending=server.BeginRead(data,0,4,null,null);
    Denied(()=>ObserverWireV1.Complete(pending,50,value=>server.EndRead(value),server),"OWNER_OBSERVATION_IO_DEADLINE");
   });
  }
  static void CensusBudgets() {
   Check(NativeOwnerObservationV1.CensusMaximumOsRows==4096 && NativeOwnerObservationV1.CensusMaximumCandidates==512 && NativeOwnerObservationV1.CensusRetainBatchWidth==32,"fixed-independent-census-budgets");
   Check(ObserverWireV1.MaximumMatchingRows==128 && ObserverWireV1.MaximumFrame==16384,"unchanged-independent-wire-budgets");
   NativeOwnerObservationV1.AssertCensusCandidateBudget(215,215);Check(true,"synthetic-current-candidate-shape");
   NativeOwnerObservationV1.AssertCensusCandidateBudget(4096,512);Check(true,"exact-candidate-and-os-bound");
   Denied(()=>NativeOwnerObservationV1.AssertCensusCandidateBudget(513,513),"OWNER_OBSERVATION_CENSUS_BOUND");
   Denied(()=>NativeOwnerObservationV1.AssertCensusCandidateBudget(4097,512),"OWNER_OBSERVATION_CENSUS_UNPROVEN");
   Denied(()=>NativeOwnerObservationV1.AssertCensusCandidateBudget(10,11),"OWNER_OBSERVATION_CENSUS_BOUND");
   Denied(()=>NativeOwnerObservationV1.AssertCensusCandidateBudget(10,-1),"OWNER_OBSERVATION_CENSUS_BOUND");
   var first=new System.Collections.Generic.Dictionary<uint,string>{{1,"node.exe"},{2,"powershell.exe"}};
   NativeOwnerObservationV1.AssertSameCensusCandidates(first,new System.Collections.Generic.Dictionary<uint,string>(first));Check(true,"final-exact-candidate-set");
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(first,new System.Collections.Generic.Dictionary<uint,string>{{1,"node.exe"},{2,"powershell.exe"},{3,"node.exe"}}),"OWNER_OBSERVATION_CENSUS_CHANGED");
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(first,new System.Collections.Generic.Dictionary<uint,string>{{1,"node.exe"}}),"OWNER_OBSERVATION_CENSUS_CHANGED");
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(first,new System.Collections.Generic.Dictionary<uint,string>{{1,"node.exe"},{2,"node.exe"}}),"OWNER_OBSERVATION_CENSUS_CHANGED");
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(first,new System.Collections.Generic.Dictionary<uint,string>{{1,"node.exe"},{3,"powershell.exe"}}),"OWNER_OBSERVATION_CENSUS_CHANGED");
   var invalidName=new System.Collections.Generic.Dictionary<uint,string>{{1,""}};
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(invalidName,invalidName),"OWNER_OBSERVATION_CENSUS_CHANGED");
   var invalidPid=new System.Collections.Generic.Dictionary<uint,string>{{0,"node.exe"}};
   Denied(()=>NativeOwnerObservationV1.AssertSameCensusCandidates(invalidPid,invalidPid),"OWNER_OBSERVATION_CENSUS_CHANGED");
  }
  public static int Main(string[] args) {
   // Pure source-stage control only; no P/Invoke, process census, relay, or installed entry.
   if(args.Length==1 && args[0]=="--fixture-census-budget-only") {
    try {CensusBudgets();Console.WriteLine("OWNER_OBSERVATION_CENSUS_BUDGET_FIXTURE_V2=PASS;assertions="+passed+";nativeCensusExercised=false;installedQualification=false;runtimeMutation=false");return 0;}
    catch(Exception error){Console.WriteLine("OWNER_OBSERVATION_CENSUS_BUDGET_FIXTURE_V2=FAIL;type="+error.GetType().Name);return 2;}
   }
   if(args.Length==1 && args[0]=="--signed-executor-client-v1") {
    Console.WriteLine("STEPHANOS_SIGNED_EXECUTOR_V1|READY|fixture");Console.Out.Flush();
    if(Console.ReadLine()!="OBSERVE|1")return 2;
    Console.WriteLine("STEPHANOS_SIGNED_EXECUTOR_V1|ABSENT|fixture");Console.Out.Flush();
    if(Console.ReadLine()!="FINISH|2")return 2;
    Console.WriteLine("STEPHANOS_SIGNED_EXECUTOR_V1|FINISHED|fixture");Console.Out.Flush();return 0;
   }
   if(args.Length==1 && args[0]=="--fixture-child"){return Console.ReadLine()=="FINISH"?0:2;}
   if(args.Length==1 && args[0]=="--fixture-deadline"){using(var deadline=new BoundedObservationClientLifetimeV1(400)){Thread.Sleep(5000);}return 3;}
   if(args.Length!=0)return 2;
   try {Classification();SignedClassification();Serializer();TaskSecurity();Chunking();RetainedIdentity();AncestorPins();CurrentRefPins();MachineTaskFactory();Wire();CensusBudgets();
    Console.WriteLine("OWNER_OBSERVATION_NATIVE_FIXTURES_V1=PASS;assertions="+passed+";installedQualification=false;runtimeMutation=false");return 0;
   }catch(Exception error){Console.WriteLine("OWNER_OBSERVATION_NATIVE_FIXTURES_V1=FAIL;type="+error.GetType().Name+";code="+(error is ObservationDeniedV1?((ObservationDeniedV1)error).Code:error.Message));return 2;}
  }
 }
}
