; Quizora 2.0 Windows Installer (Inno Setup 6)
; Supports Windows 10 (22H2+) x64 & Windows 11 x64 without administrator privileges.

#define MyAppName "Quizora 2.0"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "Quizora"
#define StudioExe "quizora-studio.exe"
#define ViewerExe "quizora-viewer.exe"

[Setup]
AppId={{8D6D9A52-2F5B-4B9E-B9B5-4C93B9D9A200}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\Quizora2
DefaultGroupName=Quizora 2.0
AllowNoIcons=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
OutputDir=..\..\dist\installer
OutputBaseFilename=Quizora-2.0.0-Windows-x64-Setup
SetupIconFile=..\..\assets\icons\quizora.ico
UninstallDisplayIcon={app}\{#ViewerExe}
ChangesAssociations=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "assocquizx"; Description: "Associate .quizx quiz packages with Quizora Viewer"; GroupDescription: "File Associations:"

[Files]
Source: "..\..\target\release\{#StudioExe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\target\release\{#ViewerExe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\assets\icons\quizora.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\LICENSE-PROPRIETARY"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\THIRD_PARTY_LICENSES.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Quizora Studio"; Filename: "{app}\{#StudioExe}"; IconFilename: "{app}\quizora.ico"
Name: "{group}\Quizora Viewer"; Filename: "{app}\{#ViewerExe}"; IconFilename: "{app}\quizora.ico"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Quizora Studio"; Filename: "{app}\{#StudioExe}"; Tasks: desktopicon
Name: "{autodesktop}\Quizora Viewer"; Filename: "{app}\{#ViewerExe}"; Tasks: desktopicon

[Registry]
; .quizx file association for current user (HKCU)
Root: HKCU; Subkey: "Software\Classes\.quizx"; ValueType: string; ValueName: ""; ValueData: "Quizora.QuizxPackage"; Flags: uninsdeletevalue; Tasks: assocquizx
Root: HKCU; Subkey: "Software\Classes\.quizx\OpenWithProgids"; ValueType: string; ValueName: "Quizora.QuizxPackage"; ValueData: ""; Flags: uninsdeletevalue; Tasks: assocquizx
Root: HKCU; Subkey: "Software\Classes\Quizora.QuizxPackage"; ValueType: string; ValueName: ""; ValueData: "Quizora Quiz Package"; Flags: uninsdeletekey; Tasks: assocquizx
Root: HKCU; Subkey: "Software\Classes\Quizora.QuizxPackage\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\quizora.ico,0"; Tasks: assocquizx
Root: HKCU; Subkey: "Software\Classes\Quizora.QuizxPackage\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#ViewerExe}"" ""%1"""; Tasks: assocquizx

[Run]
Filename: "{app}\{#StudioExe}"; Description: "Launch Quizora Studio"; Flags: nowait postinstall skipifsilent unchecked
