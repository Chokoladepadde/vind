import { type Profile, type Setup, raceOf, weeksInPlan } from './profile';
import { type Health, type Report, type Run, healthOn } from './runner';
import { type Paces, type Session, easy, fartlek, isLoad, long, paces, r1, recovery, repeats, rest, step, testJog } from './sessions';
import { DAYS, addDays, daysBetween, formatPace, mondayOf } from './time';

// The plan is calculated from the setup, the weeks already saved and what the runner has logged. Same input, same plan.
// Rules are from the project brief. Numbers marked "assumption" are ours, chosen to be cautious.
export type PhaseName = 'Base Building' | 'Strength & Threshold' | 'Peak Volume' | 'Race Speed' | 'Speed' | 'Taper & Race Prep';
export interface WeekPlan { monday: string; phase: PhaseName; light: boolean; sessions: Session[]; /** Runs when the week was made, before anything was eased */ runs0: number; /** What the easier version answers: the id of a report or run, or 'auto' when the week was written that way */ eased: string | null; closed: boolean; approved: boolean }
export interface Week extends WeekPlan { i: number; saved: boolean; /** Planned km */ km: number; /** Logged km */ done: number }
export interface Phase { name: PhaseName; from: number; to: number; focus: string }
export interface Input { setup: Setup; weeks: WeekPlan[]; runs: Run[]; reports: Report[]; today: string }
export interface Plan { weeks: Week[]; phases: Phase[]; /** Index of this week. Below 0 before the start, past the end when finished */ now: number; paces: Paces; health: Health; finished: boolean; longest: number }

const GROWTH = { Steady: 0.03, Gradual: 0.05, Progressive: 0.07 }; // assumption: per loading week
const PEAK = { Steady: 1.1, Gradual: 1.25, Progressive: 1.4 };     // assumption: highest week against today's
const START_MIN = 8;                                                // someone who runs 0 km has to start somewhere
const LIGHT = 0.8, FEW_RUNS: Record<number, number> = { 2: 0.55, 3: 0.385 };
const plainShare = (runs: number) => FEW_RUNS[Math.max(2, runs)] ?? 0.35;
/** The long run a runner should reach before the race, even with few km a week. Assumption. Null when the race needs no extra. */
const reachFor = (km: number | null) => (!km || km <= 7 ? null : km <= 12 ? 8 : km <= 25 ? 16 : 22);
/** The long run's largest share of the week. 35%, or more with two or three runs, where 35% is not arithmetically possible.
 *  With few km a week it may be up to 45%, but only until the long run is long enough for the race. Not for runners who are often injured. */
export function longShare(runs: number, km: number, raceKm: number | null, often: boolean): number {
  const plain = plainShare(runs), reach = often ? null : reachFor(raceKm);
  return reach && km > 0 ? Math.max(plain, Math.min(0.45, reach / km)) : plain;
}
const longCap = (km: number | null, tier: Tier) => (!km ? 20 : km <= 12 ? 18 : km <= 25 ? (tier === 'elite' ? 28 : 24) : km <= 43 ? (tier === 'elite' ? 36 : 34) : 40);
const isMarathon = (km: number | null) => km !== null && Math.abs(km - 42.195) < 0.1;
/** How much a runner can take. The pattern follows published plans for each group, see plan-comparison.md. The limits between the groups are assumptions.
 *  careful: new or often injured. trained: most runners. expert: Advanced or Competitive with volume behind them. elite: an expert who asked for many long runs. */
