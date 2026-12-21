import { useState, type ComponentProps } from "react";
import type { Snapshot } from "../types";
import { Reboot } from "./Reboot";
import { WidgetFrame } from "../ui/WidgetFrame";
import { overall, strip, STRIP_BLOCKS, TEXT } from "../derive";
import { clock, pct, when } from "../format";
import { block, RANGE_MS, RangeSwitch, useHistory, type Block, type Range } from "../history";

const SPAN = { h24: RANGE_MS["24h"], d7: RANGE_MS["7d"], d30: RANGE_MS["30d"] };
// "18:26" today, "dec 19 18:26" before.
const sinceLabel = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? clock(t) : when(t));

const BLOCK = { up: "bg-green/75", warn: "bg-yellow", down: "bg-red", none: "bg-faint/30" };
const TITLE = { up: "up", warn: "warning", down: "down", none: "no data" };

type RebootProps = Omit<ComponentProps<typeof Reboot>, "snap" | "now">;

export function Status({ snap, now, reboot }: { snap: Snapshot; now: number; reboot: RebootProps }) {
  const state = overall(snap, now);
  const [range, setRange] = useState<Range>("1h");
  const points = useHistory(range);
  // Until the first /api/history answer, the hour in the snapshot.
  const blocks = points
    ? points.map((p) => ({ b: block(p), at: when(p.t) }))
    : strip(snap.history, now).map((b, i) => ({ b: b as Block, at: `${STRIP_BLOCKS - i} min ago` }));
  return (
    <WidgetFrame title="STATUS" className="md:col-span-2">
      <div className="flex items-baseline gap-3.5 flex-wrap">
        <span className={`text-[2.4rem] font-semibold tracking-[0.08em] ${TEXT[state.tone]}`}>{state.text}</span>
        <span className="text-muted text-[13px]">{state.since}</span>
      </div>
      <Reboot snap={snap} now={now} {...reboot} />

      <div className="grid grid-cols-[repeat(4,auto)] gap-x-7 gap-y-1.5 mt-4 justify-start">
        <span className="text-label">uptime 24h</span>
        <span className="text-label">uptime 7d</span>
        <span className="text-label">uptime 30d</span>
        <span className="text-label">last check</span>
        {(["h24", "d7", "d30"] as const).map((k) => {
          const v = snap.uptime[k];
          const since = snap.uptime.coverageSince;
          const short = v !== null && since !== null && since > now - SPAN[k];
          return (
            <span key={k} className="text-xl text-bright whitespace-nowrap">
              {pct(v)}
              {short && <span className="text-xs text-faint ml-1.5">since {sinceLabel(since)}</span>}
            </span>
          );
        })}
        <span className="text-xl text-bright">{snap.checkedAt ? clock(snap.checkedAt, true) : "—"}</span>
      </div>

      <div className="flex items-baseline justify-between mt-4.5 mb-1.5">
        <span className="text-label text-xs">uptime</span>
        <RangeSwitch value={range} onChange={setRange} />
      </div>
      <div className={`flex ${blocks.length > 100 ? "gap-px" : "gap-0.5"}`}>
        {blocks.map((b, i) => (
          <i key={i} className={`flex-1 h-[18px] ${BLOCK[b.b]}`} title={`${b.at} · ${TITLE[b.b]}`} />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-faint mt-1">
        <span>{range} ago</span><span>now</span>
      </div>
    </WidgetFrame>
  );
}
