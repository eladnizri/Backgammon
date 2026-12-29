"use strict";
/* בדיקות מנוע הראנקים: node tests/rank-tests.js */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ctx = { console, Math, JSON, Date, Intl, Object, Array };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js/rank.js"), "utf8"), ctx);
const { Rank, RANK_CFG } = vm.runInContext("({ Rank, RANK_CFG })", ctx);

let failed = 0, n = 0;
function assert(cond, msg) {
  n++;
  if (cond) console.log("  ✓ " + msg);
  else { failed++; console.error("  ✗ FAILED: " + msg); }
}
let seq = 0;
const NOW = Date.UTC(2027, 0, 10, 12);
function game(o) {
  return Object.assign({ id: "g" + (++seq), kind: "cpu", level: "hard", variant: "regular", pr: 10, decisions: 25, won: true, winKind: 1, now: NOW }, o);
}
function placedAt(d, pts) {
  const st = Rank.blank(NOW);
  st.placed = true; st.d = d; st.pts = pts == null ? 50 : pts; st.peak = d;
  return st;
}

console.log("סולם");
assert(Rank.divName(0) === "ברונזה III" && Rank.divName(2) === "ברונזה I", "ברונזה III..I");
assert(Rank.divName(5) === "כסף I" && Rank.divName(8) === "זהב I", "כסף I = 5, זהב I = 8");
assert(Rank.divName(15) === "מאסטר" && Rank.divName(16) === "אגדה", "מאסטר ואגדה בלי דיוויז'ן");
assert(RANK_CFG.targets.length === 17, "17 דרגות");
assert(Rank.divForPr(30) === 0 && Rank.divForPr(10) === 8 && Rank.divForPr(4) === 15 && Rank.divForPr(2.5) === 16 && Rank.divForPr(1) === 16, "PR → דיוויז'ן");

console.log("PR מתגלגל");
assert(Rank.rolling([8]) === 8, "משחק אחד = ה-PR שלו");
assert(Rank.rolling([10, 10, 10, 10, 10]) === 10, "חמישה זהים");
const r5 = Rank.rolling([20, 10, 10, 10, 10]);
assert(r5 < 12.5 && r5 > 10, "ישן מקבל משקל נמוך: " + r5);
const ten = [30, 30, 30, 30, 30, 5, 5, 5, 5, 5];
const r10 = Rank.rolling(ten);
assert(r10 < 17.5, "אחרונים כבדים יותר על 10 משחקים: " + r10);
assert(Rank.rolling([...Array(5).fill(99), ...ten]) === r10, "רק 10 אחרונים נספרים");
// בדיקה ידנית: 10 משחקים, משקלים 1..10
const manual = ten.reduce((s, x, i) => s + x * (i + 1), 0) / 55;
assert(Math.abs(r10 - Math.round(manual * 10) / 10) < 1e-9, "נוסחת המשקלים 1..10");

console.log("מתי משחק לא מדורג");
let st = Rank.blank(NOW);
assert(Rank.apply(st, game({ decisions: 10 })).why === "short", "פחות מ-15 החלטות");
assert(Rank.apply(st, game({ practice: true })).why === "practice", "אקדמיה / אתגר יומי");
assert(Rank.apply(st, game({ variant: "turkish" })).why === "turkish", "טורקי");
assert(Rank.apply(st, game({ level: "easy" })).why === "easy-placement", "קלה לא נספרת ל-Placement");
assert(st.games === 0 && !st.placed, "כל אלה לא שינו מצב");
const once = game({});
Rank.apply(st, once);
assert(Rank.apply(st, Object.assign({}, once)).why === "dup", "אותו משחק פעמיים לא נספר");

