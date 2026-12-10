[CmdletBinding()]
param(
  [string]$TargetDir = (Join-Path $env:USERPROFILE '.gemini\config\plugins\agy-pet'),
  [switch]$SkipNpmInstall
)

$ErrorActionPreference = 'Stop'
$SourceDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$TargetFull = [System.IO.Path]::GetFullPath($TargetDir)

# Gracefully stop a running Agy Pet instance before overwriting files
$runtimeFile = Join-Path $env:USERPROFILE '.agy-pet\runtime.json'
if (Test-Path $runtimeFile) {
  try {
    $rt = Get-Content $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($rt.port -and $rt.token) {
      Invoke-RestMethod -Uri "http://127.0.0.1:$($rt.port)/control" -Method Post `
        -Headers @{ 'x-agy-pet-token' = $rt.token } `
        -ContentType 'application/json' -Body '{"action":"shutdown"}' -TimeoutSec 3 | Out-Null
      Start-Sleep -Milliseconds 400
    }
  } catch {
    # Ignore stale runtime files
  }
}

$sameDir = $SourceDir.TrimEnd('\').Equals($TargetFull.TrimEnd('\'), [System.StringComparison]::OrdinalIgnoreCase)
if (-not $sameDir) {
  Write-Host "Installing Agy Pet to $TargetFull ..."
  New-Item -ItemType Directory -Path $TargetFull -Force | Out-Null
  $excludeDirs = @('.git', 'dist')
  $hasBundledElectron = Test-Path (Join-Path $SourceDir 'node_modules\electron\dist\electron.exe')
  if (-not $hasBundledElectron) {
    $excludeDirs += 'node_modules'
  }
  $args = @($SourceDir, $TargetFull, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XD') + $excludeDirs + @('/XF', '*.log', '*.tmp')
  & robocopy @args | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed with exit code $LASTEXITCODE"
  }
}

$electronExe = Join-Path $TargetFull 'node_modules\electron\dist\electron.exe'
if (-not $SkipNpmInstall -and -not (Test-Path $electronExe)) {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw 'Electron runtime is not bundled and npm was not found in PATH. Install Node.js >= 20 or use the win-x64-full release package.'
  }
  Write-Host 'Installing Electron dependency via npm ...'
  Push-Location $TargetFull
  try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) {
      throw "npm install failed with exit code $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

Remove-Item (Join-Path $env:USERPROFILE '.agy-pet\paused.flag') -Force -ErrorAction SilentlyContinue
Write-Host 'Agy Pet installed successfully. Restart Antigravity or toggle the plugin under Customizations -> Plugins.'
