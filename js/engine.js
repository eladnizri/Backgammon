"use strict";

/* ==========================================================================
   engine.js — הערכת עמדות (היוריסטיקה), בינה מלאכותית, ודירוג מהלכים
   יחידות ההערכה מכוילות בקירוב ל"פיפים" (צעדי קובייה), כך שהפסד של
   נקודת הערכה אחת שקול בערך לפיגור של צעד אחד במרוץ.
   ========================================================================== */

/* ---- ספירת "יריות": בכמה מתוך 36 זריקות היריב יכול להכות חייל בודד ---- */

function singleDieHits(s, atk, blotIdx, d) {
  const ms = legalSingleMoves(s, atk, d);
  for (const m of ms) if (m.to === blotIdx) return true;
  return false;
}

function comboHits(s, atk, blotIdx, dA, dB) {
  // הכאה בשתי קוביות: קודם dA לנקודת ביניים, ואז dB אל החייל החשוף
  const inter = atk === WHITE ? blotIdx + dB : blotIdx - dB;
  if (inter < 0 || inter > 23) return false;
  const ms = legalSingleMoves(s, atk, dA);
  for (const m of ms) {
    if (m.to !== inter) continue;
    const r = applyMove(s, atk, m);
    const ms2 = legalSingleMoves(r.state, atk, dB);
    for (const m2 of ms2) if (m2.from === inter && m2.to === blotIdx) return true;
  }
  return false;
}

function doubleReach(s, atk, blotIdx, d, k) {
  // הכאה בדאבל: k צעדים של d מאותו חייל
  const dir = atk === WHITE ? 1 : -1;
  if (s.bar[atk] > 0) {
    const e = atk === WHITE ? 24 - d : d - 1;
    if (isBlocked(s, e, atk)) return false;
    if (e - dir * d * (k - 1) !== blotIdx) return false;
    for (let j = 1; j < k - 1; j++) {
      if (isBlocked(s, e - dir * d * j, atk)) return false;
    }
    return true;
  }
  const src = blotIdx + dir * d * k;
  if (src < 0 || src > 23) return false;
  if (ownCount(s, src, atk) === 0) return false;
  for (let j = 1; j < k; j++) {
    if (isBlocked(s, blotIdx + dir * d * j, atk)) return false;
  }
  return true;
}

function rollHits(s, atk, blotIdx, d1, d2) {
  if (d1 === d2) {
    for (let k = 1; k <= 4; k++) if (doubleReach(s, atk, blotIdx, d1, k)) return true;
    return false;
  }
  if (singleDieHits(s, atk, blotIdx, d1)) return true;
  if (singleDieHits(s, atk, blotIdx, d2)) return true;
  if (comboHits(s, atk, blotIdx, d1, d2)) return true;
  if (comboHits(s, atk, blotIdx, d2, d1)) return true;
  return false;
}

function countShots(s, blotIdx, atk) {
  let shots = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      if (rollHits(s, atk, blotIdx, d1, d2)) shots += d1 === d2 ? 1 : 2;
    }
  }
  return shots;
}

/* ---- תכונות עזר ---- */

function homeBoardPoints(s, c) {
  let n = 0;
  if (c === WHITE) {
    for (let i = 0; i <= 5; i++) if (s.points[i] >= 2) n++;
  } else {
    for (let i = 18; i <= 23; i++) if (-s.points[i] >= 2) n++;
  }
  return n;
}

function longestPrime(s, c) {
  let best = 0, run = 0;
  for (let i = 0; i < 24; i++) {
    if (ownCount(s, i, c) >= 2) { run++; if (run > best) best = run; }
    else run = 0;
  }
  return best;
}

function madePointsCount(s, c) {
  let n = 0;
  for (let i = 0; i < 24; i++) if (ownCount(s, i, c) >= 2) n++;
  return n;
}

/* כמה מ-36 ההטלות מאפשרות ליריב להכות לפחות חייל חשוף אחד שלי.
   זה המדד המקובל בשש-בש ("השארת 14 שוטים"), והוא חסום ב-36.
   הגרסה הקודמת חיברה את countShots על כל חייל חשוף בנפרד, וכך
   ספרה פעמיים כל הטלה שפוגעת ביותר מאחד — חמישה חיילים חשופים
   נתנו 112, ועם זה גם משפט הסבר שאמר "112 דרכי פגיעה מתוך 36". */
function shotsAgainst(s, c) {
  const blots = [];
  for (let i = 0; i < 24; i++) if (ownCount(s, i, c) === 1) blots.push(i);
  if (!blots.length) return 0;
  let n = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      let hit = false;
      for (const b of blots) if (rollHits(s, -c, b, d1, d2)) { hit = true; break; }
      if (hit) n += d1 === d2 ? 1 : 2;
    }
  }
  return n;
}

/* ==========================================================================
   Pubeval — Gerald Tesauro (1992)
   Linear evaluation with 122 contact weights + 122 race weights.
   Replaces the heuristic evaluate() for regular backgammon.
   ========================================================================== */

let _variant = "regular";
function setEngineVariant(v) { _variant = v; }

const PUBEVAL_WC = new Float64Array([
  0.25696,-0.66937,-1.66135,-2.02487,-2.53398,-0.16092,-1.11725,-1.06654,
  -0.92830,-1.99558,-1.10388,-0.80802, 0.09856,-0.62086,-1.27999,-0.59220,
  -0.73667, 0.89032,-0.38933,-1.59847,-1.50197,-0.60966, 1.56166,-0.47389,
  -1.80390,-0.83425,-0.97741,-1.41371, 0.24500, 0.10970,-1.36476,-1.05572,
   1.15420, 0.11069,-0.38319,-0.74816,-0.59244, 0.81116,-0.39511, 0.11424,
  -0.73169,-0.56074, 1.09792, 0.15977, 0.13786,-1.18435,-0.43363, 1.06169,
  -0.21329, 0.04798,-0.94373,-0.22982, 1.22737,-0.13099,-0.06295,-0.75882,
  -0.13658, 1.78389, 0.30416, 0.36797,-0.69851, 0.13003, 1.23070, 0.40868,
  -0.21081,-0.64073, 0.31061, 1.59554, 0.65718, 0.25429,-0.80789, 0.08240,
   1.78964, 0.54304, 0.41174,-1.06161, 0.07851, 2.01451, 0.49786, 0.91936,
  -0.90750, 0.05941, 1.83120, 0.58722, 1.28777,-0.83711,-0.33248, 2.64983,
   0.52698, 0.82132,-0.58897,-1.18223, 3.35809, 0.62017, 0.57353,-0.07276,
  -0.36214, 4.37655, 0.45481, 0.21746, 0.10504,-0.61977, 3.54001, 0.04612,
  -0.18108, 0.63211,-0.87046, 2.47673,-0.48016,-1.27157, 0.86505,-1.11342,
   1.24612,-0.82385,-2.77082, 1.23606,-1.59529, 0.10438,-1.30206,-4.11520,
   5.62596,-2.75800
]);

const PUBEVAL_WR = new Float64Array([
  0.00000,-0.17160, 0.27010, 0.29906,-0.08471, 0.00000,-1.40375,-1.05121,
  0.07217,-0.01351, 0.00000,-1.29506,-2.16183, 0.13246,-1.03508, 0.00000,
  -2.29847,-2.34631, 0.17253, 0.08302, 0.00000,-1.27266,-2.87401,-0.07456,
  -0.34240, 0.00000,-1.34640,-2.46556,-0.13022,-0.01591, 0.00000, 0.27448,
   0.60015, 0.48302, 0.25236, 0.00000, 0.39521, 0.68178, 0.05281, 0.09266,
   0.00000, 0.24855,-0.06844,-0.37646, 0.05685, 0.00000, 0.17405, 0.00430,
   0.74427, 0.00576, 0.00000, 0.12392, 0.31202,-0.91035,-0.16270, 0.00000,
   0.01418,-0.10839,-0.02781,-0.88035, 0.00000, 1.07274, 2.00366, 1.16242,
   0.22520, 0.00000, 0.85631, 1.06349, 1.49549, 0.18966, 0.00000, 0.37183,
  -0.50352,-0.14818, 0.12039, 0.00000, 0.13681, 0.13978, 1.11245,-0.12707,
   0.00000,-0.22082, 0.20178,-0.06285,-0.52728, 0.00000,-0.13597,-0.19412,
  -0.09308,-1.26062, 0.00000, 3.05454, 5.16874, 1.50680, 5.35000, 0.00000,
   2.19605, 3.85390, 0.88296, 2.30052, 0.00000, 0.92321, 1.08744,-0.11696,
  -0.78560, 0.00000,-0.09795,-0.83050,-1.09167,-4.94251, 0.00000,-1.00316,
  -3.66465,-2.56906,-9.67677, 0.00000,-2.77982,-7.26713,-3.40177,-12.32252,
   0.00000, 3.42040
]);

/* race נקבע על ידי הקורא, כמו בחתימה המקורית pubeval(race, pos), ולא
   נגזר מהעמדה הנבדקת. זה קריטי להשוואה: שתי קבוצות המשקולות הן בסקאלות
   שונות לגמרי (נמדד: ממוצע ‎-6.94 למועמדי מרוץ מול ‎+5.65 למועמדי קשר),
   ולכן אם לכל מועמד נבחרת קבוצה אחרת, המיון משווה מספרים חסרי יחס.
   בתור שבו מהלך אחד מנתק את המגע ואחר לא — 2.6% מהתורות ו-57% מהמשחקים
   כוללים תור כזה — זה גרם להעדפה שיטתית של אי-ניתוק המגע. */
function pubevalScore(s, c, race) {
  if (s.off[c] === 15) return 99999999;

  if (race === undefined) race = isRace(s);
  const x = new Float64Array(122);

  /* קידוד כמו setx של Tesauro: בלוק j מחזיק את הנקודה שמרחקה מהיציאה
     הוא 25-j, כלומר בלוק 1 הוא הנקודה הרחוקה ובלוק 24 היא נקודת ה-1.
     מיפוי בכיוון ההפוך מחיל את המשקולות על הנקודות הלא נכונות. */
  for (let j = 1; j <= 24; j++) {
    const jm1 = j - 1;
    const p = 25 - j;                                   // מרחק מהיציאה, 1..24
    const n = c === WHITE ? s.points[p - 1] : -s.points[24 - p];
    if (n !== 0) {
      if (n === -1)      x[5 * jm1]     = 1.0;
      else if (n === 1)  x[5 * jm1 + 1] = 1.0;
      if (n === 3)       x[5 * jm1 + 3] = 1.0;
      if (n >= 4)        x[5 * jm1 + 4] = (n - 3) / 2.0;
      if (n >= 2)        x[5 * jm1 + 2] = 1.0;
    }
  }

  x[120] = s.bar[-c] / 2.0;
  x[121] = s.off[c] / 15.0;

  const w = race ? PUBEVAL_WR : PUBEVAL_WC;
  let score = 0;
  for (let i = 0; i < 122; i++) score += w[i] * x[i];
  return score;
}

/* ---- הערכת צד ---- */

function sideEval(s, c, race, fast) {
  let score = -pipCount(s, c);
  score += s.off[c] * 1.5;

  // פיזור: קנס על ערימות גבוהות מדי
  for (let i = 0; i < 24; i++) {
    const n = ownCount(s, i, c);
    if (n > 4) score -= (n - 4) * 0.4;
  }
  if (race) return score;

  const oppHome = homeBoardPoints(s, -c);

  // חיילים חשופים
  for (let i = 0; i < 24; i++) {
    if (ownCount(s, i, c) !== 1) continue;
    if (fast) {
      score -= 2.5;
      continue;
    }
    const shots = countShots(s, i, -c);
    if (shots > 0) {
      const lossIfHit = (25 - pipOf(i, c)) + 5; // פיפים שאובדים + טמפו
      score -= (shots / 36) * lossIfHit * (1 + 0.12 * oppHome);
    }
  }

  // נקודות בנויות, לפי חשיבות מיקום
  for (let i = 0; i < 24; i++) {
    if (ownCount(s, i, c) < 2) continue;
    const p = pipOf(i, c);
    let b = 1.2;
    if (p >= 4 && p <= 7) b += 2.2;        // נקודת הזהב ונקודת הבר
    else if (p <= 6) b += 1.6;             // הבית
    else if (p <= 12) b += 0.7;
    else if (p >= 19) b += (p <= 21 ? 3.0 : 1.8); // עוגן בבית היריב
    score += b;
  }

  // חומה (פריים)
  const prime = longestPrime(s, c);
  if (prime >= 3) score += (prime - 2) * 2.5;

  // יריב על הבר מול הבית שלי
  score += s.bar[-c] * (2 + homeBoardPoints(s, c) * 1.3);
  // סכנת תקיעה שלי על הבר מול בית חזק של היריב
  score -= s.bar[c] * (oppHome * 1.1);

  return score;
}

