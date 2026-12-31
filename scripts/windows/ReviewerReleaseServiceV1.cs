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
// Attended first registration only. Provision only from an
// independently qualified, admin-owned package with a dedicated virtual SID.
sealed class ReviewerReleaseService : ServiceBase {
    const string NameV1 = "StephanosFirstReleaseV1";
    const string Root = @"C:\Program Files\Stephanos\FirstReleaseSignerV1";
    const string State = Root + @"\state";
    const string GitExe = @"C:\Program Files\Git\cmd\git.exe";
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
    // Only a separately reviewed public-key enrolment may change this pin.
    // No key, account, path or signature is accepted from a command argument.
    // Fixed native release-profile seam. Default human route retains its
    // original raw RSA policy and plan bytes. A future machine build requires
    // separately reviewed compiled profile identity/pins; no input file,
    // caller argument, absent evidence sidecar or environment selects it.
    static readonly string ReleaseProfileKind = "HUMAN_V1";
    static readonly string MachineProfileDigest = "";
    static readonly string MachineProfileMachine = "";
    static readonly string MachineProfileServiceSid = "";
    static readonly string MachineProfileProducerSid = "";
    static readonly string MachineProfileVerifierRevision = "";
    static readonly string MachineProfileVerifierDigest = "";
    static readonly string MachineProfilePolicySpki = "";
    static readonly string MachineProfileEvidenceSpki = "";
    static readonly string HumanProfileSpki = "UNENROLLED";
    const string OperatorProfileSpki = "b5301b18840790c10acf7feb4fe860e18291af153466c075f5924cef28b56673";
    static bool ProfileHex(string value,int size) {
        return value!=null && System.Text.RegularExpressions.Regex.IsMatch(value,
            @"\A[a-f0-9]{"+size.ToString(System.Globalization.CultureInfo.InvariantCulture)+@"}\z");
    }
    static bool ProfileSid(string value) {
        if(value==null || !System.Text.RegularExpressions.Regex.IsMatch(value,@"\AS-1-5-80(?:-[0-9]{1,10}){5}\z")) return false;
        string[] parts=value.Split('-');
        for(int i=4;i<parts.Length;i++) {
            uint n;
            if(!UInt32.TryParse(parts[i],System.Globalization.NumberStyles.None,System.Globalization.CultureInfo.InvariantCulture,out n)
                || n.ToString(System.Globalization.CultureInfo.InvariantCulture)!=parts[i]) return false;
        }
        return true;
    }
    // Read-only structural evidence only. The actual service must pass its
    // private compiled values, never caller-selected trust anchors. This cannot
    // issue a signature, claim, approval or enable either route.
    internal static string InspectReleaseProfileV1(string kind,string pin,byte[] profile,string machine,
        string serviceSid,string producerSid,string verifierRevision,string verifierDigest,string machinePolicySpki,
        string evidenceSpki,string humanPolicySpki,string operatorSpki) {
        if(kind=="HUMAN_V1") return "HUMAN_DEFAULT";
        if(kind!="MACHINE_V1" || !ProfileHex(pin,64) || !ProfileHex(machine,64) || !ProfileSid(serviceSid) || !ProfileSid(producerSid) || serviceSid==producerSid
            || !ProfileHex(verifierRevision,40) || !ProfileHex(verifierDigest,64)
            || !ProfileHex(machinePolicySpki,64) || !ProfileHex(evidenceSpki,64)
            || !ProfileHex(operatorSpki,64) || (humanPolicySpki!="UNENROLLED" && !ProfileHex(humanPolicySpki,64))
            || machinePolicySpki==evidenceSpki || machinePolicySpki==operatorSpki || evidenceSpki==operatorSpki
            || (humanPolicySpki!="UNENROLLED" && (humanPolicySpki==machinePolicySpki || humanPolicySpki==evidenceSpki
                || humanPolicySpki==operatorSpki))
            || profile==null || profile.Length==0 || profile.Length>2048) return "HOLD";
        string expected="Stephanos.NativeReleaseProfile.v1\nMACHINE_V1\n"+machine+"\n"+serviceSid+"\n"+producerSid+"\n"+
            verifierRevision+"\n"+verifierDigest+"\n"+machinePolicySpki+"\n"+evidenceSpki+"\n"+
            humanPolicySpki+"\n"+operatorSpki+"\n";
        try {
            if(Hash(profile)!=pin || Utf8.GetString(profile)!=expected) return "HOLD";
        } catch { return "HOLD"; }
        return "MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED";
    }
    static void RequireHumanReleaseProfile(string folder) {
        if(ReleaseProfileKind=="HUMAN_V1") return;
        Require(ReleaseProfileKind=="MACHINE_V1" && ProfileHex(MachineProfileDigest,64) &&
            ProfileHex(MachineProfileMachine,64) && ProfileSid(MachineProfileServiceSid) &&
            ProfileSid(MachineProfileProducerSid) && MachineProfileProducerSid!=MachineProfileServiceSid);
        Require(Hash(Utf8.GetBytes("Stephanos.MachineIdentity.v1\n"+Environment.MachineName))==MachineProfileMachine &&
            new NTAccount("NT SERVICE",NameV1).Translate(typeof(SecurityIdentifier)).Value==MachineProfileServiceSid);
        // Fixed directory outside request input. Existing path/ACL custody check
        // applies before any file read. Still no machine release authority.
        Require(folder==Root || folder==Inbox);
        Check(folder,false,false,false);
        Check(folder+@"\profile",false,false,false);
        byte[] profile=ReadBounded(folder+@"\profile\release-profile.txt",2048);
        Require(InspectReleaseProfileV1(ReleaseProfileKind,MachineProfileDigest,profile,MachineProfileMachine,
            MachineProfileServiceSid,MachineProfileProducerSid,MachineProfileVerifierRevision,MachineProfileVerifierDigest,
            MachineProfilePolicySpki,MachineProfileEvidenceSpki,HumanProfileSpki,OperatorProfileSpki)
            =="MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED");
        // A separately protected implementation, authenticated evidence reader,
        // durable claim and raw machine-policy verifier must be reviewed before
        // enabling a machine profile. Never fall through to human policy.
        throw new InvalidOperationException("Machine release profile not commissioned");
    }
    static readonly string PolicyModulus = "";
    const string Inbox=@"C:\Program Files\Stephanos\FirstReleaseInboxV1";
    static readonly string[] Modules = {
        @"service.exe",
        @"scripts\build-sovereign-reviewer-installation-v1.mjs",
        @"scripts\reviewer-release-service.mjs",
        @"scripts\sovereign-reviewer-first-commissioning.mjs",
        @"scripts\sovereign-reviewer-preflight.mjs",
        @"shared\agents\battleBridgeExecutionBoundaryV1.mjs",
        @"shared\agents\battleBridgeGitProbeContextV1.mjs",
        @"shared\agents\battleBridgeWindowsHosts.mjs",
        @"shared\agents\closedLoopLearningV1.mjs",
        @"shared\agents\codexDispatchQueue.mjs",
        @"shared\agents\engineeringIncidentMethodMemoryV1.mjs",
        @"shared\agents\executionReceiptV1.mjs",
        @"shared\agents\localReviewCapabilityExamV1.mjs",
        @"shared\agents\mainMovementTolerantOperatorAuthorizationV1.mjs",
        @"shared\agents\operatorMergeApprovalGate.mjs",
        @"shared\agents\operatorMergeBaseBindingV1.mjs",
        @"shared\agents\operatorMergeReviewArtifactV1.mjs",
        @"shared\agents\providerNeutralReviewV1.mjs",
        @"shared\agents\qualifiedSpecialistReviewV1.mjs",
        @"shared\agents\sharedAgentWorkspace.mjs",
        @"shared\agents\sharedAgentWorkspaceStore.mjs",
        @"shared\agents\sharedWorkspaceRuntimeConfig.mjs",
        @"shared\agents\sovereignCalibrationV1.mjs",
        @"shared\agents\sovereignInstalledReviewerProfileV1.mjs",
        @"shared\agents\sovereignQualifiedSpecialistEnrollmentV1.mjs",
        @"shared\agents\sovereignSpecialistAuthorityClosureV1.json",
        @"shared\agents\sovereignQualifiedSpecialistReviewV1.mjs",
        @"shared\agents\sovereignReviewCoverageV1.mjs",
        @"shared\agents\sovereignWindowsCalibrationV1.mjs"
    };
    static readonly string[] Inputs = {"mode.txt","permit.json","operator.sig","snapshot.json",
        "qualification.bin","package.ps1","confirm-sovereign-reviewer-first-install.ps1","authority.json","authority.sig"};
    static string Hash(byte[] data) {
        using(var h=SHA256.Create()) return BitConverter.ToString(h.ComputeHash(data)).Replace("-","").ToLowerInvariant();
    }
    static byte[] ReadBounded(string path,int limit) {
        Check(path,true,false,false);
        using(var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            Require(f.Length>0 && f.Length<=limit);
            using(var r=new BinaryReader(f)) {
                byte[] b=r.ReadBytes((int)f.Length); Require(b.Length==f.Length); return b;
            }
        }
    }
    internal static void VerifyPolicy(byte[] message,byte[] signature) {
        Require(ReleaseProfileKind=="HUMAN_V1");
        Require(PolicyModulus.Length>0);
        using(var rsa=new RSACryptoServiceProvider(new CspParameters(24) {
            Flags=CspProviderFlags.CreateEphemeralKey })) {
            rsa.ImportParameters(new RSAParameters {Modulus=Convert.FromBase64String(PolicyModulus),Exponent=new byte[]{1,0,1}});
            Require(rsa.PublicOnly && rsa.KeySize>=3072 &&
                rsa.VerifyData(message,CryptoConfig.MapNameToOID("SHA256"),signature));
        }
    }
    internal static void Lifetime(string value,long now) {
        long expiry;
        Require(value.Length==10 && Int64.TryParse(value,out expiry) &&
            expiry.ToString()==value && expiry>now && expiry<=now+3600);
    }
    // The independent plan signer verifies this digest against the trusted Git release.
    static void CheckGitPath() {
        foreach(string path in new[]{@"C:\",@"C:\Program Files",@"C:\Program Files\Git",@"C:\Program Files\Git\cmd"})
            Check(path,false,false,false);
        Check(GitExe,true,false,false);
    }
    static string GitBinding(FileStream stream) {
        Require(stream.Length>0 && stream.Length<=134217728);
        stream.Position=0;
        using(var sha=SHA256.Create())
            return GitExe+" "+BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()+"\n";
    }
    static string Approval(string folder,bool verify,string alternateInput=null) {
        RequireHumanReleaseProfile(folder);
        Check(folder,false,false,false);
        string dir=(alternateInput??(folder+@"\input"))+"\\";
        Check(alternateInput??(folder+@"\input"),false,false,false);
        string mode=Utf8.GetString(ReadBounded(dir+"mode.txt",16));
        Require(mode=="PROVISION" || mode=="COUNTERSIGN");
        string head=Utf8.GetString(ReadBounded(dir+"main.txt",40));
        Require(System.Text.RegularExpressions.Regex.IsMatch(head,@"\A[a-f0-9]{40}\z"));
        string until=Utf8.GetString(ReadBounded(dir+"expiry.txt",10));
        Lifetime(until,DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        var b=new StringBuilder("Stephanos.FirstReleaseSigner.v1\nCheekyfellastef/stephan-os\n");
        b.Append(Environment.MachineName).Append("\n").Append(mode).Append("\n").Append(head).Append("\n").Append(until).Append("\n");
        CheckGitPath();
        using(var git=File.Open(GitExe,FileMode.Open,FileAccess.Read,FileShare.Read))
            b.Append(GitBinding(git));
        foreach(string path in new[]{@"\scripts",@"\shared",@"\shared\agents"}) Check(folder+path,false,false,false);
        foreach(string path in Modules) b.Append(path).Append(" ").Append(Hash(ReadBounded(folder+"\\"+path,4194304))).Append("\n");
        for(int i=0;i<(mode=="PROVISION"?1:Inputs.Length);i++)
            b.Append(Inputs[i]).Append(" ").Append(Hash(ReadBounded(dir+Inputs[i],16777216))).Append("\n");
        byte[] message=Utf8.GetBytes(b.ToString());
        if(verify) VerifyPolicy(message,ReadBounded(dir+"approval.sig",1024));
        return b.ToString();
    }
    static void CopyFixed(string source,string target) {
        byte[] bytes=ReadBounded(source,16777216);
        using(var f=new FileStream(target,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
            f.Write(bytes,0,bytes.Length); f.Flush(true);
        }
    }
    static void Layout(string path,string rights) {
        Require(!File.Exists(path) && !Directory.Exists(path));
        var acl=new DirectorySecurity();
        acl.SetSecurityDescriptorSddlForm("O:BAG:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)"+rights);
        Directory.CreateDirectory(path,acl);
        Check(path,false,path==State,path==State);
    }
    [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr OpenSCManager(string machine,string database,uint access);
    [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern IntPtr CreateService(IntPtr manager,string name,string display,uint access,uint type,
        uint start,uint error,string image,string group,IntPtr tag,string dependencies,string account,string password);
    [DllImport("advapi32.dll")] static extern bool CloseServiceHandle(IntPtr handle);
    static void Register() {
        IntPtr manager=OpenSCManager(null,null,3);
        Require(manager!=IntPtr.Zero);
        try {
            IntPtr service=CreateService(manager,NameV1,NameV1,1,16,3,1,
                "\""+Root+"\\service.exe\"",null,IntPtr.Zero,null,@"NT SERVICE\"+NameV1,null);
            Require(service!=IntPtr.Zero);
            CloseServiceHandle(service);
        } finally { CloseServiceHandle(manager); }
    }
    static void Deploy(string action) {
        Require(Environment.Is64BitProcess && Environment.UserInteractive &&
            !Console.IsInputRedirected && !Console.IsOutputRedirected);
        foreach(string path in new[]{@"C:\",@"C:\Program Files",@"C:\Program Files\Stephanos",Inbox})
            Check(path,false,false,false);
        Require(Process.GetCurrentProcess().MainModule.FileName==Inbox+@"\service.exe");
        Require(action=="--plan" || action=="--deploy" || action=="--publish-policy");
        string plan=Approval(Inbox,action!="--plan");
        if(action=="--plan") { Console.Write(plan); return; }
        using(var id=WindowsIdentity.GetCurrent())
            Require(new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator));
        bool first=action=="--deploy";
        Require(first || action=="--publish-policy");
        Require(Utf8.GetString(ReadBounded(Inbox+@"\input\mode.txt",16))==(first?"PROVISION":"COUNTERSIGN"));
        string confirmation=Hash(Utf8.GetBytes(plan));
        Console.WriteLine(plan);
        Console.WriteLine("Confirm independently verified plan SHA256 for "+action+" by entering "+confirmation);
        Require(Console.ReadLine()==confirmation && Approval(Inbox,true)==plan);
        Require(Hash(ReadBounded(Node,134217728))==NodeHash);
        // Service SID derives from the uppercase UTF-16 service name.
        using(var sha=SHA1.Create()) {
            byte[] d=sha.ComputeHash(Encoding.Unicode.GetBytes(NameV1.ToUpperInvariant()));
            sid="S-1-5-80";
            for(int i=0;i<20;i+=4) sid+="-"+BitConverter.ToUInt32(d,i).ToString();
        }
        string read="(A;OICI;0x1200a9;;;"+sid+")";
        if(first) {
            Layout(Root,read);
            Layout(State,"(A;;0x1200ab;;;"+sid+")(A;OIIO;0x1201bf;;;"+sid+")");
            foreach(string path in new[]{@"\scripts",@"\shared",@"\shared\agents"}) Layout(Root+path,read);
            foreach(string path in Modules) CopyFixed(Inbox+"\\"+path,Root+"\\"+path);
        } else {
            Check(Root,false,false,false); Check(State,false,true,true);
            Check(State+@"\key.dpapi",true,true,true);
            Check(State+@"\public.spki",true,true,true);
            Require(!File.Exists(State+@"\first-release.claim"));
            using(var svc=new ServiceController(NameV1)) Require(svc.Status==ServiceControllerStatus.Stopped);
            foreach(string path in Modules) Require(Hash(ReadBounded(Root+"\\"+path,4194304))==
                Hash(ReadBounded(Inbox+"\\"+path,4194304)));
        }
        string next=Root+@"\pending";
        Layout(next,read);
        for(int i=0;i<(first?1:Inputs.Length);i++) CopyFixed(Inbox+@"\input\"+Inputs[i],next+"\\"+Inputs[i]);
        foreach(string file in new[]{"main.txt","expiry.txt","approval.sig"})
            CopyFixed(Inbox+@"\input\"+file,next+"\\"+file);
        Require(Approval(Root,true,next)==plan);
        if(!first) Directory.Move(Root+@"\input",Root+@"\provisioned");
        Directory.Move(next,Root+@"\input");
        Require(Approval(Root,true)==plan);
        if(first) Register();
        Console.WriteLine("Verified publication. Demand-start only. No installation of Reviewer.");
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
        CheckGitPath();
        // Deny replacement or writes through child shutdown and result publication.
        using(var git=File.Open(GitExe,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            CheckGitPath();
            RunVerifiedJob(git);
        }
    }
    static void RunVerifiedJob(FileStream git) {
        string approvedPlan=Approval(Root,true);
        Require(approvedPlan.Contains("\n"+GitBinding(git)));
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
                        Require(Approval(Root,true)==approvedPlan);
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
    public static void Main(string[] args) {
        if(args.Length!=0) { Require(args.Length==1); Deploy(args[0]); return; }
        ServiceBase.Run(new ReviewerReleaseService {ServiceName=NameV1,CanStop=false,AutoLog=false});
    }
}
