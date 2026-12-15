'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Info,
  Layers,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { PostureMonitorCanvas } from '@/components/PostureMonitorCanvas';
import { PostureTimelineChart, TimelinePoint } from '@/components/PostureTimelineChart';
import { postureApi } from '@/lib/api';
import { playPostureChime, sendBrowserNotification } from '@/lib/audioAlerts';
import {
  CalibrationBaseline,
  POSTURE_CLASSES,
  POSTURE_LABELS,
  PostureClass,
  PosturePrediction,
  SystemSettings,
} from '@/types/posture';

const CLASS_BADGE_STYLES: Record<PostureClass, string> = {
  normal: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
  forward_head: 'bg-amber-500/15 text-amber-300 ring-amber-500/40',
  slouching: 'bg-orange-500/15 text-orange-300 ring-orange-500/40',
  shoulder_imbalance: 'bg-rose-500/15 text-rose-300 ring-rose-500/40',
  leaning: 'bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/40',
};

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
      // Backend might still be starting up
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
          sendBrowserNotification('Posture Reminder', pred.reminderMessage);
        }
      } else if (!pred.isPoorPosture) {
        setActiveReminder(null);
      }
    },
    [settings]
  );

  const handleCalibrated = useCallback(async () => {
    await loadMetadata();
    setCalibrationToast('Personalized baseline posture saved and applied to LSTM features.');
    setTimeout(() => setCalibrationToast(null), 5000);
  }, [loadMetadata]);

  const reminderThreshold = settings?.reminderThresholdSec ?? 8;
  const durationPct = prediction
    ? Math.min(100, Math.round((prediction.poorPostureDurationSec / reminderThreshold) * 100))
    : 0;

  return (
    <div className="space-y-6">
      {activeReminder && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-100">
          <div className="flex items-start gap-3">
            <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="text-sm font-semibold">Persistent Posture Deviation Reminder</p>
              <p className="text-xs text-amber-200/90">{activeReminder}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveReminder(null)}
            className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30"
          >
            Dismiss
          </button>
        </div>
      )}

      {calibrationToast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{calibrationToast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <PostureMonitorCanvas
            sessionId={sessionId}
            onPrediction={handlePrediction}
            onCalibrated={handleCalibrated}
          />
          <PostureTimelineChart points={timeline} />
        </div>

        <div className="space-y-4 lg:col-span-4">
          {/* Current Temporal Classification Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                LSTM Temporal Prediction
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                Window: {Math.round((prediction?.windowFillRatio ?? 0) * 30)}/30 frames
              </span>
            </div>

            {prediction ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-semibold ring-1 ${
                      CLASS_BADGE_STYLES[prediction.predictedClass]
                    }`}
                  >
                    {prediction.isPoorPosture ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {prediction.label}
                  </span>
                  <span className="font-mono text-sm font-semibold text-slate-200">
                    {(prediction.confidence * 100).toFixed(1)}%
                  </span>
                </div>

                {/* Persistent deviation timer */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      Poor Posture Duration
                    </span>
                    <span className="font-mono font-semibold text-slate-100">
                      {prediction.poorPostureDurationSec.toFixed(1)}s / {reminderThreshold}s
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all ${
                        durationPct >= 100
                          ? 'bg-rose-500'
                          : durationPct > 40
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                      style={{ width: `${durationPct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Reminders this session: {remindersCount}</span>
                    <span>View: {prediction.detectedView}</span>
                  </div>
                </div>

                {/* Probability bars */}
                <div className="space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Softmax Class Probabilities
                  </p>
                  {POSTURE_CLASSES.map((cls) => {
                    const prob = prediction.probabilities[cls] ?? 0;
                    return (
                      <div key={cls} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300">{POSTURE_LABELS[cls]}</span>
                          <span className="font-mono text-slate-400">
                            {(prob * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full transition-all ${
                              cls === 'normal' ? 'bg-emerald-400' : 'bg-sky-400'
                            }`}
                            style={{ width: `${Math.round(prob * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                Start webcam or simulator to stream pose sequences into the LSTM model.
              </div>
            )}
          </div>

          {/* Geometric Feature Engineering Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5 text-sky-400" />
                Geometric Features (F = 5)
              </span>
              {prediction && (
                <span className="font-mono text-xs text-amber-300">
                  Deviation: {prediction.deviationScore}/100
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <FeatureTile
                label="Head Inclination"
                value={prediction ? `${prediction.rawFeatures.headInclination}°` : '--'}
                delta={prediction ? `${formatDelta(prediction.relativeFeatures.headInclination)}°` : undefined}
              />
              <FeatureTile
                label="Torso Inclination"
                value={prediction ? `${prediction.rawFeatures.torsoInclination}°` : '--'}
                delta={prediction ? `${formatDelta(prediction.relativeFeatures.torsoInclination)}°` : undefined}
              />
              <FeatureTile
                label="Shoulder Tilt"
                value={prediction ? `${prediction.rawFeatures.shoulderTilt}°` : '--'}
                delta={prediction ? `${formatDelta(prediction.relativeFeatures.shoulderTilt)}°` : undefined}
              />
              <FeatureTile
                label="Body Lean"
                value={prediction ? `${prediction.rawFeatures.bodyLean}°` : '--'}
                delta={prediction ? `${formatDelta(prediction.relativeFeatures.bodyLean)}°` : undefined}
              />
              <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 flex items-center justify-between">
                <span className="text-slate-400">Head-Shoulder Offset (norm)</span>
                <span className="font-mono font-semibold text-slate-100">
                  {prediction ? prediction.rawFeatures.headShoulderDistance.toFixed(3) : '--'}
                  {prediction && (
                    <span className="ml-2 text-[11px] text-sky-300">
                      ({formatDelta(prediction.relativeFeatures.headShoulderDistance, 3)})
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Personalized Baseline Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
                <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
                Personalized Baseline
              </span>
              <span className="text-[11px] text-slate-400">
                {baseline?.sampleCount ? `${baseline.sampleCount} frames` : 'Default'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Head {baseline?.features.headInclination ?? 10}° &bull; Torso{' '}
              {baseline?.features.torsoInclination ?? 4}° &bull; Shoulder{' '}
              {baseline?.features.shoulderTilt ?? 0}°
            </p>
          </div>
        </div>
      </div>

      {/* Technical Architecture & Ergonomic Awareness Note */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-xs text-slate-400 md:grid-cols-2">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <div>
            <p className="font-semibold text-slate-200">Technical Pipeline Transparency</p>
            <p className="mt-0.5">
              Pose landmark extraction uses MediaPipe&apos;s pretrained PoseLandmarker CNN in your
              browser. Our custom contribution computes 5 baseline-relative geometric features and
              feeds 30-frame temporal sequences into an Express/TypeScript TensorFlow.js LSTM
              network.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-slate-200">Ergonomic Awareness Disclaimer</p>
            <p className="mt-0.5">
              This is an ergonomic awareness tool, not a medical diagnostic system. Comfortable
              sitting posture varies naturally across individuals—use Baseline Calibration to tailor
              detection to your body.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureTile({
  label,
  value,
  delta,
}: {
  label: string;
  value: string;
  delta?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="mt-0.5 flex items-baseline justify-between">
        <span className="font-mono text-sm font-semibold text-slate-100">{value}</span>
        {delta !== undefined && <span className="font-mono text-[11px] text-sky-300">{delta}</span>}
      </div>
    </div>
  );
}

function formatDelta(val: number, decimals = 1): string {
  const rounded = val.toFixed(decimals);
  return val >= 0 ? `+${rounded}` : rounded;
}
