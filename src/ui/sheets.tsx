import { useState } from 'preact/hooks';
import { type Change, type Level, type Next, TOP, WIND, resting, windNext } from '../core/coach';
import { type Phase, type Week, kmBetween } from '../core/plan';
import { AREAS } from '../core/profile';
import type { Health, Report, Run, Where } from '../core/runner';
import { type Session, r1, split } from '../core/sessions';
import { DAYS, addDays, formatTime, longDate, parseNumber, parseTime, shortDate } from '../core/time';
import type { Activity } from '../core/watch';
import { effortText } from './bits';
import { Mill } from './mill';
import { Chevron, Field, KV, One, Scale, Sheet } from './parts';

const PLACES: Where[] = [...AREAS, 'Other'];
const places = (watch: readonly Where[]) => [...PLACES].sort((a, b) => +watch.includes(b) - +watch.includes(a));
const stamp = () => ({ id: crypto.randomUUID(), at: new Date().toISOString() });

// ---------- log a run ----------
interface Form { km: string; time: string; effort: number | null; pain: number | null; area: Where | null; note: string }
const KEY = 'vind.log';
const drafts = (): Record<string, Form> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const keep = (day: string, f: Form | null) => { try { const d = drafts(); if (f) d[day] = f; else delete d[day]; localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* not kept */ } };
export const hasDraft = (day: string) => !!drafts()[day];
export function LogSheet({ day, session, run, activity, watch, onClose, onSave, onDelete }: { day: string; session: Session; run?: Run; /** The run came from the watch, so only how it felt is asked for */ activity?: Activity; watch: readonly Where[]; onClose: () => void; onSave: (r: Run) => void; onDelete: (r: Run) => void }) {
  const [f, put] = useState<Form>(() => run ? { km: String(run.km), time: run.seconds ? formatTime(run.seconds) : '', effort: run.effort ?? activity?.rpe ?? null, pain: run.pain, area: run.area, note: run.note } : drafts()[day] ?? { km: session.km ? String(session.km) : '', time: '', effort: null, pain: null, area: null, note: '' });
  const [err, setErr] = useState<Partial<Record<keyof Form, string>>>({}), [sure, setSure] = useState(false);
  const set = (x: Partial<Form>) => { setErr({}); const n = { ...f, ...x }; put(n); if (!run) keep(day, n); };
  const bad = (k: keyof Form) => <p class="err" role="alert">{err[k] ?? ''}</p>;
  function save(e: Event) {
    e.preventDefault();
    const km = activity ? run!.km : parseNumber(f.km), seconds = activity ? activity.seconds : f.time.trim() ? parseTime(f.time) : null, x: typeof err = {};
    if (activity) { /* measured by the watch */ }
    else if (!km || r1(km) <= 0 || km >= 200) x.km = 'Write the distance in km, like 8 or 8.5.';
    else if (f.time.trim() && (!seconds || seconds / km < 120 || seconds / km > 1800)) x.km = 'Check the time. Write it like 45:00 or 1:04:30.';
    if (!f.effort) x.effort = 'Choose how hard it felt.';
    if (f.pain === null) x.pain = 'Choose a number, or No pain.';
    if (f.pain && !f.area) x.area = 'Choose where it hurts.';
    if (Object.keys(x).length) { setErr(x); setTimeout(() => { const box = document.querySelector('.sheet'), at = [...document.querySelectorAll('.sheet .err')].find((p) => p.textContent); if (box && at) box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2; }); return; }
    keep(day, null);
    onSave({ ...(run ? { id: run.id, at: run.at } : stamp()), day, km: r1(km!), seconds, effort: f.effort!, pain: f.pain!, area: f.pain ? f.area : null, note: f.note.trim().slice(0, 1000) });
  }
  return <Sheet title="How was it?" sub={`${session.km ? session.name : 'Extra run'}, ${longDate(day, false)}`} onClose={onClose}><form noValidate onSubmit={save}>
    {activity ? <p class="note"><b>{run!.km} km in {formatTime(activity.seconds)}</b><br /><span class="muted">From your watch{activity.rpe && run!.effort === null ? ', with the effort you gave there' : ''}.</span></p>
      : <><div class="two"><Field label="Distance, km" inputMode="decimal" value={f.km} onValue={(km) => set({ km })} /><Field label="Time (optional)" placeholder="1:04:30" value={f.time} onValue={(time) => set({ time })} /></div>{bad('km')}</>}
    <p class="field">Effort{f.effort ? `: ${effortText[f.effort]}` : ''}</p><Scale label="Effort" value={f.effort} onValue={(effort) => set({ effort })} />
    <div class="row small muted" style={{ marginTop: '6px' }}><span>1 is very easy</span><span>10 is all out</span></div>{bad('effort')}
    <p class="field">Pain</p><Scale label="Pain" zero="No pain" value={f.pain} onValue={(pain) => set({ pain })} />{bad('pain')}
    {!!f.pain && <One label="Where?" options={places(watch)} value={f.area} onValue={(area) => set({ area })} />}{bad('area')}
    <Field label="Note (optional)" maxLength={1000} value={f.note} onValue={(note) => set({ note })} />
    <div class="btns"><button class="btn">Save run</button></div>
    {run && !activity && <p style={{ textAlign: 'center', marginTop: '8px' }}><button type="button" class="link" onClick={() => (sure ? onDelete(run) : setSure(true))}>{sure ? 'Tap again to delete this run' : 'Delete this run'}</button></p>}
  </form></Sheet>;
}

