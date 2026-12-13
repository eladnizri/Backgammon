"use strict";
const L = require("./lib.js"); const { E, WHITE, rnd, setSeed, d6, candidates, classify } = L;
setSeed(424242);
const PLAN = { "bearoff-vs-anchors": 1200, "bearoff-vs-straggler": 1200, "race-gammonish": 1200, "lopsided-contact": 1000,
  "blitz/closed-board": 1000, "prime": 800, "race-long": 800, "opening": 500, "middlegame": 800, "backgame": 300, "race-bearoff": 300 };
const byCat = {};
for (let g = 0; g < 6000; g++) {
  let s = E.initialState(), c = rnd() < .5 ? WHITE : -WHITE;
  for (let t = 0; t < 500 && !E.winner(s); t++) {
    const cat = classify(s, c);
    if (PLAN[cat] && rnd() < 0.35) (byCat[cat] ||= []).push({ s: JSON.stringify(s), c, cat, g });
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
  const nv = Math.round(n * 0.12);
  val.push(...pick.slice(0, nv)); train.push(...pick.slice(nv));
  console.log(cat, arr.length, "->", pick.length);
}
require("fs").writeFileSync("ds-train.json", JSON.stringify(train));
require("fs").writeFileSync("ds-val.json", JSON.stringify(val));
console.log("train", train.length, "val", val.length);
