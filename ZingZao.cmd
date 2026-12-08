@echo off
set "LESSONS=%~dp0..\zing"
if not exist "%LESSONS%\tools\judge.py" set "LESSONS=%~dp0..\zingzao-lessons"
start "" "%~dp0app\VSCodium.exe" "%LESSONS%"
