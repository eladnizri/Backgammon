"use strict";
// node train.js out.js H FX(0|1) EPOCHS LR data1.jsonl [data2 ...]
const fs = require("fs"), vm = require("vm");
const E = require("./eng.js");
const { netEncode, _nx, _nz, netFeatures, NET_IN } = vm.runInContext("({ netEncode, _nx, _nz, netFeatures, NET_IN })", E.ctx);
const [outF, Hs, FXs, EPs, LRs, ...files] = process.argv.slice(2);
const H = +Hs, FX = +FXs ? 17 : 0, EPOCHS = +EPs, LR0 = +LRs, NI = NET_IN + FX, NO = 5;
const W_RACE = +(process.env.W_RACE || 1);
function toState(g) {
  const points = new Array(24).fill(0);
  let a = 0, b = 0;
  for (let k = 0; k < 24; k++) { if (g[1][k]) { points[k] += g[1][k]; a += g[1][k]; } if (g[0][k]) { points[23 - k] -= g[0][k]; b += g[0][k]; } }
  a += g[1][24]; b += g[0][24];
  return { points, bar: { 1: g[1][24], [-1]: g[0][24] }, off: { 1: 15 - a, [-1]: 15 - b } };
}
// load
let rows = [];
for (const f of files) for (const line of fs.readFileSync(f, "utf8").split("\n")) if (line) rows.push(line);
const N = rows.length;
const off = new Int32Array(N + 1), Y = new Float32Array(N * NO), F = new Float32Array(N * Math.max(FX, 1)), isRace = new Uint8Array(N), tag = new Uint8Array(N);
const idxL = [], valL = [];
let p = 0;
for (let n = 0; n < N; n++) {
  const r = JSON.parse(rows[n]); rows[n] = null;
  const s = toState(r.g);
  netEncode(s, 1);
  off[n] = p;
  for (const k of _nz) { idxL.push(k); valL.push(_nx[k]); p++; }
  if (FX) { netFeatures(s, 1, _nx, NET_IN); for (let k = 0; k < FX; k++) F[n * FX + k] = _nx[NET_IN + k]; }
  for (let o = 0; o < NO; o++) Y[n * NO + o] = r.y[o];
  isRace[n] = E.isRace(s) ? 1 : 0; tag[n] = r.t === "c" ? 1 : 0;
}
off[N] = p; rows = null;
const IDX = Uint8Array.from(idxL), VAL = Float32Array.from(valL);
console.log("loaded", N, "nnz/ex", (p / N).toFixed(1), "race", isRace.reduce((a, b) => a + b, 0));
// split
const order = new Int32Array(N); for (let i = 0; i < N; i++) order[i] = i;
let sd = 12345; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
const NV = Math.min(30000, Math.floor(N * 0.03)), val = order.slice(0, NV), tr = order.slice(NV);
// params
const w1 = new Float32Array(H * NI), b1 = new Float32Array(H), w2 = new Float32Array(NO * H), b2 = new Float32Array(NO);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
for (let i = 0; i < w1.length; i++) w1[i] = gauss() * 0.15;
for (let i = 0; i < w2.length; i++) w2[i] = gauss() * 0.15;
const P = [w1, b1, w2, b2], M = P.map(a => new Float32Array(a.length)), V = P.map(a => new Float32Array(a.length)), G = P.map(a => new Float32Array(a.length));
const h = new Float32Array(H), out = new Float32Array(NO), dh = new Float32Array(H), dO = new Float32Array(NO);
function fwd(n) {
  const a = off[n], e = off[n + 1];
  for (let j = 0; j < H; j++) {
    let z = b1[j]; const row = j * NI;
    for (let t = a; t < e; t++) z += w1[row + IDX[t]] * VAL[t];
    for (let k = 0; k < FX; k++) z += w1[row + NET_IN + k] * F[n * FX + k];
    h[j] = 1 / (1 + Math.exp(-z));
  }
  for (let o = 0; o < NO; o++) { let z = b2[o]; const row = o * H; for (let j = 0; j < H; j++) z += w2[row + j] * h[j]; out[o] = 1 / (1 + Math.exp(-z)); }
}
const eq = (q, i) => 2 * q[i] + q[i + 1] + q[i + 2] - q[i + 3] - q[i + 4] - 1;
function report(tagS) {
  let se = 0, sw = 0, n = 0, seC = 0, nC = 0, seR = 0, nR = 0;
  for (const i of val) { fwd(i); const d = eq(out, 0) - eq(Y, i * NO), dw = out[0] - Y[i * NO]; se += d * d; sw += dw * dw; n++; if (tag[i]) { seC += d * d; nC++; } if (isRace[i]) { seR += d * d; nR++; } }
  console.log(tagS, "val rmse eq", Math.sqrt(se / n).toFixed(4), "win", Math.sqrt(sw / n).toFixed(4), "cands", Math.sqrt(seC / nC).toFixed(4), "race", Math.sqrt(seR / Math.max(nR, 1)).toFixed(4));
}
const B = 128; let step = 0;
const touched = new Uint8Array(NI);
for (let ep = 0; ep < EPOCHS; ep++) {
  const lr = LR0 * (ep < EPOCHS * 0.6 ? 1 : ep < EPOCHS * 0.85 ? 0.3 : 0.1);
  for (let i = tr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = tr[i]; tr[i] = tr[j]; tr[j] = t; }
  const t0 = Date.now();
  for (let b0 = 0; b0 < tr.length; b0 += B) {
    const bs = Math.min(B, tr.length - b0);
    G[1].fill(0); G[2].fill(0); G[3].fill(0); touched.fill(0);
    for (let k = 0; k < FX; k++) { touched[NET_IN + k] = 1; for (let j = 0; j < H; j++) G[0][j * NI + NET_IN + k] = 0; }
    for (let k = b0; k < b0 + bs; k++) {
      const n = tr[k]; fwd(n);
      const wt = (isRace[n] ? W_RACE : 1) / bs;
      for (let o = 0; o < NO; o++) dO[o] = (out[o] - Y[n * NO + o]) * wt;
      dh.fill(0);
      for (let o = 0; o < NO; o++) { G[3][o] += dO[o]; const row = o * H; for (let j = 0; j < H; j++) { G[2][row + j] += dO[o] * h[j]; dh[j] += dO[o] * w2[row + j]; } }
      const a = off[n], e = off[n + 1];
      for (let t = a; t < e; t++) if (!touched[IDX[t]]) { touched[IDX[t]] = 1; for (let j = 0; j < H; j++) G[0][j * NI + IDX[t]] = 0; }
      for (let j = 0; j < H; j++) {
        const g = dh[j] * h[j] * (1 - h[j]); G[1][j] += g; const row = j * NI;
        for (let t = a; t < e; t++) G[0][row + IDX[t]] += g * VAL[t];
        for (let k = 0; k < FX; k++) G[0][row + NET_IN + k] += g * F[n * FX + k];
      }
    }
    step++;
    const c1 = 1 - Math.pow(0.9, step), c2 = 1 - Math.pow(0.999, step);
    const upd = (pi, i) => { const g = G[pi][i]; M[pi][i] = 0.9 * M[pi][i] + 0.1 * g; V[pi][i] = 0.999 * V[pi][i] + 0.001 * g * g; P[pi][i] -= lr * (M[pi][i] / c1) / (Math.sqrt(V[pi][i] / c2) + 1e-8); };
    for (let pi = 1; pi < 4; pi++) for (let i = 0; i < P[pi].length; i++) upd(pi, i);
    // lazy Adam on w1: only touched columns
    for (let col = 0; col < NI; col++) if (touched[col]) for (let j = 0; j < H; j++) upd(0, j * NI + col);
  }
  report(`ep${ep + 1} (${((Date.now() - t0) / 1000).toFixed(0)}s, lr ${lr})`);
  save();
}
function save() {
  const r = a => Array.from(a, v => Math.round(v * 1e5) / 1e5);
  const body = { inputs: NI, outputs: NO, hidden: H, games: 0, w1: r(w1), b1: r(b1), w2: r(w2), b2: r(b2) };
  fs.writeFileSync(outF, `"use strict";\nvar NET_GAMMON = ${JSON.stringify(body)};\n`);
}
