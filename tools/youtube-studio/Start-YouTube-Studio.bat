@echo off
title Dr. Elmahdy - Local AI YouTube Publishing Studio
cd /d "%~dp0"
echo ============================================================
echo   Starting Dr. Elmahdy Local YouTube Publishing Studio
echo   URL: http://localhost:8787
echo ============================================================
start "" http://localhost:8787
python -m uvicorn backend.server:app --host 127.0.0.1 --port 8787
pause
