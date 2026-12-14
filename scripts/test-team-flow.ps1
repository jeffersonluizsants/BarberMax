# Teste de integracao - Modulo A (equipe e permissoes)
# Valida criacao de funcionarios com login proprio, escopo de agenda e RBAC.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()

$owner = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$barber = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$reception = New-Object Microsoft.PowerShell.Commands.WebRequestSession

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

function Invoke-Api([string]$method, [string]$url, $session, $body) {
    try {
        $params = @{
            Uri = $url; Method = $method; ContentType = 'application/json'
            WebSession = $session; TimeoutSec = 30
        }
        if ($null -ne $body) { $params.Body = ($body | ConvertTo-Json -Depth 6) }
        $response = Invoke-RestMethod @params
        return @{ status = 200; body = $response }
    } catch {
        $status = 0
        $payload = $null
        if ($_.Exception.Response) {
            $status = [int]$_.Exception.Response.StatusCode
            try {
                $stream = $_.Exception.Response.GetResponseStream()
                $reader = New-Object System.IO.StreamReader($stream)
                $text = $reader.ReadToEnd()
                if ($text) { $payload = $text | ConvertFrom-Json }
            } catch { }
        }
        return @{ status = $status; body = $payload }
    }
}

function Login([string]$email, [string]$password, $session) {
    return Invoke-Api 'POST' "$base/api/v1/auth/login" $session @{
        email = $email; password = $password
    }
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$barberEmail = "barbeiro.$stamp@demo.local"
$receptionEmail = "recepcao.$stamp@demo.local"
$barberPassword = 'Barbeiro1234'
$receptionPassword = 'Recepcao1234'

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$login = Login 'profissional@demo.local' 'Demo1234' $owner
if ($login.status -ne 200) {
    Write-Output "  ERRO: nao foi possivel autenticar o proprietario ($($login.status))."
    exit 1
}
Write-Output "  Proprietario autenticado: $($login.body.user.email)"

Write-Output ''
Write-Output '=== 1. LISTAGEM DA EQUIPE ==='

Test-Step 'GET /admin/team responde com a equipe' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $owner
    $r.status -eq 200 -and @($r.body.team).Count -ge 1
}

Test-Step 'profissional demo aparece na lista' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $owner
    (@($r.body.team | Where-Object { $_.email -eq 'profissional@demo.local' }).Count) -ge 1
}

Write-Output ''
Write-Output '=== 2. CADASTRO DE BARBEIRO ==='

$createdBarber = Invoke-Api 'POST' "$base/api/v1/admin/team" $owner @{
    name = 'Barbeiro Teste'
    email = $barberEmail
    phone = '(71) 98888-7777'
    role = 'BARBER'
    specialty = 'Degradê'
    acceptsOnlineBooking = $true
}
$barberTempPassword = $createdBarber.body.temporaryPassword

Test-Step 'POST /admin/team cria conta e devolve senha temporaria' {
    $createdBarber.status -eq 200 -and $barberTempPassword.Length -ge 8
}

Test-Step 'barbeiro aparece ativo com papel BARBER' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $owner
    $row = $r.body.team | Where-Object { $_.email -eq $barberEmail }
    $null -ne $row -and $row.isActive -and ($row.roles -contains 'BARBER')
}

Test-Step 'e-mail duplicado e recusado com 422' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/team" $owner @{
        name = 'Duplicado'; email = $barberEmail; role = 'BARBER'
    }
    $r.status -eq 422
}

Test-Step 'papel ADMIN nao pode ser criado pelo modulo de equipe' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/team" $owner @{
        name = 'Invasor'; email = "invasor.$stamp@demo.local"; role = 'ADMIN'
    }
    $r.status -eq 422
}

Write-Output ''
Write-Output '=== 3. LOGIN E ESCOPO DO BARBEIRO ==='

$barberLogin = Login $barberEmail $barberTempPassword $barber
Test-Step 'primeiro acesso exige troca de senha' {
    $barberLogin.status -eq 200 -and $barberLogin.body.user.mustChangePassword -and $barberLogin.body.redirectTo -eq '/trocar-senha'
}

Test-Step 'antes da troca, API operacional e bloqueada (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $barber
    $r.status -eq 403 -and $r.body.error.code -eq 'FORBIDDEN'
}

$changed = Invoke-Api 'POST' "$base/api/v1/me/password" $barber @{
    currentPassword = $barberTempPassword
    newPassword = $barberPassword
    confirmPassword = $barberPassword
}
Test-Step 'troca de senha conclui' { $changed.status -eq 200 }

$barberLogin = Login $barberEmail $barberPassword $barber
Test-Step 'barbeiro entra com a nova senha' {
    $barberLogin.status -eq 200 -and $barberLogin.body.redirectTo -eq '/painel/agenda'
}

