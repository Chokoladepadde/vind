import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { canChange, expectedKm } from '../core/change';
import { WIND, comment, resting, tally, weekResult, windNext } from '../core/coach';
import { isKnown, likelyRange, raceTime, verdict } from '../core/forecast';
import { type Week, type WeekPlan, kmBetween, loggedOn } from '../core/plan';
import { easyWeeks, raceOf } from '../core/profile';
import { type Session, r1 } from '../core/sessions';
import { DAYS, FULL_DAY, addDays, daysBetween, formatTime, longDate, weekday } from '../core/time';
import { Shape, Tag, about, feels, paceText } from './bits';
import type { Coach, Open } from './main';
import { Mill } from './mill';
import { Check, Chevron, Dumbbell, Hero, TopBar } from './parts';
import { hasDraft } from './sheets';

export interface Act { open: (o: Open) => void; page: (day: string) => void; you: () => void; closeWeek: (w: WeekPlan) => void }
const Title = ({ text, km }: { text: string; km: number }) => <div class="row wrap" style={{ alignItems: 'flex-start', marginTop: '2px' }}><h2 class="big" style={{ flex: '1 1 9rem', textAlign: 'left' }}>{text}</h2>{km > 0 && <span class="num big">{km} km</span>}</div>;
const total = (c: Coach, day: string) => r1(loggedOn(c.runs, day).reduce((a, r) => a + r.km, 0));

