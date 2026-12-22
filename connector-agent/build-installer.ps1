param(
  [string]$BundleDir = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $Root
$Dist = Join-Path $Root "installer\dist"
$Out = Join-Path $Root "installer\output"
$BundleDest = Join-Path $Dist "CitecCivil3DMcp.bundle"

Write-Host "=== 1) Preparando carpeta dist/ ===" -ForegroundColor Cyan
if (Test-Path $Dist) { Remove-Item $Dist -Recurse -Force }
New-Item -ItemType Directory -Path $BundleDest -Force | Out-Null
New-Item -ItemType Directory -Path $Out -Force | Out-Null

Write-Host "=== 2) Empaquetando src/index.mjs -> sea-bundle.cjs con esbuild ===" -ForegroundColor Cyan
$Esbuild = Join-Path $Root "node_modules\.bin\esbuild.cmd"
$BundlePath = Join-Path $Root "sea-bundle.cjs"
& $Esbuild (Join-Path $Root "src\index.mjs") `
  "--bundle" "--platform=node" "--format=cjs" "--target=node22" "--outfile=$BundlePath"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $BundlePath)) {
  throw "Falló esbuild"
}

Write-Host "=== 3) Generando blob Node SEA ===" -ForegroundColor Cyan
$BlobPath = Join-Path $Root "sea-prep.blob"
$SeaCfg = @{
  main = $BundlePath
  output = $BlobPath
  disableExperimentalSEAWarning = $true
  useSnapshot = $false
  useCodeCache = $false
} | ConvertTo-Json
Set-Content -Path (Join-Path $Root "sea-config.json") -Value $SeaCfg -Encoding UTF8
node --experimental-sea-config (Join-Path $Root "sea-config.json")
if ($LASTEXITCODE -ne 0) { throw "Falló node --experimental-sea-config" }

Write-Host "=== 4) Creando Civil3DCloudBridge.exe standalone ===" -ForegroundColor Cyan
$BridgeExe = Join-Path $Dist "Civil3DCloudBridge.exe"
Copy-Item (Get-Command node).Source $BridgeExe -Force
$SignTool = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin" -Filter "signtool.exe" -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match "x64" } | Select-Object -First 1
if ($SignTool) { & $SignTool.FullName remove /s $BridgeExe | Out-Null }

$Postject = Join-Path $Root "node_modules\.bin\postject.cmd"
& $Postject $BridgeExe NODE_SEA_BLOB $BlobPath `
  --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
if ($LASTEXITCODE -ne 0) { throw "Falló postject" }

Write-Host "=== 5) Copiando CitecCivil3DMcp.bundle ===" -ForegroundColor Cyan
if (-not $BundleDir) {
  $BundleDir = Join-Path $RepoRoot "bridge\packaging\Civil3D.Bridge.Bundle"
}
Copy-Item (Join-Path $BundleDir "*") $BundleDest -Recurse -Force

Write-Host "=== 6) Compilando Civil3DMcp_Conector_Setup.exe con Inno Setup ===" -ForegroundColor Cyan
$Iscc = Get-ChildItem "C:\Program Files (x86)\Inno Setup*", "C:\Program Files\Inno Setup*", "$env:LOCALAPPDATA\Programs\Inno Setup*" -Filter "ISCC.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $Iscc) {
  throw "No se encontró ISCC.exe. Instálalo con: winget install --id JRSoftware.InnoSetup -e"
}
& $Iscc.FullName (Join-Path $Root "installer\Civil3DMcpConector.iss")

$SetupExe = Join-Path $Out "Civil3DMcp_Conector_Setup.exe"
$Hash = (Get-FileHash -Path $SetupExe -Algorithm SHA256).Hash.ToLower()
Set-Content -Path "$SetupExe.sha256" -Value "$Hash  Civil3DMcp_Conector_Setup.exe" -Encoding ASCII

Write-Host "INSTALADOR GENERADO: $SetupExe" -ForegroundColor Green
Write-Host "SHA-256: $Hash" -ForegroundColor Green
