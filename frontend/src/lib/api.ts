import {
  CalibrationBaseline,
  DailyPostureStat,
  DatasetSummary,
  ModelStatus,
  PoseLandmark,
  PostureClass,
  PosturePrediction,
  PostureSessionSummary,
  SystemSettings,
  TrainingMetrics,
} from '@/types/posture';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '/backend-api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API request failed (${res.status})`);
  }

  return res.json() as Promise<T>;
}

export const postureApi = {
  getHealth: () =>
    request<{
      status: string;
      modelReady: boolean;
      isTraining: boolean;
      architecture: Record<string, string>;
    }>('/health'),

  analyzeFrame: (sessionId: string, landmarks: PoseLandmark[], timestampMs = Date.now()) =>
    request<PosturePrediction>('/posture/analyze', {
      method: 'POST',
      body: JSON.stringify({ sessionId, landmarks, timestampMs }),
    }),

  getCalibration: () => request<CalibrationBaseline>('/calibration'),

  calibrate: (
    landmarkFrames: PoseLandmark[][],
    userName = 'Primary User',
    viewMode?: 'auto' | 'side' | 'front'
  ) =>
    request<CalibrationBaseline>('/calibration', {
      method: 'POST',
      body: JSON.stringify({ landmarkFrames, userName, viewMode }),
    }),

  resetCalibration: () =>
    request<CalibrationBaseline>('/calibration', {
      method: 'DELETE',
    }),

  endSession: (sessionId: string) =>
    request<{ saved: boolean; summary?: PostureSessionSummary }>(
      `/sessions/${encodeURIComponent(sessionId)}/end`,
      { method: 'POST' }
    ),

  getSessions: () => request<{ sessions: PostureSessionSummary[] }>('/sessions'),

  getDailyHistory: () => request<{ daily: DailyPostureStat[] }>('/history/daily'),

  getDataset: () => request<DatasetSummary>('/dataset'),

  recordSequence: (label: PostureClass, landmarksSequence: PoseLandmark[][], notes?: string) =>
    request<{ sample: { id: string }; summary: DatasetSummary }>('/dataset/record', {
      method: 'POST',
      body: JSON.stringify({ label, landmarksSequence, notes }),
    }),

  deleteSample: (id: string) =>
    request<{ deleted: boolean; summary: DatasetSummary }>(
      `/dataset/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  getModelStatus: () => request<ModelStatus>('/model/status'),

  trainModel: (epochs = 14) =>
    request<{ status: string; metrics: TrainingMetrics }>('/model/train', {
      method: 'POST',
      body: JSON.stringify({ epochs }),
    }),

  getSettings: () => request<SystemSettings>('/settings'),

  updateSettings: (patch: Partial<SystemSettings>) =>
    request<SystemSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
};
