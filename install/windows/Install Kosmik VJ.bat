@echo off
rem Kosmik VJ Pack for Resolume Arena (Windows): copies the plugins into Arena's "Extra Effects" folder and the
rem compositions into Arena's "Compositions" folder and the Hercules MIDI preset into "Shortcuts\MIDI". Run it again to update. Nothing else on the PC is changed.
setlocal
set "HERE=%~dp0"
for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('MyDocuments')"`) do set "DOCS=%%D"
if "%DOCS%"=="" set "DOCS=%USERPROFILE%\Documents"
set "ARENA=%DOCS%\Resolume Arena"

tasklist /FI "IMAGENAME eq Arena.exe" 2>nul | find /I "Arena.exe" >nul
if not errorlevel 1 (
  echo Resolume Arena is running. Quit Arena first, then run this again.
  pause
  exit /b 1
)

echo Installing into "%ARENA%"
if not exist "%ARENA%\Extra Effects" mkdir "%ARENA%\Extra Effects"
if not exist "%ARENA%\Compositions" mkdir "%ARENA%\Compositions"
if not exist "%ARENA%\Shortcuts\MIDI" mkdir "%ARENA%\Shortcuts\MIDI"

rem Files from a downloaded zip are marked as "from the internet"; unblock them so Arena may load the plugins.
powershell -NoProfile -Command "Get-ChildItem -LiteralPath '%HERE%' -Recurse | Unblock-File" >nul 2>&1

copy /Y "%HERE%plugins\*.dll" "%ARENA%\Extra Effects\" >nul || goto :failed
if exist "%HERE%composition\*.avc" copy /Y "%HERE%composition\*.avc" "%ARENA%\Compositions\" >nul
if exist "%HERE%midi\*.xml" copy /Y "%HERE%midi\*.xml" "%ARENA%\Shortcuts\MIDI\" >nul

echo.
echo Done. Installed:
dir /B "%ARENA%\Extra Effects\Kosmik*.dll"
echo.
echo Next: start Resolume Arena and follow SELFTEST.md (or the guide).
pause
exit /b 0

:failed
echo Copying the plugins failed. Is the folder "%ARENA%\Extra Effects" writable?
pause
exit /b 1
