// Alert email templates, ported from mockup/email.html. Plain template literals, no library.
// Each takes (incident, snapshot, opts) and returns { subject, html, text }.
// Emails use inline styles and tables only: that is all Gmail and Outlook reliably render.
import { duration } from './incidents.js';
import { THRESHOLDS } from './rules.js';

export const BRAND = 'hostco';
export const DASHBOARD_URL = 'https://ultahost.berkerz.dev';
const SITE = 'kiln-and-crumb'; // the customer's website, as the mockup names it

/** What a stopped service means and how to start it again, by check id. */
const SERVICES = /** @type {Record<string, { unit: string, impact: string }>} */ ({
  syncthing: { unit: 'syncthing@debian', impact: ' Your website is fine; file sync is paused.' },
  website: { unit: 'nginx', impact: '' },
});

/**
 * @typedef {import('./incidents.js').Incident & { flapping?: boolean }} Incident   flapping: it opened as the 3rd within 15 min
 * @typedef {import('./rules.js').Check} Check
 * @typedef {{ host: string, reachable?: boolean, http?: { status: number|null, ms: number|null },
 *   disk?: { pct: number|null, usedGb: number|null, totalGb: number|null }, checks: Check[],
 *   uptime?: { pct: number|null, since?: string }, history: { t: number, reachable: boolean, disk: number|null }[] }} Snapshot
 * @typedef {{ number: number }} Opts   number: the incident's running number, shown as "incident #N"
 * @typedef {{ subject: string, html: string, text: string }} Email
 */

/** How long a flapping incident must stay clean before it closes (incidents.js holds the rule). */
const STABLE_MIN = 10;

/**
 * Pick the template for this incident: closed → recovered; flapping → unstable; unreachable → down;
 * disk crit → disk full; any other crit with the server up → service down.
 * @param {Incident} incident @param {Snapshot} snapshot @param {Opts} opts
 * @returns {Email}
 */
export function render(incident, snapshot, opts) {
  if (incident.endedAt) return recovered(incident, snapshot, opts);
  if (incident.flapping) return unstable(incident, snapshot, opts);
  if (incident.checks.includes('reachable')) return down(incident, snapshot, opts);
  if (snapshot.checks.some((c) => c.id === 'disk' && c.state === 'crit')) return diskFull(incident, snapshot, opts);
  return serviceDown(incident, snapshot, opts);
}

/** 1 · server down. @param {Incident} incident @param {Snapshot} snap @param {Opts} opts @returns {Email} */
export function down(incident, snap, opts) {
  const since = clock(incident.startedAt);
  const failed = snap.checks.filter((c) => c.state === 'crit');
  const lastSeen = snap.checks.filter((c) => c.state === 'unknown' && c.lastSeen);
  const rows = [...failed.map((c) => row('crit', c.label, show(c, snap))),
    ...lastSeen.map((c) => row('unknown', c.label, `last seen ${c.lastSeen?.value}%`))];
  return {
    subject: `[${snap.host}] ▲ DOWN · not responding since ${since}`,
    html: frame(snap.host, `incident #${opts.number}`, 'crit', '▲ DOWN', 'Your server is not responding.',
      `Since ${esc(since)} (Istanbul), our probe gets no reply from ${esc(snap.host)}. Your website ${esc(SITE)} is unreachable for visitors.`,
      table(rows) + todo([
        'reboot it from the dashboard', 'if it was you (maintenance), you can ignore this',
        "we'll email again the moment it's back"].map(esc))),
    text: `▲ DOWN: ${snap.host} is not responding

Since ${since} (Istanbul), our probe gets no reply
from ${snap.host}. Your website is unreachable.

${textRows(rows)}

What you can do:
  - reboot it from the dashboard
  - if it was you (maintenance), ignore this
  - we'll email again the moment it's back

Dashboard: ${DASHBOARD_URL}`,
  };
}

