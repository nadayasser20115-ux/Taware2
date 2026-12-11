# Starts the backend and the frontend, each in its own window
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Start-Process powershell -ArgumentList "-NoExit","-Command","Set-Location '$root\emergency-backend'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit","-Command","Set-Location '$root\tawari-frontend'; npm run dev"
Write-Host "Started: backend (3000) and frontend (5173) in two windows" -ForegroundColor Green