-- טבלת האתגר היומי: ניסיון אחד לכל שחקן ביום, וטבלה משותפת לכולם.
-- הגישה רק דרך פונקציות (כמו שאר טבלאות bg_*), בלי גישה ישירה לטבלה.

create table if not exists public.bg_daily (
  day    date        not null,
  player uuid        not null references public.bg_players(id) on delete cascade,
  score  smallint    not null check (score between 0 and 100),
  at     timestamptz not null default now(),
  primary key (day, player)
);
create index if not exists bg_daily_board_idx on public.bg_daily (day, score desc, at);
alter table public.bg_daily enable row level security;
revoke all on public.bg_daily from anon, authenticated;

-- הטבלה של יום אחד: 10 הראשונים, המקום שלי וכמה שיחקו. שוויון בציון — מי שסיים קודם
create or replace function public.bg_daily_state(p_id uuid, p_day date)
returns jsonb
language sql stable security definer
set search_path to 'public'
as $$
  with b as (
    select d.player, d.score, d.at, p.name, p.avatar, (p.rank->>'d')::int as dv,
           row_number() over (order by d.score desc, d.at) as pos
    from public.bg_daily d join public.bg_players p on p.id = d.player
    where d.day = p_day
  )
  select jsonb_build_object(
    'day', p_day,
    'total', (select count(*) from b),
    'me', (select jsonb_build_object('pos', pos, 'score', score) from b where player = p_id),
    'top', coalesce((select jsonb_agg(jsonb_build_object('pos', pos, 'name', name, 'avatar', avatar,
                       'score', score, 'd', dv, 'me', player = p_id) order by pos)
                     from b where pos <= 10), '[]'::jsonb));
$$;

-- שליחת הציון. נשמר רק הניסיון הראשון של היום; ניסיון נוסף לא משנה דבר
create or replace function public.bg_daily_submit(p_id uuid, p_secret text, p_day date, p_score integer)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'extensions'
as $$
declare t date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  perform public.bg_check(p_id, p_secret);
  if p_day is null or p_day not between t - 1 and t + 1 or p_score is null or p_score not between 0 and 100 then
    raise exception 'bg_bad' using errcode = '22023';
  end if;
  perform public.bg_rate_hit('daily:' || p_id, 30, interval '1 hour');
  insert into public.bg_daily (day, player, score) values (p_day, p_id, p_score)
  on conflict do nothing;
  if random() < 0.02 then delete from public.bg_daily where day < t - 60; end if;
  return public.bg_daily_state(p_id, p_day);
end $$;

create or replace function public.bg_daily_board(p_id uuid, p_secret text, p_day date)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'extensions'
as $$
begin
  perform public.bg_check(p_id, p_secret);
  perform public.bg_rate_hit('dailyb:' || p_id, 120, interval '1 hour');
  return public.bg_daily_state(p_id, p_day);
end $$;

revoke all on function public.bg_daily_state(uuid, date) from public, anon, authenticated;
revoke all on function public.bg_daily_submit(uuid, text, date, integer) from public;
revoke all on function public.bg_daily_board(uuid, text, date) from public;
grant execute on function public.bg_daily_submit(uuid, text, date, integer) to anon, authenticated;
grant execute on function public.bg_daily_board(uuid, text, date) to anon, authenticated;