console.log("Placement");
st = Rank.blank(NOW);
let res;
for (let i = 1; i <= 5; i++) res = Rank.apply(st, game({ pr: 10.5, level: "champion" }));
assert(res.event === "placed" && st.placed, "אחרי 5 משחקים: דורגת");
assert(st.d === 7 && Rank.divName(st.d) === "זהב II", "PR 10.5 → זהב II, קיבלתי " + Rank.divName(st.d));
assert(st.pts === RANK_CFG.placementStart, "נקודות התחלה");
st = Rank.blank(NOW);
for (let i = 0; i < 5; i++) res = Rank.apply(st, game({ pr: 3, level: "medium" }));
assert(st.d === RANK_CFG.levelCap.medium, "Placement לא עובר את תקרת הרמה: " + Rank.divName(st.d));
st = Rank.blank(NOW);
const p3 = (Rank.apply(st, game()), Rank.apply(st, game()), Rank.apply(st, game()));
assert(p3.placement === 3 && Rank.progressText(st) === "משחק דירוג 3/5", "התקדמות Placement 3/5");

console.log("נקודות");
st = placedAt(7, 50);
res = Rank.apply(st, game({ kind: "friend", pr: 6, won: false, oppKey: "a" }));
assert(res.total > 0, "PR טוב + הפסד = עולה (" + res.total + ")");
st = placedAt(7, 50);
res = Rank.apply(st, game({ kind: "friend", pr: 16, won: true, oppKey: "b" }));
const winOnly = res.parts.filter(p => p.k !== "pr").reduce((t, p) => t + p.v, 0);
assert(res.total < winOnly, "PR חלש + ניצחון עולה פחות מבונוס הניצחון לבד (" + res.total + ")");
st = placedAt(7, 50);
res = Rank.apply(st, game({ kind: "cpu", level: "champion", pr: 16, won: true }));
assert(res.total <= 0, "מול המחשב: PR חלש + ניצחון לא מעלה (" + res.total + ")");
const fr = Rank.apply(placedAt(7, 50), game({ kind: "friend", pr: 8, won: true, oppKey: "c" })).total;
const cp = Rank.apply(placedAt(7, 50), game({ kind: "cpu", level: "champion", pr: 8, won: true })).total;
assert(fr > cp * 1.8, `חבר שווה יותר מהמחשב (${fr} מול ${cp})`);
assert(Rank.lengthMult(15) === 1 && Rank.lengthMult(40) === 1.15 && Rank.lengthMult(100) === 1.15, "מכפיל אורך מוגבל");
assert(Rank.prPoints(5, 10) >= 20 && Rank.prPoints(9.5, 10) < 10 && Rank.prPoints(15, 10) < 0, "טבלת נקודות לפי פער");
assert(Rank.prPoints(1, 10) <= 30 && Rank.prPoints(40, 10) >= -15, "גבולות +30 / ‎-15");

