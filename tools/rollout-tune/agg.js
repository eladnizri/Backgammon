const fs = require("fs");
const A = [], B = [];
for (let i = 0; i < 4; i++) { if (!fs.existsSync(`out-${i}.json`)) continue; const o = JSON.parse(fs.readFileSync(`out-${i}.json`)); A.push(...o.A); B.push(...o.B); }
const cats = [...new Set(A.map(x => x.cat))];
const rows = [];
for (const c of cats) {
  const a = A.filter(x => x.cat === c), b = B.filter(x => x.cat === c);
  const err = a.map(x => x.st - x.ro);
  const bias = err.reduce((p, q) => p + q, 0) / err.length;
  const mse = err.reduce((p, q) => p + q * q, 0) / err.length - a.reduce((p, q) => p + q.se * q.se, 0) / a.length;
  const big = b.filter(x => x.loss > 2 * x.dse + 0.02);
  rows.push({ cat: c, nA: a.length, bias: bias.toFixed(3), rmse: Math.sqrt(Math.max(0, mse)).toFixed(3),
    nB: b.length, avgLoss: (b.reduce((p, q) => p + q.loss, 0) / b.length).toFixed(3), wrongPct: (big.length / b.length * 100).toFixed(0) + "%",
    bigLoss: big.length ? (big.reduce((p, q) => p + q.loss, 0) / big.length).toFixed(3) : "-" });
}
rows.sort((x, y) => y.rmse - x.rmse);
console.table(rows);
