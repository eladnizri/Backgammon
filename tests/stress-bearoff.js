"use strict";
/* אורקל למסד ההוצאה.
   המסד שבמנוע מייצג עמדה כמספר שלם עם ארבעה ביטים לנקודה, ומייצר
   מהלכים בחשבון ביטים משלו. האורקל כאן עושה את אותו חישוב אבל
   בדרך אחרת לגמרי: הוא בונה לוח מלא, מפעיל עליו את generateTurns
   של מנוע החוקים — זה שכבר אומת מול אורקל עצמאי — וסופר במערכים
   רגילים בלי שום אריזה. אם האריזה שגויה, כאן זה ייראה. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const ctx = { console, Math, Float64Array, Float32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx);
vm.runInContext(["js/eval-net.js", "js/rules.js", "js/engine.js"]
  .map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n"), ctx);
const E = vm.runInContext(`({WHITE,BLACK,generateTurns,uniqueFinalStates,boDist,boEncode,
  boAt,warmBearoff,BO_MAX,boRaceP,raceWinProb})`, ctx);

/* ---- בניית לוח מלא מעמדה חד-צדדית ----
   היריב מוצב רחוק ככל האפשר כדי שלא יהיה שום מגע. */
function boardOf(counts) {
  const s = { points: new Array(24).fill(0), bar: { 1: 0, "-1": 0 }, off: { 1: 0, "-1": 0 } };
  let total = 0;
  for (let p = 1; p <= 6; p++) { s.points[p - 1] = counts[p - 1]; total += counts[p - 1]; }
  s.off[1] = 15 - total;
  s.points[23] = -2; s.points[22] = -2; s.off[-1] = 11;     // שחור רחוק, בלי מגע
  return s;
}
const countsOf = s => [0, 1, 2, 3, 4, 5].map(i => Math.max(0, s.points[i]));
const keyOf = c => c.join(",");

/* ---- האורקל: התפלגות מספר התורות, במערכים רגילים ---- */
const MAXK = 30;
const memoDist = new Map(), memoExp = new Map();

function oracleDist(counts) {
  const k = keyOf(counts);
  const hit = memoDist.get(k);
  if (hit) return hit;
  const out = new Array(MAXK).fill(0);
  if (counts.every(n => n === 0)) { out[0] = 1; memoDist.set(k, out); memoExp.set(k, 0); return out; }

  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      const w = (d1 === d2 ? 1 : 2) / 36;
      /* כל העמדות אחרי ההטלה, דרך מנוע החוקים המאומת */
      const finals = E.uniqueFinalStates(E.generateTurns(boardOf(counts), 1, [d1, d2]));
      const cands = finals.length ? finals.map(f => countsOf(f.state)) : [counts.slice()];
      let best = cands[0], bestE = Infinity;
      for (const c of cands) {
        const e = oracleExp(c);
        if (e < bestE) { bestE = e; best = c; }
      }
      const sub = oracleDist(best);
      for (let i = 0; i + 1 < MAXK; i++) out[i + 1] += w * sub[i];
      out[MAXK - 1] += w * sub[MAXK - 1];
    }
  }
  memoDist.set(k, out);
  let e = 0;
  for (let i = 0; i < MAXK; i++) e += i * out[i];
  memoExp.set(k, e);
  return out;
}
function oracleExp(counts) {
  const k = keyOf(counts);
  if (memoExp.has(k)) return memoExp.get(k);
  oracleDist(counts);
  return memoExp.get(k);
}

/* ---- ההשוואה ---- */
function engineDist(counts) {
  let v = 0;
  for (let p = 1; p <= 6; p++) v += counts[p - 1] << (4 * (p - 1));
  return E.boDist(v);
}

function compare(counts) {
  const a = oracleDist(counts), b = engineDist(counts);
  let maxDiff = 0, at = -1;
  for (let i = 0; i < Math.min(MAXK, E.BO_MAX); i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > maxDiff) { maxDiff = d; at = i; }
  }
  let sa = 0, sb = 0;
  for (let i = 0; i < MAXK; i++) sa += a[i];
  for (let i = 0; i < E.BO_MAX; i++) sb += b[i];
  return { maxDiff, at, sumOracle: sa, sumEngine: sb,
           expOracle: oracleExp(counts),
           expEngine: (() => { let e = 0; for (let i = 0; i < E.BO_MAX; i++) e += i * b[i]; return e; })() };
}

/* ---- מחולל עם זרע ---- */
let _s = 777;
const rnd = () => { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; };
const ri = n => Math.floor(rnd() * n);
function randomCounts(total) {
  const c = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < total; i++) c[ri(6)]++;
  return c;
}

/* ================= ההרצה, כפונקציה ================= */
/* המסד שומר ב-Float32 כדי לחסוך זיכרון (5.4MB במקום 11), והאורקל
   עובד ב-Float64. דיוק Float32 ליד 1.0 הוא כ-1.2e-7, ולכן הסף הוא
   1e-5 — הדוק פי מאה מכל שגיאה שיכולה להשפיע על ההסתברות. */
const TOL = 1e-5;

const EDGE = [
  ["חייל אחד על נקודה 1", [1, 0, 0, 0, 0, 0]],
  ["חייל אחד על נקודה 6", [0, 0, 0, 0, 0, 1]],
  ["שניים על נקודה 1", [2, 0, 0, 0, 0, 0]],
  ["אחד על כל נקודה", [1, 1, 1, 1, 1, 1]],
  ["כולם על נקודה 6", [0, 0, 0, 0, 0, 7]],
  ["כולם על נקודה 1", [7, 0, 0, 0, 0, 0]],
  ["חור באמצע", [2, 0, 2, 0, 2, 0]],
  ["פירמידה", [3, 2, 1, 1, 0, 0]],
];

function runBearoffStress(perSize = 12, maxTotal = 6) {
  /* אין צורך לחמם את כל המסד: עמדות קטנות מחושבות על פי דרישה,
     והחימום המלא עולה ארבע שניות שאין להן תועלת כאן. */
  const failures = [];
  let checked = 0, worst = 0;
  const check = (name, c) => {
    checked++;
    const r = compare(c);
    if (r.maxDiff > worst) worst = r.maxDiff;
    if (r.maxDiff > TOL || Math.abs(r.sumEngine - 1) > 1e-5) failures.push({ name, counts: c, ...r });
  };
  for (const [name, c] of EDGE) check(name, c);
  for (let total = 1; total <= maxTotal; total++) {
    for (let t = 0; t < perSize; t++) check("אקראי", randomCounts(total));
  }
  return { checked, failures, worst, TOL };
}

module.exports = { runBearoffStress };
