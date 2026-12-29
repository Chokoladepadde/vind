import { type ComponentChildren, createContext } from 'preact';
import { useContext, useEffect } from 'preact/hooks';
import { useLayer } from './layer';
import { Logo } from './logo';

/** The contours behind the header. More, wider and faster with a higher Tailwind level. */
const Wind = ({ n }: { n: number }) => (
  <svg class="wind" style={{ '--t': `${26 - n * 2}s`, opacity: 0.06 + n * 0.02 }} viewBox="0 0 430 360" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: 3 + n * 2 }, (_, i) => {
      const y = -30 + i * (400 / (3 + n * 2)), a = 10 + n * 4;
      return <path key={i} d={`M-10 ${y + 40}C60 ${y + 40 - a} 120 ${y + 46 + a} 200 ${y + 24}S300 ${y - a} 350 ${y + 20}S410 ${y + 30} 440 ${y - 10}`} />;
    })}
  </svg>
);
export const Hero = ({ bar, children, wind = 2 }: { bar?: ComponentChildren; children?: ComponentChildren; wind?: number }) => (
  <header class="hero">
    <Wind n={wind} />
    {bar && <div class="bar">{bar}</div>}
    {children}
    <svg class="wave" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true">
      <path fill="#D6CFC4" d="M0 9C62 27 128 28 205 15S330 1 390 11V34H0Z" />
      <path fill="#F5F1EB" d="M0 13C62 31 132 32 210 19S332 7 390 17V34H0Z" />
    </svg>
  </header>
);
export const Person = () => <svg viewBox="0 0 24 24" aria-hidden="true"><circle class="fill" cx="12" cy="8" r="4.2" /><path class="fill" d="M4 20.5c.8-4 4-6 8-6s7.2 2 8 6" /></svg>;
export const Me = createContext({ name: '', picture: '' });
/** The runner's picture, or their initial, or a figure until they have given a name. */
export function Face() {
  const { name, picture } = useContext(Me), first = [...name.trim()][0];
  return picture ? <img src={picture} alt="" /> : first ? <span aria-hidden="true">{first.toUpperCase()}</span> : <Person />;
}
export const TopBar = ({ title, sub, onProfile }: { title: string; sub?: string; onProfile?: () => void }) => (
  <>
    <Logo />
    <div><h1 tabIndex={-1}>{title}</h1>{sub && <p class="dim">{sub}</p>}</div>
    {onProfile && <button class="ava" aria-label="Open You" onClick={onProfile}><Face /></button>}
  </>
);
export const Chevron = () => <svg class="ch" viewBox="0 0 8 14" aria-hidden="true"><path d="M1.5 1.5L7 7l-5.5 5.5" /></svg>;

export const Field = ({ label, value, onValue, ...rest }: { label: string; value: string; onValue: (v: string) => void; type?: 'text' | 'date' | 'email' | 'password'; placeholder?: string; inputMode?: 'decimal' | 'numeric' | 'text'; autoComplete?: string; min?: string; max?: string; maxLength?: number }) => (
  <label class="field">{label}<input {...({ type: 'text', ...rest } as object)} value={value} onInput={(e) => onValue(e.currentTarget.value)} /></label>
);
type Pick<T> = { label: string; options: readonly T[]; show?: (v: T) => string; disabled?: (v: T) => boolean };
const Chips = <T extends string | number>({ label, options, show = String, disabled, on, pick }: Pick<T> & { on: (v: T) => boolean; pick: (v: T) => void }) => (
  <fieldset>
    <legend>{label}</legend>
    <div class="chips">{options.map((v) => <button type="button" key={v} class="chip" aria-pressed={on(v)} disabled={disabled?.(v)} onClick={() => pick(v)}>{show(v)}</button>)}</div>
  </fieldset>
);
export const One = <T extends string | number>({ value, onValue, ...p }: Pick<T> & { value: T | null; onValue: (v: T) => void }) => <Chips {...p} on={(v) => v === value} pick={onValue} />;
export const Many = <T extends string | number>({ value, onValue, ...p }: Pick<T> & { value: T[]; onValue: (v: T[]) => void }) => (
  <Chips {...p} on={(v) => value.includes(v)} pick={(v) => onValue(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])} />
);

const Cross = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
/** Bottom panel. Escape, a tap outside and the phone's Back all close it. */
export function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useLayer(onClose);
  useEffect(() => { ref.current!.scrollTop = 0; ref.current!.querySelector<HTMLElement>('#sheet-title')?.focus({ preventScroll: true }); }, [title]);
  return (
    <dialog ref={ref} class="sheet" aria-labelledby="sheet-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current && e.clientY && e.clientY < ref.current!.getBoundingClientRect().top) onClose(); }}>
      <div class="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ textAlign: 'left' }}><h2 class="big" id="sheet-title" tabIndex={-1}>{title}</h2>{sub && <p class="muted">{sub}</p>}</div>
        <button class="x" aria-label="Close" onClick={onClose}><Cross /></button>
      </div>
      {children}
    </dialog>
  );
}
/** A page of its own on top of the tabs, with a way back. */
export function Page({ title, sub, side, wind, head, onClose, children }: { title: string; sub: string; side?: string; wind: number; head?: ComponentChildren; onClose: () => void; children: ComponentChildren }) {
  const ref = useLayer(onClose);
  useEffect(() => { ref.current!.scrollTop = 0; ref.current!.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); }, []);
  return (
    <dialog ref={ref} class="page" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <Hero wind={wind} bar={<><button class="back" aria-label="Back" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4M10.5 5.5L4 12l6.5 6.5" /></svg></button><div><h1 tabIndex={-1}>{title}</h1><p class="dim">{sub}</p></div>{side && <span class="num big">{side}</span>}</>}>{head}</Hero>
      <div class="body">{children}</div>
    </dialog>
  );
}
/** 1 to 10, with an extra answer for zero. */
export const Scale = ({ label, value, onValue, zero }: { label: string; value: number | null; onValue: (n: number) => void; zero?: string }) => (
  <div class="scale" role="group" aria-label={label}>
    {zero && <button type="button" class="chip wide" aria-pressed={value === 0} onClick={() => onValue(0)}>{zero}</button>}
    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button type="button" key={n} class="chip" aria-label={`${label} ${n} of 10`} aria-pressed={value === n} onClick={() => onValue(n)}>{n}</button>)}
  </div>
);
export const KV = ({ k, children }: { k: string; children: ComponentChildren }) => <div class="row"><span class="muted">{k}</span><b>{children}</b></div>;
export const Check = () => <svg class="ck" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.5 3.5L13 4.5" /></svg>;
export const Dumbbell = () => <svg class="db" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12M17 6v12M3.5 9v6M20.5 9v6M7 12h10" /></svg>;
