// The game's rules and state, with no drawing and no browser in it: the build tools that
// place parts, the four modes with their ground and goals, and the test run that judges
// whether a build wins. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about screens or sound.
// Nothing here reads the wall clock: the live game and the staged shots run the same code.

import {
  CHASM, ERASE_RADIUS, FIELD, FLAG_HOLD_SECONDS, FLAG_LINE_Y, GRID, LANTERN, MODES,
  PART, SNAP_RADIUS, SPAN_WIN_X, STEP, TOOL_LABEL, TOOLS,
} from './config.js';
import { createPhysics, EVENT_BREAK, EVENT_HARD_HIT, LINK_BEAM, LINK_ROPE } from './physics.js';

export const PHASE_BUILD = 'build';
export const PHASE_TEST = 'test';
export const PHASE_PAUSED = 'paused';
export const PHASE_WON = 'won';
export const PHASE_LOST = 'lost';

export const EVENT_WIN = 4;
export const EVENT_LOSE = 8;

// Debris that falls on the lantern in Guard the Lantern mode: fixed times and x positions,
// so the threat is identical every run and the player can plan a roof for it.
const DEBRIS_DROPS = [
  { at: 2.0, x: 950 },
  { at: 4.0, x: 1085 },
  { at: 6.0, x: 1010 },
  { at: 8.0, x: 900 },
];
const DEBRIS_RADIUS = 15;

function groundForMode(mode) {
  const y = FIELD.groundY;
  const wide = { x1: -100, y1: y, x2: 1380, y2: y };
  if (mode === 'span') {
    return [
      { x1: -100, y1: y, x2: CHASM.left, y2: y },
      { x1: CHASM.right, y1: y, x2: 1380, y2: y },
    ];
  }
  if (mode === 'lantern') {
    return [
      { x1: -100, y1: y, x2: LANTERN.x - 70, y2: y },
      { x1: LANTERN.x - 70, y1: y, x2: LANTERN.x - 70, y2: LANTERN.topY },
      { x1: LANTERN.x - 70, y1: LANTERN.topY, x2: LANTERN.x + 70, y2: LANTERN.topY },
      { x1: LANTERN.x + 70, y1: LANTERN.topY, x2: LANTERN.x + 70, y2: y },
      { x1: LANTERN.x + 70, y1: y, x2: 1380, y2: y },
    ];
  }
  return [wide];
}

function snapValue(value, snap) {
  return snap ? Math.round(value / GRID) * GRID : value;
}

