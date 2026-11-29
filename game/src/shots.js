// The screenshot scenes behind ?shot=bridge|tower|collapse|freeplay. Each one builds a real
// scene with the world's own tools at fixed coordinates, starts the test run, and steps the
// simulation a fixed number of steps, so the frame is what a short game really looks like
// and the same seed always gives the same frame. No randomness is used anywhere here.

import { PART, STEP } from './config.js';
import { PHASE_TEST } from './world.js';

const SHOT_SEED_NOTE = 'seed 7';

function beam(world, x1, y1, x2, y2) {
  world.placeBeam(x1, y1, x2, y2);
}

function runSteps(world, seconds) {
  const count = Math.round(seconds / STEP);
  for (let i = 0; i < count; i += 1) world.step(STEP);
}

/** A truss bridge across the chasm, with the cart rolling mid-span. The truss hangs below
 * the deck, so the roadway stays clear: a cart cannot pass a diagonal that crosses its
 * path. The ramps start buried under the ground line, so the wheel meets a smooth slope
 * instead of a beam end sticking up like a spike. */
function stageBridge(world) {
  world.setMode('span');
  world.placePin(520, 620);
  world.placePin(760, 620);
  // The ramps' lower ends are pins buried under the ground line, so a fixed footing holds
  // them and the wheel meets a smooth slope instead of a beam end.
  world.placePin(440, 660);
  world.placePin(840, 660);
  // Ramps up from each bank, then the deck, the lower chord and the diagonals below it.
  beam(world, 440, 660, 520, 620);
  beam(world, 760, 620, 840, 660);
  beam(world, 520, 620, 600, 620);
  beam(world, 600, 620, 680, 620);
  beam(world, 680, 620, 760, 620);
  beam(world, 580, 660, 640, 660);
  beam(world, 640, 660, 700, 660);
  beam(world, 520, 620, 580, 660);
  beam(world, 600, 620, 580, 660);
  beam(world, 600, 620, 640, 660);
  beam(world, 680, 620, 640, 660);
  beam(world, 680, 620, 700, 660);
  beam(world, 760, 620, 700, 660);
  world.placeCart(400, 620);
  world.startTest();
  // At 2.4 s the cart is mid-span (x 640): the cover frame catches it on the bridge,
  // not still climbing the ramp or already off the far bank.
  runSteps(world, 2.4);
  return { screen: PHASE_TEST, caption: `bridge · ${SHOT_SEED_NOTE}` };
}

/** A triangulated tower that reaches past the flag line, holding it. */
function stageTower(world) {
  world.setMode('flag');
  world.placePin(600, 640);
  world.placePin(680, 640);
  const levels = [640, 560, 480, 400, 320, 240, 160];
  for (let i = 0; i < levels.length - 1; i += 1) {
    const yTop = levels[i + 1];
    const yBot = levels[i];
    beam(world, 600, yBot, 600, yTop);
    beam(world, 680, yBot, 680, yTop);
    beam(world, 600, yTop, 680, yTop);
    if (i % 2 === 0) beam(world, 600, yBot, 680, yTop);
    else beam(world, 680, yBot, 600, yTop);
  }
  beam(world, 600, 640, 680, 640);
  world.startTest();
  // Two seconds in the tower has settled and the hold timer is running, but the goal has
  // not completed yet, so the frame shows the line, the tower and the progress bar.
  runSteps(world, 2.0);
  return { screen: PHASE_TEST, caption: `tower · ${SHOT_SEED_NOTE}` };
}

/** A block tower struck by the wrecking ball, caught mid-collapse. The tower stands
 * beside the low point of the ball's swing, so the ball arrives moving sideways at full
 * speed and hits the tower's side, not its top. Blocks stack 46 px apart — exactly one
 * block high — with snapping off, so they start in contact instead of interpenetrating. */
function stageCollapse(world) {
  world.setMode('free');
  world.state.snap = false;
  // The blocks start a few pixels sunk into the floor and rise to the surface as they
  // settle; the ball arrives while they are still settling, so the hit launches them
  // instead of being absorbed by a tower that has already gripped itself solid.
  for (const y of [620, 574, 528, 482, 436, 390]) world.placeBlock(640, y);
  world.state.snap = true;
  const wrecker = world.placeWrecker(720, 260);
  // Throw the ball at the tower: a leftward velocity on its last point. The anchor
  // hangs the ball just right of the tower, so the swing carries it into the stack.
  const ball = wrecker.points[wrecker.points.length - 1];
  ball.px = ball.x + 12;
  world.startTest();
  // One second in the ball has hit and the upper blocks are mid-flight, still in
  // frame; later the flying block is already off the left edge.
  runSteps(world, 1.0);
  return { screen: PHASE_TEST, caption: `collapse · ${SHOT_SEED_NOTE}` };
}

/** Free play: an A-frame with a swinging ball, a parked cart and a block stack. */
function stageFreeplay(world) {
  world.setMode('free');
  world.placePin(580, 480);
  beam(world, 480, 640, 580, 480);
  beam(world, 680, 640, 580, 480);
  beam(world, 480, 640, 680, 640);
  const rope = world.placeRope(580, 480, 488, 572);
  const end = rope.points[rope.points.length - 1];
  world.physics.addCircle(end, PART.ball.radius);
  end.invMass = 1 / PART.ball.mass;
  // The rope is placed along its own line at 45 degrees, so no link starts stretched:
  // it swings from rest instead of snapping back.
  world.placeCart(840, 620);
  world.state.snap = false;
  for (const y of [611, 562, 513]) world.placeBlock(1020, y);
  world.state.snap = true;
  world.placeBall(340, 560);
  world.startTest();
  runSteps(world, 1.6);
  return { screen: PHASE_TEST, caption: `freeplay · ${SHOT_SEED_NOTE}` };
}

/**
 * Set `world` to the named scene (bridge, tower, collapse or freeplay; any other name is
 * bridge) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  if (name === 'tower') return stageTower(world);
  if (name === 'collapse') return stageCollapse(world);
  if (name === 'freeplay') return stageFreeplay(world);
  return stageBridge(world);
}
