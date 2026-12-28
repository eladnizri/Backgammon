/* מרכיב את 10 השקפים (1080×1350), הסטטורי (1080×1920) ודף הבדיקה מתוך
   הצילומים ב-shots/. הפונטים והצבעים — של האפליקציה (fonts/, cafe.css).
   הרצה: node tools/instagram-carousel/compose.js */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "../..");
const SHOTS = path.join(__dirname, "shots");
const OUT = path.join(ROOT, "marketing/instagram/full-app-carousel");
fs.mkdirSync(OUT, { recursive: true });
const f = n => "file://" + path.join(ROOT, "fonts", n);
const s = n => "file://" + path.join(SHOTS, n + ".png");
const ltr = t => `<bdi dir="ltr">${t}</bdi>`;

/* crop: [y0, y1] בפיקסלי CSS של מסך 390 רוחב. inset: חיתוך קטן נוסף על הפינה */
const SLIDES = [
  { title: ["שש-בש.", "אבל עם מאמן."], shot: "home", crop: [62, 610],
    ask: "אתה משחק על מזל או על החלטות?", opts: ["מזל", "החלטות"], pill: "החלק ותראה מה יש בפנים ←" },
  { title: ["כל מהלך", "מקבל ציון."], shot: "game-100", crop: [330, 790],
    ask: `היית מקבל פה ${ltr("100")} או ${ltr("7")}?`, pill: "המאמן לא מרחם" },
  { title: ["לא רק ציון.", "גם הסבר."], shot: "game-coach", crop: [380, 844],
    line: "מה היה עדיף, ולמה.", pill: "שמור את זה לפני המאץ׳ הבא" },
  { title: ["כמה אתה", "באמת טוב?"], shot: "game-winbar", crop: [300, 720],
    inset: { shot: "home", crop: [330, 378], x: [18, 372], w: 560 },
    ask: "ניצחת במזל, או שיחקת נכון?", pill: `${ltr("PR")} נמוך = משחק טוב יותר` },
  { title: ["מברונזה עד אגדה.", "איפה אתה?"], shot: "ranks-ladder", crop: [88, 470],
    opts: ["ברונזה", "כסף", "זהב", "אגדה"], pill: "לא רק ניצחונות. גם החלטות." },
  { title: ["רוצה להשתפר?", "יש אימון."], shot: "academy", crop: [0, 400],
    inset: { shot: "daily", crop: [0, 110], w: 470 },
    line: `${ltr("100")} שלבים, ${ltr("300")} כוכבים ואתגר יומי.`, ask: "מתחיל מהאקדמיה או קופץ למאץ׳?", opts: ["אקדמיה", "מאץ׳"] },
  { title: ["מי החבר", "שתמיד אוכל?"], shot: "invite", crop: [0, 510],
    line: "שלח לו קישור. בואו נראה מי באמת טוב.", pill: "שלח את השקף הזה לחבר" },
  { title: ["קל, בינוני,", "קשה או מאסטר?"], shot: "level", crop: [425, 825],
    line: `רגיל או טורקי · משחק בודד או עד ${ltr("3")}, ${ltr("5")}, ${ltr("7")}, ${ltr("11")}`, ask: "באיזו רמה אתה מעז להתחיל?", opts: ["בינוני", "קשה", "מאסטר"] },
  { title: ["כל משחק", "מקדם אותך."], shot: "rewards", crop: [96, 400],
    line: `סטטיסטיקות ו-${ltr("47")} פרסים לפתוח.`, pill: `פתחתי ${ltr("14/47")} • הבא: כסף I` },
  { title: ["עכשיו תורך.", "מה הראנק שלך?"], shot: "home", crop: [370, 720], cta: true,
    line: "בלי הורדה • בלי הרשמה", pill: "שתף לסטורי ותייג את מי שאתה מזמין למאץ׳" },
];

