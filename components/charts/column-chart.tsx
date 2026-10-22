"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Columns over time, stacked when there are several series. Follows the
 * data-viz marks: columns at most 24px wide with a 4px rounded top, a 2px
 * surface gap between stacked parts, hairline grid, a legend for two or more
 * series, a hover/focus readout per column, and a table view so no value is
 * only reachable by hovering. Up to three series get their own colour; the
 * rest are folded into "Other".
 */

export type ColumnSeries = { name: string; values: number[] };

// Full class names so Tailwind keeps the colours (it drops unused theme variables).
type Tone = { fill: string; bg: string };
const COLORS: Tone[] = [
  { fill: "fill-series-1", bg: "bg-series-1" },
  { fill: "fill-series-2", bg: "bg-series-2" },
  { fill: "fill-series-3", bg: "bg-series-3" },
];
const OTHER: Tone = { fill: "fill-series-other", bg: "bg-series-other" };
const HEIGHT = 220;
const MARGIN = { top: 12, right: 8, bottom: 26, left: 44 };

function fold(series: ColumnSeries[]): (ColumnSeries & { color: Tone })[] {
  const ranked = [...series].sort((a, b) => sum(b.values) - sum(a.values));
  const kept = ranked.slice(0, ranked.length > 3 ? 2 : 3);
  const rest = ranked.slice(kept.length);
  // Colour follows the category, not its rank: assign in the original order.
  const colored = series
    .filter((s) => kept.includes(s))
    .map((s, i) => ({ ...s, color: COLORS[i] }));
  if (rest.length === 0) return colored;
  const other = rest[0].values.map((_, i) => rest.reduce((total, s) => total + s.values[i], 0));
  return [...colored, { name: "Other", values: other, color: OTHER }];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function niceMax(value: number): { max: number; step: number } {
  if (value <= 0) return { max: 4, step: 1 };
  const rough = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough)!;
  return { max: Math.ceil(value / step) * step, step };
}

const compact = (value: number) =>
  value >= 1000 ? `${formatNumber(Math.round(value / 100) / 10)}K` : formatNumber(Math.round(value * 10) / 10);

/** Column with only its top corners rounded (square at the baseline). */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const radius = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + w - radius} Q${x + w},${y} ${x + w},${y + radius} V${y + h} Z`;
}

export function ColumnChart({
  labels,
  series,
  unit,
  description,
}: {
  labels: string[];
  series: ColumnSeries[];
  /** Shown after values, e.g. "sheets" or "m". */
  unit: string;
  /** What the chart shows, for screen readers. */
  description: string;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const shown = useMemo(() => fold(series), [series]);
  const totals = labels.map((_, i) => shown.reduce((total, s) => total + s.values[i], 0));
  const { max, step } = niceMax(Math.max(...totals, 0));
  const innerW = width - MARGIN.left - MARGIN.right;
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = innerW / Math.max(labels.length, 1);
  const barW = Math.min(24, band * 0.6);
  const y = (value: number) => MARGIN.top + innerH - (value / max) * innerH;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(labels.length / Math.max(1, Math.floor(innerW / 48)));
  const format = (value: number) => `${formatNumber(Math.round(value * 10) / 10)} ${unit}`;

  if (totals.every((t) => t === 0)) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Nothing was used in this period.</p>;
  }

  return (
    <div className="space-y-3">
      {shown.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {shown.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", s.color.bg)} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      )}

      <div ref={wrapper} className="relative" onMouseLeave={() => setActive(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={description} className="block overflow-visible">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth={1} />
              <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {compact(tick)}
              </text>
            </g>
          ))}

          {labels.map((label, i) => {
            const cx = MARGIN.left + band * i + band / 2;
            let cumulative = 0;
            const parts = shown
              .map((s) => ({ color: s.color, value: s.values[i] }))
              .filter((p) => p.value > 0)
              .map((p, k, all) => {
                const bottom = y(cumulative);
                cumulative += p.value;
                const top = y(cumulative);
                const gap = k > 0 ? 2 : 0;
                return { ...p, top, height: Math.max(0, bottom - top - gap), isTop: k === all.length - 1 };
              });
            return (
              <g key={label + i} opacity={active === null || active === i ? 1 : 0.45} className="transition-opacity">
                {parts.map((p) =>
                  p.isTop ? (
                    <path key={p.color.fill} d={topRounded(cx - barW / 2, p.top, barW, p.height, 4)} className={p.color.fill} />
                  ) : (
                    <rect key={p.color.fill} x={cx - barW / 2} y={p.top} width={barW} height={p.height} className={p.color.fill} />
                  ),
                )}
                {i % labelEvery === 0 && (
                  <text x={cx} y={HEIGHT - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                    {label}
                  </text>
                )}
                {/* The whole column band is the hover / focus target. */}
                <rect
                  x={MARGIN.left + band * i}
                  y={MARGIN.top}
                  width={band}
                  height={innerH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${label}: ${shown.map((s) => `${s.name} ${format(s.values[i])}`).join(", ")}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="cursor-default outline-none"
                />
              </g>
            );
          })}
        </svg>

        {active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
            style={{
              left: Math.min(Math.max(MARGIN.left + band * active + band / 2 - 72, 0), width - 160),
            }}
          >
            <p className="mb-1 text-muted-foreground">{labels[active]}</p>
            {shown.map((s) => (
              <p key={s.name} className="flex items-center gap-2">
                <span className={cn("h-0.5 w-3 rounded-full", s.color.bg)} aria-hidden />
                <span className="font-semibold tabular-nums">{format(s.values[active])}</span>
                {shown.length > 1 && <span className="text-muted-foreground">{s.name}</span>}
              </p>
            ))}
            {shown.length > 1 && <p className="mt-1 border-t pt-1 text-muted-foreground">Total {format(totals[active])}</p>}
          </div>
        )}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show as a table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1.5 pr-3 font-medium">Period</th>
                {shown.map((s) => (
                  <th key={s.name} className="py-1.5 pr-3 text-right font-medium">
                    {s.name}
                  </th>
                ))}
                {shown.length > 1 && <th className="py-1.5 text-right font-medium">Total</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {labels.map((label, i) => (
                <tr key={label + i} className="border-b last:border-0">
                  <td className="py-1.5 pr-3">{label}</td>
                  {shown.map((s) => (
                    <td key={s.name} className="py-1.5 pr-3 text-right">
                      {format(s.values[i])}
                    </td>
                  ))}
                  {shown.length > 1 && <td className="py-1.5 text-right">{format(totals[i])}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
