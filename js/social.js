"use strict";

/* ==========================================================================
   social.js — זהות שחקן, חברים, נוכחות, הזמנות והתראות.

   זהות בלי הרשמה: בפעם הראשונה השרת מנפיק לשחקן מזהה ומפתח פרטי (secret),
   שנשמרים רק בפרופיל שבמכשיר. כל פעולה מול השרת עוברת דרך פונקציות
   (bg_*) שבודקות את המפתח; הטבלאות עצמן סגורות לגישה ישירה.

   ערוצי Realtime (אותו Supabase שמעביר את המשחק עצמו):
     bg-presence      — מי מחובר עכשיו, ובאיזה מצב (idle / playing)
     bg-inbox-<id>    — תיבת דואר אישית: הזמנות, דחיות וביטולים
   שליחה לתיבה של חבר נעשית ב-REST, בלי להצטרף לערוץ שלו.

   התראות לטלפון (Web Push) נשלחות מפונקציית השרת bg-push. באייפון הן
   עובדות רק כשהאפליקציה מותקנת במסך הבית (iOS 16.4 ומעלה).
   ========================================================================== */

const SOCIAL_VAPID = "BFQes4nsvP2eniB5sybs9ULlX6FaXb_x1PKzIrR-haKQ2dqp9Uofp9gw-Ln4JrbcoJ9ytj9NSzro1cfhEVhEYns";

