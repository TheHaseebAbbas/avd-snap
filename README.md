# AVD Snap: Android Emulator Position & Size

The Android emulator forgets where you put it: close it, and next time it can open too big or in the wrong spot. AVD Snap opens **every** emulator at the same place and size.

- **Nothing to set up.** It finds all emulators on your computer, new ones too.
- **Start them as usual**, from the device list in VS Code, Android Studio or a terminal.
- **Fits your screen.** It keeps clear of the taskbar and adapts to the shape of each phone.
- **Snap Now** moves emulators that are already open (Windows).

![An Android emulator at the right side of the screen, beside the code in VS Code](images/overview.png)

## Platforms

| | Place and size when an emulator opens | Snap Now |
|---|---|---|
| Windows | Yes, tested | Yes, tested |
| macOS | Built in, not tested yet | No |
| Linux | Built in, not tested yet; needs `xprop` or `xrandr` | No |

## Change the side or size

`Ctrl+Shift+P`, **AVD Snap: Change Side and Size**. The menu shows the value in use, the default and the allowed values, and for a height the size the phone will have on your screen, also while you type. **Reset to defaults** brings everything back. A change is used the next time an emulator opens.

![The AVD Snap menu with the side, height, Snap now, turn off and reset options](images/menu.png)

![The height choices with the size of the phone for each](images/height.png)

## Move an emulator that is already open (Windows)

`Ctrl+Shift+P`, **AVD Snap: Snap Now**, or **Snap now** in the menu above. It moves and resizes every open emulator window, restores a minimized one, and fits a rotated phone to its rotated shape. It also works while the extension is turned off. It does not reach an emulator shown inside Android Studio. On macOS and Linux it only says that it is not available.

## Settings

The same values in the VS Code settings:

| Setting | Default | What it does |
|---|---|---|
| `avdSnap.side` | `right` | The side of the main screen, `right` or `left` |
| `avdSnap.height` | `0.746` | How much of the free height the phone takes, `0.2` to `0.9` |
| `avdSnap.enabled` | `true` | Turns it off without removing it |

The command **AVD Snap: Apply Now and Show Places** writes the places at once and lists them.

## How it works

The emulator reads its place from `emulator-user.ini` when it opens and puts its defaults back when it closes. While VS Code is open, the extension looks at those files every two seconds and puts the place back. It changes only `window.x`, `window.y` and `window.scale`.

## Limits

- An emulator closed after VS Code was closed keeps the defaults until VS Code is opened again. If you start it in the first few seconds after opening VS Code, it can open in the wrong place: on Windows it is then moved into place by itself, elsewhere start it again.
- Closing an emulator and starting it again within about two seconds can miss the place. On Windows it is then moved into place by itself.
- A window you move or resize goes back to the fixed place the next time it opens, or with Snap Now.
- It uses the main screen only.
- On Linux under Wayland the desktop may ignore the place.
- iOS simulators are not touched.
