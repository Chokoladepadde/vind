-- Vind, foundation: profile and goal. Run once in the Supabase SQL Editor.
-- Every row belongs to one user, and row-level security lets nobody else read or change it.
begin;

create table public.profile (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  level text not null check (level in ('Beginner','Intermediate','Advanced','Competitive')),
  extra_mileage boolean not null default false,
  long_runs boolean not null default false,
  race_distance text check (race_distance in ('5 km','10 km','Half marathon','Marathon')),
  race_seconds integer check (race_seconds between 600 and 36000),
  race_date date,
  nonstop text check (nonstop in ('Under 10 min','10-30 min','30-60 min','Over an hour')),
  weekly_km numeric(5,1) not null check (weekly_km between 0 and 300),
  tracking text not null check (tracking in ('Garmin watch','I log runs myself')),
  injury_frequency text not null check (injury_frequency in ('Rarely or never','Sometimes','Often')),
  injury_areas text[] not null default '{}' check (injury_areas <@ array['Achilles','Calf','Shin','Knee','Hamstring','Hip','Foot','Back']),
  run_days smallint not null check (run_days between 2 and 7),
  available_days text[] not null check (available_days <@ array['Mon','Tue','Wed','Thu','Fri','Sat','Sun']),
  long_run_day text not null,
  strength_days smallint not null default 0 check (strength_days between 0 and 3),
  plan_start date not null,
  volume text not null check (volume in ('Steady','Gradual','Progressive')),
  difficulty text not null check (difficulty in ('Comfortable','Balanced','Challenging')),
  interests text[] not null default '{}',
  updated_at timestamptz not null default now(),
  check (cardinality(available_days) >= run_days),
  check (long_run_day = any (available_days)),
  -- Either a race time, or how long the runner can keep going. Never both, never neither
  check ((race_distance is null) = (race_seconds is null) and (race_distance is null) = (nonstop is not null) and (race_date is null or race_distance is not null))
);

create table public.goal (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mode text not null check (mode in ('A target time','Just finish a race','Get fitter')),
  race text check (length(trim(race)) between 1 and 80),
  race_date date,
  km numeric(6,3) check (km between 3 and 100),
  target_seconds integer check (target_seconds between 450 and 72000),
  course text check (course in ('Flat','Rolling','Hilly')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(race, race_date, km, course) = case mode when 'Get fitter' then 0 else 4 end),
  check ((mode = 'A target time') = (target_seconds is not null))
);
create unique index goal_one_active on public.goal (user_id) where active;
create index goal_user on public.goal (user_id);

alter table public.profile enable row level security;
alter table public.goal enable row level security;
create policy "own profile" on public.profile for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own goals" on public.goal for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.profile, public.goal from anon, authenticated;
grant select, insert, update on public.profile, public.goal to authenticated;

-- Saves profile and goal together: both succeed or neither does.
-- A new race or date starts a new goal and keeps the old one as history.
create function public.save_setup(p jsonb, g jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;

  insert into public.profile as t (user_id, level, extra_mileage, long_runs, race_distance, race_seconds, race_date,
    nonstop, weekly_km, tracking, injury_frequency, injury_areas, run_days, available_days, long_run_day, strength_days, plan_start, volume, difficulty, interests)
  values (me, p->>'level', (p->>'extra_mileage')::boolean, (p->>'long_runs')::boolean, p->>'race_distance', (p->>'race_seconds')::integer,
    (p->>'race_date')::date, p->>'nonstop', (p->>'weekly_km')::numeric, p->>'tracking', p->>'injury_frequency',
    array(select jsonb_array_elements_text(p->'injury_areas')), (p->>'run_days')::smallint,
    array(select jsonb_array_elements_text(p->'available_days')), p->>'long_run_day', (p->>'strength_days')::smallint,
    (p->>'plan_start')::date, p->>'volume', p->>'difficulty', array(select jsonb_array_elements_text(p->'interests')))
  on conflict (user_id) do update set
    level = excluded.level, extra_mileage = excluded.extra_mileage, long_runs = excluded.long_runs, race_distance = excluded.race_distance,
    race_seconds = excluded.race_seconds, race_date = excluded.race_date, nonstop = excluded.nonstop,
    weekly_km = excluded.weekly_km, tracking = excluded.tracking, injury_frequency = excluded.injury_frequency,
    injury_areas = excluded.injury_areas, run_days = excluded.run_days, available_days = excluded.available_days,
    long_run_day = excluded.long_run_day, strength_days = excluded.strength_days, plan_start = excluded.plan_start,
    volume = excluded.volume, difficulty = excluded.difficulty, interests = excluded.interests, updated_at = now();

  update public.goal set active = false, updated_at = now()
    where user_id = me and active and (race is distinct from g->>'race' or race_date is distinct from (g->>'race_date')::date);
  update public.goal set mode = g->>'mode', km = (g->>'km')::numeric, target_seconds = (g->>'target_seconds')::integer,
    course = g->>'course', updated_at = now() where user_id = me and active;
  if not found then
    insert into public.goal (user_id, mode, race, race_date, km, target_seconds, course)
    values (me, g->>'mode', g->>'race', (g->>'race_date')::date, (g->>'km')::numeric, (g->>'target_seconds')::integer, g->>'course');
  end if;
end $$;
revoke all on function public.save_setup(jsonb, jsonb) from public, anon;
grant execute on function public.save_setup(jsonb, jsonb) to authenticated;

commit;
