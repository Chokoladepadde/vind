import { type Setup, raceOf } from './profile';
import { type Input, type Plan, type Week, type WeekPlan, buildPlan, highEffort, kmBetween, kmOf, loggedOn, rewriteRest, runsIn, toSave } from './plan';
import { type Health, type Run, type Where, hurtIn } from './runner';
import { type Paces, type Session, easy, isLoad, long, r1, rest, testJog } from './sessions';
import { DAYS, FULL_DAY, addDays, daysBetween } from './time';

// Everything the coach says about a week. The words are fixed here, and every number comes from the plan.
const low = (a: Where | null | undefined) => (!a || a === 'Other' ? 'body' : a.toLowerCase());
const cap1 = (t: string) => t[0]!.toUpperCase() + t.slice(1);

// ---------- Tailwind: one step per week, judged against the plan as it stood ----------
export const WIND = ['Calm', 'Light air', 'Light breeze', 'Gentle breeze', 'Moderate breeze', 'Fresh breeze', 'Strong breeze', 'Near gale', 'Gale'] as const;
export const TOP = 8;
export type Verdict = 'up' | 'shelter' | 'down';
export interface Level { l: number; p: number }
const need = (l: number) => (l >= 5 ? 2 : 1); // the top levels take two good weeks each
export const climb = ({ l, p }: Level, v: Verdict): Level => (v === 'up' ? (l === TOP ? { l, p: 0 } : p + 1 >= need(l) ? { l: l + 1, p: 0 } : { l, p: p + 1 }) : v === 'down' ? { l: Math.max(Math.min(1, l), l - 1), p: 0 } : { l, p });
export interface Tally { ran: number; missed: number; km: number; planned: number; verdict: Verdict; hurt: boolean }
/** Runs moved to another day still count. Runs that depended on being pain-free are never missed. */
export function tally(w: WeekPlan, i: Pick<Input, 'runs' | 'reports' | 'today'>): Tally {
  const days = DAYS.map((_, d) => addDays(w.monday, d)), ran = days.filter((d) => loggedOn(i.runs, d).length).length;
  const due = w.sessions.filter((s, d) => s.km > 0 && !s.cond && days[d]! <= i.today).length, spare = days.filter((d, k) => loggedOn(i.runs, d).length && !(w.sessions[k]!.km > 0 && !w.sessions[k]!.cond)).length;
  const open = w.sessions.filter((s, d) => s.km > 0 && !s.cond && days[d]! <= i.today && !loggedOn(i.runs, days[d]!).length).length;
  const missed = Math.min(due, Math.max(0, open - spare)), hurt = hurtIn(i.runs, i.reports, w.monday);
  const agreed = w.eased ? 0 : w.runs0 - Math.max(ran, runsIn(w.sessions)); // runs the runner swapped for rest
  const verdict: Verdict = w.runs0 > 0 && missed < 2 && agreed < 2 && ran >= w.runs0 / 2 ? 'up' : missed < 2 || hurt ? 'shelter' : 'down';
  return { ran, missed, km: kmBetween(i.runs, w.monday, days[6]!), planned: kmOf(w.sessions), verdict, hurt };
}
/** The level after every week that is over. `before` leaves out the last of them, to show what it changed. */
export function levelNow(plan: Plan, i: Input): { now: Level; before: Level } {
  const first = plan.weeks[0]?.monday ?? '9999', all = [...i.weeks.filter((w) => w.monday < first).sort((a, b) => a.monday.localeCompare(b.monday)), ...plan.weeks].filter((w) => w.closed || addDays(w.monday, 6) < i.today);
  let now: Level = { l: 0, p: 0 }, before = now;
  for (const w of all) { before = now; now = climb(now, tally(w, i).verdict); }
  return { now, before };
}
export const resting = (h: Health) => h.state !== 'ok' && h.state !== 'back';
export function windNext({ l, p }: Level, h: Health): string {
  const n = need(l) - p;
  return resting(h) ? 'Waits while you recover' : l === TOP ? 'Top level' : `${n} good week${n > 1 ? 's' : ''} to ${WIND[l + 1]!.toLowerCase()}`;
}
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
export function weekResult(w: WeekPlan, t: Tally, now: Level, before: Level): { title: string; text: string } {
  const name = WIND[now.l]!.toLowerCase(), same = now.l === before.l;
  if (t.verdict === 'up') return {
    title: before.l === TOP ? `The wind holds at ${name}` : same ? `Halfway to ${WIND[now.l + 1]!.toLowerCase()}` : `The wind picks up to ${name}`,
    text: w.eased ? 'You followed the easier plan. That took more discipline than running through it.' : t.hurt ? 'The runs are done, but your body comes first now. Next week starts easier.' : t.missed ? 'One run short, and that is fine. The week still counts.' : 'Every run done, and the hard days stayed apart. This is the work that holds up late in a race.',
  };
  if (t.verdict === 'shelter') return { title: t.hurt ? 'You are in shelter' : `The wind stays at ${name}`, text: t.hurt ? `You rested because you had to. Your wind stays at ${name} and is there when you come back.` : 'A quiet week. That costs nothing, and next week is a new chance.' };
  return { title: same ? `The wind stays at ${name}` : `The wind drops to ${name}`, text: `${NUM[t.missed]} runs were missed. We do not chase them. Next week fits what you ran.` };
}

