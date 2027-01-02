"use strict";

const APP_VERSION = "1.0.131";
const ACADEMY_VERSION = "2026-12-02-selfplay";

/* ==========================================================================
   app.js — ממשק המשתמש ובקרת המשחק.
   השחקן הוא תמיד לבן ונע מנקודה 24 אל הבית (נקודות 1–6, ברביע הימני-תחתון).

   שלושה עקרונות שמנחים את הקובץ:
   1. חייל = אלמנט DOM קבוע. הרינדור מזיז אלמנטים קיימים ולא בונה מחדש,
      כדי שכל מהלך יתקבל כתנועה רציפה במקום קפיצה.
   2. הגאומטריה נגזרת מיחס הרוחב/גובה האמיתי של הלוח, כך שאותו קוד
      משרת לוח מאונך בטלפון ולוח רוחבי במסך גדול.
   3. התור מתקדם מעצמו: מהלך יחיד מתבצע בלחיצה אחת, תור כפוי משוחק
      אוטומטית, וסיום התור לא דורש אישור.
   ========================================================================== */

(function () {

  const $ = sel => document.querySelector(sel);
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const d6 = () => 1 + Math.floor(Math.random() * 6);

  /* קצב האנימציות — חייב להתאים ל-‎--move שב-CSS */
  const T = {
    move: 260,      // מעבר חייל
    settle: 130,    // נשימה קצרה אחרי מהלך
    aiThink: 320,   // "מחשבה" של המחשב
    aiStep: 300,    // בין מהלך למהלך של המחשב
    handoff: 620,   // מסירת התור לאחר סיום
    autoRoll: 480,  // השהיה לפני הטלה אוטומטית
  };

  const LEVEL_NAME = { easy: "רמה קלה", medium: "רמה בינונית", hard: "רמה קשה", champion: "מאסטר" };

  /* אימוג'י — הסמלים של הגרסאות הקודמות. נשארים לבחירה, כך ששחקן ותיק
     לא מאבד את הסמל שלו. */
  const AVATARS = ["🙂", "😎", "🦊", "🐼", "🐯", "🦉", "🐺", "🦁", "🐨", "🐸", "👑", "⚡"];

  /* ---------- דמויות מצוירות ----------
     SVG מקומי בסגנון אחיד: עיגול צבעוני, קו מתאר חום-דיו. הפרופיל שומר רק
     את המזהה (עד 8 תווים, כמו שהשרת שומר), וגם מול חבר נשלח רק המזהה. */
  const AV_S = 'stroke="#2B1D14" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';
  const AV_EYES = (y = 36, l = 26, r = 38) => `<circle cx="${l}" cy="${y}" r="2.1" fill="#2B1D14"/><circle cx="${r}" cy="${y}" r="2.1" fill="#2B1D14"/>`;
  const AV_SMILE = (y = 42) => `<path d="M26 ${y}c3 3 9 3 12 0" fill="none" ${AV_S}/>`;
  /* ניצוץ ארבע-קצוות לדמויות המושקעות */
  const AV_STAR = (x, y, r, c = "#F2C94C") => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z" fill="${c}"/>`;
  const AV_CHEEKS = (y = 40) => `<circle cx="22" cy="${y}" r="2.4" fill="#F08A8A" opacity=".55"/><circle cx="42" cy="${y}" r="2.4" fill="#F08A8A" opacity=".55"/>`;
  const DRAWN = [
    { id: "player", name: "שחקן", em: "🙂", bg: "#F2C14E", art:
      `<circle cx="32" cy="35" r="17" fill="#FFD9A8" ${AV_S}/><path d="M15 33c0-11 8-18 17-18s17 7 17 18c-4-6-10-8-17-8s-13 2-17 8z" fill="#5A3A22" ${AV_S}/>${AV_EYES()}${AV_CHEEKS()}${AV_SMILE()}` },
    { id: "coach", name: "מאמן", em: "🧢", bg: "#4F8FC4", art:
      `<circle cx="32" cy="35" r="17" fill="#FFD9A8" ${AV_S}/><path d="M15 31c1-9 8-15 17-15s16 6 17 15z" fill="#E24B3B" ${AV_S}/><path d="M42 31c5 0 9 1 11 4H40" fill="#E24B3B" ${AV_S}/>${AV_EYES(37)}<path d="M26 43c3 3 9 3 12 0" fill="none" ${AV_S}/><path d="M24 52l8-4 8 4" fill="none" ${AV_S}/><rect x="28" y="50" width="9" height="6" rx="2" fill="#C9CED6" ${AV_S}/>` },
    { id: "fox", name: "שועל", em: "🦊", bg: "#7BC6A4", art:
      `<path d="M14 16l9 5h18l9-5-2 18c-2 10-9 16-16 16s-14-6-16-16z" fill="#F08A2C" ${AV_S}/><path d="M18 21l5 2-3 5z" fill="#FFF6E8"/><path d="M46 21l-5 2 3 5z" fill="#FFF6E8"/><path d="M21 37c3 7 7 11 11 11s8-4 11-11c-3 1-7 2-11 2s-8-1-11-2z" fill="#FFF6E8" ${AV_S}/>${AV_EYES(32, 25, 39)}<circle cx="32" cy="44" r="2.4" fill="#2B1D14"/>` },
    { id: "lion", name: "אריה", em: "🦁", bg: "#8FC1E3", art:
      `<circle cx="32" cy="33" r="22" fill="#C8702A" ${AV_S}/><circle cx="21" cy="22" r="4.5" fill="#F4B54A" ${AV_S}/><circle cx="43" cy="22" r="4.5" fill="#F4B54A" ${AV_S}/><circle cx="32" cy="35" r="14" fill="#F4B54A" ${AV_S}/>${AV_EYES(32, 27, 37)}<path d="M29 37h6l-3 3z" fill="#2B1D14" ${AV_S}/><path d="M32 40v2M28 43c2 1.5 6 1.5 8 0" fill="none" ${AV_S}/>` },
    { id: "robot", name: "רובוט", em: "🤖", bg: "#5B6CC4", art:
      `<path d="M32 20v-7" fill="none" ${AV_S}/><circle cx="32" cy="11" r="3" fill="#E24B3B" ${AV_S}/><rect x="11" y="29" width="5" height="11" rx="2" fill="#9AA7B8" ${AV_S}/><rect x="48" y="29" width="5" height="11" rx="2" fill="#9AA7B8" ${AV_S}/><rect x="16" y="20" width="32" height="29" rx="7" fill="#DCE3EA" ${AV_S}/><rect x="21" y="28" width="9" height="8" rx="2" fill="#5CF7FF" ${AV_S}/><rect x="34" y="28" width="9" height="8" rx="2" fill="#5CF7FF" ${AV_S}/><rect x="23" y="40" width="18" height="5" rx="1.5" fill="#FFFDF6" ${AV_S}/><path d="M29 40v5M35 40v5" ${AV_S}/>` },
    { id: "pirate", name: "פיראט", em: "🏴‍☠️", bg: "#E7D3B0", art:
      `<circle cx="32" cy="36" r="17" fill="#F2C49A" ${AV_S}/><path d="M15 33c0-10 8-17 17-17s17 7 17 17z" fill="#C8352A" ${AV_S}/><path d="M16 30l-7 3 5 4" fill="#C8352A" ${AV_S}/><circle cx="25" cy="24" r="1.6" fill="#FFF6E8"/><circle cx="33" cy="21" r="1.6" fill="#FFF6E8"/><circle cx="41" cy="25" r="1.6" fill="#FFF6E8"/><path d="M18 31l28 7" fill="none" ${AV_S}/><ellipse cx="38" cy="38" rx="5" ry="4.2" fill="#2B1D14"/><circle cx="26" cy="38" r="2.1" fill="#2B1D14"/><path d="M25 45c4 3.5 10 3.5 14 0" fill="none" ${AV_S}/>` },
    { id: "queen", name: "מלכה", em: "👸", bg: "#C98BD9", art:
      `<path d="M14 52c-2-17 4-30 18-30s20 13 18 30z" fill="#7A3E1E" ${AV_S}/><circle cx="32" cy="38" r="13" fill="#FFD9A8" ${AV_S}/><path d="M20 25l3-12 5 7 4-10 4 10 5-7 3 12z" fill="#F2C94C" ${AV_S}/><circle cx="32" cy="20" r="1.8" fill="#E24B3B"/>${AV_EYES(37, 27, 37)}${AV_CHEEKS(41)}<path d="M28 43c2 2 6 2 8 0" fill="none" ${AV_S}/>` },
    { id: "dice", name: "קובייה", em: "🎲", bg: "#E24B3B", art:
      `<rect x="13" y="13" width="38" height="38" rx="10" fill="#FFFDF6" ${AV_S}/><circle cx="21" cy="21" r="2.6" fill="#2B1D14"/><circle cx="43" cy="21" r="2.6" fill="#2B1D14"/><circle cx="21" cy="43" r="2.6" fill="#2B1D14"/><circle cx="43" cy="43" r="2.6" fill="#2B1D14"/>${AV_EYES(30, 28, 36)}<path d="M27 35c3 3 7 3 10 0" fill="none" ${AV_S}/>` },
    { id: "owl", name: "ינשוף", em: "🦉", bg: "#6FB7A8", art:
      `<path d="M16 22c0-4 3-7 6-6l4 3h12l4-3c3-1 6 2 6 6v14c0 10-7 16-16 16s-16-6-16-16z" fill="#8A5A30" ${AV_S}/><circle cx="25" cy="31" r="7" fill="#FFF6E8" ${AV_S}/><circle cx="39" cy="31" r="7" fill="#FFF6E8" ${AV_S}/><circle cx="25" cy="31" r="3" fill="#2B1D14"/><circle cx="39" cy="31" r="3" fill="#2B1D14"/><path d="M30 38l2 4 2-4z" fill="#F2C94C" ${AV_S}/><path d="M25 46c2 1.2 4.5 1.2 7 0 2.5 1.2 5 1.2 7 0" fill="none" ${AV_S}/>` },
    { id: "panda", name: "פנדה", em: "🐼", bg: "#9FD38A", art:
      `<circle cx="19" cy="19" r="6" fill="#2B1D14"/><circle cx="45" cy="19" r="6" fill="#2B1D14"/><circle cx="32" cy="35" r="18" fill="#FFFDF6" ${AV_S}/><ellipse cx="24.5" cy="34" rx="5" ry="6.5" transform="rotate(25 24.5 34)" fill="#2B1D14"/><ellipse cx="39.5" cy="34" rx="5" ry="6.5" transform="rotate(-25 39.5 34)" fill="#2B1D14"/><circle cx="25" cy="34" r="1.7" fill="#FFFDF6"/><circle cx="39" cy="34" r="1.7" fill="#FFFDF6"/><ellipse cx="32" cy="41" rx="3" ry="2" fill="#2B1D14"/><path d="M29 45c2 1.5 4 1.5 6 0" fill="none" ${AV_S}/>` },
    { id: "cat", name: "חתול", em: "🐱", bg: "#F4A6B8", art:
      `<path d="M15 24l3-12 10 7h8l10-7 3 12c2 4 3 7 3 11 0 10-8 16-18 16s-18-6-18-16c0-4 1-7 3-11z" fill="#A7A2A0" ${AV_S}/><ellipse cx="25" cy="33" rx="3" ry="4" fill="#7FD06A" ${AV_S}/><ellipse cx="39" cy="33" rx="3" ry="4" fill="#7FD06A" ${AV_S}/><path d="M30 39h4l-2 2.5z" fill="#F08A8A" ${AV_S}/><path d="M32 41.5v2M28 45c2 1.2 6 1.2 8 0M12 38l9 1M12 43l9-1M52 38l-9 1M52 43l-9-1" fill="none" ${AV_S}/>` },
    { id: "astro", name: "אסטרונאוט", em: "🧑‍🚀", bg: "#2B3A67", art:
      `<circle cx="32" cy="33" r="20" fill="#F4F6FA" ${AV_S}/><rect x="19" y="24" width="26" height="18" rx="9" fill="#1E2A4A" ${AV_S}/><path d="M24 29c2-2 5-3 8-3" fill="none" stroke="#9FD8FF" stroke-width="2.4" stroke-linecap="round"/><circle cx="51" cy="30" r="3" fill="#E24B3B" ${AV_S}/><circle cx="14" cy="14" r="1.4" fill="#FFF6E8"/><circle cx="52" cy="12" r="1.2" fill="#FFF6E8"/><circle cx="10" cy="44" r="1" fill="#FFF6E8"/>` },
    { id: "ninja", name: "נינג'ה", em: "🥷", bg: "#F2C14E", art:
      `<circle cx="32" cy="34" r="18" fill="#2B1D14" ${AV_S}/><path d="M48 28l9-4-4 7 6 2-9 1" fill="#E24B3B" ${AV_S}/><rect x="16" y="27" width="32" height="11" rx="5.5" fill="#F2C49A"/><path d="M22 32c2-2 5-2 7 0M35 32c2-2 5-2 7 0" fill="none" ${AV_S}/><path d="M14 26h36" fill="none" stroke="#E24B3B" stroke-width="3.4" stroke-linecap="round"/>` },
    /* דמויות מושקעות — פרסי דרגה */
    { id: "p1", name: "קוסם", em: "🧙", bg: "#4B2E83", art:
      `<circle cx="32" cy="32" r="27" fill="#5B3A9E"/>${AV_STAR(52, 18, 3.4)}${AV_STAR(11, 26, 2.6, "#FFF1B8")}${AV_STAR(50, 44, 2.2, "#FFF1B8")}<path d="M20 40c0 10 5 17 12 19 7-2 12-9 12-19-3 3-7 4-12 4s-9-1-12-4z" fill="#F4F1EA" ${AV_S}/><circle cx="32" cy="36" r="11" fill="#FFD9A8" ${AV_S}/>${AV_EYES(35, 28, 36)}<path d="M26 42c2-2 4-2 6 0 2-2 4-2 6 0" fill="none" ${AV_S}/><path d="M18 29L33 5l2 5 2-1 7 20z" fill="#3A2470" ${AV_S}/>${AV_STAR(30, 18, 2.6)}${AV_STAR(37, 24, 1.8, "#FFF1B8")}<path d="M13 30c7-3 31-3 38 0l-2 3H15z" fill="#2E1A5E" ${AV_S}/>` },
    { id: "p2", name: "דרקון", em: "🐲", bg: "#1E7A6E", art:
      `<circle cx="32" cy="32" r="27" fill="#23907F"/><path d="M21 22l-5-13 10 8z" fill="#F4E3B8" ${AV_S}/><path d="M43 22l5-13-10 8z" fill="#F4E3B8" ${AV_S}/><path d="M25 18l3-7 4 5 4-5 3 7" fill="#2E8F63" ${AV_S}/><path d="M13 35c0-12 8-19 19-19s19 7 19 19c0 6-2 10-5 13H18c-3-3-5-7-5-13z" fill="#4CC08A" ${AV_S}/><ellipse cx="32" cy="45" rx="12" ry="7.5" fill="#9BE6BE" ${AV_S}/><circle cx="28" cy="43" r="1.5" fill="#2B1D14"/><circle cx="36" cy="43" r="1.5" fill="#2B1D14"/><ellipse cx="23.5" cy="32" rx="4.4" ry="3.6" fill="#FFE14D" ${AV_S}/><ellipse cx="40.5" cy="32" rx="4.4" ry="3.6" fill="#FFE14D" ${AV_S}/><rect x="22.8" y="29.5" width="1.6" height="5" rx=".8" fill="#2B1D14"/><rect x="39.6" y="29.5" width="1.6" height="5" rx=".8" fill="#2B1D14"/><path d="M26 49c4 2.5 8 2.5 12 0" fill="none" ${AV_S}/><path d="M28 49.6l1.2 2.6 1.2-2.2M35.6 49.8l1.2 2.4 1.2-2.6" fill="#FFFDF6" stroke="#2B1D14" stroke-width="1.2" stroke-linejoin="round"/>` },
    { id: "p3", name: "פניקס", em: "🔥", bg: "#3A1210", art:
      `<circle cx="32" cy="32" r="27" fill="#561A14"/><path d="M30 42C17 40 8 29 8 15c5 6 10 9 15 9-3-4-4-9-3-13 3 7 8 12 13 14z" fill="#FF8A2C" ${AV_S}/><path d="M34 42c13-2 22-13 22-27-5 6-10 9-15 9 3-4 4-9 3-13-3 7-8 12-13 14z" fill="#FF8A2C" ${AV_S}/><path d="M28 38c-7-2-12-7-14-14 4 3 8 4 11 4M36 38c7-2 12-7 14-14-4 3-8 4-11 4" fill="#FFD27A"/><path d="M26 49l6 11 6-11" fill="#FFD27A" ${AV_S}/><ellipse cx="32" cy="40" rx="8" ry="12" fill="#E2452F" ${AV_S}/><path d="M28 16l4-9 4 9" fill="#FFD27A" ${AV_S}/><circle cx="32" cy="24" r="7.5" fill="#F05A3A" ${AV_S}/><circle cx="34.5" cy="23" r="1.8" fill="#2B1D14"/><path d="M38.5 24.5l6 1.8-6 1.8z" fill="#F2C94C" ${AV_S}/>${AV_STAR(14, 40, 2.2, "#FFD27A")}${AV_STAR(50, 42, 2.2, "#FFD27A")}` },
    { id: "p4", name: "מלך", em: "🤴", bg: "#7A1420", art:
      `<circle cx="32" cy="32" r="28.5" fill="none" stroke="#F2C94C" stroke-width="2.5"/><path d="M11 60c2-10 10-15 21-15s19 5 21 15z" fill="#B8222A" ${AV_S}/><path d="M19 48c4 3 8 4.5 13 4.5s9-1.5 13-4.5l-1 5c-3 2.5-7 3.5-12 3.5s-9-1-12-3.5z" fill="#FFFDF6" ${AV_S}/><circle cx="25" cy="52" r="1" fill="#2B1D14"/><circle cx="32" cy="54" r="1" fill="#2B1D14"/><circle cx="39" cy="52" r="1" fill="#2B1D14"/><circle cx="32" cy="34" r="12" fill="#FFD9A8" ${AV_S}/><path d="M20.5 35c1 8.5 5 13 11.5 13s10.5-4.5 11.5-13c-3 3-7 4.5-11.5 4.5s-8.5-1.5-11.5-4.5z" fill="#7A4A22" ${AV_S}/>${AV_EYES(32, 27, 37)}<path d="M28 40c2.5 1.6 5.5 1.6 8 0" fill="none" stroke="#FFD9A8" stroke-width="2.2" stroke-linecap="round"/><path d="M18 25l2-15 6 7 6-11 6 11 6-7 2 15z" fill="#F2C94C" ${AV_S}/><rect x="18" y="22" width="28" height="5" rx="1.5" fill="#E8B93C" ${AV_S}/><circle cx="32" cy="15" r="2.2" fill="#E24B3B"/><circle cx="24.5" cy="19.5" r="1.6" fill="#4F8FC4"/><circle cx="39.5" cy="19.5" r="1.6" fill="#3FAE7C"/>${AV_STAR(10, 20, 2.4, "#FFE9A3")}${AV_STAR(54, 20, 2.4, "#FFE9A3")}` },
  ];
  /* רקעים לאווטאר (פרסי דרגה) — רק לדמויות המצוירות; הכול בתוך העיגול */
  const AV_BGS = {
    sunrise: `<circle cx="32" cy="32" r="32" fill="#FF8A5C"/><circle cx="32" cy="40" r="20" fill="#FFC46B"/><circle cx="32" cy="40" r="11" fill="#FFE9A3"/><path d="M32 24v-6M21 29l-4-4M43 29l4-4M17 38h-6M47 38h6" stroke="#FFE9A3" stroke-width="2.4" stroke-linecap="round"/><path d="M2.34 44A32 32 0 0 0 61.66 44Z" fill="#E0663A"/><path d="M7.02 52A32 32 0 0 0 56.98 52Z" fill="#B8462A"/>`,
    stars: `<circle cx="32" cy="32" r="32" fill="#1B2350"/><circle cx="32" cy="32" r="24" fill="#222C63"/><circle cx="47" cy="17" r="6" fill="#FFF1B8"/><circle cx="50" cy="14.5" r="5" fill="#1B2350"/>${AV_STAR(14, 20, 2.6, "#FFF1B8")}${AV_STAR(20, 10, 1.6, "#FFFFFF")}${AV_STAR(54, 38, 2, "#FFFFFF")}${AV_STAR(9, 40, 1.6, "#FFF1B8")}<circle cx="44" cy="54" r="1" fill="#FFFFFF"/><circle cx="18" cy="52" r="1.2" fill="#FFFFFF"/><circle cx="30" cy="7" r="1" fill="#FFFFFF"/>`,
  };
  const AV = Object.fromEntries(DRAWN.map(a => [a.id, a]));
  const isEmojiAv = v => typeof v === "string" && v.length > 0 && v.length <= 8 && !/[A-Za-z0-9<>&"'\s]/.test(v);
  /* מזהה תקין או אימוג'י, אחרת null — כך מזהה לא מוכר (גרסה חדשה יותר
     אצל החבר) או מחרוזת זדונית לא נכנסים לדף */
  const safeAv = v => (typeof v === "string" && (AV[v] || isEmojiAv(v))) ? v : null;
  /* אייקוני קו (Lucide, ISC) — הסמלים עצמם בספרייט שבסוף index.html */
  const ic = (n, c) => `<svg class="li${c ? " " + c : ""}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const starsHtml = n => ic("star", "f").repeat(n) + ic("star").repeat(3 - n);

  function avatarHtml(v, fallback = "🙂", bg) {
    const a = AV[v];
    if (a) return `<svg class="av-svg" viewBox="0 0 64 64" role="img" aria-label="${a.name}">${AV_BGS[bg] || `<circle cx="32" cy="32" r="32" fill="${a.bg}"/>`}${a.art}</svg>`;
    return isEmojiAv(v) ? v : fallback;
  }
  const setAv = (el, v, fb, bg) => { if (el) { el.innerHTML = avatarHtml(v, fb, bg); el.classList.toggle("drawn", !!AV[v]); } };

  /* ---------- סטטיסטיקה מצטברת (לכל שחקן בנפרד) ---------- */
  const Stats = {
    /* d מצביע תמיד על הסטטיסטיקה של הפרופיל הפעיל */
    get d() { return Profiles.active().stats; },

    blank() {
      return {
        games: 0, wins: 0, losses: 0,
        winKind: { 1: 0, 2: 0, 3: 0 },      // רגיל / מארס / מארס טורקי
        lossKind: { 1: 0, 2: 0, 3: 0 },
        byLevel: { easy: { g: 0, w: 0 }, medium: { g: 0, w: 0 }, hard: { g: 0, w: 0 }, champion: { g: 0, w: 0 } },
        turns: 0, rated: 0, forced: 0, scoreSum: 0,
        eqLost: 0, decisions: 0,      // לחישוב PR מצטבר
        kinds: {},                    // טעויות לפי תחום, מצטבר
        dist: {},
        bestGame: null, worstGame: null,
        hitsMade: 0, hitsTaken: 0,
        doubles: 0, borneOff: 0, barEntries: 0,
        streak: 0, bestStreak: 0,
        playMs: 0, draws: 0,
        pointsWon: 0, pointsLost: 0,   // ניקוד: רגיל 1, מארס 2, מארס טורקי 3
        vs: {},          // שם יריב -> { w, l, d }
      };
    },

    save() { Profiles.save(); },
    add(key, n = 1) { this.d[key] = (this.d[key] || 0) + n; },
    reset() {
      Object.assign(Profiles.active().stats, this.blank());
      Profiles.save();
    },

    /* נגזרות — מקבלות סטטיסטיקה כדי שאפשר יהיה לחשב גם לפרופיל אחר */
    winRate(s) { s = s || this.d; return s.games ? Math.round(s.wins / s.games * 100) : 0; },
    avgScore(s) { s = s || this.d; return s.rated ? Math.round(s.scoreSum / s.rated) : null; },
    avgTurns(s) { s = s || this.d; return s.games ? Math.round(s.turns / s.games) : 0; },
    /* PR מצטבר — סך השווי שאבד לחלק למספר ההחלטות, כפול 500 */
    pr(s) {
      s = s || this.d;
      if (!s.decisions || s.decisions < 20) return null;
      return Math.round((s.eqLost / s.decisions) * 500 * 10) / 10;
    },
  };

  /* ---------- אנליטיקס ----------
     כל אירוע נשמר במכשיר, ובנוסף נשלח לשרת: מזהה אקראי
     של המכשיר, שם האירוע, נתונים טכניים קצרים, הגרסה ומקור ההגעה
     (?src= או ?utm_source= בכניסה הראשונה, וקישור של חבר). מגרסה 1.0.124
     המכשיר מקושר בשרת גם לשחקן (Social.link), וכך הדשבורד של המפעיל רואה
     לפי שם כמה נכנסו, כמה סיימו משחק, כמה הזמינו חבר וכמה חזרו */
  const Remote = {
    AID: "shesh-besh-aid", SRC: "shesh-besh-src",
    q: [], timer: null, aid: null, src: null, errs: 0, lastErrs: [],
    on: !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || !!window.__bgTrackDev,
    init() {
      try {
        this.aid = localStorage.getItem(this.AID);
        if (!/^[a-z0-9]{8,32}$/.test(this.aid || "")) {
          const a = new Uint8Array(10); crypto.getRandomValues(a);
          this.aid = [...a].map(b => (b % 36).toString(36)).join("");
          localStorage.setItem(this.AID, this.aid);
        }
        const qs = new URLSearchParams(location.search);
        this.viaLink = /[?&](join|invite|f)=/.test(location.search) ? 1 : 0;
        const fromUrl = (qs.get("src") || qs.get("utm_source") || (this.viaLink ? "friend" : ""))
          .toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
        this.src = localStorage.getItem(this.SRC);
        if (!this.src) {
          this.src = fromUrl || (document.referrer && !document.referrer.includes(location.host)
            ? "ref:" + (new URL(document.referrer).hostname || "").replace(/^www\./, "").slice(0, 30) : "direct");
          localStorage.setItem(this.SRC, this.src);
        }
        this.visitSrc = fromUrl || null;
      } catch (_) { this.on = false; }
    },
    push(n, d) {
      if (!this.on || !this.aid) return;
      this.q.push({ n, t: Date.now(), d: d || undefined });
      if (this.q.length >= 40) this.flush();
      else if (!this.timer) this.timer = setTimeout(() => this.flush(), 30000);
    },
    flush(beacon) {
      clearTimeout(this.timer); this.timer = null;
      if (!this.q.length || typeof NET_CONFIG === "undefined" || !NET_CONFIG.url) return;
      const events = this.q.splice(0, 50);
      const body = JSON.stringify({ p_aid: this.aid, p_src: this.src, p_v: APP_VERSION, p_events: events });
      try {
        fetch(`${NET_CONFIG.url}/rest/v1/rpc/bg_track`, {
          method: "POST", keepalive: !!beacon && body.length < 60000,
          headers: { apikey: NET_CONFIG.key, "Content-Type": "application/json" }, body,
        }).catch(() => {});
      } catch (_) {}
    },
    /* שגיאה בקוד: הודעה קצרה ומיקום בקובץ, עד 5 בכל פתיחה, בלי כפילויות */
    error(msg, file, line) {
      const m = String(msg || "").replace(/https?:\/\/\S+/g, "").slice(0, 160);
      const at = String(file || "").split("/").pop().split("?")[0].slice(0, 40) + (line ? ":" + line : "");
      const key = m + at;
      if (this.lastErrs.some(e => e.key === key)) return;
      this.lastErrs.push({ key, m, at, t: Date.now() });
      if (this.lastErrs.length > 5) this.lastErrs.shift();
      if (this.errs++ >= 5) return;
      this.push("js_error", { m, at, scr: document.body && document.body.dataset.screen || "" });
    },
  };
  Remote.init();
  window.addEventListener("error", e => Remote.error(e.message, e.filename, e.lineno));
  window.addEventListener("unhandledrejection", e => {
    const r = e.reason;
    if (r && /bg_|Failed to fetch|NetworkError|Load failed|aborted/i.test(String(r.message || r))) return;   // רשת ושגיאות שרת צפויות
    Remote.error("promise: " + ((r && r.message) || r), r && r.stack && (r.stack.match(/\/([\w.-]+\.js):(\d+)/) || [])[1], r && r.stack && (r.stack.match(/\.js:(\d+)/) || [])[1]);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) Remote.flush(true); });
  window.addEventListener("pagehide", () => Remote.flush(true));

  const Analytics = {
    KEY: "shesh-besh-analytics-v1",
    d: null,
    init() {
      try { this.d = JSON.parse(localStorage.getItem(this.KEY)) || this.fresh(); }
      catch (_) { this.d = this.fresh(); }
    },
    fresh() {
      return { firstSeen: Date.now(), lastSeen: Date.now(), sessions: 0, events: [], features: {} };
    },
    track(name, data) {
      if (!this.d) this.init();
      this.d.lastSeen = Date.now();
      this.d.events.push({ t: Date.now(), n: name, d: data || null });
      if (this.d.events.length > 500) this.d.events = this.d.events.slice(-500);
      this.d.features[name] = (this.d.features[name] || 0) + 1;
      this.save();
      Remote.push(name, data);
    },
    save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.d)); } catch (_) {} },
    session() {
      if (!this.d) this.init();
      this.d.sessions++;
      this.d.lastSeen = Date.now();
      this.save();
      const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
      Remote.push("app_open", { n: this.d.sessions, inst: standalone ? 1 : 0, w: innerWidth,
        os: /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "other",
        via: Remote.visitSrc || undefined, link: Remote.viaLink || undefined });
      Remote.flush();
    },
  };
  Analytics.session();
  /* זמן טעינה — פעם אחת בכל פתיחה */
  addEventListener("load", () => setTimeout(() => {
    try {
      const n = performance.getEntriesByType("navigation")[0];
      if (n) Remote.push("perf", { load: Math.round(n.loadEventEnd), dom: Math.round(n.domContentLoadedEventEnd),
        ttfb: Math.round(n.responseStart), sw: navigator.serviceWorker && navigator.serviceWorker.controller ? 1 : 0 });
    } catch (_) {}
  }, 0), { once: true });

  /* ---------- פרופילים ----------
     כל שחקן על המכשיר מקבל שם, סמל וסטטיסטיקה משלו. השם גם נשלח
     ליריב במשחק מקוון כדי שכל צד יראה מול מי הוא משחק. */
  const Profiles = {
    KEY: "shesh-besh-profiles-v1",
    OLD_STATS: "shesh-besh-stats-v1",
    d: null,

    make(name, avatar) {
      return {
        id: Math.random().toString(36).slice(2, 9),
        name: name || "שחקן",
        avatar: avatar || DRAWN[0].id,
        stats: Stats.blank(),
      };
    },

    load() {
      try {
        const raw = localStorage.getItem(this.KEY);
        if (raw) this.d = JSON.parse(raw);
      } catch (_) { /* אחסון חסום — ממשיכים בזיכרון בלבד */ }

      if (!this.d || !Array.isArray(this.d.list) || !this.d.list.length) {
        const first = this.make("שחקן", DRAWN[0].id);
        /* העברת הסטטיסטיקה מהגרסה שהייתה בלי פרופילים */
        try {
          const old = localStorage.getItem(this.OLD_STATS);
          if (old) Object.assign(first.stats, JSON.parse(old));
        } catch (_) {}
        /* הסימון נשמר עד שהשחקן בוחר שם — כך גם טעינה מחדש של הדף
           (למשל כשה-SW נכנס לפעולה בביקור הראשון) מחזירה למסך הפתיחה */
        /* כל כניסה ראשונה עוברת במסך השם */
        this.d = { active: first.id, list: [first], pendingWelcome: true };
        this.save();
      }
      /* מי שנכנס בגרסאות 1.0.102–1.0.114 שיחק בלי לבחור שם (או נשאר
         "שחקן"): גם הוא יבחר שם בפתיחה הבאה */
      const act = this.d.list.find(p => p.id === this.d.active) || this.d.list[0];
      if (act.needsName || act.name === "שחקן") this.d.pendingWelcome = true;
      if (this.d.pendingWelcome) this.isNew = true;
      /* השלמת שדות חסרים אחרי שדרוג גרסה */
      for (const p of this.d.list) p.stats = Object.assign(Stats.blank(), p.stats || {});
      if (!this.d.list.some(p => p.id === this.d.active)) this.d.active = this.d.list[0].id;
      return this.d;
    },

    save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.d)); } catch (_) {} },
    active() { return this.d.list.find(p => p.id === this.d.active) || this.d.list[0]; },
    setActive(id) { if (this.d.list.some(p => p.id === id)) { this.d.active = id; this.save(); } },
    add(name) { const free = DRAWN.filter(a => Rank.rewardDiv("avatar", a.id) < 0); const p = this.make(name, free[this.d.list.length % free.length].id); this.d.list.push(p); this.d.active = p.id; this.save(); return p; },
    remove(id) {
      if (this.d.list.length <= 1) return;
      this.d.list = this.d.list.filter(p => p.id !== id);
      if (!this.d.list.some(p => p.id === this.d.active)) this.d.active = this.d.list[0].id;
      this.save();
    },
    rename(id, name) { const p = this.d.list.find(x => x.id === id); if (p && name) { p.name = name.slice(0, 14); delete p.needsName; this.save(); } },
    setAvatar(id, av) {
      const p = this.d.list.find(x => x.id === id);
      if (!p || !safeAv(av)) return;
      p.avatar = av;
      this.save();
    },
  };
  Profiles.load();

  /* ---------- גאומטריה (אחוזים מתוך רוחב/גובה הלוח) ---------- */
  const GEO = {
    pad: 2.4,          // שוליים אופקיים של משטח המשחק
    padY: 2.6,
    pointW: 7.216,     // (100 - 2*2.4 - 8.6) / 12
    barW: 8.6,
    checkerD: 6.6,     // קוטר חייל באחוזי רוחב
    rowH: 41,          // גובה רביע באחוזי גובה
    AR: 1.6,           // רוחב/גובה בפועל — מתעדכן ב-ResizeObserver
  };
  GEO.leftQuadX = GEO.pad;
  GEO.barX = GEO.pad + 6 * GEO.pointW;
  GEO.rightQuadX = GEO.barX + GEO.barW;
  GEO.rightEdge = GEO.rightQuadX + 6 * GEO.pointW;

  /* גובה חייל, באחוזי גובה הלוח (כדי שיישאר עיגול מושלם) */
  const dh = () => GEO.checkerD * GEO.AR;

  /* ---------- נקודת המבט של הצופה ----------
     המצב עצמו תמיד קנוני (לבן נע 23→0), אבל מי שמשחק בשחור צריך לראות את
     הבית שלו למטה-מימין בדיוק כמו היריב. לכן כל הרינדור עובר דרך אינדקס
     "תצוגה", והקלט מתורגם בחזרה לאינדקס המודל. מול המחשב אין היפוך בכלל. */
  const flipped = () => Game.me === BLACK;
  const toView = i => (flipped() ? 23 - i : i);
  const toModel = v => (flipped() ? 23 - v : v);
  const isMine = color => color === Game.me;

  function pointX(vIdx) {
    let col, baseX;
    if (vIdx >= 12 && vIdx <= 17) { col = vIdx - 12; baseX = GEO.leftQuadX; }
    else if (vIdx >= 18) { col = vIdx - 18; baseX = GEO.rightQuadX; }
    else if (vIdx >= 6) { col = 11 - vIdx; baseX = GEO.leftQuadX; }
    else { col = 5 - vIdx; baseX = GEO.rightQuadX; }
    return baseX + col * GEO.pointW;
  }
  const isTopView = vIdx => vIdx >= 12;

  /* מיקום חייל מספר k מתוך n בנקודה (idx במונחי המודל) */
  function slotPos(idx, k, n) {
    const v = toView(idx);
    const D = dh();
    const left = pointX(v) + GEO.pointW / 2 - GEO.checkerD / 2;
    const maxSpan = GEO.rowH - D;
    const spacing = n <= 1 ? D : Math.min(D, maxSpan / (n - 1));
    const top = isTopView(v)
      ? GEO.padY + k * spacing
      : (100 - GEO.padY) - D - k * spacing;
    return { left, top };
  }

  function barSlotPos(color, k) {
    const D = dh();
    const left = GEO.barX + GEO.barW / 2 - GEO.checkerD / 2;
    const step = D * 0.62;
    return { left, top: isMine(color) ? 52 + k * step : 48 - D - k * step };
  }

  /* חיילים שהורדו מתכווצים לכיוון הרצועה של בעליהם (מעל/מתחת ללוח) */
  function offPos(color) {
    return {
      left: GEO.rightEdge - GEO.checkerD,
      top: isMine(color) ? 100 - GEO.padY - dh() : GEO.padY,
    };
  }

  /* ---------- צליל ורטט ----------
     החומרים בשש-בש הם עץ, עצם ולבד, ולכן כל הצלילים כאן נבנים מאותו
     אבן בניין: פרץ רעש קצר שעובר דרך מסנן פס — "קלאק" — עם גוף מצלצל
     נמוך שנותן לו חומר. ריבוי קלאקים בזמנים אקראיים נשמע כמו קוביות
     אמיתיות מתגלגלות, ושליחה קלה להדהוד מונעת את הצליל היבש. */
  const Sfx = {
    on: true, ctx: null, master: null, verb: null, noiseBuf: null,

    boot() {
      if (!this.on) return null;
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          const c = this.ctx = new AC();

          this.master = c.createGain();
          this.master.gain.value = 0.85;
          this.master.connect(c.destination);

          /* חדר קטן מסונתז — נותן לקליקים מקום במקום צליל שטוח */
          this.verb = c.createConvolver();
          this.verb.buffer = this.makeImpulse(0.26, 3.2);
          const wet = c.createGain();
          wet.gain.value = 0.18;
          this.verb.connect(wet).connect(this.master);

          this.noiseBuf = this.makeNoise(0.4);
        }
        if (this.ctx.state === "suspended") this.ctx.resume();
        return this.ctx;
      } catch (_) { return null; }
    },

    makeNoise(sec) {
      const c = this.ctx, n = Math.floor(c.sampleRate * sec);
      const b = c.createBuffer(1, n, c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      return b;
    },

    makeImpulse(sec, decay) {
      const c = this.ctx, n = Math.floor(c.sampleRate * sec);
      const b = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
      }
      return b;
    },

    /* פגיעה יחידה של חומר קשה */
    clack(t, o = {}) {
      const c = this.ctx;
      const gain = o.gain != null ? o.gain : 0.5;
      const dur = o.dur != null ? o.dur : 0.055;

      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = 0.8 + Math.random() * 0.5;

      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = o.freq || 2200;
      bp.Q.value = o.q || 5;

      const g = c.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(bp).connect(g);
      g.connect(this.master);
      g.connect(this.verb);
      src.start(t, Math.random() * 0.2);
      src.stop(t + dur + 0.02);

      /* גוף נמוך שנותן תחושת מסה */
      if (o.body) {
        const osc = c.createOscillator(), og = c.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(o.body, t);
        osc.frequency.exponentialRampToValueAtTime(o.body * 0.55, t + dur * 1.2);
        og.gain.setValueAtTime(gain * 0.45, t);
        og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.5);
        osc.connect(og);
        og.connect(this.master);
        og.connect(this.verb);
        osc.start(t); osc.stop(t + dur * 1.7);
      }
    },

    tone(t, freq, dur, gain, type) {
      const c = this.ctx;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      g.connect(this.verb);
      o.start(t); o.stop(t + dur + 0.02);
    },

    /* גלגול: פגיעות שהולכות ומתקרבות זו לזו ונחלשות, כמו קוביות שנעצרות */
    roll() {
      const c = this.boot(); if (!c) return;
      const t0 = c.currentTime + 0.01;
      const n = 6 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const t = t0 + Math.pow(k, 0.62) * 0.5 + Math.random() * 0.02;
        const amp = 0.55 * (1 - k * 0.72);
        this.clack(t, {
          gain: amp,
          freq: 1500 + Math.random() * 1800,
          q: 3 + Math.random() * 6,
          dur: 0.035 + 0.035 * (1 - k),
          body: 200 + Math.random() * 220,
        });
      }
      buzz([6, 30, 8, 40, 10]);
    },

    place() {
      const c = this.boot(); if (!c) return;
      this.clack(c.currentTime + 0.005, { gain: 0.5, freq: 2500, q: 6, dur: 0.05, body: 340 });
      buzz(9);
    },

    /* רעש שמסונן דרך פס נע — משמש ל"שריקה" של החייל שנשלח לבר */
    swoop(t, from, to, dur, gain) {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 7;
      bp.frequency.setValueAtTime(from, t);
      bp.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + dur * 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g);
      g.connect(this.master);
      g.connect(this.verb);
      src.start(t); src.stop(t + dur + 0.03);
    },

    /* בום נמוך עם צניחת גובה — המסה של הפגיעה */
    boom(t, from, to, dur, gain) {
      const c = this.ctx;
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.7);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },

    /* הכאה — האירוע הכי דרמטי במשחק, ולכן מורכב מארבע שכבות:
       פגיעה חדה, נקישה בהירה, בום נמוך, ושריקה יורדת של החייל שעף לבר. */
    hit() {
      const c = this.boot(); if (!c) return;
      const t = c.currentTime + 0.005;
      this.clack(t, { gain: 0.9, freq: 680, q: 2, dur: 0.16, body: 105 });
      this.clack(t + 0.014, { gain: 0.5, freq: 3100, q: 9, dur: 0.05 });
      this.boom(t, 190, 55, 0.34, 0.4);
      this.swoop(t + 0.05, 2800, 320, 0.3, 0.22);
      this.tone(t + 0.055, 174.6, 0.36, 0.05, "triangle");
      buzz([18, 40, 30, 55, 22]);
    },

    off() {
      const c = this.boot(); if (!c) return;
      const t = c.currentTime + 0.005;
      this.clack(t, { gain: 0.45, freq: 2700, q: 7, dur: 0.05, body: 430 });
      this.tone(t + 0.03, 1175, 0.16, 0.045, "sine");
      this.tone(t + 0.09, 1568, 0.2, 0.035, "sine");
    },

    win() {
      const c = this.boot(); if (!c) return;
      const t = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone(t + i * 0.1, f, 0.34, 0.07, "triangle");
        this.tone(t + i * 0.1, f * 2, 0.22, 0.022, "sine");
      });
    },

    /* מארס: אותה פתיחה, ואחריה עוד עלייה — כמו תרועה */
    bigWin() {
      this.win();
      const c = this.boot(); if (!c) return;
      const t = c.currentTime + 0.46;
      [783.99, 1046.5, 1318.5, 1568].forEach((f, i) => {
        this.tone(t + i * 0.08, f, 0.3, 0.06, "triangle");
        this.tone(t + i * 0.08, f * 1.5, 0.2, 0.018, "sine");
      });
    },

    lose() {
      const c = this.boot(); if (!c) return;
      const t = c.currentTime;
      [392, 329.63, 261.63].forEach((f, i) =>
        this.tone(t + i * 0.13, f, 0.4, 0.06, "triangle"));
    },

    /* טיק שקט לשניות האחרונות של הטיימר */
    tick(urgent) {
      const c = this.boot(); if (!c) return;
      this.clack(c.currentTime, { gain: urgent ? 0.3 : 0.16, freq: urgent ? 3200 : 2600, q: 12, dur: 0.03 });
    },
  };

  function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} }

  /* ---------- מצב ---------- */
  const Game = {
    state: null,
    /* playerRoll → rolling → playerMove → committing → ai → playerRoll
       auto = תור כפוי שמשוחק לבד, blocked = אין מהלך אפשרי. בשניהם הקלט חסום. */
    phase: "idle",
    level: "medium",
    hints: true,
    autoRoll: true,
    showWinBar: true,
    winShown: null,     // האחוז שמוצג כרגע, לשמירה על יציבות
    cubeWindow: false,  // האם אנחנו בחלון ההמתנה שמאפשר להכפיל
    startedAt: 0,
    rollTimer: null,
    turnSecs: 0,       // טיימר מול המחשב; 0 = בלי טיימר (מול חבר תמיד ONLINE_SECS)
    timer: null,       // { until, who, raf, lastTick }
    mode: "cpu",       // cpu | online
    variant: "regular",// regular | turkish
    naturalDouble: false, // דאבל טבעי → תור נוסף (טורקי)
    turkishAction: null,  // swap | choose | relocate — תור שלא מדורג
    relocLeft: 0,      // כמה חיילים נותר להעביר בחוק 5-6
    me: WHITE,         // הצבע שהשחקן המקומי מזיז
    oppName: "מחשב",
    silentCoach: false,// מדרג ברקע בלי להציג כרטיס תוך כדי משחק
    net: null,         // { tr, role, room, ready, alive, hbTimer, watchTimer }
    dice: [], diceWho: null, diceUsed: [],
    turnStart: null, turnsResult: null,
    prefix: [], chunks: [],
    view: null,        // המצב המוצג (כולל מהלכים חלקיים בתור הנוכחי)
    options: [], sources: new Set(),
    selected: null,
    ratings: [], cubeDecisions: [], turnNumber: 0,
    aiScores: [],      // ציוני המאמן של מהלכי המחשב במשחק — לכיול הרמה
    log: [],           // כל תור: { color, dice, moves, before, after, rating }
    replay: null,      // { i } כשצופים בהקלטה
    coach: null,       // { r, tok, which } בזמן שידור חוזר של המאמן
    lastCoach: null,   // הדירוג האחרון שניתן להקיש עליו להסבר
    gen: 0,            // מבטל טיימרים ישנים אחרי "משחק חדש"
    toastTimer: null,
    cube: 1,           // ערך קוביית ההכפלה הנוכחי
    cubeOwner: 0,      // 0=מרכז (שניהם יכולים), WHITE/BLACK=בעלים
    cubeOffered: false, // האם מוצגת הצעת הכפלה כרגע
  };

  const boardEl = $("#board");
  const statusEl = $("#status-text");
  const rollBtn = $("#roll-btn");
  const undoBtn = $("#undo-btn");
  const confirmBtn = $("#confirm-btn");
  const ratingEl = $("#rating");
  const cubeBtn = $("#dbl-cube-btn");
  const cubeOfferEl = $("#cube-offer");

  let pieceLayer, diceLayer, pointEls = [], pnumEls = [], borneEls = {}, stripEls = {};
  /* מאגר חיילים קבוע: 15 לכל צבע. lastLoc = המיקום הלוגי בפריים הקודם. */
  const pool = { [WHITE]: [], [BLACK]: [] };
  let topPiece = new Map();   // loc -> האלמנט העליון בערימה

  /* ---------- בניית הלוח ---------- */
  function buildBoard() {
    boardEl.innerHTML = "";

    const field = document.createElement("div");
    field.className = "field";
    boardEl.appendChild(field);

    for (let idx = 0; idx < 24; idx++) {
      const p = document.createElement("div");
      p.style.width = GEO.pointW + "%";
      boardEl.appendChild(p);
      pointEls[idx] = p;

      const num = document.createElement("div");
      num.style.width = GEO.pointW + "%";
      boardEl.appendChild(num);
      pnumEls[idx] = num;
    }
    layoutPoints();

    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.left = GEO.barX + "%";
    bar.style.width = GEO.barW + "%";
    boardEl.appendChild(bar);

    /* שכבת "סימן מים" — התמונה של הערכה, מתחת לחיילים, לא מפריעה למשחק.
       בערכת "שחף" מוצבות שתי ציפורי אלבטרוס (צד ימין ושמאל) עם כנפיים
       שמנפנפות כשמתבצעת אכילה. */
    const art = document.createElement("div");
    art.className = "board-art";
    art.innerHTML = albatrossSvg("l") + albatrossSvg("r");
    boardEl.appendChild(art);

    diceLayer = document.createElement("div");
    boardEl.appendChild(diceLayer);

    pieceLayer = document.createElement("div");
    boardEl.appendChild(pieceLayer);

    for (const color of [WHITE, BLACK]) {
      pool[color] = [];
      for (let i = 0; i < 15; i++) {
        const el = document.createElement("div");
        el.className = "checker " + (color === WHITE ? "w" : "b");
        el.style.width = GEO.checkerD + "%";
        el.style.height = dh() + "%";
        const cnt = document.createElement("span");
        cnt.className = "cnt";
        el.appendChild(cnt);
        pieceLayer.appendChild(el);
        pool[color].push({ el, cnt, loc: null });
      }
    }

    borneEls.mine = buildBorne($("#borne-white"));
    borneEls.theirs = buildBorne($("#borne-black"));
    stripEls.mine = $("#strip-me");
    stripEls.theirs = $("#strip-ai");

    /* מגש ההורדה יושב מחוץ ללוח, ולכן צריך מאזין משלו כדי שאפשר יהיה
       להוריד חייל בלחיצה ולא רק בגרירה. */
    borneEls.mine.host.addEventListener("pointerdown", e => {
      if ((Game.phase !== "playerMove" && Game.phase !== "relocate") || !Game.selected || Game.stepping) return;
      const chain = Game.selected.chains.find(c => c.dest === "off");
      if (!chain) return;
      e.preventDefault();
      applyChain(chain);
    });
  }

  /* ממקם את המשולשים ואת המספרים לפי נקודת המבט הנוכחית. נקרא מחדש
     כשמתחילים משחק בצד השני של הלוח. */
  function layoutPoints() {
    for (let idx = 0; idx < 24; idx++) {
      const v = toView(idx);
      const side = isTopView(v) ? "top" : "bottom";
      pointEls[idx].className = `point ${side} c${v % 2}`;
      pointEls[idx].style.left = pointX(v) + "%";
      pnumEls[idx].className = `pnum ${side}`;
      pnumEls[idx].style.left = pointX(v) + "%";
      pnumEls[idx].textContent = v + 1;      // מספור מנקודת מבט הצופה
    }
  }

  /* הרצועה והמגש של צבע מסוים: שלי תמיד למטה, של היריב למעלה */
  const stripOf = color => (isMine(color) ? stripEls.mine : stripEls.theirs);
  const borneOf = color => (isMine(color) ? borneEls.mine : borneEls.theirs);

  function buildBorne(host) {
    host.innerHTML = "";
    const pips = [];
    for (let i = 0; i < 15; i++) {
      const b = document.createElement("i");
      host.appendChild(b);
      pips.push(b);
    }
    return { host, pips };
  }

  /* הלוח מתאים את יחס הצלעות שלו לשטח הפנוי בפועל, ולכן הוא ממלא את המסך
     בכל מכשיר ובכל אוריינטציה במקום להסתמך על נקודות שבירה קבועות. */
  let lastFit = { w: 0, h: 0 };
  function fitBoard() {
    /* בזמן שהמשתמש מז׳ם (pinch) אין לשנות את גודל הלוח — זה מה שגרם לקפיצה */
    const vv = window.visualViewport;
    if (vv && vv.scale > 1.01) return;
    const a = $("#board-area").getBoundingClientRect();
    const w = a.width - 20, h = a.height - 8;   // מקביל ל-padding ב-CSS
    if (w <= 0 || h <= 0) return;
    /* מדלגים על שינויים זעירים (למשל הופעת/היעלמות שורת הכתובת) שלא מצדיקים
       חישוב מחדש — כך הלוח לא "קופץ" על כל תזוזה קטנה של אזור התצוגה */
    if (Math.abs(w - lastFit.w) < 1.5 && Math.abs(h - lastFit.h) < 1.5) return;
    lastFit = { w, h };

    /* יחס הצלעות עוקב אחרי השטח הפנוי, אך מוגבל לטווח שנראה כמו לוח אמיתי.
       כשההגבלה נכנסת לתוקף הלוח מוקטן כדי שימשיך להיכנס — בלי לדחוף
       את רצועות השחקנים אל מחוץ למסך. */
    /* התקרה 1.45 שומרת על פרופורציה של לוח אמיתי: מעליה ערימה של חמישה
       חיילים כבר לא נכנסת לאורך הנקודה והחיילים נערמים זה על זה. */
    const ar = Math.max(0.52, Math.min(1.45, w / h));
    let bw = w, bh = w / ar;
    if (bh > h) { bh = h; bw = h * ar; }
    boardEl.style.width = bw + "px";
    boardEl.style.height = bh + "px";

    const real = bw / bh;
    if (Math.abs(real - GEO.AR) < 0.004) return;

    GEO.AR = real;
    const hh = dh() + "%";
    for (const color of [WHITE, BLACK]) {
      for (const p of pool[color]) p.el.style.height = hh;
    }
    render();
  }

  /* ---------- רינדור ---------- */

  /* מיקומי היעד של כל 15 החיילים של צבע, לפי המצב */
  function targetSlots(s, color) {
    const slots = [];
    for (let i = 0; i < 24; i++) {
      const v = s.points[i];
      if (v === 0 || (v > 0 ? WHITE : BLACK) !== color) continue;
      const n = Math.abs(v);
      for (let k = 0; k < n; k++) slots.push({ loc: i, k, n });
    }
    const nb = s.bar[color];
    for (let k = 0; k < nb; k++) slots.push({ loc: "bar", k, n: nb });
    const no = s.off[color];
    for (let k = 0; k < no; k++) slots.push({ loc: "off", k, n: no });
    return slots;
  }

  /* משייך אלמנטים לחריצים תוך שימור מיקום קודם, כדי שרק החייל שזז יזוז */
  function assign(color, slots) {
    const byLoc = new Map();
    for (const sl of slots) {
      const key = String(sl.loc);
      if (!byLoc.has(key)) byLoc.set(key, []);
      byLoc.get(key).push(sl);
    }
    for (const arr of byLoc.values()) arr.sort((a, b) => a.k - b.k);

    const pieces = pool[color];
    const out = new Map();     // piece -> slot
    const free = [];

    for (const p of pieces) {
      const arr = p.loc !== null ? byLoc.get(String(p.loc)) : null;
      if (arr && arr.length) out.set(p, arr.shift());
      else free.push(p);
    }
    const leftovers = [];
    for (const arr of byLoc.values()) leftovers.push(...arr);
    leftovers.forEach((sl, i) => { if (free[i]) out.set(free[i], sl); });
    return out;
  }

  function render() {
    const s = Game.view || Game.state;
    if (!s || !pieceLayer) return;

    topPiece = new Map();

    for (const color of [WHITE, BLACK]) {
      const slots = targetSlots(s, color);
      const map = assign(color, slots);

      for (const p of pool[color]) {
        const sl = map.get(p);
        if (!sl) { p.el.classList.add("gone"); continue; }
        p.loc = sl.loc;

        let pos;
        if (sl.loc === "off") pos = offPos(color);
        else if (sl.loc === "bar") pos = barSlotPos(color, sl.k);
        else pos = slotPos(sl.loc, sl.k, sl.n);

        /* חייל שעובר מקום (לא תיקון גודל של הלוח) — קופץ בדרך */
        const moved = p.lastLoc !== undefined && p.lastLoc !== sl.loc && sl.loc !== "off" &&
          !p.el.classList.contains("dragging") && !p.el.classList.contains("flying");
        p.lastLoc = sl.loc;
        if (moved && !boardEl.classList.contains("dealing-board") &&
            !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
          p.el.classList.remove("hop"); void p.el.offsetWidth; p.el.classList.add("hop");
        }
        p.el.style.left = pos.left + "%";
        p.el.style.top = pos.top + "%";
        p.el.classList.toggle("gone", sl.loc === "off");
        p.el.style.zIndex = 5 + sl.k;

        const isTopOfStack = sl.k === sl.n - 1;
        const showCount = isTopOfStack && sl.n > 5 && sl.loc !== "off";
        p.cnt.textContent = showCount ? sl.n : "";

        /* רק החייל העליון בערימה נחשב "ניתן להזזה" */
        const movable = (Game.phase === "playerMove" || Game.phase === "relocate") && !Game.stepping && isMine(color) &&
          isTopOfStack && Game.sources.has(sl.loc);
        p.el.classList.toggle("movable", !!(movable && Game.hints));
        p.el.classList.remove("selected");
        if (isTopOfStack) topPiece.set(String(sl.loc), p);
      }
    }

    renderDice();
    renderSelection();
    renderHud(s);
  }

  /* אנימציית פתיחה: מציירים את הלוח ואז "מגישים" את החיילים למקומם
     בזה אחר זה, בגל משמאל לימין, כדי שתחילת המשחק תרגיש חיה. */
  let dealTimer = null;
  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function dealOpening() {
    render();                                   // מיקום סופי של כל החיילים
    clearTimeout(dealTimer);
    boardEl.classList.remove("dealing-board");
    const pieces = [...pool[WHITE], ...pool[BLACK]].filter(p => !p.el.classList.contains("gone"));
    for (const p of pieces) { p.el.classList.remove("deal"); p.el.style.animationDelay = ""; }
    if (prefersReducedMotion() || !pieces.length) return 0;

    boardEl.classList.add("dealing-board");     // מקפיא מעברי left/top בזמן ההגשה
    pieces.sort((a, b) => (parseFloat(a.el.style.left) || 0) - (parseFloat(b.el.style.left) || 0));
    const step = 15;
    pieces.forEach((p, i) => {
      p.el.style.animationDelay = (i * step) + "ms";
      p.el.classList.add("deal");
    });
    const total = pieces.length * step + 520;
    dealTimer = setTimeout(() => {
      boardEl.classList.remove("dealing-board");
      for (const p of pieces) { p.el.classList.remove("deal"); p.el.style.animationDelay = ""; }
    }, total);
    return total;
  }

  function renderHud(s) {
    for (const color of [WHITE, BLACK]) {
      const n = s.off[color];
      const bo = borneOf(color);
      bo.pips.forEach((b, i) => b.classList.toggle("on", i < n));
      /* מונה ליד המגש, כדי שיהיה ברור שזה מגש החיילים שהורדו ולא פס ריק */
      bo.host.dataset.n = n;
      bo.host.setAttribute("aria-label", `הורדו ${n} מתוך 15 חיילים`);
    }
    $("#pip-white").textContent = pipCount(s, Game.me);
    $("#pip-black").textContent = pipCount(s, -Game.me);

    const myTurn = ["playerMove", "playerRoll", "rolling", "auto", "blocked", "confirm", "cubeWait", "cubeOffer"].includes(Game.phase);
    stripEls.mine.classList.toggle("active", myTurn);
    stripEls.theirs.classList.toggle("active", Game.phase === "ai" || Game.phase === "remote");
  }

  /* ---------- פס הסיכוי ----------
     מתעדכן פעם בסיבוב בלבד, בתחילת התור שלי ובסופו, ולא תוך כדי
     הזזת חיילים. המספר מעוגל ל-5% כי דיוק המודל נמדד ב-±5%, ומשתנה
     רק כשהערך האמיתי זז ביותר מ-4 נקודות — אחרת ערך שמתנדנד סביב
     67.5% היה מקפיץ את התצוגה בין 65 ל-70 בכל תור. */
  function updateWinBar() {
    const bar = $("#win-bar");
    if (!bar) return;
    const show = Game.showWinBar && Game.variant === "regular" && Game.state &&
      !["idle", "over"].includes(Game.phase);
    bar.hidden = !show;
    if (!show) { Game.winShown = null; return; }

    const myTurn = ["playerMove", "playerRoll", "rolling", "auto", "blocked", "confirm"].includes(Game.phase);
    const raw = winProbabilityLook(Game.state, Game.me, myTurn) * 100;
    let shown = Math.round(raw / 5) * 5;
    if (Game.winShown != null && Math.abs(raw - Game.winShown) < 4) shown = Game.winShown;
    Game.winShown = shown;

    const clamped = Math.max(5, Math.min(95, shown));
    $("#win-fill").style.width = clamped + "%";
    const pctEl = $("#win-pct");
    pctEl.textContent = shown + "% לנצח";
    pctEl.style.left = `calc(${clamped}% + 10px)`;
    bar.setAttribute("aria-label", `הסיכוי שלך לנצח כ-${shown} אחוז`);
  }

  /* ---------- סיכויי מרס בסוף המשחק ----------
     רק מול חבר ורק בשש-בש רגיל. נכנס כשהסיכוי למרס עובר 30% והמוביל
     כבר כולו בבית או מוריד — כלומר בסוף המשחק — ומשם נשאר עד שהעניין
     מוכרע (נגמר, ניצל, או צנח מתחת ל-15%), כדי שלא יהבהב סביב הסף.
     מרס טורקי מצטרף מ-10%: מתחת לזה זה כמעט לא קורה (נמדד ב-8,000
     משחקים). roller — מי עומד להטיל עכשיו; 0 מסתיר ומאפס. */
  const GAM_ON = 0.30, GAM_OFF = 0.15, BG_ON = 0.10, BG_OFF = 0.05;
  function updateGammonStrip(roller) {
    const el = $("#gam-strip");
    if (!el) return;
    const live = roller && Game.variant === "regular" && Game.state &&
      Game.phase !== "idle" && Game.phase !== "over" && typeof GammonOdds !== "undefined";
    if (!live) { el.hidden = true; if (!roller) Game.gam = null; return; }
    const s = Game.state;
    const g = Game.gam || (Game.gam = { on: false, leader: 0, bg: false });
    const opp = escapeHtml(Game.oppName || "היריב");

    /* הצגה: מדליה עגולה שמתמלאת לפי האחוז, כותרת ושורת זריקות. מצב
       חדש (סיכוי נפתח / מארס ניצל) קופץ פעם אחת כמו הישג */
    const show = (state, p, main, outs) => {
      const fresh = el.hidden || el.dataset.state !== state;
      el.className = state;
      el.dataset.state = state;
      el.style.setProperty("--p", p);
      $("#gam-pct").textContent = state.startsWith("saved") ? "" : p + "%";
      $("#gam-main").innerHTML = main;
      $("#gam-outs").innerHTML = outs || "";
      el.hidden = false;
      if (fresh && state !== "saved-them" && Fx.ok()) {
        el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
      }
    };

    /* המפסיד הוריד חייל — המארס ניצל. מציגים את זה תור אחד ונעלמים */
    if (g.on && s.off[-g.leader] > 0) {
      g.on = false;
      const mine = g.leader !== Game.me;
      show(mine ? "saved" : "saved-them", 100,
        mine ? `<span class="gam-k">הצלת את המארס!</span>` : `<span class="gam-k">${opp} הציל את המארס</span>`,
        `<div class="gam-out">${mine ? "הורדת חייל — מכאן זה לכל היותר הפסד רגיל" : "הורד חייל — מכאן זה לכל היותר ניצחון רגיל"}</div>`);
      return;
    }

    let r = null;
    try { r = GammonOdds.odds(s, roller); } catch (_) {}
    if (!r) { el.hidden = true; return; }
    if (!g.on) {
      if (r.pG >= GAM_ON && r.allHome) Object.assign(g, { on: true, leader: r.leader, bg: false });
    } else if (r.leader !== g.leader) {
      if (r.pG >= GAM_ON && r.allHome) Object.assign(g, { leader: r.leader, bg: false });
      else g.on = false;
    } else if (r.pG < GAM_OFF) g.on = false;
    if (!g.on) { el.hidden = true; return; }
    if (!g.bg && r.pBG >= BG_ON) g.bg = true;
    else if (g.bg && r.pBG < BG_OFF) g.bg = false;

    const pc = p => Math.min(99, Math.max(1, Math.round(p * 100)));
    const meLead = g.leader === Game.me;

    /* אאוטים: כמה מ-36 הזריקות של מי שעומד להטיל מכריעות כבר עכשיו */
    let o = null;
    try { o = GammonOdds.outs(s, roller, g.leader); } catch (_) {}
    const saver = roller !== g.leader;
    const who = roller === Game.me ? "יש לך" : `ל${opp.replace(/^ה(?=.{2})/, "")}`;   // "למחשב", לא "להמחשב"
    const line = (x, what) => {
      if (!x || x.n <= 0 || x.n >= 36) return "";
      const dice = x.rolls.length <= 6
        ? `<span class="gam-rolls" dir="ltr">${x.rolls.map(d => `<i>${d}</i>`).join("")}</span>` : "";
      return `<div class="gam-out">${who} <b dir="ltr">${x.n}/36</b> זריקות ${what}${dice}</div>`;
    };
    const outs = o
      ? (g.bg ? line(o.bg, saver ? "להציל את המארס הטורקי" : "לסגור מארס טורקי") : "") +
        // Every roll that closes a backgammon also closes the gammon — skip the duplicate line.
        (g.bg && !saver && o.bg.n === o.g.n ? "" : line(o.g, saver ? "להציל את המארס" : "לסגור מארס"))
      : "";
    show(meLead ? "lead" : "risk", pc(r.pG),
      `<span class="gam-k">${meLead ? "סיכוי למארס" : "סכנת מארס"}</span>` +
      (g.bg ? `<span class="gam-bg">מארס טורקי <b dir="ltr">${pc(r.pBG)}%</b></span>` : ""),
      outs);
  }

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  function makeDie(value, xPct, yPct, wPct, opts = {}) {
    const el = document.createElement("div");
    el.className = "die" + (opts.ai ? " ai" : "") + (opts.used ? " used" : "") + (opts.throw ? " throw" : "");
    el.style.left = xPct + "%";
    el.style.top = yPct + "%";
    el.style.width = wPct + "%";
    el.style.height = wPct * GEO.AR + "%";
    const grid = document.createElement("div");
    grid.className = "grid";
    const on = PIPS[value] || [];
    for (let i = 0; i < 9; i++) {
      const d = document.createElement("span");
      d.className = "pip";
      if (on.includes(i)) d.style.visibility = "visible";
      grid.appendChild(d);
    }
    el.appendChild(grid);
    diceLayer.appendChild(el);
    return el;
  }

  function renderDice(throwAnim = false) {
    if (!diceLayer) return;
    diceLayer.innerHTML = "";
    if (!Game.dice.length || Game.phase === "over") return;

    const isDouble = Game.dice[0] === Game.dice[1];
    const values = isDouble ? [Game.dice[0], Game.dice[0], Game.dice[0], Game.dice[0]] : Game.dice.slice();

    /* גודל קובייה שמרגיש נכון גם בלוח מאונך צר וגם בלוח רוחבי */
    const base = Math.max(4.4, Math.min(11, 6.4 / GEO.AR));
    const w = isDouble ? base * 0.82 : base;

    const mine = isMine(Game.diceWho);
    const usedList = mine ? Game.prefix.map(m => m.die) : Game.diceUsed;
    const left = usedList.slice();
    const usedFlags = values.map(v => {
      const i = left.indexOf(v);
      if (i >= 0) { left.splice(i, 1); return true; }
      return false;
    });

    /* הקוביות נוחתות ברביע של מי שהטיל אותן — שלי מימין, של היריב משמאל */
    const quadCenter = mine
      ? GEO.rightQuadX + 3 * GEO.pointW
      : GEO.leftQuadX + 3 * GEO.pointW;
    const gap = w * 0.26;
    const totalW = values.length * w + (values.length - 1) * gap;
    const y = 50 - (w * GEO.AR) / 2;

    values.forEach((v, i) => {
      makeDie(v, quadCenter - totalW / 2 + i * (w + gap), y, w, {
        ai: !mine,
        used: usedFlags[i],
        throw: throwAnim,
      });
    });
  }

  function clearMarks() {
    diceLayer.parentNode.querySelectorAll(".dest").forEach(el => el.remove());
    pointEls.forEach(p => p.classList.remove("dest-hl", "src-hl"));
    borneEls.mine.host.classList.remove("target");
  }

  function renderSelection() {
    clearMarks();
    if (!Game.selected) return;
    const s = Game.view;
    const src = topPiece.get(String(Game.selected.from));
    if (src) src.el.classList.add("selected");

    for (const ch of Game.selected.chains) {
      if (ch.dest === "off") { borneEls.mine.host.classList.add("target"); continue; }
      const idx = ch.dest;
      pointEls[idx].classList.add("dest-hl");
      const n = Math.abs(s.points[idx]);
      const isHit = s.points[idx] === -Game.me;   // בדיוק חייל יריב אחד
      const k = isHit ? 0 : n;
      const pos = slotPos(idx, Math.min(k, 4), Math.max(k + 1, 1));
      const mk = document.createElement("div");
      mk.className = "dest" + (isHit ? " hit" : "");
      mk.style.left = pos.left + "%";
      mk.style.top = pos.top + "%";
      mk.style.width = GEO.checkerD + "%";
      mk.style.height = dh() + "%";
      mk.dataset.dest = idx;
      pieceLayer.appendChild(mk);
    }
  }

  /* ---------- טקסט ---------- */

  function status(html) { statusEl.innerHTML = html; }

  function moveHtml(m) {
    const hit = m.hit ? " " + ic("x") : "";
    if (m.from === "bar") return `כניסה ל־${m.to + 1}${hit}`;
    if (m.to === "off") return `הורדה מ־${m.from + 1}`;
    return `<bdi dir="ltr">${m.from + 1}→${m.to + 1}</bdi>${hit}`;
  }
  const movesHtml = ms => ms.map(moveHtml).join(" · ");
  /* מסלול של חייל אחד במהלך משולב, בקצרה: 13→8→5, או 6→4 ואז הורדה */
  function chainHtml(ms) {
    const stops = [ms[0].from === "bar" ? "בר" : ms[0].from + 1];
    for (const m of ms) if (m.to !== "off") stops.push(m.to + 1);
    const hit = ms.some(m => m.hit) ? " " + ic("x") : "";
    return `<bdi dir="ltr">${stops.join("→")}</bdi>${ms[ms.length - 1].to === "off" ? " ואז הורדה" : ""}${hit}`;
  }

  /* האם ההכפלה חוקית כרגע מבחינת השחקן — מול המחשב וגם מול חבר */
  function canDoubleNow() {
    return Game.variant === "regular" && Game.phase === "playerRoll" &&
      !Game.challenge && !Game.academy && !Game.daily && !crawfordNow() &&
      (Game.cubeOwner === 0 || Game.cubeOwner === Game.me) && Game.cube < 64 &&
      !(Game.mode === "online" && Game.net && Game.net.rolled === Game.net.seq);   // כבר הטלתי ורק טענתי מחדש
  }
  const crawfordNow = () => !!Game.match && Game.match.crawfordGame;

  function updateButtons() {
    /* בהטלה אוטומטית הכפתור מיותר ורק מהבהב לרגע — עדיף להסתיר אותו */
    /* בחלון ההכפלה מציגים את ההטלה גם במצב אוטומטי, כדי לא לכפות המתנה */
    rollBtn.hidden = !(Game.phase === "playerRoll") || (Game.autoRoll && !Game.cubeWindow);
    confirmBtn.hidden = Game.phase !== "confirm";
    /* ביטול זמין כל עוד התור לא אושר, כולל בשלב האישור וההעברה */
    undoBtn.hidden = !!Game.stepping || !(Game.prefix.length > 0 &&
      (Game.phase === "playerMove" || Game.phase === "confirm" || Game.phase === "relocate"));
    /* קוביית הכפלה — מוצגת תמיד במשחק רגיל כדי שהמקום בסרגל לא יזוז,
       ופעילה רק לפני ההטלה כשזכות ההכפלה בידי השחקן */
    if (cubeBtn) {
      cubeBtn.hidden = Game.variant !== "regular" || !!Game.academy || !!Game.daily || crawfordNow();
      const canDouble = canDoubleNow();
      cubeBtn.disabled = !canDouble;
      /* כשאי אפשר להכפיל הכפתור נעלם אבל שומר על המקום, כדי שהסרגל לא יזוז */
      cubeBtn.style.visibility = canDouble ? "" : "hidden";
      cubeBtn.classList.toggle("can-double", canDouble);
      if (!canDouble) cubeBtn.classList.remove("armed");
      $("#cube-val").textContent = cubeBtn.classList.contains("armed")
        ? `אישור ×${Math.max(2, Game.cube * 2)}` : `הכפל ×${Math.max(2, Game.cube * 2)}`;
    }
    updateCubeDisplay();
  }

  /* ---------- קוביית הכפלה ---------- */

  function updateCubeDisplay() {
    const meEl = $("#cube-me"), aiEl = $("#cube-ai");
    if (!meEl || !aiEl) return;
    if (Game.cube <= 1 || Game.variant === "turkish") {
      meEl.hidden = true; aiEl.hidden = true; return;
    }
    const myOwn = Game.cubeOwner === Game.me;
    const aiOwn = Game.cubeOwner === -Game.me;
    meEl.hidden = !myOwn;
    aiEl.hidden = !aiOwn;
    if (myOwn) meEl.querySelector(".cube-display-val").textContent = Game.cube;
    if (aiOwn) aiEl.querySelector(".cube-display-val").textContent = Game.cube;
  }

  /* ---------- דירוג החלטות קוביה ----------
     נאסף בשש-בש רגיל מול המחשב, וגם מול חבר במשחק בודד. במשחקון עד N
     נקודות לא מדרגים: שם ההחלטה הנכונה תלויה בניקוד, והמנוע מעריך
     שווי של משחק בודד בלבד. מודד בנקודות שווי. */
  const cubeRated = () => Game.variant === "regular" && !Game.challenge && !Game.academy && !Game.daily &&
    (Game.mode === "cpu" || Game.mode === "online") && !Game.match;

  function cubeLegalForMe() {
    return cubeRated() && (Game.cubeOwner === 0 || Game.cubeOwner === Game.me) && Game.cube < 64;
  }

  function recordCubeDecision(make, force) {
    if (!force && !cubeLegalForMe()) return null;
    if (!cubeRated()) return null;
    const d = make();
    d.turn = Game.turnNumber;
    Game.cubeDecisions.push(d);
    return d;
  }

  function playerDouble() {
    if (Game.phase !== "playerRoll" || Game.variant !== "regular") return;
    if (Game.cubeOwner !== 0 && Game.cubeOwner !== Game.me) return;
    if (Game.cube >= 64) return;

    recordCubeDecision(() => rateCubeOffer(Game.state, Game.me, Game.cubeOwner, Game.cube, true));
    clearTimeout(Game.rollTimer);
    Game.cubeWindow = false;

    const newVal = Game.cube * 2;

    if (Game.mode === "online") {
      netSend({ t: "double", cube: newVal });
      Game.phase = "cubeWait";
      if (Game.net) { Game.net.offered = Game.net.seq; saveOnlineSession(); }
      status(`הצעת להכפיל ל-${newVal} — ממתין לתגובת ${Game.oppName}…`);
      updateButtons(); render();
      return;
    }

    /* המחשב מחליט אם לקבל — הוא אינו על התור, השחקן יטיל אחרי הקבלה */
    const decision = shouldDouble(Game.state, -Game.me, false, Game.cubeOwner);

    if (!decision.shouldTake) {
      status(`הכפלת ל-${newVal} — ${Game.oppName} מסרב ופורש`);
      Sfx.win();
      setTimeout(() => gameOver(Game.me, "cube-drop"), 900);
      return;
    }
    Game.cube = newVal;
    Game.cubeOwner = -Game.me;
    Sfx.place();
    status(`הכפלת ל-${newVal} — ${Game.oppName} מקבל`);
    updateButtons();
    render();
    /* אחרי ההכפלה התור עדיין שלי ועליי להטיל. בלי זה המשחק נתקע:
       ההכפלה כבר אינה חוקית, ולכן כפתור ההטלה היה נעלם. */
    armAutoRoll();
  }

  function aiOfferDouble() {
    if (Game.variant !== "regular" || Game.mode !== "cpu" || crawfordNow()) return false;
    if (Game.cubeOwner !== 0 && Game.cubeOwner !== -Game.me) return false;
    if (Game.cube >= 64) return false;
    /* במשחקון: אם הניקוד הנוכחי כבר מספיק לו לנצח, הכפלה רק נותנת סיכוי ליריב */
    if (Game.match && Game.match.their + Game.cube >= Game.match.len) return false;

    /* המחשב מציע הכפלה לפני ההטלה שלו — הוא על התור */
    const decision = shouldDouble(Game.state, -Game.me, true, Game.cubeOwner);
    if (!decision.shouldDouble) return false;

    const newVal = Game.cube * 2;
    Game.cubeOffered = true;
    Game.phase = "cubeOffer";
    updateButtons();
    cubeOfferEl.hidden = false;
    $("#cube-offer-text").innerHTML = `${Game.oppName} מציע להכפיל ל-<b>${newVal}</b>`;
    return true;
  }

  function cubeAccept() {
    if (!Game.cubeOffered) return;
    recordCubeDecision(() => rateCubeTake(Game.state, Game.me, Game.cube, true), true);
    Game.cube *= 2;
    Game.cubeOwner = Game.me;
    Game.cubeOffered = false;
    cubeOfferEl.hidden = true;
    Sfx.place();
    status(`קיבלת — ההכפלה עומדת על ×${Game.cube}`);
    if (Game.mode === "online") {
      Game.phase = "remote";
      if (Game.net) { Game.net.seq++; oppTurnFrom(); netStable(-Game.me); }
      netSend({ t: "double-take", seq: Game.net && Game.net.seq, cube: Game.cube });
      updateButtons(); render();
      return;
    }
    Game.phase = "ai";
    updateButtons();
    render();
    const g = Game.gen;
    setTimeout(() => { if (!stale(g)) aiRollAfterCube(); }, T.handoff);
  }

  function cubeDrop() {
    if (!Game.cubeOffered) return;
    recordCubeDecision(() => rateCubeTake(Game.state, Game.me, Game.cube, false), true);
    Game.cubeOffered = false;
    cubeOfferEl.hidden = true;
    if (Game.mode === "online") {
      if (Game.net) { Game.net.dropped = true; saveOnlineSession(); }
      netSend({ t: "double-drop" });
      status(`סירבת להכפלה — ${Game.oppName} ניצח`);
      Sfx.lose();
      setTimeout(() => gameOver(-Game.me, "cube-drop"), 600);
      return;
    }
    status(`סירבת להכפלה — ${Game.oppName} ניצח`);
    Sfx.lose();
    setTimeout(() => gameOver(-Game.me, "cube-drop"), 600);
  }

  function aiRollAfterCube() {
    aiTurn();
  }

  /* הכפלה בשתי הקשות: הראשונה מבקשת אישור (ועוצרת את ההטלה האוטומטית),
     השנייה מכפילה. הקשה אחת בטעות לא מכפילה את המשחק. */
  let dblArmTimer = 0;
  function disarmDouble() {
    clearTimeout(dblArmTimer);
    if (cubeBtn) cubeBtn.classList.remove("armed");
    updateButtons();
  }
  if (cubeBtn) cubeBtn.addEventListener("click", () => {
    if (!canDoubleNow()) return;
    if (cubeBtn.classList.contains("armed")) { disarmDouble(); playerDouble(); return; }
    clearTimeout(Game.rollTimer);
    Game.cubeWindow = true;              // כפתור ההטלה מופיע — "לא, בעצם אטיל"
    cubeBtn.classList.add("armed");
    updateButtons();
    status(`להכפיל ל-<b>${Game.cube * 2}</b>? הקש שוב לאישור, או הטל`);
    clearTimeout(dblArmTimer);
    dblArmTimer = setTimeout(() => {
      if (!cubeBtn.classList.contains("armed")) return;
      disarmDouble();
      if (Game.phase === "playerRoll") status("תורך — <b>הכפל</b> או <b>הטל</b>");
    }, 4000);
  });
  $("#cube-take").onclick = cubeAccept;
  $("#cube-drop").onclick = cubeDrop;

  /* ---------- זרימת המשחק ---------- */

  function newGame(opts = {}) {
    if (Game.mode !== "cpu") return;
    const quit = chargeCpuQuit(loadCpuSession());
    if (quit && quit.ranked && quit.total) setTimeout(() => snack(`המשחק הקודם נספר כפרישה · ${quit.total > 0 ? "+" : ""}${quit.total} לדירוג`, 4000), 300);
    cpuClear();                            // משחק חדש מחליף את השמור
    beginMatchGame();
    renderMatchChip();
    Game.gen++;
    Game.challenge = null;
    Game.academy = null;
    Game.daily = null;
    $("#emoji-btn").hidden = true;            // newGame הוא תמיד מול המחשב
    Game.turkishAction = null; Game.naturalDouble = false;
    Game.state = initialState();
    Game.view = Game.state;
    Game.ratings = []; Game.cubeDecisions = []; Game.log = []; Game.replay = null;
    Game.coach = null; Game.lastCoach = null;
    Game.aiScores = [];
    Game.bearOffHinted = false;
    Game.gid = newGid();
    Game.cube = 1; Game.cubeOwner = 0; Game.cubeOffered = false;
    Game.turnNumber = 0;
    Game.dice = []; Game.diceWho = null; Game.diceUsed = [];
    Game.prefix = []; Game.chunks = [];
    Game.options = []; Game.sources = new Set();
    Game.selected = null;
    /* ברמאץ' מול המחשב — מי שניצח את המשחק הקודם פותח */
    const cpuStarts = opts.rematch && Game.mode === "cpu" && Game.lastResult && !Game.lastResult.won;
    Game.phase = cpuStarts ? "ai" : "playerRoll";
    Game.startedAt = Date.now();
    Analytics.track("game_start", { level: Game.level, variant: Game.variant, mode: Game.mode });
    stopTimer();
    clearTimeout(Game.rollTimer);
    hideToast(); hideModal(); hideSheet();
    updateAvgChip();
    updateButtons();
    Game.winShown = null;
    updateWinBar();
    updateGammonStrip(0);
    const dealMs = dealOpening();
    const g = Game.gen;
    if (cpuStarts) {
      status("המחשב ניצח בפעם הקודמת — הוא פותח");
      setTimeout(() => { if (!stale(g)) aiTurn(); }, (dealMs || 0) + T.handoff);
    } else {
      const won = opts.rematch && Game.lastResult && Game.lastResult.won;
      status(won ? "ניצחת בפעם הקודמת — אתה פותח"
                 : (Game.autoRoll ? "מתחילים" : "תורך לפתוח — <b>הטל קוביות</b>"));
      if (dealMs) setTimeout(() => { if (!stale(g)) armAutoRoll(); }, dealMs);
      else armAutoRoll();
    }
  }

  /* כל טיימר בודק שהדור לא התחלף (למשל אחרי "משחק חדש") */
  function stale(g) { return g !== Game.gen; }

  async function playerRoll() {
    if (Game.phase !== "playerRoll") return;
    clearTimeout(Game.rollTimer);
    Game.cubeWindow = false;
    const g = Game.gen;
    /* הטלה במקום הכפלה היא כשלעצמה החלטת קוביה — כאן נמדדות ההכפלות
       שהוחמצו, שהן הטעות הנפוצה ביותר בקוביה */
    recordCubeDecision(() => rateCubeOffer(Game.state, Game.me, Game.cubeOwner, Game.cube, false));
    Game.phase = "rolling";
    hideToast();          // הדירוג מלווה את תור המחשב ונעלם כשחוזרים לשחק
    updateButtons();
    Sfx.roll();

    let dice = [d6(), d6()];
    if (Game.mode === "online" && Game.net && Game.net.sd) {
      dice = await serverRoll(g);
      if (!dice || stale(g)) return;
    }
    if (dice[0] === dice[1]) Stats.add("doubles");
    Game.dice = dice;
    cpuSave(Game.me, dice);               // סגירה באמצע התור לא מגרילה קוביות חדשות
    Game.diceWho = Game.me;
    Game.prefix = [];
    /* מודיעים על ההטלה מיד, כדי שהיריב יראה את הקוביות בזמן שאני חושב */
    if (Game.mode === "online") netSend({ t: "roll", dice: dice.slice() });
    renderDice(true);
    await delay(T.move);
    if (stale(g)) return;

    startPlayerTurn(dice);
  }

  /* הזריקה שלי מהשרת. בלי רשת ממתינים ומנסים שוב — לא מגרילים מקומית,
     כי היריב בודק את הזריקה מול השרת וידחה אותה */
  async function serverRoll(g) {
    const n = Game.net.seq, id = Game.gid;
    Game.net.rolled = n; saveOnlineSession();     // מי שהטיל וטען מחדש כבר ראה את הקוביות — בלי הכפלה בתור הזה
    const slow = setTimeout(() => { if (!stale(g)) status("מטיל…"); }, 350);
    try {
      for (let i = 0; !stale(g) && Game.net; i++) {
        try { return await Social.roll(id, n); }
        catch (_) {
          if (stale(g)) return null;
          clearTimeout(slow);
          status("מתחבר לשרת הקוביות…");
          await delay(Math.min(1000 + i * 1000, 4000));
        }
      }
    } finally { clearTimeout(slow); }
    return null;
  }

  /* מפזר את הזריקה: בטורקי חלק מהזריקות מפעילות חוק מיוחד, אחרת מהלך רגיל */
  function startPlayerTurn(dice) {
    const g = Game.gen;
    Game.turkishAction = null;
    Game.naturalDouble = false;
    if (Game.variant === "turkish") {
      const kind = classifyRoll(dice);
      if (kind === "swap") return humanSwap(g, dice);
      if (kind === "choose") return humanChooseDouble(g, dice);
      if (kind === "relocate") return humanRelocate(g, dice);
      if (kind === "double") Game.naturalDouble = true;
    }
    beginMoveTurn(dice, g);
  }

  function beginMoveTurn(dice, g) {
    Game.dice = dice;             // דאבל נבחר (3-4) מעדכן את הקוביות המוצגות
    Game.diceWho = Game.me;
    Game.turnStart = Game.state;
    Game.view = Game.state;
    Game.prefix = []; Game.chunks = [];
    Game.selected = null;
    Game.turnNumber++;
    Game.turnsResult = generateTurns(Game.state, Game.me, dice);
    Game.phase = "playerMove";
    refreshOptions();
    const st = Profiles.active().stats;
    if (st.tutShort && !st.tipBar && Game.mode !== "online" && Game.state.bar[Game.me] > 0) {
      st.tipBar = true; Profiles.save();
      snack("החייל שלך הוכה ועלה לבר — קודם מחזירים אותו ללוח, ורק אז שאר המהלכים", 6000);
    }
    if (allInHome(Game.state, Game.me) && !Game.bearOffHinted) {
      Game.bearOffHinted = true;
      snack("כל החיילים בבית! לחץ על חייל ואז על מגש ההורדה");
    }

    if (Game.turnsResult.maxLen === 0) {
      Game.phase = "blocked";
      stopTimer();
      status(`יצא <b>${dice[0]}-${dice[1]}</b> — אין מהלך אפשרי`);
      updateButtons(); render();
      setTimeout(() => { if (!stale(g)) endPlayerTurn(true); }, 1250);
      return;
    }

    /* תור כפוי — משחקים אותו לבד במקום להכריח לחיצה חסרת משמעות */
    const finals = uniqueFinalStates(Game.turnsResult);
    if (finals.length === 1) {
      status(`יצא <b>${dice[0]}-${dice[1]}</b> — מהלך יחיד אפשרי`);
      updateButtons(); render();
      autoPlay(finals[0].moves, g);
      return;
    }

    startTimer(Game.me);
    const dbl = dice[0] === dice[1] ? " דאבל — ארבעה מהלכים!" : "";
    const hint = Game.state.bar[Game.me] > 0
      ? "יש לך חייל על הבר — חובה להכניס אותו"
      : "בחר חייל";
    status(`יצא <b>${dice[0]}-${dice[1]}</b>.${dbl} ${hint}`);
    updateButtons();
    render();
  }

  /* ==================== שש-בש טורקי — חוקים מיוחדים ==================== */

  /* מחליף איזה צבע כל שחקן מזיז. הלוח לא זז — רק ההגדרה מי מוביל מה,
     והתצוגה מסתובבת לצד של הצבע החדש. */
  function performSwap() {
    Game.me = -Game.me;
    layoutPoints();
    applyStripColors();
    render();
  }

  /* מבצע את ההחלפה באיטיות ומודגש, כדי ששני השחקנים יראו את הלוח מסתובב:
     כרזה במרכז + החלקה איטית של החיילים למקומם החדש. */
  function animateSwap(g, done) {
    showSwapFlash();
    boardEl.classList.add("swapping");        // מאט את מעבר החיילים ל-720ms
    performSwap();
    setTimeout(() => {
      boardEl.classList.remove("swapping");
      if (!stale(g) && done) done();
    }, 1000);
  }

  function showSwapFlash() {
    const old = boardEl.querySelector(".swap-flash");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "swap-flash";
    el.innerHTML = `<span class="swap-ico">${ic("refresh-cw")}</span><span>מחליפים צדדים</span>`;
    boardEl.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }

  function applyStripColors() {
    const meAv = $("#strip-me .avatar"), oppAv = $("#strip-ai .avatar");
    if (!meAv || !oppAv) return;
    meAv.classList.toggle("w", Game.me === WHITE);
    meAv.classList.toggle("b", Game.me === BLACK);
    oppAv.classList.toggle("w", Game.me === BLACK);
    oppAv.classList.toggle("b", Game.me === WHITE);
  }

  /* 1-2: אני מחליף צדדים, התור עובר ליריב */
  function humanSwap(g, dice) {
    Game.turkishAction = "swap";
    Game.dice = dice; Game.diceWho = Game.me; Game.diceUsed = [];
    Game.phase = "auto";
    stopTimer(); updateButtons(); render(); renderDice(true);
    Sfx.roll();
    status("יצא <b>1-2</b> — מחליפים צדדים! " + ic("refresh-cw"));
    if (Game.mode === "online" && Game.net) {
      Game.net.seq++;
      oppTurnFrom();
      netSend({ t: "swap", seq: Game.net.seq });
    }
    setTimeout(() => {
      if (stale(g)) return;
      Sfx.hit();
      animateSwap(g, () => {
        setTimeout(() => {
          if (stale(g)) return;
          if (Game.mode === "online") {
            Game.phase = "remote"; render();
            if (Game.net) netStable(-Game.me);
            status("החלפת צדדים — ממתין ליריב…");
            startTimer(-Game.me);
          } else {
            Game.phase = "ai"; render(); aiTurn();
          }
        }, 700);
      });
    }, 950);
  }

  /* 3-4: השחקן בוחר דאבל */
  function humanChooseDouble(g, dice) {
    Game.dice = dice; Game.diceWho = Game.me; Game.diceUsed = [];
    Game.phase = "choosing";
    stopTimer(); updateButtons(); render(); renderDice(true);
    status("יצא <b>3-4</b> — בחר איזה דאבל לשחק");
    Sfx.roll();
    showDoubleChooser(die => {
      if (stale(g)) return;
      Game.turkishAction = "choose";
      Game.naturalDouble = false;   // דאבל נבחר אינו מזכה בתור נוסף
      beginMoveTurn([die, die], g);
    });
  }

  /* 5-6: השחקן מעביר שני חיילים לכל מקום פנוי */
  function humanRelocate(g, dice) {
    Game.turkishAction = "relocate";
    Game.turnStart = Game.state;
    Game.view = Game.state;
    Game.dice = dice; Game.diceWho = Game.me; Game.diceUsed = [];
    Game.prefix = []; Game.chunks = [];
    Game.selected = null;
    Game.turnNumber++;
    Game.relocLeft = 2;
    Game.phase = "relocate";
    refreshRelocate();
    startTimer(Game.me);
    status(`יצא <b>5-6</b> — ${relocateHint()} (2 חיילים)`);
    updateButtons();
    render();
  }

  /* בהעברה חופשית (5-6): כשכל החיילים בבית אפשר גם להוריד מהלוח */
  function relocateHint() {
    return allInHome(Game.view, Game.me)
      ? "בחר חייל והעבר לכל מקום, או הוצא מהלוח " + ic("target")
      : "בחר חייל והעבר אותו לכל מקום";
  }

  function refreshRelocate() {
    const s = Game.view;
    const src = new Set();
    if (Game.relocLeft > 0) {
      if (s.bar[Game.me] > 0) src.add("bar");
      for (let i = 0; i < 24; i++) if (ownCount(s, i, Game.me) > 0) src.add(i);
    }
    Game.sources = src;
    /* applyChain בודק את אורך options כדי לדעת אם התור נגמר */
    Game.options = Game.relocLeft > 0 ? [{ relocate: true }] : [];
  }

  async function autoPlay(moves, g) {
    Game.phase = "auto";          // חוסם קלט בזמן שהמהלך הכפוי משוחק
    stopTimer();
    updateButtons();
    for (const m of moves) {
      await delay(T.aiStep);
      if (stale(g)) return;
      commitMove(m);
      render();
      if (m.hit) { Sfx.hit(); flashHit(m.to); } else Sfx.place();
    }
    await delay(T.move + T.settle);
    if (!stale(g)) endPlayerTurn(false);
  }

  function refreshOptions() {
    if (Game.phase === "relocate") { refreshRelocate(); return; }
    if (!Game.turnsResult) { Game.options = []; Game.sources = new Set(); return; }
    Game.options = nextMoveOptions(Game.turnsResult, Game.prefix);
    Game.sources = new Set(Game.options.map(m => m.from));
  }

  function commitMove(m) {
    if (m.hit) Stats.add("hitsMade");
    if (m.to === "off") Stats.add("borneOff");
    if (m.from === "bar") Stats.add("barEntries");
    Game.view = applyMove(Game.view, Game.me, m).state;
    Game.prefix.push(m);
    refreshOptions();
  }

  async function applyChain(chain) {
    const relocating = Game.phase === "relocate";
    const phase = Game.phase, g = Game.gen;
    const n = chain.moves.length;
    Game.selected = null;
    /* מהלך משולב (למשל 6→4 ואז הורדה ב-2+5) מוצג צעד אחר צעד. בלי זה
       החייל קופץ ישר ליעד ונראה כמו מהלך לא חוקי, בלי לראות איפה עצר
       ובאיזו קובייה שימש כל צעד. בזמן הצעדים הקלט חסום. */
    if (n > 1) { Game.stepping = true; clearMarks(); updateButtons(); status(chainHtml(chain.moves)); }
    for (let i = 0; i < n; i++) {
      const m = chain.moves[i];
      if (i > 0) {
        await delay(T.aiStep);
        /* הזמן נגמר, פרישה או יציאה מהמשחק באמצע — מי שהפסיק כבר סידר את הלוח */
        if (stale(g) || Game.phase !== phase) { Game.stepping = false; return; }
      }
      commitMove(m);
      render();
      if (m.hit) { Sfx.hit(); flashHit(m.to); }
      else if (m.to === "off") Sfx.off(); else Sfx.place();
    }
    Game.stepping = false;
    Game.chunks.push(n);
    if (relocating) { Game.relocLeft -= n; refreshRelocate(); }
    updateButtons();
    render();

    /* במהלך משולב המסלול נשאר כתוב, כדי שיהיה ברור מה שוחק */
    const path = n > 1 ? chainHtml(chain.moves) + " — " : "";
    if (Game.options.length === 0) {
      /* התור לא נסגר מעצמו — נותנים הזדמנות אחרונה לבטל ולחשוב מחדש */
      Game.phase = "confirm";
      updateButtons();
      status(path ? `${path}<b>סיים תור</b> לאישור` : "סיימת את המהלכים — <b>סיים תור</b> לאישור");
    } else if (relocating) {
      status(`נותר חייל אחד — ${relocateHint()}`);
    } else {
      status(`${path}נותרו מהלכים — ${Game.options.length === 1 ? "מהלך אחד" : "בחר חייל"}`);
    }
  }

  function undoChunk() {
    if (!Game.chunks.length || Game.stepping) return;
    const reloc = Game.turkishAction === "relocate";
    Game.prefix.length -= Game.chunks.pop();
    let s = Game.turnStart;
    for (const m of Game.prefix) s = applyMove(s, Game.me, m).state;
    Game.view = s;
    Game.selected = null;
    if (reloc) {
      Game.relocLeft = 2 - Game.prefix.length;
      Game.phase = "relocate";
      refreshRelocate();
    } else {
      if (Game.phase === "confirm") Game.phase = "playerMove";
      refreshOptions();
    }
    updateButtons();
    render();
    status(reloc ? "בוטל — בחר חייל להעברה" : "בוטל — נסה שוב");
  }

  function endPlayerTurn(noMoves) {
    const g = Game.gen;
    Game.state = Game.view;
    Game.selected = null;
    Game.phase = Game.mode === "online" ? "remote" : "ai";
    stopTimer();
    updateButtons();
    clearMarks();

    if (Game.challenge) return finishChallenge();
    if (Game.academy) return finishAcademy();
    if (Game.daily) return finishDaily();

    /* המהלך הראשון של השחקן במשחק — שלב "התחיל לשחק" במשפך של הדשבורד */
    if (Game.gid && Game.move1 !== Game.gid) {
      Game.move1 = Game.gid;
      Analytics.track("game_first_move", { mode: Game.mode, level: Game.level, variant: Game.variant });
    }

    Stats.add("turns");
    const entry = {
      color: Game.me, dice: Game.dice.slice(), moves: Game.prefix.slice(),
      before: Game.turnStart, after: Game.state, rating: null, mine: true,
    };
    Game.log.push(entry);

    /* בטורקי אין דירוג לזריקות המיוחדות — ההיוריסטיקה לא מבינה אותן */
    if (!noMoves && !Game.turkishAction) {
      const r = rateTurn(Game.turnStart, Game.me, Game.dice, Game.state);
      if (!r.noMoves) {
        entry.rating = r;
        r.turn = Game.turnNumber;
        r.dice = Game.dice.slice();
        /* הקשר לשידור החוזר של המאמן: המצב לפני, המהלך שלי, והמהלך המומלץ */
        r.before = Game.turnStart;
        r.myMoves = entry.moves;
        r.myAfter = Game.state;
        r.color = Game.me;
        Game.ratings.push(r);
        const counted = () => {
          if (r.forced) {
            Stats.add("forced");
          } else {
            Stats.add("rated");
            Stats.add("scoreSum", r.score);
            Stats.d.dist[r.grade.cls] = (Stats.d.dist[r.grade.cls] || 0) + 1;
          }
          /* מול חבר המאמן שותק תוך כדי משחק — הציון נאסף ומוצג רק בסיום */
          if (!Game.silentCoach) showToast(r);
          updateAvgChip();
          Stats.save();
        };
        const refining = refineRating(r, Game.turnStart, Game.me, Game.dice, Game.state, g);
        /* מול המחשב ממתינים לבדיקה לפני תור המחשב; ברשת המהלך נשלח מיד
           והציון מתעדכן ברקע */
        if (refining && Game.mode !== "online") {
          updateWinBar(); Stats.save(); render();
          return refining.then(() => { if (stale(g)) return; counted(); endPlayerTurnRest(noMoves, g); });
        }
        if (refining) refining.then(() => { if (!stale(g)) counted(); });
        else counted();
      }
    }
    updateWinBar();        // אחרי המהלך שלי, כדי שרואים את השפעתו
    updateGammonStrip(-Game.me);   // עכשיו תור היריב להטיל
    Stats.save();
    render();
    endPlayerTurnRest(noMoves, g);
  }

  function endPlayerTurnRest(noMoves, g) {
    const extra = Game.naturalDouble && Game.variant === "turkish";
    if (Game.mode === "online" && Game.net) {
      Game.net.seq++;
      oppTurnFrom();
      netStable(extra ? Game.me : -Game.me);
      netSend({ t: "turn", seq: Game.net.seq, dice: Game.dice.slice(), moves: Game.prefix.slice(), again: extra });
    }
    if (winner(Game.state) === Game.me) return gameOver(Game.me);

    /* דאבל טבעי → אני זורק שוב, במקום למסור את התור */
    if (extra) {
      status("דאבל! תור נוסף " + ic("dice-5"));
      setTimeout(() => { if (!stale(g)) playerRollPhase(); }, T.handoff);
      return;
    }

    if (Game.mode === "online") {
      status("ממתין ליריב…");
      startTimer(-Game.me);
      return;
    }
    cpuSave(-Game.me);
    if (Game.lastCoach && !noMoves && !Game.turkishAction) {
      Game.pendingAiGen = g;
    } else {
      setTimeout(() => { if (!stale(g)) aiTurn(); }, noMoves ? 400 : T.handoff);
    }
  }

  /* מריץ תור של הצד השני — בין אם המחשב בחר אותו ובין אם הגיע מהרשת.
     opts: { preRolled, again, action } — action מסמן זריקה טורקית מיוחדת. */
  async function playOpponentTurn(dice, moves, g, label, opts = {}) {
    const opp = -Game.me;
    const before = Game.state;
    stopTimer();
    Game.phase = Game.mode === "online" ? "remote" : "ai";
    Game.dice = dice;
    Game.diceWho = opp;
    Game.diceUsed = [];
    updateButtons();
    render();

    const intro = opts.action === "relocate" ? `${label} הוציא 5-6 והעביר חיילים`
      : opts.action === "choose" ? `${label} בחר דאבל ${dice[0]}`
      : `${label} הטיל <b>${dice[0]}-${dice[1]}</b>`;

    if (!opts.preRolled) {
      renderDice(true);
      Sfx.roll();
      status(intro);
      await delay(T.aiThink);
    } else {
      await delay(160);
    }
    if (stale(g)) return;
    if (moves && typeof moves.then === "function") {
      const slow = setTimeout(() => { if (!stale(g)) status(intro + " · חושב…"); }, 400);
      moves = await moves;
      clearTimeout(slow);
      if (stale(g)) return;
      status(intro);
    }

    if (!moves.length) {
      status(`${label} הטיל <b>${dice[0]}-${dice[1]}</b> — אין לו מהלך`);
      await delay(1100);
      if (stale(g)) return;
      if (Game.mode === "online" && Game.net) netStable(opts.again ? opp : Game.me);
      afterOpponentTurn(opp, opts, g);
      return;
    }

    for (const m of moves) {
      await delay(T.aiStep);
      if (stale(g)) return;
      Game.state = applyMove(Game.state, opp, m).state;
      Game.view = Game.state;
      Game.diceUsed.push(m.die);
      render();
      if (m.hit) { Stats.add("hitsTaken"); Sfx.hit(); flashHit(m.to); } else Sfx.place();
    }
    await delay(T.move);
    if (stale(g)) return;

    Game.log.push({ color: opp, dice: dice.slice(), moves: moves.slice(), before, after: Game.state, rating: null, mine: false });

    const hit = moves.some(m => m.hit);
    status(`${label} שיחק ${movesHtml(moves)}${hit ? " — הכה אותך" : ""}`);
    if (Game.mode === "online" && Game.net) netStable(opts.again ? opp : Game.me);
    if (winner(Game.state) === opp) return gameOver(opp);
    afterOpponentTurn(opp, opts, g);
  }

  /* לאחר תור היריב: דאבל טבעי מזכה אותו בתור נוסף, אחרת התור עובר אליי */
  function afterOpponentTurn(opp, opts, g) {
    if (opts.again) {
      if (Game.mode === "online") {
        status(`${Game.oppName} קיבל תור נוסף (דאבל)`);
        return;                     // נשארים ב-remote וממתינים לזריקה הבאה שלו
      }
      status(`${Game.oppName} קיבל תור נוסף!`);
      setTimeout(() => { if (!stale(g)) aiTurn(); }, T.handoff);
      return;
    }
    playerRollPhase();
  }

  /* ממוצע ציוני המחשב במשחק הנוכחי — משמש לכיול הרמה לטווח היעד */
  const aiAvg = () =>
    Game.aiScores.length ? Game.aiScores.reduce((t, s) => t + s, 0) / Game.aiScores.length : null;

  /* בוחר את מהלך המחשב לפי הרמה, ורושם את ציון-המאמן של המהלך לכיול */
  function aiChooseMoves(tr, dice) {
    if (tr.maxLen === 0) return [];
    const choice = chooseAiTurn(Game.state, -Game.me, dice, Game.level, tr, aiAvg());
    if (choice.aiScore != null) Game.aiScores.push(choice.aiScore);
    /* מאסטר, בעמדות שבהן הרשת חלשה: מכריעים במשחקים קצרים. החישוב רץ
       בזמן אנימציית הקוביות ומחזיר הבטחה; playOpponentTurn ממתין לה. */
    if (Game.level === "champion" && Game.variant !== "turkish") {
      const it = rolloutSearch(Game.state, -Game.me, tr);
      return runSliced(it, Game.gen).then(f => f ? f.moves : choice.moves);
    }
    return choice.moves;
  }

  /* בעמדות שבהן הרשת חלשה המאמן בודק את הדירוג במשחקים קצרים (engine.js,
     rolloutRate). מחזיר הבטחה שמתמלאת כשהדירוג r עודכן, או null כשאין
     מה לבדוק. אם הבדיקה נמשכת מעבר ל-300ms מוצגת הודעה. */
  function refineRating(r, before, color, dice, after, g) {
    if (!r || r.forced || r.noMoves || !rolloutApplies(before, color)) return null;
    let shown = false;
    const slow = Game.mode === "online" ? null
      : setTimeout(() => { if (!stale(g)) { shown = true; status("המאמן בודק את המהלך…"); } }, 300);
    return runSliced(rolloutRate(before, color, dice, after, r), g).then(x => {
      clearTimeout(slow);
      if (shown && !stale(g)) status("");
      return x;
    });
  }

  /* מריץ מחולל בפרוסות של כ-12ms כדי שהמסך לא ייתקע */
  function runSliced(it, g) {
    const t0 = performance.now();
    return new Promise(res => {
      const step = () => {
        if (stale(g)) return res(null);
        const end = performance.now() + 12;
        let r;
        do { r = it.next(performance.now() - t0); } while (!r.done && performance.now() < end);
        if (r.done) res(r.value); else setTimeout(step, 0);
      };
      const first = it.next(0);              // סינון מהיר: לא עמדה חלשה — מיד
      if (first.done) return res(first.value);
      setTimeout(step, 0);
    });
  }

  /* בדיקה אם שחקן חסום לגמרי — על הבר וכל 6 נקודות הכניסה תפוסות */
  function isFullyWalled(s, c) {
    if (s.bar[c] === 0) return false;
    for (let die = 1; die <= 6; die++) {
      const dest = c === WHITE ? 24 - die : die - 1;
      if (!isBlocked(s, dest, c)) return false;
    }
    return true;
  }

  async function aiTurn() {
    if (aiOfferDouble()) return;
    const g = Game.gen;

    /* היריב חסום לחלוטין — דילוג על הטלה */
    if (isFullyWalled(Game.state, -Game.me)) {
      Game.phase = "ai";
      status(`${Game.oppName} חסום — אין לו כניסה מהבר`);
      await delay(800);
      if (!stale(g)) playerRollPhase();
      return;
    }

    const dice = [d6(), d6()];

    if (Game.variant === "turkish") {
      const kind = classifyRoll(dice);
      if (kind === "swap") return aiSwap(g, dice);
      if (kind === "choose") {
        const pick = aiChooseDouble(Game.state, -Game.me);
        const tr = generateTurns(Game.state, -Game.me, [pick.die, pick.die]);
        const moves = tr.maxLen === 0 ? [] : chooseAiTurn(Game.state, -Game.me, [pick.die, pick.die], "best", tr).moves;
        return playOpponentTurn([pick.die, pick.die], moves, g, "המחשב", { action: "choose" });
      }
      if (kind === "relocate") {
        const rel = aiRelocate(Game.state, -Game.me);
        return playOpponentTurn([5, 6], rel.moves, g, "המחשב", { action: "relocate" });
      }
      if (kind === "double") {
        const tr = generateTurns(Game.state, -Game.me, dice);
        return playOpponentTurn(dice, aiChooseMoves(tr, dice), g, "המחשב", { again: true });
      }
    }

    const tr = generateTurns(Game.state, -Game.me, dice);
    await playOpponentTurn(dice, aiChooseMoves(tr, dice), g, "המחשב");
  }

  /* המחשב הוציא 1-2 — מציג את הקוביות, מחליף צדדים, והתור עובר אליי */
  async function aiSwap(g, dice) {
    Game.phase = "ai";
    Game.dice = dice; Game.diceWho = -Game.me; Game.diceUsed = [];
    render(); renderDice(true); Sfx.roll();
    status(`${Game.oppName} הוציא <b>1-2</b> — מחליף צדדים! ${ic("refresh-cw")}`);
    await delay(T.aiThink + 600);
    if (stale(g)) return;
    Sfx.hit();
    await new Promise(res => animateSwap(g, res));
    if (stale(g)) return;
    await delay(700);
    if (stale(g)) return;
    playerRollPhase();
  }

  /* ---------- טיימר תור ----------
     רץ עבור שני הצדדים כדי שאפשר יהיה לראות מי משתהה, אבל אוכף רק את
     התור שלי: כשהזמן נגמר המנוע בוחר במקומי ומסיים את התור. */

  function stopTimer() {
    if (Game.timer && Game.timer.raf) cancelAnimationFrame(Game.timer.raf);
    Game.timer = null;
    for (const el of [stripEls.mine, stripEls.theirs]) {
      if (!el) continue;
      el.classList.remove("timing", "urgent");
      el.style.removeProperty("--t");
    }
  }

  /* מול המחשב הטיימר כבוי כברירת מחדל — מתחילים לא צריכים לחץ זמן.
     מול חבר תמיד יש טיימר, כדי שאף אחד לא יתקע את המשחק. */
  const ONLINE_SECS = 60;
  const turnSecs = () => Game.mode === "online" ? ONLINE_SECS : Game.turnSecs;

  function startTimer(who) {
    stopTimer();
    const secsTotal = turnSecs();
    if (!secsTotal || Game.phase === "over") return;
    const g = Game.gen;
    Game.timer = { until: Date.now() + secsTotal * 1000, who, raf: 0, lastTick: 99, total: secsTotal };
    const strip = stripOf(who);
    strip.classList.add("timing");

    const step = () => {
      if (!Game.timer || stale(g)) return;
      const left = (Game.timer.until - Date.now()) / 1000;
      const frac = Math.max(0, Math.min(1, left / Game.timer.total));
      strip.style.setProperty("--t", frac);
      const secs = Math.ceil(Math.max(0, left));
      strip.classList.toggle("urgent", secs <= 10);

      if (secs <= 5 && secs !== Game.timer.lastTick && secs > 0 && isMine(who)) {
        Game.timer.lastTick = secs;
        Sfx.tick(secs <= 3);
      }
      if (left <= 0) { const w = who; stopTimer(); onTimeout(w); return; }
      Game.timer.raf = requestAnimationFrame(step);
    };
    step();
  }

  function onTimeout(who) {
    if (!isMine(who)) {
      /* היריב איטי — רק מודיעים, לא מחליטים בשבילו */
      status(`${Game.oppName} לוקח את הזמן…`);
      return;
    }
    const g = Game.gen;
    if (Game.phase === "playerRoll") { playerRoll(); return; }
    if (Game.phase === "confirm") { endPlayerTurn(false); return; }

    /* בטורקי, אם נגמר הזמן בזמן העברה חופשית — המנוע משלים אותה */
    if (Game.phase === "relocate") {
      Game.prefix = []; Game.chunks = [];
      Game.view = Game.turnStart;
      Game.selected = null;
      status("נגמר הזמן — ההעברה נבחרה אוטומטית");
      const rel = aiRelocate(Game.turnStart, Game.me);
      autoPlay(rel.moves, g);
      return;
    }
    if (Game.phase !== "playerMove") return;

    /* מחזירים את התור להתחלה ונותנים למנוע לבחור — עדיף מלהשאיר תור חצי־מוזז */
    Game.prefix = []; Game.chunks = [];
    Game.view = Game.turnStart;
    Game.selected = null;
    refreshOptions();
    status("נגמר הזמן — המהלך נבחר אוטומטית");
    const choice = chooseAiTurn(Game.turnStart, Game.me, Game.dice, "best", Game.turnsResult);
    autoPlay(choice.moves, g);
  }

  /* סמל היחידה — טבעת, תורן-צלב מרכזי, אשכולות תרנים, גלים ואלבטרוס
     דואה. רק כנפי הציפור הן קבוצות נפרדות, כדי שאפשר יהיה לנפנף אותן. */
  function albatrossSvg(side) {
    return `<svg class="emblem ${side}" viewBox="0 0 400 400" aria-hidden="true">
      <g class="ink">
        <circle cx="200" cy="200" r="190"/>
        <circle cx="200" cy="200" r="180"/>
        <!-- תורן מרכזי עם צלב -->
        <line x1="200" y1="92"  x2="200" y2="286"/>
        <line x1="188" y1="101" x2="212" y2="101"/>
        <line x1="172" y1="116" x2="228" y2="116"/>
        <line x1="183" y1="129" x2="217" y2="129"/>
        <line x1="181" y1="259" x2="221" y2="259"/>
        <!-- אשכול תרנים שמאלי -->
        <line x1="114" y1="184" x2="173" y2="184"/>
        <line x1="126" y1="166" x2="126" y2="199"/>
        <line x1="140" y1="169" x2="140" y2="199"/>
        <line x1="154" y1="166" x2="154" y2="199"/>
        <line x1="167" y1="171" x2="167" y2="199"/>
        <!-- אשכול תרנים ימני -->
        <line x1="230" y1="184" x2="284" y2="184"/>
        <line x1="240" y1="168" x2="240" y2="199"/>
        <line x1="254" y1="166" x2="254" y2="199"/>
        <line x1="268" y1="170" x2="268" y2="199"/>
        <!-- גלים -->
        <path d="M114 210 q11 -9 22 0 t22 0 t22 0 t22 0 t22 0 t22 0"/>
        <path d="M118 226 q11 -9 22 0 t22 0 t22 0 t22 0 t22 0 t22 0"/>
        <path d="M126 241 q11 -8 22 0 t22 0 t22 0 t22 0 t22 0"/>
      </g>
      <g class="bird">
        <path class="body" d="M200 160 L219 170 L211 182 Q202 177 198 167 Z"/>
        <g class="wing left"><path d="M206 165 C165 141 121 130 92 133 C126 142 170 157 206 174 Z"/></g>
        <g class="wing right"><path d="M210 168 C248 182 276 206 305 240 C273 213 241 191 210 177 Z"/></g>
      </g>
    </svg>`;
  }

  /* מנפנף בכנפי האלבטרוס לכמה שניות — מופעל בכל אכילה (נראה בערכת "שחף") */
  let flapTimer = null;
  function flapAlbatross() {
    const art = boardEl && boardEl.querySelector(".board-art");
    if (!art) return;
    art.classList.remove("flapping");
    void art.offsetWidth;              // מאתחל את האנימציה גם באכילות רצופות
    art.classList.add("flapping");
    clearTimeout(flapTimer);
    flapTimer = setTimeout(() => art.classList.remove("flapping"), 2200);
  }

  /* מדגיש את החייל שהוכה בזמן שהוא עף אל הבר, ומשאיר הבזק במקום הפגיעה */
  /* ---------- אנימציות: הכאה, ניצחון, מארס ----------
     כבויות כשהמתג בהגדרות כבוי או כשהמכשיר מבקש פחות תנועה.
     הכול מעל הדף עם pointer-events: none — לא חוסם לחיצות על הסיכום. */
  const FX_KEY = "shesh-besh-fx";
  const Fx = {
    on: true,
    ok() { return this.on && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); },
    shake(strong) {
      if (!this.ok() || !boardEl) return;
      const cls = strong ? "fx-shake-big" : "fx-shake";
      boardEl.classList.remove("fx-shake", "fx-shake-big");
      void boardEl.offsetWidth;              // מאפשר להפעיל שוב גם בהכאה כפולה
      boardEl.classList.add(cls);
      setTimeout(() => boardEl.classList.remove(cls), strong ? 650 : 300);
    },
    confetti(count, ms, palette) {
      if (!this.ok()) return;
      const cv = document.createElement("canvas");
      cv.className = "fx-confetti";
      cv.setAttribute("aria-hidden", "true");
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = innerWidth, H = innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      document.body.appendChild(cv);
      const ctx = cv.getContext("2d");
      ctx.scale(dpr, dpr);
      const parts = Array.from({ length: count }, (_, i) => ({
        x: W * (0.15 + Math.random() * 0.7), y: H * (0.32 + Math.random() * 0.12),
        vx: (Math.random() - 0.5) * 9, vy: -(7 + Math.random() * 9),
        w: 6 + Math.random() * 6, h: 3 + Math.random() * 4,
        r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.35,
        c: palette[i % palette.length],
      }));
      const t0 = performance.now();
      const step = now => {
        const el = now - t0;
        if (el > ms + 400) { cv.remove(); return; }
        ctx.clearRect(0, 0, W, H);
        ctx.globalAlpha = el > ms ? Math.max(0, 1 - (el - ms) / 400) : 1;
        for (const p of parts) {
          p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
          ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.7)) + 1);
          ctx.restore();
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    banner(text, big) {
      if (!this.ok()) return;
      const el = document.createElement("div");
      el.className = "fx-banner" + (big ? " big" : "");
      el.setAttribute("aria-hidden", "true");    // הכותרת המלאה נמצאת בסיכום
      el.textContent = text;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), big ? 2300 : 1900);
    },
    /* kind: 1 רגיל, 2 מארס, 3 מארס טורקי */
    celebrate(kind) {
      if (kind >= 2) {
        this.shake(true);
        this.banner(kind === 3 ? "מארס טורקי!" : "מארס!", true);
        this.confetti(kind === 3 ? 260 : 200, 2000, ["#F2C94C", "#E24B3B", "#FFFDF6", "#D9A93A", "#5CF7FF"]);
      } else {
        this.banner("ניצחון!", false);
        this.confetti(110, 1600, ["#F2C94C", "#E24B3B", "#FFFDF6", "#2E7D4F", "#4F8FC4"]);
      }
    },
  };
  try { if (localStorage.getItem(FX_KEY) === "0") Fx.on = false; } catch (_) {}
  document.documentElement.classList.toggle("fx-off", !Fx.on);

  function flashHit(atIdx) {
    flapAlbatross();
    Fx.shake(false);
    const p = topPiece.get("bar");
    if (p) {
      p.el.classList.add("flying");
      setTimeout(() => p.el && p.el.classList.remove("flying"), T.move + 220);
    }
    if (atIdx == null || atIdx === "bar" || atIdx === "off") return;
    const n = Math.abs((Game.view || Game.state).points[atIdx]) || 1;
    const pos = slotPos(atIdx, n - 1, n);
    const spark = document.createElement("div");
    spark.className = "spark";
    spark.style.left = pos.left + "%";
    spark.style.top = pos.top + "%";
    spark.style.width = GEO.checkerD + "%";
    spark.style.height = dh() + "%";
    pieceLayer.appendChild(spark);
    setTimeout(() => spark.remove(), 520);
  }

  function playerRollPhase() {
    /* אני חסום לחלוטין — דילוג אוטומטי על התור */
    if (isFullyWalled(Game.state, Game.me)) {
      const g = Game.gen;
      Game.phase = "blocked";
      Game.selected = null;
      updateButtons();
      render();
      status("אתה חסום — אין לך כניסה מהבר");
      setTimeout(() => {
        if (!stale(g)) {
          if (Game.mode === "online") {
            /* חובה להודיע: בלי זה היריב ממתין לתור שלעולם לא יגיע */
            Game.phase = "remote";
            if (Game.net) {
              Game.net.seq++;
              oppTurnFrom();
              netStable(-Game.me);
              netSend({ t: "pass", seq: Game.net.seq });
            }
            updateButtons();
            status("ממתין ליריב…");
            startTimer(-Game.me);
          } else {
            aiTurn();
          }
        }
      }, 800);
      return;
    }
    Game.phase = "playerRoll";
    Game.selected = null;
    cpuSave(Game.me);
    updateButtons();
    render();
    updateWinBar();
    updateGammonStrip(Game.me);
    armAutoRoll();
    status(Game.cubeWindow ? "תורך — <b>הכפל</b> או <b>הטל</b>"
         : Game.autoRoll ? "תורך" : "תורך — <b>הטל קוביות</b>");
  }

  /* מטיל לבד אחרי רגע קצר, כדי שהמעבר בין התורות יישאר קריא */
  /* ההטלה האוטומטית לא יכולה להיות מהירה כשאפשר להכפיל: בחלון של
     480ms אין שום סיכוי ללחוץ על הקוביה. כשההכפלה חוקית מקבלים חלון
     ארוך, וכפתור ההטלה מופיע כדי שמי שלא רוצה להכפיל יוכל לדלג עליו. */
  /* כשההכפלה חוקית והעמדה טובה מספיק כדי ששווה לשקול אותה, ההטלה
     האוטומטית נעצרת ומחכה לשחקן: חלון של שתי שניות לא הספיק כדי לשים לב
     לקוביה. הסף נמוך בכוונה מסף ההכפלה האמיתי (כ-68%), כדי שהעצירה לא
     תהיה רמז מדויק ל"עכשיו צריך להכפיל". */
  const CUBE_PAUSE_P = 0.6;
  function cubeWorthPausing() {
    try { return winProbabilityLook(Game.state, Game.me, true) >= CUBE_PAUSE_P; } catch (_) { return true; }
  }

  function armAutoRoll() {
    clearTimeout(Game.rollTimer);
    const live = canDoubleNow();
    /* השחקן כבר הקיש "הכפל" ומתלבט — לא מטילים לו מתחת לאצבע */
    const pause = live && Game.autoRoll && Game.phase === "playerRoll" &&
      (cubeBtn.classList.contains("armed") || cubeWorthPausing());
    Game.cubeWindow = pause;
    updateButtons();
    if (!Game.autoRoll || Game.phase !== "playerRoll" || pause) return;
    const g = Game.gen;
    Game.rollTimer = setTimeout(() => {
      if (!stale(g) && Game.phase === "playerRoll") playerRoll();
    }, T.autoRoll);
  }

  /* ---------- אינטראקציה ---------- */

  let drag = null;

  function pct(e) {
    const r = boardEl.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 };
  }

  /* הפגיעה היא בעמודת הנקודה כולה, לא רק בחייל — קריטי במסך טלפון */
  function hitTest(x, y) {
    if (x >= GEO.barX && x <= GEO.barX + GEO.barW) return { loc: "bar" };
    let col = -1, base = null;
    if (x >= GEO.leftQuadX && x < GEO.barX) { base = "L"; col = Math.floor((x - GEO.leftQuadX) / GEO.pointW); }
    else if (x >= GEO.rightQuadX && x <= GEO.rightEdge) { base = "R"; col = Math.floor((x - GEO.rightQuadX) / GEO.pointW); }
    if (col < 0 || col > 5) return null;
    const top = y < 50;
    const v = top ? (base === "L" ? 12 + col : 18 + col)
                  : (base === "L" ? 11 - col : 5 - col);
    return { loc: toModel(v) };   // חזרה למונחי המודל
  }

  /* מגש ההורדה יושב מחוץ ללוח, ולכן נבדק מול הקואורדינטות במסך */
  function overBearOff(e) {
    if (!Game.selected || !Game.selected.chains.some(c => c.dest === "off")) return false;
    const r = borneEls.mine.host.getBoundingClientRect();
    const pad = 14;
    return e.clientX >= r.left - pad && e.clientX <= r.right + pad &&
           e.clientY >= r.top - pad && e.clientY <= r.bottom + pad;
  }

  /* בהעברה חופשית (5-6): כל נקודה פנויה היא יעד חוקי מכל מקור נבחר,
     ובשלב ההוצאה אפשר גם פשוט להוריד את החייל מהלוח (יעד "off"). */
  function relocateChainsFrom(from) {
    const s = Game.view;
    const chains = [];
    for (let i = 0; i < 24; i++) {
      if (i === from || isBlocked(s, i, Game.me)) continue;
      if (Game.me === WHITE && i > from) continue;
      if (Game.me === BLACK && i < from) continue;
      const hit = s.points[i] === -Game.me;
      chains.push({ dest: i, moves: [{ from, to: i, die: 0, relocate: true, hit }] });
    }
    if (from !== "bar" && allInHome(s, Game.me)) {
      chains.push({ dest: "off", moves: [{ from, to: "off", die: 0, relocate: true }] });
    }
    return chains;
  }

  const chainsFor = from =>
    Game.phase === "relocate" ? relocateChainsFrom(from)
      : chainOptionsFrom(Game.turnsResult, Game.prefix, from);

  function selectSource(from) {
    const chains = chainsFor(from);
    if (!chains.length) return;
    /* יעד יחיד — אין טעם לבקש לחיצה שנייה */
    if (chains.length === 1) { applyChain(chains[0]); return; }
    Game.selected = { from, chains };
    renderSelection();
    const src = topPiece.get(String(from));
    if (src) src.el.classList.add("selected");
  }

  function onPointerDown(e) {
    Sfx.boot();

    if (Game.phase === "playerRoll") { playerRoll(); return; }
    if (Game.phase !== "playerMove" && Game.phase !== "relocate") return;
    if (Game.stepping) return;          // מהלך משולב עדיין מוצג

    const p = pct(e);
    const ht = hitTest(p.x, p.y);

    /* לחיצה על יעד מסומן */
    if (Game.selected && ht) {
      const chain = Game.selected.chains.find(c => c.dest === ht.loc);
      if (chain) { applyChain(chain); return; }
    }

    /* לחיצה על מקור אפשרי — כולל תחילת גרירה */
    if (ht && Game.sources.has(ht.loc)) {
      const from = ht.loc;
      if (Game.selected && Game.selected.from === from) { Game.selected = null; renderSelection(); return; }
      const piece = topPiece.get(String(from));
      drag = { from, piece, startX: p.x, startY: p.y, moved: false, chains: chainsFor(from) };
      try { boardEl.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
      return;
    }

    if (Game.selected) { Game.selected = null; renderSelection(); }
  }

  function onPointerMove(e) {
    if (!drag) return;
    const p = pct(e);
    if (!drag.moved && Math.hypot(p.x - drag.startX, (p.y - drag.startY) / GEO.AR) > 1.2) {
      drag.moved = true;
      Game.selected = { from: drag.from, chains: drag.chains };
      renderSelection();
      if (drag.piece) drag.piece.el.classList.add("dragging");
    }
    if (drag.moved && drag.piece) {
      drag.piece.el.style.left = (p.x - GEO.checkerD / 2) + "%";
      drag.piece.el.style.top = (p.y - dh() / 2) + "%";
      borneEls.mine.host.classList.toggle("target",
        Game.selected.chains.some(c => c.dest === "off") && overBearOff(e));
    }
  }

  function onPointerUp(e) {
    if (!drag) return;
    const cur = drag;
    drag = null;
    try { boardEl.releasePointerCapture(e.pointerId); } catch (_) {}
    if (cur.piece) cur.piece.el.classList.remove("dragging");

    if (!cur.moved) { selectSource(cur.from); return; }

    Game.selected = { from: cur.from, chains: cur.chains };
    let chain = null;
    if (overBearOff(e)) chain = cur.chains.find(c => c.dest === "off") || null;
    if (!chain) {
      const p = pct(e);
      const ht = hitTest(p.x, p.y);
      if (ht) chain = cur.chains.find(c => c.dest === ht.loc) || null;
    }
    Game.selected = null;
    if (chain) applyChain(chain);
    else render();
  }

  /* ---------- כרטיס הדירוג ---------- */

  function showToast(r) {
    clearTimeout(Game.toastTimer);
    ratingEl.className = r.forced ? "g-forced" : r.grade.cls;
    if (r.forced) $("#rating-score").innerHTML = ic("check"); else $("#rating-score").textContent = r.score;
    /* המחיר מוצג רק כשהייתה טעות — מהלך טוב מקבל ציון בלבד */
    const cost = !r.forced && r.probLoss > 0.005
      ? ` · עלה ${(r.probLoss * 100).toFixed(r.probLoss < 0.1 ? 1 : 0)}% סיכוי` : "";
    $("#rating-grade").textContent = r.forced ? "מהלך כפוי" : `${r.grade.label} · ${r.score}${cost}`;
    $("#rating-expl").textContent = r.explanation;
    const best = $("#rating-best");
    /* מול חבר — ציון בלבד; המהלך הטוב נחשף רק בסיום המשחק */
    if (r.bestMoves && !r.bestIsMine && Game.mode !== "online") { best.innerHTML = "עדיף היה: " + movesHtml(r.bestMoves); best.hidden = false; }
    else best.hidden = true;

    /* מול המחשב, כשיש מהלך טוב יותר — אפשר להקיש כדי לראות אותו בשידור חוזר */
    if (coachAvailable(r)) {
      Game.lastCoach = r;
      ratingEl.classList.add("tappable");
      ratingEl.setAttribute("role", "button");
      $("#rating-hint").hidden = false;
    } else {
      Game.lastCoach = null;
      ratingEl.classList.remove("tappable");
      ratingEl.removeAttribute("role");
      $("#rating-hint").hidden = true;
    }

    clearTimeout(Game.toastOutTimer);
    ratingEl.classList.remove("out");
    if (!ratingEl.hidden) { ratingEl.style.animation = "none"; void ratingEl.offsetWidth; ratingEl.style.animation = ""; }
    ratingEl.hidden = false;
    statusEl.hidden = true;
    Game.toastTimer = setTimeout(hideToast, (!r.forced && r.score < 70) ? 5200 : 3400);
  }

  const coachAvailable = r =>
    Game.mode === "cpu" && r && !r.forced && r.bestMoves && r.bestMoves.length > 0;

  function hideToast() {
    clearTimeout(Game.toastTimer);
    /* הפתק יוצא באנימציה קצרה; שורת הסטטוס נכנסת באותו תא בזמן הזה */
    if (!ratingEl.hidden && !ratingEl.classList.contains("out")) {
      ratingEl.classList.add("out");
      clearTimeout(Game.toastOutTimer);
      Game.toastOutTimer = setTimeout(() => { ratingEl.hidden = true; ratingEl.classList.remove("out"); }, 200);
    }
    statusEl.hidden = false;
    if (Game.pendingAiGen != null) {
      const g = Game.pendingAiGen;
      Game.pendingAiGen = null;
      if (!stale(g)) setTimeout(() => { if (!stale(g)) aiTurn(); }, T.handoff);
    }
  }

  /* ---------- אישור inline (תחליף ל-confirm) ---------- */
  function inlineConfirm(anchor, msg, onYes) {
    const existing = anchor.parentNode.querySelector(".inline-confirm");
    if (existing) existing.remove();
    const wrap = document.createElement("div");
    wrap.className = "inline-confirm";
    wrap.innerHTML = `<span class="confirm-msg">${msg}</span>
      <button class="pill-btn danger">כן</button>
      <button class="pill-btn">לא</button>`;
    anchor.after(wrap);
    wrap.querySelector(".danger").onclick = () => { wrap.remove(); onYes(); };
    wrap.querySelectorAll(".pill-btn")[1].onclick = () => wrap.remove();
  }

  /* ---------- מניעת לחיצה כפולה ---------- */
  function guardClick(btn, fn, ms) {
    btn.onclick = () => {
      if (btn.dataset.busy) return;
      btn.dataset.busy = "1";
      fn();
      setTimeout(() => delete btn.dataset.busy, ms || 600);
    };
  }

  let snackTimer = null;
  function snack(text, ms, where, icon) {
    const el = $("#snack");
    if (!el) return;
    el.textContent = text;
    if (icon) el.insertAdjacentHTML("afterbegin", ic(icon) + " ");
    el.classList.toggle("top", where === "top");
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("show"));
    clearTimeout(snackTimer);
    snackTimer = setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => { el.hidden = true; }, 320);
    }, ms || 3400);
  }

  /* הסיכום המלא: ציוני מהלכים, החלטות קוביה וציון PR יחד */
  /* כמה טעויות מכל סוג, וכמה סיכוי אבד בכל אחד */
  function tallyKinds(ratings) {
    const k = { total: 0 };
    for (const r of ratings || []) {
      if (!r.errorKind || r.forced) continue;
      k[r.errorKind] = (k[r.errorKind] || 0) + 1;
      k[r.errorKind + "Loss"] = (k[r.errorKind + "Loss"] || 0) + (r.probLoss || 0);
      k.total++;
    }
    return k;
  }

  function fullSummary() {
    const sum = summarizeRatings(Game.ratings);
    sum.cubes = (Game.cubeDecisions || []).slice();
    sum.pr = performanceRating(Game.ratings, Game.cubeDecisions);
    sum.kinds = tallyKinds(Game.ratings);
    /* הציון הכולל נגזר מה-PR ולא מממוצע ציוני המהלכים, כדי שהחלטות
       הקוביה ייכנסו אליו. המספר עצמו מוצג רק במסך הסטטיסטיקות. */
    if (sum.pr) { sum.avg = sum.pr.score; sum.grade = sum.pr.grade; }
    return sum;
  }

  function updateAvgChip() {
    const sum = fullSummary();
    const avgTxt = sum.count ? String(sum.avg) : "—";
    if ($("#avg-badge").textContent !== avgTxt && sum.count) {
      const chip = $("#avg-chip");
      chip.classList.remove("bump"); void chip.offsetWidth; chip.classList.add("bump");
    }
    $("#avg-badge").textContent = avgTxt;
  }

  /* ---------- שידור חוזר של המאמן ----------
     הקשה על הציון פותחת הדגמה: הלוח חוזר למצב שלפני המהלך ומראה בשידור
     חוזר גם את המהלך שבחרת וגם את המהלך המומלץ, עם הסבר למה הוא עדיף.
     ההדגמה אינה משנה את המהלך שכבר שיחקת — היא רק ממחישה אלטרנטיבה. */
  let coachTok = 0;

  function openCoach() {
    const r = Game.lastCoach;
    if (!r || Game.phase === "coach" || (Game.mode !== "cpu" && Game.coachFromReplay == null)) return;
    Analytics.track("coach_opened");
    Game.pendingAiGen = null;
    Game.gen++;
    stopTimer();
    clearTimeout(Game.rollTimer);
    hideToast();
    Game.phase = "coach";
    Game.coach = { r, tok: ++coachTok, which: "best" };
    $("#coach-bar").hidden = false;
    $("#dock").hidden = true;
    updateButtons();
    coachShow("best");                // מתחילים מהמהלך המומלץ — זה מה שרוצים ללמוד
  }

  function renderCoachPanel() {
    const c = Game.coach;
    if (!c) return;
    const r = c.r, isBest = c.which === "best";
    const badge = $("#coach-score");
    badge.className = "score-ring " + r.grade.cls;
    badge.textContent = r.score;
    badge.setAttribute("aria-label", `ציון ${r.score} — ${r.grade.label}`);
    $("#coach-title").innerHTML = isBest ? "המהלך המומלץ " + ic("check") : "המהלך שבחרת";
    $("#coach-desc").innerHTML = isBest
      ? movesHtml(r.bestMoves)
      : (r.myMoves && r.myMoves.length ? movesHtml(r.myMoves) : "אין מהלך");
    $("#coach-expl").textContent = isBest ? r.explanation : `הציון שלך: ${r.score}`;
    $("#coach-mine").classList.toggle("on", !isBest);
    $("#coach-best").classList.toggle("on", isBest);
  }

  async function coachShow(which) {
    const c = Game.coach;
    if (!c) return;
    c.which = which;
    const tok = c.tok, r = c.r;
    const moves = which === "best" ? r.bestMoves : (r.myMoves || []);
    renderCoachPanel();

    /* אתחול הלוח למצב שלפני המהלך */
    Game.view = r.before;
    Game.dice = r.dice.slice();
    Game.diceWho = r.color;
    Game.diceUsed = [];
    Game.selected = null;
    Game.sources = new Set();
    render();
    await delay(650);

    for (const m of moves) {
      if (!Game.coach || Game.coach.tok !== tok) return;   // נסגר או הוחלף
      await delay(560);
      if (!Game.coach || Game.coach.tok !== tok) return;
      const res = applyMove(Game.view, r.color, m);
      Game.view = res.state;
      Game.diceUsed.push(m.die);
      render();
      if (res.hit || m.hit) { Sfx.hit(); flashHit(m.to); } else Sfx.place();
    }
  }

  function closeCoach() {
    const c = Game.coach;
    Game.coach = null;
    $("#coach-bar").hidden = true;
    $("#coach-close").textContent = "המשך משחק";
    $("#dock").hidden = false;
    /* משחזרים את הלוח למצב שאחרי המהלך שלך (המהלך המקורי לא השתנה) וממשיכים */
    const r = c && c.r;
    if (r) {
      Game.state = r.myAfter;
      Game.view = r.myAfter;
      Game.dice = r.dice.slice();
      Game.diceWho = r.color;
    }
    Game.selected = null;
    if (Game.coachFromReplay != null) {
      const i = Game.coachFromReplay;
      Game.coachFromReplay = null;
      Game.phase = "replay";
      $("#dock").hidden = true;
      $("#replay-bar").hidden = false;
      updateButtons();
      replayGoto(i);
      return;
    }
    if (Game.challenge) {
      Game.phase = "idle";
      render(); updateButtons();
      showChallengeResult();
      return;
    }
    if (Game.academy) {
      Game.phase = "idle";
      render(); updateButtons();
      showAcademyResult();
      return;
    }
    if (Game.daily) {
      Game.phase = "idle";
      render(); updateButtons();
      showDailyResult();
      return;
    }
    Game.phase = "ai";
    render();
    updateButtons();
    const g = Game.gen;
    setTimeout(() => { if (!stale(g)) aiTurn(); }, T.handoff);
  }

  /* ---------- סיכומים ---------- */

  function summaryHtml(sum) {
    if (!sum.count) return `<p class="note">עוד לא נמדדו מהלכים.</p>`;
    let html = `
      <div class="overall ${sum.grade.cls}"><span class="num">${sum.avg}</span><span class="lbl">ציון כולל</span></div>
      <div class="overall-grade ${sum.grade.cls}">${overallText(sum.avg)}</div>
      <div class="dist">${sum.dist.map(d => `<span class="chip ${d.cls}">${d.label} ${d.count}</span>`).join("")}</div>
      <p class="note">${sum.count} מהלכים${sum.pr && sum.pr.cubeCount ? ` ו-${sum.pr.cubeCount} החלטות קוביה` : ""} נמדדו · מהלכים כפויים אינם נספרים</p>`;
    html += topMistakeHtml(sum) + cubeHtml(sum.cubes) + kindsHtml(sum.kinds);
    if (sum.worst.length > 1) {
      html += `<details class="more-moves"><summary>עוד מהלכים לשיפור</summary><div class="worst"><ul>` +
        sum.worst.slice(1).map(r =>
        `<li class="${r.grade.cls}">תור ${r.turn} · קוביות <span dir="ltr">${r.dice[0]}-${r.dice[1]}</span> · ציון <span class="sc">${r.score}</span><br>${r.explanation}</li>`
      ).join("") + `</ul></div></details>`;
    }
    return html;
  }

  /* השורה התחתונה: הטעות היקרה ביותר במשחק, אם הייתה כזו */
  const KIND_NAME = { attack: "התקפה", build: "בנייה", defend: "הגנה", race: "מרוץ" };

  /* ---------- הטעות שחוזרת אצלך ----------
     מסכמים את סוגי הטעויות ב-10 המשחקים האחרונים, ומציעים שלב באקדמיה
     שמתרגל בדיוק את זה. ACADEMY_KINDS: לכל שלב, סוג הטעות שהוא מתרגל
     (a התקפה, b בנייה, d הגנה, r מרוץ) — מה שמפספסים אם בוחרים את המהלך
     השני הכי טוב במקום הטוב ביותר. נבדק מול השלבים עצמם ב-tests/run-tests.js. */
  const RECUR_GAMES = 10;
  const ACADEMY_KINDS = "bbbbababbbabbbdbrbbbbbbdabbbbdbbdabbbbbdbdbrbrbbradbbbbdbbbbbbbabbdbbbaabdbbbbbbbbbabbdbbbbabbbbbaba";
  const KIND_TIP = {
    attack: "פספסת הכאות שהיו שוות את הסיכון. לפני כל מהלך, בדוק אם אפשר להכות חייל בודד של היריב.",
    build: "פספסת נקודות שהיה אפשר לסגור. כשיש בחירה, סגור נקודה — במיוחד בבית שלך ומול חיילים של היריב.",
    defend: "השארת חיילים בודדים במקומות שקל לפגוע בהם. כשאין סיבה טובה, צמצם את הזריקות שפוגעות בך.",
    race: "במרוץ כל צעד חשוב: הכנס והורד חיילים בלי לבזבז פיפים.",
  };
  function recurringMistake() {
    const rec = Array.isArray(Stats.d.kindsRecent) ? Stats.d.kindsRecent : [];
    const src = rec.length >= 3 ? rec : null;
    const tot = { n: 0, loss: 0 };
    const by = {};
    if (src) for (const g of src) for (const k of Object.keys(KIND_NAME)) {
      if (!g[k]) continue;
      by[k] = by[k] || { n: 0, loss: 0 };
      by[k].n += g[k]; by[k].loss += g[k + "Loss"] || 0;
      tot.n += g[k]; tot.loss += g[k + "Loss"] || 0;
    }
    if (!src || tot.n < 5 || tot.loss <= 0) return null;
    const k = Object.keys(by).sort((a, b) => by[b].loss - by[a].loss)[0];
    return { k, n: by[k].n, share: by[k].loss / tot.loss, games: src.length };
  }
  /* השלב הראשון מהסוג הזה שעוד לא קיבל 3 כוכבים. סדר האקדמיה נשמר:
     אם השלב עוד נעול, מחזירים אותו עם locked כדי להגיד מתי ייפתח */
  function practiceLevelFor(k) {
    const ch = k[0];
    for (let i = 0; i < ACADEMY_KINDS.length; i++) {
      if (ACADEMY_KINDS[i] !== ch || academyStars(i) >= 3) continue;
      return { i, locked: !academyUnlocked(i) };
    }
    return null;
  }
  function recurringHtml() {
    const m = recurringMistake();
    if (!m) return "";
    const lv = practiceLevelFor(m.k);
    return `<div class="stat-sec recur">
        <h4>הטעות שחוזרת אצלך</h4>
        <p class="recur-head"><b>${KIND_NAME[m.k]}</b> · ${Math.round(m.share * 100)}% מהסיכוי שאיבדת ב-${m.games} המשחקים האחרונים</p>
        <p class="recur-tip">${KIND_TIP[m.k]}</p>
        ${lv == null ? "" : !lv.locked
          ? `<button class="pill-btn gold recur-go" data-practice="${lv.i}" data-k="${m.k}">תרגל באקדמיה · שלב ${lv.i + 1}</button>`
          : `<p class="recur-note">שלב ${lv.i + 1} באקדמיה מתרגל בדיוק את זה. הוא נפתח כשתגיע אליו.</p>
             <button class="pill-btn recur-go" data-academy data-k="${m.k}">המשך באקדמיה</button>`}
      </div>`;
  }

  function topMistakeHtml(sum) {
    const worst = sum.worst[0];
    if (!worst || worst.probLoss < 0.03) {
      return `<p class="note clean-game">${ic("check")} בלי טעות יקרה במשחק הזה</p>`;
    }
    return `<div class="top-mistake ${worst.grade.cls}">
      <h3>הטעות היקרה ביותר</h3>
      <p class="tm-head">תור ${worst.turn} · קוביות <span dir="ltr">${worst.dice[0]}-${worst.dice[1]}</span>
        · עלתה <b>${(worst.probLoss * 100).toFixed(0)}%</b> סיכוי לנצח</p>
      <p class="tm-why">${worst.explanation}</p>
      ${worst.errorKind ? `<span class="tm-kind">${KIND_NAME[worst.errorKind]}</span>` : ""}
    </div>`;
  }

  /* פילוח הטעויות לפי מה שפוספס */
  /* share=false (משחק בודד): כמה סיכוי אבד בכל תחום, במספרים מוחלטים.
     share=true (מצטבר): חלקו של כל תחום מתוך כל מה שאבד — שם הסכום
     המוחלט חוצה 100% אחרי כמה משחקים ומאבד משמעות. */
  function kindsHtml(kinds, withTitle = true, share = false) {
    if (!kinds || !kinds.total) return "";
    const rows = Object.keys(KIND_NAME)
      .map(k => ({ k, n: kinds[k] || 0, loss: kinds[k + "Loss"] || 0 }))
      .filter(r => r.n)
      .sort((a, b) => b.loss - a.loss);
    if (!rows.length) return "";
    const max = rows[0].loss || 1;
    const sum = rows.reduce((a, r) => a + r.loss, 0) || 1;
    const n = rows.reduce((a, r) => a + r.n, 0);
    return `<div class="kinds">${withTitle ? "<h3>איפה הלכו הנקודות</h3>" : ""}` + rows.map(r =>
      `<div class="kind-row"><span class="kind-lbl">${KIND_NAME[r.k]}</span>
        <span class="kind-bar"><i style="width:${Math.round(100 * r.loss / max)}%"></i></span>
        <span class="kind-val" dir="ltr">${Math.round(100 * (share ? r.loss / sum : r.loss))}%</span></div>`
    ).join("") + `<p class="note">${share ? "חלקו של כל תחום בטעויות שלך" : "סך הסיכוי שאבד בכל תחום"} · ${n} טעויות</p></div>`;
  }

  /* החלטות הקוביה — מציגים את הטעויות בלבד, אבל אומרים כמה נמדדו */
  function cubeHtml(cubes) {
    if (!cubes || !cubes.length) return "";
    const errs = cubes.filter(c => c.error > 0.01)
      .sort((a, b) => b.error - a.error).slice(0, 3);
    if (!errs.length) {
      return `<p class="note cube-clean">${ic("check")} ${cubes.length} החלטות קוביה — כולן נכונות</p>`;
    }
    return `<div class="worst cube-errs"><h3>החלטות קוביה</h3><ul>` + errs.map(c =>
      `<li class="${c.grade.cls}">תור ${c.turn} · ${c.grade.label} · עלות <span class="sc" dir="ltr">${c.error.toFixed(2)}</span> נק'<br>${c.explanation}</li>`
    ).join("") + `</ul><p class="note">${cubes.length} החלטות קוביה נמדדו</p></div>`;
  }

  function overallText(avg) {
    if (avg >= 95) return "רמת אלוף";
    if (avg >= 85) return "משחק מצוין";
    if (avg >= 70) return "משחק טוב מאוד";
    if (avg >= 55) return "יש לאן להשתפר";
    return "כדאי להתאמן";
  }

  function showModal(html) { $("#modal-backdrop").classList.remove("end", "solo", "duel", "draw"); $("#modal").innerHTML = html; $("#modal-backdrop").hidden = false; }
  function hideModal() { $("#modal-backdrop").hidden = true; }

  /* ---------- כפתורי i: הסבר שנפתח רק כשמבקשים ----------
     כל כפתור עם data-info פותח חלון קטן מעל כל השאר (גם מעל גיליון או מודאל).
     תוכן קבוע יושב ב-<template id="info-KEY"> ב-HTML, ותוכן שתלוי בנתונים — כאן. */
  const INFO = {
    ranks: { t: "איך עולים בדרגה", h: () => rankHowHtml() },
    lobby: { t: "הזמנה למשחק", h: () => `<p>בחרו סוג ואורך משחק ושלחו לחבר את הקישור. מי שנכנס דרכו נשמר אצלכם בחברים.</p>
      <p>${netConfigured() ? "המשחק עובר דרך האינטרנט, אז אפשר לשחק מכל מקום."
        : "מצב מקומי: עובד בין לשוניות באותו דפדפן. לחיבור דרך האינטרנט צריך חיבור רשת פעיל."}</p>` },
    variant: { t: "סוג משחק", h: () => `<p><b>רגיל:</b> ${VARIANT_NOTE.regular}</p><p><b>טורקי:</b> ${VARIANT_NOTE.turkish.replace(/^טורקי: /, "")}</p>` },
    pr: { t: "מה זה PR", h: () => `<p>PR הוא הסולם התחרותי המקובל: סך הנקודות שאבדו בטעויות, לחלק למספר ההחלטות. ככל שנמוך יותר, טוב יותר.</p>
      <ul><li>מתחת ל-2.5: רמה עולמית</li><li>2.5–5: מצוין</li><li>5–7.5: מומחה</li><li>7.5–12.5: מתקדם</li><li>12.5–17.5: בינוני</li><li>17.5–22.5: חובב</li><li>מעל 22.5: מתחיל</li></ul>
      ${Stats.d.decisions ? `<p>נמדד אצלך על ${num(Stats.d.decisions)} החלטות, מהלכים וקוביה.</p>` : ""}` },
    timer: { t: "טיימר מול המחשב", h: () => `<p>הזמן לכל תור כשמשחקים מול המחשב. מול חבר יש תמיד 60 שניות לתור.</p>` },
    livecoach: { t: "מאמן מול חבר", h: () => `<p>ציון אחרי כל מהלך במשחק מול חבר. רק אתה רואה אותו.</p>` },
    features: { t: "מה יש פה?" },
    credits: { t: "קרדיטים" },
    privacy: { t: "פרטיות" },
    terms: { t: "תנאי שימוש" },
  };
  const infoBtn = (k, label) => `<button type="button" class="info-btn" data-info="${k}" aria-label="הסבר: ${label}">${ic("info")}</button>`;
  let infoFrom = null;
  function openInfo(key, from) {
    const it = INFO[key];
    if (!it) return;
    const tpl = document.getElementById("info-" + key);
    $("#info-title").textContent = it.t;
    $("#info-body").innerHTML = it.h ? it.h() : tpl ? tpl.innerHTML : "";
    infoFrom = from || null;
    $("#info-backdrop").classList.remove("closing");
    $("#info-backdrop").hidden = false;
    $("#info-box").scrollTop = 0;                     // חלון ארוך נפתח מההתחלה
    $("#info-close").focus({ preventScroll: true });
    Analytics.track("info_open", { k: key });
  }
  function closeInfo() {
    const bd = $("#info-backdrop");
    if (Fx.ok() && !bd.hidden) {
      bd.classList.add("closing");
      setTimeout(() => { bd.classList.remove("closing"); bd.hidden = true; }, 200);
    } else bd.hidden = true;
    if (infoFrom && infoFrom.isConnected) infoFrom.focus();
    infoFrom = null;
  }
  /* בשלב הלכידה: כפתור בתוך שורה או תווית לא מפעיל גם את מה שסביבו */
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-info]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    openInfo(b.dataset.info, b);
  }, true);
  $("#info-close").onclick = closeInfo;
  $("#info-backdrop").addEventListener("click", e => { if (e.target.id === "info-backdrop") closeInfo(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#info-backdrop").hidden) { e.stopPropagation(); closeInfo(); } }, true);

  /* סיכום המשחק הנוכחי (להבדיל ממסך הסטטיסטיקות המצטברות) */
  function showStatsModal() {
    hideSheet(); hideToast();
    const sum = fullSummary();
    showModal(`<h2>סיכום ביניים</h2>${summaryHtml(sum)}
      <div class="actions"><button class="pill-btn wide gold" id="m-close">המשך משחק</button></div>`);
    $("#m-close").onclick = hideModal;
  }

  function gameOver(winColor, reason) {
    /* באונליין התוצאה נקבעת פעם אחת — הודעה שהגיעה גם בדופק לא נספרת שוב */
    if (Game.mode === "online" && Game.net && Game.net.result) return;
    Game.gen++;                       // עוצר אנימציה של מהלך שעוד רצה ברקע
    Game.phase = "over";
    Game.dice = [];
    stopTimer();
    clearTimeout(Game.rollTimer);
    updateButtons();
    hideToast();
    render();
    updateWinBar();
    updateGammonStrip(0);
    /* פרישה נספרת כניצחון רגיל, בלי לבדוק את הלוח */
    const kind = (reason === "resign" || reason === "cube-drop" || reason === "abandon") ? 1 : winKind(Game.state, winColor);
    const points = kind * Game.cube;  // סוג ניצחון × קוביית הכפלה
    const kindTxt = reason === "resign"
      ? (winColor === Game.me ? `${Game.oppName} פרש מהמשחק` : "פרשת מהמשחק")
      : reason === "abandon"
      ? (winColor === Game.me ? (Game.net && Game.net.foul ? "מהלך לא חוקי של היריב — הניצחון שלך" : `${Game.oppName} עזב ולא חזר — הניצחון שלך`) : "לא חזרת למשחק בזמן — נרשם כהפסד")
      : { 1: "ניצחון רגיל", 2: "מארס — ניצחון כפול", 3: "מארס טורקי — ניצחון משולש" }[kind];
    const sum = fullSummary();
    if (sum.pr) { Stats.add("eqLost", sum.pr.lost); Stats.add("decisions", sum.pr.decisions); }
    if (sum.kinds && sum.kinds.total) {
      const kd = Stats.d.kinds || (Stats.d.kinds = {});
      for (const k of Object.keys(KIND_NAME)) {
        if (!sum.kinds[k]) continue;
        kd[k] = (kd[k] || 0) + sum.kinds[k];
        kd[k + "Loss"] = (kd[k + "Loss"] || 0) + sum.kinds[k + "Loss"];
        kd.total = (kd.total || 0) + sum.kinds[k];
      }
      const one = {};
      for (const k of Object.keys(KIND_NAME)) if (sum.kinds[k]) { one[k] = sum.kinds[k]; one[k + "Loss"] = sum.kinds[k + "Loss"]; }
      const rec = Array.isArray(Stats.d.kindsRecent) ? Stats.d.kindsRecent : [];
      rec.push(one);
      Stats.d.kindsRecent = rec.slice(-RECUR_GAMES);
    }

    /* רישום התוצאה לסטטיסטיקה המצטברת. הפילוח לפי רמת קושי נוגע רק
       למשחקים מול המחשב; משחקים מול חבר נספרים בנפרד. */
    const won = winColor === Game.me;
    Analytics.track("game_end", { won, level: Game.level, kind, variant: Game.variant, mode: Game.mode, turns: Game.log.length, avgScore: sum.count ? sum.avg : null,
      pr: sum.pr ? sum.pr.pr : null, dec: sum.pr ? sum.pr.decisions : 0, reason: reason || null,
      ctx: Game.academy ? "academy" : Game.daily ? "daily" : Game.challenge ? "challenge" : null,
      opp: Game.mode === "online" && Game.net && UUID_RE.test(Game.net.theirPid || "") ? Game.net.theirPid : undefined,
      sec: Math.round(Math.max(0, Date.now() - (Game.startedAt || Date.now())) / 1000) });
    const online = Game.mode === "online";
    const lvl = online ? { g: 0, w: 0 }
      : (Stats.d.byLevel[Game.level] || (Stats.d.byLevel[Game.level] = { g: 0, w: 0 }));
    Stats.add("games");
    Stats.add("playMs", Math.max(0, Date.now() - Game.startedAt));
    if (online) Stats.add("onlineGames");
    lvl.g++;

    /* מאזן אישי מול כל יריב מקוון, לפי שמו — סופר גם משחקים וגם נקודות
       (מארס = 2, מארס טורקי = 3), כדי שהמאזן ישקף את שיטת הניקוד */
    let rv = null;
    if (online && Game.oppName) {
      rv = Rival.record(won ? "w" : "l", points, kind, reason);
      if (rv.counted) logVsGame(Game.oppName, won ? points : 0, won ? 0 : points);
    }
    if (won) {
      Stats.add("wins"); lvl.w++;
      Stats.add("pointsWon", points);
      if (online) Stats.add("onlineWins");
      Stats.d.winKind[kind] = (Stats.d.winKind[kind] || 0) + 1;
      Stats.d.streak = Math.max(0, Stats.d.streak) + 1;
      Stats.d.bestStreak = Math.max(Stats.d.bestStreak, Stats.d.streak);
    } else {
      Stats.add("losses");
      Stats.add("pointsLost", points);
      Stats.d.lossKind[kind] = (Stats.d.lossKind[kind] || 0) + 1;
      Stats.d.streak = 0;
    }
    if (sum.count) {
      if (Stats.d.bestGame == null || sum.avg > Stats.d.bestGame) Stats.d.bestGame = sum.avg;
      if (Stats.d.worstGame == null || sum.avg < Stats.d.worstGame) Stats.d.worstGame = sum.avg;
    }
    Stats.save();

    if (won) {
      kind >= 2 ? Sfx.bigWin() : Sfx.win();
      Fx.celebrate(kind);
    } else Sfx.lose();                 // בהפסד: בלי קונפטי ובלי רעידות
    const rec = online ? (Stats.d.vs || {})[Game.oppName] : null;
    Game.lastResult = { won, kindTxt, points, sum, online, rec, kind, reason: reason || "", rv,
      close: !won && kind === 1 && !reason && pipCount(Game.state, Game.me) <= 20 };
    if (online) Game.lastResult.bt = battleData();
    if (Game.match) {
      if (won) Game.match.my += points; else Game.match.their += points;
      Game.lastResult.match = Object.assign({}, Game.match);
      Game.lastResult.matchWon = matchOver() ? Game.match.my >= Game.match.len : null;
    }
    Game.lastResult.rank = rankGame({ won, kind, reason, sum, online });
    renderMatchChip();
    if (online && Game.net) {
      Game.net.result = { w: winColor, reason: reason || "", coach: coachBrief(sum) };
      saveOnlineSession();
      netPing();
    }
    status(won ? "ניצחת!" : `${Game.oppName} ניצח`);
    if (cpuSaveable()) cpuClear();
    showGameOverModal();
    if (CoachOnboard.needed()) setTimeout(() => CoachOnboard.start(), 600);
  }

  /* תקציר המאמן שנשלח ליריב בסוף משחק: הציון והטעות הגדולה ביותר */
  function coachBrief(sum) {
    let worst = null;
    for (const r of Game.ratings) {
      if (r.forced || r.score == null) continue;
      if (!worst || r.score < worst.score) worst = { score: r.score, dice: r.dice, turn: r.turn };
    }
    return { avg: sum.count ? sum.avg : null, count: sum.count || 0, worst: worst && worst.score < 100 ? worst : null,
             pr: sum.pr ? sum.pr.pr : null };      // ה-PR של השולח — לבדיקת "יריב רציני" בראנק
  }

  function coachCompareHtml() {
    const r = Game.lastResult;
    if (!r || !r.online) return "";
    const mine = coachBrief(r.sum);
    const theirs = Game.net && Game.net.theirCoach;
    const n = v => v == null ? "—" : v;
    const worstTxt = (w, who) => w
      ? `<li><b>${who}</b>: תור ${w.turn}, <span dir="ltr">${w.dice[0]}-${w.dice[1]}</span> · ציון ${w.score}</li>` : "";
    const lead = theirs && mine.avg != null && theirs.avg != null
      ? (mine.avg > theirs.avg ? "שיחקת טוב יותר " + ic("biceps-flexed") : mine.avg < theirs.avg ? `${escapeHtml(Game.oppName)} שיחק טוב יותר` : "שיחקתם בדיוק באותה רמה")
      : "";
    const better = (a, b) => a != null && b != null && a > b ? " lead" : "";
    const ta = theirs ? theirs.avg : null;
    return `<div class="coach-vs" id="m-coach">
        <div class="cv-title">ציון המאמן${lead ? ` · ${lead}` : ""}</div>
        <div class="cv-row">
          <div class="cv-side${better(mine.avg, ta)}"><span class="cv-n">${n(mine.avg)}</span><span class="cv-nm">${escapeHtml(Profiles.active().name)}</span></div>
          <span class="cv-vs">מול</span>
          <div class="cv-side${better(ta, mine.avg)}"><span class="cv-n">${theirs ? n(theirs.avg) : "…"}</span><span class="cv-nm">${escapeHtml(Game.oppName)}</span></div>
        </div>
        ${(mine.worst || (theirs && theirs.worst)) ? `<ul class="cv-worst"><li class="cv-cap">הטעות הגדולה במשחק</li>
          ${worstTxt(mine.worst, "שלך")}${theirs ? worstTxt(theirs.worst, `של ${escapeHtml(Game.oppName)}`) : ""}</ul>` : ""}
      </div>`;
  }

  function refreshCoachCompare() {
    const el = $("#m-coach");
    if (el) el.outerHTML = coachCompareHtml();
  }

  /* ---------- ראנקים ----------
     המנוע ב-js/rank.js. כאן: חיבור למשחק, שמירה בפרופיל ותצוגה בסיום. */
  function newGid() {
    const a = new Uint8Array(8); crypto.getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  function rankSt(prof) {
    const p = prof || Profiles.active();
    if (!p.rank || p.rank.v !== 1) p.rank = Rank.blank();   // פרופיל ישן: מתחילים Placement, שום דבר לא נמחק
    const st = p.rank;
    /* פעם אחת לכל פרופיל, כשהפרסים נכנסו: מה שהשחקן כבר משתמש בו
       נשאר פתוח אצלו, גם אם זה עכשיו פרס של דרגה */
    if (!st.rw) {
      st.keep = [];
      let dice = "", board = "";
      try { dice = localStorage.getItem("shesh-besh-dice") || ""; board = localStorage.getItem("shesh-besh-board") || ""; } catch (_) {}
      for (const [t, id] of [["dice", dice], ["board", board], ["avatar", p.avatar]])
        if (id && Rank.rewardDiv(t, id) >= 0) st.keep.push(t + ":" + id);
      st.rw = 1;
      Profiles.save();
    }
    return st;
  }

  /* ---------- פרסים: שמות, נעילה ומראה ---------- */
  const REWARD_KIND = { dice: "קוביות", board: "לוח", avatar: "אווטאר", frame: "מסגרת", name: "שם", checkers: "חיילים", avbg: "רקע לאווטאר" };
  const REWARD_NAME = {
    "dice:red": "קוביות אדומות", "dice:blue": "קוביות כחולות", "dice:green": "קוביות ירוקות",
    "dice:purple": "קוביות סגולות", "dice:orange": "קוביות כתומות", "dice:greenwhite": "קוביות ירוק-לבן",
    "dice:gold": "קוביות זהב", "dice:neon": "קוביות ניאון", "dice:marble": "קוביות שיש",
    "dice:glass": "קוביות זכוכית", "dice:crystal": "קוביות קריסטל", "dice:goldmetal": "קוביות זהב מתכתי", "dice:fire": "קוביות אש",
    "board:beach": "לוח חוף תל אביב", "board:damascus": "לוח דמשקאי", "board:desert": "לוח שקיעה במדבר",
    "board:neon": "לוח מועדון ניאון", "board:stadium": "לוח אצטדיון", "board:crystal": "לוח קריסטל", "board:legend": "לוח אגדה",
    "frame:bronze": "מסגרת ברונזה", "frame:silver": "מסגרת כסף", "frame:gold": "מסגרת זהב", "frame:platinum": "מסגרת פלטינום",
    "frame:diamond": "מסגרת יהלום", "frame:master": "מסגרת מאסטר", "frame:legend": "מסגרת אגדה",
    "name:gold": "שם בכיתוב זהב", "name:shimmer": "שם בזהב נוצץ",
    "checkers:redcream": "חיילים אדום-שמנת", "checkers:blueivory": "חיילים כחול-שנהב", "checkers:jade": "חיילי ירקן",
    "checkers:marble": "חיילי שיש", "checkers:metal": "חיילים כסף-זהב", "checkers:blackgold": "חיילים שחור-זהב",
    "avbg:sunrise": "רקע זריחה", "avbg:stars": "רקע כוכבים",
  };
  function rewardName(t, id) {
    if (t === "avatar") return "אווטאר " + (AV[id] ? AV[id].name : "מיוחד");
    return REWARD_NAME[t + ":" + id] || REWARD_KIND[t] || id;
  }
  /* פריטים שכבר בנויים (השאר יתווספו בשלבים הבאים) */
  const FRAME_IDS = ["bronze", "silver", "gold", "platinum", "diamond", "master", "legend"];
  const NAME_IDS = ["gold", "shimmer"];
  const AVBG_IDS = ["sunrise", "stars"];
  const CHECKER_IDS = ["redcream", "blueivory", "jade", "marble", "metal", "blackgold"];
  const CK_KEY = "shesh-besh-checkers";
  /* צבע חיילים אישי; ריק = הצבעים של ערכת הלוח */
  function setCheckers(v) {
    if (!CHECKER_IDS.includes(v) || !hasItem("checkers", v)) v = "";
    if (v) document.body.dataset.checkers = v; else delete document.body.dataset.checkers;
    try { localStorage.setItem(CK_KEY, v); } catch (_) {}
  }
  function rewardReady(t, id) {
    if (t === "dice") return DICE_STYLES.includes(id);
    if (t === "board") return BOARD_IDS.includes(id);
    if (t === "avatar") return !!AV[id];
    if (t === "frame") return FRAME_IDS.includes(id);
    if (t === "name") return NAME_IDS.includes(id);
    if (t === "checkers") return CHECKER_IDS.includes(id);
    if (t === "avbg") return AVBG_IDS.includes(id);
    return false;
  }
  const hasItem = (t, id, prof) => Rank.has(rankSt(prof), t, id);
  const lockText = (t, id) => Rank.divName(Rank.rewardDiv(t, id));

  /* המראה האישי: מסגרת ושם מעוצב. נשמר בפרופיל; פריט שעוד לא נפתח מתעלמים ממנו */
  function myLook(prof) {
    const p = prof || Profiles.active();
    const L = p.look || {};
    return { frame: L.frame && hasItem("frame", L.frame, p) ? L.frame : "", name: L.name && hasItem("name", L.name, p) ? L.name : "",
             bg: L.bg && hasItem("avbg", L.bg, p) ? L.bg : "" };
  }
  function setLook(k, v) {
    const p = Profiles.active();
    p.look = Object.assign({}, p.look, { [k]: v });
    Profiles.save();
    applyMyLook();
  }
  const frameCls = f => FRAME_IDS.includes(f) ? " fr-" + f : "";
  const nameCls = n => NAME_IDS.includes(n) ? " nm-" + n : "";
  function applyMyLook() {
    const L = myLook();
    const av = $("#who-av"), nm = $("#who-name");
    if (av) { av.className = av.className.replace(/\s?fr-\w+/g, "") + frameCls(L.frame); setAv(av, Profiles.active().avatar, undefined, L.bg); }
    if (nm) { nm.className = nm.className.replace(/\s?nm-\w+/g, "") + nameCls(L.name); }
  }
  /* אחרי החלפת פרופיל או ירידה בשיא (לא אמור לקרות) — קוביות ולוח נעולים חוזרים לברירת המחדל */
  function enforceLooks() {
    const d = document.body.dataset.dice, b = document.body.dataset.board;
    if (d && !hasItem("dice", d)) setDiceStyle("classic");
    if (b && !hasItem("board", b)) setBoardTheme("cafe");
    const c = document.body.dataset.checkers;
    if (c && !hasItem("checkers", c)) setCheckers("");
    syncLockUi();
  }
  /* מנעולים בהגדרות: כפתור נעול מראה את הדרגה שפותחת אותו */
  function syncLockUi() {
    for (const [seg, t] of [["#dice-seg", "dice"], ["#board-seg", "board"]]) {
      const host = $(seg);
      if (!host) continue;
      /* קודם מה שאפשר לבחור, אחר כך הנעולים לפי הדרגה שפותחת אותם */
      if (!host.dataset.ord) [...host.children].forEach((b, i) => b.dataset.ord = i), host.dataset.ord = "1";
      const key = b => hasItem(t, b.dataset.v) ? -1000 + +b.dataset.ord : Rank.rewardDiv(t, b.dataset.v) * 100 + +b.dataset.ord;
      [...host.children].sort((a, b) => key(a) - key(b)).forEach(b => host.appendChild(b));
      [...host.children].forEach(b => {
        const locked = !hasItem(t, b.dataset.v);
        b.classList.toggle("locked", locked);
        b.setAttribute("aria-disabled", locked ? "true" : "false");
        let l = b.querySelector(".lock-tag");
        if (locked && !l) { l = document.createElement("small"); l.className = "lock-tag"; b.appendChild(l); }
        if (l) { l.hidden = !locked; l.innerHTML = locked ? ic("lock") + " " + lockText(t, b.dataset.v) : ""; }
      });
    }
    renderLookRows();
  }
  /* שורות "מסגרת" ו"שם" בהגדרות */
  function renderLookRows() {
    const L = myLook();
    const fr = $("#frame-seg"), nm = $("#name-seg"), ck = $("#ck-seg"), ab = $("#avbg-seg");
    if (ab) {
      const me = Profiles.active().avatar, face = AV[me] ? me : "player";
      ab.innerHTML = [["", "רגיל"], ...AVBG_IDS.map(b => [b, REWARD_NAME["avbg:" + b].replace("רקע ", "")])].map(([b, lbl]) => {
        const ok = !b || hasItem("avbg", b);
        return `<button data-v="${b}" class="${L.bg === b ? "on" : ""}${ok ? "" : " locked"}" aria-disabled="${!ok}">
          <span class="avbg-sw drawn" aria-hidden="true">${avatarHtml(face, undefined, b)}</span>${lbl}${ok ? "" : `<small class="lock-tag">${ic("lock")} ${lockText("avbg", b)}</small>`}</button>`;
      }).join("");
    }
    const curCk = document.body.dataset.checkers || "";
    if (ck) ck.innerHTML = [`<button data-v="" class="${curCk ? "" : "on"}"><span class="ck-sw" aria-hidden="true">${ic("dice-5")}</span>לפי הלוח</button>`].concat(CHECKER_IDS.map(c => {
      const ok = hasItem("checkers", c);
      return `<button data-v="${c}" class="${curCk === c ? "on" : ""}${ok ? "" : " locked"}" aria-disabled="${!ok}">
        <span class="ck-sw" data-checkers="${c}" aria-hidden="true"><i class="checker w"></i><i class="checker b"></i></span>${REWARD_NAME["checkers:" + c].replace(/^חיילי[ם]? /, "")}${ok ? "" : `<small class="lock-tag">${ic("lock")} ${lockText("checkers", c)}</small>`}</button>`;
    })).join("");
    if (fr) fr.innerHTML = [`<button data-v="" class="${L.frame ? "" : "on"}">בלי</button>`].concat(FRAME_IDS.map(f => {
      const ok = hasItem("frame", f);
      return `<button data-v="${f}" class="${L.frame === f ? "on" : ""}${ok ? "" : " locked"}" aria-disabled="${!ok}">
        <span class="fr-sw fr-${f}" aria-hidden="true"></span>${REWARD_NAME["frame:" + f].replace("מסגרת ", "")}${ok ? "" : `<small class="lock-tag">${ic("lock")} ${lockText("frame", f)}</small>`}</button>`;
    })).join("");
    if (nm) nm.innerHTML = [`<button data-v="" class="${L.name ? "" : "on"}">רגיל</button>`].concat(NAME_IDS.map(n => {
      const ok = hasItem("name", n);
      return `<button data-v="${n}" class="${L.name === n ? "on" : ""}${ok ? "" : " locked"}" aria-disabled="${!ok}">
        <span class="nm-${n}">${escapeHtml(Profiles.active().name)}</span><small class="look-cap">${n === "gold" ? "זהב" : "זהב נוצץ"}</small>${ok ? "" : `<small class="lock-tag">${ic("lock")} ${lockText("name", n)}</small>`}</button>`;
    })).join("");
  }
  /* פעם אחת במכשיר, אחרי העדכון: למה פריטים מסוימים נעולים פתאום */
  const RW_INTRO_KEY = "shesh-besh-rw-intro";
  function rewardsIntro() {
    try { if (localStorage.getItem(RW_INTRO_KEY)) return; } catch (_) { return; }
    setTimeout(() => {
      if (document.body.dataset.screen !== "home") return;
      /* בביקור הראשון — בלי הודעות. מי שעוד לא שיחק יראה אותה אחרי המשחק הראשון */
      if (!(Stats.d.games > 0)) return;
      try { if (localStorage.getItem(RW_INTRO_KEY)) return; localStorage.setItem(RW_INTRO_KEY, "1"); } catch (_) { return; }
      snack("חדש: פרסי דרגה — עולים בדרגה ופותחים קוביות, לוחות, חיילים ואווטארים. מה שבחרתם עד עכשיו נשאר אצלכם.", 7000, "top", "gift");
    }, 900);
  }
  function lockedSnack(t, id) {
    snack(`${rewardName(t, id)} — זמין מדרגת ${lockText(t, id)}`, 3500, null, "lock");
  }

  /* פרסים חדשים אחרי משחק: הודעה, ומסגרת/שם חדשים נלבשים אוטומטית */
  function grantUnlocks(peak0) {
    const st = rankSt();
    const list = Rank.unlocksBetween(peak0, Rank.peakOf(st)).filter(x => rewardReady(x.t, x.id));
    if (!list.length) return null;
    const p = Profiles.active();
    const fr = list.filter(x => x.t === "frame").pop(), nm = list.filter(x => x.t === "name").pop(), bg = list.filter(x => x.t === "avbg").pop();
    if (fr || nm || bg) { p.look = Object.assign({}, p.look, fr ? { frame: fr.id } : {}, nm ? { name: nm.id } : {}, bg ? { bg: bg.id } : {}); Profiles.save(); applyMyLook(); }
    Analytics.track("rank_reward", { n: list.length, d: Rank.peakOf(st) });
    syncLockUi();
    return list.map(x => ({ t: x.t, id: x.id }));
  }
  const LEVEL_ORDER = ["easy", "medium", "hard", "champion"];
  /* הרמה הנמוכה ביותר שהתקרה שלה מעל הדיוויז'ן הנוכחי */
  function levelAbove(d) { return LEVEL_ORDER.find(l => Rank.cfg.levelCap[l] > d) || null; }

  function rankGame({ won, kind, reason, sum, online }) {
    const st = rankSt();
    if (st.open && st.open.id === Game.gid) delete st.open;     // המשחק הסתיים — כבר לא "פתוח"
    const peak0 = Rank.peakOf(st);
    const g = {
      id: Game.gid, kind: online ? "friend" : "cpu", level: Game.level, variant: Game.variant,
      practice: !!(Game.academy || Game.daily || Game.challenge), reason: reason || "",
      pr: sum.pr ? sum.pr.pr : null, decisions: sum.pr ? sum.pr.decisions : 0,
      won, winKind: kind, now: Date.now(),
    };
    let res;
    if (online) {
      const pid = Game.net && Game.net.theirPid;
      g.unverified = !(Game.net && Game.net.sd);
      g.oppKey = pid || "n:" + (Game.oppName || "");
      g.oppName = Game.oppName || "";
      const rk = theirRk();
      g.oppDiv = rk == null ? null : rk;
      const tc = Game.net && Game.net.theirCoach;      // לפעמים הסיכום של היריב מגיע לפני הסיום אצלי
      if (tc && tc.pr != null) g.oppPr = tc.pr;
      /* בלי מזהה שרת של היריב עוד אין עם מי להצליב את התוצאה. הוא יכול
         להגיע בהודעת "pid" מאוחרת; אם לא יגיע — המשחק יפוג אחרי יומיים */
      res = Rank.queue(st, g);
      /* קצר מדי בשבילי, אבל אולי לא בשביל החבר: מדווחים בכל זאת כדי שאצלו
         המשחק יאושר. אצלי הוא לא נספר */
      if (res.why === "short" && UUID_RE.test(g.oppKey)) reportOnly(g);
      if (res.pending) {
        setTimeout(() => verifyRank(g.id), 400);
        if (socialPid()) netSend({ t: "pid", pid: socialPid(), rk: myRk() });
      }
    } else {
      res = Rank.apply(st, g);
      if (res.ranked) {
        if (res.event === "placed") Analytics.track("rank_placed", { d: res.after.d });
        else if (res.event === "up" || res.event === "rank-up") Analytics.track("rank_up", { d: res.after.d, kind: g.kind });
        else if (res.event === "cap") Analytics.track("rank_cap", { level: g.level });
      }
    }
    if (res.ranked && !res.pending) { res.unlocks = grantUnlocks(peak0); queueCele(res); }
    Profiles.save();
    publishRank();
    res.level = g.level;
    return res;
  }

  /* ---------- אימות משחק מול חבר בשרת ----------
     כל צד מדווח את התוצאה. מי שדיווח ראשון מקבל "waiting" ובודק שוב
     כמה פעמים בדקות הקרובות; אם האפליקציה נסגרה — הבדיקה בפתיחה הבאה. */
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const VERIFY_WAIT = [2, 4, 8, 15, 30, 60];
  function verifyRank(id, attempt = 0) {
    const pe = rankSt().pending.find(p => p.id === id);
    if (!pe || !UUID_RE.test(pe.oppKey || "")) return;
    const again = () => { if (attempt < VERIFY_WAIT.length) setTimeout(() => verifyRank(id, attempt + 1), VERIFY_WAIT[attempt] * 1000); };
    Social.reportGame({ id, opp: pe.oppKey, won: pe.won, kind: pe.winKind, pr: pe.pr })
      .then(r => { if (!settleRank(r) && r && r.status === "waiting") again(); })
      .catch(again);
  }

  function reportOnly(g, attempt = 0) {
    Social.reportGame({ id: g.id, opp: g.oppKey, won: g.won, kind: g.winKind, pr: g.pr })
      .catch(() => { if (attempt < 3) setTimeout(() => reportOnly(g, attempt + 1), [3, 10, 30][attempt] * 1000); });
  }

  /* תשובת השרת על משחק ממתין: ok → הנקודות נכנסות; mismatch → נמחק */
  function settleRank(r) {
    if (!r || (r.status !== "ok" && r.status !== "mismatch")) return null;
    const st = rankSt();
    const pe = st.pending.find(p => p.id === r.game);
    if (!pe) return null;
    let res;
    if (r.status === "ok") {
      const peak0 = Rank.peakOf(st);
      res = Rank.commit(st, r.game, typeof r.opp_pr === "number" ? { oppPr: r.opp_pr } : null);
      if (res && res.ranked) { res.unlocks = grantUnlocks(peak0); queueCele(res); }
      if (res && res.ranked) {
        Analytics.track("rank_verified", { total: res.total });
        if (res.event === "placed") Analytics.track("rank_placed", { d: res.after.d });
        else if (res.event === "up" || res.event === "rank-up") Analytics.track("rank_up", { d: res.after.d, kind: "friend" });
      }
    } else {
      st.pending = st.pending.filter(p => p.id !== r.game);
      res = { ranked: false, why: "mismatch" };
      Analytics.track("rank_mismatch");
    }
    if (!res) return null;
    res.level = pe.level;
    Profiles.save();
    publishRank();
    /* מסך הסיום של אותו משחק עדיין פתוח — מחליפים את קטע הדירוג במקום */
    if (Game.lastResult && Game.gid === r.game && Game.phase === "over") {
      Game.lastResult.rank = res;
      if (Game.mode === "online") saveOnlineSession();
      const box = document.querySelector("#modal .rk-end, #modal .rk-skip");
      if (box && !$("#modal-backdrop").hidden) {
        const chip = $("#m-gain");
        box.outerHTML = rankEndHtml(res, !!chip);
        if (chip) { chip.innerHTML = rankGainHtml(res); chip.hidden = !chip.innerHTML; }
        bindRankEnd();
        return res;
      }
    }
    if (res.ranked) snack(`המשחק מול ${pe.oppName || "חבר"} אושר · ${res.total > 0 ? "+" : ""}${res.total} לדירוג${res.unlocks ? ` · פרס חדש: ${res.unlocks.map(x => rewardName(x.t, x.id)).join(", ")}` : ""}`, 5000);
    if (document.body.dataset.screen === "home") { renderRankChip(); setTimeout(maybeCele, 300); }
    return res;
  }

  /* ---------- עזיבה בלי לחזור ----------
     בזמן משחק מול חבר נשמר אצלי "משחק פתוח". אם המשחק נגמר (בכל דרך)
     הרישום נמחק. אם יצאתי ולא חזרתי — כבר אין משחק לחזור אליו — הוא
     נרשם אצלי כהפסד בעזיבה ומדווח לשרת. השרת מאשר רק אם החבר באמת
     קיבל את הניצחון; אחרת המשחק פג אחרי יומיים בלי להשפיע */
  function noteOpenGame() {
    if (Game.mode !== "online" || !Game.net || !Game.net.started || Game.net.result || Game.phase === "over") return;
    if (Game.variant === "turkish" || !Game.net.sd) return;
    const st = rankSt(), pid = Game.net.theirPid || null;
    if (st.open && st.open.id === Game.gid && st.open.oppKey === pid) return;
    if (st.open && st.open.id !== Game.gid) settleOpenGame(st);   // משחק קודם שננטש — נרשם לפני שמתחילים לעקוב אחרי החדש
    const rk = theirRk();
    st.open = { id: Game.gid, sid: Game.net.gid || null, kind: "friend", level: Game.level, variant: Game.variant,
      oppKey: pid, oppName: Game.oppName || "", oppDiv: rk == null ? null : rk, now: Date.now() };
    Profiles.save();
  }
  function settleOpenGame(st) {
    const o = st.open;
    if (!o) return;
    if (Game.mode === "online" && Game.gid === o.id && Game.phase !== "over") return;   // עדיין משחקים
    const s = loadOnlineSession();
    if (s && s.gid === o.sid && !s.result) return;                                        // אפשר עוד לחזור
    delete st.open;
    if (UUID_RE.test(o.oppKey || "")) {
      const g = Object.assign({}, o, { won: false, winKind: 1, reason: "abandon", pr: null, decisions: 0, practice: false, now: Date.now() });
      if (Rank.queue(st, g).pending) setTimeout(() => verifyRank(g.id), 400);
    }
    Profiles.save();
  }

  /* משחק חדש באמצע משחק מול המחשב = פרישה מהמשחק הקודם */
  function cpuQuitGame(d) {
    if (!d || !d.gid || (d.turnNumber || 0) < 2) return null;
    let pr = null;
    try { pr = performanceRating(d.ratings || [], d.cubeDecisions || []); } catch (_) {}
    const g = { id: d.gid, kind: "cpu", level: d.level, variant: d.variant, practice: false, reason: "resign",
      pr: pr ? pr.pr : null, decisions: pr ? pr.decisions : 0, won: false, winKind: 1, now: Date.now() };
    return g;
  }
  function chargeCpuQuit(d) {
    const g = cpuQuitGame(d);
    if (!g) return null;
    const res = Rank.apply(rankSt(), g);
    if (res.ranked) { Profiles.save(); publishRank(); }
    return res;
  }

  /* לפני שמשחק חדש מוחק משחק פתוח מול המחשב: אומרים כמה זה יעלה ומבקשים אישור */
  function confirmNewCpu(anchor, go) {
    const g = cpuQuitGame(loadCpuSession());
    const cost = g ? Rank.quitCost(rankSt(), g) : 0;
    if (!cost) return go();
    inlineConfirm(anchor, `יש לך משחק פתוח מול המחשב. משחק חדש ייחשב פרישה ממנו: ${signed(cost)} נקודות דירוג. להתחיל?`, go);
    const c = anchor.parentNode.querySelector(".inline-confirm");
    if (c && c.scrollIntoView) c.scrollIntoView({ block: "nearest" });
  }
  /* כמה תעלה פרישה מהמשחק שעל הלוח, כטקסט לשאלת האישור */
  function quitCostText() {
    const online = Game.mode === "online";
    if (Game.academy || Game.daily || Game.challenge || (online && !(Game.net && Game.net.sd))) return "";
    const cost = Rank.quitCost(rankSt(), { kind: online ? "friend" : "cpu", level: Game.level, variant: Game.variant, pr: null, decisions: 0 });
    return cost ? ` ${signed(cost)} נקודות דירוג.` : "";
  }

  /* בפתיחה ובחזרה לבית: משחקים שנשארו ממתינים */
  let rankChecking = false;
  async function checkPendingRanks() {
    const st = rankSt();
    settleOpenGame(st);
    const n0 = st.pending.length;
    Rank.expire(st);
    if (st.pending.length !== n0) Profiles.save();
    const ids = st.pending.filter(p => UUID_RE.test(p.oppKey || "")).map(p => p.id).slice(0, 20);
    if (!ids.length || rankChecking) return;
    rankChecking = true;
    try {
      const list = await Social.checkReports(ids);
      for (const r of Array.isArray(list) ? list : []) {
        if (r && r.status === "none") verifyRank(r.game);   // הדיווח שלי לא הגיע לשרת — שולחים שוב
        else settleRank(r);
      }
    } catch (_) {}
    rankChecking = false;
  }

  /* הדרגה שחברים רואים: נשלחת לשרת כשהיא משתנה (פעם אחת לכל פתיחה לפחות) */
  let rankPubKey = null, rankPubT = 0;
  function publishRank() {
    clearTimeout(rankPubT);
    rankPubT = setTimeout(() => {
      const st = rankSt();
      const d = st.placed ? st.d : -1;
      const key = d + ":" + st.season + ":" + socialPid();
      if (key === rankPubKey || !socialPid()) return;
      Social.setRank(d, st.season).then(() => { rankPubKey = key; }).catch(() => {});
    }, 1200);
  }

  /* הדרגה שלי ושל היריב, כפי שעוברות ברשת: מספר דיוויז'ן, או ‎-1 לפני דירוג */
  const myRk = () => { const st = rankSt(); return st.placed ? st.d : -1; };
  const netRk = v => Number.isInteger(v) && v >= -1 && v <= Rank.top() ? v : null;
  /* מסגרת ושם של היריב — רק מזהים מוכרים נכנסים לדף */
  const netLook = v => v && typeof v === "object"
    ? { frame: FRAME_IDS.includes(v.frame) ? v.frame : "", name: NAME_IDS.includes(v.name) ? v.name : "", bg: AVBG_IDS.includes(v.bg) ? v.bg : "" } : null;
  function theirRk() {
    const n = Game.net;
    if (!n) return null;
    if (n.theirRk != null) return n.theirRk >= 0 ? n.theirRk : null;
    const f = n.theirPid && Social.friends().find(x => x.id === n.theirPid);
    return f ? friendRk(f) : null;
  }
  const friendRk = f => f && f.rank && Number.isInteger(f.rank.d) && f.rank.d >= 0 && f.rank.d <= Rank.top() ? f.rank.d : null;

  let badgeSeq = 0;
  function rankBadge(d, size = 44, unranked = false) {
    const o = Rank.rankOf(Math.max(0, d));
    const id = "rkg" + (++badgeSeq);
    const c = unranked ? "#A99B86" : o.rank.color, hi = unranked ? "#D9CDB8" : o.rank.hi;
    const mark = unranked ? `<text x="20" y="28" text-anchor="middle" font-size="16" font-weight="700" fill="#FFF8EC">?</text>`
      : o.rank.id === "legend" ? `<path d="M11 27 L13 16 L17 21 L20 13 L23 21 L27 16 L29 27 Z" fill="#FFF8EC"/>`
      : o.rank.id === "master" ? `<path d="M20 12 L22.6 18.6 L29.5 19 L24.2 23.4 L26 30 L20 26.3 L14 30 L15.8 23.4 L10.5 19 L17.4 18.6 Z" fill="#FFF8EC"/>`
      : `<text x="20" y="27.5" text-anchor="middle" font-family="Georgia, serif" font-size="${o.div === 3 ? 11.5 : 13}" font-weight="700" fill="#FFF8EC" letter-spacing=".5">${Rank.roman(o.div)}</text>`;
    return `<svg class="rk-badge" width="${size}" height="${Math.round(size * 1.1)}" viewBox="0 0 40 44" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
      <path d="M20 2 L37 9 V25 C37 33.5 29.5 39.5 20 42 C10.5 39.5 3 33.5 3 25 V9 Z" fill="url(#${id})" stroke="rgba(43,29,20,.35)" stroke-width="1"/>
      <path d="M20 6.5 L33 12 V25 C33 31.5 27.5 36 20 38 C12.5 36 7 31.5 7 25 V12 Z" fill="none" stroke="rgba(255,248,236,.55)" stroke-width="1.2"/>
      ${mark}</svg>`;
  }

  const RANK_WHY = {
    short: "משחקי הדירוג הראשונים צריכים לפחות 15 החלטות — המשחק הזה קצר מדי",
    turkish: "משחקי טורקי עוד לא מדורגים",
    abandon: "משחק שננטש לא נספר לדירוג",
    "easy-placement": "משחקי הדירוג הראשונים נספרים מהרמה הבינונית ומעלה, או מול חבר",
    unverified: "המשחק לא דורג — הקוביות לא אומתו בשרת. ודאו ששניכם מחוברים ובגרסה האחרונה",
    mismatch: "המשחק לא נספר לדירוג — התוצאה שדווחה משני המכשירים לא תאמה",
  };
  const num = v => `<bdi dir="ltr">${v}</bdi>`;
  const signed = v => num((v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v));

  /* פרסים שנפתחו במשחק הזה */
  function unlockHtml(list) {
    if (!list || !list.length) return "";
    return `<div class="rk-unlock" role="status"><b>${ic("gift")} ${list.length > 1 ? "פרסים חדשים" : "פרס חדש"}:</b>
        <ul>${list.map(x => `<li>${rewardName(x.t, x.id)}</li>`).join("")}</ul>
        <button class="pill-btn gold" data-rkprefs>${list.every(x => x.t === "avatar") ? "לבחירת הדמות" : "לבחירה בעיצוב"}</button></div>`;
  }

  /* כמה נקודות דירוג עלו או ירדו — המספר נספר למעלה ב-bindRankEnd */
  function rankGainHtml(res) {
    if (!res || !res.ranked || res.pending || (res.placement && !res.after.placed) || res.event === "placed") return "";
    const v = res.total || 0, abs = Math.abs(v);
    return `<div class="rk-gain ${v > 0 ? "pos" : v < 0 ? "neg" : ""}" data-v="${v}" role="img"
        aria-label="${v > 0 ? `עלו ${abs}` : v < 0 ? `ירדו ${abs}` : "בלי שינוי"} נקודות דירוג">
        <span class="rk-burst" aria-hidden="true">${Array.from({ length: 12 }, (_, k) => `<i style="--a:${k * 30}deg"></i>`).join("")}</span>
        <b class="rk-num" aria-hidden="true">${signed(Fx.ok() ? 0 : v)}</b><small aria-hidden="true">נקודות דירוג</small></div>`;
  }
  /* split: בלי מספר הנקודות — במסך הסיום הוא יושב בשורת הנתונים (rankGainHtml) */
  function rankEndHtml(res, split) {
    if (!res) return "";
    const st = rankSt();
    if (!res.ranked) {
      const t = RANK_WHY[res.why];
      return t ? `<p class="rk-skip">${t}</p>` : "";
    }
    if (res.pending) return `<div class="rk-end rk-pending">${rankBadge(st.d, 34, !st.placed)}
        <p>מאמתים את התוצאה מול ${escapeHtml(Game.oppName || "החבר")}… הנקודות ייכנסו מיד כשהשרת יאשר</p></div>`;

    if (res.placement && !res.after.placed) {
      const dots = Array.from({ length: res.of }, (_, i) => `<i class="${i < res.placement ? "on" : ""}"></i>`).join("");
      return `<div class="rk-end">
          <div class="rk-head">${rankBadge(0, 40, true)}<div class="rk-ttl"><b>משחק דירוג ${num(res.placement + "/" + res.of)}</b>
            <span>${num("PR " + res.gamePr)} במשחק הזה</span><span>${num("PR " + res.rolling)} מתגלגל</span></div></div>
          <div class="rk-dots" aria-hidden="true">${dots}</div>
          <p class="rk-next">אחרי ${res.of} משחקים תקבל דרגה לפי ה-PR המתגלגל</p>
          <button class="rk-info" data-ranks>איך עובדות הדרגות</button></div>`;
    }

    const d = res.after.d, name = Rank.divName(d);
    const lvl = res.level, nextLvl = levelAbove(d);
    let banner = "", action = "";
    if (res.event === "placed") {
      banner = `<p class="rk-banner up">דורגת: <b>${name}</b></p>`;
      if (res.cappedAt != null && nextLvl) banner += `<p class="rk-note">ה-PR שלך מתאים לדרגה גבוהה יותר. משחק ב${LEVEL_NAME[nextLvl]} או מול חבר יקדם אותך הלאה</p>`;
    } else if (res.event === "rank-up") banner = `<p class="rk-banner up big">עלית ל${name}! ${ic("trophy")}</p>`;
    else if (res.event === "up") banner = `<p class="rk-banner up">עלית ל${name}! ${ic("party-popper")}</p>`;
    else if (res.event === "down") banner = `<p class="rk-banner">ירדת ל${name}. משחק טוב אחד מחזיר אותך</p>`;
    else if (res.event === "shield") banner = `<p class="rk-banner">מגן הירידה שמר עליך ב${name}</p>`;
    if (res.parts && res.parts.some(p => p.k === "quit")) banner += `<p class="rk-note">פרישה נספרת כהפסד מלא</p>`;
    if ((res.event === "cap" || res.aboveCap) && nextLvl) {
      banner += `<p class="rk-note">${res.aboveCap ? `הדרגה שלך מעל התקרה של ${LEVEL_NAME[lvl]}, אז המשחק לא הזיז נקודות.`
        : `הגעת לתקרה של ${LEVEL_NAME[lvl]}.`} כדי לעלות ל${Rank.divName(d + 1)}, שחק ב${LEVEL_NAME[nextLvl]}</p>`;
      action = `<button class="pill-btn wide gold rk-go" id="m-rk-next" data-level="${nextLvl}">שחק ב${LEVEL_NAME[nextLvl]}</button>`;
    }
    /* רק כמה נקודות עלו (או ירדו) — בלי הפירוט של למה. המספר נספר למעלה והפס מתמלא */
    const up = res.before.placed && res.before.d < d;      // עלה דרגה במשחק הזה: הפס מתמלא עד הסוף ומתחיל מחדש
    const from = up ? res.before.pts : res.before.placed && res.before.d === d ? res.before.pts : 0;
    const top = d >= Rank.top();
    const full = res.cap != null && d >= res.cap && res.after.pts >= 100 && !top;
    const shieldTxt = res.shield > 0 && res.event !== "shield" ? `<p class="rk-note">מגן ירידה: עוד ${num(res.shield)} ${res.shield === 1 ? "משחק" : "משחקים"}</p>` : "";
    const gain = split ? "" : rankGainHtml(res);
    return `<div class="rk-end${res.event === "up" || res.event === "rank-up" || res.event === "placed" ? " lvl-up" : ""}">
        ${gain}
        <div class="rk-head" data-ranks role="button" tabindex="0" aria-label="${name} — פתח את מסך הדרגות">${rankBadge(d, 44)}<div class="rk-ttl"><b>${name}</b>
          <span>${top ? "הדרגה הגבוהה ביותר" : full ? "הפס מלא — הנקודות שמורות לרמה הבאה" : `${num(res.after.pts + "/100")} · עוד ${num(Math.max(0, 100 - res.after.pts))} ל${Rank.divName(d + 1)}`}</span></div></div>
        <div class="rk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${res.after.pts}" aria-label="התקדמות בדרגה">
          <i style="width:${from}%" data-to="${res.after.pts}" data-wrap="${up ? 1 : 0}"></i></div>
        ${banner}
        ${shieldTxt}
        ${unlockHtml(res.unlocks)}
        ${action}
        ${res.event === "up" || res.event === "rank-up" || res.event === "placed" ? `<button class="pill-btn gold rk-share" data-rkshare>שתף את הדרגה</button>` : ""}
        <button class="rk-info" data-ranks>איך עובדות הדרגות</button>
      </div>`;
  }
  /* ---------- דרגה: שלט הבית, בחירת רמה ומסך הדרגות ---------- */
  /* צבעי הדרגה למסגרות (כרטיס השחקן, השורה במשחק, מסך הדרגות). לא מדורג — אפור */
  function setRankVars(el, st) {
    if (!el) return;
    const r = st.placed ? Rank.rankOf(st.d).rank : null;
    el.style.setProperty("--rk", r ? r.color : "#8E97A8");
    el.style.setProperty("--rk-hi", r ? r.hi : "#C9CED8");
  }
  function renderRankChip(o) {
    const st = o || rankSt();
    const placed = st.placed;
    setRankVars($("#hm-card"), st);
    $("#rc-badge").innerHTML = rankBadge(st.d, 40, !placed);
    $("#rc-name").textContent = placed ? Rank.divName(st.d) : "טרם דורגת";
    $("#rc-fill").style.width = (placed ? st.pts : st.pl.length / Rank.cfg.placementGames * 100) + "%";
    const top = placed && st.d >= Rank.top();
    $("#rc-sub").textContent = !placed ? `משחקי היכרות ${st.pl.length}/${Rank.cfg.placementGames}`
      : top ? "הדרגה הגבוהה" : `עוד ${Math.max(0, 100 - st.pts)} נקודות ל${Rank.divName(st.d + 1)}`;
    $("#rank-chip").setAttribute("aria-label", `הדרגה שלי: ${$("#rc-name").textContent}, ${$("#rc-sub").textContent}. פתח את מסך הדרגות`);
  }

  /* ---------- חגיגת עלייה בדרגה, בחזרה למסך הבית ----------
     נשמרת כשהמשחק מסתיים ומוצגת פעם אחת, כשמגיעים לבית.
     ראנק חדש (כסף ← זהב, וגם הדירוג הראשון): הסמל הישן נסדק ונשבר, החדש עולה
     עם קרני אור ועף אל הכרטיס. עלייה בתוך הראנק (זהב III ← זהב II): הפס בכרטיס
     מתמלא, הלוחית מתהפכת לדרגה החדשה וקונפטי. הקשה מדלגת. */
  const celeKey = () => "shesh-besh-cele-" + Profiles.active().id;
  const celeGet = () => { try { return JSON.parse(localStorage.getItem(celeKey()) || "null"); } catch (_) { return null; } };
  function queueCele(res) {
    if (!res || !res.ranked || !["up", "rank-up", "placed"].includes(res.event) || !res.after) return;
    const old = celeGet(), b = res.before || {};
    const from = old ? old.from : b.placed ? b.d : -1;
    const fromPts = old ? old.fromPts : b.placed ? b.pts : 0;
    const to = res.after.d;
    const tier = from < 0 || Rank.rankOf(from).rank.id !== Rank.rankOf(to).rank.id;
    try { localStorage.setItem(celeKey(), JSON.stringify({ from, fromPts, to, tier })); } catch (_) {}
  }
  let celeBusy = false;
  function maybeCele() {
    if (celeBusy || document.body.dataset.screen !== "home") return;
    if (!$("#modal-backdrop").hidden || document.querySelector(".sheet-backdrop:not([hidden])")) return;
    const c = celeGet();
    if (!c) return;
    try { localStorage.removeItem(celeKey()); } catch (_) {}
    const st = rankSt();
    if (!st.placed || !Number.isInteger(c.to) || st.d !== c.to) return;   // בינתיים הדרגה השתנתה — לא חוגגים דבר שכבר לא נכון
    celeBusy = true;
    const done = () => { celeBusy = false; renderRankChip(); maybeShowUpdate(); };
    (c.tier ? celeTier : celeDiv)(c, done);
  }

  /* עלייה בתוך הראנק: הכל קורה על הכרטיס עצמו */
  function celeDiv(c, done) {
    if (!Fx.ok()) return done();
    const btn = $("#rank-chip"), fill = $("#rc-fill"), st = rankSt(), r = Rank.rankOf(c.to).rank;
    const T = [];
    const setW = (w, anim) => { fill.style.transition = anim ? "width .75s cubic-bezier(.35,.1,.25,1)" : "none"; fill.style.width = w + "%"; };
    renderRankChip({ placed: true, d: c.from, pts: c.fromPts, pl: [] });
    setW(c.fromPts, false); void fill.offsetWidth;
    T.push(setTimeout(() => { btn.classList.add("rk-charge"); setW(100, true); }, 350));
    T.push(setTimeout(() => { btn.classList.add("rk-flip"); Sfx.win(); buzz([20, 40, 30]); }, 1200));
    T.push(setTimeout(() => {
      renderRankChip();
      setW(0, false); void fill.offsetWidth; setW(st.pts, true);
      Fx.confetti(90, 1300, [r.color, r.hi, "#FFF8EC", "#F2C94C"]);
    }, 1460));
    T.push(setTimeout(() => { btn.classList.remove("rk-charge", "rk-flip"); fill.style.transition = ""; done(); }, 2500));
  }

  /* ראנק חדש: מסך מלא קצר */
  function celeTier(c, done) {
    const to = c.to, r = Rank.rankOf(to).rank, still = !Fx.ok();
    const ov = document.createElement("div");
    ov.className = "rku" + (still ? " still" : "");
    ov.style.setProperty("--rk", r.color); ov.style.setProperty("--rk-hi", r.hi);
    ov.setAttribute("role", "dialog");
    const title = c.from < 0 ? "קיבלת דרגה!" : `עלית ל${r.name}!`;
    ov.setAttribute("aria-label", `${title} ${Rank.divName(to)}`);
    const oldB = c.from < 0 ? rankBadge(0, 120, true) : rankBadge(c.from, 120);
    ov.innerHTML = `<div class="rku-rays" aria-hidden="true"></div><div class="rku-glow" aria-hidden="true"></div>
      <div class="rku-old" aria-hidden="true"><span class="a">${oldB}</span><span class="b">${oldB}</span></div>
      <div class="rku-new" aria-hidden="true"><span class="in">${rankBadge(to, 150)}</span></div>
      <div class="rku-txt"><b>${title}</b><span>${escapeHtml(Rank.divName(to))}</span></div>
      <small class="rku-skip">הקש להמשך</small>`;
    document.body.appendChild(ov);
    const T = [];
    let ended = false;
    const land = () => {
      const plate = $("#rank-chip");
      plate.classList.remove("rk-land"); void plate.offsetWidth; plate.classList.add("rk-land");
      setTimeout(() => plate.classList.remove("rk-land"), 900);
    };
    const end = () => {
      if (ended) return; ended = true;
      T.forEach(clearTimeout);
      ov.classList.add("out");
      setTimeout(() => ov.remove(), 260);
      land(); done();
    };
    ov.addEventListener("click", end);
    if (still) { T.push(setTimeout(end, 2600)); return; }
    requestAnimationFrame(() => ov.classList.add("s0"));                       // הסמל הישן מופיע ורועד
    T.push(setTimeout(() => { ov.classList.add("s1"); buzz(30); }, 950));     // נסדק ונשבר
    T.push(setTimeout(() => {                                                 // החדש עולה
      ov.classList.add("s2"); Sfx.bigWin(); buzz([25, 50, 35, 60, 25]);
      Fx.confetti(180, 1800, [r.color, r.hi, "#FFF8EC", "#F2C94C"]);
    }, 1100));
    T.push(setTimeout(() => {                                                 // עף אל הכרטיס
      const nb = ov.querySelector(".rku-new"), tg = $("#rc-badge");
      const a = nb.getBoundingClientRect(), b = tg.getBoundingClientRect();
      if (b.width) {
        const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
        nb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${(b.width / a.width).toFixed(3)})`;
      }
      ov.classList.add("s3");
    }, 3500));
    T.push(setTimeout(() => { Sfx.place(); end(); }, 4100));
  }

  function renderLevelRanks() {
    const st = rankSt();
    document.querySelectorAll("#lvl-cards .lvl-card").forEach(c => {
      let el = c.querySelector(".lvl-rank");
      if (!el) { el = document.createElement("span"); el.className = "lvl-rank"; c.appendChild(el); }
      const lv = c.dataset.v, cap = Rank.cfg.levelCap[lv];
      /* לשחקן בלי דרגה עדיין זה רק ז'רגון — מוצג רק אחרי משחקי ההיכרות */
      el.hidden = !st.placed;
      if (!st.placed) return;
      let t, cls = "";
      if (pendingVariant === "turkish") t = "טורקי עוד לא מדורג";
      else if (!st.placed && !Rank.cfg.placementLevels.includes(lv)) t = `לא נספר למשחקי ההיכרות · תקרה: ${Rank.divName(cap)}`;
      else if (cap >= Rank.top()) t = "בלי תקרת דרגה";
      else if (st.placed && st.d > cap) { t = `מתחת לדרגה שלך — לא מזיז נקודות`; cls = "dim"; }
      else if (st.placed && st.d === cap && st.pts >= 100) { t = `הגעת לתקרה: ${Rank.divName(cap)}`; cls = "dim"; }
      else t = `תקרה: ${Rank.divName(cap)}`;
      el.textContent = t;
      el.className = "lvl-rank" + (cls ? " " + cls : "");
    });
  }

  /* פרסים במסך הדרגות: רק הפרס הבא בולט; הרשימה המלאה מקופלת, שורה לכל ראנק */
  function rewardsHtml(st) {
    const at = d => Rank.rewardsAt(d).filter(x => rewardReady(x.t, x.id));
    let total = 0, mine = 0, next = -1;
    for (let d = 0; d <= Rank.top(); d++) for (const x of at(d)) {
      total++;
      if (Rank.has(st, x.t, x.id)) mine++;
      else if (next < 0) next = d;
    }
    const nextHtml = next < 0 ? `<p class="rw-next-txt">פתחת את כל הפרסים ${ic("party-popper")}</p>` : `
        <div class="rw-next">${rankBadge(next, 40)}
          <div><span class="rw-next-cap">${st.placed ? "הפרס הבא" : "אחרי משחקי ההיכרות"} · ${Rank.divName(next)}</span>
            <b>${at(next).filter(x => !Rank.has(st, x.t, x.id)).map(x => rewardName(x.t, x.id)).join(" · ")}</b></div>
        </div>`;
    let d0 = 0;
    const rows = Rank.cfg.ranks.map(r => {
      const ds = Array.from({ length: r.divs }, (_, k) => d0 + k); d0 += r.divs;
      const items = ds.flatMap(at);
      if (!items.length) return "";
      return `<li>${rankBadge(ds[ds.length - 1], 22)}<span class="rw-div">${r.name}</span>
          <span class="rw-items">${items.map(x => Rank.has(st, x.t, x.id) ? `<i class="ok">${ic("check")} ${rewardName(x.t, x.id)}</i>` : `<i>${rewardName(x.t, x.id)}</i>`).join(" · ")}</span></li>`;
    }).join("");
    return `${nextHtml}
        <details class="rw-all"><summary>כל הפרסים <small>פתחת ${num(mine + "/" + total)}</small></summary>
          <ul class="rk-rewards">${rows}</ul></details>`;
  }

  /* ההסבר המלא של הדרגות — נפתח מכפתור i בכותרת המסך */
  function rankHowHtml() {
    const R = Rank.cfg;
    const caps = LEVEL_ORDER.map(l => `<li><span>${LEVEL_NAME[l]}</span><b>${R.levelCap[l] >= Rank.top() ? "בלי תקרה" : "עד " + Rank.divName(R.levelCap[l])}</b></li>`).join("")
      + `<li><span>מול חבר</span><b>בלי תקרה · נקודות מלאות</b></li>`;
    return `<p>${R.placementGames} משחקי היכרות קובעים את הדרגה הראשונה. נספרים משחקים מול חבר או מול המחשב מהרמה הבינונית ומעלה.</p>
        <ul class="rk-how">
        <li>רוב הנקודות מגיעות מאיכות ההחלטות: ה-PR שלך במשחק מול היעד של הדרגה. משחק טוב מעלה גם בהפסד.</li>
        <li>ניצחון מוסיף בונוס. מול חבר הבונוס גדול יותר, ועוד יותר מול חבר שמדורג מעליך.</li>
        <li>בניצחון אף פעם לא מפסידים נקודות. ניצחון במארס: לפחות ‎+${num(R.winFloor.friend.gammon)} מול חבר, ‎+${num(R.winFloor.cpu.gammon)} מול המחשב.</li>
        <li>משחק ראשון השבוע מול כל חבר: ‎+10.</li>
        <li>מול המחשב מקבלים חצי מהנקודות, ולכל רמה יש תקרה.</li>
        <li>אחרי עלייה יש מגן ירידה ל-${num(R.shieldGames)} משחקים, ובאמצע עונה לא יורדים לראנק נמוך יותר (למשל מזהב לכסף).</li>
        <li>במשחק קצר (פחות מ-${num(R.minDecisions)} החלטות) איכות המשחק נספרת באופן חלקי.</li>
        <li>פרישה או עזיבה: ${signed(R.quitPenalty.friend)} מול חבר, ${signed(R.quitPenalty.cpu)} מול המחשב, בכל שלב במשחק. גם משחק חדש באמצע משחק מול המחשב נחשב פרישה.</li>
        <li>ויתור על הכפלה הוא הפסד רגיל. לפעמים זו ההחלטה הנכונה.</li>
        <li>משחק מול חבר מדורג כשהקוביות מוגרלות בשרת, ושני הצדדים מחוברים.</li>
        <li>לא נספרים: טורקי, אקדמיה ואתגר יומי.</li>
      </ul>
        <p>PR נמוך יותר = משחק טוב יותר. ברונזה עד יהלום מתחלקים לשלוש דרגות: III, אחריה II ואז I.</p>
        <h4 class="info-sub">תקרה לפי רמה</h4>
        <ul class="rk-caps">${caps}</ul>
        <p>הדרגה נשמרת במכשיר הזה, ובשרת כדי שחברים יראו אותה.</p>`;
  }

  function renderRanksScreen() {
    const st = rankSt();
    const R = Rank.cfg;
    const roll = Rank.rolling(st.recent);
    const pend = st.pending.length;
    const top = st.placed && st.d >= Rank.top();
    const meAv = `<span class="rk-av" aria-hidden="true"><span>${avatarHtml(Profiles.active().avatar, "🙂", myLook().bg)}</span></span>`;
    const me = st.placed ? `
        <div class="rk-me">
          ${meAv}${rankBadge(st.d, 64)}
          <div class="rk-me-txt"><b>${Rank.divName(st.d)}</b>
            <span>${top ? "הדרגה הגבוהה ביותר" : Rank.progressText(st)}</span></div>
        </div>
        <div class="rk-bar big" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${st.pts}" aria-label="נקודות בדרגה"><i style="width:${st.pts}%"></i></div>
        <div class="rk-facts">
          <span><b>${num(st.pts)}</b>נקודות</span>
          <span><b>${roll == null ? "—" : num(roll)}</b>PR מתגלגל</span>
          <span><b>${num("PR " + Rank.target(st.d))}</b>היעד לעלייה</span>
          <span><b>${num(st.games)}</b>משחקים מדורגים</span>
        </div>
        ${st.peak > st.d ? `<p class="rk-note">השיא שלך: ${Rank.divName(st.peak)}</p>` : ""}
        ${st.shield > 0 ? `<p class="rk-note">מגן ירידה: עוד ${num(st.shield)} ${st.shield === 1 ? "משחק" : "משחקים"}</p>` : ""}` : `
        <div class="rk-me">
          ${meAv}${rankBadge(0, 64, true)}
          <div class="rk-me-txt"><b>טרם דורגת</b><span>${R.placementGames} משחקי היכרות קובעים את הדרגה הראשונה</span></div>
        </div>
        <div class="rk-dots" aria-hidden="true">${Array.from({ length: R.placementGames }, (_, i) => `<i class="${i < st.pl.length ? "on" : ""}"></i>`).join("")}</div>
        <p class="rk-note">שוחקו ${num(st.pl.length + "/" + R.placementGames)}${roll != null ? ` · PR מתגלגל ${num(roll)}` : ""}</p>`;

    /* הסולם: כל ראנק עם טווח ה-PR שלו */
    let i = 0;
    const ladder = R.ranks.map(r => {
      const first = i, last = i + r.divs - 1; i += r.divs;
      const lo = R.targets[last], hi = first === 0 ? null : R.targets[first - 1];
      const range = hi == null ? `מעל ${num(lo)}` : last === Rank.top() ? `מתחת ל-${num(hi)}` : num(`${lo}–${hi}`);
      const mine = st.placed && st.d >= first && st.d <= last;
      return `<li class="${mine ? "mine" : ""}">${rankBadge(last, 30)}<span class="rk-l-name">${r.name}${mine ? `<small>אתה כאן: ${Rank.divName(st.d)}</small>` : ""}</span>
          <span class="rk-l-pr">${range}</span></li>`;
    }).reverse().join("");


    $("#ranks-body").innerHTML = `
      <section class="rk-sec rk-mine">${me}
        ${pend ? `<p class="rk-note">${num(pend)} ${pend === 1 ? "משחק מול חבר ממתין" : "משחקים מול חברים ממתינים"} לאישור</p>` : ""}
      </section>
      <section class="rk-sec">
        <h4>הסולם <small class="rk-h-sub">טווח PR</small></h4>
        <ul class="rk-ladder">${ladder}</ul>
      </section>
      <section class="rk-sec">
        <h4>פרסים <small class="rk-h-sub">נשארים אצלך לתמיד</small></h4>
        ${rewardsHtml(st)}
      </section>
`;
    setRankVars($("#ranks-body .rk-mine"), st);
  }

  /* כרטיס שיתוף לעלייה בדרגה: הסמל, שם הדרגה וה-PR המתגלגל */
  function badgeImage(d) {
    return new Promise((res, rej) => {
      const svg = rankBadge(d, 400).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
      const img = new Image();
      img.onload = () => res(img); img.onerror = rej;
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  async function drawRankCard() {
    const st = rankSt();
    const W = 1080, H = 1350;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    const o = Rank.rankOf(st.d);
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#3B2413"); bg.addColorStop(1, "#1C120A");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    const glow = x.createRadialGradient(W / 2, 560, 40, W / 2, 560, 520);
    glow.addColorStop(0, o.rank.hi + "66"); glow.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = glow; x.fillRect(0, 0, W, H);
    x.direction = "rtl"; x.textAlign = "center";
    x.fillStyle = "#E9D6B4"; x.font = "700 44px system-ui, sans-serif";
    x.fillText("שש-בש", W / 2, 150);
    x.fillStyle = "#F7E9CF"; x.font = "800 70px system-ui, sans-serif";
    x.fillText("הדרגה החדשה שלי", W / 2, 250);
    try { const img = await badgeImage(st.d); x.drawImage(img, W / 2 - 200, 320, 400, 440); } catch (_) {}
    x.fillStyle = o.rank.hi; x.font = "900 120px system-ui, sans-serif";
    x.fillText(Rank.divName(st.d), W / 2, 900);
    const roll = Rank.rolling(st.recent);
    x.fillStyle = "#E9D6B4"; x.font = "600 46px system-ui, sans-serif";
    x.direction = "ltr";
    if (roll != null) x.fillText(`PR ${roll}`, W / 2, 990);
    x.direction = "rtl";
    x.fillStyle = "#CDB48C"; x.font = "500 40px system-ui, sans-serif";
    x.fillText("מי מגיע לזה? 🎲", W / 2, 1120);
    x.direction = "ltr"; x.fillStyle = "#F3D27A"; x.font = "700 44px system-ui, sans-serif";
    x.fillText("6besh.site", W / 2, 1230);
    x.direction = "rtl"; x.fillStyle = "#CDB48C"; x.font = "500 28px system-ui, sans-serif";
    x.fillText("בלי פרסומות · בלי מטבעות · בלי קניות", W / 2, 1280);
    return cv;
  }
  async function shareRank() {
    Analytics.track("rank_share");
    let blob;
    try { const cv = await drawRankCard(); blob = await new Promise(r => cv.toBlob(r, "image/png")); } catch (_) { return; }
    if (!blob) return;
    const file = new File([blob], "shesh-besh-rank.png", { type: "image/png" });
    const text = `עליתי ל${Rank.divName(rankSt().d)} בשש-בש 🏆 https://6besh.site`;
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    } catch (_) { return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "shesh-besh-rank.png"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function bindRankEnd() {
    /* המספר נספר מ-0, ואז קופץ (עלייה: ניצוצות; ירידה: רעד קטן). עלייה בדרגה — הפס
       מתמלא עד הסוף, מהבהב ומתחיל מחדש מהנקודות שנשארו */
    const g = document.querySelector("#modal .rk-gain");
    if (g) {
      const v = +g.dataset.v || 0, el = g.querySelector(".rk-num");
      if (!Fx.ok() || !v) { el.innerHTML = signed(v); g.classList.add("done"); }
      else {
        const t0 = performance.now() + 350, dur = Math.min(1100, 450 + Math.abs(v) * 30);
        const step = now => {
          const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - k, 3);
          if (!el.isConnected) return;
          el.innerHTML = signed(Math.round(v * e));
          if (k < 1) requestAnimationFrame(step);
          else { g.classList.add("done"); if (v > 0) { Sfx.place(); buzz(18); } }
        };
        requestAnimationFrame(step);
      }
    }
    const bar = document.querySelector("#modal .rk-bar i");
    if (bar) {
      const to = bar.dataset.to + "%";
      if (!Fx.ok()) bar.style.width = to;
      else if (bar.dataset.wrap === "1") requestAnimationFrame(() => requestAnimationFrame(() => {
        bar.style.width = "100%";
        setTimeout(() => {
          if (!bar.isConnected) return;
          bar.parentNode.classList.add("flash");
          bar.style.transition = "none"; bar.style.width = "0%"; void bar.offsetWidth;
          bar.style.transition = ""; bar.style.width = to;
        }, 1250);
      }));
      else requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = to; }));
    }
    document.querySelectorAll("#modal .rk-head[data-ranks]").forEach(b => b.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); b.click(); } });
    document.querySelectorAll("#modal [data-ranks]").forEach(b => b.onclick = () => {
      Analytics.track("ranks_open", { from: "end" });
      hideModal(); showScreen("ranks");
    });
    document.querySelectorAll("#modal [data-rkshare]").forEach(b => b.onclick = () => shareRank());
    document.querySelectorAll("#modal [data-rkprefs]").forEach(b => b.onclick = () => {
      const list = (Game.lastResult && Game.lastResult.rank && Game.lastResult.rank.unlocks) || [];
      hideModal(); showScreen("home");
      /* אווטאר נבחר בבורר הדמויות; כל השאר בלשונית העיצוב */
      if (list.length && list.every(x => x.t === "avatar")) openAvatarPicker(Profiles.active().avatar, v => { Profiles.setAvatar(Profiles.active().id, v); renderHomeQuick(); });
      else showSheet("look");
    });
    const go = $("#m-rk-next");
    if (go) go.onclick = () => {
      Analytics.track("level_up_after_cap", { to: go.dataset.level });
      hideModal();
      startGame(go.dataset.level);
    };
  }

  function showGameOverModal() {
    const r = Game.lastResult;
    if (!r) return;
    /* מול חבר: מסך תחרותי עם עדכון המאזן; מול המחשב — המסך הרגיל */
    const comp = r.online && r.rv;
    const opp = escapeHtml(Game.oppName);
    const matchEnd = r.match && (r.match.my >= r.match.len || r.match.their >= r.match.len);
    const againTxt = r.match && !matchEnd ? "למשחק הבא"
      : r.match ? "משחקון חדש" : comp && !r.won && !r.draw ? "נקמה עכשיו" : "משחק חוזר";
    /* "זרקור": המנצח במרכז הבמה, מואר בצבע הדרגה שלו. ניצחון מול המחשב — הדמות
       שלך לבד על הבמה; מול חבר או בהפסד — המסך מחולק באלכסון, המנצח למעלה מואר
       והמפסיד למטה בצל. רק העיקר גלוי; כל השאר ב"פירוט המשחק" */
    const sum = r.sum || {};
    const homeTxt = r.online ? "ללובי" : "לבית";
    const me = Profiles.active(), look = myLook(), st = rankSt();
    const GREY = { color: "#8E97A8", hi: "#C9CED8" }, CPU_C = { color: "#5B6CC4", hi: "#A9B4F0" };
    const oppD = r.online ? theirRk() : null;
    const oppLook = r.online && Game.net ? Game.net.theirLook : null;
    const side = (av, fb, lk, d, c, name) => ({ av: `<span class="sp-av${lk ? frameCls(lk.frame) : ""}">${avatarHtml(av, fb, lk ? lk.bg : "")}</span>`,
      d, c, name, tag: d != null ? `<span class="sp-tag">${rankBadge(d, 18)}${Rank.divName(d)}</span>` : "" });
    const mine = side(me.avatar, "🙂", look, st.placed ? st.d : null, st.placed ? Rank.rankOf(st.d).rank : GREY, "אתה");
    const theirs = side(r.online ? (Game.net && Game.net.theirAv) || Game.oppAv : Game.mode === "cpu" ? "robot" : Game.oppAv, "🙋", oppLook,
      oppD, oppD != null ? Rank.rankOf(oppD).rank : Game.mode === "cpu" ? CPU_C : GREY, opp);
    const duel = comp || (!r.won && !r.draw);
    const title = r.draw ? "תיקו" : r.won ? "ניצחת!" : `${opp} ניצח`;
    const sub = comp ? `<p class="sp-sub">${endTitle(r)}</p>` : "";
    const lit = c => `--sp:${c.color};--sp-hi:${c.hi}`;
    /* החייל על קו החלוקה: המאזן מול החבר, תוצאת המשחקון, או הנקודות של המשחק */
    const top = r.won || r.draw ? mine : theirs, bot = top === mine ? theirs : mine;
    let ck = "";
    if (duel) {
      const pair = (a, b, cap) => `<b aria-hidden="true">${a}</b><i></i><b aria-hidden="true">${b}</b><small aria-label="${cap}: ${top.name} ${a}, ${bot.name} ${b}">${cap}</small>`;
      if (comp) { const a = r.rv.after, mp = a.pf, tp = a.pa; ck = top === mine ? pair(mp, tp, "מאזן") : pair(tp, mp, "מאזן"); }
      else if (r.match) ck = top === mine ? pair(r.match.my, r.match.their, "משחקון") : pair(r.match.their, r.match.my, "משחקון");
    }
    const gain = rankGainHtml(r.rank);
    /* משחק עם נקודות מצטברות: המאזן במשחקון במקום שווי המשחק. במשחק בודד אין
       כרטיס. כשהמאזן כבר על החייל (חלוקה באלכסון בלי יריבות) — לא מכפילים */
    const m = r.match;
    const mDone = m && (m.my >= m.len || m.their >= m.len);
    const scoreChip = m && !(duel && !comp) ? `<div class="sp-chip${mDone ? (m.my >= m.len ? " pos" : " neg") : ""}">
        <b class="sp-score" aria-label="${m.my} שלך, ${m.their} ל${escapeHtml(opp)}"><span>${m.my}</span><i>–</i><span>${m.their}</span></b>
        <small>${mDone ? (m.my >= m.len ? "ניצחת במשחקון" : "הפסדת במשחקון") : `${comp ? "משחקון" : "מאזן"} · עד ${m.len}`}</small></div>` : "";
    const chips = [
      scoreChip,
      r.rank && r.rank.ranked && (gain || r.rank.pending) ? `<div class="sp-chip sp-gain" id="m-gain"${gain ? "" : " hidden"}>${gain}</div>` : "",
      sum.count ? `<div class="sp-chip"><b>${sum.avg}</b><small>${overallText(sum.avg)}</small></div>` : "",
    ].join("");
    const hero = duel ? `<div class="sp-stage">
          <div class="sp-top" style="${lit(top.c)}">
            <div class="sp-ring">${top.av}</div>
            <h2 class="sp-title">${title}</h2>
            <div class="sp-kind">${top.tag}${top.tag ? " · " : ""}${r.kindTxt}</div>${sub}<i class="sp-edge" aria-hidden="true"></i></div>
          <div class="sp-bot" style="${lit(bot.c)}"><div class="sp-ring sm">${bot.av}</div>
            <div class="sp-who"><b>${bot.name}</b>${bot.tag}</div></div>
          ${ck ? `<div class="sp-ck">${ck}</div>` : ""}
        </div>`
      : `<div class="sp-hero${r.draw ? " draw" : ""}" style="${lit(mine.c)}">
          <div class="sp-ring big">${mine.av}${mine.d != null ? `<span class="sp-badge">${rankBadge(mine.d, 50)}</span>` : ""}</div>
          <h2 class="sp-title">${title}</h2>
          <div class="sp-kind">${r.kindTxt}</div></div>`;
    const paper = comp ? endRivalHtml(r) : r.rec ? (() => { const pts = recPts(r.rec); return `<div class="h2h">
          <span class="h2h-side"><b>${pts.pf}</b>${escapeHtml(me.name)}</span>
          <span class="h2h-vs">מאזן נקודות${r.rec.d ? ` · ${r.rec.d} תיקו` : ""}</span>
          <span class="h2h-side"><b>${pts.pa}</b>${opp}</span>
        </div>
        <p class="h2h-games" dir="ltr">${r.rec.w}–${r.rec.l} משחקים</p>`; })() : "";
    const moment = momentHtml(r, r.bt);
    showModal(`${hero}
      ${chips ? `<div class="sp-chips">${chips}</div>` : ""}
      <div class="sp-rk">${rankEndHtml(r.rank, true)}</div>
      ${r.online ? `<div id="m-rq" class="rq-banner" role="alert" hidden></div>` : ""}
      ${r.online ? pushAskHtml() : ""}
      <div class="end-links">${moment}<button class="end-pill" id="m-more" aria-expanded="false" aria-controls="m-more-box">פירוט המשחק</button></div>
      <div class="end-more" id="m-more-box" hidden>
        ${paper}
        ${comp ? battleHtml(r, true) : ""}
        ${coachCompareHtml()}
        ${summaryHtml(sum)}
      </div>
      <div class="end-acts">
        <button class="end-ck dk" id="m-home">${homeTxt}</button>
        <button class="end-ck main" id="m-again" data-txt="${againTxt}">${againTxt}</button>
        <button class="end-ck dk" id="m-share">שתף</button>
      </div>
      <p class="note" id="m-note" hidden></p>`);
    $("#modal-backdrop").classList.add("end", duel ? "duel" : "solo");
    $("#modal-backdrop").classList.toggle("draw", !!r.draw);
    if (!duel) $("#modal-backdrop").style.setProperty("--sp-hi", mine.c.hi);
    setRankVars($("#modal .sp-rk"), st);
    $("#modal").scrollTop = 0;
    $("#m-more").onclick = () => {
      const box = $("#m-more-box"), open = box.hidden;
      box.hidden = !open;
      $("#m-more").setAttribute("aria-expanded", String(open));
      $("#m-more").classList.toggle("on", open);
      if (open) setTimeout(() => box.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    };
    $("#m-again").onclick = () => {
      if (r.online) return Game.net && Game.net.myRematch ? cancelRematch() : requestRematch();
      if (Game.match && matchOver()) startMatch(Game.match.len);   // משחקון חדש מאפס
      newGame({ rematch: true });
    };
    $("#m-home").onclick = goHome;
    if (r.online) noteRematch();
    $("#m-share").onclick = shareSummary;
    const tp = $("#m-turn");
    if (tp) tp.onclick = () => { const i = +tp.dataset.i; enterReplay(); replayGoto(i); };
    if (comp) Rival.animate($("#modal"), 450);
    bindRankEnd();
    bindPushAsk();
  }

  /* כותרת לפי ההקשר: מה המשחק הזה עשה ליריבות */
  function endTitle(r) {
    const b = r.rv.before, a = r.rv.after;
    const db = b.pf - b.pa, da = a.pf - a.pa;
    const lastB = b.last[b.last.length - 1];
    if (r.draw) return "תיקו. היריבות נשארת פתוחה";
    if (r.won) {
      if (r.kind >= 3 && r.reason !== "resign") return "מארס טורקי. בלי רחמים";
      if (r.kind === 2 && r.reason !== "resign") return "מארס. בלי רחמים";
      if (r.matchWon === true) return "המשחקון שלך!";
      if (b.st <= -2) return "שברת את הרצף שלו";
      if (lastB && lastB.r === "l") return "נקמה הושלמה";
      if (!b.n) return "ניצחון ראשון ביריבות";
      if (db > 0) return "הכתר נשאר אצלך";
      if (da > 0) return "הכתר עבר אליך";
      return "ניצחת את הסיבוב";
    }
    if (r.matchWon === false) return "הוא לקח את המשחקון";
    if (r.close) return "כל כך קרוב";
    if (a.st <= -2) return "הרצף שלו נמשך";
    if (db >= 0 && da < 0) return "הכתר עבר אליו";
    return "הוא לקח את הסיבוב";
  }

  /* המאזן לפני → אחרי, הפס זז והנקודה החדשה נוספת */
  function endRivalHtml(r) {
    const a = r.rv.after, b = r.rv.before, opp = escapeHtml(Game.oppName);
    const d = a.pf - a.pa;
    const sc = (x, y) => `<span dir="ltr">${x}–${y}</span>`;
    let gap;
    if (d > 0) gap = `אתה מוביל ${sc(a.pf, a.pa)}`;
    else if (d === 0) gap = `שוויון במאזן ${sc(a.pf, a.pa)}`;
    else gap = `${opp} מוביל ${sc(a.pa, a.pf)} · ${d === -1 ? "ניצחון אחד משווה" : `ניצחון מצמצם ל-${sc(a.pa, a.pf + 1)}`}`;
    return `<div class="rv-end">
        ${Rival.faceHtml(a, Game.oppName, Game.oppAv || "🙋", b)}
        ${Rival.dotsHtml(a.last, !!r.rv.after.n && a.n > b.n)}
        <p class="rv-line-big">${gap}${Rival.streakTxt(Rival.get(Game.oppName), Game.oppName) ? ` · ${Rival.streakTxt(Rival.get(Game.oppName), Game.oppName)}` : ""}</p>
      </div>`;
  }

  /* סטטיסטיקות קרב — זהות בניצחון ובהפסד */
  /* נאסף ברגע הסיום ונשמר עם התוצאה, כדי שאחרי רענון יוצג אותו דבר */
  function battleData() {
    const hits = { me: 0, them: 0 };
    for (const e of Game.log) for (const m of e.moves || []) if (m.hit) hits[e.mine ? "me" : "them"]++;
    const st = Game.state;
    let worst = null;
    for (const x of Game.ratings) if (!x.forced && x.score != null && x.score < 95 && (!worst || (x.probLoss || 0) > (worst.probLoss || 0))) worst = x;
    return { hits, off: st && st.off ? { me: st.off[Game.me], them: st.off[-Game.me] } : null,
      worst: worst ? { turn: worst.turn, dice: worst.dice, score: worst.score, i: Game.log.findIndex(e => e.rating === worst) } : null };
  }
  function battleHtml(r, noMoment) {
    const bt = r.bt || battleData();
    const hits = bt.hits, off = bt.off, worst = bt.worst;
    const rows = [["הכאות", hits.me, hits.them]];
    if (off) rows.push(["חיילים בחוץ", off.me, off.them]);
    return `<div class="battle">
        <div class="bt-head"><span>אתה</span><span>קרב</span><span>${escapeHtml(Game.oppName)}</span></div>
        ${rows.map(([k, x, y]) => `<div class="bt-row"><b class="${x > y ? "lead" : ""}">${x}</b><span>${k}</span><b class="${y > x ? "lead" : ""}">${y}</b></div>`).join("")}
        ${noMoment ? "" : momentHtml(r, bt) || `<p class="bt-clean">${r.sum && r.sum.count ? "בלי טעויות גדולות במשחק הזה" : ""}</p>`}
      </div>`;
  }
  /* "צפה ברגע": קפיצה ישר לטעות הגדולה במשחק, עם המאמן. זו הדרך היחידה
     לחזור למהלך אחרי המשחק (צפייה במשחק המלא הוסרה) */
  function momentHtml(r, bt) {
    const worst = (bt || r.bt || battleData()).worst;
    if (!worst || !Game.log[worst.i]) return "";      // אחרי רענון אין יומן — בלי כפתור
    const what = r.won ? "צפה בטעות שלך" : "איפה זה התהפך";
    return `<button class="end-pill" id="m-turn" data-i="${worst.i}" aria-label="${what}: תור ${worst.turn}, ${worst.dice[0]}-${worst.dice[1]}, ציון ${worst.score}">${what} ›</button>`;
  }

  /* אחרי משחק מול חבר — הרגע שבו התראות שוות משהו. כפתור שמפעיל ישר
     (באייפון: הסבר התקנה), כל עוד ההתראות כבויות. נמדד: מכל השחקנים רק
     אחד הפעיל התראות כשההפעלה הייתה רק במסך החברים. */
  function pushAskHtml() {
    const st = Social.pushState();
    if (!Social.me() || (st !== "off" && st !== "ios-install")) return "";
    return `<div class="push-ask" id="m-push">
        <span>${ic("bell")} רוצה לדעת כשחבר מזמין אותך, גם כשהאפליקציה סגורה?</span>
        <button class="pill-btn gold" id="m-push-on">${st === "ios-install" ? `${ic("smartphone")} איך מפעילים` : "הפעל התראות"}</button>
      </div>`;
  }
  function bindPushAsk() {
    const b = $("#m-push-on");
    if (!b) return;
    b.onclick = async () => {
      if (Social.pushState() === "ios-install") { showIosGuide(); return; }
      b.disabled = true;
      let ok = false;
      try { ok = await Social.enablePush(); } catch (_) {}
      if (ok) Analytics.track("push_enabled", { via: "game_over" });
      const box = $("#m-push");
      if (box) box.innerHTML = `<span>${ok ? `מעולה! מעכשיו תקבל התראה כשחבר מזמין אותך ${ic("bell")}` : "ההתראות לא אושרו — אפשר להפעיל אחר כך במסך 'עם חבר'"}</span>`;
    };
  }

  /* ==================== מדריך למתחילים ====================
     רץ על הלוח האמיתי לפני שהמשחק מתחיל. חלק מהשלבים מציבים עמדת הדגמה
     כדי להראות חסימה, הכאה, בר והורדה — דברים שלא קיימים בפתיחה. */

  /* אזורים על הלוח, באחוזים, לצורך הזרקור */
  const HOME_RECT = { x1: GEO.rightQuadX, x2: GEO.rightEdge, y1: 100 - GEO.padY - GEO.rowH, y2: 100 - GEO.padY };
  const DICE_RECT = { x1: GEO.rightQuadX, x2: GEO.rightEdge, y1: 38, y2: 62 };

  function demoState(spec) {
    const s = { points: new Array(24).fill(0), bar: { 1: 0, "-1": 0 }, off: { 1: 0, "-1": 0 } };
    for (const k of Object.keys(spec.points || {})) s.points[+k] = spec.points[k];
    if (spec.bar) Object.assign(s.bar, spec.bar);
    if (spec.off) Object.assign(s.off, spec.off);
    return s;
  }

  const TUT_STEPS = [
    {
      title: "ברוך הבא לשש-בש",
      body: "המטרה פשוטה: להביא את כל 15 החיילים שלך אל הבית, ואז להוריד אותם מהלוח. מי שמוריד את כולם ראשון — מנצח.",
    },
    {
      title: "הבית שלך",
      body: "החיילים הבהירים שלך. הם נעים מ-24 לכיוון 1, אל הבית — שש הנקודות המסומנות. היריב הכהה נע בכיוון ההפוך.",
      rect: () => HOME_RECT,
    },
    {
      title: "הקוביות",
      body: "בכל תור מוטלות שתי קוביות. כל קובייה היא מהלך אחד: קובייה 5 מזיזה חייל חמש נקודות קדימה. יצא דאבל? מקבלים ארבעה מהלכים.",
      rect: () => DICE_RECT,
      dice: [5, 3],
    },
    {
      title: "איך מזיזים",
      body: "חייל שאפשר להזיז מסומן בטבעת זהב. לוחצים עליו ואז על היעד, או גוררים. אסור לנחות על נקודה שיש עליה שני חיילי יריב או יותר.",
    },
    {
      title: "הכאה",
      body: "חייל יריב בודד חשוף. נחת עליו — והוא עולה לבר ומתחיל את כל הדרך מהתחלה. זה קורה גם לך, אז עדיף לשמור חיילים בזוגות.",
      state: () => demoState({ points: { 3: 1, 5: 4, 7: 3, 12: 5, 23: 2, 0: -1, 4: -1, 11: -5, 16: -3, 18: -5 } }),
      rect: () => HOME_RECT,
    },
    {
      title: "זהו, אפשר להתחיל",
      body: "ברמה הקלה המחשב סלחן, אז זה מקום טוב ללמוד. אחרי כל תור המאמן ייתן לך ציון ויראה לך מה היה עדיף. בהצלחה!",
    },
  ];

  const Tutorial = {
    i: 0, onDone: null, active: false,

    start(onDone) {
      this.onDone = onDone;
      this.i = 0;
      this.active = true;
      $("#tut-dots").innerHTML = TUT_STEPS.map(() => "<i></i>").join("");
      $("#tutorial").hidden = false;
      this.show();
      window.addEventListener("resize", this.reposition);
    },

    show() {
      const step = TUT_STEPS[this.i];

      /* עמדת הדגמה, אם השלב מבקש כזו */
      Game.view = step.state ? step.state() : initialState();
      Game.state = Game.view;
      Game.dice = step.dice || [];
      Game.diceWho = WHITE;
      Game.diceUsed = [];
      Game.sources = new Set();
      render();

      $("#tut-title").textContent = step.title;
      $("#tut-body").textContent = step.body;
      [...$("#tut-dots").children].forEach((d, k) => d.classList.toggle("on", k === this.i));
      $("#tut-next").textContent = this.i === TUT_STEPS.length - 1 ? "מתחילים" : "הבא";
      $("#tut-skip").hidden = this.i === TUT_STEPS.length - 1;
      this.reposition();
    },

    /* הזרקור הוא חור בשכבה הכהה, ולכן צריך מיקום בפיקסלים אמיתיים */
    reposition() {
      const step = TUT_STEPS[Tutorial.i];
      const spot = $("#tut-spot");
      const card = $("#tut-card");
      if (!step || !step.rect) {
        /* חייבים לנקות את המיקום מהשלב הקודם, אחרת נשאר מלבן רפאים */
        spot.removeAttribute("style");
        spot.classList.add("full");
        card.classList.remove("at-top");
        return;
      }
      spot.classList.remove("full");
      const b = boardEl.getBoundingClientRect();
      const r = step.rect();
      const left = b.left + b.width * r.x1 / 100;
      const top = b.top + b.height * r.y1 / 100;
      const w = b.width * (r.x2 - r.x1) / 100;
      const h = b.height * (r.y2 - r.y1) / 100;
      spot.hidden = false;
      spot.style.left = (left - 6) + "px";
      spot.style.top = (top - 6) + "px";
      spot.style.width = (w + 12) + "px";
      spot.style.height = (h + 12) + "px";
      /* הכרטיס עובר לצד הנגדי כדי לא להסתיר את מה שמסבירים עליו */
      card.classList.toggle("at-top", top + h / 2 > window.innerHeight / 2);
    },

    next() {
      if (this.i >= TUT_STEPS.length - 1) return this.end();
      this.i++;
      Sfx.place();
      this.show();
    },

    end() {
      this.active = false;
      $("#tutorial").hidden = true;
      window.removeEventListener("resize", this.reposition);
      Profiles.active().stats.tutorialDone = true;
      Profiles.active().stats.tutShort = true;   // מדריך קצר: את הבר מסבירים כשזה קורה
      Profiles.save();
      Analytics.track("tutorial_completed", { step: this.i + 1, of: TUT_STEPS.length });
      const done = this.onDone;
      this.onDone = null;
      if (done) done();
    },
  };

  $("#tut-next").onclick = () => Tutorial.next();
  $("#tut-skip").onclick = () => Tutorial.end();

  /* ---------- אונבורדינג אימון ---------- */

  const COACH_STEPS = [
    { title: "מאמן אישי", body: "המשחק מדרג כל מהלך שלך ומראה לך כמה טוב שיחקת. שים לב לפס הצבעוני שמופיע אחרי כל תור." },
    { icon: "eye", title: "המהלך המומלץ", body: "אחרי תור שהיה בו מהלך טוב יותר, לחץ ״הצג״ בכרטיס של המאמן כדי לראות אותו על הלוח — ולמה הוא עדיף." },
    { icon: "chart-column", title: "סיכום משחק", body: "בסוף כל משחק תקבל ציון כללי ופירוט של התורות — כך תוכל ללמוד מטעויות ולהשתפר!" },
  ];

  const CoachOnboard = {
    i: 0,
    start() {
      this.i = 0;
      const el = $("#coach-onboard");
      el.hidden = false;
      $("#cob-dots").innerHTML = COACH_STEPS.map(() => "<i></i>").join("");
      this.show();
    },
    show() {
      const s = COACH_STEPS[this.i];
      $("#cob-title").textContent = s.title; if (s.icon) $("#cob-title").insertAdjacentHTML("afterbegin", ic(s.icon) + " ");
      $("#cob-body").textContent = s.body;
      [...$("#cob-dots").children].forEach((d, k) => d.classList.toggle("on", k === this.i));
      $("#cob-next").textContent = this.i === COACH_STEPS.length - 1 ? "בואו נשחק!" : "הבא";
      $("#cob-skip").hidden = this.i === COACH_STEPS.length - 1;
    },
    next() {
      if (this.i >= COACH_STEPS.length - 1) return this.end();
      this.i++;
      Sfx.place();
      this.show();
    },
    end() {
      $("#coach-onboard").hidden = true;
      Profiles.active().stats.coachOnboardDone = true;
      Profiles.save();
      Analytics.track("coach_onboard_completed");
    },
    needed() {
      const p = Profiles.active();
      return p.stats.tutorialDone && !p.stats.coachOnboardDone;
    },
  };

  $("#cob-next").onclick = () => CoachOnboard.next();
  $("#cob-skip").onclick = () => CoachOnboard.end();

  /* ---------- שיתוף סיכום כתמונה ----------
     מצייר כרטיס על קנבס ומעביר אותו ל-Web Share. אם השיתוף לא נתמך,
     התמונה יורדת כקובץ. */

  const GRADE_HEX = {
    "g-excellent": "#4ecb82", "g-verygood": "#86cf62", "g-good": "#c3d155",
    "g-ok": "#edc752", "g-inaccurate": "#eda047", "g-mistake": "#ec7145",
    "g-blunder": "#e2504c", "g-forced": "#8fa8c8",
  };

  const cardIcon = new Image();
  cardIcon.src = "icon-192.png";

  function drawSummaryCard() {
    const W = 1080, H = 1350;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    const r = Game.lastResult;
    const sum = r.sum;

    x.direction = "rtl";
    x.textAlign = "center";

    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#16202b");
    bg.addColorStop(0.55, "#0b0f14");
    bg.addColorStop(1, "#070a0d");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);

    /* סמל — האייקון של האפליקציה, ואם עוד לא נטען הציור הישן */
    if (cardIcon.complete && cardIcon.naturalWidth) {
      x.save();
      roundRect(x, W / 2 - 70, 88, 140, 140, 34); x.clip();
      x.drawImage(cardIcon, W / 2 - 70, 88, 140, 140);
      x.restore();
    } else {
    x.fillStyle = "#121820";
    roundRect(x, W / 2 - 66, 92, 132, 132, 34); x.fill();
    x.strokeStyle = "rgba(227,189,119,.5)"; x.lineWidth = 4;
    roundRect(x, W / 2 - 66, 92, 132, 132, 34); x.stroke();
    x.fillStyle = "#5c6773";
    tri(x, W / 2 - 34, 118, W / 2 - 6, 118, W / 2 - 20, 172);
    x.fillStyle = "#e3bd77";
    tri(x, W / 2 + 8, 198, W / 2 + 36, 198, W / 2 + 22, 144);
    x.fillStyle = "#f7f3ea"; dot(x, W / 2 + 22, 126, 14);
    x.fillStyle = "#2b333d"; dot(x, W / 2 - 20, 190, 14);
    }

    x.fillStyle = "#eef2f6";
    x.font = "800 64px system-ui, sans-serif";
    x.fillText(r.draw ? "תיקו 🤝" : r.won ? "ניצחתי!" : "הפסדתי", W / 2, 300);

    x.fillStyle = "#93a1b0";
    x.font = "400 34px system-ui, sans-serif";
    x.fillText(`${Profiles.active().name} מול ${Game.oppName}`, W / 2, 352);
    x.fillText(r.kindTxt, W / 2, 400);

    if (r.online) drawOnlineCard(x, W, r);
    /* ציון כולל */
    else if (sum.count) {
      const col = GRADE_HEX[sum.grade.cls] || "#e3bd77";
      x.beginPath(); x.arc(W / 2, 580, 118, 0, Math.PI * 2);
      x.fillStyle = col + "22"; x.fill();
      x.strokeStyle = col; x.lineWidth = 9; x.stroke();
      x.fillStyle = col;
      x.font = "800 116px system-ui, sans-serif";
      x.fillText(String(sum.avg), W / 2, 618);
      x.font = "700 28px system-ui, sans-serif";
      x.fillStyle = "#93a1b0";
      x.fillText("ציון כולל", W / 2, 730);

      /* התפלגות */
      let y = 800;
      const max = Math.max(...sum.dist.map(d => d.count), 1);
      for (const d of sum.dist) {
        const c = GRADE_HEX[d.cls] || "#888";
        x.textAlign = "right";
        x.fillStyle = c;
        x.font = "700 30px system-ui, sans-serif";
        x.fillText(d.label, W - 110, y + 8);

        x.fillStyle = "rgba(255,255,255,.08)";
        roundRect(x, 200, y - 16, 560, 24, 12); x.fill();
        x.fillStyle = c;
        roundRect(x, 200 + 560 * (1 - d.count / max), y - 16, 560 * (d.count / max), 24, 12); x.fill();

        x.textAlign = "left";
        x.fillStyle = "#eef2f6";
        x.font = "700 28px system-ui, sans-serif";
        x.fillText(String(d.count), 120, y + 8);
        x.textAlign = "center";
        y += 58;
      }
      x.fillStyle = "#93a1b0";
      x.font = "400 28px system-ui, sans-serif";
      x.fillText(`${sum.count} מהלכים נמדדו · ${Game.log.length} תורות`, W / 2, y + 30);
    }

    x.fillStyle = "rgba(227,189,119,.75)";
    x.font = "700 30px system-ui, sans-serif";
    x.fillText("שש-בש · 6besh.site", W / 2, H - 98);
    x.fillStyle = "rgba(227,189,119,.55)";
    x.font = "500 24px system-ui, sans-serif";
    x.fillText("בלי פרסומות · בלי מטבעות · בלי קניות", W / 2, H - 56);
    return cv;
  }

  /* כרטיס של משחק מול חבר: המשחקון, ציוני המאמן של שניכם והמאזן */
  function drawOnlineCard(x, W, r) {
    const me = Profiles.active().name, opp = Game.oppName;
    const cols = [W / 2 + 230, W / 2 - 230];        // ימין = אני (RTL)
    const fit = (t, max) => { t = String(t); while (t.length > 2 && x.measureText(t).width > max) t = t.slice(0, -2) + "…"; return t; };
    let y = 470;

    const pair = (title, a, b, colA, colB) => {
      x.fillStyle = "#93a1b0"; x.font = "700 30px system-ui, sans-serif";
      x.fillText(title, W / 2, y);
      x.font = "800 120px system-ui, sans-serif";
      x.fillStyle = colA; x.fillText(String(a), cols[0], y + 140);
      x.fillStyle = colB; x.fillText(String(b), cols[1], y + 140);
      x.fillStyle = "#5c6773"; x.font = "700 60px system-ui, sans-serif";
      x.fillText("–", W / 2, y + 120);
      x.fillStyle = "#93a1b0"; x.font = "400 32px system-ui, sans-serif";
      x.fillText(fit(me, 360), cols[0], y + 195);
      x.fillText(fit(opp, 360), cols[1], y + 195);
      y += 300;
    };
    const lead = (a, b) => a > b ? ["#4ecb82", "#eef2f6"] : a < b ? ["#eef2f6", "#4ecb82"] : ["#eef2f6", "#eef2f6"];

    if (r.match) {
      const m = r.match, done = m.my >= m.len || m.their >= m.len;
      pair(done ? `משחקון עד ${m.len} · הסתיים` : `משחקון עד ${m.len}`, m.my, m.their, ...lead(m.my, m.their));
    } else if (r.rec) {
      const pt = recPts(r.rec);
      pair("מאזן נקודות", pt.pf, pt.pa, ...lead(pt.pf, pt.pa));
    }

    const mine = coachBrief(r.sum).avg;
    const theirs = Game.net && Game.net.theirCoach ? Game.net.theirCoach.avg : null;
    if (mine != null || theirs != null) {
      const [ca, cb] = mine != null && theirs != null ? lead(mine, theirs) : ["#e3bd77", "#e3bd77"];
      pair("ציון המאמן", mine == null ? "—" : mine, theirs == null ? "—" : theirs, ca, cb);
    }
    if (r.match && r.rec) {
      const pt = recPts(r.rec);
      x.fillStyle = "#93a1b0"; x.font = "400 30px system-ui, sans-serif";
      x.fillText(`מאזן כל הזמנים: ${pt.pf}-${pt.pa} נקודות`, W / 2, y + 10);
    }
  }

  function roundRect(x, a, b, w, h, r) {
    x.beginPath();
    x.moveTo(a + r, b);
    x.arcTo(a + w, b, a + w, b + h, r);
    x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r);
    x.arcTo(a, b, a + w, b, r);
    x.closePath();
  }
  function tri(x, x1, y1, x2, y2, x3, y3) {
    x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.lineTo(x3, y3); x.closePath(); x.fill();
  }
  function dot(x, cx, cy, r) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }

  async function shareSummary() {
    if (!Game.lastResult) return;
    Analytics.track("share_used");
    let blob;
    try {
      const cv = drawSummaryCard();
      blob = await new Promise(res => cv.toBlob(res, "image/png"));
    } catch (_) { return; }
    if (!blob) return;

    const file = new File([blob], "shesh-besh.png", { type: "image/png" });
    const r = Game.lastResult;
    const text = r.online
      ? `${r.draw ? "תיקו" : r.won ? "ניצחתי" : "הפסדתי"} מול ${Game.oppName} בשש-בש 🎲 https://6besh.site`
      : r.sum.count ? `ציון ${r.sum.avg} בשש-בש` : "משחק שש-בש";
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
    } catch (_) { /* המשתמש ביטל או שהשיתוף נכשל — יורדים להורדה */ }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "shesh-besh.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---------- צפייה חוזרת ----------
     משתמשת באותו לוח ובאותו רינדור: פשוט מציבים מצב מתוך היומן
     ומכבים את הקלט. שורת הבקרה מחליפה את המזח לזמן הצפייה. */

  function enterReplay() {
    if (!Game.log.length) return;
    Analytics.track("replay_viewed");
    hideModal();
    Game.replay = { i: 0, playing: false, timer: null };
    Game.phase = "replay";
    stopTimer();
    updateButtons();
    $("#replay-bar").hidden = false;
    $("#dock").hidden = true;
    replayGoto(0);
  }

  function exitReplay() {
    if (Game.replay && Game.replay.timer) clearInterval(Game.replay.timer);
    Game.replay = null;
    $("#replay-bar").hidden = true;
    $("#dock").hidden = false;
    Game.phase = "over";
    Game.view = Game.state;
    Game.dice = [];
    render();
    showGameOverModal();
  }

  function replayGoto(i) {
    const R = Game.replay;
    if (!R) return;
    R.i = Math.max(0, Math.min(Game.log.length - 1, i));
    const e = Game.log[R.i];

    Game.view = e.after;
    Game.state = e.after;
    Game.dice = e.dice.slice();
    Game.diceWho = e.color;
    Game.diceUsed = e.moves.map(m => m.die);
    Game.sources = new Set();
    Game.selected = null;
    render();

    const who = (e.mine != null ? e.mine : isMine(e.color)) ? "אתה" : Game.oppName;
    const r = e.rating;
    $("#replay-count").textContent = `${R.i + 1} / ${Game.log.length}`;
    $("#replay-desc").innerHTML =
      `<b>${who}</b> · <span dir="ltr">${e.dice[0]}-${e.dice[1]}</span> · ` +
      (e.moves.length ? movesHtml(e.moves) : "אין מהלך");
    const badge = $("#replay-score");
    if (r && !r.forced) {
      badge.hidden = false;
      badge.className = "score-ring " + r.grade.cls;
      badge.textContent = r.score;
      badge.setAttribute("aria-label", `ציון ${r.score} — ${r.grade.label}`);
      $("#replay-expl").textContent = r.explanation;
      $("#replay-expl").hidden = false;
    } else {
      badge.hidden = true;
      $("#replay-expl").hidden = !(r && r.forced);
      if (r && r.forced) $("#replay-expl").textContent = "מהלך כפוי";
    }
    $("#replay-prev").disabled = R.i === 0;
    $("#replay-next").disabled = R.i === Game.log.length - 1;
    /* מהלך שלי שהיה בו מהלך טוב יותר — אפשר לראות אותו עם המאמן */
    const canCoach = !!(r && !r.forced && r.bestMoves && r.bestMoves.length && !r.bestIsMine && r.before);
    $("#replay-coach").hidden = !canCoach;
    badge.classList.toggle("tappable", canCoach);
  }

  /* המאמן מתוך הצפייה החוזרת: מציג את התור הנוכחי, ובסגירה חוזר לצפייה */
  function replayCoach() {
    const R = Game.replay;
    const e = R && Game.log[R.i];
    const r = e && e.rating;
    if (!r || r.forced || !r.bestMoves || !r.bestMoves.length || !r.before) return;
    if (R.playing) replayPlay();
    Game.coachFromReplay = R.i;
    Game.lastCoach = r;
    $("#replay-bar").hidden = true;
    openCoach();
    $("#coach-close").textContent = "חזרה לצפייה";
  }

  function replayPlay() {
    const R = Game.replay;
    if (!R) return;
    if (R.playing) {
      clearInterval(R.timer); R.playing = false;
      $("#replay-play").innerHTML = ic("play");
      return;
    }
    R.playing = true;
    $("#replay-play").innerHTML = ic("pause");
    R.timer = setInterval(() => {
      if (!Game.replay) return;
      if (Game.replay.i >= Game.log.length - 1) { replayPlay(); return; }
      replayGoto(Game.replay.i + 1);
    }, 1100);
  }

  $("#replay-prev").onclick = () => replayGoto(Game.replay.i - 1);
  $("#replay-next").onclick = () => replayGoto(Game.replay.i + 1);
  $("#replay-play").onclick = replayPlay;
  $("#replay-exit").onclick = exitReplay;
  $("#net-claim").onclick = claimWin;
  $("#replay-coach").onclick = replayCoach;
  $("#replay-score").onclick = () => { if (!$("#replay-coach").hidden) replayCoach(); };

  /* המאמן: הקשה על הציון פותחת את השידור החוזר */
  ratingEl.onclick = () => { if (Game.lastCoach) openCoach(); };
  $("#rating-x").onclick = e => { e.stopPropagation(); hideToast(); };
  $("#coach-mine").onclick = () => coachShow("mine");
  $("#coach-best").onclick = () => coachShow("best");
  $("#coach-close").onclick = closeCoach;

  /* ---------- פרישה ---------- */

  function resign() {
    if (!["playerMove", "playerRoll", "ai", "remote", "rolling", "auto", "blocked", "confirm", "cubeWait", "cubeOffer"].includes(Game.phase)) return;
    inlineConfirm($("#sheet-resign"), "לפרוש? ההפסד ייספר." + quitCostText(), () => {
      hideSheet();
      if (Game.mode === "online") netSend({ t: "resign" });
      gameOver(-Game.me, "resign");
    });
  }

  /* ---------- הצעת תיקו (רק מול חבר) ---------- */

  const canOfferDraw = () =>
    Game.mode === "online" && Game.net && Game.net.started && Game.phase !== "over";

  function offerDraw() {
    if (!canOfferDraw() || Game.net.drawPending) return;
    hideSheet();
    Game.net.drawPending = "sent";
    netSend({ t: "drawoffer" });
    hideToast();
    ratingEl.className = "g-forced";
    $("#rating-score").innerHTML = ic("handshake");
    $("#rating-grade").textContent = "הצעת תיקו נשלחה";
    $("#rating-expl").textContent = `ממתין לתשובת ${Game.oppName}…`;
    $("#rating-best").hidden = true;
    ratingEl.hidden = false; statusEl.hidden = true;
  }

  function showDrawOfferModal() {
    showModal(`
      <h2>הצעת תיקו ${ic("handshake")}</h2>
      <div class="win-kind">${escapeHtml(Game.oppName)} מציע לסיים בתיקו</div>
      <p class="note">תיקו עוצר את המשחק בלי הפסד לאף אחד.</p>
      <div class="actions">
        <button class="pill-btn wide gold" id="m-draw-yes">אשר תיקו</button>
        <button class="pill-btn wide" id="m-draw-no">דחה והמשך</button>
      </div>`);
    $("#m-draw-yes").onclick = () => { netSend({ t: "drawaccept" }); drawEnd(); };
    $("#m-draw-no").onclick = () => { netSend({ t: "drawdecline" }); hideModal(); };
  }

  /* סיום בתיקו — בלי ניצחון או הפסד, עוצר את המשחק */
  function drawEnd() {
    if (Game.phase === "over" || (Game.net && Game.net.result)) return;
    { const st = rankSt(); if (st.open && st.open.id === Game.gid) { delete st.open; Profiles.save(); } }
    Game.gen++;
    Game.phase = "over";
    Game.dice = [];
    stopTimer();
    clearTimeout(Game.rollTimer);
    if (Game.net) Game.net.drawPending = null;
    updateButtons();
    hideToast();
    render();

    const sum = fullSummary();
    Stats.add("games");
    Stats.add("playMs", Math.max(0, Date.now() - Game.startedAt));
    Stats.add("onlineGames");
    Stats.add("draws");
    const rv = Game.oppName ? Rival.record("d", 0, 0) : null;
    if (sum.count) {
      if (Stats.d.bestGame == null || sum.avg > Stats.d.bestGame) Stats.d.bestGame = sum.avg;
      if (Stats.d.worstGame == null || sum.avg < Stats.d.worstGame) Stats.d.worstGame = sum.avg;
    }
    Stats.save();

    Sfx.off();
    const rec = (Stats.d.vs || {})[Game.oppName];
    Game.lastResult = { draw: true, kindTxt: "תיקו בהסכמה", sum, online: true, rec, rv, bt: battleData() };
    if (Game.match) Game.lastResult.match = Object.assign({}, Game.match);
    if (rv && rv.counted) logVsGame(Game.oppName, 0, 0, true);
    renderMatchChip();
    if (Game.net) {
      Game.net.result = { draw: true, coach: coachBrief(sum) };
      saveOnlineSession();
      netPing();
    }
    status("תיקו " + ic("handshake"));
    showGameOverModal();
  }

  /* ==================== משחק מול חבר ====================
     שני הצדדים מריצים את אותו מנוע חוקים על אותו מצב התחלתי, ולכן די
     להעביר ברשת קוביות ומהלכים. המארח מגריל מי פותח ומודיע לאורח. */

  const myName = () => Profiles.active().name;
  let hostInvite = null;       // הזמנה ששלחתי וממתינה: { id, to, name }

  function netSend(msg) {
    if (Game.net && Game.net.tr) { try { Game.net.tr.send(msg); } catch (_) {} }
  }

  function netTeardown() {
    cancelHostInvite();
    Vs.abort();
    if (!Game.net) return;
    Game.net.closing = true;               // מונע ניסיון חיבור-מחדש בזמן סגירה יזומה
    clearInterval(Game.net.hbTimer);
    clearInterval(Game.net.watchTimer);
    clearInterval(Game.net.helloTimer);
    try { Game.net.tr.send({ t: "bye" }); } catch (_) {}
    try { Game.net.tr.close(); } catch (_) {}
    Game.net = null;
    clearOnlineSession();
    updateNetIndicator();
  }

  /* חיבור-מחדש לחדר אחרי שהחיבור נפל (יציאה מהאפליקציה מקפיאה את
     ה-WebSocket והשרת סוגר את הערוץ). פותח ערוץ חדש על אותו חדר,
     שומר על מצב המשחק, ומכריז נוכחות מחדש כדי שהצד השני יזהה אותנו. */
  let netReopening = false;
  async function netReopen() {
    if (!Game.net || Game.net.closing || netReopening) return;
    netReopening = true;
    const room = Game.net.room;
    const role = Game.net.role;
    try {
      /* סוגרים קודם: בחיבור ישיר המארח רשום אצל המתווך תחת קוד החדר,
         והרישום חייב להשתחרר לפני שנרשמים שוב על אותו קוד */
      try { Game.net.tr.close(); } catch (_) {}
      const tr = makeTransport();
      tr.onMessage = onNetMessage;
      /* כשהחיבור החדש נסגר שוב — מתזמנים ניסיון נוסף */
      tr.onStatus = s => {
      if (s !== "closed" || !Game.net || Game.net.closing) return;
      noteNetDrop();
      if (Vs.on) Vs.release();             // ניתוק באמצע השקף: חוזרים למצב הניתוק הרגיל
      setTimeout(netReopen, 1500);
    };
      await tr.open(room, role);
      if (!Game.net || Game.net.closing) { try { tr.close(); } catch (_) {} return; }
      Game.net.tr = tr;
      Game.net.lastSeen = Date.now();
      /* מכריזים נוכחות: אורח שעדיין לא התחיל מבקש שוב welcome; אחרת ping + phase */
      if (Game.net.role === "guest" && !Game.net.started) {
        netSend({ t: "hello", v: NET_PROTO, name: myName(), pid: socialPid(), av: Profiles.active().avatar, vs: 1, sd: 1, rk: myRk(), lk: myLook() });
      } else {
        netPing();
      }
      updateNetIndicator();
    } catch (_) {
      /* נשאיר לניסיון הבא (watchTimer / חזרה לפוקוס / online-event) */
    } finally {
      netReopening = false;
    }
  }

  function netAlive() {
    if (Game.net) Game.net.lastSeen = Date.now();
    updateNetIndicator();
  }

  /* ניתוק מהשרת באמצע משחק מול חבר — לבריאות המערכת בדשבורד (עד 5 בכל משחק) */
  function noteNetDrop() {
    const n = Game.net;
    if (!n || !n.started || Game.phase === "over" || (n.drops = (n.drops || 0) + 1) > 5) return;
    Analytics.track("net_drop", { n: n.drops, ph: Game.phase, on: navigator.onLine ? 1 : 0 });
  }

  async function netOpen(role, room) {
    netTeardown();
    const tr = makeTransport();
    Game.net = { tr, role, room, lastSeen: Date.now(), started: false };
    tr.onMessage = onNetMessage;
    /* כשהחיבור נסגר (ניתוק) — מתזמנים חיבור-מחדש */
    tr.onStatus = s => {
      if (s !== "closed" || !Game.net || Game.net.closing) return;
      noteNetDrop();
      if (Vs.on) Vs.release();             // ניתוק באמצע השקף: חוזרים למצב הניתוק הרגיל
      setTimeout(netReopen, 1500);
    };
    await tr.open(room, role);

    Game.net.hbTimer = setInterval(netPing, 3000);
    Game.net.watchTimer = setInterval(() => {
      if (!Game.net || Game.net.closing) return;
      updateNetIndicator();
      /* ריפוי-עצמי: אם הערוץ נפל — פותחים מחדש */
      if (Game.net.tr && !Game.net.tr.isOpen()) { netReopen(); return; }
      if (!Game.net.started) return;
      const gap = Date.now() - Game.net.lastSeen;
      if (gap >= 10000 && !netReopening) netReopen();   // silence > 10 שניות → ניסיון אקטיבי
    }, 2000);
    return tr;
  }

  /* ---------- כל מה שמגיע מהרשת עובר כאן ----------
     הצד השני (או מי שהצטרף לחדר) יכול לשלוח כל דבר. שם נכנס לדף רק
     אחרי ניקוי, וקוביות, מהלכים, תמונת מצב וציון מאמן חייבים להיות
     בצורה הצפויה — אחרת ההודעה נזרקת ולא נוגעת בלוח או ב-HTML */
  const NAME_MAX = 20;
  function cleanName(v, fb = "יריב") {
    if (typeof v !== "string") return fb;
    const t = v.replace(/[\u0000-\u001f\u007f-\u009f<>&"'`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
    return t || fb;
  }
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isSide = v => v === 1 || v === -1;
  const validDice = d => Array.isArray(d) && d.length === 2 && isInt(d[0], 1, 6) && isInt(d[1], 1, 6);
  const validMove = mv => mv && typeof mv === "object" &&
    (mv.from === "bar" || isInt(mv.from, 0, 23)) && (mv.to === "off" || isInt(mv.to, 0, 23)) &&
    (mv.die == null || isInt(mv.die, 0, 6));          // 0: העברה בטורקי (relocate)
  const validMoves = ms => Array.isArray(ms) && ms.length <= 30 && ms.every(validMove);
  function validState(st) {
    if (!st || typeof st !== "object" || !Array.isArray(st.points) || st.points.length !== 24) return false;
    if (!st.points.every(v => isInt(v, -15, 15)) || !st.bar || !st.off) return false;
    for (const c of [1, -1]) {
      if (!isInt(st.bar[c], 0, 15) || !isInt(st.off[c], 0, 15)) return false;
      const onBoard = st.points.reduce((a, v) => a + (Math.sign(v) === c ? Math.abs(v) : 0), 0);
      if (onBoard + st.bar[c] + st.off[c] !== 15) return false;
    }
    return true;
  }
  const validMatch = ms => ms == null || (typeof ms === "object" && [0, 3, 5, 7, 11].includes(ms.len) &&
    isInt(ms.a, 0, 99) && isInt(ms.b, 0, 99));
  const validSnap = sn => sn && typeof sn === "object" && isInt(sn.seq, 0, 1e6) && validState(sn.state) &&
    isSide(sn.toAct) && isSide(sn.me) && [1, 2, 4, 8, 16, 32, 64].includes(sn.cube) &&
    (sn.cubeOwner === 0 || isSide(sn.cubeOwner)) && validMatch(sn.match);
  const validCoach = c => c && typeof c === "object" && (c.avg == null || (typeof c.avg === "number" && c.avg >= 0 && c.avg <= 100)) &&
    isInt(c.count || 0, 0, 999) &&
    (c.pr == null || (typeof c.pr === "number" && c.pr >= 0 && c.pr <= 1000)) &&
    (c.worst == null || (typeof c.worst === "object" && typeof c.worst.score === "number" && validDice(c.worst.dice) && isInt(c.worst.turn, 0, 999)));
  const OVER_REASONS = ["resign", "cube-drop", "abandon", "timeout"];
  function cleanOver(o) {
    if (!o || typeof o !== "object") return null;
    const r = {};
    if (o.draw === true) r.draw = true;
    if (o.reason) { if (!OVER_REASONS.includes(o.reason) || !isSide(o.w)) return null; r.reason = o.reason; }
    if (isSide(o.w)) r.w = o.w;
    if (o.coach != null) { if (!validCoach(o.coach)) return null; r.coach = o.coach; }
    return r;
  }
  function netClean(m) {
    if (!m || typeof m !== "object" || typeof m.t !== "string") return false;
    if ("name" in m) m.name = cleanName(m.name);
    if (m.dice !== undefined && !validDice(m.dice)) return false;
    if (m.moves !== undefined && !validMoves(m.moves)) return false;
    if (m.first !== undefined && !isSide(m.first)) return false;
    if (m.snap !== undefined && !validSnap(m.snap)) return false;
    if (m.match !== undefined && m.t !== "welcome" && !validMatch(m.match)) return false;
    if (m.t === "welcome" && m.match != null && ![0, 3, 5, 7, 11].includes(m.match)) return false;
    if (m.over !== undefined) m.over = cleanOver(m.over);
    return true;
  }

  function onNetMessage(m) {
    if (!m || !Game.net || !netClean(m)) return;
    if (m.t !== "bye") Game.net.left = false;
    /* לא שמענו זה את זה זמן שמספיק ליריב כדי לקבל ניצחון */
    if (Game.net.started && Date.now() - (Game.net.heard || Date.now()) >= CLAIM_AFTER_LEFT * 900) Game.net.away = true;
    Game.net.heard = Date.now();          // רק הודעה מהיריב עצמו — לא חיבור-מחדש שלי
    netAlive();

    /* היריב כבר משחק (גרסה ישנה, או שהשקף שלו נגמר) — סוגרים את השקף */
    if (Vs.on && /^(roll|turn|pass|double|swap|resign|snap|drawoffer)$/.test(m.t)) Vs.release();

    switch (m.t) {
      /* מזהה השרת של היריב הגיע מאוחר (חבר חדש שנרשם רק אחרי שהצטרף) */
      case "pid":
        if (typeof m.pid === "string" && UUID_RE.test(m.pid) && !Game.net.theirPid) {
          Game.net.theirPid = m.pid;
          socialMet(m.pid);
          const pe = rankSt().pending.find(x => x.id === Game.gid && !UUID_RE.test(x.oppKey || ""));
          if (pe) { pe.oppKey = m.pid; Profiles.save(); verifyRank(pe.id); }
        }
        if (netRk(m.rk) != null) Game.net.theirRk = netRk(m.rk);
        renderOppRank();
        return;
      case "vsReady":
        if (m.g === Game.net.g) Vs.theirs();
        return;
      /* המאזן של היריב מולי. מציגים תמיד את המקומי שלי; פער רק נרשם */
      case "rv": {
        const mine = Rival.snap(Rival.get(Game.oppName));
        if (Number.isFinite(m.pf) && Number.isFinite(m.pa) && (m.pf !== mine.pa || m.pa !== mine.pf)) {
          Game.net.rvGap = { mine: [mine.pf, mine.pa], theirs: [m.pa, m.pf] };
          console.info("[rivalry] local balance differs from opponent's", Game.net.rvGap);
        }
        return;
      }
      case "emoji":
        if (EMOJIS.includes(m.e)) { flyEmoji(m.e, false); Sfx.pop && Sfx.pop(); }
        return;
      case "say":
        if (Number.isInteger(m.i) && PHRASES[m.i]) { sayBubble(m.i, false); Sfx.pop && Sfx.pop(); }
        return;
      case "hello":
        /* רק המארח מגריל, וגם אם ההודעה חוזרת פעמיים לא מתחילים משחק שני */
        Game.net.theirName = m.name || "יריב";
        Game.net.theirAv = safeAv(m.av);     // גרסה ישנה לא שולחת; מזהה לא מוכר → ברירת מחדל
        Game.net.peerVs = m.vs === 1;        // גרסה ישנה לא מכירה את שקף הפתיחה — לא מחכים לה
        Game.net.theirPid = typeof m.pid === "string" ? m.pid.slice(0, 40) : null;
        Game.net.theirRk = netRk(m.rk); renderOppRank();
        Game.net.theirLook = netLook(m.lk);
        socialMet(m.pid);
        if (Game.net.role !== "host" || Game.net.started) {
          if (Game.net.role === "host") netSend(welcomeMsg());
          return;
        }
        if (m.v !== NET_PROTO) { protoMismatch(); return; }
        Game.net.first = Math.random() < 0.5 ? WHITE : BLACK;
        Game.net.sd = m.sd === 1 && canServerDice();
        Game.net.started = true;
        hostInvite = null;                   // החבר הגיע — ההזמנה מומשה
        Game.net.matchLen = onlineMatchLen;
        startMatch(onlineMatchLen);
        netSend(welcomeMsg());
        startOnlineGame(WHITE, Game.net.first, 1);
        break;

      case "welcome":
        if (Game.net.role !== "guest" || Game.net.started) return;
        if (m.v !== NET_PROTO) { protoMismatch(); return; }
        clearInterval(Game.net.helloTimer);   // המארח ענה — מפסיקים להכריז
        Game.net.theirName = m.name || "יריב";
        Game.net.theirAv = safeAv(m.av);
        Game.net.peerVs = m.vs === 1;
        Game.net.theirPid = typeof m.pid === "string" ? m.pid.slice(0, 40) : null;
        Game.net.theirRk = netRk(m.rk); renderOppRank();
        Game.net.theirLook = netLook(m.lk);
        socialMet(m.pid);
        Game.net.sd = m.sd === 1 && canServerDice();
        Game.net.started = true;
        Game.variant = m.variant === "turkish" ? "turkish" : "regular";
        setEngineVariant(Game.variant);
        startMatch(m.match || 0);
        startOnlineGame(BLACK, m.first, 1);
        break;

      /* היריב הטיל — מציגים את הקוביות שלו כבר עכשיו, לפני שבחר מהלך */
      case "roll":
        if (Game.phase !== "remote" || !m.dice || Game.net.sawRoll) return;
        vetRoll();
        Game.dice = m.dice.slice();
        Game.diceWho = -Game.me;
        Game.diceUsed = [];
        Game.net.sawRoll = true;
        render();
        renderDice(true);
        Sfx.roll();
        status(`${Game.oppName} הטיל <b>${m.dice[0]}-${m.dice[1]}</b> — חושב…`);
        break;

      case "turn": {
        if (!netFresh(m)) return;                 // הודעה כפולה או מאוחרת
        if (Game.net.vetting === m.seq) return;   // אותה הודעה כבר נבדקת
        Game.net.vetting = m.seq;
        const net = Game.net, gen = Game.gen;
        vetTurn(m).then(v => {
          if (net.vetting === m.seq) net.vetting = null;
          if (Game.net !== net || Game.gen !== gen || !netFresh(m)) return;
          if (!v.ok) { netFoul(v.why); return; }
          net.foul = null; net.fouls = 0;
          net.seq = m.seq;
          const preRolled = !!net.sawRoll;
          net.sawRoll = false;
          if (m.again) oppTurnFrom();
          playOpponentTurn(m.dice, v.moves, Game.gen, Game.oppName, { preRolled, again: !!m.again });
        });
        break;
      }

      /* היריב חסום לגמרי ומוותר על התור */
      case "pass":
        if (!netFresh(m)) return;
        if (!Vet.walled(Game.state, -Game.me)) { netFoul("pass"); return; }
        Game.net.seq = m.seq;
        Game.net.sawRoll = false;
        netStable(Game.me);
        status(`${Game.oppName} חסום — התור עובר אליך`);
        playerRollPhase();
        break;

      /* היריב הוציא 1-2 בטורקי — מחליף צדדים, והתור עובר אליי */
      case "swap": {
        if (!netFresh(m)) return;
        if (Game.variant !== "turkish") { netFoul("swap"); return; }
        Game.net.seq = m.seq;
        Game.net.sawRoll = false;
        Sfx.hit();
        status(`${Game.oppName} הוציא 1-2 — מחליפים צדדים ${ic("refresh-cw")}`);
        const gs = Game.gen;
        animateSwap(gs, () => {
          setTimeout(() => {
            if (stale(gs) || Game.phase !== "remote") return;
            netStable(Game.me);
            playerRollPhase();
          }, 700);
        });
        break;
      }

      /* היריב מציע להכפיל — מציגים דיאלוג קבל/סרב.
         ההצעה נשלחת שוב בכל דופק עד שיש תשובה, ולכן כפילויות נפוצות */
      case "double": {
        if (Game.phase !== "remote" || Game.variant !== "regular" || crawfordNow()) return;
        if (m.cube && m.cube <= Game.cube) return;
        if (Game.cubeOwner === Game.me || Game.net.sawRoll || Game.net.foul || Game.cube >= 64) return;   // הקוביה אצלי, או שכבר הטיל
        vetDouble();
        const newVal = Game.cube * 2;
        Game.cubeOffered = true;
        Game.phase = "cubeOffer";
        cubeOfferEl.hidden = false;
        $("#cube-offer-text").innerHTML = `${Game.oppName} מציע להכפיל ל-<b>${newVal}</b>`;
        updateButtons(); render();
        break;
      }

      /* היריב קיבל את ההכפלה — ההכפלה תקפה, התור שלי להטיל */
      case "double-take":
        if (!netFresh(m, "cubeWait")) return;
        Game.net.seq = m.seq;
        Game.cube *= 2;
        Game.cubeOwner = -Game.me;
        Game.phase = "playerRoll";
        netStable(Game.me);
        Sfx.place();
        status(`${Game.oppName} מקבל — ההכפלה עומדת על ×${Game.cube}`);
        render(); armAutoRoll();
        break;

      /* היריב סירב להכפלה — אנחנו ניצחנו */
      case "double-drop":
        if (Game.phase !== "cubeWait") return;
        status(`${Game.oppName} סירב להכפלה — ניצחת!`);
        Sfx.win();
        setTimeout(() => gameOver(Game.me, "cube-drop"), 600);
        break;

      case "resign":
        if (Game.net.started && Game.phase !== "over") gameOver(Game.me, "resign");
        break;

      /* הצעת תיקו: היריב מציע, אני מאשר או דוחה */
      case "drawoffer":
        if (Game.net.started && Game.phase !== "over") showDrawOfferModal();
        break;

      case "drawaccept":
        if (Game.phase !== "over" && Game.net.drawPending) drawEnd();
        break;

      case "drawdecline":
        if (Game.net) Game.net.drawPending = null;
        hideToast();
        status(`${Game.oppName} דחה את הצעת התיקו — ממשיכים`);
        break;

      /* משחק חוזר: כל צד מסמן רצון, והמארח מכריז כששניהם מוכנים */
      case "rematch":
        Game.net.theirRematch = true;
        noteRematch();
        if (Game.net.role === "host" && Game.net.myRematch) hostStartRematch();
        break;

      /* גרסה חדשה בלבד: ביטול בקשה או סירוב. גרסה ישנה מתעלמת מהן */
      case "rematchCancel":
        Game.net.theirRematch = false;
        noteRematch(`${Game.oppName} ביטל את הבקשה`);
        break;
      case "rematchNo":
        if (!Game.net.myRematch) break;
        Game.net.myRematch = false;
        noteRematch(`${Game.oppName} לא רוצה עכשיו`);
        break;

      case "rematchGo":
        /* משחק חדש מתחיל רק אחרי שהנוכחי נגמר גם אצלי */
        if (Game.net.role !== "guest" || !(m.g > Game.net.g) || Game.phase !== "over") return;
        Game.net.myRematch = Game.net.theirRematch = false;
        if (m.match) adoptMatchScore(m.match);
        startOnlineGame(BLACK, m.first, m.g);
        break;

      case "need":
        if (Game.net.snap) netSend({ t: "snap", g: Game.net.g, snap: Game.net.snap, over: Game.net.result || null });
        break;

      case "snap":
        onSnap(m);
        break;

      case "bye":
        if (Game.net.started) {
          if (!Game.net.left) Game.net.leftAt = Date.now();
          Game.net.left = true;
          updateNetIndicator();
        }
        break;

      case "ping":
        onPing(m);
        break;
    }
  }

  /* ---------- סנכרון מצב ----------
     כל תור שהסתיים, מעבר תור של שחקן חסום, החלפת צדדים וקבלת הכפלה
     מקבלים מספר רץ (seq). כל צד שומר "תמונת מצב" יציבה: הלוח, של מי
     התור, הקוביה והניקוד. הדופק כל 3 שניות נושא את ה-seq, ומי שרואה
     שהצד השני מקדים אותו מבקש את תמונת המצב שלו ומאמץ אותה. כך הודעה
     שאבדה, ניתוק, או טעינה מחדש של הדף לא תוקעים את המשחק. */
  const NET_PROTO = 2;
  const ONLINE_KEY = "shesh-besh-online-v1";

  function welcomeMsg() {
    return { t: "welcome", v: NET_PROTO, first: Game.net.first, name: myName(),
             variant: Game.variant, match: Game.net.matchLen || 0, pid: socialPid(), av: Profiles.active().avatar, vs: 1, sd: Game.net.sd ? 1 : 0, rk: myRk(), lk: myLook() };
  }

  function protoMismatch() {
    const msg = "לחבר יש גרסה אחרת של האפליקציה — שניכם צריכים לעדכן ולנסות שוב";
    $("#host-status").textContent = msg;
    $("#join-status").textContent = msg;
  }

  function netStable(toAct) {
    if (!Game.net) return;
    Game.net.snap = {
      seq: Game.net.seq, state: Game.state, toAct, me: Game.me,
      cube: Game.cube, cubeOwner: Game.cubeOwner, match: matchScoreMsg(),
    };
    saveOnlineSession();
  }

  /* הודעה שמקדמת את המשחק: חדשה בדיוק בצעד אחד, ובשלב שמצפה לה.
     כל דבר אחר הוא כפילות (מתעלמים) או סימן שפספסנו משהו (מבקשים). */
  function netFresh(m, phase = "remote") {
    if (!Game.net || m.seq == null || m.seq <= Game.net.seq) return false;
    if (m.seq > Game.net.seq + 1 || Game.phase !== phase) { netSend({ t: "need" }); return false; }
    return true;
  }

  function netPing() {
    if (!Game.net || !Game.net.started) return;
    netSend({ t: "ping", g: Game.net.g, seq: Game.net.seq, ph: Game.phase,
              over: Game.phase === "over" ? Game.net.result : null });
    /* הודעות שמחכות לתשובה נשלחות שוב עד שהתשובה מגיעה */
    if (Game.phase === "cubeWait") netSend({ t: "double", cube: Game.cube * 2 });
    if (Game.phase === "over" && Game.net.myRematch) netSend({ t: "rematch" });
  }

  /* ---------- בדיקת מה שהיריב שולח ----------
     החוקים עצמם נבדקים ב-vet.js. כאן: הקוביות מול השרת, ומה עושים
     כשמשהו לא מסתדר — פעם אחת מבקשים סנכרון, ואז עוצרים ומציעים ניצחון */
  const canServerDice = () => netEngine === "supabase" && netConfigured() && !!socialPid() && UUID_RE.test(Game.net.theirPid || "");

  /* הרגע שבו התור עבר ליריב. זריקה שהוגרלה לפניו היא הצצה */
  function oppTurnFrom() { if (Game.net) Game.net.oppFrom = { seq: Game.net.seq, at: Date.now() }; }

  const PEEK_SLACK = 2500;
  /* הזריקה של היריב לתור הנוכחי: { dice } · { why } · {} כשהשרת לא ענה */
  function vetRoll() {
    const net = Game.net, n = net.seq;
    if (!net.sd) return Promise.resolve({});
    if (net.rollChk && net.rollChk.n === n && net.rollChk.g === net.g) return net.rollChk.p;
    const from = net.oppFrom && net.oppFrom.seq === n && n > 0 ? net.oppFrom.at : 0;
    const p = Promise.race([Social.rollCheck(Game.gid, n, net.theirPid), delay(5000).then(() => undefined)])
      .then(r => {
        if (r === undefined) return {};
        if (!r) return { why: "no-roll" };
        if (from && r.age > Date.now() - from + PEEK_SLACK) return { why: "peek" };
        return { dice: r.dice };
      }, () => ({}));
    net.rollChk = { n, g: net.g, p };
    p.then(r => { if (!r.dice && net.rollChk && net.rollChk.p === p) net.rollChk = null; });   // לא נענה — בודקים שוב במהלך עצמו
    return p;
  }

  /* הכפלה אחרי שהקוביות כבר הוגרלו בשרת = היריב ראה אותן קודם */
  function vetDouble() {
    const net = Game.net, gen = Game.gen, n = net.seq;
    if (!net.sd) return;
    Social.rollCheck(Game.gid, n, net.theirPid).then(r => {
      if (!r || Game.net !== net || Game.gen !== gen || net.seq !== n || Game.phase !== "cubeOffer") return;
      cubeOfferEl.hidden = true;
      Game.cubeOffered = false;
      Game.phase = "remote";
      net.fouls = 1;                        // אין מה לסנכרן כאן — עוצרים מיד
      netFoul("peek-double");
      updateButtons(); render();
    }, () => {});
  }

  async function vetTurn(m) {
    const state = Game.state, color = -Game.me;
    const r = await vetRoll();
    if (r.why) return { ok: false, why: r.why };
    return Vet.turn({ state, color, dice: m.dice, moves: m.moves || [], variant: Game.variant, again: !!m.again, roll: r.dice });
  }

  /* בטורקי תור נוסף והחלפת צדדים מאפשרים כמה צעדים בבת אחת, והוא לא
     מדורג — שם נבדקת רק צורת הלוח (validSnap) */
  async function vetSnap(sn) {
    const net = Game.net;
    if (Game.variant === "turkish") return { ok: true };
    const o = { base: net.snap, snap: sn, me: Game.me, offered: net.offered === net.seq };
    const first = Vet.snap(o);
    if (!first.ok || !net.sd || net.snap.toAct === Game.me || Vet.walled(net.snap.state, -Game.me)) return first;
    const r = await vetRoll();
    if (r.why) return { ok: false, why: r.why };
    return r.dice ? Vet.snap(Object.assign({ roll: r.dice }, o)) : first;
  }

  function netFoul(why) {
    const net = Game.net;
    if (!net || Game.phase === "over") return;
    net.fouls = (net.fouls || 0) + 1;
    Analytics.track("net_foul", { why, n: net.fouls, variant: Game.variant });
    if (net.fouls === 1 && why !== "over") { netSend({ t: "need" }); return; }
    net.foul = why;
    updateNetIndicator();
  }

  function onPing(m) {
    if (!Game.net.started || m.g == null) return;
    renderOppRank();
    if (Game.net.phaseSync && m.g === Game.net.g && m.seq <= Game.net.seq) finishResumeSync();
    if (m.g < Game.net.g) {
      /* האורח פספס את תחילת המשחק החדש — המארח שולח שוב */
      if (Game.net.role === "host" && Game.net.lastGo)
        netSend(Object.assign({ match: Game.net.lastGoMatch || null }, Game.net.lastGo));
      return;
    }
    if (m.g > Game.net.g) return;
    if (m.seq > Game.net.seq) {
      /* פעמיים ברצף — לא מבקשים על הודעה שאולי עוד בדרך */
      if (++Game.net.behind >= 2) { Game.net.behind = 0; netSend({ t: "need" }); }
      return;
    }
    Game.net.behind = 0;
    if (m.over && m.seq === Game.net.seq) applyRemoteOver(m.over);
  }

  function onSnap(m) {
    if (!m.snap || m.g !== Game.net.g) return;
    if (m.snap.seq > Game.net.seq) {
      const net = Game.net, gen = Game.gen;
      if (net.vetting != null) return;
      net.vetting = "snap";
      vetSnap(m.snap).then(v => {
        if (net.vetting === "snap") net.vetting = null;
        if (Game.net !== net || Game.gen !== gen || m.snap.seq <= net.seq) return;
        if (!v.ok) { netFoul(v.why); return; }
        net.foul = null; net.fouls = 0;
        adoptSnap(m.snap);
        if (m.over) applyRemoteOver(m.over);
      });
      return;
    }
    if (Game.net.phaseSync) finishResumeSync();
    if (m.over) applyRemoteOver(m.over);
  }

  /* סיום שהצד השני כבר יודע עליו ואנחנו לא (פרישה, סירוב, תיקו או
     ניצחון שהודעתו אבדה), ושיתוף ציון המאמן שלו */
  function applyRemoteOver(o) {
    if (o.coach && !Game.net.theirCoach) {
      Game.net.theirCoach = o.coach;
      /* ה-PR של היריב נשמר עם המשחק הממתין — לבדיקת "יריב רציני" כשהשרת יאשר */
      const pe = o.coach && o.coach.pr != null && rankSt().pending.find(x => x.id === Game.gid);
      if (pe) { pe.oppPr = o.coach.pr; Profiles.save(); }
      refreshCoachCompare();
    }
    if (Game.phase === "over") return;
    /* היריב לא יכול להכריז לבדו שהפסדתי או שהסכמתי לתיקו */
    if (!Vet.over(o, Game.me, { drawAsked: Game.net.drawPending, dropped: Game.net.dropped, away: Game.net.away })) {
      if (o.draw) { if ($("#modal-backdrop").hidden) showDrawOfferModal(); }
      else netFoul("over");
      return;
    }
    if (o.draw) { drawEnd(); return; }
    if (o.reason) { gameOver(o.w, o.reason); return; }
    if (winner(Game.state)) gameOver(winner(Game.state));
  }

  function adoptSnap(sn, quiet) {
    Game.gen++;
    stopTimer();
    clearTimeout(Game.rollTimer);
    hideToast();
    Game.cubeOffered = false;
    cubeOfferEl.hidden = true;
    const me = -sn.me;
    if (me !== Game.me) { Game.me = me; layoutPoints(); applyStripColors(); }
    Game.state = sn.state; Game.view = sn.state;
    Game.cube = sn.cube; Game.cubeOwner = sn.cubeOwner;
    if (sn.match) adoptMatchScore(sn.match);
    Game.dice = []; Game.diceWho = null; Game.diceUsed = [];
    Game.prefix = []; Game.chunks = []; Game.selected = null;
    Game.net.seq = sn.seq;
    Game.net.sawRoll = false; Game.net.oppFrom = null;
    Game.net.phaseSync = false;
    netStable(sn.toAct);
    renderMatchChip();
    render(); renderDice(true);
    if (quiet) return;
    const w = winner(Game.state);
    if (w) { gameOver(w); return; }
    if (sn.toAct === Game.me) { playerRollPhase(); snack("המשחק סונכרן — תורך"); }
    else {
      Game.phase = "remote";
      updateButtons(); render();
      status(`המשחק סונכרן — ממתין ל${escapeHtml(Game.oppName)}…`);
      startTimer(-Game.me);
    }
  }

  /* ---------- המשך משחק מול המחשב ----------
     המשחק נשמר בכל נקודה יציבה: לפני ההטלה שלי, אחרי ההטלה (עם הקוביות,
     כדי שסגירה לא תגריל קוביות חדשות) ובסוף התור שלי. יציאה למסך הבית
     או סגירת האפליקציה לא מאבדות אותו — "חזור למשחק" במסך הבית ממשיך. */
  const CPU_KEY = "shesh-besh-cpu-v1";
  const cpuSaveable = () => Game.mode === "cpu" && !Game.academy && !Game.daily && !Game.challenge &&
    !Tutorial.active && !!Game.state;

  function cpuSave(toAct, dice) {
    if (!cpuSaveable()) return;
    const d = {
      pid: Profiles.active().id, ts: Date.now(), level: Game.level, variant: Game.variant,
      me: Game.me, state: Game.state, toAct, dice: dice ? dice.slice() : null,
      cube: Game.cube, cubeOwner: Game.cubeOwner, turnNumber: Game.turnNumber,
      playMs: Math.max(0, Date.now() - Game.startedAt), match: Game.match || null,
      ratings: Game.ratings, cubeDecisions: Game.cubeDecisions, log: Game.log, aiScores: Game.aiScores,
      gid: Game.gid,
    };
    try { localStorage.setItem(CPU_KEY, JSON.stringify(d)); }
    catch (_) {
      /* אחסון מלא — שומרים לפחות את הלוח, בלי השידור החוזר */
      d.ratings = []; d.log = []; d.cubeDecisions = []; d.aiScores = [];
      try { localStorage.setItem(CPU_KEY, JSON.stringify(d)); } catch (_) {}
    }
  }
  function cpuClear() {
    try { localStorage.removeItem(CPU_KEY); } catch (_) {}
  }
  function loadCpuSession() {
    try {
      const d = JSON.parse(localStorage.getItem(CPU_KEY));
      if (!d || !d.state || d.pid !== Profiles.active().id || Date.now() - d.ts > 14 * 864e5) return null;
      return d;
    } catch (_) { return null; }
  }

  function resumeCpu() {
    const d = loadCpuSession();
    if (!d) return renderResumeBtn();
    netTeardown();
    Game.mode = "cpu";
    Game.me = d.me || WHITE;
    Game.silentCoach = false; renderOppRank();
    Game.level = d.level || "medium";
    Game.variant = d.variant === "turkish" ? "turkish" : "regular"; setEngineVariant(Game.variant);
    Game.oppName = "המחשב";
    layoutPoints(); applyStripColors();
    setOpponentLabel("מחשב", "🤖");
    setMeLabel();
    $("#net-warn").hidden = true;
    $("#emoji-btn").hidden = true;
    Game.match = d.match || null;
    syncLevelUi(Game.level);
    showScreen("game");

    Game.gen++;
    stopTimer(); clearTimeout(Game.rollTimer);
    hideToast(); hideModal(); hideSheet();
    Game.challenge = Game.academy = Game.daily = null;
    Game.turkishAction = null; Game.naturalDouble = false;
    Game.state = Game.view = d.state;
    Game.ratings = d.ratings || []; Game.cubeDecisions = d.cubeDecisions || [];
    Game.log = d.log || []; Game.replay = null; Game.aiScores = d.aiScores || [];
    Game.coach = null; Game.lastCoach = null;
    Game.bearOffHinted = false;
    Game.gid = d.gid || newGid();        // אותו משחק אחרי סגירה — לא נספר פעמיים
    Game.cube = d.cube || 1; Game.cubeOwner = d.cubeOwner || 0; Game.cubeOffered = false;
    Game.turnNumber = d.turnNumber || 0;
    Game.dice = []; Game.diceWho = null; Game.diceUsed = [];
    Game.prefix = []; Game.chunks = []; Game.options = []; Game.sources = new Set(); Game.selected = null;
    Game.startedAt = Date.now() - (d.playMs || 0);
    Game.winShown = null; Game.gam = null;
    renderMatchChip();
    updateAvgChip(); updateButtons(); render(); updateWinBar(); updateGammonStrip(0); updateCubeDisplay();
    Analytics.track("cpu_resume", { level: Game.level });
    snack("ממשיכים מאיפה שעצרת");
    const g = Game.gen;
    if (d.toAct === Game.me) {
      if (d.dice) {
        Game.phase = "rolling";
        Game.dice = d.dice.slice(); Game.diceWho = Game.me;
        renderDice(true);
        startPlayerTurn(d.dice.slice());
      } else playerRollPhase();
    } else {
      Game.phase = "ai";
      updateButtons();
      status("תור המחשב");
      setTimeout(() => { if (!stale(g)) aiTurn(); }, T.handoff);
    }
  }

  /* ---------- חזרה למשחק אחרי סגירת האפליקציה ---------- */

  function saveOnlineSession() {
    if (!Game.net || !Game.net.started || !Game.net.snap) return;
    const d = {
      room: Game.net.room, role: Game.net.role, name: Game.oppName, av: Game.net.theirAv || null, variant: Game.variant,
      g: Game.net.g, gid: Game.net.gid || null, snap: Game.net.snap, result: Game.net.result || null,
      lr: Game.net.result ? Game.lastResult : null,
      matchLen: Game.net.matchLen || 0, ts: Date.now(),
      sd: !!Game.net.sd, tp: Game.net.theirPid || null, of: Game.net.offered == null ? null : Game.net.offered, dr: !!Game.net.dropped,
      rl: Game.net.rolled == null ? null : Game.net.rolled,
    };
    try { localStorage.setItem(ONLINE_KEY, JSON.stringify(d)); } catch (_) {}
    noteOpenGame();
  }
  function clearOnlineSession() {
    try { localStorage.removeItem(ONLINE_KEY); } catch (_) {}
    renderResumeBtn();
  }
  function loadOnlineSession() {
    try {
      const d = JSON.parse(localStorage.getItem(ONLINE_KEY));
      if (!d || !d.snap || Date.now() - d.ts > 6 * 3600e3) return null;
      d.name = cleanName(d.name);         // נשמר לפני שהשמות נוקו
      return d;
    } catch (_) { return null; }
  }

  function renderResumeBtn() {
    const b = $("#btn-resume");
    if (!b) return;
    const d = loadOnlineSession();
    const c = !d && loadCpuSession();
    b.hidden = (!d && !c) || !!Game.net;
    if (d) $("#resume-sub").textContent = `מול ${d.name}${d.result ? " · המשחק הסתיים" : ""}`;
    else if (c) $("#resume-sub").textContent =
      `מול המחשב · ${LEVEL_NAME[c.level] || ""}${c.variant === "turkish" ? " · טורקי" : ""}${c.match ? ` · משחק עד ${c.match.len}` : ""}`;
  }

  async function resumeOnline() {
    const d = loadOnlineSession();
    if (!d) return renderResumeBtn();
    Game.variant = d.variant; setEngineVariant(d.variant);
    Game.oppName = d.name;
    showScreen("online");
    lobbyState(d.role === "host" ? "host" : "join");
    $("#room-code").textContent = d.room;
    $("#join-input").value = d.room;
    const st = d.role === "host" ? $("#host-status") : $("#join-status");
    st.textContent = `מתחבר מחדש למשחק מול ${d.name}…`;
    try {
      await netOpen(d.role, d.room);
    } catch (e) {
      netError(st, "החיבור נכשל: " + e.message, resumeOnline);
      return;
    }
    Game.net.started = true;
    Game.net.theirName = d.name;
    Game.net.theirAv = safeAv(d.av);
    Game.net.matchLen = d.matchLen;
    Game.net.sd = !!d.sd;
    if (UUID_RE.test(d.tp || "")) Game.net.theirPid = d.tp;
    Game.net.first = d.snap.toAct;
    startMatch(d.matchLen);
    startOnlineGame(d.snap.me, d.snap.toAct, d.g, { resume: true, gid: d.gid });
    /* ייתכן שהחבר כבר קיבל ניצחון — רק אם הייתי בחוץ מספיק זמן */
    Game.net.away = Date.now() - (d.ts || 0) >= CLAIM_AFTER_LEFT * 900;
    Game.net.offered = d.of; Game.net.dropped = !!d.dr; Game.net.rolled = d.rl == null ? null : d.rl;
    if (d.result) {
      /* המשחק כבר הסתיים ונרשם — רק מחזירים את מסך הסיום, בלי לספור שוב */
      Game.net.result = d.result;
      /* הניקוד אחרי המשחק נמצא בתוצאה; תמונת המצב נשמרה לפניו */
      if (d.lr && d.lr.match) Game.match = Object.assign({}, d.lr.match);
      else if (d.snap.match) adoptMatchScore(mirrorMatch(d.snap.match));
      Game.net.seq = d.snap.seq; Game.net.snap = d.snap;
      Game.state = Game.view = d.snap.state;
      Game.cube = d.snap.cube;
      Game.phase = "over";
      Game.lastResult = d.lr || null;
      renderMatchChip(); updateButtons(); render();
      status("המשחק הסתיים");
      if (Game.lastResult) showGameOverModal();
      return;
    }
    Game.net.seq = -1;                    // כל תמונת מצב שתגיע חדשה יותר משלנו
    /* עד שהצד השני עונה לא מטילים: אולי הוא כבר שיחק בזמן שהיינו בחוץ */
    adoptSnap(Object.assign({}, d.snap, { me: -d.snap.me, match: mirrorMatch(d.snap.match) }), true);
    Game.net.phaseSync = true;
    Game.net.resumeAct = d.snap.toAct;
    Game.phase = "remote";
    updateButtons(); render();
    status(`ממתין ל${escapeHtml(d.name)} כדי לסנכרן…`);
    netSend({ t: "need" });
  }

  /* תמונת מצב שנשמרה אצלי מנקודת המבט שלי — ההיפוך שלה נראה כמו
     תמונה שהגיעה מהצד השני */
  const mirrorMatch = m => m && Object.assign({}, m, { a: m.b, b: m.a });

  function finishResumeSync() {
    if (!Game.net || !Game.net.phaseSync) return;
    Game.net.phaseSync = false;
    if (Game.net.resumeAct === Game.me) playerRollPhase();
    else { status(`ממתין ל${escapeHtml(Game.oppName)}…`); startTimer(-Game.me); }
  }

  /* ---------- מאמן גלוי מול חבר ----------
     כל שחקן בוחר לעצמו אם לראות ציון אחרי כל מהלך (בלי המהלך המומלץ).
     הבחירה עוברת בדופק (לשימוש עתידי) — היריב לא רואה אם המאמן פעיל. */
  const liveCoachOn = () => !!Profiles.active().liveCoach;

  /* תג הדרגה של היריב במשחק מול חבר. מתעדכן בכל דופק, כי הדרגה מגיעה בהודעת
     הפתיחה או מרשימת החברים. מול המחשב — אין תג. */
  function renderOppRank() {
    const rk = Game.mode === "online" ? theirRk() : null;
    let tag = $("#strip-ai .rk-tag");
    if (rk == null) { if (tag) tag.remove(); return; }
    if (tag && tag.dataset.d === String(rk)) return;
    if (!tag) { tag = document.createElement("span"); tag.className = "rk-tag"; $("#strip-ai .nm").after(tag); }
    tag.dataset.d = String(rk);
    tag.innerHTML = rankBadge(rk, 16) + escapeHtml(Rank.divName(rk));
  }

  function syncLiveCoachToggle() {
    const t = $("#livecoach-toggle");
    if (!t) return;
    t.classList.toggle("on", liveCoachOn());
    t.setAttribute("aria-checked", String(liveCoachOn()));
  }

  /* ---------- מצב החיבור ---------- */

  function updateNetIndicator() {
    const strip = $("#strip-ai");
    if (!Game.net || !Game.net.started || Game.mode !== "online") {
      strip.classList.remove("net-ok", "net-slow", "net-off");
      $("#net-claim").hidden = true;
      return;
    }
    const mineDown = Game.net.tr && !Game.net.tr.isOpen();
    const gap = Date.now() - (Game.net.heard || Game.net.lastSeen);
    const st = mineDown || gap >= 12000 ? "net-off" : gap >= 7000 ? "net-slow" : "net-ok";
    strip.classList.remove("net-ok", "net-slow", "net-off");
    strip.classList.add(st);
    const warn = $("#net-warn");
    const claim = $("#net-claim");
    const over = Game.phase === "over" || !!Game.net.result;
    const setClaim = on => {
      claim.hidden = !on;
      if (!on) { const c = warn.querySelector(".inline-confirm"); if (c) c.remove(); }
    };
    if (Game.net.left && over) {
      warn.hidden = false; setClaim(false);
      $("#net-warn-text").textContent = `${Game.oppName} עזב את המשחק`;
      return;
    }
    if (Game.net.left) {
      warn.hidden = false;
      const secs = Math.round((Date.now() - (Game.net.leftAt || Date.now())) / 1000);
      const can = secs >= CLAIM_AFTER_LEFT;
      $("#net-warn-text").textContent = can
        ? `${Game.oppName} עזב את המשחק ולא חזר`
        : `${Game.oppName} יצא מהמשחק — ממתין שיחזור…`;
      setClaim(can && claimablePhase());
      return;
    }
    if (Game.net.foul && !over) {
      warn.hidden = false;
      $("#net-warn-text").textContent = `התקבל מ${Game.oppName} מהלך לא חוקי, ולכן המשחק נעצר`;
      setClaim(claimablePhase());
      return;
    }
    warn.hidden = st !== "net-off";
    /* היריב נעלם (לא אני) לאורך זמן — אפשר לסיים ולקבל ניצחון */
    const quiet = gap;
    const can = !mineDown && !over && quiet >= CLAIM_AFTER_SILENT * 1000 && claimablePhase();
    setClaim(can);
    if (st === "net-off") {
      $("#net-warn-text").textContent = mineDown
        ? "החיבור שלך נפל — מתחבר מחדש…"
        : can ? `${Game.oppName} לא מחובר כבר ${Math.floor(quiet / 60000)} דקות`
        : `${Game.oppName} לא מחובר — ממתין שיחזור…`;
    }
  }

  /* ---------- ניצחון כשהיריב נעלם ----------
     יריב שיצא מהמשחק (או שהקשר איתו נעלם) בזמן שתורו — אחרי המתנה
     אפשר לסיים ולקבל ניצחון, כמו פרישה שלו. כשהוא חוזר, הדופק מעביר
     לו את התוצאה והמשחק נרשם אצלו כהפסד. */
  const CLAIM_AFTER_LEFT = 45;       // שניות אחרי שיצא במפורש
  const CLAIM_AFTER_SILENT = 120;    // שניות בלי שום סימן חיים
  const claimablePhase = () => Game.mode === "online" && !!Game.net && Game.net.started &&
    (Game.phase === "remote" || Game.phase === "cubeWait");

  function claimWin() {
    if (!claimablePhase()) return;
    inlineConfirm($("#net-claim"), "לסיים את המשחק ולקבל ניצחון?", () => {
      if (!claimablePhase()) return;
      Analytics.track("abandon_claim", { left: !!Game.net.left });
      $("#net-claim").hidden = true;
      $("#net-warn").hidden = true;
      gameOver(Game.me, "abandon");
    });
  }

  /* ---------- משחק עד N נקודות ----------
     0 = משחקים בודדים. כשמישהו מגיע ל-N פחות 1 בפעם הראשונה, המשחק
     הבא משוחק בלי קוביית הכפלה (חוק קרופורד), כמו בטורנירים. */
  let onlineMatchLen = 0;

  function startMatch(len) {
    Game.match = len ? { len, my: 0, their: 0, crawfordUsed: false, crawfordGame: false,
                         mySum: 0, myCnt: 0, theirSum: 0, theirCnt: 0 } : null;
  }
  const matchOver = () => !!Game.match && (Game.match.my >= Game.match.len || Game.match.their >= Game.match.len);
  function matchScoreMsg() {
    const m = Game.match;
    return m ? { len: m.len, a: m.my, b: m.their, cu: m.crawfordUsed, cg: m.crawfordGame } : null;
  }
  function adoptMatchScore(ms) {
    if (!ms) return;
    if (!Game.match || Game.match.len !== ms.len) startMatch(ms.len);
    Object.assign(Game.match, { my: ms.b, their: ms.a, crawfordUsed: !!ms.cu, crawfordGame: !!ms.cg });
  }
  function beginMatchGame() {
    const m = Game.match;
    if (!m) return;
    m.crawfordGame = !m.crawfordUsed && !matchOver() && (m.my === m.len - 1 || m.their === m.len - 1);
    if (m.crawfordGame) m.crawfordUsed = true;
  }
  function renderMatchChip() {
    const el = $("#match-chip");
    if (!el) return;
    const m = Game.match;
    el.hidden = !m;
    if (!m) return;
    el.innerHTML = `<b>${m.my}</b><span>–</span><b>${m.their}</b><small>עד ${m.len}${m.crawfordGame ? " · בלי קוביה" : ""}</small>`;
  }

  function requestRematch() {
    if (!Game.net) return goHome();
    Game.net.myRematch = true;
    netSend({ t: "rematch" });
    noteRematch();
    if (Game.net.role === "host" && Game.net.theirRematch) hostStartRematch();
  }

  function hostStartRematch() {
    /* המנצח של המשחק הקודם פותח (המארח הוא תמיד WHITE במשחק חדש) */
    const first = (Game.lastResult && Game.lastResult.won) ? WHITE
      : (Game.lastResult && Game.lastResult.draw) ? (Math.random() < 0.5 ? WHITE : BLACK)
      : BLACK;
    Game.net.myRematch = Game.net.theirRematch = false;
    const g = Game.net.g + 1;
    Game.net.lastGo = { t: "rematchGo", first, g };
    if (matchOver()) startMatch(Game.match.len);     // משחקון חדש מאפס
    Game.net.lastGoMatch = matchScoreMsg();
    netSend(Object.assign({ match: Game.net.lastGoMatch }, Game.net.lastGo));
    startOnlineGame(WHITE, first, g);
  }

  /* מצב בקשת המשחק החוזר במסך הסיום: באנר לבקשה נכנסת (קבל / לא עכשיו),
     ובקשה יוצאת מחכה עם אפשרות ביטול. בלי תפוגה — עד שעונים או יוצאים. */
  function noteRematch(msg) {
    const n = $("#m-note");
    if (!n || !Game.net) return;
    const opp = escapeHtml(Game.oppName);
    const mid = Game.match && !matchOver();
    const again = $("#m-again");
    if (again) {
      again.textContent = Game.net.myRematch ? `ממתין ל${Game.oppName}… · ביטול` : again.dataset.txt || "משחק חוזר";
      again.classList.toggle("waiting", !!Game.net.myRematch);
    }
    const rq = $("#m-rq");
    if (rq) {
      const show = Game.net.theirRematch && !Game.net.myRematch;
      rq.hidden = !show;
      if (show) {
        const r = Game.lastResult || {};
        const ask = mid ? `${opp} מוכן למשחק הבא` : r.won ? `${opp} רוצה נקמה — מקבל?` : `${opp} רוצה עוד סיבוב — מקבל?`;
        rq.innerHTML = `<span>${ask}</span>
          <button class="pill-btn gold" id="m-rq-yes">${mid ? "יאללה" : "קבל"}</button>
          <button class="pill-btn" id="m-rq-no">לא עכשיו</button>`;
        $("#m-rq-yes").onclick = requestRematch;
        $("#m-rq-no").onclick = declineRematch;
      }
    }
    n.hidden = !msg;
    n.textContent = msg || "";
  }
  function cancelRematch() {
    if (!Game.net) return;
    Game.net.myRematch = false;
    netSend({ t: "rematchCancel" });
    noteRematch("הבקשה בוטלה");
  }
  function declineRematch() {
    if (!Game.net) return;
    Game.net.theirRematch = false;
    netSend({ t: "rematchNo" });
    noteRematch();
  }


  function startOnlineGame(myColor, first, g, opt) {
    opt = opt || {};
    Analytics.track("online_game", { variant: Game.variant, match: Game.match ? Game.match.len : 0 });
    if (Game.net) {
      Game.net.g = g;
      /* מזהה המשחק נשמר עם המשחק: אחרי רענון באמצע לא נספור אותו פעמיים */
      Game.net.gid = opt.gid || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
      Game.net.seq = 0;
      Game.net.snap = null;
      Game.net.result = null;
      Game.net.behind = 0;
      Game.net.theirCoach = null;
      Game.net.phaseSync = false;
      Game.net.sawRoll = false;
      Game.net.offered = null; Game.net.dropped = false; Game.net.away = false;
      Game.net.foul = null; Game.net.fouls = 0; Game.net.vetting = null;
      Game.net.rollChk = null; Game.net.oppFrom = null; Game.net.rolled = null;
    }
    beginMatchGame();
    Game.gen++;
    clearTimeout(Game.rollTimer);
    Game.mode = "online";
    Game.me = myColor;
    Game.silentCoach = !liveCoachOn();   // ברירת מחדל: המאמן שותק עד הסוף
    renderOppRank();
    Game.level = "medium";              // המנוע עדיין מדרג, רק בלי להציג
    Game.turkishAction = null; Game.naturalDouble = false;
    Game.cube = 1; Game.cubeOwner = 0; Game.cubeOffered = false;
    if (Game.net) Game.net.drawPending = null;
    Game.state = initialState();
    Game.view = Game.state;
    Game.ratings = []; Game.cubeDecisions = []; Game.log = []; Game.replay = null;
    Game.aiScores = [];
    /* מזהה משותף לשני הצדדים: אותו חדר ואותו מספר משחק — כך השרת מצמיד את שני הדיווחים */
    Game.gid = Game.net && Game.net.room ? `o-${normalizeRoomCode(Game.net.room)}-${g}` : newGid();
    Game.turnNumber = 0;
    Game.dice = []; Game.diceWho = null; Game.diceUsed = [];
    Game.prefix = []; Game.chunks = [];
    Game.options = []; Game.sources = new Set(); Game.selected = null;
    Game.startedAt = Date.now();
    updateGammonStrip(0);                // משחק חדש — סיכויי המרס מתאפסים

    layoutPoints();                      // הלוח מסתובב לצד של השחקן
    applyStripColors();
    Game.oppName = (Game.net && Game.net.theirName) || "יריב";
    setOpponentLabel(Game.oppName, (Game.net && Game.net.theirAv) || "🙋");
    setMeLabel();
    $("#title-level").textContent = Game.variant === "turkish" ? "טורקי · מול חבר" : "מול חבר";
    $("#net-warn").hidden = true;
    $("#emoji-btn").hidden = false;
    $("#emoji-bar").hidden = true;
    hideToast(); hideModal(); hideSheet();
    updateAvgChip();
    showScreen("game");
    fitBoard();
    maybeShowTurkishIntro();

    const rec = (Stats.d.vs || {})[Game.oppName];
    const head = rec ? (() => { const pt = recPts(rec); return ` · המאזן מולו <b>${pt.pf}-${pt.pa}</b> נק׳`; })() : "";

    if (Game.net) netStable(first);
    renderMatchChip();
    const begin = () => {
      if (first === myColor) {
        Game.phase = "playerRoll";
        updateButtons();
        const dealMs = dealOpening();
        status("אתה פותח" + head);
        const g = Game.gen;
        if (dealMs) setTimeout(() => { if (!stale(g)) armAutoRoll(); }, dealMs);
        else armAutoRoll();
      } else {
        Game.phase = "remote";
        updateButtons();
        dealOpening();
        status(`${Game.oppName} פותח${head}`);
      }
    };
    if (opt.resume || !Game.net) return begin();
    /* שקף הפתיחה: עד ששניהם סיימו (או שהזמן עבר) אף אחד לא מטיל */
    Game.phase = "remote";
    updateButtons();
    status(`מתחילים מול ${escapeHtml(Game.oppName)}…`);
    Vs.start({ short: g > 1, begin, myFirst: first === myColor });   // g משותף לשני הצדדים
  }

  /* ---------- שקף פתיחה מול חבר ----------
     כ-2.8 שניות לפני המשחק הראשון בחיבור, כ-1.5 לפני משחק חוזר או
     המשחק הבא במשחקון. לחיצה בכל מקום מדלגת. כל צד מודיע "vsReady"
     כשסיים, והמשחק מתחיל כששניהם סיימו, או אחרי 4 שניות המתנה, או
     מיד אם היריב בגרסה ישנה שלא מכירה את השקף. */
  const Vs = {
    on: false, el: null, t1: 0, t2: 0, mine: false, their: false, begin: null, gen: 0, g: 0,
    start(o) {
      this.abort();
      this.on = true; this.mine = this.their = false;
      this.begin = o.begin; this.gen = Game.gen; this.g = Game.net.g;
      const opp = Game.oppName, rec = Rival.get(opp), sn = Rival.snap(rec);
      const zero = Object.assign({}, sn, { pf: 0, pa: 0 });
      const M = Game.match;
      const meta = [Game.variant === "turkish" ? "טורקי" : "רגיל",
        M ? `משחק עד ${M.len}` : "משחק בודד",
        M && (M.my || M.their) ? `<span dir="ltr">${M.my}–${M.their}</span> במשחקון` : ""].filter(Boolean).join(" · ");
      const lines = [Rival.lastTxt(rec, opp), Rival.streakTxt(rec, opp)].filter(Boolean);
      const el = document.createElement("div");
      el.id = "vs-ov";
      el.className = "vs-ov" + (o.short ? " short" : "") + (Fx.ok() ? "" : " calm");
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", `שקף פתיחה מול ${opp}`);
      el.innerHTML = `
        <div class="vs-box">
          <h2 class="vs-title" aria-live="polite">${Rival.headline(sn, o.short)}</h2>
          <p class="vs-meta">${meta}</p>
          <div class="vs-stage">
            ${Rival.faceHtml(sn, opp, Game.net.theirAv || "🙋", zero, { me: myRk() >= 0 ? myRk() : null, them: theirRk(), lk: Game.net.theirLook || null })}
            <div class="vs-mark" aria-hidden="true">VS</div>
            ${o.short ? "" : `<div class="vs-dice" aria-hidden="true">${dieHtml(6)}${dieHtml(5, true)}</div>`}
          </div>
          ${Rival.dotsHtml(sn.last)}
          ${lines.length ? `<p class="vs-lines">${lines.join(" · ")}</p>` : ""}
          <p class="vs-foot" id="vs-foot">${o.myFirst ? "אתה פותח. מוכן?" : `${escapeHtml(opp)} פותח. מוכן?`}</p>
          <button class="vs-skip" id="vs-skip">דלג</button>
        </div>`;
      document.body.appendChild(el);
      this.el = el;
      if (!o.short) netSend({ t: "rv", pf: sn.pf, pa: sn.pa });
      el.addEventListener("click", () => this.done());
      Rival.animate(el, o.short ? 250 : 650);
      if (!o.short) setTimeout(() => { if (this.el === el) Sfx.roll(); }, 450);
      this.t1 = setTimeout(() => this.done(), o.short ? 1500 : 2800);
      setTimeout(() => { const b = el.querySelector("#vs-skip"); b && b.focus({ preventScroll: true }); }, 50);
    },
    /* הצד שלי סיים (הזמן עבר או דילוג) */
    done() {
      if (!this.on || this.mine) return;
      this.mine = true;
      clearTimeout(this.t1);
      if (Game.net) netSend({ t: "vsReady", g: this.g });
      if (this.their || !Game.net || !Game.net.peerVs) return this.release();
      const f = this.el && this.el.querySelector("#vs-foot");
      if (f) f.textContent = `ממתין ל${Game.oppName}…`;
      this.t2 = setTimeout(() => this.release(), 4000);
    },
    theirs() {
      this.their = true;
      if (this.mine) this.release();
    },
    /* סוגר ומתחיל את המשחק — פעם אחת, ורק אם עדיין באותו משחק */
    release() {
      if (!this.on) return;
      const begin = this.begin, gen = this.gen;
      this.abort();
      if (begin && gen === Game.gen && Game.mode === "online") begin();
    },
    abort() {
      clearTimeout(this.t1); clearTimeout(this.t2);
      this.on = false; this.begin = null;
      const el = this.el; this.el = null;
      if (el) { el.classList.add("out"); setTimeout(() => el.remove(), 220); }
    },
  };

  function setOpponentLabel(name, av) {
    $("#strip-ai .nm").textContent = name;
    Game.oppAv = safeAv(av) || "🙋";
    setAv($("#strip-ai .avatar"), Game.oppAv);
    renderOppRank();
  }

  function setMeLabel() {
    const p = Profiles.active();
    $("#strip-me .nm").textContent = p.name;
    setAv($("#strip-me .avatar"), p.avatar);
    /* מסגרת ותג בצבע הדרגה — רק לשחקן מדורג */
    const st = rankSt(), strip = $("#strip-me");
    strip.classList.toggle("ranked", st.placed);
    setRankVars(strip, st);
    let tag = $("#strip-me .rk-tag");
    if (!st.placed) { if (tag) tag.remove(); return; }
    if (!tag) { tag = document.createElement("span"); tag.className = "rk-tag"; $("#strip-me .nm").after(tag); }
    tag.innerHTML = rankBadge(st.d, 16) + escapeHtml(Rank.divName(st.d));
  }

  /* ---------- מסך הלובי ---------- */

  function lobbyState(name) {
    ["choose", "host", "join"].forEach(s =>
      $("#lobby-" + s).hidden = s !== name);
  }

  /* מציג שגיאת רשת יחד עם מוצא: מעבר למצב מקומי בלי לגעת בקוד */
  function netError(el, msg, retry) {
    el.textContent = "";
    el.appendChild(document.createTextNode(msg + " "));
    if (!netConfigured()) return;
    const b = document.createElement("button");
    b.className = "pill-btn";
    b.textContent = "נסה מצב מקומי";
    b.onclick = () => { setForceLocal(true); retry(); };
    el.appendChild(b);
  }

  async function hostRoom(code) {
    Game.variant = onlineVariant;        // המארח קובע את סוג המשחק
    setEngineVariant(Game.variant);
    const room = typeof code === "string" ? code : makeRoomCode();
    $("#room-code").textContent = room;
    $("#host-status").textContent = netConfigured()
      ? "ממתין שהחבר יצטרף…"
      : "ממתין… (מצב מקומי: פתחו לשונית שנייה באותו דפדפן)";
    lobbyState("host");
    /* שעון המתנה — כדי שהמסך לא ייראה תקוע */
    const t0 = Date.now(), tEl = $("#host-wait-time");
    clearInterval(hostRoom.tick);
    tEl.textContent = "";
    hostRoom.tick = setInterval(() => {
      if ($("#lobby-host").hidden || document.body.dataset.screen !== "online") { clearInterval(hostRoom.tick); return; }
      const sec = Math.floor((Date.now() - t0) / 1000);
      tEl.textContent = sec < 5 ? "" : `ממתין כבר ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    }, 1000);
    try {
      await netOpen("host", room);
    } catch (e) {
      netError($("#host-status"), "החיבור נכשל: " + e.message, () => hostRoom(room));
    }
  }

  async function joinRoom() {
    const code = normalizeRoomCode($("#join-input").value);
    if (code.length !== 6) { $("#join-status").textContent = "צריך קוד בן 6 תווים"; return; }
    $("#join-status").textContent = "מתחבר…";
    try {
      await netOpen("guest", code);
      /* חוזרים על ההכרזה עד שהמארח עונה — כך זה עובד גם אם המארח חזר
         לאפליקציה רק אחרי כמה שניות, ולא רק אם היה מחובר ברגע המדויק */
      let tries = 0;
      for (let i = 0; i < 12 && Social.ready() && !socialPid(); i++) await delay(250);   // זהות חדשה נרשמת — בלעדיה אין קוביות מהשרת
      if (!Game.net) return;
      const announce = () => {
        if (!Game.net || Game.net.started) { clearInterval(Game.net && Game.net.helloTimer); return; }
        if (Game.net.tr.isOpen()) netSend({ t: "hello", v: NET_PROTO, name: myName(), pid: socialPid(), av: Profiles.active().avatar, vs: 1, sd: 1, rk: myRk(), lk: myLook() });
        if (++tries === 6) $("#join-status").textContent = "אין תשובה — בדקו את הקוד, או שהחבר יפתח את החדר מחדש";
      };
      announce();
      Game.net.helloTimer = setInterval(announce, 2500);
    } catch (e) {
      netError($("#join-status"), "החיבור נכשל: " + e.message, joinRoom);
    }
  }

  let lobbyFromFriends = false;   // החדר נפתח מהזמנה לחבר מסוים — "ביטול" מחזיר למסך החברים
  function openLobby() {
    lobbyFromFriends = false;
    lobbyState("choose");
    showScreen("online");
  }
  /* "עם חבר" הוא הכניסה היחידה: מסך החברים, וממנו הזמנה או קוד */
  $("#btn-online").onclick = () => { if (!askNameThen(() => showScreen("friends"))) showScreen("friends"); };
  $("#hub-invite").onclick = openLobby;
  $("#hub-join").onclick = () => {
    openLobby();
    $("#join-status").textContent = "";
    lobbyState("join");
    $("#join-input").focus();
  };
  $("#online-back").onclick = () => { netTeardown(); lobbyFromFriends = false; showScreen("friends"); };
  $("#lobby-host-btn").onclick = () => hostRoom();
  $("#online-match-seg").onclick = e => {
    const b = e.target.closest("button[data-m]");
    if (!b) return;
    onlineMatchLen = +b.dataset.m;
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
  };
  $("#btn-resume").onclick = () => (loadOnlineSession() ? resumeOnline() : resumeCpu());

  /* ---------- חברים ----------
     כל משחק מול חבר נרשם עם תאריך, וממנו נבנים רשימת החברים והטבלה
     השבועית. בלי שרת אין לנו את המשחקים של החברים זה מול זה, ולכן
     הטבלה היא שלך מול כל אחד מהם. */
  function logVsGame(name, pf, pa, draw) {
    const L = Stats.d.vsLog || (Stats.d.vsLog = []);
    L.push({ n: name, t: Date.now(), pf, pa, d: draw ? 1 : 0 });
    if (L.length > 500) L.splice(0, L.length - 500);
    Stats.save();
  }

  /* השבוע מתחיל ביום ראשון */
  function weekStart() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - d.getDay());
    return d.getTime();
  }

  function ago(t) {
    const days = Math.floor((Date.now() - t) / 86400e3);
    return days <= 0 ? "היום" : days === 1 ? "אתמול" : days < 7 ? `לפני ${days} ימים`
      : days < 30 ? `לפני ${Math.floor(days / 7)} שבועות` : "מזמן";
  }

  function renderFriends() {
    const box = $("#friends-box");
    const L = Stats.d.vsLog || [];
    const names = Object.keys(Stats.d.vs || {});
    box.hidden = !names.length;
    if (!names.length) return;
    const last = {}, week = {};
    const w0 = weekStart();
    for (const e of L) {
      last[e.n] = Math.max(last[e.n] || 0, e.t);
      if (e.t < w0) continue;
      const k = week[e.n] || (week[e.n] = { g: 0, pf: 0, pa: 0 });
      k.g++; k.pf += e.pf; k.pa += e.pa;
    }
    const wk = Object.entries(week).sort((a, b) => (b[1].pf - b[1].pa) - (a[1].pf - a[1].pa));
    $("#week-board").innerHTML = wk.length ? wk.map(([n, k]) => {
      const diff = k.pf - k.pa;
      const who = diff > 0 ? "אתה מוביל" : diff < 0 ? `${escapeHtml(n)} מוביל` : "שוויון";
      return `<li class="${diff > 0 ? "lead" : diff < 0 ? "trail" : ""}">
          <span class="wb-name">${escapeHtml(n)}</span>
          <span class="wb-who">${who}</span>
          <b dir="ltr">${k.pf}-${k.pa}</b>
          <small>${k.g} ${k.g === 1 ? "משחק" : "משחקים"}</small></li>`;
    }).join("") : `<li class="wb-empty">עוד לא שיחקת השבוע — הזמן חבר 👇</li>`;

    const real = new Set(Social.friends().map(f => f.name));
    const fr = names.filter(n => !real.has(n)).sort((a, b) => (last[b] || 0) - (last[a] || 0));
    $("#friends-hist-title").hidden = !fr.length;
    $("#friends-list").innerHTML = fr.map(n => {
      const rec = Stats.d.vs[n];
      return `<li class="${Rival.hot(rec) ? "rv-hot" : ""}">
          <span class="fr-av" aria-hidden="true">${escapeHtml([...n][0] || "?")}</span>
          <button class="fr-txt fr-open" data-open="${escapeHtml(n)}" aria-label="היריבות מול ${escapeHtml(n)}">${escapeHtml(n)}<small>${last[n] ? ago(last[n]) : ""}</small>${Rival.lineHtml(rec, n)}</button>
          <button class="pill-btn gold fr-inv" data-name="${escapeHtml(n)}">${Rival.cta(rec)}</button></li>`;
    }).join("");
  }

  /* הזמנה בלחיצה אחת: הקוד נוצר מיד, כך שחלון השיתוף נפתח עוד בתוך
     הלחיצה (דפדפנים חוסמים שיתוף שלא נובע ישירות ממנה), ורק אחריו
     החדר נפתח ברשת */
  $("#friends-list").onclick = e => {
    const b = e.target.closest(".fr-inv");
    if (b) return shareInviteTo(b.dataset.name);
    const o = e.target.closest("[data-open]");
    if (o) openRivalCard(o.dataset.open, null, () => shareInviteTo(o.dataset.open));
  };

  /* כרטיס יריבות קצר: מאזן, 5 אחרונים, שיאים, מארסים והיסטוריה אחרונה */
  function openRivalCard(name, av, onInvite) {
    const rec = Rival.get(name);
    const s = Rival.snap(rec);
    const n = s.n;
    const T = { w: "ניצחת", l: `${escapeHtml(name)} ניצח`, d: "תיקו" };
    const hist = rec && rec.last ? rec.last.slice(-5).reverse().map(e => `<li class="${e.r}">
        <span>${T[e.r]}${e.m ? ` <span dir="ltr">${e.r === "l" ? `${e.m[1]}–${e.m[0]}` : `${e.m[0]}–${e.m[1]}`}</span>`
          : e.k >= 3 ? " · מארס טורקי" : e.k === 2 ? " · מארס" : ""}${e.q ? " · פרישה" : ""}</span>
        <small>${e.r === "d" ? "" : `${e.r === "w" ? "+" : "−"}${e.p} נק׳ · `}${ago(e.t)}</small></li>`).join("") : "";
    showModal(`
      <div class="rv-card">
        ${Rival.faceHtml(s, name, av || "🙋")}
        ${n ? `${Rival.dotsHtml(s.last)}
        <p class="rv-line-big">${[Rival.lastTxt(rec, name), Rival.streakTxt(rec, name)].filter(Boolean).join(" · ")}</p>
        <div class="rv-facts">
          <div><b dir="ltr">${rec.w || 0}–${rec.l || 0}</b><small>משחקים${rec.d ? ` · ${rec.d} תיקו` : ""}</small></div>
          <div><b>${rec.bw || 0}</b><small>שיא רצף שלך</small></div>
          <div><b>${rec.bl || 0}</b><small>שיא רצף שלו</small></div>
          <div><b dir="ltr">${rec.gw || 0}–${rec.gl || 0}</b><small>מארסים</small></div>
        </div>
        ${hist ? `<h4 class="rv-h">אחרונים</h4><ul class="rv-hist">${hist}</ul>` : ""}
        <p class="rv-local">המאזן נשמר במכשיר הזה ומחושב מהמשחקים שלך מולו</p>`
        : `<p class="rv-line-big">עוד לא שיחקתם. המשחק הראשון פותח את היריבות.</p>`}
      </div>
      <div class="actions">
        <button class="pill-btn wide gold" id="m-rv-go">${Rival.cta(rec)}</button>
        <button class="pill-btn wide" id="m-rv-close">סגור</button>
      </div>`);
    $("#m-rv-go").onclick = () => { hideModal(); onInvite && onInvite(); };
    $("#m-rv-close").onclick = hideModal;
  }
  /* name — למי ההזמנה (לטקסט בלבד); בלי שם, הזמנה כללית */
  function shareInviteTo(name) {
    const code = makeRoomCode();
    const url = inviteLink(code);
    const text = name ? `${name}, בוא נשחק שש-בש! 🎲` : "בוא נשחק שש-בש! לחץ על הקישור ותצטרף ישר למשחק שלי 🎲";
    if (navigator.share) navigator.share({ title: "שש-בש", text, url }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text + "\n" + url)}`, "_blank", "noopener");
    openLobby();
    lobbyFromFriends = true;
    hostRoom(code);
  }
  $("#join-go").onclick = joinRoom;
  $("#join-input").oninput = e => { e.target.value = normalizeRoomCode(e.target.value); };
  $("#join-input").onkeydown = e => { if (e.key === "Enter") joinRoom(); };
  document.querySelectorAll("[data-lobby-back]").forEach(b => b.onclick = () => {
    netTeardown();
    /* הזנת קוד נפתחת רק ממסך החברים (או מקישור) — חוזרים לשם */
    if (lobbyFromFriends || !$("#lobby-join").hidden) { lobbyFromFriends = false; showScreen("friends"); }
    else lobbyState("choose");
  });

  $("#room-copy").onclick = async () => {
    const code = $("#room-code").textContent;
    try { await navigator.clipboard.writeText(code); $("#room-copy").textContent = "הועתק ✓"; }
    catch (_) { $("#room-copy").textContent = code; }
    setTimeout(() => { $("#room-copy").textContent = "העתק קוד"; }, 1800);
  };

  /* קישור אחד לכל דבר: מצטרף למשחק, ומי שנכנס דרכו נוסף לחברים (&f=) */
  const inviteLink = code => {
    const me = Social.ready() ? Social.me() : null;
    return `${location.origin}${location.pathname}?join=${code}${me && me.code ? `&f=${me.code}` : ""}`;
  };

  $("#room-share").onclick = async () => {
    const code = $("#room-code").textContent;
    const url = inviteLink(code);
    const text = `בוא נשחק שש-בש! לחץ על הקישור ותצטרף ישר למשחק שלי 🎲`;
    if (navigator.share) {
      try { await navigator.share({ title: "שש-בש", text, url }); } catch (_) {}
    } else {
      try { await navigator.clipboard.writeText(`${text}\n${url}`); $("#room-share span").textContent = "הועתק ✓"; setTimeout(() => { $("#room-share span").textContent = "שלח קישור לחבר"; }, 1800); }
      catch (_) {}
    }
  };

  $("#room-link").onclick = async () => {
    const url = inviteLink($("#room-code").textContent);
    try { await navigator.clipboard.writeText(url); $("#room-link span").textContent = "הועתק ✓"; }
    catch (_) { $("#room-link span").textContent = url; }
    setTimeout(() => { $("#room-link span").textContent = "העתק קישור"; }, 1800);
  };

  let pendingJoin = normalizeRoomCode(new URLSearchParams(location.search).get("join") || "");
  /* קישור הוספת חבר (?f=CODE) והזמנה מהתראה (?invite=ID) */
  let pendingFriend = normalizeRoomCode(new URLSearchParams(location.search).get("f") || "");
  let pendingInvite = (new URLSearchParams(location.search).get("invite") || "").toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(pendingInvite)) pendingInvite = "";
  /* הזמנה למשחק שמוסיפה גם לחברים — מוסיפים בשקט, בלי חלון שיקטע את ההצטרפות */
  let friendWithJoin = !!new URLSearchParams(location.search).get("join");
  try {
    if (pendingFriend) sessionStorage.setItem("pending-friend", pendingFriend + (friendWithJoin ? "+" : ""));
    else {
      const v = sessionStorage.getItem("pending-friend") || "";
      friendWithJoin = v.endsWith("+");
      pendingFriend = v.replace("+", "");
    }
    if (pendingInvite) sessionStorage.setItem("pending-invite", pendingInvite);
    else pendingInvite = sessionStorage.getItem("pending-invite") || "";
  } catch (_) {}
  /* ההתקנה הראשונה של ה-service worker טוענת את הדף מחדש — שומרים את הקוד כדי שלא ילך לאיבוד */
  try {
    if (pendingJoin) sessionStorage.setItem("pending-join", pendingJoin);
    else pendingJoin = sessionStorage.getItem("pending-join") || "";
  } catch (_) {}
  if (location.search) history.replaceState(null, "", location.pathname);
  function joinFromLink() {
    if (pendingJoin.length !== 6) return;
    const code = pendingJoin;
    pendingJoin = "";
    try { sessionStorage.removeItem("pending-join"); } catch (_) {}
    openLobby();
    lobbyState("join");
    $("#join-input").value = code;
    joinRoom();
  }

  /* ---------- החברים שלי: זהות, נוכחות, הזמנות והתראות (social.js) ----------
     כל שחקן מקבל זהות קבועה בשרת בלי הרשמה. חברים נוספים בקישור הוספה,
     בקוד חבר, או אוטומטית אחרי משחק משותף. הזמנה למשחק מגיעה לחבר מיד
     אם הוא באפליקציה, וכהתראה לטלפון אם לא. */
  const socialPid = () => { const m = Social.me(); return m ? m.id : undefined; };
  const socialMet = pid => { if (typeof pid === "string" && /^[0-9a-f-]{36}$/.test(pid)) Social.addById(pid); };
  const shownInvites = new Set();
  let openInvite = null;       // ההזמנה שמוצגת עכשיו בחלון

  /* מודיע לשרת שהמכשיר הזה משחק בשם השחקן הזה — פעם אחת בכל פתיחה */
  let linkedPid = null;
  function linkDevice(me) {
    if (!Remote.on || !Remote.aid || !me || !me.id || linkedPid === me.id) return;
    linkedPid = me.id;
    Social.link(Remote.aid).catch(() => { linkedPid = null; });
  }

  function socialBoot() {
    if (!Social.ready() || needsName()) return;   // בלי שם לא נרשמים בשרת
    Social.start(Profiles.active(), () => Profiles.save()).then(me => {
      if (!me) return;
      linkDevice(me);
      if (pendingFriend) addFriendFromLink();
      if (pendingInvite) { const id = pendingInvite; pendingInvite = ""; try { sessionStorage.removeItem("pending-invite"); } catch (_) {} openInviteById(id); }
    });
  }

  const friendsScreenOn = () => $("#screen-friends").classList.contains("on");
  Social.on("me", () => {
    if (friendsScreenOn()) renderSocial();
    publishRank(); checkPendingRanks();
    if (Game.mode === "online" && Game.net && Game.net.started && socialPid()) netSend({ t: "pid", pid: socialPid(), rk: myRk() });
  });
  Social.on("friends", () => { renderFriendsBtn(); if (friendsScreenOn()) { renderSocial(); renderFriends(); } });
  Social.on("presence", () => { renderFriendsBtn(); if (friendsScreenOn()) renderSocial(); });
  Social.on("push", () => { if (friendsScreenOn()) renderSocial(); });

  /* כפתור החברים במסך הבית: כמה מהם מחוברים עכשיו */
  function renderFriendsBtn() {
    const list = Social.ready() && Social.me() ? Social.friends() : [];
    const on = list.filter(f => Social.presence(f.id));
    const badge = $("#friends-badge");
    badge.hidden = !on.length;
    badge.textContent = on.length;
    $("#btn-online").setAttribute("aria-label", on.length
      ? `עם חבר — מחוברים עכשיו: ${on.map(f => f.name).join(", ")}` : "עם חבר");
    /* שורת מצב קצרה מתחת לכפתור */
    $("#online-sub").textContent = on.length ? `${on.length} ${on.length === 1 ? "מחובר" : "מחוברים"}` : "הזמן חבר";
  }
  Social.on("inbox", onInbox);
  Social.on("pending", list => {
    const inv = list.find(i => i.fresh && !shownInvites.has(i.id));
    if (inv) receiveInvite(inv);
  });

  function presenceText(f) {
    const p = Social.presence(f.id);
    if (p === "playing") return { cls: "play", txt: "באמצע משחק" };
    if (p) return { cls: "on", txt: "מחובר עכשיו" };
    const t = f.last_seen ? Date.parse(f.last_seen) : 0;
    return { cls: "", txt: (t ? "היה מחובר " + ago(t) : "לא מחובר") + (f.push ? " · יקבל התראה 🔔" : "") };
  }

  function renderSocial() {
    const me = Social.me();
    const ok = Social.ready() && !!me;
    $("#social-box").hidden = !ok;
    $("#s-move-wrap").hidden = !ok;
    $("#social-off").hidden = ok || !Social.ready();
    if (!ok) return;
    $("#s-code").textContent = me.code;

    const rank = f => { const p = Social.presence(f.id); return p === "idle" ? 0 : p === "playing" ? 1 : 2; };
    /* בתוך אותו מצב נוכחות: יריבות צמודה ופעילה קודם */
    const hot = f => Rival.hot(Rival.get(f.name)) ? 0 : 1;
    const list = Social.friends().slice().sort((a, b) =>
      rank(a) - rank(b) || hot(a) - hot(b) || (Date.parse(b.last_seen || 0) - Date.parse(a.last_seen || 0)));
    $("#sfriends-empty").hidden = list.length > 0;
    const nOn = list.filter(f => Social.presence(f.id)).length;
    $("#sf-count").textContent = !list.length ? "" : nOn ? `· ${nOn} ${nOn === 1 ? "מחובר" : "מחוברים"} עכשיו` : `· ${list.length}`;
    $("#sfriends").innerHTML = list.map(f => {
      const st = presenceText(f);
      const rec = Rival.get(f.name);
      return `<li data-id="${escapeHtml(f.id)}" class="${st.cls}${Rival.hot(rec) ? " rv-hot" : ""}">
          <span class="fr-av sf-av" aria-hidden="true">${avatarHtml(f.avatar)}<i class="sf-dot ${st.cls}"></i></span>
          <button class="fr-txt fr-open" data-sopen aria-label="היריבות מול ${escapeHtml(f.name)}">${escapeHtml(f.name)}${friendRk(f) != null ? `<span class="sf-rk">${rankBadge(friendRk(f), 15)}${Rank.divName(friendRk(f))}</span>` : ""}<small class="sf-st ${st.cls}">${st.txt}</small>${Rival.lineHtml(rec, f.name)}</button>
          <button class="pill-btn gold fr-inv" data-sinv>${Rival.cta(rec)}</button>
          <button class="sf-more" data-sdel aria-label="הסר את ${escapeHtml(f.name)} מהחברים">⋯</button></li>`;
    }).join("");
    renderNotifCard();
    /* אייפון, אפליקציה מותקנת ועדיין בלי חברים — כנראה הגיע עכשיו מספארי */
    if (Social.isIOS() && Social.isStandalone() && !list.length && !$("#s-move").dataset.auto) {
      $("#s-move").dataset.auto = "1";
      $("#s-move").hidden = false;
      $("#s-move-status").textContent = "עברת מספארי? הזן כאן את קוד ההעברה מההוראות";
    }
  }

  function renderNotifCard() {
    const el = $("#s-notif");
    const st = Social.pushState();
    let html = "";
    if (st === "off") html = `<span>🔔 קבל התראה לטלפון כשחבר מזמין אותך</span><button class="pill-btn gold" id="s-push-on">הפעל התראות</button>`;
    else if (st === "ios-install") html = `<span>📱 באייפון, התראות עובדות רק כשהאפליקציה מותקנת במסך הבית</span><button class="pill-btn gold" id="s-ios-how">איך מתקינים?</button>`;
    else if (st === "denied") html = `<span>🔕 ההתראות חסומות. כדי לקבל הזמנות: הגדרות הדפדפן ← הגדרות אתר ← 6besh.site ← התראות ← אפשר.</span>`;
    else if (st === "on") html = `<span id="s-push-msg">🔔 התראות פעילות במכשיר הזה</span><button class="pill-btn" id="s-push-test">שלח לי בדיקה</button>`;
    el.innerHTML = html;
    el.hidden = !html;
    const on = $("#s-push-on");
    if (on) on.onclick = async () => {
      on.disabled = true;
      try {
        const ok = await Social.enablePush();
        snack(ok ? "מעולה! מעכשיו תקבל התראה כשחבר מזמין אותך 🔔" : "ההתראות לא אושרו");
        if (ok) Analytics.track("push_enabled", { via: "friends" });
      } catch (_) { snack("לא הצלחתי להפעיל התראות — נסה שוב"); }
      renderSocial();
    };
    const how = $("#s-ios-how");
    if (how) how.onclick = showIosGuide;
    const test = $("#s-push-test");
    if (test) test.onclick = async () => {
      const msg = $("#s-push-msg");
      test.disabled = true;
      msg.textContent = "התראת בדיקה תגיע בעוד כ-6 שניות — צא עכשיו למסך הבית של הטלפון כדי לראות אותה";
      let r = null;
      try { r = await Social.testPush(6); } catch (_) {}
      Analytics.track("push_test", { sent: r && r.sent || 0 });
      msg.textContent = !r || !r.ok ? (r && r.error === "rate" ? "רגע, נסה שוב בעוד כמה שניות" : "הבדיקה לא נשלחה — בדוק את החיבור לאינטרנט")
        : r.sent ? "נשלחה ✓ לא הופיעה? בהגדרות הטלפון: התראות ← שש-בש ← אפשר התראות, ובדוק שמצב 'ריכוז' / 'נא לא להפריע' כבוי"
        : "לא נמצא מכשיר רשום — כבה והפעל שוב את ההתראות בהגדרות הטלפון ואז פתח את האפליקציה מחדש";
      setTimeout(() => { test.disabled = false; }, 20000);
    };
  }

  /* קוד העברה: הפרופיל (שם, אווטאר, סטטיסטיקה) נוסע יחד עם הזהות */
  const transferBlob = () => { const p = Profiles.active(); return { name: p.name, avatar: p.avatar, stats: p.stats }; };

  async function showIosGuide() {
    const share = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`;
    let code = "";
    try { code = await Social.createTransfer(transferBlob()); } catch (_) {}
    showModal(`
      <h2>התקנה למסך הבית ${ic("smartphone")}</h2>
      <div class="win-kind">כך תקבל התראה כשחבר מזמין אותך</div>
      <ol class="ios-steps">
        <li><span class="n">1</span><span>בספארי, הקש על כפתור השיתוף ${share} בתחתית המסך</span></li>
        <li><span class="n">2</span><span>גלול ובחר <b>"הוספה למסך הבית"</b>, ואז <b>"הוסף"</b></span></li>
        <li><span class="n">3</span><span>פתח את שש-בש <b>מהאייקון החדש</b>, היכנס ל"עם חבר" ← "מעבר לטלפון אחר"${code ? ` והזן את הקוד <b class="xfer-code">${code}</b>` : ""}</span></li>
        <li><span class="n">4</span><span>הקש <b>"הפעל התראות"</b> ואשר</span></li>
      </ol>
      <p class="note">${code ? "הקוד מעביר את החברים, השם והסטטיסטיקה. בתוקף 15 דקות. " : ""}נדרש iOS 16.4 ומעלה.</p>
      <div class="actions"><button class="pill-btn wide gold" id="m-ios-ok">הבנתי</button></div>`);
    $("#m-ios-ok").onclick = hideModal;
    Analytics.track("ios_guide_opened");
  }

  $("#s-move-toggle").onclick = () => {
    const box = $("#s-move");
    box.hidden = !box.hidden;
    $("#s-move-status").textContent = "";
  };
  $("#s-move-input").oninput = e => { e.target.value = normalizeRoomCode(e.target.value); };
  $("#s-move-input").onkeydown = e => { if (e.key === "Enter") claimTransfer(); };
  guardClick($("#s-move-make"), async () => {
    const st = $("#s-move-status");
    st.textContent = "יוצר קוד…";
    try {
      const code = await Social.createTransfer(transferBlob());
      st.innerHTML = `הקוד שלך: <b class="xfer-code" dir="ltr">${code}</b> — הזן אותו במכשיר החדש תוך 15 דקות`;
      Analytics.track("transfer_created");
    } catch (_) { st.textContent = "לא הצלחתי ליצור קוד — בדוק את החיבור"; }
  }, 1500);
  guardClick($("#s-move-go"), claimTransfer, 1500);

  async function claimTransfer() {
    const code = normalizeRoomCode($("#s-move-input").value);
    const st = $("#s-move-status");
    if (code.length !== 6) { st.textContent = "קוד העברה הוא 6 תווים"; return; }
    st.textContent = "מעביר…";
    try {
      const t = await Social.claimTransfer(code);
      const p = Profiles.active();
      const b = t.blob || {};
      p.name = String(b.name || t.name || p.name).slice(0, 14);
      if (safeAv(b.avatar)) p.avatar = b.avatar;
      if (b.stats) p.stats = Object.assign(Stats.blank(), b.stats);
      Profiles.save();
      await Social.adopt(p, t, () => Profiles.save());
      $("#s-move-input").value = "";
      $("#s-move").hidden = true;
      $("#s-add-status").textContent = `ברוך הבא בחזרה, ${p.name}! החשבון הועבר ✓`;
      renderHomeQuick(); renderSocial(); renderFriends();
      Analytics.track("transfer_claimed");
    } catch (e) {
      st.textContent = ((e && e.message) || "").includes("bg_no_such_transfer")
        ? "הקוד לא נמצא או שפג תוקפו — צור קוד חדש" : "ההעברה נכשלה — בדוק את החיבור";
    }
  }

  /* ---------- הוספת חבר ----------
     הקישור להוספה הוא קישור ההזמנה למשחק (inviteLink); כאן נשארה הוספה לפי קוד. */
  $("#s-add-toggle").onclick = () => {
    const box = $("#s-add");
    box.hidden = !box.hidden;
    if (!box.hidden) $("#s-add-input").focus();
  };
  $("#s-add-input").oninput = e => { e.target.value = normalizeRoomCode(e.target.value); };
  $("#s-add-input").onkeydown = e => { if (e.key === "Enter") addFriendByCode(); };
  guardClick($("#s-add-go"), addFriendByCode, 1200);

  function friendErr(e) {
    const m = (e && e.message) || "";
    if (m.includes("bg_no_such_code")) return "לא מצאתי חבר עם הקוד הזה — בדוק שוב";
    if (m.includes("bg_rate")) return "יותר מדי ניסיונות — נסה שוב בעוד שעה";
    if (m.includes("bg_self")) return "זה הקוד שלך 🙂";
    return "לא הצלחתי להוסיף — בדוק את החיבור לאינטרנט";
  }

  async function addFriendByCode() {
    const code = normalizeRoomCode($("#s-add-input").value);
    const st = $("#s-add-status");
    if (code.length !== 6) { st.textContent = "קוד חבר הוא 6 תווים"; return; }
    st.textContent = "מוסיף…";
    try {
      const f = await Social.addByCode(code);
      st.textContent = `${f.name} נוסף לחברים שלך ✓`;
      $("#s-add-input").value = "";
      $("#s-add").hidden = true;
      Analytics.track("friend_added", { via: "code" });
    } catch (e) { st.textContent = friendErr(e); }
  }

  async function addFriendFromLink() {
    const code = pendingFriend;
    pendingFriend = "";
    try { sessionStorage.removeItem("pending-friend"); } catch (_) {}
    try {
      const f = await Social.addByCode(code);
      Analytics.track("friend_added", { via: friendWithJoin ? "invite" : "link" });
      if (friendWithJoin) { snack(`${f.name} נוסף לחברים שלך ✓`); return; }
      showModal(`
        <div class="inv-av">${avatarHtml(f.avatar)}</div>
        <h2>${escapeHtml(f.name)} נוסף לחברים שלך ✓</h2>
        <p class="note">מעכשיו אפשר להזמין אחד את השני למשחק בלחיצה — והחבר יקבל התראה.</p>
        <div class="actions">
          <button class="pill-btn wide gold" id="m-fr-play">הזמן אותו למשחק</button>
          <button class="pill-btn wide" id="m-fr-close">אחר כך</button>
        </div>`);
      $("#m-fr-close").onclick = hideModal;
      $("#m-fr-play").onclick = () => {
        hideModal();
        const full = Social.friends().find(x => x.id === f.id) || f;
        inviteFriend(full);
      };
    } catch (e) {
      const m = (e && e.message) || "";
      if (!m.includes("bg_self")) snack(friendErr(e));
    }
  }

  /* רשימת החברים: הזמנה / הסרה */
  $("#sfriends").onclick = e => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    const f = Social.friends().find(x => x.id === li.dataset.id);
    if (!f) return;
    if (e.target.closest("[data-sinv]")) { inviteFriend(f); return; }
    if (e.target.closest("[data-sopen]")) { openRivalCard(f.name, f.avatar, () => inviteFriend(f)); return; }
    const del = e.target.closest("[data-sdel]");
    if (del) inlineConfirm(li, `להסיר את ${escapeHtml(f.name)} מהחברים?`, () => {
      Social.removeFriend(f.id).catch(() => snack("ההסרה נכשלה — נסה שוב"));
    });
  };

  /* ---------- הזמנה יוצאת ----------
     קודם בוחרים סוג ואורך משחק (נזכר מהפעם הקודמת), ואז נפתח חדר
     במסך "שחק עם חבר" וההזמנה נשלחת */
  function inviteFriend(f) {
    let v = onlineVariant, m = onlineMatchLen;
    const segV = [["regular", "רגיל"], ["turkish", "טורקי"]]
      .map(([k, t]) => `<button data-v="${k}" class="${k === v ? "on" : ""}">${t}</button>`).join("");
    const segM = [[0, "בודד"], [3, "עד 3"], [5, "עד 5"], [7, "עד 7"]]
      .map(([k, t]) => `<button data-m="${k}" class="${k === m ? "on" : ""}">${t}</button>`).join("");
    showModal(`
      <div class="inv-av">${avatarHtml(f.avatar)}</div>
      <h2>להזמין את ${escapeHtml(f.name)}?</h2>
      <div class="inv-opts">
        <div class="lobby-variant"><span class="seg-lbl">סוג משחק</span><div class="seg wide-seg" id="m-inv-v">${segV}</div></div>
        <div class="lobby-variant"><span class="seg-lbl">אורך המשחק</span><div class="seg wide-seg" id="m-inv-m">${segM}</div></div>
      </div>
      <div class="actions">
        <button class="pill-btn wide gold" id="m-inv-send">שלח הזמנה</button>
        <button class="pill-btn wide" id="m-inv-cancel">ביטול</button>
      </div>`);
    const pick = (id, attr, set) => $(id).onclick = e => {
      const b = e.target.closest(`button[${attr}]`);
      if (!b) return;
      set(b.getAttribute(attr));
      [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
    };
    pick("#m-inv-v", "data-v", x => { v = x; });
    pick("#m-inv-m", "data-m", x => { m = +x; });
    $("#m-inv-cancel").onclick = hideModal;
    $("#m-inv-send").onclick = () => {
      onlineVariant = v; onlineMatchLen = m;
      document.querySelectorAll("#online-variant-seg button").forEach(c => c.classList.toggle("on", c.dataset.v === v));
      document.querySelectorAll("#online-match-seg button").forEach(c => c.classList.toggle("on", +c.dataset.m === m));
      hideModal();
      sendInvite(f);
    };
  }

  async function sendInvite(f) {
    const code = makeRoomCode();
    openLobby();
    lobbyFromFriends = true;
    hostRoom(code);
    const st = $("#host-status");
    st.textContent = `שולח הזמנה ל${f.name}…`;
    Analytics.track("invite_sent");
    try {
      const r = await Social.invite(f, code, onlineMatchLen, onlineVariant);
      if (!Game.net || Game.net.room !== code) { Social.cancelInvite(r.id, f.id); return; }
      hostInvite = { id: r.id, to: f.id, name: f.name };
      st.textContent = r.online ? `${f.name} מחובר — ממתין שיאשר…`
        : r.sent ? `נשלחה התראה ל${f.name} 🔔 ממתין שיצטרף…`
        : `${f.name} לא מחובר כרגע ואין לו התראות — שלח לו גם את הקישור 👇`;
    } catch (e) {
      const m = (e && e.message) || "";
      st.textContent = m.includes("bg_rate") ? "יותר מדי הזמנות בדקה האחרונה — חכה רגע"
        : m.includes("bg_not_friend") ? `${f.name} עוד לא הוסיף אותך כחבר — שלח לו את הקישור 👇`
        : "ההזמנה לא נשלחה — אפשר לשלוח לחבר את הקישור 👇";
    }
  }

  function cancelHostInvite() {
    if (!hostInvite) return;
    Social.cancelInvite(hostInvite.id, hostInvite.to);
    hostInvite = null;
  }

  /* ---------- הודעות נכנסות ---------- */
  function onInbox(m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "invite") { verifyInvite(m); return; }
    if (m.t === "cancel") {
      if (openInvite && openInvite.id === m.id) { openInvite = null; hideModal(); snack("החבר ביטל את ההזמנה"); }
      return;
    }
    if ((m.t === "declined" || m.t === "busy") && hostInvite && hostInvite.id === m.id) {
      const name = hostInvite.name;
      hostInvite = null;
      if (Game.net && !Game.net.started) {
        $("#host-status").textContent = m.t === "busy" ? `${name} באמצע משחק אחר כרגע` : `${name} לא יכול עכשיו`;
      }
      return;
    }
    if (m.t === "accepted" && hostInvite && hostInvite.id === m.id && Game.net && !Game.net.started) {
      $("#host-status").textContent = `${hostInvite.name} מצטרף…`;
    }
  }

  /* הזמנה שהגיעה בערוץ המיידי מוצגת רק אחרי שהשרת מאשר שהיא קיימת,
     ממתינה ומיועדת אליי — ועם השם, האווטאר והחדר שהשרת מחזיר. כך
     הודעה מזויפת ("אמא מזמינה אותך" לחדר של זר) פשוט לא מופיעה */
  async function verifyInvite(m) {
    if (!m.id || typeof m.id !== "string" || shownInvites.has(m.id)) return;
    const inv = await Social.getInvite(m.id);
    if (inv && inv.fresh && inv.status === "pending") receiveInvite(inv);
  }

  const inOnlineGame = () => Game.mode === "online" && Game.net && Game.net.started && Game.phase !== "over";

  function receiveInvite(inv) {
    if (!inv || !inv.id || shownInvites.has(inv.id)) return;
    shownInvites.add(inv.id);
    if (inOnlineGame()) { Social.respond(inv, "busy"); return; }
    openInvite = inv;
    const kind = (inv.variant === "turkish" ? "שש-בש טורקי · " : "") +
      ({ 0: "משחק בודד", 3: "משחק עד 3", 5: "משחק עד 5", 7: "משחק עד 7" }[inv.match_len] || "משחק בודד");
    const busyCpu = $("#screen-game").classList.contains("on") && Game.mode === "cpu" && Game.phase !== "over" && Game.phase !== "idle";
    Sfx.pop && Sfx.pop();
    buzz([60, 40, 60]);
    showModal(`
      <div class="inv-av">${avatarHtml(inv.from_avatar)}</div>
      <h2>${escapeHtml(inv.from_name || "חבר")} מזמין אותך!</h2>
      <div class="win-kind">${kind}</div>
      ${busyCpu ? `<p class="note">המשחק הנוכחי מול המחשב ייסגר.</p>` : ""}
      <div class="actions">
        <button class="pill-btn wide gold" id="m-inv-yes">הצטרף למשחק</button>
        <button class="pill-btn wide" id="m-inv-no">לא עכשיו</button>
      </div>`);
    $("#m-inv-yes").onclick = () => { hideModal(); acceptInvite(inv); };
    $("#m-inv-no").onclick = () => { hideModal(); openInvite = null; Social.respond(inv, "declined"); Analytics.track("invite_declined"); };
  }

  function acceptInvite(inv) {
    openInvite = null;
    Social.respond(inv, "accepted");
    Analytics.track("invite_accepted");
    if (Game.mode !== "online" || !Game.net) Game.gen++;
    stopTimer();
    clearTimeout(Game.rollTimer);
    netTeardown();
    Game.phase = "idle";
    hideSheet(); hideToast();
    openLobby();
    lobbyState("join");
    $("#join-input").value = inv.room;
    joinRoom();
  }

  /* הקשה על התראה: ההקשה עצמה היא ההסכמה — מצטרפים ישר */
  async function openInviteById(id) {
    if (!Social.me()) { pendingInvite = id; return; }
    const inv = await Social.getInvite(id);
    if (!inv) return;
    shownInvites.add(inv.id);
    if (!inv.fresh) { snack(inv.status === "cancelled" ? "החבר ביטל את ההזמנה" : "ההזמנה כבר לא בתוקף"); return; }
    if (inOnlineGame()) { snack("אתה באמצע משחק — סיים אותו קודם"); return; }
    hideModal();
    acceptInvite(inv);
  }

  document.addEventListener("gesturestart", e => e.preventDefault());
  document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });


  /* ---------- דווח על בעיה ----------
     ההודעה נשמרת בשרת יחד עם פרטים טכניים בלבד: גרסה, מכשיר, גודל מסך,
     המסך הנוכחי והשגיאות האחרונות. בלי שם, בלי מזהה שחקן ובלי חברים */
  function reportCtx() {
    const ua = navigator.userAgent;
    return {
      os: /iPhone|iPad|iPod/.test(ua) ? "ios " + ((ua.match(/OS (\d+)_/) || [])[1] || "") : /Android/.test(ua) ? "android " + ((ua.match(/Android (\d+)/) || [])[1] || "") : "other",
      br: /CriOS|Chrome/.test(ua) ? "chrome" : /FxiOS|Firefox/.test(ua) ? "firefox" : /Safari/.test(ua) ? "safari" : "other",
      inst: ((window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true) ? 1 : 0,
      w: innerWidth, h: innerHeight, scr: document.body.dataset.screen || "",
      board: document.body.dataset.board || "", mode: Game.mode || "", phase: Game.phase || "",
      errs: Remote.lastErrs.map(e => `${e.m} @${e.at}`),
    };
  }
  function openReport() {
    hideSheet && hideSheet();
    showModal(`
      <h2>דווח על בעיה</h2>
      <p class="note">מה קרה, או מה היית רוצה שיהיה? נשלחים רק ההודעה ופרטים טכניים (גרסה, סוג מכשיר, מסך) — בלי השם שלך.</p>
      <label class="sr-only" for="fb-text">ההודעה</label>
      <textarea id="fb-text" maxlength="1000" rows="5" placeholder="למשל: אחרי ההכפלה הלוח נתקע"></textarea>
      <p class="fb-status" id="fb-status" aria-live="polite"></p>
      <div class="actions">
        <button class="pill-btn wide gold" id="fb-send" disabled>שלח</button>
        <button class="pill-btn wide" id="fb-cancel">ביטול</button>
      </div>`);
    const ta = $("#fb-text"), send = $("#fb-send");
    ta.oninput = () => { send.disabled = !ta.value.trim(); };
    $("#fb-cancel").onclick = hideModal;
    send.onclick = async () => {
      const msg = ta.value.trim();
      if (!msg) return;
      send.disabled = true; ta.disabled = true;
      $("#fb-status").textContent = "שולח…";
      try {
        const r = await fetch(`${NET_CONFIG.url}/rest/v1/rpc/bg_feedback_send`, {
          method: "POST", headers: { apikey: NET_CONFIG.key, "Content-Type": "application/json" },
          body: JSON.stringify({ p_aid: Remote.aid, p_msg: msg, p_v: APP_VERSION, p_ctx: reportCtx() }),
        });
        if (!r.ok) throw new Error((await r.text()).includes("bg_rate") ? "rate" : "http");
        Analytics.track("feedback_sent");
        hideModal();
        snack("תודה! ההודעה התקבלה", null, null, "heart-handshake");
      } catch (e) {
        $("#fb-status").textContent = e.message === "rate"
          ? "שלחת כבר כמה הודעות בשעה האחרונה — נסה שוב מאוחר יותר"
          : "לא הצלחתי לשלוח — בדוק את החיבור ונסה שוב";
        send.disabled = false; ta.disabled = false;
      }
    };
    setTimeout(() => ta.focus(), 50);
  }
  document.addEventListener("click", e => { if (e.target.closest("[data-report]")) openReport(); });

  /* ---------- אתגר יומי ---------- */

  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const dayBefore = key => {
    const d = new Date(key + "T12:00:00");
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  function seededRandom(seedText) {
    let h = 2166136261;
    for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h += 0x6D2B79F5;
      let t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* אותה עמדה לכל השחקנים באותו יום: משחקים מהלכים אקראיים מזרע התאריך
     עד שמגיעים לעמדה שיש בה לפחות 4 תוצאות שונות — כלומר יש באמת מה להחליט */
  function dailyPosition(key) {
    const rnd = seededRandom("6besh-" + key);
    const die = () => 1 + Math.floor(rnd() * 6);
    for (let attempt = 0; attempt < 40; attempt++) {
      let s = initialState();
      let color = rnd() < 0.5 ? WHITE : BLACK;
      const plies = 8 + Math.floor(rnd() * 14);
      for (let i = 0; i < plies && !winner(s); i++) {
        const finals = uniqueFinalStates(generateTurns(s, color, [die(), die()]));
        if (finals.length) s = finals[Math.floor(rnd() * finals.length)].state;
        color = -color;
      }
      if (winner(s)) continue;
      const dice = [die(), die()];
      if (uniqueFinalStates(generateTurns(s, WHITE, dice)).length >= 4) return { state: s, dice };
    }
    return { state: initialState(), dice: [3, 1] };
  }

  function dailyData() {
    const st = Profiles.active().stats;
    st.daily = st.daily || { last: null, streak: 0, best: 0, score: null };
    return st.daily;
  }

  function dailyStreakNow() {
    const d = dailyData();
    const t = todayKey();
    return (d.last === t || d.last === dayBefore(t)) ? d.streak : 0;
  }

  function renderDailyBtn() {
    const d = dailyData();
    const done = d.last === todayKey();
    const streak = dailyStreakNow();
    $("#daily-sub").textContent = done
      ? `הושלם היום · ציון ${d.score} · 🔥 ${streak}`
      : (streak ? `🔥 רצף של ${streak} ימים — אל תשבור אותו!` : "מצא את המהלך הטוב ביותר");
    $("#btn-daily").classList.toggle("done", done);
  }

  function finishChallenge() {
    const r = rateTurn(Game.turnStart, Game.me, Game.dice, Game.state);
    r.turn = 1; r.dice = Game.dice.slice();
    r.before = Game.turnStart; r.myMoves = Game.prefix.slice(); r.myAfter = Game.state; r.color = Game.me;
    Game.phase = "idle";
    const g = Game.gen;
    const refining = refineRating(r, Game.turnStart, Game.me, Game.dice, Game.state, g);
    if (refining) return refining.then(() => { if (!stale(g)) finishChallengeRest(r); });
    finishChallengeRest(r);
  }

  function finishChallengeRest(r) {
    const c = Game.challenge;
    c.result = r;
    Game.phase = "idle";
    render();

    const d = dailyData();
    const t = todayKey();
    c.firstToday = d.last !== t;
    if (c.firstToday) {
      d.streak = d.last === dayBefore(t) ? d.streak + 1 : 1;
      d.best = Math.max(d.best || 0, d.streak);
      d.last = t;
      d.score = r.score;
      Profiles.save();
      Analytics.track("daily_done", { score: r.score, streak: d.streak });
    }
    r.score >= 90 ? Sfx.win() : null;
    showToast(r);
    setTimeout(() => { if (Game.challenge === c && Game.phase === "idle") showChallengeResult(); }, 1600);
  }

  function showChallengeResult() {
    const c = Game.challenge;
    if (!c || !c.result) return;
    const r = c.result;
    const d = dailyData();
    const head = r.score >= 90 ? "🏆 מושלם!" : r.score >= 70 ? "👏 יפה מאוד" : r.score >= 50 ? "🙂 לא רע" : "😅 היה אפשר יותר טוב";
    const canCoach = coachAvailable(r);
    showModal(`
      <h3>${head}</h3>
      <p class="daily-score">${r.score}<span>/100</span></p>
      <p class="daily-streak">🔥 רצף: <b>${d.streak}</b> ימים · שיא: ${d.best}</p>
      ${c.firstToday ? "" : `<p class="note">כבר השלמת את האתגר היום — הציון הראשון נשמר (${d.score})</p>`}
      <p class="note">אתגר חדש מחכה מחר 🧩</p>
      ${canCoach ? `<div class="actions"><button class="pill-btn wide gold" id="m-daily-coach">🎬 הצג את המהלך הטוב ביותר</button></div>` : ""}
      <div class="actions">
        <button class="pill-btn wide ${canCoach ? "" : "gold"}" id="m-daily-share">📤 אתגר חבר</button>
        <button class="pill-btn wide" id="m-daily-home">מסך הבית</button>
      </div>`);
    const coachBtn = $("#m-daily-coach");
    if (coachBtn) coachBtn.onclick = () => { hideModal(); Game.lastCoach = r; openCoach(); $("#coach-close").textContent = "חזרה לתוצאה"; };
    $("#m-daily-home").onclick = () => { Game.challenge = null; hideModal(); goHome(); renderDailyBtn(); };
    $("#m-daily-share").onclick = async () => {
      const text = `קיבלתי ${d.score}/100 באתגר השש-בש היומי 🧩 (רצף ${d.streak} 🔥) — נראה אותך עושה יותר טוב:`;
      const url = location.origin + location.pathname;
      if (navigator.share) { try { await navigator.share({ title: "אתגר שש-בש יומי", text, url }); } catch (_) {} }
      else { try { await navigator.clipboard.writeText(`${text} ${url}`); snack("הועתק ✓"); } catch (_) {} }
    };
  }


  /* ---------- אקדמיה — 100 שלבים עם קושי עולה ---------- */

  function academyData() {
    const st = Profiles.active().stats;
    st.academy = st.academy || { levels: {}, version: ACADEMY_VERSION };
    if (st.academy.version !== ACADEMY_VERSION) {
      st.academy = { levels: {}, version: ACADEMY_VERSION };
      Profiles.save();
    }
    return st.academy;
  }

  function academyStars(lvIdx) {
    const d = academyData();
    return (d.levels[lvIdx] && d.levels[lvIdx].stars) || 0;
  }

  function academyTotalStars() {
    const d = academyData();
    let total = 0;
    for (const k in d.levels) total += (d.levels[k].stars || 0);
    return total;
  }

  function academyUnlocked(lvIdx) {
    if (lvIdx === 0) return true;
    return academyStars(lvIdx - 1) >= 1;
  }

  function starsForScore(score) {
    if (score >= 95) return 3;
    if (score >= 80) return 2;
    if (score >= 60) return 1;
    return 0;
  }

  function renderAcademyGrid() {
    const grid = $("#academy-grid");
    grid.innerHTML = "";
    const totalStars = academyTotalStars();
    $("#acad-stars-n").textContent = totalStars;

    for (let i = 0; i < 100; i++) {
      const btn = document.createElement("button");
      btn.className = "acad-cell";
      const unlocked = academyUnlocked(i);
      const stars = academyStars(i);
      btn.classList.toggle("locked", !unlocked);
      btn.classList.toggle("done", stars > 0);
      if (stars === 3) btn.classList.add("perfect");

      const num = document.createElement("span");
      num.className = "acad-num";
      num.textContent = i + 1;
      btn.appendChild(num);

      if (stars > 0) {
        const starRow = document.createElement("span");
        starRow.className = "acad-star-row";
        starRow.innerHTML = starsHtml(stars);
        btn.appendChild(starRow);
      } else if (!unlocked) {
        const lock = document.createElement("span");
        lock.className = "acad-lock";
        lock.innerHTML = ic("lock");
        btn.appendChild(lock);
      }

      if (unlocked) {
        const idx = i;
        btn.onclick = () => startAcademyLevel(idx);
      }
      grid.appendChild(btn);
    }
  }

  function renderAcademyBtn() {
    const total = academyTotalStars();
    const done = Object.keys(academyData().levels).length;
    if (done > 0) {
      $("#academy-sub").innerHTML = `${ic("star", "f")} ${total} · שלב ${Math.min(done + 1, 100)}`;
    } else {
      $("#academy-sub").textContent = "100 שלבים";
    }
  }

  /* תרגיל (אקדמיה / אתגר יומי) לא ממשיך שום משחק: הציון הממוצע, פס
     הסיכוי, סיכויי המרס והניקוד של משחק קודם לא שייכים לו */
  function freshHud() {
    Game.match = null; renderMatchChip();
    Game.winShown = null; Game.gam = null;
    updateAvgChip();
    updateWinBar();
    updateGammonStrip(0);
    updateCubeDisplay();
  }

  function startAcademyLevel(idx) {
    if (idx < 0 || idx >= ACADEMY_LEVELS.length) return;
    const lv = ACADEMY_LEVELS[idx];

    netTeardown();
    Game.mode = "cpu";
    Game.me = WHITE;
    Game.silentCoach = false; renderOppRank();
    Game.variant = "regular"; setEngineVariant("regular");
    Game.oppName = "המחשב";
    layoutPoints();
    applyStripColors();
    setOpponentLabel(`שלב ${idx + 1}`, "🎓");
    setMeLabel();
    $("#net-warn").hidden = true;
    $("#emoji-btn").hidden = true;
    showScreen("game");

    Game.gen++;
    stopTimer(); clearTimeout(Game.rollTimer);
    hideToast(); hideModal(); hideSheet();
    Game.challenge = null;
    Game.academy = { idx, result: null };
    Game.state = lv.state;
    Game.view = lv.state;
    Game.ratings = []; Game.cubeDecisions = []; Game.log = []; Game.replay = null;
    Game.coach = null; Game.lastCoach = null;
    Game.cube = 1; Game.cubeOwner = 0;
    Game.turnNumber = 0;
    Game.diceUsed = [];
    Analytics.track("academy_start", { level: idx + 1 });
    $("#title-level").textContent = `אקדמיה · שלב ${idx + 1}`;
    renderDice(true);
    beginMoveTurn(lv.dice, Game.gen);
    freshHud();
    status(`${ic("graduation-cap")} שלב ${idx + 1} — יצא <b>${lv.dice[0]}-${lv.dice[1]}</b> — מצא את המהלך הכי טוב`);
    updateButtons();
  }

  function finishAcademy() {
    const r = rateTurn(Game.turnStart, Game.me, Game.dice, Game.state);
    r.turn = 1; r.dice = Game.dice.slice();
    r.before = Game.turnStart; r.myMoves = Game.prefix.slice(); r.myAfter = Game.state; r.color = Game.me;
    Game.phase = "idle";
    const g = Game.gen;
    const refining = refineRating(r, Game.turnStart, Game.me, Game.dice, Game.state, g);
    if (refining) return refining.then(() => { if (!stale(g)) finishAcademyRest(r); });
    finishAcademyRest(r);
  }

  function finishAcademyRest(r) {
    const a = Game.academy;
    /* כששיחקת את המהלך הטוב ביותר rateTurn לא מחזיר מהלך מומלץ נפרד —
       המהלך שלך הוא ההמלצה. (קודם נלקח כאן המהלך הראשון ברשימת המהלכים
       החוקיים, שהוא שרירותי ולעתים הגרוע ביותר, והוצג כ"מומלץ".) */
    if (!r.bestMoves && !r.forced) { r.bestMoves = r.myMoves; r.bestIsMine = true; }
    a.result = r;
    Game.phase = "idle";
    render();

    const stars = starsForScore(r.score);
    const d = academyData();
    const prev = d.levels[a.idx];
    const prevStars = prev ? prev.stars : 0;
    if (stars > prevStars) {
      d.levels[a.idx] = { stars, score: r.score };
      Profiles.save();
    }
    Analytics.track("academy_done", { level: a.idx + 1, score: r.score, stars });
    r.score >= 90 ? Sfx.win() : null;
    showToast(r);
    setTimeout(() => { if (Game.academy === a && Game.phase === "idle") showAcademyResult(); }, 1600);
  }

  function showAcademyResult() {
    const a = Game.academy;
    if (!a || !a.result) return;
    const r = a.result;
    const stars = starsForScore(r.score);
    const starStr = starsHtml(stars);
    const head = stars === 3 ? `${ic("trophy")} מושלם!` : stars === 2 ? `${ic("thumbs-up")} יפה מאוד` : stars >= 1 ? `${ic("smile")} עברת!` : `${ic("meh")} נסה שוב`;
    const canCoach = !r.forced && r.bestMoves && r.bestMoves.length > 0;
    const nextUnlocked = a.idx + 1 < 100 && (stars >= 1 || academyUnlocked(a.idx + 1));
    const coachLabel = `${ic("clapperboard")} ${stars === 3 ? "ראה את המהלך (ניחשת נכון!)" : "הצג את המהלך הטוב ביותר"}`;
    showModal(`
      <h3>${head}</h3>
      <p class="daily-score">${r.score}<span>/100</span></p>
      <p class="acad-result-stars">${starStr}</p>
      <p class="acad-result-info">שלב ${a.idx + 1} מתוך 100</p>
      ${stars === 0 ? `<p class="note">צריך לפחות 60 כדי לעבור לשלב הבא</p>` : ""}
      ${canCoach ? `<div class="actions"><button class="pill-btn wide gold" id="m-acad-coach">${coachLabel}</button></div>` : ""}
      <div class="actions">
        <button class="pill-btn wide" id="m-acad-retry">${ic("refresh-cw")} נסה שוב</button>
        ${nextUnlocked ? `<button class="pill-btn wide gold" id="m-acad-next">${ic("play")} שלב ${a.idx + 2}</button>` : ""}
        <button class="pill-btn wide" id="m-acad-grid">חזרה לאקדמיה</button>
      </div>`);
    const coachBtn = $("#m-acad-coach");
    if (coachBtn) coachBtn.onclick = () => { hideModal(); Game.lastCoach = r; openCoach(); $("#coach-close").textContent = "חזרה לתוצאה"; };
    $("#m-acad-retry").onclick = () => { hideModal(); startAcademyLevel(a.idx); };
    const nextBtn = $("#m-acad-next");
    if (nextBtn) nextBtn.onclick = () => { hideModal(); startAcademyLevel(a.idx + 1); };
    $("#m-acad-grid").onclick = () => { Game.academy = null; hideModal(); showScreen("academy"); renderAcademyGrid(); };
  }

  $("#btn-academy").onclick = () => { showScreen("academy"); renderAcademyGrid(); };
  $("#academy-back").onclick = () => showScreen("home");

  /* ==================== אתגר יומי ==================== */

  const DAILY_KEY = "shesh-besh-daily-v1";

  /* היום לפי השעון של המכשיר (לא UTC — אחרת בין חצות לשתיים בלילה
     בישראל האתגר היה עדיין של אתמול). המפתח נשמר כ-YYYY-MM-DD */
  function todayStr() { return todayKey(); }
  /* לתצוגה: "28 בדצמבר" */
  function todayNice() {
    return new Date().toLocaleDateString("he-IL", { day: "numeric", month: "long" });
  }

  function dailySave(data) {
    try { localStorage.setItem(DAILY_KEY, JSON.stringify(data)); } catch (_) {}
  }

  function dailyLoad() {
    try { return JSON.parse(localStorage.getItem(DAILY_KEY)) || {}; } catch (_) { return {}; }
  }

  function todayDailyResult() {
    const d = dailyLoad();
    return d.date === todayStr() ? d : null;
  }

  function dailyLevelIndex() {
    const msPerDay = 86400000;
    const local = Date.now() - new Date().getTimezoneOffset() * 60000;
    return Math.floor(local / msPerDay) % DAILY_LEVELS.length;
  }

  function renderDailyBtn() {
    const res = todayDailyResult();
    const sub = $("#daily-sub");
    if (!sub) return;
    if (res) {
      sub.innerHTML = `היום ${starsHtml(res.stars)}`;
    } else {
      sub.textContent = "חדש היום";
    }
  }

  function startDailyChallenge() {
    if (todayDailyResult()) { showDailyPlayed(); return; }   // ניסיון אחד ביום
    const idx = dailyLevelIndex();
    const lv = DAILY_LEVELS[idx];

    netTeardown();
    Game.mode = "cpu";
    Game.me = WHITE;
    Game.silentCoach = false; renderOppRank();
    Game.variant = "regular"; setEngineVariant("regular");
    Game.oppName = "המחשב";
    layoutPoints();
    applyStripColors();
    setOpponentLabel("אתגר יומי", "🎯");
    setMeLabel();
    $("#net-warn").hidden = true;
    $("#emoji-btn").hidden = true;
    showScreen("game");

    Game.gen++;
    stopTimer(); clearTimeout(Game.rollTimer);
    hideToast(); hideModal(); hideSheet();
    Game.challenge = null;
    Game.academy = null;
    Game.daily = { idx, result: null };
    Game.state = lv.state;
    Game.view = lv.state;
    Game.ratings = []; Game.cubeDecisions = []; Game.log = []; Game.replay = null;
    Game.coach = null; Game.lastCoach = null;
    Game.cube = 1; Game.cubeOwner = 0;
    Game.turnNumber = 0;
    Game.diceUsed = [];
    Analytics.track("daily_start", { idx });
    $("#title-level").textContent = `אתגר יומי · ${todayNice()}`;
    renderDice(true);
    beginMoveTurn(lv.dice, Game.gen);
    freshHud();
    status(`${ic("target")} אתגר יומי — יצא <b>${lv.dice[0]}-${lv.dice[1]}</b> — מצא את המהלך הכי טוב`);
    updateButtons();
  }

  function finishDaily() {
    const r = rateTurn(Game.turnStart, Game.me, Game.dice, Game.state);
    r.turn = 1; r.dice = Game.dice.slice();
    r.before = Game.turnStart; r.myMoves = Game.prefix.slice(); r.myAfter = Game.state; r.color = Game.me;
    Game.phase = "idle";
    const g = Game.gen;
    const refining = refineRating(r, Game.turnStart, Game.me, Game.dice, Game.state, g);
    if (refining) return refining.then(() => { if (!stale(g)) finishDailyRest(r); });
    finishDailyRest(r);
  }

  function finishDailyRest(r) {
    const d = Game.daily;
    /* כששיחקת את המהלך הטוב ביותר rateTurn לא מחזיר מהלך מומלץ נפרד —
       המהלך שלך הוא ההמלצה. (קודם נלקח כאן המהלך הראשון ברשימת המהלכים
       החוקיים, שהוא שרירותי ולעתים הגרוע ביותר, והוצג כ"מומלץ".) */
    if (!r.bestMoves && !r.forced) { r.bestMoves = r.myMoves; r.bestIsMine = true; }
    d.result = r;
    Game.phase = "idle";
    render();

    const stars = starsForScore(r.score);
    if (!todayDailyResult()) dailySave({ date: todayStr(), stars, score: r.score });
    renderDailyBtn();
    Analytics.track("daily_done", { score: r.score, stars });
    r.score >= 90 ? Sfx.win() : null;
    showToast(r);
    setTimeout(() => { if (Game.daily === d && Game.phase === "idle") showDailyResult(); }, 1600);
  }

  function showDailyResult() {
    const d = Game.daily;
    if (!d || !d.result) return;
    const r = d.result;
    const stars = starsForScore(r.score);
    const starStr = "⭐".repeat(stars) + "☆".repeat(3 - stars);
    const head = stars === 3 ? "🏆 מושלם!" : stars === 2 ? "👏 יפה מאוד" : stars >= 1 ? "🙂 עברת!" : "😅 מחר יהיה טוב יותר";
    const canCoach = !r.forced && r.bestMoves && r.bestMoves.length > 0;
    const coachLabel = stars === 3 ? "🎬 ראה את המהלך (ניחשת נכון!)" : "🎬 הצג את המהלך הטוב ביותר";
    const shareText = `🎯 אתגר יומי שש-בש · ${todayNice()}\n${starStr} · ${r.score}/100\n6besh.site`;
    showModal(`
      <h3>${head}</h3>
      <p class="daily-score">${r.score}<span>/100</span></p>
      <p class="acad-result-stars">${starStr}</p>
      <p class="acad-result-info">אתגר יומי · ${todayNice()}</p>
      ${canCoach ? `<div class="actions"><button class="pill-btn wide gold" id="m-daily-coach">${coachLabel}</button></div>` : ""}
      <div class="actions">
        <button class="pill-btn wide" id="m-daily-share">📤 שתף תוצאה</button>
        <button class="pill-btn wide" id="m-daily-home">חזרה לתפריט</button>
      </div>`);
    const coachBtn = $("#m-daily-coach");
    if (coachBtn) coachBtn.onclick = () => { hideModal(); Game.lastCoach = r; openCoach(); $("#coach-close").textContent = "חזרה לתוצאה"; };
    $("#m-daily-share").onclick = () => {
      navigator.clipboard.writeText(shareText).catch(() => {});
      snack("הועתק ללוח ✓");
    };
    $("#m-daily-home").onclick = () => { Game.daily = null; hideModal(); showScreen("home"); renderDailyBtn(); };
  }

  /* כבר שיחקת היום: הציון, הטבלה, ואתגר חדש מחר */
  function showDailyPlayed() {
    const res = todayDailyResult();
    const stars = "⭐".repeat(res.stars) + "☆".repeat(3 - res.stars);
    const shareText = `🎯 אתגר יומי שש-בש · ${todayNice()}\n${stars} · ${res.score}/100\n6besh.site`;
    showModal(`
      <h3>🎯 אתגר יומי</h3>
      <p class="daily-score">${res.score}<span>/100</span></p>
      <p class="acad-result-stars">${stars}</p>
      <p class="acad-result-info">כבר שיחקת היום! אתגר חדש מחר.</p>
      <div class="actions">
        <button class="pill-btn wide gold" id="m-daily2-share">📤 שתף תוצאה</button>
        <button class="pill-btn wide" id="m-daily2-close">סגור</button>
      </div>`);
    $("#m-daily2-share").onclick = () => {
      navigator.clipboard.writeText(shareText).catch(() => {});
      snack("הועתק ללוח ✓");
      hideModal();
    };
    $("#m-daily2-close").onclick = () => hideModal();
  }

  $("#btn-daily").onclick = () => {
    if (todayDailyResult()) showDailyPlayed();
    else startDailyChallenge();
  };

  /* ---------- אימוג'י מול חבר ---------- */

  const EMOJIS = ["😂", "🔥", "😤", "👏", "😱", "🙏", "😎", "🤬"];
  let lastEmojiAt = 0;

  function flyEmoji(e, mine) {
    const el = document.createElement("div");
    el.className = "fly-emoji " + (mine ? "mine" : "theirs");
    el.textContent = e;
    $("#screen-game").appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  /* משפטים קצרים מוכנים מראש — נשלח רק המספר שלהם, כך שאין צ'אט חופשי
     (ואין מה לסנן) והטקסט תמיד יוצא כמו שהוא */
  const PHRASES = ["יפה! 👏", "איזה מזל 🍀", "אוי לא 😅", "תורך ⏳", "עוד משחק? 🎲", "משחק טוב 🤝", "סליחה, רגע 🙏", "ווואו 😮"];

  function sayBubble(i, mine) {
    const text = PHRASES[i];
    if (!text) return;
    const old = $("#screen-game").querySelector(`.say-bubble.${mine ? "mine" : "theirs"}`);
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "say-bubble " + (mine ? "mine" : "theirs");
    el.textContent = text;
    el.setAttribute("role", "status");
    $("#screen-game").appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function buildEmojiBar() {
    const bar = $("#emoji-bar");
    bar.innerHTML = `<div class="emo-row">${EMOJIS.map(e => `<button type="button" data-e="${e}">${e}</button>`).join("")}</div>
      <div class="say-row">${PHRASES.map((t, i) => `<button type="button" data-say="${i}">${t}</button>`).join("")}</div>`;
    const tooSoon = () => {
      const now = Date.now();
      if (now - lastEmojiAt < 1200) return true;
      lastEmojiAt = now;
      return false;
    };
    bar.querySelectorAll("[data-e]").forEach(b => b.onclick = () => {
      if (tooSoon()) return;
      bar.hidden = true;
      flyEmoji(b.dataset.e, true);
      netSend({ t: "emoji", e: b.dataset.e });
    });
    bar.querySelectorAll("[data-say]").forEach(b => b.onclick = () => {
      if (tooSoon()) return;
      bar.hidden = true;
      const i = +b.dataset.say;
      sayBubble(i, true);
      netSend({ t: "say", i });
      Analytics.track("quick_say", { i });
    });
    $("#emoji-btn").onclick = () => { bar.hidden = !bar.hidden; };
  }
  buildEmojiBar();

  /* ---------- ניווט בין מסכים ---------- */

  /* כרטיס העדכון ממתין עד שהשחקן במסך הבית (ראו showUpdateBtn) */
  let pendingUpdate = null;
  function maybeShowUpdate() {
    if (pendingUpdate && document.body.dataset.screen === "home") setTimeout(() => {
      if (pendingUpdate && document.body.dataset.screen === "home" && !celeBusy) pendingUpdate();
    }, 1200);
  }

  const SCREENS = ["welcome", "home", "game", "stats", "ranks", "online", "friends", "about", "academy"];
  function showScreen(name) {
    /* שכבות צפות שייכות למסך שממנו יצאנו — אחרת הן נשארות תלויות מעליו */
    hideModal(); hideSheet(); hideProfiles();
    $("#dbl-bar").hidden = true;
    SCREENS.forEach(s => $("#screen-" + s).classList.toggle("on", s === name));
    document.body.dataset.screen = name;   // ערכות הלוח צובעות את כל מסך המשחק
    syncThemeColor();
    Social.setStatus(name === "game" ? "playing" : "idle");
    if (name === "friends") { renderSocial(); renderFriends(); }
    if (name === "home") { setTimeout(maybeCele, 450); maybeShowUpdate(); renderFriendsBtn(); renderHomeQuick(); renderDailyBtn(); renderAcademyBtn(); renderResumeBtn(); markHomeScroll(); }
    if (name === "stats") renderStatsScreen();
    if (name === "ranks") renderRanksScreen();
    if (name === "game") fitBoard();
    setTimeout(armBack, 0);
  }

  /* אם יש תוכן מתחת לקו הקיפול — מסמנים את המסך כדי שתופיע דהיית הגלילה.
     בלעדיה, מסך שממורכז נראה כאילו זה כל מה שיש, והכפתורים התחתונים
     פשוט לא נמצאים. נמדד: במסך 360×640 עם שורת מאזן התוכן גולש ב-88px. */
  function markHomeScroll() {
    const sc = $("#screen-home .home-scroll");
    if (!sc) return;
    requestAnimationFrame(() => {
      const more = sc.scrollHeight - sc.clientHeight > 4 &&
        sc.scrollTop + sc.clientHeight < sc.scrollHeight - 4;
      $("#screen-home").classList.toggle("more", more);
    });
  }

  /* עוזב את המשחק הנוכחי: מבטל טיימרים תלויים כדי שהמחשב לא ימשיך לשחק ברקע */
  function goHome() {
    Game.gen++;
    stopTimer();
    clearTimeout(Game.rollTimer);
    netTeardown();
    Game.phase = "idle";
    hideSheet(); hideModal(); hideToast();
    showScreen("home");
  }

  /* ---------- כפתור "חזור" של המכשיר ----------
     בלי רשומת היסטוריה, "חזור" באנדרואיד (או החלקה בדפדפן) סוגר את האפליקציה
     מכל מסך. כשיש לאן לחזור — שכבה פתוחה או מסך משנה — מחזיקים רשומה אחת
     בהיסטוריה; "חזור" צורך אותה, מבצע צעד אחורה אחד ומחזיר אותה אם עדיין צריך.
     במסך הבית בלי שום שכבה פתוחה לא מחזיקים רשומה, כך ש"חזור" יוצא כרגיל. */
  const shown = el => !!el && !el.hidden && el.offsetParent !== null;
  function backAction() {
    if (!$("#avpick-backdrop").hidden) return () => closeAvatarPicker();
    if (!$("#modal-backdrop").hidden) return hideModal;
    if (!$("#level-backdrop").hidden) return () => { $("#level-backdrop").hidden = true; };
    if (!$("#sheet-backdrop").hidden) return hideSheet;
    if (!$("#profiles-backdrop").hidden) return hideProfiles;
    const cur = SCREENS.find(n => $("#screen-" + n).classList.contains("on"));
    if (!cur || cur === "home" || cur === "welcome") return null;
    if (cur === "game") {
      if (!$("#coach-bar").hidden) return closeCoach;
      if (!$("#replay-bar").hidden) return exitReplay;
      /* הצעת הכפלה פתוחה מחייבת תשובה — "חזור" לא עושה כלום, אבל לא יוצא */
      if (Game.phase === "cubeWait" || Game.phase === "cubeOffer") return () => {};
      return () => showSheet("game");   // התפריט — ממנו אפשר לצאת למסך הבית במפורש
    }
    const scr = $("#screen-" + cur);
    const lobbyBack = [...scr.querySelectorAll("[data-lobby-back]")].find(shown);
    const btn = lobbyBack || scr.querySelector(".sub-top .back");
    return btn ? () => btn.click() : () => showScreen("home");
  }
  function armBack() {
    try {
      if (backAction() && !(history.state && history.state.bgBack)) history.pushState({ bgBack: 1 }, "");
    } catch (_) {}
  }
  window.addEventListener("popstate", () => {
    const act = backAction();
    if (act) act();
    armBack();
  });
  /* כל פתיחה של מסך או שכבה קורית מלחיצה — בודקים אחריה אם צריך רשומה */
  document.addEventListener("click", () => setTimeout(armBack, 0), true);

  function startGame(level, forceTutorial = false) {
    netTeardown();
    Game.mode = "cpu";
    Game.me = WHITE;
    Game.silentCoach = false; renderOppRank();
    Game.level = level;
    Game.variant = pendingVariant; setEngineVariant(pendingVariant);
    startMatch(pendingMatch);
    Game.oppName = "המחשב";
    layoutPoints();
    applyStripColors();
    setOpponentLabel("מחשב", "🤖");
    setMeLabel();
    $("#net-warn").hidden = true;
    syncLevelUi(level);
    $("#level-backdrop").hidden = true;
    showScreen("game");

    /* המדריך רלוונטי רק לשש-בש רגיל; בטורקי מציגים הסבר חוקים נפרד */
    if (Game.variant === "regular" && level === "easy" && (forceTutorial || !Profiles.active().stats.tutorialDone)) {
      Game.phase = "idle";
      Game.dice = [];
      Game.state = initialState();
      Game.view = Game.state;
      stopTimer();
      updateButtons();
      render();
      Tutorial.start(() => newGame());
      return;
    }
    newGame();
    maybeShowTurkishIntro();
  }

  function syncLevelUi(level) {
    const base = LEVEL_NAME[level] || "מאמן אישי";
    $("#title-level").textContent = Game.variant === "turkish" ? "טורקי · " + base : base;
  }

  /* ---------- בחירת סוג משחק ---------- */

  let pendingVariant = "regular";       // הבחירה במסך רמת הקושי (מול המחשב)

  const VARIANT_NOTE = {
    regular: "שש-בש קלאסי — החוקים המוכרים.",
    turkish: "טורקי: 1-2 מחליף צדדים · 3-4 דאבל לבחירה · 5-6 מזיז 2 חיילים חופשי · דאבל = תור נוסף.",
  };

  /* הציון הממוצע שהמאמן נותן לכל רמה, מדוד במשחקים שלמים (רוב המשחקים
     בטווח). אם משנים את LEVEL_LOSS או TURKISH_BAND — למדוד שוב */
  const LEVEL_DESC = {
    regular: { easy: "75–85", medium: "85–95", hard: "95+" },
    turkish: { easy: "60–75", medium: "75–85", hard: "90+" },
  };

  function syncVariantNote() {

    for (const [lvl, range] of Object.entries(LEVEL_DESC[pendingVariant]))
      $(`#lvl-cards .lvl-card[data-v="${lvl}"] .lvl-q`).textContent = range;
    renderLevelRanks();
  }

  let pendingMatch = 0;                 // אורך המשחקון מול המחשב (0 = בודד)
  $("#cpu-match-seg").onclick = e => {
    const b = e.target.closest("button[data-m]");
    if (!b) return;
    pendingMatch = +b.dataset.m;
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
  };

  $("#variant-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    pendingVariant = b.dataset.v;
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
    syncVariantNote();
  };

  let onlineVariant = "regular";
  $("#online-variant-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    onlineVariant = b.dataset.v;
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
  };

  /* ---------- הסבר חוקי טורקי (פעם אחת לכל שחקן) ---------- */

  function maybeShowTurkishIntro() {
    if (Game.variant !== "turkish") return;
    if (Profiles.active().stats.turkishSeen) return;
    Profiles.active().stats.turkishSeen = true;
    Profiles.save();
    showModal(`
      <h2>שש-בש טורקי</h2>
      <div class="win-kind">ארבעה חוקים מיוחדים</div>
      <ul class="rules-list">
        <li><b dir="ltr">1-2</b> — מחליפים צדדים: היריב שלך הופך אליך ולהפך.</li>
        <li><b dir="ltr">3-4</b> — אתה בוחר איזה דאבל לשחק (1 עד 6).</li>
        <li><b dir="ltr">5-6</b> — אתה מעביר שני חיילים לכל מקום פנוי, קדימה או אחורה.</li>
        <li><b>דאבל</b> — כל דאבל מזכה בתור נוסף.</li>
      </ul>
      <p class="note">שאר החוקים כמו בשש-בש רגיל. בטורקי המאמן שקט בזריקות המיוחדות.</p>
      <div class="actions"><button class="pill-btn wide gold" id="m-turk-ok">הבנתי, יאללה</button></div>`);
    $("#m-turk-ok").onclick = hideModal;
  }

  /* ---------- בוחר הדאבל (זריקת 3-4) ---------- */

  function showDoubleChooser(cb) {
    const grid = $("#dbl-grid");
    grid.innerHTML = "";
    for (let d = 1; d <= 6; d++) {
      const btn = document.createElement("button");
      btn.className = "dbl-die";
      const on = PIPS[d];
      for (let i = 0; i < 9; i++) {
        const dot = document.createElement("span");
        if (on.includes(i)) dot.className = "dot";
        btn.appendChild(dot);
      }
      btn.onclick = () => {
        $("#dbl-bar").hidden = true;
        Sfx.place();
        cb(d);
      };
      grid.appendChild(btn);
    }
    $("#dbl-bar").hidden = false;
  }

  /* ---------- מסך הבית ---------- */

  function renderHomeQuick() {
    enforceLooks();
    rewardsIntro();
    renderRankChip();
    checkPendingRanks();
    const d = Stats.d;
    /* PR במקום הציון הממוצע: הוא בסולם התחרותי המקובל, סופר גם את
       החלטות הקוביה, ואפשר להשוות אותו לעולם שבחוץ. */
    const pr = Stats.pr();
    const p = Profiles.active();
    setAv($("#who-av"), p.avatar);
    $("#who-name").textContent = p.name;
    applyMyLook();
    /* שלושה מספרים בכרטיס: PR, ניצחונות–הפסדים, רצף ניצחונות */
    const quick = $("#home-quick");
    quick.classList.toggle("empty", !d.games);
    quick.innerHTML = d.games
      ? `<span aria-label="PR ${pr == null ? "אין עדיין" : pr.toFixed(1)}"><b>${pr == null ? "—" : pr.toFixed(1)}</b><small>PR</small></span>` +
        `<span aria-label="${d.wins} ניצחונות, ${d.losses} הפסדים"><b><bdi dir="ltr">${d.wins}–${d.losses}</bdi></b><small>מאזן</small></span>` +
        `<span aria-label="${d.streak} ניצחונות ברצף"><b>${d.streak}</b><small>ברצף</small></span>`
      : "עוד אין משחקים. המספרים שלך יופיעו כאן אחרי המשחק הראשון";
  }

  /* יריבים לפי מספר המשחקים, הרב ביותר קודם */
  const rivalList = () =>
    Object.entries(Stats.d.vs || {}).sort((a, b) => (b[1].w + b[1].l) - (a[1].w + a[1].l));

  /* נקודות המאזן מול יריב, עם המרה לאחור ממאזן ישן שספר רק משחקים */
  const recPts = r => ({
    pf: r.pf != null ? r.pf : (r.w || 0),
    pa: r.pa != null ? r.pa : (r.l || 0),
  });

  /* ---------- יריבות מול חבר ----------
     הכול נשמר מקומית, מנקודת המבט שלי: מאזן הנקודות (מארס = 2, מארס
     טורקי = 3, כפול הקובייה), התוצאות האחרונות, הרצף והשיאים. כל משחק
     נספר פעם אחת לפי המזהה שלו, גם אחרי רענון או חזרה למסך הסיום. */
  const Rival = {
    get(name) { return (Stats.d.vs || {})[name] || null; },
    snap(rec) {
      const pt = rec ? recPts(rec) : { pf: 0, pa: 0 };
      return { pf: pt.pf, pa: pt.pa, st: (rec && rec.st) || 0,
               last: rec && rec.last ? rec.last.slice(-5) : [],
               n: rec ? (rec.w || 0) + (rec.l || 0) + (rec.d || 0) : 0 };
    },
    record(res, points, kind, reason) {
      const vs = Stats.d.vs || (Stats.d.vs = {});
      const rec = vs[Game.oppName] || (vs[Game.oppName] = { w: 0, l: 0, d: 0, pf: 0, pa: 0 });
      if (rec.pf == null) rec.pf = rec.w || 0;   // המרה ממאזן ישן שספר רק משחקים
      if (rec.pa == null) rec.pa = rec.l || 0;
      const gid = Game.net && Game.net.gid;
      if (gid && rec.gk === gid) return { before: rec.gb || Rival.snap(rec), after: Rival.snap(rec), counted: false };
      const before = Rival.snap(rec);
      if (res === "w") { rec.w++; rec.pf += points; if (kind >= 2) rec.gw = (rec.gw || 0) + 1; }
      else if (res === "l") { rec.l++; rec.pa += points; if (kind >= 2) rec.gl = (rec.gl || 0) + 1; }
      else rec.d = (rec.d || 0) + 1;
      const st = rec.st || 0;
      rec.st = res === "w" ? Math.max(0, st) + 1 : res === "l" ? Math.min(0, st) - 1 : 0;
      rec.bw = Math.max(rec.bw || 0, rec.st);
      rec.bl = Math.max(rec.bl || 0, -rec.st);
      const e = { r: res, p: points, k: kind || 0, t: Date.now() };
      if (reason === "resign" || reason === "abandon") e.q = 1;
      if (Game.match && res !== "d") {
        const my = Game.match.my + (res === "w" ? points : 0), th = Game.match.their + (res === "l" ? points : 0);
        if (my >= Game.match.len || th >= Game.match.len) e.m = [my, th];   // סוף משחקון: הניקוד שלו
      }
      rec.last = (rec.last || []).concat(e).slice(-20);
      rec.t = e.t; rec.gk = gid || null; rec.gb = before;
      Stats.save();
      return { before, after: Rival.snap(rec), counted: true };
    },
    /* "בפעם האחרונה: ניצחת 5–3" / "דנה לקחה את האחרון" */
    lastTxt(rec, opp) {
      const e = rec && rec.last && rec.last[rec.last.length - 1];
      if (!e) return "";
      const sc = e.m ? ` <span dir="ltr">${e.r === "w" ? `${e.m[0]}–${e.m[1]}` : `${e.m[1]}–${e.m[0]}`}</span>`
        : e.k >= 3 ? " במארס טורקי" : e.k === 2 ? " במארס" : "";
      return e.r === "d" ? "בפעם האחרונה: תיקו"
        : e.r === "w" ? `בפעם האחרונה: ניצחת${sc}` : `${escapeHtml(opp)} לקח את האחרון${sc}`;
    },
    streakTxt(rec, opp) {
      const st = (rec && rec.st) || 0;
      return st >= 2 ? `${st} ניצחונות רצופים שלך` : st <= -2 ? `${escapeHtml(opp)} ברצף של ${-st} עליך` : "";
    },
    /* כותרת לפי ההקשר. again = משחק חוזר או המשחק הבא במשחקון */
    headline(s, again) {
      const lastE = s.last[s.last.length - 1];
      if (again) return lastE && lastE.r === "l" ? "נקמה מיידית?" : "סיבוב נוסף";
      const d = s.pf - s.pa;
      if (!s.n) return "יריבות חדשה מתחילה";
      if (s.st <= -3) return "אפשר בכלל לעצור אותו?";
      if (lastE && lastE.r === "l") return "זמן לנקמה?";
      if (d === 0) return "הכול פתוח. מי שובר שוויון?";
      if (d > 0) return "הוא בא לקחת לך את הכתר";
      return d === -1 ? "עוד ניצחון אחד וזה שוויון" : "צמצם את הפער";
    },
    dotsHtml(last, fresh) {
      if (!last.length) return "";
      const T = { w: "ניצחון", l: "הפסד", d: "תיקו" };
      return `<div class="rv-dots" role="img" aria-label="תוצאות אחרונות: ${last.map(e => T[e.r]).join(", ")}">${
        last.map((e, i) => `<i class="rv-dot ${e.r}${fresh && i === last.length - 1 ? " fresh" : ""}">${e.r === "w" ? "נ" : e.r === "l" ? "ה" : "ת"}</i>`).join("")}</div>`;
    },
    share(s) { return s.pf + s.pa ? Math.round(100 * s.pf / (s.pf + s.pa)) : 50; },
    /* יריבות צמודה ופעילה: הפרש של עד 2 נקודות ומפגש בשבועיים האחרונים */
    hot(rec) {
      if (!rec || !rec.t) return false;
      const pt = recPts(rec);
      return Math.abs(pt.pf - pt.pa) <= 2 && Date.now() - rec.t < 14 * 86400e3;
    },
    cta(rec) {
      const e = rec && rec.last && rec.last[rec.last.length - 1];
      return e && e.r === "l" ? "נקמה" : rec ? "אתגר" : "הזמן";
    },
    /* שורה ברשימת החברים: מי מחזיק בכתר, תוצאה אחרונה ורצף */
    lineHtml(rec, opp) {
      if (!rec) return "";
      const pt = recPts(rec);
      const d = pt.pf - pt.pa;
      const crown = d > 0 ? "👑 אתה מוביל" : d < 0 ? `👑 ${escapeHtml(opp)} מוביל` : "שוויון";
      const e = rec.last && rec.last[rec.last.length - 1];
      const st = rec.st || 0;
      const bits = [`${crown} <b dir="ltr">${pt.pf}–${pt.pa}</b>`];
      if (Math.abs(st) >= 2) bits.push(st > 0 ? `${st} ברצף שלך` : `${-st} ברצף שלו`);
      else if (e) bits.push(e.r === "w" ? "ניצחת אחרון" : e.r === "l" ? "הפסדת אחרון" : "תיקו אחרון");
      return `<small class="rv-row">${bits.join(" · ")}</small>`;
    },
    /* הפנים של היריבות: שני אווטארים, מאזן גדול, פס ונקודות. from = מצב
       קודם שממנו מונפשים המספרים והפס (במסך הסיום) */
    faceHtml(s, opp, oppAv, from, rk) {
      const lead = s.pf > s.pa ? "me" : s.pa > s.pf ? "them" : "";
      const f = from || s;
      const me = Profiles.active();
      /* דרגה מתחת לשם (בשקף הפתיחה) */
      const rkTag = d => rk && d != null ? `<span class="rv-rk">${rankBadge(d, 16)}${Rank.divName(d)}</span>` : "";
      return `<div class="rv-face">
          <div class="rv-side me${lead === "me" ? " lead" : ""}"><span class="rv-crown" aria-hidden="true">👑</span>
            <span class="rv-av${frameCls(myLook().frame)}">${avatarHtml(me.avatar, undefined, myLook().bg)}</span><b class="rv-nm${rk ? nameCls(myLook().name) : ""}">${escapeHtml(me.name)}</b>${rkTag(rk && rk.me)}</div>
          <div class="rv-mid"><div class="rv-score" aria-label="מאזן נקודות: ${s.pf} שלך, ${s.pa} של ${escapeHtml(opp)}">
              <span class="rv-n" data-to="${s.pf}">${f.pf}</span><span class="rv-dash" aria-hidden="true">—</span><span class="rv-n" data-to="${s.pa}">${f.pa}</span></div>
            <small>מאזן נקודות</small></div>
          <div class="rv-side them${lead === "them" ? " lead" : ""}"><span class="rv-crown" aria-hidden="true">👑</span>
            <span class="rv-av${rk && rk.lk ? frameCls(rk.lk.frame) : ""}">${avatarHtml(oppAv, undefined, rk && rk.lk ? rk.lk.bg : "")}</span><b class="rv-nm${rk && rk.lk ? nameCls(rk.lk.name) : ""}">${escapeHtml(opp)}</b>${rkTag(rk && rk.them)}</div>
        </div>
        <div class="rv-bar" aria-hidden="true"><i style="width:${Rival.share(f)}%" data-to="${Rival.share(s)}"></i></div>`;
    },
    /* מונה עולה למספרים ופס שזז אל הערך החדש */
    animate(root, delay) {
      if (!root) return;
      const calm = !Fx.ok();
      setTimeout(() => {
        root.querySelectorAll(".rv-n[data-to]").forEach(el => {
          const a = +el.textContent, b = +el.dataset.to;
          if (a === b) return;
          if (calm) { el.textContent = b; return; }
          const t0 = performance.now(), dur = 600;
          const step = now => {
            const k = Math.min(1, (now - t0) / dur);
            el.textContent = Math.round(a + (b - a) * k);
            if (k < 1) requestAnimationFrame(step); else el.classList.add("bump");
          };
          requestAnimationFrame(step);
        });
        root.querySelectorAll(".rv-bar i[data-to]").forEach(el => { el.style.width = el.dataset.to + "%"; });
      }, calm ? 0 : delay || 0);
    },
  };

  /* ---------- מסך הפתיחה (הפעלה ראשונה) ---------- */

  let welcomeAvatar = DRAWN[0].id;

  function buildWelcome() {
    /* שחקן ותיק שמשלים שם שומר על הדמות שכבר בחר */
    const cur = Profiles.active().avatar;
    const opts = DRAWN.filter(a => Rank.rewardDiv("avatar", a.id) < 0);
    if (cur) welcomeAvatar = cur;
    const on = opts.some(a => a.id === welcomeAvatar) ? welcomeAvatar : opts[0].id;
    $("#av-picker").innerHTML = opts.map(a =>
      `<button class="av-opt drawn${a.id === on ? " on" : ""}" data-av="${a.id}" aria-label="${a.name}">${avatarHtml(a.id)}</button>`).join("");
  }

  $("#av-picker").onclick = e => {
    const b = e.target.closest("[data-av]");
    if (!b) return;
    welcomeAvatar = b.dataset.av;
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
  };

  $("#welcome-name").oninput = e => {
    $("#welcome-go").disabled = !e.target.value.trim();
  };
  $("#welcome-name").onkeydown = e => {
    if (e.key === "Enter" && $("#welcome-name").value.trim()) finishWelcome();
  };
  guardClick($("#welcome-go"), finishWelcome);

  function finishWelcome() {
    const name = $("#welcome-name").value.trim();
    if (!name) return;
    const p = Profiles.active();
    p.name = name.slice(0, 14);
    p.avatar = welcomeAvatar;
    delete p.needsName;
    Profiles.isNew = false;
    delete Profiles.d.pendingWelcome;
    Profiles.save();
    Analytics.track("welcome_done", { link: Remote.viaLink, later: afterName ? 1 : 0 });
    Sfx.boot();                 // המחווה הראשונה — מרשה לדפדפן להשמיע צליל
    renderHomeQuick();
    const next = afterName; afterName = null;
    if (next) { socialBoot(); next(); return; }
    showScreen("home");
    joinFromLink();
    socialBoot();
  }

  /* שם רק כשצריך: לפני משחק מול חבר. מחזיר true אם צריך לחכות לשם */
  let afterName = null;
  const needsName = () => !!Profiles.active().needsName || !!Profiles.isNew;
  function askNameThen(next) {
    if (!needsName()) return false;
    afterName = next;
    $("#welcome-title").textContent = "איך לקרוא לך?";
    $("#welcome-sub").textContent = "השם יופיע אצל החבר שתשחק מולו.";
    $("#welcome-later").hidden = false;
    $("#welcome-name").value = "";
    $("#welcome-go").disabled = true;
    $("#welcome-go").textContent = "המשך";
    showScreen("welcome");
    setTimeout(() => $("#welcome-name").focus(), 60);
    return true;
  }
  $("#welcome-later").onclick = () => { afterName = null; showScreen("home"); };

  /* ---------- בורר דמות ----------
     גריד של הדמויות המצוירות, ומתחתיו האימוג'י של הגרסאות הקודמות */
  let avPickDone = null;
  let avPickProf = null;
  function openAvatarPicker(current, onPick, prof) {
    avPickDone = onPick;
    avPickProf = prof || null;
    const opt = (v, label) => {
      const locked = !!AV[v] && !hasItem("avatar", v, avPickProf);
      return `<button type="button" class="avp-opt${v === current ? " on" : ""}${locked ? " locked" : ""}" data-av="${v}"${v === current ? ' aria-current="true"' : ""}${locked ? ' aria-disabled="true"' : ""}>
        <span class="avp-face${AV[v] ? " drawn" : ""}">${avatarHtml(v)}</span>${label ? `<small>${label}</small>` : ""}${locked ? `<small class="lock-tag">${ic("lock")} ${lockText("avatar", v)}</small>` : ""}</button>`;
    };
    const avKey = a => hasItem("avatar", a.id, avPickProf) ? -1 : Rank.rewardDiv("avatar", a.id);
    $("#avp-drawn").innerHTML = DRAWN.map((a, i) => [a, i]).sort((x, y) => avKey(x[0]) - avKey(y[0]) || x[1] - y[1]).map(([a]) => opt(a.id, a.name)).join("");
    $("#avp-emoji").innerHTML = AVATARS.map(e => opt(e, "")).join("");
    $("#avpick-backdrop").hidden = false;
  }
  const closeAvatarPicker = () => { $("#avpick-backdrop").hidden = true; avPickDone = null; };

  /* ---------- גרירה למטה סוגרת מגש או חלון ----------
     מהידית ומכל מקום במגש, כשהוא גלול לראש. גרירה קצרה — המגש חוזר למקום. */
  const SWIPE_CLOSE = {
    "avpick-backdrop": () => closeAvatarPicker(),
    "level-backdrop": () => { $("#level-backdrop").hidden = true; },
    "sheet-backdrop": () => hideSheet(),
    "profiles-backdrop": () => hideProfiles(),
    "modal-backdrop": () => hideModal(),
  };
  Object.keys(SWIPE_CLOSE).forEach(id => {
    const bd = document.getElementById(id), sh = bd && bd.firstElementChild;
    if (!sh) return;
    let y0 = null, dy = 0, t0 = 0, drag = false;
    const reset = () => { sh.style.transition = ""; sh.style.transform = ""; bd.style.opacity = ""; };
    sh.addEventListener("touchstart", e => {
      if (e.touches.length !== 1 || bd.classList.contains("end") || e.target.closest("input, textarea, .seg-scroll")) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); drag = false;
    }, { passive: true });
    sh.addEventListener("touchmove", e => {
      if (y0 == null) return;
      const d = e.touches[0].clientY - y0;
      if (!drag) {
        if (d > 8 && sh.scrollTop <= 0) { drag = true; sh.style.transition = "none"; }
        else if (Math.abs(d) > 8) { y0 = null; return; }
      }
      if (drag) {
        dy = Math.max(0, d);
        sh.style.transform = `translateY(${dy}px)`;
        bd.style.opacity = String(Math.max(.4, 1 - dy / 600));
        if (e.cancelable) e.preventDefault();
      }
    }, { passive: false });
    const end = () => {
      if (!drag) { y0 = null; return; }
      const fast = dy / Math.max(1, Date.now() - t0) > .6;
      y0 = null; drag = false;
      sh.style.transition = "transform .18s ease-out";
      if (dy > 110 || (fast && dy > 40)) {
        sh.style.transform = "translateY(110%)";
        setTimeout(() => { SWIPE_CLOSE[id](); reset(); }, 170);
      } else {
        sh.style.transform = "";
        bd.style.opacity = "";
        setTimeout(reset, 200);
      }
    };
    sh.addEventListener("touchend", end);
    sh.addEventListener("touchcancel", end);
  });
  $("#avpick-backdrop").onclick = e => {
    if (e.target.id === "avpick-backdrop" || e.target.closest("#avp-close")) return closeAvatarPicker();
    const b = e.target.closest("[data-av]");
    if (!b) return;
    const done = avPickDone, v = b.dataset.av;
    if (AV[v] && !hasItem("avatar", v, avPickProf)) return lockedSnack("avatar", v);
    closeAvatarPicker();
    if (done && safeAv(v)) done(v);
  };

  /* ---------- ניהול פרופילים ---------- */

  function renderProfiles() {
    const host = $("#profiles-list");
    host.innerHTML = Profiles.d.list.map(p => {
      const s = p.stats;
      const rate = Stats.winRate(s);
      return `<div class="prof-row ${p.id === Profiles.d.active ? "on" : ""}" data-id="${p.id}">
        <button class="prof-av${AV[p.avatar] ? " drawn" : ""}${frameCls(myLook(p).frame)}" data-act="avatar" aria-label="החלף דמות">${avatarHtml(p.avatar, undefined, myLook(p).bg)}<i class="av-edit" aria-hidden="true">✎</i></button>
        <button class="prof-main" data-act="pick">
          <span class="prof-name">${escapeHtml(p.name)}</span>
          <span class="prof-sub">${s.games} משחקים · ${rate}% ניצחון${s.rated ? ` · ציון ${Stats.avgScore(s)}` : ""}</span>
        </button>
        <button class="prof-ico" data-act="rename" aria-label="שנה שם">${ic("pencil")}</button>
        ${Profiles.d.list.length > 1 ? `<button class="prof-ico" data-act="del" aria-label="מחק">${ic("trash-2")}</button>` : ""}
      </div>`;
    }).join("");
  }

  const escapeHtml = t => String(t).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function showProfiles() { renderProfiles(); $("#profiles-backdrop").hidden = false; }
  function hideProfiles() { $("#profiles-backdrop").hidden = true; }

  $("#who-chip").onclick = showProfiles;
  $("#profiles-backdrop").onclick = e => { if (e.target.id === "profiles-backdrop") hideProfiles(); };
  $("#profile-add").onclick = () => {
    const name = prompt("שם השחקן:", "");
    if (name && name.trim()) { Profiles.add(name.trim()); renderProfiles(); renderHomeQuick(); }
  };
  $("#profiles-list").onclick = e => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const id = btn.closest(".prof-row").dataset.id;
    const act = btn.dataset.act;
    if (act === "pick") { Profiles.setActive(id); hideProfiles(); renderHomeQuick(); socialBoot(); return; }
    if (act === "avatar") {
      const cur = Profiles.d.list.find(p => p.id === id);
      openAvatarPicker(cur && cur.avatar, v => {
        Profiles.setAvatar(id, v);
        renderProfiles(); renderHomeQuick();
        if (id === Profiles.active().id) Social.syncProfile();
        Analytics.track("avatar", { v: AV[v] ? v : "emoji" });
      }, cur);
      return;
    }
    if (act === "rename") {
      const cur = Profiles.d.list.find(p => p.id === id);
      const name = prompt("שם השחקן:", cur ? cur.name : "");
      if (name && name.trim()) Profiles.rename(id, name.trim());
    }
    if (act === "del") {
      inlineConfirm(btn, "למחוק את השחקן?", () => { Profiles.remove(id); renderProfiles(); renderHomeQuick(); });
      return;
    }
    renderProfiles();
    renderHomeQuick();
    if (id === Profiles.active().id) Social.syncProfile();
  };

  /* רמת הקושי נבחרת רק כאן; הרמה האחרונה מסומנת, כך שמשחק חוזר הוא לחיצה אחת */
  const LEVEL_KEY = "shesh-besh-level";
  $("#btn-play").onclick = () => {
    syncVariantNote();
    let last = "";
    try { last = localStorage.getItem(LEVEL_KEY) || ""; } catch (_) {}
    document.querySelectorAll("#lvl-cards .lvl-card").forEach(c => {
      const on = c.dataset.v === last;
      c.classList.toggle("last", on);
      if (on) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current");
    });
    renderLevelRanks();
    $("#level-backdrop").hidden = false;
  };
  $("#btn-stats").onclick = () => showScreen("stats");
  /* לחיצה על התמונה בכרטיס: בחירת תמונה חדשה לשחקן הפעיל */
  $("#hm-av").onclick = () => {
    const cur = Profiles.active();
    openAvatarPicker(cur.avatar, v => {
      Profiles.setAvatar(cur.id, v);
      renderHomeQuick();
      Social.syncProfile();
      Analytics.track("avatar", { v: AV[v] ? v : "emoji" });
    }, cur);
  };
  $("#rank-chip").onclick = () => { Analytics.track("ranks_open", { from: "home" }); showScreen("ranks"); };
  $("#btn-settings").onclick = () => showSheet("prefs");
  $("#btn-look").onclick = () => showSheet("look");
  $("#btn-about").onclick = () => { showScreen("about"); const v = $("#about-version"); if (v) v.textContent = "גרסה " + APP_VERSION; };
  { const lbl = $("#app-version-lbl"); if (lbl) lbl.textContent = "גרסה " + APP_VERSION; }

  $("#level-backdrop").onclick = e => { if (e.target.id === "level-backdrop") $("#level-backdrop").hidden = true; };
  $("#lvl-cards").onclick = e => {
    const b = e.target.closest(".lvl-card");
    if (!b) return;
    try { localStorage.setItem(LEVEL_KEY, b.dataset.v); } catch (_) {}
    confirmNewCpu(b, () => startGame(b.dataset.v));
  };

  document.querySelectorAll("[data-home]").forEach(b => b.onclick = () => showScreen("home"));

  /* היסטוריית המשחקים (צפייה במשחק ישן) הוסרה — מנקים את מה שנשמר במכשיר */
  try { Object.keys(localStorage).filter(k => k.startsWith("shesh-besh-history-")).forEach(k => localStorage.removeItem(k)); } catch (_) {}

  /* ---------- מסך הסטטיסטיקות ---------- */

  const GRADE_LABELS = [
    ["g-excellent", "מצוין"], ["g-verygood", "טוב מאוד"], ["g-good", "טוב"],
    ["g-ok", "סביר"], ["g-inaccurate", "לא מדויק"], ["g-mistake", "טעות"],
    ["g-blunder", "טעות חמורה"],
  ];

  function fmtDuration(ms) {
    const min = Math.round(ms / 60000);
    if (min < 60) return min + " דק׳";
    return Math.floor(min / 60) + " שע׳ " + (min % 60) + " דק׳";
  }

  function card(v, label, gold) {
    return `<div class="stat-card"><b${gold ? ' class="gold"' : ""}>${v}</b><span>${label}</span></div>`;
  }
  function row(label, v) {
    return `<div class="stat-row"><span>${label}</span><b>${v}</b></div>`;
  }

  function renderStatsScreen() {
    const d = Stats.d;
    const host = $("#stats-body");
    if (!d.games && !d.rated) {
      host.innerHTML = `<p class="stat-empty">עוד לא שיחקת משחק.<br>הסטטיסטיקות ייאספו מעצמן תוך כדי משחק.</p>
        <button class="pill-btn wide gold" id="stats-start">התחל לשחק</button>`;
      $("#stats-start").onclick = () => { showScreen("home"); $("#btn-play").click(); };
      return;
    }
    const avg = Stats.avgScore();
    const pr = Stats.pr();

    const vs = rivalList();
    const vsSection = vs.length ? `
      <div class="stat-sec">
        <h4>מאזן מול חברים · נקודות</h4>
        <div class="stat-rows">
          ${vs.map(([name, r]) => {
            const pt = recPts(r);
            const cls = pt.pf > pt.pa ? "lead" : pt.pf < pt.pa ? "trail" : "";
            const games = `<span class="vs-draw" dir="ltr">${r.w}–${r.l} משחקים${r.d ? ` · ${r.d} תיקו` : ""}</span>`;
            return `<div class="stat-row"><span>${escapeHtml(name)}</span>` +
                   `<span class="vs-rec">${games}<b class="${cls}" dir="ltr">${pt.pf}-${pt.pa}</b></span></div>`;
          }).join("")}
        </div>
      </div>` : "";

    /* מסך אחד: ארבעה מספרים עיקריים, הגרף והמאזן מול חברים. כל השאר ב"פירוט" */
    let html = `
      <div class="stat-sec">
        <div class="stat-grid g4">
          ${card(d.games, "משחקים")}
          ${card(Stats.winRate() + "%", "ניצחון", true)}
          ${card(pr == null ? "—" : pr.toFixed(1), pr == null ? "PR" : "PR · " + prLabel(pr).label, true)}
          ${card(d.streak, "רצף נוכחי")}
        </div>
      </div>

      ${recurringHtml()}

      ${!(d.kinds && d.kinds.total) ? "" : `<div class="stat-sec">
        <h4>איפה הלכו הנקודות</h4>
        ${kindsHtml(d.kinds, false, true)}
      </div>`}

      ${vsSection}

      <details class="stat-more"><summary>פירוט מלא</summary>
      <div class="stat-sec">
        <h4>עוד מספרים</h4>
        <div class="stat-grid">
          ${card(d.wins, "ניצחונות")}
          ${card(d.losses, "הפסדים")}
          ${card(avg == null ? "—" : avg, "ציון ממוצע", true)}
          ${card(d.pointsWon || 0, "נקודות", true)}
          ${d.draws ? card(d.draws, "תיקו") : ""}
        </div>
      </div>

      <div class="stat-sec">
        <h4>תוצאות</h4>
        <div class="stat-rows">
          ${row("ניצחון רגיל", d.winKind[1] || 0)}
          ${row("מארס (כפול)", d.winKind[2] || 0)}
          ${row("מארס טורקי (משולש)", d.winKind[3] || 0)}
          ${row("הפסד רגיל", d.lossKind[1] || 0)}
          ${row("הפסד במארס", d.lossKind[2] || 0)}
          ${row("הפסד במארס טורקי", d.lossKind[3] || 0)}
          ${row("נקודות זכית", d.pointsWon || 0)}
          ${row("נקודות הפסדת", d.pointsLost || 0)}
        </div>
      </div>

      <div class="stat-sec">
        <h4>לפי יריב</h4>
        <div class="stat-rows">
          ${["easy", "medium", "hard", "champion"].map(k => {
            const l = d.byLevel[k] || { g: 0, w: 0 };
            const pct = l.g ? Math.round(l.w / l.g * 100) : 0;
            return row(LEVEL_NAME[k], `${l.w}/${l.g}` + (l.g ? ` · ${pct}%` : ""));
          }).join("")}
          ${row("מול חבר", `${d.onlineWins || 0}/${d.onlineGames || 0}` +
            (d.onlineGames ? ` · ${Math.round((d.onlineWins || 0) / d.onlineGames * 100)}%` : ""))}
        </div>
      </div>`;

    if (d.rated) {
      const max = Math.max(...GRADE_LABELS.map(([c]) => d.dist[c] || 0), 1);
      html += `
        <div class="stat-sec">
          <h4>איכות המהלכים</h4>
          <div class="stat-rows">
            ${GRADE_LABELS.map(([cls, label]) => {
              const n = d.dist[cls] || 0;
              return `<div class="qbar ${cls}">
                <span class="lbl">${label}</span>
                <span class="track"><span class="fill" style="width:${n / max * 100}%"></span></span>
                <span class="val">${n}</span>
              </div>`;
            }).join("")}
          </div>
        </div>`;
    }

    html += `
      <div class="stat-sec">
        <h4>שיאים</h4>
        <div class="stat-grid">
          ${card(d.bestGame == null ? "—" : d.bestGame, "ציון הכי גבוה", true)}
          ${card(d.bestStreak, "רצף ניצחונות")}
          ${card(d.borneOff, "חיילים שהורדת")}
        </div>
      </div>

      <div class="stat-sec">
        <h4>מהלכים</h4>
        <div class="stat-rows">
          ${row("סה״כ תורות", d.turns)}
          ${row("מהלכים שנמדדו", d.rated)}
          ${row("מהלכים כפויים", d.forced)}
          ${row("ממוצע תורות למשחק", Stats.avgTurns())}
          ${row("הכאות שביצעת", d.hitsMade)}
          ${row("הכאות שספגת", d.hitsTaken)}
          ${row("כניסות מהבר", d.barEntries)}
          ${row("דאבלים שיצאו לך", d.doubles)}
          ${row("זמן משחק מצטבר", fmtDuration(d.playMs))}
        </div>
      </div>

      <button class="pill-btn wide" id="stats-reset">איפוס הסטטיסטיקות</button>
      </details>`;

    const me = Profiles.active();
    host.innerHTML = `<div class="stats-who"><span class="stats-av${AV[me.avatar] ? " drawn" : ""}">${avatarHtml(me.avatar)}</span><b>${escapeHtml(me.name)}</b>${infoBtn("pr", "מה זה PR")}</div>` +
      html;
    host.querySelectorAll("[data-practice]").forEach(b => b.onclick = () => {
      Analytics.track("mistake_practice", { k: b.dataset.k, level: +b.dataset.practice + 1 });
      startAcademyLevel(+b.dataset.practice);
    });
    host.querySelectorAll("[data-academy]").forEach(b => b.onclick = () => {
      Analytics.track("mistake_practice", { k: b.dataset.k, level: 0 });
      showScreen("academy"); renderAcademyGrid();
    });
    $("#stats-reset").onclick = () => {
      inlineConfirm($("#stats-reset"), "לאפס את כל הסטטיסטיקות?", () => {
        Stats.reset();
        renderStatsScreen();
      });
    };
  }

  /* ---------- גיליון הגדרות ---------- */

  /* גיליון אחד בשני מצבים: "game" — תפריט ☰ של המשחק (פעולות), "prefs" —
     הגדרות (העדפות בלבד). מהתפריט אפשר לעבור להגדרות. */
  /* שלושה מצבים: "game" — תפריט המשחק, "prefs" — הגדרות, "look" — עיצוב.
     הגדרות ועיצוב הן שתי לשוניות של אותו מגש */
  function setSheetMode(mode) {
    $("#sheet-title").textContent = mode === "game" ? "תפריט" : mode === "look" ? "עיצוב" : "הגדרות";
    $("#sheet-game").hidden = mode !== "game";
    $("#prefs-tabs").hidden = mode === "game";
    $("#sheet-prefs").hidden = mode !== "prefs";
    $("#sheet-look").hidden = mode !== "look";
    $("#prefs-tabs").querySelectorAll("button").forEach(b => {
      const on = b.dataset.v === mode;
      b.classList.toggle("on", on); b.setAttribute("aria-selected", on);
    });
    $("#sheet").scrollTop = 0;
  }
  function showSheet(mode = "game") {
    if (Game.phase === "cubeWait" || Game.phase === "cubeOffer") return;
    /* "הצע תיקו" רלוונטי רק במשחק פעיל מול חבר */
    $("#sheet-draw").hidden = !canOfferDraw();
    syncLiveCoachToggle();
    /* "פרוש" רק במשחק פעיל; "משחק חדש" רק מול המחשב — מול חבר הוא היה
       זהה ל"מסך הבית" */
    /* בצפייה במשחק שמור אין משחק פעיל — לא "משחק חדש" ולא "פרוש" */
    const inGame = Game.phase !== "idle";
    $("#sheet-new").hidden = Game.mode !== "cpu";
    $("#sheet-resign").hidden = !inGame;
    setSheetMode(mode);
    syncLockUi();
    $("#sheet-backdrop").hidden = false;
  }
  function hideSheet() { $("#sheet-backdrop").hidden = true; }

  $("#menu-btn").onclick = () => showSheet("game");
  $("#sheet-prefs-btn").onclick = () => setSheetMode("prefs");
  $("#sheet-look-btn").onclick = () => setSheetMode("look");
  /* ---------- לשוניות מחליקות (segmented control) ----------
     בכל .wide-seg רקע הבחירה הוא אלמנט אחד שזז מתחת לכפתורים. הוא עוקב
     אחרי המחלקה on, שהקוד הקיים ממשיך לשים כרגיל, ומתעדכן גם כשהלשוניות
     נעשות גלויות (גיליון שנפתח) או משנות רוחב. */
  function initSegThumbs() {
    document.querySelectorAll(".seg.wide-seg").forEach(seg => {
      if (seg.querySelector(".seg-thumb")) return;
      const th = document.createElement("span");
      th.className = "seg-thumb";
      th.setAttribute("aria-hidden", "true");
      seg.prepend(th);
      seg.classList.add("has-thumb");
      const place = () => {
        const on = seg.querySelector("button.on");
        if (!on || !seg.offsetWidth) { th.style.opacity = "0"; return; }
        th.style.opacity = "1";
        th.style.width = on.offsetWidth + "px";
        th.style.transform = `translateX(${on.offsetLeft}px)`;
      };
      new MutationObserver(place).observe(seg, { subtree: true, attributes: true, attributeFilter: ["class"] });
      if (window.ResizeObserver) new ResizeObserver(place).observe(seg);
      place();
    });
  }
  initSegThumbs();
  /* כניסה ראשונה: מסך הבית מתיישב בהדרגה, פעם אחת לפתיחה */
  document.body.classList.add("intro");
  setTimeout(() => document.body.classList.remove("intro"), 800);

  /* לשוניות העיצוב: רואים רק קטגוריה אחת */
  function setLookTab(v) {
    document.querySelectorAll("#look-tabs button").forEach(b => { const on = b.dataset.v === v; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    document.querySelectorAll("#sheet-look [data-look]").forEach(r => { r.hidden = r.dataset.look !== v; });
  }
  document.querySelectorAll("#look-tabs button").forEach(b => b.onclick = () => setLookTab(b.dataset.v));
  setLookTab("board");
  $("#prefs-tabs").querySelectorAll("button").forEach(b => b.onclick = () => setSheetMode(b.dataset.v));
  $("#sheet-draw").onclick = offerDraw;
  $("#sheet-backdrop").onclick = e => { if (e.target.id === "sheet-backdrop") hideSheet(); };
  /* לחיצה על התווית של שורת מתג מפעילה את המתג — מטרת לחיצה בכל רוחב השורה */
  document.querySelectorAll(".row > .toggle").forEach(t => {
    const lbl = t.parentElement.querySelector(".row-lbl");
    if (lbl) lbl.addEventListener("click", () => t.click());
  });
  guardClick($("#sheet-new"), () => {
    const go = () => {
      hideSheet();
      if (Game.match) startMatch(Game.match.len);   // משחק חדש באמצע משחקון — מתחילים את המשחקון מחדש
      newGame();
    };
    if (Game.phase === "over") go(); else confirmNewCpu($("#sheet-new"), go);
  });
  /* יציאה למסך הבית באמצע משחק מול חבר נספרת כפרישה — אחרת מי שיוצא
     לא מקבל הפסד בכלל (היציאה מוחקת את המשחק השמור). סגירת האפליקציה
     אינה יציאה: אפשר לחזור ולהמשיך. */
  $("#sheet-home").onclick = () => {
    if (cpuSaveable() && !["idle", "over"].includes(Game.phase) && loadCpuSession()) {
      goHome();
      snack("המשחק נשמר — \"חזור למשחק\" ממשיך אותו");
      return;
    }
    if (!inOnlineGame() || ["idle", "replay", "coach"].includes(Game.phase) || Game.net.result) return goHome();
    inlineConfirm($("#sheet-home"), "לצאת? המשחק ייספר כפרישה." + quitCostText(), () => {
      if (inOnlineGame() && !Game.net.result) {
        netSend({ t: "resign" });
        gameOver(-Game.me, "resign");
        Analytics.track("online_quit");
      }
      goHome();
    });
  };
  $("#avg-chip").onclick = showStatsModal;


  $("#sheet-resign").onclick = resign;

  /* פתיחת המדריך ידנית (מהאקדמיה) — פותח משחק רגיל ברמה הקלה ומפעיל עליו את המדריך */
  $("#acad-tut").onclick = () => {
    Game.gen++;
    stopTimer();
    clearTimeout(Game.rollTimer);
    hideToast(); hideModal();
    pendingVariant = "regular";
    startGame("easy", true);
  };

  const BOARD_KEY = "shesh-besh-board";
  /* ערכות שהוחלפו בגרסה 1.0.96 — מי שבחר בהן עובר לקרובה ביותר */
  const BOARD_IDS = ["cafe", "ivory", "neon", "damascus", "tiles", "beach", "desert", "stadium", "mono", "crystal", "legend"];
  const BOARD_OLD = { night: "neon", wood: "damascus", felt: "stadium", coast: "beach", lagoon: "beach",
                      greenwhite: "stadium", hanukkah: "cafe" };
  /* צבע שורת הסטטוס של הטלפון במסך המשחק, לפי הערכה */
  const BOARD_BAR = { neon: "#07061A", damascus: "#1C1009", tiles: "#6F7A3A", beach: "#1E8FA0",
                      desert: "#4B2A5C", stadium: "#0E3D1E", mono: "#111111", crystal: "#0B1630", legend: "#120A06" };
  function syncThemeColor() {
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = (document.body.dataset.screen === "game" && BOARD_BAR[document.body.dataset.board]) || "#DBD1C0";
  }
  function setBoardTheme(v, byUser) {
    v = BOARD_OLD[v] || v;
    if (!BOARD_IDS.includes(v) || !hasItem("board", v)) v = "cafe";
    document.body.dataset.board = v;
    syncThemeColor();
    try { localStorage.setItem(BOARD_KEY, v); } catch (_) {}
    if (byUser) Analytics.track("theme_changed", { theme: v });
    [...$("#board-seg").children].forEach(c => c.classList.toggle("on", c.dataset.v === v));
  }
  /* תצוגה מקדימה קטנה בכל כפתור: מסגרת, משטח, משולשים בשני הצבעים ושני חיילים */
  const BOARD_SW = {
    cafe:     ["#8A5A30", "#D3AE78", "#A8452A", "#4A2F19", "#FFFDF6", "#2B1D14"],
    ivory:    ["#cdc5b4", "#e8e3d8", "#f4f1e8", "#a8b2bd", "#f7f4ec", "#2f3841"],
    neon:     ["#14143A", "#0A0A18", "#D24BFF", "#1FD6E8", "#FFFFFF", "#2C2C4A"],
    damascus: ["#6B4426", "#5A3820", "#F2E8D2", "#2A170C", "#FFFBF0", "#5A2614"],
    tiles:    ["#D9A441", "#EFE6D2", "#9C3D2E", "#6F7A3A", "#FFFDF6", "#27313D"],
    beach:    ["#E7C189", "#F6EBD2", "#1FB1BE", "#E9604A", "#FFFFFF", "#0F4058"],
    desert:   ["#A8583A", "#F0C892", "#C2502E", "#7A2E4A", "#FFF8EC", "#331A42"],
    stadium:  ["#F4F8F5", "#2A9150", "#FFFFFF", "#0E5A2C", "#FFFFFF", "#15191D"],
    mono:     ["#111111", "#1A1A1A", "#F2F2F0", "#4A4A4A", "#FFFFFF", "#C93A2C"],
    crystal:  ["#D6E8F8", "#0F1F3D", "#E6F3FF", "#4C8FE6", "#FFFFFF", "#1C3670"],
    legend:   ["#17100A", "#5A0F16", "#F7D36A", "#2A2422", "#FFFBEA", "#18141A"],
  };

  function boardSwatch(c) {
    const tri = (x, top, col) => top
      ? `<path d="M${x} 3l4 10 4-10z" fill="${col}"/>` : `<path d="M${x} 27l4-10 4 10z" fill="${col}"/>`;
    let t = "";
    for (let i = 0; i < 5; i++) t += tri(4 + i * 9, true, i % 2 ? c[3] : c[2]) + tri(4 + i * 9, false, i % 2 ? c[2] : c[3]);
    return `<svg class="board-sw" viewBox="0 0 52 30" aria-hidden="true"><rect width="52" height="30" rx="4" fill="${c[0]}"/>
      <rect x="2.5" y="2.5" width="47" height="25" rx="2" fill="${c[1]}"/>${t}
      <circle cx="17" cy="20" r="4" fill="${c[4]}" stroke="rgba(0,0,0,.35)" stroke-width=".8"/>
      <circle cx="35" cy="10" r="4" fill="${c[5]}" stroke="rgba(255,255,255,.45)" stroke-width=".8"/></svg>`;
  }
  [...$("#board-seg").children].forEach(b => {
    const c = BOARD_SW[b.dataset.v];
    if (c) b.insertAdjacentHTML("afterbegin", boardSwatch(c));
  });
  $("#board-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (!hasItem("board", b.dataset.v)) return lockedSnack("board", b.dataset.v);
    setBoardTheme(b.dataset.v, true);
  };
  $("#frame-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (b.dataset.v && !hasItem("frame", b.dataset.v)) return lockedSnack("frame", b.dataset.v);
    setLook("frame", b.dataset.v); renderLookRows();
  };
  $("#ck-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (b.dataset.v && !hasItem("checkers", b.dataset.v)) return lockedSnack("checkers", b.dataset.v);
    setCheckers(b.dataset.v); renderLookRows();
  };
  { let c = ""; try { c = localStorage.getItem(CK_KEY) || ""; } catch (_) {} setCheckers(c); }
  $("#avbg-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (b.dataset.v && !hasItem("avbg", b.dataset.v)) return lockedSnack("avbg", b.dataset.v);
    setLook("bg", b.dataset.v); renderLookRows();
  };
  $("#name-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (b.dataset.v && !hasItem("name", b.dataset.v)) return lockedSnack("name", b.dataset.v);
    setLook("name", b.dataset.v); renderLookRows();
  };
  /* עם המעבר לעיצוב "שולחן בקפה" כולם עוברים פעם אחת ללוח "קפה" שמתאים לו;
     מכאן והלאה הבחירה בהגדרות נשמרת כרגיל. */
  const CAFE_KEY = "shesh-besh-cafe-ui";
  let startTheme = "cafe";
  try {
    const saved = localStorage.getItem(BOARD_KEY);
    if (saved && localStorage.getItem(CAFE_KEY)) startTheme = saved;
    localStorage.setItem(CAFE_KEY, "1");
  } catch (_) {}
  setBoardTheme(startTheme);

  /* ---------- סגנון קוביות ---------- */
  const DICE_KEY = "shesh-besh-dice";
  const DICE_STYLES = ["classic", "wood", "inverse", "red", "blue", "green", "purple", "orange", "greenwhite", "gold", "neon", "marble", "glass", "crystal", "goldmetal", "fire"];
  function dieHtml(v, ai) {
    const on = PIPS[v] || [];
    let g = "";
    for (let i = 0; i < 9; i++) g += `<span class="pip"${on.includes(i) ? ' style="visibility:visible"' : ""}></span>`;
    return `<div class="die${ai ? " ai" : ""}"><div class="grid">${g}</div></div>`;
  }
  function setDiceStyle(v) {
    if (!DICE_STYLES.includes(v) || !hasItem("dice", v)) v = "classic";
    document.body.dataset.dice = v;
    try { localStorage.setItem(DICE_KEY, v); } catch (_) {}
    [...$("#dice-seg").children].forEach(c => c.classList.toggle("on", c.dataset.v === v));
  }
  /* תצוגה מקדימה: 3 ו-5 שלך מול 5 של היריב, על משטח הלוח הנוכחי */
  $("#dice-prev").innerHTML = dieHtml(3) + dieHtml(5) + dieHtml(5, true);
  [...$("#dice-seg").children].forEach(b => {
    b.insertAdjacentHTML("afterbegin", `<span class="dice-sw" data-dice="${b.dataset.v}" aria-hidden="true">${dieHtml(5)}</span>`);
  });
  $("#dice-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    if (!hasItem("dice", b.dataset.v)) return lockedSnack("dice", b.dataset.v);
    setDiceStyle(b.dataset.v);
    Analytics.track("dice_style", { v: b.dataset.v });
  };
  { let d = "classic"; try { d = localStorage.getItem(DICE_KEY) || "classic"; } catch (_) {} setDiceStyle(d); }

  const TIMER_KEY = "shesh-besh-timer";
  try {
    const v = localStorage.getItem(TIMER_KEY);
    if (v != null && [0, 30, 60, 120].includes(+v)) Game.turnSecs = +v;
  } catch (_) {}
  [...$("#timer-seg").children].forEach(c => c.classList.toggle("on", +c.dataset.v === Game.turnSecs));

  $("#timer-seg").onclick = e => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    Game.turnSecs = Number(b.dataset.v);
    try { localStorage.setItem(TIMER_KEY, String(Game.turnSecs)); } catch (_) {}
    [...e.currentTarget.children].forEach(c => c.classList.toggle("on", c === b));
    /* מחילים מיד על התור הנוכחי */
    if (Game.phase === "playerMove" || Game.phase === "confirm") startTimer(Game.me);
    else if (Game.phase === "remote") startTimer(-Game.me);
    else stopTimer();
  };

  $("#auto-toggle").onclick = e => {
    const t = e.currentTarget;
    Game.autoRoll = !Game.autoRoll;
    t.classList.toggle("on", Game.autoRoll);
    t.setAttribute("aria-checked", String(Game.autoRoll));
    updateButtons();
    armAutoRoll();
  };

  /* גודל טקסט בשלוש דרגות: כל הטקסט שמוגדר ב-rem גדל ב-15% או ב-30%.
     הלוח נמדד בפיקסלים ולא משתנה; במסך המשחק "גדול מאוד" נעצר על 15%
     כדי שהלוח ישאר ברוחב מלא (ב-CSS). הערך "1" הישן ממשיך לעבוד. */
  const BIG_KEY = "shesh-besh-bigtext";
  function setTextSize(n) {
    const h = document.documentElement;
    h.classList.toggle("big-text", n >= 1);
    h.classList.toggle("bigger-text", n >= 2);
    document.querySelectorAll("#textsize-seg button").forEach(b => {
      const on = +b.dataset.t === n;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
  }
  setTextSize((() => { try { return Math.min(2, Math.max(0, +localStorage.getItem(BIG_KEY) || 0)); } catch (_) { return 0; } })());
  document.querySelectorAll("#textsize-seg button").forEach(b => b.onclick = () => {
    const n = +b.dataset.t;
    setTextSize(n);
    try { localStorage.setItem(BIG_KEY, String(n)); } catch (_) {}
    Analytics.track("big_text", { on: n });
    if (typeof fitBoard === "function") fitBoard();
  });

  $("#fx-toggle").classList.toggle("on", Fx.on);
  $("#fx-toggle").setAttribute("aria-checked", String(Fx.on));
  $("#fx-toggle").onclick = e => {
    const t = e.currentTarget;
    Fx.on = !Fx.on;
    t.classList.toggle("on", Fx.on);
    t.setAttribute("aria-checked", String(Fx.on));
    try { localStorage.setItem(FX_KEY, Fx.on ? "1" : "0"); } catch (_) {}
    document.documentElement.classList.toggle("fx-off", !Fx.on);
  };

  $("#sound-toggle").onclick = e => {
    const t = e.currentTarget;
    Sfx.on = !Sfx.on;
    t.classList.toggle("on", Sfx.on);
    t.setAttribute("aria-checked", String(Sfx.on));
    if (Sfx.on) Sfx.place();
  };

  $("#hint-toggle").onclick = e => {
    const t = e.currentTarget;
    Game.hints = !Game.hints;
    t.classList.toggle("on", Game.hints);
    t.setAttribute("aria-checked", String(Game.hints));
    render();
  };

  $("#livecoach-toggle").onclick = () => {
    const p = Profiles.active();
    p.liveCoach = !p.liveCoach;
    Profiles.save();
    syncLiveCoachToggle();
    if (Game.mode === "online" && Game.net) { Game.silentCoach = !p.liveCoach; netPing(); }
    Analytics.track("live_coach", { on: !!p.liveCoach });
  };

  $("#winbar-toggle").onclick = e => {
    const t = e.currentTarget;
    Game.showWinBar = !Game.showWinBar;
    t.classList.toggle("on", Game.showWinBar);
    t.setAttribute("aria-checked", String(Game.showWinBar));
    updateWinBar();
  };

  /* ---------- חיבור אירועים ---------- */

  {
    const hs = $("#screen-home .home-scroll");
    if (hs) hs.addEventListener("scroll", markHomeScroll, { passive: true });
    window.addEventListener("resize", markHomeScroll);
  }

  rollBtn.addEventListener("click", playerRoll);
  undoBtn.addEventListener("click", undoChunk);
  confirmBtn.addEventListener("click", () => {
    if (Game.phase === "confirm") endPlayerTurn(false);
  });
  ratingEl.addEventListener("click", hideToast);

  boardEl.addEventListener("pointerdown", onPointerDown);
  boardEl.addEventListener("pointermove", onPointerMove);
  boardEl.addEventListener("pointerup", onPointerUp);
  boardEl.addEventListener("pointercancel", onPointerUp);

  /* מאחדים פרצי אירועים (resize, גלילה של שורת הכתובת) לחישוב אחד בפריים */
  let fitQueued = false;
  function fitBoardSoon() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; fitBoard(); });
  }
  if (window.ResizeObserver) new ResizeObserver(fitBoardSoon).observe($("#board-area"));
  window.addEventListener("resize", fitBoardSoon);
  window.addEventListener("orientationchange", () => setTimeout(fitBoard, 200));
  /* שורת הכתובת/המקלדת משנים את אזור התצוגה בלי אירוע resize רגיל —
     visualViewport מודיע על כך, וכך הלוח מתאים את עצמו בלי צורך בזום ידני */
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fitBoardSoon);
    window.visualViewport.addEventListener("scroll", fitBoardSoon);
  }
  /* חזרה לאפליקציה (מהרקע/כרטיסייה אחרת) — מודדים מחדש, ואם היינו בחדר
     מקוון פותחים מיד את החיבור מחדש (הרקע מקפיא את ה-WebSocket) */
  let netHiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { netHiddenAt = Date.now(); return; }
    fitBoardSoon();
    if (Game.net && !Game.net.closing) {
      /* 3 שניות ברקע מספיקות כדי שמובייל יקפיא WebSocket */
      const wasLong = Date.now() - netHiddenAt > 3000;
      if (wasLong || !Game.net.tr.isOpen()) netReopen();
    }
  });
  /* רשת חזרה (offline → online) — ניסיון חיבור-מחדש מיידי */
  window.addEventListener("online", () => {
    if (Game.net && !Game.net.closing) netReopen();
  });
  window.addEventListener("pageshow", fitBoard);
  /* מדידה חוזרת אחרי שהפריסה והגופנים התייצבו */
  requestAnimationFrame(() => requestAnimationFrame(fitBoard));
  window.addEventListener("load", fitBoard);

  /* ---------- התקנה כאפליקציה + עדכון אוטומטי ----------
     נרשם רק ב-http/https; מ-file:// דפדפנים חוסמים service worker.
     כשה-SW החדש ממתין (waiting) — מציגים כפתור "עדכון זמין".
     לחיצה עליו שולחת SKIP_WAITING ואז טוענת מחדש את הדף. */
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", async () => {
      try {
        /* בביקור הראשון אין SW שולט; כשהוא נכנס לפעולה זה לא עדכון,
           ואסור לטעון את הדף מחדש (זה העלים את מסך הפתיחה באמצע) */
        const hadController = !!navigator.serviceWorker.controller;
        const reg = await navigator.serviceWorker.register("sw.js");

        const updateModal = $("#update-modal");
        const updateBtn   = $("#update-btn");
        const updateLater = $("#update-later");

        /* כרטיס קטן מלמטה עם מספר הגרסה ומה חדש — רק במסך הבית, כדי שלא
           יקפוץ באמצע משחק או לפני שהגולש ראה משהו. אם הוא באמצע משהו,
           הכרטיס מחכה לחזרה למסך הבית */
        async function showUpdateBtn(worker) {
          if (!updateModal) return;
          const info = await new Promise(res => {
            try {
              const ch = new MessageChannel();
              ch.port1.onmessage = e => res(e.data || {});
              worker.postMessage({ type: "INFO" }, [ch.port2]);
              setTimeout(() => res({}), 1500);
            } catch (_) { res({}); }
          });
          if (info.version) $("#upd-ver").textContent = " · " + info.version;
          if (info.notes) $("#upd-notes").textContent = info.notes;
          updateBtn.onclick = () => { updateBtn.disabled = true; updateBtn.textContent = "מעדכן…"; worker.postMessage("SKIP_WAITING"); };
          if (updateLater) updateLater.onclick = () => { updateModal.hidden = true; pendingUpdate = null; };
          pendingUpdate = () => { updateModal.hidden = false; pendingUpdate = null; };
          maybeShowUpdate();
        }

        /* SW חדש כבר ממתין (רענון ידני של הדף שלאחר עדכון) */
        if (reg.waiting) showUpdateBtn(reg.waiting);

        /* SW חדש הותקן במהלך הגלישה */
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBtn(nw);
            }
          });
        });

        /* לאחר ש-skipWaiting הופעל — ה-SW החדש נכנס לשימוש, טוענים מחדש */
        let reloading = false;
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (!hadController || reloading) return;
          reloading = true; location.reload();
        });

        /* בדיקת עדכון כל 30 דקות בזמן שהאפליקציה פתוחה */
        setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);

        /* קבלת גרסה מה-SW לאחר הפעלה */
        navigator.serviceWorker.addEventListener("message", e => {
          if (e.data && e.data.type === "INVITE" && e.data.id) { openInviteById(e.data.id); return; }
          if (e.data && e.data.type === "VERSION") {
            const lbl = $("#app-version-lbl");
            if (lbl) lbl.textContent = "גרסה " + e.data.version;
          }
        });

      } catch (_) {}
    });
  }
  window.addEventListener("appinstalled", () => Analytics.track("app_installed"));

  /* ---------- התחלה ---------- */
  buildBoard();
  buildWelcome();
  Game.state = initialState();
  Game.view = Game.state;
  render();
  showScreen(Profiles.isNew ? "welcome" : "home");
  if (!Profiles.isNew) { joinFromLink(); if (!needsName()) socialBoot(); }

  /* מילוי מסד ההוצאה ברקע. ההסתברות בשלב ההוצאות מחושבת מטבלה של
     54 אלף עמדות; היא נבנית בפרוסות של כ-12ms בזמן שהדפדפן פנוי, ועד
     שתתמלא המנוע משתמש במודל הפיפים הרציף. */
  (function warmBearoffIdle() {
    if (typeof warmBearoff !== "function") return;
    const idle = window.requestIdleCallback ||
      (cb => setTimeout(() => cb({ timeRemaining: () => 10 }), 150));
    const step = deadline => {
      const left = deadline && deadline.timeRemaining ? deadline.timeRemaining() : 10;
      if (warmBearoff(Math.max(5, Math.min(14, left))) < 1) idle(step);
    };
    idle(step);
  })();

  if (!Profiles.isNew && !Profiles.active().stats.coachTipSeen && Profiles.active().stats.games > 0) {
    Profiles.active().stats.coachTipSeen = true;
    Profiles.save();
    setTimeout(() => snack("חדש: הקש על ציון המהלך כדי לראות שידור חוזר של המהלך המומלץ", null, null, "clapperboard"), 1500);
  }

  window.__bg = {
    Game, GEO, Stats, Profiles, Analytics, Sfx, Fx, Rival, Vs, openRivalCard, updateGammonStrip, netClean, cleanName, netSend: m => netSend(m), render, newGame, playerRoll, aiTurn, endPlayerTurn,
    updateButtons, gameOver, showStatsModal, showGameOverModal, rankSt, rankEndHtml, shareRank, rankGameTest: o => rankGame(o), avatarHtml, openAvatarPicker, setBoardTheme, showScreen, startGame, fitBoard,
    startTimer, stopTimer, resign, requestRematch, renderOppRank, queueCele, maybeCele,
    enterReplay, exitReplay, replayGoto, drawSummaryCard, shareSummary, setBoardTheme,
    Tutorial, TUT_STEPS, CoachOnboard, COACH_STEPS, performSwap, showDoubleChooser,
    offerDraw, drawEnd, showDrawOfferModal,
    autoMove: () => { const f = uniqueFinalStates(Game.turnsResult); if (f.length) autoPlay(f[0].moves, Game.gen); },
    autoPlay: moves => autoPlay(moves, Game.gen),
    playerDouble, cubeAccept,
    openCoach, closeCoach, coachShow, updateGammonStrip,
    setVariant: v => { pendingVariant = v; onlineVariant = v; Game.variant = v; setEngineVariant(v); },
  };

})();
