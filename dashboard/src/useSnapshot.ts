import { useEffect, useState } from "react";
import { api, WS_URL } from "./api";
import { adapt, event, events as readEvents, type Event, type Snapshot } from "./types";

export type Conn = "connecting" | "live" | "reconnecting";

// An event as the LOGS list holds it: `fresh` is when it arrived live, so
// the row can flash once. History and snapshot backfill never flash.
export type LogEvent = Event & { fresh?: number };

const KEEP = 1000;

// Adds incoming events to a newest-first list, dropping ids already there.
export function mergeEvents(list: LogEvent[], incoming: Event[], fresh?: number): LogEvent[] {
  const seen = new Set(list.map((e) => e.id));
  const add = incoming.filter((e) => !seen.has(e.id) && (seen.add(e.id), true));
  if (!add.length) return list;
  return [...add.map((e) => (fresh ? { ...e, fresh } : e)), ...list]
    .sort((a, b) => (b.t ?? 0) - (a.t ?? 0))
    .slice(0, KEEP);
}

// "ok" once /api/events answered, "missing" if the checker has no such route.
export type History = "loading" | "ok" | "missing";

export { CHECKER_URL } from "./api";

// Keeps one websocket open to the checker. It sends a full snapshot on
// connect and after every tick, so each snapshot simply replaces the last;
// {type:"event"} messages arrive the moment something happens and go on
// top of the log. When the socket drops we retry after 1s, 2s, 4s ...
// capped at 30s.
export function useSnapshot(enabled: boolean) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [log, setLog] = useState<LogEvent[]>([]);
  const [history, setHistory] = useState<History>("loading");

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;

    // One plain GET so the page fills even before the socket is up.
    api("/api/status")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((raw) => !stopped && onSnapshot(adapt(raw), true))
      .catch(() => {});

    // The log's backlog, once. Live events after this come over the socket.
    api("/api/events?limit=500")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((raw) => {
        if (stopped) return;
        setLog((l) => mergeEvents(l, readEvents(raw)));
        setHistory("ok");
      })
      .catch(() => !stopped && setHistory("missing"));

    // Snapshots carry the latest 50 events: backfill whatever the socket
    // missed (e.g. while reconnecting). Only the first fill is not "fresh".
    let filled = false;
    const onSnapshot = (s: Snapshot, fromGet = false) => {
      // The GET may land after the socket's first snapshot: never go back.
      setSnap((prev) => (fromGet ? prev ?? s : s));
      if (!s.events.length) return;
      setLog((l) => mergeEvents(l, s.events, filled ? Date.now() : undefined));
      filled = true;
    };

    function connect() {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        attempt = 0;
        setConn("live");
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg && msg.type === "event") {
            const ev = event(msg.event);
            if (ev) setLog((l) => mergeEvents(l, [ev], Date.now()));
          } else {
            onSnapshot(adapt(msg));
          }
        } catch {
          /* not JSON: ignore this message, keep the last snapshot */
        }
      };
      ws.onclose = () => {
        if (stopped) return;
        setConn("reconnecting");
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt++));
      };
    }
    connect();

    return () => {
      stopped = true;
      clearTimeout(retry);
      ws?.close();
    };
  }, [enabled]);

  return { snap, conn, log, history };
}

// Re-renders every `ms`, for the clock and the stale check.
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
