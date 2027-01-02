using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Stephanos.Starfield2Vr;

internal static class CompositionTransportFixture
{
    private static int passes;
    private static void Check(bool b,string text) { if (!b) throw new Exception(text); ++passes; Console.WriteLine("PASS " + text); }
    private sealed class Ports : IQualifiedNativePorts
    {
        internal int Calls;
        internal bool Stall;
        public Task<object> InvokeAsync(AttendedPort port,object[] args,AttendedHost.NativePress p)
        {
            ++Calls;
            if (port != AttendedPort.ReadReviewedTrial || args.Length != 0) throw new IOException("unexpected fixture port");
            return Stall ? new TaskCompletionSource<object>().Task : Task.FromResult((object)null);
        }
    }
    private static string Hash(string file)
    {
        using (var src = File.OpenRead(file))
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(src)).Replace("-","").ToLowerInvariant();
    }
    private static AttendedWorkerPins P(string dir) {
        return new AttendedWorkerPins(Hash(Path.Combine(dir,"node.exe")),
            Hash(Path.Combine(dir,"starfield2vr-attended-composition-worker.mjs")),
            Hash(Path.Combine(dir,"starfield2vr-attended-first-run.mjs")),
            Hash(Path.Combine(dir,"starfield2vr-title-exit-correlation.mjs")));
    }
    private static Dictionary<string,object> Run(string dir, AttendedWorkerPins pins, Ports ports,int ms = 3500)
    {
        return AttendedWorkerTransport.ExecuteAsync(dir,pins,ports,new AttendedHost.NativePress(2,DateTime.UtcNow),
            TimeSpan.FromMilliseconds(ms),TimeSpan.FromSeconds(3)).GetAwaiter().GetResult();
    }
    private static bool Fails<T>(Action fn) where T:Exception { try { fn(); return false; } catch (T) { return true; } }
    public static void Main(string[] args)
    {
        string dir = args[0];
        var pins = P(dir);
        var p = new Ports();
        var result = Run(dir,pins,p);
        Check(p.Calls==1 && (string)result["state"]=="HOLD" && (string)result["reason"]=="ATTENDED_TRIAL_NOT_ADMITTED",
            "actual bundled JS coordinator, exactly one port, authoritative absence does not launch");
        var x = Environment.GetEnvironmentVariable("NODE_OPTIONS");
        var evil = Path.Combine(dir,"negative-preload.cjs");
        var observed = Path.Combine(dir,"unexpected-preload.txt");
        File.WriteAllText(evil,"require('node:fs').writeFileSync(" + new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(observed) + ",'executed')\n");
        try {
            Environment.SetEnvironmentVariable("NODE_OPTIONS","--require=\"" + evil + "\"");
            p = new Ports();
            Check((string)Run(dir,pins,p)["reason"]=="ATTENDED_TRIAL_NOT_ADMITTED" && p.Calls==1 && !File.Exists(observed),
                "inherited Node module injection setting scrubbed");
        } finally { Environment.SetEnvironmentVariable("NODE_OPTIONS",x); }

        p = new Ports { Stall = true };
        Check(Fails<TimeoutException>(() => Run(dir,pins,p,800)) && p.Calls==1,
            "actual callable port timeout stays uncertain and never repeats");
        p = new Ports();
        var badPin = new AttendedWorkerPins(Hash(Path.Combine(dir,"node.exe")),new string('0',64),
            Hash(Path.Combine(dir,"starfield2vr-attended-first-run.mjs")),Hash(Path.Combine(dir,"starfield2vr-title-exit-correlation.mjs")));
        Check(Fails<InvalidDataException>(() => Run(dir,badPin,p)) && p.Calls==0,"wrong worker pin denies process start");
        string worker = Path.Combine(dir,"starfield2vr-attended-composition-worker.mjs");
        byte[] existing = File.ReadAllBytes(worker);
        // Fault injections operate only on the isolated fixture module. They cannot deploy.
        try {
            File.WriteAllText(worker,"process.stdin.once('data',()=>process.exit(2));\n");
            p = new Ports();
            Check(Fails<EndOfStreamException>(() => Run(dir,P(dir),p))&&p.Calls==0,"missing child response is uncertain EOF, not a denial");
            File.WriteAllText(worker,
                "let a=Buffer.alloc(0);process.stdin.on('data',d=>{a=Buffer.concat([a,d]); if(a.length<4||a.length<4+a.readUInt32LE()||globalThis.sent)return;globalThis.sent=true;const input=JSON.parse(a.subarray(4,4+a.readUInt32LE()));"+
                "const b=Buffer.from(JSON.stringify({type:'call',id:input.id,seq:1,port:'readReviewedTrial',args:[]}));"+
                "const h=Buffer.alloc(4);h.writeUInt32LE(b.length);process.stdout.write(Buffer.concat([h,b,h,b]));"+
                "process.stdin.on('end',()=>process.exit(2));setTimeout(()=>process.exit(2),250);});\n");
            p = new Ports();
            Check(Fails<IOException>(() => Run(dir,P(dir),p))&&p.Calls==1,"duplicate child sequence never repeats native callback");
        } finally {
            for (int i=0;;i++) {
                try { File.WriteAllBytes(worker,existing); break; }
                catch (IOException) { if (i>=50) throw; System.Threading.Thread.Sleep(20); }
            }
        }
        Console.WriteLine(passes+"/6 passed (isolated no gameplay / registry / real admission)");
    }
}
