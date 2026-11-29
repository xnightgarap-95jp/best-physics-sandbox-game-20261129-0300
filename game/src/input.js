// Keyboard and pointer input. The toolbar (mode chips, tools, Test/Pause/Clear) and the
// playfield share one pointer: a click in the toolbar hits a button, a click in the yard
// builds. Held keys give nothing here — the game is mouse-first — but one-shot presses
// (test, pause, snap, sound, tool keys 1-9) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.

import { FIELD, MODES, TOOLS, TOOLBAR } from './config.js';

export const ACTION_TEST = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CLEAR = 4;
export const ACTION_SNAP = 8;
export const ACTION_SOUND = 16;

const TEST_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const CLEAR_KEYS = new Set(['KeyC']);
const SNAP_KEYS = new Set(['KeyG']);
const SOUND_KEYS = new Set(['KeyM']);

// The toolbar's hit boxes, computed from the same layout the renderer draws: mode chips
// on the left, tool buttons in the middle, action buttons on the right.
export function toolbarHits() {
  const chips = [];
  let x = 210;
  for (const mode of MODES) {
    const width = mode === 'lantern' ? 132 : mode === 'flag' ? 118 : mode === 'span' ? 116 : 92;
    chips.push({ mode, x, y: TOOLBAR.chipY, width, height: TOOLBAR.chipHeight });
    x += width + 8;
  }
  const tools = [];
  x = 16;
  for (const tool of TOOLS) {
    const width = tool === 'wrecker' ? 66 : tool === 'eraser' ? 58 : 46;
    tools.push({ tool, x, y: TOOLBAR.toolY, width, height: TOOLBAR.toolHeight });
    x += width + 6;
  }
  const actions = [];
  const labels = [
    { id: 'test', label: 'Test', width: 62 },
    { id: 'pause', label: 'Pause', width: 62 },
    { id: 'clear', label: 'Clear', width: 62 },
  ];
  x = 1280 - 16 - 62 * 3 - 12;
  for (const action of labels) {
    actions.push({ ...action, x, y: TOOLBAR.toolY, height: TOOLBAR.toolHeight });
    x += action.width + 6;
  }
  return { chips, tools, actions };
}

export function createInput(canvas, view) {
  let actions = 0;
  let toolKey = null;
  let modeKey = null;
  let pointer = { x: 0, y: 0, down: false, inField: false };
  let clicked = null;

  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (TEST_KEYS.has(event.code)) actions |= ACTION_TEST;
    else if (PAUSE_KEYS.has(event.code)) actions |= ACTION_PAUSE;
    else if (CLEAR_KEYS.has(event.code)) actions |= ACTION_CLEAR;
    else if (SNAP_KEYS.has(event.code)) actions |= ACTION_SNAP;
    else if (SOUND_KEYS.has(event.code)) actions |= ACTION_SOUND;
    else if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (index >= 0 && index < TOOLS.length) toolKey = TOOLS[index];
    } else if (event.code.startsWith('Key')) {
      // F, S, G, L jump straight to a mode chip.
      const map = { KeyF: 'free', KeyS: 'span', KeyL: 'flag' };
      if (map[event.code]) modeKey = map[event.code];
      else if (event.code === 'KeyU') modeKey = 'lantern';
    } else return;
    event.preventDefault();
  });

  canvas.addEventListener('pointerdown', (event) => {
    const p = toField(event.clientX, event.clientY);
    pointer = { x: p.x, y: p.y, down: true, inField: p.y > TOOLBAR.height && p.y < FIELD.height };
    clicked = { x: p.x, y: p.y };
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = toField(event.clientX, event.clientY);
    pointer = { x: p.x, y: p.y, down: pointer.down, inField: p.y > TOOLBAR.height && p.y < FIELD.height };
  });
  window.addEventListener('pointerup', (event) => {
    const p = toField(event.clientX, event.clientY);
    pointer = { x: p.x, y: p.y, down: false, inField: p.y > TOOLBAR.height && p.y < FIELD.height };
    if (clicked !== null) {
      clicked.up = { x: p.x, y: p.y };
    }
  });
  // A pointer released while the tab is hidden never sends pointerup: let go on blur.
  window.addEventListener('blur', () => {
    pointer.down = false;
  });

  return {
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A tool key (1-9) pressed since the last call, or null. */
    takeToolKey() {
      const taken = toolKey;
      toolKey = null;
      return taken;
    },
    /** A mode key pressed since the last call, or null. */
    takeModeKey() {
      const taken = modeKey;
      modeKey = null;
      return taken;
    },
    /** The pointer's field position, whether it is down, and whether it is in the yard. */
    pointer() {
      return pointer;
    },
    /** The last click (down and up positions), once, or null. */
    takeClick() {
      const taken = clicked;
      clicked = null;
      return taken;
    },
  };
}
