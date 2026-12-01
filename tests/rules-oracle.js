"use strict";
/* אורקל עצמאי למנוע החוקים — איטי, פשוט, וכתוב מחוקי המשחק עצמם
   ולא מהמימוש שנבדק. זו כל הנקודה: שני מימושים שנכתבו בנפרד שגם
   טועים באותה טעות הם מקרה נדיר.

   חוקי שש-בש שמיושמים כאן:
   1. חייל על הבר חייב להיכנס לפני כל מהלך אחר.
   2. נקודה חסומה = שני חיילי יריב או יותר.
   3. נחיתה על חייל יריב בודד שולחת אותו לבר.
   4. הוצאה מותרת רק כשכל 15 החיילים בבית (ומה שכבר ירד).
   5. הוצאה בקובייה מדויקת, או מהנקודה הגבוהה ביותר אם הקובייה
      גדולה ממנה ואין חייל גבוה ממנה.
   6. חובה לשחק את המספר המרבי של קוביות.
   7. אם אפשר לשחק רק אחת מהשתיים — חייבים את הגדולה.
   לבן נע מאינדקס גבוה לנמוך (בית 0..5), שחור להפך (בית 18..23). */

const WHITE = 1, BLACK = -1;

const clone = s => ({ points: s.points.slice(), bar: { 1: s.bar[1], "-1": s.bar[-1] },
                      off: { 1: s.off[1], "-1": s.off[-1] } });
const key = s => s.points.join(",") + "|" + s.bar[1] + "," + s.bar[-1] + "|" + s.off[1] + "," + s.off[-1];

const mine = (s, i, c) => (s.points[i] * c > 0 ? Math.abs(s.points[i]) : 0);
const theirs = (s, i, c) => (s.points[i] * c < 0 ? Math.abs(s.points[i]) : 0);
const blocked = (s, i, c) => i >= 0 && i <= 23 && theirs(s, i, c) >= 2;

/* מרחק הנקודה מהיציאה עבור c */
const dist = (i, c) => (c === WHITE ? i + 1 : 24 - i);

function allHome(s, c) {
  if (s.bar[c] > 0) return false;
  for (let i = 0; i < 24; i++) if (mine(s, i, c) && dist(i, c) > 6) return false;
  return true;
}

/* כל המהלכים החוקיים עם קובייה אחת */
function moves(s, c, d) {
  const out = [];
  if (s.bar[c] > 0) {
    const to = c === WHITE ? 24 - d : d - 1;
    if (!blocked(s, to, c)) out.push({ from: "bar", to });
    return out;                                   // חייבים להיכנס קודם
  }
  for (let i = 0; i < 24; i++) {
    if (!mine(s, i, c)) continue;
    const to = i - c * d;                         // לבן יורד, שחור עולה
    if (to >= 0 && to <= 23 && !blocked(s, to, c)) out.push({ from: i, to });
  }
  if (allHome(s, c)) {
    /* הוצאה מדויקת */
    const exact = c === WHITE ? d - 1 : 24 - d;
    if (mine(s, exact, c)) out.push({ from: exact, to: "off" });
    else {
      /* הוצאה מהגבוהה ביותר, רק אם אין חייל רחוק יותר מהקובייה */
      let far = 0;
      for (let i = 0; i < 24; i++) if (mine(s, i, c)) far = Math.max(far, dist(i, c));
      if (far < d) {
        for (let i = 0; i < 24; i++) if (mine(s, i, c) && dist(i, c) === far) out.push({ from: i, to: "off" });
      }
    }
  }
  return out;
}

function apply(s, c, m) {
  const n = clone(s);
  if (m.from === "bar") n.bar[c]--;
  else n.points[m.from] -= c;
  if (m.to === "off") n.off[c]++;
  else {
    if (theirs(n, m.to, c) === 1) { n.points[m.to] = 0; n.bar[-c]++; }
    n.points[m.to] += c;
  }
  return n;
}

/* כל הרצפים האפשריים, עם מספר הקוביות שנוצלו בפועל */
function explore(s, c, dice) {
  const results = [];                             // { state, used }
  const seqs = dice[0] === dice[1]
    ? [[dice[0], dice[0], dice[0], dice[0]]]
    : [[dice[0], dice[1]], [dice[1], dice[0]]];
  for (const seq of seqs) {
    (function rec(st, idx, used) {
      if (idx === seq.length) { results.push({ state: st, used, seq }); return; }
      const ms = moves(st, c, seq[idx]);
      if (!ms.length) { results.push({ state: st, used, seq }); return; }
      for (const m of ms) rec(apply(st, c, m), idx + 1, used + 1);
    })(s, 0, 0);
  }
  return results;
}

/* העמדות הסופיות החוקיות: מקסימום קוביות, ובתיקו של אחת — הגדולה */
function legalFinals(s, c, dice) {
  const all = explore(s, c, dice);
  let max = 0;
  for (const r of all) max = Math.max(max, r.used);
  if (max === 0) return { max: 0, states: [] };

  let keep = all.filter(r => r.used === max);

  /* חוק הקובייה הגדולה: כשאפשר לשחק רק אחת משתי קוביות שונות */
  if (max === 1 && dice[0] !== dice[1]) {
    const big = Math.max(dice[0], dice[1]);
    const withBig = keep.filter(r => r.seq[0] === big);
    if (withBig.length) keep = withBig;
  }

  const seen = new Map();
  for (const r of keep) { const k = key(r.state); if (!seen.has(k)) seen.set(k, r.state); }
  return { max, states: [...seen.values()] };
}

module.exports = { WHITE, BLACK, clone, key, legalFinals, moves, apply, allHome, dist };