function evaluateHeuristic(s, c) {
  const race = isRace(s);
  return sideEval(s, c, race, false) - sideEval(s, -c, race, false);
}

/* ==========================================================================
   רשת ההערכה — TD(λ) במשחק נגד עצמה, 310,000 משחקים (tools/train-net.js)
   ========================================================================== */
/* הרשת מקודדת את הלוח מנקודת המבט של מי שתורו להטיל ומחזירה את הסתברות
   הניצחון שלו. ערך אנטי-סימטרי מעצם הבנייה — מה שציון pubeval החד-צדדי
   אינו. נמדד: 61.6% ± 1.2% נגד pubeval על 6,000 משחקים.
   כשקובץ המשקולות אינו נטען, המנוע נופל חזרה ל-pubeval. */
const NET_IN = 24 * 8 + 4;                        // 196
let _net = null;
function evalNet() {
  if (_net) return _net;
  const d = (typeof NET_WEIGHTS !== "undefined") ? NET_WEIGHTS : null;
  if (!d || d.inputs !== NET_IN) return null;
  _net = { H: d.hidden, w1: Float64Array.from(d.w1), b1: Float64Array.from(d.b1),
           w2: Float64Array.from(d.w2), b2: d.b2 };
  return _net;
}

/* קידוד זהה לזה של האימון: לכל נקודה שמונה יחידות — "לפחות אחד",
   "לפחות שניים", "לפחות שלושה" ועוד (n-3)/2 לעודף, לשני הצדדים.
   הנקודות מסודרות לפי מרחקן מהבית של מי שתורו, ולכן אותו קידוד משרת
   את שני הצבעים. */
const NET_FX = 17;                                 // ראו netFeatures
const _nx = new Float64Array(NET_IN + NET_FX);
const _nz = [];
function netEncode(s, c) {
  _nx.fill(0);
  for (let i = 0; i < 24; i++) {
    const base = (pipOf(i, c) - 1) * 8;
    const mine = ownCount(s, i, c);
    const theirs = ownCount(s, i, -c);
    if (mine) {
      _nx[base] = 1;
      if (mine >= 2) _nx[base + 1] = 1;
      if (mine >= 3) _nx[base + 2] = 1;
      if (mine > 3) _nx[base + 3] = (mine - 3) / 2;
    }
    if (theirs) {
      _nx[base + 4] = 1;
      if (theirs >= 2) _nx[base + 5] = 1;
      if (theirs >= 3) _nx[base + 6] = 1;
      if (theirs > 3) _nx[base + 7] = (theirs - 3) / 2;
    }
  }
  _nx[192] = s.bar[c] / 2;
  _nx[193] = s.bar[-c] / 2;
  _nx[194] = s.off[c] / 15;
  _nx[195] = s.off[-c] / 15;
  /* רק כ-30 מ-196 הקלטים שונים מאפס — עוברים על הפעילים בלבד */
  _nz.length = 0;
  for (let k = 0; k < NET_IN; k++) if (_nx[k] !== 0) _nz.push(k);
}

/* ---- קלטים מחושבים לרשת המארסים ----
   מיקום החיילים לבדו מחייב את הרשת להסיק לבד דברים כמו "כמה יריות
   יש עליי" או "כמה רחוק אני מלהיכנס הביתה". כאן הם מחושבים מראש,
   כמו ב-GNU Backgammon. אותה פונקציה משמשת את tools/train-gammon.js,
   ולכן הקידוד באימון ובאפליקציה זהה. 8 קלטים לכל צד ועוד דגל מרוץ. */

/* ספירת יריות מהירה, בקואורדינטות פיפ של התוקף (25 = בר). בודקת
   חסימות בנקודות הביניים; את חוקי הכניסה מהבר היא מקרבת. */
const _fxA = new Int8Array(26), _fxB = new Uint8Array(26), _fxBlots = [], _fxSrc = [];
function fxShots(s, c) {
  const a = -c, P = s.points;
  _fxBlots.length = 0; _fxSrc.length = 0;
  for (let q = 0; q < 26; q++) _fxB[q] = 0;
  for (let i = 0; i < 24; i++) {
    const v = P[i] * c;                       // חיובי — של c, שלילי — של התוקף
    const q = a === WHITE ? i + 1 : 24 - i;   // pipOf(i, a)
    if (v >= 2) _fxB[q] = 1;
    else if (v === 1) _fxBlots.push(q);
  }
  if (!_fxBlots.length) return 0;
  const fromBar = s.bar[a] > 0, manyOnBar = s.bar[a] >= 2;
  /* נקודות המוצא של התוקף, מהרחוקה לקרובה — כמו הסריקה מ-24 למטה */
  if (fromBar) _fxSrc.push(25);
  else for (let q = 24; q >= 1; q--) { const i = a === WHITE ? q - 1 : 24 - q; if (P[i] * a > 0) _fxSrc.push(q); }
  let n = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      let hit = false;
      for (let si = 0; si < _fxSrc.length && !hit; si++) {
        const p = _fxSrc[si];
        for (let bi = 0; bi < _fxBlots.length; bi++) {
          const dist = p - _fxBlots[bi];
          if (dist <= 0) continue;
          if (d1 !== d2) {
            if (dist === d1 || dist === d2) { hit = true; break; }
            if (dist === d1 + d2 && !manyOnBar &&
                (!_fxB[p - d1] || !_fxB[p - d2])) { hit = true; break; }
          } else if (dist % d1 === 0 && dist / d1 <= 4) {
            let ok = true;
            for (let j = 1; j < dist / d1; j++) if (_fxB[p - d1 * j]) { ok = false; break; }
            if (ok) { hit = true; break; }
          }
        }
      }
      if (hit) n += d1 === d2 ? 1 : 2;
    }
  }
  return n;
}

function fxSide(s, c, x, o) {
  const P = s.points, bar = s.bar[c];
  let back = bar, rear = bar ? 25 : 0, outside = bar, toHome = bar * 19, pips = bar * 25;
  let home = 0, run = 0, prime = 0;
  for (let p = 1; p <= 24; p++) {
    const v = P[c === WHITE ? p - 1 : 24 - p] * c;
    const m = v > 0 ? v : 0;
    if (m >= 2) { run++; if (run > prime) prime = run; if (p <= 6) home++; } else run = 0;
    if (!m) continue;
    pips += m * p;
    if (p > rear) rear = p;
    if (p >= 19) back += m;
    if (p > 6) { outside += m; toHome += m * (p - 6); }
  }
  x[o] = pips / 150;
  x[o + 1] = fxShots(s, c) / 36;
  x[o + 2] = prime / 6;
  x[o + 3] = home / 6;
  x[o + 4] = Math.min(1, back / 4);
  x[o + 5] = rear / 25;
  x[o + 6] = outside / 15;
  x[o + 7] = toHome / 100;
}

function netFeatures(s, c, x, o) {
  fxSide(s, c, x, o);
  fxSide(s, -c, x, o + 8);
  x[o + 16] = isRace(s) ? 1 : 0;
}

/* ==========================================================================
   רשת המארסים — חמישה פלטים, והשווי בנקודות
   ==========================================================================
   הרשת בת הפלט היחיד ניבאה רק מי ינצח. נמדד: 44% מהמשחקים נגמרים
   במארס או במארס טורקי, ו-51% מהנקודות מגיעות משם. הרשת הזו מנבאת
   חמישה מאורעות מצטברים מנקודת מבטו של מי שתורו, ומהם השווי בנקודות
   שהוא מה שהמשחק באמת משלם.

   נמדד מול הרשת הקודמת על 4,000 משחקים: ‎+0.291 ± 0.054 נקודות
   למשחק. אחוז הניצחון שלה דווקא נמוך יותר — היא מוותרת על ניצחונות
   קטנים כדי לקחת גדולים, וזו בדיוק ההתנהגות הנכונה. */
const NG_OUT = 5;
let _ngam = null;
function gamNet() {
  if (_ngam) return _ngam;
  const d = (typeof NET_GAMMON !== "undefined") ? NET_GAMMON : null;
  if (!d || (d.inputs !== NET_IN && d.inputs !== NET_IN + NET_FX) || d.outputs !== NG_OUT) return null;
  /* w1 נשמרת משוחלפת (קלט אחרי קלט), כך שכל קלט פעיל מוסיף עמודה רציפה
     לשכבה הנסתרת — מהיר פי כמה מגישה מפוזרת לשורות */
  const H = d.hidden, nin = d.inputs, w1t = new Float64Array(H * nin);
  for (let j = 0; j < H; j++) for (let k = 0; k < nin; k++) w1t[k * H + j] = d.w1[j * nin + k];
  _ngam = { H, nin, fx: nin > NET_IN, w1t,
            b1: Float64Array.from(d.b1),
            w2: Float64Array.from(d.w2), b2: Float64Array.from(d.b2) };
  _ngh = new Float64Array(H);
  return _ngam;
}

/* חמשת הפלטים של מי שתורו להטיל:
   [0] מנצח · [1] מנצח במארס או יותר · [2] מנצח במארס טורקי
   [3] מפסיד במארס או יותר · [4] מפסיד במארס טורקי */
const _ngo = new Float64Array(NG_OUT);
let _ngh = null;
function gamOut(s, c) {
  const net = gamNet(), H = net.H, w1t = net.w1t, h = _ngh;
  netEncode(s, c);
  if (net.fx) netFeatures(s, c, _nx, NET_IN);
  h.set(net.b1);
  for (let t = 0; t < _nz.length; t++) {
    const k = _nz[t], x = _nx[k], base = k * H;
    for (let j = 0; j < H; j++) h[j] += w1t[base + j] * x;
  }
  if (net.fx) for (let k = NET_IN; k < net.nin; k++) {
    const x = _nx[k];
    if (x === 0) continue;
    const base = k * H;
    for (let j = 0; j < H; j++) h[j] += w1t[base + j] * x;
  }
  for (let j = 0; j < H; j++) h[j] = 1 / (1 + Math.exp(-h[j]));
  for (let o = 0; o < NG_OUT; o++) {
    let z = net.b2[o];
    const row = o * H;
    for (let j = 0; j < H; j++) z += net.w2[row + j] * h[j];
    _ngo[o] = 1 / (1 + Math.exp(-z));
  }
  return _ngo;
}

/* ניצחון רגיל 1, מארס 2, מארס טורקי 3, ובסימן הפוך בהפסד */
const equityOf = p => 2 * p[0] + p[1] + p[2] - p[3] - p[4] - 1;

/* השווי של c כשתורו להטיל */
function gamEquity(s, c) {
  if (s.off[c] === 15) return 1;        // כבר ניצח; סוג הניצחון נקבע בעמדה
  if (s.off[-c] === 15) return -1;
  return equityOf(gamOut(s, c));
}

/* השווי של c אחרי שסיים את מהלכו — שם התור של היריב */
function gamAfterMove(s, c) {
  if (s.off[c] === 15) return winKind(s, c);        // 1 / 2 / 3 נקודות
  if (s.off[-c] === 15) return -winKind(s, -c);
  const o = gamOut(s, -c);
  /* o[1], o[2] הם המארסים של היריב, כלומר הפסדי המארס של c */
  return -(2 * o[0] + AI_GAMMON_FEAR.now * (o[1] + o[2]) - o[3] - o[4] - 1);
}

/* הרשת מגזימה בסיכוי להפסיד במארס, והמחשב ויתר על ניצחונות כדי לברוח
   ממנו. בבחירת המהלך של המחשב בלבד הפסד מארס שוקל 75%; המאמן ממשיך
   לדרג את השחקן בשווי המלא. */
const AI_GAMMON_FEAR = { now: 1, ai: 0.75 };

/* הסתברות הניצחון של c בעמדה s כשתורו של c להטיל */
function netValue(s, c) {
  const net = evalNet();
  netEncode(s, c);
  let out = net.b2;
  for (let j = 0; j < net.H; j++) {
    let z = net.b1[j];
    const row = j * NET_IN;
    for (let t = 0; t < _nz.length; t++) z += net.w1[row + _nz[t]] * _nx[_nz[t]];
    out += net.w2[j] / (1 + Math.exp(-z));
  }
  return 1 / (1 + Math.exp(-out));
}