export type Tier = 'careful' | 'trained' | 'expert' | 'elite';
export function tierOf(p: Profile): Tier {
  if (p.level === 'Beginner' || p.nonstop === 'Under 10 min' || p.injuryFrequency === 'Often') return 'careful';
  if (p.level === 'Intermediate' || p.weeklyKm < 50 || p.runDays < 5) return 'trained';
  return p.longRuns && p.weeklyKm >= 60 ? 'elite' : 'expert';
}
/** Marathon pace is easier than threshold, so a kilometre of it counts for less in the 20% of hard running, and least for those used to it. Not for careful runners, and not for shorter races, where race pace is close to threshold. */
export const raceWeight = (tier: Tier, raceKm: number | null) => (!isMarathon(raceKm) || tier === 'careful' ? 1 : tier === 'trained' ? 0.75 : 0.6);
/** Hard kilometres as they count in the 20%. */
export const strain = (s: Session, weight: number) => s.steps.reduce((a, x) => a + (x.lvl > 4 ? x.km : x.lvl > 3 ? x.km * weight : 0), 0);
/** Marathon pace inside one long run: the longest block, and its largest share of the week and of the run. */
const BLOCK: Record<Tier, [km: number, week: number, run: number]> = { careful: [10, 0.11, 0.45], trained: [14, 0.15, 0.5], expert: [18, 0.19, 0.67], elite: [22, 0.22, 0.7] };
const enoughFor = (km: number | null) => (!km ? 20 : km <= 6 ? 20 : km <= 12 ? 25 : km <= 25 ? 35 : km <= 43 ? 50 : 60); // assumption
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const kmOf = (ss: Session[]) => r1(sum(ss.map((s) => s.km)));
export const runsIn = (ss: Session[]) => ss.filter((s) => s.km > 0).length;
export const loggedOn = (runs: Run[], day: string) => runs.filter((r) => r.day === day);
export const kmBetween = (runs: Run[], from: string, to: string) => r1(sum(runs.filter((r) => r.day >= from && r.day <= to).map((r) => r.km)));

/** The most a week may hold: 10% above the average of the last four. At very low volume 10% is a few hundred metres, so there up to 2 km is allowed. */
export const capFor = (avg: number, base: number) => Math.max(avg * 1.1, avg < 20 ? avg + 2 : 0, base * 0.4);
/** A planned lighter week normally pulls that average down. With one every third week a runner on 25 km would never get further.
 *  So for a runner who has fewer km than the race asks for, it counts as the full week it replaces. Not for runners who are often injured. */
export const fullWeek = (km: number, light: boolean, p: Profile, raceKm: number | null) => (light && p.injuryFrequency !== 'Often' && km / LIGHT < enoughFor(raceKm) ? km / LIGHT : km);

// ---------- the shape of a week: which days are long, hard, easy and rest ----------
export interface Shape { long: number; hard: number[]; run: number[]; drop: number[] }
const near = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7) === 1; // also across Sunday and Monday
export function shape(p: Pick<Profile, 'availableDays' | 'longRunDay' | 'runDays'>, want: number): Shape {
  const L = DAYS.indexOf(p.longRunDay), open = p.availableDays.map((d) => DAYS.indexOf(d)).filter((d) => d !== L);
  const off = (d: number) => (d - L + 7) % 7; // days after the long run
  for (let n = want; n >= 0; n--) {
    let best: { cost: number; run: number[]; hard: number[] } | null = null;
    for (let m = 0; m < 1 << open.length; m++) {
      const pick = open.filter((_, i) => m & (1 << i));
      if (pick.length !== p.runDays - 1) continue;
      for (let h = 0; h < 1 << pick.length; h++) {
        const hard = pick.filter((_, i) => h & (1 << i)).sort((a, b) => off(a) - off(b));
        if (hard.length !== n || hard.some((x) => near(x, L) || hard.some((y) => near(x, y)))) continue;
        const run = [L, ...pick], free = [1, 2, 3, 4, 5, 6].filter((o) => !run.some((d) => off(d) === o)), aim = n === 2 ? [3, 5] : [3];
        const gaps = [...run.map(off), 7].sort((a, b) => a - b), jump = sum(gaps.slice(1).map((g, i) => (g - gaps[i]!) ** 2));
        const cost = jump + sum(hard.map((x, i) => Math.abs(off(x) - aim[i]!))) * 0.6 - (free.includes(1) ? 0.5 : 0) - (free.includes(6) ? 0.2 : 0);
        if (!best || cost < best.cost - 1e-9) best = { cost, run, hard };
      }
    }
    if (best) {
      const { run, hard } = best, easyDays = run.filter((d) => d !== L && !hard.includes(d));
      return { long: L, hard: [...hard].sort((a, b) => Math.abs(off(a) - 3) - Math.abs(off(b) - 3)), run, drop: easyDays.sort((a, b) => [9, 0, 5, 4, 3, 2, 1][off(a)]! - [9, 0, 5, 4, 3, 2, 1][off(b)]!) };
    }
  }
  return { long: L, hard: [], run: [L], drop: [] };
}
export function hardPerWeek(p: Profile): number {
  if (p.difficulty === 'Comfortable' || p.injuryFrequency === 'Often') return 1;
  return p.runDays >= (p.difficulty === 'Challenging' ? 4 : 5) ? 2 : 1;
}

