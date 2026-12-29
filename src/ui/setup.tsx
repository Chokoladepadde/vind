import { useEffect, useRef, useState } from 'preact/hooks';
import { longNote } from '../core/coach';
import { buildPlan } from '../core/plan';
import { isKnown, realityCheck } from '../core/forecast';
import { AREAS, COURSES, DIFFICULTIES, DISTANCE_NAMES, type Draft, FREQUENCIES, INTERESTS, LEVELS, type Level, MODES, NONSTOP, type Profile, type Setup, STEPS, type Step, TRACKING, VOLUMES, emptyDraft, fromDraft, goalKm, problem, weeksInPlan } from '../core/profile';
import { DAYS, addDays, formatPace, formatTime, isDate, nextMonday, parseTime } from '../core/time';
import { Groups } from './groups';
import { Logo } from './logo';
import { Field, Hero, Many, One } from './parts';

export const TITLES: Record<Step, string> = {
  goal: 'What are you training for?', level: 'How would you rate your running?', form: 'How fast are you now?', injury: 'What is your injury history?',
  week: 'How does your week look?', plan: 'How should the plan feel?', interests: 'What else interests you?', tracking: 'How do you track your runs?',
};
const LEVEL_TEXT: Record<Level, string> = {
  Beginner: 'You can run 5 km without stopping.', Intermediate: 'You run regularly, without a structured plan.',
  Advanced: 'You run 10 km or more and do some intervals.', Competitive: 'You have followed structured plans and raced for years.',
};
const TRACK_TEXT: Record<Profile['tracking'], string> = { 'Garmin watch': 'Runs will arrive by themselves once Garmin is connected.', 'I log runs myself': 'You enter distance, effort and time if you know it.' };
type Set = (x: Partial<Draft>) => void;
export function StepFields({ step, d, set, now }: { step: Step; d: Draft; set: Set; now: string }) {
  switch (step) {
    case 'goal': {
      const km = goalKm(d), s = parseTime(d.goalTime);
      return <>
        <One label="Your goal" options={MODES} value={d.mode} onValue={(mode) => set({ mode })} />
        {d.mode === 'Get fitter' ? <p class="note">No race and no deadline. The plan builds your running up steadily, and you can add a race at any time.</p> : <>
        <Field label="Race" value={d.race} onValue={(race) => set({ race })} maxLength={80} />
        <Field label="Date" type="date" min={addDays(now, 28)} value={d.date} onValue={(date) => set({ date })} />
        <One label="Distance" options={[...DISTANCE_NAMES, 'Other'] as const} value={d.goalDistance} onValue={(goalDistance) => set({ goalDistance })} />
        {d.goalDistance === 'Other' && <Field label="Distance in km" inputMode="decimal" value={d.goalKm} onValue={(v) => set({ goalKm: v })} />}
        {d.mode === 'A target time' && <><Field label="Target time" placeholder="h:mm:ss" value={d.goalTime} onValue={(goalTime) => set({ goalTime })} />
        <p class="note">{km && s ? `That is ${formatPace(s / km)}.` : 'Enter a distance and a time to see the pace.'}</p></>}
        <One label="Course" options={COURSES} value={d.course} onValue={(course) => set({ course })} /></>}
      </>;
    }
    case 'level': return <>
      <div style={{ marginTop: '14px' }}>{LEVELS.map((v) => <button type="button" key={v} class="opt" aria-pressed={d.level === v} onClick={() => set({ level: v })}><b>{v}</b><br /><span class="muted">{LEVEL_TEXT[v]}</span></button>)}</div>
      <label class="check"><span>Allow extra mileage<br /><span class="muted">For runners used to high volume</span></span><input type="checkbox" checked={d.extraMileage} onChange={(e) => set({ extraMileage: e.currentTarget.checked })} /></label>
      {(d.level === 'Advanced' || d.level === 'Competitive') && <label class="check"><span>Many long runs<br /><span class="muted">For near-elite runners before a half or full marathon. Needs 60 km a week, 5 running days and few injuries.</span></span><input type="checkbox" checked={d.longRuns} onChange={(e) => set({ longRuns: e.currentTarget.checked })} /></label>}
    </>;
    case 'form': return <>
      <p class="muted" style={{ marginTop: '8px' }}>Pick a distance you have raced or run hard in the last few months.</p>
      <One label="Distance" options={[...DISTANCE_NAMES, 'Not sure'] as const} value={d.raceDistance} onValue={(raceDistance) => set({ raceDistance })} />
      {d.raceDistance === 'Not sure' ? <>
        <One label="How long can you run without stopping?" options={NONSTOP} value={d.nonstop} onValue={(nonstop) => set({ nonstop })} />
        <p class="note">That is fine. The first weeks are easy, and you run by feel instead of pace.</p>
      </> : d.raceDistance && <>
        <Field label="Time" placeholder="mm:ss or h:mm:ss" value={d.raceTime} onValue={(raceTime) => set({ raceTime })} />
        <Field label="When was that? (optional)" type="date" max={now} value={d.raceDate} onValue={(raceDate) => set({ raceDate })} />
      </>}
      <Field label="Kilometres in a normal week" inputMode="decimal" value={d.weeklyKm} onValue={(weeklyKm) => set({ weeklyKm })} />
    </>;
    case 'injury': return <>
      <One label="How often are you injured?" options={FREQUENCIES} value={d.injuryFrequency} onValue={(injuryFrequency) => set({ injuryFrequency })} />
      <Many label="Areas to watch" options={AREAS} value={d.injuryAreas} onValue={(injuryAreas) => set({ injuryAreas })} />
    </>;
    case 'week': return <>
      <One label="Running days to plan" options={[2, 3, 4, 5, 6, 7]} value={d.runDays} onValue={(runDays) => set({ runDays })} />
      <p class="muted" style={{ marginTop: '8px' }}>Extra runs still count. With 6 or 7 days, one is a very short recovery run.</p>
      <Many label="Days you can run" options={DAYS} value={d.availableDays} onValue={(availableDays) => set({ availableDays })} />
      <One label="Long run" options={DAYS} value={d.longRunDay} disabled={(x) => !d.availableDays.includes(x)} onValue={(longRunDay) => set({ longRunDay })} />
      <One label="Strength sessions on the calendar" options={[0, 1, 2, 3]} value={d.strengthDays} onValue={(strengthDays) => set({ strengthDays })} />
    </>;
    case 'plan': return <>
      <Field label="Start date" type="date" value={d.planStart} onValue={(planStart) => set({ planStart })} />
      <div class="chips">{([['Today', now], ['Tomorrow', addDays(now, 1)], ['Next Monday', nextMonday(now)]] as const).map(([l, v]) => <button type="button" key={l} class="chip" aria-pressed={d.planStart === v} onClick={() => set({ planStart: v })}>{l}</button>)}</div>
      {d.mode !== 'Get fitter' && isDate(d.planStart) && isDate(d.date) && d.planStart < d.date && <p class="muted" style={{ marginTop: '8px' }}>{weeksInPlan(d.planStart, d.date)} weeks until {d.race || 'the race'}.</p>}
      <One label="Training volume" options={VOLUMES} value={d.volume} onValue={(volume) => set({ volume })} />
      <One label="Difficulty" options={DIFFICULTIES} value={d.difficulty} onValue={(difficulty) => set({ difficulty })} />
    </>;
    case 'interests': return <>
      <Many label="Choose as many as you like" options={INTERESTS} value={d.interests} onValue={(interests) => set({ interests })} />
      <p class="note">Saved for later. The first version only plans running.</p>
    </>;
    case 'tracking': return <>
      <div style={{ marginTop: '14px' }}>{TRACKING.map((v) => <button type="button" key={v} class="opt" aria-pressed={d.tracking === v} onClick={() => set({ tracking: v })}><b>{v}</b><br /><span class="muted">{TRACK_TEXT[v]}</span></button>)}</div>
      <p class="note">Garmin is only open for some users while Vind is new. If your runs do not arrive, log them yourself. You can change this at any time.</p>
    </>;
  }
}
/** The last page of setup. Shows whether the goal holds, and blocks one that training cannot support. */
export function Summary({ setup, now, busy, saveLabel, onSave, onBack, onGo, onChange }: { setup: Setup; now: string; busy: boolean; saveLabel: string; onSave: () => void; onBack: () => void; onGo: (s: Step) => void; onChange: (x: Partial<Draft>) => void }) {
  const { goal, profile } = setup, far = canSave(setup, now) ? longNote(setup, buildPlan({ setup, weeks: [], runs: [], reports: [], today: now })) : null;
  const note = far && <p class="note"><b>Good to know</b><br />{far}</p>, justFinish = () => onChange({ mode: 'Just finish a race' });
  const save = <div class="btns"><button class="btn alt" onClick={onBack}>Back</button><button class="btn" aria-disabled={busy} onClick={() => !busy && onSave()}>{busy ? 'Saving' : saveLabel}</button></div>;
  if (goal.mode !== 'A target time') return <>
    <p class="note">{isKnown(profile) ? 'The plan starts from your current level and builds up gradually.' : 'The first weeks are easy, and every session is described by how it should feel. Add a time later to get exact paces.'}</p>{note}{save}
  </>;
  if (!isKnown(profile)) return <>
    <p class="note">A target of {formatTime(goal.seconds)} needs one recent time to compare with. You can start with just finishing and set a target later.</p>
    <div class="btns"><button class="btn alt" onClick={() => onGo('form')}>Add a time</button><button class="btn" onClick={justFinish}>Just finish</button></div>
  </>;
  const r = realityCheck(goal, profile, now), use = formatTime(r.suggested);
  return <>
    <p class="num" style={{ fontSize: 'min(3rem,20vw)', lineHeight: 1, margin: '20px 0 4px' }}>{formatTime(goal.seconds)}</p><p class="muted">Your target</p>
    <div class="list" style={{ marginTop: '12px' }}>
      <div class="row"><span class="muted">Form today, about</span><b class="num">{formatTime(r.form)}</b></div>
      <div class="row"><span class="muted">Best realistic by race day</span><b class="num">{formatTime(r.best)}</b></div>
    </div>
    {r.ok ? <>
      <p class="note">{r.slow ? 'This is slower than you could likely run today. That is fine if you want a relaxed race.' : 'Your current race time and weekly volume support this. Long runs decide whether you can hold the pace.'}</p>{note}{save}
    </> : <>
      <p class="note warn">I won't build a plan for {formatTime(goal.seconds)}. It needs faster progress than your training supports. I suggest {use}.</p>
      <div class="btns"><button class="btn alt" onClick={() => onGo('goal')}>Change goal</button><button class="btn" onClick={() => onChange({ goalTime: use })}>Use {use}</button></div>
      <p style={{ textAlign: 'center', marginTop: '8px' }}><button class="link" onClick={justFinish}>Just finish the race instead</button></p>
    </>}
  </>;
}
export function summaryTitle({ goal, profile }: Setup, now: string, ready: string): string {
  if (goal.mode !== 'A target time') return ready;
  if (!isKnown(profile)) return 'I cannot check that goal yet';
  return realityCheck(goal, profile, now).ok ? ready : 'This goal is not realistic yet';
}
export const canSave = ({ goal, profile }: Setup, now: string) => goal.mode !== 'A target time' || (isKnown(profile) && realityCheck(goal, profile, now).ok);
const KEY = 'vind.draft';
function savedDraft(now: string): { d: Draft; n: number } {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s?.d && Number.isInteger(s.n)) return { d: { ...emptyDraft(now), ...s.d }, n: Math.min(Math.max(0, s.n), STEPS.length) };
  } catch { /* start again */ }
  return { d: emptyDraft(now), n: 0 };
}
export function Onboarding({ now, onSave, onSignOut }: { now: string; onSave: (s: Setup) => Promise<string | null>; onSignOut: () => void }) {
  const [{ d, n }, put] = useState(() => savedDraft(now)), [err, setErr] = useState(''), [busy, setBusy] = useState(false), title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ d, n })); } catch { /* not kept */ } }, [d, n]);
  useEffect(() => { scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }, [n]);
  const set: Set = (x) => { setErr(''); put((s) => ({ ...s, d: { ...s.d, ...x } })); };
  const go = (to: number) => { setErr(''); put((s) => ({ ...s, n: to })); };
  const step = STEPS[n], setup = step ? null : fromDraft(d, now);
  // Something no longer fits, for example because days passed since the answers were given
  const broken = !step && !setup ? STEPS.findIndex((s) => problem(s, d, now)) : -1;
  useEffect(() => { if (broken >= 0) { put((s) => ({ ...s, n: broken })); setErr(problem(STEPS[broken]!, d, now) ?? ''); } }, [broken]);
  const next = () => { const e = problem(step!, d, now); if (e) setErr(e); else go(n + 1); };
  async function save() { setBusy(true); setErr(''); const e = await onSave(setup!); setBusy(false); if (e) setErr(e); else localStorage.removeItem(KEY); }
  return (
    <main class="plain">
      <Hero bar={<><Logo /><div><h1 ref={title} tabIndex={-1}>{step ? TITLES[step] : setup ? summaryTitle(setup, now, 'Your plan is nearly ready') : 'Vind'}</h1></div></>}>
        <div class="track" style={{ marginTop: '14px' }} role="img" aria-label={`Step ${n + 1} of ${STEPS.length + 1}`}><i style={{ width: `${((n + 1) / (STEPS.length + 1)) * 100}%` }} /></div>
      </Hero>
      <div class="body">
        <form class="card" style={{ paddingTop: 0, paddingBottom: '20px' }} noValidate onSubmit={(e) => { e.preventDefault(); if (step) next(); }}>
          {step && <StepFields step={step} d={d} set={set} now={now} />}
          {setup && <div style={{ paddingTop: '1px' }}><Summary setup={setup} now={now} busy={busy} saveLabel="Build my plan" onSave={save} onBack={() => go(STEPS.length - 1)} onGo={(s) => go(STEPS.indexOf(s))} onChange={set} /></div>}
          <p class="err" role="alert">{err}</p>
          {step && <div class="btns">{n > 0 && <button type="button" class="btn alt" onClick={() => go(n - 1)}>Back</button>}<button class="btn">Continue</button></div>}
        </form>
        {setup && canSave(setup, now) && <section class="card"><h2>Your answers</h2><Groups setup={setup} /></section>}
        <p style={{ textAlign: 'center' }}><button class="muted" style={{ minHeight: '44px', padding: '0 12px' }} onClick={onSignOut}>Sign out</button></p>
      </div>
    </main>
  );
}
