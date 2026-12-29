import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { WIND, resting } from '../core/coach';
import { raceOf, type Step } from '../core/profile';
import { DAYS, FULL_DAY, daysBetween, formatPace, formatTime, shortDate, today } from '../core/time';
import { type Year, records, yearOf } from '../core/watch';
import type { Run } from '../core/runner';
import type { Extra } from '../data/store';
import { Groups } from './groups';
import type { Coach } from './main';
import { Mill } from './mill';
import { Chevron, Face, Field, Hero, Sheet, TopBar } from './parts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
type Save = (x: { name?: string; picture?: string }, said: string, undo?: { picture: string }) => Promise<string | null>;

export function You({ c, extra: x, all, status, reading, onEdit, onWind, onSync, onMe, onError, children }: { c: Coach; extra: Extra; /** Every run we know, also from before the plan */ all: Run[]; status: JSX.Element; /** Runs read so far while Garmin is being read */ reading: number | null; onEdit: (s: Step) => void; onWind: () => void; onSync: () => void; onMe: Save; onError: (text: string) => void; children: ComponentChildren }) {
  const { goal, profile: p } = c.setup, race = raceOf(goal), left = race ? daysBetween(c.today, race.date) : 0, best = records(x.bests, p), year = yearOf(all, c.today);
  const [sheet, setSheet] = useState<'name' | 'picture' | null>(null), [crop, setCrop] = useState<{ c: HTMLCanvasElement; n: number } | null>(null), file = useRef<HTMLInputElement>(null), ask = () => { file.current!.value = ''; file.current!.click(); };
  async function chosen(f?: File) {
    if (!f) return;
    const r = await toCanvas(f);
    if (typeof r === 'string') return onError(r);
    setSheet(null); setCrop((o) => ({ c: r, n: (o?.n ?? 0) + 1 }));
  }
  return <>
    <Hero wind={c.level.now.l} bar={<TopBar title="You" />}><div class="me">
      <div class="face"><button class="fb" aria-label={x.picture ? 'Change your picture' : 'Add a picture'} onClick={() => (x.picture ? setSheet('picture') : ask())}><Face /></button><button class="wm" aria-label={`Tailwind: ${WIND[c.level.now.l]}`} onClick={onWind}><Mill level={c.level.now.l} size={42} still={resting(c.plan.health)} /></button></div>
      <div><button class={x.name ? 'nm' : 'add'} style={x.name ? undefined : { margin: 0 }} aria-label={x.name ? `${x.name}. Change your name` : undefined} onClick={() => setSheet('name')}>{x.name || 'Add your name'}</button><p class="dim">{p.level} • {p.weeklyKm} km a week</p>{!x.picture && <button class="add" onClick={ask}>Add a picture</button>}</div>
    </div></Hero>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => chosen(e.currentTarget.files?.[0])} />
    <div class="body">{status}
      <button class="ticket" onClick={() => onEdit('goal')}><span class="l"><span class="small muted">Your goal</span><b class="big" style={{ margin: '2px 0 6px' }}>{race ? race.race : 'Get fitter'}</b>{race ? <><b>{goal.mode === 'A target time' ? `${formatTime(goal.seconds)} • ${formatPace(goal.seconds / race.km)}` : 'Just finish'}</b><span class="small muted" style={{ marginTop: '2px' }}>{shortDate(race.date, true)} • {Math.round(race.km * 10) / 10} km • {race.course}</span></> : <span class="muted">No race, no end date</span>}</span>
        {race && left >= 0 && <span class="stub"><span class="num" style={{ fontSize: '2rem' }}>{left > 13 ? Math.floor(left / 7) : left}</span><span class="small muted" style={{ marginTop: '4px' }}>{left > 13 ? 'weeks left' : left === 1 ? 'day left' : 'days left'}</span></span>}</button>
      {best.length > 0 && <><h2 class="sec">{best.length > 1 ? 'Personal records' : 'Your best time'}</h2><div class="bibs" role="list" tabIndex={0} aria-label="Personal records">{best.map((b) => <div class="bib" role="listitem" key={b.name}><span class="top">{b.name}</span><span class="num">{formatTime(b.seconds)}</span><span class="small muted">{formatPace(b.seconds / b.km)}</span><span class="small muted">{b.day ? shortDate(b.day, true) : 'Added by you'}</span><span class="pin" /></div>)}</div></>}
      {year && <YearCard y={year} now={c.today} />}
      <button class="card" onClick={() => onEdit('week')}><span class="row"><b>Your week</b><Chevron /></span><span class="dots" aria-hidden="true">{DAYS.map((d) => <i key={d} class={d === p.longRunDay ? 'lr' : p.availableDays.includes(d) ? '' : 'no'}>{d[0]}</i>)}</span><span class="muted">{p.runDays} runs a week{p.availableDays.length > p.runDays ? `, on ${p.availableDays.length} possible days` : ''}. Long run on {FULL_DAY[p.longRunDay]}.{p.strengthDays ? ` Strength ${['', 'once', 'twice', 'three times'][p.strengthDays]}.` : ''}</span></button>
      <section class="card"><h2 style={{ marginBottom: '4px' }}>Settings</h2><Groups setup={c.setup} onEdit={onEdit} skip={['Goal', 'Your week']} /></section>
      <Garmin x={x} watch={p.tracking === 'Garmin watch'} reading={reading} onSync={onSync} onEdit={onEdit} />
      {children}</div>
    {sheet === 'name' && <NameSheet name={x.name} onClose={() => setSheet(null)} onSave={async (name) => { const e = await onMe({ name }, 'Name saved'); if (!e) setSheet(null); return e; }} />}
    {sheet === 'picture' && <PictureSheet src={x.picture} onClose={() => setSheet(null)} onAgain={ask} onRemove={async () => { const e = await onMe({ picture: '' }, 'Picture removed', { picture: x.picture }); if (!e) setSheet(null); return e; }} />}
    {crop && <CropSheet key={crop.n} src={crop.c} onClose={() => setCrop(null)} onAgain={ask} onUse={async (picture) => { const e = await onMe({ picture }, 'Picture saved'); if (!e) setCrop(null); return e; }} />}
  </>;
}
function YearCard({ y, now }: { y: Year; now: string }) {
  const top = Math.max(1, ...y.months), at = y.months.indexOf(top), weeks = y.year === now.slice(0, 4) ? Math.max(1, daysBetween(`${y.year}-01-01`, now) / 7) : 365 / 7;
  return <section class="card"><h2>Your {y.year}</h2><p style={{ marginTop: '10px' }}><span class="num" style={{ fontSize: '2.25rem', lineHeight: 1.1 }}>{y.km.toLocaleString('en-GB')}</span> <b class="big">km</b></p>
    <p class="muted" style={{ marginTop: '6px' }}>{y.hours > 0 ? `${y.hours} ${y.hours === 1 ? 'hour' : 'hours'} • ` : ''}{y.runs} {y.runs === 1 ? 'run' : 'runs'}{weeks >= 2 ? ` • about ${Math.round(y.km / weeks)} km a week` : ''}</p>
    <div class="yr" role="img" aria-label={`Kilometres per month. ${y.months.map((v, i) => (v ? `${MONTHS[i]} ${v}` : '')).filter(Boolean).join(', ')}`}>{y.months.map((v, i) => <div key={i} class={i === at ? 'hi' : ''}><span>{i === at && <b>{v}</b>}<i style={{ height: `${Math.round((v / top) * 60)}px` }} /></span><small>{MONTHS[i]![0]}</small></div>)}</div></section>;
}
const when = (at: string) => { const d = new Date(at), t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return today(d) === today() ? `today at ${t}` : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${t}`; };
function Garmin({ x, watch, reading, onSync, onEdit }: { x: Extra; watch: boolean; reading: number | null; onSync: () => void; onEdit: (s: Step) => void }) {
  const s = x.sync, last = s?.at ? `Last sync ${when(s.at)}.` : '';
  if (!watch) return <section class="card"><h2>Garmin</h2><p>You log your runs yourself. With a Garmin watch they can arrive on their own.</p><div class="btns"><button class="btn alt" onClick={() => onEdit('tracking')}>Change</button></div></section>;
  const text = reading !== null ? (reading ? `Reading your history. ${reading} activities so far.` : 'Looking for new runs.')
    : !s ? 'Not connected yet. Log your runs yourself for now.'
    : s.state === 'ok' ? `${last} ${s.whole ? 'New runs arrive when you open Vind.' : 'Some of your older runs are still missing.'}`
    : s.state === 'expired' ? `The Garmin key does not work any more. A key lasts up to a year. Create a new one in Garmin Connect and save it in Supabase as GARMIN_KEY. ${last}`
    : s.state === 'busy' ? `Garmin asks us to wait a little. ${last}`
    : s.state === 'none' ? 'Garmin is not open for your account yet. Log your runs yourself for now.'
    : s.state === 'missing' ? 'The Garmin connection is not set up yet. Log your runs yourself for now.'
    : `I could not reach Garmin. ${last}`;
  return <section class="card"><h2>Garmin</h2><p role="status">{text}</p>{s?.state !== 'none' && <div class="btns"><button class="btn alt" aria-disabled={reading !== null} onClick={() => { if (reading === null) onSync(); }}>{reading !== null ? 'Syncing' : 'Sync now'}</button></div>}</section>;
}

// ---------- name and picture ----------
/** A button's work that can fail: one at a time, with the reason underneath. */
function useWork() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  return { busy, err, run: async (f: () => Promise<string | null>) => { if (busy) return; setBusy(true); setErr(''); const e = await f(); if (e) { setErr(e); setBusy(false); } } };
}
function NameSheet({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (n: string) => Promise<string | null> }) {
  const [v, set] = useState(name), w = useWork();
  return <Sheet title="Your name" onClose={onClose}><form noValidate onSubmit={(e) => { e.preventDefault(); w.run(() => onSave(v.trim())); }}>
    <Field label="Name" maxLength={40} autoComplete="given-name" value={v} onValue={set} /><p class="err" role="alert">{w.err}</p>
    <div class="btns"><button type="button" class="btn alt" onClick={onClose}>Cancel</button><button class="btn" aria-disabled={w.busy}>{w.busy ? 'Saving' : 'Save'}</button></div></form></Sheet>;
}
function PictureSheet({ src, onClose, onAgain, onRemove }: { src: string; onClose: () => void; onAgain: () => void; onRemove: () => Promise<string | null> }) {
  const w = useWork();
  return <Sheet title="Your picture" onClose={onClose}><img class="crop" style={{ cursor: 'default' }} src={src} alt="Your picture now" /><p class="err" role="alert">{w.err}</p>
    <div class="btns"><button class="btn alt" aria-disabled={w.busy} onClick={() => w.run(onRemove)}>Remove</button><button class="btn" onClick={onAgain}>Choose another</button></div></Sheet>;
}
const SIDE = 512;
/** A smaller copy of the photo, so large ones move smoothly. Returns a reason when it cannot be opened. */
async function toCanvas(f: File): Promise<HTMLCanvasElement | string> {
  if (f.size > 30e6) return 'That picture is too large. Choose one under 30 MB.';
  const img = new Image(), url = URL.createObjectURL(f);
  try {
    img.src = url; await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } catch { return 'I could not open that file. Choose a photo, like a JPG or PNG.'; } finally { URL.revokeObjectURL(url); }
}
/** Move and zoom. What is saved is only the square on screen, without the photo's place and date. */
function CropSheet({ src, onClose, onAgain, onUse }: { src: HTMLCanvasElement; onClose: () => void; onAgain: () => void; onUse: (picture: string) => Promise<string | null> }) {
  const ref = useRef<HTMLCanvasElement>(null), at = useRef({ x: 0, y: 0 }), grip = useRef<[number, number] | null>(null), [zoom, setZoom] = useState(1), w = useWork();
  function draw(dx = 0, dy = 0) {
    const s = (SIDE / Math.min(src.width, src.height)) * zoom, wide = src.width * s, high = src.height * s, inside = (v: number, d: number) => Math.max(-(d - SIDE) / 2, Math.min((d - SIDE) / 2, v)), g = ref.current!.getContext('2d')!;
    at.current = { x: inside(at.current.x + dx, wide), y: inside(at.current.y + dy, high) };
    g.fillStyle = '#FDFBF7'; g.fillRect(0, 0, SIDE, SIDE); g.drawImage(src, (SIDE - wide) / 2 + at.current.x, (SIDE - high) / 2 + at.current.y, wide, high);
  }
  useEffect(() => draw(), [zoom]);
  const keys: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
  return <Sheet title="Your picture" sub="Drag to move. Use the slider to zoom." onClose={onClose}>
    <canvas ref={ref} class="crop" width={SIDE} height={SIDE} tabIndex={0} role="img" aria-label="Your picture. Move it with the arrow keys"
      onPointerDown={(e) => { grip.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={() => { grip.current = null; }} onPointerCancel={() => { grip.current = null; }}
      onPointerMove={(e) => { const p = grip.current; if (!p) return; const q = SIDE / e.currentTarget.clientWidth; draw((e.clientX - p[0]) * q, (e.clientY - p[1]) * q); grip.current = [e.clientX, e.clientY]; }}
      onKeyDown={(e) => { const k = keys[e.key]; if (k) { e.preventDefault(); draw(...k); } }} />
    <label class="field">Zoom<input type="range" min="1" max="4" step="0.01" value={zoom} onInput={(e) => setZoom(+e.currentTarget.value)} /></label><p class="err" role="alert">{w.err}</p>
    <div class="btns"><button class="btn alt" onClick={onAgain}>Choose another</button><button class="btn" aria-disabled={w.busy} onClick={() => w.run(() => onUse(ref.current!.toDataURL('image/jpeg', 0.88)))}>{w.busy ? 'Saving' : 'Use picture'}</button></div></Sheet>;
}
