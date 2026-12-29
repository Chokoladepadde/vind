import { DISTANCES, type Form, type Goal, type Level, type Profile } from './profile';
import { daysBetween, formatTime, longDate } from './time';

// The one forecast in the app. Every screen uses it, so two screens can never disagree.
// Riegel's distance formula (exponent 1.06), plus a small penalty when a race is longer than
// a half marathon and weekly volume is below 80 km. The penalty is our assumption.
type Known = Extract<Form, { raceSeconds: number }> & Pick<Profile, 'weeklyKm'>;
export const isKnown = (p: Profile): p is Profile & Known => p.raceSeconds !== null;
export function raceTime(p: Pick<Known, 'raceDistance' | 'raceSeconds' | 'weeklyKm'>, km: number): number {
  const from = DISTANCES[p.raceDistance];
  const endurance = km > 21.1 && from < km ? Math.max(0, 80 - p.weeklyKm) * 0.0006 : 0;
  return p.raceSeconds * (km / from) ** (1.06 + endurance);
}
export const SPREAD = 0.012; // the likely range is 1.2% either way
export function likelyRange(seconds: number): string {
  const f = (s: number) => (s < 3600 ? formatTime(s) : formatTime(Math.round(s / 60) * 60).slice(0, -3));
  return `${f(seconds * (1 - SPREAD))} to ${f(seconds * (1 + SPREAD))}`;
}
/** Where the forecast comes from, and how old it is. */
export function basis(p: Known, now: string): string {
  const months = p.raceDate ? Math.floor(daysBetween(p.raceDate, now) / 30.4) : 0;
  return `Based on your ${p.raceDistance.toLowerCase()} in ${formatTime(p.raceSeconds)}${p.raceDate ? ` on ${longDate(p.raceDate).replace(/^\w+ /, '')}` : ''}.${months > 2 ? ` That is ${months} months old, so a new race or a hard 5 km would make this more certain.` : ''}`;
}

// Most improvement we plan for in 16 weeks or more, by level. Fewer weeks give less. Our assumption, kept cautious.
const MOST: Record<Level, number> = { Beginner: 0.08, Intermediate: 0.06, Advanced: 0.045, Competitive: 0.03 };
export type TimeGoal = Extract<Goal, { seconds: number }>;
export interface Reality { form: number; best: number; ok: boolean; slow: boolean; suggested: number }
export function realityCheck(goal: TimeGoal, p: Pick<Known, 'raceDistance' | 'raceSeconds' | 'weeklyKm'> & { level: Level }, now: string): Reality {
  const form = raceTime(p, goal.km);
  const weeks = Math.max(0, daysBetween(now, goal.date) / 7);
  const best = form * (1 - MOST[p.level] * Math.min(1, weeks / 16));
  const step = goal.km > 15 ? 60 : 10; // suggest a round time
  return { form, best, ok: goal.seconds >= best, slow: goal.seconds > form * 1.06, suggested: Math.ceil(best / step) * step };
}
/** One status everywhere: On track, Close, Ahead, or how much is left. */
export function verdict(goalSeconds: number, form: number): { short: string; long: string; good: boolean } {
  const gap = Math.round(goalSeconds - form), near = Math.abs(gap) < form * SPREAD, t = formatTime(Math.abs(gap));
  if (gap >= 0) return near ? { short: 'On track', long: 'On track, but close.', good: true } : { short: 'Ahead', long: 'On track, with room to spare.', good: true };
  return near ? { short: 'Close', long: 'Close to your goal.', good: false } : { short: `${t} to go`, long: `${t} to go before your form matches the goal.`, good: false };
}
