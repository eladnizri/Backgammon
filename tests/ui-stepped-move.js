"use strict";
/* בדיקת ממשק: מהלך משולב מוצג צעד אחר צעד.
   node tests/ui-stepped-move.js  (דורש playwright)
   המצב מהבאג: קוביות 5-2, חייל על 6, לחיצה על מגש ההורדה.
   לפני התיקון החייל קפץ מ-6 ישר החוצה; עכשיו הוא עוצר על 4 ואז יורד. */
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };

let failed = 0;
const ok = (c, m) => { if (c) console.log("  ✓ " + m); else { failed++; console.error("  ✗ FAILED: " + m); } };

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html"));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(r);
  }).listen(0);
  const url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const p = await c.newPage();
  p.on("pageerror", e => ok(false, "שגיאת דף: " + e.message));
  await p.route(/supabase|fonts\.g/, r => r.abort());
  try {
    await p.goto(url); await p.waitForTimeout(1000);
    await p.evaluate(() => {
      localStorage.setItem("shesh-besh-rw-intro", "1");
      const P = __bg.Profiles.active(); P.name = "בודק";
      Object.assign(P.stats, { tutorialDone: true, coachOnboardDone: true, coachTipSeen: true });
      delete P.needsName; delete __bg.Profiles.d.pendingWelcome; __bg.Profiles.save();
    });
    await p.reload(); await p.waitForTimeout(1200);
    await p.evaluate(() => { __bg.startGame("easy"); });
    await p.waitForFunction(() => ["playerRoll", "playerMove"].includes(__bg.Game.phase), null, { timeout: 20000 });

    /* המצב מהסרטון: לבן על 6,4,3,2,1 ושלושה בחוץ; חייל שחור על 5 */
    const setup = async () => {
      for (let a = 0; a < 40; a++) {
        await p.evaluate(() => {
          const G = __bg.Game, pts = new Array(24).fill(0);
          Object.assign(pts, { 5: 1, 4: -1, 3: 4, 2: 2, 1: 1, 0: 4, 18: -4, 19: -2, 20: -2, 21: -2, 22: -2, 16: -1, 13: -1 });
          const s = { points: pts, bar: { 1: 0, "-1": 0 }, off: { 1: 3, "-1": 0 } };
          G.state = s; G.view = JSON.parse(JSON.stringify(s)); G.phase = "playerRoll"; G.selected = null;
          const orig = Math.random; let k = 0; Math.random = () => [0.2, 0.7][k++ % 2];
          __bg.playerRoll(); Math.random = orig;
        });
        await p.waitForFunction(() => __bg.Game.phase === "playerMove", null, { timeout: 5000 });
        if (await p.evaluate(() => __bg.Game.dice.slice().sort().join() === "2,5")) return true;
      }
      return false;
    };
    const st = () => p.evaluate(() => { const G = __bg.Game; return { ph: G.phase, stepping: !!G.stepping, p6: G.view.points[5], p4: G.view.points[3], off: G.view.off[1], undo: !document.querySelector("#undo-btn").hidden, status: document.querySelector("#status-text")?.innerText || "" }; });
    const center = sel => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
    const point = idx => p.evaluate(i => { const r = document.querySelectorAll("#board .point")[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.bottom - 12 }; }, idx);

    ok(await setup(), "הוכן המצב מהסרטון עם קוביות 5-2");
    let xy = await point(5); await p.touchscreen.tap(xy.x, xy.y); await p.waitForTimeout(150);
    xy = await center("#borne-white"); await p.touchscreen.tap(xy.x, xy.y);
    await p.waitForTimeout(60);
    let s = await st();
    ok(s.stepping && s.p6 === 0 && s.p4 === 5 && s.off === 3, "אחרי הצעד הראשון החייל עומד על 4 ועוד לא ירד");
    ok(!s.undo, "כפתור הביטול מוסתר בזמן הצעדים");
    xy = await point(3); await p.touchscreen.tap(xy.x, xy.y);   // לחיצה באמצע לא משנה כלום
    await p.waitForFunction(() => __bg.Game.phase === "confirm", null, { timeout: 3000 });
    s = await st();
    ok(!s.stepping && s.p4 === 4 && s.off === 4, "בסוף הצעדים החייל ירד: 4 על נקודה 4, 4 בחוץ");
    ok(/6→4/.test(s.status) && /ואז הורדה/.test(s.status), "שורת הסטטוס מציגה את המסלול: " + s.status);

    /* ביטול מחזיר את שני הצעדים יחד */
    await p.evaluate(() => document.querySelector("#undo-btn").click());
    s = await st();
    ok(s.ph === "playerMove" && s.p6 === 1 && s.off === 3, "ביטול מחזיר את החייל ל-6");

    /* מהלך בודד לא השתנה: 6→4 בלבד */
    xy = await point(5); await p.touchscreen.tap(xy.x, xy.y); await p.waitForTimeout(150);
    xy = await point(3); await p.touchscreen.tap(xy.x, xy.y); await p.waitForTimeout(100);
    s = await st();
    ok(!s.stepping && s.ph === "playerMove" && s.p6 === 0 && s.p4 === 5 && s.off === 3, "לחיצה על 4 משחקת רק 6→4");
  } catch (e) { ok(false, "חריגה: " + e.message); }
  await b.close(); srv.close();
  console.log(failed ? `\n${failed} בדיקות נכשלו` : "\nכל הבדיקות עברו");
  process.exit(failed ? 1 : 0);
})();
