"use strict";
/* node evalcat.js shard nShards KA NA KB NB */
const L = require("./lib.js"); const { E, setSeed, d6, candidates, playout, staticEq } = L;
const [shard, nSh, KA, NA, KB, NB] = process.argv.slice(2).map(Number);
const { sample } = JSON.parse(require("fs").readFileSync("corpus.json", "utf8"));
const out = { A: [], B: [] };
for (const [cat, arr] of Object.entries(sample)) {
  // A: דיוק הערכת עמדה
  for (let i = shard; i < Math.min(KA, arr.length); i += nSh) {
    const s = JSON.parse(arr[i].s), c = arr[i].c;
    const st = staticEq(s, c);
    let sum = 0, sq = 0;
    for (let g = 0; g < NA; g++) { setSeed(9001 * (g + 1) + i); const r = playout(E.cloneState(s), c, c); sum += r; sq += r * r; }
    const m = sum / NA;
    out.A.push({ cat, st, ro: m, se: Math.sqrt(Math.max(0, sq / NA - m * m) / NA) });
  }
  // B: דיוק החלטות
  for (let i = shard; i < Math.min(KB, arr.length); i += nSh) {
    const s = JSON.parse(arr[(i + 200) % arr.length].s), c = arr[(i + 200) % arr.length].c;
    setSeed(777 + i * 31);
    const dice = [d6(), d6()];
    const cs = candidates(s, c, dice).slice(0, 4);
    if (cs.length < 2) { i -= 0; continue; }
    const res = cs.map(f => {
      let sum = 0; const v = [];
      for (let g = 0; g < NB; g++) { setSeed(5003 * (g + 1) + i); const r = playout(E.cloneState(f.state), -c, c); v.push(r); sum += r; }
      return { v, m: sum / NB, net: f.v, mv: E.moveNotation(f.moves, c) };
    });
    const best = res.reduce((a, b) => b.m > a.m ? b : a);
    const d = best.v.map((x, k) => x - res[0].v[k]);
    const dm = d.reduce((a, b) => a + b, 0) / NB;
    const dse = Math.sqrt(d.reduce((a, b) => a + (b - dm) ** 2, 0) / NB / NB);
    out.B.push({ cat, loss: best.m - res[0].m, dse, netGap: res[0].net - best.net, pos: arr[(i + 200) % arr.length].s, c, dice, netMove: res[0].mv, roMove: best.mv });
  }
  console.error(shard, cat, "done");
}
require("fs").writeFileSync(`out-${shard}.json`, JSON.stringify(out));
