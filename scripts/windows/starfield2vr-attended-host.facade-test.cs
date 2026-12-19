using System;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Stephanos.Starfield2Vr;

internal static class AttendedHostFacadeTests
{
    private static int count;
    private static void Test(bool ok, string title) { if (!ok) throw new Exception(title); count++; Console.WriteLine("PASS: " + title); }
    private static string Digest(byte[] value) { using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(value)).Replace("-","").ToLowerInvariant(); }
    private static AttendedHost.NativePress Press(int seconds = 0) { return new AttendedHost.NativePress(2, DateTime.UtcNow.AddSeconds(seconds)); }
    private sealed class FixtureRunner : AttendedHost.IReviewedAttendedRunner
    {
        internal int calls;
        internal Func<Task<AttendedHost.Result>> work;
        public Task<AttendedHost.Result> RunFromFourthCardAsync(AttendedHost.NativePress p)
        {
            calls++;
            if (!p.TryTake(2) || p.TryTake(2)) throw new Exception("press not single use");
            return work();
        }
    }

    public static void Main()
    {
        var m = typeof(AttendedHost).GetMethod("StartFromNativeClick", BindingFlags.Public | BindingFlags.Static | BindingFlags.DeclaredOnly,
            null, new[] {typeof(object), typeof(EventArgs)}, null);
        Test(m != null && typeof(Task).IsAssignableFrom(m.ReturnType), "launcher reflection signature");
        var blocked = ((Task<AttendedHost.Result>)m.Invoke(null, new object[] {new object(), EventArgs.Empty})).GetAwaiter().GetResult();
        Test(blocked.noEffectBeforeRunner && blocked.reason == "ATTENDED_NATIVE_PRESS_DENIED" && !blocked.launchAllowed, "public ABI denies a synthetic object");
        var candidate = new System.Windows.Forms.Button() { Name = AttendedHost.FourthButtonName };
        blocked = AttendedHost.StartFromNativeClick(candidate, EventArgs.Empty).GetAwaiter().GetResult();
        Test(blocked.noEffectBeforeRunner && blocked.reason == "ATTENDED_NATIVE_PRESS_DENIED", "tag alone is not a native press");
        candidate.Dispose();
        Test(AttendedHost.IsAcceptedInput(1,1) && AttendedHost.IsAcceptedInput(2,1), "Windows hardware-class keyboard and mouse only");
        Test(!AttendedHost.IsAcceptedInput(1,2) && !AttendedHost.IsAcceptedInput(2,4) && !AttendedHost.IsAcceptedInput(4,1) &&
            !AttendedHost.IsAcceptedInput(0,0), "ordinary injected, system, touch, unknown refused");
        Test(!Press(-16).TryTake(2) && !Press(1).TryTake(2), "stale and future press refused");
        var press = Press();
        Test(!press.TryTake(3) && press.TryTake(2) && !press.TryTake(2), "matching session one use");
        var vector = new byte[44];
        byte[] header = { 0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00 };
        header.CopyTo(vector, 0); vector[12] = 0x42;
        var bytes = Convert.ToBase64String(vector);
        var digest = Digest(vector);
        var enrollment = AttendedHost.ParsePublicPin(bytes,digest);
        Test(enrollment != null, "exact DER/hash syntax accepted in isolation");
        Test(AttendedHost.ParsePublicPin(bytes,digest.ToUpperInvariant()) == null &&
             AttendedHost.ParsePublicPin(bytes,digest.Substring(1) + "0") == null &&
             AttendedHost.ParsePublicPin(" " + bytes,digest) == null, "wrong/case/format pins refused");
        var wrongOid = (byte[])vector.Clone(); wrongOid[8]++;
        Test(AttendedHost.ParsePublicPin(Convert.ToBase64String(wrongOid),Digest(wrongOid)) == null, "wrong OID rejected even with matching digest");
        var copy = enrollment.CopySpki(); copy[12] = 9;
        Test(enrollment.CopySpki()[12] == 0x42, "enrolled key bytes are detached");
        var runner = new FixtureRunner();
        var denied = AttendedHost.StartCore(Press(), () => null, _ => runner).GetAwaiter().GetResult();
        Test(denied.noEffectBeforeRunner && runner.calls == 0, "absent issuer performs no effect");
        denied = AttendedHost.StartCore(Press(), () => enrollment, _ => null).GetAwaiter().GetResult();
        Test(denied.noEffectBeforeRunner && denied.reason == "REVIEWED_ATTENDED_HOST_NOT_COMMISSIONED", "absent runner performs no effect");
        denied = AttendedHost.StartCore(Press(), () => {throw new Exception();}, _ => runner).GetAwaiter().GetResult();
        Test(denied.noEffectBeforeRunner && runner.calls == 0, "preflight exception is no effect");
        var pending = new TaskCompletionSource<AttendedHost.Result>();
        runner.work = () => pending.Task;
        var first = AttendedHost.StartCore(Press(), () => enrollment, _ => runner);
        var second = AttendedHost.StartCore(Press(), () => enrollment, _ => runner).GetAwaiter().GetResult();
        Test(runner.calls == 1 && !second.noEffectBeforeRunner && second.reason == "ATTENDED_OPERATION_ALREADY_ACTIVE", "overlap never runs and never clears live custody");
        pending.SetResult(new AttendedHost.Result(AttendedHost.Success, null, false, "SESSION_TRACE_VERIFIED"));
        Test(first.GetAwaiter().GetResult().state == AttendedHost.Success, "only exact verified terminal typed shape projected");
        runner.work = () => Task.FromResult(new AttendedHost.Result(AttendedHost.Success, null, false, "WRONG"));
        Test(AttendedHost.StartCore(Press(), () => enrollment, _ => runner).GetAwaiter().GetResult().state != AttendedHost.Success, "invalid trace verdict not accepted");
        runner.work = () => {throw new Exception();};
        Test(!AttendedHost.StartCore(Press(), () => enrollment, _ => runner).GetAwaiter().GetResult().noEffectBeforeRunner, "post-invocation exception remains uncertain");
        runner.work = () => Task.FromResult(new AttendedHost.Result("HOLD","ATTENDED_NATIVE_PRESS_DENIED",true,null));
        Test(!AttendedHost.StartCore(Press(), () => enrollment, _ => runner).GetAwaiter().GetResult().noEffectBeforeRunner, "runner claimed refusal never clears provider custody");
        runner.work = () => null;
        Test(!AttendedHost.StartCore(Press(), () => enrollment, _ => runner).GetAwaiter().GetResult().noEffectBeforeRunner, "missing task remains uncertain");
        Console.WriteLine(count + "/20 passed; no game, issuer, registry mutation or fixture admission");
    }
}
