# Start Antigravity Chrome Bridge (if offline) + Survival Swarm (:3870)
$root = "c:\Users\Legion\Downloads\Challenge finding job"

$bridgeUp = $false
try {
  $r = Invoke-WebRequest -Uri "http://127.0.0.1:3847/status" -UseBasicParsing -TimeoutSec 2
  if ($r.StatusCode -eq 200) { $bridgeUp = $true }
} catch {}

if (-not $bridgeUp) {
  Write-Host "Starting Antigravity Chrome Bridge (:3847)..." -ForegroundColor Cyan
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\chrome-agent-bridge'; node bridge/server.mjs"
  Start-Sleep -Seconds 2
}

Write-Host "Starting Survival Swarm ($1,000 in 7 Days) on http://127.0.0.1:3870 ..." -ForegroundColor Red
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\survival-swarm'; node server.mjs"

Start-Sleep -Seconds 2
Start-Process "http://127.0.0.1:3870/"
Write-Host "Survival Swarm Dashboard opened at http://127.0.0.1:3870/" -ForegroundColor Green
