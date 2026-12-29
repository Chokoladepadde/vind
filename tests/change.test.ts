import { describe, expect, it } from 'vitest';
import { REASONS, canChange, expectedKm, moves, options, timesFor } from '../src/core/change';
import { read, tally } from '../src/core/coach';
import { type Input, buildPlan, runsIn } from '../src/core/plan';
import { type Draft, fromDraft } from '../src/core/profile';
import { type Session, hardKm, isLoad, minutes } from '../src/core/sessions';
import { DAYS, addDays, daysBetween } from '../src/core/time';
import { NOW, draft } from './sample';

const at = (today: string, x: Partial<Draft> = {}, more: Partial<Input> = {}): Input => ({ setup: fromDraft(draft(x), NOW)!, weeks: [], runs: [], reports: [], today, ...more });
const START = '2027-01-11', day = (w: number, d = 0) => addDays(START, w * 7 + d);
const PEOPLE: Partial<Draft>[] = [{}, { runDays: 7, weeklyKm: '80', difficulty: 'Challenging', strengthDays: 2 }, { runDays: 3, weeklyKm: '15', raceDistance: 'Not sure', nonstop: 'Under 10 min', level: 'Beginner', mode: 'Just finish a race', goalDistance: '10 km' }, { runDays: 4, weeklyKm: '30', mode: 'Get fitter', strengthDays: 3 }, { runDays: 5, weeklyKm: '60', goalDistance: '10 km', goalTime: '44:00' }];
/** Someone who has run everything until the start of week k. */
const fit = (k: number, x?: Partial<Draft>): Input => { const p = buildPlan(at(START, x)); return at(day(k), x, { runs: p.weeks.slice(0, k).flatMap((w, a) => w.sessions.flatMap((s, d) => (s.km ? [{ id: `${a}-${d}`, at: '', day: day(a, d), km: s.km, seconds: null, effort: 3, pain: 0, area: null, note: '' }] : []))) }); };
/** Every day of every week, for a few very different runners. */
function each(f: (i: Input, p: ReturnType<typeof buildPlan>, k: number, d: number, s: Session) => void) {
  for (const x of PEOPLE) { const n = buildPlan(at(START, x)).weeks.length; for (let k = 0; k < n; k++) { const i = fit(k, x), p = buildPlan(i); for (let d = 0; d < 7; d++) if (canChange(p, i, day(k, d))) f(i, p, k, d, p.weeks[k]!.sessions[d]!); } }
}
describe('alternatives', () => {
  it('are never longer or harder than the plan, and always add up', () => {
    let hard = 0;
    each((i, p, k, d, s) => {
      for (const reason of REASONS) {
        if (reason === 'Move to another day') continue;
        for (const min of reason === 'Less time' ? [...timesFor(s), 5] : [0]) {
          const list = options(p.weeks[k]!, d, reason, i, p.paces, min);
          expect(list.length).toBeLessThanOrEqual(3); if (s.km) expect(list.at(-1)!.to.type).toBe('rest'); else expect(list).toEqual([]);
          for (const { to, km, week } of list) {
            if (to.type === 'hard') hard++;
            expect(to.km).toBeLessThanOrEqual(s.km); expect(hardKm(to)).toBeLessThanOrEqual(hardKm(s) + 1e-9); expect(km).toBeLessThanOrEqual(expectedKm(p.weeks[k]!, i));
            expect(to.km === s.km && to.name === s.name).toBe(false); expect(JSON.stringify(to)).not.toMatch(/NaN|undefined/);
            if (to.km) { expect(Math.abs(to.steps.reduce((a, x) => a + x.km, 0) - to.km)).toBeLessThan(0.06); expect(to.km).toBeGreaterThanOrEqual(2); if (min) expect(minutes(to)).toBeLessThanOrEqual(min + 0.5); } else expect(to.strength).toBe(false);
            week.sessions.forEach((o, n) => { if (n !== d) expect(o).toBe(p.weeks[k]!.sessions[n]); });
          }
        }
      }
    });
    expect(hard).toBeGreaterThan(150);
  });
  it('keep the purpose of a hard day', () => {
    const k = buildPlan(at(START, PEOPLE[1])).weeks.findIndex((w) => w.sessions.some((s) => /^Threshold [3-9]/.test(s.name))), i = fit(k, PEOPLE[1]), p = buildPlan(i), w = p.weeks[k]!, d = w.sessions.findIndex((s) => /^Threshold/.test(s.name)), s = w.sessions[d]!, kind = 'Threshold';
    expect(options(w, d, 'Tired', i, p.paces).map((o) => [o.to.type, o.lost])).toEqual([['easy', 1], ['hard', 0], ['rest', 1]]);
    expect(options(w, d, 'Tired', i, p.paces)[1]!.to.name.split(' ')[0]).toBe(kind);
    expect(options(w, d, 'Not feeling it', i, p.paces)[0]!.to.name).toBe('Progression run');
    expect(options(w, d, 'Less time', i, p.paces, timesFor(s).at(-1)!)[0]!.to.name.split(' ')[0]).toBe(kind);
  });
});
describe('moving', () => {
  it('swaps two days, says when it is a bad idea, and never puts strength before a hard day', () => {
    let warned = 0, fine = 0;
    each((i, p, k, d) => {
      const w = p.weeks[k]!, sort = (ss: Session[]) => ss.map((s) => s.name + s.km).sort(), next = p.weeks[k + 1]?.sessions[0];
      for (const m of moves(w, d, i, p)) {
        const ss = m.week.sessions; expect(sort(ss)).toEqual(sort(w.sessions));
        const row = [...ss, next].filter(Boolean) as Session[], clash = row.some((s, n) => n && isLoad(s) && isLoad(row[n - 1]!) && s.type !== 'race');
        if (clash) expect(m.warn).not.toBeNull();
        m.warn ? warned++ : fine++;
        row.forEach((s, n) => { if (n && isLoad(s)) expect(row[n - 1]!.strength).toBe(false); });
      }
    });
    expect(warned).toBeGreaterThan(50); expect(fine).toBeGreaterThan(50);
  });
  it('offers only days ahead that are not logged, safe ones first', () => {
    const run = { id: 'a', at: '', day: day(5, 3), km: 5, seconds: null, effort: 3, pain: 0, area: null, note: '' }, i = at(day(5, 2), PEOPLE[1], { runs: [run] }), p = buildPlan(i), all = moves(p.weeks[5]!, 2, i, p);
    expect(all.map((m) => m.d).sort()).toEqual([4, 5, 6]); expect(all.findIndex((m) => m.warn) === -1 || all.slice(all.findIndex((m) => m.warn)).every((m) => m.warn)).toBe(true);
  });
  it('tells when a day is not a usual running day', () => {
    const x = { availableDays: DAYS.filter((q) => q !== 'Mon'), longRunDay: 'Sun' as const }, i = at(day(5), x), p = buildPlan(i), w = p.weeks[5]!, d = w.sessions.findIndex((s) => s.type === 'easy');
    expect(moves(w, d, i, p).find((m) => m.d === 0)!.note).toMatch(/Monday is not one of your usual/);
  });
});
describe('when a session can be changed', () => {
  it('not in the past, not on race day, not while hurt', () => {
    const i = at(day(5, 2)), p = buildPlan(i); expect([1, 2, 6, 7].map((d) => canChange(p, i, day(5, d)))).toEqual([false, true, true, false]);
    const hurt = { ...i, reports: [{ id: 'x', at: day(5, 2), day: day(5, 2), kind: 'pain' as const, pain: 5, area: 'Calf' as const }] }; expect(canChange(buildPlan(hurt), hurt, day(5, 2))).toBe(false);
    const race = at('2027-05-16'), q = buildPlan(race); expect(canChange(q, race, '2027-05-16')).toBe(false);
  });
  it('counts an agreed rest day as agreed, but two of them keep the wind where it is', () => {
    const i = at(day(5), PEOPLE[1]), p = buildPlan(i); let w = p.weeks[5]! as Parameters<typeof tally>[0]; const verdicts: string[] = [];
    for (const d of [0, 1]) {
      w = options({ ...p.weeks[5]!, ...w }, w.sessions.findIndex((s, n) => n >= d && s.type === 'easy'), 'Tired', i, p.paces).at(-1)!.week;
      const runs = w.sessions.flatMap((s, n) => (s.km ? [{ id: `${n}`, at: '', day: day(5, n), km: s.km, seconds: null, effort: 3, pain: 0, area: null, note: '' }] : [])), t = tally(w, { runs, reports: [], today: day(5, 6) });
      expect(t.missed).toBe(0); expect(t.ran).toBe(runsIn(w.sessions)); verdicts.push(t.verdict);
    }
    expect(verdicts).toEqual(['up', 'shelter']);
  });
  it('withdraws nothing it should not: a small change leaves next week readable', () => {
    const i = at(day(5, 2), PEOPLE[1]), p = buildPlan(i), w = options(p.weeks[5]!, 2, 'Tired', i, p.paces)[0]!.week, { next } = read({ ...i, weeks: [w] });
    expect(next!.week.km).toBeGreaterThan(20); expect(daysBetween(day(5), next!.week.monday)).toBe(7);
  });
});
