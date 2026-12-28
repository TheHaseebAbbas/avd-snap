// The guided way to change the settings: every step shows the value in use, the
// default, and what a value means on this screen.
const vscode = require('vscode');
const { placeFor } = require('./place');

const MIN = 0.2;
const MAX = 0.9;
const PRESETS = [['Small', 0.5], ['Medium', 0.6], ['Large', 0.746], ['Largest', 0.9]];

const settings = () => vscode.workspace.getConfiguration('avdSnap');
const defaultOf = (key) => settings().inspect(key).defaultValue;
const save = (key, value) => settings().update(key, value, vscode.ConfigurationTarget.Global);
const percent = (height) => `${Math.round(height * 1000) / 10}%`;

/** Reads 0.6, 0,6, 60 or 60% as 0.6. Undefined when it is not a height that is allowed. */
function parseHeight(text) {
  const match = text.trim().match(/^(\d*[.,]?\d+)\s*(%?)$/);
  if (!match) return undefined;
  let value = Number(match[1].replace(',', '.'));
  if (match[2] || value > 1) value /= 100;
  value = Math.round(value * 10000) / 10000;
  return value >= MIN && value <= MAX ? value : undefined;
}

/** What a height comes to for the first emulator, such as "Pixel_4a: 287 x 621 on your screen". */
function sizeHint(height, { screen, phones }) {
  if (!screen || !phones.length) return '';
  const [phone] = phones;
  const { scale } = placeFor(phone, screen, { height });
  const size = `${phone.name}: ${Math.round(phone.width * scale)} x ${Math.round(phone.height * scale)} on your screen`;
  const isLimited = phone.height * scale < height * screen.height - 1;
  return isLimited ? `${size} (the largest that fits)` : size;
}

async function pickSide() {
  const now = settings().get('side');
  const items = ['right', 'left'].map((side) => ({
    label: side === 'right' ? 'Right' : 'Left',
    description: [side === now && 'current', side === defaultOf('side') && 'default'].filter(Boolean).join(', '),
    side,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    title: 'AVD Snap: Side',
    placeHolder: 'The side of the main screen the emulator opens at',
  });
  if (picked) await save('side', picked.side);
}

async function pickHeight(context) {
  const now = settings().get('height');
  const items = PRESETS.map(([label, height]) => ({
    label: `${label} (${height})`,
    description: [percent(height), height === now && 'current', height === defaultOf('height') && 'default']
      .filter(Boolean).join(', '),
    detail: sizeHint(height, context),
    height,
  }));
  items.push({ label: 'Type a value...', description: `${MIN} to ${MAX}, now ${now}` });
  const picked = await vscode.window.showQuickPick(items, {
    title: 'AVD Snap: Height',
    placeHolder: 'How much of the free height of the screen the phone takes',
  });
  if (!picked) return;
  if (picked.height) {
    await save('height', picked.height);
    return;
  }
  const typed = await vscode.window.showInputBox({
    title: 'AVD Snap: Height',
    prompt: `${MIN} to ${MAX}, or ${percent(MIN)} to ${percent(MAX)}. Default: ${defaultOf('height')}`,
    placeHolder: 'For example 0.6 or 60%',
    value: String(now),
    validateInput: (text) => {
      const height = parseHeight(text);
      if (height === undefined) {
        return `Enter a number from ${MIN} to ${MAX}, or ${percent(MIN)} to ${percent(MAX)}. For example 0.6 or 60%.`;
      }
      const hint = sizeHint(height, context);
      return hint ? { message: hint, severity: vscode.InputBoxValidationSeverity.Info } : undefined;
    },
  });
  if (typed !== undefined) await save('height', parseHeight(typed));
}

/** Shows the menu again after each change, until it is closed with Escape. */
async function showMenu(context) {
  for (;;) {
    const enabled = settings().get('enabled');
    const side = settings().get('side');
    const height = settings().get('height');
    const picked = await vscode.window.showQuickPick([
      { label: '$(layout) Side', description: side, detail: `Right or left. Default: ${defaultOf('side')}`, run: pickSide },
      {
        label: '$(arrow-both) Height',
        description: `${height} (${percent(height)})`,
        detail: [`${MIN} to ${MAX}. Default: ${defaultOf('height')}`, sizeHint(height, context)].filter(Boolean).join('. '),
        run: () => pickHeight(context),
      },
      ...(context.snapNow ? [{
        label: '$(move) Snap now',
        detail: 'Moves and resizes the emulators that are open to these values',
        run: context.snapNow,
      }] : []),
      {
        label: enabled ? '$(circle-slash) Turn off' : '$(check) Turn on',
        description: enabled ? 'now on' : 'now off',
        detail: 'When off, emulators open where they like',
        run: () => save('enabled', !enabled),
      },
      {
        label: '$(discard) Reset to defaults',
        detail: `Side ${defaultOf('side')}, height ${defaultOf('height')}, on`,
        run: async () => {
          for (const key of ['side', 'height', 'enabled']) await save(key, undefined);
        },
      },
    ], {
      title: 'AVD Snap',
      placeHolder: 'Choose what to change. Used when an emulator opens. Escape closes.',
    });
    if (!picked) return;
    await picked.run();
  }
}

module.exports = { parseHeight, showMenu, sizeHint };
