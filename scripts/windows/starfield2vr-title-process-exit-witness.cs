using System;
using System.IO;
using System.Diagnostics;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Stephanos.StarfieldTitleOnly {
  public sealed class ProcessExitWitness : IDisposable {
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool DuplicateHandle(IntPtr owner, SafeProcessHandle source, IntPtr target, out SafeProcessHandle copy, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint GetProcessId(SafeProcessHandle process);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(SafeProcessHandle process, uint flags, StringBuilder name, ref int length);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessTimes(SafeProcessHandle process, out long born, out long exited, out long kernel, out long user);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(SafeProcessHandle process, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(SafeProcessHandle process, out uint code);
    readonly SafeProcessHandle handle;
    readonly FileStream pinnedFile;
    public int ProcessId { get; private set; }
    public string ExecutablePath { get; private set; }
    public string ExecutableFileSha256 { get; private set; }
    public Guid LaunchToken { get; private set; }
    public long BornFiletime { get; private set; }
    static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }

    // Use the original Process object returned by Start-Process -PassThru, not GetProcessById.
    public ProcessExitWitness(Process started, string expectedPath, string expectedSha256, Guid launchToken) {
      if (started == null || launchToken == Guid.Empty || String.IsNullOrWhiteSpace(expectedPath) || String.IsNullOrWhiteSpace(expectedSha256))
        throw new ArgumentException("title-process-expected-identity-missing");
      SafeProcessHandle copy;
      var owner = GetCurrentProcess();
      Check(DuplicateHandle(owner, started.SafeHandle, owner, out copy, 0, false, 2));
      FileStream file = null;
      try {
        var pid = GetProcessId(copy); Check(pid != 0);
        var capacity = 32768;
        var name = new StringBuilder(capacity);
        Check(QueryFullProcessImageName(copy, 0, name, ref capacity));
        long born, exited, kernel, user;
        Check(GetProcessTimes(copy, out born, out exited, out kernel, out user));
        if (pid != started.Id || born <= 0 || WaitForSingleObject(copy, 0) != 258 ||
            !String.Equals(Path.GetFullPath(expectedPath), name.ToString(), StringComparison.OrdinalIgnoreCase))
          throw new InvalidOperationException("title-process-start-identity-mismatch");
        file = new FileStream(name.ToString(), FileMode.Open, FileAccess.Read, FileShare.Read);
        string hash;
        using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
        if (!String.Equals(hash, expectedSha256, StringComparison.OrdinalIgnoreCase) || WaitForSingleObject(copy, 0) != 258)
          throw new InvalidOperationException("title-process-image-mismatch-or-already-exited");
        ProcessId = (int)pid; ExecutablePath = name.ToString(); ExecutableFileSha256 = hash;
        LaunchToken = launchToken; BornFiletime = born; handle = copy; pinnedFile = file;
      } catch { if (file != null) file.Dispose(); copy.Dispose(); throw; }
    }

    // Poll only; no termination and no replacement Process object.
    public ExitReading Read(Guid expectedToken, int expectedPid, long expectedBorn) {
      if (expectedToken != LaunchToken || expectedPid != ProcessId || expectedBorn != BornFiletime)
        throw new InvalidOperationException("title-process-read-identity-mismatch");
      var wait = WaitForSingleObject(handle, 0);
      if (wait == 258) return null;
      Check(wait == 0);
      long born, exited, kernel, user;
      uint code;
      Check(GetProcessTimes(handle, out born, out exited, out kernel, out user));
      Check(GetExitCodeProcess(handle, out code));
      if (born != BornFiletime || exited <= born) throw new InvalidOperationException("title-process-exit-time-unproven");
      // An exit code is an OS fact, not proof that another process did not terminate it.
      return new ExitReading { ExitFiletime = exited, ExitCode = code };
    }
    public void Dispose() { pinnedFile.Dispose(); handle.Dispose(); }
    public sealed class ExitReading { public long ExitFiletime {get; internal set;} public uint ExitCode {get; internal set;} }
  }
}
