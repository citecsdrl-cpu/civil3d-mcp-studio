; Instalador único de Windows para Civil 3D MCP Studio (CITEC PLUS)
; Independiente 100% de Revit MCP Studio.
; Empaqueta SIN requerir Node.js en la PC del usuario:
; 1) Civil3DCloudBridge.exe (compilado con esbuild + Node SEA + postject)
; 2) CitecCivil3DMcp.bundle (AutoCAD/Civil 3D 2024, 2025, 2026 y 2027 ES/EN)

#define MyAppName "Civil 3D MCP Studio - Conector Local"
#define MyAppVersion "1.0.0"
#define MyAppExeName "Civil3DCloudBridge.exe"

[Setup]
AppId={{C3D7A81E-42B9-4F03-91D5-CITEC2027001}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=CITEC PLUS
AppPublisherURL=https://aula.citecplus.com
DefaultDirName={localappdata}\Civil3DMcpConector
DefaultGroupName=Civil 3D MCP Studio
OutputDir=output
OutputBaseFilename=Civil3DMcp_Conector_Setup
Compression=lzma2/fast
SolidCompression=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
Source: "dist\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\CitecCivil3DMcp.bundle\*"; DestDir: "{userappdata}\Autodesk\ApplicationPlugins\CitecCivil3DMcp.bundle"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Conector Civil 3D MCP"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Configurar Vinculación (URL y Código)"; Filename: "{app}\{#MyAppExeName}"; Parameters: "--setup"
Name: "{group}\Desinstalar Conector Civil 3D MCP"; Filename: "{uninstallexe}"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "Civil3DMcpCloudBridge"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue

[Run]
Filename: "{app}\{#MyAppExeName}"; Parameters: "--setup"; Description: "Vincular ahora con Civil 3D MCP Studio (ingresar URL y código)"; Flags: nowait postinstall skipifsilent
