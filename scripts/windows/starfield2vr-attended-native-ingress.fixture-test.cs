using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Stephanos.Starfield2Vr;

internal static class AttendedIngressFixture
{
    private static int passes;
    private static void Check(bool b,string text) { if (!b) throw new Exception(text); ++passes; Console.WriteLine("PASS " + text); }
    private sealed class Reader : ICanonicalLockedMutarReader
    {
        internal AttendedLockedMutarObservation Row;
        internal int Hits, Mode;
        public Task WithLockedReadAsync(string expected, Action<AttendedLockedMutarObservation> read)
        {
            Hits++;
            if (Mode==0) read(Row);
            if (Mode==2) { read(Row); try { read(Row); } catch (InvalidDataException) {} }
            if (Mode==3 && Row.ReceiptSha256 != expected) throw new InvalidDataException("canonical fixture refuses receipt");
            return Task.FromResult(0);
        }
    }
    private static string Hash(string file)
    {
        using (var src=File.OpenRead(file))
        using (var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(src)).Replace("-","").ToLowerInvariant();
    }
    private static object Call(AttendedNativeIngressPorts f,AttendedPort port,AttendedHost.NativePress press,params object[] args)
    { return f.DispatchIngressAsync(port,args,press).GetAwaiter().GetResult(); }
    private static bool Refused(Action action)
    {
        try { action(); return false; } catch (InvalidDataException) { return true; }
        catch (FileNotFoundException) { return true; } catch (InvalidOperationException) { return true; }
    }
    public static void Main(string[] args)
    {
        var root = Directory.CreateDirectory(Path.Combine(args[0],"inert-estate-"+Guid.NewGuid().ToString("N"))).FullName;
        var game = Path.Combine(root,"Starfield.exe");
        var proxy = Path.Combine(root,"dxgi.dll");
        var loader = Path.Combine(root,"openxr_loader.dll");
        File.WriteAllText(game,"fixture bytes, not a program");
        File.WriteAllText(proxy,"fixture proxy");
        File.WriteAllText(loader,"fixture loader");
        var a=new string('a',64); var b=new string('b',64); var c=new string('c',64);
        var tr=new AttendedNativeTrialIdentity(root,Guid.NewGuid().ToString("D"),Guid.NewGuid().ToString("D"),"test-host",2,
            (long)(DateTime.UtcNow-new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalMilliseconds+60000,
            new string('a',40),a,Hash(game),b,c,c,a);
        var ticket=new Dictionary<string,object>{
            {"scope",AttendedNativeTrialIdentity.Scope},{"attemptId",tr.AttemptId},{"uiChallenge",tr.Challenge},
            {"expiresAt",tr.ExpiresMs},{"hostId",tr.HostId},{"userSessionId",tr.Session},{"sourceTree",tr.SourceTree},
            {"packageSha256",tr.Package},{"gameSha256",tr.Game},{"previousReceiptSha256",tr.Previous},
            {"observerReceiptSha256",tr.ObserverReceipt},{"observerDllSha256",tr.ObserverDll},{"profileSha256",tr.Profile}
        };
        var press=new AttendedHost.NativePress(2,DateTime.UtcNow);
        var row=new AttendedLockedMutarObservation(root,"mutar-openxr",b,Hash(game),Hash(proxy),Hash(loader));
        var reader=new Reader{Row=row};
        var p=new AttendedNativeIngressPorts(tr,press,reader);
        var codec=new System.Web.Script.Serialization.JavaScriptSerializer();
        string r=codec.Serialize(Call(p,AttendedPort.ReadExactEstate,press));
        Check(reader.Hits==1 && r.Contains(Hash(proxy)) && r.Contains(Hash(loader)) && r.Contains(Hash(game)),
            "locked MutaR witness and independently read exact game and provider file bytes");
        ticket["userSessionId"]=3;
        Check(Refused(()=>Call(p,AttendedPort.TakeNativeButtonPress,press,ticket)),"wrong session denies without consuming correct press");
        ticket["userSessionId"]=2;
        ticket["gameRoot"]=root;
        Check(Refused(()=>Call(p,AttendedPort.TakeNativeButtonPress,press,ticket)),"caller game path not permitted");
        ticket.Remove("gameRoot");
        r=codec.Serialize(Call(p,AttendedPort.TakeNativeButtonPress,press,ticket));
        Check(r.Contains("NATIVE_BUTTON_FOUR") && r.Contains(tr.AttemptId) && !r.Contains("launchAllowed"),
            "exact reviewed identity receives presence only");
        Check(Refused(()=>Call(p,AttendedPort.TakeNativeButtonPress,press,ticket)),"same native press cannot repeat");
        var foreign=new AttendedHost.NativePress(2,DateTime.UtcNow);
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,foreign)),"foreign in-process press rejected");
        Check(Refused(()=>Call(p,AttendedPort.ApplyVerifiedSlot,press)),"ingress cannot apply or launch");
        reader.Row=new AttendedLockedMutarObservation(root,"mutar-openxr",a,Hash(game),Hash(proxy),Hash(loader));
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,press)),"different canonical receipt rejected");
        reader.Row=row;
        File.WriteAllText(proxy,"changed fixture proxy");
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,press)),"actual changed proxy rejected despite matching previous receipt");
        File.WriteAllText(proxy,"fixture proxy");
        File.Delete(loader);
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,press)),"missing reviewed loader is unproven rather than false or accepted");
        File.WriteAllText(loader,"fixture loader");
        reader.Mode=1;
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,press)),"missing writer callback rejected");
        reader.Mode=2;
        Check(Refused(()=>Call(p,AttendedPort.ReadExactEstate,press)),"swallowed duplicate writer callback still rejected");
        Console.WriteLine(passes+"/12 passed (inert files, no launch/registry/real admission)");
    }
}
