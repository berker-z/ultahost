// ?mock=ok|disk|down: the mockup's three states as wire-format snapshots,
// so the UI can be demoed without the checker. They pass through adapt()
// like real data. Times are relative to page load.

export type MockKey = "ok" | "disk" | "down";
export const MOCKS: [MockKey, string][] = [["ok", "healthy"], ["disk", "disk filling"], ["down", "down"]];

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TICK = 10_000;

// The mockup's last-hour series, 30 points 2 minutes apart.
const LAT = [140,138,151,149,142,160,139,137,144,150,155,148,141,139,146,152,147,143,140,138,145,149,151,142,139,141,148,153,147,142];
const CPU = [8,10,9,12,11,15,9,8,10,12,13,11,9,8,10,14,12,11,9,10,12,13,11,10,9,8,11,13,12,12];
const DISK = Array(30).fill(41);
const DISK_FILLING = [41,41,41,42,45,50,55,58,62,66,70,73,76,79,81,83,85,86,87,88,89,90,90,91,91,92,92,93,93,93];
const LAT_SLOW = [140,142,151,149,160,190,240,310,420,500,610,700,760,820,870,910,880,900,930,910,905,915,920,910,900,915,925,918,912,910];
const CPU_BUSY = [8,10,12,18,22,25,20,22,24,21,23,22,20,21,22,24,22,23,21,20,22,23,24,22,21,20,22,23,22,22];

// An hour of 10s samples (360), what the checker holds and sends.
function history(now: number, lat: number[], cpu: number[], disk: number[], downFor = 0) {
  const n = HOUR / TICK;
  return Array.from({ length: n }, (_, i) => {
    const t = now - (n - 1 - i) * TICK;
    const k = Math.max(0, 29 - Math.floor((now - t) / (2 * MIN)));
    const reachable = i < n - downFor;
    return {
      t,
      reachable,
      httpMs: reachable ? lat[k] : null,
      cpu: reachable ? cpu[k] : null,
      disk: reachable ? disk[k] : null,
      mem: reachable ? 38 : null,
    };
  });
}

