; Build with: iscc desktop\installer\Husk.iss -DAppVersion=0.3.0
; Installs the portable Electron package produced by `npm run dist:portable`
; (or `npm run dist:installer`, which produces desktop\release\portable).
; The C# installer shipped WebView2 Runtime DLLs next to the exe; Electron
; bundles Chromium, so those are no longer installed.
#define AppName "Husk"
#ifndef AppVersion
  #define AppVersion "0.3.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\release\portable"
#endif

[Setup]
AppId={{6F0B3A52-8C1D-4E77-A3B9-2D5E7C41F9A6}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Husk
DefaultDirName={autopf}\Husk
DefaultGroupName=Husk
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Husk.exe
OutputDir=..\release
OutputBaseFilename=Husk-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile=..\..\LICENSE

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

; Remove the WebView2 Runtime files the old C# installer shipped into {app}.
[InstallDelete]
Type: files; Name: "{app}\Microsoft.Web.WebView2.Core.dll"
Type: files; Name: "{app}\Microsoft.Web.WebView2.WinForms.dll"
Type: files; Name: "{app}\WebView2Loader.dll"
Type: filesandordirs; Name: "{app}\runtimes"
Type: filesandordirs; Name: "{app}\x64"

[Icons]
Name: "{group}\Husk"; Filename: "{app}\Husk.exe"
Name: "{autodesktop}\Husk"; Filename: "{app}\Husk.exe"

[Run]
Filename: "{app}\Husk.exe"; Description: "Start Husk"; Flags: nowait postinstall skipifsilent