// ---------- pain and illness ----------
export function UnwellSheet({ health: h, day, watch, start, onClose, onReport }: { health: Health; day: string; watch: readonly Where[]; start: 'ask' | 'pain'; onClose: () => void; onReport: (r: Report) => void }) {
  const [at, go] = useState<'ask' | 'pain' | 'cleared'>(start), [p, setP] = useState<number | null>(null), [area, setArea] = useState<Where | null>(h.pain?.area ?? null), [err, setErr] = useState('');
  const send = (kind: Report['kind'], pain: number | null = null) => onReport({ ...stamp(), day, kind, pain, area: pain ? area : null });
  if (at === 'ask') return <Sheet title="What is wrong?" onClose={onClose}>
    <button class="opt" onClick={() => go('pain')}><b>Something hurts</b><br /><span class="muted">I adjust your week to how bad it is.</span></button>
    {!h.sick && <button class="opt" onClick={() => send('sick')}><b>I am ill</b><br /><span class="muted">Rest until you are well. Your Tailwind waits for you.</span></button>}
    <p class="note">Just tired? Take the day off. One missed run a week changes nothing.</p></Sheet>;
  if (at === 'cleared') return <Sheet title="Has someone looked at it?" sub={`Your ${h.pain!.area.toLowerCase()} was ${h.pain!.p}/10`} onClose={onClose}>
    <p style={{ marginTop: '14px' }}>It is good that the pain is gone. A physiotherapist or doctor should still say that you can run.</p>
    <div class="btns"><button class="btn alt" onClick={onClose}>Not yet</button><button class="btn" onClick={() => send('cleared')}>I am cleared to run</button></div></Sheet>;
  const next = () => (p === null ? setErr('Choose a number, or No pain.') : p && !area ? setErr('Choose where it hurts.') : !p && h.state === 'stop' ? go('cleared') : send('pain', p));
  return <Sheet title="How bad is the pain?" sub="Think of the worst moment today." onClose={onClose}>
    <Scale label="Pain" zero="No pain" value={p} onValue={(n) => { setErr(''); setP(n); }} />
    {!!p && <One label="Where?" options={places(watch)} value={area} onValue={(a) => { setErr(''); setArea(a); }} />}
    <p class="err" role="alert">{err}</p><div class="btns"><button class="btn" onClick={next}>Continue</button></div></Sheet>;
}
export function EaseSheet({ changes, health: h, from, to, onClose, onAccept }: { changes: Change[]; health: Health; from: number; to: number; onClose: () => void; onAccept: () => void }) {
  const p = h.pain?.p ?? 0;
  return <Sheet title={h.state === 'return' ? 'Start with a test jog' : h.state === 'sick' ? 'Get well first' : p < 4 ? 'A small change' : "Let's ease off"} sub={h.pain ? `${h.pain.area} pain, ${p}/10` : h.sick ? 'Rest until you have been well for a full day' : 'One good run before anything hard'} onClose={onClose}>
    <p class={`note${p >= 4 ? ' warn' : ''}`}>{h.state === 'return' ? 'Stop if anything hurts. If it goes well, hard running comes back next week.' : h.state === 'sick' ? 'Do not run with a fever. If you are worried, call your doctor.' : h.state === 'stop' ? 'Do not run until a physiotherapist or doctor has looked at it.' : 'If it continues or gets worse, see a physiotherapist or doctor.'}</p>
    <h2 style={{ marginTop: '20px' }}>Suggested changes</h2>
    <div class="list">{changes.map((c) => <div key={c.d}><div class="row"><b>{DAYS[c.d]}: {c.to.type === 'rest' ? 'Rest' : c.to.name}</b><b class="num">{c.to.km ? `${c.to.km} km` : ''}</b></div><p class="muted">{c.note}</p></div>)}</div>
    <p style={{ marginTop: '8px' }}>Your week goes from {from} to {to} km.</p>
    <div class="btns"><button class="btn alt" onClick={onClose}>Not now</button><button class="btn" onClick={onAccept}>Accept changes</button></div></Sheet>;
}

