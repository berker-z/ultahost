import { useState } from "react";
import type { ChaosRun, Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { api } from "../api";

// The checker's allowlist (checker/src/chaos.js): what to start, what undoes it, what it trips.
const SCENARIOS: { id: string; undo: string; what: string; trips: string }[] = [
  { id: "disk-fill", undo: "disk-clear", what: "fills the disk to 95%", trips: "disk" },
  { id: "nginx-stop", undo: "nginx-start", what: "stops nginx", trips: "website" },
  { id: "syncthing-stop", undo: "syncthing-start", what: "stops syncthing", trips: "syncthing" },
  { id: "net-off", undo: "net-on", what: "cuts the VM's network cable", trips: "reachable, website" },
  { id: "cpu-burn", undo: "cpu-stop", what: "one busy loop per core", trips: "cpu graph (the check warns after 5 min)" },
];

// A POST's answer wins over the snapshot for this long, until the next tick catches up.
const FRESH_MS = 12_000;

function Act({ onClick, disabled, children, tone = "" }: { onClick?: () => void; disabled?: boolean; children: string; tone?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`cursor-pointer disabled:cursor-default disabled:text-faint ${tone || "text-muted"} hover:enabled:text-accent`}>
      [ {children} ]
    </button>
  );
}

const left = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

export function Lab({ snap, now }: { snap: Snapshot; now: number }) {
  const [posted, setPosted] = useState<{ at: number; list: ChaosRun[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = posted && now - posted.at < FRESH_MS ? posted.list : snap.chaos;

  async function post(id: string) {
    setBusy(id);
    setError(null);
    try {
      const r = await api(`/api/chaos/${id}`, { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (Array.isArray(body?.active)) {
        setPosted({ at: Date.now(), list: body.active.map((c: { id: string; startedAt: string; undoAt: string }) =>
          ({ id: c.id, startedAt: Date.parse(c.startedAt), undoAt: Date.parse(c.undoAt) })) });
      }
      if (!r.ok || body?.ok === false) setError(`${id}: ${typeof body?.error === "string" ? body.error : `checker answered ${r.status}`}`);
    } catch {
      setError("could not reach the checker");
    } finally {
      setBusy(null);
    }
  }

  return (
    <WidgetFrame title="LAB" meta={active.length ? `${active.length} active` : "nothing running"}>
      <table className="w-full text-[13px]">
        <tbody>
          {SCENARIOS.map((s, i) => {
            const run = active.find((a) => a.id === s.id);
            return (
              <tr key={s.id} className={i ? "border-t border-faint/25" : ""}>
                <td className="py-[7px] w-[22px] align-top">{run ? <span className="text-yellow">▲</span> : <span className="text-faint">·</span>}</td>
                <td className="py-[7px] w-[150px] align-top text-bright">{s.id}</td>
                <td className="py-[7px] align-top">
                  <div className="text-muted">{s.what}</div>
                  <div className="text-xs text-faint">trips: {s.trips}</div>
                </td>
                <td className="py-[7px] align-top text-right whitespace-nowrap text-xs">
                  {run ? (
                    <>
                      <span className="text-yellow">active · undoes in {left(run.undoAt - now)}</span>{" "}
                      <Act disabled={busy !== null} onClick={() => post(s.undo)}>undo</Act>
                    </>
                  ) : (
                    <Act disabled={busy !== null} onClick={() => post(s.id)}>{busy === s.id ? "starting…" : "start"}</Act>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap items-baseline gap-x-3 mt-3 text-xs">
        <Act tone="text-red" disabled={busy !== null} onClick={() => post("reset")}>reset all</Act>
        {busy && <span className="text-muted">{busy}…</span>}
        {error && <span className="text-red">▲ {error}</span>}
      </div>
    </WidgetFrame>
  );
}
