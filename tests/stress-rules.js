"use strict";
/* השוואת מנוע החוקים מול אורקל עצמאי, בשיטת הסקיל:
   מקרי קצה קודם, אחר כך אקראי עם זרע קבוע, וכל סתירה מצטמצמת
   למקרה הקטן ביותר שעדיין נכשל לפני שמדווחים עליה. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const O = require("./rules-oracle.js");

const ROOT = "/home/user/Backgammon";
const ctx = { console, Math, Float64Array, Float32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "js/rules.js"), "utf8"), ctx);
const { WHITE, BLACK, generateTurns, uniqueFinalStates, stateKey, winKind } =
  vm.runInContext("({WHITE,BLACK,generateTurns,uniqueFinalStates,stateKey,winKind})", ctx);

/* ---- מחולל אקראי עם זרע, לשחזור מלא ---- */
let _seed = 12345;
function srand(s) { _seed = s >>> 0; }
function rnd() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
const ri = n => Math.floor(rnd() * n);

const emptyState = () => ({ points: new Array(24).fill(0), bar: { 1: 0, "-1": 0 }, off: { 1: 0, "-1": 0 } });

/* עמדה אקראית חוקית: 15 חיילים לכל צד, כל נקודה בצבע אחד בלבד */
function randomState(opts = {}) {
  const s = emptyState();
  const spread = opts.spread === undefined ? 24 : opts.spread;
  for (const c of [WHITE, BLACK]) {
    let left = 15;
    const onBar = opts.bar ? ri(3) : (rnd() < 0.15 ? 1 + ri(2) : 0);
    s.bar[c] = Math.min(onBar, left); left -= s.bar[c];
    const off = opts.homeOnly ? ri(10) : (rnd() < 0.25 ? ri(12) : 0);
    s.off[c] = Math.min(off, left); left -= s.off[c];
    let guard = 0;
    while (left > 0 && guard++ < 500) {
      let i;
      if (opts.homeOnly) i = c === WHITE ? ri(6) : 18 + ri(6);
      else i = ri(spread === 24 ? 24 : spread) + (c === WHITE ? 0 : 24 - spread);
      if (i < 0 || i > 23) continue;
      if (s.points[i] * -c > 0) continue;                 // הנקודה של היריב
      const n = Math.min(left, 1 + ri(3));
      s.points[i] += c * n;
      left -= n;
    }
    if (left > 0) { s.off[c] += left; left = 0; }          // גיבוי נדיר
  }
  return s;
}

/* ---- מקרי קצה, לפי הטבלה בסקיל ---- */
function mk(white, black, bar = {}, off = {}) {
  const s = emptyState();
  for (const k in white) s.points[+k] = white[k];
  for (const k in black) s.points[+k] = -black[k];
  s.bar[1] = bar.w || 0; s.bar[-1] = bar.b || 0;
  let w = s.bar[1], b = s.bar[-1];
  for (const v of s.points) { if (v > 0) w += v; else b -= v; }
  s.off[1] = off.w !== undefined ? off.w : 15 - w;
  s.off[-1] = off.b !== undefined ? off.b : 15 - b;
  return s;
}

const EDGE = [
  ["חייל אחד על נקודה 1", mk({ 0: 1 }, { 23: 1 })],
  ["כל החיילים בבית", mk({ 0: 3, 1: 3, 2: 3, 3: 2, 4: 2, 5: 2 }, { 18: 3, 19: 3, 20: 3, 21: 2, 22: 2, 23: 2 })],
  ["חייל על הבר", mk({ 5: 2 }, { 18: 2 }, { w: 1 })],
  ["שני חיילים על הבר", mk({ 5: 2 }, { 18: 2 }, { w: 2 })],
  ["בר מול בית סגור", mk({ 0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 }, { 20: 3 }, { b: 1 })],
  ["בר מול בית פתוח בנקודה אחת", mk({ 0: 2, 1: 2, 2: 2, 3: 2, 5: 2 }, { 20: 3 }, { b: 1 })],
  ["הוצאה — קובייה גדולה מהנקודה", mk({ 0: 2 }, { 23: 2 })],
  ["הוצאה — חור בבית", mk({ 0: 1, 2: 1, 5: 1 }, { 23: 2 })],
  ["כמעט ניצחון", mk({ 0: 1 }, { 18: 2, 19: 2 })],
  ["חסימה מלאה מול חייל בודד", mk({ 0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 }, { 6: 1, 20: 2 })],
  ["חומה של שש", mk({ 6: 2, 7: 2, 8: 2, 9: 2, 10: 2, 11: 2 }, { 23: 2, 22: 2 })],
  ["חייל יחיד לכל צד רחוק", mk({ 23: 1 }, { 0: 1 })],
];

