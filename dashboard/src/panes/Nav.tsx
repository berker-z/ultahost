import type { Snapshot } from "../types";
import type { Conn } from "../useSnapshot";
import { overall, TEXT } from "../derive";
import { clock } from "../format";
import { logout, SAME_ORIGIN } from "../api";

export type Tab = "overview" | "logs" | "lab";
const TABS: [Tab, string][] = [["overview", "#"], ["logs", "#logs"], ["lab", "#lab"]];

const STALE_MS = 30_000;
// Set at build time (.env.local), so no address lives in the repo. No address, no link.
const SUPPORT: string | undefined = import.meta.env.VITE_SUPPORT_EMAIL;

// The left pane: who, the VM, the views, then connection, clock and logout at the bottom.
// Under 800px it folds into one row across the top.
export function Nav({ snap, conn, now, tab }: { snap: Snapshot | null; conn: Conn; now: number; tab: Tab }) {
  const state = snap && overall(snap, now);
  const stale = snap?.checkedAt != null && now - snap.checkedAt > STALE_MS;
  // The VM's size as the checker last read it over ssh.
  const cpus = snap?.spec.cpus ?? "?";
  const ram = snap?.spec.memMb ? `${Math.round(snap.spec.memMb / 1024)} GB` : "? GB";
  const disk = snap?.spec.diskGb ? `${Math.round(snap.spec.diskGb)} GB` : "? GB";

  const link = conn === "live" && !stale
    ? <span className="text-green">● live</span>
    : stale
      ? <span className="text-yellow">▲ stale · {clock(snap!.checkedAt!, true)}</span>
      : <span className={conn === "reconnecting" ? "text-yellow" : "text-faint"}>○ {conn}</span>;

  const item = (on: boolean) =>
    `block py-1 pl-2.5 border-l-2 ${on ? "text-bright border-accent" : "text-muted border-transparent hover:text-accent"}`;

  return (
    <aside className={`bg-surface border-b border-divider text-[13px] px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1
      min-[800px]:sticky min-[800px]:top-0 min-[800px]:h-screen min-[800px]:w-[200px] min-[800px]:shrink-0 min-[800px]:flex-col min-[800px]:flex-nowrap min-[800px]:items-stretch
      min-[800px]:border-b-0 min-[800px]:border-r min-[800px]:px-[18px] min-[800px]:pt-[18px] min-[800px]:pb-4 min-[800px]:gap-0`}>
      <div>
        <div className="text-bright">◆ hostco</div>
        <div className={`text-muted min-[800px]:mt-0.5`}>
          {snap?.host ?? "customer-vps"}{" "}
          {state && <span className={TEXT[state.tone]}>{snap!.reachable ? "●" : "▲"}</span>}
        </div>
        <div className={`hidden min-[800px]:block text-xs text-faint mt-0.5`}>
          debian 13 · {cpus} vCPU<br />{ram} · {disk}
        </div>
      </div>

      <nav className={`flex gap-x-1 min-[800px]:flex-col min-[800px]:mt-[18px]`}>
        {TABS.map(([key, href]) => (
          <a key={key} href={href} className={item(tab === key)}>{key}</a>
        ))}
        <a href="/docs/" className={`${item(false)} min-[800px]:mt-3 min-[800px]:pt-3 min-[800px]:border-t min-[800px]:border-t-faint/50`}>docs ↗</a>
        {SUPPORT && (
          <a href={`mailto:${SUPPORT}?subject=${encodeURIComponent(`Support: ${snap?.host ?? "customer-vps"}`)}`} className={item(false)}>
            contact support
          </a>
        )}
      </nav>

      <div className={`flex items-center gap-x-3 text-xs text-muted ml-auto min-[800px]:ml-0 min-[800px]:mt-auto min-[800px]:flex-col min-[800px]:items-start min-[800px]:gap-y-1`}>
        {link}
        <span>{clock(now)}</span>
        {SAME_ORIGIN && (
          <button type="button" onClick={logout} className="text-muted hover:text-accent cursor-pointer">logout</button>
        )}
      </div>
    </aside>
  );
}
