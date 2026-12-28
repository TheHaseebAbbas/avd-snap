// Works out where each Android emulator should open and writes it into the
// emulator's own emulator-user.ini. No VS Code in here: `node place.js` prints
// the places and changes nothing.
//
// The emulator reads that file only when it opens and puts its defaults back
// when it closes, so writing it while the emulator runs does no harm.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Room for the borders, the title bar and the strip of buttons beside the phone.
const BORDER = 8;
const TITLE = 39;
const BUTTONS = 46;
const GAP = 3;

function run(file, args, env = {}, timeout = 20000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, windowsHide: true, env: { ...process.env, ...env } }, (error, stdout, stderr) => {
      // The error's own message repeats the whole script; what went wrong is in stderr.
      if (error) reject(new Error(stderr.trim() || `${file} failed (${error.killed ? 'took too long' : error.code})`));
      else resolve(stdout);
    });
  });
}

function toScreen(text) {
  const [left, top, width, height] = (text.match(/-?\d+(\.\d+)?/g) || []).map(Number);
  if (!(width > 0 && height > 0)) throw new Error(`Cannot read the size of the screen from: ${text}`);
  return { left, top, width, height };
}

/** The main screen without the taskbar, dock or menu bar, in scaled units. */
async function readScreen(platform = process.platform) {
  if (platform === 'win32') {
    // Windows PowerShell is not DPI aware, so these are the scaled units.
    return toScreen(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; $a = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea; "$($a.Left) $($a.Top) $($a.Width) $($a.Height)"']));
  }
  if (platform === 'darwin') {
    // macOS measures from the bottom of the screen, the emulator from the top.
    return toScreen(await run('osascript', ['-l', 'JavaScript', '-e',
      'ObjC.import("AppKit"); const s = $.NSScreen.screens.objectAtIndex(0), f = s.frame, v = s.visibleFrame;' +
      '[v.origin.x, f.size.height - v.origin.y - v.size.height, v.size.width, v.size.height].join(" ")']));
  }
  try {
    const area = await run('xprop', ['-root', '_NET_WORKAREA']);
    return toScreen(area.slice(area.indexOf('=') + 1));
  } catch {
    const screens = (await run('xrandr', ['--current'])).split('\n').filter((line) => / connected /.test(line));
    const main = screens.find((line) => / primary /.test(line)) || screens[0] || '';
    const [, width, height, left, top] = main.match(/(\d+)x(\d+)\+(\d+)\+(\d+)/) || [];
    return toScreen(`${left} ${top} ${width} ${height}`);
  }
}

function avdHome(env = process.env) {
  if (env.ANDROID_AVD_HOME) return env.ANDROID_AVD_HOME;
  if (env.ANDROID_USER_HOME) return path.join(env.ANDROID_USER_HOME, 'avd');
  return path.join(os.homedir(), '.android', 'avd');
}

function readIni(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at > 0) values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return values;
}

/** Every emulator on this computer, with the size of its phone. */
function findEmulators(home = avdHome()) {
  if (!fs.existsSync(home)) return [];
  const found = [];
  for (const file of fs.readdirSync(home).filter((name) => name.endsWith('.ini'))) {
    try {
      const ini = readIni(path.join(home, file));
      // `path` can be stale after the folder was moved; `path.rel` then still fits.
      const folder = [ini.path, ini['path.rel'] && path.join(home, '..', ini['path.rel'].replace(/\\/g, '/'))]
        .find((dir) => dir && fs.existsSync(path.join(dir, 'config.ini')));
      if (!folder) continue;
      const config = readIni(path.join(folder, 'config.ini'));
      let width = parseInt(config['hw.lcd.width'], 10);
      let height = parseInt(config['hw.lcd.height'], 10);
      if (!(width > 0 && height > 0)) continue;
      if (config['hw.initialOrientation'] === 'landscape' && height > width) [width, height] = [height, width];
      found.push({ name: file.slice(0, -4), folder, width, height });
    } catch {
      // One that is being made or deleted right now: the next round gets it.
    }
  }
  return found;
}

function placeFor(phone, screen, { side = 'right', height = 0.746 } = {}) {
  const share = Math.min(0.9, Math.max(0.2, Number(height) || 0.746));
  const fit = Math.min(
    Math.min(share * screen.height, screen.height - TITLE) / phone.height,
    (screen.width - 2 * BORDER - BUTTONS - 2 * GAP) / phone.width);
  const scale = Math.floor(fit * 10000) / 10000;
  const windowWidth = Math.round(phone.width * scale) + 2 * BORDER + BUTTONS;
  const x = side === 'left'
    ? screen.left + GAP + BORDER
    : screen.left + screen.width - GAP - windowWidth + BORDER;
  return { x: Math.round(x), y: Math.round(screen.top), scale };
}

/** Writes the place unless it is already there. True when the file changed. */
function writePlace(folder, place) {
  const file = path.join(folder, 'emulator-user.ini');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const now = {};
  const rest = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*window\.(x|y|scale)\s*=\s*(.*?)\s*$/);
    if (match) now[match[1]] = Number(match[2]);
    else if (line.trim()) rest.push(line);
  }
  if (now.x === place.x && now.y === place.y && now.scale === place.scale) return false;
  const lines = [`window.x = ${place.x}`, `window.y = ${place.y}`, `window.scale = ${place.scale}`, ...rest];
  fs.writeFileSync(file, lines.join('\n') + '\n');
  return true;
}

module.exports = { avdHome, findEmulators, placeFor, readScreen, run, writePlace };

if (require.main === module) {
  readScreen().then((screen) => {
    console.log('screen', screen);
    for (const phone of findEmulators()) console.log(phone.name, placeFor(phone, screen));
  });
}
