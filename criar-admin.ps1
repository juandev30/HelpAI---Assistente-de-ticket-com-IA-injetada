# Cria ou atualiza um administrador do HelpIA.
# Uso (na pasta raiz do projeto):  .\criar-admin.ps1
# A senha é lida com o PowerShell (não aparece na tela) e passada ao Python por variável
# de ambiente só deste processo - nunca pela linha de comando nem gravada em arquivo.
$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'

function Read-Secret($prompt) {
    $sec = Read-Host -Prompt $prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

Write-Host "`n=== HelpIA - criar administrador ===`n" -ForegroundColor Magenta
do {
    $email = (Read-Host 'E-mail').Trim()
    $okEmail = $email -match '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    if (-not $okEmail) { Write-Host '  E-mail inválido.' -ForegroundColor Red }
} until ($okEmail)
$name = (Read-Host 'Nome (aparece para os clientes)').Trim()

while ($true) {
    $pw = Read-Secret 'Senha (mín. 8, letras e números)'
    if ($pw.Length -lt 8) { Write-Host '  A senha deve ter pelo menos 8 caracteres.' -ForegroundColor Red; continue }
    if ($pw -notmatch '[A-Za-z]' -or $pw -notmatch '\d') { Write-Host '  Use letras e números na senha.' -ForegroundColor Red; continue }
    if ($pw -cne (Read-Secret 'Confirme a senha')) { Write-Host '  As senhas não conferem. Tente de novo.' -ForegroundColor Red; continue }
    break
}

$env:HELPIA_ADMIN_EMAIL = $email
$env:HELPIA_ADMIN_NAME = $name
$env:HELPIA_ADMIN_PASSWORD = $pw
$env:PYTHONIOENCODING = 'utf-8'
try {
    Push-Location $backend
    & .\.venv\Scripts\python.exe criar_admin.py
    $code = $LASTEXITCODE
} finally {
    Pop-Location
    Remove-Item Env:HELPIA_ADMIN_PASSWORD, Env:HELPIA_ADMIN_EMAIL, Env:HELPIA_ADMIN_NAME -ErrorAction SilentlyContinue
    $pw = $null
}
exit $code
