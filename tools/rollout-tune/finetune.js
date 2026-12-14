"use strict";
/* כיוונון עדין של רשת המארסים על עמדות מסומנות ב-rollout.
   node finetune.js train.json val.json out.js [epochs] [lr] [l2anchor] */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.join(__dirname, "..", "..");
/* NET=file מתחיל מרשת אחרת (למשל רשת שהורחבה ב-widen.js) */
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => (f === "js/eval-gammon.js" && process.env.NET) ? fs.readFileSync(process.env.NET, "utf8") : fs.readFileSync(path.join(R, f), "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const { netEncode, _nx, _nz, NET_GAMMON, NET_IN } = vm.runInContext(`({ netEncode, _nx, _nz, NET_GAMMON, NET_IN })`, ctx);
const [trainF, valF, outF] = process.argv.slice(2, 5);
const EPOCHS = +process.argv[5] || 30, LR = +process.argv[6] || 0.002, ANCH = +process.argv[7] || 1e-4;
const d = NET_GAMMON;
if (d.inputs !== NET_IN) throw new Error("expects 196-input net");
const H = d.hidden, NI = d.inputs, NO = 5;
const W = { w1: Float64Array.from(d.w1), b1: Float64Array.from(d.b1), w2: Float64Array.from(d.w2), b2: Float64Array.from(d.b2) };
const W0 = { w1: W.w1.slice(), b1: W.b1.slice(), w2: W.w2.slice(), b2: W.b2.slice() };

function prep(file) {
  return JSON.parse(fs.readFileSync(file, "utf8")).map(r => {
    netEncode(JSON.parse(r.s), r.c);
    const nz = Array.from(_nz), xv = nz.map(k => _nx[k]);
    return { nz: Int32Array.from(nz), xv: Float64Array.from(xv), y: r.y, cat: r.cat || "?" };
  });
}
const train = prep(trainF), val = prep(valF);
console.log("train", train.length, "val", val.length);
const h = new Float64Array(H), out = new Float64Array(NO);
function fwd(ex) {
  for (let j = 0; j < H; j++) {
    let z = W.b1[j]; const row = j * NI;
    for (let t = 0; t < ex.nz.length; t++) z += W.w1[row + ex.nz[t]] * ex.xv[t];
    h[j] = 1 / (1 + Math.exp(-z));
  }
  for (let o = 0; o < NO; o++) { let z = W.b2[o]; const row = o * H; for (let j = 0; j < H; j++) z += W.w2[row + j] * h[j]; out[o] = 1 / (1 + Math.exp(-z)); }
}
const eqOf = p => 2 * p[0] + p[1] + p[2] - p[3] - p[4] - 1;
function report(set, tag) {
  const by = {};
  for (const ex of set) { fwd(ex); const e = eqOf(out) - eqOf(ex.y); const b = by[ex.cat] ||= { n: 0, se: 0 }; b.n++; b.se += e * e; }
  const all = Object.values(by).reduce((a, b) => ({ n: a.n + b.n, se: a.se + b.se }), { n: 0, se: 0 });
  return tag + " rmse(eq) all " + Math.sqrt(all.se / all.n).toFixed(4) + " | " +
    Object.entries(by).sort().map(([k, b]) => `${k}:${Math.sqrt(b.se / b.n).toFixed(3)}`).join(" ");
}
console.log(report(val, "before"));
// Adam
const P = ["w1", "b1", "w2", "b2"];
const M = {}, V = {}, G = {};
for (const p of P) { M[p] = new Float64Array(W[p].length); V[p] = new Float64Array(W[p].length); G[p] = new Float64Array(W[p].length); }
const B = 64; let step = 0;
const dOut = new Float64Array(NO), dh = new Float64Array(H);
for (let ep = 0; ep < EPOCHS; ep++) {
  for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [train[i], train[j]] = [train[j], train[i]]; }
  for (let b0 = 0; b0 < train.length; b0 += B) {
    for (const p of ["b1", "w2", "b2"]) G[p].fill(0);
    const touched = new Set();
    const bs = Math.min(B, train.length - b0);
    for (let k = b0; k < b0 + bs; k++) {
      const ex = train[k]; fwd(ex);
      for (let o = 0; o < NO; o++) dOut[o] = (out[o] - ex.y[o]) / bs;    // cross-entropy
      dh.fill(0);
      for (let o = 0; o < NO; o++) { G.b2[o] += dOut[o]; const row = o * H; for (let j = 0; j < H; j++) { G.w2[row + j] += dOut[o] * h[j]; dh[j] += dOut[o] * W.w2[row + j]; } }
      for (let j = 0; j < H; j++) {
        const g = dh[j] * h[j] * (1 - h[j]); G.b1[j] += g; const row = j * NI;
        for (let t = 0; t < ex.nz.length; t++) { const idx = row + ex.nz[t]; if (!touched.has(idx)) { touched.add(idx); G.w1[idx] = 0; } G.w1[idx] += g * ex.xv[t]; }
      }
    }
    step++;
    const b1c = 1 - Math.pow(0.9, step), b2c = 1 - Math.pow(0.999, step);
    const upd = (p, i, g) => { g += ANCH * (W[p][i] - W0[p][i]); M[p][i] = 0.9 * M[p][i] + 0.1 * g; V[p][i] = 0.999 * V[p][i] + 0.001 * g * g; W[p][i] -= LR * (M[p][i] / b1c) / (Math.sqrt(V[p][i] / b2c) + 1e-8); };
    for (const p of ["b1", "w2", "b2"]) for (let i = 0; i < W[p].length; i++) upd(p, i, G[p][i]);
    for (const idx of touched) upd("w1", idx, G.w1[idx]);
  }
  if (ep % 5 === 4 || ep === EPOCHS - 1) console.log(report(val, "ep" + (ep + 1)));
}
const r = a => Array.from(a, v => Math.round(v * 1e5) / 1e5);
const body = { inputs: NI, outputs: NO, hidden: H, games: d.games, w1: r(W.w1), b1: r(W.b1), w2: r(W.w2), b2: r(W.b2) };
fs.writeFileSync(outF, `"use strict";\n/* משקולות רשת המארסים — אומנה ב-tools/train-gammon.js (${d.games} משחקים) וכוונה על עמדות מסומנות ב-rollout. אין לערוך ביד. */\nvar NET_GAMMON = ${JSON.stringify(body)};\n`);
console.log("saved", outF);