// ---------- pain and illness: one suggestion for what is left of the week ----------
export interface Change { d: number; to: Session; was: Session; note: string }
/** Is there something new that this week has not been adjusted for? */
export const waiting = (w: WeekPlan, h: Health) => !!h.cause && h.state !== 'ok' && h.state !== 'back' && w.eased !== h.cause && !(w.eased === 'auto' && (h.pain?.day ?? h.bad ?? '') < w.monday);
export function suggestion(w: WeekPlan, h: Health, i: Pick<Input, 'runs' | 'today'>, P: Paces): Change[] {
  const out: Change[] = [], p = h.pain?.p ?? 0, usual = Math.max(0, ...w.sessions.map((s) => s.km)), jog = testJog(P, usual);
  let n = 0;
  w.sessions.forEach((was, d) => {
    const day = addDays(w.monday, d), logged = loggedOn(i.runs, day).length > 0;
    if (day < i.today) return;
    if (logged) { if (p >= 4 && day === i.today && was.strength) out.push({ d, was, to: { ...was, strength: false }, note: 'Skip strength. Give it a rest today.' }); return; }
    const k = n++, short = () => ({ ...long(P, Math.min(16, Math.max(2, Math.round(was.km * 0.6))), 0, '', 'mp', 'Shorter long run'), why: 'Easy all the way.' }), soft = (km: number, why: string) => easy(P, Math.max(2, Math.min(8, Math.round(km * 0.6))), why);
    let to: Session | null = null;
    if (h.state === 'stop') to = rest('Do not run until someone has looked at it.');
    else if (h.state === 'sick') to = rest('Get well first. Nothing is moved to later.');
    else if (h.state === 'pain') to = k === 0 ? rest('Let it settle.') : k === 1 || was.type === 'hard' ? (was.km || k === 1 ? jog : null) : was.type === 'long' ? { ...short(), cond: true } : was.km ? { ...was, cond: true, why: 'Only if the test jog was pain-free.' } : null;
    else if (h.state === 'return') to = k === 0 ? jog : was.type === 'hard' ? soft(was.km, 'Hard running waits for a pain-free run.') : was.type === 'long' ? short() : null;
    else if (p > 0 && k === 0 && was.type === 'hard') to = soft(was.km, 'Easy running instead of hard work today.');
    if (was.type === 'race' && h.state !== 'stop' && h.state !== 'sick') return; // the runner decides about race day
    if (!to) { if (was.strength && resting(h)) to = was; else return; }
    to = { ...to, strength: false };
    if (to.name === was.name && to.km === was.km && !!to.cond === !!was.cond && !was.strength) return;
    if (!to.km && !was.km && !was.strength) return;
    out.push({ d, was, to, note: `${to.km === was.km && to.name === was.name ? 'Same distance' : was.km ? `Was ${was.name.toLowerCase()}, ${was.km} km` : 'Was rest'}${was.strength ? ', with strength' : ''}. ${to.why}` });
  });
  // Two harder days never end up next to each other
  return out;
}
export const applied = (w: WeekPlan, c: Change[], cause: string): WeekPlan => ({ ...w, eased: cause, sessions: w.sessions.map((s, d) => c.find((x) => x.d === d)?.to ?? s) });

