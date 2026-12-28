/* מצלם את המסכים האמיתיים של האפליקציה עם פרופיל הדמו "אורי".
   כל צילום רץ בהקשר דפדפן נקי (localStorage ריק), והשרת חסום — כך שלא
   נשלח כלום ולא משתנה אף שחקן אמיתי. פלט: shots/*.png ברזולוציה ×3.
   הרצה: node tools/instagram-carousel/capture.js [http://localhost:8765/index.html] */
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const { seed } = require("./demo");

const URL = process.argv[2] || "http://localhost:8765/index.html";
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const wait = (p, ms) => p.waitForTimeout(ms);

async function page(b) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  await ctx.route(/supabase\.co|peerjs|googleapis\.com\/.*analytics/, r => r.abort());
  const p = await ctx.newPage();
  p.on("pageerror", e => console.log("pageerror:", e.message));
  await seed(p, URL);
  return p;
}
const shot = (p, name, clip) => p.screenshot({ path: path.join(OUT, name + ".png"), clip });

(async () => {
  const b = await chromium.launch();

  /* בית */
  let p = await page(b);
  await shot(p, "home");

  /* דרגות: הסולם עם "אתה כאן", והפרסים 14/47 */
  await p.evaluate(() => __bg.showScreen("ranks")); await wait(p, 900);
  await p.evaluate(() => document.querySelector(".rk-ladder").scrollIntoView({ block: "start" })); await wait(p, 400);
  await shot(p, "ranks-ladder");
  await p.evaluate(() => { const d = document.querySelector(".rw-all"); d.open = true; document.querySelector(".rw-next, .rw-next-txt").scrollIntoView({ block: "start" }); }); await wait(p, 500);
  await shot(p, "rewards");

  /* סטטיסטיקות */
  await p.evaluate(() => __bg.showScreen("stats")); await wait(p, 900);
  await shot(p, "stats");
  await p.close();

  /* בחירת רמה */
  p = await page(b);
  await p.click("#btn-play"); await wait(p, 1000);
  await shot(p, "level");
  await p.close();

  /* אקדמיה: כמה שלבים שהושלמו בפרופיל הדמו */
  p = await page(b);
  await p.evaluate(() => {
    const st = __bg.Profiles.active().stats;
    const stars = [3, 3, 2, 3, 3, 1, 2, 3, 3, 2, 3, 2];
    st.academy = st.academy || { levels: {} };
    stars.forEach((s, i) => { st.academy.levels[i] = { stars: s, score: s === 3 ? 100 : s === 2 ? 88 : 72 }; });
    __bg.Profiles.save();
  });
  await p.reload(); await wait(p, 1400);
  await p.click("#btn-academy"); await wait(p, 1200);
  await shot(p, "academy");
  await p.close();

  /* אתגר יומי */
  p = await page(b);
  await p.click("#btn-daily"); await wait(p, 2200);
  await shot(p, "daily");
  await p.close();

  /* עם חבר: מסך ההזמנה (בלי שרת — אין שמות, קודים או חברים אמיתיים) */
  p = await page(b);
  await p.evaluate(() => __bg.showScreen("friends")); await wait(p, 1000);
  await p.click("#hub-invite"); await wait(p, 1500);
  await shot(p, "invite");
  await p.close();

  /* משחק: ציון 100, הסבר המאמן, ופס הסיכוי */
  p = await page(b);
  await p.evaluate(() => __bg.startGame("hard")); await wait(p, 1500);
  let got100 = false, gotBad = false, gotBar = false;
  const seen = new Set();
  for (let i = 0; i < 700 && !(got100 && gotBad && gotBar); i++) {
    await wait(p, 150);
    const st = await p.evaluate(() => ({
      ph: __bg.Game.phase, over: __bg.Game.phase === "over",
      roll: !document.getElementById("roll-btn").hidden && !document.getElementById("roll-btn").disabled,
      cube: !document.getElementById("cube-offer").hidden, conf: !document.getElementById("confirm-btn").hidden,
      rat: !document.getElementById("rating").hidden ? document.getElementById("rating-score").textContent : null,
      n: __bg.Game.ratings.length, bar: !document.getElementById("win-bar").hidden,
    }));
    if (st.over) break;
    if (st.cube) { await p.click("#cube-take").catch(() => {}); continue; }
    if (st.rat && !seen.has(st.n)) {
      seen.add(st.n);
      await wait(p, 900);                                   // שהכרטיס יתייצב
      if (st.rat === "100" && !got100) { got100 = true; await shot(p, "game-100"); }
      else if (+st.rat < 60 && !gotBad && st.n > 2) {
        gotBad = true;
        await p.click("#rating").catch(() => {}); await wait(p, 1800);
        await shot(p, "game-coach");
        await p.evaluate(() => __bg.closeCoach()); await wait(p, 600);
      }
    }
    if (st.bar && !gotBar && st.ph === "playerRoll" && st.n > 4) { gotBar = true; await wait(p, 300); await shot(p, "game-winbar"); }
    if (st.ph === "playerRoll" && st.roll) await p.click("#roll-btn").catch(() => {});
    else if (st.ph === "playerMove") { await p.evaluate(() => { try { __bg.autoMove(); } catch (e) {} }); await wait(p, 500); }
    else if (st.conf) await p.click("#confirm-btn").catch(() => {});
  }
  console.log("game shots:", { got100, gotBad, gotBar });
  await p.close();

  await b.close();
})();
