import { TOP } from '../core/coach';

// The windmill: the ring shows the level, the scene shows the strength. It stands still while the runner recovers.
const LEAN = [0, 0, 0, 0, 2, 5, 8, 12, 17];
const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(' ')})`;
const at = (a: number, R = 56) => `${(60 + R * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(60 - R * Math.cos((a * Math.PI) / 180)).toFixed(1)}`;
let ids = 0;
export function Mill({ level: l, size, still, big }: { level: number; size: number; still: boolean; big?: boolean }) {
  const t = (Math.max(l, 1) - 1) / 7, id = `mill${ids++}`;
  return (
    <svg class={`mill${big && !still ? ' on' : ''}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`Level ${l} of ${TOP}`} fill="none" stroke-linecap="round" style={{ '--d': `${(14 / (l + 0.5)).toFixed(1)}s` }}>
      <clipPath id={id}><circle cx="60" cy="60" r="48" /></clipPath>
      <g clip-path={`url(#${id})`}>
        <rect width="120" height="120" fill={mix([222, 233, 238], [112, 150, 172], still ? 0 : t)} />
        {!still && [[14, 34], [84, 30], [10, 58], [88, 62], [18, 78], [82, 80], [40, 20]].slice(0, Math.max(0, l - 1)).map(([x, y]) => <path key={x} d={`M${x} ${y}q6 -5 12 0t12 0`} stroke="#FDFBF7" stroke-width="3.5" opacity=".85" />)}
        <path d="M0 101Q60 87 120 101V120H0Z" fill="var(--air)" />
        {[20, 31, 88, 99].map((x) => <path key={x} d={`M${x} 99q1 -7 ${still ? 1 : (1 + t * 12).toFixed(1)} ${still ? -13 : (-13 + t * 7).toFixed(1)}`} stroke="var(--fjord)" stroke-width="3.5" />)}
        <g transform={`rotate(${still ? 0 : LEAN[l]} 60 98)`}>
          <path d="M51 48H69L76 98H44Z" fill="#FDFBF7" /><path d="M49 49Q60 32 71 49Z" fill="var(--fjord)" /><path d="M56 98V86a4 4 0 0 1 8 0V98Z" fill="var(--fjord)" />
          <g class="bl">{[25, 115, 205, 295].map((a) => <g key={a} transform={`rotate(${a} 60 46)`}><path d="M60 46V11" stroke="var(--fjord)" stroke-width="3.5" /><rect x="61" y="12" width="10" height="24" rx="1.5" fill="var(--clay)" /></g>)}</g>
          <circle cx="60" cy="46" r="4" fill="var(--fjord)" />
        </g>
      </g>
      {Array.from({ length: TOP }, (_, i) => <path key={i} d={`M${at(i * 45 + 5)}A56 56 0 0 1 ${at(i * 45 + 40)}`} stroke={i < l ? 'var(--fjord)' : 'var(--sand)'} stroke-width="6" />)}
    </svg>
  );
}
