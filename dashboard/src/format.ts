// Time and number formatting. Times are in the browser's local zone.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

// 18:41
export function clock(t: number, seconds = false) {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}` + (seconds ? `:${pad(d.getSeconds())}` : "");
}

// "today 18:41" or "dec 19 03:14"
export function when(t: number) {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? "today" : `${MONTHS[d.getMonth()]} ${pad(d.getDate())}`} ${clock(t)}`;
}

// "4 min", "3h", "3h 12m", "6d 4h"
export function dur(ms: number) {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h}h ${min % 60}m` : `${h}h`;
  return h % 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${Math.floor(h / 24)}d`;
}

// 100 → "100%", 99.7222 → "99.72%"
export function pct(n: number | null) {
  if (n === null) return "—";
  return n === 100 ? "100%" : `${n.toFixed(2)}%`;
}

// "18:41:07" today, "dec 19 03:14:05" on any other day
export function stamp(t: number) {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? "" : `${MONTHS[d.getMonth()]} ${pad(d.getDate())} `}${clock(t, true)}`;
}

// A running duration that visibly ticks: "42s", "4m 07s", then dur()
export function ticking(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad(s % 60)}s`;
  return dur(ms);
}
