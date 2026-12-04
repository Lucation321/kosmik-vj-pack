@echo off
rem Kosmik VJ Pack for Resolume Arena (Windows): copies the plugins into Arena's "Extra Effects" folder, the
rem compositions into "Compositions" and the Hercules MIDI preset into "Shortcuts\MIDI". A file it would replace is
rem first copied to "Kosmik backups\<date>". Run it again to update. Nothing else on the PC is changed.
setlocal
set "HERE=%~dp0"
if not exist "%HERE%plugins\Kosmik.dll" (
  echo The plugins are not next to this installer. If you opened the zip by double-clicking it, close this window,
  echo right-click the zip, pick "Extract All...", open the extracted folder and run the installer from there.
  pause
  exit /b 1
)
for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('MyDocuments')"`) do set "DOCS=%%D"
if "%DOCS%"=="" set "DOCS=%USERPROFILE%\Documents"
set "ARENA=%DOCS%\Resolume Arena"
for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmmss"`) do set "STAMP=%%T"
if "%STAMP%"=="" set "STAMP=previous"
set "BACKUP=%ARENA%\Kosmik backups\%STAMP%"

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

rem Back up every file that is about to be replaced.
for %%F in ("%HERE%plugins\*.dll") do call :backup "%ARENA%\Extra Effects\%%~nxF"
for %%F in ("%HERE%composition\*.avc") do call :backup "%ARENA%\Compositions\%%~nxF"
for %%F in ("%HERE%midi\*.xml") do call :backup "%ARENA%\Shortcuts\MIDI\%%~nxF"

copy /Y "%HERE%plugins\*.dll" "%ARENA%\Extra Effects\" >nul || goto :failed
if exist "%HERE%composition\*.avc" copy /Y "%HERE%composition\*.avc" "%ARENA%\Compositions\" >nul
if exist "%HERE%midi\*.xml" copy /Y "%HERE%midi\*.xml" "%ARENA%\Shortcuts\MIDI\" >nul

echo.
echo Done. Installed:
dir /B "%ARENA%\Extra Effects\Kosmik*.dll"
if exist "%BACKUP%" echo Your previous files are in "%BACKUP%".
echo.
echo Next: start Resolume Arena and follow the guide that came with this folder.
pause
exit /b 0

:backup
if not exist "%~1" exit /b 0
if not exist "%BACKUP%" mkdir "%BACKUP%"
copy /Y "%~1" "%BACKUP%\" >nul
exit /b 0

:failed
echo Copying the plugins failed. Is the folder "%ARENA%\Extra Effects" writable?
pause
exit /b 1
