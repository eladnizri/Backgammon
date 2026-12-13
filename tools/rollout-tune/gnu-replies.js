const fs = require("fs"), vm = require("vm"), R = "/home/user/Backgammon";
const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"].map(f => fs.readFileSync(R + "/" + f, "utf8")).join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = vm.runInContext(`({ WHITE, BLACK, initialState, cloneState })`, ctx);
const { WHITE, BLACK } = E;
const idx = (p, c) => c === WHITE ? p - 1 : 24 - p;
function step(s, c, a, b) {
  if (a === "bar") s.bar[c]--; else s.points[idx(a, c)] -= c;
  if (b === "off") { s.off[c]++; return; }
  const i = idx(b, c); if (s.points[i] === -c) { s.points[i] = 0; s.bar[-c]++; } s.points[i] += c;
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
const data = JSON.parse(fs.readFileSync("replies.json", "utf8"));
const ops = Object.keys(data);
const HOLD = new Set(ops.filter((_, i) => i % 5 === 2));       // ~20% מהפתיחות לבדיקה
const tr = [], va = [];
for (const op of ops) {
  const start = apply(E.initialState(), BLACK, op.split(": ")[1]);
  for (const [roll, plays] of Object.entries(data[op])) for (const [p, eq, n] of plays) {
    const s = apply(start, WHITE, p);
    const rec = { s: JSON.stringify(s), c: BLACK, cat: "gnu-reply", y: [n[3], n[4], n[5], n[1], n[2]], op };
    (HOLD.has(op) ? va : tr).push(rec);
  }
}
fs.writeFileSync("gnu-train.json", JSON.stringify(tr)); fs.writeFileSync("gnu-val.json", JSON.stringify(va));
fs.writeFileSync("holdout.json", JSON.stringify([...HOLD]));
console.log("train", tr.length, "val", va.length, "held-out openings:", [...HOLD].join(" ; "));
