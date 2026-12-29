import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeAll, expect, test } from 'vitest';

// Runs the built service worker with a stand-in for the browser's cache and network.
const OUT = 'node_modules/.cache/offline-test', BASE = 'https://example.github.io/vind/';
beforeAll(() => { execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', OUT, '--emptyOutDir', '--logLevel', 'error']); }, 60000);

test('opens without a connection, removes old versions and leaves the server alone', async () => {
  const boxes = new Map<string, Map<string, string>>([['vind-old', new Map([['x', 'old']])], ['other-app', new Map()]]), on: Record<string, (e: unknown) => void> = {};
  const full = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, BASE).href;
  let up = true;
  const fetch = async (r: string | { url: string }) => {
    if (!up) throw new TypeError('offline');
    const f = OUT + '/' + (full(r).slice(BASE.length) || 'index.html');
    if (!existsSync(f)) throw new Error('missing ' + f);
    return new Response(readFileSync(f));
  };
  const box = (n: string) => boxes.get(n) ?? boxes.set(n, new Map()).get(n)!;
  const caches = {
    open: async (n: string) => ({ addAll: async (l: string[]) => { for (const f of l) box(n).set(full(f), await (await fetch(f)).text()); }, put: async (k: string, r: Response) => void box(n).set(full(k), await r.text()) }),
    keys: async () => [...boxes.keys()], delete: async (n: string) => boxes.delete(n),
    match: async (r: string | { url: string }) => { for (const b of boxes.values()) if (b.has(full(r))) return new Response(b.get(full(r))); return undefined; },
  };
  runInNewContext(readFileSync(OUT + '/sw.js', 'utf8'), { caches, fetch, URL, Promise, location: new URL(BASE), skipWaiting: async () => {}, clients: { claim: async () => {} }, addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; } });
  const life = async (n: string) => { let p: unknown; on[n]!({ waitUntil: (x: unknown) => { p = x; } }); await p; };
  const get = async (url: string, mode = 'cors', method = 'GET') => { let r: Promise<Response> | undefined; const later: unknown[] = []; on.fetch!({ request: { url: full(url), mode, method }, respondWith: (x: Promise<Response>) => { r = x; }, waitUntil: (x: unknown) => later.push(x) }); const res = await r; await Promise.all(later); return res; };

  await life('install'); await life('activate');
  expect([...boxes.keys()].filter((k) => k === 'vind-old' || k === 'other-app')).toEqual(['other-app']);
  expect(await (await get('./', 'navigate'))!.text()).toContain('<div id="app">');
  up = false;
  const page = await (await get('./', 'navigate'))!.text();
  const files = [...page.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]!);
  expect(files.length).toBeGreaterThanOrEqual(2);
  for (const f of files) expect((await get(f))!.ok).toBe(true);
  expect(await get('https://demo.supabase.co/rest/v1/profile')).toBeUndefined(); // personal data is never cached here
});
