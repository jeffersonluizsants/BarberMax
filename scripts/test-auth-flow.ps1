# Teste de integracao real via HTTP - Etapa 2
# Executa contra o servidor local (localhost:3000) e o banco barbermax_dev.
# Valida: cadastro, login, sessao, autorizacao e isolamento entre perfis.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'

# Senha do admin: SEMPRE por variavel de ambiente. Nunca versionar senha.
# Uso: $env:ADMIN_PASSWORD='...'; powershell -File scripts/test-auth-flow.ps1
if (-not $env:ADMIN_PASSWORD) {
    Write-Output '  [SKIP] Definir $env:ADMIN_PASSWORD para testar o login do admin.'
}
$results = @()

# Sessoes com cookie jar separado
$clientSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$adminSession  = New-Object Microsoft.PowerShell.Commands.WebRequestSession

function Test-Step([string]$name, [scriptblock]$test) {
    try {
        $ok = & $test
        if ($ok) {
            Write-Output "  [PASS] $name"
            $script:results += "PASS: $name"
        } else {
            Write-Output "  [FAIL] $name"
            $script:results += "FAIL: $name"
        }
    } catch {
        Write-Output "  [FAIL] $name -> $($_.Exception.Message)"
        $script:results += "FAIL: $name"
    }
}

# GET sem seguir redirect, devolvendo o status bruto (PowerShell 5.1 compativel)
function Get-Status([string]$url, $session) {
    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.AllowAutoRedirect = $false
    $request.Method = 'GET'
    $request.Timeout = 20000
    if ($session) {
        $request.CookieContainer = $session.Cookies
    }
    try {
        $response = $request.GetResponse()
        $code = [int]$response.StatusCode
        $response.Close()
        return $code
    } catch [System.Net.WebException] {
        if ($_.Exception.Response) {
            return [int]$_.Exception.Response.StatusCode
        }
        return 0
    }
}

function New-TestPhone([int]$seed) {
    # Gera um telefone unico de 11 digitos baseado em timestamp + seed.
    $digits = (([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + $seed) % 90000000) + 10000000
    return "71$digits"
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$clientEmail = "cliente.$stamp@teste.local"
$clientPhone = New-TestPhone 1

Write-Output ''
Write-Output '=== 1. CADASTRO DE CLIENTE ==='

Test-Step 'Cadastro retorna 201 e cria sessao' {
    $body = @{
        name = 'Cliente Teste Automatizado'
        email = $clientEmail
        phone = $clientPhone
        password = 'SenhaTeste123'
        acceptTerms = $true
    } | ConvertTo-Json

    $r = Invoke-WebRequest -Uri "$base/api/v1/auth/register" -Method POST `
        -ContentType 'application/json' -Body $body -WebSession $clientSession `
        -UseBasicParsing -TimeoutSec 30

    $data = $r.Content | ConvertFrom-Json
    return ($r.StatusCode -eq 201) -and ($data.user.email -eq $clientEmail) -and ($data.redirectTo -eq '/minha-conta')
}

Test-Step 'Telefone normalizado para DDI 55 + DDD' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/me" -Method PATCH -ContentType 'application/json' `
        -Body (@{ name='Cliente Teste Automatizado'; phone=$clientPhone } | ConvertTo-Json) `
        -WebSession $clientSession -UseBasicParsing -TimeoutSec 30
    # A API normaliza; validamos o formato pelo banco em teste separado.
    return $r.StatusCode -eq 200
}

Test-Step 'E-mail duplicado retorna 409' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/register" -Method POST `
            -ContentType 'application/json' `
            -Body (@{ name='Duplicado'; email=$clientEmail; phone=(New-TestPhone 2); password='SenhaTeste123'; acceptTerms=$true } | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 409
    }
}

Test-Step 'Senha fraca retorna 422' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/register" -Method POST `
            -ContentType 'application/json' `
            -Body (@{ name='Fraco'; email="fraco.$stamp@teste.local"; phone=(New-TestPhone 3); password='12345678'; acceptTerms=$true } | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 422
    }
}

Test-Step 'Sem aceitar termos retorna 422' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/register" -Method POST `
            -ContentType 'application/json' `
            -Body (@{ name='Sem Termos'; email="semtermos.$stamp@teste.local"; phone=(New-TestPhone 4); password='SenhaTeste123'; acceptTerms=$false } | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 422
    }
}

Write-Output ''
Write-Output '=== 2. SESSAO E AREA PROTEGIDA ==='

Test-Step 'Cliente acessa /minha-conta autenticado' {
    $r = Invoke-WebRequest -Uri "$base/minha-conta" -WebSession $clientSession -UseBasicParsing -TimeoutSec 30
    return ($r.StatusCode -eq 200) -and ($r.Content -match 'Minha conta')
}

Test-Step 'Cliente NAO acessa /painel (bloqueado)' {
    $code = Get-Status "$base/painel" $clientSession
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303) -or ($code -eq 404)
}

Test-Step 'Cliente NAO acessa /admin (bloqueado)' {
    $code = Get-Status "$base/admin" $clientSession
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303) -or ($code -eq 404)
}

Test-Step 'Acesso sem sessao a rota privada redireciona' {
    $code = Get-Status "$base/minha-conta" $null
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303)
}

Test-Step 'API protegida sem sessao retorna 401' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/me" -Method PATCH -ContentType 'application/json' `
            -Body (@{name='Hack';phone=(New-TestPhone 5)} | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 401
    }
}

Write-Output ''
Write-Output '=== 3. LOGIN E CREDENCIAIS ==='

Test-Step 'Login com senha errada retorna 401' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
            -Body (@{email=$clientEmail;password='SenhaErrada999'} | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 401
    }
}

