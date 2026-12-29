"use strict";
/* בדיקת vet.js: משחקים שלמים חוקיים חייבים לעבור, וזיופים חייבים להיחסם.
   node tests/vet-tests.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const ctx = { console, Math, Float64Array, Float32Array, Int8Array, Uint8Array, Int32Array, Uint16Array, Uint32Array, Array, JSON, Map, Set, Date };
vm.createContext(ctx);
vm.runInContext(["js/eval-net.js", "js/eval-gammon.js", "js/rules.js", "js/engine.js", "js/vet.js"]
  .map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n"), ctx);
const E = vm.runInContext("({ Vet, initialState, generateTurns, uniqueFinalStates, applyMove, classifyRoll, aiRelocate, winner, stateKey, relocateSingleMoves })", ctx);
const { Vet } = E;
const O = require("./rules-oracle.js");      // בודק חוקים עצמאי: קובע אם זיוף הוא באמת לא חוקי
let n = 0, fails = 0;
const assert = (c, msg) => { n++; if (!c) fails++; console.log((c ? "  ✓ " : "  ✗ ") + msg); };
let seed = 20261229;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const ri = k => Math.floor(rnd() * k), d6 = () => 1 + ri(6);

function simulate(variant, games) {
  const st = { turns: 0, bad: 0, snaps: 0, badSnap: 0, forged: 0, missed: 0, wrongDice: 0, missedDice: 0, extra: 0, missedExtra: 0 };
  for (let g = 0; g < games; g++) {
    let s = E.initialState(), c = rnd() < 0.5 ? 1 : -1, seq = 0;
    for (let k = 0; k < 400 && !E.winner(s); k++) {
      const base = { seq, state: s, toAct: c, me: -c, cube: 1, cubeOwner: 0 };
      if (Vet.walled(s, c)) {
        if (variant === "regular" && !Vet.snap({ base, snap: { seq: seq + 1, state: s, toAct: -c, me: c, cube: 1, cubeOwner: 0 }, me: -c }).ok) st.badSnap++;
        seq++; c = -c; continue;
      }
      const roll = [d6(), d6()];
      let dice = roll, again = false, moves;
      const kind = variant === "turkish" ? E.classifyRoll(roll) : "normal";
      if (kind === "swap") { c = -c; seq++; continue; }
      if (kind === "choose") { const x = d6(); dice = [x, x]; }
      if (kind === "double") again = true;
      let after;
      if (kind === "relocate") moves = E.aiRelocate(s, c).moves;
      else {
        const f = E.uniqueFinalStates(E.generateTurns(s, c, dice));
        moves = f.length ? f[ri(f.length)].moves : [];
      }
      after = moves.reduce((x, m) => E.applyMove(x, c, m).state, s);
      const t = { state: s, color: c, dice, moves, variant, again, roll };
      st.turns++;
      const ok = Vet.turn(t), ok2 = Vet.turn(Object.assign({}, t, { roll: undefined }));
      if (!ok.ok || !ok2.ok) st.bad++;
      if (variant === "regular") {
        const snap = { seq: seq + 1, state: after, toAct: -c, me: c, cube: 1, cubeOwner: 0 };
        st.snaps++;
        if (!Vet.snap({ base, snap, me: -c, roll }).ok || !Vet.snap({ base, snap, me: -c }).ok) st.badSnap++;
        /* זיופים: חייל שיצא לבד, קוביות אחרות, תור נוסף */
        const from = [...Array(24).keys()].find(i => s.points[i] * c > 0);
        const fake = moves.concat([{ from, to: "off", die: 1 }]);
        const played = from != null && Vet.play(s, c, fake);
        if (played && !O.legalFinals(s, c, roll).states.some(x => O.key(x) === E.stateKey(played.state))) {
          st.forged++; if (Vet.turn(Object.assign({}, t, { moves: fake })).ok) st.missed++;
        }
        const other = [(roll[0] % 6) + 1, roll[1]];
        if (!Vet.sameRoll(other, roll)) { st.wrongDice++; if (Vet.turn(Object.assign({}, t, { roll: other })).ok) st.missedDice++; }
        st.extra++; if (Vet.turn(Object.assign({}, t, { again: true })).ok) st.missedExtra++;
      }
      s = after; seq++;
      if (!again) c = -c;
    }
  }
  return st;
}
console.log("משחקים שלמים");
const r = simulate("regular", 60), t = simulate("turkish", 60);
assert(r.turns > 2000 && r.bad === 0, `רגיל: ${r.turns} תורות חוקיים, ${r.bad} נחסמו בטעות`);
assert(t.turns > 1000 && t.bad === 0, `טורקי: ${t.turns} תורות חוקיים, ${t.bad} נחסמו בטעות`);
assert(r.badSnap === 0, `סנכרון: ${r.snaps} תמונות מצב חוקיות, ${r.badSnap} נחסמו בטעות`);
console.log("זיופים");
assert(r.forged > 5000 && r.missed === 0, `חייל נוסף שיוצא מהלוח: ${r.forged} ניסיונות, ${r.missed} עברו`);
assert(r.missedDice === 0, `קוביות שלא תואמות לשרת: ${r.wrongDice} ניסיונות, ${r.missedDice} עברו`);
assert(r.missedExtra === 0, `תור נוסף במשחק רגיל: ${r.extra} ניסיונות, ${r.missedExtra} עברו`);
const s0 = E.initialState(), base = { seq: 4, state: s0, toAct: -1, me: 1, cube: 1, cubeOwner: 0 };
const sn = o => Object.assign({ seq: 5, state: s0, toAct: 1, me: -1, cube: 1, cubeOwner: 0 }, o);
const won = JSON.parse(JSON.stringify(s0)); won.points = won.points.map(v => v < 0 ? 0 : v); won.off["-1"] = 15;
assert(!Vet.snap({ base, snap: sn({ state: won }), me: 1 }).ok, "תמונת מצב שבה היריב כבר ניצח נחסמת");
assert(!Vet.snap({ base, snap: sn({ seq: 9 }), me: 1 }).ok, "קפיצה של כמה תורות נחסמת");
assert(!Vet.snap({ base, snap: sn({ cube: 4 }), me: 1 }).ok, "שינוי קוביית ההכפלה נחסם");
assert(!Vet.snap({ base, snap: sn({}), me: 1 }).ok, "דילוג על תור כשלא חסום נחסם");
const mine = Object.assign({}, base, { toAct: 1 });
assert(Vet.snap({ base: mine, snap: sn({ cube: 2, cubeOwner: -1 }), me: 1, offered: true }).ok, "קבלת הכפלה שהצעתי עוברת");
assert(!Vet.snap({ base: mine, snap: sn({ cube: 2, cubeOwner: -1 }), me: 1, offered: false }).ok, "קבלת הכפלה שלא הצעתי נחסמת");
assert(!Vet.over({ w: -1, reason: "resign" }, 1, {}), "היריב לא יכול להכריז שפרשתי");
assert(!Vet.over({ w: -1, reason: "abandon" }, 1, {}) && Vet.over({ w: -1, reason: "abandon" }, 1, { away: true }), "ניצחון על עזיבה — רק אם באמת נעלמתי");
assert(!Vet.over({ draw: true }, 1, {}) && Vet.over({ draw: true }, 1, { drawAsked: "sent" }), "תיקו — רק אם הצעתי");
assert(Vet.over({ w: 1, reason: "resign" }, 1, {}), "היריב יכול להודיע שהוא פרש");
/* טורקי */
const T = (dice, roll, o) => Vet.turn(Object.assign({ state: s0, color: 1, dice, roll, moves: E.uniqueFinalStates(E.generateTurns(s0, 1, dice))[0].moves, variant: "turkish", again: false }, o)).ok;
assert(T([5, 5], [3, 4]) && !T([5, 5], [3, 4], { again: true }), "טורקי 3-4: דאבל לבחירה, בלי תור נוסף");
assert(T([2, 2], [2, 2], { again: true }) && !T([6, 6], [2, 2], { again: true }), "טורקי: דאבל טבעי רק כפי שיצא");
console.log(fails ? `\n${fails} מתוך ${n} נכשלו ✗` : `\nכל ${n} בדיקות האימות עברו ✓`);
process.exit(fails ? 1 : 0);
