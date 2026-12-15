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
# Lê uma URL local; devolve o texto ou $null (porta fechada, erro, outro app que não responde).
function Get-Local($url) {
    try { (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3).Content } catch { $null }
}
# Uma porta ocupada só conta como HelpIA se responder como o HelpIA: outro projeto pode estar nela.
function Test-HelpIAApi($port) { $r = Get-Local "http://127.0.0.1:$port/api/health"; [bool]($r -and $r -match '"ai_mode"') }
function Test-HelpIAWeb($port) { $r = Get-Local "http://localhost:$port/"; [bool]($r -and $r -match '<title>HelpIA') }
function Find-FreePort($from, $to) { foreach ($p in $from..$to) { if (-not (Test-Port $p)) { return $p } }; return $null }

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

# 2. Backend (porta 8000; se outro programa estiver nela, usa a próxima livre)
$apiPort = $null
foreach ($p in 8000..8010) { if (Test-HelpIAApi $p) { $apiPort = $p; break } }
if ($apiPort) { Write-Host "  OK  Backend já está rodando (porta $apiPort)" -ForegroundColor Green }
else {
    $apiPort = Find-FreePort 8000 8010
    if (-not $apiPort) { Write-Host "  ERRO  Nenhuma porta livre entre 8000 e 8010 para o backend." -ForegroundColor Red; exit 1 }
    if ($apiPort -ne 8000) { Write-Host "  AVISO  A porta 8000 está ocupada por outro programa; usando a $apiPort." -ForegroundColor Yellow }
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='HelpIA backend'; Set-Location '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port $apiPort" -WindowStyle Minimized
    if (-not (Wait-Port $apiPort 'Backend')) { exit 1 }
}

# 3. Frontend (porta 5173; se outro projeto estiver nela, usa a próxima livre)
$webPort = $null
foreach ($p in 5173..5183) { if (Test-HelpIAWeb $p) { $webPort = $p; break } }
if ($webPort) { Write-Host "  OK  Frontend já está rodando (porta $webPort)" -ForegroundColor Green }
else {
    $webPort = Find-FreePort 5173 5183
    if (-not $webPort) { Write-Host "  ERRO  Nenhuma porta livre entre 5173 e 5183 para o frontend." -ForegroundColor Red; exit 1 }
    if ($webPort -ne 5173) { Write-Host "  AVISO  A porta 5173 está ocupada por outro projeto; usando a $webPort." -ForegroundColor Yellow }
    Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='HelpIA frontend'; `$env:HELPIA_API_PORT='$apiPort'; Set-Location '$root\frontend'; npx vite --port $webPort --strictPort" -WindowStyle Minimized
    if (-not (Wait-Port $webPort 'Frontend')) { exit 1 }
}

Write-Host "`nPronto!" -ForegroundColor Green
Write-Host "  Portal do cliente:   http://localhost:$webPort/"
Write-Host "  Painel admin:        http://localhost:$webPort/admin"
Write-Host "  API (docs):          http://localhost:$apiPort/docs`n"
Write-Host "Para parar: feche as janelas 'HelpIA backend', 'HelpIA frontend' e a do mysqld.`n"
Start-Process "http://localhost:$webPort/admin"
