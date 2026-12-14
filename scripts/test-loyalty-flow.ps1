# Teste de integracao - Modulo B (fidelidade e cartao de servicos)
# Valida pontos apenas com atendimento pago, idempotencia, resgate, entrega,
# estorno, meta do cartao e uso do beneficio sem gerar receita.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$env:PGPASSWORD = 'postgres'
$db = 'barbermax_dev'

$owner = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$client = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession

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
        $params = @{ Uri = $url; Method = $method; ContentType = 'application/json'; WebSession = $session; TimeoutSec = 30 }
        if ($null -ne $body) { $params.Body = ($body | ConvertTo-Json -Depth 8) }
        $response = Invoke-RestMethod @params
        return @{ status = 200; body = $response }
    } catch {
        $status = 0; $payload = $null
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

function Sql([string]$query) {
    $out = & $psql -U postgres -h 127.0.0.1 -d $db -tAc $query
    return "$out".Trim()
}

$script:usedStarts = @()

# Cria um agendamento em um horário realmente livre, tentando datas em ordem.
function New-TestAppointment {
    $dates = (Invoke-Api 'GET' "$base/api/v1/availability/dates?serviceId=$($service.id)&professionalId=$professionalId" $null).body.dates
    $openDates = @($dates | Where-Object { $_.hasSlots })

    foreach ($day in $openDates) {
        $slots = (Invoke-Api 'GET' "$base/api/v1/availability?serviceId=$($service.id)&professionalId=$professionalId&date=$($day.date)" $null).body.slots
        foreach ($slot in @($slots)) {
            $startsAt = ([datetime]$slot.startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
            if ($script:usedStarts -contains $startsAt) { continue }
            $r = Invoke-Api 'POST' "$base/api/v1/appointments" $client @{
                serviceId = $service.id
                professionalId = $professionalId
                startsAt = $startsAt
            }
            if ($r.status -eq 200 -or $r.status -eq 201) {
                $script:usedStarts += $startsAt
                return $r.body.appointment.id
            }
        }
    }
    return $null
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$clientEmail = "fidelidade.$stamp@teste.local"
$clientPhone = "74" + ((($stamp + 23) % 90000000) + 10000000)
$rewardName = "Recompensa Teste $stamp"
$rewardId = $null
$clientId = $null
$userId = $null
$originalGoal = 10

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$ownerLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $owner @{ email = 'profissional@demo.local'; password = 'Demo1234' }
if ($ownerLogin.status -ne 200) { Write-Output '  ERRO: proprietario nao autenticou'; exit 1 }

$adminPassword = if ($env:ADMIN_PASSWORD) { $env:ADMIN_PASSWORD } else { 'AdminForte!2026x' }
$adminLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $admin @{ email = 'admin@barbermax.local'; password = $adminPassword }
Write-Output "  Admin: $($adminLogin.status)"

$register = Invoke-Api 'POST' "$base/api/v1/auth/register" $client @{
    name = 'Cliente Fidelidade'
    email = $clientEmail
    phone = $clientPhone
    password = 'SenhaTeste123'
    acceptTerms = $true
}
if ($register.status -ne 200) { Write-Output "  ERRO: cadastro do cliente ($($register.status))"; exit 1 }

$clientId = Sql "SELECT c.id FROM customers c JOIN users u ON u.id=c.user_id WHERE u.email='$clientEmail'"
$userId = Sql "SELECT id FROM users WHERE email='$clientEmail'"

# Guarda a meta atual para restaurar no fim.
$originalGoal = [int](Sql "SELECT stamp_goal FROM loyalty_programs WHERE id='1'")

$catalog = (Invoke-Api 'GET' "$base/api/v1/catalog" $null).body
$service = $catalog.services[0]
$professionalId = $catalog.professionals[0].id
$pointsPerService = 10

try {

Write-Output ''
Write-Output '=== 1. AGENDAMENTO PAGO GERA PONTOS ==='

$dates = (Invoke-Api 'GET' "$base/api/v1/availability/dates?serviceId=$($service.id)&professionalId=$professionalId" $null).body.dates
$openDates = @($dates | Where-Object { $_.hasSlots })
Write-Output "  Datas com vaga: $($openDates.Count)"

$appointmentIds = @()

Test-Step 'cliente agenda o 1o atendimento' {
    $id = New-TestAppointment
    if ($id) {
        $script:appointmentIds += $id
        $script:firstAppointment = $id
    }
    return $null -ne $id
}

Test-Step 'conclusao com pagamento credita 10 pontos e 1 selo' {
    $id = $script:appointmentIds[0]
    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'CONFIRMED' } | Out-Null
    $r = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{
        target = 'COMPLETED'
        payment = @{ method = 'CASH'; markPaid = $true; amountCents = $service.priceCents }
    }
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $r.status -eq 200 -and $wallet.balance -eq $pointsPerService -and $wallet.stampsInCycle -eq 1 -and $wallet.earned -eq $pointsPerService
}

Test-Step 'repetir a conclusao NAO duplica pontos' {
    $id = $script:appointmentIds[0]
    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'COMPLETED' } | Out-Null
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $wallet.balance -eq $pointsPerService
}

Test-Step 'cliente ve extrato com um EARN' {
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    @($wallet.transactions | Where-Object { $_.kind -eq 'EARN' }).Count -eq 1
}

Write-Output ''
Write-Output '=== 2. ESTORNO REVERTE PONTOS E SELO ==='

Test-Step 'cancelar a receita devolve os pontos e remove o selo' {
    $id = $script:appointmentIds[0]
    $tx = Sql "SELECT id FROM financial_transactions WHERE appointment_id='$id' AND type='INCOME'"
    if (-not $tx) { return $false }
    $r = Invoke-Api 'PATCH' "$base/api/v1/admin/finance/transactions/$tx" $owner @{ action = 'cancel'; reason = 'Teste de estorno' }
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $r.status -eq 200 -and $wallet.balance -eq 0 -and $wallet.stampsInCycle -eq 0
}

Write-Output ''
Write-Output '=== 3. META DO CARTAO E RESGATE ==='

Test-Step 'admin cria recompensa de 5 pontos' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/loyalty/rewards" $admin @{
        name = $rewardName
        costPoints = 5
        kind = 'CUSTOM'
        isActive = $true
    }
    if ($r.status -eq 200 -or $r.status -eq 201) { $script:rewardId = $r.body.reward.id }
    return ($r.status -eq 200 -or $r.status -eq 201)
}

