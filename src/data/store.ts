import { createClient, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import type { WeekPlan } from '../core/plan';
import type { Setup } from '../core/profile';
import type { Report, Run } from '../core/runner';
import { addDays, today } from '../core/time';
import type { Activity, Best, Sync } from '../core/watch';
import { type GoalRow, type ProfileRow, fromRows, toRows } from './rows';

export interface Data { runs: Run[]; reports: Report[]; weeks: WeekPlan[] }
/** One change to the plan. It is kept on the phone until the server has it. */
export type Op = { t: 'run'; row: Run } | { t: 'gone'; id: string } | { t: 'report'; row: Report } | { t: 'week'; row: WeekPlan };
/** Name and picture, and what came from the watch. The plan works without any of it. */
export interface Extra { name: string; picture: string; acts: Activity[]; bests: Best[]; sync: Sync | null }
export type Loaded ={ setup: Setup | null; data: Data; offline: boolean };
export interface Store {
  signedIn(): Promise<boolean>;
  onSignedOut(run: () => void): void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  load(): Promise<Loaded>;
  save(setup: Setup): Promise<void>;
  /** Kept on the phone at once, then sent. Never fails: what cannot be sent waits. */
  put(ops: Op[]): Data;
  /** Sends what waits. Returns how many changes are still waiting. */
  send(): Promise<number>;
  waiting(): number;
  /** The last copy on the phone */
  extra(): Extra;
  /** Fetches it again. Never fails: what cannot be read stays as it was. */
  extras(): Promise<Extra>;
  person(x: Partial<Pick<Extra, 'name' | 'picture'>>): Promise<Extra>;
  /** Reads new runs from Garmin. The first time it reads the whole history, and tells how far it is. */
  garmin(progress: (read: number) => void): Promise<Extra>;
}
export class UserError extends Error {}
const COPY = 'vind.setup', DATA = 'vind.data', OUT = 'vind.out', USER = 'vind.user', EXTRA = 'vind.extra', DRAFTS = ['vind.draft', 'vind.log'];
const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is full or blocked */ } };
const empty = (): Data => ({ runs: [], reports: [], weeks: [] });
const copy = { get: () => read<Setup>(COPY), set: (s: Setup | null) => write(COPY, s) };
const data = { get: () => ({ ...empty(), ...read<Data>(DATA) }), set: (d: Data) => write(DATA, d) };
const extra = { get: (): Extra => ({ name: '', picture: '', acts: [], bests: [], sync: null, ...read<Extra>(EXTRA) }), set: (x: Partial<Extra>): Extra => { const n = { ...extra.get(), ...x }; write(EXTRA, n); return n; } };
export const clearDevice = () => { for (const k of [COPY, DATA, OUT, USER, EXTRA, ...DRAFTS]) localStorage.removeItem(k); };

const without = <T extends { id: string }>(a: T[], id: string) => a.filter((x) => x.id !== id);
export function apply(d: Data, ops: Op[]): Data {
  let { runs, reports, weeks } = d;
  for (const o of ops) {
    if (o.t === 'run') runs = [...without(runs, o.row.id), o.row];
    else if (o.t === 'gone') runs = without(runs, o.id);
    else if (o.t === 'report') reports = [...without(reports, o.row.id), o.row];
    else weeks = [...weeks.filter((w) => w.monday !== o.row.monday), o.row];
  }
  return { runs, reports, weeks };
}
const keyOf = (o: Op) => (o.t === 'gone' ? `run ${o.id}` : o.t === 'week' ? `week ${o.row.monday}` : `${o.t} ${o.row.id}`);
type Queued = { n: string; op: Op };
const queue = {
  get: () => read<Queued[]>(OUT) ?? [],
  add(ops: Op[]) { let q = queue.get(); for (const op of ops) q = [...q.filter((x) => keyOf(x.op) !== keyOf(op)), { n: crypto.randomUUID(), op }]; write(OUT, q); },
  done(sent: string[]) { const q = queue.get().filter((x) => !sent.includes(x.n)); write(OUT, q.length ? q : null); },
};

