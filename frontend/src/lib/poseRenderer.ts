import { PoseLandmark, PostureClass } from '@/types/posture';

// Standard MediaPipe upper-body + full-body pose connections
export const POSE_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 7],
  [0, 4], [4, 5], [5, 6], [6, 8],
  [9, 10],
  [11, 12],
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

const KEY_LANDMARKS = new Set([0, 7, 8, 11, 12, 23, 24]);

export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  landmarks: PoseLandmark[],
  isPoorPosture: boolean,
  mirror = false
) {
  ctx.clearRect(0, 0, width, height);
  if (!landmarks || landmarks.length < 25) return;

  const mapX = (x: number) => (mirror ? (1 - x) * width : x * width);
  const mapY = (y: number) => y * height;

  const primaryColor = isPoorPosture ? '#f97316' : '#22c55e';
  const accentColor = isPoorPosture ? '#fb7185' : '#38bdf8';

  // Draw vertical ergonomic plumb reference line from hip midpoint upward
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  const leftEar = landmarks[7];
  const rightEar = landmarks[8];

  const hipMidX = mapX((leftHip.x + rightHip.x) / 2);
  const hipMidY = mapY((leftHip.y + rightHip.y) / 2);
  const shoulderMidX = mapX((leftShoulder.x + rightShoulder.x) / 2);
  const shoulderMidY = mapY((leftShoulder.y + rightShoulder.y) / 2);
  const earMidX = mapX((leftEar.x + rightEar.x) / 2);
  const earMidY = mapY((leftEar.y + rightEar.y) / 2);

  // Plumb vertical guide
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(hipMidX, hipMidY + 20);
  ctx.lineTo(hipMidX, Math.max(20, earMidY - 50));
  ctx.stroke();

  // Spinal alignment vector (hipMid -> shoulderMid -> earMid)
  ctx.setLineDash([]);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hipMidX, hipMidY);
  ctx.lineTo(shoulderMidX, shoulderMidY);
  ctx.lineTo(earMidX, earMidY);
  ctx.stroke();
  ctx.restore();

  // Skeletal bone connections
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 2.5;
  for (const [startIdx, endIdx] of POSE_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    if (!a || !b) continue;
    if ((a.visibility ?? 1) < 0.25 || (b.visibility ?? 1) < 0.25) continue;

    ctx.beginPath();
    ctx.moveTo(mapX(a.x), mapY(a.y));
    ctx.lineTo(mapX(b.x), mapY(b.y));
    ctx.stroke();
  }

  // Draw landmarks
  landmarks.forEach((lm, idx) => {
    if ((lm.visibility ?? 1) < 0.25) return;
    const isKey = KEY_LANDMARKS.has(idx);
    ctx.beginPath();
    ctx.arc(mapX(lm.x), mapY(lm.y), isKey ? 6 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isKey ? '#f8fafc' : primaryColor;
    ctx.fill();
    if (isKey) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = accentColor;
      ctx.stroke();
    }
  });
}

/**
 * Generates an animated 33-landmark synthetic sitting skeleton for Demo Simulation Mode
 * (side-view sitting posture by default, matching agy.info recommendation).
 */
