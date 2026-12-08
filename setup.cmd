@echo off
rem Double-click to set up ZingZao.
cd /d "%~dp0"
python --version >nul 2>&1
if errorlevel 1 (
  echo Python is not installed. Get Python 3.10 or newer from https://www.python.org/downloads/
  echo During installation tick "Add python.exe to PATH", then run setup.cmd again.
) else (
  python scripts\setup.py %*
)
pause
