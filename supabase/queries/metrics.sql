-- שש-בש: שאילתות לקריאת המדידה האנונימית (להריץ ב-SQL Editor של Supabase)
-- כל "מכשיר" הוא aid אקראי. מכשיר שמחק נתוני אתר ייספר כחדש.

-- 1. כניסות לפי יום ומקור (מכשירים ייחודיים)
select date_trunc('day', at)::date as day, src, count(distinct aid) as devices
from bg_events where ev = 'app_open' and at > now() - interval '30 days'
group by 1, 2 order by 1 desc, 3 desc;

-- 2. משפך: כמה מכשירים הגיעו לכל שלב (30 יום אחרונים)
with s as (select aid, ev from bg_events where at > now() - interval '30 days')
select
  count(distinct aid) filter (where ev = 'app_open')    as opened,
  count(distinct aid) filter (where ev = 'welcome_done') as named,
  count(distinct aid) filter (where ev = 'game_start')   as started_game,
  count(distinct aid) filter (where ev = 'game_end')     as finished_game,
  count(distinct aid) filter (where ev = 'invite_sent' or ev = 'share_used') as invited,
  count(distinct aid) filter (where ev = 'online_game')  as played_friend
from s;

-- 3. משפך לפי מקור ההגעה
with first as (select aid, min(src) as src from bg_events group by aid),
     s as (select e.aid, e.ev, f.src from bg_events e join first f using (aid) where e.at > now() - interval '30 days')
select src, count(distinct aid) as devices,
  count(distinct aid) filter (where ev = 'game_end') as finished_game,
  count(distinct aid) filter (where ev = 'online_game') as played_friend
from s group by src order by devices desc;

-- 4. חזרה: מכשירים שחזרו ביום 1 וביום 7 אחרי הכניסה הראשונה
with f as (select aid, min(at)::date as d0 from bg_events where ev = 'app_open' group by aid),
     o as (select distinct aid, at::date as d from bg_events where ev = 'app_open')
select f.d0 as cohort, count(*) as new_devices,
  count(*) filter (where exists (select 1 from o where o.aid = f.aid and o.d = f.d0 + 1)) as back_d1,
  count(*) filter (where exists (select 1 from o where o.aid = f.aid and o.d between f.d0 + 6 and f.d0 + 8)) as back_d7
from f where f.d0 > now() - interval '30 days' group by 1 order by 1 desc;

-- 5. שגיאות קוד בשבוע האחרון
select d->>'m' as message, d->>'at' as at, v, count(*) as times, count(distinct aid) as devices, max(at) as last
from bg_events where ev = 'js_error' and at > now() - interval '7 days'
group by 1, 2, 3 order by times desc;

-- 6. דיווחים שנשלחו מהאפליקציה
select at, v, msg, ctx->>'os' as os, ctx->>'scr' as screen, ctx->'errs' as errors
from bg_feedback order by at desc limit 50;