export function createWorld(random) {
  const physics = createPhysics();
  const state = {
    mode: 'free',
    phase: PHASE_BUILD,
    tool: 'beam',
    snap: true,
    sound: true,
    time: 0,
    holdTime: 0,
    // The build the player (or a shot) has placed, as logical parts.
    parts: [],
    // The drag in progress for the beam and rope tools, or null.
    drag: null,
    // The last message shown in the goal banner.
    message: 'Pick a part, then drag or click in the yard.',
    // Mode fixtures: the lantern part in lantern mode, the cart in span shots.
    lantern: null,
    cart: null,
    debrisDropped: 0,
  };

  function setGround() {
    physics.setGround(groundForMode(state.mode));
  }

  function clearParts() {
    physics.clear();
    state.parts = [];
    state.lantern = null;
    state.cart = null;
    state.debrisDropped = 0;
  }

  function addPart(kind, points, links, circles, extra = {}) {
    const part = { kind, points, links, circles, ...extra };
    state.parts.push(part);
    return part;
  }

  function placeLantern() {
    const x = LANTERN.x;
    const y = LANTERN.topY - PART.lantern.radius;
    const point = physics.addPoint(x, y, { mass: 0.6 });
    const circle = physics.addCircle(point, PART.lantern.radius);
    const part = addPart('lantern', [point], [], [circle], { fixed: true, homeX: x, homeY: y });
    state.lantern = part;
    return part;
  }

  function setMode(mode) {
    if (!MODES.includes(mode)) mode = 'free';
    state.mode = mode;
    state.phase = PHASE_BUILD;
    state.time = 0;
    state.holdTime = 0;
    state.drag = null;
    clearParts();
    setGround();
    if (mode === 'lantern') placeLantern();
    state.message = mode === 'free'
      ? 'Pick a part, then drag or click in the yard.'
      : mode === 'span'
        ? 'Bridge the chasm, place a cart, then press Test.'
        : mode === 'flag'
          ? 'Build a tower that holds the flag line for 3 s.'
          : 'Roof the lantern: debris falls from 2 s on.';
  }

  // ---- placement ----

  function nearestPoint(x, y, maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const p of physics.points) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function snappedPoint(x, y) {
    const sx = snapValue(x, state.snap);
    const sy = snapValue(y, state.snap);
    return nearestPoint(sx, sy, SNAP_RADIUS) ?? physics.addPoint(sx, sy);
  }

  function placeBeam(x1, y1, x2, y2) {
    if (Math.hypot(x2 - x1, y2 - y1) < 24) return null;
    const a = snappedPoint(x1, y1);
    const b = snappedPoint(x2, y2);
    if (a === b) return null;
    const link = physics.addLink(a, b, { kind: LINK_BEAM, breakStrain: PART.beam.breakStrain, stiff: 1 });
    return addPart('beam', [a, b], [link], []);
  }

  function placeRope(x1, y1, x2, y2) {
    const total = Math.hypot(x2 - x1, y2 - y1);
    if (total < PART.rope.segment) return null;
    const count = Math.max(1, Math.round(total / PART.rope.segment));
    const points = [snappedPoint(x1, y1)];
    const links = [];
    for (let i = 1; i <= count; i += 1) {
      const t = i / count;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      // Intermediate points sit exactly on the line: snapping them to the grid would
      // stretch or slacken the links, and the solver would whip the rope on the first step.
      const next = i === count ? snappedPoint(px, py) : physics.addPoint(px, py);
      links.push(physics.addLink(points[points.length - 1], next, {
        kind: LINK_ROPE, rest: total / count, stiff: 1,
      }));
      points.push(next);
    }
    return addPart('rope', points, links, []);
  }

  function placeBlock(x, y) {
    const half = PART.block.size / 2;
    const cx = snapValue(x, state.snap);
    const cy = snapValue(y, state.snap);
    const corners = [
      physics.addPoint(cx - half, cy - half),
      physics.addPoint(cx + half, cy - half),
      physics.addPoint(cx + half, cy + half),
      physics.addPoint(cx - half, cy + half),
    ];
    const links = [];
    const join = (a, b) => {
      const link = physics.addLink(a, b, { kind: LINK_BEAM, breakStrain: PART.block.breakStrain, stiff: 1, radius: 2 });
      links.push(link);
      return link;
    };
    const edges = [
      join(corners[0], corners[1]),
      join(corners[1], corners[2]),
      join(corners[2], corners[3]),
      join(corners[3], corners[0]),
    ];
    // The diagonals brace the block but are internal: they carry no collision surface,
    // or a block stacked on this one would rest on a 45-degree ramp and slide off.
    const brace = (a, b) => links.push(physics.addLink(a, b, { kind: LINK_BEAM, breakStrain: PART.block.breakStrain, stiff: 1, radius: 0 }));
    brace(corners[0], corners[2]);
    brace(corners[1], corners[3]);
    const part = addPart('block', corners, links, []);
    part.solid = physics.addSolid(corners, edges);
    return part;
  }

  function placeBall(x, y, radius = PART.ball.radius, mass = PART.ball.mass) {
    const point = physics.addPoint(snapValue(x, state.snap), snapValue(y, state.snap), { mass, radius });
    const circle = physics.addCircle(point, radius);
    return addPart('ball', [point], [], [circle]);
  }

  function placeWheel(x, y) {
    const point = physics.addPoint(snapValue(x, state.snap), snapValue(y, state.snap), { mass: PART.wheel.mass, radius: PART.wheel.radius });
    const circle = physics.addCircle(point, PART.wheel.radius);
    return addPart('wheel', [point], [], [circle]);
  }

  function placePin(x, y) {
    const point = physics.addPoint(snapValue(x, state.snap), snapValue(y, state.snap), { fixed: true });
    return addPart('pin', [point], [], []);
  }

  function placeCart(x, y) {
    const cx = snapValue(x, state.snap);
    const cy = snapValue(y, state.snap);
    const gap = PART.cart.axleGap;
    const wheelY = cy;
    const chassisY = cy - PART.cart.wheelRadius - PART.cart.chassisHeight;
    const leftWheel = physics.addPoint(cx - gap / 2, wheelY, { mass: PART.wheel.mass, radius: PART.cart.wheelRadius });
    const rightWheel = physics.addPoint(cx + gap / 2, wheelY, { mass: PART.wheel.mass, radius: PART.cart.wheelRadius });
    const leftTop = physics.addPoint(cx - gap / 2, chassisY);
    const rightTop = physics.addPoint(cx + gap / 2, chassisY);
    physics.addCircle(leftWheel, PART.cart.wheelRadius);
    physics.addCircle(rightWheel, PART.cart.wheelRadius);
    const links = [
      physics.addLink(leftTop, rightTop, { kind: LINK_BEAM, stiff: 1, radius: 0 }),
      physics.addLink(leftTop, leftWheel, { kind: LINK_BEAM, stiff: 1, radius: 0 }),
      physics.addLink(rightTop, rightWheel, { kind: LINK_BEAM, stiff: 1, radius: 0 }),
      physics.addLink(leftTop, rightWheel, { kind: LINK_BEAM, stiff: 1, radius: 0 }),
      physics.addLink(rightTop, leftWheel, { kind: LINK_BEAM, stiff: 1, radius: 0 }),
    ];
    const part = addPart('cart', [leftWheel, rightWheel, leftTop, rightTop], links, [leftWheel.circle, rightWheel.circle]);
    state.cart = part;
    return part;
  }

  function placeWrecker(x, y) {
    const ax = snapValue(x, state.snap);
    const ay = snapValue(y, state.snap);
    const anchor = physics.addPoint(ax, ay, { fixed: true });
    const points = [anchor];
    const links = [];
    const segments = 6;
    for (let i = 1; i <= segments; i += 1) {
      const next = physics.addPoint(ax, ay + (PART.wrecker.ropeSegment * i), { mass: 0.4 });
      links.push(physics.addLink(points[points.length - 1], next, { kind: LINK_ROPE, rest: PART.wrecker.ropeSegment, stiff: 1 }));
      points.push(next);
    }
    const ballPoint = points[points.length - 1];
    ballPoint.invMass = 1 / PART.wrecker.mass;
    ballPoint.radius = PART.wrecker.ballRadius;
    const circle = physics.addCircle(ballPoint, PART.wrecker.ballRadius);
    return addPart('wrecker', points, links, [circle], { anchor });
  }

  function removePart(part) {
    if (part.solid) physics.removeSolid(part.solid);
    for (const link of part.links) physics.removeLink(link);
    // Points shared with another part (a snapped beam joint) stay; the rest go.
    for (const point of part.points) {
      const stillUsed = physics.links.some((l) => l.a === point || l.b === point)
        || physics.circles.some((c) => c.point === point);
      if (!stillUsed) physics.removePoint(point);
    }
    const index = state.parts.indexOf(part);
    if (index !== -1) state.parts.splice(index, 1);
    if (state.cart === part) state.cart = null;
    if (state.lantern === part) state.lantern = null;
  }

  function eraseAt(x, y) {
    let best = null;
    let bestDist = 1e9;
    for (const part of state.parts) {
      if (part.fixed) continue;
      for (const p of part.points) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = part;
        }
      }
    }
    if (best === null || bestDist > ERASE_RADIUS) return false;
    removePart(best);
    return true;
  }

  // ---- pointer flow (build phase only) ----

  function pointerDown(x, y) {
    if (state.phase !== PHASE_BUILD) return;
    const tool = state.tool;
    if (tool === 'beam' || tool === 'rope') {
      state.drag = { tool, x1: snapValue(x, state.snap), y1: snapValue(y, state.snap), x2: x, y2: y };
      return;
    }
    if (tool === 'eraser') {
      eraseAt(x, y);
      return;
    }
    if (tool === 'block') placeBlock(x, y);
    else if (tool === 'ball') placeBall(x, y);
    else if (tool === 'wheel') placeWheel(x, y);
    else if (tool === 'pin') placePin(x, y);
    else if (tool === 'cart') placeCart(x, y);
    else if (tool === 'wrecker') placeWrecker(x, y);
  }

  function pointerMove(x, y) {
    if (state.drag) {
      state.drag.x2 = x;
      state.drag.y2 = y;
    }
  }

  function pointerUp(x, y) {
    if (!state.drag) return;
    const drag = state.drag;
    state.drag = null;
    if (drag.tool === 'beam') placeBeam(drag.x1, drag.y1, snapValue(x, state.snap), snapValue(y, state.snap));
    else placeRope(drag.x1, drag.y1, x, y);
  }

  // ---- test run ----

  function startTest() {
    if (state.phase !== PHASE_BUILD && state.phase !== PHASE_LOST) return false;
    if (state.mode === 'span' && !state.cart) {
      state.message = 'Place a cart on the left bank first — press 7 and click.';
      return false;
    }
    state.phase = PHASE_TEST;
    state.time = 0;
    state.holdTime = 0;
    state.debrisDropped = 0;
    // The cart gets one push as the test starts — the yard's launcher — so a bridge can
    // be judged by whether the cart rolls across it. 320 px/s is enough to climb the
    // 40 px ramps up to a deck and still roll on across it.
    if (state.mode === 'span' && state.cart) {
      for (const p of state.cart.points) p.px = p.x - 320 * STEP;
    }
    state.message = state.mode === 'free' ? 'Testing — watch it fall apart.' : 'Testing — good luck.';
    return true;
  }

  function pauseTest() {
    if (state.phase === PHASE_TEST) state.phase = PHASE_PAUSED;
  }

  function resumeTest() {
    if (state.phase === PHASE_PAUSED) state.phase = PHASE_TEST;
  }

  function backToBuild() {
    state.phase = PHASE_BUILD;
    state.time = 0;
    state.holdTime = 0;
  }

  function clearAll() {
    clearParts();
    setGround();
    if (state.mode === 'lantern') placeLantern();
    state.phase = PHASE_BUILD;
    state.time = 0;
    state.holdTime = 0;
    state.message = 'Yard cleared. Build something new.';
  }

  function dropDebris() {
    while (state.debrisDropped < DEBRIS_DROPS.length && state.time >= DEBRIS_DROPS[state.debrisDropped].at) {
      const drop = DEBRIS_DROPS[state.debrisDropped];
      placeBall(drop.x, -30, DEBRIS_RADIUS, 2);
      state.debrisDropped += 1;
    }
  }

  function checkGoal(dt) {
    if (state.mode === 'span') {
      const cart = state.cart;
      if (!cart) return 0;
      const midX = (cart.points[0].x + cart.points[1].x) / 2;
      const midY = (cart.points[0].y + cart.points[1].y) / 2;
      if (midX > SPAN_WIN_X && midY < FIELD.groundY + 10) {
        state.phase = PHASE_WON;
        state.message = 'The cart crossed! Bridge held.';
        return EVENT_WIN;
      }
      if (midY > FIELD.groundY + 60) {
        state.phase = PHASE_LOST;
        state.message = 'The cart fell in the chasm. Strengthen the bridge and test again.';
        return EVENT_LOSE;
      }
      return 0;
    }
    if (state.mode === 'flag') {
      let above = false;
      for (const p of physics.points) {
        if (p.invMass !== 0 && p.y < FLAG_LINE_Y) {
          above = true;
          break;
        }
      }
      state.holdTime = above ? state.holdTime + dt : 0;
      if (state.holdTime >= FLAG_HOLD_SECONDS) {
        state.phase = PHASE_WON;
        state.message = `Tower held the flag line for ${FLAG_HOLD_SECONDS} s.`;
        return EVENT_WIN;
      }
      if (state.time > 20) {
        state.phase = PHASE_LOST;
        state.message = 'Nothing held the line for 3 s. Build taller and test again.';
        return EVENT_LOSE;
      }
      return 0;
    }
    if (state.mode === 'lantern') {
      const lantern = state.lantern;
      if (!lantern) return 0;
      const p = lantern.points[0];
      const dx = Math.abs(p.x - LANTERN.x);
      const dy = Math.abs(p.y - (LANTERN.topY - PART.lantern.radius));
      if (dx < LANTERN.slack && dy < LANTERN.slack) {
        state.holdTime += dt;
      } else {
        state.holdTime = 0;
      }
      if (state.holdTime >= LANTERN.holdSeconds) {
        state.phase = PHASE_WON;
        state.message = `Lantern guarded for ${LANTERN.holdSeconds} s.`;
        return EVENT_WIN;
      }
      if (p.y > LANTERN.topY + 90 || dx > 150) {
        state.phase = PHASE_LOST;
        state.message = 'The lantern fell. Roof it better and test again.';
        return EVENT_LOSE;
      }
      return 0;
    }
    return 0;
  }

  /**
   * One fixed step of the test run. In build phase the world is frozen: parts stay where
   * the player put them. Returns EVENT_* flags for sounds and banners.
   */
  function step(dt) {
    if (state.phase !== PHASE_TEST) return 0;
    state.time += dt;
    if (state.mode === 'lantern') dropDebris();
    let events = physics.step(dt);
    events |= checkGoal(dt);
    return events;
  }

  function selectTool(tool) {
    if (TOOLS.includes(tool)) {
      state.tool = tool;
      state.drag = null;
    }
  }

  function toggleSnap() {
    state.snap = !state.snap;
  }

  function toggleSound() {
    state.sound = !state.sound;
  }

  setMode('free');
  return {
    state, physics, setMode, selectTool, pointerDown, pointerMove, pointerUp,
    startTest, pauseTest, resumeTest, backToBuild, clearAll, step, toggleSnap,
    toggleSound, placeBeam, placeRope, placeBlock, placeBall, placeWheel,
    placePin, placeCart, placeWrecker, eraseAt, removePart, groundForMode,
  };
}

// The mode label and goal text, for the toolbar and the banner.
export function modeInfo(mode) {
  return { label: ({ free: 'Free Play', span: 'Span the Gap', flag: 'Reach the Flag', lantern: 'Guard the Lantern' })[mode] ?? 'Free Play' };
}

export { TOOL_LABEL };
