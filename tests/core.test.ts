import { describe, expect, it } from 'vitest';
import { type TimeGoal, isKnown, likelyRange, raceTime, realityCheck, verdict } from '../src/core/forecast';
import { emptyDraft, fromDraft, nextStart, problem, toDraft, weeksInPlan, type Draft, type Setup } from '../src/core/profile';
import { addDays, daysBetween, formatTime, isDate, nextMonday, parseNumber, parseTime, today, weekday } from '../src/core/time';
import { fromRows, toRows } from '../src/data/rows';
import { NOW, draft } from './sample';

const setup = (x: Partial<Draft> = {}) => fromDraft(draft(x), NOW)!;
const aimed = (x: Partial<Draft> = {}) => { const s = setup(x), p = s.profile; if (s.goal.mode !== 'A target time' || !isKnown(p)) throw new Error(); return { goal: s.goal as TimeGoal, profile: p }; };
const back = (s: Setup) => { const { p, g } = toRows(s); return fromRows({ ...p, weekly_km: String(p.weekly_km) }, { ...g, km: g.km === null ? null : String(g.km) }); };

describe('time', () => {
  it('reads times strictly', () => {
    expect(['45:00', '1:30:00', ' 3:30:00 ', '95:00'].map(parseTime)).toEqual([2700, 5400, 12600, 5700]);
    expect(['', 'abc', '3', '1:60', '1:75:00', '1:2:3', '-1:00', '0:00', '1:30:00:1'].map(parseTime)).toEqual(Array(9).fill(null));
  });
  it('writes times, also across a rounding edge', () => expect([59.6, 2700, 3599.7, 5400].map(formatTime)).toEqual(['1:00', '45:00', '1:00:00', '1:30:00']));
  it('reads numbers with comma or point', () => expect(['50', '21,1', '0', 'x', '1.2.3'].map(parseNumber)).toEqual([50, 21.1, null, null, null]));
  it('counts days across summer time', () => {
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect([weekday(NOW), nextMonday(NOW), nextMonday('2027-01-04')]).toEqual(['Wed', '2027-01-11', '2027-01-11']);
    expect([weeksInPlan('2027-01-11', '2027-05-16'), weeksInPlan('2027-01-13', '2027-05-15')]).toEqual([18, 18]);
    expect(today(new Date(2027, 0, 6, 23, 59))).toBe(NOW);
    expect([isDate('2027-02-30'), isDate('2028-02-29'), isDate('')]).toEqual([false, true, false]);
  });
});
describe('setup', () => {
  it('starts incomplete and never guesses personal answers', () => {
    expect(fromDraft(emptyDraft(NOW), NOW)).toBeNull();
    expect((['goal', 'level', 'form', 'injury', 'week', 'tracking'] as const).every((s) => problem(s, emptyDraft(NOW), NOW))).toBe(true);
  });
  it('survives a trip through draft and database rows', () => {
    for (const x of [{}, { mode: 'Just finish a race', raceDate: '' }, { mode: 'Get fitter', raceDistance: 'Not sure', nonstop: 'Under 10 min', weeklyKm: '0' }] as const) {
      const s = setup(x);
      expect(fromDraft(toDraft(s), NOW)).toEqual(s);
      expect(back(s)).toEqual(s);
    }
  });
  it('catches mistakes', () => {
    expect(problem('goal', draft({ date: '2027-02-02' }), NOW)).toMatch(/four weeks/);
    expect(problem('goal', draft({ date: '2027-02-03' }), NOW)).toBeNull();
    expect(problem('goal', draft({ goalTime: '20:00' }), NOW)).toMatch(/per km/);
    expect(problem('goal', draft({ goalDistance: 'Other', goalKm: '16,1', goalTime: '1:10:00' }), NOW)).toBeNull();
    expect(problem('week', draft({ availableDays: ['Mon', 'Sun'] }), NOW)).toMatch(/at least 5/);
    expect(problem('week', draft({ runDays: 2, availableDays: ['Mon', 'Tue'] }), NOW)).toMatch(/long run/);
    expect(problem('form', draft({ raceDistance: 'Not sure', raceTime: '' }), NOW)).toMatch(/without stopping/);
    expect(problem('form', draft({ raceDate: '2027-02-01' }), NOW)).toMatch(/passed/);
    expect(problem('plan', draft({ planStart: '2027-05-01' }), NOW)).toMatch(/four weeks/);
  });
});
describe('forecast', () => {
  it('returns the race itself at the same distance', () => expect(raceTime(aimed().profile, 21.0975)).toBe(5700));
  it('matches the agreed reference: 1:30:00 at 75 km a week is 3:08:02', () =>
    expect(formatTime(raceTime({ raceDistance: 'Half marathon', raceSeconds: 5400, weeklyKm: 75 }, 42.195))).toBe('3:08:02'));
  it('gives more endurance to higher volume, up to 80 km', () => {
    const t = (weeklyKm: number) => raceTime({ ...aimed().profile, weeklyKm }, 42.195);
    expect(t(40)).toBeGreaterThan(t(60)); expect(t(80)).toBe(t(120));
  });
  it('blocks an unrealistic goal and suggests one that passes', () => {
    const s = aimed({ goalTime: '2:50:00' }), r = realityCheck(s.goal, s.profile, NOW);
    expect(r.ok).toBe(false);
    expect(realityCheck({ ...s.goal, seconds: r.suggested }, s.profile, NOW).ok).toBe(true);
    expect(r.suggested % 60).toBe(0);
  });
  it('allows less improvement when the race is close', () => {
    const { goal, profile } = aimed();
    expect(realityCheck({ ...goal, date: '2027-02-10' }, profile, NOW).best).toBeGreaterThan(realityCheck(goal, profile, NOW).best);
  });
  it('explains the gap in words', () => {
    expect([-600, -60, 60, 300].map((x) => verdict(12000, 12000 + x).short)).toEqual(['Ahead', 'On track', 'Close', '5:00 to go']);
    expect(likelyRange(11282)).toBe('3:06 to 3:10');
  });
});
describe('the next plan', () => {
  const race = (km: number) => ({ race: 'R', date: '2027-05-09', km, course: 'Flat' as const });
  it('waits two easy weeks after a marathon, one after a half', () => {
    expect([42.195, 21.0975, 10].map((km) => nextStart(race(km), '2027-05-10'))).toEqual(['2027-05-24', '2027-05-17', '2027-05-17']);
  });
  it('never starts in the past', () => expect(nextStart(race(42.195), '2027-07-01')).toBe('2027-07-05'));
});
