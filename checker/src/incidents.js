// Pure incident logic: turn each tick's check states into events and at most one open incident.
// No I/O here; server.js stores and sends what step() returns.

/**
 * @typedef {import('./rules.js').Check} Check
 * @typedef {{ id: string, t: string, level: 'info'|'ok'|'warn'|'crit',
 *   kind: 'state'|'incident-open'|'incident-close'|'alert'|'system'|'action', source: string, message: string }} Event
 * @typedef {{ id: string, startedAt: string, endedAt: string|null, checks: string[], summary: string }} Incident
 * @typedef {{ states: Record<string, string>, critStreak: Record<string, number>,
 *   clearStreak: number, open: Incident|null }} IncidentState   pass it back in to step() next tick
 */

import { THRESHOLDS } from './rules.js';

const CRIT_TICKS = 2; // a check must be crit this many ticks in a row to open an incident
const CLEAR_TICKS = 2; // and nothing may be crit this many ticks in a row to close it

/**
 * When an email goes out, built from the same numbers step() and rules.js use, so the
 * dashboard's "we email you when" list can't drift from them. Only these checks can be crit.
 * @param {number} tickMs
 * @returns {{ id: string, when: string, note: string, ok?: boolean }[]}
 */
export function alertRules(tickMs) {
  const span = (/** @type {number} */ n) => `for ${n} checks (${(n * tickMs) / 1000}s)`;
  const crit = span(CRIT_TICKS);
  return [
    { id: 'reachable', when: 'server unreachable', note: span(THRESHOLDS.reachable.critAfter) },
    { id: 'website', when: 'website answers ≥ 400 or not at all', note: crit },
    { id: 'disk', when: `disk ≥ ${THRESHOLDS.disk.crit}%`, note: crit },
    { id: 'syncthing', when: 'syncthing stops', note: crit },
    { id: 'recovered', when: 'it recovers', note: `nothing failing ${span(CLEAR_TICKS)}`, ok: true },
  ];
}

/**
 * Where step() starts: nothing seen yet, plus an incident that was still open before a restart.
 * @param {Incident|null} [open]
 * @returns {IncidentState}
 */
export function initialState(open = null) {
  return { states: {}, critStreak: {}, clearStreak: 0, open };
}

/**
 * One tick.
 * @param {IncidentState} state what the previous step() returned
 * @param {Check[]} checks this tick's checks, from rules.js
 * @param {number} now ms timestamp of the tick
 * @returns {{ state: IncidentState, events: Event[], changed: Incident|null }}
 *   changed is the incident that opened or closed this tick, for the caller to store
 */
export function step(state, checks, now) {
  /** @type {Event[]} */
  const events = [];
  const at = new Date(now).toISOString();

  // A state event for every check that changed since last tick (nothing on its first tick).
  /** @type {Record<string, string>} */
  const states = {};
  for (const c of checks) {
    states[c.id] = c.state;
    const before = state.states[c.id];
    if (before && before !== c.state) {
      const level = c.state === 'unknown' ? 'info' : c.state;
      events.push(event(now, level, 'state', c.id, `${c.label} ${before} → ${c.state}${value(c)}`));
    }
  }

  // How many ticks in a row each check has been crit, and how many ticks nothing has.
  /** @type {Record<string, number>} */
  const critStreak = {};
  for (const c of checks) critStreak[c.id] = c.state === 'crit' ? (state.critStreak[c.id] ?? 0) + 1 : 0;
  const crit = checks.filter((c) => c.state === 'crit').map((c) => c.id);
  const clearStreak = crit.length === 0 ? state.clearStreak + 1 : 0;

  let open = state.open;
  /** @type {Incident|null} */
  let changed = null;

  if (!open) {
    // Reachable already waited 2 failures to turn crit, so it opens one at once.
    const opens = checks.some((c) => c.state === 'crit' && (c.id === 'reachable' || critStreak[c.id] >= CRIT_TICKS));
    if (opens) {
      open = { id: `inc-${now}`, startedAt: at, endedAt: null, checks: crit, summary: summary(crit) };
      changed = open;
      events.push(event(now, 'crit', 'incident-open', 'checker', `incident opened: ${open.summary}`));
      events.push(event(now, 'crit', 'alert', 'checker', `email due: ${open.summary}`));
    }
  } else if (clearStreak >= CLEAR_TICKS) {
    const took = duration(now - Date.parse(open.startedAt));
    const closed = { ...open, endedAt: at };
    open = null;
    changed = closed;
    events.push(event(now, 'ok', 'incident-close', 'checker', `incident closed after ${took}: ${closed.summary}`));
    events.push(event(now, 'ok', 'alert', 'checker', `email due: resolved after ${took}: ${closed.summary}`));
  } else {
    // Still open: add any check that went crit since it opened.
    const added = crit.filter((id) => !open?.checks.includes(id));
    if (added.length > 0) {
      const all = [...open.checks, ...added];
      open = { ...open, checks: all, summary: summary(all) };
    }
  }

  return { state: { states, critStreak, clearStreak, open }, events, changed };
}

/**
 * Build an event. The id is unique because a tick emits at most one event per kind and source.
 * @param {number} now
 * @param {Event['level']} level @param {Event['kind']} kind
 * @param {string} source @param {string} message
 * @returns {Event}
 */
export function event(now, level, kind, source, message) {
  return { id: `${now}-${kind}-${source}`, t: new Date(now).toISOString(), level, kind, source, message };
}

/** @param {string[]} ids */
function summary(ids) {
  return `${ids.join(', ')} crit`;
}

/**
 * A check's value for a message, like " (95%)"; empty when there is none.
 * @param {Check} c
 */
function value(c) {
  if (c.value === null || c.value === undefined) return '';
  if (c.id === 'disk' || c.id === 'mem' || c.id === 'cpu') return ` (${c.value}%)`;
  if (c.id === 'response') return ` (${c.value} ms)`;
  if (c.id === 'reachable') return c.value ? '' : ' (no answer)';
  return ` (${c.value})`;
}

/**
 * "45s", "3m 05s" or "1h 02m".
 * @param {number} ms
 */
export function duration(ms) {
  const s = Math.round(ms / 1000);
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${pad(s % 60)}s`;
  return `${Math.floor(s / 3600)}h ${pad(Math.floor(s / 60) % 60)}m`;
}