/* הסתברות הניצחון של c בעמדה שנוצרה אחרי המהלך שלו — שם התור של
   היריב, ולכן p(c) = 1 - p(היריב עם התור). זו גם הצורה שבה הרשת
   אומנה לבחור מהלך. */
function netAfterMove(s, c) {
  if (s.off[c] === 15) return 1;
  if (s.off[-c] === 15) return 0;
  return 1 - netValue(s, -c);
}

/* race אופציונלי: כשמשווים מועמדים של תור אחד יש להעביר דגל אחד לכולם.
   כשהרשת זמינה הערך הוא הסתברות ניצחון (0..1) ולא ציון pubeval. */
/* ערך העמדה אחרי המהלך של c, כלומר כשהתור של היריב.
   עם רשת המארסים היחידה היא נקודות (‎-3..3); בלעדיה הסתברות (0..1).
   כל המשווים עובדים על הפרשים בתוך אותו תור, ולכן היחידה עקבית. */
function evaluate(s, c, race) {
  if (_variant === "turkish") return evaluateHeuristic(s, c);
  if (isRace(s)) return raceEquity(s, c, false);
  if (gamNet()) return gamAfterMove(s, c);
  if (evalNet()) return netAfterMove(s, c);
  return pubevalScore(s, c, race);
}

function evaluateFast(s, c, race) {
  if (_variant === "turkish") {
    const r = isRace(s);
    return sideEval(s, c, r, true) - sideEval(s, -c, r, true);
  }
  if (isRace(s)) return raceEquity(s, c, false);
  if (gamNet()) return gamAfterMove(s, c);
  if (evalNet()) return netAfterMove(s, c);
  return pubevalScore(s, c, race);
}

/* ==========================================================================
   בינה מלאכותית — שלוש רמות
   ========================================================================== */

/* כל רמת קושי מכוונת לטווח ממוצע-ציון של המאמן:
   קל 50–70, בינוני 70–85, קשה 85–95, אלוף 95+. הבחירה נמדדת באותה
   נוסחה שבה המאמן מדרג את השחקן (ציון יחסי למהלך הסטטי הטוב ביותר). */
/* רמות הקושי מוגדרות בהפסד הסתברות הניצחון למהלך — מדד חסר-יחידות
   שמשמעותו זהה בכל שלב משחק. הגדרה לפי הפרש ציוני הערכה אינה יציבה,
   כי לסקאלת הציון יש משמעות שונה בקשר ובמרוץ. */
const LEVEL_LOSS = {
  easy:   [0.018, 0.036],
  medium: [0.009, 0.020],
  hard:   [0.001, 0.003],
};

/* האלוף אינו מכוון לטווח אלא משחק את מה שהחיפוש מוצא. הסף כאן הוא רוחב
   החיפוש בלבד, ולכן מכוון רחב: סף צר מותיר רק את המהלך הסטטי הטוב
   ביותר ומייתר את החיפוש. */
const CHAMPION_WIDTH = 0.02;

/* avgSoFar = ממוצע ציוני המהלכים הלא-כפויים של המחשב עד כה במשחק (או null).
   מאפשר לכוון: אם המחשב שיחק חזק מדי מהטווח — הפעם ישחק חלש יותר, ולהפך. */
function chooseAiTurn(state, color, dice, level, turnsResult, avgSoFar) {
  AI_GAMMON_FEAR.now = AI_GAMMON_FEAR.ai;
  try { return chooseAiTurnInner(state, color, dice, level, turnsResult, avgSoFar); }
  finally { AI_GAMMON_FEAR.now = 1; }
}

function chooseAiTurnInner(state, color, dice, level, turnsResult, avgSoFar) {
  const tr = turnsResult || generateTurns(state, color, dice);
  const finals = uniqueFinalStates(tr);
  if (finals.length === 1) { finals[0].aiScore = null; return finals[0]; }  // כפוי — לא נספר

  /* דגל אחד לכל ההחלטה, נקבע מהעמדה שממנה בוחרים */
  const race = isRace(state);
  const approxRace = race && !raceIsExact(state);
  const scored = finals.map(f => ({ f, v: evaluate(f.state, color, race) })).sort((a, b) => b.v - a.v);
  const bestV = scored[0].v;
  const lossOf = x => probLossFromGap(bestV - x.v, race, approxRace);

  /* ספר פתיחות: בתור הראשון המהלך המקובל הוא אמת המידה, וברמות
     הגבוהות הוא גם מה שנשחק. ברמות הנמוכות הוא רק נקודת הייחוס
     שממנה נמדדת הסטייה המכוונת. */
  const book = openingEntry(state, color, dice);
  if (book) {
    const bi = scored.findIndex(x => book.keys.includes(moveNotation(x.f.moves, color)));
    if (bi > 0) { const [b] = scored.splice(bi, 1); scored.unshift(b); }
    if (bi >= 0 && (level === "best" || level === "champion" || level === "hard")) {
      scored[0].f.aiScore = 100;
      return scored[0].f;
    }
  }

  /* מהלך שמסיים את המשחק נלקח תמיד, בכל רמה */
  if (scored[0].f.state.off[color] === 15 || level === "best") {
    scored[0].f.aiScore = 100;
    return scored[0].f;
  }

  if (_variant === "turkish") {
    /* הסולם הקודם, בלי שינוי: הטווחים והיעד בשטח הציונים */
    if (level === "champion") {
      const near = scored.filter(x => turkishScoreOfLoss(bestV - x.v) >= 95);
      const f = championMove(near.length ? near : [scored[0]], color, race);
      const hit = scored.find(x => x.f === f) || scored[0];
      f.aiScore = turkishScoreOfLoss(bestV - hit.v);
      return f;
    }
    const tb = TURKISH_BAND[level] || TURKISH_BAND.medium;
    const tmid = (tb[0] + tb[1]) / 2;
    let ttarget = avgSoFar == null ? tmid : tmid + (tmid - avgSoFar) * 1.5;
    ttarget += Math.random() * 8 - 4 - 3;
    ttarget = Math.max(5, Math.min(100, ttarget));
    let tpick = scored[0], tdist = Infinity;
    for (const x of scored) {
      const d = Math.abs(turkishScoreOfLoss(bestV - x.v) - ttarget);
      if (d < tdist) { tdist = d; tpick = x; }
    }
    tpick.f.aiScore = turkishScoreOfLoss(bestV - tpick.v);
    return tpick.f;
  }

  // אלוף: expectimax בין המהלכים הכמעט-אופטימליים בלבד, כך שהוא גם חזק
  // טקטית וגם לא יורד מהטווח שלו.
  if (level === "champion") {
    const near = scored.filter(x => lossOf(x) <= CHAMPION_WIDTH);
    const f = championMove(near.length ? near : [scored[0]], color, race);
    const hit = scored.find(x => x.f === f) || scored[0];
    f.aiScore = scoreFromProbLoss(lossOf(hit), race);
    return f;
  }

  const band = LEVEL_LOSS[level] || LEVEL_LOSS.medium;
  const mid = (band[0] + band[1]) / 2;
  /* בקר פרופורציונלי: מכוון את ההפסד הממוצע אל מרכז הטווח — אם עד כה
     שיחקנו חזק מדי, היעד עולה, ולהפך. רעש שומר על משחק טבעי. */
  const avgLoss = avgSoFar == null ? null : probLossFromScore(avgSoFar, race);
  let target = avgLoss == null ? mid : mid + (mid - avgLoss) * 1.5;
  target += (Math.random() - 0.5) * (band[1] - band[0]);
  target = Math.max(0, target);

  /* בוחרים את המהלך שהפסד ההסתברות שלו הכי קרוב ליעד */
  let pick = scored[0], bestDist = Infinity;
  for (const x of scored) {
    const d = Math.abs(lossOf(x) - target);
    if (d < bestDist) { bestDist = d; pick = x; }
  }
  pick.f.aiScore = scoreFromProbLoss(lossOf(pick), race);
  return pick.f;
}

/* אלוף — מאסטר שש-בש: expectimax מלא בעומק תור אחד עם הערכה מדויקת.
   לכל מועמד מדמים את כל 21 זריקות היריב, מניחים שהיריב יענה במיטבו
   (המהלך שהכי מזיק לי), ובוחרים את המהלך עם התוחלת הגבוהה ביותר —
   כלומר העמדה הכי טובה עבורי אחרי התשובה החזקה ביותר של היריב. */
/* ערך העמדה כשהתור שלי להטיל — זה מה שעומד בעלי החיפוש, כי שם
   היריב כבר ענה. evaluate מחזיר את הערך כשהתור של היריב, ולכן אינו
   מתאים לעלה. */
function leafValue(s, c, race) {
  if (_variant !== "turkish") {
    if (s.off[c] === 15) return winKind(s, c);
    if (s.off[-c] === 15) return -winKind(s, -c);
    if (isRace(s)) return raceEquity(s, c, true);
    if (gamNet()) return gamEquity(s, c);
    if (evalNet()) return netValue(s, c);
  }
  if (s.off[c] === 15) return 1;
  if (s.off[-c] === 15) return 0;
  return evaluate(s, c, race);
}

/* רוחב החיפוש. כשהעלים היו ציוני pubeval המיצוע ערבב סקאלות ולא נתן
   שיפור מדיד, ולכן הרוחב הוחזק על 8; עם הסתברויות המיצוע תקף, והרוחב
   הורחב. העלות: ~21 זריקות × ~15 תשובות × 5 מיקרו-שניות להערכה. */
const CHAMPION_CAND = 14;

function championMove(scored, color, race) {
  const cand = scored.slice(0, CHAMPION_CAND);
  if (cand.length === 1) return cand[0].f;
  let best = cand[0].f, bestV = -Infinity;
  for (const c0 of cand) {
    if (c0.f.state.off[color] === 15) return c0.f;
    let exp = 0;
    for (let d1 = 1; d1 <= 6; d1++) {
      for (let d2 = d1; d2 <= 6; d2++) {
        const w = d1 === d2 ? 1 : 2;
        const oppFinals = uniqueFinalStates(generateTurns(c0.f.state, -color, [d1, d2]));
        if (oppFinals.length === 0) {
          exp += w * leafValue(c0.f.state, color, race);   // ליריב אין מהלך
          continue;
        }
        /* היריב בוחר את התשובה שממזערת את ההסתברות שלי. כשההערכה היא
           הסתברות, מינימום ההסתברות שלי זהה למקסימום ההסתברות שלו —
           כלומר זה בדיוק המהלך שהיריב עצמו ישחק. */
        let worst = Infinity;
        for (const of_ of oppFinals) {
          const v = leafValue(of_.state, color, race);
          if (v < worst) worst = v;
        }
        exp += w * worst;
      }
    }
    const v = exp / 36;
    if (v > bestV) { bestV = v; best = c0.f; }
  }
  return best;
}

/* ---- גלגולים קצרים בעמדות שבהן הרשת חלשה ----
   בשלושה סוגי עמדות הרשת טועה בשיטתיות, וגם חיפוש בעומק שני לא
   מציל אותה: עמדות לא מאוזנות (פער של 50 פיפ ומעלה בקשר), הוצאה מול
   עוגנים, והתקפה / לוח סגור. שם המאסטר מכריע בין חמשת המועמדים
   המובילים ב-72 משחקים קצרים של 6 תורות כל אחד, ואחריהם הערכת הרשת.
   נמדד על 75 עמדות כאלה מול 648 משחקים מלאים לכל מועמד: ההפסד הממוצע
   ירד מ-0.030 ל-0.014 למהלך, והטעויות מעל 0.05 מ-16 ל-6. בפריים
   ובמשחק אחורי לא היה שיפור, ולכן הם נשארים בחיפוש הרגיל.
   הסיווג זהה לזה של tools/rollout-tune/lib.js, שעליו נמדד. */
