param(
  [string[]]$Years = @("2024", "2025", "2026", "2027")
)

$ErrorActionPreference = "Stop"
$BridgeRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Proj = Join-Path $BridgeRoot "src\bridges\Civil3D.Bridge\Civil3D.Bridge.csproj"
$BundleContents = Join-Path $BridgeRoot "packaging\Civil3D.Bridge.Bundle\Contents"

foreach ($yr in $Years) {
  $acadDir = "C:\Program Files\Autodesk\AutoCAD $yr"
  if (-not (Test-Path (Join-Path $acadDir "C3D\AeccDbMgd.dll"))) {
    Write-Host "Saltando Civil 3D $yr (no se encontro $acadDir\C3D\AeccDbMgd.dll)" -ForegroundColor Yellow
    continue
  }

  $baseTfm = "net8.0"
  if ($yr -eq "2024") { $baseTfm = "net48" }
  elseif ($yr -eq "2027") { $baseTfm = "net10.0" }
  else {
    $rc = Join-Path $acadDir "acdbmgd.runtimeconfig.json"
    if ((Test-Path $rc) -and ((Get-Content $rc -Raw) -match '"tfm"\s*:\s*"net10\.0"')) {
      $baseTfm = "net10.0"
    }
  }
  $tfm = if ($baseTfm -eq "net48") { "net48" } else { "$baseTfm-windows" }

  $outDir = Join-Path $BundleContents $yr
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null

  Write-Host "=== Compilando Civil3D.Bridge para Civil 3D $yr ($tfm) ===" -ForegroundColor Cyan
  dotnet build $Proj -c Release -p:Civil3DYear=$yr -p:BridgeTfm=$baseTfm -p:AutodeskAcadDir="$acadDir" -o $outDir
  if ($LASTEXITCODE -ne 0) {
    throw "Falló la compilación para Civil 3D $yr"
  }
  Write-Host "OK: $outDir" -ForegroundColor Green
}
