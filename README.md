# AI-Based Smart Posture Monitoring & Correction System (Web Application)

A real-time ergonomic posture monitoring web application built with **Next.js (TypeScript)** on the frontend and **Express + TypeScript + TensorFlow.js** on the backend, following the architecture in `agy.info`.

## Architecture

1. **Webcam Input & Pretrained Pose Estimation (Browser / Next.js)**
   - Captures live webcam video (or Demo Simulation Mode) and runs `@mediapipe/tasks-vision` (`PoseLandmarker`) locally via self-hosted WASM + `.task` model in `frontend/public/mediapipe/`.
   - Extracts 33 3D skeletal landmarks and renders real-time skeletal overlays + vertical ergonomic plumb guides.
2. **Geometric Feature Engineering (Express / TypeScript)**
   - Computes 5 baseline-relative biomechanical features per frame (`backend/src/modules/featureExtractor.ts`):
     - `headInclination` (°)
     - `torsoInclination` (°)
     - `shoulderTilt` (°)
     - `headShoulderDistance` (normalized ratio)
     - `bodyLean` (°)
3. **Temporal LSTM Classification (Express / TensorFlow.js)**
   - Evaluates 30-frame sliding temporal windows (`X ∈ ℝ^{30 × 5}`) using a trained LSTM network (`backend/src/modules/lstmModel.ts`) across 5 classes:
     - `normal`, `forward_head`, `slouching`, `shoulder_imbalance`, `leaning`
4. **Personalized Calibration & Persistent Deviation Reminders**
   - Learns a user's comfortable baseline sitting posture (`/api/calibration`) and triggers reminders only when poor posture persists past the configured threshold (`/api/settings`).
5. **Dataset & Training Lab (`/training`), History (`/history`), and Settings (`/settings`)**
   - Record labelled 30-frame sequences directly from the webcam/simulator and retrain the LSTM model on demand.

## How to Reproduce on Your Machine

### Prerequisites
- **Node.js** (v18+ recommended, tested on v26) and **npm**
- **Git**

### 1. Clone the repository
```bash
git clone <repository-url>
cd Position
```

### 2. Start both frontend and backend with one command
```bash
bash startweb.sh
```

`startweb.sh` automatically:
1. Installs `backend/` and `frontend/` dependencies if `node_modules` is missing.
2. Ensures MediaPipe WASM and `pose_landmarker_lite.task` assets exist in `frontend/public/mediapipe/`.
3. Starts the **Express/TypeScript LSTM backend** on `http://localhost:4000`.
4. Starts the **Next.js frontend** on `http://localhost:3000`.

Open `http://localhost:3000` in your browser (press `Ctrl+C` in the terminal to stop both servers).

## Running Separately (Optional)

Start the **Express/TypeScript backend** (port `4000`):
```bash
npm run dev:backend
```

In a second terminal, start the **Next.js frontend** (port `3000`):
```bash
npm run dev:frontend
```

Open `http://localhost:3000` in your browser.

> **Ergonomic Disclaimer:** This application is an ergonomic awareness tool, not a medical diagnostic system.
