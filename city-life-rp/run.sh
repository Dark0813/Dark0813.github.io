#!/usr/bin/env bash
# CITY LIFE RP ONLINE - one command development start (Linux / macOS / Git Bash)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20.11+ is required: https://nodejs.org" >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "[run] created .env from .env.example"
fi

echo "[run] installing dependencies"
npm install

echo "[run] starting database, API and client"
npm run dev