/** 2 · a service down, server up. @param {Incident} incident @param {Snapshot} snap @param {Opts} opts @returns {Email} */
export function serviceDown(incident, snap, opts) {
  const since = clock(incident.startedAt);
  const failed = snap.checks.filter((c) => c.state === 'crit');
  const main = failed[0] ?? { id: incident.checks[0], label: incident.checks[0] };
  const svc = SERVICES[main.id] ?? { unit: main.id, impact: '' };
  const fine = snap.checks.filter((c) => (c.id === 'website' || c.id === 'reachable') && c.state === 'ok');
  const rows = [...failed.map((c) => row('crit', c.label, show(c, snap))),
    ...fine.map((c) => row('ok', c.label, show(c, snap)))];
  return {
    subject: `[${snap.host}] ▲ ${main.label} stopped · server is up`,
    html: frame(snap.host, `incident #${opts.number}`, 'crit', `▲ ${esc(main.label.toUpperCase())} STOPPED`,
      "Your server is up, but one service isn't.",
      `Since ${esc(since)}, ${esc(main.label)} on ${esc(snap.host)} is not running.${esc(svc.impact)}`,
      table(rows) + todo([`<span style="color:#d8dee9;">sudo systemctl start ${esc(svc.unit)}</span>`,
        'or reboot from the dashboard'])),
    text: `▲ ${main.label.toUpperCase()} STOPPED on ${snap.host} (server is up)

Since ${since}, ${main.label} is not running.${svc.impact ? `\n${svc.impact.trim()}` : ''}

${textRows(rows)}

Fix: sudo systemctl start ${svc.unit}
     or reboot from the dashboard

Dashboard: ${DASHBOARD_URL}`,
  };
}

/** 3 · disk full. @param {Incident} incident @param {Snapshot} snap @param {Opts} opts @returns {Email} */
export function diskFull(incident, snap, opts) {
  const pct = snap.disk?.pct ?? 0;
  const used = snap.disk?.usedGb ?? 0;
  const total = snap.disk?.totalGb ?? 0;
  // Free as df counts it (used / (used + avail) = pct), so root's reserved blocks don't count as free.
  const freeMb = pct > 0 ? Math.round(used * 1024 * (100 / pct - 1)) : 0;
  // Growth over the history window (the last hour): from its latest lowest reading, where the climb started, to now.
  const seen = snap.history.filter((h) => h.disk !== null);
  const low = seen.reduce((a, h) => ((h.disk ?? 0) <= (a.disk ?? 0) ? h : a), seen[0] ?? { t: 0, disk: pct });
  const grew = Math.round(pct - (low.disk ?? pct));
  const mins = Math.max(1, Math.round(((seen.at(-1)?.t ?? low.t) - low.t) / 60000));
  const eta = grew > 0 ? Math.max(1, Math.ceil((100 - pct) / (grew / mins))) : null;
  const grewLine = grew > 0 ? `grew ${grew} points in ${mins} min · ` : '';
  const alertAt = THRESHOLDS.disk.crit;
  const filled = Math.round(pct / 5);
  return {
    subject: `[${snap.host}] ▲ disk ${pct}% full${eta ? ` · ~${eta} min until full` : ''}`,
    html: frame(snap.host, `incident #${opts.number}`, 'crit', `▲ DISK ${esc(pct)}% FULL`,
      'Your server is about to run out of space.',
      'When the disk is full, your site and database stop being able to write: uploads, orders and logs fail.',
      `<tr><td style="padding:16px 24px;">
    <div style="font-size:13px;letter-spacing:-1px;"><span style="color:#bf616a;">${'█'.repeat(filled)}</span><span style="color:#4c566a;">${'░'.repeat(20 - filled)}</span> <span style="color:#eceff4;letter-spacing:0;">${esc(pct)}%</span> <span style="color:#616e88;letter-spacing:0;">${esc(used)} / ${esc(total)} GB · ${esc(freeMb)} MB free</span></div>
    <div style="font-size:12px;color:#616e88;margin-top:8px;">${esc(grewLine)}alert at ${esc(alertAt)}%</div>
  </td></tr>` + todo([
        'find what grew: <span style="color:#d8dee9;">sudo du -xh / | sort -h | tail</span>',
        'old logs and backups are the usual suspects', 'or upgrade to a bigger disk'])),
    text: `▲ DISK ${pct}% FULL on ${snap.host}

${used} / ${total} GB used, ${freeMb} MB free.
${grew > 0 ? `Grew ${grew} points in ${mins} min. ` : ''}Alert threshold: ${alertAt}%.

When the disk is full, your site can't write:
uploads, orders and logs fail.

Find what grew:
  sudo du -xh / | sort -h | tail

Dashboard: ${DASHBOARD_URL}`,
  };
}

