'use client';

import React from 'react';

export interface TimelinePoint {
  t: string;
  headInclination: number;
  torsoInclination: number;
  deviationScore: number;
}

interface PostureTimelineChartProps {
  points: TimelinePoint[];
  baselineHead?: number;
}

const Y_TICKS = [45, 30, 15, 0, -15];
const MIN_DEG = -15;
const MAX_DEG = 50;

export function PostureTimelineChart({
  points,
  baselineHead = 10,
}: PostureTimelineChartProps) {
  const width = 760;
  const height = 280;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yForDeg = (deg: number) => {
    const clamped = Math.max(MIN_DEG, Math.min(MAX_DEG, deg));
    return padTop + plotH - ((clamped - MIN_DEG) / (MAX_DEG - MIN_DEG)) * plotH;
  };

  const toPath = (values: number[]) => {
    if (values.length < 2) return '';
    return values
      .map((val, idx) => {
        const x = padLeft + (idx / (values.length - 1)) * plotW;
        const y = yForDeg(val);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const headPath = toPath(points.map((p) => p.headInclination));
  const torsoPath = toPath(points.map((p) => p.torsoInclination));

  const bandTop = yForDeg(baselineHead + 8);
  const bandBottom = yForDeg(baselineHead - 8);
  const bandHeight = Math.max(4, bandBottom - bandTop);

  const latest = points[points.length - 1];

  return (
    <section className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-medium text-[#1f1b16]">
            Inclination trajectory
          </h2>
          <p className="text-[13px] text-[#5e554a]">
            Head and torso angles plotted against your calibrated tolerance band
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#5e554a]">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#c2410c]" />
            <span>Head</span>
            <span className="font-mono-tabular text-[#1f1b16]">
              {latest ? `${latest.headInclination.toFixed(1)}°` : '—'}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#5e554a]" />
            <span>Torso</span>
            <span className="font-mono-tabular text-[#1f1b16]">
              {latest ? `${latest.torsoInclination.toFixed(1)}°` : '—'}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-3 rounded-[2px] border border-[rgba(31,27,22,0.12)] bg-[#efe9df]" />
            <span>Baseline band</span>
          </span>
        </div>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[260px] w-full overflow-visible">
          {/* Baseline comfort tolerance band */}
          <rect
            x={padLeft}
            y={bandTop}
            width={plotW}
            height={bandHeight}
            fill="#efe9df"
            opacity="0.75"
          />

          {/* Horizontal grid & degree ticks */}
          {Y_TICKS.map((deg) => {
            const y = yForDeg(deg);
            return (
              <g key={deg}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(31,27,22,0.08)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#7b7266"
                  fontSize="11"
                  className="font-mono-tabular"
                >
                  {deg}°
                </text>
              </g>
            );
          })}

          {/* Baseline center reference line */}
          <line
            x1={padLeft}
            y1={yForDeg(baselineHead)}
            x2={width - padRight}
            y2={yForDeg(baselineHead)}
            stroke="rgba(31,27,22,0.22)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {points.length >= 2 && (
            <>
              <path
                d={torsoPath}
                fill="none"
                stroke="#5e554a"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={headPath}
                fill="none"
                stroke="#c2410c"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
        </svg>

        {points.length < 2 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-[8px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7]/95 px-3 py-1.5 text-[13px] text-[#5e554a]">
              Start monitoring to plot live inclination angles
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
