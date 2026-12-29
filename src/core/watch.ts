import type { Profile } from './profile';
import type { Run } from './runner';
import { r1 } from './sessions';

// Runs that arrive from the watch. They count in the plan at once. How they felt is added by the runner.
export interface Activity { id: number; at: string; day: string; km: number; seconds: number; hr: number | null; rpe: number | null }
export interface Best { name: string; seconds: number; day: string | null }
export interface Sync { /** The last time it worked */ at: string | null; tried: string; state: 'ok' | 'expired' | 'busy' | 'failed' | 'none' | 'missing'; whole: boolean }

/** The same watch run always gets the same id, so it can never become two runs. */
export const runId = (activity: number) => `00000000-0000-4000-8000-${String(activity).padStart(12, '0')}`;
/** Logged runs, plus those from the watch that are not among them yet. */
export function withWatch(runs: Run[], acts: Activity[], since: string): Run[] {
  if (!acts.length) return runs;
  const known = new Set(runs.map((r) => r.id)), watch = new Set(acts.map((a) => runId(a.id))), hand = runs.filter((r) => !watch.has(r.id)), out = [...runs];
  for (const a of [...acts].sort((x, y) => x.at.localeCompare(y.at))) {
    if (a.day < since || known.has(runId(a.id))) continue;
    const same = hand.findIndex((r) => r.day === a.day && Math.abs(r.km - a.km) <= Math.max(0.5, a.km * 0.1)); // logged by hand before the watch was read
    if (same >= 0) { hand.splice(same, 1); continue; }
    out.push({ id: runId(a.id), at: a.at, day: a.day, km: r1(a.km), seconds: a.seconds, effort: null, pain: null, area: null, note: '' });
  }
  return out;
}
/** Is it time to ask Garmin again? */
export function due(s: Sync | null, now: number): boolean {
  if (!s) return true;
  const hours = (now - Date.parse(s.tried)) / 36e5;
  return hours < 0 || hours >= (s.state === 'none' || s.state === 'missing' || s.state === 'expired' ? 12 : s.state === 'ok' && s.whole ? 0.25 : 1);
}

export const RECORDS: Record<string, number> = { '5 km': 5, '10 km': 10, 'Half marathon': 21.0975, Marathon: 42.195, '1 mile': 1.609344, '1 km': 1 };
/** Fastest times from the watch. The time from the profile counts too, when it is faster. */
export function records(bests: Best[], p: Profile): (Best & { km: number; own: boolean })[] {
  return Object.entries(RECORDS).flatMap(([name, km]): (Best & { km: number; own: boolean })[] => {
    const b = bests.find((x) => x.name === name), mine = p.raceSeconds !== null && p.raceDistance === name && (!b || p.raceSeconds < Math.round(b.seconds));
    return mine ? [{ name, km, seconds: p.raceSeconds!, day: p.raceDate, own: true }] : b ? [{ ...b, km, own: false }] : [];
  });
}
export interface Year { year: string; km: number; hours: number; runs: number; months: number[] }
/** This year, or last year until the first run of the new one. */
export function yearOf(runs: Pick<Run, 'day' | 'km' | 'seconds'>[], today: string): Year | null {
  const of = (y: string) => runs.filter((r) => r.day.startsWith(y)), now = today.slice(0, 4), before = String(+now - 1), year = of(now).length ? now : before, list = of(year);
  if (!list.length) return null;
  const months = Array.from({ length: 12 }, (_, m) => Math.round(list.filter((r) => +r.day.slice(5, 7) === m + 1).reduce((a, r) => a + r.km, 0)));
  return { year, months, km: Math.round(list.reduce((a, r) => a + r.km, 0)), hours: Math.round(list.reduce((a, r) => a + (r.seconds ?? 0), 0) / 3600), runs: list.length };
}
