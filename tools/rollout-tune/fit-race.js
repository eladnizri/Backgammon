const fs = require("fs"), vm = require("vm"), R = "/home/user/Backgammon";
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => fs.readFileSync(R + "/" + f, "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ pipCount, raceWastage, raceCrossovers, raceWinProb, RACE_W, RACE_X })`, ctx);
let D = [];
for (let i = 0; i < 4; i++) D = D.concat(JSON.parse(fs.readFileSync(`race-lab-${i}.json`)));
const F = D.map(d => { const s = JSON.parse(d.s), c = d.c;
  return { ro: d.ro, cur: E.raceWinProb(s, c, true), pm: E.pipCount(s, c), po: E.pipCount(s, -c), wm: E.raceWastage(s, c), wo: E.raceWastage(s, -c), xm: E.raceCrossovers(s, c), xo: E.raceCrossovers(s, -c) }; });
// חצי לאימון, חצי לבדיקה
const tr = F.filter((_, i) => i % 2 === 0), te = F.filter((_, i) => i % 2 === 1);
function pred(f, [k, b, w, x, a]) {
  const my = f.pm + w * f.wm + x * f.xm, op = f.po + w * f.wo + x * f.xo;
  if (my <= 0) return 1; if (op <= 0) return 0;
  return 1 / (1 + Math.exp(-(k / Math.pow(my + op, a)) * (op - my + b)));
}
const loss = (set, P) => set.reduce((t, f) => t + (pred(f, P) - f.ro) ** 2, 0) / set.length;
const rm = (set, g) => Math.sqrt(set.reduce((t, f) => t + (g(f) - f.ro) ** 2, 0) / set.length);
function nm(f, x0, it = 4000) { // Nelder-Mead
  const n = x0.length; let S = [x0]; for (let i = 0; i < n; i++) { const y = x0.slice(); y[i] = y[i] * 1.2 + 0.05; S.push(y); }
  let V = S.map(f);
  for (let k = 0; k < it; k++) {
    const o = V.map((v, i) => i).sort((a, b) => V[a] - V[b]); S = o.map(i => S[i]); V = o.map(i => V[i]);
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const ref = c.map((v, j) => v + (v - S[n][j])), fr = f(ref);
    if (fr < V[0]) { const ex = c.map((v, j) => v + 2 * (v - S[n][j])), fe = f(ex); if (fe < fr) { S[n] = ex; V[n] = fe; } else { S[n] = ref; V[n] = fr; } }
    else if (fr < V[n - 1]) { S[n] = ref; V[n] = fr; }
    else { const co = c.map((v, j) => v + 0.5 * (S[n][j] - v)), fc = f(co); if (fc < V[n]) { S[n] = co; V[n] = fc; } else { for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => S[0][j] + 0.5 * (v - S[0][j])); V[i] = f(S[i]); } } }
  }
  return S[0];
}
console.log("n", F.length, "RACE_W", E.RACE_W, "RACE_X", E.RACE_X);
console.log("current  rmse train", rm(tr, f => f.cur).toFixed(4), "test", rm(te, f => f.cur).toFixed(4));
const P0 = [1.65, 4.5, E.RACE_W, E.RACE_X, 0.5];
const P1 = nm(P => loss(tr, P), P0);
console.log("fit", P1.map(v => +v.toFixed(4)), "rmse train", Math.sqrt(loss(tr, P1)).toFixed(4), "test", Math.sqrt(loss(te, P1)).toFixed(4));
const P2 = nm(P => loss(tr, [P[0], P[1], E.RACE_W, E.RACE_X, 0.5]), [1.65, 4.5]);
console.log("fit k,b only", P2.map(v => +v.toFixed(4)), "test", Math.sqrt(loss(te, [P2[0], P2[1], E.RACE_W, E.RACE_X, 0.5])).toFixed(4));
const Pall = nm(P => loss(F, P), P1);
console.log("fit on all", Pall.map(v => +v.toFixed(4)), "rmse", Math.sqrt(loss(F, Pall)).toFixed(4));
// לפי אורך
const by = {}; for (const f of te) { const b = Math.floor((f.pm + f.po) / 50) * 50; (by[b] ||= []).push(f); }
for (const [b, v] of Object.entries(by)) console.log(" pips", b + "+", "n", v.length, "cur", rm(v, f => f.cur).toFixed(3), "new", rm(v, f => pred(f, P1)).toFixed(3));
const P3 = nm(P => loss(tr, [P[0], P[1], 2, 1, P[2]]), [6, 4.6, 0.8]);
console.log("fit k,b,a with W=2,X=1", P3.map(v => +v.toFixed(4)), "test", Math.sqrt(loss(te, [P3[0], P3[1], 2, 1, P3[2]])).toFixed(4));
for (const [b, v] of Object.entries(by)) console.log(" pips", b + "+", "n", v.length, "W2X1fit", rm(v, f => pred(f, [P3[0], P3[1], 2, 1, P3[2]])).toFixed(3));
