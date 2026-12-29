import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { longNote } from '../core/coach';
import { type Week, loggedOn } from '../core/plan';
import { split } from '../core/sessions';
import { DAYS, addDays, shortDate } from '../core/time';
import { Shape, paceText } from './bits';
import type { Coach } from './main';
import { Check, Chevron, Hero, TopBar } from './parts';
import type { Act } from './today';

const Air = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h11.5a2.75 2.75 0 1 0-2.7-3.3M3 13h15.5a2.75 2.75 0 1 1-2.7 3.3M3 17h7.5a2.25 2.25 0 1 1-2.2 2.7" /></svg>;
/** One line per week. The bar is the planned distance, or what was run when the week is over. */
function Bars({ c, weeks, act, detail, top }: { c: Coach; weeks: Week[]; act: Act; detail: boolean; top: number }) {
  return <>{weeks.map((w) => {
    const k = split(w.sessions), race = w.sessions.some((s) => s.type === 'race'), past = w.i < c.plan.now, km = past ? w.done : k.km, tag = race ? 'Race' : w.phase === 'Taper & Race Prep' ? 'Taper' : w.light && !past ? 'Lighter' : '', name = w.i === c.plan.now ? 'This week' : shortDate(w.monday);
    return <button key={w.monday} class="wk" onClick={() => act.open({ k: 'week', i: w.i })} aria-label={`${name}: ${past ? `${km} km run` : km ? `${km} km, ${k.easy} easy, ${k.hard} hard, ${k.long} ${race ? 'race' : `long run${k.fast ? `, ${k.fast} of it hard` : ''}`}` : 'on hold'}${tag ? `, ${tag.toLowerCase()}` : ''}`}>
      <span style={{ fontWeight: w.i === c.plan.now ? 600 : 400 }}>{name}</span><span class="v">{km > 0 && <span class="bar" style={{ width: `${Math.max(3, Math.min(100, (km / top) * 100) * 0.62)}%` }}>{detail && !past ? ([[k.easy, 'easy'], [k.hard + k.fast, 'thr'], [k.long - k.fast, 'long']] as const).filter(([n]) => n > 0).map(([n, x]) => <i key={x} class={`k-${x}`} style={{ flexGrow: n }} />) : <i class={past ? 'k-rec' : w.i === c.plan.now ? 'k-long' : 'k-easy'} />}</span>}<b>{km || past ? `${km} km` : 'On hold'}</b>{tag && <span class="small muted">{tag}</span>}</span></button>;
  })}</>;
}
export function PlanTab({ c, status, act }: { c: Coach; status: JSX.Element; act: Act }) {
  const [detail, setDetail] = useState(true), [all, setAll] = useState(false), { plan, week } = c, at = Math.max(0, plan.now), top = Math.max(...plan.weeks.map((w) => Math.max(split(w.sessions).km, w.done))), ahead = plan.weeks.slice(at, at + 6), done = Math.max(0, plan.now + (week?.closed ? 1 : 0)), h = plan.health.state;
  const w = week ?? (plan.now < 0 ? plan.weeks[0] : undefined), keys = w ? w.sessions.map((s, d) => ({ s, day: addDays(w.monday, d), d })).filter(({ s }) => s.type === 'hard' || s.type === 'long' || s.type === 'race') : [], note = longNote(c.setup, plan), next = c.next;
  return <><Hero wind={c.level.now.l} bar={<TopBar title="Your Training Plan" onProfile={act.you} />} /><div class="body">{status}
    {ahead.length > 0 && !plan.finished && <section class="card"><div class="hd"><h2>Planned km per week</h2><div class="seg" role="group" aria-label="Show the bars as">{(['Intensity', 'Total'] as const).map((x) => <button key={x} aria-pressed={detail === (x === 'Intensity')} onClick={() => setDetail(x === 'Intensity')}><span>{x}</span></button>)}</div></div>
      {detail && <p class="key small muted">{([['easy', 'Easy'], ['thr', 'Hard'], ['long', 'Long and easy']] as const).map(([k, n]) => <span key={k}><i class={`dot k-${k}`} />{n}</span>)}</p>}<Bars c={c} weeks={ahead} act={act} detail={detail} top={top} />{h === 'stop' && <p class="note">Later weeks are rewritten when you have been cleared to run.</p>}{note && <p class="note"><b>Good to know</b><br />{note}</p>}</section>}
    <section class="card"><div class="row"><h2>Training Phases</h2><button class="link" style={{ margin: '-12px 0' }} onClick={() => setAll(!all)}>{all ? 'Close all' : 'See all weeks'}</button></div><div class="trail">{plan.phases.map((p, k) => {
      const on = !plan.finished && p.from <= plan.now && plan.now < p.to, past = p.to <= plan.now, pc = Math.round(((done - p.from) / (p.to - p.from)) * 100);
      return <details key={`${k}${all}`} open={all} class={on ? 'on' : past ? 'past' : ''}><summary><span class="nd">{(on || past) && <Air />}</span><span style={{ flex: 1, minWidth: 0 }}><b>Phase {k + 1}: {p.name}</b><br /><span class="small muted">{p.to - p.from > 1 ? `Weeks ${p.from + 1}-${p.to}` : `Week ${p.to}`} • {on ? 'Active' : past ? 'Completed' : 'Upcoming'}</span>{on && <><span class="pb" role="img" aria-label={`${done - p.from} of ${p.to - p.from} weeks completed`}><span class="track"><i style={{ width: `${pc}%` }} /></span><span class="small muted">{pc}%</span></span><span class="focus">Focus: {p.focus}</span></>}</span>{past && <Check />}<Chevron /></summary><div class="wks"><Bars c={c} weeks={plan.weeks.slice(p.from, p.to)} act={act} detail={detail} top={top} /></div></details>;
    })}</div></section>
    {w && !plan.finished && <section class="card"><h2>{week ? 'Key workouts this week' : 'Key workouts in week 1'}</h2>{keys.length ? <div class="list">{keys.map(({ s, day, d }) => { const ran = loggedOn(c.runs, day).reduce((a, r) => a + r.km, 0); return <button key={d} class="kw" onClick={() => act.page(day)}><span class="muted">{DAYS[d]}</span><span style={{ minWidth: 0 }}><b>{s.name}</b><br /><span class="small muted">{ran ? `Done, ${Math.round(ran * 10) / 10} km` : day < c.today ? `Not logged, ${s.km} km` : `${s.km} km • ${paceText(s.pace)}`}</span></span><Shape s={s} mini /></button>; })}</div> : <p class="muted">None. Only easy running and rest this week.</p>}</section>}
    {next && !plan.finished && <section class="card"><h2>Next week</h2><p class="muted">{next.approved ? `Approved. ${next.week.km} km.` : next.stale ? 'It has changed since you approved it.' : h === 'stop' ? 'On hold until someone has looked at it.' : h === 'pain' || h === 'sick' || h === 'return' ? 'The draft is easier and starts carefully.' : "An early draft is ready. The final version comes after Sunday's run."}</p><div class="btns"><button class="btn alt" onClick={() => act.open({ k: 'review' })}>{next.approved ? `View week ${next.week.i + 1}` : h === 'stop' ? 'See why' : 'Review the draft'}</button></div></section>}
    {plan.finished && <section class="card"><h2 class="big">This plan is finished</h2><p style={{ marginTop: '8px' }}>Choose what comes next, and I build a new one from where you are now.</p><div class="btns"><button class="btn" onClick={() => act.open({ k: 'edit', step: 'goal' })}>Set a new goal</button></div></section>}
  </div></>;
}
