"use strict";
// node gen.js <nPositions> <seed> > pos.jsonl   — gnubg boards (opponent, onRoll), one per line, with tag
const E = require("./eng.js");
const { WHITE, BLACK } = E;
const N = +process.argv[2] || 100000;
let seed = (+process.argv[3] || 101) >>> 0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; let t = seed ^ (seed >>> 15); t = Math.imul(t, 0x2c1b3c6d) >>> 0; t ^= t >>> 12; return (t >>> 0) / 4294967296; };
const d6 = () => 1 + Math.floor(rnd() * 6);
const side = (s, c) => { const a = new Array(25).fill(0); for (let i = 0; i < 24; i++) { const k = E.ownCount(s, i, c); if (k) a[E.pipOf(i, c) - 1] = k; } a[24] = s.bar[c]; return a; };
const seen = new Set();
let out = 0, games = 0, skippedRace = 0;
const buf = [];
function emit(s, onRoll, tag) {
  if (E.winner(s)) return;
  const race = E.isRace(s);
  if (race) {
    // races: the engine uses its own race math; keep those where gammons are still live, a few others
    const live = s.off[WHITE] === 0 || s.off[BLACK] === 0;
    if (!(live ? rnd() < 0.5 : rnd() < 0.05)) { skippedRace++; return; }
  }
  const g = [side(s, -onRoll), side(s, onRoll)];
  const k = JSON.stringify(g);
  if (seen.has(k)) return;
  seen.add(k);
  buf.push(JSON.stringify({ g, t: tag }));
  out++;
  if (buf.length > 5000) { process.stdout.write(buf.join("\n") + "\n"); buf.length = 0; }
}
while (out < N) {
  games++;
  let s = E.initialState(), c = rnd() < 0.5 ? WHITE : BLACK;
  const noise = [0.03, 0.1, 0.25, 0.5][games % 4];
  for (let t = 0; t < 400 && !E.winner(s) && out < N; t++) {
    emit(s, c, "p");
    let dice = [d6(), d6()];
    if (t === 0) while (dice[0] === dice[1]) dice = [d6(), d6()];
    const tr = E.generateTurns(s, c, dice);
    if (tr.maxLen === 0) { c = -c; continue; }
    const fs = E.uniqueFinalStates(tr);
    const race = E.isRace(s);
    for (const f of fs) f.v = E.evaluate(f.state, c, race);
    fs.sort((a, b) => b.v - a.v);
    // all candidates of some decisions: teaches the net what bad moves lead to
    if (fs.length >= 2 && rnd() < 0.12) for (const f of fs.slice(0, 40)) emit(f.state, -c, "c");
    const r = rnd();
    const pick = r < noise ? fs[Math.floor(rnd() * Math.min(fs.length, r < noise / 3 ? fs.length : 5))] : fs[0];
    s = pick.state; c = -c;
  }
}
if (buf.length) process.stdout.write(buf.join("\n") + "\n");
console.error("games", games, "positions", out, "skippedRace", skippedRace);
