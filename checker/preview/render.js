// Render the four alert emails with sample data into preview/*.html, without sending anything.
// Run: node preview/render.js
import fs from 'node:fs';
import path from 'node:path';
import { down, serviceDown, diskFull, recovered, unstable, esc } from '../src/templates.js';

const dir = path.dirname(new URL(import.meta.url).pathname);
const now = Date.parse('2026-12-21T16:04:00Z'); // 19:04 in Istanbul
const ago = (/** @type {number} */ min) => new Date(now - min * 60000).toISOString();
const N = 360; // an hour of 10s samples, as the checker sends
const history = (/** @type {(i: number) => object} */ f) => Array.from({ length: N }, (_, i) => ({
  t: now - (N - 1 - i) * 10000, reachable: true, httpMs: 12, disk: 25, mem: 26, cpu: 1, ...f(i) }));

/** @type {any} */
const healthy = {
  host: 'customer-vps', reachable: true, http: { status: 200, ms: 12 },
  disk: { pct: 25, usedGb: 0.9, totalGb: 3.7 }, uptime: { pct: 99.72, since: ago(60) }, history: history(() => ({})),
  checks: [
    { id: 'reachable', label: 'reachable', state: 'ok', value: true },
    { id: 'website', label: 'website', state: 'ok', value: 200 },
    { id: 'response', label: 'response', state: 'ok', value: 12 },
    { id: 'disk', label: 'disk', state: 'ok', value: 25 },
    { id: 'mem', label: 'memory', state: 'ok', value: 26 },
    { id: 'cpu', label: 'cpu', state: 'ok', value: 1 },
    { id: 'syncthing', label: 'syncthing', state: 'ok', value: 'running' },
  ],
};
/** healthy, with some checks replaced. @param {any} over @param {any[]} checks */
const snap = (over, checks) => ({
  ...healthy, ...over,
  checks: healthy.checks.map((/** @type {any} */ c) => checks.find((x) => x.id === c.id) ?? c),
});

const emails = {
  'down': down({ id: 'inc-1', startedAt: ago(1), endedAt: null, checks: ['reachable', 'website'], summary: 'reachable, website crit' },
    snap({ reachable: false, http: { status: null, ms: null }, history: history((i) => ({ reachable: i < N - 3 })) }, [
      { id: 'reachable', label: 'reachable', state: 'crit', value: false },
      { id: 'website', label: 'website', state: 'crit', value: null },
      { id: 'response', label: 'response', state: 'unknown', value: null },
      { id: 'disk', label: 'disk', state: 'unknown', value: null, lastSeen: { t: now, value: 25 } },
      { id: 'mem', label: 'memory', state: 'unknown', value: null, lastSeen: { t: now, value: 26 } },
      { id: 'cpu', label: 'cpu', state: 'unknown', value: null, lastSeen: { t: now, value: 1 } },
      { id: 'syncthing', label: 'syncthing', state: 'unknown', value: null },
    ]), { number: 14 }),
  'service-down': serviceDown({ id: 'inc-2', startedAt: ago(0), endedAt: null, checks: ['syncthing'], summary: 'syncthing crit' },
    snap({}, [{ id: 'syncthing', label: 'syncthing', state: 'crit', value: 'inactive' }]), { number: 15 }),
  'disk-full': diskFull({ id: 'inc-3', startedAt: ago(0), endedAt: null, checks: ['disk'], summary: 'disk crit' },
    snap({ disk: { pct: 95, usedGb: 3.4, totalGb: 3.7 }, history: history((i) => ({ disk: i < N - 60 ? 43 : Math.round(43 + (52 * (i - N + 60)) / 59) })) },
      [{ id: 'disk', label: 'disk', state: 'crit', value: 95 }]), { number: 16 }),
  'recovered': recovered({ id: 'inc-1', startedAt: ago(4.2), endedAt: ago(0), checks: ['reachable', 'website'], summary: 'reachable, website crit' },
    snap({ http: { status: 200, ms: 14 } }, []), { number: 14 }),
  'recovered-disk': recovered({ id: 'inc-3', startedAt: ago(9), endedAt: ago(0), checks: ['disk'], summary: 'disk crit' },
    snap({ disk: { pct: 41, usedGb: 1.5, totalGb: 3.7 }, uptime: { pct: 100, since: ago(25) } },
      [{ id: 'disk', label: 'disk', state: 'ok', value: 41 }, { id: 'response', label: 'response', state: 'warn', value: 870 }]), { number: 16 }),
  'unstable': unstable({ id: 'inc-4', startedAt: ago(0), endedAt: null, checks: ['reachable', 'website'], flapping: true,
    summary: 'flapping: down 3 times in 15 min (reachable, website)' },
    snap({ reachable: false, http: { status: null, ms: null }, history: history((i) => ({ reachable: i % 40 > 3 && i < N - 2 })) }, [
      { id: 'reachable', label: 'reachable', state: 'crit', value: false },
      { id: 'website', label: 'website', state: 'crit', value: null },
    ]), { number: 17 }),
  'recovered-unstable': recovered({ id: 'inc-4', startedAt: ago(24.2), endedAt: ago(0), checks: ['reachable', 'website'], flapping: true,
    summary: 'flapping: down 3 times in 15 min (reachable, website)' }, snap({}, []), { number: 17 }),
  'recovered-service': recovered({ id: 'inc-2', startedAt: ago(0.7), endedAt: ago(0), checks: ['syncthing'], summary: 'syncthing crit' },
    snap({}, []), { number: 15 }),
};

for (const [name, e] of Object.entries(emails)) {
  const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(e.subject)}</title></head>
<body style="margin:0;padding:24px;background:#171c26;color:#9aa3b5;font-family:Menlo,Consolas,monospace;font-size:13px;">
<p>subject: <b style="color:#eceff4;font-weight:400;">${esc(e.subject)}</b></p>
${e.html}
<p style="margin-top:24px;">plain text part:</p>
<pre style="background:#262b35;padding:16px;width:568px;white-space:pre-wrap;">${esc(e.text)}</pre>
</body></html>
`;
  fs.writeFileSync(path.join(dir, `${name}.html`), page);
  console.log(`preview/${name}.html  ${e.subject}`);
}
