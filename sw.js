/* Service worker — מאפשר לפתוח את המשחק גם בלי אינטרנט.
   בכל עדכון: מעלים את VERSION ב-1 — זה מה שגורם לדפדפן לזהות גרסה חדשה. */
const VERSION = "1.0.130";
const CACHE = "shesh-besh-" + VERSION;
/* מה חדש בגרסה — מוצג בכרטיס העדכון. משפט אחד או שניים, בשפה של שחקן */
const NOTES = "עיצוב נקי יותר: הדרגה במרכז כרטיס הבית, שורת מצב מתחת לכל כפתור, מספרים קריאים, תנועה רכה ושלושה גדלי טקסט בהגדרות.";

const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./cafe.css",
  "./fonts/assistant-he.woff2",
  "./fonts/assistant-latin.woff2",
  "./fonts/karantina-he.woff2",
  "./fonts/karantina-latin.woff2",
  "./js/rules.js",
  "./js/vet.js",
  "./js/eval-net.js",
  "./js/eval-gammon.js",
  "./js/engine.js",
  "./js/gammon-odds.js",
  "./js/academy-levels.js",
  "./js/daily-levels.js",
  "./js/net.js",
  "./js/social.js",
  "./js/rank.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./favicon.png",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", e => {
  /* לא קוראים skipWaiting — ה-SW החדש ימתין עד שהמשתמש יאשר עדכון */
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});

/* האפליקציה שולחת SKIP_WAITING כשהמשתמש לוחץ על כפתור העדכון */
self.addEventListener("message", e => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
  /* הדף שואל את ה-SW הממתין מה הגרסה ומה חדש בה */
  if (e.data && e.data.type === "INFO" && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, notes: NOTES });
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ includeUncontrolled: true })
        .then(clients => clients.forEach(c => c.postMessage({ type: "VERSION", version: VERSION }))))
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;

  /* התקשורת עם Supabase לעולם לא נשמרת במטמון */
  if (!req.url.startsWith(self.location.origin)) return;

  /* רשת תחילה, מטמון כגיבוי — כך עדכון נתפס מיד וגם אופליין עובד */
  e.respondWith(
    fetch(req)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match("./index.html")))
  );
});

/* ---------- התראות: הזמנה למשחק מחבר ----------
   ההתראה נשלחת מפונקציית השרת bg-push. הקשה עליה פותחת את האפליקציה
   (או מעבירה אליה את ההזמנה אם היא כבר פתוחה) ומצטרפת ישר למשחק. */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: "שש-בש", body: e.data ? e.data.text() : "" }; }
  const title = d.title || "שש-בש";
  const opts = {
    body: d.body || "",
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: d.type === "invite" ? "bg-invite" : "bg",
    renotify: true,
    lang: "he",
    dir: "rtl",
    data: { url: d.url || "./", id: d.id || null, type: d.type || null },
  };
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, opts),
    self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(1).catch(() => {}) : null,
  ]));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const data = e.notification.data || {};
  const url = new URL(data.url || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const win = all.find(c => c.url.startsWith(self.registration.scope));
    if (win) {
      if (data.type === "invite" && data.id) win.postMessage({ type: "INVITE", id: data.id });
      return win.focus();
    }
    return self.clients.openWindow(url);
  })());
});
