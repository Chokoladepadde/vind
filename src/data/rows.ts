import type { Form, Goal, Profile, Race, Setup } from '../core/profile';

// Database columns on one side, app names on the other. Numbers may arrive as text from numeric columns.
export interface ProfileRow {
  level: Profile['level']; extra_mileage: boolean; long_runs: boolean; race_distance: Profile['raceDistance']; race_seconds: number | null; race_date: string | null;
  nonstop: Profile['nonstop']; weekly_km: number | string; tracking: Profile['tracking'];
  injury_frequency: Profile['injuryFrequency']; injury_areas: Profile['injuryAreas']; run_days: number; available_days: Profile['availableDays'];
  long_run_day: Profile['longRunDay']; strength_days: number; plan_start: string; volume: Profile['volume']; difficulty: Profile['difficulty'];
  interests: Profile['interests'];
}
export interface GoalRow { mode: Goal['mode']; race: string | null; race_date: string | null; km: number | string | null; target_seconds: number | null; course: Race['course'] | null }

export const toRows = ({ goal: g, profile: p }: Setup): { p: ProfileRow; g: GoalRow } => ({
  p: {
    level: p.level, extra_mileage: p.extraMileage, long_runs: p.longRuns, race_distance: p.raceDistance, race_seconds: p.raceSeconds, race_date: p.raceDate,
    nonstop: p.nonstop, weekly_km: p.weeklyKm, tracking: p.tracking,
    injury_frequency: p.injuryFrequency, injury_areas: p.injuryAreas, run_days: p.runDays, available_days: p.availableDays,
    long_run_day: p.longRunDay, strength_days: p.strengthDays, plan_start: p.planStart, volume: p.volume, difficulty: p.difficulty,
    interests: p.interests,
  },
  g: g.mode === 'Get fitter' ? { mode: g.mode, race: null, race_date: null, km: null, target_seconds: null, course: null }
    : { mode: g.mode, race: g.race, race_date: g.date, km: g.km, target_seconds: g.mode === 'A target time' ? g.seconds : null, course: g.course },
});
export function fromRows(p: ProfileRow, g: GoalRow): Setup {
  let goal: Goal = { mode: 'Get fitter' };
  if (g.mode !== 'Get fitter') {
    const r: Race = { race: g.race!, date: g.race_date!, km: Number(g.km), course: g.course! };
    goal = g.mode === 'A target time' ? { mode: g.mode, seconds: g.target_seconds!, ...r } : { mode: g.mode, ...r };
  }
  const form = { raceDistance: p.race_distance, raceSeconds: p.race_seconds, raceDate: p.race_date, nonstop: p.nonstop } as Form; // the database checks that the two kinds are not mixed
  return {
    goal,
    profile: {
      ...form, level: p.level, extraMileage: p.extra_mileage, longRuns: p.long_runs, weeklyKm: Number(p.weekly_km), tracking: p.tracking,
      injuryFrequency: p.injury_frequency, injuryAreas: p.injury_areas, runDays: p.run_days, availableDays: p.available_days,
      longRunDay: p.long_run_day, strengthDays: p.strength_days, planStart: p.plan_start, volume: p.volume, difficulty: p.difficulty,
      interests: p.interests,
    },
  };
}
