import fs from 'fs';
import path from 'path';
import {
  CalibrationBaseline,
  DailyPostureStat,
  FeatureVector,
  POSTURE_LABELS,
  PoseLandmark,
  PostureClass,
  PostureFeatures,
  PosturePrediction,
  PostureSessionSummary,
  SystemSettings,
} from '../types/posture';
import {
  DEFAULT_BASELINE_FEATURES,
  SEQUENCE_LENGTH,
  averageFeatures,
  computeDeviationScore,
  extractFeaturesFromLandmarks,
  featuresToVector,
  subtractBaseline,
} from './featureExtractor';
import { lstmService } from './lstmModel';

const DATA_DIR = path.resolve(__dirname, '../../data');
const CALIBRATION_FILE = path.join(DATA_DIR, 'calibration.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_SETTINGS: SystemSettings = {
  reminderThresholdSec: 8,
  reminderCooldownSec: 20,
  sequenceLength: SEQUENCE_LENGTH,
  viewMode: 'auto',
  audioAlertsEnabled: true,
  browserNotificationsEnabled: false,
  sensitivity: 'medium',
};

const DEFAULT_CALIBRATION: CalibrationBaseline = {
  id: 'default',
  userName: 'Default User',
  viewMode: 'auto',
  features: { ...DEFAULT_BASELINE_FEATURES },
  sampleCount: 0,
  calibratedAt: new Date().toISOString(),
};

interface ActiveSessionState {
  id: string;
  startedAtMs: number;
  lastFrameAtMs: number;
  poorStartedAtMs: number | null;
  lastReminderAtMs: number | null;
  goodPostureSec: number;
  poorPostureSec: number;
  remindersTriggered: number;
  classCounts: Record<PostureClass, number>;
  headInclinationSum: number;
  torsoInclinationSum: number;
  frameCount: number;
  window: FeatureVector[];
}

function createEmptyCounts(): Record<PostureClass, number> {
  return {
    normal: 0,
    forward_head: 0,
    slouching: 0,
    shoulder_imbalance: 0,
    leaning: 0,
  };
}

