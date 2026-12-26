-- שש-בש: הקשחה לפני שיווק ראשוני
--  • הזמנה והתראה רק בין חברים הדדיים (זר שיודע מזהה כבר לא יכול להציף)
--  • הגבלות קצב: רישום, הוספה לפי קוד, הוספה לפי מזהה, שליפת קוד העברה
--  • תקרת התראות לכל נמען
--  • ניקוי שמות בשרת (הגנה נוספת מעבר לניקוי בלקוח)
-- כתובת IP לא נשמרת: רק גיבוב שלה, לשעה עד יום.

create table if not exists public.bg_rate (
  k  text not null,
  at timestamptz not null default now()
);
create index if not exists bg_rate_k_at on public.bg_rate (k, at);
alter table public.bg_rate enable row level security;   -- בלי פוליסות: רק הפונקציות ניגשות

-- גיבוב של כתובת ה-IP של הבקשה הנוכחית, או null כשאין כזו
create or replace function public.bg_client_ip()
returns text language plpgsql stable set search_path = public, extensions as $$
declare h json; ip text;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then return null; end;
  if h is null then return null; end if;
  ip := coalesce(h->>'cf-connecting-ip', nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''));
  if ip is null then return null; end if;
  return encode(extensions.digest('6besh-ip:' || ip, 'sha256'), 'hex');
end $$;

create or replace function public.bg_rate_hit(p_key text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_key is null then return; end if;
  if (select count(*) from public.bg_rate where k = p_key and at > now() - p_window) >= p_max then
    raise exception 'bg_rate' using errcode = 'P0001';
  end if;
  insert into public.bg_rate (k) values (p_key);
  if random() < 0.02 then delete from public.bg_rate where at < now() - interval '1 day'; end if;
end $$;

create or replace function public.bg_clean_name(p text, p_default text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(trim(left(trim(regexp_replace(regexp_replace(coalesce(p, ''), '[<>&"''`\\[:cntrl:]]', '', 'g'), '\s+', ' ', 'g')), 20)), ''), p_default);
$$;

revoke all on function public.bg_client_ip() from public, anon, authenticated;
revoke all on function public.bg_rate_hit(text, int, interval) from public, anon, authenticated;
revoke all on function public.bg_clean_name(text, text) from public, anon, authenticated;

create or replace function public.bg_mutual(a uuid, b uuid)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from public.bg_friends where owner = a and friend = b)
     and exists (select 1 from public.bg_friends where owner = b and friend = a);
$$;
revoke all on function public.bg_mutual(uuid, uuid) from public, anon, authenticated;

