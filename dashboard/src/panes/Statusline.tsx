import type { Snapshot } from "../types";
import type { Conn } from "../useSnapshot";
import { overall, TEXT } from "../derive";
import { clock } from "../format";
import { logout, SAME_ORIGIN } from "../api";

export type Tab = "overview" | "logs" | "lab";
const TABS: [Tab, string][] = [["overview", "#"], ["logs", "#logs"], ["lab", "#lab"]];

const STALE_MS = 30_000;
const Sep = () => <span className="text-faint">│</span>;

// Copland's bg-bar strip: who, what plan, overall state, connection, clock.
export function Statusline({ snap, conn, now, tab }: { snap: Snapshot | null; conn: Conn; now: number; tab: Tab }) {
  const state = snap && overall(snap, now);
  const stale = snap?.checkedAt != null && now - snap.checkedAt > STALE_MS;
  // The VM's size as the checker last read it over ssh.
  const cpus = snap?.spec.cpus ?? "?";
  const ram = snap?.spec.memMb ? `${Math.round(snap.spec.memMb / 1024)} GB` : "? GB";
  const disk = snap?.spec.diskGb ? `${Math.round(snap.spec.diskGb)} GB` : "? GB";

  const link = conn === "live" && !stale
      ? <span className="text-green">● live</span>
      : stale
        ? <span className="text-yellow">▲ stale · last check {clock(snap!.checkedAt!, true)}</span>
        : <span className={conn === "reconnecting" ? "text-yellow" : "text-faint"}>○ {conn}</span>;

  return (
    <div className="flex items-center gap-2.5 px-4 py-1.5 bg-bar text-muted text-xs whitespace-nowrap overflow-hidden">
      <span className="text-bright">◆ hostco</span><Sep />
      <span>{snap?.host ?? "customer-vps"}</span><Sep />
      <span>debian 13 · {cpus} vCPU · {ram} · {disk}</span><Sep />
      {state && <><span className={TEXT[state.tone]}>{state.text.toLowerCase()}</span><Sep /></>}
      {link}
      <span className="flex-1" />
      <span className="text-faint">
        view:{" "}
        {TABS.map(([key, href]) => (
          <a key={key} href={href}
            className={`px-1 ${tab === key ? "text-bright bg-raised" : "text-muted hover:text-accent"}`}>
            {key}
          </a>
        ))}
      </span>
      <Sep />
      <span>{clock(now)}</span>
      {SAME_ORIGIN && (
        <>
          <Sep />
          <button type="button" onClick={logout} className="text-muted hover:text-accent cursor-pointer">logout</button>
        </>
      )}
    </div>
  );
}
