import type { Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { checkPct, checksSummary, GLYPH, TEXT, type Tone } from "../derive";

// 20 cells of 5%: ████████░░░░░░░░░░░░ 41%
function Bar({ pct, tone }: { pct: number | null; tone: Tone }) {
  if (pct === null) return null;
  const n = Math.max(0, Math.min(20, Math.round(pct / 5)));
  return (
    <>
      <span className={TEXT[tone]}>{"█".repeat(n)}</span>
      <span className="text-faint">{"░".repeat(20 - n)}</span>{" "}
      <span className="text-muted">{Math.round(pct)}%</span>
    </>
  );
}

export function Checks({ snap }: { snap: Snapshot }) {
  return (
    <WidgetFrame title="CHECKS" meta={checksSummary(snap.checks)} className="md:col-span-2">
      {snap.checks.length === 0 && <p className="text-[13px] text-faint">no checks reported yet</p>}
      <table className="w-full text-[13px]">
        <tbody>
          {snap.checks.map((c, i) => {
            const [glyph, tone] = GLYPH[c.state];
            const unknown = c.state === "unknown";
            const pct = checkPct(c, snap);
            return (
              <tr key={c.id} className={i ? "border-t border-faint/25" : ""}>
                <td className={`py-[7px] w-[22px] ${TEXT[tone]}`}>{glyph}</td>
                <td className="w-[120px] text-bright">{c.label}</td>
                <td className="tracking-[-0.5px] whitespace-nowrap">
                  <Bar pct={pct} tone={unknown ? "faint" : tone} />
                </td>
                <td className={`w-[90px] text-right whitespace-nowrap ${unknown ? "text-faint" : c.state === "ok" ? "" : TEXT[tone]}`}>
                  {unknown ? "—" : c.value}
                </td>
                <td className="pl-[18px] text-xs text-faint whitespace-nowrap">
                  {unknown && c.lastSeen !== null ? `last seen ${Math.round(c.lastSeen)}%` : c.threshold}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </WidgetFrame>
  );
}
