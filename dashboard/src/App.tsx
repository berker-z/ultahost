import { useCallback, useEffect, useMemo, useState } from "react";
import { adapt, type Event } from "./types";
import { MOCKS, mockSnapshot } from "./mock";
import { CHECKER_LABEL } from "./api";
import { mergeEvents, useNow, useSnapshot, type LogEvent } from "./useSnapshot";
import { WidgetFrame } from "./ui/WidgetFrame";
import { Statusline, type Tab } from "./panes/Statusline";
import { Banner } from "./panes/Banner";
import { Status } from "./panes/Status";
import { Alerts } from "./panes/Alerts";
import { Checks } from "./panes/Checks";
import { Trends } from "./panes/Trends";
import { Incidents } from "./panes/Incidents";
import { Logs } from "./panes/Logs";
import { Lab } from "./panes/Lab";

// ?mock=ok|disk|down shows a fixture instead of the live checker.
const param = new URLSearchParams(location.search).get("mock");
const mock = MOCKS.find(([key]) => key === param)?.[0] ?? null;

// #logs or #lab picks the tab, so a reload stays on it.
const readTab = (): Tab => (location.hash === "#logs" ? "logs" : location.hash === "#lab" ? "lab" : "overview");
function useTab() {
  const [tab, setTab] = useState<Tab>(readTab);
  useEffect(() => {
    const on = () => setTab(readTab());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return tab;
}

export function App() {
  const now = useNow();
  const tab = useTab();
  const live = useSnapshot(mock === null);
  const fixture = useMemo(() => (mock ? adapt(mockSnapshot(mock)) : null), []);
  const snap = fixture ?? live.snap;

  // In mock mode the log is the fixture's events plus what the reboot demo adds.
  const [mockLog, setMockLog] = useState<LogEvent[]>(() => fixture?.events ?? []);
  const onMockEvent = useCallback((e: Event) => setMockLog((l) => mergeEvents(l, [e], Date.now())), []);
  const log = mock ? mockLog : live.log;
  const note = mock || live.history !== "missing" ? null
    : "/api/events: not found on the checker";

  return (
    <>
      <Statusline snap={snap} conn={live.conn} mock={mock} now={now} tab={tab} />
      {snap && <Banner snap={snap} now={now} />}
      {!snap ? (
        <WidgetFrame title="STATUS">
          <p className="text-[13px] text-muted">
            waiting for the checker at <span className="text-bright">{CHECKER_LABEL}</span>
          </p>
        </WidgetFrame>
      ) : tab === "lab" ? (
        <main className="grid gap-px bg-divider grid-cols-1">
          <Lab snap={snap} now={now} />
        </main>
      ) : tab === "logs" ? (
        <main className="grid gap-px bg-divider grid-cols-1">
          <Logs events={log} following={!mock && live.conn === "live"} note={note} now={now} />
        </main>
      ) : (
        <main className="grid gap-px bg-divider grid-cols-1 md:grid-cols-3">
          <Status snap={snap} now={now} reboot={{ mock: mock !== null, log, onMockEvent }} />
          <Alerts snap={snap} mock={mock !== null} />
          <Checks snap={snap} />
          <Trends snap={snap} now={now} />
          <Incidents snap={snap} now={now} />
        </main>
      )}
    </>
  );
}
