'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrainCircuit,
  CircleDot,
  Database,
  Loader2,
  Play,
  Trash2,
} from 'lucide-react';
import { PostureMonitorCanvas } from '@/components/PostureMonitorCanvas';
import { postureApi } from '@/lib/api';
import {
  DatasetSummary,
  ModelStatus,
  POSTURE_CLASSES,
  POSTURE_LABELS,
  PoseLandmark,
  PostureClass,
} from '@/types/posture';

export default function TrainingLabPage() {
  const sessionId = useMemo(() => `training_preview_${Date.now()}`, []);
  const [dataset, setDataset] = useState<DatasetSummary | null>(null);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [recordLabel, setRecordLabel] = useState<PostureClass>('normal');
  const [recordNotes, setRecordNotes] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [epochs, setEpochs] = useState(14);
  const [isTraining, setIsTraining] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recordingFramesRef = useRef<PoseLandmark[][]>([]);
  const isRecordingRef = useRef(false);

  const refreshData = useCallback(async () => {
    try {
      const [ds, ms] = await Promise.all([
        postureApi.getDataset(),
        postureApi.getModelStatus(),
      ]);
      setDataset(ds);
      setModelStatus(ms);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load training lab data');
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const handleLandmarksFrame = useCallback(
    async (landmarks: PoseLandmark[]) => {
      if (!isRecordingRef.current) return;
      recordingFramesRef.current.push(landmarks);
      const count = recordingFramesRef.current.length;
      setRecordProgress(Math.min(100, Math.round((count / 30) * 100)));

      if (count >= 30) {
        isRecordingRef.current = false;
        setIsRecording(false);
        const frames = [...recordingFramesRef.current];
        recordingFramesRef.current = [];
        try {
          const res = await postureApi.recordSequence(
            recordLabel,
            frames,
            recordNotes || undefined
          );
          setDataset(res.summary);
          setStatusBanner(
            `Recorded 30-frame sequence for "${POSTURE_LABELS[recordLabel]}" (${res.sample.id}).`
          );
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to save recorded sample');
        }
      }
    },
    [recordLabel, recordNotes]
  );

  const startRecording = () => {
    setErrorMsg(null);
    setStatusBanner(null);
    recordingFramesRef.current = [];
    setRecordProgress(0);
    isRecordingRef.current = true;
    setIsRecording(true);
  };

  const handleTrain = async () => {
    setErrorMsg(null);
    setStatusBanner(null);
    setIsTraining(true);
    try {
      const res = await postureApi.trainModel(epochs);
      setStatusBanner(
        `LSTM model trained! Validation accuracy: ${(res.metrics.valAccuracy * 100).toFixed(1)}%`
      );
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Training failed');
    } finally {
      setIsTraining(false);
    }
  };

  const handleDeleteSample = async (id: string) => {
    try {
      const res = await postureApi.deleteSample(id);
      setDataset(res.summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete sample');
    }
  };

  const metrics = modelStatus?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100">
            Phase 3 &amp; 4: Temporal Dataset &amp; LSTM Training Lab
          </h1>
          <p className="text-xs text-slate-400">
            Record labelled 30-frame posture sequences (X &isin; &#8477;
            <sup>30&times;5</sup>) and retrain the Express TensorFlow.js LSTM classifier.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
            <span>Epochs:</span>
            <input
              type="number"
              min={5}
              max={50}
              value={epochs}
              onChange={(e) => setEpochs(Number(e.target.value))}
              className="w-14 bg-transparent font-mono font-semibold text-sky-300 focus:outline-none"
            />
          </label>
          <button
            type="button"
            disabled={isTraining}
            onClick={handleTrain}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {isTraining ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Training LSTM...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Train / Retrain LSTM
              </>
            )}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {statusBanner}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live Sequence Recorder */}
        <div className="space-y-4 lg:col-span-6">
          <PostureMonitorCanvas
            sessionId={sessionId}
            onPrediction={() => {}}
            onLandmarksFrame={handleLandmarksFrame}
            compact
          />

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <CircleDot className="h-4 w-4 text-rose-400" />
              Record Labelled Temporal Sequence (30 frames)
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Target Label</label>
                <select
                  value={recordLabel}
                  onChange={(e) => setRecordLabel(e.target.value as PostureClass)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                >
                  {POSTURE_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {POSTURE_LABELS[cls]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Notes (optional)</label>
                <input
                  type="text"
                  value={recordNotes}
                  onChange={(e) => setRecordNotes(e.target.value)}
                  placeholder="e.g., Side view slouch"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={isRecording}
                onClick={startRecording}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30 disabled:opacity-50"
              >
                <CircleDot className="h-3.5 w-3.5" />
                {isRecording
                  ? `Capturing Sequence (${recordProgress}%)...`
                  : 'Capture 30-Frame Sequence'}
              </button>
              <span className="text-[11px] text-slate-400">
                Start webcam or simulator above before capturing.
              </span>
            </div>
          </div>
        </div>

        {/* Right: Dataset Summary & Model Metrics */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Database className="h-4 w-4 text-sky-400" />
                Dataset Composition ({dataset?.totalSamples ?? 0} sequences)
              </h2>
              <span className="text-xs text-slate-400">
                Shape: ({dataset?.sequenceLength ?? 30}, {dataset?.numFeatures ?? 5})
              </span>
            </div>

            <div className="space-y-2">
              {POSTURE_CLASSES.map((cls) => {
                const count = dataset?.counts[cls];
                return (
                  <div
                    key={cls}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-200">{POSTURE_LABELS[cls]}</span>
                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="text-slate-400">
                        Synthetic: {count?.synthetic ?? 0}
                      </span>
                      <span className="text-emerald-300">
                        Recorded: {count?.recorded ?? 0}
                      </span>
                      <span className="font-semibold text-slate-100">
                        Total: {count?.total ?? 0}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {dataset && dataset.recentRecorded.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Your Recorded Sequences
                </p>
                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {dataset.recentRecorded.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-slate-200">
                          {POSTURE_LABELS[rec.label]}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          {new Date(rec.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSample(rec.id)}
                        className="text-slate-500 hover:text-rose-400"
                        title="Delete sample"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <BrainCircuit className="h-4 w-4 text-violet-400" />
                LSTM Architecture &amp; Evaluation
              </h2>
              {metrics && (
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                  Val Acc: {(metrics.valAccuracy * 100).toFixed(1)}%
                </span>
              )}
            </div>

            {modelStatus && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {modelStatus.architecture.layers.map((layer) => (
                  <span
                    key={layer}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-300"
                  >
                    {layer}
                  </span>
                ))}
              </div>
            )}

            {metrics ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-[11px] text-slate-400">Train Acc</div>
                    <div className="font-mono text-sm font-semibold text-slate-100">
                      {(metrics.finalAccuracy * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-[11px] text-slate-400">Val Acc</div>
                    <div className="font-mono text-sm font-semibold text-emerald-300">
                      {(metrics.valAccuracy * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                    <div className="text-[11px] text-slate-400">Val Loss</div>
                    <div className="font-mono text-sm font-semibold text-sky-300">
                      {metrics.valLoss.toFixed(3)}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Validation Confusion Matrix (rows = actual, cols = predicted)
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-center font-mono text-[11px]">
                      <thead>
                        <tr className="text-slate-400">
                          <th className="py-1 text-left">Class</th>
                          {POSTURE_CLASSES.map((c) => (
                            <th key={c} className="px-1.5 py-1">
                              {c.slice(0, 4)}
                            </th>
                          ))}
                          <th className="px-1.5 py-1 text-sky-300">F1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {POSTURE_CLASSES.map((cls, rIdx) => (
                          <tr key={cls} className="border-t border-slate-800/80">
                            <td className="py-1.5 text-left text-slate-300">{cls.slice(0, 10)}</td>
                            {metrics.confusionMatrix[rIdx]?.map((val, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-1.5 py-1.5 ${
                                  rIdx === cIdx
                                    ? 'font-bold text-emerald-300'
                                    : val > 0
                                    ? 'text-amber-300'
                                    : 'text-slate-600'
                                }`}
                              >
                                {val}
                              </td>
                            ))}
                            <td className="px-1.5 py-1.5 text-sky-300">
                              {metrics.classMetrics[cls]?.f1.toFixed(2) ?? '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No training metrics available yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
