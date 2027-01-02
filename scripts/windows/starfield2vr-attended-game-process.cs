using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Stephanos.StarfieldTitleOnly;

namespace Stephanos.Starfield2Vr {
    // Native launch effect for the reviewed attended host. This is not a CLI,
    // issuer, or replacement for its atomic admission and slot transaction.
    internal sealed class AttendedGameProcess : IDisposable {
        const string LayerName = "XR_APILAYER_STEPHANOS_telemetry_v1";
        readonly ProcessExitWitness witness;
        readonly FileStream gameImage;
        readonly FileStream layerDll;
        readonly FileStream layerManifest;
        readonly string tracePath;
        readonly Guid attempt;
        readonly Guid token;
        readonly Guid transaction;

        private AttendedGameProcess(ProcessExitWitness witness, FileStream image, FileStream dll,
             FileStream manifest, string tracePath, Guid attempt, Guid transaction, Guid token) {
            this.witness = witness;
            gameImage = image; layerDll = dll; layerManifest = manifest;
            this.tracePath = tracePath; this.attempt = attempt; this.transaction = transaction; this.token = token;
        }

        internal sealed class Exited {
            public Guid AttemptId { get; internal set; }
            public Guid TransactionId { get; internal set; }
            public Guid LaunchToken { get; internal set; }
            public int Pid { get; internal set; }
            public string BornFiletime100ns { get; internal set; }
            public string ExitFiletime100ns { get; internal set; }
            public uint ExitCode { get; internal set; }
            public string ExeSha256 { get; internal set; }
        }

