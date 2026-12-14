# Inicia o HelpIA localmente: MySQL (opcional), backend FastAPI e frontend Vite.
# Uso:  .\iniciar-helpia.ps1
#
# MySQL: se já houver um MySQL na porta 3306 (serviço do Windows, WampServer, XAMPP, Docker...),
# ele é usado. Caso contrário, o script tenta iniciar o mysqld da pasta indicada em HELPIA_MYSQL_DIR
# ou, se não definida, a do WampServer mais recente em C:\wamp64\bin\mysql.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$mysqlDir = $env:HELPIA_MYSQL_DIR
if (-not $mysqlDir -and (Test-Path 'C:\wamp64\bin\mysql')) {
    $mysqlDir = (Get-ChildItem 'C:\wamp64\bin\mysql' -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
}

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Port($port, $name, $seconds = 40) {
    for ($i = 0; $i -lt $seconds * 2; $i++) { if (Test-Port $port) { Write-Host "  OK  $name (porta $port)" -ForegroundColor Green; return $true }; Start-Sleep -Milliseconds 500 }
    Write-Host "  ERRO  $name não respondeu na porta $port" -ForegroundColor Red; return $false
}

Write-Host "`nIniciando HelpIA...`n" -ForegroundColor Magenta

# 1. MySQL
if (Test-Port 3306) { Write-Host "  OK  MySQL já está rodando" -ForegroundColor Green }
elseif (-not $mysqlDir -or -not (Test-Path "$mysqlDir\bin\mysqld.exe")) {
    Write-Host "  ERRO  MySQL não está rodando e nenhum mysqld foi encontrado." -ForegroundColor Red
    Write-Host "        Inicie seu MySQL ou defina HELPIA_MYSQL_DIR com a pasta do MySQL." -ForegroundColor Red
    exit 1
}
else {
    Start-Process -FilePath "$mysqlDir\bin\mysqld.exe" -ArgumentList "--defaults-file=`"$mysqlDir\my.ini`"", '--console' -WindowStyle Minimized
    if (-not (Wait-Port 3306 'MySQL')) { exit 1 }
}

# 2. Backend
if (Test-Port 8000) { Write-Host "  OK  Backend já está rodando" -ForegroundColor Green }
else {
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='HelpIA backend'; Set-Location '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000" -WindowStyle Minimized
    if (-not (Wait-Port 8000 'Backend')) { exit 1 }
}

# 3. Frontend
if (Test-Port 5173) { Write-Host "  OK  Frontend já está rodando" -ForegroundColor Green }
else {
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='HelpIA frontend'; Set-Location '$root\frontend'; npm run dev" -WindowStyle Minimized
    if (-not (Wait-Port 5173 'Frontend')) { exit 1 }
}

Write-Host "`nPronto!" -ForegroundColor Green
Write-Host "  Portal do cliente:   http://localhost:5173/"
Write-Host "  Painel admin:        http://localhost:5173/admin"
Write-Host "  API (docs):          http://localhost:8000/docs`n"
Write-Host "Para parar: feche as janelas 'HelpIA backend', 'HelpIA frontend' e a do mysqld.`n"
Start-Process 'http://localhost:5173/admin'
