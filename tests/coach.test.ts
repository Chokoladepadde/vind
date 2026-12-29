import { describe, expect, it } from 'vitest';
import { applied, climb, comment, levelNow, longNote, read, suggestion, tally, toStore, waiting } from '../src/core/coach';
import { type Input, type WeekPlan, buildPlan, runsIn, toSave } from '../src/core/plan';
import { type Draft, fromDraft } from '../src/core/profile';
import { type Report, type Run, healthOn } from '../src/core/runner';
import { isLoad } from '../src/core/sessions';
import { addDays } from '../src/core/time';
import { NOW, draft } from './sample';

let n = 0;
const START = '2027-01-11', mon = (k: number, d = 0) => addDays(START, k * 7 + d);
const run = (day: string, km: number, x: Partial<Run> = {}): Run => ({ id: `r${++n}`, at: `${day}T10:00:00Z`, day, km, seconds: null, effort: 3, pain: 0, area: null, note: '', ...x });
const say = (day: string, kind: Report['kind'], pain: number | null = null, at = 'T12:00:00Z'): Report => ({ id: `e${++n}`, at: day + at, day, kind, pain, area: pain ? 'Calf' : null });
const setup = (x: Partial<Draft> = {}) => fromDraft(draft(x), NOW)!;
/** A runner who has used the app every day until `today`, and run what was planned except on the skipped days. */
const known = new Map<string, Input>(); // each day builds on the one before, so earlier days are remembered
function lived(today: string, skip: string[] = [], close = true): Input {
  const key = (d: string) => `${d} ${skip.filter((x) => x < d)} ${close}`, hit = known.get(key(today)); if (hit) return hit;
  let i: Input = { setup: setup(), weeks: [], runs: [], reports: [], today: START }, from = START;
  for (let d = addDays(today, -1); d > START; d = addDays(d, -1)) { const h = known.get(key(d)); if (h) { i = h; from = d; break; } }
  for (let day = from; day < today; day = addDays(day, 1)) {
    i = { ...i, today: day }; const add = toStore(i); i = { ...i, weeks: [...i.weeks.filter((w) => !add.some((a) => a.monday === w.monday)), ...add] };
    const p = buildPlan(i), w = p.weeks[p.now]!, d = (Date.parse(day) - Date.parse(w.monday)) / 864e5, s = w.sessions[d]!;
    if (s.km && !skip.includes(day)) i = { ...i, runs: [...i.runs, run(day, s.km)] };
    if (d === 6 && close) i = { ...i, weeks: i.weeks.map((x) => (x.monday === w.monday ? { ...x, closed: true } : x)) };
  }
  i = { ...i, today }; const add = toStore(i);
  i = { ...i, weeks: [...i.weeks.filter((w) => !add.some((a) => a.monday === w.monday)), ...add] };
  known.set(key(today), i); return i;
}
describe('health', () => {
  const of = (runs: Run[], reports: Report[], day = mon(0, 5)) => healthOn(runs, reports, day).state;
  it('follows what the runner reports, in order', () => {
    expect(of([], [say(mon(0), 'pain', 5)])).toBe('pain');
    expect(of([], [say(mon(0), 'pain', 2)])).toBe('ok');
    expect(of([], [say(mon(0), 'pain', 5), say(mon(0, 2), 'pain', 0)])).toBe('return');
    expect(of([run(mon(0, 3), 4)], [say(mon(0), 'pain', 5), say(mon(0, 2), 'pain', 0)])).toBe('back');
    expect(of([run(mon(0, 3), 4)], [say(mon(0), 'pain', 5)], mon(1, 5))).toBe('ok');
    expect(of([], [say(mon(0), 'sick')])).toBe('sick'); expect(of([], [say(mon(0), 'sick'), say(mon(0, 1), 'well')])).toBe('return');
  });
  it('lets nothing but a clearance lift a stop', () => {
    const bad = say(mon(0), 'pain', 8);
    expect(of([run(mon(0, 1), 5)], [bad, say(mon(0, 1), 'pain', 0), say(mon(0, 2), 'pain', 2)])).toBe('stop');
    expect(of([], [bad, say(mon(0, 3), 'cleared')])).toBe('return');
  });
});
describe('tailwind', () => {
  it('climbs one level a week, and two weeks for each of the top levels', () => {
    let s = { l: 0, p: 0 }; const seen = Array.from({ length: 12 }, () => (s = climb(s, 'up')).l);
    expect(seen).toEqual([1, 2, 3, 4, 5, 5, 6, 6, 7, 7, 8, 8]);
    expect(climb({ l: 1, p: 0 }, 'down').l).toBe(1); expect(climb({ l: 6, p: 1 }, 'down')).toEqual({ l: 5, p: 0 });
  });
  it('counts weeks as they went', () => {
    expect(levelNow(...both(lived(mon(3)))).now.l).toBe(3);
    const two = lived(mon(3), [mon(1, 1), mon(1, 2), mon(1, 3)]); expect(levelNow(...both(two)).now.l).toBe(1 + 0 + 1);
    expect(levelNow(...both(lived(mon(3), [mon(1, 1)]))).now.l).toBe(3);
    // forgetting to open the app on Sunday makes no difference
    expect(levelNow(...both(lived(mon(3), [], false))).now.l).toBe(3);
  });
  it('lets a run move to another day, and protects someone who is hurt', () => {
    const i = lived(mon(1), [mon(0, 1), mon(0, 2)]), w = i.weeks.find((x) => x.monday === mon(0))!;
    expect(tally(w, i)).toMatchObject({ missed: 2, verdict: 'down' });
    expect(tally(w, { ...i, runs: [...i.runs, run(mon(0, 5), 8)] })).toMatchObject({ missed: 1, verdict: 'up' });
    expect(tally(w, { ...i, reports: [say(mon(0, 1), 'pain', 5)] }).verdict).toBe('shelter');
  });
});
const both = (i: Input) => [buildPlan(i), i] as const;

