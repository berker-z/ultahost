// Uptime history beyond the hour server.js holds in memory: one rollup per minute,
// appended to ~/ultahost/data/minutes.jsonl when the minute closes and kept 30 days.
// The aggregation functions are pure and take arrays; only load and append touch the disk.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, append, readAll } from './store.js';

export const MINUTES_FILE = path.join(DATA_DIR, 'minutes.jsonl');
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const KEEP_MS = 30 * DAY;
export const RANGES = { '1h': HOUR, '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY };
const MAX_POINTS = 300;
const RANK = { ok: 0, unknown: 1, warn: 2, crit: 3 };

/**
 * @typedef {'ok'|'warn'|'crit'|'unknown'} State
 * @typedef {{ t: string, up: number, total: number, disk: number|null, mem: number|null,
 *   cpu: number|null, httpMs: number|null, worst: State }} Rollup
 * @typedef {{ t: number, reachable: boolean, httpMs: number|null, disk: number|null,
 *   mem: number|null, cpu: number|null, worst: State }} Tick
 */

const minuteOf = (/** @type {number} */ t) => Math.floor(t / MIN) * MIN;
const worse = (/** @type {State} */ a, /** @type {State} */ b) => (RANK[b] > RANK[a] ? b : a);

/** Average of the non-null values, rounded to 0.1, or null. */
function avg(/** @type {(number|null)[]} */ vals) {
  const v = vals.filter((x) => typeof x === 'number');
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}

/**
 * One rollup from the ticks of one minute.
 * @param {number} minute epoch ms @param {Tick[]} ticks @returns {Rollup}
 */
export function rollup(minute, ticks) {
  return {
    t: new Date(minute).toISOString(),
    up: ticks.filter((k) => k.reachable).length,
    total: ticks.length,
    disk: avg(ticks.map((k) => k.disk)), mem: avg(ticks.map((k) => k.mem)),
    cpu: avg(ticks.map((k) => k.cpu)), httpMs: avg(ticks.map((k) => k.httpMs)),
    worst: ticks.reduce((w, k) => worse(w, k.worst), /** @type {State} */ ('ok')),
  };
}

/**
 * Merge rollups into one, weighting averages by tick count. Empty input gives total 0.
 * @param {string} t @param {Rollup[]} rs @returns {Rollup}
 */
export function merge(t, rs) {
  const w = (/** @type {'disk'|'mem'|'cpu'|'httpMs'} */ k) => {
    const has = rs.filter((r) => r[k] !== null && r.total > 0);
    const n = has.reduce((a, r) => a + r.total, 0);
    return n ? Math.round((has.reduce((a, r) => a + /** @type {number} */ (r[k]) * r.total, 0) / n) * 10) / 10 : null;
  };
  return {
    t,
    up: rs.reduce((a, r) => a + r.up, 0),
    total: rs.reduce((a, r) => a + r.total, 0),
    disk: w('disk'), mem: w('mem'), cpu: w('cpu'), httpMs: w('httpMs'),
    worst: rs.length ? rs.reduce((x, r) => worse(x, r.worst), /** @type {State} */ ('ok')) : 'unknown',
  };
}

/**
 * Uptime % per window, sum(up)/sum(total) over the rollups in it; null when it holds none.
 * @param {Rollup[]} rollups oldest first @param {number} now
 */
export function uptime(rollups, now) {
  const pct = (/** @type {number} */ span) => {
    let up = 0, total = 0;
    for (const r of rollups) {
      if (Date.parse(r.t) >= now - span) { up += r.up; total += r.total; }
    }
    return total ? Math.round((up / total) * 10000) / 100 : null;
  };
  const first = rollups.find((r) => r.total > 0);
  return {
    h1: pct(HOUR), h24: pct(DAY), d7: pct(7 * DAY), d30: pct(30 * DAY),
    coverageSince: first ? first.t : null,
  };
}

/**
 * The rollups of one range merged into at most ~300 equal buckets, oldest first.
 * Buckets without data come back with total 0.
 * @param {Rollup[]} rollups @param {number} span ms @param {number} now @returns {Rollup[]}
 */
export function downsample(rollups, span, now) {
  const size = Math.max(1, Math.ceil(span / MIN / MAX_POINTS)) * MIN;
  const end = minuteOf(now) + MIN;
  const n = Math.ceil(span / size);
  const start = end - n * size;
  /** @type {Rollup[][]} */
  const groups = Array.from({ length: n }, () => []);
  for (const r of rollups) {
    const i = Math.floor((Date.parse(r.t) - start) / size);
    if (i >= 0 && i < n) groups[i].push(r);
  }
  return groups.map((g, i) => merge(new Date(start + i * size).toISOString(), g));
}

/**
 * The live history: stored rollups plus the minute in progress.
 * @param {{ file?: string, now?: number }} [opts]
 */
export function createHistory({ file = MINUTES_FILE, now = Date.now() } = {}) {
  /** @type {Rollup[]} */
  const all = readAll(file);
  const kept = all.filter((r) => r && typeof r.t === 'string' && Date.parse(r.t) >= now - KEEP_MS);
  if (kept.length < all.length) {
    fs.writeFileSync(file, kept.map((r) => JSON.stringify(r)).join('\n') + (kept.length ? '\n' : ''));
  }
  const rollups = kept;
  let minute = 0;
  /** @type {Tick[]} */
  let ticks = [];

  /** Close the current minute: write its rollup and drop rollups past 30 days. */
  const close = () => {
    if (!ticks.length) return;
    const r = rollup(minute, ticks);
    rollups.push(r);
    append(file, r);
    while (rollups.length && Date.parse(rollups[0].t) < minute - KEEP_MS) rollups.shift();
    ticks = [];
  };

  /** All rollups including the open minute. */
  const withOpen = () => (ticks.length ? [...rollups, rollup(minute, ticks)] : rollups);

  return {
    loaded: kept.length,
    /** @param {Tick} tick */
    add(tick) {
      const m = minuteOf(tick.t);
      if (m !== minute) { close(); minute = m; }
      ticks.push(tick);
    },
    /** @param {number} t */
    uptime: (t) => uptime(withOpen(), t),
    /** @param {keyof typeof RANGES} range @param {number} t */
    points: (range, t) => downsample(withOpen(), RANGES[range], t),
  };
}
