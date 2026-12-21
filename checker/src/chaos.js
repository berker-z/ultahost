// Lab: break the customer VM on purpose from the dashboard, the same faults as vps/chaos.sh.
// A fixed allowlist; each scenario undoes itself after a while, so nobody leaves the VM broken.
import { sshRun } from './collect.js';
import { qmp } from './actions.js';
import { event } from './incidents.js';

const MIN = 60_000;
const SSH_TIMEOUT_MS = 15_000;
// CHAOS_UNDO_SCALE shortens every timer, for testing the auto undo without waiting minutes.
const SCALE = Number(process.env.CHAOS_UNDO_SCALE) || 1;

const ssh = (/** @type {string} */ cmd) => async () => {
  if (!(await sshRun(cmd, SSH_TIMEOUT_MS))) throw new Error('ssh command failed');
};
const link = (/** @type {boolean} */ up) => () =>
  qmp(`{"execute":"set_link","arguments":{"name":"net0","up":${up}}}`);

/** @type {Record<string, { undoId: string, undoMs: number, run: () => Promise<void>, undo: () => Promise<void> }>} */
export const SCENARIOS = {
  'disk-fill': {
    undoId: 'disk-clear', undoMs: 5 * MIN,
    // Grow /var/tmp/ballast until the root fs is ~95% used, as df's Use% counts it.
    run: ssh(`sudo bash -c 'f=/var/tmp/ballast; rm -f $f; read used avail <<<$(df -B1 --output=used,avail / | tail -1); ` +
      `fallocate -l $(( (used+avail)*95/100 - used )) $f'`),
    undo: ssh('sudo rm -f /var/tmp/ballast'),
  },
  'nginx-stop': {
    undoId: 'nginx-start', undoMs: 5 * MIN,
    run: ssh('sudo systemctl stop nginx'),
    undo: ssh('sudo systemctl start nginx'),
  },
  'syncthing-stop': {
    undoId: 'syncthing-start', undoMs: 5 * MIN,
    run: ssh('sudo systemctl stop syncthing@debian'),
    undo: ssh('sudo systemctl start syncthing@debian'),
  },
  'net-off': {
    undoId: 'net-on', undoMs: 2 * MIN,
    run: link(false),
    undo: link(true),
  },
  'cpu-burn': {
    undoId: 'cpu-stop', undoMs: 7 * MIN, // cpu only warns after 5 min at 90%, so it needs longer
    // One busy loop per core, pids kept in /run/cpu-burn.pids. Stop any earlier ones first.
    run: ssh(`sudo bash -c '[ -f /run/cpu-burn.pids ] && xargs -r kill < /run/cpu-burn.pids; ` +
      `for i in $(seq $(nproc)); do setsid nohup sh -c "while :; do :; done" </dev/null >/dev/null 2>&1 & echo $!; done > /run/cpu-burn.pids'`),
    undo: ssh(`sudo bash -c '[ -f /run/cpu-burn.pids ] && xargs -r kill < /run/cpu-burn.pids; rm -f /run/cpu-burn.pids; true'`),
  },
};
const UNDO_OF = Object.fromEntries(Object.entries(SCENARIOS).map(([id, s]) => [s.undoId, id]));

/** @type {Map<string, { startedAt: number, undoAt: number, timer: NodeJS.Timeout }>} */
const running = new Map();
/** @type {(e: import('./incidents.js').Event) => void} */
let emit = () => {};
let seq = 0;

function say(/** @type {string} */ message) {
  const e = event(Date.now(), 'info', 'action', 'chaos', message);
  emit({ ...e, id: `${e.id}-${seq++}` });
}

/** Is this a scenario, an undo, or reset? */
export function known(/** @type {string} */ id) {
  return id === 'reset' || id in SCENARIOS || id in UNDO_OF;
}

/** @returns {{ id: string, startedAt: string, undoAt: string }[]} */
export function active() {
  return [...running].map(([id, r]) => ({
    id, startedAt: new Date(r.startedAt).toISOString(), undoAt: new Date(r.undoAt).toISOString(),
  }));
}

/** Undo one scenario: clear its timer, run the undo, say so when it was active. */
async function undo(/** @type {string} */ id, /** @type {'auto'|'manual'|'reset'} */ how) {
  const r = running.get(id);
  if (r) clearTimeout(r.timer);
  running.delete(id);
  await SCENARIOS[id].undo();
  if (r || how === 'manual') say(`chaos: ${id} undone (${how})`);
}

/**
 * Run a scenario, an undo id or reset. Starting an active scenario again refreshes its timer.
 * Rejects when the command failed.
 * @param {string} id
 */
export async function run(id) {
  if (id === 'reset') return reset('manual');
  if (id in UNDO_OF) return undo(UNDO_OF[id], 'manual');
  const s = SCENARIOS[id];
  await s.run();
  const old = running.get(id);
  if (old) clearTimeout(old.timer);
  const ms = s.undoMs / SCALE;
  const timer = setTimeout(() => {
    undo(id, 'auto').catch((err) => say(`chaos: ${id} auto undo failed: ${err.message}`));
  }, ms);
  running.set(id, { startedAt: old?.startedAt ?? Date.now(), undoAt: Date.now() + ms, timer });
  say(`chaos: ${id} ${old ? 'refreshed' : 'started'} (undo in ${Math.round(s.undoMs / MIN)}m)`);
}

/** Undo everything, the network first so ssh works for the rest. */
async function reset(/** @type {string} */ why) {
  const order = ['net-off', ...Object.keys(SCENARIOS).filter((id) => id !== 'net-off')];
  const failed = [];
  for (const id of order) {
    await undo(id, 'reset').catch(() => failed.push(id));
  }
  say(`chaos: reset (${why})` + (failed.length ? `, failed: ${failed.join(', ')}` : ''));
  if (failed.length) throw new Error(`reset failed for ${failed.join(', ')}`);
}

/** Hook up the event sink and reset once, so a restart never leaves the VM broken. */
export function initChaos(/** @type {typeof emit} */ sink) {
  emit = sink;
  reset('startup').catch((err) => console.error('chaos reset failed:', err.message));
}
