"use strict";
/* בדיקות ליבה: node tests/run-tests.js */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = ["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js"]
  .map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"))
  .join("\n");
const ctx = { console, Math, Float64Array, Float32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx);
vm.runInContext(src, ctx);

// top-level const אינו נצמד לאובייקט הקונטקסט — שולפים בהערכה מפורשת
const {
  WHITE, BLACK, initialState, cloneState, pipCount, generateTurns,
  uniqueFinalStates, legalSingleMoves, applyMove, isRace, evaluate,
  rateTurn, nextMoveOptions, chainOptionsFrom, winKind,
  classifyRoll, relocateSingleMoves, isBlocked, aiChooseDouble, aiRelocate,
  chooseAiTurn, probLossFromScore, LEVEL_LOSS, openingEntry, moveNotation,
  winProbability, raceWinProb, warmBearoff, boEncode, boDist, boRaceP, evalNet,
  shotsAgainst, countShots, ownCount, gamNet, gamOut, gamEquity, cubeProb, equityOf,
} = vm.runInContext(`({
  WHITE, BLACK, initialState, cloneState, pipCount, generateTurns,
  uniqueFinalStates, legalSingleMoves, applyMove, isRace, evaluate,
  rateTurn, nextMoveOptions, chainOptionsFrom, winKind,
  classifyRoll, relocateSingleMoves, isBlocked, aiChooseDouble, aiRelocate,
  chooseAiTurn, probLossFromScore, LEVEL_LOSS, openingEntry, moveNotation,
  winProbability, raceWinProb, warmBearoff, boEncode, boDist, boRaceP, evalNet,
  shotsAgainst, countShots, ownCount, gamNet, gamOut, gamEquity, cubeProb, equityOf,
})`, ctx);

let failed = 0;
function assert(cond, msg) {
  if (cond) console.log("  ✓ " + msg);
  else { failed++; console.error("  ✗ FAILED: " + msg); }
}

function emptyState() {
  return {
    points: new Array(24).fill(0),
    bar: { [WHITE]: 0, [BLACK]: 0 },
    off: { [WHITE]: 0, [BLACK]: 0 },
  };
}

console.log("בדיקות מצב פתיחה:");
{
  const s = initialState();
  const w = s.points.reduce((t, v) => t + (v > 0 ? v : 0), 0);
  const b = s.points.reduce((t, v) => t + (v < 0 ? -v : 0), 0);
  assert(w === 15 && b === 15, "15 חיילים לכל צד");
  assert(pipCount(s, WHITE) === 167 && pipCount(s, BLACK) === 167, "פיפ פתיחה 167");
  assert(!isRace(s), "מצב פתיחה אינו מרוץ");
}

console.log("יצירת תורות — זריקת 3-1:");
{
  const s = initialState();
  const tr = generateTurns(s, WHITE, [3, 1]);
  assert(tr.maxLen === 2, "שתי קוביות ניתנות לשימוש");
  const finals = uniqueFinalStates(tr);
  // המהלך הקלאסי 8/5 6/5: idx7->4, idx5->4
  const has = finals.some(f => f.state.points[4] === 2 && f.state.points[7] === 2 && f.state.points[5] === 4);
  assert(has, "המהלך 8/5 6/5 קיים בין האפשרויות");
}

console.log("דאבל 6-6 מהפתיחה:");
{
  const s = initialState();
  const tr = generateTurns(s, WHITE, [6, 6]);
  assert(tr.maxLen === 4, "דאבל מאפשר 4 מהלכים");
}

console.log("חוק הקובייה הגבוהה:");
{
  const s = emptyState();
  s.points[12] = 1;       // חייל לבן בודד
  s.off[WHITE] = 14;
  s.points[1] = -2;       // חסימה באינדקס 1
  s.points[0] = -13;
  // קוביות 6,5: אפשר 12->6 או 12->7, אבל אחרי כל אחת השנייה חסומה (יעד 1)
  const tr = generateTurns(s, WHITE, [6, 5]);
  assert(tr.maxLen === 1, "רק קובייה אחת ניתנת לשימוש");
  assert(tr.sequences.every(q => q.moves[0].die === 6), "חובה לשחק את הקובייה הגבוהה (6)");
}