console.log("משחק קצר, פרישה ועזיבה");
for (const kind of ["friend", "cpu"]) {
  const pen = RANK_CFG.quitPenalty[kind];
  const lose = (reason, pr, decisions, d = 7) => Rank.apply(placedAt(d, 50), game({ kind, level: "champion", reason, won: false, winKind: 1, pr, decisions, oppKey: "q" + reason + pr + decisions + d }));
  for (const reason of ["resign", "abandon"]) {
    let bad = 0;
    for (const pr of [1, 5, 12, 40]) for (const n of [0, 3, 4, 10, 15, 40]) if (lose(reason, pr, n).total !== pen) bad++;
    assert(bad === 0, `${kind}: ${reason} עולה ${pen} בכל שלב ובכל איכות משחק`);
  }
  let worst = 0, cheaper = 0;
  for (let d = 0; d <= 16; d++) for (const pr of [1, 5, 9, 12, 18, 30, 60]) for (const n of [4, 10, 15, 40]) {
    const st1 = placedAt(d, 50), g1 = game({ kind, level: "champion", won: false, winKind: 1, pr, decisions: n, oppKey: "old" });
    Rank.markFriend(st1, g1, g1.now);                       // חבר מוכר — בלי בונוס "חבר חדש"
    const r = Rank.apply(st1, g1); worst = Math.min(worst, r.total); if (r.total < pen) cheaper++;
  }
  assert(cheaper === 0 && worst === pen, `${kind}: אין הפסד רגיל יקר יותר מפרישה, בכל דרגה (${worst})`);
  const drop = lose("cube-drop", 9, 20), fin = lose("", 9, 20);
  assert(drop.total === fin.total, `${kind}: ויתור על הכפלה = הפסד רגיל (${drop.total})`);
  const keep = placedAt(7, 50), was = JSON.stringify(keep);
  assert(Rank.quitCost(keep, { kind, level: "champion", variant: "regular", pr: null, decisions: 0 }) === pen && JSON.stringify(keep) === was, `${kind}: חישוב מחיר הפרישה לא משנה את הדירוג`);
}
assert(Rank.quitCost(Rank.blank(NOW), { kind: "cpu", level: "hard", variant: "regular", pr: null, decisions: 0 }) === 0, "לפני דרגה ראשונה אין מחיר לפרישה");
assert(Rank.queue(placedAt(7, 50), game({ kind: "friend", unverified: true })).why === "unverified", "מול חבר בלי קוביות מהשרת — לא מדורג");
st = placedAt(7, 50);
const w6 = Rank.apply(st, game({ kind: "friend", pr: 5, decisions: 6, won: true, oppKey: "s6" }));
const w20 = Rank.apply(placedAt(7, 50), game({ kind: "friend", pr: 5, decisions: 20, won: true, oppKey: "s20" }));
assert(w6.ranked && w6.parts.find(p => p.k === "pr").v < w20.parts.find(p => p.k === "pr").v, "משחק קצר נספר, אבל ה-PR שלו שווה פחות");
assert(st.recent.length === placedAt(7, 50).recent.length, "משחק קצר לא נכנס ל-PR המתגלגל");
const ab = Rank.apply(placedAt(7, 50), game({ kind: "friend", reason: "abandon", won: true, pr: null, decisions: 3, oppKey: "ab" }));
assert(ab.ranked && ab.total >= RANK_CFG.bonus.friend.winMin, `החבר עזב: המנצח מקבל בונוס ניצחון (${ab.total})`);
assert(Rank.apply(Rank.blank(NOW), game({ decisions: 3, reason: "resign", won: false })).why === "short", "לפני הדירוג הראשון משחק קצר עדיין לא נספר");

console.log("רצפה בניצחון");
for (const kind of ["friend", "cpu"]) {
  const r1 = Rank.apply(placedAt(7, 50), game({ kind, level: "champion", pr: 40, won: true, winKind: 1, oppKey: "w1" + kind }));
  assert(r1.total >= 0, `${kind}: ניצחון עם PR גרוע לא מוריד (${r1.total})`);
  const r2 = Rank.apply(placedAt(7, 50), game({ kind, level: "champion", pr: 40, won: true, winKind: 2, oppKey: "w2" + kind }));
  assert(r2.total >= RANK_CFG.winFloor[kind].gammon, `${kind}: מארס עם PR גרוע — לפחות ${RANK_CFG.winFloor[kind].gammon} (${r2.total})`);
  const r3 = Rank.apply(placedAt(7, 50), game({ kind, level: "champion", pr: 40, won: true, winKind: 3, oppKey: "w3" + kind }));
  assert(r3.total >= RANK_CFG.winFloor[kind].gammon, `${kind}: בקגמון — לפחות מינימום המארס (${r3.total})`);
  const r4 = Rank.apply(placedAt(7, 50), game({ kind, level: "champion", pr: 40, won: false, winKind: 2, oppKey: "w4" + kind }));
  assert(r4.total < 0, `${kind}: הפסד עם PR גרוע עדיין מוריד (${r4.total})`);
}
const rv = Rank.apply(placedAt(7, 50), game({ kind: "friend", pr: 40, won: true, winKind: 2, oppPr: 40, oppKey: "wv" }));
assert(rv.total === 0, `יריב לא רציני: מארס לא מבטיח מינימום, רק לא יורדים (${rv.total})`);
const good = Rank.apply(placedAt(7, 50), game({ kind: "friend", pr: 5, won: true, winKind: 2, oppKey: "wg" }));
assert(!good.parts.some(p => p.k === "win-floor"), "משחק טוב: הרצפה לא נוגעת בנקודות");

