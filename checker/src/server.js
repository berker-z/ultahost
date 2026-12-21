// ultahost checker: watches one customer VPS (customer-vps) from the host it runs on.
// Every 10s: probe.js checks it from outside, collect.js reads disk/mem/cpu over ssh,
// rules.js turns that into ok|warn|crit|unknown, incidents.js into events and incidents.
// The last 360 samples (1h) stay in memory, and all of them go out in every snapshot;
// events and incidents go to ~/ultahost/data/*.jsonl, a rollup per minute to minutes.jsonl (history.js, 30 days).
// Serves GET /api/status (snapshot JSON), GET /api/health, GET /api/events?limit=N&level=crit,warn,
// GET /api/history?range=1h|24h|7d|30d,
// GET/PUT /api/recipients, POST /api/actions/reboot, POST /api/chaos/:id (lab), and /ws: a bare snapshot on connect and every tick, plus
// {type:'event', event} as each event happens. Alert emails go out through notify.js.
// With CHECKER_TOKEN set, all of it except /api/health needs the X-Checker-Token header (from the Worker).
// Run: node src/server.js (port 8787). Deployed by deploy.sh as the ultahost-checker user unit.
import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { probe } from './probe.js';
import { collect } from './collect.js';
import { evaluate, uptimePct } from './rules.js';
import { initialState, step, event, alertRules } from './incidents.js';
import { append, readAll, loadRecipients, saveRecipients, EVENTS_FILE, INCIDENTS_FILE } from './store.js';
import { notify, mailEnabled, defaultRecipients } from './notify.js';
import { reboot } from './actions.js';
import { initChaos, known, run as runChaos, active as chaosActive } from './chaos.js';
import { createHistory, RANGES } from './history.js';

