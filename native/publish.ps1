# Faqat barcha platformalar va imzolar tekshirilgandan keyin nashr qilish.
param([switch]$AdHocMac)
$ErrorActionPreference = "Stop"
$dist = Join-Path (Split-Path $PSScriptRoot) "dist"
$check = Join-Path (Split-Path $PSScriptRoot) "app\prepare_release.py"
if ($AdHocMac) { python $check --verify --adhoc-mac } else { python $check --verify }
if ($LASTEXITCODE -ne 0) { throw "Reliz tekshiruvdan o'tmadi" }
$j = Get-Content (Join-Path $dist "latest.json") -Encoding UTF8 -Raw | ConvertFrom-Json
$names = $j.platforms.PSObject.Properties | ForEach-Object { ($_.Value.url -split '/')[-1] } | Sort-Object -Unique
Push-Location $PSScriptRoot
try {
  foreach ($n in $names) {
    Write-Host "desk/$n"
    $options = @()
    if ($n.EndsWith(".dmg")) { $options = @("--content-type", "application/x-apple-diskimage") }
    wrangler r2 object put "kawaii-radio/desk/$n" --file (Join-Path $dist $n) --remote @options
    if ($LASTEXITCODE -ne 0) { throw "upload failed: $n" }
  }
  wrangler r2 object put "kawaii-radio/desk/install-linux.sh" --file (Join-Path $dist "install-linux.sh") --content-type "text/x-shellscript" --remote
  if ($LASTEXITCODE -ne 0) { throw "upload failed: install-linux.sh" }
  # the manifest last: the apps see the new version only once its files are there
  wrangler r2 object put "kawaii-radio/desk/latest.json" --file (Join-Path $dist "latest.json") --content-type "application/json" --remote
  if ($LASTEXITCODE -ne 0) { throw "upload failed: latest.json" }
  Write-Host "TAYYOR: v$($j.version) radio.kawaii.uz/apps da"
} finally { Pop-Location }