Test-Step 'admin reduz a meta para 1 e completa o 2o atendimento' {
    $put = Invoke-Api 'PUT' "$base/api/v1/admin/loyalty/program" $admin @{
        isActive = $true
        pointsPerService = 10
        productPointsPerTenReais = 1
        stampGoal = 1
        stampRewardLabel = 'Corte grátis'
        stampRewardServiceId = $null
    }
    if ($put.status -ne 200) { return $false }

    $id = New-TestAppointment
    if (-not $id) { return $false }
    $script:appointmentIds += $id

    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'CONFIRMED' } | Out-Null
    $done = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{
        target = 'COMPLETED'
        payment = @{ method = 'CASH'; markPaid = $true; amountCents = $service.priceCents }
    }
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    $script:stampRewardId = ($wallet.stampRewards | Where-Object { $_.status -eq 'AVAILABLE' } | Select-Object -First 1).id
    return $done.status -eq 200 -and $wallet.balance -eq 10 -and $null -ne $script:stampRewardId
}

Test-Step 'cliente resgata recompensa de 5 pontos' {
    $r = Invoke-Api 'POST' "$base/api/v1/loyalty/me/redemptions" $client @{ rewardId = $script:rewardId }
    if ($r.status -eq 200 -or $r.status -eq 201) { $script:redemptionId = $r.body.redemption.id }
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return ($r.status -eq 200 -or $r.status -eq 201) -and $wallet.balance -eq 5 -and $wallet.redemptions[0].status -eq 'PENDING'
}

