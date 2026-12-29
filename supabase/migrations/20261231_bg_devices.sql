-- קישור בין המכשיר לשחקן, לדשבורד של מפעיל האפליקציה.
-- מהגרסה 1.0.124 כל מכשיר מודיע פעם אחת לכל שחקן שמשחק בו (עם הסוד של השחקן).
-- אירוע שימוש משויך לשחקן רק אם נרשם אחרי הקישור, כך שהמדידה מלפני
-- הקישור נשארת אנונימית. מחיקת שחקן מוחקת גם את הקישור, והאירועים
-- שלו חוזרים להיות אנונימיים. נוגע רק באובייקטים של bg_*.

create table if not exists public.bg_devices (
  aid       text        not null check (aid ~ '^[a-z0-9]{8,32}$'),
  player    uuid        not null references public.bg_players(id) on delete cascade,
  linked_at timestamptz not null default now(),
  seen_at   timestamptz not null default now(),
  primary key (aid, player)
);
create index if not exists bg_devices_player_idx on public.bg_devices (player);
alter table public.bg_devices enable row level security;
revoke all on public.bg_devices from anon, authenticated;

create or replace function public.bg_link(p_id uuid, p_secret text, p_aid text)
returns void
language plpgsql security definer
set search_path to 'public', 'extensions'
as $$
begin
  perform public.bg_check(p_id, p_secret);
  if p_aid is null or p_aid !~ '^[a-z0-9]{8,32}$' then raise exception 'bg_bad' using errcode = '22023'; end if;
  perform public.bg_rate_hit('link:' || p_id, 30, interval '1 hour');
  insert into public.bg_devices (aid, player) values (p_aid, p_id)
  on conflict (aid, player) do update set seen_at = now();
end $$;
revoke all on function public.bg_link(uuid, text, text) from public;
grant execute on function public.bg_link(uuid, text, text) to anon, authenticated;

-- כל אירוע עם השחקן שהיה מקושר למכשיר בזמן האירוע (או בלי שחקן).
-- רק לדשבורד: סגור לגמרי מפני המפתח הציבורי
create or replace view public.bg_events_people with (security_invoker = true) as
select e.*, (select dv.player from public.bg_devices dv
             where dv.aid = e.aid and dv.linked_at <= e.at
             order by dv.linked_at desc limit 1) as player
from public.bg_events e;
revoke all on public.bg_events_people from anon, authenticated;

create index if not exists bg_events_ev_at on public.bg_events (ev, at);
