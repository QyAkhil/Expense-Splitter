# Start both FastAPI backend (port 8000) and React Vite frontend (port 5173)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting HostelSplit backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$backend = Start-Process -FilePath "$root\backend\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "main:app", "--reload", "--port", "8000" `
    -WorkingDirectory "$root\backend" `
    -PassThru

Write-Host "Starting HostelSplit frontend on http://localhost:5173 ..." -ForegroundColor Green
try {
    Set-Location "$root\frontend"
    npm run dev
}
finally {
    if ($backend -and !$backend.HasExited) {
        Write-Host "Stopping backend..." -ForegroundColor Yellow
        Stop-Process -Id $backend.Id -Force
    }
}