-- רישום: עד 10 בשעה מאותה כתובת, ועד 300 בשעה בסך הכול
create or replace function public.bg_register(p_name text, p_avatar text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  s text := encode(extensions.gen_random_bytes(24), 'hex');
  p public.bg_players;
  ip text := public.bg_client_ip();
begin
  perform public.bg_rate_hit('reg:all', 300, interval '1 hour');
  if ip is not null then perform public.bg_rate_hit('reg:' || ip, 10, interval '1 hour'); end if;
  insert into public.bg_players (secret_hash, name, avatar, code)
  values (encode(extensions.digest(s, 'sha256'), 'hex'),
          public.bg_clean_name(p_name, 'שחקן'),
          left(coalesce(nullif(p_avatar, ''), '🙂'), 8),
          public.bg_new_code())
  returning * into p;
  return public.bg_player_json(p) || jsonb_build_object('secret', s);
end $$;

create or replace function public.bg_me(p_id uuid, p_secret text, p_name text default null, p_avatar text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare p public.bg_players;
begin
  perform public.bg_check(p_id, p_secret);
  update public.bg_players set
    name = case when nullif(trim(coalesce(p_name, '')), '') is null then name else public.bg_clean_name(p_name, name) end,
    avatar = coalesce(left(nullif(p_avatar, ''), 8), avatar),
    last_seen = now()
  where id = p_id returning * into p;
  return public.bg_player_json(p);
end $$;

-- הוספה לפי קוד: עד 20 ניסיונות בשעה לשחקן (מונע סריקת קודים)
create or replace function public.bg_add_friend(p_id uuid, p_secret text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare f public.bg_players;
begin
  perform public.bg_check(p_id, p_secret);
  perform public.bg_rate_hit('code:' || p_id, 20, interval '1 hour');
  select * into f from public.bg_players where code = upper(trim(p_code));
  -- לא זורקים שגיאה: שגיאה מבטלת גם את רישום הניסיון, וסריקה לא הייתה נספרת
  if f.id is null then return jsonb_build_object('error', 'bg_no_such_code'); end if;
  if f.id = p_id then raise exception 'bg_self'; end if;
  insert into public.bg_friends (owner, friend) values (p_id, f.id), (f.id, p_id) on conflict do nothing;
  return public.bg_player_json(f);
end $$;

-- הוספה אחרי משחק משותף (חד-צדדית): עד 30 בשעה
create or replace function public.bg_add_friend_id(p_id uuid, p_secret text, p_friend uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare f public.bg_players;
begin
  perform public.bg_check(p_id, p_secret);
  perform public.bg_rate_hit('fid:' || p_id, 30, interval '1 hour');
  select * into f from public.bg_players where id = p_friend;
  if f.id is null or f.id = p_id then return null; end if;
  insert into public.bg_friends (owner, friend) values (p_id, f.id) on conflict do nothing;
  return public.bg_player_json(f);
end $$;

-- הזמנה: רק לחבר הדדי
create or replace function public.bg_invite_create(p_id uuid, p_secret text, p_to uuid, p_room text, p_match integer, p_variant text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare inv public.bg_invites;
begin
  perform public.bg_check(p_id, p_secret);
  if not public.bg_mutual(p_id, p_to) then raise exception 'bg_not_friend'; end if;
  if (select count(*) from public.bg_invites where from_id = p_id and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'bg_rate';
  end if;
  delete from public.bg_invites where created_at < now() - interval '7 days';
  update public.bg_invites set status = 'cancelled' where from_id = p_id and status = 'pending';
  insert into public.bg_invites (from_id, to_id, room, match_len, variant)
  values (p_id, p_to, upper(p_room), coalesce(p_match, 0), coalesce(p_variant, 'regular'))
  returning * into inv;
  return jsonb_build_object('id', inv.id,
    'push', exists (select 1 from public.bg_push_subs s where s.player_id = p_to));
end $$;

-- התראה: רק לחבר הדדי, ועד 10 התראות בשעה לכל נמען
create or replace function public.bg_invite_for_push(p_id uuid, p_secret text, p_invite uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare inv public.bg_invites; p public.bg_players;
begin
  perform public.bg_check(p_id, p_secret);
  select * into inv from public.bg_invites where id = p_invite and from_id = p_id;
  if inv.id is null or not public.bg_mutual(p_id, inv.to_id) then return null; end if;
  if (select count(*) from public.bg_invites where to_id = inv.to_id and pushed_at > now() - interval '1 hour') >= 10 then
    return null;
  end if;
  update public.bg_invites set pushed_at = now()
  where id = p_invite and from_id = p_id and status = 'pending' and pushed_at is null
    and created_at > now() - interval '2 minutes'
  returning * into inv;
  if inv.id is null then return null; end if;
  select * into p from public.bg_players where id = p_id;
  return jsonb_build_object('to_id', inv.to_id, 'from_name', p.name, 'from_avatar', p.avatar,
    'match_len', inv.match_len, 'variant', inv.variant);
end $$;

-- שליפת קוד העברה: עד 10 ב-15 דקות מאותה כתובת, ועד 100 בסך הכול
create or replace function public.bg_transfer_claim(p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t public.bg_transfers; p public.bg_players; ip text := public.bg_client_ip();
begin
  perform public.bg_rate_hit('claim:all', 100, interval '15 minutes');
  if ip is not null then perform public.bg_rate_hit('claim:' || ip, 10, interval '15 minutes'); end if;
  delete from public.bg_transfers where code = upper(trim(p_code)) and created_at > now() - interval '15 minutes'
  returning * into t;
  if t.code is null then return jsonb_build_object('error', 'bg_no_such_transfer'); end if;
  select * into p from public.bg_players where id = t.player_id;
  return public.bg_player_json(p) || jsonb_build_object('secret', t.secret, 'blob', t.blob);
end $$;

-- קודי חבר מאקראיות קריפטוגרפית במקום random()
create or replace function public.bg_new_code()
returns text language plpgsql set search_path = public, extensions as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text; b bytea;
begin
  loop
    b := extensions.gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, 1 + (get_byte(b, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.bg_players where code = c);
  end loop;
  return c;
end $$;

-- אזהרת Advisor: search_path קבוע
create or replace function public.bg_player_json(p public.bg_players)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar, 'code', p.code);
$$;

-- שמות קיימים: אותו ניקוי
update public.bg_players set name = public.bg_clean_name(name, 'שחקן') where name <> public.bg_clean_name(name, 'שחקן');
