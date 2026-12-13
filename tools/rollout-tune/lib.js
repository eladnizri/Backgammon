"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..", "..");
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => fs.readFileSync(path.join(R, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ WHITE, BLACK, initialState, generateTurns, uniqueFinalStates, evaluate, isRace, winner, winKind,
  pipCount, pipOf, ownCount, moveNotation, cloneState, warmBearoff, raceWinProb, raceIsExact, raceEquity, gamEquity, gamOut,
  homeBoardPoints, longestPrime, madePointsCount })`, ctx);
const { WHITE, BLACK } = E;

let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; let t = seed ^ (seed >>> 15); t = Math.imul(t, 0x2c1b3c6d) >>> 0; t ^= t >>> 12; return (t >>> 0) / 4294967296; };
const setSeed = s => { seed = s >>> 0; };
const d6 = () => 1 + Math.floor(rnd() * 6);

function candidates(s, c, dice) {
  const tr = E.generateTurns(s, c, dice);
  if (tr.maxLen === 0) return [{ state: s, moves: [], v: 0 }];
  const fs_ = E.uniqueFinalStates(tr);
  const race = E.isRace(s);
  for (const f of fs_) f.v = E.evaluate(f.state, c, race);
  fs_.sort((a, b) => b.v - a.v);
  return fs_;
}
function greedy(s, c, dice) {
  const tr = E.generateTurns(s, c, dice);
  if (tr.maxLen === 0) return s;
  const fs_ = E.uniqueFinalStates(tr);
  if (fs_.length === 1) return fs_[0].state;
  const race = E.isRace(s);
  let best = null, bv = -Infinity;
  for (const f of fs_) { const v = E.evaluate(f.state, c, race); if (v > bv) { bv = v; best = f.state; } }
  return best;
}
/* מחזיר את התוצאה בנקודות מנקודת המבט של who */
function playout(s, toMove, who) {
  let c = toMove;
  for (let t = 0; t < 500; t++) {
    const w = E.winner(s);
    if (w) return (w === who ? 1 : -1) * E.winKind(s, w);
    s = greedy(s, c, [d6(), d6()]);
    c = -c;
  }
  return 0;
}
/* שווי סטטי של c כשתורו להטיל — מה שהמאמן "חושב" */
function staticEq(s, c) {
  if (E.isRace(s)) return E.raceEquity(s, c, true);
  return E.gamEquity(s, c);
}

/* ---- סיווג עמדה מנקודת מבט של מי שתורו (c) ---- */
const inHomeOrOff = (s, c) => { // כמה חיילים של c בבית או בחוץ
  let n = s.off[c];
  for (let i = 0; i < 24; i++) { const k = E.ownCount(s, i, c); if (k && E.pipOf(i, c) <= 6) n += k; }
  return n;
};
const backCount = (s, c) => { // חיילים של c בבית של היריב או על הבר
  let n = s.bar[c];
  for (let i = 0; i < 24; i++) { const k = E.ownCount(s, i, c); if (k && E.pipOf(i, c) >= 19) n += k; }
  return n;
};
const anchorsBack = (s, c) => { let n = 0; for (let i = 0; i < 24; i++) if (E.ownCount(s, i, c) >= 2 && E.pipOf(i, c) >= 19) n++; return n; };

function classify(s, c) {
  const o = -c;
  const pc = E.pipCount(s, c), po = E.pipCount(s, o);
  if (E.isRace(s)) {
    if (E.raceIsExact(s)) return "race-bearoff";
    const behind = pc > po ? c : o;
    if (s.off[behind] === 0 && Math.abs(pc - po) >= 35) return "race-gammonish";
    return "race-long";
  }
  // אחד הצדדים כבר מוריד (כל החיילים בבית/בחוץ חוץ מאולי 1) והשני תקוע מאחור
  for (const x of [c, o]) {
    if (inHomeOrOff(s, x) >= 14 && backCount(s, -x) >= 1 && s.bar[x] === 0) {
      return backCount(s, -x) <= 2 ? "bearoff-vs-straggler" : "bearoff-vs-anchors";
    }
  }
  for (const x of [c, o]) {
    if (s.bar[x] >= 2 || (s.bar[x] >= 1 && E.homeBoardPoints(s, -x) >= 5)) return "blitz/closed-board";
  }
  for (const x of [c, o]) if (anchorsBack(s, x) >= 2 && E.pipCount(s, x) - E.pipCount(s, -x) >= 50) return "backgame";
  if (E.longestPrime(s, c) >= 5 || E.longestPrime(s, o) >= 5) return "prime";
  if (pc + po > 290) return "opening";
  if (Math.abs(pc - po) >= 50) return "lopsided-contact";
  return "middlegame";
}

module.exports = { E, WHITE, BLACK, rnd, setSeed, d6, candidates, greedy, playout, staticEq, classify };
{ const t = Date.now(); while (E.warmBearoff(5000) < 1); if (process.env.VERBOSE) console.log("bearoff db", Date.now() - t, "ms"); }
