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
}

export function PostureTimelineChart({ points }: PostureTimelineChartProps) {
  const width = 560;
  const height = 160;
  const padX = 28;
  const padY = 18;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const toPath = (values: number[], minVal: number, maxVal: number) => {
    if (values.length < 2) return '';
    return values
      .map((val, idx) => {
        const x = padX + (idx / (values.length - 1)) * plotW;
        const clamped = Math.max(minVal, Math.min(maxVal, val));
        const y = padY + plotH - ((clamped - minVal) / (maxVal - minVal)) * plotH;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const headPath = toPath(
    points.map((p) => p.headInclination),
    -15,
    55
  );
  const torsoPath = toPath(
    points.map((p) => p.torsoInclination),
    -15,
    55
  );
  const devPath = toPath(
    points.map((p) => p.deviationScore),
    0,
    100
  );

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Temporal Posture Feature Window
          </h3>
          <p className="text-xs text-slate-400">
            Rolling sequence fed into the Express LSTM classifier
          </p>
        </div>
        <div className="flex items-center gap-4 text-[11px]">
          <span className="flex items-center gap-1.5 text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> Head Angle (°)
          </span>
          <span className="flex items-center gap-1.5 text-violet-300">
            <span className="h-2 w-2 rounded-full bg-violet-400" /> Torso Angle (°)
          </span>
          <span className="flex items-center gap-1.5 text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Deviation Score
          </span>
        </div>
      </div>

      {points.length < 2 ? (
        <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
          Start monitoring to observe real-time temporal angle trajectories...
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full overflow-visible">
          {[0.25, 0.5, 0.75].map((frac) => {
            const y = padY + plotH * frac;
            return (
              <line
                key={frac}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(148,163,184,0.12)"
                strokeDasharray="4 4"
              />
            );
          })}
          <path d={devPath} fill="none" stroke="#fbbf24" strokeWidth="1.8" opacity="0.7" />
          <path d={torsoPath} fill="none" stroke="#a78bfa" strokeWidth="2.2" />
          <path d={headPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
        </svg>
      )}
    </div>
  );
}
