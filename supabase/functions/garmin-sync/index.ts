// Reads runs from Garmin and saves them for the signed-in runner. Paste the whole file into a Supabase
// Edge Function named garmin-sync. It only reads from Garmin, and works with the runner's own access to the database.
//
// Secrets (Edge Functions, Secrets):
//   GARMIN_KEY   the personal key from Garmin Connect. It belongs to one person and lasts up to a year
//   GARMIN_USER  the UID of that person in Authentication, Users. Nobody else gets these runs
declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): unknown };

type Json = Record<string, unknown>;
type State = 'ok' | 'expired' | 'busy' | 'failed';
const GARMIN = 'https://personal.connectapi.garmin.com';
const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token';
const SEARCH = '/activitylist-service/activities/search/activities';
const PAGE = 100, PAGES = 3; // the history is read a few pages per call, so no call runs out of time
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region, x-retry-count, traceparent, tracestate, baggage' };
const reply = (body: Json, status = 200) => Response.json(body, { status, headers: CORS });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const day = (shift = 0, from = Date.now()) => new Date(from + shift * 864e5).toISOString().slice(0, 10);

class Stop extends Error { state: State; constructor(state: State, why: string) { super(why); this.state = state; } }

// ---------- Garmin ----------
let token: { of: string; value: string; until: number } | null = null;
const ask = (path: string, authorization: string, accept: string, method = 'GET') =>
  fetch(GARMIN + path, { method, redirect: 'manual', headers: { Authorization: authorization, Accept: accept, 'User-Agent': 'personal-sync' }, signal: AbortSignal.timeout(40_000) })
    .catch(() => { throw new Stop('failed', 'no answer from Garmin'); });
async function bearer(key: string, fresh: boolean): Promise<string> {
  if (!fresh && token?.of === key && token.until > Date.now()) return token.value;
  token = null;
  const r = await ask(TOKEN, `ApiKey ${key}`, '*/*', 'POST');
  if (r.status !== 200) throw new Stop(r.status === 429 ? 'busy' : [400, 401, 403].includes(r.status) ? 'expired' : 'failed', `token ${r.status}`);
  const value = (await r.text()).trim().replace(/^"|"$/g, '');
  token = { of: key, value, until: Date.now() + 12 * 36e5 }; // Garmin's access lasts 24 hours
  return value;
}
async function garmin(key: string, path: string): Promise<unknown> {
  for (let fresh = false; ; fresh = true) {
    const r = await ask(path, `Bearer ${await bearer(key, fresh)}`, 'application/json');
    if (r.status === 200) return r.json().catch(() => { throw new Stop('failed', 'unreadable answer'); });
    if (r.status !== 401 || fresh) throw new Stop(r.status === 429 ? 'busy' : 'failed', `${path.split('?')[0]} ${r.status}`);
  }
}
async function page(key: string, q: Record<string, string>): Promise<Json[]> {
  const d = await garmin(key, `${SEARCH}?${new URLSearchParams(q)}`);
  const list = Array.isArray(d) ? d : d && typeof d === 'object' ? Object.values(d).find(Array.isArray) : null;
  if (!list) throw new Stop('failed', 'unexpected answer');
  return list as Json[];
}

