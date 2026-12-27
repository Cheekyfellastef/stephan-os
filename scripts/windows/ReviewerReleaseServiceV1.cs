using Microsoft.Win32.SafeHandles;
using System.Runtime.InteropServices;
using System;
using System.Diagnostics;
using System.IO;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Threading;

// .NET Framework 4.8, x64. Demand-start, one bounded job per SCM start.
// No account management or service registration. Provision only from an
// independently qualified, admin-owned package with a dedicated virtual SID.
sealed class ReviewerReleaseService : ServiceBase {
    const string NameV1 = "StephanosFirstReleaseV1";
    const string Root = @"C:\Program Files\Stephanos\FirstReleaseSignerV1";
    const string State = Root + @"\state";
    const string Node = @"C:\Program Files\nodejs\node.exe";
    const string Worker = Root + @"\scripts\reviewer-release-service.mjs";
    const string NodeHash = "f5109dc868ec38703ad8f305e0aceece717cb60d4889873f434017af4e96cccb";
    const string TrustedInstaller = "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";
    static string sid;
    static readonly Encoding Utf8 = new UTF8Encoding(false,true);
    static void Require(bool ok) { if(!ok) throw new InvalidOperationException("Custody refused"); }
    static bool Admin(string id) { return id=="S-1-5-18" || id=="S-1-5-32-544" || id==TrustedInstaller; }
    static void Check(string path,bool file,bool state,bool secret) {
        var attr=File.GetAttributes(path);
        Require((attr & FileAttributes.ReparsePoint)==0 && file==((attr & FileAttributes.Directory)==0));
        FileSystemSecurity acl=file ? (FileSystemSecurity)File.GetAccessControl(path) : Directory.GetAccessControl(path);
        var owner=acl.GetOwner(typeof(SecurityIdentifier)).Value;
        Require(Admin(owner) || (state && file && owner==sid));
        Require(acl.GetSecurityDescriptorSddlForm(AccessControlSections.Access).Contains("D:") &&
            !acl.GetSecurityDescriptorSddlForm(AccessControlSections.Access).Contains("NO_ACCESS_CONTROL"));
        foreach(FileSystemAccessRule rule in acl.GetAccessRules(true,true,typeof(SecurityIdentifier))) {
            var id=rule.IdentityReference.Value;
            if(rule.AccessControlType!=AccessControlType.Allow || Admin(id) ||
                (!secret && (rule.PropagationFlags & PropagationFlags.InheritOnly)!=0)) continue;
            if(state && id==sid) continue;
            int mask=path==@"C:\" ? 0x500D0140 : 0x500D0156;
            Require(!secret && ((int)rule.FileSystemRights & mask)==0);
        }
    }
    static void Tree(string dir) {
        Check(dir,false,false,false);
        foreach(string path in Directory.GetFileSystemEntries(dir)) {
            if(Directory.Exists(path)) Tree(path); else Check(path,true,false,false);
        }
    }
    static void Exclusive(string name, byte[] bytes) {
        using(var f=new FileStream(State+"\\"+name,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
            f.Write(bytes,0,bytes.Length); f.Flush(true);
        }
        Check(State+"\\"+name,true,true,true);
    }
    static byte[] Entropy() { return Utf8.GetBytes(NameV1+"|"+sid); }
    internal static byte[] Seal(byte[] bytes,byte[] entropy) {
        return ProtectedData.Protect(bytes,entropy,DataProtectionScope.CurrentUser);
    }
    internal static byte[] Open(byte[] bytes,byte[] entropy) {
        return ProtectedData.Unprotect(bytes,entropy,DataProtectionScope.CurrentUser);
    }
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern SafeFileHandle CreateJobObject(IntPtr security,string name);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool SetInformationJobObject(SafeFileHandle job,int level,byte[] info,int size);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool AssignProcessToJobObject(SafeFileHandle job,IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool TerminateJobObject(SafeFileHandle job,uint code);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool QueryInformationJobObject(SafeFileHandle job,int level,[Out]byte[] info,int size,IntPtr returned);
    // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION. Non-inherited, unnamed job.
    internal static SafeFileHandle NewJob() {
        Require(Environment.Is64BitProcess);
        var job=CreateJobObject(IntPtr.Zero,null);
        try {
            byte[] limits=new byte[144];
            Buffer.BlockCopy(BitConverter.GetBytes(0x2000),0,limits,16,4); // KILL_ON_JOB_CLOSE
            Require(!job.IsInvalid && SetInformationJobObject(job,9,limits,limits.Length));
            return job;
        } catch { job.Dispose(); throw; }
    }
    internal static void Attach(SafeFileHandle job,Process child) {
        Require(AssignProcessToJobObject(job,child.Handle));
    }
    internal static void Drain(SafeFileHandle job) {
        Require(TerminateJobObject(job,13));
        byte[] accounting=new byte[48];
        var elapsed=Stopwatch.StartNew();
        do {
            Require(QueryInformationJobObject(job,1,accounting,accounting.Length,IntPtr.Zero));
            if(BitConverter.ToUInt32(accounting,40)==0) return;
            Thread.Sleep(20);
        } while(elapsed.ElapsedMilliseconds<5000);
        throw new System.TimeoutException("Job drain unverified");
    }
    static void RunJob() {
        using(var id=WindowsIdentity.GetCurrent()) {
            sid=id.User.Value;
            Require(sid==new NTAccount("NT SERVICE",NameV1).Translate(typeof(SecurityIdentifier)).Value);
            Require(!new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator));
        }
        Require(Environment.Is64BitProcess &&
            Process.GetCurrentProcess().MainModule.FileName==Root+@"\service.exe");
        foreach(var path in new[]{@"C:\",@"C:\Program Files",@"C:\Program Files\Stephanos",Root,@"C:\Program Files\nodejs"})
            Check(path,false,false,false);
        Check(Node,true,false,false);
        Tree(Root+@"\scripts"); Tree(Root+@"\shared"); Tree(Root+@"\input");
        Check(State,false,true,true);
        var mode=Root+@"\input\mode.txt";
        Check(mode,true,false,false);
        string operation=File.ReadAllText(mode,Utf8);
        Require(operation=="PROVISION" || operation=="COUNTERSIGN");
        using(var binary=File.Open(Node,FileMode.Open,FileAccess.Read,FileShare.Read))
        using(var sha=SHA256.Create()) {
            Require(BitConverter.ToString(sha.ComputeHash(binary)).Replace("-","").ToLowerInvariant()==NodeHash);
            var info=new ProcessStartInfo(Node,"--no-addons --no-global-search-paths \""+Worker+"\"");
            info.UseShellExecute=false; info.CreateNoWindow=true; info.WorkingDirectory=Root;
            info.RedirectStandardInput=true; info.RedirectStandardOutput=true;
            info.RedirectStandardError=true;
            info.EnvironmentVariables.Clear();
            info.EnvironmentVariables["SystemRoot"]=@"C:\Windows";
            info.EnvironmentVariables["WINDIR"]=@"C:\Windows";
            byte[] secret=null;
            using(var job=NewJob())
            using(var child=new Process {StartInfo=info}) {
                bool assigned=false,drained=false;
                Require(child.Start());
                try {
                    Attach(job,child); assigned=true;
                    if(operation=="COUNTERSIGN") {
                        string file=State+@"\key.dpapi";
                        Check(file,true,true,true);
                        Require(new FileInfo(file).Length<=4096);
                        secret=Open(File.ReadAllBytes(file),Entropy());
                        Require(secret.Length==48);
                    } else {
                        secret=new byte[48];
                        using(var rng=RandomNumberGenerator.Create()) rng.GetBytes(secret);
                        // RFC 8410 PKCS#8 Ed25519 seed prefix.
                        byte[] prefix={0x30,0x2e,2,1,0,0x30,5,6,3,0x2b,0x65,0x70,4,0x22,4,0x20};
                        Buffer.BlockCopy(prefix,0,secret,0,16);
                    }
                    child.StandardInput.WriteLine(operation);
                    child.StandardInput.WriteLine(sid);
                    child.StandardInput.Flush();
                    if(secret!=null) child.StandardInput.BaseStream.Write(secret,0,secret.Length);
                    child.StandardInput.Close();
                    Require(child.WaitForExit(90000) && child.ExitCode==0);
                    Drain(job); drained=true;
                    Require(child.StandardError.Read()==-1);
                    var stream=child.StandardOutput.BaseStream;
                    int length=operation=="PROVISION"?44:64;
                    byte[] result=new byte[length];
                    try {
                        int offset=0;
                        while(offset<length) {
                            int n=stream.Read(result,offset,length-offset); Require(n>0); offset+=n;
                        }
                        Require(stream.ReadByte()==-1);
                        if(operation=="PROVISION") {
                            Exclusive("key.dpapi",Seal(secret,Entropy()));
                            Exclusive("public.spki",result);
                        } else {
                            Check(State+@"\first-release.claim",true,true,true);
                            Exclusive("signature.bin",result);
                        }
                    } finally { Array.Clear(result,0,result.Length); }
                } finally {
                    if(secret!=null) Array.Clear(secret,0,secret.Length);
                    if(assigned && !drained) Drain(job);
                    if(!assigned && !child.HasExited) child.Kill();
                    Require(child.WaitForExit(5000));
                }
            }
        }
    }
    protected override void OnStart(string[] args) {
        Require(args.Length==0);
        ThreadPool.QueueUserWorkItem(delegate {
            try { RunJob(); } catch { ExitCode=13; }
            finally { Stop(); }
        });
    }
    public static void Main() {
        ServiceBase.Run(new ReviewerReleaseService {ServiceName=NameV1,CanStop=false,AutoLog=false});
    }
}