console.log("הורדה מהלוח:");
{
  const s = emptyState();
  s.points[2] = 2;
  s.points[4] = 1;
  s.off[WHITE] = 12;
  s.points[23] = -15;
  const ms = legalSingleMoves(s, WHITE, 6);
  const offs = ms.filter(m => m.to === "off");
  assert(offs.length === 1 && offs[0].from === 4, "קובייה 6 מורידה רק מהנקודה הרחוקה ביותר");
  const ms3 = legalSingleMoves(s, WHITE, 3);
  assert(ms3.some(m => m.from === 2 && m.to === "off"), "הורדה מדויקת עם קובייה תואמת");
}

console.log("הכאה:");
{
  const s = emptyState();
  s.points[10] = 1;   // לבן
  s.points[7] = -1;   // חייל שחור בודד
  s.off[WHITE] = 14; s.off[BLACK] = 14;
  const r = applyMove(s, WHITE, { from: 10, to: 7 });
  assert(r.hit === true, "מזוהה הכאה");
  assert(r.state.bar[BLACK] === 1 && r.state.points[7] === 1, "החייל השחור עבר לבר");
}

console.log("כניסה מהבר:");
{
  const s = initialState();
  s.bar[WHITE] = 1;
  const ms6 = legalSingleMoves(s, WHITE, 6);
  assert(ms6.length === 0, "כניסה עם 6 חסומה (נקודת 18 של השחור)");
  const ms3 = legalSingleMoves(s, WHITE, 3);
  assert(ms3.length === 1 && ms3[0].from === "bar" && ms3[0].to === 21, "כניסה עם 3 לאינדקס 21");
}

console.log("אפשרויות המשך ושרשראות:");
{
  const s = initialState();
  const tr = generateTurns(s, WHITE, [6, 5]);
  const opts = nextMoveOptions(tr, []);
  assert(opts.length > 0, "יש אפשרויות מהלך ראשון");
  const chains = chainOptionsFrom(tr, [], 23);
  // המהלך הקלאסי "בריחה" 24/13: idx23 -> 17 -> 12
  assert(chains.some(ch => ch.dest === 12), "שרשרת 24/13 (בריחת חייל אחורי) קיימת");
}

console.log("הורדה — כל חייל יורד עם הקובייה שלו (בכל סדר):");
{
  // חיילים בנקודה 5 (idx4) ובנקודה 3 (idx2); זריקה 5,3
  const s = emptyState();
  s.points[4] = 1; s.points[2] = 1; s.off[WHITE] = 13; s.points[23] = -15;
  // הסדר [3,5] בזריקה לא אמור לכפות הורדה עם 3 קודם
  for (const dice of [[5, 3], [3, 5]]) {
    const tr = generateTurns(s, WHITE, dice);
    const off5 = chainOptionsFrom(tr, [], 4).find(c => c.dest === "off");
    const off3 = chainOptionsFrom(tr, [], 2).find(c => c.dest === "off");
    assert(off5 && off5.moves[0].die === 5, `נקודה 5 יורדת עם 5 (זריקה ${dice})`);
    assert(off3 && off3.moves[0].die === 3, `נקודה 3 יורדת עם 3 (זריקה ${dice})`);
  }
}

console.log("דירוג מהלכים:");
{
  const s = initialState();
  const tr = generateTurns(s, WHITE, [3, 1]);
  const finals = uniqueFinalStates(tr);
  const best = finals.map(f => ({ f, v: evaluate(f.state, WHITE) }))
    .sort((a, b) => b.v - a.v)[0];
  const rBest = rateTurn(s, WHITE, [3, 1], best.f.state);
  assert(rBest.score === 100, "המהלך הטוב ביותר מקבל 100");
  const worst = finals.map(f => ({ f, v: evaluate(f.state, WHITE) }))
    .sort((a, b) => a.v - b.v)[0];
  const rWorst = rateTurn(s, WHITE, [3, 1], worst.f.state);
  assert(rWorst.score < 100, "מהלך גרוע מקבל פחות מ-100 (קיבל " + rWorst.score + ")");
  assert(typeof rBest.explanation === "string" && rBest.explanation.length > 0, "יש הסבר מילולי");
}

