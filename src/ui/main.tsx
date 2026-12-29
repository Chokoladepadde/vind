import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { afterEdit, applied, levelNow, read, suggestion, tally, toStore, waiting, weekResult } from '../core/coach';
import { DISTANCES, DISTANCE_NAMES, type Draft, type Setup, type Step, fromDraft, nextStart, problem, raceOf, toDraft } from '../core/profile';
import { type Input, type WeekPlan, kmOf, toSave } from '../core/plan';
import { basis, isKnown, likelyRange, raceTime, verdict } from '../core/forecast';
import { canChange } from '../core/change';
import type { Report, Run } from '../core/runner';
import { type Session, rest } from '../core/sessions';
import { addDays, daysBetween, formatPace, formatTime, longDate } from '../core/time';
import type { Data, Op, Store } from '../data/store';
import { ChangeSheet } from './change';
import { Groups } from './groups';
import { Hero, KV, Person, Sheet, TopBar } from './parts';
import { PlanTab } from './plan';
import { SessionPage } from './session';
import { StepFields, Summary, TITLES, canSave, summaryTitle } from './setup';
import { EaseSheet, LogSheet, ReviewSheet, TailwindSheet, UnwellSheet, WeekSheet } from './sheets';
import { Today } from './today';

export type Open = { k: 'log'; day: string; run?: Run } | { k: 'unwell'; start: 'ask' | 'pain' } | { k: 'change'; day: string } | { k: 'ease' } | { k: 'wind' } | { k: 'week'; i: number } | { k: 'review' } | { k: 'edit'; step: Step };
type Tab = 'today' | 'plan' | 'progress' | 'you';
const TABS: [Tab, string, JSX.Element][] = [
  ['today', 'Today', <svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M3.5 10.5L12 3.5l8.5 7V19a1.8 1.8 0 0 1-1.8 1.8H5.3A1.8 1.8 0 0 1 3.5 19z" /><path class="cut" d="M12 20.5V15" /></svg>],
  ['plan', 'Plan', <svg viewBox="0 0 24 24" aria-hidden="true"><rect class="fill" x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 2.5V6M16 2.5V6" /><path class="cut" d="M4.5 10h15M8 14.5h8" /></svg>],
  ['progress', 'Progress', <svg viewBox="0 0 24 24" aria-hidden="true"><rect class="fill" x="3.5" y="13" width="4" height="7.5" rx="1" /><rect class="fill" x="10" y="8.5" width="4" height="12" rx="1" /><rect class="fill" x="16.5" y="3.5" width="4" height="17" rx="1" /></svg>],
  ['you', 'You', <Person />],
];
/** Everything a screen needs to know about the plan, worked out once per change. */
export function useCoach(input: Input) {
  return useMemo(() => {
    const { plan, next } = read(input), level = levelNow(plan, input), week = plan.finished ? undefined : plan.weeks[plan.now];
    const changes = week && waiting(week, plan.health) ? suggestion(week, plan.health, input, plan.paces) : [];
    return { ...input, plan, next, level, week, changes };
  }, [input]);
}
export type Coach = ReturnType<typeof useCoach>;

export function Main({ store, setup, data, offline, now, onData, onSave, onSignOut }: { store: Store; setup: Setup; data: Data; offline: boolean; now: string; onData: (d: Data) => void; onSave: (s: Setup) => Promise<string | null>; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>('today'), [open, setOpen] = useState<Open | null>(null), [page, setPage] = useState<string | null>(null), [toast, putToast] = useState<{ text: string; undo?: WeekPlan } | null>(null), setToast = (text: string, undo?: WeekPlan) => putToast({ text, undo }), [unsent, setUnsent] = useState(() => store.waiting()), [leaving, setLeaving] = useState(false), first = useRef(true);
  const input = useMemo<Input>(() => ({ setup, ...data, today: now }), [setup, data, now]), c = useCoach(input), close = () => setOpen(null);
  const put = (...ops: Op[]) => { onData(store.put(ops)); store.send().then(setUnsent); };
  // Weeks are stored when they begin, so history never changes when the profile or the rules do
  useEffect(() => { const w = toStore(input); if (w.length) put(...w.map((row): Op => ({ t: 'week', row }))); }, [input]);
  useEffect(() => { const f = () => { store.send().then(setUnsent); }; f(); addEventListener('online', f); document.addEventListener('visibilitychange', f); return () => { removeEventListener('online', f); document.removeEventListener('visibilitychange', f); }; }, [store]);
  useEffect(() => { if (first.current) { first.current = false; return; } scrollTo(0, 0); document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }); }, [tab]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => putToast(null), toast.undo ? 10000 : 6000); return () => clearTimeout(t); }, [toast]);

  const week = (row: WeekPlan) => put({ t: 'week', row });
  /** After a run or a report: is there something this week should be adjusted for? */
  function told(op: Op, said: string, x: Partial<Data>) {
    const i = { ...input, ...x }, { plan } = read(i), w = plan.weeks[plan.now];
    put(op);
    if (w && !plan.finished && waiting(w, plan.health)) {
      if (suggestion(w, plan.health, i, plan.paces).length) return setOpen({ k: 'ease' });
      put({ t: 'week', row: { ...toSave(w), eased: plan.health.cause } });
    }
    close(); setToast(said);
  }
  const logged = (r: Run) => told({ t: 'run', row: r }, offline || !navigator.onLine ? 'Saved on this phone. It is sent when you are online.' : 'Run saved', { runs: [...data.runs.filter((x) => x.id !== r.id), r] });
  const reported = (r: Report) => told({ t: 'report', row: r }, r.kind === 'sick' ? 'Noted. Get well first.' : r.pain ? `Noted. ${r.pain < 4 ? 'The plan has room for this.' : 'Take care of it.'}` : 'Good. Start with one pain-free run.', { reports: [...data.reports, r] });
  function changed(next: WeekPlan, said: string) { const was = toSave(c.week!); week(toSave({ ...c.week!, sessions: next.sessions })); close(); setPage(null); setToast(said, was); }
  async function changeSetup(s: Setup) {
    const e = await onSave(s); if (e) return e;
    const w = afterEdit({ ...input, setup: s }, setup); if (w) week(w);
    close(); setToast(w ? 'Saved. The rest of this week follows your new answers.' : 'Saved'); return null;
  }
  const act = { open: setOpen, page: setPage, you: () => setTab('you'), closeWeek: (w: WeekPlan) => week({ ...toSave(w), closed: true }) };
  const status = <>{offline ? <p class="note oat" role="status"><b>No contact with the server</b><br />You see the plan last saved on this phone. Runs you log are kept and sent later.</p> : unsent > 0 && <p class="note oat" role="status">{unsent} {unsent === 1 ? 'change waits' : 'changes wait'} on this phone to be sent. <button class="link" onClick={() => store.send().then((n) => { setUnsent(n); setToast(n ? 'Still not sent. I keep trying.' : 'Everything is sent'); })}>Send now</button></p>}</>;
  const { plan } = c, wind = c.level.now.l, w = open?.k === 'week' ? plan.weeks[open.i] : undefined, daySession = (day: string) => { const x = plan.weeks.find((q) => q.monday <= day && addDays(q.monday, 6) >= day); return x && x.sessions[daysBetween(x.monday, day)]!; };
  const REST: Session = rest('Nothing is planned for this day.');
  const windText = c.week?.closed ? weekResult(c.week, tally(c.week, input), c.level.now, c.level.before).text : plan.now < 0 ? 'Your first level comes after your first week.' : plan.finished ? 'The wind you built is still yours.' : tallyWords(c);
  return <>
    <main class="tabbed">
      {tab === 'today' && <Today c={c} status={status} act={act} />}
      {tab === 'plan' && <PlanTab c={c} status={status} act={act} />}
      {tab === 'progress' && <Progress c={c} status={status} act={act} />}
      {tab === 'you' && <><Hero wind={wind} bar={<TopBar title="You" />} /><div class="body">{status}
        <section class="card"><h2>Training profile</h2><Groups setup={setup} onEdit={(step) => setOpen({ k: 'edit', step })} /></section>
        <section class="card"><h2>Garmin</h2><p>Not connected yet. Log your runs yourself for now.</p></section>
        <div class="btns" style={{ marginTop: 0 }}><button class="btn alt" onClick={() => (store.waiting() && !leaving ? setLeaving(true) : onSignOut())}>{leaving ? 'Sign out and lose unsent runs' : 'Sign out'}</button></div>{leaving && <p class="err" role="alert">{store.waiting()} changes have not reached the server. They are deleted from this phone if you sign out now.</p>}</div></>}
    </main>
    <nav aria-label="Main">{TABS.map(([k, l, icon]) => <button key={k} aria-current={k === tab ? 'page' : undefined} onClick={() => (k === tab ? scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) : setTab(k))}>{icon}{l}</button>)}</nav>
    {page && <SessionPage key={page} day={page} session={daySession(page) ?? REST} c={c} onClose={() => setPage(null)} onChange={canChange(plan, input, page) ? () => setOpen({ k: 'change', day: page }) : undefined} onLog={(run) => setOpen({ k: 'log', day: page, run })} />}
    {open?.k === 'log' && <LogSheet key={`log ${open.run?.id ?? open.day}`} day={open.day} run={open.run} session={daySession(open.day) ?? REST} watch={setup.profile.injuryAreas} onClose={close} onSave={logged} onDelete={(r) => { put({ t: 'gone', id: r.id }); close(); setToast('Run deleted'); }} />}
    {open?.k === 'unwell' && <UnwellSheet health={plan.health} day={now} watch={setup.profile.injuryAreas} start={open.start} onClose={close} onReport={reported} />}
    {open?.k === 'change' && c.week && canChange(plan, input, open.day) && <ChangeSheet key={`change ${open.day}`} c={c} w={c.week} d={daysBetween(c.week.monday, open.day)} onClose={close} onUnwell={() => setOpen({ k: 'unwell', start: 'ask' })} onTake={changed} />}
    {open?.k === 'ease' && c.week && c.changes.length > 0 && <EaseSheet changes={c.changes} health={plan.health} from={kmOf(c.week.sessions)} to={kmOf(applied(c.week, c.changes, '').sessions)} onClose={close} onAccept={() => { week(toSave(applied(c.week!, c.changes, plan.health.cause!))); close(); setToast('Your week is now easier'); }} />}
    {open?.k === 'wind' && <TailwindSheet level={c.level.now} health={plan.health} text={windText} onClose={close} />}
    {w && <WeekSheet w={w} phase={plan.phases.find((p) => w.i < p.to)!} now={plan.now} runs={data.runs} onClose={close} onOpen={() => { close(); setTab('today'); }} />}
    {open?.k === 'review' && c.next && <ReviewSheet next={c.next} sunday={addDays(c.next.week.monday, -1) === now} onClose={close} onApprove={() => { week({ ...toSave(c.next!.week), approved: true }); close(); setToast(`Week ${c.next!.week.i + 1} approved`); }} />}
    {open?.k === 'edit' && <Edit step={open.step} setup={setup} now={now} fresh={plan.finished} onClose={close} onSave={changeSetup} />}
    <div class="toast" role="status">{toast && <>{toast.text}{toast.undo && <button class="link" onClick={() => { week(toast.undo!); setToast('Changed back'); }}>Undo</button>}</>}</div>
  </>;
}
function tallyWords(c: Coach): string {
  if (!c.week) return '';
  const h = c.plan.health.state, t = tally(c.week, c);
  return h !== 'ok' && h !== 'back' ? 'Your level is safe. Rest, and pick it up when you are ready.' : t.missed > 1 ? `${t.missed} planned runs have not been logged. If you ran on another day, log it and it counts.` : 'Follow your plan and the wind grows. If you are hurt or ill, it waits for you.';
}

