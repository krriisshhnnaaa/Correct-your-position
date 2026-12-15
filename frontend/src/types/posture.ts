export type PostureClass =
  | 'normal'
  | 'forward_head'
  | 'slouching'
  | 'shoulder_imbalance'
  | 'leaning';

export const POSTURE_CLASSES: PostureClass[] = [
  'normal',
  'forward_head',
  'slouching',
  'shoulder_imbalance',
  'leaning',
];

export const POSTURE_LABELS: Record<PostureClass, string> = {
  normal: 'Normal Posture',
  forward_head: 'Forward Head Posture',
  slouching: 'Slouching',
  shoulder_imbalance: 'Shoulder Imbalance',
  leaning: 'Excessive Leaning',
};

export interface PoseLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PostureFeatures {
  headInclination: number;
  torsoInclination: number;
  shoulderTilt: number;
  headShoulderDistance: number;
  bodyLean: number;
}

export type CameraViewMode = 'auto' | 'side' | 'front';

export interface CalibrationBaseline {
  id: string;
  userName: string;
  viewMode: CameraViewMode;
  features: PostureFeatures;
  sampleCount: number;
  calibratedAt: string;
}

export interface PosturePrediction {
  predictedClass: PostureClass;
  label: string;
  confidence: number;
  probabilities: Record<PostureClass, number>;
  isPoorPosture: boolean;
  deviationScore: number;
  poorPostureDurationSec: number;
  shouldRemind: boolean;
  reminderMessage: string | null;
  windowFillRatio: number;
  rawFeatures: PostureFeatures;
  relativeFeatures: PostureFeatures;
  detectedView: 'side' | 'front';
  timestamp: string;
}

export interface DatasetSummary {
  totalSamples: number;
  sequenceLength: number;
  numFeatures: number;
  counts: Record<PostureClass, { total: number; synthetic: number; recorded: number }>;
  recentRecorded: Array<{
    id: string;
    label: PostureClass;
    source: 'synthetic' | 'recorded';
    createdAt: string;
    notes?: string;
  }>;
}

export interface TrainingMetrics {
  trainedAt: string;
  epochs: number;
  sequenceLength: number;
  numFeatures: number;
  totalSamples: number;
  trainSamples: number;
  valSamples: number;
  finalLoss: number;
  finalAccuracy: number;
  valLoss: number;
  valAccuracy: number;
  lossHistory: Array<{
    epoch: number;
    loss: number;
    valLoss: number;
    accuracy: number;
    valAccuracy: number;
  }>;
  confusionMatrix: number[][];
  classMetrics: Record<PostureClass, { precision: number; recall: number; f1: number; support: number }>;
  isReady: boolean;
}

export interface ModelStatus {
  isReady: boolean;
  isTraining: boolean;
  metrics: TrainingMetrics | null;
  architecture: {
    type: string;
    layers: string[];
    sequenceLength: number;
    numFeatures: number;
    classes: PostureClass[];
  };
}

export interface PostureSessionSummary {
  id: string;
  startedAt: string;
  endedAt: string | null;
  durationSec: number;
  goodPostureSec: number;
  poorPostureSec: number;
  remindersTriggered: number;
  classCounts: Record<PostureClass, number>;
  avgHeadInclination: number;
  avgTorsoInclination: number;
  postureScore: number;
}

export interface DailyPostureStat {
  date: string;
  totalMonitoredSec: number;
  goodPostureSec: number;
  poorPostureSec: number;
  remindersTriggered: number;
  averageScore: number;
  dominantDeviation: PostureClass | null;
}

export interface SystemSettings {
  reminderThresholdSec: number;
  reminderCooldownSec: number;
  sequenceLength: number;
  viewMode: CameraViewMode;
  audioAlertsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  sensitivity: 'low' | 'medium' | 'high';
}
