import { useEffect, useRef, useState } from 'preact/hooks';
import { type Option, REASONS, type Reason, expectedKm, moves, options, timesFor } from '../core/change';
import { type Week, type WeekPlan } from '../core/plan';
import { hardKm } from '../core/sessions';
import { DAYS, FULL_DAY, addDays } from '../core/time';
import { about, duration } from './bits';
import type { Coach } from './main';
import { One, Sheet } from './parts';

/** Change one session: say why, then choose. Nothing changes before a choice is made. */
export function ChangeSheet({ c, w, d, onClose, onUnwell, onTake }: { c: Coach; w: Week; d: number; onClose: () => void; onUnwell: () => void; onTake: (w: WeekPlan, said: string) => void }) {
  const s = w.sessions[d]!, P = c.plan.paces, day = FULL_DAY[DAYS[d]!], rest = !s.km, times = timesFor(s), [why, setWhy] = useState<Reason | null>(rest ? 'Move to another day' : null), [min, setMin] = useState(0), answer = useRef<HTMLDivElement>(null);
  useEffect(() => { if (why && !rest) answer.current?.scrollIntoView({ block: 'nearest' }); }, [why, min]);
  const from = expectedKm(w, c), len = (x: typeof s) => (x.km ? `${x.km} km, ${about(x, P.known).replaceAll(' ', '\u00a0')}` : 'Rest');
  const effect = (o: Option) => `Week: ${from} to ${o.km} km. ${o.lost ? (s.type === 'long' && o.to.type !== 'long' ? 'No long run this week.' : 'One hard session less.') : hardKm(o.to) < hardKm(s) ? 'Less hard running.' : s.type === 'easy' ? 'Hard sessions and long run unchanged.' : ''}`.trim();
  const list = why && why !== 'Move to another day' && (why !== 'Less time' || min || !times.length) ? options(w, d, why, c, P, min) : [], days = why === 'Move to another day' ? moves(w, d, c, c.plan) : [];
  const word = (x: typeof s) => (x.km ? `${x.name.toLowerCase()} (${x.km}\u00a0km)` : 'a rest day');
  return <Sheet title="Change session" sub={`${day}: ${s.name}${s.km ? `, ${len(s)}` : ''}`} onClose={onClose}>
    {!rest && <One label="What is the reason?" options={REASONS} value={why} onValue={(x) => { setWhy(x); setMin(0); }} />}
    <p style={{ marginTop: '12px' }}><button class="link" onClick={onUnwell}>Pain or ill?</button></p>
    <div ref={answer} aria-live="polite">
      {why === 'Less time' && (times.length ? <One label="How long do you have?" options={times} show={duration} value={min || null} onValue={setMin} /> : <p class="note">This run is already short. If there is no time at all, take the day off.</p>)}
      {why === 'Less time' && min > 0 && s.type === 'hard' && list[0]?.to.type !== 'hard' && <p class="note">{duration(min)} is too short for the hard work.</p>}
      {list.map((o) => <button key={o.to.name + o.to.km} class="opt" onClick={() => onTake(o.week, `${day} is now: ${o.to.name.toLowerCase()}`)}><span class="row wrap" style={{ alignItems: 'flex-start', gap: '0 12px' }}><b style={{ textAlign: 'left' }}>{o.to.name}</b>{o.to.km > 0 && <b>{len(o.to)}</b>}</span><span style={{ display: 'block', marginTop: '4px' }}>{o.to.why}</span><span class="muted" style={{ display: 'block', marginTop: '6px' }}>{effect(o)}</span></button>)}
      {why === 'Move to another day' && (days.length ? <><p class="note">{rest ? `Bring a session to ${day}. The two days swap.` : 'The two days swap sessions.'}</p>
        {days.map((m) => <button key={m.d} class="opt" onClick={() => onTake(m.week, rest ? `${w.sessions[m.d]!.name} moved to ${day}` : `${s.name} moved to ${FULL_DAY[DAYS[m.d]!]}`)}><b>{FULL_DAY[DAYS[m.d]!]}{addDays(w.monday, m.d) === c.today ? ' (today)' : ''}</b><span style={{ display: 'block', marginTop: '4px' }}>{day} becomes {word(m.back)}.</span>{m.note && <span class="muted" style={{ display: 'block', marginTop: '6px' }}>{m.note}</span>}{m.warn && <span class="err" style={{ display: 'block', marginTop: '6px' }}>{m.warn}</span>}</button>)}</>
        : <p class="note">{rest ? 'There are no sessions left to move this week.' : 'There are no open days left this week. Skip it rather than squeeze it into next week.'}</p>)}
    </div></Sheet>;
}
