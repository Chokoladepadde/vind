import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, type Draft, FREQUENCIES, LEVELS, VOLUMES, fromDraft } from '../src/core/profile';
import { type Input, type Plan, buildPlan, capFor, fullWeek, hardPerWeek, longShare, raceWeight, rewriteRest, runsIn, strain, tierOf, toSave } from '../src/core/plan';
import { type Run } from '../src/core/runner';
import { type Session, hardKm, isLoad, minutes, split } from '../src/core/sessions';
import { DAYS, type Day, addDays, daysBetween, mondayOf } from '../src/core/time';
import { NOW, draft } from './sample';

const input = (x: Partial<Draft> = {}, more: Partial<Input> = {}): Input => { const setup = fromDraft(draft(x), NOW); if (!setup) throw new Error(JSON.stringify(x)); return { setup, weeks: [], runs: [], reports: [], today: NOW, ...more }; };
let id = 0;
export const run = (day: string, km: number, x: Partial<Run> = {}): Run => ({ id: String(++id), at: `${day}T10:00:00.000Z`, day, km, seconds: null, effort: 3, pain: 0, area: null, note: '', ...x });
/** Everything the plan asks for from the start until the day before, run exactly as written. */
const obey = (i: Input, until: string): Run[] => {
  const out: Run[] = [];
  for (let day = mondayOf(i.setup.profile.planStart); day < until; day = addDays(day, 1)) {
    const p = buildPlan({ ...i, runs: out, today: day }), w = p.weeks[p.now], s = w?.sessions[daysBetween(w.monday, day)];
    if (s?.km) out.push(run(day, s.km));
  }
  return out;
};
const fast = (s: Session) => s.type === 'long' && hardKm(s) > 0;

