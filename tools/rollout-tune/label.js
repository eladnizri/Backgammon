"use strict";
/* node label.js shard nShards in.json out.json N
   in.json: [{s, c}] → out: [{s, c, y:[5], n}] כאשר y הם חמשת הפלטים המצטברים
   מנקודת מבט של c שתורו להטיל */
const L = require("./lib.js"); const { E, setSeed, d6 } = L;
/* מדיניות המשחק: כמו המנוע, אבל במירוץ שבו מארס עוד אפשרי — ההסתברות
   המדויקת של המירוץ ועוד המארסים מהרשת (אחרת המדיניות עיוורת למארס) */
function val(s, c, race) {
  if (s.off[c] === 15) return E.winKind(s, c);
  if (E.isRace(s) && (s.off[c] === 0 || s.off[-c] === 0)) {
    const o = E.gamOut(s, -c), p = E.raceWinProb(s, c, false);
    return 2 * p - 1 + o[3] + o[4] - o[1] - o[2];
  }
  return E.evaluate(s, c, race);
}
function pick(s, c, dice) {
  const tr = E.generateTurns(s, c, dice);
  if (tr.maxLen === 0) return s;
  const fs_ = E.uniqueFinalStates(tr);
  if (fs_.length === 1) return fs_[0].state;
  const race = E.isRace(s);
  let best = null, bv = -Infinity;
  for (const f of fs_) { const v = val(f.state, c, race); if (v > bv) { bv = v; best = f.state; } }
  return best;
}
/* וקטור התוצאה מנקודת מבט who; כשמארס כבר בלתי אפשרי במירוץ — עוצרים
   ולוקחים את ההסתברות המדויקת/המקורבת של המירוץ */
function playVec(s, toMove, who, y) {
  let c = toMove;
  for (let t = 0; t < 500; t++) {
    const w = E.winner(s);
    if (w) {
      const k = E.winKind(s, w);
      if (w === who) { y[0]++; if (k >= 2) y[1]++; if (k >= 3) y[2]++; }
      else { if (k >= 2) y[3]++; if (k >= 3) y[4]++; }
      return;
    }
    if (s.off[c] > 0 && s.off[-c] > 0 && E.isRace(s)) {
      const p = E.raceWinProb(s, who, c === who);
      y[0] += p; return;
    }
    /* STRAT: שתי ההטלות הראשונות לא אקראיות — g עובר על כל 36 ההטלות
       הראשונות, והשנייה מוזזת בכל בלוק של 36 (ריבוע לטיני). כך כל עמדה
       מקבלת פיזור שווה של ההטלות הכי משפיעות, וזה מקטין את הרעש בלי עלות. */
    let dice;
    if (STRAT >= 0 && t < 2) {
      const k = t === 0 ? STRAT % 36 : (STRAT + 5 * Math.floor(STRAT / 36)) % 36;
      dice = [k % 6 + 1, Math.floor(k / 6) + 1];
    } else dice = [d6(), d6()];
    s = pick(s, c, dice);
    c = -c;
  }
}
let STRAT = -1;
const [shard, nSh] = process.argv.slice(2, 4).map(Number);
const inF = process.argv[4], outF = process.argv[5], N = +process.argv[6] || 200;
const arr = JSON.parse(require("fs").readFileSync(inF, "utf8"));
const fs = require("fs");
const part = outF + ".part";
const out = fs.existsSync(part) ? JSON.parse(fs.readFileSync(part, "utf8")) : fs.existsSync(outF) ? JSON.parse(fs.readFileSync(outF, "utf8")) : [];
const T0 = Date.now();
let k = 0;
for (let i = shard; i < arr.length; i += nSh, k++) {
  if (k < out.length) continue;                      // כבר סומן בריצה קודמת
  const s = JSON.parse(arr[i].s), c = arr[i].c;
  const y = [0, 0, 0, 0, 0];
  for (let g = 0; g < N; g++) {
    setSeed(1e6 + i * 7919 + g * 104729);
    if (process.env.STRAT) STRAT = g;
    playVec(E.cloneState(s), c, c, y);
  }
  out.push({ s: arr[i].s, c, cat: arr[i].cat, y: y.map(v => v / N), n: N });
  if (out.length % 25 === 0) { fs.writeFileSync(part, JSON.stringify(out)); console.error(shard, out.length, ((Date.now() - T0) / 1000).toFixed(0) + "s"); }
}
fs.writeFileSync(outF, JSON.stringify(out));
if (fs.existsSync(part)) fs.unlinkSync(part);
console.error(shard, "finished", out.length);
