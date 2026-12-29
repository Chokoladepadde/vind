-- Vind, the plan: logged runs, reports of pain and illness, and the weeks as they were planned.
-- Run once in the Supabase SQL Editor, after 0001_foundation.sql.
-- The phone creates the ids, so a run that is sent twice after a lost connection is still one run.
begin;

create table public.run (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  at timestamptz not null,
  day date not null,
  km numeric(5,1) not null check (km > 0 and km < 200),
  seconds integer check (seconds between 60 and 172800),
  effort smallint not null check (effort between 1 and 10),
  pain smallint not null check (pain between 0 and 10),
  area text check (area in ('Achilles','Calf','Shin','Knee','Hamstring','Hip','Foot','Back','Other')),
  note text not null default '' check (length(note) <= 1000),
  primary key (user_id, id),
  check ((pain > 0) = (area is not null))
);
create index run_day on public.run (user_id, day);

create table public.report (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  at timestamptz not null,
  day date not null,
  kind text not null check (kind in ('pain','cleared','sick','well')),
  pain smallint check (pain between 0 and 10),
  area text check (area in ('Achilles','Calf','Shin','Knee','Hamstring','Hip','Foot','Back','Other')),
  primary key (user_id, id),
  check ((kind = 'pain') = (pain is not null)),
  check ((coalesce(pain, 0) > 0) = (area is not null))
);

create table public.plan_week (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  monday date not null check (extract(isodow from monday) = 1),
  phase text not null,
  light boolean not null,
  sessions jsonb not null check (jsonb_typeof(sessions) = 'array' and jsonb_array_length(sessions) = 7 and pg_column_size(sessions) < 60000),
  runs0 smallint not null check (runs0 between 0 and 7),
  eased text,
  closed boolean not null default false,
  approved boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, monday)
);

alter table public.run enable row level security;
alter table public.report enable row level security;
alter table public.plan_week enable row level security;
create policy "own runs" on public.run for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own reports" on public.report for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own weeks" on public.plan_week for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.run, public.report, public.plan_week from anon, authenticated;
grant select, insert, update, delete on public.run to authenticated;
grant select, insert, update on public.report, public.plan_week to authenticated;

commit;