/** 5 · unstable: the 3rd incident in 15 min opens as one. @param {Incident} incident @param {Snapshot} snap @param {Opts} opts @returns {Email} */
export function unstable(incident, snap, opts) {
  // The summary reads "flapping: down 3 times in 15 min (reachable, website)".
  const m = /down (\d+) times in (\d+) min/.exec(incident.summary);
  const times = m ? `down ${m[1]} times in ${m[2]} min` : 'keeps going down';
  const rows = incident.checks.map((id) => snap.checks.find((c) => c.id === id) ?? { id, label: id, state: 'unknown', value: null })
    .map((c) => row(c.state, c.label, show(/** @type {Check} */ (c), snap)));
  const again = `We'll email again once it has been stable for ${STABLE_MIN} minutes.`;
  const detail = m
    ? `In the last ${m[2]} minutes ${snap.host} went down ${m[1]} times and came back each time.`
    : `${snap.host} keeps going down and coming back.`;
  return {
    subject: `[${snap.host}] ▲ UNSTABLE · ${times}`,
    html: frame(snap.host, `incident #${opts.number}`, 'crit', '▲ UNSTABLE', 'Your server keeps going down and coming back.',
      `${esc(detail)} ${esc(again)}`,
      table(rows) + todo([
        'see what failed since the last boot: <span style="color:#d8dee9;">journalctl -b -p err</span>',
        'check memory: <span style="color:#d8dee9;">free -m</span>, and <span style="color:#d8dee9;">journalctl -k | grep -i oom</span> for killed processes',
        'or reboot it from the dashboard'])),
    text: `▲ UNSTABLE: ${snap.host} ${times}

${detail}
${again}

${textRows(rows)}

What you can do:
  - see what failed since the last boot: journalctl -b -p err
  - check memory: free -m, and journalctl -k | grep -i oom
  - or reboot it from the dashboard

Dashboard: ${DASHBOARD_URL}`,
  };
}

