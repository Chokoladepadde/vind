import { raceTime, isKnown } from './forecast';
import type { Level, Profile } from './profile';
import { formatTime } from './time';

// One session: what it is, how far, and the steps it is made of. Every number comes from here, never from a language model.
export type Type = 'rest' | 'easy' | 'hard' | 'long' | 'race';
export type Kind = 'rest' | 'rec' | 'easy' | 'long' | 'mp' | 'thr';
export type Zone = 'rec' | 'easy' | 'long' | 'mp' | 'thr' | 'int' | 'race';
export interface Step { km: number; lvl: 1 | 2 | 3 | 4 | 5; label: string; pace: string; sec: number }
export interface Session { type: Type; kind: Kind; name: string; km: number; pace: string; why: string; steps: Step[]; strength: boolean; /** only if the runner is pain-free, so it can never be missed */ cond?: boolean }
export interface Paces { known: boolean; sec: Record<Zone, number>; text: Record<Zone, string> }

export const r1 = (x: number) => Math.round(x * 10) / 10;
export const minutes = (s: Session) => Math.round(s.steps.reduce((a, x) => a + x.km * x.sec, 0) / 60);
export const isLoad = (s: Session) => s.km > 0 && (s.type === 'hard' || s.type === 'long' || s.type === 'race');

// A guess at speed, only used to estimate how long a session takes when no race time is known. Never shown as a pace.
const GUESS: Record<Level, number> = { Beginner: 400, Intermediate: 340, Advanced: 295, Competitive: 255 };
const WORDS: Record<Zone, string> = { rec: 'Very easy', easy: 'Easy, you can talk', long: 'Relaxed', mp: 'Steady', thr: 'Comfortably hard', int: 'Hard but controlled', race: 'Steady' };
/**
 * Paces from current form, never from the goal. Threshold is the pace of a race that takes one hour.
 * The easy zones are multiples of it. Slower runners get less spread, because their easy running is closer to their race pace.
 */
export function paces(p: Profile, raceKm: number | null): Paces {
  const known = isKnown(p);
  let thr = GUESS[p.level], int = thr * 0.94, mp = thr * 1.1, race = mp;
  if (known) {
    let km = 12; // solve for the distance covered in an hour
    for (let i = 0; i < 40; i++) km *= (3600 / raceTime(p, km)) ** 0.9;
    thr = 3600 / km; int = raceTime(p, 5) / 5; mp = raceTime(p, 42.195) / 42.195; race = raceKm ? raceTime(p, raceKm) / raceKm : mp;
  }
  const t = Math.min(1, Math.max(0, (thr - 220) / 180)), mix = (a: number, b: number) => a + (b - a) * t;
  const zone = (lo: number, hi: number): [number, number] => [Math.max(thr * mix(lo, lo - 0.14), mp * 1.02), Math.max(thr * mix(hi, hi - 0.14), mp * 1.1)];
  const near = (s: number, w: number): [number, number] => [s * (1 - w), s * (1 + w)];
  const wide: Record<Zone, [number, number]> = { rec: zone(1.43, 1.55), easy: zone(1.32, 1.42), long: zone(1.23, 1.34), mp: near(mp, 0.01), thr: near(thr, 0.01), int: near(int, 0.01), race: near(race, 0.01) };
  const five = (s: number) => Math.round(s / 5) * 5;
  const sec = {} as Paces['sec'], text = {} as Paces['text'];
  for (const z of Object.keys(wide) as Zone[]) {
    const [a, b] = wide[z], soft = z === 'rec' || z === 'easy' || z === 'long';
    sec[z] = (a + b) / 2;
    text[z] = !known ? WORDS[z] : soft ? `${formatTime(five(a))}-${formatTime(five(b))}` : `${formatTime(a)}-${formatTime(b)}`;
  }
  return { known, sec, text };
}

export const LVL: Record<Zone, Step['lvl']> = { rec: 1, easy: 2, long: 2, mp: 4, thr: 5, int: 5, race: 4 };
const LABEL: Record<Zone, string> = { rec: 'Very easy', easy: 'Easy', long: 'Easy', mp: 'Marathon pace', thr: 'Threshold', int: 'Fast', race: 'Race pace' };
export const step = (P: Paces, z: Zone, km: number, label = LABEL[z], pace = P.text[z]): Step => ({ km: r1(km), lvl: LVL[z], label, pace, sec: P.sec[z] });
const make = (type: Type, kind: Kind, name: string, pace: string, why: string, steps: Step[]): Session => ({ type, kind, name, pace, why, steps, km: r1(steps.reduce((a, s) => a + s.km, 0)), strength: false });

