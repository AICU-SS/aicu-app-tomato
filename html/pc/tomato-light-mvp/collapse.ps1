param([int]$Rounds = 10, [string]$ProcName = "TomatoLight-MVP")
# 压力验收：四个边轮流「拖过去收起 → 点一下展开」，检查进程是否存活
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class CE {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
}
'@
# 后台进程抢不到前台，鼠标捕获就建立不起来；用 AttachThreadInput 临时挂到前台线程
function ForceFG([IntPtr]$hw) {
    $fg = [CE]::GetForegroundWindow()
    if ($fg -eq $hw) { return }
    $t1 = [CE]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
    $t2 = [CE]::GetWindowThreadProcessId($hw, [IntPtr]::Zero)
    [CE]::AttachThreadInput($t1, $t2, $true) | Out-Null
    [CE]::BringWindowToTop($hw) | Out-Null
    [CE]::SetForegroundWindow($hw) | Out-Null
    [CE]::AttachThreadInput($t1, $t2, $false) | Out-Null
    Start-Sleep -Milliseconds 120
}

$pr = Start-Process -FilePath ".\$ProcName.exe" -PassThru
Start-Sleep -Milliseconds 900
$h = (Get-Process -Id $pr.Id).MainWindowHandle
$SW = 1920; $SH = 1080
$ok = $true
for ($round = 0; $round -lt $Rounds; $round++) {
  if ($pr.HasExited) { "EXITED at round $round"; $ok = $false; break }
  ForceFG $h
  $r = New-Object CE+RECT
  [CE]::GetWindowRect($h, [ref]$r) | Out-Null
  $edge = $round % 4
  $px = $r.L + [int](($r.R - $r.L) / 2)
  $py = $r.T + [int](($r.B - $r.T) / 2)
  $lp = [IntPtr](( (($py - $r.T)) -shl 16) -bor ($px - $r.L))
  [CE]::SetCursorPos($px, $py) | Out-Null
  Start-Sleep -Milliseconds 90
  [CE]::PostMessage($h, 0x0201, [IntPtr]1, $lp) | Out-Null
  Start-Sleep -Milliseconds 90
  $tx = $px; $ty = $py
  if ($edge -eq 0) { $ty = $py - ($r.T - 1) }
  if ($edge -eq 1) { $tx = $px + ($SW - 1 - $r.R) }
  if ($edge -eq 2) { $ty = $py + ($SH - 1 - $r.B) }
  if ($edge -eq 3) { $tx = $px - ($r.L - 1) }
  for ($i = 1; $i -le 6; $i++) {
    [CE]::SetCursorPos([int]($px + ($tx - $px) * $i / 6), [int]($py + ($ty - $py) * $i / 6)) | Out-Null
    Start-Sleep -Milliseconds 45
  }
  [CE]::PostMessage($h, 0x0202, [IntPtr]0, $lp) | Out-Null
  Start-Sleep -Milliseconds 350
  $pr.Refresh()
  if ($pr.HasExited) { "EXITED after collapse edge=$edge round=$round"; $ok = $false; break }
  $r2 = New-Object CE+RECT
  [CE]::GetWindowRect($h, [ref]$r2) | Out-Null
  "round $round edge=$edge collapsed=$($r2.R - $r2.L)x$($r2.B - $r2.T) at $($r2.L),$($r2.T)"
  ForceFG $h
  $cx = [int](($r2.L + $r2.R) / 2); $cy = [int](($r2.T + $r2.B) / 2)
  $lp2 = [IntPtr](((($cy - $r2.T)) -shl 16) -bor ($cx - $r2.L))
  [CE]::PostMessage($h, 0x0201, [IntPtr]1, $lp2) | Out-Null
  Start-Sleep -Milliseconds 70
  [CE]::PostMessage($h, 0x0202, [IntPtr]0, $lp2) | Out-Null
  Start-Sleep -Milliseconds 350
  $pr.Refresh()
  if ($pr.HasExited) { "EXITED after expand round=$round"; $ok = $false; break }
}
if ($ok) { "RESULT: $Rounds 轮收/展全部存活" }