function readJsonOrDefault<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(filePath: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

const REMINDER_MESSAGES: Record<Exclude<PostureClass, 'normal'>, string> = {
  forward_head:
    'Forward head posture detected for an extended period. Gently tuck your chin and align your ears over your shoulders.',
  slouching:
    'Sustained slouching detected. Sit back into your chair, lift your chest slightly, and relax your shoulders.',
  shoulder_imbalance:
    'Persistent shoulder imbalance detected. Level both shoulders and check your armrest or desk height.',
  leaning:
    'Excessive side leaning detected. Center your weight evenly across both hips.',
};

export class PostureMonitorService {
  private settings: SystemSettings;
  private calibration: CalibrationBaseline;
  private sessionsHistory: PostureSessionSummary[];
  private activeSessions = new Map<string, ActiveSessionState>();

  constructor() {
    this.settings = readJsonOrDefault<SystemSettings>(SETTINGS_FILE, { ...DEFAULT_SETTINGS });
    this.calibration = readJsonOrDefault<CalibrationBaseline>(CALIBRATION_FILE, {
      ...DEFAULT_CALIBRATION,
    });
    this.sessionsHistory = readJsonOrDefault<PostureSessionSummary[]>(SESSIONS_FILE, []);
  }

  getSettings(): SystemSettings {
    return this.settings;
  }

  updateSettings(patch: Partial<SystemSettings>): SystemSettings {
    this.settings = {
      ...this.settings,
      ...patch,
      sequenceLength: SEQUENCE_LENGTH,
    };
    writeJson(SETTINGS_FILE, this.settings);
    return this.settings;
  }

  getCalibration(): CalibrationBaseline {
    return this.calibration;
  }

  calibrateFromLandmarks(
    landmarkFrames: PoseLandmark[][],
    userName = 'Primary User',
    viewMode = this.settings.viewMode
  ): CalibrationBaseline {
    const extracted: PostureFeatures[] = [];
    let lastView: 'side' | 'front' = 'side';

    for (const landmarks of landmarkFrames) {
      if (landmarks && landmarks.length >= 25) {
        const res = extractFeaturesFromLandmarks(landmarks, viewMode);
        extracted.push(res.features);
        lastView = res.detectedView;
      }
    }

    if (extracted.length === 0) {
      throw new Error('No valid pose landmark frames provided for calibration');
    }

    const avg = averageFeatures(extracted);
    this.calibration = {
      id: `cal_${Date.now()}`,
      userName,
      viewMode: viewMode === 'auto' ? lastView : viewMode,
      features: avg,
      sampleCount: extracted.length,
      calibratedAt: new Date().toISOString(),
    };
    writeJson(CALIBRATION_FILE, this.calibration);
    return this.calibration;
  }

  resetCalibration(): CalibrationBaseline {
    this.calibration = {
      ...DEFAULT_CALIBRATION,
      calibratedAt: new Date().toISOString(),
    };
    writeJson(CALIBRATION_FILE, this.calibration);
    return this.calibration;
  }

  private getOrCreateSession(sessionId: string): ActiveSessionState {
    let session = this.activeSessions.get(sessionId);
    if (!session) {
      const now = Date.now();
      session = {
        id: sessionId,
        startedAtMs: now,
        lastFrameAtMs: now,
        poorStartedAtMs: null,
        lastReminderAtMs: null,
        goodPostureSec: 0,
        poorPostureSec: 0,
        remindersTriggered: 0,
        classCounts: createEmptyCounts(),
        headInclinationSum: 0,
        torsoInclinationSum: 0,
        frameCount: 0,
        window: [],
      };
      this.activeSessions.set(sessionId, session);
    }
    return session;
  }

  analyzeFrame(
    sessionId: string,
    landmarks: PoseLandmark[],
    timestampMs = Date.now()
  ): PosturePrediction {
    const session = this.getOrCreateSession(sessionId);
    const { features: rawFeatures, detectedView } = extractFeaturesFromLandmarks(
      landmarks,
      this.settings.viewMode
    );
    const relativeFeatures = subtractBaseline(rawFeatures, this.calibration.features);

    // Sensitivity adjustment scales relative deviation before LSTM inference
    const sensitivityGain =
      this.settings.sensitivity === 'high'
        ? 1.25
        : this.settings.sensitivity === 'low'
        ? 0.8
        : 1.0;

    const scaledVec = featuresToVector(relativeFeatures).map(
      (v) => v * sensitivityGain
    ) as FeatureVector;

    session.window.push(scaledVec);
    if (session.window.length > SEQUENCE_LENGTH) {
      session.window.shift();
    }

    const lstmResult = lstmService.predictSequence(session.window);
    const deviationScore = computeDeviationScore(relativeFeatures);

    // Update temporal duration tracking
    const deltaSec = Math.min(2.0, Math.max(0.05, (timestampMs - session.lastFrameAtMs) / 1000));
    session.lastFrameAtMs = timestampMs;

    const isPoorPosture = lstmResult.predictedClass !== 'normal';
    session.frameCount += 1;
    session.headInclinationSum += rawFeatures.headInclination;
    session.torsoInclinationSum += rawFeatures.torsoInclination;
    session.classCounts[lstmResult.predictedClass] += 1;

    if (isPoorPosture) {
      session.poorPostureSec += deltaSec;
      if (session.poorStartedAtMs === null) {
        session.poorStartedAtMs = timestampMs;
      }
    } else {
      session.goodPostureSec += deltaSec;
      session.poorStartedAtMs = null;
    }

    const poorPostureDurationSec =
      session.poorStartedAtMs !== null
        ? Number(((timestampMs - session.poorStartedAtMs) / 1000).toFixed(1))
        : 0;

    let shouldRemind = false;
    let reminderMessage: string | null = null;

    if (
      isPoorPosture &&
      poorPostureDurationSec >= this.settings.reminderThresholdSec &&
      (session.lastReminderAtMs === null ||
        (timestampMs - session.lastReminderAtMs) / 1000 >= this.settings.reminderCooldownSec)
    ) {
      shouldRemind = true;
      session.lastReminderAtMs = timestampMs;
      session.remindersTriggered += 1;
      const cls = lstmResult.predictedClass as Exclude<PostureClass, 'normal'>;
      reminderMessage = REMINDER_MESSAGES[cls];
    }

    return {
      predictedClass: lstmResult.predictedClass,
      label: POSTURE_LABELS[lstmResult.predictedClass],
      confidence: lstmResult.confidence,
      probabilities: lstmResult.probabilities,
      isPoorPosture,
      deviationScore,
      poorPostureDurationSec,
      shouldRemind,
      reminderMessage,
      windowFillRatio: Number((session.window.length / SEQUENCE_LENGTH).toFixed(2)),
      rawFeatures,
      relativeFeatures,
      detectedView,
      timestamp: new Date(timestampMs).toISOString(),
    };
  }

  getActiveSessionWindow(sessionId: string): FeatureVector[] {
    return this.activeSessions.get(sessionId)?.window ?? [];
  }

  endSession(sessionId: string): PostureSessionSummary | null {
    const session = this.activeSessions.get(sessionId);
    if (!session || session.frameCount === 0) {
      this.activeSessions.delete(sessionId);
      return null;
    }

    const totalSec = Math.max(1, Math.round(session.goodPostureSec + session.poorPostureSec));
    const postureScore = Math.round((session.goodPostureSec / totalSec) * 100);

    const summary: PostureSessionSummary = {
      id: session.id,
      startedAt: new Date(session.startedAtMs).toISOString(),
      endedAt: new Date().toISOString(),
      durationSec: totalSec,
      goodPostureSec: Math.round(session.goodPostureSec),
      poorPostureSec: Math.round(session.poorPostureSec),
      remindersTriggered: session.remindersTriggered,
      classCounts: session.classCounts,
      avgHeadInclination: Number((session.headInclinationSum / session.frameCount).toFixed(1)),
      avgTorsoInclination: Number((session.torsoInclinationSum / session.frameCount).toFixed(1)),
      postureScore,
    };

    this.sessionsHistory.unshift(summary);
    this.sessionsHistory = this.sessionsHistory.slice(0, 100);
    writeJson(SESSIONS_FILE, this.sessionsHistory);
    this.activeSessions.delete(sessionId);
    return summary;
  }

  getSessions(): PostureSessionSummary[] {
    return this.sessionsHistory;
  }

  getDailyHistory(): DailyPostureStat[] {
    const byDate = new Map<
      string,
      {
        totalMonitoredSec: number;
        goodPostureSec: number;
        poorPostureSec: number;
        remindersTriggered: number;
        scoreSum: number;
        sessionCount: number;
        deviationCounts: Record<Exclude<PostureClass, 'normal'>, number>;
      }
    >();

    for (const s of this.sessionsHistory) {
      const date = s.startedAt.slice(0, 10);
      const entry = byDate.get(date) ?? {
        totalMonitoredSec: 0,
        goodPostureSec: 0,
        poorPostureSec: 0,
        remindersTriggered: 0,
        scoreSum: 0,
        sessionCount: 0,
        deviationCounts: {
          forward_head: 0,
          slouching: 0,
          shoulder_imbalance: 0,
          leaning: 0,
        },
      };

      entry.totalMonitoredSec += s.durationSec;
      entry.goodPostureSec += s.goodPostureSec;
      entry.poorPostureSec += s.poorPostureSec;
      entry.remindersTriggered += s.remindersTriggered;
      entry.scoreSum += s.postureScore;
      entry.sessionCount += 1;

      (['forward_head', 'slouching', 'shoulder_imbalance', 'leaning'] as const).forEach((cls) => {
        entry.deviationCounts[cls] += s.classCounts[cls] ?? 0;
      });

      byDate.set(date, entry);
    }

    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, stats]) => {
        let dominantDeviation: PostureClass | null = null;
        let maxCount = 0;
        (Object.entries(stats.deviationCounts) as Array<[PostureClass, number]>).forEach(
          ([cls, count]) => {
            if (count > maxCount) {
              maxCount = count;
              dominantDeviation = cls;
            }
          }
        );

        return {
          date,
          totalMonitoredSec: stats.totalMonitoredSec,
          goodPostureSec: stats.goodPostureSec,
          poorPostureSec: stats.poorPostureSec,
          remindersTriggered: stats.remindersTriggered,
          averageScore: Math.round(stats.scoreSum / Math.max(1, stats.sessionCount)),
          dominantDeviation,
        };
      });
  }
}

export const postureMonitor = new PostureMonitorService();