console.log("סוג ניצחון:");
{
  const s = emptyState();
  s.off[WHITE] = 15; s.off[BLACK] = 3; s.points[20] = -12;
  assert(winKind(s, WHITE) === 1, "ניצחון רגיל");
  s.off[BLACK] = 0; s.points[20] = -15;
  assert(winKind(s, WHITE) === 2, "מארס");
  s.points[20] = -14; s.points[3] = -1;
  assert(winKind(s, WHITE) === 3, "מארס טורקי (חייל בבית המנצח)");
}

console.log("רמת אלוף — מחזירה מהלך חוקי וטוב:");
{
  const s = initialState();
  const dice = [3, 1];
  const tr = generateTurns(s, WHITE, dice);
  const champ = chooseAiTurn(s, WHITE, dice, "champion", tr);
  const finals = uniqueFinalStates(tr);
  const keys = new Set(finals.map(f => f.state.points.join(",")));
  assert(keys.has(champ.state.points.join(",")), "בחירת האלוף היא אחת האפשרויות החוקיות");
  // 3-1 מהפתיחה: המהלך הקלאסי בונה את נקודת ה-5 (idx 4) — האלוף חייב למצוא אותו
  assert(champ.state.points[4] === 2, "האלוף בונה את נקודת ה-5 בזריקת 3-1 (המהלך הטוב ביותר)");
}

console.log("כיול רמות לפי ממוצע ציוני המאמן:");
{
  // מדמים משחקים שלמים ומודדים את ממוצע ציון המהלכים של כל רמה
  const rd = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  function avgScoreFor(level, games) {
    const scores = [];
    for (let gm = 0; gm < games; gm++) {
      let s = initialState(), color = WHITE;
      const hist = { [WHITE]: [], [BLACK]: [] };
      for (let ply = 0; ply < 260; ply++) {
        if (s.off[WHITE] === 15 || s.off[BLACK] === 15) break;
        const dice = rd();
        const tr = generateTurns(s, color, dice);
        if (tr.maxLen === 0) { color = -color; continue; }
        const meas = color === WHITE;
        const arr = hist[color];
        const avg = arr.length ? arr.reduce((t, x) => t + x, 0) / arr.length : null;
        const ch = chooseAiTurn(s, color, dice, meas ? level : "best", tr, avg);
        if (ch.aiScore != null) { arr.push(ch.aiScore); if (meas) scores.push(ch.aiScore); }
        for (const m of ch.moves) s = applyMove(s, color, m).state;
        color = -color;
      }
    }
    return scores.reduce((t, x) => t + x, 0) / scores.length;
  }
  const easy = avgScoreFor("easy", 6);
  const medium = avgScoreFor("medium", 6);
  const hard = avgScoreFor("hard", 6);
  console.log(`    (easy=${easy.toFixed(1)} medium=${medium.toFixed(1)} hard=${hard.toFixed(1)})`);
  assert(easy < medium && medium < hard, "הרמות מסודרות: קל < בינוני < קשה");
  /* הציון עצמו אינו קבוע — הוא נגזר מהפסד ההסתברות, וסולמו השתנה עם
     המנוע. מה שחייב להתקיים הוא שכל רמה מפסידה בתוך הטווח שהוגדר לה. */
  const lossOf = s => probLossFromScore(s, false);
  for (const [lvl, avg] of [["easy", easy], ["medium", medium], ["hard", hard]]) {
    const band = LEVEL_LOSS[lvl], lo = band[0] * 0.5, hi = band[1] * 2;
    const l = lossOf(avg);
    assert(l >= lo && l <= hi,
      `${lvl}: הפסד ההסתברות ${(100 * l).toFixed(2)}% בתוך הטווח ${(100 * lo).toFixed(2)}%-${(100 * hi).toFixed(2)}%`);
  }
}

console.log("המנוע שרץ באמת:");
{
  const net = evalNet();
  assert(net && net.H > 0,
    "רשת ההערכה נטענה — הבדיקות בודקות את המנוע שנשלח, לא את גיבוי pubeval");
  const s0 = initialState();
  const p = winProbability(s0, WHITE, true);
  assert(p > 0.5 && p < 0.6, `עמדת הפתיחה נותנת ${(100 * p).toFixed(1)}% למי שעל התור`);
  const sum = p + winProbability(s0, BLACK, false);
  assert(Math.abs(sum - 1) < 1e-9, "ההסתברות אנטי-סימטרית: שני הצדדים מסתכמים ל-1");
}

