import { type Kind, type Session, type Step, minutes } from '../core/sessions';

// Small views of one session, shared by Today, Plan and the session page.
const TAG: Record<Kind, string> = { rest: 'Rest', rec: 'Recovery', easy: 'Easy', long: 'Long run', mp: 'Race pace', thr: 'Threshold' };
export const tagText = (s: Session) => (s.type === 'race' ? 'Race' : s.name === 'Test jog' ? s.name : s.type === 'hard' ? s.name.replace(/ \d.*$/, '') : TAG[s.kind]);
export const Tag = ({ s }: { s: Session }) => <span class={`tag k-${s.kind}`}>{tagText(s)}</span>;
export const stepKind = (s: Session, x: Step): Kind => (x.lvl > 4 ? 'thr' : x.lvl > 3 ? 'mp' : s.type === 'hard' ? (x.lvl === 1 ? 'rec' : 'easy') : s.kind);
/** Width is distance, height is effort. */
export function Shape({ s, mini }: { s: Session; mini?: boolean }) {
  const top = Math.max(...s.steps.map((x) => x.lvl)), words = s.steps.length > 8 ? s.name : s.steps.map((x) => `${x.km} km ${x.label.toLowerCase()}`).join(', ');
  return <div class={`shape${mini ? ' mini' : top > 3 ? '' : ' flat'}`} {...(mini ? { 'aria-hidden': true } : { role: 'img', 'aria-label': words })}>{s.steps.map((x, i) => <i key={i} class={`k-${stepKind(s, x)}`} style={{ flex: `${x.km} 1 0`, height: `${top > 3 ? x.lvl * 20 : (x.lvl / top) * 100}%` }} />)}</div>;
}
export const duration = (m: number) => `${m > 59 ? `${Math.floor(m / 60)} h ` : ''}${m % 60 || m < 60 ? `${m % 60} min` : ''}`.trim();
export const paceText = (p: string) => (/\d:\d\d/.test(p) ? `${p} /km` : p);
/** Without a known pace the time is only a guess, so it is rounded and says "about". */
export const about = (s: Session, known: boolean) => (known ? duration(minutes(s)) : `about ${duration(Math.max(5, Math.round(minutes(s) / 5) * 5))}`);
export const feels = (s: Session) => (s.type === 'race' ? 'Start calmly. The race begins in the last third.' : /^(Intervals|Fartlek)/.test(s.name) ? 'Hard, but under control. You can say one or two words.' : { rest: '', rec: 'Very easy. Slower than feels natural.', easy: 'Easy. You can talk in full sentences.', long: 'Relaxed and long. You can talk all the way.', mp: 'Steady. The speed you want to hold on race day.', thr: 'Comfortably hard. You can say a few words at a time.' }[s.kind]);
export const effortText = ['', 'very easy', 'very easy', 'easy', 'easy', 'moderate', 'moderate', 'hard', 'hard', 'very hard', 'all out'];
/** Repeats are shown once, as "3 × 2 km". */
export function blocks(s: Session) {
  const out: { x: Step; n: number; jog?: string }[] = [];
  for (const x of s.steps) {
    const last = out[out.length - 1];
    if (x.label.startsWith('Jog') && last) { last.jog = x.label; continue; }
    if (last?.jog && last.x.label === x.label) { last.n++; continue; }
    out.push({ x, n: 1 });
  }
  return out;
}