/** Every rule from the project brief, on one plan. Returns the broken ones in words. */
function broken(i: Input, p: Plan): string[] {
  const { profile, goal } = i.setup, race = goal.mode === 'Get fitter' ? null : goal, bad: string[] = [], base = Math.max(8, profile.weeklyKm), days = p.weeks.flatMap((w) => w.sessions);
  const kms = p.weeks.map((w) => split(w.sessions)), partial = profile.planStart > p.weeks[0]!.monday, open = profile.availableDays;
  const no = (n: number, t: string) => bad.push(`week ${n + 1}: ${t}`);
  p.weeks.forEach((w, n) => {
    const k = kms[n]!, raceWeek = w.sessions.some((s) => s.type === 'race'), hard = w.sessions.filter((s) => s.type === 'hard'), long = w.sessions.find((s) => s.type === 'long'), before = [1, 2, 3, 4].map((b) => (n - b < 0 || (n - b === 0 && partial) ? base : fullWeek(kms[n - b]!.km, p.weeks[n - b]!.light, profile, race?.km ?? null)));
    const total = raceWeek ? k.km - k.long : k.km, avg = before.reduce((a, b) => a + b) / 4;
    if (total > capFor(avg, base) + 0.11) no(n, `${total} km against an average of ${avg}`);
    if (hard.length + w.sessions.filter(fast).length > 2) no(n, 'more than two hard sessions');
    if (hard.length > hardPerWeek(profile)) no(n, 'more hard sessions than this runner should have');
    const hardAll = w.sessions.filter((s) => s.type !== 'race'), load = hardAll.reduce((a, s) => a + strain(s, raceWeight(tierOf(profile), race?.km ?? null)), 0), raw = hardAll.reduce((a, s) => a + hardKm(s), 0), size = Math.max(total, base * 0.5);
    if (load > 0.2 * size + 1.2) no(n, `hard km ${load} of ${total}`);
    if (raw > 0.3 * size + 1.2) no(n, `${raw} km at race effort or faster of ${total}`);
    if (long && !raceWeek && long.km > longShare(runsIn(w.sessions), k.km, race?.km ?? null, profile.injuryFrequency === 'Often') * k.km + 0.01) no(n, `long run ${long.km} of ${k.km}`);
    if (long && minutes(long) > 182) no(n, 'long run over three hours');
    if (long && race && daysBetween(addDays(w.monday, w.sessions.indexOf(long)), race.date) < 6) no(n, 'long run too close to the race');
    if (runsIn(w.sessions) > profile.runDays + (raceWeek ? 1 : 0)) no(n, 'too many runs');
    w.sessions.forEach((s, d) => {
      const date = addDays(w.monday, d), next = days[n * 7 + d + 1];
      if (s.km > 0 && s.type !== 'race' && !open.includes(DAYS[d]!)) no(n, `runs on a closed day ${DAYS[d]}`);
      if (s.km > 0 && date < profile.planStart) no(n, 'runs before the start');
      if (race && date > race.date && (s.km > 0 || s.strength)) no(n, 'training after the race');
      if (isLoad(s) && next && isLoad(next)) no(n, `${s.name} the day before ${next.name}`);
      if (race && s.type === 'hard' && daysBetween(date, race.date) < 3) no(n, 'hard close to the race');
      if (s.strength && next && isLoad(next)) no(n, 'strength the day before a hard day');
      if (s.strength && raceWeek) no(n, 'strength in race week');
      if (!Number.isFinite(s.km) || s.km < 0 || (s.km > 0 && s.km < 1) || !Number.isFinite(minutes(s)) || /NaN|undefined/.test(JSON.stringify(s))) no(n, `broken session ${s.name}`);
      if (s.km > 0 && Math.abs(s.steps.reduce((a, x) => a + x.km, 0) - s.km) > 0.06) no(n, `${s.name}: steps do not add up`);
    });
  });
  // A lighter week at least every fourth week before the taper
  let since = 0; p.weeks.forEach((w, n) => { since = w.light || w.phase === 'Taper & Race Prep' ? 0 : since + 1; if (since > 6) no(n, 'too long without a lighter week'); });
  const many = p.weeks.filter((w) => w.sessions.some((s) => s.type === 'long' && s.km >= 30)).length;
  if (race && race.km < 43 && many > 4 && tierOf(profile) !== 'elite') bad.push(`${many} runs of 30 km or more`);
  if (race && !p.weeks.at(-1)!.sessions.some((s) => s.type === 'race')) bad.push('the race is missing');
  return bad;
}
/** Repeatable random choices, so a failure can be found again. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
function anyone(seed: number): Partial<Draft> {
  const r = dice(seed), of = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!, days = DAYS.filter(() => r() > 0.25), availableDays: Day[] = days.length > 1 ? days : [...DAYS], runDays = 2 + Math.floor(r() * (Math.min(7, availableDays.length) - 1));
  const mode = of(['Just finish a race', 'Just finish a race', 'Get fitter'] as const), known = r() > 0.3, weeks = 4 + Math.floor(r() * 40);
  return { mode, date: addDays(NOW, weeks * 7 + Math.floor(r() * 7) + 1), goalDistance: of(['5 km', '10 km', 'Half marathon', 'Marathon'] as const), level: of(LEVELS), extraMileage: r() > 0.7, longRuns: seed % 3 === 0, weeklyKm: String(of([0, 5, 12, 20, 33, 48, 60, 75, 100, 140])),
    raceDistance: known ? '10 km' : 'Not sure', raceTime: of(['33:00', '40:00', '48:00', '58:00', '1:10:00']), nonstop: known ? null : of(['Under 10 min', '10-30 min', '30-60 min', 'Over an hour'] as const),
    injuryFrequency: of(FREQUENCIES), runDays, availableDays, longRunDay: of(availableDays), strengthDays: Math.floor(r() * 4), planStart: addDays(NOW, Math.floor(r() * 7)), volume: of(VOLUMES), difficulty: of(DIFFICULTIES) };
}
const SEEDS = Array.from({ length: 1500 }, (_, i) => i * 7919 + 1);

describe('the training rules', () => {
  it.each([0, 500, 1000])('hold for 500 different runners, from number %i', (from) => {
    const wrong = SEEDS.slice(from, from + 500).flatMap((s) => { const x = anyone(s); if (x.mode !== 'Get fitter' && x.planStart! > addDays(x.date!, -28)) return []; const i = input(x), b = broken(i, buildPlan(i)); return b.length ? [`${s}: ${b.slice(0, 3).join('; ')} ${JSON.stringify(x)}`] : []; });
    expect(wrong.slice(0, 8).join('\n') + (wrong.length ? `\n${wrong.length} runners` : '')).toBe('');
  });
  it('gives the same plan for the same input', () => expect(buildPlan(input())).toEqual(buildPlan(input())));
});
describe('the plan', () => {
  it('builds towards the race, then eases off', () => {
    const p = buildPlan(input()), km = p.weeks.map((w) => split(w.sessions).km);
    expect(p.weeks.length).toBe(18);
    expect(p.phases.map((f) => f.name)).toEqual(['Base Building', 'Strength & Threshold', 'Peak Volume', 'Taper & Race Prep']);
    expect(Math.max(...km.slice(0, 15))).toBeGreaterThan(54);
    expect(km[16]!).toBeLessThan(km[15]!); expect(km[15]!).toBeLessThan(km[14]!);
    expect(p.weeks[17]!.sessions[6]).toMatchObject({ type: 'race', name: 'Spring Marathon', km: 42.2, pace: '4:44' });
    expect(p.now).toBe(-1);
  });
  it('takes a beginner from nothing to a finished 10 km', () => {
    const p = buildPlan(input({ mode: 'Just finish a race', goalDistance: '10 km', level: 'Beginner', raceDistance: 'Not sure', nonstop: 'Under 10 min', weeklyKm: '0', runDays: 3 }));
    expect(p.weeks[0]!.sessions.filter((s) => s.km).map((s) => s.pace)).toEqual(Array(3).fill('Run 2 min, walk 1 min'));
    expect(p.weeks[13]!.km).toBeGreaterThan(12); expect(p.longest).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(p.weeks)).not.toMatch(/\d:\d\d/); // no invented paces
  });
  it('lets the long run grow with few km a week, but not for everyone', () => {
    expect([[20, 21.1], [40, 21.1], [60, 21.1], [50, 42.2], [90, 42.2], [20, 5]].map(([km, race]) => longShare(5, km!, race!, false))).toEqual([0.45, 0.4, 0.35, 0.44, 0.35, 0.35]);
    expect(longShare(5, 20, null, false)).toBe(0.35); expect(longShare(5, 20, 21.1, true)).toBe(0.35);
    expect(longShare(2, 20, 21.1, false)).toBe(0.55);
  });
  it('has no end date without a race, and always looks two blocks ahead', () => {
    const i = input({ mode: 'Get fitter' });
    expect(buildPlan(i).weeks.length).toBe(12);
    expect(buildPlan({ ...i, today: addDays(i.setup.profile.planStart, 60) }).weeks.length).toBe(20);
  });
  it('trains at current fitness, not at the goal', () => {
    const slow = buildPlan(input({ goalTime: '4:00:00' })), quick = buildPlan(input({ goalTime: '3:16:00' }));
    expect(slow.paces).toEqual(quick.paces);
  });
  it('knows sensible paces for a 40 minute 10 km', () => {
    const { text } = buildPlan(input({ raceDistance: '10 km', raceTime: '40:00' })).paces;
    expect([text.thr, text.int, text.easy]).toEqual(['4:03-4:08', '3:48-3:53', '5:20-5:45']);
  });
  it('is finished after the race', () => { const p = buildPlan(input({}, { today: '2027-05-17' })); expect([p.finished, p.now]).toEqual([true, 18]); });
});
describe('the pattern from published plans', () => {
  const strong: Partial<Draft> = { level: 'Competitive', raceDistance: 'Half marathon', raceTime: '1:20:00', goalTime: '2:50:00', weeklyKm: '75', runDays: 7, volume: 'Progressive', difficulty: 'Challenging', injuryFrequency: 'Rarely or never' };
  const longs = (p: Plan) => p.weeks.flatMap((w) => w.sessions.filter((s) => s.type === 'long')), blocks = (p: Plan) => longs(p).map(hardKm).filter(Boolean), over30 = (p: Plan) => longs(p).filter((s) => s.km >= 30).length;
  it('gives an experienced marathon runner growing race blocks and few very long runs', () => {
    const p = buildPlan(input(strong)), b = blocks(p);
    expect(b).toEqual([...b].sort((x, y) => x - y)); expect(b[0]).toBeLessThanOrEqual(12); expect(b.at(-1)).toBe(18);
    expect(over30(p)).toBeGreaterThanOrEqual(2); expect(over30(p)).toBeLessThanOrEqual(4);
    expect(p.weeks[1]!.sessions.some((s) => s.name.startsWith('Threshold'))).toBe(true);
    expect(p.weeks.some((w) => w.sessions.some((s) => s.name === 'Medium-long run' && s.km >= 14 && s.km <= 17))).toBe(true);
  });
  it('keeps the long runs for those who ask, at the same weekly volume', () => {
    const a = buildPlan(input(strong)), b = buildPlan(input({ ...strong, longRuns: true })), total = (p: Plan) => p.weeks.reduce((s, w) => s + w.km, 0);
    expect(over30(b)).toBeGreaterThanOrEqual(7); expect(Math.max(...blocks(b))).toBeGreaterThan(18); expect(Math.abs(total(a) / total(b) - 1)).toBeLessThan(0.02);
  });
  it.each([{ injuryFrequency: 'Often' }, { weeklyKm: '55' }, { runDays: 4 }, { level: 'Intermediate' }] as Partial<Draft>[])('does not give the elite version to %o', (x) => expect(tierOf(input({ ...strong, longRuns: true, ...x }).setup.profile)).not.toBe('elite'));
  it('lets a beginner get further than the first weeks', () => {
    const x: Partial<Draft> = { level: 'Beginner', raceTime: '55:00', raceDistance: '10 km', mode: 'Just finish a race', weeklyKm: '25', runDays: 4 }, top = (y: Partial<Draft> = {}) => Math.max(...buildPlan(input({ ...x, ...y })).weeks.slice(0, -1).map((w) => w.km));
    expect(top()).toBeGreaterThan(33); expect(top({ injuryFrequency: 'Often' })).toBeLessThan(30);
  });
});
describe('week by week', () => {
  const i = input(), start = i.setup.profile.planStart, monday = (n: number) => addDays(start, n * 7);
  it('follows the outline when everything is run', () => {
    const today = monday(3), p = buildPlan({ ...i, runs: obey(i, today), today });
    expect(p.weeks.map((w) => w.km)).toEqual(buildPlan(i).weeks.map((w) => w.km));
  });
  it('does not chase missed runs', () => {
    const runs = obey(i, monday(2)).filter((r) => r.day < monday(1) || r.day > addDays(monday(1), 3)), p = buildPlan({ ...i, runs, today: monday(2) });
    expect(p.weeks[2]!.km).toBeLessThan(buildPlan(i).weeks[2]!.km);
    expect(broken({ ...i, runs }, p).filter((b) => !b.includes('average'))).toEqual([]);
  });
  it('comes back gently after a long break', () => {
    const p = buildPlan({ ...i, runs: obey(i, monday(2)), today: monday(7) });
    expect(p.weeks[7]!.km).toBeLessThanOrEqual(21); expect(p.weeks[7]!.km).toBeGreaterThan(8);
  });
  it('keeps saved weeks as they were', () => {
    const p = buildPlan(i), saved = toSave({ ...p.weeks[0]!, approved: true }), q = buildPlan({ ...i, weeks: [saved], setup: fromDraft(draft({ runDays: 3 }), NOW)!, today: monday(1) });
    expect(q.weeks[0]!.sessions).toEqual(saved.sessions); expect(runsIn(q.weeks[1]!.sessions)).toBe(3);
  });
  it('slows down when easy running feels hard', () => {
    const runs = obey(i, monday(6)).map((r) => (r.day >= monday(5) ? { ...r, effort: 8 } : r)), p = buildPlan({ ...i, runs, today: monday(6) });
    expect(p.weeks[6]!.sessions.filter((s) => s.type === 'hard').length).toBe(1);
  });
  it.each([['stop', 8], ['pain', 5]] as const)('eases the next week at %s', (state, pain) => {
    const today = addDays(monday(5), 3), runs = [...obey(i, today), run(today, 5, { pain, area: 'Calf' })], p = buildPlan({ ...i, runs, today }), next = p.weeks[6]!;
    expect(p.health.state).toBe(state);
    expect(next.sessions.some((s) => s.type === 'hard')).toBe(false);
    if (state === 'stop') expect(next.km).toBe(0);
    else { expect(next.km).toBeLessThan(0.55 * p.weeks[4]!.km); expect(next.sessions.find((s) => s.km)).toMatchObject({ name: 'Test jog', cond: true }); expect(next.sessions.some((s) => s.strength)).toBe(false); }
  });
  it('rewrites only what is left of a week', () => {
    const a = input(), all = obey(a, monday(6));
    for (const seed of SEEDS.slice(0, 200)) {
      const b = input({ ...anyone(seed), mode: 'Get fitter', planStart: a.setup.profile.planStart }), today = addDays(monday(5), seed % 7), runs = all.filter((r) => r.day < today);
      const old = buildPlan({ ...a, runs, today }).weeks[5]!, fresh = buildPlan({ ...b, runs, today }).weeks[5]!, w = rewriteRest(old, fresh, runs, today);
      for (let d = 0; d < 7; d++) { if (addDays(old.monday, d) < today) expect(w.sessions[d]).toEqual(old.sessions[d]); if (d) expect(isLoad(w.sessions[d]!) && isLoad(w.sessions[d - 1]!)).toBe(false); }
      expect(split(w.sessions).km).toBeLessThanOrEqual(Math.max(old.km, fresh.km) + 0.1);
    }
  });
});