function daysAgo(now: number, days: number, h: number, m: number) {
  const d = new Date(now - days * DAY);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

// Wire-format incidents and the events that tell their story, newest
// first like the checker sends them.
type Ev = { id: string; t: number; level: string; kind: string; source: string; message: string };
type Inc = { id: string; startedAt: number; endedAt: number | null; checks: string[]; summary: string };

let seq = 0;
const ev = (t: number, level: string, kind: string, source: string, message: string): Ev =>
  ({ id: `m${++seq}`, t, level, kind, source, message });

// One incident: the check goes bad, the incident opens, we email; then
// (if it ended) the check recovers, the incident closes, we email again.
function story(start: number, mins: number | null, check: string, bad: string, good: string, summary: string, pre: Ev[] = []) {
  const id = `inc-${start}`;
  const inc: Inc = { id, startedAt: start, endedAt: mins === null ? null : start + mins * MIN, checks: [check], summary };
  const evs: Ev[] = [
    ...pre,
    ev(start, "crit", "state", check, bad),
    ev(start + 1000, "crit", "incident-open", check, `incident opened: ${summary}`),
    ev(start + 20_000, "info", "alert", "alerts", `emailed ops@customer.example: ${summary}`),
  ];
  if (inc.endedAt !== null) {
    evs.push(
      ev(inc.endedAt, "ok", "state", check, good),
      ev(inc.endedAt + 1000, "ok", "incident-close", check, `incident closed after ${mins} min`),
      ev(inc.endedAt + 15_000, "info", "alert", "alerts", `emailed ops@customer.example: ${check} recovered`),
    );
  }
  return { inc, evs };
}

function pastStories(now: number) {
  return [
    story(daysAgo(now, 2, 3, 2), 12, "reachable", "reachable warn → crit (no answer)", "reachable crit → ok", "reachable crit"),
    story(daysAgo(now, 13, 22, 40), 180, "disk", "disk 91% (alert 90%)", "disk 52% after cleanup", "disk 91% full",
      [ev(daysAgo(now, 13, 21, 55), "warn", "state", "disk", "disk 80% (amber)")]),
    story(daysAgo(now, 21, 9, 15), 6, "website", "website ok → crit (502)", "website crit → ok (200)", "website crit"),
  ];
}

// Quiet background: restarts, a reboot from the panel, latency blips.
function noise(now: number): Ev[] {
  return [
    ev(daysAgo(now, 6, 14, 0), "info", "action", "checker", "reboot requested (graceful)"),
    ev(daysAgo(now, 6, 14, 0) + 9_000, "crit", "state", "reachable", "reachable warn → crit (no answer)"),
    ev(daysAgo(now, 6, 14, 0) + 34_000, "ok", "action", "reachable", "back up after reboot, 34s"),
    ev(daysAgo(now, 4, 11, 20), "warn", "state", "response", "response 870 ms (amber 800)"),
    ev(daysAgo(now, 4, 11, 24), "ok", "state", "response", "response 160 ms"),
    ev(daysAgo(now, 1, 9, 0), "info", "system", "checker", "checker started, polling every 10s"),
    ev(daysAgo(now, 1, 9, 0) + 12_000, "ok", "state", "syncthing", "syncthing running, 1 folder up to date"),
    ev(now - 50 * MIN, "warn", "state", "cpu", "cpu 93% for 5 min"),
    ev(now - 41 * MIN, "ok", "state", "cpu", "cpu 14%"),
  ];
}

function timeline(now: number, extra: { inc: Inc; evs: Ev[] }[], more: Ev[] = []) {
  const all = [...extra, ...pastStories(now)];
  return {
    incidents: all.map((s) => s.inc).sort((a, b) => b.startedAt - a.startedAt),
    events: [...all.flatMap((s) => s.evs), ...noise(now), ...more]
      .filter((e) => e.t <= now)
      .sort((a, b) => b.t - a.t),
  };
}

const check = (state: string, id: string, label: string, value: string, threshold: string, lastSeen?: number) => ({
  id, label, state, value, threshold, lastSeen,
});

// What the checker sends as "we email you when" (incidents.js alertRules).
const RULES = [
  { id: "reachable", when: "server unreachable", note: "for 2 checks (20s)" },
  { id: "website", when: "website answers ≥ 400 or not at all", note: "for 2 checks (20s)" },
  { id: "disk", when: "disk ≥ 90%", note: "for 2 checks (20s)" },
  { id: "syncthing", when: "syncthing stops", note: "for 2 checks (20s)" },
  { id: "recovered", when: "it recovers", note: "nothing failing for 2 checks (20s)", ok: true },
];

function base(now: number, hist: ReturnType<typeof history>) {
  const up = hist.filter((h) => h.reachable).length;
  return {
    checkedAt: now,
    host: "customer-vps",
    spec: { cpus: 2, memMb: 968, diskGb: 3.7 },
    uptime: { pct: Math.round((up / hist.length) * 10000) / 100, samples: hist.length, since: hist[0].t },
    history: hist,
    rules: RULES,
  };
}

export function mockSnapshot(key: MockKey, now = Date.now()): unknown {
  if (key === "disk") {
    return {
      ...base(now, history(now, LAT_SLOW, CPU_BUSY, DISK_FILLING)),
      reachable: true,
      http: { status: 200, ms: 910 },
      disk: { pct: 93, usedGb: 3.7, totalGb: 4 },
      mem: { pct: 44, usedMb: 450, totalMb: 1024 },
      cpu: { pct: 22 },
      checks: [
        check("ok", "reachable", "reachable", "yes", "crit after 2 failed checks"),
        check("ok", "website", "website", "200 OK", "http :80 answers < 400"),
        check("warn", "response", "response", "910 ms", "warn > 800 ms"),
        check("crit", "disk", "disk", "3.7/4 GB", "warn 80% · crit 90%"),
        check("ok", "memory", "memory", "450 MB", "warn 85%"),
        check("ok", "cpu", "cpu", "load 0.31", "warn 90% for 5 min"),
        check("ok", "syncthing", "syncthing", "running", "service active and health OK"),
      ],
      ...(() => {
        const open = story(now - 5 * MIN, null, "disk", "disk 90% (alert 90%)", "", "disk 93% full, filling ~1 GB/h",
          [ev(now - 22 * MIN, "warn", "state", "disk", "disk 80% (amber)"), ev(now - 18 * MIN, "warn", "state", "response", "response 840 ms (amber 800)")]);
        const { incidents, events } = timeline(now, [open], [ev(now - 2 * MIN, "crit", "state", "disk", "disk 93%, 0.3 GB free")]);
        return { incident: open.inc, incidents, events, lastAlert: { t: now - 5 * MIN + 20_000, message: "disk 93% full, filling ~1 GB/h" } };
      })(),
    };
  }
  if (key === "down") {
    const downFor = 24; // 4 minutes of 10s checks
    return {
      ...base(now, history(now, LAT, CPU, DISK, downFor)),
      reachable: false,
      http: { status: null, ms: null },
      disk: { pct: null, usedGb: null, totalGb: 4 },
      mem: { pct: null, usedMb: null, totalMb: 1024 },
      cpu: { pct: null },
      checks: [
        check("crit", "reachable", "reachable", "no", "crit after 2 failed checks"),
        check("crit", "website", "website", "timeout", "http :80 answers < 400"),
        check("unknown", "response", "response", "—", "warn > 800 ms"),
        check("unknown", "disk", "disk", "—", "warn 80% · crit 90%", 41),
        check("unknown", "memory", "memory", "—", "warn 85%", 38),
        check("unknown", "cpu", "cpu", "—", "warn 90% for 5 min", 12),
        check("unknown", "syncthing", "syncthing", "—", "service active and health OK"),
      ],
      ...(() => {
        const open = story(now - 4 * MIN, null, "reachable", "reachable warn → crit (no answer)", "", "reachable, website crit",
          [ev(now - 4 * MIN - 10_000, "warn", "state", "reachable", "reachable ok → warn (no answer)")]);
        const { incidents, events } = timeline(now, [open], [ev(now - 4 * MIN + 3000, "crit", "state", "website", "website ok → crit")]);
        return { incident: open.inc, incidents, events, lastAlert: { t: now - 4 * MIN + 20_000, message: "email sent: reachable, website crit" } };
      })(),
    };
  }
  return {
    ...base(now, history(now, LAT, CPU, DISK)),
    reachable: true,
    http: { status: 200, ms: 142 },
    disk: { pct: 41, usedGb: 1.6, totalGb: 4 },
    mem: { pct: 38, usedMb: 390, totalMb: 1024 },
    cpu: { pct: 12 },
    checks: [
      check("ok", "reachable", "reachable", "yes", "crit after 2 failed checks"),
      check("ok", "website", "website", "200 OK", "http :80 answers < 400"),
      check("ok", "response", "response", "142 ms", "warn > 800 ms"),
      check("ok", "disk", "disk", "1.6/4 GB", "warn 80% · crit 90%"),
      check("ok", "memory", "memory", "390 MB", "warn 85%"),
      check("ok", "cpu", "cpu", "load 0.12", "warn 90% for 5 min"),
      check("ok", "syncthing", "syncthing", "running", "service active and health OK"),
    ],
    incident: null,
    // Earlier today the disk filled up and was cleaned: a whole incident.
    ...(() => {
      const today = story(now - 3 * 60 * MIN, 38, "disk", "disk 90% (alert 90%)", "disk 41% after cleanup", "disk 92% full",
        [ev(now - 3 * 60 * MIN - 14 * MIN, "warn", "state", "disk", "disk 80% (amber)")]);
      const { incidents, events } = timeline(now, [today]);
      return { incidents, events, lastAlert: { t: today.inc.endedAt! + 15_000, message: "disk recovered" } };
    })(),
  };
}
