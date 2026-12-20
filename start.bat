@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22.13 or newer is required. Download from https://nodejs.org & pause & exit /b 1)
echo Starting RASHED website on http://localhost:3000  (admin: /gogorashed)
start "" http://localhost:3000
node server.js
pause
