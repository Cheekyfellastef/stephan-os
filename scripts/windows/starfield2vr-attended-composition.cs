using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Stephanos.Starfield2Vr
{
    public static partial class AttendedHost
    {
        // Implemented only by the incumbent protected release, bound to the
        // supplied enrollment and authenticated native issuer/primitives.
        static partial void BindQualifiedNativePorts(IssuerEnrollment issuer, ref IQualifiedNativePorts ports,
            ref AttendedWorkerPins pins);

        static partial void BindIncumbentRunner(IssuerEnrollment issuer, ref IReviewedAttendedRunner runner)
        {
            IQualifiedNativePorts ports = null;
            AttendedWorkerPins pins = null;
            BindQualifiedNativePorts(issuer, ref ports, ref pins);
            if (ports == null || pins == null) return;
            string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                "Stephanos", "Starfield2VrAttendedHost", "worker");
            runner = new ProtectedRunner(directory, pins, ports);
        }

        private sealed class ProtectedRunner : IReviewedAttendedRunner
        {
            private readonly string directory;
            private readonly AttendedWorkerPins pins;
            private readonly IQualifiedNativePorts ports;
            internal ProtectedRunner(string directory, AttendedWorkerPins pins, IQualifiedNativePorts ports)
            { this.directory = directory; this.pins = pins; this.ports = ports; }
            public async Task<Result> RunFromFourthCardAsync(NativePress press)
            {
                var result = await AttendedWorkerTransport.ExecuteAsync(directory, pins, ports, press,
                    TimeSpan.FromSeconds(10), TimeSpan.FromHours(8)).ConfigureAwait(false);
                return new Result((string)result["state"], null, false,
                    result.ContainsKey("telemetry") ? result["telemetry"] as string : null);
            }
        }
    }

    internal enum AttendedPort
    {
        ReadReviewedTrial, TakeNativeButtonPress, ConsumeReviewedTrial, ReadExactEstate,
        ApplyVerifiedSlot, LaunchForOperator, ReadPostExitRestoreAuthority, RestoreVerifiedSlot,
        ReadRestoredSlot, NextTraceChunk
    }

    internal interface IQualifiedNativePorts
    {
        // The protected provider validates each typed argument, authenticates the
        // issuer, obtains press.TryTake for the exact reviewed session, and holds
        // native transaction/launcher ownership across EOF. No generic action.
        Task<object> InvokeAsync(AttendedPort port, object[] args, AttendedHost.NativePress press);
    }

    internal sealed class AttendedWorkerPins
    {
        private readonly string[] hashes;
        internal AttendedWorkerPins(string exe, string worker, string coordinator, string correlate)
        {
            hashes = new[] { exe, worker, coordinator, correlate };
            foreach (var hash in hashes) {
                if (hash == null || hash.Length != 64) throw new InvalidDataException("attended-worker-pin");
                foreach (var c in hash) if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')))
                    throw new InvalidDataException("attended-worker-pin");
            }
        }
        internal string At(int i) { return hashes[i]; }
    }

    internal static class AttendedWorkerTransport
    {
        private const int MaxFrame = 131072, MaxCalls = 1024;
        private static readonly string[] Files = { "node.exe", "starfield2vr-attended-composition-worker.mjs",
            "starfield2vr-attended-first-run.mjs", "starfield2vr-title-exit-correlation.mjs" };
        private static readonly string[] Names = { "readReviewedTrial", "takeNativeButtonPress", "consumeReviewedTrial",
            "readExactEstate", "applyVerifiedSlot", "launchForOperator", "readPostExitRestoreAuthority",
            "restoreVerifiedSlot", "readRestoredSlot", "nextTraceChunk" };
        private static readonly int[] ArgCounts = {0,1,2,0,3,3,3,3,2,1};
        private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);

        internal static async Task<Dictionary<string,object>> ExecuteAsync(string directory, AttendedWorkerPins pins,
            IQualifiedNativePorts ports, AttendedHost.NativePress press, TimeSpan timeout, TimeSpan operatorTimeout)
        {
            if (pins == null || ports == null || press == null || timeout <= TimeSpan.Zero || operatorTimeout <= TimeSpan.Zero)
                throw new InvalidDataException("attended-worker-prerequisite");
            var readers = new List<FileStream>();
            Process child = null;
            try {
                directory = Path.GetFullPath(directory);
                for (var part = new DirectoryInfo(directory); part != null; part = part.Parent)
                    if ((part.Attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != FileAttributes.Directory)
                        throw new InvalidDataException("attended-worker-directory");
                for (int i = 0; i < Files.Length; i++) {
                    string path = Path.Combine(directory, Files[i]);
                    if ((File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                        throw new InvalidDataException("attended-worker-file");
                    var held = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                    readers.Add(held); // Keep pinned bytes immutable while the child can read them.
                    if (held.Length <= 0 || held.Length > (i == 0 ? 157286400 : 1048576))
                        throw new InvalidDataException("attended-worker-file-size");
                    using (var sha = SHA256.Create())
                        if (BitConverter.ToString(sha.ComputeHash(held)).Replace("-", "").ToLowerInvariant() != pins.At(i))
                            throw new InvalidDataException("attended-worker-pin-mismatch");
                }
                var settings = new ProcessStartInfo(Path.Combine(directory, Files[0])) {
                    Arguments = Files[1], WorkingDirectory = directory, UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
                };
                // No path, NODE_OPTIONS, NODE_PATH, debugger or inherited loader overrides.
                settings.EnvironmentVariables.Clear();
                var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
                if (String.IsNullOrEmpty(windows)) throw new InvalidDataException("attended-worker-os-dir");
                settings.EnvironmentVariables["SystemRoot"] = windows;
                settings.EnvironmentVariables["WINDIR"] = windows;
                child = Process.Start(settings);
                if (child == null) throw new IOException("attended-worker-start");
                var input = child.StandardInput.BaseStream;
                var output = child.StandardOutput.BaseStream;
                var errorDrain = DrainError(child.StandardError.BaseStream);
                var serializer = new JavaScriptSerializer { MaxJsonLength = MaxFrame, RecursionLimit = 24 };
                string id = Guid.NewGuid().ToString("N"); // correlation only
                await Within(Send(serializer,input,new {type="start", version=1, id=id}),timeout).ConfigureAwait(false);
                var calls = new int[Names.Length];
                for (int seq = 0; seq <= MaxCalls; seq++) {
                    var f = await Within(Read(serializer,output),timeout).ConfigureAwait(false);
                    if (GetString(f,"id") != id) throw new IOException("attended-worker-identity");
                    string type = GetString(f,"type");
                    if (type == "done") {
                        if (!Exact(f,"type","id","seq","result") || !IntEq(f,"seq",seq))
                            throw new IOException("attended-worker-terminal");
                        var terminal = f["result"] as Dictionary<string,object>;
                        if (terminal == null || !terminal.ContainsKey("state") ||
                            !(terminal["state"] is string) || !SafeTerminal(terminal))
                            throw new IOException("attended-worker-terminal-shape");
                        input.Close();
                        byte[] extra = new byte[1];
                        if (await Within(output.ReadAsync(extra,0,1),timeout).ConfigureAwait(false) != 0)
                            throw new IOException("attended-worker-extra-terminal");
                        await Within(Task.Run(() => child.WaitForExit()),timeout).ConfigureAwait(false);
                        if (child.ExitCode != 0 || !await Within(errorDrain,timeout).ConfigureAwait(false))
                            throw new IOException("attended-worker-nonterminal-exit");
                        return terminal;
                    }
                    if (seq >= MaxCalls || type != "call" || !Exact(f,"type","id","seq","port","args") ||
                        !IntEq(f,"seq",seq+1)) throw new IOException("attended-worker-sequence");
                    int pi = Array.IndexOf(Names, GetString(f,"port"));
                    var args = f["args"] as IList;
                    if (pi < 0 || args == null || args.Count != ArgCounts[pi] ||
                        ++calls[pi] > (pi == (int)AttendedPort.NextTraceChunk ? 512 : pi == (int)AttendedPort.ReadExactEstate ? 2 : 1))
                        throw new IOException("attended-worker-port-shape");
                    var port = (AttendedPort)pi;
                    var values = new object[args.Count];
                    args.CopyTo(values,0);
                    var value = await Within(ports.InvokeAsync(port,values,press),
                        port == AttendedPort.LaunchForOperator ? operatorTimeout : timeout).ConfigureAwait(false);
                    await Within(Send(serializer,input,new {type="answer", id=id, seq=seq+1, value=value}),timeout)
                        .ConfigureAwait(false);
                }
                throw new IOException("attended-worker-limit");
            } finally {
                if (child != null) {
                    try { child.StandardInput.Close(); } catch {}
                    try { child.StandardOutput.Close(); } catch {}
                    try { child.StandardError.Close(); } catch {}
                    if (!child.HasExited) {
                        // Let EOF settle the fixed worker naturally. Never terminate
                        // the user/game, or release byte custody while modules load.
                        var owned = child;
                        var pinsHeld = readers;
                        readers = new List<FileStream>();
                        child = null;
                        var observe = Task.Run(() => {
                            try { owned.WaitForExit(); }
                            finally { owned.Dispose(); foreach (var read in pinsHeld) read.Dispose(); }
                        });
                        GC.KeepAlive(observe);
                    }
                    if (child != null) child.Dispose();
                }
                foreach (var read in readers) read.Dispose();
            }
        }

        private static bool SafeTerminal(Dictionary<string,object> terminal)
        {
            string state = GetString(terminal,"state");
            if (state == "HOLD") return Exact(terminal,"state","reason") && !String.IsNullOrEmpty(GetString(terminal,"reason"));
            return state == AttendedHost.Success && terminal.ContainsKey("launchAllowed") &&
                terminal["launchAllowed"] is bool && !(bool)terminal["launchAllowed"] &&
                (GetString(terminal,"telemetry") == "SESSION_TRACE_VERIFIED" ||
                 GetString(terminal,"telemetry") == "INCOMPLETE_NOT_INFERRED");
        }

        private static bool Exact(Dictionary<string,object> d, params string[] names)
        {
            if (d == null || d.Count != names.Length) return false;
            foreach (var k in names) if (!d.ContainsKey(k)) return false;
            return true;
        }
        private static string GetString(Dictionary<string,object> d,string k) { object x; return d != null && d.TryGetValue(k,out x) ? x as string : null; }
        private static bool IntEq(Dictionary<string,object> d,string k,int want) { object x; return d.TryGetValue(k,out x) && x is int && (int)x==want; }

        private static async Task<bool> DrainError(Stream stream)
        {
            var b = new byte[4096];
            bool silent = true;
            try { while (await stream.ReadAsync(b,0,b.Length).ConfigureAwait(false) > 0) silent = false; }
            catch { return false; }
            return silent;
        }
        private static async Task<T> Within<T>(Task<T> pending, TimeSpan limit)
        {
            if (pending == null) throw new IOException("attended-worker-missing-task");
            using (var cancel = new System.Threading.CancellationTokenSource()) {
                if (await Task.WhenAny(pending,Task.Delay(limit,cancel.Token)).ConfigureAwait(false) != pending)
                    throw new TimeoutException("attended-worker-outcome-unproven");
                cancel.Cancel();
            }
            return await pending.ConfigureAwait(false);
        }
        private static async Task Within(Task pending, TimeSpan limit)
        {
            using (var cancel = new System.Threading.CancellationTokenSource()) {
                if (await Task.WhenAny(pending,Task.Delay(limit,cancel.Token)).ConfigureAwait(false) != pending)
                    throw new TimeoutException("attended-worker-outcome-unproven");
                cancel.Cancel();
            }
            await pending.ConfigureAwait(false);
        }
        private static async Task<byte[]> Bytes(Stream stream,int count)
        {
            var buffer = new byte[count];
            for (int offset = 0; offset < count;) {
                int got = await stream.ReadAsync(buffer,offset,count-offset).ConfigureAwait(false);
                if (got <= 0) throw new EndOfStreamException("attended-worker-outcome-unproven");
                offset += got;
            }
            return buffer;
        }
        private static async Task<Dictionary<string,object>> Read(JavaScriptSerializer codec,Stream stream)
        {
            int size = BitConverter.ToInt32(await Bytes(stream,4).ConfigureAwait(false),0);
            if (size < 2 || size > MaxFrame) throw new IOException("attended-worker-frame-size");
            return codec.DeserializeObject(Utf8.GetString(await Bytes(stream,size).ConfigureAwait(false))) as Dictionary<string,object>;
        }
        private static async Task Send(JavaScriptSerializer codec,Stream stream,object frame)
        {
            byte[] body = Utf8.GetBytes(codec.Serialize(frame));
            if (body.Length < 2 || body.Length > MaxFrame) throw new IOException("attended-worker-frame-size");
            byte[] header = BitConverter.GetBytes(body.Length);
            await stream.WriteAsync(header,0,header.Length).ConfigureAwait(false);
            await stream.WriteAsync(body,0,body.Length).ConfigureAwait(false);
            await stream.FlushAsync().ConfigureAwait(false);
        }
    }
}
