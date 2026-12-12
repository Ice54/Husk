@echo off
setlocal
cd /d "%~dp0\.."
if not exist dist\Husk.exe (
    echo dist\Husk.exe not found. Run build.bat first.
    if not defined CI pause
    exit /b 1
)
set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not exist "%ISCC%" (
    echo Inno Setup 6 not found. Install it with:  winget install JRSoftware.InnoSetup
    if not defined CI pause
    exit /b 1
)
"%ISCC%" installer\Husk.iss
if errorlevel 1 (
    if not defined CI pause
    exit /b 1
)
echo.
echo Done: dist\Husk-Setup.exe
if not defined CI pause