function positionKind(s, c) {
  const o = -c;
  const pc = pipCount(s, c), po = pipCount(s, o);
  if (isRace(s)) return "race";
  const homeOrOff = x => { let n = s.off[x]; for (let i = 0; i < 24; i++) { const k = ownCount(s, i, x); if (k && pipOf(i, x) <= 6) n += k; } return n; };
  const back = x => { let n = s.bar[x]; for (let i = 0; i < 24; i++) { const k = ownCount(s, i, x); if (k && pipOf(i, x) >= 19) n += k; } return n; };
  const anchors = x => { let n = 0; for (let i = 0; i < 24; i++) if (ownCount(s, i, x) >= 2 && pipOf(i, x) >= 19) n++; return n; };
  for (const x of [c, o]) {
    if (homeOrOff(x) >= 14 && back(-x) >= 1 && s.bar[x] === 0) return back(-x) <= 2 ? "bearoff-vs-straggler" : "bearoff-vs-anchors";
  }
  for (const x of [c, o]) if (s.bar[x] >= 2 || (s.bar[x] >= 1 && homeBoardPoints(s, -x) >= 5)) return "blitz";
  for (const x of [c, o]) if (anchors(x) >= 2 && pipCount(s, x) - pipCount(s, -x) >= 50) return "backgame";
  if (longestPrime(s, c) >= 5 || longestPrime(s, o) >= 5) return "prime";
  if (pc + po > 290) return "opening";
  if (Math.abs(pc - po) >= 50) return "lopsided";
  return "middlegame";
}
/* כבוי מאז רשת 128 הנוירונים (גרסה 1.0.85). נמדד מול GNU Backgammon
   (2-ply) על 653 החלטות מהסוגים blitz / bearoff-vs-anchors / lopsided:
   עם המשחקים הקצרים הציון סטה ב-8.4 בממוצע ובחר נכון 77%, ובלעדיהם
   7.0 ו-86% — ובלי שנייה וחצי של חישוב. הרשת החדשה טובה מהמשחקים
   הקצרים שמשוחקים בה עצמה. */
const ROLLOUT_KINDS = new Set();
const ROLLOUT_TOP = 5, ROLLOUT_GAMES = 72, ROLLOUT_PLIES = 6;

/* מחולל: מחזיר את המהלך שנבחר, או null כשהעמדה אינה מהסוג הזה. אחרי
   כל משחק הוא עוצר (yield) ומקבל את הזמן שעבר, כדי שהממשק יוכל לפרוס
   את החישוב על פני כמה פריימים. אחרי 36 המשחקים הראשונים (סבב מלא של
   הזריקה הראשונה) בודקים: אם כל 72 צפויים לחרוג מ-capMs, מסתפקים בהם. */
function* rolloutSearch(state, color, tr, capMs = 2000) {
  const top = rolloutCands(state, color, tr);
  if (!top) return null;
  yield* rolloutRun(top.slice(0, ROLLOUT_TOP), color, capMs);
  return top.slice(0, ROLLOUT_TOP).reduce((a, b) => b.sum > a.sum ? b : a).f;
}

/* האם העמדה (לפני המהלך של color) היא מהסוג שבו בודקים במשחקים קצרים */
function rolloutApplies(state, color) {
  return _variant !== "turkish" && ROLLOUT_KINDS.has(positionKind(state, color));
}

/* המועמדים לפי פלאי אחד, או null כשהעמדה אינה מהסוג החלש */
function rolloutCands(state, color, tr) {
  if (!rolloutApplies(state, color)) return null;
  const finals = uniqueFinalStates(tr);
  if (finals.length < 2 || finals.some(f => f.state.off[color] === 15)) return null;
  const race = isRace(state);
  return finals.map(f => ({ f, v: evaluate(f.state, color, race), sum: 0, games: 0 }))
    .sort((a, b) => b.v - a.v);
}

/* מריץ את המשחקים הקצרים; x.sum צובר את התוצאות מנקודת המבט של color */
function* rolloutRun(cands, color, capMs) {
  let seed = (Math.random() * 4294967296) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; let t = seed ^ (seed >>> 15); t = Math.imul(t, 0x2c1b3c6d) >>> 0; t ^= t >>> 12; return (t >>> 0) / 4294967296; };
  const d6r = () => 1 + Math.floor(rnd() * 6);
  const base = seed;
  const greedy = (s, c, d) => {
    const fs = uniqueFinalStates(generateTurns(s, c, d));
    if (!fs.length) return s;
    if (fs.length === 1) return fs[0].state;
    const r = isRace(s);
    let b = fs[0].state, bv = -Infinity;
    for (const f of fs) { const v = evaluate(f.state, c, r); if (v > bv) { bv = v; b = f.state; } }
    return b;
  };

  let games = 0;
  for (let g = 0; g < ROLLOUT_GAMES; g++) {
    for (const x of cands) {
      seed = (base + g * 131) >>> 0;        // אותן קוביות לכל המועמדים
      let s = x.f.state, c = -color, res = null;
      for (let t = 0; t < ROLLOUT_PLIES; t++) {
        const w = winner(s);
        if (w) { res = (w === color ? 1 : -1) * winKind(s, w); break; }
        /* שתי הזריקות הראשונות מרובדות: כל 36 הצירופים מופיעים באותה מידה */
        const k = t === 0 ? g % 36 : t === 1 ? (g + 5 * Math.floor(g / 36)) % 36 : -1;
        const d = k >= 0 ? [k % 6 + 1, Math.floor(k / 6) + 1] : [d6r(), d6r()];
        s = greedy(s, c, d); c = -c;
      }
      if (res === null) {
        const w = winner(s);
        if (w) res = (w === color ? 1 : -1) * winKind(s, w);
        else { const e = isRace(s) ? raceEquity(s, c, true) : gamEquity(s, c); res = c === color ? e : -e; }
      }
      x.sum += res; x.games++;
    }
    games++;
    const elapsed = yield games;
    if (games === 36 && 2 * elapsed > capMs) break;
  }
}

/* המאמן באותן עמדות: אחרי rateTurn (המהיר) בודקים במשחקים קצרים את
   חמשת המועמדים, את ההמלצה של החיפוש בעומק ואת המהלך ששוחק, ומעדכנים
   את הדירוג. ההפסד בשווי מתורגם להפסד הסתברות כמו ב-PR (שווי = 2p-1).
   מחזיר את הדירוג המעודכן (אותו אובייקט), או null כשאין מה לבדוק. */
function* rolloutRate(prevState, color, dice, finalState, r, capMs = 2000) {
  if (!r || r.forced || r.noMoves || r.score == null || (r.opening && r.opening.played)) return null;
  const tr = generateTurns(prevState, color, dice);
  const all = rolloutCands(prevState, color, tr);
  if (!all) return null;
  const chosenKey = stateKey(finalState);
  const deepKey = r.bestMoves ? stateKey(r.bestMoves.reduce((st, m) => applyMove(st, color, m).state, prevState)) : chosenKey;
  const cands = all.filter((x, i) => i < ROLLOUT_TOP || [chosenKey, deepKey].includes(stateKey(x.f.state)));
  const mine = cands.find(x => stateKey(x.f.state) === chosenKey);
  if (!mine) return null;
  yield* rolloutRun(cands, color, capMs);

  const best = cands.reduce((a, b) => b.sum > a.sum ? b : a);
  const race = isRace(prevState);
  const dp = Math.max(0, (best.sum - mine.sum) / mine.games / 2);
  const score = best === mine ? 100 : scoreFromProbLoss(dp, race);
  const bestState = best.f.state, chosenState = mine.f.state;
  r.score = score;
  r.grade = gradeForScore(score);
  r.probLoss = best === mine ? 0 : dp;
  r.bestMoves = score < 100 ? best.f.moves : null;
  r.errorKind = score >= 100 ? null : classifyError(prevState, color, chosenState, bestState, race);
  r.explanation = buildExplanation(prevState, color, chosenState, bestState, score, race,
    effectivePips(chosenState, color) - effectivePips(bestState, color));
  r.rollout = { games: mine.games, cands: cands.length };
  return r;
}

/* ---- הערכה עמוקה לדירוג ----
   המאמן דירג עד כה בפלאי אחד בזמן שהאלוף משחק בשני פלאי. נמדד על
   5,159 תורות: ההמלצה הייתה שונה מהמהלך של האלוף ב-19.4% מהתורות
   (23.2% בשלב הקשר), וב-6.8% מכלל התורות ההפרש עלה יותר מאחוז.
   לכן הדירוג משתמש באותו חיפוש. העלות כ-25ms לתור. */
/* אותו סף ואותו רוחב שרמת האלוף משתמשת בהם, כדי שמה שהמאמן ממליץ
   עליו יהיה בדיוק מה שהאלוף היה משחק. מהלך שכבר עכשיו גרוע ב-2%
   לא יהפוך לטוב ביותר אחרי החיפוש, וכל מועמד עולה כ-10ms (רובם
   ביצירת המהלכים של היריב). */
const DEEP_RATE_CAND = CHAMPION_CAND;
const DEEP_RATE_WINDOW = CHAMPION_WIDTH;

/* בסוגי העמדות שבהם הרשת חלשה המהלך הנכון מדורג לפעמים נמוך בפלאי
   האחד, ואז הוא לא נבדק בעומק והמאמן לא רואה את הטעות. שם המאמן בודק
   בעומק יותר מועמדים ובטווח רחב יותר. נמדד מול GNU Backgammon 2-ply על
   500 ההחלטות של tests/coach-bench.js: טעות בינונית (0.04-0.16) שהמאמן
   לא ראה בכלל ירדה מ-24% ל-16%, המלצה גרועה (0.04+) מ-12.4% ל-9.4%,
   בלי אף "טעות" על מהלך תקין. עומק 3 מקוצר שיפר עוד (11%), אבל עלה
   כשנייה לתור — יותר מדי לטלפון. המועמדים הנוספים נבדקים רק כל עוד
   הדירוג לא עבר DEEP_WIDE_BUDGET_MS, כך שבעמדות כבדות (או בטלפון איטי)
   הזמן לא קופץ; המועמדים הרגילים נבדקים תמיד. האלוף לא משתנה: זה רק
   בדירוג. */
const DEEP_WIDE_KINDS = new Set(["prime", "blitz", "bearoff-vs-straggler", "bearoff-vs-anchors", "lopsided", "backgame"]);
const DEEP_WIDE_CAND = 24, DEEP_WIDE_WINDOW = 0.08, DEEP_WIDE_BUDGET_MS = 150;

/* התוחלת אחרי המהלך, על פני 21 זריקות היריב */
function deepValue(state, color, race) {
  if (state.off[color] === 15) return 1;
  if (state.off[-color] === 15) return 0;
  let exp = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      const w = d1 === d2 ? 1 : 2;
      const oppFinals = uniqueFinalStates(generateTurns(state, -color, [d1, d2]));
      if (!oppFinals.length) { exp += w * leafValue(state, color, race); continue; }
      let worst = Infinity;
      for (const of_ of oppFinals) {
        const v = leafValue(of_.state, color, race);
        if (v < worst) worst = v;
      }
      exp += w * worst;
    }
  }
  return exp / 36;
}

/* מחשב מחדש בעומק את המועמדים הטובים ואת המהלך שנבחר, וממיין שוב.
   מועמדים רחוקים נשארים בהערכת הפלאי האחד — הם גרועים ממילא. */
function deepRescore(scored, color, race, chosenKey, wide) {
  const top = scored[0].v;
  const t0 = Date.now();
  const deep = [];
  for (let i = 0; i < scored.length; i++) {
    const x = scored[i];
    const isChosen = chosenKey && stateKey(x.f.state) === chosenKey;
    const core = i < DEEP_RATE_CAND && top - x.v <= DEEP_RATE_WINDOW;
    const extra = wide && !core && i < DEEP_WIDE_CAND && top - x.v <= DEEP_WIDE_WINDOW && Date.now() - t0 < DEEP_WIDE_BUDGET_MS;
    const near = core || extra;
    deep.push(near || isChosen ? { f: x.f, v: deepValue(x.f.state, color, race), deep: true }
                               : { f: x.f, v: x.v, deep: false });
  }
  /* ערכי הפלאי האחד והשניים אינם באותה סקאלה בדיוק; המועמדים הרדודים
     מוזזים אל מתחת לגרוע שבעמוקים כדי שלא יתערבבו. */
  let minDeep = Infinity;
  for (const d of deep) if (d.deep && d.v < minDeep) minDeep = d.v;
  for (const d of deep) if (!d.deep && d.v > minDeep) d.v = minDeep - 1e-6;
  return deep.sort((a, b) => b.v - a.v);
}

/* ---- ספר פתיחות ----
   15 הזריקות של התור הראשון, לפי rollouts מפורסמים. הזריקה הראשונה
   לעולם אינה דאבל, ולכן אלה כל האפשרויות. הערך הוא רשימת המהלכים
   המקובלים (יש זריקות עם יותר מתשובה אחת נכונה) ושם המהלך בעברית. */
