// Everything the panes show that is not a raw field: overall state, the
// banner, the uptime strip and the sparklines. Pure functions of a snapshot.
import type { Check, CheckState, Sample, Snapshot } from "./types";
import { clock, dur } from "./format";

export type Tone = "green" | "yellow" | "red" | "faint" | "muted";

// Tailwind only ships classes it can see written out, so map tones here.
export const TEXT: Record<Tone, string> = {
  green: "text-green",
  yellow: "text-yellow",
  red: "text-red",
  faint: "text-faint",
  muted: "text-muted",
};

export const GLYPH: Record<CheckState, [string, Tone]> = {
  ok: ["●", "green"],
  warn: ["●", "yellow"],
  crit: ["▲", "red"],
  unknown: ["○", "faint"],
};

const MIN = 60_000;
const HOUR = 60 * MIN;

// "1 failing · 1 warning", "all passing"
export function checksSummary(checks: Check[]) {
  const bad = checks.filter((c) => c.state === "crit").length;
  const warn = checks.filter((c) => c.state === "warn").length;
  const parts = [bad && `${bad} failing`, warn && `${warn} warning`].filter(Boolean);
  return parts.length ? parts.join(" · ") : "all passing";
}

// The trailing run of samples with the same reachability as the latest one.
function currentRun(history: Sample[]) {
  const last = history.at(-1);
  if (!last) return null;
  let i = history.length - 1;
  while (i > 0 && history[i - 1].reachable === last.reachable) i--;
  return { since: history[i].t, count: history.length - i, whole: i === 0 };
}

export function overall(s: Snapshot, now: number) {
  const run = currentRun(s.history);
  if (!s.reachable) {
    const since = run
      ? `unreachable since ${clock(run.since)} (${dur(now - run.since)}) · ${run.count} checks failed`
      : "unreachable";
    return { text: "▲ DOWN", tone: "red" as Tone, since };
  }
  const up = !run ? "up" : run.whole ? `up at least ${dur(now - run.since)}` : `up ${dur(now - run.since)} · back since ${clock(run.since)}`;
  const issues = s.checks.some((c) => c.state === "crit" || c.state === "warn");
  return {
    text: "● ONLINE",
    tone: (issues ? "yellow" : "green") as Tone,
    since: issues ? `${up} · ${checksSummary(s.checks)}` : up,
  };
}

// Disk growth over the last hour and when it fills at the recent rate.
export function diskTrend(history: Sample[], now: number) {
  const hour = history.filter((h) => h.t > now - HOUR && h.disk !== null);
  const last = hour.at(-1);
  if (!last || last.disk === null) return { grew: null, fullIn: null };

  // The latest low point, i.e. where the current climb started.
  const low = hour.reduce((a, b) => (b.disk! <= a.disk! ? b : a));
  const grew = last.disk - low.disk! >= 5 ? `grew ${Math.round(last.disk - low.disk!)} points in the last ${dur(now - low.t)}` : null;

  const recent = hour.filter((h) => h.t > now - 30 * MIN);
  const perMin = (last.disk - recent[0].disk!) / Math.max(1, (last.t - recent[0].t) / MIN);
  const fullIn = perMin > 0.001 ? `full in ~${dur(((100 - last.disk) / perMin) * MIN)}` : null;
  return { grew, fullIn };
}

