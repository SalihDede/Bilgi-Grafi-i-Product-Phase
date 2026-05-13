@echo off
echo Starting SDP Product...

:: Backend
start "Backend - FastAPI" cmd /k "cd /d %~dp0backend && .venv\Scripts\activate && (python -m prompts.prebuild || echo [start.bat] Prebuild atlandi) && (python -m kggen_pipeline.prebuild || echo [start.bat] KG-Gen prebuild atlandi) && uvicorn main:app --reload --port 8000"

:: Frontend
start "Frontend - Vite" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo Backend : http://localhost:8000
echo Frontend: http://localhost:5173
echo.
