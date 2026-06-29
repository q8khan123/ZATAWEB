@echo off
title Writer Hunt Pro Launcher
echo ========================================================
echo Starting Writer Hunt Pro Stack...
echo ========================================================

REM Start Backend
echo Starting Backend Server on http://localhost:8080 ...
start "Writer Hunt Pro - Backend" cmd /k "set PYTHONIOENCODING=utf-8 && cd backend && .venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8080"

REM Start Frontend
echo Starting Frontend Server on http://localhost:5173 ...
start "Writer Hunt Pro - Frontend" cmd /k "cd frontend && npm run dev"

echo ========================================================
echo Servers are launching in separate windows!
echo - Frontend: http://localhost:5173
echo - Backend: http://localhost:8080
echo ========================================================
ping 127.0.0.1 -n 6 > nul
