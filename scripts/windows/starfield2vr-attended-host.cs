using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Stephanos.Starfield2Vr
{
    // Loaded by the splash from protected, SHA-pinned bytes. No public setter,
    // executable selector, CLI, environment override or candidate-supplied key.
    public static partial class AttendedHost
    {
        private const string KeyPath = @"SOFTWARE\Stephanos\Starfield2VrAttendedHost";
        private const string Contract = "stephanos.starfield2vr.attended-host.v1";
        internal const string FourthButtonName = "Stephanos.Starfield2Vr.AttendedFourthCard";
        private static int running;
        internal const string Success = "ATTENDED_RUN_EXIT_AND_MUTAR_RESTORE_VERIFIED";

        public sealed class Result
        {
            public string state { get; private set; }
            public string reason { get; private set; }
            public bool launchAllowed { get { return false; } }
            public string telemetry { get; private set; }
            public bool noEffectBeforeRunner { get; private set; }
            internal Result(string state, string reason, bool noEffectBeforeRunner, string telemetry)
            {
                this.state = state;
                this.reason = reason;
                this.noEffectBeforeRunner = noEffectBeforeRunner;
                this.telemetry = telemetry;
            }
        }

        internal sealed class NativePress
        {
            readonly int sessionId;
            readonly DateTime observedUtc;
            int used;
            internal NativePress(int sessionId, DateTime observedUtc) { this.sessionId = sessionId; this.observedUtc = observedUtc; }
            internal int UserSessionId { get { return sessionId; } }
            internal bool TryTake(int expectedSessionId)
            {
                // Exact reviewed ticket and matching issuer challenge remain the runner's job.
                var age = DateTime.UtcNow - observedUtc;
                return expectedSessionId > 0 && expectedSessionId == sessionId &&
                    age >= TimeSpan.Zero && age <= TimeSpan.FromSeconds(15) &&
                    Interlocked.CompareExchange(ref used, 1, 0) == 0;
            }
        }

        internal sealed class IssuerEnrollment
        {
            readonly byte[] publicSpki;
            internal readonly string Sha256;
            internal IssuerEnrollment(byte[] spki, string sha256) { publicSpki = (byte[])spki.Clone(); Sha256 = sha256; }
            internal byte[] CopySpki() { return (byte[])publicSpki.Clone(); }
        }

        internal interface IReviewedAttendedRunner
        {
            // Incumbent implementation binds existing reviewed runner, real issuer,
            // retained process/estate primitives, exact slot writer and readback.
            // Returning a success here warrants the existing runner's exact terminal,
            // not merely dispatch. No ordinary caller can select this implementation.
            Task<Result> RunFromFourthCardAsync(NativePress press);
        }

        // Must be supplied statically by the independently reviewed incumbent source
        // in THIS protected assembly. Without that source the compiler elides the
        // call and this facade is unavailable, not its own approval/runner provider.
        static partial void BindIncumbentRunner(IssuerEnrollment issuer, ref IReviewedAttendedRunner runner);

        public static Task<Result> StartFromNativeClick(object sender, EventArgs args)
        {
            return StartCore(CaptureNativePress(sender, args), ReadProtectedEnrollment, ComposeIncumbent);
        }

        private static IReviewedAttendedRunner ComposeIncumbent(IssuerEnrollment enrolled)
        {
            IReviewedAttendedRunner runner = null;
            BindIncumbentRunner(enrolled, ref runner);
            return runner;
        }

        internal static Task<Result> StartCore(NativePress press, Func<IssuerEnrollment> readIssuer,
            Func<IssuerEnrollment, IReviewedAttendedRunner> bindRunner)
        {
            if (press == null) return Task.FromResult(Refuse("ATTENDED_NATIVE_PRESS_DENIED"));
            if (Interlocked.CompareExchange(ref running, 1, 0) != 0)
                return Task.FromResult(Uncertain("ATTENDED_OPERATION_ALREADY_ACTIVE"));
            return CompleteAsync(press, readIssuer, bindRunner);
        }

        private static async Task<Result> CompleteAsync(NativePress press, Func<IssuerEnrollment> readIssuer,
            Func<IssuerEnrollment, IReviewedAttendedRunner> bindRunner)
        {
            try
            {
                IssuerEnrollment enrollment;
                IReviewedAttendedRunner runner;
                try
                {
                    enrollment = readIssuer();
                    if (enrollment == null) return Refuse("ATTENDED_PROTECTED_ISSUER_NOT_ENROLLED");
                    runner = bindRunner(enrollment);
                    if (runner == null) return Refuse("REVIEWED_ATTENDED_HOST_NOT_COMMISSIONED");
                }
                catch { return Refuse("ATTENDED_PROTECTED_HOST_PREFLIGHT_UNPROVEN"); }
                try
                {
                    var pending = runner.RunFromFourthCardAsync(press);
                    if (pending == null) return Uncertain("ATTENDED_RUNNER_OUTCOME_UNPROVEN");
                    var result = await pending.ConfigureAwait(false);
                    if (result != null && result.state == Success &&
                        (result.telemetry == "SESSION_TRACE_VERIFIED" || result.telemetry == "INCOMPLETE_NOT_INFERRED"))
                        return result;
                    // The runner has been invoked. An arbitrary HOLD (even named a
                    // refusal) cannot be used to release other providers here.
                    return Uncertain("ATTENDED_RUNNER_OUTCOME_UNPROVEN");
                }
                catch { return Uncertain("ATTENDED_RUNNER_OUTCOME_UNPROVEN"); }
            }
            finally { Interlocked.Exchange(ref running, 0); }
        }

        private static Result Refuse(string reason) { return new Result("HOLD", reason, true, null); }
        private static Result Uncertain(string reason) { return new Result("HOLD", reason, false, null); }

        [StructLayout(LayoutKind.Sequential)]
        private struct InputMessageSource { internal uint DeviceType; internal uint OriginId; }
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetCurrentInputMessageSource(out InputMessageSource source);

        private static NativePress CaptureNativePress(object sender, EventArgs args)
        {
            try
            {
                var button = sender as Button;
                if (args == null || button == null || button.IsDisposed || button.Name != FourthButtonName ||
                    !Environment.UserInteractive || Thread.CurrentThread.GetApartmentState() != ApartmentState.STA ||
                    !button.IsHandleCreated || button.InvokeRequired || !button.Visible || !button.Enabled ||
                    !button.Focused) return null;
                var form = button.FindForm();
                if (form == null || !form.IsHandleCreated || !form.ContainsFocus || GetForegroundWindow() != form.Handle)
                    return null;
                InputMessageSource input;
                if (!GetCurrentInputMessageSource(out input) || !IsAcceptedInput(input.DeviceType, input.OriginId))
                    return null;
                using (var process = Process.GetCurrentProcess())
                {
                    uint pid;
                    if (GetWindowThreadProcessId(form.Handle, out pid) != GetCurrentThreadId() ||
                        pid != process.Id || process.SessionId <= 0) return null;
                    return new NativePress(process.SessionId, DateTime.UtcNow);
                }
            }
            catch { return null; }
        }

        // Win32 IMO_HARDWARE also includes some UIAccess injections. It is only
        // a coarse presence signal, never authority. Deny unclassified input.
        internal static bool IsAcceptedInput(uint deviceType, uint originId)
        { return originId == 1 && (deviceType == 1 || deviceType == 2); }

        private static bool TrustedSid(IdentityReference id)
        { return id != null && (id.Value == "S-1-5-18" || id.Value == "S-1-5-32-544"); }

        private static IssuerEnrollment ReadProtectedEnrollment()
        {
            using (var hive = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64))
            using (var key = hive.OpenSubKey(KeyPath, false))
            {
                if (key == null) return null;
                var acl = key.GetAccessControl();
                if (!TrustedSid(acl.GetOwner(typeof(SecurityIdentifier)))) return null;
                var write = RegistryRights.SetValue | RegistryRights.CreateSubKey | RegistryRights.Delete |
                            RegistryRights.ChangePermissions | RegistryRights.TakeOwnership;
                foreach (RegistryAccessRule entry in acl.GetAccessRules(true, true, typeof(SecurityIdentifier)))
                    if (entry.AccessControlType == AccessControlType.Allow &&
                        (entry.RegistryRights & write) != 0 && !TrustedSid(entry.IdentityReference)) return null;
                if ((key.GetValue("Contract", null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string) != Contract)
                    return null;
                return ParsePublicPin(
                    key.GetValue("AttendedIssuerSpkiBase64", null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string,
                    key.GetValue("AttendedIssuerSha256", null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string);
            }
        }

        internal static IssuerEnrollment ParsePublicPin(string base64, string digest)
        {
            if (base64 == null || base64.Length != 60 || digest == null || digest.Length != 64) return null;
            byte[] bytes;
            try { bytes = Convert.FromBase64String(base64); } catch (FormatException) { return null; }
            if (bytes.Length != 44 || Convert.ToBase64String(bytes) != base64) return null;
            // DER SubjectPublicKeyInfo, id-Ed25519 1.3.101.112, no parameters.
            byte[] header = { 0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00 };
            for (int i = 0; i < header.Length; i++) if (header[i] != bytes[i]) return null;
            using (var sha = SHA256.Create())
                if (BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant() != digest) return null;
            return new IssuerEnrollment(bytes, digest);
        }
    }
}
