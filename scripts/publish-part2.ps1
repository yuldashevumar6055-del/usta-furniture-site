# Publishes the works listed in "<folder ending in ' 2'>\<subfolder>\site-projects.json" (the photos of 2026-11-15).
# ASCII only on purpose: the folder name is Cyrillic, so it is found by its ending instead of typed here.
$root = Split-Path -Parent $PSScriptRoot
$part2 = Get-ChildItem -Path $root -Directory | Where-Object { $_.Name -like '* 2' } | Select-Object -First 1
$list = Get-ChildItem -Path $part2.FullName -Recurse -Filter 'site-projects.json' | Select-Object -First 1
if (-not $list) { Write-Error 'site-projects.json not found'; exit 1 }
Write-Host "List: $($list.FullName)"
Set-Location $root
node --experimental-strip-types scripts/publish-photo-folder.ts --list $list.FullName --api https://usta-admin.yuldashevumar6055.workers.dev
