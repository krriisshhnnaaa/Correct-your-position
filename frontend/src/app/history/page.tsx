'use client';

import React, { useEffect, useState } from 'react';
import { BarChart3, Calendar, Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import { postureApi } from '@/lib/api';
import {
  DailyPostureStat,
  POSTURE_LABELS,
  PostureSessionSummary,
} from '@/types/posture';

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export default function HistoryPage() {
  const [sessions, setSessions] = useState<PostureSessionSummary[]>([]);
  const [daily, setDaily] = useState<DailyPostureStat[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const [sRes, dRes] = await Promise.all([
        postureApi.getSessions(),
        postureApi.getDailyHistory(),
      ]);
      setSessions(sRes.sessions);
      setDaily(dRes.daily);
    } catch {
      // ignore if offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const totalMonitoredSec = sessions.reduce((acc, s) => acc + s.durationSec, 0);
  const totalGoodSec = sessions.reduce((acc, s) => acc + s.goodPostureSec, 0);
  const totalReminders = sessions.reduce((acc, s) => acc + s.remindersTriggered, 0);
  const avgScore =
    sessions.length > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.postureScore, 0) / sessions.length)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-100">
            Posture History &amp; Ergonomic Analytics
          </h1>
          <p className="text-xs text-slate-400">
            Daily posture consistency, session breakdowns, and persistent deviation reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          icon={<Clock className="h-4 w-4 text-sky-400" />}
          label="Total Monitored Time"
          value={formatDuration(totalMonitoredSec)}
          sub={`${sessions.length} saved sessions`}
        />
        <SummaryCard
          icon={<BarChart3 className="h-4 w-4 text-emerald-400" />}
          label="Average Posture Score"
          value={`${avgScore}%`}
          sub={`${formatDuration(totalGoodSec)} upright`}
        />
        <SummaryCard
          icon={<ShieldAlert className="h-4 w-4 text-amber-400" />}
          label="Reminders Triggered"
          value={String(totalReminders)}
          sub="Persistent deviations only"
        />
        <SummaryCard
          icon={<Calendar className="h-4 w-4 text-violet-400" />}
          label="Active Days Logged"
          value={String(daily.length)}
          sub="Stored on Express backend"
        />
      </div>

      {/* Daily Posture History */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">Daily Posture Breakdown</h2>
        {daily.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No completed monitoring sessions yet. Start and stop a session on Live Monitor to save
            analytics.
          </p>
        ) : (
          <div className="space-y-3">
            {daily.map((day) => {
              const goodPct =
                day.totalMonitoredSec > 0
                  ? Math.round((day.goodPostureSec / day.totalMonitoredSec) * 100)
                  : 0;
              return (
                <div
                  key={day.date}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-200">{day.date}</span>
                    <div className="flex flex-wrap items-center gap-3 text-slate-400">
                      <span>Monitored: {formatDuration(day.totalMonitoredSec)}</span>
                      <span>Score: {day.averageScore}%</span>
                      <span>Reminders: {day.remindersTriggered}</span>
                      {day.dominantDeviation && (
                        <span className="text-amber-300">
                          Top deviation: {POSTURE_LABELS[day.dominantDeviation]}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="bg-emerald-400"
                      style={{ width: `${goodPct}%` }}
                      title={`Good posture ${goodPct}%`}
                    />
                    <div
                      className="bg-amber-500"
                      style={{ width: `${100 - goodPct}%` }}
                      title={`Poor posture ${100 - goodPct}%`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Session Logs Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">Recent Monitoring Sessions</h2>
        {sessions.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No sessions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4">Started</th>
                  <th className="py-2 pr-4">Duration</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Avg Head / Torso</th>
                  <th className="py-2 pr-4">Reminders</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b border-slate-800/60 text-slate-200">
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-400">
                      {new Date(s.startedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4">{formatDuration(s.durationSec)}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono font-semibold ${
                          s.postureScore >= 75
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {s.postureScore}%
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono">
                      {s.avgHeadInclination}° / {s.avgTorsoInclination}°
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{s.remindersTriggered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-slate-400">{label}</span>
        {icon}
      </div>
      <div className="font-mono text-2xl font-bold text-slate-100">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>
    </div>
  );
}
