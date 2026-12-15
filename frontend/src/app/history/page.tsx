'use client';

import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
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
    <div className="studio-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[#1f1b16]">
            History &amp; posture analytics
          </h1>
          <p className="text-[14px] text-[#5e554a]">
            Daily posture consistency, session logs, and persistent deviation reminders
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] px-3.5 text-[13px] font-medium text-[#1f1b16] transition-colors duration-150 hover:bg-[#efe9df]"
        >
          <RefreshCw
            className={`h-4 w-4 text-[#5e554a] ${loading ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Total monitored time"
          value={formatDuration(totalMonitoredSec)}
          sub={`${sessions.length} saved sessions`}
        />
        <SummaryCard
          label="Average posture score"
          value={`${avgScore}%`}
          sub={`${formatDuration(totalGoodSec)} upright`}
        />
        <SummaryCard
          label="Reminders triggered"
          value={String(totalReminders)}
          sub="Persistent deviations only"
        />
        <SummaryCard
          label="Active days logged"
          value={String(daily.length)}
          sub="Persisted in Express backend"
        />
      </div>

      <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
        <h2 className="mb-4 text-[15px] font-medium text-[#1f1b16]">Daily breakdown</h2>
        {daily.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#7b7266]">
            No completed sessions yet. Start and stop a session on Monitor to save history.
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
                  className="rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3.5 text-[13px]"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular font-medium text-[#1f1b16]">
                      {day.date}
                    </span>
                    <div className="font-mono-tabular flex flex-wrap items-center gap-4 text-[12px] text-[#5e554a]">
                      <span>Monitored {formatDuration(day.totalMonitoredSec)}</span>
                      <span>Score {day.averageScore}%</span>
                      <span>Reminders {day.remindersTriggered}</span>
                      {day.dominantDeviation && (
                        <span className="text-[#c2410c]">
                          Top: {POSTURE_LABELS[day.dominantDeviation]}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#ebe4d8]">
                    <div
                      className="bg-[#16a34a]"
                      style={{ width: `${goodPct}%` }}
                      title={`Good posture ${goodPct}%`}
                    />
                    <div
                      className="bg-[#c2410c]"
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

      <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
        <h2 className="mb-4 text-[15px] font-medium text-[#1f1b16]">Session logs</h2>
        {sessions.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#7b7266]">No sessions recorded yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[rgba(31,27,22,0.09)] text-[#7b7266]">
                  <th className="py-2 pr-4 font-medium">Started</th>
                  <th className="py-2 pr-4 font-medium">Duration</th>
                  <th className="py-2 pr-4 font-medium">Score</th>
                  <th className="py-2 pr-4 font-medium">Avg head / torso</th>
                  <th className="py-2 pr-4 font-medium">Reminders</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-[rgba(31,27,22,0.06)] text-[#1f1b16]"
                  >
                    <td className="font-mono-tabular py-2.5 pr-4 text-[12px] text-[#5e554a]">
                      {new Date(s.startedAt).toLocaleString()}
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4">
                      {formatDuration(s.durationSec)}
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4">
                      <span
                        className={`font-medium ${
                          s.postureScore >= 75 ? 'text-[#16a34a]' : 'text-[#c2410c]'
                        }`}
                      >
                        {s.postureScore}%
                      </span>
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4">
                      {s.avgHeadInclination}° / {s.avgTorsoInclination}°
                    </td>
                    <td className="font-mono-tabular py-2.5 pr-4">{s.remindersTriggered}</td>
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
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
      <div className="text-[13px] text-[#5e554a]">{label}</div>
      <div className="font-mono-tabular mt-2 text-[28px] font-medium leading-none text-[#1f1b16]">
        {value}
      </div>
      <div className="mt-2 text-[12px] text-[#7b7266]">{sub}</div>
    </div>
  );
}