// ---------- phases ----------
const FOCUS: Record<PhaseName, string> = { 'Base Building': 'easy running, week after week', 'Strength & Threshold': 'holding a hard pace for longer', 'Peak Volume': 'long runs with race effort', 'Race Speed': 'the pace you race at', Speed: 'short, fast repeats', 'Taper & Race Prep': 'fresh legs on race day' };
export function phasesOf(setup: Setup, today: string): Phase[] {
  const race = raceOf(setup.goal), start = setup.profile.planStart, mk = (name: PhaseName, from: number, to: number): Phase => ({ name, from, to, focus: name === 'Base Building' && (tierOf(setup.profile) === 'expert' || tierOf(setup.profile) === 'elite') ? 'volume, and the first threshold work' : FOCUS[name] });
  if (!race) { // no end date: blocks of four weeks, always at least two blocks ahead
    const blocks = Math.floor(Math.max(0, daysBetween(mondayOf(start), today)) / 28) + 3, turn: PhaseName[] = ['Speed', 'Base Building', 'Strength & Threshold'];
    return Array.from({ length: blocks }, (_, b) => mk(b === 0 ? 'Base Building' : turn[(b + 1) % 3]!, b * 4, b * 4 + 4));
  }
  const n = weeksInPlan(start, race.date), taper = race.km > 30 && n >= 12 ? 3 : 2, pre = Math.max(1, n - taper);
  const a = Math.max(1, Math.round(pre * 0.25)), b = Math.min(pre, a + Math.max(1, Math.round(pre * 0.44)));
  return [mk('Base Building', 0, a), mk('Strength & Threshold', a, b), mk(race.km <= 12 ? 'Race Speed' : 'Peak Volume', b, pre), mk('Taper & Race Prep', pre, n)].filter((x) => x.to > x.from);
}

// ---------- one hard session ----------
type Recipe = 'fartlek' | 'thr' | 'int' | 'race' | 'opener';
/** The largest session of a kind that stays within the hard kilometres left and is no longer than the long run. Null when there is no room for a useful one. */
function hardSession(P: Paces, what: Recipe, budget: number, vol: number, raceKm: number | null, longest = 99, most1 = 10, mostRace = 14, weight = 1): Session | null {
  const wu = vol < 25 ? 1.5 : vol < 45 ? 2 : 3, cd = vol < 25 ? 1 : 2, z = what === 'race' || what === 'opener' ? 'race' : what === 'int' ? 'int' : 'thr';
  if (what === 'fartlek') { const n = Math.min(most1, Math.floor(budget / (60 / P.sec.int)), Math.floor((longest - wu - cd) / (60 / P.sec.int + 60 / P.sec.rec))); return n >= 4 ? fartlek(P, n, wu, cd) : null; }
  const marathon = isMarathon(raceKm), name = z === 'thr' ? 'Threshold' : z === 'int' ? 'Intervals' : marathon ? 'Marathon pace' : 'Race pace';
  const why = what === 'opener' ? 'A short reminder of race effort. You should finish wanting more.' : z === 'thr' ? 'Raises the pace you can hold for a long time.' : z === 'int' ? 'Works on your speed and how much oxygen you can use.' : 'Makes your race effort feel familiar.';
  if (z === 'race' && raceKm && raceKm > 15 && what !== 'opener') { const km = Math.floor(Math.min(budget / weight, mostRace, longest - wu - cd)); return km >= 3 ? repeats(P, 'race', 1, km, wu, cd, name, why, name) : null; }
  const [lo, hi, most, maxN] = what === 'opener' ? [1.5, 5, 9, 3] : z === 'thr' ? [5, 12.5, 36, 5] : [1.8, 4.6, 24, 8]; // minutes per repeat, minutes in all, repeats
  let best: [number, number, number] | null = null;
  for (const r of [0.4, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3]) for (let n = z === 'thr' || what === 'opener' ? 2 : 4; n <= maxN; n++) {
    const min = (r * P.sec[z]) / 60, all = n * r;
    if (min < lo || min > hi || min * n > most || all > budget || wu + cd + all + ((n - 1) * 120) / P.sec.rec > longest) continue;
    const score = all + r * 0.2;
    if (!best || score > best[2]) best = [n, r, score];
  }
  return best && repeats(P, z, best[0], best[1], wu, cd, what === 'opener' ? 'Race opener' : name, why, z === 'race' ? name : undefined);
}