// ---------- next week: what it is, whether it is approved, and why it looks like it does ----------
export interface Next { week: Week; approved: boolean; /** It was approved, but something has changed since */ stale: boolean; why: [string, string][] }
export function read(i: Input): { plan: Plan; next: Next | null } {
  const plan = buildPlan(i), at = plan.now + 1, saved = plan.weeks[at];
  if (!saved || at < 1) return { plan, next: null };
  let week = saved, approved = saved.saved && saved.approved;
  if (saved.saved) {
    const again = buildPlan({ ...i, weeks: i.weeks.filter((w) => w.monday !== saved.monday) }), fresh = again.weeks[at]!, loads = (w: Week) => w.sessions.filter(isLoad).length;
    if (!approved || !!fresh.eased !== !!saved.eased || loads(fresh) !== loads(saved) || Math.abs(fresh.km - saved.km) >= Math.max(3, saved.km * 0.08)) { week = { ...fresh, saved: true }; approved = false; plan.weeks[at] = week; }
  }
  return { plan, next: { week, approved, stale: saved.saved && !approved, why: reasons(plan, week, i) } };
}
/** Weeks that have begun without being saved, and an approved week that no longer fits. The app stores these. */
export function toStore(i: Input): WeekPlan[] {
  const { plan, next } = read(i), begun = plan.weeks.filter((w) => w.i <= plan.now && !w.saved).map(toSave), old = next && i.weeks.find((w) => w.monday === next.week.monday);
  return next?.stale && old && (old.approved || JSON.stringify(old.sessions) !== JSON.stringify(next.week.sessions)) ? [...begun, { ...toSave(next.week), approved: false }] : begun;
}
function reasons(plan: Plan, w: Week, i: Input): [string, string][] {
  const h = plan.health, prev = plan.weeks[w.i - 1]!, out: [string, string][] = [], area = `your ${low(h.pain?.area ?? h.after?.area)}`, longOf = (x: WeekPlan) => x.sessions.find((s) => s.type === 'long')?.km ?? 0, hards = (x: WeekPlan) => x.sessions.filter((s) => s.type === 'hard');
  if (h.state === 'stop') return [['No running is planned', `${cap1(area)} was ${h.pain!.p}/10. A physiotherapist or doctor should look at it first.`], ['The plan waits', 'Tell me when you have been cleared. Then we start with a short test run.']];
  if (w.sessions.some((s) => s.type === 'race')) return [['Race week', 'Short, easy runs and rest. Everything is about standing fresh at the start.'], ...(hards(w).length ? [['One short reminder', `${FULL_DAY[DAYS[w.sessions.indexOf(hards(w)[0]!)]!]} has a little running at race effort.`] as [string, string]] : []), ['No strength', 'Your legs should be rested.']];
  if (resting(h)) return [['It starts with a test jog', h.sick ? 'Only when you have been well for a full day. If you are still ill on Monday, tell me.' : 'Only if it is pain-free. The rest of the week depends on it.'], ['No hard running', `It comes back after a good run. That protects you after ${h.sick || !h.pain && !h.after?.area ? 'illness' : `pain in ${area}`}.`], ['The week is small', `${w.km} km, all easy.`]];
  const t = tally(prev, i), expected = r1(t.km + prev.sessions.filter((_, d) => addDays(prev.monday, d) >= i.today && !loggedOn(i.runs, addDays(prev.monday, d)).length).reduce((a, s) => a + s.km, 0)), l0 = longOf(prev), l1 = longOf(w), n = hards(w).length;
  if (h.state === 'back') out.push(['Hard running comes back slowly', 'You are on your way back. We add one hard session at a time.']);
  else if (highEffort(i.runs, prev.monday)) out.push(['No increase, and one hard session', 'Most of your runs felt moderate or harder. Your body needs time to catch up.']);
  if (w.phase === 'Taper & Race Prep') out.push(['Less running from now on', 'The work is done. Your legs get fresh while your fitness stays.']);
  else if (w.light) out.push([`A lighter week, ${w.km} km`, 'Less running, so your body can absorb the last weeks.']);
  else if (t.missed >= 2) out.push([`Volume is ${w.km} km`, 'You ran less than planned. I do not move those runs into next week.']);
  else if (w.km > expected + 0.9) out.push([`Volume goes up to ${w.km} km`, 'A small step, within 10% of your last four weeks.']);
  else if (w.km < expected - 0.9) out.push([`Volume goes down to ${w.km} km`, 'It follows the average of your last four weeks.']);
  else out.push([`Volume stays at about ${w.km} km`, 'Your body gets used to the load before we add more.']);
  if (l1 && l0 && l1 !== l0) out.push([`Long run goes from ${l0} to ${l1} km`, l1 > l0 ? "The next step up, if this week's long run feels controlled." : 'It fits the smaller week.']);
  if (h.state !== 'back') { const names = hards(w).map((s) => s.name.replace(/ \d.*$/, '').toLowerCase()), fast = w.sessions.some((s) => s.type === 'long' && s.steps.length > 1); if (names.length || fast) out.push([n + +fast > 1 ? 'Two hard sessions' : 'One hard session', `${cap1([...names, ...(fast ? ['race effort in the long run'] : [])].join(' and '))}. There is always an easy day or rest after it.`]); else out.push(['No hard sessions', 'Easy running builds the base first.']); }
  return out.slice(0, 4);
}

