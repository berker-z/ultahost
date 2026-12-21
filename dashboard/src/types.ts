// The checker's snapshot, as the UI uses it. The service is built in
// parallel, so everything coming off the wire goes through adapt() below:
// it is the one place that knows the wire format, and it fills gaps with
// null instead of letting a missing field crash a pane.

export type CheckState = "ok" | "warn" | "crit" | "unknown";

export interface Check {
  id: string;
  label: string;
  state: CheckState;
  value: string;
  threshold: string;
  lastSeen: number | null; // last good percentage, shown while unknown
}

export interface Sample {
  t: number; // epoch ms
  reachable: boolean;
  httpMs: number | null;
  disk: number | null;
  mem: number | null;
  cpu: number | null;
}

export interface Incident {
  id: string;
  startedAt: number | null;
  endedAt: number | null; // null while it is still going
  severity: "crit" | "warn" | "info";
  checks: string[]; // check ids involved, e.g. ["disk"]
  label: string; // short name: the checks, or the old wire's label
  summary: string; // one line for people, e.g. "disk 93% full"
}

// One line of "we email you when", as the checker sends it.
export interface AlertRule {
  id: string;
  when: string;
  note: string;
  ok: boolean; // the recovery line
}

export interface Alert {
  at: number | null;
  label: string;
  recovered: boolean;
}

export type Level = "info" | "ok" | "warn" | "crit";
export const LEVELS: Level[] = ["crit", "warn", "ok", "info"];

export interface Event {
  id: string;
  t: number | null;
  level: Level;
  kind: string; // state | incident-open | incident-close | alert | system
  source: string; // a check id, "alerts", "checker" ...
  message: string;
}

export interface Snapshot {
  checkedAt: number | null;
  host: string;
  spec: { cpus: number | null; memMb: number | null; diskGb: number | null }; // last known VM size
  reachable: boolean;
  http: { status: number | null; ms: number | null };
  disk: { pct: number | null; usedGb: number | null; totalGb: number | null };
  mem: { pct: number | null; usedMb: number | null; totalMb: number | null };
  cpu: { pct: number | null };
  checks: Check[];
  // pct/samples/since: the hour in memory. h1..d30: minute rollups, kept 30 days, since coverageSince.
  uptime: {
    pct: number | null; samples: number | null; since: number | null;
    h1: number | null; h24: number | null; d7: number | null; d30: number | null; coverageSince: number | null;
  };
  rules: AlertRule[];
  history: Sample[];
  incident: Incident | null;
  incidents: Incident[];
  lastAlert: Alert | null;
  events: Event[]; // newest first
  recipients: string[] | null; // null while the checker doesn't send them
  chaos: ChaosRun[]; // lab scenarios running now
}

export interface ChaosRun {
  id: string;
  startedAt: number;
  undoAt: number;
}

// ── adapter ───────────────────────────────────────────────

type Raw = Record<string, unknown>;

const obj = (x: unknown): Raw => (x && typeof x === "object" ? (x as Raw) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown, fallback = ""): string =>
  typeof x === "string" ? x : typeof x === "number" ? String(x) : fallback;
const num = (x: unknown): number | null => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

// Accepts epoch ms, epoch seconds or an ISO string.
function time(x: unknown): number | null {
  if (typeof x === "string" && Number.isNaN(Number(x))) {
    const ms = Date.parse(x);
    return Number.isNaN(ms) ? null : ms;
  }
  const n = num(x);
  if (n === null) return null;
  return n < 1e12 ? n * 1000 : n;
}

const STATES: CheckState[] = ["ok", "warn", "crit", "unknown"];

// The checker may send raw values (true, 200, 24.1). Turn them into what
// the CHECKS table shows; strings pass through untouched.
function display(id: string, v: unknown, disk: Raw, mem: Raw): string {
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return id === "syncthing" ? (v ? "running" : "stopped") : v ? "yes" : "no";
  const n = num(v);
  if (n === null) return "—";
  if (id === "website") return n < 400 ? `${n} OK` : `${n} error`;
  if (id === "response") return `${Math.round(n)} ms`;
  if (id === "disk" && num(disk.usedGb) !== null) return `${disk.usedGb}/${disk.totalGb} GB`;
  if ((id === "mem" || id === "memory") && num(mem.usedMb) !== null) return `${mem.usedMb} MB`;
  if (["disk", "mem", "memory", "cpu"].includes(id)) return `${n}%`;
  return String(n);
}

function check(x: unknown, r: Raw): Check {
  const c = obj(x);
  const state = STATES.find((s) => s === c.state) ?? "unknown";
  const id = str(c.id, str(c.label, "?"));
  return {
    id,
    label: str(c.label, id),
    state,
    value: display(id, c.value, obj(r.disk), obj(r.mem)),
    threshold: str(c.threshold),
    lastSeen: num(c.lastSeen),
  };
}

