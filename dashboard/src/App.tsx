import { useEffect, useState } from "react";
import { CHECKER_LABEL } from "./api";
import { useNow, useSnapshot } from "./useSnapshot";
import { WidgetFrame } from "./ui/WidgetFrame";
import { Nav, type Tab } from "./panes/Nav";
import { Banner } from "./panes/Banner";
import { Status } from "./panes/Status";
import { Alerts } from "./panes/Alerts";
import { Checks } from "./panes/Checks";
import { Trends } from "./panes/Trends";
import { Incidents } from "./panes/Incidents";
import { Logs } from "./panes/Logs";
import { Lab } from "./panes/Lab";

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
  const live = useSnapshot(true);
  const snap = live.snap;
  const log = live.log;
  const note = live.history !== "missing" ? null
    : "/api/events: not found on the checker";

  return (
    <div className="min-h-screen min-[800px]:flex">
      <Nav snap={snap} conn={live.conn} now={now} tab={tab} />
      <div className="flex-1 min-w-0">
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
          <Logs events={log} following={live.conn === "live"} note={note} now={now} />
        </main>
      ) : (
        <main className="grid gap-px bg-divider grid-cols-1 md:grid-cols-3">
          <Status snap={snap} now={now} reboot={{ log }} />
          <Alerts snap={snap} />
          <Checks snap={snap} />
          <Trends snap={snap} now={now} />
          <Incidents snap={snap} now={now} />
        </main>
      )}
      </div>
    </div>
  );
}
