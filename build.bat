@echo off
setlocal
cd /d "%~dp0"
title Building Husk

rem ---- C# compiler that ships with Windows (.NET Framework 4.x) ----
set "FW=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319"
if not exist "%FW%\csc.exe" (
    echo Could not find csc.exe. Turn on ".NET Framework 4.8" in "Turn Windows features on or off".
    if not defined CI pause
    exit /b 1
)

rem ---- WebView2 libraries (downloaded once into lib\) ----
set "WV=1.0.2739.15"
if not exist "lib\Microsoft.Web.WebView2.Core.dll" (
    echo Downloading WebView2 libraries %WV% ...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $z=Join-Path $env:TEMP 'husk-wv2.zip'; $d=Join-Path $env:TEMP 'husk-wv2'; Invoke-WebRequest 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/%WV%' -OutFile $z; if (Test-Path $d) { Remove-Item $d -Recurse -Force }; Expand-Archive $z $d; New-Item -ItemType Directory -Force lib | Out-Null; Copy-Item ($d + '\lib\net462\*.dll') lib; Copy-Item ($d + '\runtimes\win-x64\native\WebView2Loader.dll') lib"
    if errorlevel 1 (
        echo Could not download the WebView2 libraries. Check your internet connection and run build.bat again.
        if not defined CI pause
        exit /b 1
    )
)

if not exist dist mkdir dist

"%FW%\csc.exe" /nologo /target:winexe /optimize+ /platform:x64 /codepage:65001 ^
  /win32manifest:backend\app.manifest /out:dist\Husk.exe /lib:"%FW%\WPF",lib ^
  /resource:frontend\index.html,Husk.index.html ^
  /resource:frontend\ui.css,Husk.ui.css ^
  /resource:frontend\ui.js,Husk.ui.js ^
  /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll ^
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll ^
  /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.VisualBasic.dll ^
  /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:WindowsFormsIntegration.dll /r:System.Xaml.dll ^
  backend\*.cs

if errorlevel 1 (
    echo.
    echo BUILD FAILED - see the error lines above.
    if not defined CI pause
    exit /b 1
)

rem ---- copy the libraries next to the exe (WebView2 looks for its loader in these places) ----
copy /y lib\Microsoft.Web.WebView2.Core.dll dist\ >nul
copy /y lib\Microsoft.Web.WebView2.WinForms.dll dist\ >nul
copy /y lib\WebView2Loader.dll dist\ >nul
if not exist dist\x64 mkdir dist\x64
copy /y lib\WebView2Loader.dll dist\x64\ >nul
if not exist dist\runtimes\win-x64\native mkdir dist\runtimes\win-x64\native
copy /y lib\WebView2Loader.dll dist\runtimes\win-x64\native\ >nul

echo.
echo Done: dist\Husk.exe (run it from the dist folder - it needs the DLLs beside it).
echo To make the installer too, run installer\build-installer.bat (needs Inno Setup 6).
if not defined CI pause
