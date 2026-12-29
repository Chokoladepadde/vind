import type { Area } from './profile';
import { addDays, daysBetween } from './time';

// What the runner tells the app: runs, pain and illness. The state of health follows from these, in the order they happened.
export type Where = Area | 'Other';
export interface Run { id: string; at: string; day: string; km: number; seconds: number | null; /** Effort and pain are null until the runner has told how a run from the watch felt */ effort: number | null; pain: number | null; area: Where | null; note: string }
export interface Report { id: string; at: string; day: string; kind: 'pain' | 'cleared' | 'sick' | 'well'; pain: number | null; area: Where | null }
export type State = 'ok' | 'back' | 'return' | 'sick' | 'pain' | 'stop';
export interface Health { state: State; pain: { p: number; area: Where; day: string } | null; sick: boolean; after: { area: Where | null } | null; /** Last day with pain of 4 or more, or illness */ bad: string | null; /** The report or run that led to this state */ cause: string | null }

export function healthOn(runs: Run[], reports: Report[], day: string): Health {
  const all = [...runs.filter((r) => r.pain !== null).map((r) => ({ ...r, kind: 'run' as const })), ...reports].filter((x) => x.day <= day)
    .sort((a, b) => a.day.localeCompare(b.day) || a.at.localeCompare(b.at));
  let pain = null as Health['pain'], sick = false, after = null as Health['after'], bad = null as string | null, cause = null as string | null;
  for (const e of all) {
    if (e.kind === 'sick') { sick = true; bad = e.day; cause = e.id; continue; }
    if (e.kind === 'well') { if (sick) { sick = false; bad = e.day; after = { area: null }; cause = e.id; } continue; }
    if (e.kind === 'cleared') { if (pain) { after = { area: pain.area }; pain = null; cause = e.id; } continue; }
    const p = e.pain ?? 0, stopped = (pain?.p ?? 0) >= 7;
    if (p > 0) {
      if (p >= 4) bad = e.day;
      // Only someone who has examined it can lift a stop, so a lower score does not
      pain = stopped ? { ...pain!, day: e.day, p: Math.max(pain!.p, p) } : { p, area: e.area ?? 'Other', day: e.day };
      after = null; cause = e.id;
    } else if (!stopped) {
      if (e.kind === 'run') { if (!sick) after = null; } else if (pain && pain.p >= 4) { after = { area: pain.area }; cause = e.id; }
      pain = null;
    }
  }
  const state: State = (pain?.p ?? 0) >= 7 ? 'stop' : (pain?.p ?? 0) >= 4 ? 'pain' : sick ? 'sick' : after ? 'return' : bad && daysBetween(bad, day) < 7 ? 'back' : 'ok';
  return { state, pain, sick, after, bad, cause };
}
/** Was the runner hurt or ill at any time in these seven days? */
export function hurtIn(runs: Run[], reports: Report[], monday: string): boolean {
  const end = addDays(monday, 6), h = healthOn(runs, reports, end), before = healthOn(runs, reports, addDays(monday, -1));
  return ['stop', 'pain', 'sick', 'return'].includes(before.state) || (!!h.bad && h.bad >= monday) || [...runs, ...reports].some((x) => x.day >= monday && x.day <= end && ((x.pain ?? 0) >= 4 || ('kind' in x && x.kind === 'sick')));
}