console.log("מסד ההוצאה המדויק:");
{
  while (warmBearoff(200) < 1);
  /* חייל אחד על נקודה 1: תור אחד בוודאות */
  const one = boDist(1);
  assert(Math.abs(one[1] - 1) < 1e-6, "חייל בודד על נקודה 1 יורד בתור אחד");
  /* שני חיילים על נקודה 1: תור אחד תמיד (כל הטלה מורידה שניים) */
  const two = boDist(2);
  assert(Math.abs(two[1] - 1) < 1e-6, "שני חיילים על נקודה 1 יורדים בתור אחד");
  /* ההתפלגות היא התפלגות */
  let t = 0;
  const d = boDist(0x222222);
  for (let i = 0; i < d.length; i++) t += d[i];
  assert(Math.abs(t - 1) < 1e-4, "ההתפלגות מסתכמת ל-1");
  /* עמדה זהה לשני הצדדים: מי שעל התור מוביל, והסכום 1 */
  const a = boDist(0x111111), pOn = boRaceP(a, a);
  assert(pOn > 0.5 && pOn < 0.95, `בעמדה זהה מי שעל התור מוביל (${(100 * pOn).toFixed(1)}%)`);
}

console.log("ספר הפתיחות:");
{
  const s0 = initialState();
  const rolls = [[1,3],[2,4],[3,5],[1,6],[5,6],[4,6],[3,6],[2,6],[4,5],[2,5],[1,5],[3,4],[1,4],[2,3],[1,2]];
  let allOk = true;
  for (const d of rolls) {
    const e = openingEntry(s0, WHITE, d);
    if (!e) { allOk = false; break; }
    const finals = uniqueFinalStates(generateTurns(s0, WHITE, d));
    const inBook = finals.some(f => e.keys.includes(moveNotation(f.moves, WHITE)));
    const played = chooseAiTurn(s0, WHITE, d, "champion", generateTurns(s0, WHITE, d), null);
    if (!inBook || !e.keys.includes(moveNotation(played.moves, WHITE))) { allOk = false; break; }
  }
  assert(allOk, "כל 15 הפתיחות קיימות בספר, חוקיות, ונשחקות ברמת אלוף");
  assert(openingEntry(s0, WHITE, [2, 2]) === null, "דאבל אינו זריקת פתיחה ואינו בספר");
}

console.log("עמידות מנוע החוקים מול אורקל עצמאי:");
{
  /* אורקל איטי שנכתב מחוקי המשחק ולא מהמימוש, ועליו מושווים
     מקרי קצה וכן עמדות אקראיות בזרע קבוע. כל סתירה מצטמצמת
     לעמדה הקטנה ביותר שעדיין נכשלת. */
  const { runStress } = require("./stress-rules.js");
  const r = runStress(150);
  if (r.failures.length) {
    const f = r.failures[0];
    console.log(`    דוגמה: קוביות ${f.dice.join("-")} · ${f.color === 1 ? "לבן" : "שחור"}`);
    console.log(`    ${r.describe(f.state)}`);
  }
  assert(r.failures.length === 0,
    `${r.checked} השוואות מול האורקל — ${r.failures.length} סתירות`);
}

console.log("מסד ההוצאה מול אורקל עצמאי:");
{
  /* המסד מייצג עמדה כמספר שלם עם ארבעה ביטים לנקודה ומייצר מהלכים
     בחשבון ביטים. האורקל בונה לוח מלא, מפעיל עליו את מנוע החוקים
     וסופר במערכים רגילים — דרך אחרת לגמרי לאותה תוצאה. */
  const { runBearoffStress } = require("./stress-bearoff.js");
  const r = runBearoffStress(12, 6);
  if (r.failures.length) {
    const f = r.failures[0];
    console.log(`    דוגמה: [${f.counts.join(",")}] הפרש ${f.maxDiff.toExponential(2)} בתא ${f.at}`);
  }
  assert(r.failures.length === 0,
    `${r.checked} התפלגויות מול האורקל — הפרש מרבי ${r.worst.toExponential(2)}, סף ${r.TOL.toExponential(0)}`);
}

