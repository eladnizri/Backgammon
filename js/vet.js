"use strict";
/* ================================================================
   vet.js — בדיקה שמה שהיריב שלח ברשת אפשרי לפי חוקי המשחק.
   פונקציות טהורות, בלי DOM ובלי רשת. הבדיקה משתמשת במנוע החוקים
   שב-rules.js ולא משנה בו דבר.
   ================================================================ */

const Vet = {
  sameRoll(a, b) {
    return Array.isArray(a) && Array.isArray(b) &&
      Math.min(a[0], a[1]) === Math.min(b[0], b[1]) && Math.max(a[0], a[1]) === Math.max(b[0], b[1]);
  },

  /* חסום לגמרי: יש חייל על הבר וכל שש נקודות הכניסה סגורות */
  walled(s, c) {
    if (!s.bar[c]) return false;
    for (let die = 1; die <= 6; die++) if (!isBlocked(s, c === WHITE ? 24 - die : die - 1, c)) return false;
    return true;
  },

  /* מפעיל את המהלכים על הלוח שלי. null אם אין חייל במקור.
     ההכאות מחושבות כאן ולא נלקחות מההודעה */
  play(state, c, moves) {
    let s = state;
    const out = [];
    for (const m of moves) {
      const have = m.from === "bar" ? s.bar[c] > 0 : s.points[m.from] * c > 0;
      if (!have) return null;
      const r = applyMove(s, c, m);
      out.push({ from: m.from, to: m.to, die: m.die, hit: r.hit });
      s = r.state;
    }
    return { state: s, moves: out };
  },

  /* התור של היריב. t = { state, color, dice, moves, variant, again, roll }
     roll — הזריקה המאומתת, אם ידועה. מחזיר { ok, why, moves } */
  turn(t) {
    const no = why => ({ ok: false, why });
    const turkish = t.variant === "turkish";
    const kind = turkish ? classifyRoll(t.dice) : "normal";

    if (t.roll) {
      if (turkish && classifyRoll(t.roll) === "choose") {
        if (kind !== "double" || t.again) return no("dice");        // 3-4: דאבל נבחר, בלי תור נוסף
      } else if (!this.sameRoll(t.roll, t.dice)) return no("dice");
    }
    if (t.again && !(turkish && kind === "double")) return no("again");
    if (kind === "swap" || kind === "choose") return no("dice");    // אלה לא נשלחים כמהלך

    const done = this.play(t.state, t.color, t.moves);
    if (!done) return no("moves");

    if (kind === "relocate") {
      if (t.moves.length > 2) return no("moves");
      let s = t.state;
      for (const m of t.moves) {
        if (!relocateSingleMoves(s, t.color).some(x => x.from === m.from && x.to === m.to)) return no("moves");
        s = applyMove(s, t.color, m).state;
      }
      return { ok: true, moves: done.moves };
    }
    const tr = generateTurns(t.state, t.color, t.dice);
    if (tr.maxLen === 0) return t.moves.length ? no("moves") : { ok: true, moves: [] };
    const key = stateKey(done.state);
    return tr.sequences.some(q => stateKey(q.state) === key) ? { ok: true, moves: done.moves } : no("moves");
  },

  /* תמונת מצב של היריב מול האחרונה שלי, בשש-בש רגיל. היריב יכול להקדים
     אותי רק בפעולה אחת שלו: מהלך, דילוג כשהוא חסום, או קבלת הכפלה.
     o = { base, snap, me, roll, offered } — base ו-snap בצורת netStable */
  snap(o) {
    const { base, snap, me } = o, opp = -me;
    if (!base || snap.seq !== base.seq + 1 || snap.toAct !== me || snap.me !== opp) return { ok: false, why: "seq" };
    const same = stateKey(base.state) === stateKey(snap.state);
    if (base.toAct === me) {
      const take = same && o.offered && snap.cube === base.cube * 2 && snap.cubeOwner === opp;
      return take ? { ok: true } : { ok: false, why: "cube" };
    }
    if (snap.cube !== base.cube || snap.cubeOwner !== base.cubeOwner) return { ok: false, why: "cube" };
    if (same && this.walled(base.state, opp)) return { ok: true };
    const rolls = o.roll ? [o.roll] : [];
    if (!o.roll) for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) rolls.push([a, b]);
    const key = stateKey(snap.state);
    for (const d of rolls) {
      const tr = generateTurns(base.state, opp, d);
      if (tr.maxLen === 0 ? same : tr.sequences.some(q => stateKey(q.state) === key)) return { ok: true };
    }
    return { ok: false, why: "state" };
  },

  /* סיום שהיריב הכריז עליו. away = באמת הייתי מנותק; dropped = סירבתי להכפלה;
     drawAsked = הצעתי תיקו */
  over(o, me, ctx) {
    if (o.draw) return !!ctx.drawAsked;
    if (!o.reason || o.w === me) return true;
    if (o.reason === "cube-drop") return !!ctx.dropped;
    if (o.reason === "resign") return !!ctx.resigned;
    return !!ctx.away;
  },
};
