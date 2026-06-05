#!/bin/bash
ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "Starting SDP Product..."

# Backend
cd "$ROOT/backend"
if [ -x ".venv/bin/python" ]; then
  PYTHON=".venv/bin/python"
elif [ -x ".venv/Scripts/python.exe" ]; then
  PYTHON=".venv/Scripts/python.exe"
else
  echo "[start.sh] Backend sanal ortamı bulunamadı: backend/.venv"
  echo "[start.sh] Önce: cd backend && python3 -m venv .venv && .venv/bin/pip install -r req.txt"
  exit 1
fi

"$PYTHON" -m prompts.prebuild || echo "[start.sh] Prebuild atlandı (devam ediliyor)"
"$PYTHON" -m kggen_pipeline.prebuild || echo "[start.sh] KG-Gen prebuild atlandı (devam ediliyor)"
"$PYTHON" -m uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!

# Frontend
cd "$ROOT/frontend"
npm run dev &
FRONTEND_PID=$!

echo ""
echo "Backend  : http://localhost:8000  (PID $BACKEND_PID)"
echo "Frontend : http://localhost:5173  (PID $FRONTEND_PID)"
echo ""
echo "Durdurmak için Ctrl+C"

# İkisi de kapanınca çık
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" INT TERM
wait
