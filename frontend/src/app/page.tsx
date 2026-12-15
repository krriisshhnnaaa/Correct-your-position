'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, CheckCircle2, X } from 'lucide-react';
import { PostureMonitorCanvas } from '@/components/PostureMonitorCanvas';
import { PostureTimelineChart, TimelinePoint } from '@/components/PostureTimelineChart';
import { postureApi } from '@/lib/api';
import { playPostureChime, sendBrowserNotification } from '@/lib/audioAlerts';
import {
  CalibrationBaseline,
  POSTURE_CLASSES,
  POSTURE_LABELS,
  PosturePrediction,
  SystemSettings,
} from '@/types/posture';

export default function LiveMonitorPage() {
  const sessionId = useMemo(
    () => `session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    []
  );

  const [prediction, setPrediction] = useState<PosturePrediction | null>(null);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [baseline, setBaseline] = useState<CalibrationBaseline | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [activeReminder, setActiveReminder] = useState<string | null>(null);
  const [remindersCount, setRemindersCount] = useState(0);
  const [calibrationToast, setCalibrationToast] = useState<string | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [cal, cfg] = await Promise.all([
        postureApi.getCalibration(),
        postureApi.getSettings(),
      ]);
      setBaseline(cal);
      setSettings(cfg);
    } catch {
      // Backend may still be booting
    }
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  const handlePrediction = useCallback(
    (pred: PosturePrediction) => {
      setPrediction(pred);
      setTimeline((prev) => {
        const next = [
          ...prev,
          {
            t: pred.timestamp,
            headInclination: pred.rawFeatures.headInclination,
            torsoInclination: pred.rawFeatures.torsoInclination,
            deviationScore: pred.deviationScore,
          },
        ];
        return next.slice(-60);
      });

      if (pred.shouldRemind && pred.reminderMessage) {
        setActiveReminder(pred.reminderMessage);
        setRemindersCount((c) => c + 1);
        if (settings?.audioAlertsEnabled ?? true) {
          playPostureChime();
        }
        if (settings?.browserNotificationsEnabled) {
          sendBrowserNotification('Posture reminder', pred.reminderMessage);
        }
      } else if (!pred.isPoorPosture) {
        setActiveReminder(null);
      }
    },
    [settings]
  );

  const handleCalibrated = useCallback(async () => {
    await loadMetadata();
    setCalibrationToast('Personalized baseline saved and applied to live scoring');
    setTimeout(() => setCalibrationToast(null), 5000);
  }, [loadMetadata]);

  const reminderThreshold = settings?.reminderThresholdSec ?? 8;
  const durationPct = prediction
    ? Math.min(100, Math.round((prediction.poorPostureDurationSec / reminderThreshold) * 100))
    : 0;
  const framesFilled = Math.round((prediction?.windowFillRatio ?? 0) * 30);

  const statusDotColor = !prediction
    ? 'bg-[#7b7266]/50'
    : !prediction.isPoorPosture
    ? 'bg-[#16a34a]'
    : durationPct >= 100
    ? 'bg-[#dc2626]'
    : 'bg-[#c2410c]';

  return (
    <div className="studio-enter space-y-6">
      {/* Page context header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[#1f1b16] sm:text-[32px]">
            Sitting posture monitor
          </h1>
          <p className="text-[14px] text-[#5e554a]">
            Continuous skeletal tracking and 30-frame temporal classification against your baseline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-[13px] text-[#5e554a]">
          <div className="flex items-center gap-2">
            <span className="text-[#7b7266]">Baseline</span>
            <span className="font-mono-tabular text-[#1f1b16]">
              {(baseline?.features.headInclination ?? 10).toFixed(1)}° head ·{' '}
              {(baseline?.features.torsoInclination ?? 4).toFixed(1)}° torso
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#7b7266]">Reminders</span>
            <span className="font-mono-tabular text-[#1f1b16]">{remindersCount}</span>
          </div>
        </div>
      </div>

      {/* Persistent reminder banner */}
      {activeReminder && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#c2410c]/30 bg-[#fdfbf7] px-4 py-3 shadow-[0_1px_2px_rgba(31,27,22,0.05)]"
        >
          <div className="flex items-start gap-3">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#c2410c]" strokeWidth={1.5} />
            <div className="space-y-0.5">
              <p className="text-[14px] font-medium text-[#1f1b16]">
                Sustained deviation detected
              </p>
              <p className="text-[13px] text-[#5e554a]">{activeReminder}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveReminder(null)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#efe9df] px-3 text-[12px] font-medium text-[#1f1b16] transition-colors duration-150 hover:bg-[#ebe4d8]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Dismiss</span>
          </button>
        </div>
      )}

      {calibrationToast && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#16a34a]/30 bg-[#fdfbf7] px-4 py-2.5 text-[13px] text-[#1f1b16]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16a34a]" strokeWidth={1.5} />
          <span>{calibrationToast}</span>
        </div>
      )}

      {/* Main studio workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: Viewport + Primary Trajectory Chart */}
        <div className="space-y-6 lg:col-span-8">
          <PostureMonitorCanvas
            sessionId={sessionId}
            onPrediction={handlePrediction}
            onCalibrated={handleCalibrated}
          />
          <PostureTimelineChart
            points={timeline}
            baselineHead={baseline?.features.headInclination ?? 10}
          />
        </div>

        {/* Right column: Unified Telemetry Instrument Panel */}
        <aside className="lg:col-span-4">
          <div className="divide-y divide-[rgba(31,27,22,0.09)] rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
            {/* Section 1: Temporal classification & persistent duration */}
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#5e554a]">
                  Temporal classification
                </span>
                <span className="font-mono-tabular text-[12px] text-[#7b7266]">
                  {framesFilled} / 30 frames
                </span>
              </div>

              {prediction ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotColor}`} />
                      <span className="text-[20px] font-medium tracking-tight text-[#1f1b16]">
                        {prediction.label}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[20px] font-medium text-[#1f1b16]">
                      {(prediction.confidence * 100).toFixed(1)}%
                    </span>
                  </div>

                  {/* Duration meter */}
                  <div className="space-y-2 rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#5e554a]">Poor posture duration</span>
                      <span className="font-mono-tabular font-medium text-[#1f1b16]">
                        {prediction.poorPostureDurationSec.toFixed(1)}s / {reminderThreshold}s
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ebe4d8]">
                      <div
                        className={`h-full transition-[width,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          durationPct >= 100
                            ? 'bg-[#dc2626]'
                            : durationPct > 40
                            ? 'bg-[#c2410c]'
                            : 'bg-[#16a34a]'
                        }`}
                        style={{ width: `${durationPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[12px] text-[#7b7266]">
                      <span>Camera view: {prediction.detectedView}</span>
                      <span className="font-mono-tabular">
                        Deviation {prediction.deviationScore}/100
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] px-3 py-6 text-center text-[13px] text-[#7b7266]">
                  Awaiting pose frames from camera or simulator
                </div>
              )}
            </div>

            {/* Section 2: Softmax class distribution */}
            <div className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#5e554a]">
                  Class probabilities
                </span>
                <span className="font-mono-tabular text-[12px] text-[#7b7266]">LSTM softmax</span>
              </div>

              <div className="space-y-2.5">
                {POSTURE_CLASSES.map((cls) => {
                  const prob = prediction?.probabilities[cls] ?? 0;
                  const isPredicted = prediction?.predictedClass === cls;
                  return (
                    <div key={cls} className="space-y-1">
                      <div className="flex items-center justify-between text-[13px]">
                        <span
                          className={
                            isPredicted ? 'font-medium text-[#1f1b16]' : 'text-[#5e554a]'
                          }
                        >
                          {POSTURE_LABELS[cls]}
                        </span>
                        <span
                          className={`font-mono-tabular ${
                            isPredicted ? 'font-medium text-[#1f1b16]' : 'text-[#7b7266]'
                          }`}
                        >
                          {(prob * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#efe9df]">
                        <div
                          className={`h-full transition-[width] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            !isPredicted
                              ? 'bg-[#7b7266]/45'
                              : cls === 'normal'
                              ? 'bg-[#16a34a]'
                              : 'bg-[#c2410c]'
                          }`}
                          style={{ width: `${Math.round(prob * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 3: Geometric posture angles vs calibrated baseline */}
            <div className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#5e554a]">
                  Geometric measurements
                </span>
                <span className="font-mono-tabular text-[12px] text-[#7b7266]">
                  {baseline?.sampleCount ? `${baseline.sampleCount} cal frames` : 'Default baseline'}
                </span>
              </div>

              <div className="divide-y divide-[rgba(31,27,22,0.06)]">
                <MetricRow
                  label="Head inclination"
                  value={prediction ? `${prediction.rawFeatures.headInclination.toFixed(1)}°` : '—'}
                  delta={
                    prediction ? `${formatDelta(prediction.relativeFeatures.headInclination, 1)}°` : undefined
                  }
                />
                <MetricRow
                  label="Torso inclination"
                  value={prediction ? `${prediction.rawFeatures.torsoInclination.toFixed(1)}°` : '—'}
                  delta={
                    prediction
                      ? `${formatDelta(prediction.relativeFeatures.torsoInclination, 1)}°`
                      : undefined
                  }
                />
                <MetricRow
                  label="Shoulder tilt"
                  value={prediction ? `${prediction.rawFeatures.shoulderTilt.toFixed(1)}°` : '—'}
                  delta={
                    prediction ? `${formatDelta(prediction.relativeFeatures.shoulderTilt, 1)}°` : undefined
                  }
                />
                <MetricRow
                  label="Body lean"
                  value={prediction ? `${prediction.rawFeatures.bodyLean.toFixed(1)}°` : '—'}
                  delta={
                    prediction ? `${formatDelta(prediction.relativeFeatures.bodyLean, 1)}°` : undefined
                  }
                />
                <MetricRow
                  label="Head-shoulder offset"
                  value={
                    prediction ? prediction.rawFeatures.headShoulderDistance.toFixed(3) : '—'
                  }
                  delta={
                    prediction
                      ? formatDelta(prediction.relativeFeatures.headShoulderDistance, 3)
                      : undefined
                  }
                />
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Quiet single-line ergonomic & pipeline footnote */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(31,27,22,0.09)] pt-4 text-[12px] text-[#7b7266]">
        <span>
          Pretrained MediaPipe PoseLandmarker landmarks → 5 baseline-relative geometric features → Express TensorFlow.js LSTM
        </span>
        <span>Ergonomic awareness tool, not a medical diagnostic system.</span>
      </footer>
    </div>
  );
}

function MetricRow({
  label,
  value,
  delta,
}: {
  label: string;
  value: string;
  delta?: string;
}) {
  return (
    <div className="flex h-9 items-center justify-between gap-3 text-[13px]">
      <span className="text-[#5e554a]">{label}</span>
      <div className="flex items-center gap-3 font-mono-tabular">
        <span className="font-medium text-[#1f1b16]">{value}</span>
        <span className="w-16 text-right text-[12px] text-[#7b7266]">
          {delta ?? '—'}
        </span>
      </div>
    </div>
  );
}

function formatDelta(val: number, decimals: number): string {
  const rounded = val.toFixed(decimals);
  return val >= 0 ? `+${rounded}` : rounded;
}