const OPENING_BOOK = {
  "1-3": { plays: ["8/5 6/5"], name: "בניית נקודת ה-5 — הנקודה הטובה בלוח" },
  "2-4": { plays: ["8/4 6/4"], name: "בניית נקודת ה-4" },
  "3-5": { plays: ["8/3 6/3"], name: "בניית נקודת ה-3" },
  "1-6": { plays: ["13/7 8/7"], name: "בניית נקודת הבר" },
  "5-6": { plays: ["24/18 18/13"], name: "ריצה — החייל האחורי בורח לבטחה" },
  "4-6": { plays: ["24/18 13/9", "8/2 6/2"], name: "ריצה חלקית ובניית חייל" },
  "3-6": { plays: ["24/18 13/10"], name: "ריצה חלקית ובניית חייל" },
  "2-6": { plays: ["24/18 13/11", "13/11 13/7"], name: "ריצה חלקית ובניית חייל" },
  "4-5": { plays: ["24/20 13/8"], name: "עוגן בנקודת ה-20 ופיתוח" },
  "2-5": { plays: ["13/11 13/8"], name: "שני חיילים בונים" },
  "1-5": { plays: ["24/23 13/8"], name: "פיתוח עם חייל אחורי מתקדם" },
  "3-4": { plays: ["24/20 13/10", "13/9 13/10"], name: "פיתוח כפול" },
  "1-4": { plays: ["24/23 13/9"], name: "פיתוח עם חייל אחורי מתקדם" },
  "2-3": { plays: ["24/21 13/11", "13/11 13/10"], name: "פיתוח כפול" },
  "1-2": { plays: ["13/11 24/23", "13/11 6/5"], name: "פיתוח, או הנחת חייל על נקודת ה-5" },
};

/* הלוח ההתחלתי: שתי נקודות עם 2, שתיים עם 5, שתיים עם 3 */
function isOpeningPosition(s) {
  if (s.bar[WHITE] || s.bar[BLACK] || s.off[WHITE] || s.off[BLACK]) return false;
  const init = initialState();
  for (let i = 0; i < 24; i++) if (s.points[i] !== init.points[i]) return false;
  return true;
}

/* תיאור מהלך בסימון המקובל, מנקודת מבטו של c */
function moveNotation(moves, c) {
  return moves.map(m => {
    const from = m.from === "bar" || m.from === -1 ? "bar" : pipOf(m.from, c);
    const to = m.to === "off" || m.to < 0 || m.to > 23 ? "off" : pipOf(m.to, c);
    return `${from}/${to}`;
  }).sort().join(" ");
}

/* מחזיר את ערך הספר לעמדת פתיחה, או null */
function openingEntry(state, color, dice) {
  if (_variant !== "regular" || !isOpeningPosition(state)) return null;
  const key = Math.min(dice[0], dice[1]) + "-" + Math.max(dice[0], dice[1]);
  const e = OPENING_BOOK[key];
  if (!e) return null;
  return { ...e, keys: e.plays.map(p => p.split(" ").sort().join(" ")), color };
}

/* ---- סיווג טעות לפי מה שפוספס ---- */
const ERROR_KINDS = {
  attack: "התקפה",
  build: "בנייה",
  defend: "הגנה",
  race: "מרוץ",
};

/* הסוג נקבע לפי ההפרש בין המהלך הנכון לשלי — כלומר לפי מה שפוספס,
   ולא לפי מה שהמהלך שלי עשה. */
function classifyError(prev, c, chosen, best, race) {
  if (race) return "race";
  const fc = turnFeatures(chosen, c), fb = turnFeatures(best, c);
  const hits = chosen.bar[-c] - prev.bar[-c], bestHits = best.bar[-c] - prev.bar[-c];
  if (bestHits > hits) return "attack";
  if (fb.points > fc.points || fb.prime > fc.prime) return "build";
  if (fc.shots > fb.shots) return "defend";
  if (fb.homePoints > fc.homePoints) return "build";
  if (fb.off > fc.off) return "race";
  return "build";                       // שאר ההפרשים הם מיקום חיילים
}

/* ---- בחירות AI לזריקות הטורקיות המיוחדות ---- */

/* חוק 3-4: בוחר את הדאבל (1..6) שנותן את העמדה הטובה ביותר */
function aiChooseDouble(state, color) {
  let bestDie = 6, bestV = -Infinity, bestFinal = null;
  for (let d = 1; d <= 6; d++) {
    const finals = uniqueFinalStates(generateTurns(state, color, [d, d]));
    for (const f of finals) {
      const v = evaluate(f.state, color);
      if (v > bestV) { bestV = v; bestDie = d; bestFinal = f; }
    }
  }
  return { die: bestDie, final: bestFinal };
}

/* חוק 5-6: בוחר בחמדנות שתי העברות חופשיות — הטובה ביותר, ואז השנייה */
function aiRelocate(state, color) {
  const moves = [];
  let s = state;
  for (let step = 0; step < 2; step++) {
    const cands = relocateSingleMoves(s, color);
    if (!cands.length) break;
    let best = null, bestV = -Infinity, bestState = null, bestHit = false;
    for (const m of cands) {
      const r = applyMove(s, color, m);
      const v = evaluateFast(r.state, color);
      if (v > bestV) { bestV = v; best = m; bestState = r.state; bestHit = r.hit; }
    }
    if (!best) break;
    moves.push({ from: best.from, to: best.to, die: 0, hit: bestHit, relocate: true });
    s = bestState;
  }
  return { moves, state: s };
}

/* ==========================================================================
   דירוג מהלכים + הסברים בעברית
   ========================================================================== */

const GRADES = [
  { min: 95, label: "מצוין", cls: "g-excellent" },
  { min: 85, label: "טוב מאוד", cls: "g-verygood" },
  { min: 70, label: "טוב", cls: "g-good" },
  { min: 55, label: "סביר", cls: "g-ok" },
  { min: 40, label: "לא מדויק", cls: "g-inaccurate" },
  { min: 25, label: "טעות", cls: "g-mistake" },
  { min: 0, label: "טעות חמורה", cls: "g-blunder" },
];

function gradeForScore(score) {
  return GRADES.find(g => score >= g.min);
}

function turnFeatures(s, c) {
  return {
    shots: shotsAgainst(s, c),
    oppBar: s.bar[-c],
    off: s.off[c],
    points: madePointsCount(s, c),
    prime: longestPrime(s, c),
    homePoints: homeBoardPoints(s, c),
  };
}

/* אילו נקודות-מפתח נבנו במהלך (לפי פיפ של השחקן) */
function newKeyPoints(prev, next, c) {
  const keys = [];
  for (let i = 0; i < 24; i++) {
    if (ownCount(next, i, c) >= 2 && ownCount(prev, i, c) < 2) {
      const p = pipOf(i, c);
      if (p >= 4 && p <= 7) keys.push(p);
    }
  }
  return keys;
}

function buildExplanation(prev, c, chosen, bestState, score, race, wastedPips) {
  const fc = turnFeatures(chosen, c);
  const fb = turnFeatures(bestState, c);
  const hits = chosen.bar[-c] - prev.bar[-c];
  const bestHits = bestState.bar[-c] - prev.bar[-c];
  const offGain = chosen.off[c] - prev.off[c];

  /* במרוץ אין מגע בין הצדדים: אין הכאות, אין חשיפה, אין חומות ואין
     נקודות אסטרטגיות. נשארים רק מספרים — כמה חיילים ירדו וכמה פיפים
     התבזבזו — ולכן המרוץ מקבל ענף משלו, גם כשהציון מלא. */
  if (race) {
    if (score >= 95) {
      if (offGain >= 2) return `הורדת ${offGain} חיילים בתור אחד — קצב מעולה.`;
      if (offGain === 1) return "הורדת חייל מהלוח בלי לבזבז פיפים — בדיוק מה שצריך במרוץ.";
      return "החלוקה הכי יעילה של הקוביות — לא בוזבז אף פיפ.";
    }
    const r = [];
    if (fb.off > fc.off) r.push("היה אפשר להוריד יותר חיילים מהלוח");
    if (wastedPips >= 1) r.push(`המהלך מבזבז כ-${Math.round(wastedPips)} פיפים — חלוקה אחרת של הקוביות הייתה מקצרת את המרוץ`);
    if (fb.homePoints > fc.homePoints) r.push("חור בבית עולה תור בהמשך ההוצאה");
    if (!r.length) r.push("חלוקה אחרת של הקוביות הייתה יעילה יותר למרוץ");
    return r.slice(0, 2).join(", וגם: ") + ".";
  }

  if (score >= 95) {
    if (hits > 0) return hits > 1 ? "הכית שני חיילים של היריב ושלחת אותם לבר — מכה כפולה!" : "הכית חייל של היריב ושלחת אותו לבר. מהלך חזק!";
    const keys = newKeyPoints(prev, chosen, c);
    if (keys.length) return `בנית נקודה אסטרטגית (נקודה ${keys[0]}) — שליטה מצוינת בלוח.`;
    if (offGain >= 2) return `הורדת ${offGain} חיילים מהלוח בתור אחד — קצב מעולה.`;
    if (offGain === 1) return "הורדת חייל מהלוח — התקדמות יפה לסיום.";
    if (fc.shots === 0) return "מהלך בטוח ומדויק — לא השארת אף חייל חשוף.";
    return "המהלך הטוב ביותר האפשרי עם הקוביות האלה.";
  }

  const reasons = [];
  if (bestHits > hits) {
    reasons.push("פספסת הזדמנות להכות חייל של היריב");
  }
  if (fc.shots - fb.shots >= 4) {
    reasons.push(`המהלך משאיר חשיפה גבוהה (${fc.shots} דרכי פגיעה מתוך 36) — היה מהלך בטוח יותר`);
  }
  if (fb.prime > fc.prime) {
    reasons.push("היה עדיף להאריך את החומה שחוסמת את היריב");
  } else if (fb.points > fc.points) {
    reasons.push("היה עדיף לבנות נקודה במקום לפזר חיילים");
  }
  if (fb.off > fc.off) {
    reasons.push("היה אפשר להוריד יותר חיילים מהלוח");
  }
  if (fb.homePoints > fc.homePoints && chosen.bar[-c] > 0) {
    reasons.push("כשחייל של היריב על הבר כדאי לחזק את הבית שלך");
  }
  if (reasons.length === 0) {
    reasons.push("מבחינת המרוץ וחלוקת החיילים היה מהלך מדויק יותר");
  }
  return reasons.slice(0, 2).join(", וגם: ") + ".";
}

/* ---- דירוג מהלכים ----
   הדירוג נמדד בהפסד הסתברות הניצחון, לא בהפרש ציוני ההערכה, כי לסקאלת
   הציון יש משמעות שונה בקשר ובמרוץ. */

/* פיפים שיתבזבזו בהוצאה: חייל על נקודה נמוכה לא מנצל קובייה גבוהה,
   ערימה עמוקה כופה בזבוז, וחור בבית מאלץ מהלכים לא יעילים.
   משמש להסתברות ניצחון במרוץ, שהיא פונקציה של ספירת הפיפים. */
function raceWastage(s, c) {
  let w = 0;
  for (let i = 0; i < 24; i++) {
    const n = ownCount(s, i, c);
    if (!n) continue;
    const p = pipOf(i, c);
    if (p <= 6) {
      w += n * (6 - p) * 0.14;
      if (n > 2) w += (n - 2) * (7 - p) * 0.12;
    } else if (n > 3) {
      w += (n - 3) * 0.55;
    }
  }
  if (pipCount(s, c) > 0) {
    for (let p = 1; p <= 6; p++) {
      const idx = c === WHITE ? p - 1 : 24 - p;
      if (ownCount(s, idx, c) === 0) w += 0.35;
    }
  }
  return w;
}

function effectivePips(s, c) { return pipCount(s, c) + raceWastage(s, c); }

/* מעברי רבע: חייל שעוד לא בבית יצטרך לפחות עוד תנועה אחת רק כדי
   להגיע, ולכן הוא עולה יותר מהפיפים שלו. נמדד: הוספת המעברים היא
   מה שמסביר את רוב שגיאת מודל הפיפים במרוץ שלפני ההוצאה. */
function raceCrossovers(s, c) {
  let x = 0;
  for (let i = 0; i < 24; i++) {
    const n = ownCount(s, i, c);
    if (n) x += n * Math.max(0, Math.ceil(pipOf(i, c) / 6) - 1);
  }
  return x + s.bar[c] * 4;
}