console.log("בונוסים מול חבר");
st = placedAt(7, 50);
res = Rank.apply(st, game({ kind: "friend", won: true, oppPr: 40, oppKey: "d" }));
assert(res.parts.some(p => p.k === "win-void") && !res.parts.some(p => p.k === "win"), "יריב עם PR מעל 35 — בלי בונוס ניצחון");
const up = Rank.apply(placedAt(7), game({ kind: "friend", won: true, oppDiv: 12, oppKey: "e" })).parts.find(p => p.k === "win").v;
const down = Rank.apply(placedAt(7), game({ kind: "friend", won: true, oppDiv: 1, oppKey: "f" })).parts.find(p => p.k === "win").v;
assert(up === 15 && down === 4, `בונוס לפי פער ראנקים: מעליי ${up}, מתחתיי ${down}`);
st = placedAt(7, 10);
const a1 = Rank.apply(st, game({ kind: "friend", won: false, oppKey: "z" }));
const a2 = Rank.apply(st, game({ kind: "friend", won: false, oppKey: "z" }));
assert(a1.parts.some(p => p.k === "new-friend") && !a2.parts.some(p => p.k === "new-friend"), "חבר חדש: +10 רק במשחק הראשון השבוע");
const a3 = Rank.apply(st, game({ kind: "friend", won: false, oppKey: "z", now: NOW + 8 * 864e5 }));
assert(a3.parts.some(p => p.k === "new-friend"), "בשבוע הבא שוב +10");

console.log("תקרות");
st = placedAt(5, 95);
for (let i = 0; i < 6; i++) res = Rank.apply(st, game({ level: "easy", pr: 3 }));
assert(st.d === 5 && st.pts === 100 && res.event === "cap", "ברמה הקלה נעצרים בכסף I");
st = placedAt(9, 50);
res = Rank.apply(st, game({ level: "easy", pr: 3 }));
assert(res.aboveCap && res.total === 0 && st.pts === 50, "מעל התקרה: בלי נקודות");
const far = Rank.apply(placedAt(7, 0), game({ level: "champion", pr: 3 })).total;
const near = Rank.apply(placedAt(7, 0), game({ level: "medium", pr: 3 })).total;
assert(near < far, `תמורה פוחתת ליד התקרה (${near} מול ${far})`);

console.log("עלייה, ירידה ומגן");
st = placedAt(6, 95);
res = Rank.apply(st, game({ kind: "friend", pr: 4, oppKey: "u" }));
assert(st.d === 7 && res.event === "up" && st.shield === 3, "עלייה לדיוויז'ן הבא + מגן 3");
st.pts = 5;
for (let i = 0; i < 2; i++) { res = Rank.apply(st, game({ kind: "friend", pr: 40, won: false, oppKey: "u" })); }
assert(st.d === 7 && st.pts === 0 && res.event === "shield", "במגן: נשארים ב-0 ולא יורדים");
assert(st.shield === 1, "המגן יורד במשחק");
Rank.apply(st, game({ kind: "friend", pr: 40, won: false, oppKey: "u" }));
assert(st.shield === 0 && st.d === 7, "המשחק השלישי עוד מוגן");
res = Rank.apply(st, game({ kind: "friend", pr: 40, won: false, oppKey: "u" }));
assert(st.d === 6 && st.pts === RANK_CFG.demoteTo && res.event === "down", "בלי מגן: ירידת דיוויז'ן");
st = placedAt(6, 5);   // זהב III — הדיוויז'ן הראשון של זהב
st.fw.u = Rank.weekKey(NOW);
res = Rank.apply(st, game({ kind: "friend", pr: 40, won: false, oppKey: "u" }));
assert(st.d === 6 && st.pts === 0 && res.event === "floor", "לא יורדים מזהב לכסף באמצע עונה");
st = placedAt(5, 98);
res = Rank.apply(st, game({ kind: "friend", pr: 4, oppKey: "u" }));
assert(res.event === "rank-up" && Rank.rankOf(st.d).rank.id === "gold", "מעבר ראנק מרכזי מסומן");
st = placedAt(16, 99);
Rank.apply(st, game({ kind: "friend", pr: 1, oppKey: "u" }));
assert(st.d === 16 && st.pts === 100, "אגדה: לא עולים מעבר");

