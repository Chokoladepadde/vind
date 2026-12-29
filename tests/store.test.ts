import { beforeEach, expect, test, vi } from 'vitest';
import { fromDraft } from '../src/core/profile';
import { toRows } from '../src/data/rows';
import type { Run } from '../src/core/runner';
import { today } from '../src/core/time';
import { NOW, draft } from './sample';

// A stand-in for the server: the real client runs, only the network is replaced.
const setup = fromDraft(draft(), NOW)!, rows = toRows(setup);
const none = { runs: [], reports: [], weeks: [] };
const run = (id: string, x: Partial<Run> = {}): Run => ({ id, at: `${today()}T10:00:00.000Z`, day: today(), km: 8, seconds: null, effort: 3, pain: 0, area: null, note: '', ...x });
let server: Map<string, unknown>, who = 'u1';
let saved: Map<string, string>, net: { up: boolean; empty: boolean; calls: string[]; refuse?: string }, nav: { onLine: boolean };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' } });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (life: number) => { const exp = Math.floor(Date.now() / 1000) + life; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp })}.${b64({ s: 1 })}`, refresh_token: 'r', token_type: 'bearer', expires_in: life, expires_at: exp, user: { id: who, aud: 'authenticated', email: 'runner@example.com', app_metadata: {}, user_metadata: {}, created_at: '' } }; };
let life = 3600;
beforeEach(() => {
  saved = new Map(); server = new Map(); who = 'u1'; net = { up: true, empty: false, calls: [] }; nav = { onLine: true }; life = 3600;
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('VITE_SUPABASE_KEY', 'public-key');
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input); net.calls.push(url);
    if (!net.up) throw new TypeError('fetch failed');
    if (url.includes('/auth/v1/token')) return String(init?.body).includes('wrong') ? json({ code: 'invalid_credentials', msg: 'x' }, 400) : json(token(life));
    if (url.includes('/rest/v1/rpc/save_setup')) { expect(JSON.parse(String(init!.body))).toEqual(rows); return new Response(null, { status: 204 }); }
    if (url.includes('/rest/v1/profile')) return json(net.empty ? [] : [rows.p]);
    if (url.includes('/rest/v1/goal')) return json(net.empty ? [] : [rows.g]);
    if (url.includes('/rest/v1/run')) {
      if (init?.method === 'POST') { const r = JSON.parse(String(init.body)); if (r.id === net.refuse) return json({ code: '23514', message: 'check' }, 400); server.set(r.id, r); return new Response(null, { status: 201 }); }
      if (init?.method === 'DELETE') { server.delete(/id=eq\.([^&]+)/.exec(url)![1]!); return new Response(null, { status: 204 }); }
      return json([...server.values()]);
    }
    if (url.includes('/rest/v1/report') || url.includes('/rest/v1/plan_week')) return json([]);
    return json({});
  });
});
const open = async () => (await import('../src/data/store')).openStore()!;

test('signs in, loads, saves and signs out without leaving data on the phone', async () => {
  const s = await open();
  expect(await s.signedIn()).toBe(false);
  await s.signIn('runner@example.com', 'right');
  expect(await s.signedIn()).toBe(true);
  expect(await s.load()).toEqual({ setup, data: none, offline: false });
  await s.save(setup);
  await s.signOut();
  expect(await s.signedIn()).toBe(false);
  expect([...saved.keys()]).toEqual([]);
});
test('a new user has no profile', async () => {
  const s = await open(); await s.signIn('runner@example.com', 'right'); net.empty = true;
  expect(await s.load()).toEqual({ setup: null, data: none, offline: false });
});
test('a wrong password gets a clear message', async () => {
  await expect((await open()).signIn('runner@example.com', 'wrong')).rejects.toThrow('The email or password is not right.');
});
test('offline: opens the last copy, also after the login has expired', async () => {
  life = 1;
  const s = await open(); await s.signIn('runner@example.com', 'right'); await s.load();
  await new Promise((r) => setTimeout(r, 1100));
  net.up = false; nav.onLine = false;
  const again = await (vi.resetModules(), open());
  expect(await again.signedIn()).toBe(true);
  expect(await again.load()).toEqual({ setup, data: none, offline: true });
  await expect(again.save(setup)).rejects.toThrow('You are offline');
});
test('phone says online but the server is silent: the copy still opens', async () => {
  const s = await open(); await s.signIn('runner@example.com', 'right'); await s.load(); net.up = false;
  expect(await s.load()).toEqual({ setup, data: none, offline: true });
}, 15000);

test('a run logged offline is kept, shown and sent later, once', async () => {
  const s = await open(); await s.signIn('runner@example.com', 'right'); await s.load();
  net.up = false; nav.onLine = false;
  s.put([{ t: 'run', row: run('a') }]); s.put([{ t: 'run', row: run('a', { km: 9 }) }, { t: 'run', row: run('b') }]); s.put([{ t: 'gone', id: 'b' }]);
  expect(await s.send()).toBe(2);
  const again = await (vi.resetModules(), open());
  expect((await again.load()).data.runs.map((r) => [r.id, r.km])).toEqual([['a', 9]]);
  net.up = true; nav.onLine = true;
  const back = await again.load();
  expect([back.offline, back.data.runs.length, again.waiting()]).toEqual([false, 1, 0]);
  expect([...server.values()]).toEqual([run('a', { km: 9 })]);
});
test('one refused run does not hold back the others, and is not lost', async () => {
  const s = await open(); await s.signIn('runner@example.com', 'right'); await s.load(); net.refuse = 'x';
  s.put([{ t: 'run', row: run('x') }, { t: 'run', row: run('y') }]);
  expect(await s.send()).toBe(1);
  expect([...server.keys()]).toEqual(['y']); expect((await s.load()).data.runs.length).toBe(2);
});
test('unsent runs never reach another person on the same phone', async () => {
  const s = await open(); await s.signIn('runner@example.com', 'right'); await s.load();
  net.up = false; s.put([{ t: 'run', row: run('a') }]); await s.send(); net.up = true; who = 'u2';
  await s.signIn('other@example.com', 'right');
  expect(s.waiting()).toBe(0); await s.load(); expect(server.size).toBe(0);
});
