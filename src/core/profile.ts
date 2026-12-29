import { DAYS, type Day, addDays, daysBetween, formatTime, isDate, mondayOf, nextMonday, parseNumber, parseTime } from './time';

export const MODES = ['A target time', 'Just finish a race', 'Get fitter'] as const;
export const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Competitive'] as const;
export const DISTANCES = { '5 km': 5, '10 km': 10, 'Half marathon': 21.0975, Marathon: 42.195 } as const;
export type Distance = keyof typeof DISTANCES;
export const DISTANCE_NAMES = Object.keys(DISTANCES) as Distance[];
export const NONSTOP = ['Under 10 min', '10-30 min', '30-60 min', 'Over an hour'] as const;
export const TRACKING = ['Garmin watch', 'I log runs myself'] as const;
export const COURSES = ['Flat', 'Rolling', 'Hilly'] as const;
export const FREQUENCIES = ['Rarely or never', 'Sometimes', 'Often'] as const;
export const AREAS = ['Achilles', 'Calf', 'Shin', 'Knee', 'Hamstring', 'Hip', 'Foot', 'Back'] as const;
export const VOLUMES = ['Steady', 'Gradual', 'Progressive'] as const;
export const DIFFICULTIES = ['Comfortable', 'Balanced', 'Challenging'] as const;
export const INTERESTS = ['Strength training', 'Stretching & mobility', 'Injury management', 'Nutrition advice', 'Sleep & recovery'] as const;
type Of<T extends readonly unknown[]> = T[number];
export type Mode = Of<typeof MODES>;
export type Level = Of<typeof LEVELS>;
export type Area = Of<typeof AREAS>;

export interface Race { race: string; date: string; km: number; course: Of<typeof COURSES> }
/** Three kinds of goal. Only the first has a time, and only the first two have a race. */
export type Goal = ({ mode: 'A target time'; seconds: number } & Race) | ({ mode: 'Just finish a race' } & Race) | { mode: 'Get fitter' };
/** A recent race time, or how long the runner can keep going when they do not know one. */
export type Form = { raceDistance: Distance; raceSeconds: number; raceDate: string | null; nonstop: null } | { raceDistance: null; raceSeconds: null; raceDate: null; nonstop: Of<typeof NONSTOP> };
export type Profile = Form & {
  level: Level; extraMileage: boolean; /** Many long runs before a half or full marathon. Only used from 60 km a week, see tierOf */ longRuns: boolean; weeklyKm: number; tracking: Of<typeof TRACKING>;
  injuryFrequency: Of<typeof FREQUENCIES>; injuryAreas: Area[];
  runDays: number; availableDays: Day[]; longRunDay: Day; strengthDays: number;
  planStart: string; volume: Of<typeof VOLUMES>; difficulty: Of<typeof DIFFICULTIES>;
  interests: Of<typeof INTERESTS>[];
};
export interface Setup { goal: Goal; profile: Profile }
export const raceOf = (g: Goal): Race | null => (g.mode === 'Get fitter' ? null : g);

/** What is on screen while someone fills in the steps. Text fields stay text until they are checked. */
export interface Draft {
  mode: Mode; race: string; date: string; course: Race['course']; goalDistance: Distance | 'Other' | null; goalKm: string; goalTime: string;
  level: Level | null; extraMileage: boolean; longRuns: boolean;
  raceDistance: Distance | 'Not sure' | null; raceTime: string; raceDate: string; nonstop: Of<typeof NONSTOP> | null; weeklyKm: string;
  tracking: Profile['tracking'] | null; injuryFrequency: Profile['injuryFrequency'] | null; injuryAreas: Area[];
  runDays: number | null; availableDays: Day[]; longRunDay: Day; strengthDays: number;
  planStart: string; volume: Profile['volume']; difficulty: Profile['difficulty']; interests: Profile['interests'];
}
export const STEPS = ['goal', 'level', 'form', 'injury', 'week', 'plan', 'interests', 'tracking'] as const;
export type Step = Of<typeof STEPS>;

export const emptyDraft = (now: string): Draft => ({
  mode: 'A target time', race: '', date: '', course: 'Flat', goalDistance: null, goalKm: '', goalTime: '',
  level: null, extraMileage: false, longRuns: false, raceDistance: null, raceTime: '', raceDate: '', nonstop: null, weeklyKm: '', tracking: null,
  injuryFrequency: null, injuryAreas: [], runDays: null, availableDays: [...DAYS], longRunDay: 'Sun', strengthDays: 0,
  planStart: nextMonday(now), volume: 'Gradual', difficulty: 'Balanced', interests: [],
});
export function toDraft({ goal, profile: p }: Setup): Draft {
  const r = raceOf(goal);
  return {
    mode: goal.mode, race: r?.race ?? '', date: r?.date ?? '', course: r?.course ?? 'Flat', goalKm: r ? String(r.km) : '',
    goalDistance: r ? (DISTANCE_NAMES.find((n) => DISTANCES[n] === r.km) ?? 'Other') : null, goalTime: goal.mode === 'A target time' ? formatTime(goal.seconds) : '',
    level: p.level, extraMileage: p.extraMileage, longRuns: p.longRuns, raceDistance: p.raceDistance ?? 'Not sure', raceTime: p.raceSeconds ? formatTime(p.raceSeconds) : '', raceDate: p.raceDate ?? '',
    nonstop: p.nonstop, weeklyKm: String(p.weeklyKm), tracking: p.tracking, injuryFrequency: p.injuryFrequency, injuryAreas: [...p.injuryAreas],
    runDays: p.runDays, availableDays: [...p.availableDays], longRunDay: p.longRunDay, strengthDays: p.strengthDays,
    planStart: p.planStart, volume: p.volume, difficulty: p.difficulty, interests: [...p.interests],
  };
}
export const goalKm = (d: Draft) => (d.goalDistance && d.goalDistance !== 'Other' ? DISTANCES[d.goalDistance] : parseNumber(d.goalKm));
const weekKm = (t: string) => (/^0+$/.test(t.trim()) ? 0 : parseNumber(t));

