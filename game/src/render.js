// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The toolbar is drawn from the same hit boxes input.js computes, so a button is
// exactly where it looks. Every scene fits inside its own area: the toolbar owns the top
// 64 pixels, the goal banner the bottom 32, and the yard everything between.

import {
  CHASM, FIELD, FLAG_HOLD_SECONDS, FLAG_LINE_Y, FONT, HUD, LANTERN, MODE_GOAL,
  MODE_LABEL, MODES, PALETTE, PART, TOOL_LABEL, TOOLBAR,
} from './config.js';
import { PHASE_BUILD, PHASE_LOST, PHASE_PAUSED, PHASE_TEST, PHASE_WON } from './world.js';
import { toolbarHits } from './input.js';

const PANEL = { width: 560, height: 210 };
const GRID_DOT = 40;

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function drawSky() {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Low sun and three fixed clouds: decoration that never moves, so shots are stable.
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1120, 130, 34, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.cloud;
    const clouds = [[180, 110, 90], [520, 80, 70], [820, 140, 80]];
    for (const [cx, cy, w] of clouds) {
      context.beginPath();
      context.ellipse(cx, cy, w, 14, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGround(mode) {
    const y = FIELD.groundY;
    context.fillStyle = PALETTE.ground;
    if (mode === 'span') {
      context.fillRect(0, y, CHASM.left, FIELD.height - y);
      context.fillRect(CHASM.right, y, FIELD.width - CHASM.right, FIELD.height - y);
      context.fillStyle = PALETTE.chasm;
      context.fillRect(CHASM.left, y, CHASM.right - CHASM.left, FIELD.height - y);
      // No label on the gap: the truss hangs through it and the goal banner sits under
      // it, so a label lands on one or the other. The dark gap reads as a chasm alone,
      // and the goal line under the field already names it.
    } else {
      context.fillRect(0, y, FIELD.width, FIELD.height - y);
    }
    if (mode === 'lantern') {
      context.fillStyle = PALETTE.groundTop;
      context.fillRect(LANTERN.x - 70, LANTERN.topY, 140, FIELD.groundY - LANTERN.topY);
      context.fillStyle = PALETTE.steelDark;
      context.fillRect(LANTERN.x - 70, LANTERN.topY, 140, 6);
    }
    // Grass line along the ground top.
    context.fillStyle = PALETTE.groundTop;
    if (mode === 'span') {
      context.fillRect(0, y, CHASM.left, 6);
      context.fillRect(CHASM.right, y, FIELD.width - CHASM.right, 6);
    } else {
      context.fillRect(0, y, FIELD.width, 6);
    }
  }

  function drawFlagLine(holdTime, holdSeconds) {
    context.strokeStyle = PALETTE.flagLine;
    context.lineWidth = 2;
    context.setLineDash([10, 8]);
    context.beginPath();
    context.moveTo(40, FLAG_LINE_Y);
    context.lineTo(FIELD.width - 40, FLAG_LINE_Y);
    context.stroke();
    context.setLineDash([]);
    text('FLAG LINE', 48, FLAG_LINE_Y - 10, 15, PALETTE.flagLine);
    if (holdTime > 0) {
      const width = 220;
      // One dark panel behind the text and the bar, so both stay readable where the
      // sun sits behind them at the top right.
      context.fillStyle = PALETTE.panel;
      context.fillRect(FIELD.width - 40 - width, FLAG_LINE_Y - 54, width, 34);
      context.fillStyle = PALETTE.good;
      context.fillRect(FIELD.width - 40 - width, FLAG_LINE_Y - 30, width * Math.min(1, holdTime / holdSeconds), 10);
      text(`HELD ${holdTime.toFixed(1)} / ${holdSeconds} s`, FIELD.width - 40, FLAG_LINE_Y - 36, 14, PALETTE.text, 'right');
    }
  }

  function drawGrid() {
    context.fillStyle = 'rgba(238,241,245,0.10)';
    for (let x = GRID_DOT; x < FIELD.width; x += GRID_DOT) {
      for (let y = TOOLBAR.height + GRID_DOT; y < FIELD.groundY; y += GRID_DOT) {
        context.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  function drawBeam(link) {
    const { a, b } = link;
    context.strokeStyle = PALETTE.woodDark;
    context.lineWidth = PART.beam.width + 2;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    context.strokeStyle = PALETTE.wood;
    context.lineWidth = PART.beam.width;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    // Bolt at each joint.
    context.fillStyle = PALETTE.steelDark;
    for (const p of [a, b]) {
      context.beginPath();
      context.arc(p.x, p.y, 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawRope(link) {
    context.strokeStyle = PALETTE.rope;
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(link.a.x, link.a.y);
    context.lineTo(link.b.x, link.b.y);
    context.stroke();
  }

  function drawBlock(part) {
    const pts = part.points;
    context.beginPath();
    context.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) context.lineTo(pts[i].x, pts[i].y);
    context.closePath();
    context.fillStyle = PALETTE.steel;
    context.fill();
    context.strokeStyle = PALETTE.steelDark;
    context.lineWidth = 3;
    context.stroke();
    // Cross brace, so a block reads as a crate, not a flat square.
    context.beginPath();
    context.moveTo(pts[0].x, pts[0].y);
    context.lineTo(pts[2].x, pts[2].y);
    context.moveTo(pts[1].x, pts[1].y);
    context.lineTo(pts[3].x, pts[3].y);
    context.stroke();
  }

  function drawCircleBody(point, radius, fill, hub) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.25)';
    context.beginPath();
    context.arc(point.x - radius * 0.3, point.y - radius * 0.35, radius * 0.28, 0, Math.PI * 2);
    context.fill();
    if (hub) {
      context.fillStyle = PALETTE.wheelHub;
      context.beginPath();
      context.arc(point.x, point.y, radius * 0.3, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawLantern(part) {
    const p = part.points[0];
    const r = PART.lantern.radius;
    const glow = context.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * 3);
    glow.addColorStop(0, 'rgba(255,215,106,0.55)');
    glow.addColorStop(1, 'rgba(255,215,106,0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(p.x, p.y, r * 3, 0, Math.PI * 2);
    context.fill();
    drawCircleBody(p, r, PALETTE.lantern, false);
    context.fillStyle = PALETTE.steelDark;
    context.fillRect(p.x - 5, p.y - r - 7, 10, 7);
  }

  function drawCart(part) {
    const [wl, wr, tl, tr] = part.points;
    drawCircleBody(wl, PART.cart.wheelRadius, PALETTE.wheel, true);
    drawCircleBody(wr, PART.cart.wheelRadius, PALETTE.wheel, true);
    context.fillStyle = PALETTE.cart;
    context.beginPath();
    context.moveTo(tl.x - 8, tl.y);
    context.lineTo(tr.x + 8, tr.y);
    context.lineTo(tr.x + 2, tr.y - 14);
    context.lineTo(tl.x - 2, tl.y - 14);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.steelDark;
    context.fillRect(tl.x - 4, tl.y - 14, 4, 14);
  }

  function drawWrecker(part) {
    const ball = part.points[part.points.length - 1];
    drawCircleBody(ball, PART.wrecker.ballRadius, PALETTE.steelDark, false);
    context.strokeStyle = PALETTE.steel;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(ball.x, ball.y, PART.wrecker.ballRadius * 0.55, 0, Math.PI * 2);
    context.stroke();
  }

  function drawFlagAtTop(world) {
    // In Reach the Flag mode a flag flies from the highest point of the build, so the
    // screenshot shows at a glance whether the tower clears the line.
    let top = null;
    for (const p of world.physics.points) {
      if (p.invMass === 0) continue;
      if (top === null || p.y < top.y) top = p;
    }
    if (top === null) return;
    context.strokeStyle = PALETTE.steelDark;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(top.x, top.y);
    context.lineTo(top.x, top.y - 36);
    context.stroke();
    context.fillStyle = PALETTE.flag;
    context.beginPath();
    context.moveTo(top.x, top.y - 36);
    context.lineTo(top.x + 30, top.y - 27);
    context.lineTo(top.x, top.y - 18);
    context.closePath();
    context.fill();
  }

  function drawParts(world) {
    const state = world.state;
    // Links are drawn through their own part, so a block's diagonals and a cart's axles
    // never paint as loose beams across the shape they hold together.
    for (const part of state.parts) {
      if (part.kind === 'beam') drawBeam(part.links[0]);
      else if (part.kind === 'rope') {
        for (const link of part.links) drawRope(link);
        // A rope can end in a ball (the freeplay pendulum): the ball is a circle on the
        // rope's last point, not a part of its own, so paint it here or it is invisible.
        const end = part.points[part.points.length - 1];
        if (end.radius > 0) drawCircleBody(end, end.radius, PALETTE.ball, false);
      } else if (part.kind === 'wrecker') {
        for (const link of part.links) drawRope(link);
      }
    }
    for (const part of state.parts) {
      if (part.kind === 'block') drawBlock(part);
      else if (part.kind === 'ball') drawCircleBody(part.points[0], part.circles[0].radius, PALETTE.ball, false);
      else if (part.kind === 'wheel') drawCircleBody(part.points[0], PART.wheel.radius, PALETTE.wheel, true);
      else if (part.kind === 'pin') {
        context.fillStyle = PALETTE.steel;
        context.beginPath();
        context.arc(part.points[0].x, part.points[0].y, PART.pin.radius, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.text;
        context.beginPath();
        context.arc(part.points[0].x, part.points[0].y, 2.5, 0, Math.PI * 2);
        context.fill();
      } else if (part.kind === 'cart') drawCart(part);
      else if (part.kind === 'wrecker') drawWrecker(part);
      else if (part.kind === 'lantern') drawLantern(part);
    }
  }

  function drawDrag(state) {
    const drag = state.drag;
    if (!drag) return;
    context.strokeStyle = PALETTE.ghost;
    context.lineWidth = drag.tool === 'rope' ? 3 : PART.beam.width;
    context.globalAlpha = 0.6;
    context.setLineDash([8, 6]);
    context.beginPath();
    context.moveTo(drag.x1, drag.y1);
    context.lineTo(drag.x2, drag.y2);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    context.fillStyle = PALETTE.ghost;
    context.beginPath();
    context.arc(drag.x1, drag.y1, 5, 0, Math.PI * 2);
    context.fill();
  }

  function drawButton(box, label, active, disabled) {
    context.fillStyle = active ? PALETTE.accent : PALETTE.panel;
    roundedRect(context, box.x, box.y, box.width, box.height, 7);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text(label, box.x + box.width / 2, box.y + box.height / 2 + 5, 14, active ? '#141821' : disabled ? PALETTE.muted : PALETTE.text, 'center');
  }

  function drawToolbar(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, TOOLBAR.height);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, TOOLBAR.height - 1, FIELD.width, 1);
    text('BEAMWORKS YARD', 16, 33, 20, PALETTE.text);
    const hits = toolbarHits();
    for (const chip of hits.chips) {
      drawButton(chip, MODE_LABEL[chip.mode], state.mode === chip.mode, false);
    }
    for (const tool of hits.tools) {
      drawButton(tool, TOOL_LABEL[tool.tool], state.tool === tool.tool, state.phase !== PHASE_BUILD);
    }
    const testLabel = state.phase === PHASE_TEST ? 'Testing…' : state.phase === PHASE_PAUSED ? 'Resume' : 'Test';
    for (const action of hits.actions) {
      const label = action.id === 'test' ? testLabel : action.label;
      drawButton(action, label, action.id === 'test' && state.phase === PHASE_TEST, false);
    }
    // Snap and sound state, in the toolbar's spare middle stretch.
    text(`${state.snap ? 'Snap ON (G)' : 'Snap OFF (G)'} · ${state.sound ? 'Sound ON (M)' : 'Sound OFF (M)'}`, 530, 76, 13, PALETTE.muted);
  }

  function drawBanner(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, HUD.bannerY, FIELD.width, HUD.bannerHeight);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, HUD.bannerY, FIELD.width, 1);
    const goal = MODE_GOAL[state.mode];
    const left = state.phase === PHASE_TEST || state.phase === PHASE_PAUSED
      ? `${goal}  ·  ${state.time.toFixed(1)} s`
      : goal;
    text(left, 16, HUD.bannerY + 21, 15, PALETTE.text);
    const right = state.phase === PHASE_BUILD
      ? `${state.parts.length} parts · Space = Test`
      : state.message;
    text(right, FIELD.width - 16, HUD.bannerY + 21, 15, state.phase === PHASE_WON ? PALETTE.good : state.phase === PHASE_LOST ? PALETTE.bad : PALETTE.muted, 'right');
  }

  function drawPanel(title, lines, prompt, good) {
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - PANEL.height) / 2;
    context.fillStyle = 'rgba(20,24,33,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    roundedRect(context, x, y, PANEL.width, PANEL.height, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text(title, FIELD.width / 2, y + 62, 40, good ? PALETTE.good : PALETTE.bad, 'center');
    let lineY = y + 108;
    for (const line of lines) {
      text(line, FIELD.width / 2, lineY, 19, PALETTE.text, 'center');
      lineY += 30;
    }
    text(prompt, FIELD.width / 2, y + PANEL.height - 28, 16, PALETTE.accent, 'center');
  }

  /** Paint one frame: sky, ground, goal fixtures, parts, toolbar and banner, then a panel. */
  function draw(world, screen) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky();
    drawGround(state.mode);
    if (state.mode === 'flag') drawFlagLine(state.holdTime, FLAG_HOLD_SECONDS);
    if (state.phase === PHASE_BUILD) drawGrid();
    drawParts(world);
    if (state.mode === 'flag') drawFlagAtTop(world);
    drawDrag(state);
    drawToolbar(state);
    drawBanner(state);
    if (screen === PHASE_WON) {
      drawPanel('Goal complete', [state.message, `Mode: ${MODE_LABEL[state.mode]} · ${state.time.toFixed(1)} s`], 'Press Space to build again', true);
    } else if (screen === PHASE_LOST) {
      drawPanel('Build failed', [state.message], 'Press Space to go back and rebuild', false);
    } else if (screen === PHASE_PAUSED) {
      drawPanel('Paused', ['The yard waits for you.'], 'Press P to resume', true);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