console.log("ספירת חיילים חשופים:");
{
  /* המדד הוא כמה מ-36 ההטלות מאפשרות ליריב להכות — ולכן הוא חסום
     ב-36. הגרסה הקודמת חיברה את הספירה של כל חייל חשוף בנפרד
     והגיעה ל-112, ומשפט ההסבר הציג "112 דרכי פגיעה מתוך 36". */
  const mk = (w, b) => {
    const s = initialState();
    s.points = new Array(24).fill(0); s.bar = { 1: 0, "-1": 0 }; s.off = { 1: 0, "-1": 0 };
    let W = 0, B = 0;
    for (const k in w) { s.points[k] = w[k]; W += w[k]; }
    for (const k in b) { s.points[k] = -b[k]; B += b[k]; }
    s.off[WHITE] = 15 - W; s.off[BLACK] = 15 - B;
    return s;
  };
  assert(shotsAgainst(initialState(), WHITE) === 0, "בעמדת הפתיחה אין חיילים חשופים");
  assert(shotsAgainst(mk({ 10: 2, 20: 2 }, { 9: 1, 23: 2 }), WHITE) === 0, "בלי חיילים חשופים — אפס");
  assert(shotsAgainst(mk({ 10: 1, 20: 2 }, { 9: 1, 23: 2 }), WHITE) === 11,
    "חייל חשוף במרחק 1 מחייל יחיד — 11 הטלות מתוך 36");

  /* על עמדות אקראיות: לעולם לא מעל 36, ולעולם לא יותר מסכום
     הספירות הפרטניות (שם כל הטלה שפוגעת בכמה נספרת כמה פעמים). */
  let seed = 4242;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let overMax = 0, overSum = 0, maxSeen = 0;
  for (let t = 0; t < 300; t++) {
    const s = initialState();
    s.points = new Array(24).fill(0); s.bar = { 1: 0, "-1": 0 }; s.off = { 1: 0, "-1": 0 };
    for (const c of [WHITE, BLACK]) {
      let left = 15;
      while (left > 0) {
        const i = Math.floor(rnd() * 24);
        if (s.points[i] * -c > 0) { left--; s.off[c]++; continue; }
        const n = Math.min(left, 1 + Math.floor(rnd() * 3));
        s.points[i] += c * n; left -= n;
      }
    }
    const d = shotsAgainst(s, WHITE);
    let sum = 0;
    for (let i = 0; i < 24; i++) if (ownCount(s, i, WHITE) === 1) sum += countShots(s, i, BLACK);
    if (d > 36) overMax++;
    if (d > sum) overSum++;
    if (d > maxSeen) maxSeen = d;
  }
  assert(overMax === 0, `300 עמדות אקראיות — אף אחת לא חרגה מ-36 (המרבי שנצפה ${maxSeen})`);
  assert(overSum === 0, "הספירה לעולם אינה גדולה מסכום הספירות הפרטניות");
}

console.log("שש-בש טורקי — סיווג זריקות:");
{
  assert(classifyRoll([1, 2]) === "swap" && classifyRoll([2, 1]) === "swap", "1-2 → החלפת צדדים");
  assert(classifyRoll([3, 4]) === "choose" && classifyRoll([4, 3]) === "choose", "3-4 → בחירת דאבל");
  assert(classifyRoll([5, 6]) === "relocate" && classifyRoll([6, 5]) === "relocate", "5-6 → הזזה חופשית");
  assert(classifyRoll([4, 4]) === "double", "דאבל מזוהה");
  assert(classifyRoll([2, 5]) === "normal" && classifyRoll([1, 6]) === "normal", "זריקה רגילה");
}

