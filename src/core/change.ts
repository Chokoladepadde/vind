import { resting } from './coach';
import { type Input, type Plan, type Week, type WeekPlan, loggedOn } from './plan';
import { raceOf } from './profile';
import { type Paces, type Session, type Step, easy, hardKm, isLoad, long, minutes, r1, rest, step } from './sessions';
import { DAYS, FULL_DAY, addDays, daysBetween } from './time';

// Changing one session. The runner gives a reason and gets up to three alternatives, or moves the session to another day.
// An alternative is never longer or harder than what was planned, so the limits of the week still hold.
export const REASONS = ['Tired', 'Less time', 'Not feeling it', 'Move to another day'] as const;
export type Reason = (typeof REASONS)[number];

/** Only days that are still ahead this week. While someone is hurt or ill the week is already optional, and pain decides. */
export function canChange(plan: Plan, i: Pick<Input, 'runs' | 'today'>, day: string): boolean {
  const w = plan.finished ? undefined : plan.weeks[plan.now];
  if (!w || w.closed || resting(plan.health) || day < i.today || day < w.monday || day > addDays(w.monday, 6)) return false;
  return !loggedOn(i.runs, day).length && w.sessions[daysBetween(w.monday, day)]!.type !== 'race';
}
/** What the week is expected to end at: logged km, and planned km for the days ahead. */
export const expectedKm = (w: WeekPlan, i: Pick<Input, 'runs' | 'today'>): number => r1(w.sessions.reduce((a, s, d) => {
  const day = addDays(w.monday, d), done = loggedOn(i.runs, day).reduce((x, r) => x + r.km, 0);
  return a + (done || (day >= i.today ? s.km : 0));
}, 0));

// ---------- smaller versions of a session ----------
const half = (x: number) => Math.floor(x * 2 + 1e-9) / 2;
const total = (steps: Step[]) => r1(steps.reduce((a, x) => a + x.km, 0));
const off = (): Session => rest('Recover. The missed kilometres are not moved, and strength is off too.');
/** The same session, shorter. Only for sessions with one steady part. */
const resized = (s: Session, km: number, why: string, name = s.name): Session => ({ ...s, name, why, km: r1(km), steps: [{ ...s.steps[0]!, km: r1(km) }] });
/** Smaller versions of a hard session with the same purpose, biggest first: fewer repeats, or a shorter fast part. */
function smaller(s: Session): Session[] {
  const warm = s.steps[0]!, cool = s.steps[s.steps.length - 1]!, fast = s.steps.filter((x) => x.lvl > 3), jog = s.steps.find((x) => x.label.startsWith('Jog')), one = fast[0]!, N = fast.length, timed = s.name.startsWith('Fartlek'), out: Session[] = [];
  if (warm === one || cool === one) return [];
  const sizes: [number, number][] = N > 1 ? Array.from({ length: N }, (_, k): [number, number] => [N - k, one.km]) : Array.from({ length: Math.floor(one.km) }, (_, k): [number, number] => [1, Math.floor(one.km) - k]);
  for (const [n, r] of sizes) {
    if (timed ? n < 4 : n * r < 2) continue;
    for (const [w, c] of [[warm.km, cool.km], [Math.min(warm.km, 2), Math.min(cool.km, 1)], [Math.min(warm.km, 1.5), Math.min(cool.km, 1)]] as const) {
      const steps: Step[] = [{ ...warm, km: w }];
      for (let k = 0; k < n; k++) { if (k && jog) steps.push(jog); steps.push({ ...one, km: r }); }
      steps.push({ ...cool, km: c });
      out.push({ ...s, name: `${s.name.replace(/ \d.*$/, '')} ${timed ? `${n} × 1 min` : n > 1 ? `${n} × ${r} km` : `${r} km`}`, km: total(steps), steps });
    }
  }
  return out;
}
/** No repeats to count: starts easy and ends strong, with less hard running than was planned. */
function progression(s: Session, P: Paces): Session | null {
  const hard = half(hardKm(s) * 0.7), strong = half(hard * 0.4), steady = hard - strong, calm = r1(Math.floor(s.km) - hard);
  if (strong < 0.5 || steady < 1 || calm < 2) return null;
  const steps = [step(P, 'easy', calm), step(P, 'mp', steady, 'Steady'), step(P, 'thr', strong, 'Strong')];
  return { ...s, type: 'hard', kind: 'mp', name: 'Progression run', pace: P.known ? `${P.text.easy.split('-')[1]} to ${P.text.thr.split('-')[0]}` : 'Easy to strong', why: 'Less structure. No repeats to count.', km: total(steps), steps };
}