/** With a saved profile on the phone, a slow or missing connection may not hold the app back. */
const WAIT = 6000;
const soon = <T>(work: PromiseLike<T>): Promise<T | null> => {
  if (!copy.get()) return Promise.resolve(work);
  if (!navigator.onLine) return Promise.resolve(null);
  return Promise.race([work, new Promise<null>((r) => setTimeout(r, WAIT, null))]);
};
const NOT_SAVED = () => new UserError(navigator.onLine ? 'Your changes were not saved. Try again.' : 'You are offline. Your answers are kept on this phone. Save again when you are online.');
function online(db: SupabaseClient): Store {
  let busy: Promise<number> | null = null, leaving = false;
  const sendAll = async (): Promise<number> => {
    for (const { n, op } of queue.get()) {
      const { error, status } = op.t === 'gone' ? await db.from('run').delete().eq('id', op.id) : await db.from(op.t === 'week' ? 'plan_week' : op.t).upsert(op.row as never);
      if (!error) queue.done([n]);
      else if (!status || status === 401 || status >= 500) break; // no contact or no login: the rest would fail too
    }
    return queue.get().length;
  };
  return {
    async signedIn() {
      const r = await soon(db.auth.getSession());
      // An expired login cannot be renewed without a connection. That is not the same as being signed out.
      if (!r || (r.error && isAuthRetryableFetchError(r.error))) return !!copy.get();
      return !!r.data.session;
    },
    // Signed out by the server: runs that were not sent stay on the phone until the same person signs in again
    onSignedOut: (run) => { db.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT' && !leaving) { copy.set(null); write(DATA, null); setTimeout(run); } }); },
    async signIn(email, password) {
      const { data: d, error } = await db.auth.signInWithPassword({ email, password });
      if (!error) { if (read<string>(USER) !== d.user.id) clearDevice(); write(USER, d.user.id); return; }
      if (isAuthRetryableFetchError(error)) throw new UserError('No connection to the server. Try again when you are online.');
      if (error.status === 429) throw new UserError('Too many attempts. Wait a few minutes and try again.');
      throw new UserError(error.code === 'invalid_credentials' ? 'The email or password is not right.' : 'Sign-in did not work. Try again.');
    },
    async signOut() { leaving = true; clearDevice(); try { await db.auth.signOut({ scope: 'local' }); } finally { clearDevice(); leaving = false; } },
    async load() {
      const kept = () => ({ setup: copy.get(), data: data.get(), offline: true });
      const since = addDays(today(), -400);
      const r = await soon(this.send().then(() => Promise.all([
        db.from('profile').select('*').maybeSingle<ProfileRow>(),
        db.from('goal').select('mode,race,race_date,km,target_seconds,course').eq('active', true).maybeSingle<GoalRow>(),
        db.from('run').select('id,at,day,km,seconds,effort,pain,area,note').gte('day', since).order('day', { ascending: false }).limit(1000).returns<Run[]>(),
        db.from('report').select('id,at,day,kind,pain,area').gte('day', since).order('day', { ascending: false }).limit(1000).returns<Report[]>(),
        db.from('plan_week').select('monday,phase,light,sessions,runs0,eased,closed,approved').order('monday', { ascending: false }).limit(500).returns<WeekPlan[]>(),
      ])));
      if (!r || r.some((x) => x.error)) {
        if (copy.get()) return kept();
        throw new UserError('Your plan could not be loaded. Check the connection and try again.');
      }
      const [p, g, runs, reports, weeks] = r, setup = p.data && g.data ? fromRows(p.data, g.data) : null;
      const all = apply({ runs: (runs.data ?? []).map((x) => ({ ...x, km: Number(x.km) })), reports: reports.data ?? [], weeks: weeks.data ?? [] }, queue.get().map((q) => q.op));
      copy.set(setup); data.set(all);
      return { setup, data: all, offline: false };
    },
    async save(setup) { const { error } = await db.rpc('save_setup', toRows(setup)); if (error) throw NOT_SAVED(); copy.set(setup); },
    put(ops) { queue.add(ops); const d = apply(data.get(), ops); data.set(d); return d; },
    send() {
      if (!queue.get().length || !navigator.onLine) return Promise.resolve(queue.get().length);
      busy ??= sendAll().catch(() => queue.get().length).finally(() => { busy = null; });
      return busy;
    },
    waiting: () => queue.get().length,
    extra: extra.get,
    async extras() {
      const who = read<string>(USER), old = extra.get();
      try {
        const [p, a, b, s] = await Promise.all([
          db.from('person').select('name,picture').maybeSingle<Pick<Extra, 'name' | 'picture'>>(),
          db.from('activity').select('id,at,day,km,seconds,hr,rpe').gte('day', addDays(today(), -400)).order('day', { ascending: false }).limit(1000).returns<Activity[]>(),
          db.rpc('bests'),
          db.from('garmin_sync').select('at,state,whole').maybeSingle<Pick<Sync, 'at' | 'state' | 'whole'>>(),
        ]);
        if (read<string>(USER) !== who) return extra.get(); // signed out, or someone else signed in, while this was on its way
        return extra.set({
          ...(p.error ? {} : { name: p.data?.name ?? '', picture: p.data?.picture ?? '' }),
          ...(a.error ? {} : { acts: a.data.map((x) => ({ ...x, km: Number(x.km) })) }),
          ...(b.error ? {} : { bests: (b.data as Best[]).map((x) => ({ ...x, seconds: Number(x.seconds) })) }),
          ...(s.error || !s.data ? {} : { sync: { ...s.data, tried: old.sync?.tried ?? s.data.at ?? '2000-01-01T00:00:00Z' } }),
        });
      } catch { return extra.get(); }
    },
    async person(x) {
      const { error } = await db.from('person').upsert({ ...x, updated_at: new Date().toISOString() }); // only what changed, so an old copy never overwrites the rest
      if (error) throw new UserError(navigator.onLine ? 'That was not saved. Try again.' : 'You are offline. Try again when you are online.');
      return extra.set(x);
    },
    async garmin(progress) {
      const who = read<string>(USER);
      let state: Sync['state'] = 'failed', whole = false;
      for (let n = 0; n < 40; n++) {
        const { data: d, error } = await db.functions.invoke<{ state: Sync['state']; whole?: boolean; read?: number }>('garmin-sync', { body: {} });
        if (error || !d) { state = (error?.context as Response | undefined)?.status === 404 ? 'missing' : 'failed'; break; }
        state = d.state; whole = !!d.whole;
        if (state !== 'ok' || whole) break;
        progress(d.read ?? 0);
      }
      const x = await this.extras();
      if (read<string>(USER) !== who) return x;
      return extra.set({ sync: { at: x.sync?.at ?? null, whole: x.sync?.whole ?? false, state, tried: new Date().toISOString() } });
    },
  };
}
/** Development only: keeps everything in this browser, so the app can be tried without a server. */
function local(): Store {
  const KEY = 'vind.dev.in';
  return {
    signedIn: async () => localStorage.getItem(KEY) === '1',
    onSignedOut: () => {},
    async signIn(_e, password) { if (password === 'wrong') throw new UserError('The email or password is not right.'); localStorage.setItem(KEY, '1'); },
    async signOut() { clearDevice(); localStorage.removeItem(KEY); },
    load: async () => ({ setup: copy.get(), data: data.get(), offline: false }),
    async save(s) { if (!navigator.onLine) throw NOT_SAVED(); copy.set(s); },
    put(ops) { const d = apply(data.get(), ops); data.set(d); return d; },
    send: async () => 0,
    waiting: () => 0,
    extra: extra.get,
    extras: async () => extra.get(),
    async person(x) { if (!navigator.onLine) throw new UserError('You are offline. Try again when you are online.'); return extra.set(x); },
    garmin: async () => { const s = extra.get().sync; return extra.set({ sync: { at: null, state: 'missing', whole: false, ...s, tried: new Date().toISOString() } }); },
  };
}
export function openStore(): Store | null {
  const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_KEY;
  if (url && key) return online(createClient(url, key));
  return import.meta.env.DEV ? local() : null;
}
