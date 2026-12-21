import type { Snapshot } from "../types";
import { WidgetFrame } from "../ui/WidgetFrame";
import { when } from "../format";
import { Recipients } from "./Recipients";

const Rule = ({ ok, k, note }: { ok?: boolean; k: string; note?: string }) => (
  <div className="text-[13px] py-1">
    <span className={ok ? "text-green" : "text-red"}>{ok ? "✓" : "▲"}</span>{" "}
    <span className="text-bright">{k}</span> {note && <span className="text-muted">{note}</span>}
  </div>
);

// The rules come from the checker (incidents.js alertRules), built from the thresholds it uses.
export function Alerts({ snap, mock }: { snap: Snapshot; mock: boolean }) {
  const a = snap.lastAlert;
  return (
    <WidgetFrame title="ALERTS">
      <div className="text-label">we email you when</div>
      {snap.rules.length ? (
        snap.rules.map((r) => <Rule key={r.id} ok={r.ok} k={r.when} note={r.note} />)
      ) : (
        <div className="text-[13px] py-1 text-faint">rules: not sent by the checker</div>
      )}

      <div className="text-label mt-4">send to</div>
      <Recipients fromSnap={snap.recipients} mock={mock} />

      <div className="text-label mt-4">last sent</div>
      <div className="text-[13px] py-1">
        {a ? (
          <>
            <span className={a.recovered ? "text-green" : "text-red"}>{a.recovered ? "✓" : "▲"}</span>{" "}
            {a.label}{a.at && ` · ${when(a.at)}`}
          </>
        ) : (
          <span className="text-faint">nothing sent yet</span>
        )}
      </div>
    </WidgetFrame>
  );
}
