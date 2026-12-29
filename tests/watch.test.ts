import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { comment } from '../src/core/coach';
import { fromDraft } from '../src/core/profile';
import { type Run, healthOn } from '../src/core/runner';
import type { Session } from '../src/core/sessions';
import { type Activity, due, records, runId, withWatch, yearOf } from '../src/core/watch';
import { NOW, draft } from './sample';

const act = (id: number, day: string, km: number): Activity => ({ id, at: `${day}T06:00:00Z`, day, km, seconds: 3000, hr: 140, rpe: null });
const run = (day: string, km: number, x: Partial<Run> = {}): Run => ({ id: 'h', at: `${day}T10:00:00Z`, day, km, seconds: null, effort: 3, pain: 0, area: null, note: '', ...x });

test('a watch run counts once, also when it was logged by hand or has been rated', () => {
  const day = '2027-01-12', rated = run(day, 10, { id: runId(7) });
  expect(runId(12345678901)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(withWatch([], [act(7, day, 10.04)], day)).toEqual([{ ...rated, at: `${day}T06:00:00Z`, km: 10, seconds: 3000, effort: null, pain: null }]);
  expect(withWatch([rated], [act(7, day, 10.04)], day)).toEqual([rated]);
  expect(withWatch([run(day, 10)], [act(7, day, 10.4)], day).length).toBe(1);
  expect(withWatch([run(day, 10)], [act(7, day, 10.4), act(8, day, 5)], day).map((r) => r.km)).toEqual([10, 5]);
  expect(withWatch([], [act(7, '2027-01-11', 10)], day)).toEqual([]);
});
test('a run that has not been rated never clears pain', () => {
  const hurt = { id: 'r', at: '2027-01-10T08:00:00Z', day: '2027-01-10', kind: 'pain' as const, pain: 5, area: 'Calf' as const };
  expect(healthOn(withWatch([], [act(1, '2027-01-11', 5)], '2027-01-01'), [hurt], '2027-01-11').state).toBe('pain');
  expect(comment({ type: 'easy', km: 10 } as Session, withWatch([], [act(1, '2027-01-11', 10)], '2027-01-01'))).toMatch(/Tell me how it felt/);
});
test('records take the fastest time, and the year adds up', () => {
  const p = fromDraft(draft({ raceDistance: '10 km', raceTime: '40:00', raceDate: '' }), NOW)!.profile;
  expect(records([{ name: '10 km', seconds: 2350.4, day: '2026-05-01' }], p)[0]).toMatchObject({ seconds: 2350.4, own: false });
  expect(records([{ name: '10 km', seconds: 2500, day: '2026-05-01' }, { name: '1 km', seconds: 200, day: '2026-05-01' }], p).map((r) => [r.name, r.seconds, r.own])).toEqual([['10 km', 2400, true], ['1 km', 200, false]]);
  const y = yearOf([run('2026-03-01', 10, { seconds: 3600 }), run('2026-03-02', 5), run('2025-03-02', 50)], '2027-01-02')!;
  expect([y.year, y.km, y.hours, y.runs, y.months[2]]).toEqual(['2026', 15, 1, 2, 15]);
  expect(yearOf([], '2027-01-02')).toBeNull();
});
test('asks Garmin again at a sensible pace', () => {
  const t = Date.parse('2027-01-12T10:00:00Z'), s = (state: 'ok' | 'none', min: number) => ({ at: null, tried: new Date(t - min * 6e4).toISOString(), state, whole: true });
  expect([due(null, t), due(s('ok', 5), t), due(s('ok', 20), t), due(s('none', 60), t)]).toEqual([true, false, true, false]);
});

// ---------- the server function, with Garmin and the database replaced ----------
const secrets: Record<string, string | undefined> = {};
let handle: (r: Request) => Promise<Response>, calls: { url: string; method: string; body: unknown }[], total: number, garmin: number, user: string;
const raw = (n: number) => ({ activityId: 1000 + n, startTimeGMT: '2026-12-28 23:30:00', startTimeLocal: '2026-12-29 00:30:00', activityType: { typeKey: n === 3 ? 'cycling' : 'running' }, distance: 10040.2, duration: 3000.4, averageHR: 141, fastestSplit_1000: n === 0 ? 60 : 200.12, hrTimeInZone_2: 2000, startLatitude: 55 });
beforeAll(async () => { vi.stubGlobal('Deno', { env: { get: (k: string) => secrets[k] }, serve: () => {} }); ({ handle } = await import('../supabase/functions/garmin-sync/index')); });
beforeEach(() => {
  Object.assign(secrets, { SUPABASE_URL: 'https://demo.supabase.co', GARMIN_KEY: `key-${Math.random()}`, GARMIN_USER: 'u1' }); calls = []; total = 5; garmin = 200; user = 'u1';
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const u = new URL(input); calls.push({ url: input, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (u.pathname === '/auth/v1/user') return user ? Response.json({ id: user }) : new Response('', { status: 401 });
    if (u.hostname === 'demo.supabase.co') return init.method === 'GET' ? Response.json(u.pathname.endsWith('/activity') ? [{ id: 1001 }] : []) : new Response(null, { status: 204 });
    if (garmin !== 200) return new Response('', { status: garmin });
    if (u.pathname.endsWith('/token')) return new Response('"abc"');
    if (u.pathname.includes('/activity/')) return Response.json({ summaryDTO: { directWorkoutRpe: 40 } });
    const start = Number(u.searchParams.get('start')); return Response.json(Array.from({ length: Math.min(100, Math.max(0, (u.searchParams.has('startDate') ? 5 : total) - start)) }, (_, i) => raw(start + i)));
  });
});
const sync = async () => { const r = await handle(new Request('https://demo.supabase.co/functions/v1/garmin-sync', { method: 'POST', headers: { authorization: 'Bearer t', apikey: 'k' } })); return [r.status, await r.json()]; };
const saved = (path: string, method = 'POST') => calls.filter((c) => c.url.includes(`/rest/v1/${path}`) && c.method === method);

test('saves runs only, without places, and reads effort from the watch', async () => {
  expect(await sync()).toEqual([200, { state: 'ok', whole: true, read: 5 }]);
  const rows = saved('activity')[0]!.body as Record<string, unknown>[];
  expect(rows.map((r) => r.id)).toEqual([1000, 1001, 1002, 1004]);
  expect(rows[1]).toMatchObject({ day: '2026-12-29', at: '2026-12-28T23:30:00.000Z', km: 10.04, seconds: 3000, hr: 141, best_1k: 200.1, zones: [0, 2000, 0, 0, 0] });
  expect(rows[0]!.best_1k).toBeNull(); expect(JSON.stringify(rows)).not.toMatch(/atitude/);
  expect(saved('activity', 'PATCH')[0]!.body).toEqual({ rpe: 4 });
});
test('reads a long history in parts', async () => { total = 1000; expect(await sync()).toEqual([200, { state: 'ok', whole: false, read: 300 }]); });
test('refuses visitors, and never reads Garmin for anyone but its owner', async () => {
  user = ''; expect((await sync())[0]).toBe(401);
  user = 'u2'; expect(await sync()).toEqual([200, { state: 'none' }]);
  user = 'u1'; secrets.GARMIN_KEY = undefined; expect(await sync()).toEqual([200, { state: 'missing' }]);
  expect(calls.some((c) => c.url.includes('garmin.com'))).toBe(false);
});
test('tells an expired key from a busy or broken Garmin, and deletes nothing', async () => {
  for (const [status, state] of [[401, 'expired'], [429, 'busy'], [500, 'failed']] as const) { garmin = status; expect(await sync()).toEqual([200, { state, whole: true }]); expect(saved('garmin_sync').at(-1)!.body).toEqual({ state }); }
  expect(saved('activity', 'DELETE')).toEqual([]);
});
