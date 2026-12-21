import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { recipients as readRecipients } from "../types";
import { api } from "../api";

const MAX = 10;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const MOCK_START = ["ops@customer.example"];

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// The ALERTS pane's recipient list. `server` is what the checker has (from
// the snapshot or one GET); `draft` is the list being edited. In mock mode
// the list lives here only.
export function Recipients({ fromSnap, mock }: { fromSnap: string[] | null; mock: boolean }) {
  const [server, setServer] = useState<string[] | null>(mock ? MOCK_START : null);
  const [draft, setDraft] = useState<string[]>(mock ? MOCK_START : []);
  const [input, setInput] = useState("");
  const [rejected, setRejected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const dirty = server !== null && !same(server, draft);

  // One GET on load; the snapshot keeps it current afterwards.
  useEffect(() => {
    if (mock) return;
    let stop = false;
    api("/api/recipients")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b) => {
        const list = readRecipients(b?.recipients);
        if (!stop && list) setServer((s) => s ?? list);
      })
      .catch(() => {});
    return () => void (stop = true);
  }, [mock]);

  useEffect(() => {
    if (!mock && fromSnap) setServer((s) => (s && same(s, fromSnap) ? s : fromSnap));
  }, [mock, fromSnap?.join(",")]);

  // Follow the server while nothing is being edited.
  const lastServer = useRef<string[] | null>(null);
  useEffect(() => {
    if (!server) return;
    if (!lastServer.current || same(lastServer.current, draft)) setDraft(server);
    lastServer.current = server;
  }, [server]);

  function add(text: string) {
    const parts = text.split(/[\s,;]+/).map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return;
    setDraft((d) => {
      const next = [...d];
      for (const p of parts) if (!next.includes(p)) next.push(p);
      if (next.length > MAX) setError(`${MAX} max`);
      return next.slice(0, MAX);
    });
    setInput("");
    setSaved(false);
  }

  function remove(a: string) {
    setDraft((d) => d.filter((x) => x !== a));
    setRejected((r) => r.filter((x) => x !== a));
    setError(null);
    setSaved(false);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(input);
    } else if (e.key === "Backspace" && !input && draft.length) {
      remove(draft[draft.length - 1]);
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (/[\s,;]/.test(text.trim())) {
      e.preventDefault();
      add(input + text);
    }
  }

  async function save() {
    setError(null);
    setRejected([]);
    if (mock) {
      setServer(draft);
      return flash();
    }
    setBusy(true);
    try {
      const r = await api("/api/recipients", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipients: draft }),
      });
      const b = await r.json().catch(() => ({}));
      if (r.ok) {
        const list = readRecipients(b?.recipients) ?? draft;
        lastServer.current = list;
        setServer(list);
        setDraft(list);
        flash();
      } else {
        setRejected(readRecipients(b?.invalid) ?? []);
        setError(typeof b?.error === "string" ? b.error : `checker answered ${r.status}`);
      }
    } catch {
      setError("checker unreachable");
    } finally {
      setBusy(false);
    }
  }

  function flash() {
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 3000);
  }

  const bad = (a: string) => !EMAIL.test(a) || rejected.includes(a);
  const anyBad = draft.some((a) => !EMAIL.test(a));

  return (
    <div className="text-[13px]">
      {server === null && !mock ? (
        <div className="py-1 text-faint">—</div>
      ) : (
        <ul>
          {draft.map((a) => (
            <li key={a} className="group/r flex items-baseline gap-2 py-0.5">
              <span className={bad(a) ? "text-red underline decoration-dotted decoration-red/60" : "text-ink"}>{a}</span>
              {server?.includes(a) || bad(a) ? null : <span className="text-xs text-faint">new</span>}
              <button type="button" onClick={() => remove(a)} aria-label={`remove ${a}`}
                className="ml-auto px-1 text-muted hover:text-accent cursor-pointer">×</button>
            </li>
          ))}
        </ul>
      )}
      {(server !== null || mock) && (
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
          onBlur={() => input.trim() && add(input)}
          disabled={draft.length >= MAX}
          placeholder={draft.length >= MAX ? `${MAX} max` : "add email"}
          className="mt-1.5 w-full bg-transparent border border-faint/60 px-2 py-1 text-[13px] text-ink placeholder:text-faint outline-none focus:border-accent/60 disabled:opacity-60"
        />
      )}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-1.5 text-xs min-h-[1.25rem]">
        {dirty && (
          <button type="button" onClick={save} disabled={busy || anyBad}
            className="cursor-pointer text-muted hover:enabled:text-accent disabled:cursor-default disabled:text-faint">
            [ {busy ? "saving…" : "save"} ]
          </button>
        )}
        {saved && !dirty && <span className="text-green">✓ saved</span>}
        {error && <span className="text-red">▲ {error}</span>}
        {rejected.length > 0 && <span className="text-red">invalid: {rejected.join(", ")}</span>}
        {!error && anyBad && <span className="text-red">▲ invalid: {draft.filter((a) => !EMAIL.test(a)).join(", ")}</span>}
      </div>
    </div>
  );
}
