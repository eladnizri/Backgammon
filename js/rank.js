"use strict";
/* ================================================================
   ראנקים — מנוע טהור, בלי DOM. הלוגיקה כאן, התצוגה ב-app.js.

   הבסיס הוא PR של המשחק (performanceRating ב-engine.js): ההסתברות
   הממוצעת שאבדה בכל החלטה, כפול 1000. מהלכים כפויים לא נספרים,
   החלטות קוביה כן. נמוך = טוב. זה אותו מספר שהשחקן רואה בסטטיסטיקה,
   ולכן הספים כאן הם בסולם שהשחקן מכיר — בלי נרמול נסתר.

   כל המספרים לכיול נמצאים ב-RANK_CFG בלבד.
   ================================================================ */

const RANK_CFG = {
  /* סולם הראנקים מהנמוך לגבוה. ברונזה–יהלום עם 3 דיוויז'נים, מאסטר ואגדה בלי */
  ranks: [
    { id: "bronze",   name: "ברונזה",  divs: 3, color: "#B8733A", hi: "#E3A36A" },
    { id: "silver",   name: "כסף",     divs: 3, color: "#8E99A6", hi: "#D5DCE3" },
    { id: "gold",     name: "זהב",     divs: 3, color: "#C9962E", hi: "#F3D27A" },
    { id: "platinum", name: "פלטינום", divs: 3, color: "#3E9C95", hi: "#8FDCD4" },
    { id: "diamond",  name: "יהלום",   divs: 3, color: "#3F7FD9", hi: "#A9CCFF" },
    { id: "master",   name: "מאסטר",   divs: 1, color: "#7A4FD6", hi: "#C9B0FF" },
    { id: "legend",   name: "אגדה",    divs: 1, color: "#D2452F", hi: "#FFB27A" },
  ],

  /* יעד ה-PR של כל דיוויז'ן, לפי הסדר (0 = ברונזה III ... 16 = אגדה).
     יעד = ה-PR שצריך לשחק טוב ממנו כדי להתקדם. השחקן שייך לדיוויז'ן d
     כשה-PR שלו גרוע מהיעד של d וטוב מהיעד של d-1.
     טווחי הראנקים: ברונזה מעל 17.5, כסף 12.5–17.5, זהב 9–12.5,
     פלטינום 6.5–9, יהלום 4.5–6.5, מאסטר 3–4.5, אגדה מתחת ל-3. */
  targets: [25, 21, 17.5,  15.8, 14.2, 12.5,  11.3, 10.2, 9,  8.2, 7.3, 6.5,  5.8, 5.2, 4.5,  3,  2],

  minDecisions: 15,          // מכאן ה-PR נספר במלואו (ונכנס ל-PR המתגלגל ול-Placement)
  prMinDecisions: 4,         // פחות מזה — בלי חלק PR בכלל; בין 4 ל-15 — באופן יחסי
  /* פרישה או עזיבה, בכל שלב: כמו ההפסד הכי גרוע שאפשר לסיים איתו (אחרי כל
     המכפילים), ובלי נקודות על איכות המשחק — כך שלעולם לא משתלם לברוח.
     ויתור על הכפלה אינו פרישה: לפעמים זו ההחלטה הנכונה, והוא נספר כהפסד רגיל */
  quitPenalty: { friend: -15, cpu: -7 },
  quitReasons: ["resign", "abandon", "timeout"],
  placementGames: 5,
  placementStart: 30,        // נקודות התחלה אחרי Placement
  placementLevels: ["medium", "hard", "champion"],   // הרמה הקלה לא נספרת ל-Placement
  placementMax: 15,          // Placement לא ממקם מעל מאסטר

  /* PR מתגלגל: עד 10 משחקים אחרונים, משקל 10 לאחרון, 9 לקודם וכן הלאה */
  rollingGames: 10,

  /* נקודות לפי ה-PR של המשחק מול יעד הדיוויז'ן. r = (יעד − PR) / יעד,
     כלומר כמה אחוז טוב מהיעד. יחסי, כי בראש הסולם 0.5 PR הוא פער גדול */
  bands: { great: 0.30, good: 0.10, close: -0.10, worstAt: -0.50, bestAt: 0.60 },
  /* משחק ארוך = יותר החלטות ופחות רעש: עד ×1.15 על נקודות ה-PR */
  lengthBonus: { from: 15, to: 40, max: 0.15 },

  /* מול המחשב: חצי מהנקודות, ותקרה לפי רמה */
  cpuFactor: 0.5,
  levelCap: { easy: 5, medium: 8, hard: 11, champion: 16 },   // כסף I, זהב I, פלטינום I, אגדה
  nearCap: [0.4, 0.6, 0.8],  // מכפיל לרווח כשנמצאים 0/1/2 דיוויז'נים מהתקרה

  bonus: {
    cpu: { win: 5, gammon: 3, backgammon: 5 },
    /* מול חבר הניצחון שווה יותר (בערך 65/35) */
    friend: {
      win: 10, winMax: 15, winMin: 4,
      perDivUp: 1.25,        // לכל דיוויז'ן שהחבר מעליי
      perDivDown: 1.5,       // לכל דיוויז'ן שהחבר מתחתיי
      gammon: 5, backgammon: 8,
      newFriend: 10,         // משחק ראשון השבוע מול חבר
      seriousPr: 35,         // יריב ששיחק גרוע מזה — בלי בונוס ניצחון
    },
  },

  /* ניצחון לא מוריד נקודות, וניצחון במארס/בקגמון מבטיח מינימום */
  winFloor: { friend: { win: 0, gammon: 5 }, cpu: { win: 0, gammon: 3 } },

  shieldGames: 3,            // מגן ירידה אחרי עליית דיוויז'ן
  demoteTo: 70,              // נקודות אחרי ירידת דיוויז'ן
  pendingDays: 2,            // משחק מול חבר שלא אומת תוך יומיים — נמחק
  seenKeep: 80,              // כמה מזהי משחקים לזכור נגד ספירה כפולה
};

