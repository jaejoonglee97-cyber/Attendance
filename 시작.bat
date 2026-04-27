@echo off
chcp 65001 > nul
title 출석 시스템 시작

echo.
echo  ╔══════════════════════════════╗
echo  ║     출석 시스템 시작 중...    ║
echo  ╚══════════════════════════════╝
echo.

:: 기존 포트 정리
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3001 2^>nul') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000 2^>nul') do taskkill /F /PID %%a >nul 2>&1

echo  [1/2] 프린터 서버 시작...
start "Print Bridge" cmd /k "cd /d "%~dp0print-bridge" && npm start"

timeout /t 3 /nobreak > nul

echo  [2/2] 웹 서버 시작...
start "Web Server" cmd /k "cd /d "%~dp0web" && npm run dev"

echo.
echo  잠시 후 브라우저가 자동으로 열립니다...
timeout /t 10 /nobreak > nul

start http://localhost:3000/staff

echo.
echo  완료! 이 창은 닫아도 됩니다.
timeout /t 3 /nobreak > nul