function Progress({ c, status, act }: { c: Coach; status: JSX.Element; act: { open: (o: Open) => void; page: (d: string) => void; you: () => void } }) {
  const { setup: { goal, profile: p }, runs } = c, known = isKnown(p) ? p : null, recent = [...runs].sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at)).slice(0, 12), longest = runs.reduce<Run | null>((a, r) => (!a || r.km > a.km ? r : a), null);
  return <><Hero wind={c.level.now.l} bar={<TopBar title="Progress & Insights" onProfile={act.you} />} /><div class="body">{status}
    <section class="card"><h2>Race Predictions</h2>{known ? <>
      {goal.mode === 'A target time' && <p>{verdict(goal.seconds, raceTime(known, goal.km)).long} Your goal is {formatTime(goal.seconds)}.</p>}
      <div class="list" style={{ marginTop: '8px' }}>{DISTANCE_NAMES.map((n) => <KV key={n} k={n}>{likelyRange(raceTime(known, DISTANCES[n]))}</KV>)}</div><p class="small muted">Likely times if you raced today. {basis(known, c.today)}</p></>
      : <><p>I need one time to work from. Run 5 km as fast as you can hold all the way, or add an old result.</p><div class="btns"><button class="btn alt" onClick={() => act.open({ k: 'edit', step: 'form' })}>Add a time</button></div></>}</section>
    <section class="card"><h2>Recent runs</h2>{recent.length ? <><div class="list">{recent.map((r) => <button key={r.id} class="row" onClick={() => act.page(r.day)}><span><b>{longDate(r.day, false)}</b><br /><span class="small muted">Effort {r.effort}{r.pain ? `, pain ${r.pain}` : ''}{r.seconds ? `, ${formatPace(r.seconds / r.km)}` : ''}</span></span><b class="num">{r.km} km</b></button>)}</div>{longest && <p class="small muted" style={{ marginTop: '8px' }}>Your longest run here is {longest.km} km.</p>}</> : <p>Your runs appear here when you have logged them.</p>}</section>
    <section class="card"><h2>Pace and fitness</h2><p>Your trends appear here when Garmin is connected.</p></section></div></>;
}