export function banner(s: Snapshot, now: number) {
  // Only an alert sent during the open incident counts as "we emailed you".
  const open = s.incident && s.incident.endedAt === null ? s.incident : null;
  const a = s.lastAlert;
  const emailed =
    a && !a.recovered && a.at && (!open?.startedAt || a.at >= open.startedAt - 60_000) ? `we emailed you at ${clock(a.at)}` : null;
  const since = open?.startedAt ? `open since ${clock(open.startedAt)} (${dur(now - open.startedAt)})` : null;

  if (!s.reachable) {
    const run = currentRun(s.history);
    return {
      tone: "crit" as const,
      title: open?.summary || "your server is not responding",
      // What our probe saw: no ssh greeting from the server, and the website's answer or none.
      detail: [
        run && `since ${clock(run.since)}`,
        `probe: no ssh greeting, ${s.http.status === null ? "no http answer" : `http ${s.http.status}`}`,
        emailed,
      ],
    };
  }
  const crit = s.checks.find((c) => c.state === "crit");
  if (crit) {
    const isDisk = crit.id === "disk" && s.disk.pct !== null;
    const trend = isDisk ? diskTrend(s.history, now) : null;
    const computed = isDisk ? `disk ${Math.round(s.disk.pct!)}% full` : `${crit.label} ${crit.value === "—" ? "failing" : crit.value}`;
    return {
      tone: "crit" as const,
      title: open?.summary || computed,
      detail: [since, trend?.grew, trend?.fullIn && `${trend.fullIn} at this rate`, !isDisk && crit.threshold, emailed],
    };
  }
  // An incident the checker still holds open, though no check is crit now.
  if (open) {
    return { tone: "crit" as const, title: open.summary || `${open.label} incident`, detail: [since, emailed] };
  }
  const warn = s.checks.find((c) => c.state === "warn");
  if (warn) {
    return { tone: "warn" as const, title: `${warn.label} ${warn.value}`, detail: [warn.threshold] };
  }
  return null;
}

// The amber lines the checker uses, for colouring history blocks.
const AMBER = { httpMs: 800, disk: 80, mem: 85 };
const amber = (h: Sample) =>
  (h.httpMs ?? 0) > AMBER.httpMs || (h.disk ?? 0) >= AMBER.disk || (h.mem ?? 0) >= AMBER.mem;

// Splits [now - span, now] into n equal buckets of samples.
function buckets(history: Sample[], now: number, span: number, n: number) {
  const out: Sample[][] = Array.from({ length: n }, () => []);
  for (const h of history) {
    const i = Math.floor(((h.t - (now - span)) / span) * n);
    if (i >= 0 && i < n) out[i].push(h);
    else if (i === n) out[n - 1].push(h);
  }
  return out;
}

// What the uptime figure and strip cover: the checker holds an hour of
// samples, less when it started under an hour ago.
export function uptimeWindow(s: Snapshot, now: number) {
  const first = s.uptime.since ?? s.history[0]?.t ?? null;
  return first === null || now - first >= HOUR - MIN ? "1h" : "since start";
}

// Uptime strip: 60 one-minute blocks over the last hour.
export const STRIP_BLOCKS = 60;
export function strip(history: Sample[], now: number) {
  return buckets(history, now, HOUR, STRIP_BLOCKS).map((b) =>
    b.length === 0 ? "none" : b.some((h) => !h.reachable) ? "down" : b.some(amber) ? "warn" : "up",
  );
}

const BLOCKS = "▁▂▃▄▅▆▇█";

// Last hour as 30 block characters, one per 2 minutes. A red dot marks a
// stretch where the server did not answer, a faint floor one with no data.
export function spark(history: Sample[], now: number, key: "httpMs" | "cpu" | "disk", max: number) {
  return buckets(history, now, HOUR, 30).map((b) => {
    const vals = b.filter((h) => h.reachable).map((h) => h[key]).filter((v): v is number => v !== null);
    if (b.length && !vals.length) return { ch: "·", tone: "red" };
    if (!vals.length) return { ch: BLOCKS[0], tone: "faint" };
    const avg = vals.reduce((a, v) => a + v, 0) / vals.length;
    return { ch: BLOCKS[Math.max(0, Math.min(7, Math.floor((avg / max) * 8)))], tone: null };
  });
}

// Percentage for a check's block bar: live while known, last seen while not.
export function checkPct(c: Check, s: Snapshot) {
  if (c.state === "unknown") return c.lastSeen;
  if (c.id === "disk") return s.disk.pct;
  if (c.id === "mem" || c.id === "memory") return s.mem.pct;
  if (c.id === "cpu") return s.cpu.pct;
  return null;
}