        // These values come from the immutable reviewed/consumed admission,
        // committed slot and separately verified existing observer receipt.
        // They are never command-line fields or values from a saved profile.
        internal static AttendedGameProcess StartCommitted(
            string gameExe, string gameSha, string layerDirectory, string observerManifestSha,
            string observerDll, string observerDllSha, string tracePath, Guid attempt,
            Guid transaction, Guid token, int expectedUserSession) {
            if (!Environment.UserInteractive || expectedUserSession <= 0 ||
                Process.GetCurrentProcess().SessionId != expectedUserSession)
                throw new InvalidOperationException("attended-process-not-in-admitted-user-session");
            if (attempt == Guid.Empty || transaction == Guid.Empty || token == Guid.Empty ||
                attempt == transaction || attempt == token || transaction == token)
                throw new InvalidOperationException("attended-process-admission-binding-invalid");
            string exactExe = CheckedPath(gameExe, "Starfield.exe");
            string exactDll = CheckedPath(observerDll, "stephanos-openxr-telemetry-layer.dll");
            string exactManifest = CheckedPath(Path.Combine(layerDirectory, "stephanos-openxr-telemetry-layer.json"),
                "stephanos-openxr-telemetry-layer.json");
            if (!String.Equals(Path.GetDirectoryName(Path.GetDirectoryName(exactManifest)),
                               Path.GetDirectoryName(Path.GetDirectoryName(exactDll)), StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("attended-process-observer-placement-invalid");
            string exactTrace = Path.GetFullPath(tracePath);
            string attemptDirectory = Path.GetDirectoryName(exactTrace);
            if (!String.Equals(Path.GetFileName(exactTrace),"observer.jsonl",StringComparison.Ordinal) ||
                !String.Equals(Path.GetFileName(attemptDirectory),"attended-" + token.ToString("D"),StringComparison.Ordinal) ||
                File.Exists(exactTrace) || Directory.Exists(exactTrace))
                throw new InvalidOperationException("attended-process-trace-not-new");
            CheckDirectories(attemptDirectory);

            FileStream image = null, dll = null, manifest = null;
            try {
                image = Pin(exactExe,gameSha);
                dll = Pin(exactDll,observerDllSha);
                manifest = Pin(exactManifest,observerManifestSha);
                var start = new ProcessStartInfo(exactExe) {
                    UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exactExe)
                };
                // Existing OpenXR observer configuration, for this child only.
                // No save selection, Steam account/cloud setting or CLI argument.
                start.EnvironmentVariables["DISABLE_XR_APILAYER_VIRTUALDESKTOP_OCULUS_COMPATIBILITY"] = "1";
                start.EnvironmentVariables["XR_API_LAYER_PATH"] = Path.GetDirectoryName(exactManifest);
                start.EnvironmentVariables["XR_ENABLE_API_LAYERS"] = LayerName;
                start.EnvironmentVariables["STEPHANOS_VR_TELEMETRY_TRACE_PATH"] = exactTrace;
                start.EnvironmentVariables["STEPHANOS_VR_TELEMETRY_TARGET_EXE"] = "Starfield.exe";
                start.EnvironmentVariables["STEPHANOS_VR_TELEMETRY_LAUNCH_SESSION_ID"] = token.ToString("D");
                start.EnvironmentVariables["STEPHANOS_VR_TELEMETRY_GAME_ID"] = "starfield";
                var w = StartAndRetain(start,gameSha,token);
                return new AttendedGameProcess(w,image,dll,manifest,exactTrace,attempt,transaction,token);
            } catch {
                if (manifest != null) manifest.Dispose();
                if (dll != null) dll.Dispose();
                if (image != null) image.Dispose();
                throw;
            }
        }

        internal static ProcessExitWitness StartAndRetain(ProcessStartInfo start,string sha,Guid token) {
            if (start == null || start.UseShellExecute) throw new InvalidOperationException("attended-direct-start-required");
            // Keep the original handle. If PID/image binding fails after Start,
            // the caller keeps the slot held; never stop, retry or look up a
            // process by name as a substitute.
            using (var started = Process.Start(start)) {
                if (started == null) throw new InvalidOperationException("attended-start-not-observed");
                return new ProcessExitWitness(started,start.FileName,sha,token);
            }
        }

        internal async Task<Exited> WaitForExactExitAsync() {
            while (true) {
                var exit = witness.Read(token,witness.ProcessId,witness.BornFiletime);
                if (exit != null) return new Exited {
                    AttemptId = attempt, TransactionId = transaction, LaunchToken = token,
                    Pid = witness.ProcessId,
                    BornFiletime100ns = witness.BornFiletime.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    ExitFiletime100ns = exit.ExitFiletime.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    ExitCode = exit.ExitCode, ExeSha256 = witness.ExecutableFileSha256
                };
                await Task.Delay(250).ConfigureAwait(false);
            }
        }

        // Handle exit does NOT prove XR release; the caller must independently
        // correlate this exact trace before restoring. No completion receipt here.
        internal string TracePath { get { return tracePath; } }

        static string CheckedPath(string file,string name) {
            string full = Path.GetFullPath(file);
            if (!String.Equals(Path.GetFileName(full),name,StringComparison.OrdinalIgnoreCase) ||
                (File.GetAttributes(full) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0)
                throw new InvalidOperationException("attended-process-file-shape-invalid");
            CheckDirectories(Path.GetDirectoryName(full));
            return full;
        }

        static void CheckDirectories(string directory) {
            for (var current = new DirectoryInfo(directory); current != null; current = current.Parent)
                if ((current.Attributes & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != FileAttributes.Directory)
                    throw new InvalidOperationException("attended-process-directory-shape-invalid");
        }

        static FileStream Pin(string path,string expected) {
            if (expected == null || !System.Text.RegularExpressions.Regex.IsMatch(expected,"\\A[0-9a-f]{64}\\z"))
                throw new InvalidOperationException("attended-process-digest-invalid");
            var source = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);
            try {
                using (var sha = SHA256.Create()) {
                    var actual = BitConverter.ToString(sha.ComputeHash(source)).Replace("-","").ToLowerInvariant();
                    if (!String.Equals(actual,expected,StringComparison.Ordinal))
                        throw new InvalidOperationException("attended-process-digest-mismatch");
                }
                source.Position = 0;
                return source;
            } catch { source.Dispose(); throw; }
        }

        public void Dispose() {
            witness.Dispose(); layerManifest.Dispose(); layerDll.Dispose(); gameImage.Dispose();
        }
    }
}
