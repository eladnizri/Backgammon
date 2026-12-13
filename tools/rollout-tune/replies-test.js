"use strict";
const fs = require("fs"), vm = require("vm"), R = "/home/user/Backgammon";
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => (f === "js/eval-gammon.js" && process.env.NET) ? fs.readFileSync(process.env.NET, "utf8") : fs.readFileSync(R + "/" + f, "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ WHITE, BLACK, initialState, cloneState, generateTurns, uniqueFinalStates, rateTurn, stateKey, warmBearoff, chooseAiTurn })`, ctx);
const { WHITE, BLACK } = E;
const data = JSON.parse(fs.readFileSync("replies.json", "utf8"));
/* מזיז חייל של c מנקודה a לנקודה b (מספור מנקודת המבט של c) */
const idx = (p, c) => c === WHITE ? p - 1 : 24 - p;
function step(s, c, a, b) {
  if (a === "bar") s.bar[c]--; else s.points[idx(a, c)] -= c;
  if (b === "off") { s.off[c]++; return; }
  const i = idx(b, c);
  if (s.points[i] === -c) { s.points[i] = 0; s.bar[-c]++; }
  s.points[i] += c;
}
function apply(s, c, txt) {
  s = E.cloneState(s);
  for (let tok of txt.split(/,\s*/)) {
    let n = 1; const m = tok.match(/\((\d)\)$/); if (m) { n = +m[1]; tok = tok.replace(/\(\d\)$/, ""); }
    const pts = tok.replace(/\*/g, "").split("/").map(x => x === "bar" ? "bar" : x === "off" ? "off" : +x);
    for (let k = 0; k < n; k++) for (let j = 0; j + 1 < pts.length; j++) step(s, c, pts[j], pts[j + 1]);
  }
  return s;
}
let n = 0, agree = 0, lossSum = 0, unlisted = 0, scoreOfBest = [], rows = [];
const ONLY = process.env.HOLD ? new Set(JSON.parse(fs.readFileSync("holdout.json", "utf8"))) : null;
for (const [op, blocks] of Object.entries(data)) {
  if (ONLY && !ONLY.has(op)) continue;
  const opPlay = op.split(": ")[1];
  const start = apply(E.initialState(), BLACK, opPlay);
  for (const [roll, plays] of Object.entries(blocks)) {
    const dice = [+roll[0], +roll[1]];
    const finals = E.uniqueFinalStates(E.generateTurns(start, WHITE, dice));
    const keyOf = new Map(finals.map(f => [E.stateKey(f.state), f]));
    const ro = plays.map(([p, eq]) => ({ p, eq, f: keyOf.get(E.stateKey(apply(start, WHITE, p))) }));
    if (ro.some(x => !x.f)) { console.log("NOMATCH", op, roll, ro.filter(x => !x.f).map(x => x.p)); continue; }
    const best = ro[0];
    const r = E.rateTurn(start, WHITE, dice, best.f.state);
    n++;
    scoreOfBest.push(r.score);
    let loss = 0, pick = best.p;
    if (r.bestMoves) {
      const tr = E.generateTurns(start, WHITE, dice);
      // מצב היעד של המהלך שהמאמן ממליץ עליו
      let s = start; for (const m of r.bestMoves) s = vm.runInContext("applyMove", ctx)(s, WHITE, m).state;
      const hit = ro.find(x => E.stateKey(x.f.state) === E.stateKey(s));
      if (hit) { loss = best.eq - hit.eq; pick = hit.p; } else { loss = 0.05; unlisted++; pick = "(לא ברשימה)"; }
    }
    if (loss <= 0.0001) agree++;
    lossSum += loss;
    rows.push({ op, roll, best: best.p, coach: pick, loss: +loss.toFixed(3), scoreOfBest: r.score });
  }
}
rows.sort((a, b) => b.loss - a.loss);
console.log(`positions ${n} | coach agrees with rollout best: ${agree} (${(agree / n * 100).toFixed(1)}%) | avg loss ${(lossSum / n).toFixed(4)} | coach's pick not in list (>0.05 worse): ${unlisted}`);
const sc = scoreOfBest; console.log("score coach gives the rollout-best play: avg", (sc.reduce((a, b) => a + b, 0) / sc.length).toFixed(1), "| <90:", sc.filter(x => x < 90).length, "| <70:", sc.filter(x => x < 70).length);
const big = rows.filter(r => r.loss >= 0.02);
console.log("loss>=0.02:", big.length); if (!process.env.QUIET) console.table(rows.slice(0, 25));
fs.writeFileSync("replies-result.json", JSON.stringify(rows));