const Social = (() => {
  const U = () => NET_CONFIG.url.replace(/\/$/, "");
  const K = () => NET_CONFIG.key;
  const ready = () => Boolean(NET_CONFIG.url && NET_CONFIG.key);

  let profile = null;          // הפרופיל המקומי הפעיל; הזהות נשמרת ב-profile.social
  let saveProfile = () => {};
  let me = null;               // { id, secret, code, name, avatar }
  let friends = [];
  const online = new Map();    // id -> "idle" | "playing"
  let status = "idle";
  const handlers = {};

  let ws = null, ref = 0, hb = null, reconnectTimer = null, backoff = 1000, joinedPresence = false;
  const T_PRES = "realtime:bg-presence";
  const tInbox = id => "realtime:bg-inbox-" + id;

  /* בערוץ הנוכחות כולם רואים את כולם, ולכן לא מפרסמים שם את המזהה
     עצמו (איתו אפשר לפנות לשחקן) אלא גיבוב שלו. חבר מכיר את המזהה שלי
     ומחשב את אותו גיבוב; זר רואה רק מחרוזת שאי אפשר לפנות אליה */
  const presKey = new Map();   // id -> גיבוב
  async function hashId(id) {
    if (presKey.has(id)) return presKey.get(id);
    let h = id;
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("6besh-presence:" + id));
      h = "p" + [...new Uint8Array(buf)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
    } catch (_) {}
    presKey.set(id, h);
    return h;
  }

  const on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
  const emit = (ev, data) => (handlers[ev] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

  /* ---------- REST ---------- */
  async function rpc(name, args) {
    const r = await fetch(`${U()}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: K(), "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
    });
    const text = await r.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (_) {}
    if (!r.ok) {
      const err = new Error((body && body.message) || ("http " + r.status));
      err.code = body && body.code;
      throw err;
    }
    /* שגיאה שהשרת מחזיר כערך (כדי שניסיון כושל עדיין ייספר בהגבלת הקצב) */
    if (body && typeof body.error === "string" && body.error.startsWith("bg_")) throw new Error(body.error);
    return body;
  }
  const auth = () => ({ p_id: me.id, p_secret: me.secret });

  function broadcast(toId, payload) {
    if (!ready()) return Promise.resolve();
    return fetch(`${U()}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: K(), "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: "bg-inbox-" + toId, event: "m", payload }] }),
    }).catch(() => {});
  }

  /* ---------- זהות ---------- */
  async function ensureIdentity() {
    const s = profile.social;
    if (s && s.id && s.secret) {
      try {
        const p = await rpc("bg_me", { p_id: s.id, p_secret: s.secret, p_name: profile.name, p_avatar: profile.avatar });
        me = Object.assign({}, s, p);
        return me;
      } catch (e) {
        if (e.code !== "28000") throw e;   // תקלת רשת — לא מוחקים זהות קיימת
        /* המפתח לא מוכר לשרת (למשל נמחק) — נרשמים מחדש */
      }
    }
    const p = await rpc("bg_register", { p_name: profile.name, p_avatar: profile.avatar });
    profile.social = { id: p.id, secret: p.secret, code: p.code };
    saveProfile();
    me = Object.assign({}, profile.social, p);
    return me;
  }

  /* ---------- Realtime: נוכחות ותיבת דואר ---------- */
  function push(topic, event, payload) {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
  }

  function track() {
    if (joinedPresence) push(T_PRES, "presence", { type: "presence", event: "track", payload: { s: status } });
  }

  function applyPresence(state) {
    for (const [id, v] of Object.entries(state)) {
      const metas = (v && v.metas) || [];
      if (!metas.length) { online.delete(id); continue; }
      online.set(id, metas.some(m => m.s === "playing") ? "playing" : "idle");
    }
  }

  async function connect() {
    if (!me || !ready()) return;
    const myKey = await hashId(me.id);
    if (!me) return;
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    clearTimeout(reconnectTimer);
    const url = `${U().replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(K())}&vsn=1.0.0`;
    try { ws = new WebSocket(url); } catch (_) { scheduleReconnect(); return; }
    joinedPresence = false;
    ws.onopen = () => {
      backoff = 1000;
      push(T_PRES, "phx_join", { config: { broadcast: { self: false }, presence: { key: myKey }, private: false }, access_token: K() });
      push(tInbox(me.id), "phx_join", { config: { broadcast: { self: false }, private: false }, access_token: K() });
      clearInterval(hb);
      hb = setInterval(() => push("phoenix", "heartbeat", {}), 25000);
    };
    ws.onmessage = ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.event === "phx_reply" && m.topic === T_PRES && m.payload && m.payload.status === "ok" && !joinedPresence) {
        joinedPresence = true;
        track();
        return;
      }
      if (m.topic === T_PRES && m.event === "presence_state") {
        online.clear();
        applyPresence(m.payload || {});
        emit("presence");
        return;
      }
      if (m.topic === T_PRES && m.event === "presence_diff") {
        const p = m.payload || {};
        for (const id of Object.keys(p.leaves || {})) online.delete(id);
        applyPresence(p.joins || {});
        emit("presence");
        return;
      }
      if (m.topic === tInbox(me.id) && m.event === "broadcast" && m.payload && m.payload.payload) {
        emit("inbox", m.payload.payload);
      }
    };
    ws.onclose = () => {
      clearInterval(hb);
      joinedPresence = false;
      online.clear();
      emit("presence");
      scheduleReconnect();
    };
    ws.onerror = () => {};
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    if (document.hidden) return;              // נחזור כשהאפליקציה בחזית
    reconnectTimer = setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 30000);
  }

  function disconnect() {
    clearTimeout(reconnectTimer);
    clearInterval(hb);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} }
    ws = null;
    joinedPresence = false;
    online.clear();
  }

  /* במובייל הרקע מקפיא את החיבור. ביציאה מנתקים בעצמנו, כדי שהחברים
     יראו מיד שיצאת, ובחזרה מתחברים ובודקים הזמנות שהגיעו בינתיים. */
  document.addEventListener("visibilitychange", () => {
    if (!me) return;
    if (document.hidden) { disconnect(); emit("presence"); }
    else { backoff = 1000; connect(); refresh(); clearBadge(); }
  });

  /* ---------- חברים ---------- */
  async function loadFriends() {
    if (!me) return friends;
    try { friends = await rpc("bg_friends_list", auth()) || []; } catch (_) {}
    await Promise.all(friends.map(f => hashId(f.id)));
    emit("friends", friends);
    return friends;
  }

  async function addByCode(code) {
    const f = await rpc("bg_add_friend", Object.assign(auth(), { p_code: code }));
    await loadFriends();
    return f;
  }

  async function addById(id) {
    if (!me || !id || id === me.id) return null;
    if (friends.some(f => f.id === id)) return null;
    try { const f = await rpc("bg_add_friend_id", Object.assign(auth(), { p_friend: id })); await loadFriends(); return f; }
    catch (_) { return null; }
  }

  async function removeFriend(id) {
    await rpc("bg_remove_friend", Object.assign(auth(), { p_friend: id }));
    await loadFriends();
  }

  /* ---------- הזמנות ---------- */
  async function invite(friend, room, matchLen, variant) {
    const inv = await rpc("bg_invite_create", Object.assign(auth(), {
      p_to: friend.id, p_room: room, p_match: matchLen || 0, p_variant: variant || "regular",
    }));
    /* בתוך האפליקציה: מיידי, אם החבר מחובר עכשיו */
    broadcast(friend.id, {
      t: "invite", id: inv.id, room, match_len: matchLen || 0, variant: variant || "regular",
      from_id: me.id, from_name: me.name, from_avatar: me.avatar,
    });
    /* לטלפון: אם יש לחבר מכשיר שאישר התראות */
    let sent = 0;
    if (inv.push) {
      try {
        const r = await fetch(`${U()}/functions/v1/bg-push`, {
          method: "POST",
          headers: { apikey: K(), "Content-Type": "application/json" },
          body: JSON.stringify({ id: me.id, secret: me.secret, invite: inv.id }),
        });
        const j = await r.json();
        sent = (j && j.sent) || 0;
      } catch (_) {}
    }
    return { id: inv.id, push: !!inv.push, sent, online: online.has(friend.id) };
  }

  async function cancelInvite(inviteId, toId) {
    if (!me || !inviteId) return;
    try { await rpc("bg_invite_set", Object.assign(auth(), { p_invite: inviteId, p_status: "cancelled" })); } catch (_) {}
    if (toId) broadcast(toId, { t: "cancel", id: inviteId });
  }

  /* status: accepted / declined. busy — דחייה אוטומטית כשאני באמצע משחק */
  async function respond(inv, status) {
    if (!me || !inv) return;
    const st = status === "accepted" ? "accepted" : "declined";
    try { await rpc("bg_invite_set", Object.assign(auth(), { p_invite: inv.id, p_status: st })); } catch (_) {}
    broadcast(inv.from_id, { t: status, id: inv.id, name: me.name });
  }

  async function pendingInvites() {
    if (!me) return [];
    try { return await rpc("bg_invites_pending", auth()) || []; } catch (_) { return []; }
  }

  async function getInvite(id) {
    if (!me) return null;
    try { return await rpc("bg_invite_get", Object.assign(auth(), { p_invite: id })); } catch (_) { return null; }
  }

  /* ---------- התראות ---------- */
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  /* מה להציג למשתמש לגבי התראות */
  function pushState() {
    if (!ready()) return "unavailable";
    if (isIOS() && !isStandalone()) return "ios-install";      // באייפון — רק אחרי התקנה למסך הבית
    if (!pushSupported()) return "unsupported";
    if (Notification.permission === "denied") return "denied";
    if (Notification.permission === "granted") return "on";
    return "off";
  }

  const b64ToBytes = s => {
    const pad = "=".repeat((4 - s.length % 4) % 4);
    const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  const bytesToB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  async function subscribe() {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(SOCIAL_VAPID) });
    await rpc("bg_push_save", Object.assign(auth(), {
      p_endpoint: sub.endpoint, p_p256dh: bytesToB64(sub.getKey("p256dh")), p_auth: bytesToB64(sub.getKey("auth")),
      p_device: deviceTag(),
    }));
    return true;
  }

  /* איזה מכשיר נרשם — כדי שבשרת אפשר יהיה לראות לאן ההתראות הולכות */
  function deviceTag() {
    const ua = navigator.userAgent || "";
    const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad"
      : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "other";
    return kind + (isStandalone() ? " app" : " browser");
  }

  /* התראת בדיקה לכל המכשירים של השחקן. קודם מוודאים שהמכשיר הזה רשום,
     ואז השרת שולח אחרי delay שניות — כדי שיהיה זמן לצאת מהאפליקציה. */
  async function testPush(delay = 6) {
    if (!me || pushState() !== "on") throw new Error("push_off");
    await subscribe();
    const r = await fetch(`${U()}/functions/v1/bg-push`, {
      method: "POST",
      headers: { apikey: K(), "Content-Type": "application/json" },
      body: JSON.stringify({ id: me.id, secret: me.secret, test: true, delay }),
    });
    return r.json();
  }

  /* חייב לרוץ מתוך לחיצה של המשתמש */
  async function enablePush() {
    if (!pushSupported() || !me) return false;
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { emit("push"); return false; }
    try { await subscribe(); } catch (e) { emit("push"); throw e; }
    emit("push");
    return true;
  }

  /* בכל פתיחה: אם ההרשאה כבר ניתנה, מוודאים שהמינוי שמור אצל השחקן הנוכחי */
  async function syncPush() {
    if (!me || pushState() !== "on") return;
    try { await subscribe(); } catch (_) {}
  }

  /* האפליקציה פתוחה: ההזמנות מוצגות בתוכה, אז מנקים גם את ההתראות שכבר
     במרכז ההתראות — אחרת הזמנה ישנה נשארת שם ומופיעה בהמשך כאילו הגיעה עכשיו */
  function clearBadge() {
    try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch (_) {}
    try {
      if ("serviceWorker" in navigator) navigator.serviceWorker.ready
        .then(r => r.getNotifications ? r.getNotifications() : [])
        .then(ns => ns.forEach(n => n.close()))
        .catch(() => {});
    } catch (_) {}
  }

  /* ---------- מחזור חיים ---------- */
  async function refresh() {
    if (!me) return;
    await loadFriends();
    const inv = await pendingInvites();
    if (inv.length) emit("pending", inv);
  }

  async function start(p, save) {
    if (!ready()) return null;
    if (me && profile === p) { connect(); syncProfile(); return me; }
    disconnect();
    profile = p;
    saveProfile = save || (() => {});
    me = null; friends = []; online.clear();
    try {
      await ensureIdentity();
    } catch (_) {
      setTimeout(() => { if (profile === p && !me) start(p, save); }, 15000);
      return null;
    }
    emit("me", me);
    connect();
    clearBadge();
    await refresh();
    syncPush();
    return me;
  }

  /* שינוי שם או אווטאר בפרופיל */
  async function syncProfile() {
    if (!me || !profile) return;
    try { Object.assign(me, await rpc("bg_me", Object.assign(auth(), { p_name: profile.name, p_avatar: profile.avatar }))); emit("me", me); } catch (_) {}
  }

  /* ---------- העברה למכשיר אחר ----------
     באייפון, אפליקציה שהותקנה למסך הבית מקבלת אחסון נפרד מספארי — בלי
     העברה היא הייתה מתחילה כשחקן חדש בלי חברים. */
  async function createTransfer(blob) {
    if (!me) throw new Error("no identity");
    return rpc("bg_transfer_create", Object.assign(auth(), { p_blob: blob || null }));
  }

  /* שולף את מה שהועבר (זהות + נתוני הפרופיל), בלי לשנות עדיין דבר */
  function claimTransfer(code) {
    return rpc("bg_transfer_claim", { p_code: code });
  }

  /* מאמץ את הזהות שהועברה לפרופיל המקומי ומתחבר מחדש */
  async function adopt(p, t, save) {
    p.social = { id: t.id, secret: t.secret, code: t.code };
    (save || saveProfile)();
    disconnect();
    me = null; profile = null;
    return start(p, save);
  }

  function setStatus(s) {
    if (status === s) return;
    status = s;
    track();
  }

  /* ---------- דירוג: אימות הדדי של משחק מול חבר ----------
     כל צד מדווח את התוצאה שלו. השרת מחזיר ok רק כששני הדיווחים תואמים. */
  function reportGame(o) {
    if (!ready() || !me) return Promise.reject(new Error("offline"));
    return rpc("bg_report_game", Object.assign(auth(), {
      p_game: o.id, p_opp: o.opp, p_won: !!o.won, p_kind: o.kind, p_pr: o.pr == null ? null : o.pr }));
  }
  function checkReports(ids) {
    if (!ready() || !me) return Promise.reject(new Error("offline"));
    return rpc("bg_reports_check", Object.assign(auth(), { p_games: ids }));
  }
  function setRank(d, season) {
    if (!ready() || !me) return Promise.reject(new Error("offline"));
    return rpc("bg_rank_set", Object.assign(auth(), { p_d: d, p_season: season || null }));
  }

  /* ---------- קוביות מהשרת (משחק מול חבר) ----------
     השרת מגריל ושומר. אותו תור מחזיר תמיד את אותה זריקה, ולכן טעינה
     מחדש לא מגרילה שוב; היריב בודק את הזריקה ישירות מול השרת */
  const pair = r => r && Number.isInteger(r.a) && Number.isInteger(r.b) ? [r.a, r.b] : null;
  async function roll(game, n) {
    if (!me) throw new Error("no identity");
    const d = pair(await rpc("bg_roll", Object.assign(auth(), { p_game: game, p_n: n })));
    if (!d) throw new Error("bad roll");
    return d;
  }
  /* מקשר את מזהה המדידה של המכשיר לשחקן — לדשבורד של מפעיל האפליקציה */
  async function link(aid) {
    if (!me) throw new Error("no identity");
    await rpc("bg_link", Object.assign(auth(), { p_aid: aid }));
  }
  async function rollCheck(game, n, player) {
    if (!me) throw new Error("no identity");
    const r = await rpc("bg_roll_check", Object.assign(auth(), { p_game: game, p_n: n, p_player: player }));
    return pair(r) ? { dice: pair(r), age: Number(r.age) || 0 } : null;
  }

  return {
    on, start, syncProfile, setStatus, roll, rollCheck, link,
    reportGame, checkReports, setRank,
    me: () => me,
    friends: () => friends,
    /* חבר בגרסה ישנה עדיין מפרסם את המזהה עצמו */
    presence: id => online.get(presKey.get(id)) || online.get(id) || null,
    loadFriends, addByCode, addById, removeFriend,
    invite, cancelInvite, respond, pendingInvites, getInvite,
    createTransfer, claimTransfer, adopt,
    pushState, enablePush, testPush, isIOS, isStandalone,
    ready,
  };
})();
