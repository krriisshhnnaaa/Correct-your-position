import fs from 'fs';
import path from 'path';
import * as tf from '@tensorflow/tfjs';
import {
  FeatureVector,
  LabeledSequenceSample,
  POSTURE_CLASSES,
  PostureClass,
  TrainingMetrics,
} from '../types/posture';
import {
  NUM_FEATURES,
  SEQUENCE_LENGTH,
  normalizeFeatureVector,
} from './featureExtractor';
import { ensureDatasetExists } from './datasetGenerator';

const MODELS_DIR = path.resolve(__dirname, '../../models');
const MODEL_FILE = path.join(MODELS_DIR, 'posture-lstm.json');
const METRICS_FILE = path.join(MODELS_DIR, 'training-metrics.json');

interface SerializedModelArtifact {
  modelTopology: tf.io.ModelJSON['modelTopology'];
  format?: string;
  generatedBy?: string;
  convertedBy?: string | null;
  weightSpecs: tf.io.WeightsManifestEntry[];
  weightDataBase64: string;
}

function createJsonFileIOHandler(filePath: string): tf.io.IOHandler {
  return {
    save: async (modelArtifacts: tf.io.ModelArtifacts): Promise<tf.io.SaveResult> => {
      if (!fs.existsSync(MODELS_DIR)) {
        fs.mkdirSync(MODELS_DIR, { recursive: true });
      }
      const weightDataBuf = modelArtifacts.weightData
        ? Buffer.from(modelArtifacts.weightData as ArrayBuffer)
        : Buffer.alloc(0);

      const payload: SerializedModelArtifact = {
        modelTopology: modelArtifacts.modelTopology as tf.io.ModelJSON['modelTopology'],
        format: modelArtifacts.format,
        generatedBy: modelArtifacts.generatedBy,
        convertedBy: modelArtifacts.convertedBy,
        weightSpecs: modelArtifacts.weightSpecs || [],
        weightDataBase64: weightDataBuf.toString('base64'),
      };

      fs.writeFileSync(filePath, JSON.stringify(payload), 'utf-8');
      return {
        modelArtifactsInfo: {
          dateSaved: new Date(),
          modelTopologyType: 'JSON',
        },
      };
    },
    load: async (): Promise<tf.io.ModelArtifacts> => {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as SerializedModelArtifact;
      const buf = Buffer.from(parsed.weightDataBase64, 'base64');
      const weightData = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      return {
        modelTopology: parsed.modelTopology,
        format: parsed.format,
        generatedBy: parsed.generatedBy,
        convertedBy: parsed.convertedBy,
        weightSpecs: parsed.weightSpecs,
        weightData,
      };
    },
  };
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function padOrTrimSequence(seq: FeatureVector[]): FeatureVector[] {
  if (seq.length === SEQUENCE_LENGTH) {
    return seq.map(normalizeFeatureVector);
  }
  if (seq.length > SEQUENCE_LENGTH) {
    return seq.slice(seq.length - SEQUENCE_LENGTH).map(normalizeFeatureVector);
  }
  const first = seq[0] ?? [0, 0, 0, 0, 0];
  const padded: FeatureVector[] = [];
  for (let i = 0; i < SEQUENCE_LENGTH - seq.length; i++) {
    padded.push(normalizeFeatureVector(first));
  }
  for (const frame of seq) {
    padded.push(normalizeFeatureVector(frame));
  }
  return padded;
}

export class PostureLSTMService {
  private model: tf.LayersModel | null = null;
  private metrics: TrainingMetrics | null = null;
  private isTraining = false;

  async initialize(): Promise<void> {
    if (fs.existsSync(MODEL_FILE)) {
      try {
        this.model = await tf.loadLayersModel(createJsonFileIOHandler(MODEL_FILE));
        if (fs.existsSync(METRICS_FILE)) {
          this.metrics = JSON.parse(fs.readFileSync(METRICS_FILE, 'utf-8')) as TrainingMetrics;
        }
        // Warm up model with a dummy prediction
        const warmup = tf.zeros([1, SEQUENCE_LENGTH, NUM_FEATURES]);
        const out = this.model.predict(warmup) as tf.Tensor;
        out.dispose();
        warmup.dispose();
        console.log('[LSTM] Loaded trained model from disk.');
        return;
      } catch (err) {
        console.warn('[LSTM] Failed to load saved model, retraining...', err);
      }
    }

    console.log('[LSTM] No saved model found. Training initial temporal LSTM...');
    await this.trainModel(14);
  }

  private buildArchitecture(): tf.LayersModel {
    const model = tf.sequential();
    model.add(
      tf.layers.lstm({
        units: 24,
        returnSequences: false,
        kernelInitializer: 'glorotUniform',
        recurrentInitializer: 'glorotUniform',
        inputShape: [SEQUENCE_LENGTH, NUM_FEATURES],
      })
    );
    model.add(tf.layers.dropout({ rate: 0.15 }));
    model.add(tf.layers.dense({ units: 16, activation: 'relu' }));
    model.add(tf.layers.dense({ units: POSTURE_CLASSES.length, activation: 'softmax' }));

    model.compile({
      optimizer: tf.train.adam(0.008),
      loss: 'categoricalCrossentropy',
      metrics: ['accuracy'],
    });

    return model;
  }

  getStatus(): {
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
  } {
    return {
      isReady: this.model !== null,
      isTraining: this.isTraining,
      metrics: this.metrics,
      architecture: {
        type: 'Temporal LSTM Classifier (TensorFlow.js)',
        layers: [
          `Input(${SEQUENCE_LENGTH} x ${NUM_FEATURES})`,
          'LSTM(24, glorotUniform)',
          'Dropout(0.15)',
          'Dense(16, relu)',
          `Dense(${POSTURE_CLASSES.length}, softmax)`,
        ],
        sequenceLength: SEQUENCE_LENGTH,
        numFeatures: NUM_FEATURES,
        classes: POSTURE_CLASSES,
      },
    };
  }

  async trainModel(epochs = 14): Promise<TrainingMetrics> {
    if (this.isTraining) {
      throw new Error('Model training is already in progress');
    }

    this.isTraining = true;
    try {
      const dataset: LabeledSequenceSample[] = shuffleInPlace([...ensureDatasetExists()]);
      const splitIdx = Math.max(1, Math.floor(dataset.length * 0.8));
      const trainSamples = dataset.slice(0, splitIdx);
      const valSamples = dataset.slice(splitIdx);

      const xTrainData = trainSamples.map((s) => padOrTrimSequence(s.sequence));
      const yTrainData = trainSamples.map((s) => POSTURE_CLASSES.indexOf(s.label));
      const xValData = valSamples.map((s) => padOrTrimSequence(s.sequence));
      const yValData = valSamples.map((s) => POSTURE_CLASSES.indexOf(s.label));

      const xTrain = tf.tensor3d(xTrainData, [trainSamples.length, SEQUENCE_LENGTH, NUM_FEATURES]);
      const yTrainIdx = tf.tensor1d(yTrainData, 'int32');
      const yTrain = tf.oneHot(yTrainIdx, POSTURE_CLASSES.length);

      const xVal = tf.tensor3d(xValData, [valSamples.length, SEQUENCE_LENGTH, NUM_FEATURES]);
      const yValIdx = tf.tensor1d(yValData, 'int32');
      const yVal = tf.oneHot(yValIdx, POSTURE_CLASSES.length);

      const model = this.buildArchitecture();
      const lossHistory: TrainingMetrics['lossHistory'] = [];

      await model.fit(xTrain, yTrain, {
        epochs,
        batchSize: 64,
        shuffle: true,
        validationData: [xVal, yVal],
        callbacks: {
          onEpochEnd: (epoch, logs) => {
            lossHistory.push({
              epoch: epoch + 1,
              loss: Number((logs?.loss ?? 0).toFixed(4)),
              valLoss: Number((logs?.val_loss ?? 0).toFixed(4)),
              accuracy: Number((logs?.acc ?? logs?.accuracy ?? 0).toFixed(4)),
              valAccuracy: Number((logs?.val_acc ?? logs?.val_accuracy ?? 0).toFixed(4)),
            });
          },
        },
      });

      // Compute confusion matrix on validation split
      const valPredTensor = model.predict(xVal) as tf.Tensor;
      const valPredIndices = Array.from(valPredTensor.argMax(-1).dataSync());
      valPredTensor.dispose();

      const nClasses = POSTURE_CLASSES.length;
      const confusionMatrix: number[][] = Array.from({ length: nClasses }, () =>
        Array(nClasses).fill(0)
      );

      for (let i = 0; i < yValData.length; i++) {
        const actual = yValData[i];
        const predicted = valPredIndices[i];
        if (actual >= 0 && actual < nClasses && predicted >= 0 && predicted < nClasses) {
          confusionMatrix[actual][predicted] += 1;
        }
      }

      const classMetrics = {} as TrainingMetrics['classMetrics'];
      for (let c = 0; c < nClasses; c++) {
        const tp = confusionMatrix[c][c];
        let fp = 0;
        let fn = 0;
        let support = 0;
        for (let r = 0; r < nClasses; r++) {
          support += confusionMatrix[c][r];
          if (r !== c) {
            fp += confusionMatrix[r][c];
            fn += confusionMatrix[c][r];
          }
        }
        const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
        const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
        const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
        classMetrics[POSTURE_CLASSES[c]] = {
          precision: Number(precision.toFixed(3)),
          recall: Number(recall.toFixed(3)),
          f1: Number(f1.toFixed(3)),
          support,
        };
      }

      await model.save(createJsonFileIOHandler(MODEL_FILE));
      if (this.model) {
        this.model.dispose();
      }
      this.model = model;

      const last = lossHistory[lossHistory.length - 1];
      const metrics: TrainingMetrics = {
        trainedAt: new Date().toISOString(),
        epochs,
        sequenceLength: SEQUENCE_LENGTH,
        numFeatures: NUM_FEATURES,
        totalSamples: dataset.length,
        trainSamples: trainSamples.length,
        valSamples: valSamples.length,
        finalLoss: last?.loss ?? 0,
        finalAccuracy: last?.accuracy ?? 0,
        valLoss: last?.valLoss ?? 0,
        valAccuracy: last?.valAccuracy ?? 0,
        lossHistory,
        confusionMatrix,
        classMetrics,
        isReady: true,
      };

      if (!fs.existsSync(MODELS_DIR)) {
        fs.mkdirSync(MODELS_DIR, { recursive: true });
      }
      fs.writeFileSync(METRICS_FILE, JSON.stringify(metrics, null, 2), 'utf-8');
      this.metrics = metrics;

      xTrain.dispose();
      yTrainIdx.dispose();
      yTrain.dispose();
      xVal.dispose();
      yValIdx.dispose();
      yVal.dispose();

      console.log(
        `[LSTM] Training complete. Val accuracy: ${(metrics.valAccuracy * 100).toFixed(1)}%`
      );
      return metrics;
    } finally {
      this.isTraining = false;
    }
  }

  predictSequence(sequence: FeatureVector[]): {
    predictedClass: PostureClass;
    confidence: number;
    probabilities: Record<PostureClass, number>;
  } {
    if (!this.model) {
      throw new Error('LSTM model is not initialized yet');
    }

    const padded = padOrTrimSequence(sequence);
    const probsArray = tf.tidy(() => {
      const input = tf.tensor3d([padded], [1, SEQUENCE_LENGTH, NUM_FEATURES]);
      const output = this.model!.predict(input) as tf.Tensor;
      return Array.from(output.dataSync());
    });

    const probabilities = {} as Record<PostureClass, number>;
    let bestIdx = 0;
    let bestProb = -1;

    POSTURE_CLASSES.forEach((cls, idx) => {
      const p = Number((probsArray[idx] ?? 0).toFixed(4));
      probabilities[cls] = p;
      if (p > bestProb) {
        bestProb = p;
        bestIdx = idx;
      }
    });

    return {
      predictedClass: POSTURE_CLASSES[bestIdx],
      confidence: Number(bestProb.toFixed(4)),
      probabilities,
    };
  }
}

export const lstmService = new PostureLSTMService();
