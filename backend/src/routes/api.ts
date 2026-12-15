import { Router, Request, Response } from 'express';
import {
  FeatureVector,
  POSTURE_CLASSES,
  PoseLandmark,
  PostureClass,
} from '../types/posture';
import {
  SEQUENCE_LENGTH,
  extractFeaturesFromLandmarks,
  featuresToVector,
  subtractBaseline,
} from '../modules/featureExtractor';
import {
  appendRecordedSample,
  deleteSampleById,
  getDatasetSummary,
} from '../modules/datasetGenerator';
import { lstmService } from '../modules/lstmModel';
import { postureMonitor } from '../modules/postureMonitor';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  const modelStatus = lstmService.getStatus();
  res.json({
    status: 'ok',
    service: 'AI-Based Smart Posture Monitoring & Correction API',
    architecture: {
      poseEstimation: 'MediaPipe PoseLandmarker (pretrained CNN)',
      featureEngineering: 'Geometric 5-feature baseline-relative vector',
      temporalClassifier: modelStatus.architecture.type,
    },
    modelReady: modelStatus.isReady,
    isTraining: modelStatus.isTraining,
    timestamp: new Date().toISOString(),
  });
});

router.post('/posture/analyze', (req: Request, res: Response) => {
  try {
    const { sessionId = 'default-session', landmarks, timestampMs } = req.body as {
      sessionId?: string;
      landmarks?: PoseLandmark[];
      timestampMs?: number;
    };

    if (!Array.isArray(landmarks) || landmarks.length < 25) {
      res.status(400).json({
        error: 'Invalid landmarks payload: expected array of at least 25 pose landmarks',
      });
      return;
    }

    const prediction = postureMonitor.analyzeFrame(sessionId, landmarks, timestampMs);
    res.json(prediction);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to analyze posture frame',
    });
  }
});

router.post('/posture/predict-sequence', (req: Request, res: Response) => {
  try {
    const { sequence } = req.body as { sequence?: FeatureVector[] };
    if (!Array.isArray(sequence) || sequence.length === 0) {
      res.status(400).json({ error: 'Expected non-empty feature sequence' });
      return;
    }
    const result = lstmService.predictSequence(sequence);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to predict sequence',
    });
  }
});

router.get('/calibration', (_req: Request, res: Response) => {
  res.json(postureMonitor.getCalibration());
});

router.post('/calibration', (req: Request, res: Response) => {
  try {
    const { landmarkFrames, userName, viewMode } = req.body as {
      landmarkFrames?: PoseLandmark[][];
      userName?: string;
      viewMode?: 'auto' | 'side' | 'front';
    };

    if (!Array.isArray(landmarkFrames) || landmarkFrames.length === 0) {
      res.status(400).json({ error: 'Expected non-empty landmarkFrames array' });
      return;
    }

    const baseline = postureMonitor.calibrateFromLandmarks(landmarkFrames, userName, viewMode);
    res.json(baseline);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Calibration failed',
    });
  }
});

router.delete('/calibration', (_req: Request, res: Response) => {
  res.json(postureMonitor.resetCalibration());
});

router.post('/sessions/:sessionId/end', (req: Request, res: Response) => {
  const sessionId = String(req.params.sessionId);
  const summary = postureMonitor.endSession(sessionId);
  if (!summary) {
    res.json({ saved: false, message: 'No frames recorded for this session' });
    return;
  }
  res.json({ saved: true, summary });
});

router.get('/sessions', (_req: Request, res: Response) => {
  res.json({ sessions: postureMonitor.getSessions() });
});

router.get('/history/daily', (_req: Request, res: Response) => {
  res.json({ daily: postureMonitor.getDailyHistory() });
});

router.get('/dataset', (_req: Request, res: Response) => {
  res.json(getDatasetSummary());
});

router.post('/dataset/record', (req: Request, res: Response) => {
  try {
    const { label, landmarksSequence, featureSequence, notes } = req.body as {
      label?: PostureClass;
      landmarksSequence?: PoseLandmark[][];
      featureSequence?: FeatureVector[];
      notes?: string;
    };

    if (!label || !POSTURE_CLASSES.includes(label)) {
      res.status(400).json({
        error: `Invalid label. Must be one of: ${POSTURE_CLASSES.join(', ')}`,
      });
      return;
    }

    let sequence: FeatureVector[] = [];
    const baseline = postureMonitor.getCalibration().features;
    const settings = postureMonitor.getSettings();

    if (Array.isArray(landmarksSequence) && landmarksSequence.length > 0) {
      sequence = landmarksSequence
        .filter((lm) => Array.isArray(lm) && lm.length >= 25)
        .map((lm) => {
          const { features } = extractFeaturesFromLandmarks(lm, settings.viewMode);
          return featuresToVector(subtractBaseline(features, baseline));
        });
    } else if (Array.isArray(featureSequence) && featureSequence.length > 0) {
      sequence = featureSequence;
    }

    if (sequence.length < 5) {
      res.status(400).json({
        error: `Recorded sequence must contain at least 5 valid frames (recommended ${SEQUENCE_LENGTH})`,
      });
      return;
    }

    const trimmed =
      sequence.length > SEQUENCE_LENGTH
        ? sequence.slice(sequence.length - SEQUENCE_LENGTH)
        : sequence;

    const sample = appendRecordedSample(label, trimmed, notes);
    res.status(201).json({ sample, summary: getDatasetSummary() });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to record sample',
    });
  }
});

router.delete('/dataset/:id', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const removed = deleteSampleById(id);
  if (!removed) {
    res.status(404).json({ error: 'Sample not found' });
    return;
  }
  res.json({ deleted: true, summary: getDatasetSummary() });
});

router.get('/model/status', (_req: Request, res: Response) => {
  res.json(lstmService.getStatus());
});

router.post('/model/train', async (req: Request, res: Response) => {
  try {
    const epochsRaw = Number(req.body?.epochs ?? 14);
    const epochs = Math.min(50, Math.max(5, Number.isFinite(epochsRaw) ? epochsRaw : 14));
    const metrics = await lstmService.trainModel(epochs);
    res.json({ status: 'trained', metrics });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Model training failed',
    });
  }
});

router.get('/settings', (_req: Request, res: Response) => {
  res.json(postureMonitor.getSettings());
});

router.put('/settings', (req: Request, res: Response) => {
  const updated = postureMonitor.updateSettings(req.body ?? {});
  res.json(updated);
});

export default router;
