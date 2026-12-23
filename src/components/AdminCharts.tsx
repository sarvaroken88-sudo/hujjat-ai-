import { useMemo, useState } from 'react';

export interface DualPoint {
  label: string;
  primary: number;
  secondary: number;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function DualCurveAreaChart({
  data,
  primaryLabel,
  secondaryLabel,
}: {
  data: DualPoint[];
  primaryLabel: string;
  secondaryLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 680;
  const height = 270;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const { maxY, ticks, pPoints, sPoints, pLine, sLine, pArea, sArea } = useMemo(() => {
    const rawMax = Math.max(
      4,
      ...data.map((d) => Math.max(d.primary, d.secondary))
    );
    const step = Math.max(1, Math.ceil(rawMax / 4));
    const computedMax = step * 4;
    const yTicks = [0, step, step * 2, step * 3, computedMax];

    const denom = Math.max(1, data.length - 1);
    const toX = (i: number) => padLeft + (i / denom) * innerW;
    const toY = (v: number) => padTop + innerH - (v / computedMax) * innerH;

    const pp = data.map((d, i) => ({ x: toX(i), y: toY(d.primary) }));
    const sp = data.map((d, i) => ({ x: toX(i), y: toY(d.secondary) }));

    const pl = buildSmoothPath(pp);
    const sl = buildSmoothPath(sp);
    const baseY = (padTop + innerH).toFixed(1);
    const firstX = pp[0]?.x.toFixed(1) ?? String(padLeft);
    const lastX = pp[pp.length - 1]?.x.toFixed(1) ?? String(padLeft + innerW);

    return {
      maxY: computedMax,
      ticks: yTicks,
      pPoints: pp,
      sPoints: sp,
      pLine: pl,
      sLine: sl,
      pArea: pp.length ? `${pl} L ${lastX} ${baseY} L ${firstX} ${baseY} Z` : '',
      sArea: sp.length ? `${sl} L ${lastX} ${baseY} L ${firstX} ${baseY} Z` : '',
    };
  }, [data, innerW, innerH]);

  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-slate-300">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-6 rounded-sm border-2 border-amber-400 bg-transparent" />
          {secondaryLabel}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-6 rounded-sm border-2 border-sky-500 bg-transparent" />
          {primaryLabel}
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[250px] w-full overflow-visible"
          role="img"
          aria-label={`${primaryLabel} va ${secondaryLabel} grafigi`}
        >
          <defs>
            <linearGradient id="hujjatBlueArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="hujjatCoralArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="hujjatCoralStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="50%" stopColor="#FB923C" />
              <stop offset="100%" stopColor="#F43F5E" />
            </linearGradient>
          </defs>

          {ticks.map((t) => {
            const y = padTop + innerH - (t / maxY) * innerH;
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#262C36"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px] tabular-nums"
                >
                  {t}
                </text>
              </g>
            );
          })}

          {pArea && <path d={pArea} fill="url(#hujjatBlueArea)" />}
          {sArea && <path d={sArea} fill="url(#hujjatCoralArea)" />}
          {pLine && (
            <path
              d={pLine}
              fill="none"
              stroke="#0EA5E9"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}
          {sLine && (
            <path
              d={sLine}
              fill="none"
              stroke="url(#hujjatCoralStroke)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}

          {data.map((d, i) => {
            const x = pPoints[i]?.x ?? padLeft;
            const colW = data.length > 1 ? innerW / (data.length - 1) : innerW;
            const isHovered = hoveredIdx === i;
            return (
              <g key={d.label}>
                {isHovered && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + innerH}
                    stroke="#475569"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />
                )}
                {pPoints[i] && (
                  <circle
                    cx={pPoints[i].x}
                    cy={pPoints[i].y}
                    r={isHovered ? 4.5 : 0}
                    fill="#0EA5E9"
                    stroke="#0D1117"
                    strokeWidth="2"
                  />
                )}
                {sPoints[i] && (
                  <circle
                    cx={sPoints[i].x}
                    cy={sPoints[i].y}
                    r={isHovered ? 4.5 : 0}
                    fill="#FB923C"
                    stroke="#0D1117"
                    strokeWidth="2"
                  />
                )}
                <text
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  className={
                    isHovered
                      ? 'fill-slate-100 text-[11px] font-medium'
                      : 'fill-slate-500 text-[11px]'
                  }
                >
                  {d.label}
                </text>
                <rect
                  x={x - colW / 2}
                  y={padTop}
                  width={colW}
                  height={innerH + 22}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}
        </svg>

        {active && hoveredIdx !== null && (
          <div className="pointer-events-none absolute top-1 right-2 rounded-lg border border-[#303846] bg-[#0D1117]/95 px-3 py-2 text-xs shadow-lg">
            <p className="mb-1 font-semibold text-slate-200">{active.label}</p>
            <p className="flex items-center justify-between gap-4 text-sky-400 tabular-nums">
              <span>{primaryLabel}</span>
              <span className="font-semibold">{active.primary}</span>
            </p>
            <p className="flex items-center justify-between gap-4 text-orange-400 tabular-nums">
              <span>{secondaryLabel}</span>
              <span className="font-semibold">{active.secondary}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export interface BarPoint {
  label: string;
  value: number;
}

export function GradientBarChart({
  data,
  unitLabel,
}: {
  data: BarPoint[];
  unitLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 320;
  const height = 270;
  const padLeft = 32;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawMax = Math.max(4, ...data.map((d) => d.value));
  const step = Math.max(1, Math.ceil(rawMax / 4));
  const maxY = step * 4;
  const ticks = [0, step, step * 2, step * 3, maxY];

  const slotW = innerW / Math.max(1, data.length);
  const barW = Math.min(18, slotW * 0.42);
  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[270px] w-full overflow-visible"
        role="img"
        aria-label={unitLabel}
      >
        <defs>
          <linearGradient id="hujjatBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="100%" stopColor="#F97316" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = padTop + innerH - (t / maxY) * innerH;
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#262C36"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[11px] tabular-nums"
              >
                {t}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padLeft + slotW * i + slotW / 2;
          const barH = d.value > 0 ? Math.max(10, (d.value / maxY) * innerH) : 6;
          const y = padTop + innerH - barH;
          const isHovered = hoveredIdx === i;
          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={barH}
                rx={barW / 2}
                fill={d.value > 0 ? 'url(#hujjatBarGrad)' : '#262C36'}
                stroke={d.value > 0 ? '#E2E8F0' : 'none'}
                strokeOpacity={isHovered ? 0.9 : 0.45}
                strokeWidth={isHovered ? 1.5 : 1}
              />
              <text
                x={cx}
                y={height - 8}
                textAnchor="middle"
                className={
                  isHovered
                    ? 'fill-slate-100 text-[11px] font-medium'
                    : 'fill-slate-500 text-[11px]'
                }
              >
                {d.label}
              </text>
              <rect
                x={padLeft + slotW * i}
                y={padTop}
                width={slotW}
                height={innerH + 22}
                fill="transparent"
              />
            </g>
          );
        })}
      </svg>

      {active && (
        <div className="pointer-events-none absolute top-1 right-1 rounded-lg border border-[#303846] bg-[#0D1117]/95 px-2.5 py-1.5 text-xs shadow-lg">
          <span className="font-medium text-slate-300">{active.label}: </span>
          <span className="font-semibold text-orange-400 tabular-nums">
            {active.value} {unitLabel}
          </span>
        </div>
      )}
    </div>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DonutRingChart({
  segments,
  emptyLabel = 'Ma’lumot yo‘q',
}: {
  segments: DonutSegment[];
  emptyLabel?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 72;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const arcs = segments.map((s) => {
    const frac = total > 0 ? s.value / total : 0;
    const len = frac * circumference;
    const arc = { ...s, len, dashOffset: -offset };
    offset += len;
    return arc;
  });

  const focused =
    activeIdx !== null
      ? segments[activeIdx]
      : segments.reduce<DonutSegment | null>(
          (best, s) => (!best || s.value > best.value ? s : best),
          null
        );

  return (
    <div className="flex flex-col">
      <div className="relative mx-auto flex h-[210px] w-[210px] items-center justify-center">
        <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
          {total === 0 ? (
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke="#262C36"
              strokeWidth={strokeWidth}
            />
          ) : (
            arcs.map((a, idx) =>
              a.value > 0 ? (
                <g
                  key={a.label}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                  className="cursor-pointer transition-opacity"
                  style={{ opacity: activeIdx === null || activeIdx === idx ? 1 : 0.55 }}
                >
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    fill="none"
                    stroke={a.color}
                    strokeWidth={activeIdx === idx ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${Math.max(0, a.len - 2)} ${circumference}`}
                    strokeDashoffset={a.dashOffset}
                  />
                  {segments.filter((x) => x.value > 0).length > 1 && (
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="#161B22"
                      strokeWidth={strokeWidth + 6}
                      strokeDasharray={`2.5 ${circumference}`}
                      strokeDashoffset={a.dashOffset}
                    />
                  )}
                </g>
              ) : null
            )
          )}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="truncate text-sm font-bold text-white">
            {total === 0 ? 'Bo‘sh' : focused?.label || 'Jami'}
          </span>
          <span className="mt-0.5 text-xl font-semibold text-slate-300 tabular-nums">
            {total === 0 ? '0' : focused?.value ?? total}
          </span>
          {total === 0 && (
            <span className="mt-0.5 text-[10px] text-slate-500">{emptyLabel}</span>
          )}
        </div>
      </div>

      <div className="mt-4 divide-y divide-[#262C36] border-t border-[#262C36]">
        {segments.map((s, idx) => (
          <button
            key={s.label}
            type="button"
            onMouseEnter={() => setActiveIdx(idx)}
            onMouseLeave={() => setActiveIdx(null)}
            className="flex w-full items-center justify-between py-2.5 text-left text-sm transition-colors hover:bg-[#1C222B] px-1 rounded"
          >
            <span className="flex items-center gap-2.5 text-slate-300">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: s.color }}
              />
              {s.label}
            </span>
            <span
              className="rounded-md px-2 py-0.5 text-xs font-semibold text-white tabular-nums"
              style={{ backgroundColor: s.color }}
            >
              {s.value}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const SPARK_BAR_PATTERNS = [
  0.35, 0.55, 0.85, 0.45, 0.9, 0.65, 0.4, 0.78, 0.52, 0.95, 0.6, 0.42, 0.7, 0.88,
  0.5, 0.62, 0.92, 0.38, 0.75, 0.58, 0.82, 0.48, 0.68, 0.42,
];

export function MiniSparkline({
  color,
}: {
  color: 'blue' | 'rose' | 'emerald' | 'amber';
}) {
  const fill =
    color === 'blue'
      ? '#0EA5E9'
      : color === 'rose'
        ? '#F43F5E'
        : color === 'emerald'
          ? '#22C55E'
          : '#F59E0B';

  return (
    <div className="flex h-7 items-end gap-[3px]" aria-hidden="true">
      {SPARK_BAR_PATTERNS.map((h, i) => (
        <span
          key={i}
          className="w-[3px] rounded-t-[1px] opacity-85"
          style={{
            height: `${Math.round(h * 100)}%`,
            backgroundColor: fill,
          }}
        />
      ))}
    </div>
  );
}
