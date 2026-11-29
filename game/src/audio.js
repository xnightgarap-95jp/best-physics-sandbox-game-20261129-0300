// Sound, synthesized only: no audio files, no network. A tiny WebAudio helper that plays
// short blips — a click when a part lands, a low thud when a beam snaps or something hits
// hard, and a rising chime when a goal is won. The context is created on the first user
// gesture, so a silent page load (a screenshot) never starts audio.

export function createAudio() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gainValue, when = 0) {
    const ctx = ensure();
    if (ctx === null) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainValue, ctx.currentTime + when);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + when);
      osc.stop(ctx.currentTime + when + dur + 0.02);
    } catch {
      // Audio is decoration: a failure here must never break the game.
    }
  }

  return {
    /** Call from a user gesture so the browser allows audio. */
    unlock() {
      const ctx = ensure();
      if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    click() {
      tone(660, 0.06, 'square', 0.05);
    },
    snap() {
      tone(140, 0.18, 'sawtooth', 0.12);
      tone(90, 0.22, 'triangle', 0.1, 0.02);
    },
    thud() {
      tone(70, 0.16, 'sine', 0.14);
    },
    win() {
      tone(523, 0.14, 'sine', 0.12);
      tone(659, 0.14, 'sine', 0.12, 0.12);
      tone(784, 0.3, 'sine', 0.14, 0.24);
    },
    lose() {
      tone(220, 0.2, 'sawtooth', 0.08);
      tone(165, 0.3, 'sawtooth', 0.08, 0.15);
    },
  };
}
