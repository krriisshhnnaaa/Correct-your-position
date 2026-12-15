import {
  CameraViewMode,
  FeatureVector,
  PoseLandmark,
  PostureFeatures,
} from '../types/posture';

export const SEQUENCE_LENGTH = 30;
export const NUM_FEATURES = 5;

// Feature scaling divisors so all 5 features sit in roughly [-2, 2] for LSTM stability
export const FEATURE_SCALES: FeatureVector = [25, 25, 15, 0.35, 20];

export const DEFAULT_BASELINE_FEATURES: PostureFeatures = {
  headInclination: 10,
  torsoInclination: 4,
  shoulderTilt: 0,
  headShoulderDistance: 0.18,
  bodyLean: 0,
};

function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function midpoint(a: PoseLandmark, b: PoseLandmark): PoseLandmark {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1),
  };
}

function pickVisibleEar(
  leftEar: PoseLandmark,
  rightEar: PoseLandmark,
  nose: PoseLandmark
): PoseLandmark {
  const lv = leftEar.visibility ?? 1;
  const rv = rightEar.visibility ?? 1;
  if (lv < 0.3 && rv < 0.3) return nose;
  if (lv > rv + 0.2) return leftEar;
  if (rv > lv + 0.2) return rightEar;
  return midpoint(leftEar, rightEar);
}

/**
 * Extracts posture-specific geometric features from MediaPipe's 33 pose landmarks.
 * Feature vector order matches agy.info:
 * [head_inclination, torso_inclination, shoulder_tilt, head_shoulder_distance, body_lean]
 */
export function extractFeaturesFromLandmarks(
  landmarks: PoseLandmark[],
  viewMode: CameraViewMode = 'auto'
): { features: PostureFeatures; detectedView: 'side' | 'front' } {
  if (!landmarks || landmarks.length < 25) {
    throw new Error('Expected at least 25 MediaPipe pose landmarks');
  }

  const nose = landmarks[0];
  const leftEar = landmarks[7];
  const rightEar = landmarks[8];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];

  const shoulderMid = midpoint(leftShoulder, rightShoulder);
  const hipMid = midpoint(leftHip, rightHip);
  const earRef = pickVisibleEar(leftEar, rightEar, nose);

  const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x);
  const torsoHeight = Math.max(Math.abs(hipMid.y - shoulderMid.y), 0.05);
  const torsoLength = Math.max(
    Math.hypot(shoulderMid.x - hipMid.x, hipMid.y - shoulderMid.y),
    0.08
  );

  // Determine camera perspective automatically when viewMode is 'auto'
  let detectedView: 'side' | 'front';
  if (viewMode === 'side' || viewMode === 'front') {
    detectedView = viewMode;
  } else {
    const profileRatio = shoulderWidth / torsoHeight;
    detectedView = profileRatio < 0.42 ? 'side' : 'front';
  }

  let headInclination = 0;
  let torsoInclination = 0;
  let headShoulderDistance = 0;

  if (detectedView === 'side') {
    // Facing sign: +1 if nose is to the right of ear, -1 if to the left
    const facingSign = nose.x >= earRef.x ? 1 : -1;
    const headDx = (earRef.x - shoulderMid.x) * facingSign;
    const headDy = Math.max(shoulderMid.y - earRef.y, 0.02);
    headInclination = clamp(radToDeg(Math.atan2(headDx, headDy)), -30, 75);

    const torsoDx = (shoulderMid.x - hipMid.x) * facingSign;
    const torsoDy = Math.max(hipMid.y - shoulderMid.y, 0.02);
    torsoInclination = clamp(radToDeg(Math.atan2(torsoDx, torsoDy)), -35, 65);

    headShoulderDistance = clamp(
      Math.abs(earRef.x - shoulderMid.x) / torsoLength,
      0,
      1.2
    );
  } else {
    // Front view: use z-depth forward projection + neck/torso vertical compression
    const headDz = (shoulderMid.z - earRef.z) * 1.4;
    const headDy = Math.max(shoulderMid.y - earRef.y, 0.02);
    const neckRatio = headDy / torsoLength;
    // Shorter apparent neck ratio or negative z-delta signals forward head
    const compressionAngle = clamp((0.42 - neckRatio) * 85, -15, 45);
    const depthAngle = radToDeg(Math.atan2(headDz, headDy)) * 0.55;
    headInclination = clamp(
      Math.max(compressionAngle, 0) * 0.6 + depthAngle,
      -25,
      70
    );

    const torsoDz = (hipMid.z - shoulderMid.z) * 1.4;
    const torsoDy = Math.max(hipMid.y - shoulderMid.y, 0.02);
    torsoInclination = clamp(radToDeg(Math.atan2(torsoDz, torsoDy)) * 0.65, -30, 60);

    headShoulderDistance = clamp(
      Math.hypot(earRef.x - shoulderMid.x, Math.max(0, shoulderMid.z - earRef.z)) /
        torsoLength,
      0,
      1.2
    );
  }

  // Shoulder tilt: vertical imbalance between left (11) and right (12) shoulders
  const shoulderDx = Math.max(Math.abs(leftShoulder.x - rightShoulder.x), 0.06);
  const shoulderDy = leftShoulder.y - rightShoulder.y;
  const shoulderTilt = clamp(radToDeg(Math.atan2(shoulderDy, shoulderDx)), -45, 45);

  // Body lean: lateral tilt of torso in X-Y plane
  const leanDx = shoulderMid.x - hipMid.x;
  const leanDy = Math.max(hipMid.y - shoulderMid.y, 0.02);
  const bodyLean = clamp(radToDeg(Math.atan2(leanDx, leanDy)), -45, 45);

  return {
    features: {
      headInclination: Number(headInclination.toFixed(2)),
      torsoInclination: Number(torsoInclination.toFixed(2)),
      shoulderTilt: Number(shoulderTilt.toFixed(2)),
      headShoulderDistance: Number(headShoulderDistance.toFixed(4)),
      bodyLean: Number(bodyLean.toFixed(2)),
    },
    detectedView,
  };
}

