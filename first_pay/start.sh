#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
PORT="${1:-8501}"
echo "Starting First Pay V1.0 on http://127.0.0.1:${PORT} ..."
python3 server.py --port "${PORT}"
