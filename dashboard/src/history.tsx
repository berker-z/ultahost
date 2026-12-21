// Minute rollups from GET /api/history, merged by the checker into at most
// ~300 buckets per range. A bucket with total 0 had no data and draws grey.
import { useEffect, useState } from "react";
import { api } from "./api";
import type { CheckState } from "./types";

export type Range = "1h" | "24h" | "7d" | "30d";
export const RANGES: Range[] = ["1h", "24h", "7d", "30d"];
export const RANGE_MS: Record<Range, number> = { "1h": 3_600_000, "24h": 86_400_000, "7d": 604_800_000, "30d": 2_592_000_000 };

export interface Point {
  t: number;
  up: number;
  total: number;
  disk: number | null;
  mem: number | null;
  cpu: number | null;
  httpMs: number | null;
  worst: CheckState;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const STATES: CheckState[] = ["ok", "warn", "crit", "unknown"];

function point(x: unknown): Point | null {
  const p = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const t = typeof p.t === "string" ? Date.parse(p.t) : num(p.t);
  if (t === null || Number.isNaN(t)) return null;
  return {
    t,
    up: num(p.up) ?? 0,
    total: num(p.total) ?? 0,
    disk: num(p.disk),
    mem: num(p.mem),
    cpu: num(p.cpu),
    httpMs: num(p.httpMs),
    worst: STATES.find((s) => s === p.worst) ?? "unknown",
  };
}

// Fetches one range, again every 30s. null until the first answer.
export function useHistory(range: Range) {
  const [points, setPoints] = useState<Point[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      api(`/api/history?range=${range}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((a: unknown) => {
          if (live) setPoints((Array.isArray(a) ? a : []).map(point).filter((p): p is Point => p !== null));
        })
        .catch(() => {});
    setPoints(null);
    load();
    const id = setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [range]);
  return points;
}

// Uptime strip block for one bucket.
export type Block = "up" | "warn" | "down" | "none";
export function block(p: Point): Block {
  if (p.total === 0) return "none";
  if (p.up < p.total) return "down";
  return p.worst === "warn" || p.worst === "crit" ? "warn" : "up";
}

const BLOCKS = "▁▂▃▄▅▆▇█";

// Sparkline cells over the points, n of them. Grey floor where there is no
// data, a red dot where the server never answered.
export function sparkPoints(points: Point[], key: "httpMs" | "cpu" | "disk", max: number, n = 30) {
  const per = Math.max(1, Math.ceil(points.length / n));
  const out: { ch: string; tone: "red" | "faint" | null }[] = [];
  for (let i = 0; i < points.length; i += per) {
    const g = points.slice(i, i + per).filter((p) => p.total > 0);
    const vals = g.map((p) => [p[key], p.total] as const).filter((v): v is readonly [number, number] => v[0] !== null);
    if (g.length && !vals.length) out.push({ ch: "·", tone: "red" });
    else if (!vals.length) out.push({ ch: BLOCKS[0], tone: "faint" });
    else {
      const w = vals.reduce((a, [, c]) => a + c, 0);
      const avg = vals.reduce((a, [v, c]) => a + v * c, 0) / w;
      out.push({ ch: BLOCKS[Math.max(0, Math.min(7, Math.floor((avg / max) * 8)))], tone: null });
    }
  }
  return out;
}

// "1h | 24h | 7d | 30d" as text buttons.
export function RangeSwitch({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <span className="text-xs">
      {RANGES.map((r, i) => (
        <span key={r}>
          {i > 0 && <span className="text-faint px-0.5">|</span>}
          <button type="button" onClick={() => onChange(r)}
            className={`px-1 cursor-pointer ${r === value ? "text-bright bg-raised" : "text-muted hover:text-accent"}`}>
            {r}
          </button>
        </span>
      ))}
    </span>
  );
}
