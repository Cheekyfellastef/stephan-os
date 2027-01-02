using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;

namespace Stephanos.Starfield2Vr
{
    // These immutable identity values come from one already authenticated
    // reviewed issuer trial and protected host enrollment, never worker JSON.
    internal sealed class AttendedNativeTrialIdentity
    {
        internal const string Scope = "starfield2vr-attended-playtest-v1";
        internal readonly string AttemptId, Challenge, HostId, SourceTree, Package, Game, Previous,
            ObserverReceipt, ObserverDll, Profile, GameRoot;
        private readonly string reviewReceipt;
        private readonly Dictionary<string,string> reviewedRoute;
        internal readonly int Session;
        internal readonly long ExpiresMs;
        internal AttendedNativeTrialIdentity(string exactGameRoot, string attemptId, string challenge,
            string hostId, int session, long expiresMs, string sourceTree, string package, string game,
            string previous, string observerReceipt, string observerDll, string profile,
            string reviewReceiptSha256, Dictionary<string,string> authenticatedRoute)
        {
            if (!CanonV4(attemptId) || !CanonV4(challenge) || attemptId == challenge ||
                String.IsNullOrWhiteSpace(hostId) || hostId.Length > 128 || session <= 0 || expiresMs <= 0 ||
                !Hex(sourceTree,40) || !Hex(package,64) || !Hex(game,64) || !Hex(previous,64) ||
                !Hex(observerReceipt,64) || !Hex(observerDll,64) || !Hex(profile,64) ||
                String.IsNullOrWhiteSpace(exactGameRoot) || !Path.IsPathRooted(exactGameRoot))
                throw new InvalidDataException("attended-native-trial-binding");
            string normalized = Path.GetFullPath(exactGameRoot);
            if (normalized.StartsWith(@"\\",StringComparison.Ordinal) ||
                !String.Equals(normalized,exactGameRoot,StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("attended-native-game-root-not-canonical");
            if (!Hex(reviewReceiptSha256,64) || authenticatedRoute == null)
                throw new InvalidDataException("attended-native-review-binding");
            reviewReceipt = reviewReceiptSha256;
            reviewedRoute = new Dictionary<string,string>(authenticatedRoute, StringComparer.Ordinal);
            string[] keys = { "transport", "openxrRuntime", "transportSessionId", "manifestSha256",
                "librarySha256", "proxySha256", "controller", "stereoMode", "inputMode",
                "profileSha256", "packageSha256", "gameSha256" };
            foreach (string key in keys)
                if (!reviewedRoute.ContainsKey(key) || String.IsNullOrEmpty(reviewedRoute[key]))
                    throw new InvalidDataException("attended-native-route-key");
            string transport = reviewedRoute["transport"], runtime = reviewedRoute["openxrRuntime"];
            if (reviewedRoute.Count != keys.Length || reviewedRoute["profileSha256"] != profile ||
                reviewedRoute["packageSha256"] != package || reviewedRoute["gameSha256"] != game ||
                !Hex(reviewedRoute["manifestSha256"],64) || !Hex(reviewedRoute["librarySha256"],64) ||
                !Hex(reviewedRoute["proxySha256"],64) || reviewedRoute["controller"] != "physical-xbox" ||
                reviewedRoute["inputMode"] != "gamepad" || reviewedRoute["stereoMode"] != "full-stereo" ||
                !System.Text.RegularExpressions.Regex.IsMatch(reviewedRoute["transportSessionId"],@"\A[A-Za-z0-9_.:-]{1,128}\z") ||
                !((transport == "virtual-desktop" && (runtime == "vdxr" || runtime == "steamvr")) ||
                  (transport == "meta-air-link" && runtime == "meta")))
                throw new InvalidDataException("attended-native-route-binding");
            GameRoot=normalized; AttemptId=attemptId; Challenge=challenge; HostId=hostId; Session=session;
            ExpiresMs=expiresMs; SourceTree=sourceTree; Package=package; Game=game; Previous=previous;
            ObserverReceipt=observerReceipt; ObserverDll=observerDll; Profile=profile;
        }
        private static bool CanonV4(string s)
        {
            Guid id;
            return s != null && s.Length == 36 && Guid.TryParseExact(s,"D",out id) && id.ToString("D") == s &&
                s[14]=='4' && (s[19]=='8'||s[19]=='9'||s[19]=='a'||s[19]=='b');
        }
        internal static bool Hex(string v,int length)
        {
            if (v == null || v.Length != length) return false;
            foreach (var c in v) if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
            return true;
        }
        internal bool Current()
        {
            long now = (long)(DateTime.UtcNow-new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalMilliseconds;
            return ExpiresMs > now && ExpiresMs - now <= 120000;
        }
        private static bool EqualsValue(Dictionary<string,object> d,string k,object expected)
        {
            object actual;
            if (!d.TryGetValue(k,out actual)) return false;
            if (expected is long) return (actual is int && (int)actual == (long)expected) ||
                (actual is long && (long)actual == (long)expected);
            return Object.Equals(expected,actual);
        }
        internal bool MatchesTicket(object untrustedProjection)
        {
            var d = untrustedProjection as Dictionary<string,object>;
            object route;
            if (d == null || d.Count != 15 || !EqualsValue(d,"reviewReceiptSha256",reviewReceipt) ||
                !d.TryGetValue("xrRoute",out route)) return false;
            var r = route as Dictionary<string,object>;
            if (r == null || r.Count != reviewedRoute.Count) return false;
            foreach (var entry in reviewedRoute)
                if (!EqualsValue(r,entry.Key,entry.Value)) return false;
            return EqualsValue(d,"scope",Scope) &&
                EqualsValue(d,"attemptId",AttemptId) && EqualsValue(d,"uiChallenge",Challenge) &&
                EqualsValue(d,"hostId",HostId) && EqualsValue(d,"userSessionId",Session) &&
                EqualsValue(d,"expiresAt",ExpiresMs) && EqualsValue(d,"sourceTree",SourceTree) &&
                EqualsValue(d,"packageSha256",Package) && EqualsValue(d,"gameSha256",Game) &&
                EqualsValue(d,"previousReceiptSha256",Previous) && EqualsValue(d,"observerReceiptSha256",ObserverReceipt) &&
                EqualsValue(d,"observerDllSha256",ObserverDll) && EqualsValue(d,"profileSha256",Profile);
        }
    }

    // Supplied only by the existing canonical writer's locked MutaR read-back.
    // An attached callback is NOT a lock and does not produce this receipt.
    internal sealed class AttendedLockedMutarObservation
    {
        internal readonly string GameRoot, Provider, ReceiptSha256, GameSha256, ProxySha256, LoaderSha256;
        internal AttendedLockedMutarObservation(string root,string provider,string receipt,
            string game,string proxy,string loader)
        { GameRoot=root;Provider=provider;ReceiptSha256=receipt;GameSha256=game;ProxySha256=proxy;LoaderSha256=loader; }
    }
    internal interface ICanonicalLockedMutarReader
    {
        // Owner implementation must call exactly once while it owns the
        // canonical writer lock, with the real existing readAttendedMutarSlot
        // proof for expectedReceiptSha256. Returnless/asynchronous callback is
        // rejected. The writer must independently recheck under its APPLY lock.
        Task WithLockedReadAsync(string expectedReceiptSha256, Action<AttendedLockedMutarObservation> attestedReader);
    }

    internal sealed class AttendedNativeIngressPorts
    {
        private readonly AttendedNativeTrialIdentity trial;
        private readonly AttendedHost.NativePress press;
        private readonly ICanonicalLockedMutarReader reader;
        internal AttendedNativeIngressPorts(AttendedNativeTrialIdentity verifiedTrial,
            AttendedHost.NativePress nativePress, ICanonicalLockedMutarReader verifiedLockedReader)
        {
            if (verifiedTrial==null || nativePress==null || verifiedLockedReader==null)
                throw new InvalidDataException("attended-native-ingress-unconfigured");
            trial=verifiedTrial; press=nativePress; reader=verifiedLockedReader;
        }
        internal async Task<object> DispatchIngressAsync(AttendedPort port, object[] args, AttendedHost.NativePress source)
        {
            if (args==null || !ReferenceEquals(press,source) || !trial.Current())
                throw new InvalidDataException("attended-native-ingress-wrong-session");
            if (port==AttendedPort.TakeNativeButtonPress && args.Length==1) {
                if (!trial.MatchesTicket(args[0]) || !press.TryTake(trial.Session))
                    throw new InvalidDataException("attended-native-press-refused");
                // Nothing is signed, armed, persisted, or permitted at this
                // seam. The issuer must independently consume the exact trial.
                return new { attemptId=trial.AttemptId,hostId=trial.HostId,userSessionId=trial.Session,
                    uiChallenge=trial.Challenge,origin="NATIVE_BUTTON_FOUR",foreground=true,localInteractive=true };
            }
            if (port!=AttendedPort.ReadExactEstate || args.Length!=0)
                throw new InvalidDataException("attended-native-ingress-port-refused");
            object result = null;
            int calls = 0;
            bool open = true;
            var gate = new object();
            try
            {
                await reader.WithLockedReadAsync(trial.Previous, observed => {
                    lock (gate) {
                        if (!open || ++calls != 1 || !trial.Current() || observed==null ||
                            !String.Equals(trial.GameRoot,observed.GameRoot,StringComparison.OrdinalIgnoreCase) ||
                            observed.Provider!="mutar-openxr" || observed.ReceiptSha256!=trial.Previous ||
                            observed.GameSha256!=trial.Game || !AttendedNativeTrialIdentity.Hex(observed.ProxySha256,64) ||
                            !AttendedNativeTrialIdentity.Hex(observed.LoaderSha256,64))
                            throw new InvalidDataException("attended-native-estate-writer-observation-unproven");
                        // Read held exact expo, proxy and loader bytes independently
                        // while canonical read lock is owned. Both receipts must agree.
                        using (var estate = new AttendedProviderEstate(trial.GameRoot,trial.Game)) {
                            if (!estate.MatchesOriginal(observed.ProxySha256,observed.LoaderSha256))
                                throw new InvalidDataException("attended-native-estate-disk-mismatch");
                            result = new { hostId=trial.HostId,userSessionId=trial.Session,sourceTree=trial.SourceTree,
                                packageSha256=trial.Package,gameSha256=estate.GameSha256,
                                previousReceiptSha256=trial.Previous,observerReceiptSha256=trial.ObserverReceipt,
                                observerDllSha256=trial.ObserverDll,profileSha256=trial.Profile,provider=observed.Provider,
                                files=new[] {new {role="injection-proxy",sha256=estate.ProxySha256},
                                             new {role="openxr-loader",sha256=estate.LoaderSha256}} };
                        }
                    }
                }).ConfigureAwait(false);
            } finally { lock (gate) { open=false; } }
            if (calls != 1 || result == null || !trial.Current())
                throw new InvalidDataException("attended-native-estate-canonical-read-missing");
            return result;
        }
    }
}
