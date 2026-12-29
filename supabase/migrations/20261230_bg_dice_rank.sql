-- קוביות מהשרת למשחק מול חבר, והגבלת קצב לדרגה שמוצגת לחברים.
-- נוגע רק באובייקטים של bg_*. הגישה רק דרך פונקציות.

/* ---------- קוביות ---------- */
create table if not exists public.bg_rolls (
  game   text        not null,
  n      integer     not null,
  player uuid        not null references public.bg_players(id) on delete cascade,
  a      smallint    not null check (a between 1 and 6),
  b      smallint    not null check (b between 1 and 6),
  at     timestamptz not null default clock_timestamp(),
  primary key (game, n, player)
);
create index if not exists bg_rolls_at_idx on public.bg_rolls (at);
create index if not exists bg_rolls_player_idx on public.bg_rolls (player);
alter table public.bg_rolls enable row level security;
revoke all on public.bg_rolls from anon, authenticated;

-- קובייה הוגנת ממקור אקראי מוצפן: בתים 252 ומעלה נזרקים כדי שלא תהיה הטיה
create or replace function public.bg_die()
returns smallint
language plpgsql volatile
set search_path to 'public', 'extensions'
as $$
declare v int;
begin
  loop
    v := get_byte(extensions.gen_random_bytes(1), 0);
    exit when v < 252;
  end loop;
  return (1 + v % 6)::smallint;
end $$;
revoke all on function public.bg_die() from public, anon, authenticated;

-- הזריקה שלי לתור n. קריאה חוזרת מחזירה את אותה זריקה
create or replace function public.bg_roll(p_id uuid, p_secret text, p_game text, p_n integer)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'extensions'
as $$
declare r public.bg_rolls;
begin
  perform public.bg_check(p_id, p_secret);
  if p_game is null or p_game !~ '^[A-Za-z0-9_-]{4,40}$' or p_n is null or p_n not between 0 and 2000 then
    raise exception 'bg_bad' using errcode = '22023';
  end if;
  select * into r from public.bg_rolls where game = p_game and n = p_n and player = p_id;
  if r.game is null then
    perform public.bg_rate_hit('roll:' || p_id, 900, interval '1 hour');
    insert into public.bg_rolls (game, n, player, a, b)
    values (p_game, p_n, p_id, public.bg_die(), public.bg_die())
    on conflict do nothing;
    select * into r from public.bg_rolls where game = p_game and n = p_n and player = p_id;
    if random() < 0.01 then delete from public.bg_rolls where at < now() - interval '2 days'; end if;
  end if;
  return jsonb_build_object('a', r.a, 'b', r.b);
end $$;

-- הזריקה של היריב לתור n, ולפני כמה אלפיות שנייה הוגרלה. null אם לא הוגרלה
create or replace function public.bg_roll_check(p_id uuid, p_secret text, p_game text, p_n integer, p_player uuid)
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'extensions'
as $$
declare r public.bg_rolls;
begin
  perform public.bg_check(p_id, p_secret);
  select * into r from public.bg_rolls where game = p_game and n = p_n and player = p_player;
  if r.game is null then return null; end if;
  return jsonb_build_object('a', r.a, 'b', r.b,
    'age', greatest(0, round(extract(epoch from clock_timestamp() - r.at) * 1000)));
end $$;

revoke all on function public.bg_roll(uuid, text, text, integer) from public;
revoke all on function public.bg_roll_check(uuid, text, text, integer, uuid) from public;
grant execute on function public.bg_roll(uuid, text, text, integer) to anon, authenticated;
grant execute on function public.bg_roll_check(uuid, text, text, integer, uuid) to anon, authenticated;

/* ---------- דרגה: קצב עלייה סביר ----------
   הדרגה מחושבת בטלפון. השרת לא יכול לחשב אותה מחדש, אבל הוא מגביל:
   דרגה ראשונה עד 11 (פלטינום I), ואחר כך עלייה של דרגה אחת לכל 10 דקות
   ועד 3 ביממה. מי שמבקש יותר נשמר בגבול ומשלים בהמשך.
   הרישום נשמר גם כשהדרגה נמחקת, כדי שאי אפשר יהיה לאפס ולהתחיל מחדש. */
create table if not exists public.bg_rank_log (
  player uuid        primary key references public.bg_players(id) on delete cascade,
  d      smallint    not null,
  up_at  timestamptz not null default now(),
  day_at timestamptz not null default now(),
  ups    smallint    not null default 0
);
alter table public.bg_rank_log enable row level security;
revoke all on public.bg_rank_log from anon, authenticated;

insert into public.bg_rank_log (player, d)
select id, (rank->>'d')::smallint from public.bg_players where rank ? 'd'
on conflict do nothing;

create or replace function public.bg_rank_set(p_id uuid, p_secret text, p_d integer, p_season text default null::text)
returns void
language plpgsql security definer
set search_path to 'public', 'extensions'
as $$
declare l public.bg_rank_log; nd int := p_d;
begin
  perform public.bg_check(p_id, p_secret);
  perform public.bg_rate_hit('rank:' || p_id, 60, interval '1 hour');
  if p_d between 0 and 16 then
    select * into l from public.bg_rank_log where player = p_id for update;
    if l.player is null then
      nd := least(p_d, 11);
      insert into public.bg_rank_log (player, d) values (p_id, nd) on conflict do nothing;
    elsif p_d > l.d then
      if l.day_at < now() - interval '1 day' then l.day_at := now(); l.ups := 0; end if;
      if l.ups < 3 and l.up_at < now() - interval '10 minutes' then
        nd := l.d + 1;
        update public.bg_rank_log set d = nd, up_at = now(), day_at = l.day_at, ups = l.ups + 1 where player = p_id;
      else
        nd := l.d;
      end if;
    elsif p_d < l.d then
      update public.bg_rank_log set d = p_d where player = p_id;
    end if;
  end if;
  update public.bg_players set rank = case when p_d between 0 and 16
      then jsonb_build_object('d', nd, 'season', left(coalesce(p_season, ''), 7)) end
  where id = p_id;
end $$;