/** A number inside its limits, or nothing. One odd value must not stop the other runs. */
const num = (v: unknown, low: number, high: number, digits = 0) => { const n = typeof v === 'number' ? +v.toFixed(digits) : NaN; return n >= low && n <= high ? n : null; };
/** What we keep of a Garmin activity, or null when it is not a run. */
export function toRow(a: Json): Json | null {
  const kind = String((a.activityType as Json | undefined)?.typeKey ?? ''), id = Number(a.activityId), at = new Date(`${String(a.startTimeGMT ?? '').slice(0, 19).replace(' ', 'T')}Z`), local = String(a.startTimeLocal ?? '').slice(0, 10);
  const km = num(Number(a.distance) / 1000, 0.2, 199, 2), seconds = num(a.duration, 60, 172800);
  if (!/run/i.test(kind) || !Number.isSafeInteger(id) || id <= 0 || id >= 1e12 || Number.isNaN(at.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(local) || !km || !seconds) return null;
  const zones = [1, 2, 3, 4, 5].map((z) => num(a[`hrTimeInZone_${z}`], 0, 172800) ?? 0);
  return {
    id, at: at.toISOString(), day: local, kind: kind.slice(0, 40), km, seconds,
    hr: num(a.averageHR, 30, 250), max_hr: num(a.maxHR, 30, 250), cadence: num(a.averageRunningCadenceInStepsPerMinute, 1, 400), power: num(a.avgPower, 1, 3000), climb: num(a.elevationGain, 0, 20000),
    flat_speed: num(a.avgGradeAdjustedSpeed, 0.1, 13, 3), load: num(a.activityTrainingLoad, 0, 9999, 1), vo2: num(a.vO2MaxValue, 10, 99, 1), zones: zones.some(Boolean) ? zones : null,
    // Faster than a world record is a fault in the GPS
    best_1k: num(a.fastestSplit_1000, 130, 3600, 1), best_mile: num(a.fastestSplit_1609, 220, 6000, 1), best_5k: num(a.fastestSplit_5000, 755, 18000, 1), best_10k: num(a.fastestSplit_10000, 1571, 36000, 1),
  };
}

// ---------- the call ----------
export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, auth = req.headers.get('authorization') ?? '';
  const apikey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey, Authorization: auth } });
  const user = who.ok ? String(((await who.json()) as Json).id ?? '') : '';
  if (!user) return reply({ error: 'not signed in' }, 401);
  const key = (Deno.env.get('GARMIN_KEY') ?? '').trim(), owner = (Deno.env.get('GARMIN_USER') ?? '').trim();
  if (!key || !owner) return reply({ state: 'missing' });
  if (user !== owner) return reply({ state: 'none' }); // the key is one person's, and so are the runs

  const db = async (path: string, method = 'GET', body?: unknown): Promise<unknown> => {
    const r = await fetch(`${url}/rest/v1/${path}`, { method, headers: { apikey, Authorization: auth, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error(`database ${path.split('?')[0]} ${r.status}`);
    return method === 'GET' ? r.json() : null;
  };
  const note = (x: Json) => db('garmin_sync?on_conflict=user_id', 'POST', x);
  const keep = async (list: Json[]) => { const rows = [...new Map(list.map(toRow).filter((x): x is Json => !!x).map((x) => [x.id, x])).values()]; if (rows.length) await db('activity?on_conflict=user_id,id', 'POST', rows); return rows; };
  try {
    const [was] = (await db('garmin_sync?select=at,whole,next')) as { at: string | null; whole: boolean; next: number }[];
    // 1. What is new, and what changed in the days before the last sync
    const from = was?.at ? day(-7, Date.parse(was.at)) : day(-14), ids: number[] = [];
    let start = 0, last = PAGE;
    for (let n = 0; n < 4 && last === PAGE; n++) {
      if (n) await wait(500);
      const list = await page(key, { start: String(start), limit: String(PAGE), startDate: from, endDate: day(1) });
      ids.push(...(await keep(list)).map((r) => r.id as number)); last = list.length; start += last;
    }
    // A run that was deleted on the watch disappears here too, but never because of an empty answer
    if (ids.length && last < PAGE) await db(`activity?day=gt.${from}&id=not.in.(${ids.join()})`, 'DELETE');
    // 2. How it felt, if it was entered on the watch. A bonus, so a failure here stops nothing
    try {
      const open = (await db(`activity?select=id&rpe=is.null&day=gte.${day(-2)}&order=at.desc&limit=4`)) as { id: number }[];
      for (const { id } of open) {
        const d = (await garmin(key, `/activity-service/activity/${id}`)) as { summaryDTO?: Json } | null, v = Number(d?.summaryDTO?.directWorkoutRpe);
        const rpe = num(v > 10 ? v / 10 : v, 1, 10); // Garmin counts in tens
        if (rpe) await db(`activity?id=eq.${id}`, 'PATCH', { rpe });
      }
    } catch (e) { console.warn('effort', e instanceof Error ? e.message : ''); }
    // 3. The history, from the newest run and back
    let whole = was?.whole ?? false, next = was?.next ?? 0;
    for (let n = 0; n < PAGES && !whole; n++) {
      await wait(500);
      const list = await page(key, { start: String(next), limit: String(PAGE) });
      await keep(list); next += list.length; whole = list.length < PAGE;
    }
    await note({ at: new Date().toISOString(), state: 'ok', whole, next });
    return reply({ state: 'ok', whole, read: next });
  } catch (e) {
    const state: State = e instanceof Stop ? e.state : 'failed';
    console.error(state, e instanceof Error ? e.message : ''); // never the key, the token or a run
    await note({ state }).catch(() => {});
    return reply({ state, whole: true });
  }
}
Deno.serve(handle);