console.log("שש-בש טורקי — הזזה חופשית (5-6):");
{
  const s = emptyState();
  s.points[23] = 1;         // חייל לבן בודד רחוק
  s.points[10] = 2;
  s.points[5] = -2;         // נקודה חסומה על ידי השחור
  s.points[8] = -1;         // חייל שחור בודד (ניתן להכאה)
  s.points[0] = -12; s.points[1] = 0;
  const ms = relocateSingleMoves(s, WHITE);
  assert(ms.every(m => m.to !== 5), "אי אפשר להעביר לנקודה חסומה");
  assert(ms.some(m => m.from === 23 && m.to === 20), "אפשר להעביר קדימה");
  assert(ms.every(m => !(m.from === 10 && m.to === 15)), "אי אפשר להעביר אחורה");
  assert(ms.some(m => m.to === 8), "אפשר לנחות על חייל יריב בודד (הכאה)");
  assert(ms.every(m => m.to !== "off"), "בלי הורדה מהלוח כשלא כל החיילים בבית");
  // הכאה בפועל
  const r = applyMove(s, WHITE, { from: 10, to: 8 });
  assert(r.hit && r.state.bar[BLACK] === 1, "העברה לחייל בודד מכה אותו לבר");

  // בשלב ההוצאה (כל החיילים בבית) אפשר להוריד 2 חיילים ישירות
  const h = emptyState();
  h.points[2] = 2; h.points[4] = 3; h.off[WHITE] = 10;
  h.points[20] = -15;
  const hm = relocateSingleMoves(h, WHITE);
  assert(hm.some(m => m.from === 2 && m.to === "off"), "בשלב ההוצאה אפשר להוריד חייל דרך 5-6");
  const off1 = applyMove(h, WHITE, { from: 4, to: "off" });
  assert(off1.state.off[WHITE] === 11, "הורדה חופשית מגדילה את מונה ההורדה");
}

console.log("שש-בש טורקי — בחירות AI:");
{
  const s = initialState();
  const pick = aiChooseDouble(s, WHITE);
  assert(pick.die >= 1 && pick.die <= 6 && pick.final, "בחירת דאבל מחזירה ערך חוקי ועמדה");
  const rel = aiRelocate(s, WHITE);
  assert(rel.moves.length === 2, "הזזה חופשית של המחשב מעבירה שני חיילים");
  assert(rel.moves.every(m => m.relocate), "המהלכים מסומנים כהעברה חופשית");
  // הלוח נשאר עם 15 חיילים לכל צד אחרי ההעברה
  let w = 0, b = 0;
  for (const v of rel.state.points) { if (v > 0) w += v; else b += -v; }
  w += rel.state.bar[WHITE] + rel.state.off[WHITE];
  b += rel.state.bar[BLACK] + rel.state.off[BLACK];
  assert(w === 15 && b === 15, "המספר הכולל של החיילים נשמר");
}

console.log("סוג הטעות שכל שלב באקדמיה מתרגל:");
{
  /* ACADEMY_KINDS ב-js/app.js חייב להתאים לשלבים: אם השלבים משתנים,
     מעדכנים את המחרוזת לפי מה שהבדיקה הזו מדפיסה */
  const lvSrc = fs.readFileSync(path.join(__dirname, "..", "js/academy-levels.js"), "utf8");
  vm.runInContext(lvSrc, ctx);
  const levels = vm.runInContext("ACADEMY_LEVELS", ctx);
  const classifyError = vm.runInContext("classifyError", ctx);
  const got = levels.map(lv => {
    const fin = uniqueFinalStates(generateTurns(lv.state, WHITE, lv.dice))
      .map(f => ({ s: f.state, v: evaluate(f.state, WHITE) })).sort((a, b) => b.v - a.v);
    return (fin.length < 2 ? "build" : classifyError(lv.state, WHITE, fin[1].s, fin[0].s, isRace(lv.state)))[0];
  }).join("");
  const app = fs.readFileSync(path.join(__dirname, "..", "js/app.js"), "utf8");
  const m = app.match(/const ACADEMY_KINDS = "([a-z]+)";/);
  assert(m && m[1] === got, "ACADEMY_KINDS תואם לשלבים" + (m && m[1] === got ? "" : ` — צריך להיות: ${got}`));
  for (const ch of "abdr") assert(got.includes(ch), `יש לפחות שלב אחד מסוג ${ch}`);
}

console.log(failed === 0 ? "\nכל הבדיקות עברו ✓" : `\n${failed} בדיקות נכשלו ✗`);
process.exit(failed === 0 ? 0 : 1);
