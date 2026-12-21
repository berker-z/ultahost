// Pure rules: turn one tick's readings into check states. No I/O here.

/** All alert thresholds in one place. Percentages are 0-100. */
export const THRESHOLDS = {
  disk: { warn: 80, crit: 90 },
  mem: { warn: 85 },
  cpu: { warn: 90, sustainedMs: 5 * 60 * 1000 },
  httpMs: { warn: 800 },
  reachable: { critAfter: 2 }, // consecutive failed probes
};

/**
 * @typedef {'ok'|'warn'|'crit'|'unknown'} State
 * @typedef {{ t: number, reachable: boolean, http: { status: number|null, ms: number|null },
 *   disk: { pct: number, usedGb: number, totalGb: number } | null,
 *   mem: { pct: number, usedMb: number, totalMb: number } | null,
 *   cpu: { pct: number, cores?: number|null } | null,
 *   syncthing: { active: string, health: string } | null }} Sample   one tick; the inside readings are null when ssh failed
 * @typedef {{ id: string, label: string, state: State, value: any, threshold: string,
 *   lastSeen?: { t: number, value: number } }} Check
 * @typedef {{ failures: number, cpuHighSince: number|null,
 *   last: { disk?: { t: number, value: number }, mem?: { t: number, value: number }, cpu?: { t: number, value: number } },
 *   checks: Check[] }} Evaluation   what evaluate() returns; pass it back in as `prev` next tick
 */

/**
 * Evaluate one sample, using the previous evaluation for anything that spans ticks
 * (consecutive failures, sustained cpu, last seen values).
 * @param {Sample} sample
 * @param {Evaluation|null} prev
 * @returns {Evaluation}
 */
export function evaluate(sample, prev) {
  const T = THRESHOLDS;
  const failures = sample.reachable ? 0 : (prev?.failures ?? 0) + 1;

  // When cpu is high, remember since when; any lower (or missing) reading resets it.
  const cpuHigh = sample.cpu && sample.cpu.pct >= T.cpu.warn;
  const cpuHighSince = cpuHigh ? (prev?.cpuHighSince ?? sample.t) : null;

  // Last good value of each inside metric, shown while the box is unreachable.
  const last = { ...prev?.last };
  for (const k of /** @type {const} */ (['disk', 'mem', 'cpu'])) {
    if (sample[k]) last[k] = { t: sample.t, value: sample[k].pct };
  }

  /** @type {Check[]} */
  const checks = [];

  checks.push({
    id: 'reachable', label: 'reachable', value: sample.reachable,
    threshold: `crit after ${T.reachable.critAfter} failed checks`,
    state: failures === 0 ? 'ok' : failures >= T.reachable.critAfter ? 'crit' : 'warn',
  });

  const status = sample.http.status;
  checks.push({
    id: 'website', label: 'website', value: status, threshold: 'http :80 answers < 400',
    state: status !== null && status < 400 ? 'ok' : 'crit',
  });

  checks.push({
    id: 'response', label: 'response', value: sample.http.ms, threshold: `warn > ${T.httpMs.warn} ms`,
    state: sample.http.ms === null ? 'unknown' : sample.http.ms > T.httpMs.warn ? 'warn' : 'ok',
  });

  checks.push(metric('disk', 'disk', `warn ${T.disk.warn}% · crit ${T.disk.crit}%`,
    (pct) => (pct >= T.disk.crit ? 'crit' : pct >= T.disk.warn ? 'warn' : 'ok')));

  checks.push(metric('mem', 'memory', `warn ${T.mem.warn}%`,
    (pct) => (pct >= T.mem.warn ? 'warn' : 'ok')));

  const cpuWarn = cpuHighSince !== null && sample.t - cpuHighSince >= T.cpu.sustainedMs;
  checks.push(metric('cpu', 'cpu', `warn ${T.cpu.warn}% for ${T.cpu.sustainedMs / 60000} min`,
    () => (cpuWarn ? 'warn' : 'ok')));

  // Syncthing is fine only when its unit is active and its health endpoint says OK.
  const st = sample.syncthing;
  const stOk = st !== null && st.active === 'active' && st.health === '{"status":"OK"}';
  checks.push({
    id: 'syncthing', label: 'syncthing', threshold: 'service active and health OK',
    value: st === null ? null : stOk ? 'running' : st.active !== 'active' ? (st.active || 'no answer') : 'unhealthy',
    state: st === null ? 'unknown' : stOk ? 'ok' : 'crit',
  });

  return { failures, cpuHighSince, last, checks };

  /**
   * An inside metric: its state from `rule`, or unknown plus lastSeen when ssh got nothing.
   * @param {'disk'|'mem'|'cpu'} key @param {string} label @param {string} threshold
   * @param {(pct: number) => State} rule
   * @returns {Check}
   */
  function metric(key, label, threshold, rule) {
    const m = sample[key];
    if (m) return { id: key, label, state: rule(m.pct), value: m.pct, threshold };
    const check = /** @type {Check} */ ({ id: key, label, state: 'unknown', value: null, threshold });
    if (last[key]) check.lastSeen = last[key];
    return check;
  }
}

/**
 * Share of samples in which the box was reachable, as a percentage with 2 decimals.
 * @param {{ reachable: boolean }[]} history
 * @returns {number|null} null when there are no samples yet
 */
export function uptimePct(history) {
  if (history.length === 0) return null;
  const up = history.filter((s) => s.reachable).length;
  return Math.round((up / history.length) * 10000) / 100;
}
