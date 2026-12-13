# Start All JobHunt OS & Chrome Extension Servers
$root = "c:\Users\Legion\Downloads\Challenge finding job"

Write-Host "Starting Antigravity Chrome Bridge (:3847)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\chrome-agent-bridge'; node bridge/server.mjs"

Write-Host "Starting MailPulse Email Read Tracker (:3849)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\email-read-tracker'; node server/index.mjs"

Write-Host "Starting JobHunt OS Portal (:3860)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\jobhunt-hub'; node server.mjs"

Start-Sleep -Seconds 2
Start-Process "http://127.0.0.1:3860/"
Write-Host "All services launched! JobHunt OS opened at http://127.0.0.1:3860/" -ForegroundColor Green
