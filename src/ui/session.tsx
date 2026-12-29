import { comment } from '../core/coach';
import { loggedOn } from '../core/plan';
import type { Run } from '../core/runner';
import { type Session, r1 } from '../core/sessions';
import { formatPace, formatTime, longDate } from '../core/time';
import type { Activity } from '../core/watch';
import { Shape, about, blocks, feels, paceText, stepKind } from './bits';
import type { Coach } from './main';
import { Dumbbell, KV, Page } from './parts';

const LAB = { rest: 'Rest', rec: 'Very easy', easy: 'Easy', long: 'Relaxed', mp: 'Steady', thr: 'Hard' };
/** One day: what is planned, how to run it, and what was run. */
export function SessionPage({ day, session: s, c, activity, onClose, onLog, onChange }: { day: string; session: Session; c: Coach; /** What the watch measured, when a run came from it */ activity: (r: Run) => Activity | undefined; onClose: () => void; onLog: (r?: Run) => void; onChange?: () => void }) {
  const runs = loggedOn(c.runs, day), km = r1(runs.reduce((a, r) => a + r.km, 0)), known = c.plan.paces.known, past = day <= c.today;
  return <Page title={s.km || !runs.length ? s.name : 'Extra run'} sub={`${longDate(day, false)}${runs.length ? ' • Completed' : ''}`} side={km ? `${km} km` : s.km ? `${s.km} km` : undefined} wind={c.level.now.l} onClose={onClose}
    head={<>{s.km > 0 && <Shape s={s} />}{runs.length ? <p>{comment(s, runs)}</p> : s.km ? <p class="dim">{paceText(s.pace)} • {about(s, known)}{s.strength ? ' • Plus strength' : ''}</p> : <p class="lab">{s.why || 'Nothing is planned for this day.'}</p>}</>}>
    {(past || onChange) && <div class="act">{past && <button class={`btn${runs.length || !s.km ? ' alt' : ''}`} onClick={() => onLog()}>{runs.length ? 'Log another run' : s.km ? 'Log run' : 'Log an extra run'}</button>}{onChange && <button class="btn alt" onClick={onChange}>Change session</button>}</div>}
    {runs.map((r, n) => <section class="card" key={r.id}><div class="row"><h2>{runs.length > 1 ? `Run ${n + 1}` : 'Your run'}</h2><button class="link" style={{ margin: '-12px 0' }} onClick={() => onLog(r)}>{r.effort === null ? 'Add how it felt' : 'Edit'}</button></div><div class="list">
      <KV k="Distance">{r.km}{s.km && runs.length === 1 ? ` of ${s.km}` : ''} km</KV><KV k="Time">{r.seconds ? `${formatTime(r.seconds)}, ${formatPace(r.seconds / r.km)}` : 'Not logged'}</KV>{activity(r)?.hr && <KV k="Average heart rate">{activity(r)!.hr} bpm</KV>}<KV k="Effort">{r.effort === null ? 'Not added yet' : `${r.effort}/10`}</KV><KV k="Pain">{r.pain === null ? 'Not added yet' : r.pain ? `${r.pain}/10, ${r.area}` : 'None'}</KV>{r.note && <KV k="Note"><span style={{ overflowWrap: 'anywhere' }}>{r.note}</span></KV>}</div></section>)}
    {s.km > 0 && <>
      <section class="card"><h2>How to run it</h2>{s.steps.length > 1 ? <div class="tl">{blocks(s).map((b, i) => { const k = stepKind(s, b.x), timed = /\d+ min$/.test(b.x.label) && b.n > 1; return <div key={i} class={`k-${k}`}><div class="row" style={{ alignItems: 'flex-start' }}><span><b>{timed ? b.x.label.replace(/ \d+ min$/, '') : b.x.label}, {timed ? `${b.n} × ${b.x.label.match(/\d+ min$/)![0]}` : `${b.n > 1 ? `${b.n} × ` : ''}${r1(b.x.km)} km`}</b><br /><span class="muted">{paceText(b.x.pace)}</span>{b.jog && <><br /><span class="muted">{b.jog} between</span></>}</span><span class={`tag k-${k}`}>{LAB[k]}</span></div></div>; })}</div>
        : <div class="list"><KV k={/\d:\d\d/.test(s.pace) ? 'Pace' : 'Effort'}>{paceText(s.pace)}</KV><KV k="Time">{about(s, known)}</KV></div>}<p class="note">{feels(s)}</p></section>
      <section class="card"><h2>Why this session</h2><p>{s.why}</p></section></>}
    {s.strength && <section class="card"><div class="row"><h2>Strength</h2><Dumbbell /></div><p class="muted">Your own session{s.km ? ', after the run' : ''}.</p></section>}
  </Page>;
}