console.log("ממתין לאימות");
st = placedAt(7, 50);
const pg = game({ kind: "friend", won: true, oppKey: "q" });
assert(Rank.queue(st, pg).pending && st.pts === 50 && st.pending.length === 1, "משחק מול חבר נשמר בהמתנה בלי נקודות");
Rank.queue(st, pg);
assert(st.pending.length === 1, "לא נכנס פעמיים להמתנה");
res = Rank.commit(st, pg.id, { oppPr: 9 });
assert(res && res.ranked && st.pts !== 50 && !st.pending.length, "אחרי אישור — הנקודות נכנסות");
assert(Rank.commit(st, pg.id) === null, "אישור כפול לא נותן פעמיים");
Rank.queue(st, game({ kind: "friend", oppKey: "q", now: NOW - 3 * 864e5 }));
Rank.expire(st, NOW);
assert(!st.pending.length, "המתנה ישנה מיומיים נמחקת");

console.log("טקסטים");
st = placedAt(7, 62);
assert(Rank.progressText(st) === "עוד 38 נקודות לזהב I", Rank.progressText(st));
assert(Rank.seasonKey(Date.UTC(2026, 11, 31, 23)) === "2027-01", "עונה לפי שעון ישראל");

console.log("פרסים");
{
  const st = Rank.blank(NOW);
  assert(Rank.has(st, "dice", "classic") && Rank.has(st, "board", "cafe"), "פריט שלא בקטלוג פתוח לכולם");
  assert(!Rank.has(st, "dice", "red"), "לפני דירוג: קוביות אדומות נעולות");
  st.placed = true; st.d = 0; st.peak = 0;
  assert(Rank.has(st, "dice", "red") && Rank.has(st, "frame", "bronze") && !Rank.has(st, "dice", "blue"), "ברונזה III פותחת את הפרסים שלה בלבד");
  st.peak = 7; st.d = 3;
  assert(Rank.has(st, "avatar", "pirate") && Rank.has(st, "dice", "gold") && !Rank.has(st, "board", "desert"), "לפי השיא, גם אחרי ירידה");
  st.keep = ["board:neon"];
  assert(Rank.has(st, "board", "neon") && !Rank.has(st, "board", "stadium"), "פריט שמור (משתמש קיים) נשאר פתוח");
  assert(Rank.rewardDiv("name", "gold") === 15 && Rank.rewardDiv("dice", "wood") === -1, "שם בזהב במאסטר; עץ חופשי");
  const u = Rank.unlocksBetween(-1, 0).map(x => x.t + ":" + x.id).join(",");
  assert(u === "frame:bronze,dice:red,checkers:redcream", "דירוג ראשון פותח את פרסי ברונזה III");
  assert(Rank.unlocksBetween(6, 8).length === 4 && Rank.unlocksBetween(8, 8).length === 0, "עלייה של שתי דרגות פותחת את שתיהן, בלי כפילות");
  const all = new Set(); let dup = false;
  for (let d = 0; d <= Rank.top(); d++) for (const x of Rank.rewardsAt(d)) { const k = x.t + ":" + x.id; if (all.has(k)) dup = true; all.add(k); }
  assert(!dup && Rank.rewardsAt(Rank.top() + 1).length === 0, "אין פריט שמופיע פעמיים בקטלוג");
}

console.log(failed ? `\n${failed}/${n} נכשלו ✗` : `\nכל ${n} בדיקות הראנק עברו ✓`);
process.exit(failed ? 1 : 0);
