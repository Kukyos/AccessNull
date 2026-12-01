@echo off
rem Builds the dev exe: dist\Novella\Novella.exe
cd /d "%~dp0browser" || exit /b 1
if not exist node_modules call npm install || exit /b 1
call npm run pack
pause