// ---------- words for single runs and for the whole plan ----------
export function comment(s: Session, runs: Run[]): string {
  const km = r1(runs.reduce((a, r) => a + r.km, 0)), felt = runs.filter((r) => r.effort !== null), e = Math.max(0, ...felt.map((r) => r.effort!)), p = Math.max(0, ...felt.map((r) => r.pain ?? 0)), a = low(runs.find((r) => r.pain === p)?.area);
  if (p >= 4) return `Your ${a} matters more than the kilometres today. Hold back until it settles.`;
  const w = p ? ` I am watching your ${a}.` : '';
  if (s.type === 'race') return `You did it. ${km} km in the legs. Take a few easy days now.${w}`;
  if (!s.km) return `An extra run. It counts towards your week, and nothing else changes.${w}`;
  if (!felt.length) return 'Your run is in from the watch. Tell me how it felt, and I can compare it with the plan.';
  if (km < s.km * 0.8) return `${km} of ${s.km} km. That still counts as a run, and nothing is added to the other days.${w}`;
  if (s.type === 'easy') return (e <= 4 ? 'Easy, as planned.' : `This run should feel like 2 to 4. You gave it ${e}, so slow down next time.`) + w;
  return (e >= 9 ? 'That took more than planned. I look at the load on Sunday.' : 'Done as planned.') + w;
}
/** Told before the plan is accepted: how far the longest run gets, when that is short of the race. */
export function longNote(setup: Setup, plan: Plan): string | null {
  const r = raceOf(setup.goal);
  if (!r || r.km <= 6 || plan.longest >= r.km * (r.km > 30 ? 0.65 : 0.75)) return null;
  return `Your longest run in this plan is ${plan.longest} km, and the race is ${r1(r.km)} km. The long run may only be a limited part of the week, so more weekly kilometres or a later race would make it longer. Expect to walk parts of the race.`;
}
export const daysLeft = (setup: Setup, today: string) => { const r = raceOf(setup.goal); return r ? daysBetween(today, r.date) : null; };
/** This week after the profile was changed: what is over stays, the rest follows the new answers and still respects pain. */
export function afterEdit(i: Input, before: Setup): WeekPlan | null {
  const weeks = i.weeks, plan = buildPlan(i), w = plan.weeks[plan.now];
  if (!w?.saved) return null;
  const rest_ = { ...i, weeks: weeks.filter((x) => x.monday !== w.monday) }, find = (p: Plan) => p.weeks.find((x) => x.monday === w.monday), was = find(buildPlan({ ...rest_, setup: before })), fresh = find(buildPlan(rest_));
  if (!fresh || (was && JSON.stringify(was.sessions) === JSON.stringify(fresh.sessions))) return null;
  const next = rewriteRest(toSave(w), toSave(fresh), i.runs, i.today);
  return resting(plan.health) && plan.health.cause ? applied(next, suggestion(next, plan.health, i, plan.paces), plan.health.cause) : next;
}
