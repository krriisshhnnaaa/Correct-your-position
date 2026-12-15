#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo ""
  echo "[startweb] Stopping servers..."
  if [[ -n "$FRONTEND_PID" ]] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    kill "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill "$BACKEND_PID" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
}

trap cleanup INT TERM EXIT

# Install dependencies if missing (for fresh clones)
if [[ ! -d "$SCRIPT_DIR/backend/node_modules" ]]; then
  echo "[startweb] Installing backend dependencies..."
  npm --prefix "$SCRIPT_DIR/backend" install
fi

if [[ ! -d "$SCRIPT_DIR/frontend/node_modules" ]]; then
  echo "[startweb] Installing frontend dependencies..."
  npm --prefix "$SCRIPT_DIR/frontend" install
fi

# Ensure MediaPipe WASM assets exist in frontend/public/mediapipe/wasm
if [[ ! -d "$SCRIPT_DIR/frontend/public/mediapipe/wasm" ]]; then
  echo "[startweb] Copying MediaPipe WASM assets..."
  mkdir -p "$SCRIPT_DIR/frontend/public/mediapipe/wasm"
  cp -r "$SCRIPT_DIR/frontend/node_modules/@mediapipe/tasks-vision/wasm/"* "$SCRIPT_DIR/frontend/public/mediapipe/wasm/"
fi

# Ensure MediaPipe pose landmarker model exists locally
if [[ ! -f "$SCRIPT_DIR/frontend/public/mediapipe/pose_landmarker_lite.task" ]]; then
  echo "[startweb] Downloading MediaPipe pose_landmarker_lite.task..."
  mkdir -p "$SCRIPT_DIR/frontend/public/mediapipe"
  curl -fsSL -o "$SCRIPT_DIR/frontend/public/mediapipe/pose_landmarker_lite.task" \
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
fi

echo "[startweb] Starting Express/TypeScript backend on http://localhost:4000 ..."
npm --prefix "$SCRIPT_DIR/backend" run dev &
BACKEND_PID=$!

echo "[startweb] Starting Next.js frontend on http://localhost:3000 ..."
npm --prefix "$SCRIPT_DIR/frontend" run dev &
FRONTEND_PID=$!

echo "[startweb] Both services started. Press Ctrl+C to stop."
wait "$BACKEND_PID" "$FRONTEND_PID"