/* פיפים אפקטיביים למרוץ. המקדמים כוילו על 420 עמדות מרוץ מול 300
   הרצות כל אחת, ואומתו בפיצול הנתונים לשניים: השגיאה על נתונים
   שלא השתתפו בכיול היא 1.1%-2.5%, מול 3.3%-4.3% של המודל הקודם.
   כיול מחדש של שני המקדמים על 800 עמדות דייק עוד את ההסתברות, אבל
   שיחק מעט פחות טוב במשחקים מזווגים, ולכן נשארו כמו שהם. */
const RACE_W = 2, RACE_X = 1;
function raceEffPips(s, c) {
  return pipCount(s, c) + RACE_W * raceWastage(s, c) + RACE_X * raceCrossovers(s, c);
}

/* שיפועי ההמרה מפער בציון pubeval להפסד בהסתברות ניצחון. שתי קבוצות
   המשקולות — קשר ומרוץ — הן בסקאלות שונות ולכן לכל שלב שיפוע משלו.
   שניהם נמדדו ב-rollout מזווג: בקשר loss=7.6 → 15.0% נמדד מול 15.0%
   חזוי, ובמרוץ gap=4.4 → 1.5% נמדד מול 1.9% חזוי. שיפוע המרוץ קטן פי
   כ-4.7 כי סקאלת משקולות המרוץ גדולה יותר. */
const CONTACT_K = 0.0815;
const RACE_K = 0.0173;

/* במרוץ המקורב (לא כל החיילים בבית) המודל מגזים בהפרש בין מהלכים.
   נמדד על 44 זוגות מהלכים מול 500 הרצות כל אחד: הפער האמיתי הוא
   0.68 מהפער שהמודל מראה. בהוצאה המדויקת השיפוע הוא 1.01, כלומר
   שם אין מה לתקן. */
const RACE_GAP_SLOPE = 0.68;

function probLossFromGap(gap, race, approxRace) {
  if (gap <= 0) return 0;
  /* עם רשת המארסים ההפרש הוא בנקודות שווי. סולם הציון וה-PR בנויים
     על הפסד הסתברות, והיחס המקובל הוא ששווי שווה כשתי הסתברויות
     (ניצחון +1 מול הפסד -1), ולכן חלוקה בשתיים. */
  if (gamNet() && _variant !== "turkish") {
    const g = (approxRace ? gap * RACE_GAP_SLOPE : gap) / 2;
    return Math.min(1, g);
  }
  /* ערכי הרשת בת הפלט היחיד הם הסתברויות, וההפרש הוא ההפסד עצמו. */
  if (evalNet() && _variant !== "turkish") {
    return Math.min(1, approxRace ? gap * RACE_GAP_SLOPE : gap);
  }
  if (gap > 1e6) return 1;                          // המהלך האחר מסיים בניצחון
  return 1 / (1 + Math.exp(-(race ? RACE_K : CONTACT_K) * gap)) - 0.5;
}

/* הגרסה הטורקית נשארת על סולם הציונים שקדם לכיול. אין לי מדידת rollout
   עבורה — הזריקות המיוחדות שלה אינן חלק מ-rules.js — ובלי מדידה אין
   בסיס להחליף את הכיול שלה, ולכן גם הדירוג וגם דרגות הקושי שלה נשארים
   כשהיו. */
const TURKISH_BAND = { easy: [50, 70], medium: [70, 85], hard: [85, 95], champion: [95, 100] };

function turkishScoreOfLoss(loss) {
  loss = Math.max(0, loss);
  return loss <= 0.25 ? 100 : Math.max(5, Math.round(100 - loss * 3.5));
}

/* ציון 5..100 לפי סולם הטעויות המקובל בשש-בש. ההמרה לדרגות שב-GRADES:
   הפסד של 1% → מעולה, 2% → טוב, 4% → סביר, 8% → טעות, 15% ומעלה →
   טעות חמורה. */
/* במרוץ הסף סלחני יותר. שם ההסתברות מחושבת במדויק, ולכן שני מהלכים
   יכולים להיבדל ב-0.5% אמיתיים — הפרש שאינו טעות אלא שקילות מעשית,
   ואין טעם להוריד עליו ציון. בקשר הסף נשאר ברעש המדידה. */
const SCORE_FLOOR = { contact: 0.004, race: 0.015 };

function scoreFromProbLoss(dp, race) {
  const floor = race ? SCORE_FLOOR.race : SCORE_FLOOR.contact;
  if (dp <= floor) return 100;
  return Math.max(5, Math.round(100 * Math.exp(-(dp - floor) / 0.075)));
}

/* ההיפוך של scoreFromProbLoss — להסבת ממוצע ציונים חזרה להפסד הסתברות */
function probLossFromScore(score, race) {
  const floor = race ? SCORE_FLOOR.race : SCORE_FLOOR.contact;
  return Math.max(0, floor - 0.075 * Math.log(Math.max(5, score) / 100));
}

function rateTurn(prevState, color, dice, finalState) {
  const tr = generateTurns(prevState, color, dice);
  if (tr.maxLen === 0) return { noMoves: true, score: null };

  const finals = uniqueFinalStates(tr);
  const forced = finals.length === 1;
  const turkish = _variant === "turkish";

  /* דגל אחד לכל ההחלטה, נקבע מהעמדה שממנה בוחרים */
  const race = isRace(prevState);
  const approxRace = race && !raceIsExact(prevState);
  const chosenKey = stateKey(finalState);
  let scored = finals.map(f => ({ f, v: evaluate(f.state, color, race) })).sort((a, b) => b.v - a.v);

  /* דירוג בעומק — אותו חיפוש שרמת האלוף משחקת בו. בגרסה הטורקית
     ההערכה היא היוריסטיקה בסקאלה אחרת, ושם נשאר הדירוג הרדוד. */
  if (!forced && !turkish) {
    const wide = !race && DEEP_WIDE_KINDS.has(positionKind(prevState, color));
    scored = deepRescore(scored, color, race, chosenKey, wide);
  }

  /* ספר פתיחות: בתור הראשון המהלך המקובל הוא אמת המידה */
  const book = forced ? null : openingEntry(prevState, color, dice);
  let bookPlayed = false;
  if (book) {
    /* המהלך שבספר הופך לאמת המידה, גם אם ההערכה שלנו מדרגת אחרת */
    const idx = scored.findIndex(x => book.keys.includes(moveNotation(x.f.moves, color)));
    if (idx > 0) { const [b] = scored.splice(idx, 1); scored.unshift(b); }
    const mine = scored.find(x => stateKey(x.f.state) === chosenKey);
    bookPlayed = !!mine && book.keys.includes(moveNotation(mine.f.moves, color));
  }

  const bestState = scored[0].f.state;
  const found = scored.find(x => stateKey(x.f.state) === chosenKey);
  const chosenState = found ? found.f.state : finalState;
  const chosenV = found ? found.v
    : (turkish ? evaluate(chosenState, color, race) : deepValue(chosenState, color, race));
  const gap = scored[0].v - chosenV;

  const dp = (forced || turkish || bookPlayed) ? 0 : probLossFromGap(gap, race, approxRace);
  const score = forced || bookPlayed ? 100
    : turkish ? turkishScoreOfLoss(gap)
    : scoreFromProbLoss(dp, race);

  const grade = gradeForScore(score);
  const errorKind = (forced || turkish || score >= 100) ? null
    : classifyError(prevState, color, chosenState, bestState, race);

  let explanation;
  if (forced) explanation = "הייתה רק אפשרות אחת — מהלך כפוי.";
  else if (bookPlayed) explanation = `זו הפתיחה המקובלת ל-${dice[0]}-${dice[1]}: ${book.name}.`;
  else if (book) explanation = score >= 100
    ? `מהלך סביר. הפתיחה המקובלת ל-${dice[0]}-${dice[1]} היא ${book.plays[0]} — ${book.name}.`
    : `הפתיחה המקובלת ל-${dice[0]}-${dice[1]} היא ${book.plays[0]} — ${book.name}.`;
  else explanation = buildExplanation(prevState, color, chosenState, bestState, score, race,
                       effectivePips(chosenState, color) - effectivePips(bestState, color));

  const bestMoves = (!forced && score < 100) ? scored[0].f.moves : null;

  return { score, grade, probLoss: dp, forced, explanation, bestMoves, errorKind,
           opening: book ? { name: book.name, played: bookPlayed } : null };
}

/* סיכום דירוגים לסוף המשחק */
function summarizeRatings(ratings) {
  const rated = ratings.filter(r => r.score != null && !r.forced && !r.noMoves);
  if (rated.length === 0) {
    return { count: 0, avg: null, grade: null, dist: [], worst: [] };
  }
  const avg = Math.round(rated.reduce((t, r) => t + r.score, 0) / rated.length);
  const grade = gradeForScore(avg);
  const dist = GRADES.map(g => ({
    label: g.label, cls: g.cls,
    count: rated.filter(r => r.grade.label === g.label).length,
  })).filter(d => d.count > 0);
  /* ממוינים לפי מה שהמהלך עלה באמת, לא לפי הציון: סולם הציון שונה
     בין קשר למרוץ, והשורה התחתונה מדברת על מחיר. */
  const worst = rated.slice().sort((a, b) => (b.probLoss || 0) - (a.probLoss || 0))
    .slice(0, 4).filter(r => r.score < 95);
  return { count: rated.length, avg, grade, dist, worst };
}

/* ==========================================================================
   המרוץ — חישוב מתמטי במקום הרשת
   ==========================================================================
   כשאין יותר מגע בין הצדדים המשחק הוא תרגיל בהסתברות, ואין צורך לנחש
   אותו. הרשת דווקא חלשה כאן: נמדד שבמרוץ שווה שבו הצד שעל התור מפגר
   ב-9 פיפים היא נותנת לו 60% במקום 34% — היא למדה "מי שעל התור מוביל"
   ולא כמה עולה פיגור. לכן המרוץ מחושב כאן, והרשת משמשת רק בשלב הקשר.

   שני הצדדים בבית → חישוב מדויק מהתפלגות מספר התורות עד סיום ההוצאה.
   אחרת → מודל הפיפים, שסטיית התקן שלו ידועה ומדודה. */

/* ---- התפלגות מספר התורות להוצאת כל החיילים, לצד אחד ----
   העמדה מיוצגת כמספר שלם: ארבעה ביטים לכל אחת משש הנקודות, כך
   שהחישוב כולו בלי הקצאות זיכרון. מסד כזה נבנה פעם אחת ונשמר. */
const BO_MAX = 26;                     // אורך ההתפלגות; הזנב נצבר בתא האחרון
const _boMemo = new Map();             // עמדה -> התפלגות (Float32Array)
const _boE = new Map();                // עמדה -> תוחלת מספר התורות
const boAt = (v, p) => (v >> (4 * (p - 1))) & 15;

/* ספירת חיילים לפי מרחק מהיציאה, 1..6, כמספר אחד. -1 אם לא כולם בבית. */
function boEncode(s, c) {
  if (s.bar[c] > 0) return -1;
  let v = 0, total = 0;
  for (let i = 0; i < 24; i++) {
    const k = ownCount(s, i, c);
    if (!k) continue;
    const p = pipOf(i, c);
    if (p > 6) return -1;
    v += k << (4 * (p - 1));
    total += k;
  }
  return total > BO_LIMIT ? -1 : v;
}

/* מעבר לסף הזה אסור לחשב באמצע תור: עמדה עם 15 חיילים גוררת את כל
   המסד (54,234 עמדות, כ-4 שניות). עד 10 חיילים הבנייה היא 51ms ולכן
   נעשית במקום. את השאר ממלא warmBearoff ברקע, וכל עוד לא התמלא
   משמש מודל הפיפים. */
const BO_SYNC = 10;
const BO_LIMIT = 15;

/* כל העמדות שאפשר להגיע אליהן בקובייה אחת, נדחפות ל-out */
function boMoves(v, d, out) {
  const n0 = out.length;
  let high = 0;
  for (let p = 6; p >= 1; p--) if (boAt(v, p)) { high = p; break; }
  if (!high) return 0;
  for (let p = d + 1; p <= 6; p++) {
    if (boAt(v, p)) out.push(v - (1 << (4 * (p - 1))) + (1 << (4 * (p - 1 - d))));
  }
  if (boAt(v, d)) out.push(v - (1 << (4 * (d - 1))));            // הורדה מדויקת
  else if (high < d) out.push(v - (1 << (4 * (high - 1))));      // הורדה מנקודה נמוכה
  return out.length - n0;
}

