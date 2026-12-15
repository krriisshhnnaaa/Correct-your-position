'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Cpu,
  Play,
  SlidersHorizontal,
  Square,
  Video,
} from 'lucide-react';
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  POSTURE_CLASSES,
  POSTURE_LABELS,
  PoseLandmark,
  PostureClass,
  PosturePrediction,
} from '@/types/posture';
import { drawPoseOverlay, generateSimulatedPose } from '@/lib/poseRenderer';
import { postureApi } from '@/lib/api';

interface PostureMonitorCanvasProps {
  sessionId: string;
  onPrediction: (prediction: PosturePrediction) => void;
  onCalibrated?: () => void;
  onSessionEnded?: () => void;
  onLandmarksFrame?: (landmarks: PoseLandmark[]) => void;
  compact?: boolean;
}

export function PostureMonitorCanvas({
  sessionId,
  onPrediction,
  onCalibrated,
  onSessionEnded,
  onLandmarksFrame,
  compact = false,
}: PostureMonitorCanvasProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastInferenceSentRef = useRef<number>(0);
  const isAnalyzingRef = useRef<boolean>(false);

  const [mode, setMode] = useState<'webcam' | 'simulation'>('webcam');
  const [simPosture, setSimPosture] = useState<PostureClass>('normal');
  const [isRunning, setIsRunning] = useState(false);
  const [engineStatus, setEngineStatus] = useState<string>('Idle');
  const [poseDetected, setPoseDetected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPoorPosture, setIsPoorPosture] = useState(false);

  // Calibration capture state
  const [isCalibrating, setIsCalibrating] = useState(false);
  const calibrationBufferRef = useRef<PoseLandmark[][]>([]);
  const isCalibratingRef = useRef(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);

  const ensureLandmarker = useCallback(async () => {
    if (landmarkerRef.current) return landmarkerRef.current;
    setEngineStatus('Loading MediaPipe PoseLandmarker...');
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
    const landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/mediapipe/pose_landmarker_lite.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    landmarkerRef.current = landmarker;
    return landmarker;
  }, []);

  const stopMonitoring = useCallback(async () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsRunning(false);
    setPoseDetected(false);
    setEngineStatus('Stopped');
    try {
      await postureApi.endSession(sessionId);
      onSessionEnded?.();
    } catch {
      // ignore if backend unreachable
    }
  }, [onSessionEnded, sessionId]);

  const sendLandmarksToBackend = useCallback(
    async (landmarks: PoseLandmark[], nowMs: number) => {
      onLandmarksFrame?.(landmarks);

      // Handle baseline calibration capture
      if (isCalibratingRef.current) {
        calibrationBufferRef.current.push(landmarks);
        const count = calibrationBufferRef.current.length;
        setCalibrationProgress(Math.min(100, Math.round((count / 20) * 100)));
        if (count >= 20) {
          isCalibratingRef.current = false;
          setIsCalibrating(false);
          const frames = [...calibrationBufferRef.current];
          calibrationBufferRef.current = [];
          try {
            await postureApi.calibrate(frames, 'Primary User');
            onCalibrated?.();
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Calibration failed');
          }
        }
      }

      // Throttle backend LSTM inference to ~8 Hz (every 125ms)
      if (nowMs - lastInferenceSentRef.current < 125 || isAnalyzingRef.current) {
        return;
      }
      lastInferenceSentRef.current = nowMs;
      isAnalyzingRef.current = true;

      try {
        const prediction = await postureApi.analyzeFrame(sessionId, landmarks, Date.now());
        setIsPoorPosture(prediction.isPoorPosture);
        onPrediction(prediction);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to communicate with Express backend'
        );
      } finally {
        isAnalyzingRef.current = false;
      }
    },
    [onCalibrated, onLandmarksFrame, onPrediction, sessionId]
  );

  const startWebcam = useCallback(async () => {
    setErrorMsg(null);
    try {
      const landmarker = await ensureLandmarker();
      setEngineStatus('Requesting webcam permission...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      setIsRunning(true);
      setEngineStatus('MediaPipe Pose Active (Webcam)');

      let lastVideoTime = -1;
      const loop = () => {
        if (!streamRef.current || !videoRef.current || !canvasRef.current) return;
        const vid = videoRef.current;
        const canvas = canvasRef.current;

        if (vid.videoWidth > 0 && vid.videoHeight > 0) {
          if (canvas.width !== vid.videoWidth || canvas.height !== vid.videoHeight) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
          }

          if (vid.currentTime !== lastVideoTime) {
            lastVideoTime = vid.currentTime;
            const nowMs = performance.now();
            const result = landmarker.detectForVideo(vid, nowMs);
            const ctx = canvas.getContext('2d');

            if (result.landmarks && result.landmarks.length > 0 && ctx) {
              const lms = result.landmarks[0].map((l) => ({
                x: l.x,
                y: l.y,
                z: l.z,
                visibility: l.visibility ?? 1,
              }));
              setPoseDetected(true);
              drawPoseOverlay(ctx, canvas.width, canvas.height, lms, isPoorPosture, true);
              void sendLandmarksToBackend(lms, nowMs);
            } else if (ctx) {
              setPoseDetected(false);
              ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Webcam unavailable. Try switching to Demo Simulation Mode.';
      setErrorMsg(msg);
      setEngineStatus('Webcam Error');
      setIsRunning(false);
    }
  }, [ensureLandmarker, isPoorPosture, sendLandmarksToBackend]);

  const simPostureRef = useRef<PostureClass>(simPosture);
  useEffect(() => {
    simPostureRef.current = simPosture;
  }, [simPosture]);

  const isPoorPostureRef = useRef(isPoorPosture);
  useEffect(() => {
    isPoorPostureRef.current = isPoorPosture;
  }, [isPoorPosture]);

  const startSimulation = useCallback(() => {
    setErrorMsg(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRunning(true);
    setEngineStatus('Simulated Pose Stream Active');

    const startTime = performance.now();
    const loop = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== 960 || canvas.height !== 540) {
        canvas.width = 960;
        canvas.height = 540;
      }
      const ctx = canvas.getContext('2d');
      const nowMs = performance.now();
      const tSec = (nowMs - startTime) / 1000;
      const lms = generateSimulatedPose(simPostureRef.current, tSec);

      if (ctx) {
        drawPoseOverlay(ctx, canvas.width, canvas.height, lms, isPoorPostureRef.current, false);
      }
      setPoseDetected(true);
      void sendLandmarksToBackend(lms, nowMs);

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [sendLandmarksToBackend]);

  const handleToggleRun = () => {
    if (isRunning) {
      void stopMonitoring();
    } else if (mode === 'webcam') {
      void startWebcam();
    } else {
      startSimulation();
    }
  };

  const handleStartCalibration = () => {
    if (!isRunning) return;
    calibrationBufferRef.current = [];
    setCalibrationProgress(0);
    isCalibratingRef.current = true;
    setIsCalibrating(true);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
      }
    };
  }, []);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950 p-1 text-xs">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('webcam')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                mode === 'webcam'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200 disabled:opacity-50'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              Live Webcam
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('simulation')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                mode === 'simulation'
                  ? 'bg-violet-500/20 text-violet-300'
                  : 'text-slate-400 hover:text-slate-200 disabled:opacity-50'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              Demo Simulator
            </button>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              poseDetected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                poseDetected ? 'bg-emerald-400' : 'bg-slate-500'
              }`}
            />
            {poseDetected ? 'Skeleton Tracked (33 landmarks)' : engineStatus}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && (
            <button
              type="button"
              disabled={!isRunning || isCalibrating}
              onClick={handleStartCalibration}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {isCalibrating ? `Calibrating ${calibrationProgress}%` : 'Calibrate Baseline'}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleRun}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              isRunning
                ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30'
                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
            }`}
          >
            {isRunning ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop Monitoring
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                Start Monitoring
              </>
            )}
          </button>
        </div>
      </div>

      {mode === 'simulation' && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3 py-2">
          <span className="mr-1 text-[11px] font-medium text-violet-300">
            Simulated Posture:
          </span>
          {POSTURE_CLASSES.map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setSimPosture(cls)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                simPosture === cls
                  ? 'bg-violet-500 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {POSTURE_LABELS[cls]}
            </button>
          ))}
        </div>
      )}

      <div
        className={`relative w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950 ${
          compact ? 'aspect-[16/10]' : 'aspect-video'
        }`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full -scale-x-100 object-cover ${
            mode === 'webcam' && isRunning ? 'block' : 'hidden'
          }`}
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />

        {!isRunning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800/80 text-slate-300">
              {mode === 'webcam' ? (
                <Camera className="h-6 w-6" />
              ) : (
                <Cpu className="h-6 w-6 text-violet-400" />
              )}
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-sm font-medium text-slate-200">
                {mode === 'webcam'
                  ? 'Ready for Real-Time Webcam Pose Detection'
                  : 'Ready for Simulated Skeletal Posture Stream'}
              </p>
              <p className="text-xs text-slate-400">
                {mode === 'webcam'
                  ? 'Position your laptop so your head, shoulders, and hips are visible. A side-facing view gives the clearest forward-head & slouch angles.'
                  : 'Test all 5 temporal posture classes with animated 33-landmark geometry routed through the Express LSTM model.'}
              </p>
            </div>
          </div>
        )}

        {isCalibrating && (
          <div className="absolute inset-x-4 bottom-4 flex items-center justify-between rounded-xl border border-sky-500/40 bg-slate-950/90 px-4 py-2.5 text-xs text-sky-200 backdrop-blur">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-sky-400" />
              Sit comfortably upright to record your personalized baseline...
            </span>
            <span className="font-mono font-semibold">{calibrationProgress}%</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <CameraOff className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          {mode === 'webcam' && !isRunning && (
            <button
              type="button"
              onClick={() => {
                setMode('simulation');
                setErrorMsg(null);
              }}
              className="shrink-0 rounded-lg bg-violet-500/20 px-2.5 py-1 font-medium text-violet-200 hover:bg-violet-500/30"
            >
              Use Demo Simulator
            </button>
          )}
        </div>
      )}
    </div>
  );
}
