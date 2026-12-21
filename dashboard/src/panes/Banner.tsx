import type { Snapshot } from "../types";
import { banner } from "../derive";

// Only rendered when something is wrong.
export function Banner({ snap, now }: { snap: Snapshot; now: number }) {
  const b = banner(snap, now);
  if (!b) return null;
  const crit = b.tone === "crit";
  return (
    <div className={`flex gap-2.5 items-baseline px-4 py-2.5 text-[13px] border-l-[3px] ${
      crit ? "bg-red/16 border-red" : "bg-yellow/12 border-yellow"}`}>
      <span className={crit ? "text-red" : "text-yellow"}>{crit ? "▲" : "●"}</span>
      <span className="text-bright">{b.title}</span>
      <span className="text-muted">{b.detail.filter(Boolean).join(" · ")}</span>
    </div>
  );
}
