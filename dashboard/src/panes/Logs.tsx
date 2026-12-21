import { useMemo, useState, type ReactNode } from "react";
import { LEVELS, type Level } from "../types";
import type { LogEvent } from "../useSnapshot";
import { WidgetFrame } from "../ui/WidgetFrame";
import { stamp } from "../format";

const MARK: Record<Level, [string, string]> = {
  crit: ["▲", "text-red"],
  warn: ["●", "text-yellow"],
  ok: ["✓", "text-green"],
  info: ["·", "text-muted"],
};

const FLASH_MS = 4000;

// Same look as the statusline's mock-state switch.
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`px-1 cursor-pointer ${on ? "text-bright bg-raised" : "text-muted hover:text-accent"}`}>
      {children}
    </button>
  );
}

function Row({ e, now }: { e: LogEvent; now: number }) {
  const [glyph, tone] = MARK[e.level];
  const flash = e.fresh !== undefined && now - e.fresh < FLASH_MS;
  return (
    <li className={`flex gap-3 items-baseline py-[5px] px-2 -mx-2 [&+li]:border-t [&+li]:border-faint/20 hover:bg-raised/50 ${flash ? "log-flash" : ""}`}>
      <span className="text-faint w-[132px] shrink-0 text-right tabular-nums">{e.t ? stamp(e.t) : "—"}</span>
      <span className={`w-3 shrink-0 text-center ${tone}`}>{glyph}</span>
      <span className="w-[112px] shrink-0 text-[11px] text-faint">{e.kind}</span>
      <span className="w-[88px] shrink-0 text-cyan truncate">{e.source}</span>
      <span className={e.level === "crit" ? "text-bright" : "text-ink"}>{e.message}</span>
    </li>
  );
}

export function Logs({
  events,
  following,
  note,
  now,
}: {
  events: LogEvent[];
  following: boolean;
  note?: string | null;
  now: number;
}) {
  const [level, setLevel] = useState<Level | "all">("all");
  const [source, setSource] = useState<string | null>(null);

  // Sources in the order they first appear, newest first.
  const sources = useMemo(() => [...new Set(events.map((e) => e.source))], [events]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of events) c[e.level] = (c[e.level] ?? 0) + 1;
    return c;
  }, [events]);
  const shown = events.filter((e) => (level === "all" || e.level === level) && (source === null || e.source === source));

  const meta = (
    <>
      {shown.length === events.length ? `${events.length} events` : `${shown.length} of ${events.length} events`}
      {following && <span className="text-green"> · ● following live</span>}
    </>
  );

  return (
    <WidgetFrame title="LOGS" meta={meta}>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-faint mb-3">
        <span>
          level:{" "}
          <Chip on={level === "all"} onClick={() => setLevel("all")}>all</Chip>
          {LEVELS.map((l) => (
            <Chip key={l} on={level === l} onClick={() => setLevel(l)}>
              <span className={level === l ? MARK[l][1] : ""}>{MARK[l][0]}</span> {l}
              {counts[l] ? <span className="text-faint"> {counts[l]}</span> : null}
            </Chip>
          ))}
        </span>
        {sources.length > 0 && (
          <span>
            source:{" "}
            <Chip on={source === null} onClick={() => setSource(null)}>all</Chip>
            {sources.map((s) => (
              <Chip key={s} on={source === s} onClick={() => setSource(source === s ? null : s)}>{s}</Chip>
            ))}
          </span>
        )}
      </div>

      {note && <p className="text-xs text-yellow mb-3">▲ {note}</p>}

      {events.length === 0 ? (
        <p className="text-[13px] text-faint">no events yet</p>
      ) : shown.length === 0 ? (
        <p className="text-[13px] text-faint">no events match these filters</p>
      ) : (
        <ul className="text-[13px]">
          {shown.map((e) => <Row key={e.id} e={e} now={now} />)}
        </ul>
      )}
    </WidgetFrame>
  );
}
