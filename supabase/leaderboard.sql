-- BooCake: Midnight League online leaderboard.
-- Run this ONCE in the Supabase dashboard: SQL Editor -> New query -> paste everything -> Run.
-- Running it again is safe (it replaces the functions and keeps the scores).
--
-- How it is protected:
--   * Nobody can read or write the table directly (row level security on, no policies).
--   * The game only calls the three functions below. They check the name, the seed (today's challenge, +-2 days)
--     and that the numbers are possible in a 2-minute race, and they compute the score themselves.
--   * A player is a random secret kept in their browser; only its md5 is stored, so a player cannot be
--     impersonated from what the leaderboard shows (it shows names and scores only).

create table if not exists public.league_scores (
  player_key  text        not null,            -- md5 of the player's secret
  seed        integer     not null,            -- the day's challenge, e.g. 20261129
  name        text        not null,
  score       integer     not null check (score >= 0),
  served      integer     not null,
  money       integer     not null,
  happy       integer     not null,
  best_streak integer     not null,
  lost        integer     not null,
  burnt       integer     not null,
  updated_at  timestamptz not null default now(),
  primary key (player_key, seed)
);

create index if not exists league_scores_seed_score on public.league_scores (seed, score desc);

alter table public.league_scores enable row level security;
revoke all on public.league_scores from anon, authenticated;

-- A clean, allowed name (3-12 letters, digits or spaces; Turkish letters are fine), or an error.
create or replace function public.league_clean_name(p_name text)
returns text
language plpgsql immutable set search_path = public as $$
declare
  v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if v !~ '^[A-Za-z0-9ÇĞİÖŞÜçğıöşü ]{3,12}$' then
    raise exception 'bad name' using errcode = '22023';
  end if;
  -- a few rude words: anywhere for the long ones, as a whole word for the short ones (so "Gotham" is fine)
  if lower(v) ~ '(fuck|shit|bitch|porn|orospu)' or lower(v) ~ '\m(dick|sik|amk|piç|göt|aq)\M' then
    raise exception 'bad name' using errcode = '22023';
  end if;
  return v;
end $$;

-- Store a finished race. Returns this player's best score on this seed.
create or replace function public.submit_league_score(
  p_secret text, p_name text, p_seed integer,
  p_served integer, p_money integer, p_happy integer, p_streak integer, p_lost integer, p_burnt integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_key   text := md5(coalesce(p_secret, ''));
  v_name  text := public.league_clean_name(p_name);
  v_score integer;
  v_last  timestamptz;
  v_best  integer;
begin
  if char_length(coalesce(p_secret, '')) < 16 then
    raise exception 'bad player' using errcode = '22023';
  end if;
  -- only today's challenge (a little slack for time zones)
  if p_seed < to_char(now() - interval '2 days', 'YYYYMMDD')::integer
     or p_seed > to_char(now() + interval '2 days', 'YYYYMMDD')::integer then
    raise exception 'bad seed' using errcode = '22023';
  end if;
  -- what a 2-minute race allows: every served cupcake pays $5, plus a tip of 0, 2 or 5, plus $2 when it was baked perfectly
  if p_served < 0 or p_served > 30
     or p_money < p_served * 5 or p_money > p_served * 12
     or p_happy < 0 or p_happy > p_served
     or p_streak < 0 or p_streak > p_served
     or p_lost < 0 or p_lost > 40
     or p_burnt < 0 or p_burnt > 60 then
    raise exception 'bad numbers' using errcode = '22023';
  end if;
  -- one race every 30 seconds per player is plenty (a race lasts 2 minutes)
  select max(updated_at) into v_last from league_scores where player_key = v_key;
  if v_last is not null and v_last > now() - interval '30 seconds' then
    raise exception 'too fast' using errcode = '22023';
  end if;

  v_score := greatest(0, p_money * 100 + p_happy * 150 + p_streak * 100 - p_lost * 300 - p_burnt * 100);

  insert into league_scores as s (player_key, seed, name, score, served, money, happy, best_streak, lost, burnt)
  values (v_key, p_seed, v_name, v_score, p_served, p_money, p_happy, p_streak, p_lost, p_burnt)
  on conflict (player_key, seed) do update set
    name        = excluded.name,
    score       = greatest(s.score, excluded.score),
    served      = case when excluded.score > s.score then excluded.served      else s.served end,
    money       = case when excluded.score > s.score then excluded.money       else s.money end,
    happy       = case when excluded.score > s.score then excluded.happy       else s.happy end,
    best_streak = case when excluded.score > s.score then excluded.best_streak else s.best_streak end,
    lost        = case when excluded.score > s.score then excluded.lost        else s.lost end,
    burnt       = case when excluded.score > s.score then excluded.burnt       else s.burnt end,
    updated_at  = now();

  -- the latest name is used on every row of this player
  update league_scores set name = v_name where player_key = v_key and name <> v_name;

  select score into v_best from league_scores where player_key = v_key and seed = p_seed;
  return v_best;
end $$;

-- Change the player's name on all their rows. Returns how many rows changed.
create or replace function public.rename_league_player(p_secret text, p_name text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_name text := public.league_clean_name(p_name);
  v_n integer;
begin
  update league_scores set name = v_name where player_key = md5(coalesce(p_secret, ''));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- The leaderboard: one seed (today) or all time (p_seed null: each player's best).
-- The top `p_limit` rows, plus the caller's own row if it is further down (is_me = true).
create or replace function public.league_top(p_seed integer, p_secret text, p_limit integer default 10)
returns table(rank bigint, name text, score integer, is_me boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (s.player_key) s.player_key, s.name, s.score
    from league_scores s
    where p_seed is null or s.seed = p_seed
    order by s.player_key, s.score desc, s.updated_at asc
  ), ranked as (
    select rank() over (order by b.score desc) as rank, b.name, b.score,
           b.player_key = md5(coalesce(p_secret, '')) as is_me
    from best b
  )
  select r.rank, r.name, r.score, r.is_me
  from ranked r
  where r.rank <= least(greatest(coalesce(p_limit, 10), 1), 50) or r.is_me
  order by r.rank, r.name;
$$;

revoke all on function public.league_clean_name(text) from public;
revoke all on function public.submit_league_score(text, text, integer, integer, integer, integer, integer, integer, integer) from public;
revoke all on function public.rename_league_player(text, text) from public;
revoke all on function public.league_top(integer, text, integer) from public;
grant execute on function public.submit_league_score(text, text, integer, integer, integer, integer, integer, integer, integer) to anon, authenticated;
grant execute on function public.rename_league_player(text, text) to anon, authenticated;
grant execute on function public.league_top(integer, text, integer) to anon, authenticated;

-- make the new functions visible to the game right away
notify pgrst, 'reload schema';
