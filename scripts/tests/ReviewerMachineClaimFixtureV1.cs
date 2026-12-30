// TEST-ONLY fixture. Not in the native package roster. No signing, enrolment,
// service registration, protected file access, or authority. Compile only in a
// disposable off-PC/native CI fixture; never install on Battle Bridge.
using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Reflection;
using System.Collections.Generic;

public sealed class MachineReleaseClaimFixture {
    static readonly Encoding U = new UTF8Encoding(false,true);
    const string Domain = "REVIEWER_MACHINE_FIRST_RELEASE_V1";
    static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-","").ToLowerInvariant(); }
    static string Digest(byte[] b) { using(var h=SHA256.Create()) return Hex(h.ComputeHash(b)); }
    static string H(string s) { return Digest(U.GetBytes(s)); }
    static void Need(bool ok) { if(!ok) throw new InvalidOperationException("FIXTURE_REFUSED"); }
    static bool Hex64(string s) { return s!=null&&Regex.IsMatch(s,@"\A[a-f0-9]{64}\z"); }
    static bool Equal(byte[] a,byte[] b) { return a!=null&&b!=null&&a.SequenceEqual(b); }
    // These fields MUST in a real consumer come only from an independently
    // authenticated and pinned native decision verifier. Fixture values here
    // have zero authority. The complete canonical envelope is compared byte
    // for byte to the independently reconstructed expected envelope, NOT
    // trusted because a provided field or JavaScript result says so.
    internal sealed class Decision {
        internal readonly string Key,Binding,Record;
        internal readonly int Epoch;
        internal readonly DateTimeOffset Expires;
        internal Decision(byte[] envelope,byte[] expected,string machine,string sid,string nonce,int epoch,
                          DateTimeOffset expires, DateTimeOffset now) {
            Need(envelope!=null&&envelope.Length>0&&envelope.Length<=16384&&Equal(envelope,expected));
            Need(Hex64(machine)&&Hex64(nonce)&&Regex.IsMatch(sid,@"\AS-1-5-80(?:-[0-9]{1,10}){5}\z")
                &&sid.Split('-').Skip(4).All(n=>{uint v;return UInt32.TryParse(n,NumberStyles.None,CultureInfo.InvariantCulture,out v)&&v.ToString(CultureInfo.InvariantCulture)==n;})
                &&epoch>0&&expires>now&&expires<=now.AddHours(1));
            Key=H("Stephanos.MachineClaimKey.v1\n"+machine+"\n"+sid+"\n"+nonce);
            Binding=Digest(U.GetBytes("Stephanos.MachineClaimBinding.v1\n").Concat(envelope).ToArray());
            Epoch=epoch; Expires=expires;
            Record=Domain+"\n"+Key+"\n"+Binding+"\n"+epoch.ToString(CultureInfo.InvariantCulture)+"\n"+expires.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture)+"\n";
        }
    }
    internal enum Status { Held, AlreadyClaimedUncertain, FixtureResultRetained }
    // Only the test-created directory is accepted. Nothing here establishes
    // Windows ACL, reparse/link, boot persistence or directory-flush proof.
    internal sealed class Store {
        readonly string root;
        internal Store(string fixtureDirectory) { root=fixtureDirectory; }
        string PathFor(Decision d,string kind) { Need(Hex64(d.Key)); return Path.Combine(root,d.Key+"."+kind); }
        static byte[] ReadFixed(string path,int maximum) {
            using(var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                Need(f.Length>0&&f.Length<=maximum);
                using(var r=new BinaryReader(f)) { var b=r.ReadBytes((int)f.Length);Need(b.Length==f.Length);return b; }
            }
        }
        static void CreateFixed(string path,byte[] data) {
            using(var f=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                f.Write(data,0,data.Length); f.Flush(true);
            }
            Need(Equal(ReadFixed(path,8192),data));
        }
        internal Status Reconcile(Decision d,byte[] syntheticResult) {
            try {
                if(!Equal(ReadFixed(PathFor(d,"claim"),1024),U.GetBytes(d.Record))) return Status.Held;
                if(!File.Exists(PathFor(d,"result"))) return Status.AlreadyClaimedUncertain;
                // The result is FIXTURE DATA, not a valid signature. A real
                // consumer must authenticate exact retained signed outputs,
                // live revocation/current-main/expiry and installed state.
                byte[] record=U.GetBytes(d.Record+Digest(syntheticResult)+"\n");
                return Equal(ReadFixed(PathFor(d,"result"),1024),record)?Status.FixtureResultRetained:Status.Held;
            } catch { return Status.Held; }
        }
        internal Status Attempt(Decision d,Func<bool> fixtureFresh,byte[] syntheticResult,
                                bool loseAfterClaim,bool loseAfterResult,Action created=null) {
            try { if(!fixtureFresh()) return Status.Held; } catch { return Status.Held; }
            try {
                CreateFixed(PathFor(d,"claim"),U.GetBytes(d.Record));
            } catch { return Reconcile(d,syntheticResult); }
            // Failure or lost ACK is retained. No retry, overwrite, remove,
            // clear or signing on an existing claim. Only the creation winner
            // enters this private attempt continuation.
            if(created!=null)created();
            if(loseAfterClaim)return Status.AlreadyClaimedUncertain;
            try {
                if(!fixtureFresh()) return Status.AlreadyClaimedUncertain;
                CreateFixed(PathFor(d,"result"),U.GetBytes(d.Record+Digest(syntheticResult)+"\n"));
                if(loseAfterResult)return Status.AlreadyClaimedUncertain;
                return fixtureFresh()?Status.FixtureResultRetained:Status.Held;
            } catch { return Status.AlreadyClaimedUncertain; }
        }
    }
    static Decision D(string mode,string nonce,DateTimeOffset now) {
        // Synthetic compact ASCII envelope solely to exercise exact full bytes,
        // mode and key/binding domain. This is NOT the qualified schema/crypto
        // fixture; those live in the separate existing JS candidate.
        var b=U.GetBytes("{\"mode\":\""+mode+"\",\"nonceSha256\":\""+nonce+"\"}");
        return new Decision(b,b,H("fixture-machine"),"S-1-5-80-1-2-3-4-5",nonce,1,now.AddMinutes(5),now);
    }
    static string FixtureRoot(string value) {
        Need(!String.IsNullOrEmpty(value));
        string full=Path.GetFullPath(value);
        string prefix=Path.Combine(Path.GetFullPath(Path.GetTempPath()),"stephanos-NOT-LIVE-claim-fixture-");
        Need(full.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)&&
             Regex.IsMatch(full.Substring(prefix.Length),@"\A[a-f0-9]{32}\z")&&Directory.Exists(full)&&
             (File.GetAttributes(full)&FileAttributes.ReparsePoint)==0);
        return full;
    }
    static Process StartFixtureChild(string root,string mode,List<Process> owned) {
        var info=new ProcessStartInfo(Assembly.GetExecutingAssembly().Location,mode);
        info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
        info.EnvironmentVariables["STEPHANOS_TEST_ONLY_CLAIM_ROOT"]=root;
        var p=Process.Start(info);Need(p!=null);owned.Add(p);
        // Retain this CreateProcess-owned handle; never reacquire by PID/name.
        Need(p.Handle!=IntPtr.Zero);return p;
    }
    static string FinishFixtureChild(Process p) {
        // Release the handle only in the owning parent's finally block.
        Need(p.WaitForExit(10000)&&p.ExitCode==0);
        Need(p.StandardError.ReadToEnd()=="");
        return p.StandardOutput.ReadToEnd().Trim();
    }
    static bool CleanupFixtureChildren(List<Process> owned) {
        bool allExited=true;
        foreach(var p in owned) {
            try {
                // Only fresh Process.Start objects retained in this local list.
                // No process enumeration, PID lookup, name search, or service stop.
                if(!p.WaitForExit(0)) {
                    try { p.Kill(); }
                    catch(InvalidOperationException) { /* raced natural exit: verify below */ }
                    catch(System.ComponentModel.Win32Exception) { /* verify below */ }
                }
                if(!p.WaitForExit(5000)) allExited=false;
            } catch { allExited=false; }
            finally { p.Dispose(); }
        }
        return allExited;
    }
    public static void Main(string[] args) {
        if(args.Length!=0) {
            Need(args.Length==1);
            string childRoot=FixtureRoot(Environment.GetEnvironmentVariable("STEPHANOS_TEST_ONLY_CLAIM_ROOT"));
            var childStore=new Store(childRoot);var nowChild=DateTimeOffset.FromUnixTimeSeconds(1900000000);
            var childResult=U.GetBytes("not a signature; synthetic fixture result");
            if(args[0]=="race-one"||args[0]=="race-two"){
                // Both independent processes rendezvous before the first create-only
                // attempt. Ready files are synthetic, fixed names; no shared grant.
                string ownReady=Path.Combine(childRoot,args[0]+".ready");
                using(var ready=new FileStream(ownReady,FileMode.CreateNew,FileAccess.Write,FileShare.None)){ready.WriteByte(1);ready.Flush(true);}
                var barrier=Stopwatch.StartNew();
                while(!(File.Exists(Path.Combine(childRoot,"race-one.ready"))&&File.Exists(Path.Combine(childRoot,"race-two.ready")))) {
                    Need(barrier.ElapsedMilliseconds<5000);Thread.Sleep(10);
                }
                int wins=0;
                var dChild=D("PROVISION",H("process-race"),nowChild);
                var observed=childStore.Attempt(dChild,()=>true,childResult,true,false,()=>wins++);
                Need(observed==Status.Held||observed==Status.AlreadyClaimedUncertain);
                Console.WriteLine(wins==1?"created":"not-created");return;
            }
            if(args[0]=="lost-result"){
                var dChild=D("COUNTERSIGN",H("process-result"),nowChild);
                Need(childStore.Attempt(dChild,()=>true,childResult,false,true)==Status.AlreadyClaimedUncertain);
                Console.WriteLine("uncertain");return;
            }
            if(args[0]=="reconcile"){
                var dChild=D("COUNTERSIGN",H("process-result"),nowChild);
                Need(childStore.Reconcile(dChild,childResult)==Status.FixtureResultRetained);
                Console.WriteLine("retained-fixture-result");return;
            }
            if(args[0]=="restart-claim"){
                var dChild=D("PROVISION",H("process-race"),nowChild);
                int wins=0;
                Need(childStore.Attempt(dChild,()=>true,childResult,false,false,()=>wins++)==Status.AlreadyClaimedUncertain&&wins==0);
                Console.WriteLine("no-reentry");return;
            }
            throw new InvalidOperationException("FIXTURE_UNKNOWN_CHILD_MODE");
        }
        string root=Path.Combine(Path.GetTempPath(),"stephanos-NOT-LIVE-claim-fixture-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        bool qualifiedFixtureCompleted=false;
        var owned=new List<Process>();
        try {
            var now=DateTimeOffset.UtcNow;
            var result=U.GetBytes("not a signature; synthetic fixture result");
            Func<bool> yes=()=>true,no=()=>false;
            var a=D("PROVISION",H("a"),now);
            var b=D("COUNTERSIGN",H("a"),now);
            Need(a.Key==b.Key && a.Binding!=b.Binding);
            var s=new Store(root);
            Need(s.Attempt(a,yes,result,true,false)==Status.AlreadyClaimedUncertain);
            // Restart means a brand-new store object, not OS crash/reboot.
            s=new Store(root);
            Need(s.Attempt(a,yes,result,false,false)==Status.AlreadyClaimedUncertain);
            Need(s.Attempt(b,yes,result,false,false)==Status.Held);
            var c=D("COUNTERSIGN",H("c"),now);
            Need(s.Attempt(c,yes,result,false,true)==Status.AlreadyClaimedUncertain);
            s=new Store(root);
            Need(s.Reconcile(c,result)==Status.FixtureResultRetained);
            Need(s.Reconcile(c,U.GetBytes("wrong fixture bytes"))==Status.Held);
            var d=D("PROVISION",H("d"),now);
            Need(s.Attempt(d,no,result,false,false)==Status.Held);
            Need(s.Attempt(d,yes,result,false,false)==Status.FixtureResultRetained);
            var e=D("PROVISION",H("e"),now); int calls=0;
            Need(s.Attempt(e,()=>Interlocked.Increment(ref calls)==1,result,false,false)==Status.AlreadyClaimedUncertain);
            Need(s.Reconcile(e,result)==Status.AlreadyClaimedUncertain);
            var f=D("PROVISION",H("f"),now);
            using(var corrupt=new FileStream(Path.Combine(root,f.Key+".claim"),FileMode.CreateNew)) {corrupt.WriteByte(1);corrupt.Flush(true);}
            Need(s.Attempt(f,yes,result,false,false)==Status.Held);
            var g=D("PROVISION",H("g"),now); int winners=0;
            Action won=()=>Interlocked.Increment(ref winners);
            var t1=Task.Run(()=>s.Attempt(g,yes,result,true,false,won));var t2=Task.Run(()=>s.Attempt(g,yes,result,true,false,won));
            Task.WaitAll(t1,t2); Need(winners==1); Need(s.Reconcile(g,result)==Status.AlreadyClaimedUncertain);
            // Exact independently expected envelope must not be replaced before acquisition.
            bool replacementDenied=false;
            try{new Decision(U.GetBytes("changed"),U.GetBytes("original"),H("fixture-machine"),"S-1-5-80-1-2-3-4-5",H("h"),1,now.AddMinutes(5),now);}
            catch(InvalidOperationException){replacementDenied=true;}
            Need(replacementDenied);
            // Input changed after acquisition: no result publication, retain claim.
            var h=D("COUNTERSIGN",H("h"),now); bool exactInputs=true;
            Need(s.Attempt(h,()=>exactInputs,result,false,false,()=>{exactInputs=false;})==Status.AlreadyClaimedUncertain);
            Need(s.Reconcile(h,result)==Status.AlreadyClaimedUncertain);
            Need((t1.Result==Status.AlreadyClaimedUncertain||t1.Result==Status.Held)&&(t2.Result==Status.AlreadyClaimedUncertain||t2.Result==Status.Held));
            // Normal independent fresh executable processes, not only in-process threads.
            // No abrupt-crash or OS reboot/power-loss durability proof.
            var p1=StartFixtureChild(root,"race-one",owned);var p2=StartFixtureChild(root,"race-two",owned);
            var r1=FinishFixtureChild(p1);var r2=FinishFixtureChild(p2);
            Need((r1=="created"&&r2=="not-created")||(r2=="created"&&r1=="not-created"));
            Need(FinishFixtureChild(StartFixtureChild(root,"restart-claim",owned))=="no-reentry");
            Need(FinishFixtureChild(StartFixtureChild(root,"lost-result",owned))=="uncertain");
            Need(FinishFixtureChild(StartFixtureChild(root,"reconcile",owned))=="retained-fixture-result");
            Console.WriteLine("FIXTURE_ONLY_MACHINE_CLAIM_PROCESS_CONTROLS_PASSED");qualifiedFixtureCompleted=true;
        } finally {
            // All starts (including partial start/finish failure) are retained
            // through bounded cleanup before closing the fresh fixture directory.
            bool drained=CleanupFixtureChildren(owned);
            if(qualifiedFixtureCompleted&&drained)Directory.Delete(root,true);
            Need(drained);
        }
    }
}