export const rest = (why = 'Recover. This is when your body gets stronger.'): Session => make('rest', 'rest', 'Rest day', '', why, []);
export const easy = (P: Paces, km: number, why = 'Builds volume without adding fatigue.', walk = ''): Session => make('easy', 'easy', walk ? 'Run and walk' : 'Easy run', walk || P.text.easy, why, [step(P, 'easy', km, walk ? 'Run and walk' : undefined, walk || undefined)]);
export const recovery = (P: Paces, km: number, name = 'Recovery run', why = 'Loosens up tired legs. Skip it if they are heavy.'): Session => make('easy', 'rec', name, P.text.rec, why, [step(P, 'rec', km)]);
/** Short, very easy, and the rest of the week depends on it. */
export const testJog = (P: Paces, usualLong: number): Session => ({ ...recovery(P, usualLong < 7 ? 2 : 4, 'Test jog', 'Only if it is pain-free. Stop if it hurts.'), cond: true });
export function long(P: Paces, km: number, fast = 0, walk = '', zone: 'mp' | 'race' = 'mp', name = 'Long run'): Session {
  if (!fast) return make('long', 'long', name, walk || P.text.long, 'Endurance. Keep it relaxed to the end.', [step(P, 'long', km, walk ? 'Run and walk' : undefined, walk || undefined)]);
  const end = km >= 12 ? 2 : 1, label = LABEL[zone].toLowerCase();
  return make('long', 'long', `Long run, ${fast} km at ${label}`, P.text.long, 'Practises your race effort on tired legs. This is the closest you get to the race in training.', [step(P, 'long', km - fast - end), step(P, zone, fast), step(P, 'easy', end)]);
}
/** Warm-up, repeats with easy jogging between them, cool-down. */
export function repeats(P: Paces, z: 'thr' | 'int' | 'race' | 'mp', n: number, r: number, wu: number, cd: number, name: string, why: string, label?: string): Session {
  const jogMin = 2, jog = Math.max(0.1, r1((jogMin * 60) / P.sec.rec)), steps = [step(P, 'easy', wu, 'Warm up')];
  for (let i = 0; i < n; i++) { if (i) steps.push(step(P, 'rec', jog, `Jog ${jogMin} min`)); steps.push(step(P, z, r, label)); }
  steps.push(step(P, 'easy', cd, 'Cool down'));
  return make('hard', z === 'mp' || z === 'race' ? 'mp' : 'thr', n > 1 ? `${name} ${n} × ${r} km` : `${name} ${r} km`, P.text[z], why, steps);
}
export function fartlek(P: Paces, n: number, wu: number, cd: number): Session {
  const fast = 60 / P.sec.int, slow = 60 / P.sec.rec, steps = [step(P, 'easy', wu, 'Warm up')];
  for (let i = 0; i < n; i++) { if (i) steps.push({ ...step(P, 'rec', 0.2, 'Jog 1 min'), km: slow }); steps.push({ ...step(P, 'int', 0.2, 'Fast 1 min'), km: fast }); }
  steps.push(step(P, 'easy', cd, 'Cool down'));
  return make('hard', 'thr', `Fartlek ${n} × 1 min`, P.text.int, 'Short, fast minutes wake up your legs without wearing them out.', steps);
}
export const hardKm = (s: Session) => s.steps.reduce((a, x) => a + (x.lvl > 3 ? x.km : 0), 0);
/** Where the kilometres of a week go. The long run counts as one. `fast` is the part of it that is hard. */
export function split(ss: Session[]) {
  const sum = (f: (s: Session) => number) => r1(ss.reduce((a, s) => a + f(s), 0));
  const km = sum((s) => s.km), l = sum((s) => (s.type === 'long' || s.type === 'race' ? s.km : 0)), h = sum((s) => (s.type === 'hard' ? hardKm(s) : 0));
  return { km, long: l, fast: sum((s) => (s.type === 'long' ? hardKm(s) : 0)), hard: h, easy: r1(km - l - h) };
}
