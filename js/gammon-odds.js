"use strict";
/* ==========================================================================
   סיכויי מרס ומרס טורקי בסוף המשחק, ו"אאוטים" כמו בשידור פוקר.

   מקור המספרים נבחר לפי העמדה (נמדד ב-8,000 משחקי מחשב מול מחשב):
   - במגע: רשת המארסים. מכוילת היטב — הפער בין החיזוי לתוצאה עד 2 נקודות
     במרס, ועד 3 במרס טורקי בטווח שמוצג.
   - במרוץ: הרשת חלשה (במרס טורקי ממש שגויה), ולכן מחושב כאן ישירות:
     מספר התורות שהמוביל צריך כדי לסיים נלקח במדויק ממסד ההוצאה, ומספר
     התורות שהמפסיד צריך כדי להוציא חייל ראשון (או לצאת מהבית של המוביל)
     מוערך בהגרלה צד-אחד. במרוץ אין מגע, ולכן שני התהליכים בלתי תלויים.
   האאוטים הם ספירה מדויקת של כל 36 הזריקות, לא הערכה.
   ========================================================================== */
const GammonOdds = (() => {
  /* חיילים של c בבית שלו או בחוץ */
  const homeOff = (s, c) => {
    let n = s.off[c];
    for (let i = 0; i < 24; i++) { const k = ownCount(s, i, c); if (k && pipOf(i, c) <= 6) n += k; }
    return n;
  };
  /* חיילים של המפסיד על הבר או בבית של המוביל — מה שהופך מרס לטורקי */
  const exposed = (s, loser) => {
    let n = s.bar[loser];
    for (let i = 0; i < 24; i++) { const k = ownCount(s, i, loser); if (k && pipOf(i, loser) >= 19) n += k; }
    return n;
  };
  /* פיפים שעוד צריך לעבור עד הבית (מה שמעכב את ההוצאה הראשונה) */
  const outside = (s, c) => {
    let n = s.bar[c] * 19;
    for (let i = 0; i < 24; i++) { const k = ownCount(s, i, c); if (k) { const p = pipOf(i, c); if (p > 6) n += k * (p - 6); } }
    return n;
  };

  /* הגרלה דטרמיניסטית לפי העמדה: שני השחקנים במשחק מקוון רואים אותו מספר */
  function seeded(s) {
    let h = 2166136261;
    const mix = x => { h ^= x & 255; h = Math.imul(h, 16777619); };
    for (let i = 0; i < 24; i++) mix(s.points[i] + 16);
    mix(s.bar[WHITE]); mix(s.bar[BLACK]); mix(s.off[WHITE]); mix(s.off[BLACK]);
    let a = h >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* המפסיד לבד על הלוח: באיזה תור (1, 2, ...) הוא יוצא מהבית של המוביל,
     ובאיזה תור מוריד חייל ראשון. במרוץ שום דבר לא חוסם אותו, ולכן
     הסימולציה רצה על מערך ספירות לפי מרחק (1..24, 25 = בר) בלי מנוע
     החוקים — פי מאות מהר יותר. המדיניות: קודם לצאת מהבית של המוביל,
     אחר כך להכניס הביתה בכמה שפחות בזבוז, ואז להוריד. */
  const MC_N = 2000, MC_TURNS = 30;
  const isHome = a => { for (let p = 7; p <= 25; p++) if (a[p]) return false; return true; };
  /* קובייה אחת; מחזיר true אם ירד חייל */
  function step(a, d) {
    if (isHome(a)) {
      if (a[d]) { a[d]--; return true; }
      let hi = 6; while (hi > 0 && !a[hi]) hi--;
      if (hi < d) { a[hi]--; return true; }
      for (let p = 6; p > d; p--) if (a[p]) { a[p]--; a[p - d]++; return false; }
      return false;
    }
    let from = 0;
    for (let p = 25; p >= 19; p--) if (a[p]) { from = p; break; }       // לצאת מהבית של המוביל
    if (!from) for (let p = Math.min(24, 6 + d); p > 6; p--) if (a[p]) { from = p; break; } // להיכנס הביתה
    if (!from) for (let p = 24; p > 6; p--) if (a[p]) { from = p; break; }  // הכי אחורי
    a[from]--; a[from - d]++;
    return false;
  }
  const score = a => {
    let e = 0, o = 0;
    for (let p = 19; p <= 25; p++) e += a[p];
    for (let p = 7; p <= 25; p++) o += a[p] * (p - 6);
    return e * 1000 + o;
  };
  function loserTimes(s, loser) {
    const base = new Int8Array(26);
    base[25] = s.bar[loser];
    for (let i = 0; i < 24; i++) { const k = ownCount(s, i, loser); if (k) base[pipOf(i, loser)] += k; }
    const rnd = seeded(s);
    const tG = new Uint8Array(MC_N), tB = new Uint8Array(MC_N);
    const A = new Int8Array(26), B = new Int8Array(26);
    const exp0 = exposed(s, loser) > 0;
    for (let n = 0; n < MC_N; n++) {
      const a = base.slice();
      let bDone = !exp0, t = 1, off = false;
      for (; t <= MC_TURNS && !off; t++) {
        const d1 = 1 + Math.floor(rnd() * 6), d2 = 1 + Math.floor(rnd() * 6);
        if (d1 === d2) {
          for (let k = 0; k < 4 && !off; k++) off = step(a, d1);
        } else {
          A.set(a); B.set(a);
          const offA = step(A, d1) || step(A, d2);
          const offB = step(B, d2) || step(B, d1);
          const pick = offA ? A : offB ? B : score(A) <= score(B) ? A : B;
          off = offA || offB;
          a.set(pick);
        }
        if (!bDone) { let e = 0; for (let p = 19; p <= 25; p++) e += a[p]; if (!e) { tB[n] = t; bDone = true; } }
      }
      tG[n] = Math.min(t - 1, MC_TURNS);
      if (!bDone) tB[n] = tG[n];
    }
    return { tG, tB };
  }

  /* P(מאורע) כשהמוביל צריך k תורות לסיים בהתפלגות W, והמפסיד מציל בתור T */
  function combine(W, T, leaderOnRoll) {
    const need = leaderOnRoll ? 0 : 1;     // מי משחק ראשון בכל סיבוב
    let p = 0;
    for (let k = 1; k < W.length; k++) {
      if (!W[k]) continue;
      let c = 0;
      for (let n = 0; n < T.length; n++) if (T[n] >= k + need) c++;
      p += W[k] * c / T.length;
    }
    return p;
  }

  /* הסיכויים מנקודת המבט של המוביל. onRoll — מי עומד להטיל. */
  function odds(s, onRoll) {
    if (winner(s)) return null;
    const o = gamOut(s, onRoll);
    const wg = o[1], wb = o[2], lg = o[3], lb = o[4];
    const leader = wg >= lg ? onRoll : -onRoll;
    const loser = -leader;
    let pG = leader === onRoll ? wg : lg, pBG = leader === onRoll ? wb : lb, src = "net";
    if (s.off[loser] > 0) return { leader, pG: 0, pBG: 0, src: "saved", allHome: homeOff(s, leader) === 15 };
    if (isRace(s)) {
      const v = boEncode(s, leader);
      if (v >= 0 && boReady(v)) {
        const W = boDist(v);
        const { tG, tB } = loserTimes(s, loser, leader);
        pG = combine(W, tG, leader === onRoll);
        pBG = exposed(s, loser) ? combine(W, tB, leader === onRoll) : 0;
        src = "race";
      }
    }
    return { leader, pG, pBG, src, allHome: homeOff(s, leader) === 15 };
  }

  /* אאוטים: אילו מ-36 הזריקות מכריעות כבר בתור הזה של מי שעומד להטיל.
     המפסיד — מציל (מוריד חייל / יוצא מהבית של המוביל). המוביל — סוגר
     (מוריד את האחרון כשליריב עוד אין חייל בחוץ). */
  function outs(s, onRoll, leader) {
    const loser = -leader;
    const res = { g: { n: 0, rolls: [] }, bg: { n: 0, rolls: [] } };
    for (let d1 = 6; d1 >= 1; d1--) {
      for (let d2 = d1; d2 >= 1; d2--) {
        const w = d1 === d2 ? 1 : 2;
        const tr = generateTurns(s, onRoll, [d1, d2]);
        const finals = tr.maxLen > 0 ? uniqueFinalStates(tr).map(f => f.state) : [s];
        let g = false, bg = false;
        for (const x of finals) {
          if (onRoll === loser) {
            if (x.off[loser] > 0) g = true;
            if (!exposed(x, loser)) bg = true;
          } else if (x.off[leader] === 15 && x.off[loser] === 0) {
            g = true;
            if (exposed(x, loser)) bg = true;
          }
        }
        const r = `${d1}-${d2}`;
        if (g) { res.g.n += w; res.g.rolls.push(r); }
        if (bg) { res.bg.n += w; res.bg.rolls.push(r); }
      }
    }
    return res;
  }

  return { odds, outs, homeOff, exposed };
})();
