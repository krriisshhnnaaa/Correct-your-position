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
  headInclination: number;      // degrees (forward/neck tilt)
  torsoInclination: number;     // degrees (upper-body/slouch angle)
  shoulderTilt: number;         // degrees (left vs right shoulder height diff)
  headShoulderDistance: number; // normalized ratio relative to torso length
  bodyLean: number;             // degrees (lateral side-to-side lean)
}

export type FeatureVector = [number, number, number, number, number];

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
  deviationScore: number; // 0-100 severity metric
  poorPostureDurationSec: number;
  shouldRemind: boolean;
  reminderMessage: string | null;
  windowFillRatio: number; // 0-1 (frames / SEQUENCE_LENGTH)
  rawFeatures: PostureFeatures;
  relativeFeatures: PostureFeatures;
  detectedView: 'side' | 'front';
  timestamp: string;
}

export interface LabeledSequenceSample {
  id: string;
  label: PostureClass;
  source: 'synthetic' | 'recorded';
  sequence: FeatureVector[]; // length = SEQUENCE_LENGTH (30)
  createdAt: string;
  notes?: string;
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
  lossHistory: Array<{ epoch: number; loss: number; valLoss: number; accuracy: number; valAccuracy: number }>;
  confusionMatrix: number[][]; // 5x5 matrix ordered by POSTURE_CLASSES
  classMetrics: Record<PostureClass, { precision: number; recall: number; f1: number; support: number }>;
  isReady: boolean;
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
  postureScore: number; // 0-100
}

export interface DailyPostureStat {
  date: string; // YYYY-MM-DD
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