const _boA = [], _boB = [], _boC = [];
/* כל העמדות אחרי הטלה שלמה, בלי כפילויות */
function boAfterRoll(v, d1, d2, out) {
  out.length = 0;
  const seen = new Set();
  const push = x => { if (!seen.has(x)) { seen.add(x); out.push(x); } };
  if (d1 === d2) {
    let cur = [v];
    for (let k = 0; k < 4; k++) {
      const nxt = [], seen2 = new Set();
      for (const x of cur) {
        _boA.length = 0;
        if (!boMoves(x, d1, _boA)) { if (!seen2.has(x)) { seen2.add(x); nxt.push(x); } continue; }
        for (const m of _boA) if (!seen2.has(m)) { seen2.add(m); nxt.push(m); }
      }
      cur = nxt;
    }
    for (const x of cur) push(x);
  } else {
    for (let o = 0; o < 2; o++) {
      const a = o ? d2 : d1, b = o ? d1 : d2;
      _boB.length = 0;
      if (!boMoves(v, a, _boB)) { push(v); continue; }
      for (const m of _boB) {
        _boC.length = 0;
        if (!boMoves(m, b, _boC)) { push(m); continue; }
        for (const m2 of _boC) push(m2);
      }
    }
  }
}

/* ההתפלגות עצמה. כל הטלה מורידה פיפים, ולכן הרקורסיה מסתיימת.
   בחירת המהלך לפי תוחלת מספר התורות — הקריטריון המקובל בהוצאה. */
function boDist(v) {
  const hit = _boMemo.get(v);
  if (hit) return hit;
  const out = new Float32Array(BO_MAX);
  if (v === 0) { out[0] = 1; _boMemo.set(v, out); _boE.set(v, 0); return out; }
  const cands = [];
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      const w = (d1 === d2 ? 1 : 2) / 36;
      boAfterRoll(v, d1, d2, cands);
      let best = cands[0], bestE = Infinity;
      for (let i = 0; i < cands.length; i++) {
        const e = boExp(cands[i]);
        if (e < bestE) { bestE = e; best = cands[i]; }
      }
      const sub = boDist(best);
      for (let i = 0; i + 1 < BO_MAX; i++) out[i + 1] += w * sub[i];
      out[BO_MAX - 1] += w * sub[BO_MAX - 1];
    }
  }
  _boMemo.set(v, out);
  let e = 0;
  for (let i = 0; i < BO_MAX; i++) e += i * out[i];
  _boE.set(v, e);
  return out;
}
function boExp(v) {
  const e = _boE.get(v);
  if (e !== undefined) return e;
  boDist(v);
  return _boE.get(v);
}

function boTotal(v) {
  let t = 0;
  for (let p = 1; p <= 6; p++) t += boAt(v, p);
  return t;
}
const boReady = v => _boMemo.has(v) || boTotal(v) <= BO_SYNC;

/* האם ההסתברות בעמדה הזו מחושבת במדויק (שני הצדדים בבית ובמסד) */
function raceIsExact(s) {
  const a = boEncode(s, WHITE), b = boEncode(s, BLACK);
  return a >= 0 && b >= 0 && boReady(a) && boReady(b);
}

/* ---- מילוי המסד ברקע ----
   כל העמדות, ממוינות לפי סכום הפיפים: הילדים של עמדה תמיד קלים ממנה,
   ולכן מילוי בסדר הזה אינו דורש רקורסיה עמוקה. האפליקציה קוראת לזה
   בזמן המתנה עם תקציב זמן, עד ש-done. */
let _boQueue = null, _boAt = 0;

function boBuildQueue() {
  const all = [];
  const n = [0, 0, 0, 0, 0, 0];
  (function rec(p, left) {
    if (p === 6) {
      n[5] = left;
      let v = 0, pips = 0;
      for (let k = 0; k < 6; k++) { v += n[k] << (4 * k); pips += n[k] * (k + 1); }
      all.push([pips, v]);
      return;
    }
    for (let k = 0; k <= left; k++) { n[p] = k; rec(p + 1, left - k); }
  })(0, 15);
  all.sort((a, b) => a[0] - b[0]);
  return all.map(x => x[1]);
}

/* מחזיר את שיעור ההתקדמות, 1 כשהמסד מלא */
function warmBearoff(budgetMs = 12) {
  if (_boQueue === null) _boQueue = boBuildQueue();
  const t0 = Date.now();
  while (_boAt < _boQueue.length) {
    const v = _boQueue[_boAt++];
    if (!_boMemo.has(v)) boDist(v);
    if ((_boAt & 63) === 0 && Date.now() - t0 >= budgetMs) break;
  }
  return _boAt / _boQueue.length;
}

/* הצד שמתחיל מנצח אם מספר התורות שלו קטן או שווה לשל היריב */
function boRaceP(A, B) {
  let p = 0, bCum = 0;
  for (let k = 0; k < BO_MAX; k++) {
    if (A[k] > 0) p += A[k] * (1 - bCum);        // ליריב נדרשים לפחות k תורות
    bCum += B[k];
  }
  return Math.min(1, Math.max(0, p));
}

/* ההסתברות במרוץ. onRoll — האם התור של color להטיל כעת. */
function raceWinProb(state, color, onRoll) {
  if (state.off[color] === 15) return 1;
  if (state.off[-color] === 15) return 0;
  const me = boEncode(state, color), op = boEncode(state, -color);
  if (me >= 0 && op >= 0 && boReady(me) && boReady(op)) {
    const A = boDist(me), B = boDist(op);
    return onRoll ? boRaceP(A, B) : 1 - boRaceP(B, A);
  }
  /* לא כולם בבית: מודל רציף על פיפים אפקטיביים. במרוץ קצר פיפ שווה
     יותר, ולכן השיפוע יורד עם אורך המרוץ (בחזקת 0.8 שנמדדה, קרוב
     לשורש). השיפוע והזיכוי על התור כוילו על 800 עמדות מרוץ מול 1,000
     משחקים כל אחת; שגיאה על חצי הבדיקה 1.9% מול 2.4% בנוסחת השורש
     הקודמת, ובמרוצים של 150+ פיפים 1.9% מול 4.3%. */
  const my = raceEffPips(state, color);
  const opp = raceEffPips(state, -color);
  if (my <= 0) return 1;
  if (opp <= 0) return 0;
  const lead = (opp - my) + (onRoll ? 5 : -5);
  return 1 / (1 + Math.exp(-(6.39 / Math.pow(my + opp, 0.81)) * lead));
}

/* השווי בנקודות במרוץ.
   אחרי שצד הוריד חייל אחד מארס כבר אינו אפשרי, ואז 2p-1 הוא מדויק
   בדיוק כמו ההסתברות. כשאיש עוד לא הוריד, מארס עדיין אפשרי והמסד
   אינו יודע לחשב אותו — אבל נמדד על 1,200 משחקים: מתוך 245 מרוצים
   שהתחילו כך, רק 5 נגמרו במארס, כלומר 2.0%, וכולם בפערים של כ-71
   פיפ. לעומת זאת הרשת טועה במרוץ ב-13 נקודות אחוז בהסתברות עצמה
   (78.1% אמיתי מול 64.5% שלה). לכן המודל המדויק עדיף גם במחיר
   ההתעלמות מאותם 2%.
   התיקון הנכון הוא תוספת למסד שתחשב גם את הסתברות המארס. */
function raceEquity(state, color, onRoll) {
  const p = raceWinProb(state, color, onRoll);
  return 2 * p - 1 + raceGammonTerm(state, color, onRoll, p);
}

/* כל עוד צד לא הוריד אף חייל, מארס עדיין אפשרי — והנוסחה למעלה עיוורת
   אליו. נמדד על 48 עמדות כאלה מול 360 משחקים מכל אחת: השווי האמיתי
   היה ±1.4 עד ±2.8 בעוד הנוסחה נתנה ±1 בדיוק, סטייה ממוצעת של 0.96
   נקודות. לכן ההסתברות לנצח נשארת מהמסד, וסיכויי המארס נלקחים מהרשת,
   מוגבלים כך שלא יעלו על סיכוי הניצחון או ההפסד עצמו. */
function raceGammonTerm(state, color, onRoll, p) {
  if (_variant === "turkish" || !gamNet()) return 0;
  if (state.off[color] > 0 && state.off[-color] > 0) return 0;
  if (state.off[color] === 15 || state.off[-color] === 15) return 0;
  const o = gamOut(state, onRoll ? color : -color);
  const winG = onRoll ? o[1] + o[2] : o[3] + o[4];
  const loseG = onRoll ? o[3] + o[4] : o[1] + o[2];
  return Math.min(winG, 2 * p) - Math.min(loseG, 2 * (1 - p));
}

/* ==========================================================================
   קוביית הכפלה — החלטת AI: האם להכפיל, והאם לקבל הכפלה
   ========================================================================== */
/* onRoll — האם התור של color להטיל כעת. במרוץ זה שווה כחצי הטלה.
   המקדמים כאן כוילו ל-pubeval, כלומר לשש-בש רגיל; בגרסה הטורקית
   ההחלטה על הקוביה נחתכת ב-shouldDouble לפני שמגיעים לכאן. */
function winProbability(state, color, onRoll = true) {
  /* מרוץ — חישוב; קשר — הרשת. הרשת חלשה במרוץ (ראו ההערה למעלה). */
  if (_variant !== "turkish" && isRace(state)) return raceWinProb(state, color, onRoll);
  if (_variant !== "turkish") {
    if (state.off[color] === 15) return 1;
    if (state.off[-color] === 15) return 0;
    /* הפלט הראשון של רשת המארסים הוא בדיוק הסתברות הניצחון */
    if (gamNet()) return onRoll ? gamOut(state, color)[0] : 1 - gamOut(state, -color)[0];
    if (evalNet()) return onRoll ? netValue(state, color) : 1 - netValue(state, -color);
  }
  const ev = evaluate(state, color);
  /* מכויל ב-rollout על 300 עמדות. המדדים אנטי-סימטריים בכוונה: ציון
     pubeval החד-צדדי הוא 6.841 לשני הצדדים בעמדת הפתיחה, כלומר הוא
     מודד גם את שלב המשחק, ולכן ההפרש בין הצדדים הוא שמודד מי מוביל.
     R²=0.58, ועמדה סימטרית עם התור יוצאת 0.536. החותך מתהפך בלי התור,
     כי p(בלי התור) = 1 - p(היריב עם התור) והמדדים מחליפים סימן. */
  const evDiff = ev - evaluate(state, -color);
  const pipLead = pipCount(state, -color) - pipCount(state, color);
  const l = 0.0595 * evDiff + 0.0211 * pipLead + (onRoll ? 0.1459 : -0.1459);
  return 1 / (1 + Math.exp(-l));
}

/* אחוז הניצחון לפס שמעל הלוח: הטלה אחת קדימה. מי שתורו מטיל כל אחת
   מ-21 הזריקות, משחק את המהלך הטוב ביותר, ומהעמדה שנוצרה לוקחים את
   הסתברות הניצחון; הממוצע המשוקלל הוא התשובה. נמדד מול GNU Backgammon
   (2-ply) על 3,000 עמדות: שגיאה ממוצעת 1.2 נקודות אחוז, לעומת 1.5
   ברשת לבדה. נשמר לעמדה האחרונה, כי הפס מתעדכן כמה פעמים בתור. */
const _wpl = { key: null, p: 0 };
function winProbabilityLook(state, color, onRoll = true) {
  if (_variant === "turkish" || !gamNet() || isRace(state) || winner(state)) return winProbability(state, color, onRoll);
  const roller = onRoll ? color : -color;
  const key = stateKey(state) + "#" + roller;
  if (_wpl.key !== key) {
    let tot = 0;
    for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) {
      const fs = uniqueFinalStates(generateTurns(state, roller, [a, b]));
      let best = state, bv = -Infinity;
      for (const f of fs) { const v = evaluate(f.state, roller, false); if (v > bv) { bv = v; best = f.state; } }
      const p = best.off[roller] === 15 ? 1
              : isRace(best) ? raceWinProb(best, roller, false)
              : 1 - gamOut(best, -roller)[0];
      tot += (a === b ? 1 : 2) * p;
    }
    _wpl.key = key; _wpl.p = tot / 36;
  }
  return roller === color ? _wpl.p : 1 - _wpl.p;
}