/* ---------- פרסים לפי דרגה ----------
   כל פריט נפתח לפי השיא (peak) ונשאר לתמיד — ירידה או איפוס עונה לא
   לוקחים אותו. פריט שלא מופיע כאן פתוח לכולם. האינדקס הוא הדיוויז'ן:
   0 = ברונזה III … 16 = אגדה. */
const RANK_REWARDS = [
  /* 0  ברונזה III */ [["frame", "bronze"], ["dice", "red"], ["checkers", "redcream"]],
  /* 1  ברונזה II  */ [["dice", "blue"], ["avatar", "lion"]],
  /* 2  ברונזה I   */ [["dice", "green"], ["board", "beach"]],
  /* 3  כסף III    */ [["frame", "silver"], ["dice", "purple"], ["checkers", "blueivory"]],
  /* 4  כסף II     */ [["dice", "orange"], ["avatar", "robot"]],
  /* 5  כסף I      */ [["board", "damascus"], ["dice", "greenwhite"]],
  /* 6  זהב III    */ [["frame", "gold"], ["dice", "gold"], ["checkers", "jade"]],
  /* 7  זהב II     */ [["avatar", "pirate"], ["dice", "marble"]],
  /* 8  זהב I      */ [["board", "desert"], ["avbg", "sunrise"]],
  /* 9  פלטינום III*/ [["frame", "platinum"], ["dice", "neon"], ["checkers", "marble"]],
  /* 10 פלטינום II */ [["avatar", "queen"], ["avatar", "p1"], ["dice", "glass"]],
  /* 11 פלטינום I  */ [["board", "neon"], ["avbg", "stars"]],
  /* 12 יהלום III  */ [["frame", "diamond"], ["dice", "crystal"], ["checkers", "metal"]],
  /* 13 יהלום II   */ [["avatar", "astro"], ["avatar", "p2"]],
  /* 14 יהלום I    */ [["board", "stadium"], ["board", "crystal"]],
  /* 15 מאסטר      */ [["name", "gold"], ["frame", "master"], ["dice", "goldmetal"], ["checkers", "blackgold"], ["avatar", "ninja"], ["avatar", "p3"]],
  /* 16 אגדה       */ [["name", "shimmer"], ["frame", "legend"], ["board", "legend"], ["dice", "fire"], ["avatar", "p4"]],
];
const RANK_REWARD_AT = (() => {
  const m = {};
  RANK_REWARDS.forEach((list, d) => list.forEach(([t, id]) => { m[t + ":" + id] = d; }));
  return m;
})();

