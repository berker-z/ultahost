// Outside checks, run from wired the way a customer's visitor would see the box.
import net from 'node:net';

const HOST = 'localhost';
const SSH_PORT = 2222; // guest :22
const HTTP_URL = 'http://localhost:8080/'; // guest :80
const TIMEOUT_MS = 3000;

/**
 * Is the guest alive? Connect to its sshd and wait for the "SSH-" banner.
 * A plain TCP connect is not enough: with qemu user networking the host accepts
 * every connect on a forwarded port itself, even when the guest is dead, so only
 * a reply proves the guest is there.
 * @returns {Promise<boolean>}
 */
export function reachable() {
  return new Promise((resolve) => {
    const sock = net.connect(SSH_PORT, HOST);
    const done = (/** @type {boolean} */ ok) => { sock.destroy(); resolve(ok); };
    sock.setTimeout(TIMEOUT_MS, () => done(false));
    sock.once('data', (buf) => done(buf.toString().startsWith('SSH-')));
    sock.once('error', () => done(false));
    sock.once('close', () => done(false));
  });
}

/**
 * GET the customer's website and time it.
 * @returns {Promise<{ status: number|null, ms: number|null }>} nulls when there was no answer
 */
export async function http() {
  const start = performance.now();
  try {
    const res = await fetch(HTTP_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.arrayBuffer(); // count the body too
    return { status: res.status, ms: Math.round(performance.now() - start) };
  } catch {
    return { status: null, ms: null };
  }
}

/** Both outside checks, in parallel. */
export async function probe() {
  const [up, web] = await Promise.all([reachable(), http()]);
  return { reachable: up, http: web };
}
