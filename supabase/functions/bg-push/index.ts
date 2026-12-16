// שש-בש: שליחת התראת הזמנה למשחק לכל המכשירים של החבר.
// האימות נעשה בפונקציה bg_invite_for_push לפי המפתח הפרטי של השולח,
// והיא גם מסמנת שההתראה נשלחה, כך שאי אפשר לשלוח אותה פעמיים.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let vapidReady = false;
async function initVapid() {
  if (vapidReady) return;
  const { data, error } = await sb.from("bg_config").select("key,value");
  if (error) throw error;
  const m: Record<string, string> = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
  webpush.setVapidDetails(m.vapid_subject, m.vapid_public, m.vapid_private);
  vapidReady = true;
}

const MATCH: Record<number, string> = { 0: "משחק בודד", 3: "משחק עד 3", 5: "משחק עד 5", 7: "משחק עד 7" };
const host = (u: string) => { try { return new URL(u).host; } catch (_) { return "?"; } };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  try {
    const { id, secret, invite } = await req.json();
    const { data: inv, error } = await sb.rpc("bg_invite_for_push", { p_id: id, p_secret: secret, p_invite: invite });
    if (error) return json({ ok: false, error: error.message }, 400);
    if (!inv) return json({ ok: false, error: "not_pending" }, 409);
    await initVapid();
    const { data: subs } = await sb.from("bg_push_subs").select("endpoint,p256dh,auth").eq("player_id", inv.to_id);
    const kind = (inv.variant === "turkish" ? "שש-בש טורקי · " : "") + (MATCH[inv.match_len] || "משחק בודד");
    const payload = JSON.stringify({
      type: "invite",
      id: invite,
      title: `${inv.from_avatar} ${inv.from_name} מזמין אותך לשש-בש`,
      body: `${kind} · הקש כדי להצטרף`,
      url: `./?invite=${invite}`,
    });
    let sent = 0, gone = 0;
    const errors: string[] = [];
    await Promise.all((subs || []).map(async (s) => {
      try {
        const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload,
          // בלי topic: השרת של אפל דוחה אותו (BadWebPushTopic) ולא שולח כלום.
          // החלפת התראה קודמת נעשית במכשיר לפי ה-tag שב-service worker
          { TTL: 600, urgency: "high" });
        sent++;
        console.log("push ok", host(s.endpoint), r && r.statusCode);
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string };
        const code = err.statusCode;
        console.log("push fail", host(s.endpoint), code, String(err.body || err.message || "").slice(0, 300));
        if (code === 404 || code === 410) {
          gone++;
          await sb.from("bg_push_subs").delete().eq("endpoint", s.endpoint);
        } else errors.push(`${code || ""} ${String(err.body || err.message || "")}`.trim().slice(0, 200));
      }
    }));
    console.log("invite", invite, "subs", (subs || []).length, "sent", sent, "gone", gone);
    return json({ ok: true, subs: (subs || []).length, sent, gone, errors });
  } catch (e) {
    console.log("bg-push error", String((e as Error).message || e));
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