const Rank = {
  cfg: RANK_CFG,
  top() { return RANK_CFG.targets.length - 1; },

  blank(now) {
    return { v: 1, placed: false, pl: [], d: 0, pts: 0, shield: 0, peak: -1,
             recent: [], games: 0, seen: [], pending: [], fw: {}, season: this.seasonKey(now || Date.now()) };
  },

  /* ---------- סולם ---------- */
  rankOf(d) {
    let i = 0;
    for (const r of RANK_CFG.ranks) {
      if (d < i + r.divs) return { rank: r, div: r.divs === 1 ? 0 : r.divs - (d - i), first: i, last: i + r.divs - 1 };
      i += r.divs;
    }
    const r = RANK_CFG.ranks[RANK_CFG.ranks.length - 1];
    return { rank: r, div: 0, first: i - 1, last: i - 1 };
  },
  roman(n) { return ["", "I", "II", "III"][n] || ""; },
  divName(d) {
    const o = this.rankOf(d);
    return o.div ? `${o.rank.name} ${this.roman(o.div)}` : o.rank.name;
  },
  target(d) { return RANK_CFG.targets[Math.max(0, Math.min(this.top(), d))]; },
  /* הדיוויז'ן שמתאים ל-PR נתון */
  divForPr(pr) {
    const t = RANK_CFG.targets;
    for (let d = 0; d < t.length; d++) if (pr > t[d]) return d;
    return t.length - 1;
  },

  /* ---------- PR מתגלגל ---------- */
  rolling(list) {
    const xs = (list || []).slice(-RANK_CFG.rollingGames);
    if (!xs.length) return null;
    let s = 0, w = 0;
    xs.forEach((x, i) => { const k = i + 1 + (RANK_CFG.rollingGames - xs.length); s += x * k; w += k; });
    return Math.round(s / w * 10) / 10;
  },

  /* ---------- נקודות ממשחק אחד ---------- */
  prPoints(pr, target) {
    const b = RANK_CFG.bands;
    const r = (target - pr) / target;
    const lerp = (a, z, t) => a + (z - a) * Math.max(0, Math.min(1, t));
    if (r >= b.great) return Math.round(lerp(20, 30, (r - b.great) / (b.bestAt - b.great)));
    if (r >= b.good) return Math.round(lerp(10, 19, (r - b.good) / (b.great - b.good)));
    if (r >= b.close) return Math.round(lerp(0, 9, (r - b.close) / (b.good - b.close)));
    return Math.round(lerp(-5, -15, (b.close - r) / (b.close - b.worstAt)));
  },
  lengthMult(decisions) {
    const L = RANK_CFG.lengthBonus;
    const t = Math.max(0, Math.min(1, (decisions - L.from) / (L.to - L.from)));
    return Math.round((1 + L.max * t) * 100) / 100;
  },

  weekKey(now) { return Math.floor((now - Date.UTC(2024, 0, 1)) / (7 * 864e5)); },
  /* עונה = חודש קלנדרי לפי שעון ישראל (העונות עצמן — בפרוסה 4) */
  seasonKey(now) {
    try {
      const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit" }).format(new Date(now));
      return p.slice(0, 7);
    } catch (_) { const d = new Date(now); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
  },

  /* ---------- האם המשחק מדורג ----------
     g: { id, kind: "cpu"|"friend", level, variant, practice, reason, pr, decisions } */
  why(st, g) {
    if (g.variant === "turkish") return "turkish";
    if (g.practice) return "practice";
    if (g.unverified) return "unverified";       // משחק מול חבר בלי קוביות מהשרת
    /* משחק קצר כבר לא "בורח" מהדירוג. רק ה-Placement צריך משחק מלא */
    if (!st.placed && (g.pr == null || !(g.decisions >= RANK_CFG.minDecisions))) return "short";
    if (g.id && st.seen.includes(g.id)) return "dup";
    if (!st.placed && g.kind === "cpu" && !RANK_CFG.placementLevels.includes(g.level)) return "easy-placement";
    return null;
  },

  /* כמה מה-PR של המשחק נספר: 0 עד 4 החלטות, יחסי עד 15, מלא מ-15 */
  prWeight(g) {
    const n = g.decisions || 0;
    if (g.pr == null || n < RANK_CFG.prMinDecisions) return 0;
    return n >= RANK_CFG.minDecisions ? 1 : n / RANK_CFG.minDecisions;
  },
  isQuit(g) { return !g.won && RANK_CFG.quitReasons.includes(g.reason); },

  /* כמה נקודות תעלה פרישה עכשיו (0 אם המשחק לא נספר). לא משנה את המצב */
  quitCost(st, g) {
    const r = this.apply(JSON.parse(JSON.stringify(st)), Object.assign({}, g, { won: false, winKind: 1, reason: "resign" }));
    return r.ranked && !r.placement ? r.total : 0;
  },

  capFor(g) { return g.kind === "cpu" ? (RANK_CFG.levelCap[g.level] ?? this.top()) : this.top(); },

  remember(st, id) {
    if (!id) return;
    st.seen.push(id);
    if (st.seen.length > RANK_CFG.seenKeep) st.seen.splice(0, st.seen.length - RANK_CFG.seenKeep);
  },

  /* ---------- החלת משחק ----------
     g בנוסף: won, winKind (1 רגיל, 2 מארס, 3 בקגמון), now,
     ולמשחק מול חבר: oppPr, oppDiv (או null), oppKey.
     מחזיר תיאור מלא לתצוגה. משנה את st. */
  apply(st, g) {
    const now = g.now || Date.now();
    const no = this.why(st, g);
    const before = { d: st.d, pts: st.pts, placed: st.placed, shield: st.shield };
    if (no) return { ranked: false, why: no, before };

    this.remember(st, g.id);
    const rollBefore = this.rolling(st.recent);

    /* --- Placement --- */
    if (!st.placed) {
      st.pl.push({ pr: g.pr, cap: g.kind === "cpu" ? this.capFor(g) : RANK_CFG.placementMax });
      st.recent.push(g.pr); st.recent = st.recent.slice(-RANK_CFG.rollingGames);
      st.games++;
      if (g.kind === "friend") this.markFriend(st, g, now);
      const n = st.pl.length;
      if (n < RANK_CFG.placementGames) {
        return { ranked: true, placement: n, of: RANK_CFG.placementGames, gamePr: g.pr, rolling: this.rolling(st.recent), before, after: { d: st.d, pts: st.pts, placed: false } };
      }
      const roll = this.rolling(st.recent);
      const cap = Math.min(RANK_CFG.placementMax, Math.max(...st.pl.map(x => x.cap)));
      st.d = Math.min(this.divForPr(roll), cap);
      st.pts = RANK_CFG.placementStart;
      st.placed = true; st.pl = [];
      st.peak = Math.max(st.peak, st.d);
      return { ranked: true, event: "placed", placement: n, of: RANK_CFG.placementGames, gamePr: g.pr, rolling: roll,
               cappedAt: this.divForPr(roll) > cap ? cap : null, before, after: { d: st.d, pts: st.pts, placed: true } };
    }

    /* --- אחרי Placement --- */
    const cap = this.capFor(g);
    if (st.d > cap) {
      /* מעל תקרת הרמה — המשחק נספר בהיסטוריה אבל לא מזיז נקודות */
      st.games++;
      return { ranked: true, total: 0, aboveCap: true, cap, gamePr: g.pr, rolling: rollBefore, parts: [], before, after: { d: st.d, pts: st.pts, placed: true } };
    }
    if (this.isQuit(g)) {
      const v = RANK_CFG.quitPenalty[g.kind === "cpu" ? "cpu" : "friend"];
      return this.move(st, g, now, v, [{ k: "quit", v }], [], cap, before);
    }
    const target = this.target(st.d);
    const wPr = this.prWeight(g);
    const parts = [];
    const base = wPr ? this.prPoints(g.pr, target) : 0;
    const mult = this.lengthMult(g.decisions);
    const prPart = Math.round(base * (base > 0 ? mult : 1) * wPr);
    parts.push({ k: "pr", v: prPart, pr: g.pr, target, mult: base > 0 ? mult : 1, w: wPr });

    if (g.kind === "cpu") {
      const B = RANK_CFG.bonus.cpu;
      if (g.won) {
        parts.push({ k: "win", v: B.win });
        if (g.winKind === 3) parts.push({ k: "backgammon", v: B.backgammon });
        else if (g.winKind === 2) parts.push({ k: "gammon", v: B.gammon });
      }
    } else {
      const B = RANK_CFG.bonus.friend;
      if (g.won) {
        if (g.oppPr != null && g.oppPr > B.seriousPr) parts.push({ k: "win-void", v: 0 });
        else {
          const diff = g.oppDiv == null ? 0 : g.oppDiv - st.d;
          const w = Math.round(Math.max(B.winMin, Math.min(B.winMax, B.win + (diff > 0 ? diff * B.perDivUp : diff * B.perDivDown))));
          parts.push({ k: "win", v: w, diff: g.oppDiv == null ? null : diff });
          if (g.winKind === 3) parts.push({ k: "backgammon", v: B.backgammon });
          else if (g.winKind === 2) parts.push({ k: "gammon", v: B.gammon });
        }
      }
      if (this.markFriend(st, g, now)) parts.push({ k: "new-friend", v: B.newFriend });
    }

    let total = parts.reduce((t, p) => t + p.v, 0);
    const mults = [];
    if (g.kind === "cpu") {
      mults.push({ k: "cpu", x: RANK_CFG.cpuFactor });
      total *= RANK_CFG.cpuFactor;
      const dist = cap - st.d;
      if (total > 0 && dist < RANK_CFG.nearCap.length) { mults.push({ k: "near-cap", x: RANK_CFG.nearCap[dist] }); total *= RANK_CFG.nearCap[dist]; }
    }
    total = Math.round(total);
    if (g.won) {
      /* מול יריב שלא שיחק ברצינות (win-void) — רק "לא יורדים", בלי מינימום מארס */
      const F = RANK_CFG.winFloor[g.kind === "cpu" ? "cpu" : "friend"];
      const voided = parts.some(p => p.k === "win-void");
      const floor = g.winKind >= 2 && !voided ? F.gammon : F.win;
      if (total < floor) { parts.push({ k: "win-floor", v: floor - total }); total = floor; }
    }

    return this.move(st, g, now, total, parts, mults, cap, before);
  },

  /* --- תנועה בסולם --- */
  move(st, g, now, total, parts, mults, cap, before) {
    const shielded = st.shield > 0;
    let event = null;
    st.pts += total;
    let promoted = false;
    while (st.pts >= 100) {
      if (st.d >= cap) { st.pts = 100; event = st.d >= this.top() ? event : "cap"; break; }
      if (st.d >= this.top()) { st.pts = 100; break; }
      const majorBefore = this.rankOf(st.d).rank.id;
      st.d++; st.pts -= 100; promoted = true;
      event = this.rankOf(st.d).rank.id !== majorBefore ? "rank-up" : "up";
      st.shield = RANK_CFG.shieldGames;
    }
    if (st.pts < 0) {
      const o = this.rankOf(st.d);
      if (shielded) { st.pts = 0; event = "shield"; }
      else if (st.d === o.first) { st.pts = 0; event = "floor"; }       // לא יורדים ראנק מרכזי באמצע עונה
      else { st.d--; st.pts = RANK_CFG.demoteTo; event = "down"; }
    }
    if (!promoted && shielded) st.shield--;
    if (event !== "cap" && g.kind === "cpu" && st.d >= cap && st.pts >= 100) event = "cap";
    st.peak = Math.max(st.peak, st.d);
    /* ה-PR המתגלגל — רק ממשחקים מלאים, כדי שלא יתעוות ממשחק של 3 תורות */
    if (g.pr != null && g.decisions >= RANK_CFG.minDecisions) { st.recent.push(g.pr); st.recent = st.recent.slice(-RANK_CFG.rollingGames); }
    st.games++;
    return { ranked: true, total, parts, mults, event, cap, gamePr: g.pr, rolling: this.rolling(st.recent),
             shield: st.shield, before, after: { d: st.d, pts: st.pts, placed: true } };
  },

  /* חבר חדש השבוע? מסמן ומחזיר true בפעם הראשונה */
  markFriend(st, g, now) {
    if (!g.oppKey) return false;
    const wk = this.weekKey(now);
    for (const k of Object.keys(st.fw)) if (st.fw[k] < wk) delete st.fw[k];
    if (st.fw[g.oppKey] === wk) return false;
    st.fw[g.oppKey] = wk;
    return true;
  },

  /* ---------- משחק מול חבר: ממתין לאימות בשרת ----------
     הנקודות מחושבות רק כשהשרת מאשר ששני הצדדים דיווחו אותה תוצאה
     (פרוסה 3). עד אז המשחק שמור כאן. */
  queue(st, g) {
    const no = this.why(st, g);
    if (no) return { ranked: false, why: no };
    if (!st.pending.some(p => p.id === g.id)) st.pending.push(g);
    return { ranked: true, pending: true };
  },
  commit(st, id, extra) {
    const i = st.pending.findIndex(p => p.id === id);
    if (i < 0) return null;
    const g = Object.assign({}, st.pending[i], extra || {});
    st.pending.splice(i, 1);
    return this.apply(st, g);
  },
  expire(st, now) {
    const lim = (now || Date.now()) - RANK_CFG.pendingDays * 864e5;
    st.pending = st.pending.filter(p => (p.now || 0) >= lim);
  },

  /* ---------- פרסים ---------- */
  rewardsAt(d) { return (RANK_REWARDS[d] || []).map(([t, id]) => ({ t, id, d })); },
  /* הדיוויז'ן שפותח את הפריט, או -1 אם הוא פתוח לכולם */
  rewardDiv(t, id) { const d = RANK_REWARD_AT[t + ":" + id]; return d == null ? -1 : d; },
  has(st, t, id) {
    const d = this.rewardDiv(t, id);
    if (d < 0) return true;
    if (st && st.placed && st.peak >= d) return true;
    return !!(st && Array.isArray(st.keep) && st.keep.includes(t + ":" + id));
  },
  /* השיא כפי שהוא נחשב לפרסים: ‎-1 עד שמקבלים דרגה ראשונה */
  peakOf(st) { return st && st.placed ? st.peak : -1; },
  /* הפריטים שנפתחו בין שני שיאים (לא כולל הקודם) */
  unlocksBetween(from, to) {
    const out = [];
    for (let d = Math.max(0, from + 1); d <= to; d++) out.push(...this.rewardsAt(d));
    return out;
  },

  /* ---------- טקסטים לתצוגה ---------- */
  progressText(st) {
    if (!st.placed) return `משחק דירוג ${st.pl.length}/${RANK_CFG.placementGames}`;
    if (st.d >= this.top()) return "הדרגה הגבוהה ביותר";
    return `עוד ${Math.max(0, 100 - st.pts)} נקודות ל${this.divName(st.d + 1)}`;
  },
};