export function subtractBaseline(
  current: PostureFeatures,
  baseline: PostureFeatures
): PostureFeatures {
  return {
    headInclination: Number((current.headInclination - baseline.headInclination).toFixed(2)),
    torsoInclination: Number((current.torsoInclination - baseline.torsoInclination).toFixed(2)),
    shoulderTilt: Number((current.shoulderTilt - baseline.shoulderTilt).toFixed(2)),
    headShoulderDistance: Number(
      (current.headShoulderDistance - baseline.headShoulderDistance).toFixed(4)
    ),
    bodyLean: Number((current.bodyLean - baseline.bodyLean).toFixed(2)),
  };
}

export function featuresToVector(features: PostureFeatures): FeatureVector {
  return [
    features.headInclination,
    features.torsoInclination,
    features.shoulderTilt,
    features.headShoulderDistance,
    features.bodyLean,
  ];
}

export function normalizeFeatureVector(vec: FeatureVector): FeatureVector {
  return [
    vec[0] / FEATURE_SCALES[0],
    vec[1] / FEATURE_SCALES[1],
    vec[2] / FEATURE_SCALES[2],
    vec[3] / FEATURE_SCALES[3],
    vec[4] / FEATURE_SCALES[4],
  ];
}

export function averageFeatures(samples: PostureFeatures[]): PostureFeatures {
  if (samples.length === 0) return { ...DEFAULT_BASELINE_FEATURES };
  const sum = samples.reduce(
    (acc, item) => ({
      headInclination: acc.headInclination + item.headInclination,
      torsoInclination: acc.torsoInclination + item.torsoInclination,
      shoulderTilt: acc.shoulderTilt + item.shoulderTilt,
      headShoulderDistance: acc.headShoulderDistance + item.headShoulderDistance,
      bodyLean: acc.bodyLean + item.bodyLean,
    }),
    {
      headInclination: 0,
      torsoInclination: 0,
      shoulderTilt: 0,
      headShoulderDistance: 0,
      bodyLean: 0,
    }
  );
  const n = samples.length;
  return {
    headInclination: Number((sum.headInclination / n).toFixed(2)),
    torsoInclination: Number((sum.torsoInclination / n).toFixed(2)),
    shoulderTilt: Number((sum.shoulderTilt / n).toFixed(2)),
    headShoulderDistance: Number((sum.headShoulderDistance / n).toFixed(4)),
    bodyLean: Number((sum.bodyLean / n).toFixed(2)),
  };
}

export function computeDeviationScore(relative: PostureFeatures): number {
  const norm = normalizeFeatureVector(featuresToVector(relative));
  const magnitude = Math.sqrt(
    norm[0] * norm[0] * 1.2 +
      norm[1] * norm[1] * 1.2 +
      norm[2] * norm[2] * 1.0 +
      norm[3] * norm[3] * 0.9 +
      norm[4] * norm[4] * 1.0
  );
  return clamp(Math.round(magnitude * 38), 0, 100);
}
