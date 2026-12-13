// Immutable installation/source binding shared by the fixed observer and its
// normal-token private client. This is not maintenance qualification.
namespace Stephanos.Sovereign.OwnerObservation {
  using System;
  using System.Collections.Generic;
  using System.IO;
  using System.Reflection;
  using System.Runtime.InteropServices;
  using System.Security.AccessControl;
  using System.Security.Principal;
  using System.Text;
  using System.Text.RegularExpressions;
  using System.Web.Script.Serialization;
  using Microsoft.Win32.SafeHandles;

  public sealed class ObserverSourceMemberV1 {
    public string Path="",GitBlobSha="",Sha256="";
  }
  public sealed class ObserverManifestV1 {
    public string SchemaVersion="",SourceHead="",SourceTree="",OperatorSid="";
    public ObserverSourceMemberV1[] Files;
  }
  public sealed class ObserverInstallationV1 {
    public string SchemaVersion="",SourceHead="",SourceTree="",OperatorSid="",HelperSha256="",LauncherSha256="",ManifestSha256="";
  }
  internal static class OwnerObservationAclPolicyV1 {
    const string Installer="S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";
    static void Require(bool value,string code){NativeOwnerObservationV1.Require(value,code);}
    static bool Trusted(SecurityIdentifier sid,bool os) {
      return sid!=null && (sid.Value=="S-1-5-18" || sid.Value=="S-1-5-32-544" || (os && sid.Value==Installer));
    }
    internal static void Verify(RawSecurityDescriptor descriptor,string role) {
      Require(role=="package" || role=="os-ancestor" || role=="os-tool","OWNER_OBSERVATION_ACL_ROLE_UNPROVEN");
      bool os=role!="package",ancestor=role=="os-ancestor";
      Require(descriptor!=null && descriptor.BinaryLength<=65536 && Trusted(descriptor.Owner,os),"OWNER_OBSERVATION_ACL_OWNER_UNPROVEN");
      Require((descriptor.ControlFlags&ControlFlags.DiscretionaryAclPresent)!=0 && descriptor.DiscretionaryAcl!=null,"OWNER_OBSERVATION_ACL_NULL_OR_MISSING_DACL");
      Require(os || (descriptor.ControlFlags&ControlFlags.DiscretionaryAclProtected)!=0,"OWNER_OBSERVATION_ACL_PROTECTION_REQUIRED");
      int mutation=ancestor?0x500d0150:0x500d0156;
      foreach(GenericAce raw in descriptor.DiscretionaryAcl) {
        var ace=raw as CommonAce;
        Require(ace!=null && !ace.IsCallback && ((int)ace.AceFlags&~0x1f)==0 &&
          (ace.AceQualifier==AceQualifier.AccessAllowed || ace.AceQualifier==AceQualifier.AccessDenied) && ace.SecurityIdentifier!=null,"OWNER_OBSERVATION_ACL_UNSUPPORTED_ACE");
        if(ace.AceQualifier==AceQualifier.AccessDenied)continue;
        if(os && (ace.AceFlags&AceFlags.InheritOnly)!=0)continue;
        Require((ace.AccessMask&mutation)==0 || Trusted(ace.SecurityIdentifier,os),"OWNER_OBSERVATION_ACL_WRITER_UNPROVEN");
      }
    }
    internal static void VerifyFileSystem(FileSystemSecurity security,string role) {
      Require(security!=null,"OWNER_OBSERVATION_ACL_DESCRIPTOR_UNPROVEN");
      Verify(new RawSecurityDescriptor(security.GetSecurityDescriptorBinaryForm(),0),role);
    }
  }
  internal sealed class ObserverContextV1 : IDisposable {
    internal const string ProtectedRoot=@"C:\Program Files\Stephanos\SovereignOwnerObserverV1";
    internal readonly List<IDisposable> Pins=new List<IDisposable>();
    internal ObserverManifestV1 Manifest;
    internal string Helper,HelperHash,Launcher,LauncherHash,Boot,CurrentHead,CurrentTree,SourceProofDigest;
    bool sourceBound,disposed;
    internal string PipeName {get{return "Stephanos.SovereignOwnerObserverV1."+Manifest.SourceHead;}}
    internal const string CaretakerRelative="scripts/windows/run-sovereign-commander-hidden.ps1";
    internal static readonly string[] RequiredSourcePaths={
      "scripts/windows/SovereignOwnerObservationNativeV1.cs",
      "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
      "scripts/windows/SovereignOwnerObservationPipeV1.cs",
      "scripts/windows/SovereignOwnerObservationNativeSupportV1.h",
      "scripts/windows/SovereignOwnerObservationLauncherV1.cpp",
      "scripts/windows/SovereignOwnerObservationInstallerV1.cpp",
      "scripts/windows/build-sovereign-owner-observer-native-v1.ps1",
      "scripts/windows/run-sovereign-commander-hidden.ps1",
      "scripts/windows/run-vr-resource-governor.ps1",
      "scripts/windows/stephanos-core-process-observation.ps1",
      "scripts/windows/sovereign-owner-observation-client-v1.ps1",
      "scripts/windows/invoke-openclaw-github-operator-bridge.ps1",
      "scripts/openclaw-github-operator.mjs",
      "shared/agents/sovereignSignedExecutorObservationV1.mjs",
      "shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs",
      "scripts/sovereign-fixed-runtime-installer-candidate-v1.mjs",
      "scripts/build-sovereign-owner-observer-artifacts-v1.mjs"
    };
    [StructLayout(LayoutKind.Sequential)] struct FileInfo {
      internal uint Attributes;internal System.Runtime.InteropServices.ComTypes.FILETIME Created,Accessed,Written;
      internal uint Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;
    }
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetFileInformationByHandle(SafeFileHandle file,out FileInfo info);
    static void Require(bool value,string code) {NativeOwnerObservationV1.Require(value,code);}
    static bool Hex(string value,int count) {return Regex.IsMatch(value??"","\\A[a-f0-9]{"+count+"}\\z",RegexOptions.CultureInvariant);}
    static void CheckAcl(string path,bool directory,bool ancestor=false,bool osEstate=false) {
      FileSystemSecurity acl=directory?(FileSystemSecurity)Directory.GetAccessControl(path):File.GetAccessControl(path);
      OwnerObservationAclPolicyV1.VerifyFileSystem(acl,ancestor?"os-ancestor":(osEstate?"os-tool":"package"));
    }
    internal void Parents(string path) {
      var paths=new Stack<string>();
      for(string parent=System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(path));!String.IsNullOrEmpty(parent);parent=System.IO.Path.GetDirectoryName(parent))paths.Push(parent);
      while(paths.Count>0) {
        string parent=paths.Pop();var handle=CreateFileW(parent,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
        Pins.Add(handle);FileInfo info;
        Require(!handle.IsInvalid && GetFileInformationByHandle(handle,out info) &&
          (info.Attributes&0x400)==0 && (info.Attributes&0x10)!=0,"OWNER_OBSERVATION_PARENT_PIN_UNPROVEN");
      }
    }
    internal byte[] Read(string path,int maximum) {
      Parents(path);var handle=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
      Require(!handle.IsInvalid,"OWNER_OBSERVATION_FILE_PIN_UNPROVEN");FileInfo info;
      if(!GetFileInformationByHandle(handle,out info) || (info.Attributes&0x410)!=0 || info.Links!=1 ||
        info.SizeHigh!=0 || info.SizeLow<2 || info.SizeLow>maximum) {handle.Dispose();throw new ObservationDeniedV1("OWNER_OBSERVATION_FILE_SHAPE_UNPROVEN");}
      var stream=new FileStream(handle,FileAccess.Read);Pins.Add(stream);byte[] bytes=new byte[(int)info.SizeLow];int offset=0;
      while(offset<bytes.Length) {int count=stream.Read(bytes,offset,bytes.Length-offset);Require(count>0,"OWNER_OBSERVATION_FILE_CHANGED");offset+=count;}
      Require(stream.ReadByte()==-1 && stream.Length==bytes.Length,"OWNER_OBSERVATION_FILE_CHANGED");return bytes;
    }
    internal void PinMachineTaskModule() {
      const string module=@"C:\Windows\System32\taskschd.dll";
      Parents(module);CheckAcl(@"C:\",true,true);CheckAcl(@"C:\Windows",true,false,true);CheckAcl(@"C:\Windows\System32",true,false,true);CheckAcl(module,false,false,true);
      var file=CreateFileW(module,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);FileInfo info;
      if(file.IsInvalid || !GetFileInformationByHandle(file,out info) || (info.Attributes&0x410)!=0 || info.Links<1 || info.SizeHigh!=0 || info.SizeLow<2 || info.SizeLow>8388608) {
        file.Dispose();throw new ObservationDeniedV1("OWNER_OBSERVATION_MACHINE_TASK_MODULE_UNPROVEN");
      }Pins.Add(file);
    }
    static byte[] EmbeddedManifest() {
      using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Stephanos.OwnerObservation.ManifestV1")) {
        Require(stream!=null && stream.Length>=2 && stream.Length<=32768,"OWNER_OBSERVATION_EMBEDDED_MANIFEST_UNPROVEN");
        byte[] data=new byte[(int)stream.Length];int offset=0;
        while(offset<data.Length){int count=stream.Read(data,offset,data.Length-offset);Require(count>0,"OWNER_OBSERVATION_EMBEDDED_MANIFEST_UNPROVEN");offset+=count;}return data;
      }
    }
    internal static ObserverContextV1 Open() {
      var context=new ObserverContextV1();
      try {
        Require(IntPtr.Size==8 && Environment.Is64BitProcess,"OWNER_OBSERVATION_X64_REQUIRED");
        byte[] manifestBytes=EmbeddedManifest();var json=new JavaScriptSerializer {MaxJsonLength=32768,RecursionLimit=8};
        var manifest=json.Deserialize<ObserverManifestV1>(new UTF8Encoding(false,true).GetString(manifestBytes));
        Require(manifest!=null && manifest.SchemaVersion=="stephanos.owner-observer-manifest.v1" && Hex(manifest.SourceHead,40) && Hex(manifest.SourceTree,40) &&
          Regex.IsMatch(manifest.OperatorSid??"","\\AS-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+\\z") && manifest.Files!=null && manifest.Files.Length==RequiredSourcePaths.Length,
          "OWNER_OBSERVATION_MANIFEST_UNPROVEN");
        using(var identity=WindowsIdentity.GetCurrent())Require(identity.User!=null && identity.User.Value==manifest.OperatorSid &&
          identity.ImpersonationLevel==TokenImpersonationLevel.None,"OWNER_OBSERVATION_OPERATOR_UNPROVEN");
        context.Manifest=manifest;string version=System.IO.Path.Combine(ProtectedRoot,manifest.SourceHead);
        context.Helper=System.IO.Path.Combine(version,"observer.exe");
        context.Launcher=System.IO.Path.Combine(version,"observer-launcher.exe");
        Require(String.Equals(Assembly.GetExecutingAssembly().Location,context.Helper,StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_PROTECTED_ENTRY_REQUIRED");
        CheckAcl(@"C:\",true,true);CheckAcl(@"C:\Program Files",true,true);
        CheckAcl(System.IO.Path.GetDirectoryName(ProtectedRoot),true);CheckAcl(ProtectedRoot,true);CheckAcl(version,true);
        foreach(string path in Directory.GetFileSystemEntries(version))Require(
          String.Equals(path,context.Helper,StringComparison.OrdinalIgnoreCase) ||
          String.Equals(path,context.Launcher,StringComparison.OrdinalIgnoreCase) ||
          String.Equals(path,System.IO.Path.Combine(version,"installation.json"),StringComparison.OrdinalIgnoreCase),"OWNER_OBSERVATION_INSTALL_EXTRA_MEMBER");
        string receiptPath=System.IO.Path.Combine(version,"installation.json");CheckAcl(context.Helper,false);CheckAcl(context.Launcher,false);CheckAcl(receiptPath,false);
        context.HelperHash=NativeOwnerObservationV1.Hash(context.Read(context.Helper,2097152));
        context.LauncherHash=NativeOwnerObservationV1.Hash(context.Read(context.Launcher,2097152));
        var installation=json.Deserialize<ObserverInstallationV1>(new UTF8Encoding(false,true).GetString(context.Read(receiptPath,8192)));
        Require(installation!=null && installation.SchemaVersion=="stephanos.owner-observer-installation.v1" && installation.SourceHead==manifest.SourceHead &&
          installation.SourceTree==manifest.SourceTree && installation.OperatorSid==manifest.OperatorSid && installation.HelperSha256==context.HelperHash &&
          installation.LauncherSha256==context.LauncherHash &&
          installation.ManifestSha256==NativeOwnerObservationV1.Hash(manifestBytes),"OWNER_OBSERVATION_INSTALLATION_UNPROVEN");
        var seen=new HashSet<string>(StringComparer.Ordinal);
        foreach(var member in manifest.Files) {
          Require(member!=null && Array.IndexOf(RequiredSourcePaths,member.Path)>=0 && seen.Add(member.Path) && Hex(member.GitBlobSha,40) && Hex(member.Sha256,64),"OWNER_OBSERVATION_CLOSURE_UNPROVEN");
          byte[] bytes=context.Read(System.IO.Path.Combine(NativeOwnerObservationV1.SourceRoot,member.Path.Replace('/','\\')),262144);
          Require(NativeOwnerObservationV1.Hash(bytes)==member.Sha256,"OWNER_OBSERVATION_SOURCE_CHANGED");
        }
        foreach(string relative in new[]{@".git\HEAD",@".git\refs\heads\main",@".git\refs\remotes\origin\main"}) {
          string text=new UTF8Encoding(false,true).GetString(context.Read(System.IO.Path.Combine(NativeOwnerObservationV1.SourceRoot,relative),4096)).Trim();
          if(relative==@".git\HEAD")Require(text=="ref: refs/heads/main","OWNER_OBSERVATION_SOURCE_REF_CHANGED");
          else if(relative==@".git\refs\heads\main") {Require(Hex(text,40),"OWNER_OBSERVATION_SOURCE_REF_CHANGED");context.CurrentHead=text;}
          else Require(text==context.CurrentHead,"OWNER_OBSERVATION_SOURCE_REF_CHANGED");
        }
        context.Boot=NativeOwnerObservationV1.Boot();return context;
      } catch {context.Dispose();throw;}
    }
    internal void BindSource(string raw) {
      RevalidateUnbound();
      var proof=ObserverGitSourceProofV1.Verify(raw,CurrentHead,Manifest.Files);
      Require(proof.Head==CurrentHead && Hex(proof.Tree,40) && Hex(proof.Digest,64) &&
        (CurrentHead!=Manifest.SourceHead || proof.Tree==Manifest.SourceTree),"OWNER_OBSERVATION_CURRENT_SOURCE_PROOF_UNPROVEN");
      CurrentTree=proof.Tree;SourceProofDigest=proof.Digest;sourceBound=true;Revalidate();
    }
    internal void RevalidateUnbound() {Require(!disposed,"OWNER_OBSERVATION_SOURCE_PINS_CLOSED");Require(Boot==NativeOwnerObservationV1.Boot(),"OWNER_OBSERVATION_BOOT_CHANGED");}
    internal void Revalidate() {Require(sourceBound,"OWNER_OBSERVATION_CURRENT_SOURCE_PROOF_REQUIRED");RevalidateUnbound();}
    internal static void VerifyTaskSecurity(string descriptor,string sid) {
      Require(descriptor!=null && descriptor.Length<=4096,"OWNER_OBSERVATION_FIXED_TASK_SECURITY_BOUND");
      var actual=new RawSecurityDescriptor(descriptor);
      var expected=new RawSecurityDescriptor("O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;GRGX;;;"+sid+")");
      Require(actual.Owner!=null && actual.Group!=null && actual.Owner.Equals(expected.Owner) && actual.Group.Equals(expected.Group) &&
        (actual.ControlFlags&ControlFlags.DiscretionaryAclProtected)!=0 && actual.DiscretionaryAcl!=null && actual.DiscretionaryAcl.Count==3,"OWNER_OBSERVATION_FIXED_TASK_SECURITY_UNPROVEN");
      var grants=new Dictionary<string,int>(StringComparer.Ordinal);
      foreach(CommonAce ace in expected.DiscretionaryAcl)grants.Add(ace.SecurityIdentifier.Value,ace.AccessMask);
      foreach(GenericAce raw in actual.DiscretionaryAcl) {
        var ace=raw as CommonAce;int mask;
        Require(ace!=null && !ace.IsCallback && ace.AceFlags==AceFlags.None && ace.AceQualifier==AceQualifier.AccessAllowed &&
          grants.TryGetValue(ace.SecurityIdentifier.Value,out mask) && mask==ace.AccessMask,"OWNER_OBSERVATION_FIXED_TASK_RIGHTS_UNPROVEN");
        grants.Remove(ace.SecurityIdentifier.Value);
      }Require(grants.Count==0,"OWNER_OBSERVATION_FIXED_TASK_SECURITY_UNPROVEN");
    }
    internal void VerifyFixedTask() {
      try {using(var machine=OwnerMachineTaskServiceV1.Open(this)) {
        object scheduler=machine.Service;machine.Call(scheduler,"Connect",Type.Missing,Type.Missing,Type.Missing,Type.Missing);
        object folder=machine.Call(scheduler,"GetFolder","\\"),task=machine.Call(folder,"GetTask","Stephanos Sovereign Owner Observer V1"),definition=machine.Property(task,"Definition");
        object actions=machine.Property(definition,"Actions"),action=machine.Property(actions,"Item",1),principal=machine.Property(definition,"Principal"),settings=machine.Property(definition,"Settings");
        Require(Convert.ToInt32(machine.Property(actions,"Count"))==1 && Convert.ToInt32(machine.Property(action,"Type"))==0 &&
          String.Equals((string)machine.Property(action,"Path"),Launcher,StringComparison.OrdinalIgnoreCase) && (string)machine.Property(action,"Arguments")=="" &&
          String.Equals((string)machine.Property(action,"WorkingDirectory"),Path.GetDirectoryName(Helper),StringComparison.OrdinalIgnoreCase) &&
          Convert.ToInt32(machine.Property(machine.Property(definition,"Triggers"),"Count"))==0 && (string)machine.Property(principal,"UserId")==Manifest.OperatorSid &&
          Convert.ToInt32(machine.Property(principal,"LogonType"))==3 && Convert.ToInt32(machine.Property(principal,"RunLevel"))==1 &&
          Convert.ToInt32(machine.Property(settings,"MultipleInstances"))==2 && (string)machine.Property(settings,"ExecutionTimeLimit")=="PT35S" &&
          Convert.ToBoolean(machine.Property(settings,"AllowDemandStart")) && Convert.ToBoolean(machine.Property(settings,"Enabled")),"OWNER_OBSERVATION_FIXED_TASK_DEFINITION_UNPROVEN");
        VerifyTaskSecurity((string)machine.Call(task,"GetSecurityDescriptor",7),Manifest.OperatorSid);
      }}catch(ObservationDeniedV1){throw;}catch{throw new ObservationDeniedV1("OWNER_OBSERVATION_FIXED_TASK_UNPROVEN");}
    }
    public void Dispose() {if(disposed)return;disposed=true;sourceBound=false;for(int index=Pins.Count-1;index>=0;index--)Pins[index].Dispose();Pins.Clear();}
  }
}

// Platform adapter for the existing fixed-runtime raw Git membership proof.
// Objects from the normal companion are untrusted; the verifier authenticates
// every byte against the pinned canonical head and the immutable source closure.
namespace Stephanos.Sovereign.OwnerObservation {
  using System;
  using System.Collections.Generic;
  using System.Diagnostics;
  using System.Globalization;
  using System.IO;
  using System.Runtime.InteropServices;
  using System.Security.AccessControl;
  using System.Security.Principal;
  using System.Text;
  using System.Text.RegularExpressions;
  using System.Threading.Tasks;
  using Microsoft.Win32.SafeHandles;

  internal sealed class ObserverGitProofV1 {internal string Head,Tree,Digest,Closure;}
  internal static class ObserverGitSourceProofV1 {
    internal const int MaximumWire=3145728;
    sealed class Leaf {internal string Mode,Sha;}
    static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
    static IntPtr normalGitJob=IntPtr.Zero;
    static bool Hex(string value,int length) {return value!=null && Regex.IsMatch(value,"\\A[a-f0-9]{"+length+"}\\z");}
    static void Require(bool value,string code) {if(!value)throw new ObservationDeniedV1(code);}
    static string Hash(string kind,byte[] bytes) {
      byte[] header=Encoding.ASCII.GetBytes(kind+" "+bytes.Length.ToString(CultureInfo.InvariantCulture)+"\0");
      using(var hash=System.Security.Cryptography.SHA1.Create()) {
        hash.TransformBlock(header,0,header.Length,header,0);hash.TransformFinalBlock(bytes,0,bytes.Length);
        return BitConverter.ToString(hash.Hash).Replace("-","").ToLowerInvariant();
      }
    }
    static byte[] ProofBytes(string value,int maximum) {
      Require(value!=null && value.Length<=4*((maximum+2)/3) && Regex.IsMatch(value,
        @"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$"),"RUNTIME_SOURCE_PROOF_BASE64");
      byte[] bytes=Convert.FromBase64String(value);
      Require(bytes.Length<=maximum && Convert.ToBase64String(bytes)==value,"RUNTIME_SOURCE_PROOF_BASE64");return bytes;
    }
    static int Compare(byte[] a,byte[] b) {
      for(int i=0;i<Math.Min(a.Length,b.Length);i++)if(a[i]!=b[i])return a[i]<b[i]?-1:1;return a.Length.CompareTo(b.Length);
    }
    static Dictionary<string,Leaf> Tree(byte[] bytes,ref int entries) {
      var rows=new Dictionary<string,Leaf>(StringComparer.Ordinal);var folded=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      byte[] previous=null;int offset=0;
      while(offset<bytes.Length) {
        Require(++entries<=32768,"RUNTIME_SOURCE_PROOF_TREE_BOUND");
        int space=Array.IndexOf(bytes,(byte)32,offset),end=space<0?-1:Array.IndexOf(bytes,(byte)0,space+1);
        Require(space>=offset+1 && end>space+1 && end<=bytes.Length-21,"RUNTIME_SOURCE_PROOF_TREE_SHAPE");
        string mode=Utf8.GetString(bytes,offset,space-offset),name=Utf8.GetString(bytes,space+1,end-space-1);
        Require(mode=="40000" || mode=="100644" || mode=="100755","RUNTIME_SOURCE_PROOF_TREE_MODE");
        Require(end-space-1<=255 && name!="." && name!=".." && !Regex.IsMatch(name,@"[\\/:<>""|?*\x00-\x1f\x7f]")
          && !name.EndsWith(".",StringComparison.Ordinal) && !name.EndsWith(" ",StringComparison.Ordinal),"RUNTIME_SOURCE_PROOF_TREE_PATH");
        Require(folded.Add(name),"RUNTIME_SOURCE_PROOF_TREE_ALIAS");
        byte[] key=Utf8.GetBytes(name+(mode=="40000"?"/":""));
        Require(previous==null || Compare(previous,key)<0,"RUNTIME_SOURCE_PROOF_TREE_ORDER");previous=key;
        byte[] id=new byte[20];Buffer.BlockCopy(bytes,end+1,id,0,20);
        rows.Add(name,new Leaf {Mode=mode,Sha=BitConverter.ToString(id).Replace("-","").ToLowerInvariant()});offset=end+21;
      }
      return rows;
    }
    static string Closure(ObserverSourceMemberV1[] members) {
      Require(members!=null && members.Length>0 && members.Length<=64,"RUNTIME_SOURCE_PROOF_CLOSURE");
      var rows=(ObserverSourceMemberV1[])members.Clone();
      Array.Sort(rows,delegate(ObserverSourceMemberV1 a,ObserverSourceMemberV1 b){return StringComparer.Ordinal.Compare(a==null?null:a.Path,b==null?null:b.Path);});
      var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);var text=new StringBuilder("stephanos.fixed-runtime-git-closure.v1\0");
      foreach(var row in rows) {
        Require(row!=null && row.Path!=null && Regex.IsMatch(row.Path,@"^[A-Za-z0-9._/-]{1,240}$") && !row.Path.Contains("..")
          && !row.Path.Contains("//") && !row.Path.StartsWith("/",StringComparison.Ordinal) && !row.Path.EndsWith("/",StringComparison.Ordinal)
          && seen.Add(row.Path) && Hex(row.GitBlobSha,40),"RUNTIME_SOURCE_PROOF_LEGACY_MANIFEST");
        text.Append(row.Path).Append('\0').Append("100644").Append('\0').Append(row.GitBlobSha).Append('\n');
      }
      return NativeOwnerObservationV1.Hash(Utf8.GetBytes(text.ToString()));
    }
    internal static ObserverGitProofV1 Verify(string raw,string expectedCurrentHead,ObserverSourceMemberV1[] members) {
      Require(raw!=null && raw.Length<=MaximumWire,"RUNTIME_SOURCE_PROOF_WIRE_BOUND");
      foreach(char value in raw)Require(value>=32 && value<=126,"RUNTIME_SOURCE_PROOF_WIRE_BOUND");
      string[] fields=raw.Split(' ');
      Require(fields.Length>=4 && fields.Length<=131 && fields[0]=="STEPHANOS_FIXED_RUNTIME_SOURCE_V1"
        && Hex(fields[1],40) && fields[1]==expectedCurrentHead,"RUNTIME_SOURCE_PROOF_WIRE_SHAPE");
      byte[] commit=ProofBytes(fields[2],65536);
      Require(Hash("commit",commit)==fields[1],"RUNTIME_SOURCE_PROOF_COMMIT_HASH");
      string commitText=Utf8.GetString(commit);int separator=commitText.IndexOf("\n\n",StringComparison.Ordinal);
      Require(separator>=0 && Regex.IsMatch(commitText,@"\Atree [a-f0-9]{40}\n"),"RUNTIME_SOURCE_PROOF_COMMIT_TREE");
      int treeHeaders=0;foreach(string line in commitText.Substring(0,separator).Split('\n'))if(line.StartsWith("tree ",StringComparison.Ordinal))treeHeaders++;
      Require(treeHeaders==1,"RUNTIME_SOURCE_PROOF_COMMIT_TREE");
      string root=commitText.Substring(5,40),previous="";int total=0,entries=0;
      var trees=new Dictionary<string,Dictionary<string,Leaf>>(StringComparer.Ordinal);
      for(int i=3;i<fields.Length;i++) {
        string field=fields[i];Require(field.IndexOf(':')==40,"RUNTIME_SOURCE_PROOF_TREE_SHAPE");
        string id=field.Substring(0,40);byte[] bytes=ProofBytes(field.Substring(41),2097152);total+=bytes.Length;
        Require(total<=2097152,"RUNTIME_SOURCE_PROOF_TREE_BOUND");
        Require(Hex(id,40) && StringComparer.Ordinal.Compare(id,previous)>0 && Hash("tree",bytes)==id,"RUNTIME_SOURCE_PROOF_TREE_HASH");
        previous=id;trees.Add(id,Tree(bytes,ref entries));
      }
      string closure=Closure(members);var used=new HashSet<string>(StringComparer.Ordinal);
      foreach(var row in members) {
        string id=root;string[] parts=row.Path.Split('/');Leaf leaf=null;
        for(int i=0;i<parts.Length;i++) {
          Dictionary<string,Leaf> tree;
          Require(trees.TryGetValue(id,out tree) && tree.TryGetValue(parts[i],out leaf),"RUNTIME_SOURCE_PROOF_MEMBERSHIP");used.Add(id);
          if(i<parts.Length-1){Require(leaf.Mode=="40000","RUNTIME_SOURCE_PROOF_MEMBERSHIP");id=leaf.Sha;}
          else Require(leaf.Mode=="100644" && leaf.Sha==row.GitBlobSha,"RUNTIME_SOURCE_PROOF_MEMBER_CHANGED");
        }
      }
      Require(used.Count==trees.Count,"RUNTIME_SOURCE_PROOF_TREE_UNUSED");
      return new ObserverGitProofV1 {Head=fields[1],Tree=root,Digest=NativeOwnerObservationV1.Hash(Encoding.ASCII.GetBytes(raw)),Closure=closure};
    }

    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObjectW(IntPtr security,string name);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr info,uint size);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,IntPtr info,uint size,out uint returned);
    [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    static void EnterNormalJob() {
      if(normalGitJob!=IntPtr.Zero)return;
      IntPtr job=CreateJobObjectW(IntPtr.Zero,null);Require(job!=IntPtr.Zero,"OWNER_OBSERVATION_GIT_JOB_UNPROVEN");
      // SELF joins before any Git child. This handle intentionally lives until
      // the bounded companion exits; closing it earlier would terminate SELF.
      normalGitJob=job;IntPtr limits=Marshal.AllocHGlobal(144);
      try {
        for(int offset=0;offset<144;offset+=8)Marshal.WriteInt64(limits,offset,0);
        Marshal.WriteInt32(limits,16,0x2008);Marshal.WriteInt32(limits,40,4);
        using(var self=Process.GetCurrentProcess())Require(SetInformationJobObject(job,9,limits,144)
          && AssignProcessToJobObject(job,self.Handle),"OWNER_OBSERVATION_GIT_JOB_UNPROVEN");
      }finally{Marshal.FreeHGlobal(limits);}
    }
    static void SelfOnly() {
      IntPtr info=Marshal.AllocHGlobal(48);
      try {
        for(int attempt=0;attempt<20;attempt++) {
          uint size;Require(QueryInformationJobObject(normalGitJob,1,info,48,out size) && size==48,"OWNER_OBSERVATION_GIT_CUSTODY_UNPROVEN");
          if(Marshal.ReadInt32(info,40)==1)return;System.Threading.Thread.Sleep(50);
        }
        throw new ObservationDeniedV1("OWNER_OBSERVATION_GIT_DESCENDANTS_UNPROVEN");
      }finally{Marshal.FreeHGlobal(info);}
    }
    static byte[] Bounded(Stream stream,int maximum) {
      using(var output=new MemoryStream()) {
        byte[] buffer=new byte[8192];int count;
        while((count=stream.Read(buffer,0,buffer.Length))>0){Require(output.Length+count<=maximum,"OWNER_OBSERVATION_GIT_OUTPUT_BOUND");output.Write(buffer,0,count);}
        return output.ToArray();
      }
    }
    static void ToolAcl(string path,bool directory,bool ancestor) {
      FileSystemSecurity acl=directory?(FileSystemSecurity)Directory.GetAccessControl(path):File.GetAccessControl(path);
      OwnerObservationAclPolicyV1.VerifyFileSystem(acl,ancestor?"os-ancestor":"os-tool");
    }
    static byte[] ReadGit(string kind,string id,int maximum) {
      Require((kind=="commit" || kind=="tree") && Hex(id,40),"OWNER_OBSERVATION_GIT_REQUEST_REFUSED");
      const string executable=@"C:\Program Files\Git\cmd\git.exe";
      var pins=new List<IDisposable>();
      try {
        var parents=new Stack<string>();
        for(string value=Path.GetDirectoryName(executable);!String.IsNullOrEmpty(value);value=Path.GetDirectoryName(value))parents.Push(value);
        while(parents.Count>0) {
          string directory=parents.Pop();Require((File.GetAttributes(directory)&FileAttributes.ReparsePoint)==0,"OWNER_OBSERVATION_GIT_TOOL_REPARSE");
          var pin=CreateFileW(directory,0x80000000,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);pins.Add(pin);
          Require(!pin.IsInvalid,"OWNER_OBSERVATION_GIT_TOOL_PIN_UNPROVEN");
          ToolAcl(directory,true,directory==@"C:\" || String.Equals(directory,@"C:\Program Files",StringComparison.OrdinalIgnoreCase));
        }
        Require((File.GetAttributes(executable)&FileAttributes.ReparsePoint)==0,"OWNER_OBSERVATION_GIT_TOOL_REPARSE");
        pins.Add(new FileStream(executable,FileMode.Open,FileAccess.Read,FileShare.Read));
        ToolAcl(executable,false,false);
        var start=new ProcessStartInfo(executable,"--no-optional-locks --no-replace-objects --git-dir=\""
          +NativeOwnerObservationV1.SourceRoot+@"\.git"+"\" -c credential.helper= -c core.hooksPath=NUL -c core.fsmonitor=false cat-file "+kind+" "+id);
        start.UseShellExecute=false;start.CreateNoWindow=true;start.WorkingDirectory=Path.GetDirectoryName(executable);
        start.RedirectStandardInput=true;start.RedirectStandardOutput=true;start.RedirectStandardError=true;start.EnvironmentVariables.Clear();
        foreach(var pair in new[]{new[]{"SystemRoot",@"C:\Windows"},new[]{"windir",@"C:\Windows"},new[]{"PATH",@"C:\Windows\System32"},
          new[]{"TEMP",@"C:\Users\Stephan Callear\AppData\Local\Temp"},new[]{"TMP",@"C:\Users\Stephan Callear\AppData\Local\Temp"},
          new[]{"GIT_CONFIG_NOSYSTEM","1"},new[]{"GIT_CONFIG_GLOBAL","NUL"},new[]{"GIT_TERMINAL_PROMPT","0"},new[]{"GIT_NO_LAZY_FETCH","1"},
          new[]{"GIT_OPTIONAL_LOCKS","0"},new[]{"GIT_NO_REPLACE_OBJECTS","1"}})start.EnvironmentVariables[pair[0]]=pair[1];
        EnterNormalJob();
        using(var child=Process.Start(start)) {
          try {
            child.StandardInput.Close();var stdout=Task.Run(()=>Bounded(child.StandardOutput.BaseStream,maximum));
            var stderr=Task.Run(()=>Bounded(child.StandardError.BaseStream,4096));
            Require(child.WaitForExit(5000) && stdout.Wait(1000) && stderr.Wait(1000) && child.ExitCode==0
              && stderr.Result.Length==0,"OWNER_OBSERVATION_GIT_READ_UNPROVEN");SelfOnly();return stdout.Result;
          }catch{try{if(!child.HasExited){child.Kill();child.WaitForExit(2000);}}catch{}throw;}
        }
      }finally{for(int index=pins.Count-1;index>=0;index--)pins[index].Dispose();}
    }
    internal static string CollectCurrent(string expectedCurrentHead,ObserverSourceMemberV1[] members) {
      using(var identity=WindowsIdentity.GetCurrent())using(var self=Process.GetCurrentProcess()) {
        Require(identity.User!=null && identity.ImpersonationLevel==TokenImpersonationLevel.None
          && NativeOwnerObservationV1.LimitedOperator(self.Handle,identity.User.Value,true),"OWNER_OBSERVATION_GIT_LIMITED_TOKEN_REQUIRED");
      }
      Require(Hex(expectedCurrentHead,40),"OWNER_OBSERVATION_GIT_HEAD_UNPROVEN");Closure(members);
      foreach(var member in members)Require(Array.IndexOf(ObserverContextV1.RequiredSourcePaths,member.Path)>=0,"OWNER_OBSERVATION_GIT_PATH_REFUSED");
      byte[] commit=ReadGit("commit",expectedCurrentHead,65536);
      Require(Hash("commit",commit)==expectedCurrentHead,"RUNTIME_SOURCE_PROOF_COMMIT_HASH");
      string text=Utf8.GetString(commit);Require(Regex.IsMatch(text,@"\Atree [a-f0-9]{40}\n"),"RUNTIME_SOURCE_PROOF_COMMIT_TREE");
      string root=text.Substring(5,40);int entries=0,total=0;
      var bytes=new SortedDictionary<string,byte[]>(StringComparer.Ordinal);var trees=new Dictionary<string,Dictionary<string,Leaf>>(StringComparer.Ordinal);
      foreach(var member in members) {
        string id=root;string[] parts=member.Path.Split('/');
        for(int index=0;index<parts.Length;index++) {
          Dictionary<string,Leaf> tree;
          if(!trees.TryGetValue(id,out tree)) {
            Require(trees.Count<128,"RUNTIME_SOURCE_PROOF_TREE_BOUND");byte[] value=ReadGit("tree",id,2097152);total+=value.Length;
            Require(total<=2097152 && Hash("tree",value)==id,"RUNTIME_SOURCE_PROOF_TREE_HASH");
            bytes.Add(id,value);tree=Tree(value,ref entries);trees.Add(id,tree);
          }
          Leaf leaf;Require(tree.TryGetValue(parts[index],out leaf),"RUNTIME_SOURCE_PROOF_MEMBERSHIP");
          if(index<parts.Length-1){Require(leaf.Mode=="40000","RUNTIME_SOURCE_PROOF_MEMBERSHIP");id=leaf.Sha;}
        }
      }
      var wire=new StringBuilder("STEPHANOS_FIXED_RUNTIME_SOURCE_V1 "+expectedCurrentHead+" "+Convert.ToBase64String(commit));
      foreach(var item in bytes)wire.Append(' ').Append(item.Key).Append(':').Append(Convert.ToBase64String(item.Value));
      string result=wire.ToString();Verify(result,expectedCurrentHead,members);return result;
    }
  }
}
