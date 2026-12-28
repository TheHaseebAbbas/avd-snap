const vscode = require('vscode');
const { avdHome, findEmulators, placeFor, readScreen, writePlace } = require('./place');
const { showMenu } = require('./menu');
const { isSupported, snapOpen } = require('./snap');

// Looking is a few tiny file reads. Polling rather than watching the folders,
// because a watched folder cannot be deleted on Windows.
const LOOK_EVERY_MS = 2000;
const SCREEN_EVERY_MS = 60000;

function activate(context) {
  const log = vscode.window.createOutputChannel('AVD Snap');
  let screen;
  let screenReadAt = 0;
  let lastError;

  const settings = () => vscode.workspace.getConfiguration('avdSnap');

  const report = (error) => {
    if (error.message !== lastError) log.appendLine(`Error: ${error.message}`);
    lastError = error.message;
  };

  const measure = async () => {
    screenReadAt = Date.now();
    try {
      screen = await readScreen();
    } catch (error) {
      report(error);
    }
  };

  const apply = () => {
    if (!screen || !settings().get('enabled')) return [];
    const options = { side: settings().get('side'), height: settings().get('height') };
    const places = [];
    try {
      for (const phone of findEmulators()) {
        const place = placeFor(phone, screen, options);
        try {
          if (writePlace(phone.folder, place)) {
            log.appendLine(`${new Date().toLocaleTimeString()} ${phone.name}: x ${place.x}, y ${place.y}, scale ${place.scale}`);
          }
          places.push({ phone, place });
        } catch (error) {
          report(error); // Held by the emulator for a moment; the next round gets it.
        }
      }
    } catch (error) {
      report(error);
    }
    return places;
  };

  const snapNow = async () => {
    if (!isSupported) {
      vscode.window.showInformationMessage('Snap Now works on Windows only. Here the place is used the next time an emulator opens.');
      return;
    }
    await measure();
    if (!screen) {
      vscode.window.showErrorMessage('AVD Snap could not read the size of the screen.');
      return;
    }
    try {
      const options = { side: settings().get('side'), height: settings().get('height') };
      const { moved, failed } = await snapOpen(findEmulators(), screen, options);
      if (failed.length) vscode.window.showErrorMessage(`Windows did not let AVD Snap move ${failed.join(', ')}.`);
      if (moved.length) vscode.window.setStatusBarMessage(`$(check) Snapped ${moved.join(', ')}`, 5000);
      else if (!failed.length) vscode.window.showInformationMessage('No open emulator window was found.');
    } catch (error) {
      report(error);
      vscode.window.showErrorMessage('Snap Now failed. The reason is in the AVD Snap output.');
    }
  };

  const timer = setInterval(apply, LOOK_EVERY_MS);

  context.subscriptions.push(
    log,
    { dispose: () => clearInterval(timer) },
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('avdSnap')) apply();
    }),
    // Another monitor, resolution or display scaling is noticed on coming back.
    vscode.window.onDidChangeWindowState(async (state) => {
      if (!state.focused || Date.now() - screenReadAt < SCREEN_EVERY_MS) return;
      await measure();
      apply();
    }),
    vscode.commands.registerCommand('avdSnap.change', async () => {
      if (!screen) await measure();
      await showMenu({ screen, phones: findEmulators(), snapNow: isSupported ? snapNow : undefined });
    }),
    vscode.commands.registerCommand('avdSnap.snapNow', snapNow),
    vscode.commands.registerCommand('avdSnap.apply', async () => {
      await measure();
      const places = apply();
      log.appendLine(screen ? `Screen: ${screen.width} x ${screen.height} at ${screen.left}, ${screen.top}` : 'Screen: unknown');
      if (!settings().get('enabled')) log.appendLine('Turned off by the setting avdSnap.enabled');
      else if (!places.length) log.appendLine(`No emulators placed. Looked in ${avdHome()}`);
      for (const { phone, place } of places) {
        log.appendLine(`${phone.name} (${phone.width} x ${phone.height}): x ${place.x}, y ${place.y}, scale ${place.scale}`);
      }
      log.show(true);
    }),
  );

  measure().then(apply);
}

module.exports = { activate, deactivate() {} };