const ALL_DICE = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ALL_DICE.push([a, b]);

/* ---- ההשוואה ---- */
function compare(s, c, dice) {
  const tr = generateTurns(s, c, dice);
  const got = uniqueFinalStates(tr).map(f => stateKey(f.state)).sort();
  const exp = O.legalFinals(s, c, dice);
  const want = exp.states.map(O.key).sort();
  if (tr.maxLen !== exp.max) return { kind: "maxLen", got: tr.maxLen, want: exp.max };
  /* כשאין מהלכים המנוע מחזיר את העמדה עצמה והאורקל רשימה ריקה —
     מוסכמה שונה, לא חוסר הסכמה. די בכך ששניהם אמרו "אפס קוביות". */
  if (exp.max === 0) return null;
  if (got.length !== want.length || got.some((k, i) => k !== want[i])) {
    const onlyGot = got.filter(k => !want.includes(k));
    const onlyWant = want.filter(k => !got.includes(k));
    return { kind: "states", onlyGot, onlyWant, nGot: got.length, nWant: want.length };
  }
  return null;
}

/* ---- מזעור: מורידים חיילים כל עוד הסתירה נשארת ---- */
function minimize(s, c, dice) {
  let best = O.clone(s);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < 24; i++) {
      if (!best.points[i]) continue;
      const t = O.clone(best);
      t.points[i] -= Math.sign(t.points[i]);
      const col = Math.sign(best.points[i]);
      t.off[col] += 1;
      if (compare(t, c, dice)) { best = t; changed = true; }
    }
    for (const col of [1, -1]) {
      if (!best.bar[col]) continue;
      const t = O.clone(best);
      t.bar[col]--; t.off[col]++;
      if (compare(t, c, dice)) { best = t; changed = true; }
    }
  }
  return best;
}

function describe(s) {
  const w = [], b = [];
  for (let i = 0; i < 24; i++) {
    if (s.points[i] > 0) w.push(`${i + 1}:${s.points[i]}`);
    if (s.points[i] < 0) b.push(`${i + 1}:${-s.points[i]}`);
  }
  return `לבן [${w.join(" ")}] bar=${s.bar[1]} off=${s.off[1]}  |  ` +
         `שחור [${b.join(" ")}] bar=${s.bar[-1]} off=${s.off[-1]}`;
}

/* ================= ההרצה, כפונקציה ================= */
/* מחזירה סיכום; קובץ הבדיקות הראשי מוודא שאין סתירות. */
function runStress(randomPerStage = 150) {
  const failures = [];
  let checked = 0;
  const run = (label, s, c, dice) => {
    checked++;
    const bad = compare(s, c, dice);
    if (bad) failures.push({ label, dice, color: c, state: minimize(s, c, dice), detail: bad });
  };
  for (const [label, s] of EDGE) for (const d of ALL_DICE) for (const c of [WHITE, BLACK]) run(label, s, c, d);
  const stages = [{ o: { spread: 8 } }, { o: { homeOnly: true } }, { o: { bar: true } }, { o: {} }];
  for (let i = 0; i < stages.length; i++) {
    srand(20261201 + i * 7919);               /* זרע קבוע — כל כשל ניתן לשחזור */
    for (let t = 0; t < randomPerStage; t++) {
      const s = randomState(stages[i].o);
      const c = rnd() < 0.5 ? WHITE : BLACK;
      run("אקראי", s, c, ALL_DICE[ri(ALL_DICE.length)]);
    }
  }
  return { checked, failures, describe };
}

module.exports = { runStress };