export function generateSimulatedPose(
  posture: PostureClass,
  tSec: number
): PoseLandmark[] {
  const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));

  const breathe = Math.sin(tSec * 1.8) * 0.004;

  // Base side-facing posture facing right
  let hipX = 0.44;
  let hipY = 0.74;
  let shoulderX = 0.45;
  let shoulderY = 0.44 + breathe;
  let earX = 0.47;
  let earY = 0.24 + breathe;
  let noseX = 0.54;
  let noseY = 0.25 + breathe;
  let leftShoulderYOffset = 0;
  let rightShoulderYOffset = 0;
  let shoulderWidthHalf = 0.03;

  switch (posture) {
    case 'normal':
      break;
    case 'forward_head': {
      const pulse = 0.85 + 0.15 * Math.sin(tSec * 1.2);
      earX += 0.11 * pulse;
      earY += 0.03 * pulse;
      noseX += 0.13 * pulse;
      noseY += 0.045 * pulse;
      break;
    }
    case 'slouching': {
      const pulse = 0.85 + 0.15 * Math.sin(tSec * 1.1);
      shoulderX += 0.11 * pulse;
      shoulderY += 0.045 * pulse;
      earX += 0.14 * pulse;
      earY += 0.07 * pulse;
      noseX += 0.16 * pulse;
      noseY += 0.09 * pulse;
      break;
    }
    case 'shoulder_imbalance': {
      // Switch to semi-front view so shoulder height difference is clearly visible
      shoulderWidthHalf = 0.13;
      leftShoulderYOffset = -0.045;
      rightShoulderYOffset = 0.055;
      noseX = 0.46;
      earX = 0.45;
      break;
    }
    case 'leaning': {
      shoulderWidthHalf = 0.12;
      shoulderX += 0.12;
      earX += 0.15;
      noseX = earX;
      leftShoulderYOffset = 0.015;
      rightShoulderYOffset = -0.015;
      break;
    }
  }

  const isFront = posture === 'shoulder_imbalance' || posture === 'leaning';

  // Nose (0) & eyes/ears (1..10)
  landmarks[0] = { x: noseX, y: noseY, z: -0.08, visibility: 0.99 };
  landmarks[7] = {
    x: isFront ? earX - 0.055 : earX,
    y: earY,
    z: isFront ? 0 : 0.04,
    visibility: 0.98,
  };
  landmarks[8] = {
    x: isFront ? earX + 0.055 : earX - 0.01,
    y: earY,
    z: isFront ? 0 : -0.04,
    visibility: 0.96,
  };

  // Shoulders (11 left, 12 right)
  landmarks[11] = {
    x: shoulderX - shoulderWidthHalf,
    y: shoulderY + leftShoulderYOffset,
    z: isFront ? 0 : 0.06,
    visibility: 0.99,
  };
  landmarks[12] = {
    x: shoulderX + shoulderWidthHalf,
    y: shoulderY + rightShoulderYOffset,
    z: isFront ? 0 : -0.06,
    visibility: 0.99,
  };

  // Elbows & wrists resting on desk
  landmarks[13] = {
    x: landmarks[11].x + (isFront ? -0.04 : 0.04),
    y: landmarks[11].y + 0.18,
    z: 0,
    visibility: 0.95,
  };
  landmarks[14] = {
    x: landmarks[12].x + (isFront ? 0.04 : 0.05),
    y: landmarks[12].y + 0.18,
    z: 0,
    visibility: 0.95,
  };
  landmarks[15] = {
    x: landmarks[13].x + (isFront ? 0.02 : 0.16),
    y: landmarks[13].y + 0.02,
    z: -0.05,
    visibility: 0.92,
  };
  landmarks[16] = {
    x: landmarks[14].x + (isFront ? -0.02 : 0.16),
    y: landmarks[14].y + 0.02,
    z: -0.05,
    visibility: 0.92,
  };

  // Hips (23 left, 24 right)
  const hipHalf = isFront ? 0.095 : 0.025;
  landmarks[23] = { x: hipX - hipHalf, y: hipY, z: isFront ? 0 : 0.04, visibility: 0.99 };
  landmarks[24] = { x: hipX + hipHalf, y: hipY, z: isFront ? 0 : -0.04, visibility: 0.99 };

  // Knees & ankles (seated)
  landmarks[25] = { x: landmarks[23].x + (isFront ? -0.01 : 0.2), y: hipY + 0.02, z: -0.1, visibility: 0.9 };
  landmarks[26] = { x: landmarks[24].x + (isFront ? 0.01 : 0.2), y: hipY + 0.02, z: -0.1, visibility: 0.9 };
  landmarks[27] = { x: landmarks[25].x, y: hipY + 0.2, z: 0, visibility: 0.85 };
  landmarks[28] = { x: landmarks[26].x, y: hipY + 0.2, z: 0, visibility: 0.85 };

  return landmarks;
}