const CHECKED: Step[] = ['goal', 'form', 'level']; // these decide whether the goal is realistic
function Edit({ step: from, setup, now, fresh, onClose, onSave }: { /** The last plan is over, so a new goal starts a new one */ fresh: boolean; step: Step; setup: Setup; now: string; onClose: () => void; onSave: (s: Setup) => Promise<string | null> }) {
  const [d, put] = useState<Draft>(() => ({ ...toDraft(setup), ...(fresh ? { planStart: nextStart(raceOf(setup.goal)!, now) } : {}) })), [step, setStep] = useState(from), [check, setCheck] = useState<Setup | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const ready = (x: Draft) => fromDraft(x, now, step !== 'goal');
  async function save(s: Setup) { setBusy(true); setErr(''); const e = await onSave(s); if (e) { setErr(e); setBusy(false); } }
  function next(e: Event) {
    e.preventDefault();
    if (busy) return;
    const p = problem(step, d, now), s = ready(d);
    if (!p && !s && fresh && problem('plan', d, now)) return setErr(`That race is too soon. After the easy weeks your plan starts on ${longDate(d.planStart)}, and it needs at least four weeks.`);
    if (p || !s) return setErr(p ?? 'Something in your profile no longer fits. Check your goal and plan dates.');
    if (CHECKED.includes(step) && !(step === 'level' && canSave(s, now))) { setErr(''); setCheck(s); } else save(s);
  }
  if (check) return <Sheet title={summaryTitle(check, now, 'Ready to save')} sub={check.goal.mode === 'Get fitter' ? 'Getting fitter' : check.goal.race} onClose={onClose}>
    <Summary setup={check} now={now} busy={busy} saveLabel="Save" onSave={() => save(check)} onBack={() => setCheck(null)} onGo={(s) => { setCheck(null); setStep(s); }}
      onChange={(x) => { const n = { ...d, ...x }; put(n); setCheck(ready(n)); }} /><p class="err" role="alert">{err}</p></Sheet>;
  return <Sheet title={TITLES[step]} onClose={onClose}><form noValidate onSubmit={next}>
    <StepFields step={step} d={d} now={now} set={(x) => { setErr(''); put((s) => ({ ...s, ...x })); }} /><p class="err" role="alert">{err}</p>
    <div class="btns"><button type="button" class="btn alt" onClick={onClose}>Cancel</button><button class="btn" aria-disabled={busy}>{busy ? 'Saving' : 'Save'}</button></div></form></Sheet>;
}
