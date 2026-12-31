@echo off
title AgentWorld
cd /d "%~dp0"
where node >nul 2>nul || (echo Node is not installed. Get it from https://nodejs.org and try again. & pause & exit /b 1)
node start.mjs
echo.
pause