const CSS = `
@font-face { font-family: K; src: url(${f("karantina-he.woff2")}); unicode-range: U+0590-05FF, U+FB1D-FB4F; }
@font-face { font-family: K; src: url(${f("karantina-latin.woff2")}); }
@font-face { font-family: A; src: url(${f("assistant-he.woff2")}); font-weight: 200 800; unicode-range: U+0590-05FF, U+FB1D-FB4F; }
@font-face { font-family: A; src: url(${f("assistant-latin.woff2")}); font-weight: 200 800; }
* { box-sizing: border-box; margin: 0; }
body { background: #555; font-family: A, sans-serif; direction: rtl; color: #2E2117; }
.sl { position: relative; width: 1080px; height: 1350px; overflow: hidden; display: flex; flex-direction: column; align-items: center;
  padding: 44px 64px 40px; background-color: #EFE6D6;
  background-image: radial-gradient(circle at 12% 18%, #D9CDB8 0 5px, transparent 6px), radial-gradient(circle at 78% 9%, #D2C4AD 0 4px, transparent 5px),
    radial-gradient(circle at 55% 41%, #DDD2BF 0 6px, transparent 7px), radial-gradient(circle at 30% 63%, #D4C7B1 0 4px, transparent 5px),
    radial-gradient(circle at 88% 72%, #D9CDB8 0 5px, transparent 6px);
  background-size: 220px 220px; }
.story { height: 1920px; padding: 230px 70px 0; }
.top { align-self: stretch; display: flex; justify-content: space-between; align-items: center; height: 58px; }
.brand { padding: 8px 22px 6px; border-radius: 99px; background: #2E2117; color: #FFF6E3; font: 700 34px/1 K; letter-spacing: .5px; }
.cnt { font: 800 26px/1 A; color: #8A7458; }
h1 { margin-top: 14px; font: 700 116px/.9 K; text-align: center; color: #3E2715; text-shadow: 0 3px 0 rgba(255, 255, 255, .6); }
h1 span { display: block; }
.story h1 { font-size: 150px; margin-top: 30px; }
.wrap { flex: 1; min-height: 0; align-self: stretch; display: flex; justify-content: center; margin: 26px 0 22px; }
.frame { position: relative; height: 100%; max-width: 100%; }
.scr { height: 100%; overflow: hidden; border-radius: 34px; background: #DBD1C0;
  box-shadow: 0 0 0 4px #2E2117, 0 22px 40px rgba(60, 35, 15, .32); }
.scr img, .ins img { display: block; width: 100%; }
.ins { position: absolute; left: -44px; bottom: 6px; overflow: hidden; border-radius: 22px; background: #DBD1C0;
  box-shadow: 0 0 0 4px #2E2117, 0 16px 30px rgba(60, 35, 15, .35); transform: rotate(-3deg); }
.line { font: 700 36px/1.25 A; color: #5E4E40; text-align: center; }
.ask { margin-top: 6px; font: 700 64px/1 K; color: #3E2715; text-align: center; }
.opts { display: flex; justify-content: center; gap: 18px; margin-top: 18px; }
.opt { min-width: 190px; padding: 14px 30px 10px; border-radius: 24px; background: #FFFDF6; border: 4px solid #3E2715;
  box-shadow: 0 7px 0 #3E2715; font: 700 56px/1 K; color: #3E2715; text-align: center; }
.pill { margin-top: 20px; padding: 14px 34px; border-radius: 99px; background: #B8432E; color: #FFF8EE; font: 800 34px/1.1 A; box-shadow: 0 5px 0 #7E2A1B; }
.cta { margin-top: 4px; padding: 26px 54px 22px; border-radius: 30px; background: #B8432E; color: #FFF8EE; font: 700 80px/1 K; box-shadow: 0 9px 0 #7E2A1B, 0 18px 30px rgba(126, 42, 27, .35); }
.cta + .line { margin-top: 22px; }
.foot { align-self: stretch; display: flex; justify-content: space-between; align-items: center; height: 44px; margin-top: 18px; }
.dots { display: flex; gap: 10px; }
.dots i { width: 14px; height: 14px; border-radius: 50%; background: #CDBB9C; }
.dots i.on { width: 40px; border-radius: 9px; background: #B8432E; }
.swipe { font: 800 30px/1 A; color: #3E2715; }
.sp { width: 160px; }
`;

function shotHtml(o, cls, style) {
  const h = o.crop[1] - o.crop[0], x0 = (o.x || [0, 390])[0], w = (o.x || [0, 390])[1] - x0;
  /* החיתוך: הרוחב של התמונה = 390/w מהמסגרת, והזזה למעלה ולצד */
  return `<div class="${cls}" style="aspect-ratio:${w}/${h};${style || ""}">
      <img src="${s(o.shot)}" style="width:${390 / w * 100}%;margin-top:${-o.crop[0] / w * 100}%;margin-right:${-(390 - (o.x ? o.x[1] : 390)) / w * 100}%"></div>`;
}