const PORT = 8787;
const TICK_MS = 10_000;
const KEEP = 360; // samples kept in memory and sent to the UI (1h at 10s)
const KEEP_EVENTS = 500; // events kept in memory, also the most /api/events returns
const KEEP_INCIDENTS = 50; // incidents kept in memory
const UI_EVENTS = 50; // events in the snapshot
const UI_INCIDENTS = 20; // incidents in the snapshot
const REBOOT_COOLDOWN_MS = 120_000; // a second reboot request within this is refused
const MAX_RECIPIENTS = 10;
// Shared secret from ~/ultahost/secrets/checker.env. The Cloudflare Worker adds it after users log in there.
const TOKEN = (process.env.CHECKER_TOKEN ?? '').replace(/[\s'"]/g, '');
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/; // simple on purpose

/** @type {import('./rules.js').Sample[]} */
const samples = [];
/** @type {import('./rules.js').Evaluation|null} */
let evaluation = null;
let running = false;
/** The VM's size from the last good ssh reading, so the dashboard still shows it while the VM is down. */
const spec = { cpus: /** @type {number|null} */ (null), memMb: /** @type {number|null} */ (null),
  diskGb: /** @type {number|null} */ (null) };
const RULES = alertRules(TICK_MS);
/** Minute rollups for 30 days, in ~/ultahost/data/minutes.jsonl. */
const history = createHistory();

// Load what earlier runs stored. An incident is written on open and again on close, so the last line per id wins.
const storedEvents = readAll(EVENTS_FILE);
/** @type {import('./incidents.js').Event[]} oldest first */
const events = storedEvents.slice(-KEEP_EVENTS);
/** @type {{ t: string, message: string } | null} */
let lastAlert = storedEvents.findLast((e) => e.kind === 'alert') ?? null;
if (lastAlert) lastAlert = { t: lastAlert.t, message: lastAlert.message };
/** @type {Map<string, import('./incidents.js').Incident>} */
const byId = new Map();
for (const inc of readAll(INCIDENTS_FILE)) byId.set(inc.id, inc);
/** @type {import('./incidents.js').Incident[]} newest first */
let incidents = [...byId.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, KEEP_INCIDENTS);
let incidentState = initialState(incidents.find((i) => i.endedAt === null) ?? null);
/** Each incident's running number ("incident #N" in emails), in the order they first opened. */
const numberOf = new Map([...byId.keys()].map((id, i) => [id, i + 1]));
/** Who gets alert emails; seeded from ALERT_TO (or the sender) the first time. */
let recipients = loadRecipients(defaultRecipients);
/** When the last reboot was requested, and whether reachable has gone down since (then "back up" is due). */
let rebootWatch = { at: 0, sawDown: false, pending: false };

/**
 * Record one event: memory, events.jsonl, the journal (stdout), and every WebSocket client.
 * @param {import('./incidents.js').Event} e
 */
function emit(e) {
  events.push(e);
  if (events.length > KEEP_EVENTS) events.shift();
  append(EVENTS_FILE, e);
  console.log(`event ${e.level} ${e.kind} ${e.source}: ${e.message}`);
  if (e.kind === 'alert') lastAlert = { t: e.t, message: e.message }; // a notify hook goes here later
  const json = JSON.stringify({ type: 'event', event: e });
  for (const client of wss.clients) client.send(json);
}

/** One check cycle: measure, evaluate, store, push to every WebSocket client. */
async function tick() {
  if (running) return; // a slow tick never overlaps the next one
  running = true;
  try {
    const t = Date.now(); // when the tick started, so timeouts don't skew the spacing
    const [outside, inside] = await Promise.all([probe(), collect()]);
    /** @type {import('./rules.js').Sample} */
    const sample = {
      t, ...outside,
      disk: inside?.disk ?? null, mem: inside?.mem ?? null, cpu: inside?.cpu ?? null,
      syncthing: inside?.syncthing ?? null,
    };
    if (inside) {
      spec.cpus = inside.cpu.cores ?? spec.cpus;
      spec.memMb = inside.mem.totalMb;
      spec.diskGb = inside.disk.totalGb;
    }
    evaluation = evaluate(sample, evaluation);
    const states = evaluation.checks.map((c) => c.state);
    history.add({
      t, reachable: sample.reachable, httpMs: sample.http.ms,
      disk: sample.disk?.pct ?? null, mem: sample.mem?.pct ?? null, cpu: sample.cpu?.pct ?? null,
      worst: ['crit', 'warn', 'unknown'].find((s) => states.includes(s)) ?? 'ok',
    });
    samples.push(sample);
    if (samples.length > KEEP) samples.shift();
    const result = step(incidentState, evaluation.checks, t);
    incidentState = result.state;
    if (result.changed) {
      append(INCIDENTS_FILE, result.changed);
      if (!numberOf.has(result.changed.id)) numberOf.set(result.changed.id, numberOf.size + 1);
      incidents = [result.changed, ...incidents.filter((i) => i.id !== result.changed?.id)].slice(0, KEEP_INCIDENTS);
    }
    for (const e of result.events) {
      // An alert is held back until its email went out, so its message says what really happened.
      if (e.kind === 'alert' && mailEnabled && result.changed) sendAlert(e, result.changed);
      else emit(e);
    }
    backUpAfterReboot(t);
    const json = JSON.stringify(snapshot());
    for (const client of wss.clients) client.send(json);
  } catch (err) {
    console.error('tick failed:', err);
  } finally {
    running = false;
  }
}

/** The JSON the dashboard renders. Unknown numbers are null, never 0. */
function snapshot() {
  const s = samples.at(-1);
  const alerting = {
    incident: incidentState.open, // also lists checks that went crit after it opened
    incidents: incidents.slice(0, UI_INCIDENTS).map((i) => (i.id === incidentState.open?.id ? incidentState.open : i)),
    lastAlert,
    events: events.slice(-UI_EVENTS).reverse(),
    recipients,
    rules: RULES,
    chaos: chaosActive(),
  };
  if (!s || !evaluation) return { checkedAt: null, host: 'customer-vps', spec, checks: [], history: [], ...alerting };
  return {
    checkedAt: new Date(s.t).toISOString(),
    host: 'customer-vps',
    spec,
    reachable: s.reachable,
    http: s.http,
    disk: s.disk ?? { pct: null, usedGb: null, totalGb: null },
    mem: s.mem ?? { pct: null, usedMb: null, totalMb: null },
    cpu: { pct: s.cpu?.pct ?? null },
    checks: evaluation.checks,
    // Over every sample in memory: the last hour, or since the checker started if that is less.
    // pct/since: the in-memory hour (emails use it). h1..d30 come from the minute rollups (history.js).
    uptime: (() => {
      const u = history.uptime(Date.now());
      return { ...u, pct24h: u.h24, pct: uptimePct(samples), samples: samples.length, since: new Date(samples[0].t).toISOString() };
    })(),
    history: samples.map((h) => ({
      t: h.t, reachable: h.reachable, httpMs: h.http.ms,
      disk: h.disk?.pct ?? null, mem: h.mem?.pct ?? null, cpu: h.cpu?.pct ?? null,
    })),
    ...alerting,
  };
}

/**
 * Email an alert to every recipient without blocking the tick. When at least one got it the
 * event says "email sent: ...", otherwise it keeps "email due: ...". Each failed recipient gets
 * a system warn event with the (masked) error.
 * @param {import('./incidents.js').Event} e
 * @param {import('./incidents.js').Incident} incident
 */
function sendAlert(e, incident) {
  const opts = { number: numberOf.get(incident.id) ?? 0 };
  notify(incident, snapshot(), opts, recipients).then(({ sent, failed }) => {
    emit(sent.length > 0 ? { ...e, message: e.message.replace(/^email due/, 'email sent') } : e);
    failed.forEach((f, i) => {
      const warn = event(Date.now(), 'warn', 'system', 'checker', `email to ${f.to} failed: ${f.error}`);
      emit({ ...warn, id: `${warn.id}-${i}` });
    });
  }).catch((err) => {
    emit(e);
    console.error('alert failed:', err);
  });
}

/** After a reboot request: once reachable has gone down and is ok again, say how long it took. */
function backUpAfterReboot(/** @type {number} */ now) {
  if (!rebootWatch.pending || !evaluation) return;
  const up = evaluation.checks.find((c) => c.id === 'reachable')?.state === 'ok';
  if (!up) rebootWatch.sawDown = true;
  else if (rebootWatch.sawDown) {
    rebootWatch.pending = false;
    const secs = Math.round((now - rebootWatch.at) / 1000);
    emit(event(now, 'ok', 'action', 'reachable', `back up after reboot, ${secs}s`));
  }
}

/**
 * Does the request carry the right X-Checker-Token? Always true when no token is configured.
 * Compares sha256 digests in constant time, so neither the content nor the length leaks.
 * @param {http.IncomingMessage} req
 */
function authorized(req) {
  if (!TOKEN) return true;
  const given = String(req.headers['x-checker-token'] ?? '');
  const digest = (/** @type {string} */ v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(digest(given), digest(TOKEN));
}

const server = http.createServer((req, res) => {
  const send = (/** @type {number} */ code, /** @type {unknown} */ body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(body));
  };
  // CORS preflight for the endpoints that take more than GET.
  const preflight = (/** @type {string} */ methods) => {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': methods,
      'Access-Control-Allow-Headers': 'content-type, x-checker-token',
    });
    res.end();
  };
  const url = new URL(req.url ?? '/', 'http://checker');
  if (req.method === 'OPTIONS') {
    const methods = url.pathname.startsWith('/api/chaos/') ? 'POST' : { '/api/actions/reboot': 'POST', '/api/recipients': 'GET, PUT' }[url.pathname] ?? 'GET';
    return preflight(methods);
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return send(200, { ok: true, lastTick: samples.at(-1)?.t ?? null, samples: samples.length });
  }
  // Everything else needs the token. It comes from the Worker; users log in at the Worker.
  if (!authorized(req)) return send(401, { error: 'unauthorized' });
  if (req.method === 'GET' && req.url === '/api/status') return send(200, snapshot());
  if (req.method === 'GET' && url.pathname === '/api/history') {
    // ?range=1h|24h|7d|30d (default 24h): at most ~300 merged minute rollups, empty buckets at total 0.
    const range = url.searchParams.get('range') ?? '24h';
    if (!(range in RANGES)) return send(400, { error: 'range must be 1h, 24h, 7d or 30d' });
    return send(200, history.points(/** @type {keyof typeof RANGES} */ (range), Date.now()));
  }
  // Alert recipients.
  if (url.pathname === '/api/recipients') {
    if (req.method === 'GET') return send(200, { recipients });
    if (req.method !== 'PUT') return send(405, { error: 'GET or PUT only' });
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let list;
      try {
        list = JSON.parse(body).recipients;
      } catch {
        return send(400, { error: 'body must be JSON: {"recipients": [...]}', invalid: [] });
      }
      if (!Array.isArray(list)) return send(400, { error: 'recipients must be an array', invalid: [] });
      const invalid = list.filter((r) => typeof r !== 'string' || !EMAIL_RE.test(r.trim()));
      if (invalid.length > 0) return send(400, { error: 'invalid email address', invalid });
      const unique = [...new Set(list.map((r) => r.trim().toLowerCase()))];
      if (unique.length > MAX_RECIPIENTS) return send(400, { error: `at most ${MAX_RECIPIENTS} recipients`, invalid: [] });
      recipients = unique;
      saveRecipients(recipients);
      emit(event(Date.now(), 'info', 'system', 'checker', `alert recipients updated (${recipients.length})`));
      send(200, { recipients });
    });
    return;
  }
  // Reboot the customer VM.
  if (url.pathname === '/api/actions/reboot') {
    if (req.method !== 'POST') return send(405, { ok: false, error: 'POST only' });
    if (Date.now() - rebootWatch.at < REBOOT_COOLDOWN_MS) {
      return send(409, { ok: false, error: 'a reboot was already requested in the last 120s' });
    }
    rebootWatch = { at: Date.now(), sawDown: false, pending: true };
    reboot().then(
      (method) => {
        emit(event(Date.now(), 'info', 'action', 'checker', `reboot requested (${method})`));
        send(202, { ok: true, method });
      },
      (/** @type {Error} */ err) => {
        rebootWatch = { at: 0, sawDown: false, pending: false };
        send(500, { ok: false, error: `reboot failed: ${err.message}` });
      },
    );
    return;
  }
  // Lab: break the VM on purpose (chaos.js), or undo it.
  if (url.pathname.startsWith('/api/chaos/')) {
    const id = url.pathname.slice('/api/chaos/'.length);
    if (!known(id)) return send(404, { ok: false, error: 'unknown scenario' });
    if (req.method !== 'POST') return send(405, { ok: false, error: 'POST only' });
    runChaos(id).then(
      () => send(202, { ok: true, active: chaosActive() }),
      (/** @type {Error} */ err) => send(500, { ok: false, error: err.message, active: chaosActive() }),
    );
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/events') {
    // Newest first; limit 1-500 (default 200); level is a comma list, all levels when absent.
    const n = Number(url.searchParams.get('limit') ?? 200);
    const limit = Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 1), KEEP_EVENTS) : 200;
    const levels = url.searchParams.get('level')?.split(',').filter(Boolean);
    const picked = events.filter((e) => !levels?.length || levels.includes(e.level));
    return send(200, picked.slice(-limit).reverse());
  }
  send(404, { error: 'not found' });
});

// /ws upgrades are checked here, by hand, so a missing or wrong token gets a plain 401.
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const reject = (/** @type {string} */ status) => {
    socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  if (new URL(req.url ?? '/', 'http://checker').pathname !== '/ws') return reject('404 Not Found');
  if (!authorized(req)) return reject('401 Unauthorized');
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});
wss.on('connection', (ws) => ws.send(JSON.stringify(snapshot())));

server.listen(PORT, '0.0.0.0', () => console.log(`checker listening on :${PORT}`));
emit(event(Date.now(), 'info', 'system', 'checker',
  `checker started: ${events.length} events, ${incidents.length} incidents loaded` +
  (incidentState.open ? `, incident still open: ${incidentState.open.summary}` : '')));
initChaos(emit);
tick();
setInterval(tick, TICK_MS);
