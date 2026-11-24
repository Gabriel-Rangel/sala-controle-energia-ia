#!/usr/bin/env bash
# Recompila o frontend (app/frontend/dist, versionado para o deploy não exigir Node).
set -euo pipefail
cd "$(dirname "$0")/../app/frontend"
npm ci --no-audit --no-fund
VITE_USE_MOCKS=false npm run build