describe('pain in the middle of a week', () => {
  it.each([['pain', 5], ['stop', 8]] as const)('suggests an easier week at %s, and asks only once', (state, p) => {
    for (let d = 0; d < 7; d++) {
      const day = mon(5, d), i = lived(day), hurt = { ...i, reports: [say(day, 'pain', p)] }, { plan } = read(hurt), w = plan.weeks[5]!;
      expect(plan.health.state).toBe(state); expect(waiting(w, plan.health)).toBe(true);
      const c = suggestion(w, plan.health, hurt, plan.paces), after = applied(w, c, plan.health.cause!);
      after.sessions.forEach((s, k) => { if (k < d) expect(s).toBe(w.sessions[k]); else { expect(s.type).not.toBe('hard'); expect(s.strength).toBe(false); if (s.km) expect(s.cond).toBe(true); if (state === 'stop') expect(s.km).toBe(0); } });
      expect(waiting(after, plan.health)).toBe(false); expect(after.runs0).toBe(w.runs0);
    }
  });
  it('starts again with a test jog when the pain is gone', () => {
    const day = mon(5, 2), i = { ...lived(day, [mon(5), mon(5, 1)]), reports: [say(mon(5), 'pain', 5), say(day, 'pain', 0)] }, { plan } = read(i), c = suggestion(plan.weeks[5]!, plan.health, i, plan.paces);
    expect(c[0]!.to.name).toBe('Test jog'); expect(c.every((x) => x.to.type !== 'hard')).toBe(true);
  });
  it('only softens today at mild pain', () => {
    const i = { ...lived(mon(5, 2)), reports: [say(mon(5, 2), 'pain', 2)] }, { plan } = read(i);
    expect(suggestion(plan.weeks[5]!, plan.health, i, plan.paces).map((c) => [c.d, c.to.type])).toEqual([[2, 'easy']]);
  });
});
describe('next week', () => {
  const approve = (i: Input): Input => { const w: WeekPlan = { ...toSave(read(i).next!.week), approved: true }; return { ...i, weeks: [...i.weeks.filter((x) => x.monday !== w.monday), w] }; };
  it('explains itself and can be approved', () => {
    const i = lived(mon(4, 6)), a = read(i).next!, b = read(approve(i)).next!;
    expect(a.why.length).toBeGreaterThanOrEqual(2); expect(read(lived(mon(2, 6))).next!.why.map((w) => w[0]).join()).toMatch(/Long run goes from/); expect([a.approved, b.approved, b.stale]).toEqual([false, true, false]);
    expect(b.week.sessions).toEqual(a.week.sessions); expect(toStore(approve(i))).toEqual([]);
  });
  it('withdraws the approval when the runner gets hurt', () => {
    const i = approve(lived(mon(4, 6))), hurt = { ...i, reports: [say(mon(4, 6), 'pain', 5)] }, r = read(hurt).next!;
    expect([r.approved, r.stale]).toEqual([false, true]); expect(r.week.sessions.some((s) => s.type === 'hard')).toBe(false);
    const [w] = toStore(hurt); expect(w).toMatchObject({ monday: mon(5), approved: false }); 
    const later = { ...hurt, weeks: [...hurt.weeks.filter((x) => x.monday !== w!.monday), w!] };
    expect(toStore(later)).toEqual([]); expect(buildPlan({ ...later, today: mon(5) }).weeks[5]!.sessions).toEqual(w!.sessions);
  });
  it('is made even if nobody opened the app', () => { const i = lived(mon(2)), later = { ...i, today: mon(4, 2) }; expect(toStore(later).map((w) => w.monday)).toEqual([mon(3), mon(4)]); });
  it('is on hold after severe pain', () => { const i = { ...lived(mon(4, 3)), reports: [say(mon(4, 3), 'pain', 8)] }, r = read(i).next!; expect(runsIn(r.week.sessions)).toBe(0); expect(r.why[0]![0]).toMatch(/No running/); });
  it('never puts two hard days together across Sunday, in any state', () => {
    for (let d = 0; d < 7; d++) for (const p of [0, 3, 5]) { const i = { ...lived(mon(5, d)), reports: p ? [say(mon(5, d), 'pain', p)] : [] }, w = read(i).plan.weeks, days = [...w[5]!.sessions, ...w[6]!.sessions]; days.forEach((s, k) => k && expect(isLoad(s) && isLoad(days[k - 1]!)).toBe(false)); }
  });
});
it('says when the plan cannot reach the race distance', () => {
  const s = setup({ mode: 'Just finish a race', weeklyKm: '20', runDays: 3 }), p = buildPlan({ setup: s, weeks: [], runs: [], reports: [], today: NOW });
  expect(longNote(s, p)).toMatch(/longest run in this plan is/); expect(longNote(setup({ mode: 'Get fitter' }), p)).toBeNull();
});
it('comments on a run without inventing anything', () => {
  const w = buildPlan({ setup: setup(), weeks: [], runs: [], reports: [], today: NOW }).weeks[5]!, easy = w.sessions.find((s) => s.type === 'easy')!, hard = w.sessions.find((s) => s.type === 'hard')!;
  expect(comment(easy, [run(NOW, easy.km)])).toBe('Easy, as planned.'); expect(comment(easy, [run(NOW, easy.km, { effort: 7 })])).toMatch(/gave it 7/);
  expect(comment(hard, [run(NOW, 3, { effort: 7 })])).toMatch(/still counts/); expect(comment(hard, [run(NOW, hard.km, { pain: 5, area: 'Achilles' })])).toMatch(/achilles matters more/i);
});
