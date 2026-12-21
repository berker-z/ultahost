import type { ComponentProps } from "react";
import type { Snapshot } from "../types";
import { Reboot } from "./Reboot";
import { WidgetFrame } from "../ui/WidgetFrame";
import { overall, strip, STRIP_BLOCKS, TEXT, uptimeWindow } from "../derive";
import { clock, pct } from "../format";

const BLOCK = { up: "bg-green/75", warn: "bg-yellow", down: "bg-red", none: "bg-faint/30" };
const TITLE = { up: "up", warn: "warning", down: "down", none: "no data" };

type RebootProps = Omit<ComponentProps<typeof Reboot>, "snap" | "now">;

export function Status({ snap, now, reboot }: { snap: Snapshot; now: number; reboot: RebootProps }) {
  const state = overall(snap, now);
  const window = uptimeWindow(snap, now);
  return (
    <WidgetFrame title="STATUS" className="md:col-span-2">
      <div className="flex items-baseline gap-3.5 flex-wrap">
        <span className={`text-[2.4rem] font-semibold tracking-[0.08em] ${TEXT[state.tone]}`}>{state.text}</span>
        <span className="text-muted text-[13px]">{state.since}</span>
      </div>
      <Reboot snap={snap} now={now} {...reboot} />

      <div className="grid grid-cols-[repeat(3,auto)] gap-x-7 gap-y-1.5 mt-4 justify-start">
        <span className="text-label">uptime {window}</span>
        <span className="text-label">checks</span>
        <span className="text-label">last check</span>
        <span className="text-xl text-bright">{pct(snap.uptime.pct)}</span>
        <span className="text-xl text-bright">{snap.uptime.samples ?? "—"}</span>
        <span className="text-xl text-bright">{snap.checkedAt ? clock(snap.checkedAt, true) : "—"}</span>
      </div>

      <div className="flex gap-0.5 mt-4.5">
        {strip(snap.history, now).map((b, i) => (
          <i key={i} className={`flex-1 h-[18px] ${BLOCK[b]}`} title={`${STRIP_BLOCKS - i} min ago · ${TITLE[b]}`} />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-faint mt-1">
        <span>1h ago</span><span>30 min</span><span>now</span>
      </div>
    </WidgetFrame>
  );
}
