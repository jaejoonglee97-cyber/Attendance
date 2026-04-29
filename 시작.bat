@echo off
title Attendance System

:: 기존 포트 정리
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3001 2^>nul') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000 2^>nul') do taskkill /F /PID %%a >nul 2>&1

echo [1/2] Print Bridge starting...
start "Print Bridge" cmd /k "cd /d "%~dp0print-bridge" && npm start"

timeout /t 3 /nobreak > nul

echo [2/2] Web Server starting...
start "Web Server" cmd /k "cd /d "%~dp0web" && npm run dev"

echo Waiting for server...
timeout /t 10 /nobreak > nul

start http://localhost:3000/staff

echo Done!
timeout /t 2 /nobreak > nul
