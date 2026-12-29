# Exercise the smoke WebView only in an ephemeral, hosted Windows desktop.
param([Parameter(Mandatory)][string]$Binary)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows' -or
    $env:GITHUB_ACTIONS -ne 'true' -or !$env:SHIZUO_SMOKE_HOME -or
    !(Test-Path -LiteralPath (Join-Path $env:SHIZUO_SMOKE_HOME 'fixture.marker'))) {
    throw 'Contrast testing requires a GitHub-hosted Windows VM and isolated smoke data.'
}

# https://learn.microsoft.com/windows/win32/api/winuser/ns-winuser-highcontrastw
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class ContrastDesktop {
    [StructLayout(LayoutKind.Sequential)]
    public struct Contrast { public uint Size, Flags; public IntPtr Scheme; }
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SystemParametersInfoW(uint action, uint size, ref Contrast data, uint options);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr pointer);
    [DllImport("user32.dll")] public static extern uint GetSysColor(int index);
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SetSysColors(int count, int[] indexes, uint[] values);
    public static Contrast Get() {
        var state = new Contrast { Size=(uint)Marshal.SizeOf<Contrast>() };
        if (!SystemParametersInfoW(0x42, state.Size, ref state, 0))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        return state;
    }
    public static void Free(Contrast state) {
        if (state.Scheme != IntPtr.Zero) LocalFree(state.Scheme);
    }
    public static bool Active() {
        var current=Get();
        try { return (current.Flags & 1) != 0; }
        finally { Free(current); }
    }
    public static void Set(Contrast original, string scheme) {
        var state=original;
        if (scheme != null) {
            state.Flags=(state.Flags | 1u) & ~0x1000u;
            state.Scheme=Marshal.StringToHGlobalUni(scheme);
        }
        try {
            if (!SystemParametersInfoW(0x43, state.Size, ref state, 2))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        } finally {
            if (scheme != null) Marshal.FreeHGlobal(state.Scheme);
        }
    }
    public static void Restore(Contrast original) { Set(original, null); }
    public static void WindowColors(uint paper, uint ink) {
        if (!SetSysColors(2, new int[]{5,8}, new uint[]{paper,ink}))
            throw new Win32Exception(Marshal.GetLastWin32Error());
    }
}
'@

$initial = [ContrastDesktop]::Get()
$paper = [ContrastDesktop]::GetSysColor(5)
$ink = [ContrastDesktop]::GetSysColor(8)
try {
    foreach ($mode in 'black', 'white') {
        # Server images can expose only one named scheme. Also verify the actual palette.
        [ContrastDesktop]::Set($initial, "High Contrast $mode")
        Start-Sleep -Milliseconds 700
        if (![ContrastDesktop]::Active()) { throw "High contrast is off ($mode)" }
        $background = if ($mode -eq 'white') { 0xffffff } else { 0 }
        if ([ContrastDesktop]::GetSysColor(5) -ne $background) {
            [ContrastDesktop]::WindowColors($background, ($background -bxor 0xffffff))
        }
        if ([ContrastDesktop]::GetSysColor(5) -ne $background) { throw "Wrong system palette ($mode)" }
        $info = [Diagnostics.ProcessStartInfo]::new($Binary)
        $info.UseShellExecute = $false
        $info.RedirectStandardError = $true
        $info.Environment['SHIZUO_TEST_CONTRAST'] = $mode
        $app = [Diagnostics.Process]::Start($info)
        try {
            $read = $app.StandardError.ReadToEndAsync()
            if (!$app.WaitForExit(45000)) { $app.Kill($true); throw "WebView2 timeout ($mode)" }
            $log = $read.GetAwaiter().GetResult()
            Write-Host $log
            if ($app.ExitCode -ne 0 -or !$log.Contains("SMOKE PASS contrast $mode")) {
                throw "WebView2 check failed ($mode)"
            }
        } finally { $app.Dispose() }
    }
} finally {
    try {
        [ContrastDesktop]::Restore($initial)
        [ContrastDesktop]::WindowColors($paper, $ink)
    } finally { [ContrastDesktop]::Free($initial) }
}
