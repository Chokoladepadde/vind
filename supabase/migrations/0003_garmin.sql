-- Vind, Garmin and the runner's card: name, picture, runs from the watch and the state of the sync.
-- Run once in the Supabase SQL Editor, after 0002_plan.sql.
begin;

-- The picture is a small square without the original's hidden data. It lives in the row, so only
-- its owner can read it, and it is deleted together with the account.
create table public.person (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (length(name) <= 40),
  picture text not null default '' check (length(picture) <= 400000 and (picture = '' or picture like 'data:image/jpeg;base64,%')),
  updated_at timestamptz not null default now()
);

-- One row per run on the watch. Never a position or a route. How the run felt is saved in public.run.
create table public.activity (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id bigint not null check (id > 0 and id < 1000000000000),
  at timestamptz not null,
  day date not null,
  kind text not null check (length(kind) <= 40),
  km numeric(6,2) not null check (km > 0),
  seconds integer not null check (seconds > 0),
  hr smallint, max_hr smallint, cadence smallint, power smallint, climb integer,
  flat_speed numeric(5,3), load numeric(6,1), vo2 numeric(4,1), zones integer[],
  best_1k numeric(7,1), best_mile numeric(7,1), best_5k numeric(7,1), best_10k numeric(7,1),
  rpe smallint check (rpe between 1 and 10),
  primary key (user_id, id)
);
create index activity_day on public.activity (user_id, day);

create table public.garmin_sync (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  at timestamptz,                         -- the last time it worked
  state text not null default 'ok' check (state in ('ok','expired','busy','failed')),
  whole boolean not null default false,   -- the whole history has been read
  next integer not null default 0         -- how far back it has come
);

alter table public.person enable row level security;
alter table public.activity enable row level security;
alter table public.garmin_sync enable row level security;
create policy "own person" on public.person for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own activities" on public.activity for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own sync" on public.garmin_sync for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.person, public.activity, public.garmin_sync from anon, authenticated;
grant select, insert, update on public.person, public.garmin_sync to authenticated;
grant select, insert, update, delete on public.activity to authenticated;

-- The runner's fastest times. Half and full marathon are the fastest run of about that length.
create function public.bests() returns table (name text, seconds numeric, day date)
language sql stable security invoker set search_path = '' as $$
  (select '1 km', a.best_1k, a.day from public.activity a where a.user_id = (select auth.uid()) and a.best_1k is not null order by a.best_1k, a.day limit 1)
  union all (select '1 mile', a.best_mile, a.day from public.activity a where a.user_id = (select auth.uid()) and a.best_mile is not null order by a.best_mile, a.day limit 1)
  union all (select '5 km', a.best_5k, a.day from public.activity a where a.user_id = (select auth.uid()) and a.best_5k is not null order by a.best_5k, a.day limit 1)
  union all (select '10 km', a.best_10k, a.day from public.activity a where a.user_id = (select auth.uid()) and a.best_10k is not null order by a.best_10k, a.day limit 1)
  union all (select 'Half marathon', a.seconds::numeric, a.day from public.activity a where a.user_id = (select auth.uid()) and a.km between 21.05 and 21.6 order by a.seconds, a.day limit 1)
  union all (select 'Marathon', a.seconds::numeric, a.day from public.activity a where a.user_id = (select auth.uid()) and a.km between 42.1 and 43.2 order by a.seconds, a.day limit 1)
$$;
revoke all on function public.bests() from public, anon;
grant execute on function public.bests() to authenticated;

commit;
