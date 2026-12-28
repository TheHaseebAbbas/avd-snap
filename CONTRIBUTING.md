# Work on AVD Snap

Open this folder in VS Code. There is nothing to install or build.

| To | Do |
|---|---|
| Try a change | `F5` opens a second VS Code window with the extension loaded |
| Make the installable file | Raise `version` in `package.json`, then `npx @vscode/vsce package`. `Ctrl+Shift+B` (`python pack.py`) makes one for your own use without downloading anything |
| See the places without changing anything | `node place.js` |

| File | What it does |
|---|---|
| `extension.js` | Starts it, registers the commands, looks at the emulators every two seconds |
| `place.js` | Finds the emulators and the screen, works out and writes the place |
| `menu.js` | The menu for the side and size |
| `snap.js` | Moves emulators that are already open (Windows) |
| `pack.py` | Makes `avd-snap.vsix` |