Test-Step 'Login com e-mail inexistente retorna 401' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
            -Body (@{email="naoexiste.$stamp@teste.local";password='SenhaTeste123'} | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 401
    }
}

Test-Step 'Login do admin master funciona' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
        -Body (@{email='admin@barbermax.local';password=$env:ADMIN_PASSWORD} | ConvertTo-Json) `
        -WebSession $adminSession -UseBasicParsing -TimeoutSec 30
    $data = $r.Content | ConvertFrom-Json
    # Admin novo vai para /trocar-senha; admin ja configurado vai para /admin.
    return ($r.StatusCode -eq 200) -and ($data.redirectTo -in @('/trocar-senha', '/admin'))
}

Write-Output ''
Write-Output '=== 4. ISOLAMENTO ENTRE PERFIS ==='

Test-Step 'Admin acessa area administrativa ou e levado a trocar senha' {
    $code = Get-Status "$base/admin" $adminSession
    # 200 = senha ja configurada; 307 = redirecionado para /trocar-senha.
    return ($code -eq 200) -or ($code -eq 307)
}

Test-Step 'Pagina /trocar-senha e acessivel ao admin' {
    $code = Get-Status "$base/trocar-senha" $adminSession
    return $code -eq 200
}

Write-Output ''
Write-Output '=== 5. LOGOUT E REVOGACAO ==='

Test-Step 'Logout retorna 200' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/auth/logout" -Method POST -WebSession $clientSession -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Apos logout, sessao nao vale mais' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/me" -Method PATCH -ContentType 'application/json' `
            -Body (@{name='Depois Logout';phone=(New-TestPhone 6)} | ConvertTo-Json) `
            -WebSession $clientSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 401
    }
}

Write-Output ''
Write-Output '=== 6. RECUPERACAO DE SENHA ==='

Test-Step 'Pedido de reset retorna mensagem generica' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/auth/forgot-password" -Method POST -ContentType 'application/json' `
        -Body (@{email=$clientEmail} | ConvertTo-Json) -UseBasicParsing -TimeoutSec 30
    $data = $r.Content | ConvertFrom-Json
    return ($r.StatusCode -eq 200) -and ($data.ok -eq $true)
}

Test-Step 'Reset com token invalido retorna erro claro' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/auth/reset-password" -Method POST -ContentType 'application/json' `
            -Body (@{token='token-invalido';password='NovaSenha123';confirmPassword='NovaSenha123'} | ConvertTo-Json) `
            -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        $code = $_.Exception.Response.StatusCode.value__
        return ($code -eq 400) -or ($code -eq 422)
    }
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
