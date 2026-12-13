"use strict";
/* node match.js A B games shard nSh — A/B: "engineFile:netFile" */
const fs = require("fs"), vm = require("vm"), path = require("path"), R = path.join(__dirname, "..", "..");
function load(spec) {
  const [eng, net] = spec.split(":");
  const src = [R + "/js/eval-net.js", net, R + "/js/rules.js", eng].map(f => fs.readFileSync(f, "utf8")).join("\n");
  const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const E = vm.runInContext(`({ WHITE, BLACK, initialState, generateTurns, uniqueFinalStates, evaluate, isRace, winner, winKind, warmBearoff })`, ctx);
  while (E.warmBearoff(5000) < 1);
  return E;
}
const [sa, sb, G, shard, nSh] = process.argv.slice(2);
const A = load(sa), B = load(sb);
let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; let t = seed ^ (seed >>> 15); t = Math.imul(t, 0x2c1b3c6d) >>> 0; t ^= t >>> 12; return (t >>> 0) / 4294967296; };
const d6 = () => 1 + Math.floor(rnd() * 6);
function pick(E, s, c, dice) {
  const fs_ = E.uniqueFinalStates(E.generateTurns(s, c, dice));
  if (!fs_.length) return s;
  if (fs_.length === 1) return fs_[0].state;
  const race = E.isRace(s); let best = null, bv = -Infinity;
  for (const f of fs_) { const v = E.evaluate(f.state, c, race); if (v > bv) { bv = v; best = f.state; } }
  return best;
}
/* A משחק לבן אם aWhite; מחזיר נקודות של A */
function game(aWhite, sd) {
  seed = sd;
  let s = A.initialState(), c = 1;
  for (let t = 0; t < 600; t++) {
    const eng = (c === 1) === aWhite ? A : B;
    s = pick(eng, s, c, [d6(), d6()]);
    const w = A.winner(s);
    if (w) { const k = A.winKind(s, w); return ((w === 1) === aWhite ? 1 : -1) * k; }
    c = -c;
  }
  return 0;
}
let sum = 0, sq = 0, n = 0;
for (let g = +shard; g < +G; g += +nSh) {
  const r = (game(true, 77 + g * 131) + game(false, 77 + g * 131)) / 2;   // אותן קוביות, צדדים מוחלפים
  sum += r; sq += r * r; n++;
}
console.log(JSON.stringify({ sum, sq, n }));
