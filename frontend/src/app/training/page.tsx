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
            `Recorded 30-frame sequence for ${POSTURE_LABELS[recordLabel]} (${res.sample.id})`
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
        `Model trained — validation accuracy ${(res.metrics.valAccuracy * 100).toFixed(1)}%`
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
    <div className="studio-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.015em] text-[#1f1b16]">
            Dataset &amp; LSTM training lab
          </h1>
          <p className="text-[14px] text-[#5e554a]">
            Record labelled 30-frame posture sequences and retrain the Express TensorFlow.js LSTM
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex h-9 items-center gap-2 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] px-3 text-[13px] text-[#5e554a]">
            <span>Epochs</span>
            <input
              type="number"
              min={5}
              max={50}
              value={epochs}
              onChange={(e) => setEpochs(Number(e.target.value))}
              className="font-mono-tabular w-12 bg-transparent font-medium text-[#1f1b16] focus:outline-none"
            />
          </label>
          <button
            type="button"
            disabled={isTraining}
            onClick={handleTrain}
            className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-[#1f1b16] px-4 text-[13px] font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[#332c24] disabled:opacity-50"
          >
            {isTraining ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                <span>Training</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                <span>Train LSTM</span>
              </>
            )}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-[10px] border border-[#16a34a]/30 bg-[#fdfbf7] px-4 py-2.5 text-[13px] text-[#1f1b16]">
          {statusBanner}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[10px] border border-[#dc2626]/30 bg-[#fdfbf7] px-4 py-2.5 text-[13px] text-[#dc2626]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <PostureMonitorCanvas
            sessionId={sessionId}
            onPrediction={() => {}}
            onLandmarksFrame={handleLandmarksFrame}
            compact
          />

          <div className="space-y-4 rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
            <h2 className="flex items-center gap-2 text-[15px] font-medium text-[#1f1b16]">
              <CircleDot className="h-4 w-4 text-[#c2410c]" strokeWidth={1.5} />
              <span>Record labelled 30-frame sequence</span>
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] text-[#5e554a]">Target label</label>
                <select
                  value={recordLabel}
                  onChange={(e) => setRecordLabel(e.target.value as PostureClass)}
                  className="h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16]"
                >
                  {POSTURE_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {POSTURE_LABELS[cls]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[#5e554a]">Notes (optional)</label>
                <input
                  type="text"
                  value={recordNotes}
                  onChange={(e) => setRecordNotes(e.target.value)}
                  placeholder="Side view slouch"
                  className="h-9 w-full rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-[13px] text-[#1f1b16] placeholder:text-[#7b7266]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={isRecording}
                onClick={startRecording}
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#efe9df] px-4 text-[13px] font-medium text-[#1f1b16] transition-colors duration-150 hover:bg-[#ebe4d8] disabled:opacity-50"
              >
                <CircleDot className="h-4 w-4 text-[#c2410c]" strokeWidth={1.5} />
                <span>
                  {isRecording ? `Capturing ${recordProgress}%` : 'Capture 30 frames'}
                </span>
              </button>
              <span className="text-[12px] text-[#7b7266]">
                Start webcam or simulator above first
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[15px] font-medium text-[#1f1b16]">
                <Database className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} />
                <span>Dataset ({dataset?.totalSamples ?? 0} sequences)</span>
              </h2>
              <span className="font-mono-tabular text-[12px] text-[#7b7266]">
                Shape ({dataset?.sequenceLength ?? 30}, {dataset?.numFeatures ?? 5})
              </span>
            </div>

            <div className="divide-y divide-[rgba(31,27,22,0.06)]">
              {POSTURE_CLASSES.map((cls) => {
                const count = dataset?.counts[cls];
                return (
                  <div
                    key={cls}
                    className="flex h-9 items-center justify-between text-[13px]"
                  >
                    <span className="text-[#1f1b16]">{POSTURE_LABELS[cls]}</span>
                    <div className="font-mono-tabular flex items-center gap-4 text-[12px]">
                      <span className="text-[#7b7266]">Syn {count?.synthetic ?? 0}</span>
                      <span className="text-[#16a34a]">Rec {count?.recorded ?? 0}</span>
                      <span className="w-16 text-right font-medium text-[#1f1b16]">
                        {count?.total ?? 0}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {dataset && dataset.recentRecorded.length > 0 && (
              <div className="mt-4 border-t border-[rgba(31,27,22,0.09)] pt-3">
                <p className="mb-2 text-[12px] font-medium text-[#5e554a]">
                  Recorded sequences
                </p>
                <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                  {dataset.recentRecorded.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex h-8 items-center justify-between rounded-[6px] bg-[#f7f4ee] px-3 text-[12px]"
                    >
                      <div>
                        <span className="font-medium text-[#1f1b16]">
                          {POSTURE_LABELS[rec.label]}
                        </span>
                        <span className="font-mono-tabular ml-2 text-[#7b7266]">
                          {new Date(rec.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSample(rec.id)}
                        className="text-[#7b7266] transition-colors hover:text-[#dc2626]"
                        title="Delete sample"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-[16px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[15px] font-medium text-[#1f1b16]">
                <BrainCircuit className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} />
                <span>LSTM architecture &amp; evaluation</span>
              </h2>
              {metrics && (
                <span className="font-mono-tabular text-[12px] font-medium text-[#16a34a]">
                  Val {(metrics.valAccuracy * 100).toFixed(1)}%
                </span>
              )}
            </div>

            {modelStatus && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {modelStatus.architecture.layers.map((layer) => (
                  <span
                    key={layer}
                    className="font-mono-tabular rounded-[6px] border border-[rgba(31,27,22,0.09)] bg-[#f7f4ee] px-2 py-1 text-[11px] text-[#5e554a]"
                  >
                    {layer}
                  </span>
                ))}
              </div>
            )}

            {metrics ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3">
                    <div className="text-[12px] text-[#5e554a]">Train accuracy</div>
                    <div className="font-mono-tabular mt-1 text-[18px] font-medium text-[#1f1b16]">
                      {(metrics.finalAccuracy * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3">
                    <div className="text-[12px] text-[#5e554a]">Val accuracy</div>
                    <div className="font-mono-tabular mt-1 text-[18px] font-medium text-[#16a34a]">
                      {(metrics.valAccuracy * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3">
                    <div className="text-[12px] text-[#5e554a]">Val loss</div>
                    <div className="font-mono-tabular mt-1 text-[18px] font-medium text-[#1f1b16]">
                      {metrics.valLoss.toFixed(3)}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[12px] font-medium text-[#5e554a]">
                    Validation confusion matrix
                  </p>
                  <div className="overflow-x-auto">
                    <table className="font-mono-tabular w-full text-center text-[12px]">
                      <thead>
                        <tr className="border-b border-[rgba(31,27,22,0.09)] text-[#7b7266]">
                          <th className="py-1.5 text-left font-normal">Class</th>
                          {POSTURE_CLASSES.map((c) => (
                            <th key={c} className="px-1.5 py-1.5 font-normal">
                              {c.slice(0, 4)}
                            </th>
                          ))}
                          <th className="px-1.5 py-1.5 font-normal text-[#1f1b16]">F1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {POSTURE_CLASSES.map((cls, rIdx) => (
                          <tr
                            key={cls}
                            className="border-b border-[rgba(31,27,22,0.06)]"
                          >
                            <td className="py-1.5 text-left text-[#5e554a]">
                              {cls.slice(0, 10)}
                            </td>
                            {metrics.confusionMatrix[rIdx]?.map((val, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-1.5 py-1.5 ${
                                  rIdx === cIdx
                                    ? 'font-medium text-[#16a34a]'
                                    : val > 0
                                    ? 'text-[#c2410c]'
                                    : 'text-[#7b7266]/50'
                                }`}
                              >
                                {val}
                              </td>
                            ))}
                            <td className="px-1.5 py-1.5 font-medium text-[#1f1b16]">
                              {metrics.classMetrics[cls]?.f1.toFixed(2) ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-[#7b7266]">No training metrics recorded yet</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