// ---------- alternatives ----------
export interface Option { to: Session; /** The whole week with it */ week: WeekPlan; km: number; /** Hard days and long runs that disappear */ lost: number }
/** Times worth asking about: the three longest that are shorter than the session. */
export const timesFor = (s: Session): number[] => [15, 20, 30, 45, 60, 75, 90, 120, 150].filter((m) => m < minutes(s) - 2).slice(-3);
export function options(w: WeekPlan, d: number, reason: Exclude<Reason, 'Move to another day'>, i: Pick<Input, 'runs' | 'today'>, P: Paces, min = 0): Option[] {
  const s = w.sessions[d]!, like = w.sessions.find((x) => x.type === 'easy' && x.kind === 'easy') ?? easy(P, 5), out: (Session | null | undefined)[] = [];
  const calm = (km: number, why: string) => (km >= 2 ? { ...resized(like, Math.max(2, half(km)), why), cond: undefined, strength: s.strength } : null);
  const plain = s.type === 'long' && s.steps.length > 1 ? { ...long(P, s.km), strength: s.strength } : s, cut = (km: number, why: string) => (km >= 2 ? resized(plain, half(km), why, s.type === 'long' ? 'Shorter long run' : plain.name) : null);
  if (!s.km) return [];
  if (reason === 'Less time') {
    const fits = (sec: number) => (min * 60) / sec;
    if (s.type === 'hard') { const x = smaller(s).filter((o) => minutes(o) <= min).sort((a, b) => hardKm(b) - hardKm(a) || b.km - a.km)[0]; out.push(x && { ...x, why: 'Keeps the purpose of the day in the time you have.' }); }
    if (s.type === 'long') out.push(fits(plain.steps[0]!.sec) >= s.km * 0.5 ? cut(fits(plain.steps[0]!.sec), 'Keeps as much of the endurance as you have time for.') : null);
    out.push(s.type === 'easy' ? cut(fits(s.steps[0]!.sec), 'The same easy run in the time you have.') : out.some(Boolean) && s.type === 'long' ? null : calm(Math.min(s.km, fits(like.steps[0]!.sec)), 'Simple, and it fits your time.'));
  } else if (s.type === 'hard') {
    const less = smaller(s).filter((o) => hardKm(o) <= hardKm(s) * 0.7 + 1e-9).sort((a, b) => hardKm(b) - hardKm(a) || b.km - a.km)[0];
    if (reason === 'Tired') out.push(calm(s.km * 0.65, 'Keeps you moving without extra strain.'), less && { ...less, why: 'The same purpose with less hard running.' });
    else out.push(progression(s, P), calm(s.km * 0.85, 'Leave the watch alone and enjoy it.'));
  } else if (s.type === 'long') {
    if (reason === 'Not feeling it' && plain !== s) out.push({ ...plain, why: 'The same distance, all of it easy.' });
    out.push(cut(s.km * 0.75, 'Keeps most of the endurance.'), calm(s.km * 0.5, 'A normal easy run instead.'));
  } else out.push(cut(s.km * 0.6, 'Short and easy. Still a run.'));
  const loads = (ss: Session[]) => ss.filter(isLoad).length, seen = new Set<string>();
  const pick = out.filter((x): x is Session => !!x && (x.km < s.km || (x.km === s.km && hardKm(x) < hardKm(s))) && !seen.has(x.name + x.km) && !!seen.add(x.name + x.km)).slice(0, 2);
  return [...pick, off()] // a day off is always one of the answers
    .map((to) => { const week = { ...w, sessions: w.sessions.map((x, k) => (k === d ? to : x)) }; return { to, week, km: expectedKm(week, i), lost: loads(w.sessions) - loads(week.sessions) }; });
}

// ---------- moving: two days swap sessions ----------
export interface Move { d: number; /** What the first day becomes */ back: Session; week: WeekPlan; /** Why it is not a good idea */ warn: string | null; note: string | null }
export function moves(w: Week, d: number, i: Input, plan: Plan): Move[] {
  const race = raceOf(i.setup.goal), prev = plan.weeks[w.i - 1]?.sessions[6], next = plan.weeks[w.i + 1]?.sessions[0], name = (k: number) => (k < 0 ? 'last Sunday' : k > 6 ? 'next Monday' : FULL_DAY[DAYS[k]!]);
  const at = (ss: Session[], k: number) => (k < 0 ? prev : k > 6 ? next : ss[k]), load = (s?: Session) => !!s && isLoad(s), early = (ss: Session[]) => ss.map((s, k) => s.strength && load(at(ss, k + 1)) && !(w.sessions[k]!.strength && load(at(w.sessions, k + 1))));
  return DAYS.map((_, k) => k).filter((k) => k !== d && canChange(plan, i, addDays(w.monday, k)) && (w.sessions[k]!.km > 0 || w.sessions[d]!.km > 0)).map((k): Move => {
    const swap = (ss: Session[]) => ss.map((s, x) => (x === d ? ss[k]! : x === k ? ss[d]! : s)), whole = swap(w.sessions), stay = whole.map((s, x) => ({ ...s, strength: w.sessions[x]!.strength }));
    // Strength follows its session, or keeps its day, or is left out: never the day before a hard day
    let sessions = whole, note: string | null = null;
    if (early(whole).some(Boolean)) { if (!early(stay).some(Boolean)) sessions = stay; else { const bad = early(whole); sessions = whole.map((s, x) => (bad[x] ? { ...s, strength: false } : s)); note = 'Strength is left out, so it does not fall the day before a hard day.'; } }
    let warn: string | null = null;
    for (const x of [d, k]) {
      const s = sessions[x]!, near = [x - 1, x + 1].find((y) => load(s) && load(at(sessions, y))), left = race ? daysBetween(addDays(w.monday, x), race.date) : 99;
      if (load(s) && left >= 0 && left < (s.type === 'long' ? 6 : 3)) warn = 'Not recommended: too close to the race.';
      else if (near !== undefined) warn ??= `Not recommended: hard days in a row, ${near < x ? `${name(near)} and ${name(x)}` : `${name(x)} and ${name(near)}`}.`;
      if (s.km && !i.setup.profile.availableDays.includes(DAYS[x]!)) note = `${FULL_DAY[DAYS[x]!]} is not one of your usual running days.${note ? ` ${note}` : ''}`;
    }
    return { d: k, back: sessions[d]!, week: { ...w, sessions }, warn, note };
  }).sort((a, b) => +!!a.warn - +!!b.warn || Math.abs(a.d - d) - Math.abs(b.d - d));
}
