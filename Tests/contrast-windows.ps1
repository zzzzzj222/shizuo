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
    struct Contrast { public uint Size, Flags; public IntPtr Scheme; }
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SystemParametersInfoW(uint action, uint size, ref Contrast data, uint options);
    [DllImport("user32.dll")] public static extern uint GetSysColor(int index);
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool SetSysColors(int count, int[] indexes, uint[] values);
    public sealed class Theme {
        public uint Flags;
        public string Name;
        public bool Active => (Flags & 1) != 0;
    }
    public static Theme Get() {
        var state = new Contrast { Size=(uint)Marshal.SizeOf<Contrast>() };
        if (!SystemParametersInfoW(0x42, state.Size, ref state, 0))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        // SPI_GETHIGHCONTRAST returns a shared pointer. Snapshot it before
        // another call changes the text. WinForms also leaves it owned by Windows:
        // https://source.dot.net/System.Private.Windows.Core/Windows/Win32/PInvokeCore.SystemParametersInfo.cs.html
        return new Theme {
            Flags=state.Flags, Name=Marshal.PtrToStringUni(state.Scheme)
        };
    }
    public static void Set(Theme original, string scheme) {
        var owned=Marshal.StringToHGlobalUni(scheme ?? original.Name);
        try {
            var state=new Contrast {
                Size=(uint)Marshal.SizeOf<Contrast>(),
                Flags=scheme==null ? original.Flags : (original.Flags | 1u) & ~0x1000u,
                Scheme=owned
            };
            if (!SystemParametersInfoW(0x43, state.Size, ref state, 2))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        } finally {
            Marshal.FreeHGlobal(owned);
        }
    }
    public static void Restore(Theme original) { Set(original, null); }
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
        if (!([ContrastDesktop]::Get()).Active) { throw "High contrast is off ($mode)" }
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
    [ContrastDesktop]::Restore($initial)
    Start-Sleep -Milliseconds 700
    [ContrastDesktop]::WindowColors($paper, $ink)
    if (([ContrastDesktop]::Get()).Active -ne $initial.Active -or
        [ContrastDesktop]::GetSysColor(5) -ne $paper -or [ContrastDesktop]::GetSysColor(8) -ne $ink) {
        throw 'Desktop contrast and window colors did not return to their initial state'
    }
    Write-Host 'PASS restored desktop contrast and window colors'
}
