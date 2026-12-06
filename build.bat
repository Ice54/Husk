@echo off
setlocal
cd /d "%~dp0"
title Building Husk

rem Uses the C# compiler that ships with Windows (.NET Framework 4.x) - nothing to install.
set "FW=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319"
if not exist "%FW%\csc.exe" set "FW=%WINDIR%\Microsoft.NET\Framework\v4.0.30319"
if not exist "%FW%\csc.exe" (
    echo Could not find csc.exe. Turn on ".NET Framework 4.8" in "Turn Windows features on or off".
    if not defined CI pause
    exit /b 1
)

"%FW%\csc.exe" /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 ^
  /win32manifest:src\app.manifest /out:Husk.exe /lib:"%FW%\WPF" ^
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll ^
  /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.VisualBasic.dll ^
  /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:WindowsFormsIntegration.dll /r:System.Xaml.dll ^
  src\*.cs

if errorlevel 1 (
    echo.
    echo BUILD FAILED - see the error lines above.
    if not defined CI pause
    exit /b 1
)

echo.
echo Done: Husk.exe created in this folder.
if not defined CI pause
