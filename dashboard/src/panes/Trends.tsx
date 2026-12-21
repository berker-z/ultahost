import type { Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { useState } from "react";
import { diskTrend, spark } from "../derive";
import { RangeSwitch, sparkPoints, useHistory, type Range } from "../history";

function Spark({ label, now, cells }: { label: string; now: string; cells: { ch: string; tone: string | null }[] }) {
  return (
    <div className="mt-3.5 first:mt-0">
      <div className="flex justify-between text-xs">
        <span className="text-label">{label}</span>
        <span className="text-bright">{now}</span>
      </div>
      <div className="text-xl leading-none tracking-[-1px] text-cyan mt-1.5 mb-0.5 overflow-hidden whitespace-nowrap">
        {cells.map((c, i) => (c.tone ? <span key={i} className={c.tone === "red" ? "text-red" : "text-faint"}>{c.ch}</span> : c.ch))}
      </div>
    </div>
  );
}

export function Trends({ snap, now }: { snap: Snapshot; now: number }) {
  const up = snap.reachable;
  const show = (v: number | null, unit: string) => (up && v !== null ? `${Math.round(v)}${unit}` : "—");
  const { fullIn } = diskTrend(snap.history, now);
  const [range, setRange] = useState<Range>("1h");
  const points = useHistory(range);
  // Until the first /api/history answer, the hour in the snapshot.
  const cells = (key: "httpMs" | "cpu" | "disk", max: number) =>
    points ? sparkPoints(points, key, max) : spark(snap.history, now, key, max);
  return (
    <WidgetFrame title="TRENDS" meta={<RangeSwitch value={range} onChange={setRange} />}>
      <Spark label="response ms" now={show(snap.http.ms, " ms")} cells={cells("httpMs", 1000)} />
      <Spark label="cpu %" now={show(snap.cpu.pct, "%")} cells={cells("cpu", 100)} />
      <Spark label="disk %" now={show(snap.disk.pct, "%")} cells={cells("disk", 100)} />
      {up && fullIn && <p className="text-xs text-faint mt-3">disk {fullIn}</p>}
    </WidgetFrame>
  );
}
