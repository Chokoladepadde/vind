import type { JSX } from 'preact';
import { DISTANCES, DISTANCE_NAMES, type Setup, type Step, raceOf, weeksInPlan } from '../core/profile';
import { tierOf } from '../core/plan';
import { FULL_DAY, formatPace, formatTime as t, longDate } from '../core/time';
import { Chevron } from './parts';

type Group = [title: string, summary: string, rows: [string, string, Step][]];
function groups({ goal: g, profile: p }: Setup): Group[] {
  const r = raceOf(g), aim = g.mode === 'A target time' ? g.seconds : null;
  const dist = r && (DISTANCE_NAMES.find((n) => DISTANCES[n] === r.km) ?? `${r.km} km`), length = r ? `${weeksInPlan(p.planStart, r.date)} weeks` : 'No end date';
  const known = p.raceSeconds !== null ? `${p.raceDistance.toLowerCase()} in ${t(p.raceSeconds)}` : 'race time not known yet';
  return [
    ['Goal', r ? `${r.race}, ${aim ? t(aim) : 'just finish'}` : 'Get fitter', r ? [['Race', r.race, 'goal'], ['Date', longDate(r.date), 'goal'], ['Distance', dist!, 'goal'], ['Target', aim ? `${t(aim)}, ${formatPace(aim / r.km)}` : 'Just finish', 'goal'], ['Course', r.course, 'goal']] : [['Goal', 'Get fitter', 'goal']]],
    ['Your running', `${p.level}, ${known}`, [['Level', p.level + (p.extraMileage ? ', extra mileage' : ''), 'level'], ...(p.longRuns ? [['Many long runs', tierOf(p) === 'elite' ? 'On' : 'Not used. Needs 60 km a week, 5 days and few injuries', 'level'] as [string, string, Step]] : []), ['Current race time', p.raceSeconds !== null ? `${p.raceDistance} in ${t(p.raceSeconds)}` : 'Not known yet', 'form'], ...(p.nonstop ? [['Runs without stopping', p.nonstop, 'form'] as [string, string, Step]] : []), ['Normal week', `${p.weeklyKm} km`, 'form'], ['Tracking', p.tracking, 'tracking']]],
    ['Your week', `${p.runDays} days, long run on ${FULL_DAY[p.longRunDay]}`, [['Running days', `${p.runDays} a week`, 'week'], ['Available', p.availableDays.length === 7 ? 'Every day' : p.availableDays.join(', '), 'week'], ['Long run', FULL_DAY[p.longRunDay], 'week'], ['Strength', p.strengthDays ? `${p.strengthDays} a week` : 'None', 'week']]],
    ['Your plan', `${length}, ${p.volume.toLowerCase()}, ${p.difficulty.toLowerCase()}`, [['Starts', longDate(p.planStart), 'plan'], ['Length', length, 'plan'], ['Training volume', p.volume, 'plan'], ['Difficulty', p.difficulty, 'plan']]],
    ['Injuries', p.injuryFrequency + (p.injuryAreas.length ? `, watch ${p.injuryAreas.map((a) => (a === 'Achilles' ? a : a.toLowerCase())).join(', ')}` : ''), [['How often', p.injuryFrequency, 'injury'], ['Areas to watch', p.injuryAreas.join(', ') || 'None', 'injury']]],
    ['Interests', p.interests.length ? `${p.interests.length} selected` : 'Nothing selected', [['Also interested in', p.interests.join(', ') || 'Nothing selected', 'interests']]],
  ];
}
const ICON: Record<string, JSX.Element> = {
  'Your running': <><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V9.5M9.5 3h5M12 3v3.5M17.5 7l1.3-1.3" /></>,
  'Your plan': <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  Injuries: <><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.5 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" /><path d="M12 10.5v4.5M9.75 12.75h4.5" /></>,
  Interests: <path d="M12 4l2.4 5.1 5.6.7-4.1 3.8 1.1 5.5L12 16.4 7 19.1l1.1-5.5L4 9.8l5.6-.7z" />,
};
/** Folded groups with a one-line summary. With onEdit, every line opens its step. The groups in skip are shown elsewhere. */
export const Groups = ({ setup, onEdit, skip = [] }: { setup: Setup; onEdit?: (s: Step) => void; skip?: string[] }) => <>{groups(setup).filter(([title]) => !skip.includes(title)).map(([title, sum, rows]) => (
  <details key={title}>
    <summary>{onEdit && ICON[title] && <span class="fi"><svg viewBox="0 0 24 24" aria-hidden="true">{ICON[title]}</svg></span>}<span><b>{title}</b><br /><span class="small muted">{sum}</span></span><Chevron /></summary>
    <div class="list inner">{rows.map(([k, v, s]) => {
      const line = <><span class="muted">{k}</span><span>{v}</span></>;
      return onEdit ? <button key={k} class="row" onClick={() => onEdit(s)}>{line}<Chevron /></button> : <div key={k} class="row">{line}</div>;
    })}</div>
  </details>
))}</>;
