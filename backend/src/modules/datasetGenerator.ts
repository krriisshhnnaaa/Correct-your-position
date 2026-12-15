import fs from 'fs';
import path from 'path';
import {
  FeatureVector,
  LabeledSequenceSample,
  POSTURE_CLASSES,
  PostureClass,
} from '../types/posture';
import { SEQUENCE_LENGTH } from './featureExtractor';

const DATA_DIR = path.resolve(__dirname, '../../data');
const DATASET_FILE = path.join(DATA_DIR, 'dataset.json');

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function gaussianNoise(std: number): number {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * std;
}

/**
 * Generates a realistic temporal sequence of length T=30 in baseline-relative feature space:
 * [headInclinationDelta, torsoInclinationDelta, shoulderTiltDelta, headShoulderDistDelta, bodyLeanDelta]
 * Models both steady deviations and gradual drift (as illustrated in agy.info Section 4).
 */
export function generateSyntheticSequence(label: PostureClass): FeatureVector[] {
  const seq: FeatureVector[] = [];
  const rampStart = Math.floor(randRange(0, 10));
  const rampDuration = randRange(8, 18);
  const sign = Math.random() < 0.5 ? -1 : 1;

  // Target magnitudes for each posture class
  const headTarget = randRange(16, 32);
  const torsoTarget = randRange(13, 28);
  const shoulderTarget = sign * randRange(8, 18);
  const distTarget = randRange(0.14, 0.34);
  const leanTarget = sign * randRange(10, 24);

  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    // Temporal progression factor (0 -> 1)
    const progress =
      t <= rampStart
        ? 0.15
        : Math.min(1, 0.15 + 0.85 * ((t - rampStart) / rampDuration));

    let f: FeatureVector;
    switch (label) {
      case 'normal': {
        // Natural micro-sway around calibrated baseline (0,0,0,0,0)
        const sway = Math.sin(t * 0.25) * 1.4;
        f = [
          sway + gaussianNoise(2.2),
          sway * 0.6 + gaussianNoise(1.8),
          gaussianNoise(1.6),
          gaussianNoise(0.025),
          gaussianNoise(1.8),
        ];
        break;
      }
      case 'forward_head': {
        // Head juts forward while torso stays relatively upright
        f = [
          headTarget * progress + gaussianNoise(2.0),
          randRange(1, 5) * progress + gaussianNoise(1.5),
          gaussianNoise(1.8),
          distTarget * progress + gaussianNoise(0.025),
          gaussianNoise(1.8),
        ];
        break;
      }
      case 'slouching': {
        // Upper torso pitches forward/curves; head follows moderately
        f = [
          randRange(8, 16) * progress + gaussianNoise(2.2),
          torsoTarget * progress + gaussianNoise(2.0),
          gaussianNoise(2.0),
          randRange(0.06, 0.14) * progress + gaussianNoise(0.02),
          gaussianNoise(2.2),
        ];
        break;
      }
      case 'shoulder_imbalance': {
        // One shoulder elevated relative to the other without large lateral torso lean
        f = [
          gaussianNoise(2.4),
          gaussianNoise(2.0),
          shoulderTarget * progress + gaussianNoise(1.5),
          gaussianNoise(0.025),
          sign * randRange(1, 4) * progress + gaussianNoise(1.6),
        ];
        break;
      }
      case 'leaning': {
        // Entire upper body leans laterally to left or right
        f = [
          gaussianNoise(2.5),
          randRange(0, 6) * progress + gaussianNoise(2.0),
          sign * randRange(2, 6) * progress + gaussianNoise(1.8),
          gaussianNoise(0.025),
          leanTarget * progress + gaussianNoise(1.8),
        ];
        break;
      }
    }

    seq.push([
      Number(f[0].toFixed(3)),
      Number(f[1].toFixed(3)),
      Number(f[2].toFixed(3)),
      Number(f[3].toFixed(4)),
      Number(f[4].toFixed(3)),
    ]);
  }

  return seq;
}

export function buildDefaultDataset(samplesPerClass = 70): LabeledSequenceSample[] {
  const samples: LabeledSequenceSample[] = [];
  const now = new Date().toISOString();

  for (const label of POSTURE_CLASSES) {
    for (let i = 0; i < samplesPerClass; i++) {
      samples.push({
        id: `syn_${label}_${i + 1}`,
        label,
        source: 'synthetic',
        sequence: generateSyntheticSequence(label),
        createdAt: now,
        notes: 'Biomechanical temporal sequence (baseline-relative)',
      });
    }
  }

  return samples;
}

export function ensureDatasetExists(): LabeledSequenceSample[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATASET_FILE)) {
    const initial = buildDefaultDataset(70);
    fs.writeFileSync(DATASET_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATASET_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as LabeledSequenceSample[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = buildDefaultDataset(70);
      fs.writeFileSync(DATASET_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    return parsed;
  } catch {
    const initial = buildDefaultDataset(70);
    fs.writeFileSync(DATASET_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

export function saveDataset(samples: LabeledSequenceSample[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATASET_FILE, JSON.stringify(samples, null, 2), 'utf-8');
}

export function appendRecordedSample(
  label: PostureClass,
  sequence: FeatureVector[],
  notes?: string
): LabeledSequenceSample {
  const dataset = ensureDatasetExists();
  const sample: LabeledSequenceSample = {
    id: `rec_${label}_${Date.now()}`,
    label,
    source: 'recorded',
    sequence,
    createdAt: new Date().toISOString(),
    notes: notes || 'Live webcam posture recording',
  };
  dataset.push(sample);
  saveDataset(dataset);
  return sample;
}

export function deleteSampleById(id: string): boolean {
  const dataset = ensureDatasetExists();
  const next = dataset.filter((s) => s.id !== id);
  if (next.length === dataset.length) return false;
  saveDataset(next);
  return true;
}

export function getDatasetSummary() {
  const dataset = ensureDatasetExists();
  const counts: Record<PostureClass, { total: number; synthetic: number; recorded: number }> = {
    normal: { total: 0, synthetic: 0, recorded: 0 },
    forward_head: { total: 0, synthetic: 0, recorded: 0 },
    slouching: { total: 0, synthetic: 0, recorded: 0 },
    shoulder_imbalance: { total: 0, synthetic: 0, recorded: 0 },
    leaning: { total: 0, synthetic: 0, recorded: 0 },
  };

  for (const item of dataset) {
    if (!counts[item.label]) continue;
    counts[item.label].total += 1;
    if (item.source === 'recorded') {
      counts[item.label].recorded += 1;
    } else {
      counts[item.label].synthetic += 1;
    }
  }

  return {
    totalSamples: dataset.length,
    sequenceLength: SEQUENCE_LENGTH,
    numFeatures: 5,
    counts,
    recentRecorded: dataset
      .filter((s) => s.source === 'recorded')
      .slice(-20)
      .reverse()
      .map(({ id, label, source, createdAt, notes }) => ({
        id,
        label,
        source,
        createdAt,
        notes,
      })),
  };
}
