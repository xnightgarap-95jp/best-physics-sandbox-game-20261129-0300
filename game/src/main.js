// Boot and the one loop: toolbar clicks and pointer drags are read every frame, the world
// advances in fixed 1/60 s steps while a test runs, and the renderer paints what is there.
// The game moves between build, test, paused, won and lost; switching modes starts a
// fresh yard for that mode's goal.
//
// ?seed=N fixes the staged scenes' seed. ?shot=bridge|tower|collapse|freeplay (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP, TOOLBAR } from './config.js';
import { createRandom } from './random.js';
import {
  ACTION_CLEAR, ACTION_PAUSE, ACTION_SNAP, ACTION_SOUND, ACTION_TEST,
  createInput, toolbarHits,
} from './input.js';
import { createWorld, EVENT_LOSE, EVENT_WIN, PHASE_BUILD, PHASE_LOST, PHASE_PAUSED, PHASE_TEST, PHASE_WON } from './world.js';
import { EVENT_BREAK, EVENT_HARD_HIT } from './physics.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function runShot(name) {
  const staged = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, staged.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  // Paint once right away, so a screenshot that never waits for a frame still has the scene.
  renderer.draw(world, staged.screen);
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.view);
  let screen = PHASE_BUILD;
  let accumulator = 0;
  let last = performance.now();
  let wasDown = false;
  let lastThud = 0;

  function announce(message) {
    status.textContent = message;
  }

  function soundFor(events) {
    if (!world.state.sound) return;
    if (events & EVENT_WIN) audio.win();
    else if (events & EVENT_LOSE) audio.lose();
    else if (events & EVENT_BREAK) audio.snap();
    else if (events & EVENT_HARD_HIT) {
      const now = performance.now();
      if (now - lastThud > 250) {
        lastThud = now;
        audio.thud();
      }
    }
  }

  function pressTest() {
    const phase = world.state.phase;
    if (phase === PHASE_BUILD || phase === PHASE_LOST) {
      audio.unlock();
      if (world.startTest()) {
        screen = PHASE_TEST;
        announce('Testing.');
      } else {
        announce(world.state.message);
      }
    } else if (phase === PHASE_TEST) {
      world.pauseTest();
      screen = PHASE_PAUSED;
      announce('Paused.');
    } else if (phase === PHASE_PAUSED) {
      world.resumeTest();
      screen = PHASE_TEST;
      announce('Testing.');
    } else if (phase === PHASE_WON) {
      world.backToBuild();
      screen = PHASE_BUILD;
      announce('Back to building.');
    }
  }

  function pressPause() {
    if (world.state.phase === PHASE_TEST) {
      world.pauseTest();
      screen = PHASE_PAUSED;
      announce('Paused.');
    } else if (world.state.phase === PHASE_PAUSED) {
      world.resumeTest();
      screen = PHASE_TEST;
      announce('Testing.');
    }
  }

  function hitToolbar(click) {
    const hits = toolbarHits();
    const p = click;
    if (p.y > TOOLBAR.height) return false;
    for (const chip of hits.chips) {
      if (p.x >= chip.x && p.x <= chip.x + chip.width && p.y >= chip.y && p.y <= chip.y + chip.height) {
        world.setMode(chip.mode);
        screen = PHASE_BUILD;
        announce(`${chip.mode} mode. ${world.state.message}`);
        return true;
      }
    }
    for (const tool of hits.tools) {
      if (world.state.phase !== PHASE_BUILD) break;
      if (p.x >= tool.x && p.x <= tool.x + tool.width && p.y >= tool.y && p.y <= tool.y + tool.height) {
        world.selectTool(tool.tool);
        return true;
      }
    }
    for (const action of hits.actions) {
      if (p.x >= action.x && p.x <= action.x + action.width && p.y >= action.y && p.y <= action.y + action.height) {
        if (action.id === 'test') pressTest();
        else if (action.id === 'pause') pressPause();
        else if (action.id === 'clear') {
          world.clearAll();
          screen = PHASE_BUILD;
          announce('Yard cleared.');
        }
        return true;
      }
    }
    return true;
  }

  function handlePointer() {
    const pointer = input.pointer();
    if (pointer.down && !wasDown && pointer.inField && world.state.phase === PHASE_BUILD) {
      audio.unlock();
      audio.click();
      world.pointerDown(pointer.x, pointer.y);
    } else if (pointer.down && wasDown && world.state.drag) {
      world.pointerMove(pointer.x, pointer.y);
    } else if (!pointer.down && wasDown && world.state.drag) {
      world.pointerUp(pointer.x, pointer.y);
    }
    wasDown = pointer.down;
    const click = input.takeClick();
    if (click) hitToolbar(click);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_TEST) pressTest();
    else if (actions & ACTION_PAUSE) pressPause();
    if (actions & ACTION_CLEAR) {
      world.clearAll();
      screen = PHASE_BUILD;
      announce('Yard cleared.');
    }
    if (actions & ACTION_SNAP) world.toggleSnap();
    if (actions & ACTION_SOUND) world.toggleSound();
    const toolKey = input.takeToolKey();
    if (toolKey) world.selectTool(toolKey);
    const modeKey = input.takeModeKey();
    if (modeKey) {
      world.setMode(modeKey);
      screen = PHASE_BUILD;
      announce(`${modeKey} mode. ${world.state.message}`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    handlePointer();
    while (accumulator >= STEP) {
      const events = world.step(STEP);
      soundFor(events);
      if (events & EVENT_WIN) {
        screen = PHASE_WON;
        announce(`Goal complete. ${world.state.message}`);
      } else if (events & EVENT_LOSE) {
        screen = PHASE_LOST;
        announce(`Build failed. ${world.state.message}`);
      }
      accumulator -= STEP;
    }
    renderer.draw(world, screen);
  }

  // Leaving the tab pauses a running test rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.state.phase === PHASE_TEST) pressPause();
  });

  announce('Beamworks Yard. Pick a part, then drag or click in the yard. Press Space to test.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
