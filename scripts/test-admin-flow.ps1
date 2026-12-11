# Teste de integracao - Etapa 7 (administracao master)
# Valida gestao de usuarios, papeis, protecoes e auditoria.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()

$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$staff = New-Object Microsoft.PowerShell.Commands.WebRequestSession

function Test-Step([string]$name, [scriptblock]$test) {
    try {
        $ok = & $test
        if ($ok) { Write-Output "  [PASS] $name"; $script:results += "PASS: $name" }
        else { Write-Output "  [FAIL] $name"; $script:results += "FAIL: $name" }
    } catch {
        Write-Output "  [FAIL] $name -> $($_.Exception.Message)"
        $script:results += "FAIL: $name"
    }
}

function Get-Status([string]$url, $session) {
    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.AllowAutoRedirect = $false
    $request.Method = 'GET'
    $request.Timeout = 20000
    if ($session) { $request.CookieContainer = $session.Cookies }
    try { $response = $request.GetResponse(); $code=[int]$response.StatusCode; $response.Close(); return $code }
    catch [System.Net.WebException] { if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }; return 0 }
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$login = $null

# Credenciais SEMPRE por variavel de ambiente. Nenhuma senha no repositorio.
# Uso: $env:ADMIN_EMAIL='admin@exemplo.com'; $env:ADMIN_PASSWORD='...'
$adminEmail = if ($env:ADMIN_EMAIL) { $env:ADMIN_EMAIL } else { 'admin@barbermax.local' }
$adminPassword = $env:ADMIN_PASSWORD
$newAdminPassword = $env:ADMIN_NEW_PASSWORD

if (-not $adminPassword) {
    Write-Output '  ERRO: defina $env:ADMIN_PASSWORD antes de rodar este teste.'
    Write-Output '  Ex.: $env:ADMIN_PASSWORD="sua-senha"; powershell -File scripts/test-admin-flow.ps1'
    exit 1
}

