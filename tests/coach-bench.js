"use strict";
/* בדיקת המאמן מול GNUbg: node tests/coach-bench.js [--write]
   500 החלטות ממשחקים מדומים (שחקנים ברמות שונות), מכל סוגי העמדות.
   לכל החלטה נשמר השווי של GNUbg 2-ply (cubeless, money) ל-16 המהלכים
   המובילים ולמהלך שנבחר. הבדיקה מריצה את rateTurn כמו באפליקציה ומשווה.
   נכשלת אם מדד כלשהו גרוע מהבסיס השמור יותר מהסובלנות. --write שומר בסיס חדש. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..");
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => fs.readFileSync(path.join(R, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Uint16Array, Uint32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ generateTurns, uniqueFinalStates, rateTurn, stateKey, moveNotation, warmBearoff })`, ctx);
while (E.warmBearoff(5000) < 1) {}

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data/coach-bench.json"), "utf8"));
const BASE = path.join(__dirname, "data/coach-bench-baseline.json");
const rows = [];
const t0 = Date.now();
for (const d of data) {
  const finals = E.uniqueFinalStates(E.generateTurns(d.s, d.c, d.dice));
  const chosen = finals.find(f => E.stateKey(f.state) === d.ck);
  const rt = E.rateTurn(d.s, d.c, d.dice, chosen.state);
  let recKey = d.ck;
  if (rt.bestMoves) {
    const n = E.moveNotation(rt.bestMoves, d.c);
    const f = finals.find(x => E.moveNotation(x.moves, d.c) === n);
    if (f) recKey = E.stateKey(f.state);
  }
  const vals = Object.values(d.eq), best = Math.max(...vals), worst = Math.min(...vals);
  const known = recKey in d.eq;
  rows.push({ cat: d.cat, score: rt.score, cLoss: 2 * rt.probLoss, gLoss: Math.max(0, best - d.eq[d.ck]),
              recLoss: Math.max(0, best - (known ? d.eq[recKey] : worst)), known });
}
const ms = (Date.now() - t0) / data.length;
const frac = f => rows.filter(f).length / rows.length;
const mid = rows.filter(r => r.gLoss >= 0.04 && r.gLoss < 0.16);
const M = {
  same_best: frac(r => r.recLoss <= 0.002),
  rec_bad: frac(r => r.recLoss >= 0.04),
  rec_loss: rows.reduce((t, r) => t + r.recLoss, 0) / rows.length,
  missed_mid: mid.filter(r => r.cLoss < 0.01).length / mid.length,     // טעות 0.04-0.16 שהמאמן לא ראה בכלל
  false_mistake: frac(r => r.score < 40 && r.gLoss < 0.04),            // "טעות" על מהלך תקין
  harsh: frac(r => r.score < 70 && r.gLoss < 0.02),
  pr_ratio: rows.reduce((t, r) => t + r.cLoss, 0) / rows.reduce((t, r) => t + r.gLoss, 0),
};
/* כיוון "טוב": גבוה או נמוך, וסובלנות לרעש קטן */
const DIR = { same_best: [+1, 0.01], rec_bad: [-1, 0.01], rec_loss: [-1, 0.001], missed_mid: [-1, 0.02],
              false_mistake: [-1, 0.005], harsh: [-1, 0.005], pr_ratio: [0, 0.05] };
console.log(`בדיקת המאמן מול GNUbg — ${rows.length} החלטות, ${ms.toFixed(0)}ms להחלטה`);
const cats = [...new Set(rows.map(r => r.cat))];
for (const c of cats) {
  const rs = rows.filter(r => r.cat === c);
  const mm = rs.filter(r => r.gLoss >= 0.04 && r.gLoss < 0.16);
  console.log(`  ${c.padEnd(22)} n=${String(rs.length).padStart(3)}  אותו מהלך ${(100 * rs.filter(r => r.recLoss <= 0.002).length / rs.length).toFixed(0).padStart(3)}%  פספס ${mm.length ? (100 * mm.filter(r => r.cLoss < 0.01).length / mm.length).toFixed(0) : "-"}%`);
}
let failed = 0;
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, "utf8")) : null;
for (const [k, v] of Object.entries(M)) {
  const [dir, tol] = DIR[k];
  let ok = true, b = base && base[k];
  if (b != null) ok = dir > 0 ? v >= b - tol : dir < 0 ? v <= b + tol : Math.abs(v - b) <= tol;
  if (!ok) failed++;
  console.log(`  ${ok ? "✓" : "✗"} ${k.padEnd(14)} ${v.toFixed(4)}${b != null ? `  (בסיס ${b.toFixed(4)})` : ""}`);
}
if (process.argv.includes("--write")) { fs.writeFileSync(BASE, JSON.stringify(M, null, 1) + "\n"); console.log("נשמר בסיס חדש"); }
console.log(failed ? `✗ ${failed} מדדים נסוגו` : "בדיקת המאמן עברה ✓");
process.exit(failed ? 1 : 0);
