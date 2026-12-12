; Inno Setup 6 script - builds dist\Husk-Setup.exe from the contents of dist\
; Build with:  iscc installer\Husk.iss   (or run installer\build-installer.bat)
#define AppName "Husk"
#ifndef AppVersion
  #define AppVersion "0.2.0"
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
OutputDir=..\dist
OutputBaseFilename=Husk-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
LicenseFile=..\LICENSE

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\dist\*"; DestDir: "{app}"; Excludes: "*.pdb,Husk-Setup.exe"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Husk"; Filename: "{app}\Husk.exe"
Name: "{autodesktop}\Husk"; Filename: "{app}\Husk.exe"; Tasks: desktopicon

[Run]
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing Microsoft Edge WebView2 Runtime..."; Check: NeedsWebView2
Filename: "{app}\Husk.exe"; Description: "Start Husk"; Flags: nowait postinstall skipifsilent

[Code]
const
  WebView2Guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

var
  DownloadPage: TDownloadWizardPage;

function HasRuntimeIn(Root: Integer; const Key: String): Boolean;
var
  V: String;
begin
  Result := RegQueryStringValue(Root, Key, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function NeedsWebView2: Boolean;
begin
  Result := not (
    HasRuntimeIn(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\' + WebView2Guid) or
    HasRuntimeIn(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WebView2Guid) or
    HasRuntimeIn(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\' + WebView2Guid));
end;

procedure InitializeWizard;
begin
  DownloadPage := CreateDownloadPage(SetupMessage(msgWizardPreparing), SetupMessage(msgPreparingDesc), nil);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpReady) and NeedsWebView2 then
  begin
    DownloadPage.Clear;
    DownloadPage.Add('https://go.microsoft.com/fwlink/p/?LinkId=2124703', 'MicrosoftEdgeWebview2Setup.exe', '');
    DownloadPage.Show;
    try
      try
        DownloadPage.Download;
      except
        if DownloadPage.AbortedByUser then
          Log('WebView2 download aborted by user.')
        else
          SuppressibleMsgBox('Could not download the Microsoft Edge WebView2 Runtime (' + GetExceptionMessage + '). Husk needs it to open; you can install it later from microsoft.com/edge/webview2.', mbError, MB_OK, IDOK);
        Result := not DownloadPage.AbortedByUser;
      end;
    finally
      DownloadPage.Hide;
    end;
  end;
end;
