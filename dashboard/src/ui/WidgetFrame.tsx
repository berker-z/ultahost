import type { ReactNode } from "react";

// A pane: a flat region on the shared surface. The title sits inside a
// horizontal rule, and separation from neighbours comes from the 1px
// divider grid outside. Ported from copland, minus collapsing.
export function WidgetFrame({
  title,
  meta,
  className = "",
  children,
}: {
  title: string;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`group/pane flex flex-col bg-surface min-h-0 ${className}`}>
      <div className="flex items-center gap-2.5 px-4 pt-3 select-none whitespace-nowrap">
        <span className="text-faint" aria-hidden>
          ──
        </span>
        <span className="text-lg tracking-[0.14em] text-blue group-hover/pane:text-accent transition-colors">
          {title}
        </span>
        {meta && <span className="text-xs text-muted truncate min-w-0">{meta}</span>}
        <span
          className="flex-1 min-w-4 border-t border-faint/50 group-hover/pane:border-accent/40 transition-colors"
          aria-hidden
        />
      </div>
      <div className="flex-1 p-4 text-ink">{children}</div>
    </section>
  );
}