// ---------- one week ----------
interface Ctx { p: Profile; P: Paces; raceKm: number | null; raceDate: string | null; raceName: string; goalPace: string; monday: string; i: number; phase: Phase; light: boolean; target: number; cap: number; prevLong: number; maxHard: number; mode: 'normal' | 'back' | 'gentle' | 'hold'; shape: Shape; tier: Tier; /** Weeks of full training still to come before the taper. Even: the long run has race effort in it. Odd: it is long and easy */ ahead: number }
const walkText = (p: Profile, i: number, isLong: boolean) => p.nonstop === 'Under 10 min' ? (i < 4 ? 'Run 2 min, walk 1 min' : i < 8 ? 'Run 5 min, walk 1 min' : '') : p.nonstop === '10-30 min' && isLong && i < 6 ? 'Run 8 min, walk 1 min' : '';
function recipes(c: Ctx, w: number): Recipe[] {
  const strong = c.tier === 'expert' || c.tier === 'elite';
  const short = c.raceKm !== null && c.raceKm <= 12, far = c.raceKm !== null && c.raceKm > 15;
  switch (c.phase.name) {
    case 'Base Building': return strong && w > 0 ? ['thr', 'fartlek'] : ['fartlek', 'fartlek'];
    case 'Strength & Threshold': return [w % 3 === 2 ? 'int' : 'thr', far ? 'race' : short ? 'int' : 'fartlek'];
    case 'Peak Volume': return [strong ? (w % 3 === 2 ? 'int' : 'thr') : w % 2 ? 'int' : 'thr', 'race'];
    case 'Race Speed': return ['int', w % 2 ? 'race' : 'thr'];
    case 'Speed': return ['int', 'thr'];
    case 'Taper & Race Prep': return [far ? 'race' : 'int', 'thr'];
  }
}
function buildWeek(c: Ctx): Session[] {
  const { P, p } = c, out: Session[] = DAYS.map(() => rest()), date = (d: number) => addDays(c.monday, d);
  const toRace = (d: number) => (c.raceDate ? daysBetween(date(d), c.raceDate) : 999), isRaceWeek = toRace(6) <= 0;
  const open = (d: number) => date(d) >= p.planStart && toRace(d) > 0;
  if (isRaceWeek) for (let d = 0; d < 7; d++) if (toRace(d) === 0) out[d] = { type: 'race', kind: 'mp', name: c.raceName, km: r1(c.raceKm!), pace: c.goalPace, why: 'This is what you trained for. Start calmly.', strength: false, steps: [{ ...step(P, 'race', c.raceKm!, 'Race', c.goalPace), km: r1(c.raceKm!) }] };
  if (c.mode === 'hold') return out;
  const days = c.shape.run.filter(open).sort((a, b) => a - b), partial = c.shape.run.some((d) => date(d) < p.planStart), target = partial ? (c.target * days.length) / c.shape.run.length : c.target, cap = Math.max(partial ? target : c.cap, 0);
  if (!days.length || target < 2) return out;
  const u = target < 30 ? 0.5 : 1, down = (x: number) => Math.floor(x / u + 1e-9) * u, least = target < 20 ? 2 : 3, w = c.i - c.phase.from;
  const gentle = c.mode === 'gentle', slow = P.sec.long;

  // Long run. Moved or left out when it would fall too close to the race
  let L: number | null = isRaceWeek || partial || !days.includes(c.shape.long) ? null : c.shape.long;
  if (L !== null && toRace(L) < 6) L = days.find((d) => toRace(d) >= 7 && !c.shape.hard.includes(d) && d > 0) ?? null;
  // Hard sessions. None the day beside another hard day or the long run, none in the last two days before the race
  const bans = (d: number) => toRace(d) < 3 || (L !== null && near(d, L));
  const beginner = p.level === 'Beginner' || p.nonstop === 'Under 10 min';
  const strong = c.tier === 'expert' || c.tier === 'elite', marathon = isMarathon(c.raceKm), weight42 = raceWeight(c.tier, c.raceKm), early = c.phase.name === 'Taper & Race Prep' && toRace(6) > 13;
  let nHard = gentle || partial || target < 12 ? 0 : c.phase.name === 'Base Building' ? (beginner ? 0 : strong && w > 0 && !c.light && c.mode === 'normal' ? c.maxHard : 1) : strong && early && c.mode === 'normal' ? c.maxHard : c.light || c.phase.name === 'Taper & Race Prep' || c.mode === 'back' ? 1 : c.maxHard;
  if (beginner && (c.light || isRaceWeek)) nHard = 0;
  const far = c.raceKm !== null && c.raceKm > 15;
  const fastLong = L !== null && far && !beginner && (c.phase.name === 'Peak Volume' || (strong && marathon && c.phase.name === 'Strength & Threshold')) && !c.light && c.mode === 'normal' && c.ahead % 2 === 0 && nHard > 0 && c.maxHard === hardPerWeek(p); // not when easy running has felt hard
  const budget = 0.2 * target, prog = c.light ? 0.7 : 0.8 + 0.2 * Math.min(1, w / Math.max(1, c.phase.to - c.phase.from - 1));
  let hardDays = c.shape.hard.filter((d) => days.includes(d) && !bans(d)).slice(0, fastLong ? nHard - 1 : nHard);
  if (isRaceWeek && nHard) hardDays = days.filter((d) => toRace(d) >= 3 && toRace(d) <= 5 && !(d === 0 && [c.shape.long, ...c.shape.hard].includes(6))).slice(-1);

  const runs = days.length, often = p.injuryFrequency === 'Often', plain = plainShare(L === null ? 9 : runs), share = longShare(L === null ? 9 : runs, target, c.raceKm, often);
  let longKm = 0, fast = 0;
  // Before a marathon the longest runs come every other week, at most four of 30 km or more. Elite runners keep them every week for the last three months
  const wave = c.phase.name === 'Taper & Race Prep' ? (early ? 26 : 20) : c.light ? 26 : c.tier === 'elite' ? (c.ahead > 11 ? 30 : 99) : c.ahead % 2 === 0 ? 28 : c.ahead > 7 ? 28 : 99, [mostFast, ofWeek, ofRun] = BLOCK[c.tier];
  if (L !== null) {
    const calm = c.light || c.phase.name === 'Base Building' || c.phase.name === 'Taper & Race Prep', aim = share < 0.36 ? (early ? 0.29 : c.phase.name === 'Taper & Race Prep' ? 0.26 : c.tier === 'elite' && far ? (calm ? 0.32 : 0.35) : calm ? 0.3 : 0.34) : calm ? Math.max(plain, Math.min(share, 0.35)) : share;
    longKm = down(Math.min(target * aim, longCap(c.raceKm, c.tier), marathon ? wave : 99, (180 * 60) / slow, c.prevLong + 3, gentle ? c.prevLong * 0.6 : 99));
    if (longKm < least) longKm = Math.min(least, down(target * share));
    if (fastLong) {
      fast = Math.floor(marathon ? Math.min(Math.max(8, mostFast - c.ahead), target * ofWeek, (budget * 0.9) / weight42, longKm * ofRun) : Math.min(budget * (hardDays.length ? 0.55 : 0.9), longKm * 0.45));
      if (marathon && c.tier !== 'elite') longKm = Math.min(longKm, Math.max(22, Math.ceil(fast / ofRun)));
      if (fast < 3) fast = 0;
    }
  }
  const list = isRaceWeek ? (['opener'] as Recipe[]) : recipes(c, w);
  let left = budget - fast * weight42;
  hardDays.forEach((d, k) => {
    const s = hardSession(P, list[k]!, isRaceWeek ? Math.min(left, 3) : (left * prog) / (hardDays.length - k), target, c.raceKm, longKm || 99, 6 + 2 * Math.min(2, w), c.phase.name === 'Taper & Race Prep' ? (strong && early ? 10 : 8) : marathon && strong ? 12 : 14, weight42) ?? hardSession(P, 'fartlek', left / (hardDays.length - k), target, c.raceKm, longKm || 99);
    if (s) { out[d] = s; left -= strain(s, weight42); }
  });
  const put = () => { if (L !== null) out[L] = long(P, longKm, fast, walkText(p, c.i, true), Math.abs((c.raceKm ?? 0) - 42.195) < 0.1 ? 'mp' : 'race', gentle ? 'Easy long run' : 'Long run'); };
  put();

  // Easy running fills the rest. Fewer days when the runs would get too short
  const taken = () => sum(out.filter((s) => s.type !== 'race').map((s) => s.km)), after = L === null ? -1 : (L + 1) % 7, before = L === null ? -1 : (L + 6) % 7;
  let easyDays = days.filter((d) => out[d]!.type === 'rest' && !(isRaceWeek && toRace(d) === 2));
  const soft = (d: number) => runs >= 6 && (d === after || d === before), 
    // One medium-long run midweek for runners with the volume for it, the day after a hard session when that is possible
    plainDays = days.filter((d) => !hardDays.includes(d) && d !== L && !soft(d)), medium = strong && far && L !== null && !isRaceWeek && !gentle ? (plainDays.find((d) => hardDays.includes((d + 6) % 7)) ?? plainDays[0] ?? -1) : -1,
    weight = (d: number) => (soft(d) || (isRaceWeek && toRace(d) === 1) ? 0.55 : d === medium ? 1.5 : 1);
  const drop = [...c.shape.drop].filter((d) => easyDays.includes(d));
  for (;;) {
    const heavy = hardDays.find((d) => out[d]!.type === 'hard');
    if (heavy !== undefined && taken() > Math.min(target, cap) + 0.05) { out[heavy] = rest(); if (!isRaceWeek || toRace(heavy) !== 2) easyDays.push(heavy); continue; }
    const room = Math.min(target, cap) - taken(), all = sum(easyDays.map(weight));
    if (easyDays.length && Math.min(...easyDays.map((d) => (room * weight(d)) / all)) < least && (drop.length || easyDays.length > 1)) { const x = drop.shift() ?? easyDays[0]!; easyDays = easyDays.filter((d) => d !== x); continue; }
    if (easyDays.length === 1 && room < least) { // no room at all: shorten the hard session first
      const h = hardDays.find((d) => out[d]!.type === 'hard'); if (h !== undefined) { out[h] = rest(); easyDays.push(h); continue; }
      easyDays = [];
    }
    const most = longKm ? Math.max(least, target < 20 ? longKm : down(longKm * 0.85)) : 16;
    let spare = room; const kms = new Map<number, number>();
    [...easyDays].sort((a, b) => weight(a) - weight(b)).forEach((d, k, arr) => { const rest_ = sum(arr.slice(k).map(weight)), x = Math.max(least, Math.min(d === medium ? Math.min(most, c.tier === 'elite' ? 20 : 17) : most, down((spare * weight(d)) / rest_))); kms.set(d, x); spare -= x; });
    for (const d of [...easyDays].filter((x) => weight(x) >= 1 && x !== medium)) if (spare >= u && kms.get(d)! + u <= most) { kms.set(d, kms.get(d)! + u); spare -= u; }
    for (const d of easyDays) { const k = kms.get(d)!; out[d] = soft(d) ? recovery(P, k, d === before ? 'Short recovery run' : 'Recovery run', d === before ? 'Optional. Skip it if your legs are heavy.' : undefined) : d === medium && k >= 13 ? { ...easy(P, k, 'Endurance in the middle of the week. Easy all the way.'), name: 'Medium-long run' } : easy(P, k, isRaceWeek ? 'Keeps your legs moving while you rest.' : undefined, walkText(p, c.i, false)); }
    // The long run may not be more than its share of what the week really became
    const total = taken(), max = longShare(runsIn(out), total, c.raceKm, often) * total;
    if (L !== null && longKm > max + 1e-9 && longKm - u >= least && runsIn(out) > 1) { longKm -= u; if (fast > longKm * (marathon ? ofRun : 0.45)) fast = marathon && fast > 4 ? fast - 1 : 0; put(); for (const d of easyDays) out[d] = rest(); continue; }
    break;
  }
  // With few runs the week can end up smaller than hoped. The hard part must fit the real week
  const real = taken(), fastKm = sum(out.filter((s) => s.type !== 'race').map((s) => strain(s, weight42)));
  if (!isRaceWeek && fastKm > 0.2 * real + 0.5 && c.target > real + 0.5) return buildWeek({ ...c, target: real });
  if (gentle) { // the first run decides the rest
    const first = days.find((d) => out[d]!.km > 0);
    if (first !== undefined) out[first] = testJog(P, c.prevLong);
  }
  // Strength goes on hard days first, never the day before a hard day or the long run, and never in race week
  if (!gentle && !isRaceWeek) {
    const busy = [c.shape.long, ...c.shape.hard], ok = (d: number) => out[d]!.type !== 'long' && !isLoad(out[(d + 1) % 7]!) && !(d === 6 && busy.includes(0)) && date(d) >= p.planStart && toRace(d) > 7;
    const order = [0, 1, 2, 3, 4, 5, 6].filter(ok).sort((a, b) => rank(out[a]!) - rank(out[b]!));
    for (const d of order.slice(0, p.strengthDays)) out[d] = { ...out[d]!, strength: true };
  }
  return out;
}
const rank = (s: Session) => (s.type === 'hard' ? 0 : s.type === 'easy' ? 1 : 2);

