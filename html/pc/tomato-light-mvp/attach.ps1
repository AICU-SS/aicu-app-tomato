param(
    [IntPtr]$Target2 = [IntPtr]::Zero,
    [ValidateSet("title","mini","vertical","fade","taskbar")] [string]$Mode = "title",
    [string]$Out = "attach.png",
    [string]$ProcName = "TomatoLight-MVP"
)
# 附着验收：把灯条拖到别的窗口标题栏 / 任务栏，逐个场景截图取证。
# 必须在同一条 PowerShell 命令里先 Start-Process 靶子窗口与番茄灯，再调用本脚本。
Add-Type -AssemblyName System.Drawing
if (-not ("AT3" -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class AT3 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int s);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, IntPtr e);
}
'@
}
function WndRect($hw) { $r = New-Object AT3+RECT; [AT3]::GetWindowRect($hw, [ref]$r) | Out-Null; $r }
function FrameRect($hw) { $r = New-Object AT3+RECT; [AT3]::DwmGetWindowAttribute($hw, 9, [ref]$r, 16) | Out-Null; $r }
function CapRect($hw) { $r = New-Object AT3+RECT; [AT3]::DwmGetWindowAttribute($hw, 5, [ref]$r, 16) | Out-Null; $r }

$th = @(Get-Process targethost -ErrorAction Stop)[0].MainWindowHandle
$h  = @(Get-Process $ProcName -ErrorAction Stop)[0].MainWindowHandle

# 后台进程抢不到前台就建立不了鼠标捕获，临时挂到前台线程再操作
function ForceFG([IntPtr]$hw) {
    $fg = [AT3]::GetForegroundWindow()
    if ($fg -eq $hw) { return }
    $t1 = [AT3]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
    $t2 = [AT3]::GetWindowThreadProcessId($hw, [IntPtr]::Zero)
    [AT3]::AttachThreadInput($t1, $t2, $true) | Out-Null
    [AT3]::BringWindowToTop($hw) | Out-Null
    [AT3]::SetForegroundWindow($hw) | Out-Null
    [AT3]::AttachThreadInput($t1, $t2, $false) | Out-Null
    Start-Sleep -Milliseconds 150
}
function Drag([int]$fx, [int]$fy, [int]$tx, [int]$ty) {
    ForceFG $h
    $rr = WndRect $h
    [AT3]::SetCursorPos($fx, $fy) | Out-Null; Start-Sleep -Milliseconds 150
    $lp = [IntPtr]((($fy - $rr.T) -shl 16) -bor ($fx - $rr.L))
    [AT3]::PostMessage($h, 0x0201, [IntPtr]1, $lp) | Out-Null; Start-Sleep -Milliseconds 130
    for ($i = 1; $i -le 8; $i++) {
        [AT3]::SetCursorPos([int]($fx + ($tx - $fx) * $i / 8), [int]($fy + ($ty - $fy) * $i / 8)) | Out-Null
        Start-Sleep -Milliseconds 45
    }
    Start-Sleep -Milliseconds 130
    [AT3]::PostMessage($h, 0x0202, [IntPtr]0, $lp) | Out-Null; Start-Sleep -Milliseconds 550
}
function Shot([int]$x, [int]$y, [int]$w, [int]$hh, [string]$name) {
    $bmp = New-Object System.Drawing.Bitmap $w, $hh
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size)
    $bmp.Save((Join-Path $PWD $name), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}

# 靶子窗口宽度按场景摆好
$tw = 1000; $theight = 560
if ($Mode -eq "mini")     { $tw = 330 }
if ($Mode -eq "vertical") { $tw = 205 }
[AT3]::SetWindowPos($th, [IntPtr]0, 240, 260, $tw, $theight, 0x0004) | Out-Null
Start-Sleep -Milliseconds 500
$fr = FrameRect $th
$cb = CapRect $th

$r = WndRect $h
if ($Mode -eq "taskbar") {
    # 先收到顶边变成灯条，再拖进任务栏
    Drag ($r.L + 40) ($r.T + 80) ($r.L + 40) 2
    $r = WndRect $h
    Drag ([int](($r.L + $r.R) / 2)) ([int](($r.T + $r.B) / 2)) ([int](1920 / 2)) 1048
    $r = WndRect $h
    "taskbar mode -> bar at $($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T)"
    Shot ($r.L - 40) ($r.T - 16) ($r.R - $r.L + 80) 96 $Out
} else {
    Drag ($r.L + 40) ($r.T + 80) ($r.L + 40) 2
    $r = WndRect $h
    Drag ([int](($r.L + $r.R) / 2)) ([int](($r.T + $r.B) / 2)) ([int]$fr.R - 60) ([int]$fr.T + 14)
    $r = WndRect $h
    "attach mode=$Mode -> bar at $($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T)   (target $($fr.L),$($fr.T) - $($fr.R),$($fr.B))"
    if ($Mode -eq "fade") {
        if ($Target2 -ne [IntPtr]::Zero) {
            $t2 = WndRect $Target2
            $cx = [int](($t2.L + $t2.R) / 2); $cy = [int](($t2.T + $t2.B) / 2)
            [AT3]::SetCursorPos($cx, $cy) | Out-Null; Start-Sleep -Milliseconds 200
            ForceFG $Target2          # 后台进程点不动别的窗口，只能临时接管前台
            Start-Sleep -Milliseconds 900
        }
    }
    Start-Sleep -Milliseconds 300
    Shot ([Math]::Max(0, $r.L - 70)) ([Math]::Max(0, $r.T - 26)) ($r.R - $r.L + 140) ($r.B - $r.T + 76) $Out
}
"alive=$(-not ((Get-Process $ProcName -ErrorAction SilentlyContinue) -eq $null))"
"saved $Out"
