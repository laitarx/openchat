#ifndef PackageVersion
  #error PackageVersion is required
#endif
#ifndef PayloadDir
  #error PayloadDir is required
#endif

[Setup]
AppId={{4F4F348B-535A-4EF3-8CEC-BD2C101F0583}
AppName=OpenChat Preview
AppVersion={#PackageVersion}
AppPublisher=OpenChat contributors
AppPublisherURL=https://github.com/laitarx/openchat
AppUpdatesURL=https://github.com/laitarx/openchat/actions/workflows/openchat-windows-installer.yml
DefaultDirName={localappdata}\Programs\OpenChat
DefaultGroupName=OpenChat
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
AppMutex=Local\OpenChatPreviewRunning
CloseApplications=no
RestartApplications=no
UninstallDisplayIcon={app}\OpenChat.exe
OutputBaseFilename=OpenChat-Setup-{#PackageVersion}-x64
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=yes

[Tasks]
Name: openchatstartup; Description: "Start OpenChat when I sign in to Windows"; Flags: unchecked

[Files]
Source: "{#PayloadDir}\OpenChat.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\openchat-engine.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#PayloadDir}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "README.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "OpenChatUpdate.ps1"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\OpenChat Preview"; Filename: "{app}\OpenChat.exe"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "OpenChatPreview"; ValueData: """{app}\OpenChat.exe"""; Flags: uninsdeletevalue; Tasks: openchatstartup
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "OpenChatPreview"; Flags: deletevalue; Tasks: not openchatstartup