/* onRoll — האם התור של color כרגע. המזמין להכפיל נמצא לפני הטלה
   (onRoll=true), והמחליט אם לקבל נמצא אחרי ההטלה של היריב (false).
   כל קורא מסתמך רק על הדגל שמתאים להחלטה שלו. */
function shouldDouble(state, color, onRoll = true, cubeOwner = 0) {
  if (_variant === "turkish") {
    const ev = evaluate(state, color);
    return { shouldDouble: ev > 0.12, shouldTake: ev > -0.35 };
  }
  /* ההחלטה נגזרת ממודל שווי הקוביה שלמטה, ולא מסף קבוע — כך שההחלטה
     של המחשב והדירוג שהשחקן מקבל נובעים מאותו חישוב. במודל הזה נקודת
     ההכפלה היא 72.7% ונקודת הקבלה 20.4% (קוביה במרכז). */
  const wp = cubeProb(state, color, onRoll);
  const own = cubeOwner === 0 ? 0 : (cubeOwner === color ? 1 : -1);
  /* מי שתורו להטיל הוא המכפיל — לפי אורך המרוץ שלו נקבעת יעילות הקוביה */
  const x = cubeLife(state, onRoll ? color : -color);
  return {
    shouldDouble: onRoll ? cubeOffer(state, color, own).right : false,
    shouldTake: 2 * cubeEquity(wp, 1, x) > -1.2,  // take point ~17% במקום 20.4%
    wp,
  };
}

/* ==========================================================================
   שווי הקוביה ודירוג החלטות קוביה
   ==========================================================================
   חצי מהמיומנות בשש-בש היא הקוביה, ועד כה לא דירגנו אותה בכלל. אפשר
   לדרג עכשיו כי לרשת יש הסתברות ניצחון אמיתית, ומהסתברות אפשר לחשב
   שווי (equity) בנקודות — היחידה שבה נמדדות טעויות קוביה.

   המודל הוא הקירוב של Janowski: שקלול בין "קוביה מתה" (אין יותר
   הכפלות; השווי הוא 2p-1) ובין "קוביה חיה" (אפשר להכפיל בלי הגבלה;
   השווי לינארי בין נקודות הקבלה המקובלות). מקדם החיות 0.68 הוא הערך
   המקובל למשחק כסף. */
const CUBE_LIFE = 0.68;

/* יעילות הקוביה לפי סוג העמדה, כמו ב-GNU Backgammon: במגע 0.68, ובמרוץ
   0.55 + 0.00125 × הפיפים של מי שתורו, בין 0.6 ל-0.7. במרוץ קצר נותרות
   פחות הטלות שבהן הקוביה שימושית, ולכן היא שווה פחות. */
function cubeLife(state, onRollColor) {
  if (_variant === "turkish" || !isRace(state)) return CUBE_LIFE;
  return Math.max(0.6, Math.min(0.7, 0.55 + 0.00125 * pipCount(state, onRollColor)));
}

/* ההסתברות שמוזנת למודל הקוביה.
   מודל Janowski בנוי על משחק בלי מארסים, שבו השווי הוא 2p-1. עם
   מארסים השווי שונה לגמרי: עמדה עם 60% ניצחון ושליש מארסים שווה
   הרבה יותר מ-0.2 נקודות. לכן מוזנת ההסתברות שהייתה נותנת את אותו
   שווי במשחק בלי מארסים — p = (E+1)/2 — וכך שווי זהה מוביל להחלטת
   קוביה זהה. זה קירוב: מודל קוביה שמכיר מארסים במפורש הוא השלב
   הבא, אבל ההתעלמות המוחלטת מהם הייתה שגיאה גדולה בהרבה. */
function cubeProb(state, color, onRoll) {
  const e = cubelessEquity(state, color, onRoll);
  if (e == null) return winProbability(state, color, onRoll);
  return Math.max(0, Math.min(1, (e + 1) / 2));
}

/* השווי בלי קוביה, כולל מארסים (null כשאין רשת מארסים) */
function cubelessEquity(state, color, onRoll) {
  if (_variant === "turkish" || !gamNet()) return null;
  /* במרוץ עוברים דרך raceEquity כמו כל שאר המנוע: שם המסד מדויק
     והרשת חלשה. בלי השורה הזו מרוץ עם 78% ניצחון קיבל 64.5%. */
  return isRace(state) ? raceEquity(state, color, onRoll)
       : onRoll ? gamEquity(state, color) : -gamEquity(state, -color);
}

/* החלטת ההכפלה עצמה, משותפת למחשב ולמאמן. color על התור.
   שני מקרי קצה שהמודל לבדו מפספס:
   • "חזק מדי" — כשהשווי בלי קוביה עולה על נקודה (בזכות מארסים), הכפלה
     רק תגרום ליריב לפרוש ולוותר על המארס. נכון להמשיך לשחק בלי להכפיל.
   • שוויון — בעמדה שכמעט בטוח מנצחים בה בלי מארסים, להכפיל ולשחק הלאה
     שווים בדיוק נקודה. המוסכמה המקצועית: מכפילים והיריב פורש. */
function cubeOffer(state, color, own) {
  const p = cubeProb(state, color, true);
  const e = cubelessEquity(state, color, true);
  if (e != null && e > 1.0005) return { p, e, eKeep: e, eDouble: 1, right: false, tooGood: true };
  const x = cubeLife(state, color);
  const eKeep = cubeEquity(p, own, x);
  /* אחרי ההכפלה הקוביה עוברת ליריב ומכפילה את ערכה. אם השווי עובר
     +1 היריב פורש ואני מקבל בדיוק נקודה אחת. */
  const eDouble = Math.min(1, 2 * cubeEquity(p, -1, x));
  return { p, e, eKeep, eDouble, right: eDouble >= eKeep - 1e-9, tooGood: false };
}

/* own: 1 = הקוביה בידי, -1 = בידי היריב, 0 = במרכז.
   השווי ביחידות ערך הקוביה הנוכחי, מנקודת מבטו של בעל ההסתברות p. */
function cubeEquity(p, own, x = CUBE_LIFE) {
  const dead = 2 * p - 1;
  let live;
  if (own === 0) live = (p - 0.5) / 0.3;          // 20% → -1, 80% → +1
  else if (own === 1) live = (p - 0.375) / 0.375; //  0% → -1, 75% → +1
  else live = (p - 0.625) / 0.375;                // 25% → -1, 100% → +1
  live = Math.max(-1, Math.min(1, live));
  return x * live + (1 - x) * dead;
}

/* סולם טעויות הקוביה, בנקודות שווי — אותו סולם שבו נמדדות טעויות
   מהלך אחרי הכפלה ב-2 (שווי ≈ 2 × הסתברות). */
const CUBE_GRADES = [
  { max: 0.010, label: "החלטה נכונה", cls: "g-excellent" },
  { max: 0.040, label: "אי-דיוק קטן", cls: "g-good" },
  { max: 0.120, label: "טעות", cls: "g-mistake" },
  { max: Infinity, label: "טעות חמורה", cls: "g-blunder" },
];
function cubeGradeOf(err) {
  return CUBE_GRADES.find(g => err < g.max);
}

/* החלטת הצעה: האם היה נכון להכפיל. color נמצא לפני ההטלה שלו.
   cubeOwner: 0 מרכז, אחרת הצבע שמחזיק. doubled: מה שנעשה בפועל. */
function rateCubeOffer(state, color, cubeOwner, cube, doubled) {
  const own = cubeOwner === 0 ? 0 : (cubeOwner === color ? 1 : -1);
  const { p, eKeep, eDouble, right, tooGood } = cubeOffer(state, color, own);
  const err = Math.max(0, (right ? eDouble - eKeep : eKeep - eDouble)) * (doubled === right ? 0 : 1);
  return {
    kind: "offer", p, doubled, right, tooGood,
    error: err * cube,
    grade: cubeGradeOf(err * cube),
    explanation: doubled !== right && err < 0.0005
      ? `שקול: ${Math.round(p * 100)}% סיכוי לנצח — להכפיל או להמשיך שווים כאן נקודה אחת. המקובל: להכפיל, והיריב פורש.`
      : tooGood
      ? (doubled ? `חזק מדי להכפלה: עם סיכויי המארס שלך עדיף היה להמשיך לשחק — היריב פשוט פורש ונותן נקודה אחת.`
                 : `נכון לא להכפיל — העמדה חזקה מדי: משחקים על מארס.`)
      : doubled === right
      ? (right ? `הכפלה נכונה — ${Math.round(p * 100)}% סיכוי לנצח.`
               : `נכון לא להכפיל — ${Math.round(p * 100)}% סיכוי עדיין לא מצדיק.`)
      : (right ? `פספסת הכפלה: היית ב-${Math.round(p * 100)}% סיכוי לנצח, וזה כבר מצדיק להכפיל.`
               : `הכפלה מוקדמת: ${Math.round(p * 100)}% סיכוי עוד לא מצדיק הכפלה, והיריב מקבל בשמחה.`),
  };
}

/* החלטת תגובה: האם היה נכון לקבל. color הוא מי שהוצעה לו ההכפלה,
   והוא אינו על התור — המכפיל יטיל אחרי הקבלה. cube הוא הערך שלפני. */
function rateCubeTake(state, color, cube, took) {
  const q = cubeProb(state, color, false);
  const eTake = 2 * cubeEquity(q, 1, cubeLife(state, -color));               // המקבל מחזיק בקוביה
  const ePass = -1;
  const right = eTake > ePass;
  const err = Math.abs(eTake - ePass) * (took === right ? 0 : 1);
  return {
    kind: "take", p: q, took, right,
    error: err * cube,
    grade: cubeGradeOf(err * cube),
    explanation: took === right
      ? (right ? `קבלה נכונה — ${Math.round(q * 100)}% סיכוי לנצח מצדיק לשחק על הכפול.`
               : `נכון לוותר — ${Math.round(q * 100)}% סיכוי זה מתחת לנקודת הקבלה.`)
      : (right ? `ויתרת מוקדם: ${Math.round(q * 100)}% סיכוי לנצח מצדיק לקבל — עם הקוביה בידך כדאי לקבל כבר מעל כ-21%.`
               : `קבלה שגויה: ${Math.round(q * 100)}% סיכוי לנצח נמוך מדי, עדיף היה לספוג נקודה אחת.`),
  };
}

/* ציון ביצועים בסולם המקובל בשש-בש תחרותי (PR): סך השווי שאובד,
   לחלק למספר ההחלטות, כפול 500. הפסד מהלך נמדד בהסתברות, ושווי הוא
   כשתי נקודות להסתברות, ולכן ההמרה היא פי 2.
   מתחת ל-5 רמה עולמית, 5-10 מומחה, 10-20 מתקדם, 20-40 בינוני. */
const PR_BANDS = [   // הסולם המקובל בשש-בש; אותם גבולות כמו בטבלת הראנקים
  { max: 2.5, label: "רמה עולמית", cls: "g-excellent" },
  { max: 5, label: "מצוין", cls: "g-excellent" },
  { max: 7.5, label: "מומחה", cls: "g-verygood" },
  { max: 12.5, label: "מתקדם", cls: "g-good" },
  { max: 17.5, label: "בינוני", cls: "g-ok" },
  { max: 22.5, label: "חובב", cls: "g-inaccurate" },
  { max: Infinity, label: "מתחיל", cls: "g-mistake" },
];

function performanceRating(ratings, cubeDecisions) {
  const moves = (ratings || []).filter(r => r.score != null && !r.forced && !r.noMoves);
  const cubes = cubeDecisions || [];
  const n = moves.length + cubes.length;
  if (n < 4) return null;
  const lost = moves.reduce((t, r) => t + 2 * (r.probLoss || 0), 0)
             + cubes.reduce((t, c) => t + c.error, 0);
  const pr = (lost / n) * 500;
  const band = PR_BANDS.find(b => pr < b.max);
  /* הציון שמוצג בסוף המשחק נגזר מאותו מספר, כדי שהחלטות הקוביה ייכנסו
     אליו: PR הוא הפסד ההסתברות הממוצע כפול 1000. */
  const score = scoreFromProbLoss(pr / 1000);
  return {
    pr: Math.round(pr * 10) / 10,
    label: band.label, cls: band.cls,
    score, grade: gradeForScore(score),
    lost, decisions: n, moveCount: moves.length, cubeCount: cubes.length,
    cubeErrors: cubes.filter(c => c.error > 0.01).length,
  };
}

/* תווית הרמה למספר PR — לשימוש בסטטיסטיקה המצטברת */
function prLabel(pr) { return PR_BANDS.find(b => pr < b.max); }
