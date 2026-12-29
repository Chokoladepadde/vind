import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { type TimeGoal } from '../src/core/forecast';
import { type Setup, fromDraft } from '../src/core/profile';
import { buildPlan, toSave } from '../src/core/plan';
import { type GoalRow, type ProfileRow, fromRows, toRows } from '../src/data/rows';
import { NOW, draft } from './sample';

// Runs the real migration in a real Postgres, with the parts Supabase provides stubbed.
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';
const setup = fromDraft(draft(), NOW)! as Setup & { goal: TimeGoal };
let db: PGlite;
async function as<T>(role: 'authenticated' | 'anon', id: string, sql: string, args: unknown[] = []) {
  return db.transaction(async (t) => {
    await t.query(`select set_config('test.uid', $1, true)`, [id]);
    await t.exec(`set local role ${role}`);
    return (await t.query<T>(sql, args)).rows;
  });
}
const save = (id: string, s: Setup = setup) => { const { p, g } = toRows(s); return as('authenticated', id, 'select public.save_setup($1::jsonb, $2::jsonb)', [p, g]); };
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${A}'), ('${B}'), ('${C}');`);
  for (const f of ['0001_foundation', '0002_plan', '0003_garmin']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'));
}, 60_000);

describe('database', () => {
  it('saves and returns exactly what was entered', async () => {
    await save(A);
    const [p] = await as<ProfileRow>('authenticated', A, 'select *, plan_start::text, race_date::text from public.profile');
    const [g] = await as<GoalRow>('authenticated', A, 'select *, race_date::text from public.goal where active');
    expect(fromRows(p!, g!)).toEqual(setup);
  });
  it('hides one user from another, and everything from visitors', async () => {
    expect(await as('authenticated', B, 'select * from public.profile')).toEqual([]);
    expect(await as('authenticated', B, 'select * from public.goal')).toEqual([]);
    expect(await as('authenticated', B, 'update public.profile set weekly_km = 1 returning *')).toEqual([]);
    await expect(as('authenticated', B, `insert into public.goal (user_id, mode, race, race_date, km, target_seconds, course) values ('${A}','A target time','x','2027-05-01',10,2400,'Flat')`)).rejects.toThrow(/row-level security/);
    for (const q of ['select * from public.profile', 'select * from public.goal', `select public.save_setup('{}','{}')`]) await expect(as('anon', '', q)).rejects.toThrow(/permission denied/);
  });
  it('updates the same race, and keeps the old goal when the race changes', async () => {
    await save(A, { ...setup, goal: { ...setup.goal, seconds: 11900 } });
    expect(await as('authenticated', A, 'select target_seconds from public.goal')).toEqual([{ target_seconds: 11900 }]);
    await save(A, { ...setup, goal: { ...setup.goal, race: 'Autumn Marathon', date: '2027-10-10' } });
    expect(await as('authenticated', A, 'select race, active from public.goal order by id')).toEqual([{ race: 'Spring Marathon', active: false }, { race: 'Autumn Marathon', active: true }]);
  });
  it('saves a runner without a race or a known time, and refuses mixed answers', async () => {
    const s = fromDraft(draft({ mode: 'Get fitter', raceDistance: 'Not sure', nonstop: '10-30 min', weeklyKm: '0', level: 'Advanced', longRuns: true }), NOW)!;
    await save(C, s);
    const [p] = await as<ProfileRow>('authenticated', C, 'select *, plan_start::text from public.profile');
    const [g] = await as<GoalRow>('authenticated', C, 'select * from public.goal where active');
    expect(fromRows(p!, g!)).toEqual(s);
    await expect(as('authenticated', C, `update public.profile set race_distance = '5 km'`)).rejects.toThrow(/check/);
    await expect(as('authenticated', C, `update public.goal set race = 'x'`)).rejects.toThrow(/check/);
    await save(C); expect(await as('authenticated', C, 'select mode, active from public.goal order by id')).toEqual([{ mode: 'Get fitter', active: false }, { mode: 'A target time', active: true }]);
  });
  it('saves nothing when any part is invalid', async () => {
    await expect(save(B, { ...setup, goal: { ...setup.goal, km: 500 } })).rejects.toThrow();
    expect(await as('authenticated', B, 'select * from public.profile')).toEqual([]);
    await expect(save(B, { ...setup, profile: { ...setup.profile, longRunDay: 'Sun', availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] } })).rejects.toThrow(/check/);
  });
  it('keeps runs, reports and weeks private, and checks them', async () => {
    const id = '10000000-0000-4000-8000-000000000001', put = `insert into public.run (id, at, day, km, effort, pain, area) values ('${id}', now(), '2027-01-12', 8, 3, $1, $2) on conflict (user_id, id) do update set pain = excluded.pain, area = excluded.area`;
    await as('authenticated', A, put, [0, null]); await as('authenticated', A, put, [3, 'Calf']);
    expect(await as('authenticated', A, 'select pain, area from public.run')).toEqual([{ pain: 3, area: 'Calf' }]);
    await expect(as('authenticated', A, put, [3, null])).rejects.toThrow(/check/);
    await as('authenticated', A, `insert into public.report (id, at, day, kind) values ('${id}', now(), '2027-01-12', 'sick')`);
    await expect(as('authenticated', A, `insert into public.report (id, at, day, kind, pain) values ('${id.replace(/1$/, '2')}', now(), '2027-01-12', 'pain', 5)`)).rejects.toThrow(/check/);
    for (const w of buildPlan({ setup, weeks: [], runs: [], reports: [], today: NOW }).weeks) { const s = toSave(w); await as('authenticated', A, 'insert into public.plan_week (monday, phase, light, sessions, runs0, eased) values ($1, $2, $3, $4::jsonb, $5, $6)', [s.monday, s.phase, s.light, JSON.stringify(s.sessions), s.runs0, s.eased]); }
    for (const t of ['run', 'report', 'plan_week']) {
      expect(await as('authenticated', B, `select * from public.${t}`)).toEqual([]);
      await expect(as('anon', '', `select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(as('authenticated', B, `update public.${t} set user_id = '${A}'`)).resolves.toEqual([]);
    }
    expect(await as('authenticated', B, `delete from public.run returning id`)).toEqual([]);
    await expect(as('authenticated', B, `insert into public.run (user_id, id, at, day, km, effort, pain) values ('${A}', '${id}', now(), '2027-01-12', 8, 3, 0)`)).rejects.toThrow(/row-level security/);
  });
  it('keeps the picture and the watch runs private, and finds only your own records', async () => {
    const add = (who: string, id: number, day: string, km: number, seconds: number, best: number | null) => as('authenticated', who, `insert into public.activity (id, at, day, kind, km, seconds, best_1k) values ($1, now(), $2, 'running', $3, $4, $5)`, [id, day, km, seconds, best]);
    await add(A, 1, '2026-05-01', 21.2, 6000, 240.5); await add(A, 2, '2026-06-01', 8, 2700, 230); await add(B, 1, '2026-06-02', 8, 1900, 180);
    expect((await as<{ name: string; seconds: string; day: string }>('authenticated', A, 'select name, seconds, day::text from public.bests()')).map((b) => [b.name, Number(b.seconds), b.day])).toEqual([['1 km', 230, '2026-06-01'], ['Half marathon', 6000, '2026-05-01']]);
    await as('authenticated', A, `insert into public.person (name, picture) values ('Ann', 'data:image/jpeg;base64,AAAA')`); await as('authenticated', A, `insert into public.garmin_sync (state) values ('ok')`);
    await expect(as('authenticated', A, `update public.person set picture = 'https://example.com/x.jpg'`)).rejects.toThrow(/check/);
    for (const t of ['person', 'garmin_sync']) expect(await as('authenticated', B, `select * from public.${t}`)).toEqual([]);
    expect(await as('authenticated', B, 'select id from public.activity where day < \'2026-06-02\'')).toEqual([]);
    for (const q of ['select * from public.person', 'select * from public.activity', 'select * from public.garmin_sync', 'select * from public.bests()']) await expect(as('anon', '', q)).rejects.toThrow(/permission denied/);
    await expect(as('authenticated', B, `insert into public.activity (user_id, id, at, day, kind, km, seconds) values ('${A}', 9, now(), '2026-06-02', 'running', 8, 1900)`)).rejects.toThrow(/row-level security/);
  });
});
