import type { Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { diskTrend, spark } from "../derive";

function Spark({ label, now, cells }: { label: string; now: string; cells: ReturnType<typeof spark> }) {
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
  return (
    <WidgetFrame title="LAST HOUR">
      <Spark label="response ms" now={show(snap.http.ms, " ms")} cells={spark(snap.history, now, "httpMs", 1000)} />
      <Spark label="cpu %" now={show(snap.cpu.pct, "%")} cells={spark(snap.history, now, "cpu", 100)} />
      <Spark label="disk %" now={show(snap.disk.pct, "%")} cells={spark(snap.history, now, "disk", 100)} />
      {up && fullIn && <p className="text-xs text-faint mt-3">disk {fullIn}</p>}
    </WidgetFrame>
  );
}
