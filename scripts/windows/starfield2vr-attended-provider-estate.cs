using System;
using System.IO;
using System.Security.Cryptography;

namespace Stephanos.Starfield2Vr {
    // This readback runs against the same game directory as the exclusive
    // provider-slot transaction. It never reads saves or trusts a copied
    // terminal receipt instead of independently hashing the actual files.
    internal sealed class AttendedProviderEstate : IDisposable {
        readonly FileStream executable;
        readonly FileStream proxy;
        readonly FileStream loader;
        internal string GameSha256 { get; private set; }
        internal string ProxySha256 { get; private set; }
        internal string LoaderSha256 { get; private set; }

        internal AttendedProviderEstate(string exactParent, string expectedGameHash) {
            var parent = new DirectoryInfo(Path.GetFullPath(exactParent));
            for (var p = parent; p != null; p = p.Parent) {
                if (!p.Exists || (p.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidOperationException("attended-slot-directory-untrusted");
            }
            try {
                executable = Open(parent.FullName,"Starfield.exe",false);
                proxy = Open(parent.FullName,"dxgi.dll",false);
                loader = Open(parent.FullName,"openxr_loader.dll",true);
                GameSha256 = Hash(executable);
                if (!String.Equals(GameSha256,expectedGameHash,StringComparison.Ordinal))
                    throw new InvalidOperationException("attended-slot-wrong-game-image");
                ProxySha256 = Hash(proxy);
                LoaderSha256 = Hash(loader);
            } catch {
                Dispose();
                throw;
            }
        }

        // An absent optional loader is acceptable only when the original
        // receipt also observed absence. Token/transaction checks are elsewhere.
        internal bool MatchesOriginal(string proxySha,string loaderSha) {
            return String.Equals(ProxySha256,proxySha,StringComparison.Ordinal)
                && String.Equals(LoaderSha256,loaderSha,StringComparison.Ordinal);
        }

        static FileStream Open(string parent,string leaf,bool absentAllowed) {
            var file = Path.Combine(parent,leaf);
            try {
                var attributes = File.GetAttributes(file);
                if ((attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                    throw new InvalidOperationException("attended-slot-file-untrusted");
                // Pin both files together while obtaining the observation.
                return new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read);
            } catch (FileNotFoundException) {
                if (absentAllowed) return null;
                throw;
            }
        }

        static string Hash(FileStream file) {
            if (file == null) return null;
            using (var sha=SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
        }

        public void Dispose() {
            if (loader!=null) loader.Dispose();
            if (proxy!=null) proxy.Dispose();
            if (executable!=null) executable.Dispose();
        }
    }
}