// ---------- the whole plan ----------
export function buildPlan({ setup, weeks: saved, runs, reports, today }: Input): Plan {
  const { goal, profile: p } = setup, race = raceOf(goal), P = paces(p, race?.km ?? null), phases = phasesOf(setup, today), n = phases[phases.length - 1]!.to;
  const first = mondayOf(p.planStart), now = Math.floor(daysBetween(first, today) / 7), byMonday = new Map(saved.map((w) => [w.monday, w]));
  const base = Math.max(START_MIN, p.weeklyKm), room = p.extraMileage ? 0.1 : 0;
  const peak = Math.max(base * (PEAK[p.volume] + room), Math.min(enoughFor(race?.km ?? null), p.runDays * 12));
  const grow = GROWTH[p.volume] + (base < enoughFor(race?.km ?? null) ? 0.02 : 0);
  const every = p.injuryFrequency === 'Often' || p.level === 'Beginner' ? 3 : 4, maxHard = hardPerWeek(p), form = shape(p, maxHard), tier = tierOf(p);
  const goalPace = !race ? '' : goal.mode === 'A target time' ? formatPace(goal.seconds / race.km).replace(' /km', '') : P.known ? P.text.race : 'By feel';
  const partial = p.planStart > first, taperAt = race ? phases[phases.length - 1]!.from : n, out: Week[] = [];

  // What each week counts for when the next ones are sized: logged km when it is over, expected km while it runs, planned km ahead
  const load = (i: number): number => {
    const m = addDays(first, i * 7), end = addDays(m, 6), done = kmBetween(runs, m, end), w = out[i];
    if (i < 0) return done || base;
    if (i === 0 && partial) return Math.max(done, base);
    if (end < today || w?.closed) return done;
    if (m > today || !w) return w?.km ?? base;
    return r1(done + sum(w.sessions.filter((_, d) => addDays(m, d) >= today && !loggedOn(runs, addDays(m, d)).length).map((s) => s.km)));
  };
  const longest = (i: number): number => { // longest run of the four weeks before
    const seen = [1, 2, 3, 4].map((k) => { const m = addDays(first, (i - k) * 7), end = addDays(m, 6), w = out[i - k], ran = Math.max(0, ...runs.filter((r) => r.day >= m && r.day <= end).map((r) => r.km)); return end < today || !w ? ran : Math.max(ran, ...w.sessions.filter((s) => s.type !== 'race').map((s) => s.km)); });
    return Math.max(...seen, i <= 4 ? base * plainShare(p.runDays) * 0.9 : 0, 3);
  };
  const skip = partial ? 1 : 0, lightAt = (i: number) => i < taperAt - 1 && i - skip >= 0 && (i - skip + 1) % every === 0;
  const aheadOf = (i: number) => Array.from({ length: Math.max(0, taperAt - 1 - i) }, (_, k) => i + 1 + k).filter((x) => !lightAt(x)).length;
  let grown = 0;
  for (let i = 0; i < n; i++) {
    const monday = addDays(first, i * 7), phase = phases.find((x) => i < x.to)!, old = byMonday.get(monday), taper = i >= taperAt;
    const full = i - skip, light = old?.light ?? lightAt(i);
    const row = (w: WeekPlan, isSaved: boolean): void => { out.push({ ...w, i, saved: isSaved, km: kmOf(w.sessions), done: kmBetween(runs, monday, addDays(monday, 6)) }); };
    if (old) row(old, true);
    else {
      const recent = [1, 2, 3, 4].map((k) => load(i - k)), avg = sum(recent.map((km, k) => fullWeek(km, out[i - k - 1]?.light ?? false, p, race?.km ?? null))) / 4, top = Math.max(...recent), cap = capFor(avg, base);
      const usual = Math.max(top, base * 0.4), want = Math.min(peak, Math.max(base * (1 + grow) ** grown, base + grown * 0.8)), left = n - i; // left: 1 = race week
      let target = taper ? usual * (left === 1 ? 0.35 : left === 2 && n - taperAt === 3 ? 0.68 : left === 2 ? 0.65 : 0.8) : light ? Math.min(want, usual) * LIGHT : want;
      // Health and effort only shape the week that is about to be written. Later weeks are an outline
      let mode: Ctx['mode'] = 'normal', hard = maxHard;
      if (i <= now + 1) {
        const at = today < monday ? today : monday, h = healthOn(runs, reports, at).state, tired = highEffort(runs, addDays(monday, -7));
        mode = h === 'stop' ? 'hold' : h === 'pain' || h === 'sick' || h === 'return' ? 'gentle' : h === 'back' ? 'back' : 'normal';
        if (mode === 'gentle') target = Math.min(target, usual) * 0.45; else if (mode === 'back') target = Math.min(target, usual) * 0.67; else if (tired) { target = Math.min(target, avg); hard = 1; }
      }
      const c: Ctx = { p, P, raceKm: race?.km ?? null, raceDate: race?.date ?? null, raceName: race?.race ?? '', goalPace, monday, i, phase, light, target: Math.min(target, cap), cap, prevLong: longest(i), maxHard: hard, mode, shape: form, tier, ahead: aheadOf(i) };
      const sessions = buildWeek(c);
      row({ monday, phase: phase.name, light, sessions, runs0: runsIn(sessions), eased: mode === 'gentle' || mode === 'hold' ? 'auto' : null, closed: false, approved: false }, false);
    }
    if (!light && !taper && full >= 0) grown++;
  }
  const h = healthOn(runs, reports, today), longs = out.flatMap((w) => w.sessions.filter((s) => s.type === 'long').map((s) => s.km));
  return { weeks: out, phases, now, paces: P, health: h, finished: !!race && today > race.date, longest: Math.max(0, ...longs, ...runs.filter((r) => r.day >= p.planStart && r.day !== race?.date).map((r) => r.km)) };
}
/** Easy runs that felt moderate or harder in the week from this Monday. */
export function highEffort(runs: Run[], monday: string): boolean {
  const week = runs.filter((r) => r.effort !== null && r.day >= monday && r.day <= addDays(monday, 6));
  return week.length >= 3 && week.filter((r) => r.effort! >= 6).length > week.length / 2;
}
/** The saved form of a week, ready for the store. */
export const toSave = ({ monday, phase, light, sessions, runs0, eased, closed, approved }: WeekPlan): WeekPlan => ({ monday, phase, light, sessions, runs0, eased, closed, approved });
/** A new profile in the middle of a week: days that are over or logged stay, the rest is written again without breaking a rule. */
export function rewriteRest(old: WeekPlan, fresh: WeekPlan, runs: Run[], today: string): WeekPlan {
  const kept = (d: number) => addDays(old.monday, d) < today || loggedOn(runs, addDays(old.monday, d)).length > 0;
  const out = DAYS.map((_, d) => (kept(d) ? old : fresh).sessions[d]!), hadLong = out.some((s, d) => kept(d) && s.type === 'long');
  DAYS.forEach((_, d) => {
    const s = out[d]!;
    if (kept(d) || !isLoad(s) || s.type === 'race') return;
    if ((s.type === 'long' && hadLong) || (d > 0 && isLoad(out[d - 1]!)) || (d < 6 && isLoad(out[d + 1]!) && (kept(d + 1) || s.type === 'hard'))) out[d] = { ...fresh.sessions.find((x) => x.type === 'easy') ?? rest(), strength: false };
  });
  // Moving to a new profile must not add up to more than either version of the week
  const most = Math.max(kmOf(old.sessions), kmOf(fresh.sessions));
  for (let d = 6; d >= 0 && kmOf(out) > most + 0.05; d--) if (!kept(d) && out[d]!.type === 'easy' && out[d]!.km > 0) out[d] = rest();
  return { ...fresh, sessions: out, runs0: runsIn(out), eased: old.eased, closed: old.closed, approved: old.approved };
}
