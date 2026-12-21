import { useEffect, useRef, useState } from "react";
import type { Event, Snapshot } from "../types";
import { api } from "../api";

const HOLD_MS = 120_000; // the checker refuses a second reboot within this
const MOCK_DOWN_MS = 6_000;
const MOCK_UP_MS = 34_000;

type Phase =
  | { k: "idle" }
  | { k: "confirm" }
  | { k: "sending" }
  | { k: "rebooting"; at: number; method: string; sawDown: boolean }
  | { k: "back"; secs: number }
  | { k: "error"; text: string };

// Bracketed text that lights up on hover, no filled button (copland).
function Act({ onClick, disabled, children, tone = "" }: { onClick?: () => void; disabled?: boolean; children: string; tone?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`cursor-pointer disabled:cursor-default disabled:text-faint ${tone || "text-muted"} hover:enabled:text-accent`}>
      [ {children} ]
    </button>
  );
}

// The STATUS pane's reboot control: ask, confirm inline, then follow the
// server down and back up. In mock mode it plays the same story with
// timers and invented log events, without touching the network.
export function Reboot({
  snap,
  now,
  mock,
  log,
  onMockEvent,
}: {
  snap: Snapshot;
  now: number;
  mock: boolean;
  log: Event[];
  onMockEvent: (e: Event) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const host = snap.host;

  async function reboot() {
    setPhase({ k: "sending" });
    if (mock) {
      const at = Date.now();
      const ev = (dt: number, level: Event["level"], source: string, message: string, kind = "action") =>
        timers.current.push(setTimeout(() => onMockEvent({ id: `mock-${at}-${dt}`, t: Date.now(), level, kind, source, message }), dt));
      timers.current.push(setTimeout(() => setPhase({ k: "rebooting", at, method: "graceful", sawDown: false }), 400));
      ev(400, "info", "checker", "reboot requested (graceful)");
      ev(MOCK_DOWN_MS, "crit", "reachable", "no reply to ping or http", "state");
      ev(MOCK_UP_MS, "ok", "reachable", `back up after reboot, ${Math.round(MOCK_UP_MS / 1000)}s`);
      return;
    }
    try {
      const r = await api("/api/actions/reboot", { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (r.ok && body?.ok !== false) {
        setPhase({ k: "rebooting", at: Date.now(), method: typeof body?.method === "string" ? body.method : "", sawDown: false });
      } else {
        setPhase({ k: "error", text: typeof body?.error === "string" ? body.error : `checker answered ${r.status}` });
      }
    } catch {
      setPhase({ k: "error", text: "could not reach the checker" });
    }
  }

  // Follow the server: note when it drops, finish when it answers again,
  // or when the checker logs "back up after reboot".
  useEffect(() => {
    if (phase.k !== "rebooting") return;
    const backEvent = log.find((e) => e.kind === "action" && e.level === "ok" && (e.t ?? 0) >= phase.at - 5_000);
    if (backEvent) {
      const m = /(\d+)\s*s\b/.exec(backEvent.message);
      setPhase({ k: "back", secs: m ? Number(m[1]) : Math.round(((backEvent.t ?? Date.now()) - phase.at) / 1000) });
    } else if (!mock && !snap.reachable && !phase.sawDown) {
      setPhase({ ...phase, sawDown: true });
    } else if (!mock && phase.sawDown && snap.reachable) {
      setPhase({ k: "back", secs: Math.round((Date.now() - phase.at) / 1000) });
    } else if (now - phase.at > HOLD_MS) {
      setPhase({ k: "error", text: phase.sawDown ? "still not back after 120s" : "no downtime seen in 120s" });
    }
  }, [phase, log, snap.reachable, now, mock]);

  let body;
  switch (phase.k) {
    case "confirm":
      body = (
        <>
          <span className="text-yellow">reboot {host}?</span>
          <span className="text-muted">the site goes down for ~30s</span>
          <Act tone="text-red" onClick={reboot}>yes, reboot</Act>
          <Act onClick={() => setPhase({ k: "idle" })}>cancel</Act>
        </>
      );
      break;
    case "sending":
      body = <><Act disabled>reboot</Act><span className="text-muted">asking the checker…</span></>;
      break;
    case "rebooting":
      body = (
        <>
          <Act disabled>reboot</Act>
          <span className="text-yellow">rebooting… {Math.max(0, Math.round((now - phase.at) / 1000))}s</span>
          {phase.method && <span className="text-faint">{phase.method}{phase.sawDown ? " · server down, waiting" : ""}</span>}
        </>
      );
      break;
    default:
      body = (
        <>
          <Act onClick={() => setPhase({ k: "confirm" })}>reboot</Act>
          {phase.k === "back" && <span className="text-green">✓ back up after {phase.secs}s</span>}
          {phase.k === "error" && <span className="text-red">▲ {phase.text}</span>}
        </>
      );
  }

  return <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-3 text-xs">{body}</div>;
}
