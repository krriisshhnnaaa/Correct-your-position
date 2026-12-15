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
  const [engineStatus, setEngineStatus] = useState<string>('Standby');
  const [poseDetected, setPoseDetected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPoorPosture, setIsPoorPosture] = useState(false);

  const [isCalibrating, setIsCalibrating] = useState(false);
  const calibrationBufferRef = useRef<PoseLandmark[][]>([]);
  const isCalibratingRef = useRef(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);

  const ensureLandmarker = useCallback(async () => {
    if (landmarkerRef.current) return landmarkerRef.current;
    setEngineStatus('Loading pose model');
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
    setEngineStatus('Standby');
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
          err instanceof Error ? err.message : 'Unable to reach Express backend'
        );
      } finally {
        isAnalyzingRef.current = false;
      }
    },
    [onCalibrated, onLandmarksFrame, onPrediction, sessionId]
  );

  const isPoorPostureRef = useRef(isPoorPosture);
  useEffect(() => {
    isPoorPostureRef.current = isPoorPosture;
  }, [isPoorPosture]);

  const startWebcam = useCallback(async () => {
    setErrorMsg(null);
    try {
      const landmarker = await ensureLandmarker();
      setEngineStatus('Requesting camera access');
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
      setEngineStatus('Camera active');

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
              drawPoseOverlay(
                ctx,
                canvas.width,
                canvas.height,
                lms,
                isPoorPostureRef.current,
                true,
                'webcam'
              );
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
          : 'Camera unavailable. Switch to Simulator to test posture states';
      setErrorMsg(msg);
      setEngineStatus('Camera unavailable');
      setIsRunning(false);
    }
  }, [ensureLandmarker, sendLandmarksToBackend]);

  const simPostureRef = useRef<PostureClass>(simPosture);
  useEffect(() => {
    simPostureRef.current = simPosture;
  }, [simPosture]);

  const startSimulation = useCallback(() => {
    setErrorMsg(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRunning(true);
    setEngineStatus('Simulator active');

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
        drawPoseOverlay(
          ctx,
          canvas.width,
          canvas.height,
          lms,
          isPoorPostureRef.current,
          false,
          'paper'
        );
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
    <section className="rounded-[20px] border border-[rgba(31,27,22,0.09)] bg-[#fdfbf7] p-4 shadow-[0_1px_2px_rgba(31,27,22,0.05)]">
      {/* Control strip */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex h-9 items-center rounded-[8px] border border-[rgba(31,27,22,0.09)] bg-[#efe9df] p-1 text-[13px]">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('webcam')}
              className={`flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mode === 'webcam'
                  ? 'bg-[#fdfbf7] text-[#1f1b16] shadow-[0_1px_2px_rgba(31,27,22,0.06)]'
                  : 'text-[#5e554a] hover:text-[#1f1b16] disabled:opacity-50'
              }`}
            >
              <Video className="h-4 w-4" strokeWidth={1.5} />
              <span>Webcam</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode('simulation')}
              className={`flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mode === 'simulation'
                  ? 'bg-[#fdfbf7] text-[#1f1b16] shadow-[0_1px_2px_rgba(31,27,22,0.06)]'
                  : 'text-[#5e554a] hover:text-[#1f1b16] disabled:opacity-50'
              }`}
            >
              <Cpu className="h-4 w-4" strokeWidth={1.5} />
              <span>Simulator</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[12px] text-[#5e554a]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                poseDetected ? 'bg-[#16a34a]' : 'bg-[#7b7266]/50'
              }`}
            />
            <span className="font-mono-tabular">
              {poseDetected ? '33 landmarks tracked' : engineStatus}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && (
            <button
              type="button"
              disabled={!isRunning || isCalibrating}
              onClick={handleStartCalibration}
              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[rgba(31,27,22,0.12)] bg-[#efe9df] px-3.5 text-[13px] font-medium text-[#1f1b16] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#ebe4d8] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} />
              <span>
                {isCalibrating ? `Calibrating ${calibrationProgress}%` : 'Calibrate baseline'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleRun}
            className={`inline-flex h-9 items-center gap-2 rounded-[8px] px-4 text-[13px] font-medium transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] ${
              isRunning
                ? 'border border-[#dc2626]/30 bg-[#dc2626]/10 text-[#dc2626] hover:bg-[#dc2626]/15'
                : 'bg-[#1f1b16] text-[#fdfbf7] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#332c24]'
            }`}
          >
            {isRunning ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                <span>Stop session</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                <span>Start monitoring</span>
              </>
            )}
          </button>
        </div>
      </div>

      {mode === 'simulation' && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-[10px] border border-[rgba(31,27,22,0.08)] bg-[#efe9df]/70 px-3 py-2">
          <span className="mr-1.5 text-[12px] font-medium text-[#5e554a]">
            Pose preset
          </span>
          {POSTURE_CLASSES.map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setSimPosture(cls)}
              className={`h-7 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                simPosture === cls
                  ? 'bg-[#1f1b16] text-[#fdfbf7]'
                  : 'text-[#5e554a] hover:bg-[#fdfbf7] hover:text-[#1f1b16]'
              }`}
            >
              {POSTURE_LABELS[cls]}
            </button>
          ))}
        </div>
      )}

      {/* Viewport (nested radius: 20 - 16 = 4 -> 8px) */}
      <div
        className={`relative w-full overflow-hidden rounded-[8px] border border-[rgba(31,27,22,0.12)] ${
          mode === 'webcam' && isRunning ? 'bg-[#1f1b16]' : 'bg-[#efe9df]'
        } ${compact ? 'aspect-[16/10]' : 'aspect-video'}`}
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
            <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[rgba(31,27,22,0.1)] bg-[#fdfbf7] text-[#5e554a]">
              {mode === 'webcam' ? (
                <Camera className="h-5 w-5" strokeWidth={1.5} />
              ) : (
                <Cpu className="h-5 w-5" strokeWidth={1.5} />
              )}
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-[15px] font-medium text-[#1f1b16]">
                {mode === 'webcam'
                  ? 'Camera ready for posture capture'
                  : 'Simulator ready to stream synthetic landmarks'}
              </p>
              <p className="text-[13px] leading-relaxed text-[#5e554a]">
                {mode === 'webcam'
                  ? 'Position your laptop so head, shoulders, and hips stay in frame. A side angle yields the clearest neck and torso measurements.'
                  : 'Preview all five posture classes with live plumb geometry routed to the Express LSTM backend.'}
              </p>
            </div>
          </div>
        )}

        {isCalibrating && (
          <div className="absolute inset-x-4 bottom-4 flex items-center justify-between rounded-[8px] border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7]/95 px-4 py-2.5 text-[13px] text-[#1f1b16] shadow-[0_8px_24px_rgba(31,27,22,0.08)]">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#16a34a]" strokeWidth={1.5} />
              Hold a comfortable upright posture to record your baseline
            </span>
            <span className="font-mono-tabular font-medium">{calibrationProgress}%</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#dc2626]/25 bg-[#dc2626]/5 px-3 py-2 text-[13px] text-[#dc2626]">
          <div className="flex items-center gap-2">
            <CameraOff className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{errorMsg}</span>
          </div>
          {mode === 'webcam' && !isRunning && (
            <button
              type="button"
              onClick={() => {
                setMode('simulation');
                setErrorMsg(null);
              }}
              className="rounded-[6px] border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] px-2.5 py-1 text-[12px] font-medium text-[#1f1b16] hover:bg-[#efe9df]"
            >
              Switch to Simulator
            </button>
          )}
        </div>
      )}
    </section>
  );
}