/** 4 · recovered. @param {Incident} incident @param {Snapshot} snap @param {Opts} opts @returns {Email} */
export function recovered(incident, snap, opts) {
  const took = duration(Date.parse(incident.endedAt ?? '') - Date.parse(incident.startedAt));
  const from = clock(incident.startedAt);
  const to = clock(incident.endedAt ?? '');
  // The usual three, plus whatever this incident was about.
  const ids = [...new Set(['reachable', 'website', 'disk', ...incident.checks])];
  const rows = ids.map((id) => snap.checks.find((c) => c.id === id))
    .filter((c) => c !== undefined)
    .map((c) => row(c.state, c.label, show(c, snap)));
  const uptime = snap.uptime?.pct ?? null;
  const window = uptimeWindow(snap);

  // What recovered, in the words that fit it: the server or site, the disk, or a service.
  const responding = incident.checks.some((id) => id === 'reachable' || id === 'website');
  /** @type {{ short: string, lead: string }[]} */
  const parts = [];
  if (responding) parts.push({ short: 'back up', lead: `${snap.host} is responding again` });
  for (const id of incident.checks) {
    if (id === 'reachable' || id === 'website') continue;
    if (id === 'disk') {
      const pct = snap.disk?.pct;
      const back = pct === null || pct === undefined ? 'disk check cleared' : `disk back to ${pct}%`;
      parts.push({ short: back, lead: back });
    } else {
      const label = snap.checks.find((c) => c.id === id)?.label ?? id;
      parts.push({ short: `${label} running again`, lead: `${label} is running again` });
    }
  }
  if (incident.flapping) parts.splice(0, parts.length, { short: 'stable again', lead: `${snap.host} is stable again` });
  if (parts.length === 0) parts.push({ short: 'recovered', lead: `${snap.host} recovered` });
  const lead = `${parts.map((p) => p.lead).join(', ')}.`;
  const Lead = responding || incident.flapping ? lead : cap(lead); // the host name stays lowercase
  const subject = parts.length === 1 ? parts[0].short : 'recovered';
  const title = incident.flapping ? '✓ STABLE' : responding ? '✓ BACK UP' : '✓ RECOVERED';
  const span = `${incident.flapping ? 'Unstable' : responding ? 'Down' : 'Failing'} from ${from} to ${to}`;
  const still = snap.checks.filter((c) => c.state === 'warn' || c.state === 'crit');
  const status = still.length === 0 ? 'All checks pass.'
    : `${cap(still.map((c) => `${c.label} still ${c.state === 'warn' ? 'warning' : 'failing'}`).join(', '))}.`;
  return {
    subject: `[${snap.host}] ✓ ${subject} after ${took}`,
    html: frame(snap.host, `incident #${opts.number} closed`, 'ok', title, esc(Lead),
      `${esc(span)} · <span style="color:#eceff4;">${esc(took)}</span>. ${esc(status)}`,
      table(rows) +
      `<tr><td style="padding:4px 24px 20px;font-size:13px;color:#8892a6;line-height:1.7;">${esc(window)}: <span style="color:#eceff4;">${esc(uptime ?? '–')}%</span> · this incident is in your dashboard's log.</td></tr>`),
    text: `${title}: ${lead}

${span} (${took}).
${status}

${textRows(rows)}

${cap(window)}: ${uptime ?? '–'}%

Dashboard: ${DASHBOARD_URL}`,
  };
}

/**
 * What the uptime figure covers: "uptime 1h", or "uptime since 18:02" when the checker has held
 * samples for less than an hour (it keeps them in memory, so a restart starts over).
 * @param {Snapshot} snap
 */
function uptimeWindow(snap) {
  const since = Date.parse(snap.uptime?.since ?? '');
  const now = snap.history.at(-1)?.t ?? Date.now();
  if (Number.isNaN(since) || now - since >= 59 * 60_000) return 'uptime 1h';
  return `uptime since ${clock(new Date(since).toISOString())}`;
}

// ---- pieces shared by the templates ----

const COLOR = { crit: '#bf616a', warn: '#ebcb8b', ok: '#a3be8c', unknown: '#4c566a' };
const MARK = { crit: '▲', warn: '▲', ok: '●', unknown: '○' };

/**
 * @typedef {{ state: string, label: string, value: string }} Row
 * @param {string} state @param {string} label @param {string} value
 * @returns {Row}
 */
function row(state, label, value) {
  return { state, label, value };
}

/**
 * A check's value as the emails show it: "no reply × 3 checks", "200 OK · 12 ms", "25%".
 * @param {Check} c @param {Snapshot} snap
 */
function show(c, snap) {
  if (c.id === 'reachable') return c.state === 'ok' ? 'yes' : `no reply × ${failedProbes(snap)} checks`;
  if (c.id === 'website') {
    const s = snap.http?.status;
    if (s === null || s === undefined) return 'timeout';
    return s < 400 ? `${s} OK · ${snap.http?.ms} ms` : `${s}`;
  }
  if (c.id === 'syncthing') {
    if (c.state === 'ok') return 'running';
    return c.value === 'unhealthy' ? 'health check failed' : `${c.value ?? 'unknown'} · health check failed`;
  }
  if (c.id === 'response') return c.value === null ? 'no answer' : `${c.value} ms`;
  if (c.state === 'unknown') return c.lastSeen ? `last seen ${c.lastSeen.value}%` : 'unknown';
  if (c.id === 'disk' || c.id === 'mem' || c.id === 'cpu') return `${c.value}%`;
  return String(c.value);
}

