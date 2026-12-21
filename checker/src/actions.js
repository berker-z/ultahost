// Actions on the customer VM. Reboot: graceful through the guest, hard reset through QEMU if that fails.
import net from 'node:net';
import os from 'node:os';
import { sshRun } from './collect.js';

const QMP_SOCKET = `${os.homedir()}/mockvps/qmp.sock`; // the checker runs on the VM host, so QMP is local
const SSH_TIMEOUT_MS = 5000;

/**
 * Reboot the guest. First `systemctl --no-block reboot` over ssh (it queues the reboot and returns
 * at once, so we never wait on a connection that is about to drop); if ssh fails or takes over 5s,
 * a QMP system_reset, like pressing the reset button.
 * @returns {Promise<'graceful'|'reset'>}
 */
export async function reboot() {
  if (await sshRun('sudo systemctl --no-block reboot', SSH_TIMEOUT_MS)) return 'graceful';
  await qmp('{"execute":"system_reset"}');
  return 'reset';
}

/**
 * Send one QMP command after the capabilities handshake, as vps/remote.sh does with socat.
 * Resolves once QEMU answered the command with "return", rejects on an error or after 3s.
 * @param {string} command one JSON line
 * @returns {Promise<void>}
 */
export function qmp(command) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(QMP_SOCKET);
    let replies = 0;
    let buf = '';
    const done = (/** @type {Error|null} */ err) => { sock.destroy(); err ? reject(err) : resolve(); };
    sock.setTimeout(3000, () => done(new Error('qmp timeout')));
    sock.once('error', done);
    sock.write('{"execute":"qmp_capabilities"}\n' + command + '\n');
    // QEMU answers with a greeting, then one {"return":...} per command (events may come in between).
    sock.on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const msg = JSON.parse(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
        if (msg.error) return done(new Error(`qmp: ${msg.error.desc}`));
        if ('return' in msg && ++replies === 2) return done(null);
      }
    });
  });
}