function slideHtml(sl, i) {
  const dots = SLIDES.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
  return `<div class="sl" id="s${i + 1}">
    <div class="top"><span class="brand">6besh</span><span class="cnt">${ltr(`${i + 1}/${SLIDES.length}`)}</span></div>
    <h1>${sl.title.map(t => `<span>${t}</span>`).join("")}</h1>
    <div class="wrap"><div class="frame" style="aspect-ratio:390/${sl.crop[1] - sl.crop[0]}">
      ${shotHtml(sl, "scr")}
      ${sl.inset ? shotHtml(sl.inset, "ins", `width:${sl.inset.w}px`) : ""}
    </div></div>
    ${sl.cta ? `<div class="cta">הקישור בביו 👆 לחץ ושחק</div>` : ""}
    ${sl.line ? `<p class="line">${sl.line}</p>` : ""}
    ${sl.ask ? `<p class="ask">${sl.ask}</p>` : ""}
    ${sl.opts ? `<div class="opts">${sl.opts.map(o => `<span class="opt">${o}</span>`).join("")}</div>` : ""}
    ${sl.pill ? `<span class="pill">${sl.pill}</span>` : ""}
    <div class="foot"><span class="sp"></span><span class="dots">${dots}</span>${i < SLIDES.length - 1 ? `<span class="swipe sp" style="text-align:left">החלק ←</span>` : `<span class="sp"></span>`}</div>
  </div>`;
}

const STORY = `<div class="sl story" id="story">
    <div class="top" style="justify-content:center"><span class="brand">6besh</span></div>
    <h1><span>שש-בש עם מאמן.</span><span>מה הראנק שלך?</span></h1>
    <div class="frame" style="height:500px;margin-top:40px;aspect-ratio:390/322">${shotHtml({ shot: "home", crop: [62, 384] }, "scr")}</div>
    <div class="opts" style="margin-top:50px;gap:16px">${["ברונזה", "כסף", "זהב", "אגדה"].map(o => `<span class="opt" style="min-width:0;padding:16px 24px 12px;font-size:62px">${o}</span>`).join("")}</div>
    <div style="height:210px" aria-hidden="true"><!-- מקום למדבקת הקישור --></div>
    <p class="ask" style="font-size:76px">לחץ על הקישור ושחק עכשיו</p>
    <p class="line" style="margin-top:12px;font-size:40px">בלי הורדה • בלי הרשמה</p>
  </div>`;

(async () => {
  const html = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>${CSS}</style></head><body>
    ${SLIDES.map(slideHtml).join("\n")}${STORY}</body></html>`;
  const tmp = path.join(__dirname, "slides.html");
  fs.writeFileSync(tmp, html);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await p.goto("file://" + tmp);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(600);
  for (let i = 1; i <= SLIDES.length; i++) await (await p.$("#s" + i)).screenshot({ path: path.join(OUT, `slide-${i}.jpg`), type: "jpeg", quality: 92 });
  await (await p.$("#story")).screenshot({ path: path.join(OUT, "story-share.jpg"), type: "jpeg", quality: 92 });

  /* דף בדיקה: 5×2 */
  const sheet = `<!DOCTYPE html><html><body style="margin:0;background:#2E2117;display:grid;grid-template-columns:repeat(5,324px);gap:16px;padding:16px;width:${5 * 324 + 6 * 16}px">
    ${SLIDES.map((_, i) => `<img src="file://${path.join(OUT, `slide-${i + 1}.jpg`)}" style="width:324px;height:405px;display:block">`).join("")}</body></html>`;
  fs.writeFileSync(path.join(__dirname, "sheet.html"), sheet);
  await p.setViewportSize({ width: 5 * 324 + 6 * 16, height: 2 * 405 + 3 * 16 });
  await p.goto("file://" + path.join(__dirname, "sheet.html")); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(OUT, "contact-sheet.jpg"), type: "jpeg", quality: 90 });
  await b.close();
  console.log("done →", OUT);
})();
