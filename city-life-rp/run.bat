@echo off
REM CITY LIFE RP ONLINE - one command development start (Windows)
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.11+ is required: https://nodejs.org
  exit /b 1
)

if not exist .env (
  copy .env.example .env >nul
  echo [run] created .env from .env.example
)

echo [run] installing dependencies
call npm install
if errorlevel 1 exit /b 1

echo [run] starting database, API and client
call npm run dev
endlocal
