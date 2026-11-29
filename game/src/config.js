// Beamworks Yard — every tuning number, colour and layout constant in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size. All simulation numbers are in pixels,
// seconds and pixels-per-second, and nothing here is read from the wall clock.
export const FIELD = { width: 1280, height: 720, groundY: 636 };

// The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate.
export const STEP = 1 / 60;
// Gravity in px/s^2, and how many times the constraint solver relaxes per step.
export const GRAVITY = 980;
export const SOLVER_PASSES = 10;
// Ground friction applied to a point that touches the ground, per step. Circles roll, so
// they keep almost all of their speed; square corners slide, so they lose it fast.
export const GROUND_FRICTION = 0.9;
export const ROLL_FRICTION = 0.995;
// Air drag applied to every free point's velocity each step (1 = none).
export const AIR_DRAG = 0.999;

// Toolbar and HUD layout, in logical pixels. The toolbar is the top strip; the playfield
// below it is where parts live. The goal banner sits at the bottom of the screen.
export const TOOLBAR = { height: 96, chipHeight: 32, chipY: 8, toolY: 54, toolHeight: 32 };
export const HUD = { bannerY: 676, bannerHeight: 32 };

// The four modes, in the order their chips appear. Each mode owns its ground shape and goal.
export const MODES = ['free', 'span', 'flag', 'lantern'];
export const MODE_LABEL = {
  free: 'Free Play',
  span: 'Span the Gap',
  flag: 'Reach the Flag',
  lantern: 'Guard the Lantern',
};
export const MODE_GOAL = {
  free: 'Build anything. No limits, no timer.',
  span: 'Bridge the chasm so the cart rolls across.',
  flag: 'Build a tower that holds the flag line for 3 s.',
  lantern: 'Keep the lantern on its pedestal for 10 s.',
};

// The chasm in Span the Gap mode, and the flag line height in Reach the Flag mode.
export const CHASM = { left: 560, right: 720 };
export const FLAG_LINE_Y = 190;
// The lantern's pedestal and the win conditions for Guard the Lantern.
export const LANTERN = { x: 1010, topY: 520, holdSeconds: 10, slack: 46 };
export const FLAG_HOLD_SECONDS = 3;
// Where the cart must reach in Span the Gap to win.
export const SPAN_WIN_X = 780;

// Build tools, in toolbar order. Keys 1-9 select them; Space tests, P pauses.
export const TOOLS = ['beam', 'block', 'ball', 'wheel', 'rope', 'pin', 'cart', 'wrecker', 'eraser'];
export const TOOL_LABEL = {
  beam: 'Beam',
  block: 'Block',
  ball: 'Ball',
  wheel: 'Wheel',
  rope: 'Rope',
  pin: 'Pin',
  cart: 'Cart',
  wrecker: 'Wrecker',
  eraser: 'Eraser',
};

// Part sizes and strengths. A beam breaks when stretched past its strain limit; a rope
// only ever pulls, never pushes, and never breaks.
export const PART = {
  beam: { width: 14, breakStrain: 0.09, wood: true },
  block: { size: 46, breakStrain: 0.12 },
  ball: { radius: 17, mass: 1 },
  wheel: { radius: 21, mass: 1.4 },
  rope: { segment: 26, radius: 3 },
  pin: { radius: 7 },
  cart: { wheelRadius: 19, axleGap: 54, chassisHeight: 16 },
  wrecker: { ballRadius: 27, mass: 9, ropeSegment: 26 },
  lantern: { radius: 16 },
};

// How far, in pixels, a click may be from a point to snap a beam or rope onto it.
export const SNAP_RADIUS = 26;
// Grid step for snapped placement, in pixels.
export const GRID = 20;
// How far, in pixels, the eraser reaches from the click.
export const ERASE_RADIUS = 26;

// The yard's palette: dusk sky, warm timber, painted steel, dirt ground.
export const PALETTE = {
  backdrop: '#141821',
  skyTop: '#2b3a55',
  skyBottom: '#7a6a58',
  sun: '#f2c94c',
  cloud: '#c9c2b4',
  ground: '#4a3826',
  groundTop: '#6b4f33',
  chasm: '#141821',
  wood: '#b07a3e',
  woodDark: '#7d5426',
  steel: '#7e93a8',
  steelDark: '#4d5c6d',
  rope: '#d8c49a',
  ball: '#e5534b',
  wheel: '#2f3542',
  wheelHub: '#c8ccd4',
  cart: '#4fc3f7',
  lantern: '#ffd76a',
  lanternGlow: '#ffdf8a',
  flag: '#e5534b',
  flagLine: '#f2c94c',
  panel: '#202634',
  panelEdge: '#39415a',
  text: '#eef1f5',
  muted: '#9aa3b5',
  accent: '#f2c94c',
  good: '#6fcf7a',
  bad: '#e5534b',
  ghost: '#eef1f5',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result per mode is kept between visits (this browser only). */
export const BEST_KEY = 'beamworks-yard.best';