function sample(x: unknown): Sample | null {
  const s = obj(x);
  const t = time(s.t);
  if (t === null) return null;
  return {
    t,
    reachable: s.reachable !== false,
    httpMs: num(s.httpMs),
    disk: num(s.disk),
    mem: num(s.mem),
    cpu: num(s.cpu),
  };
}

// New wire: { id, startedAt, endedAt, checks, summary }. The older
// { severity, label, note } shape still reads.
function incident(x: unknown): Incident | null {
  if (!x || typeof x !== "object") return null;
  const i = obj(x);
  const sev = str(i.severity ?? i.level ?? i.state);
  const checks = arr(i.checks).map((c) => str(c)).filter(Boolean);
  const startedAt = time(i.startedAt ?? i.start ?? i.t);
  return {
    id: str(i.id, String(startedAt ?? "")),
    startedAt,
    endedAt: time(i.endedAt ?? i.end),
    // Incidents open on a crit check; only an explicit field says otherwise.
    severity: sev === "warn" || sev === "info" ? sev : "crit",
    checks,
    label: str(i.label, checks.join(" · ") || str(i.kind, "incident")),
    summary: str(i.summary ?? i.note ?? i.message),
  };
}

// New wire: { t, message }. Older: { at, label, recovered }.
function alert(x: unknown): Alert | null {
  if (!x || typeof x !== "object") return null;
  const a = obj(x);
  const label = str(a.message ?? a.label ?? a.kind, "alert");
  return {
    at: time(a.t ?? a.at ?? a.sentAt),
    label,
    recovered: a.recovered === true || a.kind === "recovered" || /\b(recovered|resolved|back up|is back)\b/i.test(label),
  };
}

const LEVEL_SET = new Set<string>(LEVELS);

export function event(x: unknown): Event | null {
  if (!x || typeof x !== "object") return null;
  const e = obj(x);
  const t = time(e.t ?? e.at);
  const message = str(e.message ?? e.text);
  if (t === null && !message) return null;
  const level = str(e.level);
  return {
    id: str(e.id, `${t}:${message}`),
    t,
    level: LEVEL_SET.has(level) ? (level as Level) : "info",
    kind: str(e.kind, "system"),
    source: str(e.source, "checker"),
    message,
  };
}

export const recipients = (x: unknown): string[] | null =>
  Array.isArray(x) ? x.map((a) => str(a).trim()).filter(Boolean) : null;

function rule(x: unknown): AlertRule | null {
  const r = obj(x);
  const when = str(r.when);
  return when ? { id: str(r.id, when), when, note: str(r.note), ok: r.ok === true } : null;
}

export const events = (x: unknown): Event[] =>
  arr(x).map(event).filter((e): e is Event => e !== null);

export function adapt(raw: unknown): Snapshot {
  const r = obj(raw);
  const http = obj(r.http), disk = obj(r.disk), mem = obj(r.mem), cpu = obj(r.cpu), up = obj(r.uptime), spec = obj(r.spec);
  return {
    checkedAt: time(r.checkedAt),
    host: str(r.host, "customer-vps"),
    // Older checkers send no spec: fall back to the latest reading's totals.
    spec: {
      cpus: num(spec.cpus),
      memMb: num(spec.memMb) ?? num(mem.totalMb),
      diskGb: num(spec.diskGb) ?? num(disk.totalGb),
    },
    reachable: r.reachable !== false,
    http: { status: num(http.status), ms: num(http.ms) },
    disk: { pct: num(disk.pct), usedGb: num(disk.usedGb), totalGb: num(disk.totalGb) },
    mem: { pct: num(mem.pct), usedMb: num(mem.usedMb), totalMb: num(mem.totalMb) },
    cpu: { pct: num(cpu.pct) },
    checks: arr(r.checks).map((c) => check(c, r)),
    uptime: {
      pct: num(up.pct ?? up.pct24h), samples: num(up.samples), since: time(up.since),
      h1: num(up.h1), h24: num(up.h24 ?? up.pct24h), d7: num(up.d7), d30: num(up.d30), coverageSince: time(up.coverageSince),
    },
    rules: arr(r.rules).map(rule).filter((x): x is AlertRule => x !== null),
    history: arr(r.history)
      .map(sample)
      .filter((s): s is Sample => s !== null)
      .sort((a, b) => a.t - b.t),
    incident: incident(r.incident),
    incidents: arr(r.incidents)
      .map(incident)
      .filter((i): i is Incident => i !== null),
    lastAlert: alert(r.lastAlert),
    events: events(r.events),
    recipients: recipients(r.recipients),
    chaos: arr(r.chaos).flatMap((x) => {
      const c = obj(x), startedAt = time(c.startedAt), undoAt = time(c.undoAt);
      return typeof c.id === "string" && startedAt !== null && undoAt !== null ? [{ id: c.id, startedAt, undoAt }] : [];
    }),
  };
}
