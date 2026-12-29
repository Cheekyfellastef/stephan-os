// #1574 / #2961. Attended Windows x64 .NET Framework 4.8 console program.
// No arguments, client requests, files, tasks, process control or raw output.
// Only the result for a non-governor can be published, never a watch identity.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO.MemoryMappedFiles;
using System.Management;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

internal static class GovernorSessionZeroWitnessV1 {
    const string Image = @"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe";
    const string Query = "SELECT Name,ProcessId,SessionId,CreationDate,ExecutablePath,CommandLine FROM Win32_Process WHERE Name='powershell.exe' AND SessionId=0";
    static readonly SecurityIdentifier Admin = new SecurityIdentifier("S-1-5-32-544");
    [DllImport("kernel32.dll")] static extern SafeProcessHandle OpenProcess(uint access,bool inherit,uint pid);
    [DllImport("kernel32.dll")] static extern uint GetProcessId(SafeProcessHandle h);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(SafeProcessHandle h,uint wait);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(SafeProcessHandle h,out long birth,out long exit,out long kernel,out long user);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern bool QueryFullProcessImageNameW(SafeProcessHandle h,uint flags,StringBuilder path,ref uint size);

    internal static bool Excluded(string command) {
        return !String.IsNullOrWhiteSpace(command) && command.Length<=32760 &&
            command.IndexOf('\0')<0 &&
            command.IndexOf("run-vr-resource-governor",StringComparison.OrdinalIgnoreCase)<0;
    }
    sealed class Row {
        internal uint Pid;
        internal long Birth;
        internal string Command;
        internal string Name { get { return String.Format(CultureInfo.InvariantCulture,
            @"Local\Stephanos.Governor.Excluded.V1.{0}.{1}",Pid,Birth); } }
    }
    static Dictionary<uint,Row> Scan() {
        var rows=new Dictionary<uint,Row>();
        var options=new EnumerationOptions { ReturnImmediately=true, Rewindable=false, Timeout=TimeSpan.FromSeconds(2) };
        using(var search=new ManagementObjectSearcher(new ManagementScope(@"\\.\root\cimv2"),new ObjectQuery(Query),options))
        using(var results=search.Get()) {
            int count=0;
            foreach(ManagementObject item in results) using(item) {
                if(++count>128) throw new InvalidOperationException();
                string command=item["CommandLine"] as string;
                if((uint)item["SessionId"]!=0 || !String.Equals(item["Name"] as string,"powershell.exe",StringComparison.OrdinalIgnoreCase)
                    || !String.Equals(item["ExecutablePath"] as string,Image,StringComparison.OrdinalIgnoreCase)
                    || !Excluded(command)) continue;
                uint pid=(uint)item["ProcessId"];
                string date=(string)item["CreationDate"];
                if(pid==0 || pid>Int32.MaxValue || date==null || date.Length!=25 || date.Contains("*")) continue;
                long birth=ManagementDateTimeConverter.ToDateTime(date).ToUniversalTime().ToFileTimeUtc();
                if(birth<=0 || birth%10!=0) continue;
                rows.Add(pid,new Row {Pid=pid,Birth=birth,Command=command});
            }
        }
        return rows;
    }
    static bool Match(SafeProcessHandle h,Row row) {
        long birth,exit,kernel,user;
        uint n=1024;
        var path=new StringBuilder(1024);
        return !h.IsInvalid && GetProcessId(h)==row.Pid && WaitForSingleObject(h,0)==258 &&
            GetProcessTimes(h,out birth,out exit,out kernel,out user) && birth>0 && birth-birth%10==row.Birth &&
            QueryFullProcessImageNameW(h,0,path,ref n) && n==path.Length &&
            String.Equals(path.ToString(),Image,StringComparison.OrdinalIgnoreCase) &&
            GetProcessId(h)==row.Pid && WaitForSingleObject(h,0)==258;
    }
    internal static MemoryMappedFile PublishChannel(string name, SecurityIdentifier reader) {
        var acl=new MemoryMappedFileSecurity();
        acl.SetOwner(Admin);
        acl.SetAccessRuleProtection(true,false);
        acl.AddAccessRule(new AccessRule<MemoryMappedFileRights>(Admin,MemoryMappedFileRights.FullControl,AccessControlType.Allow));
        acl.AddAccessRule(new AccessRule<MemoryMappedFileRights>(reader,MemoryMappedFileRights.Read|MemoryMappedFileRights.ReadPermissions,AccessControlType.Allow));
        // CreateNew rejects a pre-existing name. Never write into a client's object.
        return MemoryMappedFile.CreateNew(name,16,MemoryMappedFileAccess.ReadWrite,MemoryMappedFileOptions.None,acl,System.IO.HandleInheritability.None);
    }
    static void Sample(Dictionary<string,MemoryMappedFile> channels, SecurityIdentifier reader, Stopwatch lifetime) {
        var pins=new Dictionary<uint,SafeProcessHandle>();
        var keep=new HashSet<string>();
        try {
            foreach(var row in Scan().Values) {
                var h=OpenProcess(0x101000,false,row.Pid);
                pins.Add(row.Pid,h);
            }
            long start=Stopwatch.GetTimestamp();
            var first=Scan();
            foreach(var row in first.Values) {
                SafeProcessHandle h;
                if(!pins.TryGetValue(row.Pid,out h) || !Match(h,row)) row.Command=null;
            }
            var second=Scan();
            foreach(var row in second.Values) {
                Row prior;
                if(!first.TryGetValue(row.Pid,out prior) || prior.Command==null ||
                   prior.Birth!=row.Birth || prior.Command!=row.Command || !Match(pins[row.Pid],row)) continue;
                if(lifetime.ElapsedMilliseconds>=120000 || Stopwatch.GetTimestamp()-start>2*Stopwatch.Frequency) break;
                string name=row.Name;
                MemoryMappedFile map;
                if(!channels.TryGetValue(name,out map)) {
                    map=PublishChannel(name,reader);
                    channels.Add(name,map);
                }
                using(var view=map.CreateViewAccessor(0,16,MemoryMappedFileAccess.Write)) {
                    if(!Match(pins[row.Pid],row) || lifetime.ElapsedMilliseconds>=120000) continue;
                    view.Write(0,start);
                    Thread.MemoryBarrier();
                    view.Write(8,~start);
                }
                keep.Add(name);
            }
        } finally {
            foreach(var pin in pins.Values) pin.Dispose();
            foreach(string name in new List<string>(channels.Keys)) if(!keep.Contains(name)) {
                channels[name].Dispose();
                channels.Remove(name);
            }
        }
    }
    static int Main(string[] args) {
        var maps=new Dictionary<string,MemoryMappedFile>();
        try {
            using(var id=WindowsIdentity.GetCurrent()) {
                if(args.Length!=0 || !Environment.UserInteractive || !Environment.Is64BitProcess ||
                   id.ImpersonationLevel!=TokenImpersonationLevel.None || id.User==null ||
                   !id.User.Value.StartsWith("S-1-5-21-",StringComparison.Ordinal) ||
                   !new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator)) return 2;
                var lifetime=Stopwatch.StartNew();
                while(lifetime.ElapsedMilliseconds<120000) {
                    Sample(maps,id.User,lifetime);
                    Thread.Sleep(250);
                }
            }
            return 0;
        } catch { return 3; }
        finally { foreach(var map in maps.Values) map.Dispose(); }
    }
}
