# Démarre automatiquement la stack JobHunt OS + Autopilot 30 min chaque matin à 08h30
$root = "c:\Users\Legion\Downloads\Challenge finding job"

function Start-IfNotListening($port, $workdir, $script) {
  $busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if (-not $busy) {
    Start-Process -FilePath "node" -ArgumentList $script -WorkingDirectory $workdir -WindowStyle Hidden
  }
}

Start-IfNotListening 3847 (Join-Path $root "chrome-agent-bridge") "bridge/server.mjs"
Start-IfNotListening 3849 (Join-Path $root "email-read-tracker") "server/index.mjs"
Start-IfNotListening 3860 (Join-Path $root "jobhunt-hub") "server.mjs"

Start-Sleep -Seconds 2
Start-Process "chrome.exe" "http://127.0.0.1:3860/"