// ---------- Tailwind ----------
export const TailwindSheet = ({ level, health, text, onClose }: { level: Level; health: Health; text: string; onClose: () => void }) => <Sheet title="Tailwind" sub={`Level ${level.l} of ${TOP}`} onClose={onClose}>
  <div class="mid"><Mill level={level.l} size={184} still={resting(health)} big /><p class="big">{WIND[level.l]}</p><p class="muted">{windNext(level, health)}</p><p style={{ marginTop: '14px' }}>{text}</p></div>
  <details style={{ marginTop: '18px', borderTop: '1px solid var(--oat)' }}><summary><b>How it works</b><Chevron /></summary><div class="list">
    {[['Up', 'A week where you miss at most one run. The top levels take two such weeks.'], ['Same', 'You are hurt or ill, or the week is mostly rest.'], ['Down one', 'Two or more runs missed without telling me. A run on another day counts.']].map(([a, b]) => <div key={a}><b>{a}</b><p class="muted">{b}</p></div>)}
  </div></details></Sheet>;

// ---------- weeks ----------
const rangeText = (w: Week) => `${shortDate(w.monday)} to ${shortDate(addDays(w.monday, 6))}`;
const DayLines = ({ w }: { w: Week }) => <div class="list">{w.sessions.map((s, d) => <div key={d} class="row" style={{ flexWrap: 'wrap', gap: '0 12px' }}><span class="t" style={{ display: 'flex', gap: '10px', alignItems: 'center', flex: '1 1 0', minWidth: 'min-content' }}><span style={{ width: '2.5em' }}>{DAYS[d]}</span><span style={{ textAlign: 'left' }}>{s.type === 'rest' ? 'Rest' : s.name}{s.strength ? ', strength' : ''}</span></span><span class="num" style={{ marginLeft: 'auto' }}>{s.km ? `${s.km} km` : ''}</span></div>)}</div>;
export function WeekSheet({ w, phase, now, runs, onClose, onOpen }: { w: Week; phase: Phase; now: number; runs: Run[]; onClose: () => void; onOpen: () => void }) {
  const k = split(w.sessions), race = w.sessions.some((s) => s.type === 'race'), done = kmBetween(runs, w.monday, addDays(w.monday, 6));
  return <Sheet title={w.i === now ? 'This week' : `Week ${w.i + 1}`} sub={`${rangeText(w)}, ${phase.name}${w.light ? ', lighter week' : ''}`} onClose={onClose}>
    <div class="list" style={{ marginTop: '10px' }}><KV k="Planned">{k.km} km</KV>{w.i <= now && <KV k={w.i === now ? 'Completed so far' : 'Completed'}>{done} km</KV>}<KV k="Easy">{k.easy} km</KV>{!!k.hard && <KV k="Hard">{k.hard} km</KV>}{!!k.long && <KV k={race ? 'Race' : 'Long run'}>{k.long} km</KV>}{!!k.fast && <KV k="Hard part of it">{k.fast} km</KV>}</div>
    {w.i === now ? <div class="btns"><button class="btn alt" onClick={onOpen}>Open this week</button></div> : w.i > now ? <><p class="note">{w.light ? 'Less running, so your body can absorb the last weeks. ' : ''}An outline. The final version is written the Sunday before, from how your training went.</p><details><summary><b>See the days</b><Chevron /></summary><DayLines w={w} /></details></> : null}</Sheet>;
}
export function ReviewSheet({ next: n, sunday, onClose, onApprove }: { next: Next; sunday: boolean; onClose: () => void; onApprove: () => void }) {
  const w = n.week, hold = !w.km;
  return <Sheet title={hold ? `Week ${w.i + 1} is on hold` : `Week ${w.i + 1}`} sub={hold ? rangeText(w) : `${rangeText(w)}, ${w.km} km${n.approved ? ', approved' : sunday ? '' : ', draft'}`} onClose={onClose}>
    {n.stale && <p class="note"><b>This week has changed since you approved it.</b> Please look at it again.</p>}
    <h2 style={{ marginTop: '16px' }}>What to expect, and why</h2><div class="list">{n.why.map(([a, b]) => <div key={a}><b>{a}</b><p class="muted">{b}</p></div>)}</div>
    {!hold && <><h2 style={{ marginTop: '16px' }}>The days</h2><DayLines w={w} /></>}
    {!hold && !n.approved && (sunday ? <div class="btns"><button class="btn" onClick={onApprove}>Approve week {w.i + 1}</button></div> : <p class="note">You can approve it on Sunday, when I have seen the whole week. If you forget, it starts by itself on Monday.</p>)}</Sheet>;
}
