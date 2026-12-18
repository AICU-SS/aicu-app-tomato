param([string]$Out = "shot.png", [string]$Jump = "", [string]$ProcName = "TomatoLight-MVP")
# 验收辅助：截图 / 模拟拖动 / 点击
Add-Type -AssemblyName System.Drawing
if (-not ("TL" -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class TL {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
}
'@
}
$p = @(Get-Process $ProcName -ErrorAction Stop)[0]
$h = $p.MainWindowHandle
$r = New-Object TL+RECT
[TL]::GetWindowRect($h, [ref]$r) | Out-Null

function Drag-To([int]$targetLeft, [int]$targetTop) {
    $r = New-Object TL+RECT
    [TL]::GetWindowRect($h, [ref]$r) | Out-Null
    $pressX = $r.L + 30
    $pressY = $r.T + 60
    if ($pressY -ge $r.B - 20) { $pressY = $r.T + [int](($r.B - $r.T) / 2) }
    [TL]::SetCursorPos($pressX, $pressY) | Out-Null
    Start-Sleep -Milliseconds 120
    $lp = [IntPtr]((($pressY - $r.T) -shl 16) -bor ($pressX - $r.L))
    [TL]::PostMessage($h, 0x0201, [IntPtr]1, $lp) | Out-Null
    Start-Sleep -Milliseconds 120
    $cx = $pressX + ($targetLeft - $r.L)
    $cy = $pressY + ($targetTop - $r.T)
    for ($i = 1; $i -le 6; $i++) {
        $x = [int]($pressX + ($cx - $pressX) * $i / 6)
        $y = [int]($pressY + ($cy - $pressY) * $i / 6)
        [TL]::SetCursorPos($x, $y) | Out-Null
        Start-Sleep -Milliseconds 40
    }
    Start-Sleep -Milliseconds 100
    [TL]::PostMessage($h, 0x0202, [IntPtr]0, $lp) | Out-Null
    Start-Sleep -Milliseconds 400
}

if ($Jump -eq "top")   { Drag-To $r.L 1 }
if ($Jump -eq "left")  { Drag-To 1 $r.T }
if ($Jump -eq "click") {
    $cx = [int](($r.L + $r.R) / 2); $cy = [int](($r.T + $r.B) / 2)
    [TL]::SetCursorPos($cx, $cy) | Out-Null
    Start-Sleep -Milliseconds 150
    $lp = [IntPtr]((($cy - $r.T) -shl 16) -bor ($cx - $r.L))
    [TL]::PostMessage($h, 0x0201, [IntPtr]1, $lp) | Out-Null
    Start-Sleep -Milliseconds 80
    [TL]::PostMessage($h, 0x0202, [IntPtr]0, $lp) | Out-Null
    Start-Sleep -Milliseconds 400
}

[TL]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002 -bor 0x0040) | Out-Null
Start-Sleep -Milliseconds 300

[TL]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.R - $r.L; $hh = $r.B - $r.T
"rect=$($r.L),$($r.T) size=${w}x${hh}"
$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
$bmp.Save((Join-Path $PWD $Out), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"captured $Out"