Test-Step 'barbeiro NAO acessa a gestao de equipe (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $barber
    $r.status -eq 403
}

Test-Step 'barbeiro NAO acessa o financeiro (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/finance/summary" $barber
    $r.status -eq 403
}

$env:PGPASSWORD = 'postgres'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$foreignAppointment = & $psql -U postgres -h 127.0.0.1 -d barbermax_dev -tAc "SELECT a.id FROM appointments a JOIN professionals p ON p.id = a.professional_id WHERE p.display_name = 'Profissional Demonstração' LIMIT 1"
$foreignAppointment = "$foreignAppointment".Trim()

Test-Step 'barbeiro NAO altera atendimento de outro profissional (403)' {
    if (-not $foreignAppointment) { return $false }
    $r = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$foreignAppointment/transition" $barber @{ target = 'CONFIRMED' }
    $r.status -eq 403
}

Test-Step 'agenda do barbeiro abre (pagina 200)' {
    $request = [System.Net.HttpWebRequest]::Create("$base/painel/agenda")
    $request.AllowAutoRedirect = $false
    $request.CookieContainer = $barber.Cookies
    try {
        $response = $request.GetResponse()
        $code = [int]$response.StatusCode
        $response.Close()
        return $code -eq 200
    } catch [System.Net.WebException] {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode -eq 200 }
        return $false
    }
}

Write-Output ''
Write-Output '=== 4. RECEPCIONISTA ==='

$createdReception = Invoke-Api 'POST' "$base/api/v1/admin/team" $owner @{
    name = 'Recepcao Teste'
    email = $receptionEmail
    role = 'RECEPTIONIST'
}
$receptionTempPassword = $createdReception.body.temporaryPassword

Test-Step 'recepcionista e criada' { $createdReception.status -eq 200 }

$receptionLogin = Login $receptionEmail $receptionTempPassword $reception
Invoke-Api 'POST' "$base/api/v1/me/password" $reception @{
    currentPassword = $receptionTempPassword
    newPassword = $receptionPassword
    confirmPassword = $receptionPassword
} | Out-Null
$receptionLogin = Login $receptionEmail $receptionPassword $reception

Test-Step 'recepcionista entra e cai na agenda' {
    $receptionLogin.status -eq 200 -and $receptionLogin.body.redirectTo -eq '/painel/agenda'
}

Test-Step 'recepcionista consulta clientes (200)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/customers?q=cliente" $reception
    $r.status -eq 200
}

Test-Step 'recepcionista NAO acessa financeiro (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/finance/summary" $reception
    $r.status -eq 403
}

Test-Step 'recepcionista NAO gerencia equipe (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/team" $reception
    $r.status -eq 403
}

Write-Output ''
Write-Output '=== 5. DESATIVACAO E REATIVACAO ==='

$barberRow = (Invoke-Api 'GET' "$base/api/v1/admin/team" $owner).body.team | Where-Object { $_.email -eq $barberEmail }

$deactivated = Invoke-Api 'POST' "$base/api/v1/admin/team/$($barberRow.id)/status" $owner @{ isActive = $false }
Test-Step 'desativar funcionario responde 200' { $deactivated.status -eq 200 }

Test-Step 'login do barbeiro desativado e recusado (403)' {
    $attempt = Login $barberEmail $barberPassword (New-Object Microsoft.PowerShell.Commands.WebRequestSession)
    $attempt.status -eq 403 -and $attempt.body.error.code -eq 'ACCOUNT_INACTIVE'
}

$reactivated = Invoke-Api 'POST' "$base/api/v1/admin/team/$($barberRow.id)/status" $owner @{ isActive = $true }
Test-Step 'reativar funcionario responde 200' { $reactivated.status -eq 200 }

Test-Step 'login volta a funcionar apos reativacao' {
    $attempt = Login $barberEmail $barberPassword (New-Object Microsoft.PowerShell.Commands.WebRequestSession)
    $attempt.status -eq 200
}

Write-Output ''
Write-Output '=== 6. LIMPEZA ==='

# Remove as contas de teste (não têm atendimentos) para não poluir a equipe.
$emailsSql = "'$barberEmail','$receptionEmail'"
& $psql -U postgres -h 127.0.0.1 -d barbermax_dev -c "DELETE FROM professionals WHERE user_id IN (SELECT id FROM users WHERE email IN ($emailsSql));" | Out-Null
& $psql -U postgres -h 127.0.0.1 -d barbermax_dev -c "DELETE FROM users WHERE email IN ($emailsSql);" | Out-Null
Write-Output '  Contas de teste removidas.'

Write-Output ''
$failed = @($results | Where-Object { $_ -like 'FAIL:*' }).Count
$passed = @($results | Where-Object { $_ -like 'PASS:*' }).Count
Write-Output "RESULTADO: $passed passaram, $failed falharam."
if ($failed -gt 0) { exit 1 }
