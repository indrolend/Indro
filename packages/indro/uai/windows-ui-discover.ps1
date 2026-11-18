param(
  [Parameter(Mandatory=$true)][string]$ProcessName,
  [Parameter(Mandatory=$true)][string]$WindowTitleRegex,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
function Get-Sha256([string]$Path) {
  $stream=[IO.File]::OpenRead($Path); $hash=[Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
  finally { $hash.Dispose(); $stream.Dispose() }
}
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class IndroUiDiscoverNative {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
}
'@
$matches=@(Get-Process -Name $ProcessName -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match $WindowTitleRegex })
if($matches.Count -ne 1){ throw "UI_DISCOVERY_TARGET_COUNT:$($matches.Count)" }
$process=$matches[0]; $rect=New-Object IndroUiDiscoverNative+RECT
if(-not [IndroUiDiscoverNative]::GetWindowRect($process.MainWindowHandle,[ref]$rect)){ throw 'UI_DISCOVERY_WINDOW_RECT_FAILED' }
$width=$rect.Right-$rect.Left; $height=$rect.Bottom-$rect.Top
if($width -lt 64 -or $height -lt 64 -or $width -gt 16384 -or $height -gt 16384){ throw 'UI_DISCOVERY_WINDOW_BOUNDS_INVALID' }
[IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
$imagePath=Join-Path (Resolve-Path -LiteralPath $OutputDirectory) ('discovery-'+[guid]::NewGuid().ToString('N')+'.png')
$bitmap=[Drawing.Bitmap]::new($width,$height); $graphics=[Drawing.Graphics]::FromImage($bitmap)
try { $graphics.CopyFromScreen($rect.Left,$rect.Top,0,0,[Drawing.Size]::new($width,$height)); $bitmap.Save($imagePath) }
finally { $graphics.Dispose(); $bitmap.Dispose() }
@{process_id=$process.Id;process_name=$process.ProcessName;process_start_time=$process.StartTime.ToUniversalTime().ToString('o');window_handle=$process.MainWindowHandle.ToInt64();window_title=$process.MainWindowTitle;bounds=@{left=$rect.Left;top=$rect.Top;width=$width;height=$height};screenshot=@{path=$imagePath;sha256=(Get-Sha256 $imagePath)}} | ConvertTo-Json -Depth 6 -Compress
