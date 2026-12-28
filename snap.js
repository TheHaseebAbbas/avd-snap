// Moves and resizes the windows of emulators that are already open. Windows only.
const { placeFor, run } = require('./place');

// An emulator that started this long ago, or less, may have missed its place.
const JUST_STARTED_S = 60;
const WAIT_FOR_WINDOW_S = 30;

const isSupported = process.platform === 'win32';

// Like the screen, windows are measured in scaled units here, because Windows
// PowerShell is not DPI aware. The size asked for is that of the phone, so the
// frame around it is measured and added.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Win {
  public struct Rect { public int L, T, R, B; }
  public struct Pt { public int X, Y; }
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref Pt p);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  public static List<KeyValuePair<IntPtr, string>> All() {
    var all = new List<KeyValuePair<IntPtr, string>>();
    EnumWindows((h, p) => {
      var s = new StringBuilder(512);
      if (IsWindowVisible(h) && GetWindowText(h, s, 512) > 0) all.Add(new KeyValuePair<IntPtr, string>(h, s.ToString()));
      return true;
    }, IntPtr.Zero);
    return all;
  }
}
'@
# In two steps: Windows PowerShell passes a list from JSON on as one single item.
$parsed = ConvertFrom-Json $env:AVD_SNAP_PHONES
$phones = @($parsed)
function Invoke-Snap($phones) {
foreach ($window in [Win]::All()) {
  if ($window.Value -notmatch '^Android Emulator - (.+):\\d+$') { continue }
  $name = $Matches[1]
  $phone = $phones | Where-Object { $_.name -eq $name } | Select-Object -First 1
  if (-not $phone) { continue }
  $h = $window.Key
  $id = 0; [void][Win]::GetWindowThreadProcessId($h, [ref]$id)
  if ((Get-Process -Id $id).ProcessName -notlike 'qemu-system*') { continue }
  if ([Win]::IsIconic($h)) { [void][Win]::ShowWindow($h, 9) }
  $outer = New-Object Win+Rect; $inner = New-Object Win+Rect; $origin = New-Object Win+Pt
  [void][Win]::GetWindowRect($h, [ref]$outer)
  [void][Win]::GetClientRect($h, [ref]$inner)
  [void][Win]::ClientToScreen($h, [ref]$origin)
  # A phone that was rotated while it runs has the other shape.
  $to = if ($inner.R -gt $inner.B) { $phone.landscape } else { $phone.portrait }
  $w = $to.width + ($outer.R - $outer.L) - $inner.R
  $t = $to.height + ($outer.B - $outer.T) - $inner.B
  # 0x14: keep the window order and do not take the focus.
  if ([Win]::SetWindowPos($h, [IntPtr]::Zero, $to.x - ($origin.X - $outer.L), $to.y, $w, $t, 0x14)) { "ok $name" } else { "failed $name" }
}
}
if (-not $env:AVD_SNAP_JUST_STARTED) { Invoke-Snap $phones; return }

# Only the emulators that started just now, each as soon as its window is there.
$since = (Get-Date).AddSeconds(-[int]$env:AVD_SNAP_JUST_STARTED)
$commands = @(Get-CimInstance Win32_Process -Filter "Name like 'qemu-system%'" |
  Where-Object { $_.CreationDate -gt $since } | ForEach-Object { $_.CommandLine })
$waiting = @($phones | Where-Object {
  $pattern = '(-avd\\s+|@)"?' + [regex]::Escape($_.name) + '"?(\\s|$)'
  @($commands -match $pattern).Count -gt 0
})
$until = (Get-Date).AddSeconds([int]$env:AVD_SNAP_WAIT)
while ($waiting.Count -and (Get-Date) -lt $until) {
  $titles = @([Win]::All() | ForEach-Object { $_.Value })
  $open = @($waiting | Where-Object { @($titles -like "Android Emulator - $($_.name):*").Count -gt 0 })
  if ($open.Count) {
    # The emulator still arranges its window right after showing it.
    Start-Sleep -Milliseconds 1500
    Invoke-Snap $open
    $waiting = @($waiting | Where-Object { $open.name -notcontains $_.name })
  } else { Start-Sleep -Milliseconds 300 }
}
`;

function boundsFor(width, height, screen, options) {
  const { x, y, scale } = placeFor({ width, height }, screen, options);
  return { x, y, width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function snap(phones, screen, options, env, timeout) {
  const targets = phones.map(({ name, width, height }) => {
    const short = Math.min(width, height);
    const long = Math.max(width, height);
    return {
      name,
      portrait: boundsFor(short, long, screen, options),
      landscape: boundsFor(long, short, screen, options),
    };
  });
  const output = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    { AVD_SNAP_PHONES: JSON.stringify(targets), ...env }, timeout);
  const names = (word) => output.split(/\r?\n/).filter((line) => line.startsWith(`${word} `))
    .map((line) => line.slice(word.length + 1));
  return { moved: names('ok'), failed: names('failed') };
}

/** Snaps the open windows of these emulators and returns the names it moved and could not move. */
const snapOpen = (phones, screen, options) => snap(phones, screen, options);

/** The same, but only for those that started just now, waiting for a window that is not there yet. */
const snapJustStarted = (phones, screen, options) => snap(phones, screen, options,
  { AVD_SNAP_JUST_STARTED: String(JUST_STARTED_S), AVD_SNAP_WAIT: String(WAIT_FOR_WINDOW_S) },
  (WAIT_FOR_WINDOW_S + 20) * 1000);

module.exports = { isSupported, snapJustStarted, snapOpen };