/** Failed probes in a row at the end of the history. @param {Snapshot} snap */
function failedProbes(snap) {
  let n = 0;
  for (let i = snap.history.length - 1; i >= 0 && !snap.history[i].reachable; i--) n++;
  return n;
}

/** First letter upper case. @param {string} s */
function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "18:52" in Istanbul time. @param {string} iso */
function clock(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
}

/** Escape for HTML. @param {unknown} v */
export function esc(v) {
  return String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/**
 * The outer email: brand bar, coloured headline block, the given middle rows, dashboard button.
 * title, lead and detail are HTML already (escape values before passing them in).
 * @param {string} host @param {string} tag @param {'crit'|'ok'} tone
 * @param {string} title @param {string} lead @param {string} detail @param {string} middle
 */
function frame(host, tag, tone, title, lead, detail, middle) {
  const color = COLOR[tone];
  return `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#2e3440;border-collapse:collapse;font-family:'JetBrains Mono',Menlo,Consolas,monospace;color:#d8dee9;">
  <tr><td style="background:#1e2a3a;padding:10px 24px;font-size:12px;color:#616e88;">◆ ${esc(BRAND)} <span style="color:#4c566a;">│</span> ${esc(host)} <span style="color:#4c566a;">│</span> ${esc(tag)}</td></tr>
  <tr><td style="border-left:4px solid ${color};padding:24px 24px 8px;">
    <div style="font-size:26px;letter-spacing:2px;color:${color};font-weight:600;">${title}</div>
    <div style="font-size:15px;color:#eceff4;margin-top:10px;">${lead}</div>
    <div style="font-size:13px;color:#8892a6;margin-top:6px;line-height:1.6;">${detail}</div>
  </td></tr>
  ${middle}
  <tr><td style="padding:0 24px 24px;"><a href="${esc(DASHBOARD_URL)}" style="display:inline-block;padding:9px 16px;border:1px solid #88c0d0;color:#88c0d0;text-decoration:none;font-size:13px;">open dashboard →</a></td></tr>
</table>`;
}

/** The check rows as an inner table. @param {Row[]} rows */
function table(rows) {
  const trs = rows.map((r, i) => {
    const line = i === 0 ? '' : 'border-top:1px solid #3b4252;';
    const color = COLOR[/** @type {keyof COLOR} */ (r.state)] ?? COLOR.unknown;
    const dim = r.state === 'unknown';
    return `<tr><td style="padding:6px 0;${line}color:${color};${i === 0 ? 'width:20px;' : ''}">${MARK[/** @type {keyof MARK} */ (r.state)] ?? '○'}</td>` +
      `<td style="${line}color:${dim ? '#8892a6' : '#eceff4'};${i === 0 ? 'width:120px;' : ''}">${esc(r.label)}</td>` +
      `<td style="${line}color:${dim ? '#616e88' : color};">${esc(r.value)}</td></tr>`;
  }).join('\n      ');
  return `<tr><td style="padding:16px 24px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;border-collapse:collapse;">
      ${trs}
    </table>
  </td></tr>`;
}

/** The "what you can do" block. Items are HTML already. @param {string[]} items */
function todo(items) {
  return `<tr><td style="padding:4px 24px 20px;font-size:13px;color:#8892a6;line-height:1.7;">
    <div style="color:#616e88;font-size:11px;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px;">what you can do</div>
    ${items.map((i) => `· ${i}`).join('<br>\n    ')}
  </td></tr>`;
}

/** The check rows as aligned plain text. @param {Row[]} rows */
function textRows(rows) {
  return rows.map((r) => `  ${MARK[/** @type {keyof MARK} */ (r.state)] ?? '○'} ${r.label.padEnd(12)}${r.value}`).join('\n');
}
