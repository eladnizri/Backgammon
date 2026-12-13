"use strict";
const L = require("./lib.js"); const { E, WHITE, rnd, setSeed, d6, candidates, classify } = L;
/* node corpus.js [big] — "big": קורפוס שני (v1.0.65), גדול פי 2.5, זרע אחר */
const BIG = process.argv[2] === "big";
setSeed(BIG ? 20261213 : 424242);
const PLAN = BIG
  ? { "bearoff-vs-anchors": 3000, "bearoff-vs-straggler": 2000, "race-gammonish": 1500, "lopsided-contact": 3000,
      "blitz/closed-board": 3000, "prime": 2500, "race-long": 1000, "opening": 1500, "middlegame": 4000, "backgame": 2000, "race-bearoff": 500 }
  : { "bearoff-vs-anchors": 1200, "bearoff-vs-straggler": 1200, "race-gammonish": 1200, "lopsided-contact": 1000,
      "blitz/closed-board": 1000, "prime": 800, "race-long": 800, "opening": 500, "middlegame": 800, "backgame": 300, "race-bearoff": 300 };
const byCat = {};
for (let g = 0; g < (BIG ? 30000 : 6000); g++) {
  let s = E.initialState(), c = rnd() < .5 ? WHITE : -WHITE;
  for (let t = 0; t < 500 && !E.winner(s); t++) {
    const cat = classify(s, c);
    if (PLAN[cat] && rnd() < (BIG && cat === "backgame" ? 1 : 0.35)) (byCat[cat] ||= []).push({ s: JSON.stringify(s), c, cat, g });
    const cs = candidates(s, c, [d6(), d6()]);
    const r = rnd(); const k = r < .8 ? 0 : r < .93 ? 1 : 2;
    s = cs[Math.min(k, cs.length - 1)].state; c = -c;
  }
}
const train = [], val = [];
for (const [cat, n] of Object.entries(PLAN)) {
  const arr = byCat[cat] || [];
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  const pick = arr.slice(0, n);
  const nv = Math.round(pick.length * (BIG ? 0.1 : 0.12));
  val.push(...pick.slice(0, nv)); train.push(...pick.slice(nv));
  console.log(cat, arr.length, "->", pick.length);
}
const pre = BIG ? "ds2" : "ds";
require("fs").writeFileSync(pre + "-train.json", JSON.stringify(train));
require("fs").writeFileSync(pre + "-val.json", JSON.stringify(val));
console.log("train", train.length, "val", val.length);
