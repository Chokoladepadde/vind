// Dates are plain "YYYY-MM-DD" strings, so time zones can never shift a day.
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type Day = (typeof DAYS)[number];
export const FULL_DAY: Record<Day, string> = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(utc(d)).toISOString().slice(0, 10) === d;
export const addDays = (d: string, n: number) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5);
export const weekday = (d: string): Day => DAYS[(new Date(utc(d)).getUTCDay() + 6) % 7]!;
export const nextMonday = (d: string) => addDays(d, 7 - DAYS.indexOf(weekday(d)));
export const mondayOf = (d: string) => addDays(d, -DAYS.indexOf(weekday(d)));
export const shortDate = (d: string, year = false) => new Date(utc(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
export const longDate = (d: string, year = true) =>
  new Date(utc(d)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).replace(',', '');

/** "45:00" is minutes and seconds, "1:30:00" is hours, minutes and seconds. Anything else is null. */
export function parseTime(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/);
  if (!m) return null;
  const [h, min, s] = [+(m[1] ?? 0), +m[2]!, +m[3]!];
  if (s > 59 || (m[1] !== undefined && min > 59)) return null;
  return h * 3600 + min * 60 + s || null;
}
const two = (n: number) => String(n).padStart(2, '0');
export function formatTime(seconds: number): string {
  const s = Math.round(seconds), h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export const formatPace = (secondsPerKm: number) => `${formatTime(secondsPerKm)} /km`;
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) && +t > 0 ? +t : null;
}
