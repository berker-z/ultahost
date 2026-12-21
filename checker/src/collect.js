// Inside metrics: one ssh command per tick into the guest, then parse what it prints.
import { execFile } from 'node:child_process';
import os from 'node:os';

const SSH_ARGS = [
  '-i', `${os.homedir()}/mockvps/id_ed25519`, '-p', '2222',
  '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', '-o', 'IdentitiesOnly=yes',
  '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', '-o', 'LogLevel=ERROR',
  // Keep one connection open and reuse it, instead of a new handshake every tick.
  '-o', 'ControlMaster=auto', '-o', `ControlPath=${os.tmpdir()}/ultahost-checker-%C`, '-o', 'ControlPersist=60',
  // Drop a dead shared connection after ~6s, so a later tick reconnects cleanly.
  '-o', 'ServerAliveInterval=3', '-o', 'ServerAliveCountMax=2',
  'debian@localhost',
];

// Root fs usage, memory, two cpu counter lines 1s apart (cpu % is the difference),
// the number of vCPUs, then syncthing: is its unit active, and what its health endpoint says
// (spaces and newlines stripped).
const REMOTE = 'df -P /; grep -E "^(MemTotal|MemAvailable):" /proc/meminfo; ' +
  'head -1 /proc/stat; sleep 1; head -1 /proc/stat; echo "NPROC=$(nproc)"; ' +
  'echo "SYNCTHING_ACTIVE=$(systemctl is-active syncthing@debian)"; ' +
  'echo "SYNCTHING_HEALTH=$(curl -s -m 2 http://127.0.0.1:8384/rest/noauth/health | tr -d \' \\n\')"';

/**
 * Run the ssh command and parse it.
 * @returns {Promise<{ disk: { pct: number, usedGb: number, totalGb: number },
 *   mem: { pct: number, usedMb: number, totalMb: number }, cpu: { pct: number, cores: number|null },
 *   syncthing: { active: string, health: string } } | null>}
 *   null when ssh failed or timed out
 */
export function collect() {
  return new Promise((resolve) => {
    execFile('ssh', [...SSH_ARGS, REMOTE], { timeout: 7000 }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        resolve(parse(stdout));
      } catch {
        resolve(null);
      }
    });
  });
}

/**
 * Run one command in the guest over the same ssh path, for actions like reboot.
 * @param {string} command
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} true when ssh ran it and it exited 0 in time
 */
export function sshRun(command, timeoutMs) {
  return new Promise((resolve) => {
    execFile('ssh', [...SSH_ARGS, command], { timeout: timeoutMs }, (err) => resolve(!err));
  });
}

/**
 * @param {string} out what REMOTE printed
 */
export function parse(out) {
  const lines = out.trim().split('\n');
  const round1 = (/** @type {number} */ n) => Math.round(n * 10) / 10;

  // df -P: "Filesystem 1024-blocks Used Available Capacity Mounted-on". Percent as df counts it.
  const [, size, used, avail] = lines[1].split(/\s+/).map(Number);
  const disk = {
    pct: round1((used / (used + avail)) * 100),
    usedGb: round1(used / 1024 ** 2), // 1024-blocks to GiB
    totalGb: round1(size / 1024 ** 2),
  };

  // /proc/meminfo values are in kB.
  const kb = (/** @type {string} */ name) => Number(lines.find((l) => l.startsWith(name))?.split(/\s+/)[1]);
  const total = kb('MemTotal:');
  const usedKb = total - kb('MemAvailable:');
  const mem = { pct: round1((usedKb / total) * 100), usedMb: Math.round(usedKb / 1024), totalMb: Math.round(total / 1024) };

  // /proc/stat "cpu user nice system idle iowait irq softirq steal ...": busy share between the two reads.
  const [a, b] = lines.filter((l) => l.startsWith('cpu ')).map((l) => l.split(/\s+/).slice(1, 9).map(Number));
  const sum = (/** @type {number[]} */ xs) => xs.reduce((x, y) => x + y, 0);
  const idle = (b[3] + b[4]) - (a[3] + a[4]);
  const all = sum(b) - sum(a);
  // "NPROC=2", "SYNCTHING_ACTIVE=active" and "SYNCTHING_HEALTH={"status":"OK"}"; empty when nothing answered.
  const tagged = (/** @type {string} */ tag) => lines.find((l) => l.startsWith(`${tag}=`))?.slice(tag.length + 1) ?? '';
  const cores = Number(tagged('NPROC')) || null;
  const cpu = { pct: all > 0 ? round1(100 * (1 - idle / all)) : 0, cores };

  const syncthing = { active: tagged('SYNCTHING_ACTIVE'), health: tagged('SYNCTHING_HEALTH') };

  return { disk, mem, cpu, syncthing };
}
