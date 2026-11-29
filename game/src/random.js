// A small seeded random number generator (mulberry32): the same seed gives the same
// sequence, which is what makes the staged screenshot scenes repeatable. The live
// simulation itself uses no randomness at all — every part behaves the same way every run.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
