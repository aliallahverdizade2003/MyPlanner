@echo off
cd /d "%~dp0"
set NEXT_TELEMETRY_DISABLED=1
call npm ci && call npm run build
if errorlevel 1 (echo Installation failed.) else (echo Ready. Double-click Start-MyPlanner.cmd.)
pause