try {
    $login = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
        -Body (@{email=$adminEmail;password=$adminPassword} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30
} catch {
    Write-Output "  ERRO: nao foi possivel autenticar $adminEmail."
    exit 1
}

Write-Output "  Admin autenticado: $($login.user.email)"

# A conta pode nascer com troca de senha obrigatoria; nesse caso, use
# ADMIN_NEW_PASSWORD para definir a nova senha durante o teste.
if ($login.user.mustChangePassword) {
    if (-not $newAdminPassword) {
        Write-Output '  ERRO: a conta exige troca de senha. Defina $env:ADMIN_NEW_PASSWORD.'
        exit 1
    }

    Invoke-RestMethod -Uri "$base/api/v1/me/password" -Method POST -ContentType 'application/json' `
        -Body (@{
            currentPassword = $adminPassword
            newPassword = $newAdminPassword
            confirmPassword = $newAdminPassword
        } | ConvertTo-Json) -WebSession $admin -TimeoutSec 30 | Out-Null

    $admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
        -Body (@{email=$adminEmail;password=$newAdminPassword} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30 | Out-Null
    Write-Output '  Senha do admin trocada.'
}

Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) `
    -WebSession $staff -TimeoutSec 30 | Out-Null

Write-Output ''
Write-Output '=== 1. GESTAO DE USUARIOS ==='

$newUserId = $null
$newUserEmail = "gerente.$stamp@teste.local"

Test-Step 'Admin cria usuario profissional' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/users" -Method POST -ContentType 'application/json' `
        -Body (@{name="Gerente Teste $stamp"; email=$newUserEmail; role='PROFESSIONAL'} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30
    $script:newUserId = $r.id
    $script:tempPassword = $r.temporaryPassword
    return ($null -ne $r.id) -and ($r.temporaryPassword.Length -ge 12)
}

Test-Step 'Usuario criado exige troca de senha no primeiro login' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
        -Body (@{email=$newUserEmail;password=$script:tempPassword} | ConvertTo-Json) -TimeoutSec 30
    return $r.user.mustChangePassword -eq $true
}

Test-Step 'E-mail duplicado e rejeitado (422)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/users" -Method POST -ContentType 'application/json' `
            -Body (@{name='Duplicado'; email=$newUserEmail; role='CLIENT'} | ConvertTo-Json) `
            -WebSession $admin -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Listagem de usuarios inclui o novo' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/users?q=Gerente%20Teste" -WebSession $admin -TimeoutSec 30
    return [bool]($r.users | Where-Object { $_.id -eq $script:newUserId })
}

Test-Step 'Desativar usuario revoga o acesso' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/users/$($script:newUserId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{action='status'; status='INACTIVE'} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30 | Out-Null

    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
            -Body (@{email=$newUserEmail;password=$script:tempPassword} | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -in @(401, 403)
    }
}

Test-Step 'Reativar devolve o acesso' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/users/$($script:newUserId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{action='status'; status='ACTIVE'} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30 | Out-Null

    $r = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
        -Body (@{email=$newUserEmail;password=$script:tempPassword} | ConvertTo-Json) -TimeoutSec 30
    return ($null -ne $r.user.id)
}

Write-Output ''
Write-Output '=== 2. PROTECOES DE SEGURANCA ==='

Test-Step 'Admin nao desativa a propria conta' {
    $me = (Invoke-RestMethod -Uri "$base/api/v1/admin/users?q=admin@barbermax.local" -WebSession $admin).users[0]
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/users/$($me.id)" -Method PATCH -ContentType 'application/json' `
            -Body (@{action='status'; status='INACTIVE'} | ConvertTo-Json) `
            -WebSession $admin -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 409 }
}

Test-Step 'Admin nao remove o proprio papel ADMIN' {
    $me = (Invoke-RestMethod -Uri "$base/api/v1/admin/users?q=admin@barbermax.local" -WebSession $admin).users[0]
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/users/$($me.id)" -Method PATCH -ContentType 'application/json' `
            -Body (@{action='roles'; roles=@('PROFESSIONAL')} | ConvertTo-Json) `
            -WebSession $admin -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 409 }
}

Test-Step 'Profissional nao acessa gestao de usuarios (403)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/users" -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Test-Step 'Profissional nao acessa auditoria (403)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/audit" -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Test-Step 'Senha ou hash nunca aparecem na auditoria' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/audit?limit=200" -WebSession $admin -TimeoutSec 30
    $json = $r.logs | ConvertTo-Json -Depth 8
    return -not ($json -match 'argon2|passwordHash|password_hash|\$argon2')
}

Write-Output ''
Write-Output '=== 3. AUDITORIA ==='

Test-Step 'Criacao de usuario registrada na auditoria' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/audit?action=user.admin_create&limit=50" -WebSession $admin -TimeoutSec 30
    return $r.logs.Count -ge 1
}

Test-Step 'Alteracao de status registrada com antes e depois' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/audit?action=user.status_change&limit=50" -WebSession $admin -TimeoutSec 30
    $entry = $r.logs | Select-Object -First 1
    return ($null -ne $entry) -and ($null -ne $entry.before) -and ($null -ne $entry.after)
}

Test-Step 'Filtro por entidade funciona' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/audit?entity=user&limit=50" -WebSession $admin -TimeoutSec 30
    return ($r.logs.Count -ge 1) -and -not ($r.logs | Where-Object { $_.entity -ne 'user' })
}

Write-Output ''
Write-Output '=== 4. INDICADORES E PAGINAS ==='

Test-Step 'Overview da plataforma responde' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/overview" -WebSession $admin -TimeoutSec 30
    return ($r.overview.users.total -ge 1) -and ($null -ne $r.overview.finance)
}

Test-Step 'Pagina de usuarios carrega para admin' {
    return (Get-Status "$base/admin/usuarios" $admin) -eq 200
}

Test-Step 'Pagina de auditoria carrega para admin' {
    return (Get-Status "$base/admin/auditoria" $admin) -eq 200
}

Test-Step 'Profissional e redirecionado de /admin/usuarios' {
    $code = Get-Status "$base/admin/usuarios" $staff
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303)
}

Write-Output ''
Write-Output '=== 5. LIMPEZA ==='

Test-Step 'Desativa o usuario de teste' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/users/$($script:newUserId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{action='status'; status='INACTIVE'} | ConvertTo-Json) `
        -WebSession $admin -TimeoutSec 30 | Out-Null
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/users?q=Gerente%20Teste" -WebSession $admin -TimeoutSec 30
    $found = $r.users | Where-Object { $_.id -eq $script:newUserId }
    return $found.status -eq 'INACTIVE'
}

Write-Output ''
Write-Output '============================================'
$passed = ($results | Where-Object { $_ -like 'PASS:*' }).Count
$failed = ($results | Where-Object { $_ -like 'FAIL:*' }).Count
Write-Output "RESULTADO: $passed passaram, $failed falharam"
if ($failed -gt 0) {
    Write-Output ''
    Write-Output 'Falhas:'
    $results | Where-Object { $_ -like 'FAIL:*' } | ForEach-Object { Write-Output "  $_" }
}
Write-Output '============================================'
