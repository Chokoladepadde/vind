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
/** Folded groups with a one-line summary. With onEdit, every line opens its step. */
export const Groups = ({ setup, onEdit }: { setup: Setup; onEdit?: (s: Step) => void }) => <>{groups(setup).map(([title, sum, rows]) => (
  <details key={title}>
    <summary><span><b>{title}</b><br /><span class="small muted">{sum}</span></span><Chevron /></summary>
    <div class="list inner">{rows.map(([k, v, s]) => {
      const line = <><span class="muted">{k}</span><span>{v}</span></>;
      return onEdit ? <button key={k} class="row" onClick={() => onEdit(s)}>{line}<Chevron /></button> : <div key={k} class="row">{line}</div>;
    })}</div>
  </details>
))}</>;
