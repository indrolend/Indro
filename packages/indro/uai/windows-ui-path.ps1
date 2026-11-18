param([Parameter(Mandatory=$true)][string]$PathFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
function Get-Sha256([string]$Path) {
  $stream=[IO.File]::OpenRead($Path); $hash=[Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
  finally { $hash.Dispose(); $stream.Dispose() }
}
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class IndroUiPathNative {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
function Capture([string]$Path) {
  $screen=[Windows.Forms.SystemInformation]::VirtualScreen
  $bitmap=[Drawing.Bitmap]::new($screen.Width,$screen.Height)
  $graphics=[Drawing.Graphics]::FromImage($bitmap)
  try { $graphics.CopyFromScreen($screen.Location,[Drawing.Point]::Empty,$screen.Size); $bitmap.Save($Path) }
  finally { $graphics.Dispose(); $bitmap.Dispose() }
  return @{ path=$Path; sha256=(Get-Sha256 $Path) }
}
$spec=Get-Content -Raw -LiteralPath $PathFile | ConvertFrom-Json
$matches=@(Get-Process -Name $spec.target.process_name -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match $spec.target.window_title_regex })
if($matches.Count -ne 1){ throw "UI_PATH_TARGET_COUNT:$($matches.Count)" }
$process=$matches[0]; $rect=New-Object IndroUiPathNative+RECT
$targetPid=$process.Id; $targetStart=$process.StartTime.ToUniversalTime().ToString('o'); $targetHandle=$process.MainWindowHandle
if(-not [IndroUiPathNative]::GetWindowRect($process.MainWindowHandle,[ref]$rect)){ throw 'UI_PATH_WINDOW_RECT_FAILED' }
if(($rect.Right-$rect.Left) -lt 64 -or ($rect.Bottom-$rect.Top) -lt 64){ throw 'UI_PATH_WINDOW_BOUNDS_INVALID' }
if(-not [IndroUiPathNative]::SetForegroundWindow($process.MainWindowHandle)){ throw 'UI_PATH_FOCUS_FAILED' }
Start-Sleep -Milliseconds 200
$evidenceRoot=Join-Path ([IO.Path]::GetDirectoryName((Resolve-Path -LiteralPath $PathFile))) ('.indro-path-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($evidenceRoot) | Out-Null
$before=Capture (Join-Path $evidenceRoot 'before.png'); $ledger=@(); $sequence=0
foreach($step in $spec.steps){
  $sequence++
  $current=Get-Process -Id $targetPid -ErrorAction Stop
  if($current.StartTime.ToUniversalTime().ToString('o') -ne $targetStart -or $current.MainWindowHandle -ne $targetHandle -or $current.MainWindowTitle -notmatch $spec.target.window_title_regex){ throw "UI_PATH_TARGET_CHANGED:$sequence" }
  if(-not [IndroUiPathNative]::SetForegroundWindow($targetHandle)){ throw "UI_PATH_FOCUS_FAILED:$sequence" }
  Start-Sleep -Milliseconds 40
  if([IndroUiPathNative]::GetForegroundWindow() -ne $targetHandle){ throw "UI_PATH_FOCUS_NOT_CONFIRMED:$sequence" }
  if($step.action -eq 'click'){
    $x=[int]($rect.Left + (($rect.Right-$rect.Left)*[double]$step.x)); $y=[int]($rect.Top + (($rect.Bottom-$rect.Top)*[double]$step.y))
    [void][IndroUiPathNative]::SetCursorPos($x,$y); $down=if($step.button -eq 'right'){8}else{2}; $up=if($step.button -eq 'right'){16}else{4}; $count=if($step.count){[int]$step.count}else{1}
    for($i=0;$i -lt $count;$i++){[IndroUiPathNative]::mouse_event($down,0,0,0,[UIntPtr]::Zero);[IndroUiPathNative]::mouse_event($up,0,0,0,[UIntPtr]::Zero);if($count -gt 1){Start-Sleep -Milliseconds 80}}
    $ledger += @{sequence=$sequence;id=$step.id;action='click';button=if($step.button){$step.button}else{'left'};count=$count;normalized=@{x=$step.x;y=$step.y};screen=@{x=$x;y=$y}}
  } elseif($step.action -eq 'key') { [Windows.Forms.SendKeys]::SendWait([string]$step.key); $ledger += @{sequence=$sequence;id=$step.id;action='key';key=$step.key} }
  elseif($step.action -eq 'text') { [Windows.Forms.SendKeys]::SendWait(($step.text -replace '([+^%~(){}])','{$1}')); $ledger += @{sequence=$sequence;id=$step.id;action='text';characters=$step.text.Length} }
  elseif($step.action -eq 'scroll') { $x=[int]($rect.Left+(($rect.Right-$rect.Left)*[double]$step.x));$y=[int]($rect.Top+(($rect.Bottom-$rect.Top)*[double]$step.y));[void][IndroUiPathNative]::SetCursorPos($x,$y);[IndroUiPathNative]::mouse_event(0x0800,0,0,[uint32][int32]$step.delta,[UIntPtr]::Zero);$ledger += @{sequence=$sequence;id=$step.id;action='scroll';delta=$step.delta;screen=@{x=$x;y=$y}} }
  else { Start-Sleep -Milliseconds ([int]$step.ms); $ledger += @{sequence=$sequence;id=$step.id;action='wait';ms=$step.ms} }
  Start-Sleep -Milliseconds 80
}
$after=Capture (Join-Path $evidenceRoot 'after.png')
@{executed=$true;before=@{process_id=$process.Id;window_title=$process.MainWindowTitle;bounds=@{left=$rect.Left;top=$rect.Top;right=$rect.Right;bottom=$rect.Bottom}};after=@{process_id=$process.Id;window_title=$process.MainWindowTitle};input_ledger=$ledger;evidence=@{before=$before;after=$after}} | ConvertTo-Json -Depth 8 -Compress
