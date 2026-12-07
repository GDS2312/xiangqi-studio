#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "启动 弈境 · 象棋打谱研究台 (http://localhost:5173)..."
(sleep 2 && open "http://localhost:5173") &
exec npm run dev