Test-Step 'resgate acima do saldo e recusado' {
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    $expensive = $wallet.rewards | Where-Object { $_.costPoints -gt $wallet.balance } | Select-Object -First 1
    if (-not $expensive) { return $false }
    $r = Invoke-Api 'POST' "$base/api/v1/loyalty/me/redemptions" $client @{ rewardId = $expensive.id }
    return $r.status -eq 422
}

Test-Step 'profissional entrega o resgate' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/loyalty/redemptions/$($script:redemptionId)/deliver" $owner @{}
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    $row = $wallet.redemptions | Where-Object { $_.id -eq $script:redemptionId }
    return $r.status -eq 200 -and $row.status -eq 'DELIVERED'
}

Write-Output ''
Write-Output '=== 4. BENEFICIO DO CARTAO ==='

Test-Step 'concluir com beneficio NAO gera pontos nem receita' {
    $id = New-TestAppointment
    if (-not $id) { return $false }
    $script:appointmentIds += $id

    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'CONFIRMED' } | Out-Null
    $r = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{
        target = 'COMPLETED'
        payment = @{ method = 'CASH'; markPaid = $true; amountCents = 0 }
        useStampRewardId = $script:stampRewardId
    }

    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    $reward = $wallet.stampRewards | Where-Object { $_.id -eq $script:stampRewardId }
    $payments = [int](Sql "SELECT count(*) FROM payments WHERE appointment_id='$id'")
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE appointment_id='$id' AND type='INCOME'")
    return $r.status -eq 200 -and $reward.status -eq 'USED' -and $wallet.balance -eq 5 -and $wallet.stampsInCycle -eq 0 -and $payments -eq 0 -and $income -eq 0 -and $r.body.revenueCents -eq 0
}

Test-Step 'cancelamento de resgate devolve os pontos' {
    $r = Invoke-Api 'POST' "$base/api/v1/loyalty/me/redemptions" $client @{ rewardId = $script:rewardId }
    if ($r.status -ne 200 -and $r.status -ne 201) { return $false }
    $id = $r.body.redemption.id
    $cancel = Invoke-Api 'POST' "$base/api/v1/loyalty/me/redemptions/$id/cancel" $client $null
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $cancel.status -eq 200 -and $wallet.balance -eq 5
}

Test-Step 'cliente NAO entrega o proprio resgate (403)' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/loyalty/redemptions/$($script:redemptionId)/deliver" $client @{}
    return $r.status -eq 403
}

} finally {
    # Restaura a meta original e limpa os dados de teste.
    Invoke-Api 'PUT' "$base/api/v1/admin/loyalty/program" $admin @{
        isActive = $true
        pointsPerService = 10
        productPointsPerTenReais = 1
        stampGoal = $script:originalGoal
        stampRewardLabel = 'Corte grátis'
        stampRewardServiceId = $null
    } | Out-Null

    if ($clientId) {
        Sql "DELETE FROM financial_transactions WHERE appointment_id IN (SELECT id FROM appointments WHERE customer_id='$clientId')" | Out-Null
        Sql "DELETE FROM payments WHERE appointment_id IN (SELECT id FROM appointments WHERE customer_id='$clientId')" | Out-Null
        Sql "DELETE FROM appointments WHERE customer_id='$clientId'" | Out-Null
        Sql "DELETE FROM customers WHERE id='$clientId'" | Out-Null
    }
    if ($userId) { Sql "DELETE FROM users WHERE id='$userId'" | Out-Null }
    if ($rewardId) {
        Sql "DELETE FROM loyalty_redemptions WHERE reward_id='$rewardId'" | Out-Null
        Sql "DELETE FROM loyalty_rewards WHERE id='$rewardId'" | Out-Null
    }
    Write-Output '  Limpeza concluida.'
}

Write-Output ''
$failed = @($results | Where-Object { $_ -like 'FAIL:*' }).Count
$passed = @($results | Where-Object { $_ -like 'PASS:*' }).Count
Write-Output "RESULTADO: $passed passaram, $failed falharam."
if ($failed -gt 0) { exit 1 }
