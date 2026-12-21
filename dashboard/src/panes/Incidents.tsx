import type { Incident, Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { dur, ticking, when } from "../format";

const MARK = { crit: ["▲", "text-red"], warn: ["●", "text-yellow"], info: ["↻", "text-muted"] };

function Row({ i, now }: { i: Incident; now: number }) {
  const [glyph, tone] = MARK[i.severity];
  const ongoing = i.endedAt === null;
  const length = i.startedAt === null ? (ongoing ? "ongoing" : "") : ongoing ? `ongoing · ${ticking(now - i.startedAt)}` : dur(i.endedAt! - i.startedAt);
  return (
    <li className={`flex gap-2.5 py-1.5 items-baseline [&+li]:border-t [&+li]:border-faint/25 ${ongoing ? "bg-red/8 -mx-2 px-2" : ""}`}>
      <span className="text-faint w-[110px] shrink-0">{i.startedAt ? when(i.startedAt) : "—"}</span>
      <span className={tone}>{glyph}</span>
      <span className="text-bright">{i.summary || i.label}</span>
      {i.summary && i.checks.some((c) => !i.summary.includes(c)) && <span className="text-muted">{i.label}</span>}
      <span className={`ml-auto whitespace-nowrap ${ongoing ? "text-red" : "text-muted"}`}>{length}</span>
    </li>
  );
}

// The open incident, if any, on top of the list. The checker's `incidents`
// may already include it, so drop that copy by id.
export function Incidents({ snap, now }: { snap: Snapshot; now: number }) {
  const open = snap.incident;
  const list = open ? [open, ...snap.incidents.filter((i) => i.id !== open.id)] : snap.incidents;
  const ongoing = list.filter((i) => i.endedAt === null).length;
  return (
    <WidgetFrame title="INCIDENTS" meta={ongoing ? <span className="text-red">{ongoing} ongoing</span> : list.length ? `${list.length} recorded` : undefined} className="md:col-span-3">
      {list.length === 0 ? (
        <p className="text-[13px] text-faint">no incidents yet</p>
      ) : (
        <ul className="text-[13px]">
          {list.map((i, n) => <Row key={i.id || n} i={i} now={now} />)}
        </ul>
      )}
    </WidgetFrame>
  );
}
