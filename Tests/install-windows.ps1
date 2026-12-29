# This integration test installs and removes the app on a fresh hosted runner only.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'Use an isolated GitHub-hosted Windows runner.'
}
$root = Join-Path $env:RUNNER_TEMP "Shizuo-$([guid]::NewGuid())"
New-Item -ItemType Directory -Path $root | Out-Null
$doc = [Environment]::GetFolderPath('MyDocuments')
$out = Join-Path $doc 'Codex\2026-02-18\测试 作品\outputs'
New-Item -ItemType Directory -Path $out -Force | Out-Null
Set-Content -LiteralPath (Join-Path $out '海边.md') -Value '来自 Windows'
$setup = (Get-Item -Path 'dist\*-Setup.exe').FullName
$msi = (Get-Item -Path 'dist\*.msi').FullName
$portable = (Get-Item -Path 'dist\*.zip').FullName

function Invoke-Installer([string]$File, [string]$Arguments) {
    $process = Start-Process -FilePath $File -ArgumentList $Arguments -PassThru
    if (-not $process.WaitForExit(150000)) { throw "Installer timed out for $File" }
    if ($process.ExitCode -notin 0, 3010) { throw "Installer failed with $($process.ExitCode)" }
}

function Test-ShizuoWindow([string]$File) {
    if (-not (Test-Path -LiteralPath $File)) { throw "Missing installed executable at $File" }
    $process = Start-Process -FilePath $File -PassThru
    try {
        for ($i = 0; $i -lt 100; $i++) {
            Start-Sleep -Milliseconds 300
            $process.Refresh()
            if ($process.HasExited) { throw "Unexpected exit $($process.ExitCode)" }
            if ($process.MainWindowHandle -ne 0 -and $process.MainWindowTitle -eq '拾作') { break }
        }
        if ($process.MainWindowHandle -eq 0 -or $process.MainWindowTitle -ne '拾作') {
            throw 'No main window appeared'
        }
        Start-Sleep -Seconds 2
        if (-not $process.Responding) { throw 'Main window did not respond' }
        if (-not $process.CloseMainWindow()) { throw 'Could not request window close' }
        if (-not $process.WaitForExit(20000) -or $process.ExitCode -ne 0) { throw 'Quit failed' }
        Write-Output "PASS production launch and clean exit from $File"
    } finally {
        if (-not $process.HasExited) { $process.Kill($true) }
    }
}

function Assert-Uninstalled([string]$File) {
    for ($i = 0; $i -lt 50 -and (Test-Path -LiteralPath $File); $i++) { Start-Sleep -Milliseconds 250 }
    if (Test-Path -LiteralPath $File) { throw "Executable still present after uninstall" }
}

# Tauri's WiX template restores previous install locations, including a
# per-user path left by an uninstalled NSIS package. Exercise MSI first
# and launch the file in its registered location, just as a shortcut would.
$msiExe = $null
Invoke-Installer 'msiexec.exe' ('/i "{0}" /qn /norestart' -f $msi)
try {
    $locations = @(
        'HKLM:\Software\Shizuo\拾作',
        'HKLM:\Software\WOW6432Node\Shizuo\拾作'
    )
    foreach ($key in $locations) {
        $folder = Get-ItemPropertyValue -LiteralPath $key -Name 'InstallDir' -ErrorAction SilentlyContinue
        if ($folder) {
            $msiExe = Join-Path $folder 'shizuo.exe'
            break
        }
    }
    if (-not $msiExe) { throw 'MSI did not register an installation directory' }
    Test-ShizuoWindow $msiExe
} finally {
    Invoke-Installer 'msiexec.exe' ('/x "{0}" /qn /norestart' -f $msi)
}
Assert-Uninstalled $msiExe
Write-Output 'PASS MSI install and uninstall'

$dest = Join-Path $root 'EXE 安装'
Invoke-Installer $setup "/S /NS /D=$dest"
$exe = Join-Path $dest 'shizuo.exe'
try { Test-ShizuoWindow $exe }
finally { Invoke-Installer (Join-Path $dest 'uninstall.exe') "/S _?=$dest" }
Assert-Uninstalled $exe
Write-Output 'PASS NSIS install and uninstall'

$dest = Join-Path $root '解压即用'
Expand-Archive -LiteralPath $portable -DestinationPath $dest
Test-ShizuoWindow (Join-Path $dest 'shizuo.exe')
Write-Output 'PASS portable ZIP'