function Strip({ c }: { c: Coach }) {
  const { goal, profile: p } = c.setup, race = raceOf(goal), known = isKnown(p) ? p : null;
  if (!race) return <div class="strip"><b>Getting fitter{c.plan.now >= 0 ? ` • Week ${c.plan.now + 1}` : ''}</b><p>{known ? <>5 km today <b>{likelyRange(raceTime(known, 5))}</b></> : 'Add a race time when you have one, and you get exact paces'}</p></div>;
  const form = known && raceTime(known, race.km), left = daysBetween(c.today, race.date), share = Math.min(1, Math.max(0, daysBetween(p.planStart, c.today) / Math.max(1, daysBetween(p.planStart, race.date))));
  const until = left > 13 ? `${Math.floor(left / 7)} weeks left` : left > 1 ? `${left} days left` : left === 1 ? 'Tomorrow' : left === 0 ? 'Race day' : 'Finished';
  return <div class="strip"><b>{race.race} • {until}</b><div class="track" role="img" aria-label={`${Math.round(share * 100)}% of the way from plan start to race day`}><i style={{ width: `${share * 100}%` }} /></div>
    <div class="row wrap"><span style={{ textAlign: 'left' }}>Form today <b>{form ? likelyRange(form) : 'not known yet'}</b> | Goal <b>{goal.mode === 'A target time' ? formatTime(goal.seconds) : 'finish'}</b></span>{form && goal.mode === 'A target time' && <b style={{ whiteSpace: 'nowrap' }}>{verdict(goal.seconds, form).short}</b>}</div></div>;
}
const halted = (c: Coach) => c.plan.health.state === 'stop' || c.plan.health.state === 'sick';
function TodaySession({ c, s }: { c: Coach; s: Session }) {
  const runs = loggedOn(c.runs, c.today);
  if (runs.length) return <><p class="dim lab">Today's run</p><Title text={s.km ? s.name : 'Extra run'} km={total(c, c.today)} />{s.km > 0 && <Shape s={s} />}<p>{comment(s, runs)}</p></>;
  if (halted(c) && s.km) return <><p class="dim lab">Today</p><Title text="No running today" km={0} /><p style={{ marginTop: '4px' }}>Your plan still says {s.name.toLowerCase()}, {s.km} km. Leave it, and accept the changes below.</p></>;
  return <><p class="dim lab">Today</p><Title text={s.name} km={s.km} />{s.km > 0 && <><Shape s={s} /><p class="dim">{paceText(s.pace)} • {about(s, c.plan.paces.known)}{s.strength ? ' • Plus strength' : ''}</p></>}<p style={{ marginTop: '4px' }}>{s.km ? feels(s) : s.strength ? 'No running today. Strength is on the calendar.' : s.why}</p></>;
}
function WeekCard({ c, act, w, last }: { c: Coach; act: Act; w: Week; last: boolean }) {
  const t = tally(w, c), sunday = addDays(w.monday, 6), open = !last && w.sessions[6]!.km > 0 && !loggedOn(c.runs, sunday).length;
  if (w.closed) {
    const r = weekResult(w, t, c.level.now, c.level.before);
    return <section class="card mid"><Mill level={c.level.now.l} size={148} still={resting(c.plan.health)} big /><h2 class="big">{r.title}</h2><p style={{ marginTop: '6px' }}>{r.text}</p><div class="btns">{!last && c.next && <button class={`btn${c.next.approved ? ' alt' : ''}`} onClick={() => act.open({ k: 'review' })}>{c.next.approved ? `View week ${c.next.week.i + 1}` : c.next.stale ? 'Next week has changed' : 'Review next week'}</button>}<button class="btn alt" onClick={() => act.open({ k: 'wind' })}>About Tailwind</button></div></section>;
  }
  return <section class="card"><h2 class="big">{last ? 'Last week is over' : open ? 'The last day of the week' : 'Your week is over'}</h2><p style={{ marginTop: '6px' }}>{t.ran} {t.ran === 1 ? 'run' : 'runs'} and {t.km} km so far. {open ? "Log today's run first, and then I look at the week." : t.missed ? `${t.missed} ${t.missed === 1 ? 'run was' : 'runs were'} missed. If you ran anyway, log it below first.` : 'All your runs are in.'}</p><div class="btns"><button class={`btn${open ? ' alt' : ''}`} onClick={() => act.closeWeek(w)}>{open ? 'Close the week now' : 'See how it went'}</button></div></section>;
}
function HealthCard({ c, act }: { c: Coach; act: Act }) {
  const h = c.plan.health, ask = c.changes.length > 0, up = <button class="btn alt" onClick={() => act.open({ k: 'unwell', start: 'pain' })}>Update pain</button>, see = ask && <button class="btn" onClick={() => act.open({ k: 'ease' })}>See suggested changes</button>;
  const card = (t: string, p: string, b: JSX.Element) => <section class="card"><h2>{t}</h2><p>{p}</p><div class="btns">{b}</div></section>;
  if (h.pain) return card(`${h.pain.area} pain, ${h.pain.p}/10`, h.state === 'stop' ? 'Do not run until a physiotherapist or doctor has looked at it.' : h.pain.p < 4 ? 'I am watching it. The plan has room for this.' : ask ? 'Your plan has not been changed yet.' : 'Hard running waits until you have had a pain-free run.', <>{see}{up}</>);
  if (h.sick) return card('You are ill', 'Rest until you have been well for a full day. Nothing is moved to later.', <>{see}<button class="btn alt" onClick={() => act.open({ k: 'unwell', start: 'ask' })}>Something else</button></>);
  return h.after ? card('Easy does it', 'One pain-free run first. Then hard running can come back.', <>{see}{up}</>) : null;
}
/** A run from the watch in the last days that still needs effort and pain. One at a time, newest first. */
function FeltCard({ c, act }: { c: Coach; act: Act }) {
  const r = c.runs.filter((x) => x.effort === null && x.day < c.today && x.day >= addDays(c.today, -3)).sort((a, b) => b.at.localeCompare(a.at))[0];
  return r ? <section class="card"><h2>How was {FULL_DAY[weekday(r.day)]}'s run?</h2><p>{r.km} km{r.seconds ? ` in ${formatTime(r.seconds)}` : ''}, from your watch.</p><div class="btns"><button class="btn alt" onClick={() => act.open({ k: 'log', day: r.day, run: r })}>Add how it felt</button></div></section> : null;
}
const WindCard = ({ c, act }: { c: Coach; act: Act }) => <section class="card"><button class="tw" onClick={() => act.open({ k: 'wind' })}><Mill level={c.level.now.l} size={84} still={resting(c.plan.health)} /><span><span class="muted">Tailwind</span><b class="big">{WIND[c.level.now.l]}</b><span class="muted">{windNext(c.level.now, c.plan.health)}</span></span><Chevron /></button></section>;
export function WeekList({ c, w, act }: { c: Coach; w: Week; act: Act }) {
  const km = expectedKm(w, c), done = kmBetween(c.runs, w.monday, addDays(w.monday, 6));
  return <section class="card"><div class="row"><h2>{w.i > c.plan.now ? `Week ${w.i + 1}` : 'This week'}</h2><span class="muted">{w.i > c.plan.now ? `${w.km} km` : `${done} of ${km} km`}</span></div><div style={{ margin: '8px 0 -8px' }}>{w.sessions.map((s, d) => {
    const day = addDays(w.monday, d), ran = total(c, day), lost = !ran && s.km > 0 && day < c.today, now = day === c.today, start = day < c.setup.profile.planStart && !ran;
    return <button key={d} class={`day${ran ? ' done' : ''}${now ? ' now' : ''}`} onClick={() => act.page(day)} aria-label={`${FULL_DAY[DAYS[d]!]}${now ? ', today' : ''}: ${s.km ? s.name : ran ? 'Extra run' : 'Rest'}${ran ? `, done, ${ran} km` : lost ? ', not logged' : s.km ? `, ${s.km} km` : ''}${s.strength ? ', plus strength' : ''}`}>
      <span>{DAYS[d]}</span><span class="t">{start ? <span class="muted">Before your plan</span> : ran && !s.km ? <span class="tag k-easy">Extra run</span> : <Tag s={s} />}{s.strength && <Dumbbell />}</span><span class="km">{ran ? <><Check />{r1(ran)} km</> : lost ? <span class="muted">Not logged</span> : s.km ? `${s.km} km` : ''}</span></button>;
  })}</div></section>;
}
export function Today({ c, status, act }: { c: Coach; status: JSX.Element; act: Act }) {
  const { plan, week: w, today, setup } = c, [seen, setSeen] = useState(''), d = w ? daysBetween(w.monday, today) : 0, s = w?.sessions[d], wind = c.level.now.l, race = raceOf(setup.goal);
  const bar = <TopBar title="Vind" sub={longDate(today, false)} onProfile={act.you} />, unwell = <button class="btn alt" onClick={() => act.open({ k: 'unwell', start: 'ask' })}>Pain or ill</button>;
  const before = today < setup.profile.planStart;
  if (plan.finished) { const day = race!.date, done = loggedOn(c.runs, day); return <><Hero wind={wind} bar={bar}><Strip c={c} /><p class="dim lab">{race!.race}</p><Title text={done.length ? 'You did it' : 'How did it go?'} km={total(c, day)} /><p style={{ marginTop: '6px' }}>{done.length ? `${['Take a few easy days.', 'Take an easy week.', 'Take two easy weeks.'][easyWeeks(race!.km)]} When you are ready, choose what comes next.` : 'Log your race, and then choose what comes next.'}</p></Hero>
    <div class="body"><div class="act">{done.length ? <button class="btn" onClick={() => act.open({ k: 'edit', step: 'goal' })}>Set a new goal</button> : <><button class="btn" onClick={() => act.open({ k: 'log', day })}>Log the race</button><button class="btn alt" onClick={() => act.open({ k: 'edit', step: 'goal' })}>Set a new goal</button></>}</div>{status}<WindCard c={c} act={act} /></div></>; }
  if (before || !w || !s) { const first = plan.weeks[0]!, k = first.sessions.findIndex((x) => x.km > 0), day = addDays(first.monday, Math.max(0, k)); return <><Hero wind={wind} bar={bar}><Strip c={c} /><h2 class="big lab">Your plan is ready</h2><p style={{ marginTop: '6px' }}>It starts on {longDate(setup.profile.planStart, false)}. {k >= 0 && `First up on ${longDate(day, false)}: ${first.sessions[k]!.name.toLowerCase()}, ${first.sessions[k]!.km} km.`}</p></Hero>
    <div class="body"><div class="act">{k >= 0 && <button class="btn" onClick={() => act.page(day)}>See the first run</button>}<button class="btn alt" onClick={() => act.open({ k: 'edit', step: 'plan' })}>Change start date</button></div>{status}<HealthCard c={c} act={act} />{loggedOn(c.runs, today).length > 0 && <p class="note oat">You have logged {total(c, today)} km today.</p>}<WeekList c={c} w={first} act={act} /></div></>; }
  const ran = loggedOn(c.runs, today), raw = ran.find((r) => r.effort === null), prev = plan.weeks[plan.now - 1], showPrev = prev && prev.runs0 > 0 && (!prev.closed || seen === prev.monday);
  return <><Hero wind={wind} bar={bar}><Strip c={c} /><TodaySession c={c} s={s} /></Hero><div class="body">
    <div class="act">{raw ? <button class="btn" onClick={() => act.open({ k: 'log', day: today, run: raw })}>Add how it felt</button> : ran.length ? <button class="btn" onClick={() => act.page(today)}>See the run</button> : <button class={`btn${s.km && !halted(c) ? '' : ' alt'}`} onClick={() => act.open({ k: 'log', day: today })}>{hasDraft(today) ? 'Continue log' : s.km ? 'Log run' : 'Log an extra run'}</button>}{canChange(plan, c, today) ? <button class="btn alt" onClick={() => act.open({ k: 'change', day: today })}>Change session</button> : unwell}</div>
    {status}<FeltCard c={c} act={act} />{showPrev &&<WeekCard c={c} act={{ ...act, closeWeek: (x) => { setSeen(x.monday); act.closeWeek(x); } }} w={prev} last />}{d === 6 && w.runs0 > 0 && <WeekCard c={c} act={act} w={w} last={false} />}<HealthCard c={c} act={act} />{!(d === 6 && w.closed) && seen !== prev?.monday && <WindCard c={c} act={act} />}<WeekList c={c} w={w} act={act} /></div></>;
}
