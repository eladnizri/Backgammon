-- שש-בש: מדידה אנונימית ודיווח על בעיות
--  • מזהה המכשיר במדידה הוא מחרוזת אקראית שנוצרת במכשיר. אין לה קשר
--    לשחקן, לשם או לחברים, ואין שמירה של כתובת IP (רק גיבוב, להגבלת קצב)
--  • אירועים נמחקים אחרי 180 יום, דיווחים אחרי שנה

create table if not exists public.bg_events (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  aid text not null,
  ev  text not null,
  src text,
  v   text,
  d   jsonb
);
create index if not exists bg_events_at on public.bg_events (at);
create index if not exists bg_events_aid on public.bg_events (aid, at);
alter table public.bg_events enable row level security;

create table if not exists public.bg_feedback (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  aid text,
  msg text not null,
  v   text,
  ctx jsonb
);
alter table public.bg_feedback enable row level security;

create or replace function public.bg_track(p_aid text, p_src text, p_v text, p_events jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare e jsonb; ip text := public.bg_client_ip(); n int;
begin
  if p_aid !~ '^[a-z0-9]{8,32}$' or jsonb_typeof(p_events) <> 'array' then return; end if;
  n := jsonb_array_length(p_events);
  if n = 0 or n > 50 then return; end if;
  perform public.bg_rate_hit('trk:' || p_aid, 120, interval '1 hour');
  if ip is not null then perform public.bg_rate_hit('trk:' || ip, 600, interval '1 hour'); end if;
  for e in select * from jsonb_array_elements(p_events) loop
    if (e->>'n') ~ '^[a-z_]{1,32}$' and length(coalesce((e->'d')::text, '')) <= 600 then
      insert into public.bg_events (aid, ev, src, v, d, at)
      values (p_aid, e->>'n', left(nullif(p_src, ''), 40), left(p_v, 16),
              case when jsonb_typeof(e->'d') = 'object' then e->'d' end,
              case when (e->>'t') ~ '^[0-9]{13}$'
                    and to_timestamp((e->>'t')::bigint / 1000.0) between now() - interval '3 days' and now() + interval '5 minutes'
                   then to_timestamp((e->>'t')::bigint / 1000.0) else now() end);
    end if;
  end loop;
  if random() < 0.01 then delete from public.bg_events where at < now() - interval '180 days'; end if;
end $$;

create or replace function public.bg_feedback_send(p_aid text, p_msg text, p_v text, p_ctx jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare ip text := public.bg_client_ip();
begin
  if nullif(trim(coalesce(p_msg, '')), '') is null then raise exception 'bg_empty'; end if;
  perform public.bg_rate_hit('fb:' || coalesce(p_aid, '?'), 5, interval '1 hour');
  if ip is not null then perform public.bg_rate_hit('fb:' || ip, 20, interval '1 hour'); end if;
  insert into public.bg_feedback (aid, msg, v, ctx)
  values (left(p_aid, 32), left(trim(p_msg), 1000), left(p_v, 16),
          case when jsonb_typeof(p_ctx) = 'object' and length(p_ctx::text) <= 2000 then p_ctx end);
  if random() < 0.05 then delete from public.bg_feedback where at < now() - interval '365 days'; end if;
end $$;

grant execute on function public.bg_track(text, text, text, jsonb) to anon;
grant execute on function public.bg_feedback_send(text, text, text, jsonb) to anon;

-- גישה ישירה לטבלאות סגורה לגמרי (גם בלי RLS); רק שתי הפונקציות כותבות
revoke all on public.bg_events, public.bg_feedback from anon, authenticated;
