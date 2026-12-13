"use strict";
const fs = require("fs"), vm = require("vm"), R = "/home/user/Backgammon";
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => fs.readFileSync(R + "/" + f, "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ WHITE, BLACK, pipCount, ownCount, pipOf, isRace, raceIsExact, raceEquity, raceWinProb, rateCubeOffer, rateCubeTake, cubeProb, warmBearoff })`, ctx);
while (E.warmBearoff(5000) < 1);
const { sample } = JSON.parse(fs.readFileSync("../res/corpus.json", "utf8"));
function keith(s, c) {
  let k = E.pipCount(s, c);
  const n = p => { for (let i = 0; i < 24; i++) if (E.pipOf(i, c) === p) return E.ownCount(s, i, c); return 0; };
  k += 2 * Math.max(0, n(1) - 1) + Math.max(0, n(2) - 1) + Math.max(0, n(3) - 3);
  for (const p of [4, 5, 6]) if (!n(p)) k += 1;
  return k;
}
const rows = []; let agreeD = 0, agreeT = 0, n = 0;
const conf = { "D/T": {}, "D/P": {}, "ND/T": {} };
for (const cat of ["race-long", "race-bearoff", "race-gammonish"]) for (const { s: ss, c } of sample[cat]) {
  const s = JSON.parse(ss);
  // Keith אינו מטפל במארסים: רק עמדות שבהן סיכויי המארס זניחים
  if (Math.abs(E.raceEquity(s, c, true) - (2 * E.raceWinProb(s, c, true) - 1)) > 0.01) continue;
  const kr = keith(s, c) * 8 / 7, ko = keith(s, -c), diff = kr - ko;
  const kD = diff <= 4, kT = diff >= 2;
  const kAct = !kD ? "ND/T" : kT ? "D/T" : "D/P";
  const eD = E.rateCubeOffer(s, c, 0, 1, true).right;
  const eT = E.rateCubeTake(s, -c, 1, true).right;
  const eAct = !eD ? "ND/T" : eT ? "D/T" : "D/P";
  // מקרים ברורים: רחוקים מספי Keith ביותר מ-1.5 פיפ
  const clear = Math.abs(diff - 4) > 1.5 && Math.abs(diff - 2) > 1.5;
  n++;
  conf[kAct][eAct] = (conf[kAct][eAct] || 0) + 1;
  rows.push({ kAct, eAct, diff: +diff.toFixed(1), p: +E.cubeProb(s, c, true).toFixed(3), pips: E.pipCount(s, c) + "/" + E.pipCount(s, -c), exact: E.raceIsExact(s), clear });
}
console.log("positions", n);
console.log("rows = Keith, cols = engine:", JSON.stringify(conf));
const dis = rows.filter(r => r.kAct !== r.eAct);
console.log("disagree", dis.length, `(${(dis.length / n * 100).toFixed(1)}%)`, "| clear-cut disagreements", dis.filter(r => r.clear).length);
console.table(dis.filter(r => r.clear).slice(0, 15));
// הסתברות שבה המנוע מכפיל / מקבל
const dbl = rows.filter(r => r.eAct !== "ND/T").map(r => r.p).sort(); const nd = rows.filter(r => r.eAct === "ND/T").map(r => r.p).sort();
console.log("engine: min p doubled", dbl[0], "| max p not doubled", nd[nd.length - 1]);
// אימות בסימולציה: הסתברות ניצחון אמיתית של מי שתורו
const L = require("../res/lib.js");
function roP(s, c, N) { let w = 0; for (let g = 0; g < N; g++) { L.setSeed(31 * g + 7); const r = L.playout(L.E.cloneState(s), c, c); if (r > 0) w++; } return w / N; }
const chk = [];
for (const cat of ["race-long", "race-bearoff", "race-gammonish"]) for (const { s: ss, c } of sample[cat]) {
  const s = JSON.parse(ss);
  if (Math.abs(E.raceEquity(s, c, true) - (2 * E.raceWinProb(s, c, true) - 1)) > 0.01) continue;
  const kr = keith(s, c) * 8 / 7, ko = keith(s, -c), diff = kr - ko;
  const eD = E.rateCubeOffer(s, c, 0, 1, true).right;
  if ((diff > 5.5 && eD) || (diff < 2.5 && !eD && E.cubeProb(s, c, true) < 0.999)) chk.push({ s, c, diff, p: E.cubeProb(s, c, true), exact: E.raceIsExact(s), pips: E.pipCount(s, c) + "/" + E.pipCount(s, -c) });
}
console.log("checking", chk.length);
for (const x of chk.slice(0, 14)) console.log(x.pips, "keithDiff", x.diff.toFixed(1), "engine p", x.p.toFixed(3), "exactDB", x.exact, "rollout p", roP(x.s, x.c, 1500).toFixed(3));
