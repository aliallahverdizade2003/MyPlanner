@echo off
cd /d "%~dp0"
node scripts/laptop.mjs
if errorlevel 1 pause