export const MIN_DAYS_TO_RACE = 28;
/** First problem in a step, in words the runner can act on. Null means the step is complete. */
export function problem(step: Step, d: Draft, now: string): string | null {
  const wants = d.mode !== 'Get fitter';
  switch (step) {
    case 'goal': {
      if (!wants) return null;
      if (!d.race.trim()) return 'Give the race a name.';
      if (!isDate(d.date)) return 'Choose the race date.';
      if (d.date < addDays(now, MIN_DAYS_TO_RACE)) return 'Choose a race at least four weeks away, so there is time to train and taper.';
      if (d.date > addDays(now, 730)) return 'Choose a race within the next two years.';
      const km = goalKm(d), s = parseTime(d.goalTime);
      if (!km || km < 3 || km > 100) return 'Choose the distance, between 3 and 100 km.';
      if (d.mode !== 'A target time') return null;
      if (!s) return 'Write the target time like 45:00 or 3:30:00, or choose Just finish a race.';
      if (s / km < 150 || s / km > 720) return `That is ${formatTime(s / km)} per km. Check the time and the distance.`;
      return null;
    }
    case 'level': return d.level ? null : 'Choose the level that fits you best.';
    case 'form': {
      const w = weekKm(d.weeklyKm);
      if (!d.raceDistance) return 'Choose a distance, or Not sure.';
      if (d.raceDistance === 'Not sure') { if (!d.nonstop) return 'Choose how long you can run without stopping.'; }
      else {
        const s = parseTime(d.raceTime), km = DISTANCES[d.raceDistance];
        if (!s) return 'Write the time like 45:00 or 1:35:00, or choose Not sure.';
        if (s / km < 150 || s / km > 720) return `That is ${formatTime(s / km)} per km. Check the time and the distance.`;
        if (d.raceDate && (!isDate(d.raceDate) || d.raceDate > now)) return 'Choose a race date that has passed, or leave it empty.';
      }
      if (w === null || w > 300) return 'Write how many kilometres you run in a normal week. 0 is fine.';
      return null;
    }
    case 'injury': return d.injuryFrequency ? null : 'Choose how often you are injured.';
    case 'week':
      if (!d.runDays) return 'Choose how many days you want to run.';
      if (d.availableDays.length < d.runDays) return `Choose at least ${d.runDays} days you can run.`;
      return d.availableDays.includes(d.longRunDay) ? null : 'Choose a long run day among the days you can run.';
    case 'plan':
      if (!isDate(d.planStart)) return 'Choose a start date.';
      return wants && isDate(d.date) && d.planStart > addDays(d.date, -MIN_DAYS_TO_RACE) ? 'Start at least four weeks before the race.' : null;
    case 'interests': return null;
    case 'tracking': return d.tracking ? null : 'Choose how you track your runs.';
  }
}
/** Turns a complete draft into saved data. Returns null if any step still has a problem. */
export function fromDraft(d: Draft, now: string, skipDates = false): Setup | null {
  if (STEPS.some((s) => problem(s, d, now) && !(skipDates && s === 'goal'))) return null;
  const km = goalKm(d), seconds = parseTime(d.goalTime), raceSeconds = parseTime(d.raceTime), weeklyKm = weekKm(d.weeklyKm);
  if (weeklyKm === null || !d.level || !d.raceDistance || !d.injuryFrequency || !d.runDays || !d.tracking) return null;
  let goal: Goal = { mode: 'Get fitter' }, form: Form;
  if (d.mode !== 'Get fitter') {
    if (!km) return null;
    const r: Race = { race: d.race.trim(), date: d.date, km, course: d.course };
    if (d.mode === 'Just finish a race') goal = { mode: d.mode, ...r };
    else if (seconds) goal = { mode: d.mode, seconds, ...r };
    else return null;
  }
  if (d.raceDistance === 'Not sure') { if (!d.nonstop) return null; form = { raceDistance: null, raceSeconds: null, raceDate: null, nonstop: d.nonstop }; }
  else { if (!raceSeconds) return null; form = { raceDistance: d.raceDistance, raceSeconds, raceDate: d.raceDate || null, nonstop: null }; }
  return {
    goal,
    profile: {
      ...form, level: d.level, extraMileage: d.extraMileage, longRuns: d.longRuns && (d.level === 'Advanced' || d.level === 'Competitive'), weeklyKm, tracking: d.tracking,
      injuryFrequency: d.injuryFrequency, injuryAreas: d.injuryAreas, runDays: d.runDays,
      availableDays: DAYS.filter((x) => d.availableDays.includes(x)), longRunDay: d.longRunDay, strengthDays: d.strengthDays,
      planStart: d.planStart, volume: d.volume, difficulty: d.difficulty, interests: d.interests,
    },
  };
}
/** Weeks from the first Monday to race week, both included. */
/** Easy weeks after a race, before the next plan may start. */
export const easyWeeks = (km: number) => (km >= 30 ? 2 : km >= 15 ? 1 : 0);
/** When the next plan starts, once the race is over. */
export function nextStart(race: Race, now: string): string {
  const rested = addDays(nextMonday(race.date), 7 * easyWeeks(race.km)), soon = nextMonday(now);
  return rested > soon ? rested : soon;
}
export const weeksInPlan = (start: string, race: string) => daysBetween(mondayOf(start), mondayOf(race)) / 7 + 1;
