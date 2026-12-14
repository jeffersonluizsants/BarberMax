# Teste de integracao - Modulo E (assinaturas)
# Valida solicitacao, ativacao por pagamento, consumo por atendimento sem
# receita, limite mensal, inadimplencia, reativacao, estorno e cancelamento.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$env:PGPASSWORD = 'postgres'
$db = 'barbermax_dev'

$owner = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$admin = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$client = New-Object Microsoft.PowerShell.Commands.WebRequestSession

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

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$clientEmail = "assinatura.$stamp@teste.local"
$clientPhone = "77" + ((($stamp + 41) % 90000000) + 10000000)
$planId = $null
$subscriptionId = $null
$customerId = $null
$userId = $null
$appointmentIds = @()

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$ownerLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $owner @{ email = 'profissional@demo.local'; password = 'Demo1234' }
if ($ownerLogin.status -ne 200) { Write-Output '  ERRO: proprietario nao autenticou'; exit 1 }

$adminPassword = if ($env:ADMIN_PASSWORD) { $env:ADMIN_PASSWORD } else { 'AdminForte!2026x' }
$adminLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $admin @{ email = 'admin@barbermax.local'; password = $adminPassword }
Write-Output "  Admin: $($adminLogin.status)"

$register = Invoke-Api 'POST' "$base/api/v1/auth/register" $client @{
    name = 'Cliente Assinatura'
    email = $clientEmail
    phone = $clientPhone
    password = 'SenhaTeste123'
    acceptTerms = $true
}
if ($register.status -ne 200 -and $register.status -ne 201) { Write-Output "  ERRO: cadastro ($($register.status))"; exit 1 }

$customerId = Sql "SELECT c.id FROM customers c JOIN users u ON u.id=c.user_id WHERE u.email='$clientEmail'"
$userId = Sql "SELECT id FROM users WHERE email='$clientEmail'"

$catalog = (Invoke-Api 'GET' "$base/api/v1/catalog" $null).body
$service = $catalog.services[0]
$professionalId = $catalog.professionals[0].id

try {

Write-Output ''
Write-Output '=== 1. PLANO E SOLICITACAO ==='

Test-Step 'admin cria plano de 1 servico para o teste' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscription-plans" $admin @{
        name = "Plano Teste $stamp"
        description = 'Plano automatizado'
        priceCents = 1000
        includedServices = 1
        durationDays = 30
        priorityBooking = $true
        benefits = @('Teste')
        serviceIds = @($service.id)
        isActive = $true
    }
    if ($r.status -eq 200 -or $r.status -eq 201) { $script:planId = $r.body.plan.id }
    return ($r.status -eq 200 -or $r.status -eq 201) -and $null -ne $script:planId
}

Test-Step 'cliente solicita assinatura (PENDING)' {
    $r = Invoke-Api 'POST' "$base/api/v1/subscriptions/me/request" $client @{ planId = $script:planId }
    if ($r.status -eq 200 -or $r.status -eq 201) { $script:subscriptionId = $r.body.subscription.id }
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    return ($r.status -eq 200 -or $r.status -eq 201) -and $view.subscription.status -eq 'PENDING' -and @($view.subscription.payments).Count -eq 1
}

Write-Output ''
Write-Output '=== 2. PAGAMENTO ATIVA O PLANO ==='

$paymentId = $null

Test-Step 'profissional confirma mensalidade e ativa' {
    $detail = (Invoke-Api 'GET' "$base/api/v1/admin/subscriptions/$($script:subscriptionId)" $owner).body.subscription
    $script:paymentId = $detail.payments[0].id
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/payments/$($script:paymentId)/pay" $owner @{
        action = 'pay'; method = 'PIX'
    }
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE subscription_payment_id='$($script:paymentId)' AND status='PAID'")
    return $r.status -eq 200 -and $view.subscription.status -eq 'ACTIVE' -and $income -eq 1
}

Test-Step 'pagar a mesma mensalidade duas vezes e recusado' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/payments/$($script:paymentId)/pay" $owner @{ action = 'pay'; method = 'CASH' }
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE subscription_payment_id='$($script:paymentId)'")
    return $r.status -eq 409 -and $income -eq 1
}

Write-Output ''
Write-Output '=== 3. USO NO ATENDIMENTO ==='

Test-Step 'cliente agenda e o atendimento oferece a assinatura' {
    $dates = (Invoke-Api 'GET' "$base/api/v1/availability/dates?serviceId=$($service.id)&professionalId=$professionalId" $null).body.dates
    $date = (@($dates | Where-Object { $_.hasSlots }))[0].date
    $slots = (Invoke-Api 'GET' "$base/api/v1/availability?serviceId=$($service.id)&professionalId=$professionalId&date=$date" $null).body.slots
    $startsAt = ([datetime]$slots[0].startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    $created = Invoke-Api 'POST' "$base/api/v1/appointments" $client @{ serviceId = $service.id; professionalId = $professionalId; startsAt = $startsAt }
    if ($created.status -ne 200 -and $created.status -ne 201) { return $false }
    $script:appointmentIds += $created.body.appointment.id
    $script:firstAppointment = $created.body.appointment.id
    $options = (Invoke-Api 'GET' "$base/api/v1/admin/subscriptions/appointments/$($script:firstAppointment)/options" $owner).body.options
    return @($options).Count -eq 1 -and $options[0].remaining -eq 1 -and $options[0].eligible
}

Test-Step 'concluir com assinatura nao gera pagamento nem receita' {
    $id = $script:firstAppointment
    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'CONFIRMED' } | Out-Null
    $r = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{
        target = 'COMPLETED'
        payment = @{ method = 'CASH'; markPaid = $true; amountCents = 0 }
        useSubscriptionId = $script:subscriptionId
    }
    $payments = [int](Sql "SELECT count(*) FROM payments WHERE appointment_id='$id'")
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE appointment_id='$id' AND type='INCOME'")
    $usage = [int](Sql "SELECT count(*) FROM subscription_usages WHERE appointment_id='$id'")
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet

    # Plano inclui 1 servico; apos consumir, nao restam usos.
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    return $r.status -eq 200 -and $payments -eq 0 -and $income -eq 0 -and $usage -eq 1 -and $view.subscription.remaining -eq 0 -and $wallet.balance -eq 0 -and $wallet.stampsInCycle -eq 0
}

Test-Step 'segundo atendimento e bloqueado pelo limite mensal' {
    $dates = (Invoke-Api 'GET' "$base/api/v1/availability/dates?serviceId=$($service.id)&professionalId=$professionalId" $null).body.dates
    $date = (@($dates | Where-Object { $_.hasSlots }))[1].date
    $slots = (Invoke-Api 'GET' "$base/api/v1/availability?serviceId=$($service.id)&professionalId=$professionalId&date=$date" $null).body.slots
    $startsAt = ([datetime]$slots[0].startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    $created = Invoke-Api 'POST' "$base/api/v1/appointments" $client @{ serviceId = $service.id; professionalId = $professionalId; startsAt = $startsAt }
    if ($created.status -ne 200 -and $created.status -ne 201) { return $false }
    $id = $created.body.appointment.id
    $script:appointmentIds += $id

    Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{ target = 'CONFIRMED' } | Out-Null
    $r = Invoke-Api 'POST' "$base/api/v1/admin/appointments/$id/transition" $owner @{
        target = 'COMPLETED'
        payment = @{ method = 'CASH'; markPaid = $true; amountCents = 0 }
        useSubscriptionId = $script:subscriptionId
    }
    $usage = [int](Sql "SELECT count(*) FROM subscription_usages WHERE subscription_id='$($script:subscriptionId)'")
    return $r.status -eq 409 -and $usage -eq 1
}

Write-Output ''
Write-Output '=== 4. INADIMPLENCIA E REATIVACAO ==='

$renewPaymentId = $null

Test-Step 'renovar gera nova mensalidade' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/$($script:subscriptionId)/renew" $owner @{}
    $detail = (Invoke-Api 'GET' "$base/api/v1/admin/subscriptions/$($script:subscriptionId)" $owner).body.subscription
    $pending = @($detail.payments | Where-Object { $_.status -eq 'PENDING' })
    if ($pending.Count -gt 0) { $script:renewPaymentId = $pending[0].id }
    return $r.status -eq 200 -and $null -ne $script:renewPaymentId
}

Test-Step 'atrasar mensalidade suspende a assinatura' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/payments/$($script:renewPaymentId)/pay" $owner @{ action = 'overdue' }
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    return $r.status -eq 200 -and $view.subscription.status -eq 'OVERDUE'
}

Test-Step 'pagar mensalidade atrasada reativa' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/payments/$($script:renewPaymentId)/pay" $owner @{ action = 'pay'; method = 'CASH' }
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    return $r.status -eq 200 -and $view.subscription.status -eq 'ACTIVE'
}

Test-Step 'estornar mensalidade cancela receita e suspende' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/payments/$($script:renewPaymentId)/pay" $owner @{ action = 'refund'; reason = 'Teste de estorno' }
    $view = (Invoke-Api 'GET' "$base/api/v1/subscriptions/me" $client).body
    $canceled = [int](Sql "SELECT count(*) FROM financial_transactions WHERE subscription_payment_id='$($script:renewPaymentId)' AND status='CANCELED'")
    return $r.status -eq 200 -and $view.subscription.status -eq 'OVERDUE' -and $canceled -eq 1
}

Test-Step 'cancelar assinatura encerra beneficios' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/subscriptions/$($script:subscriptionId)/cancel" $owner @{ reason = 'Teste' }
    $status = Sql "SELECT status FROM customer_subscriptions WHERE id='$($script:subscriptionId)'"
    return $r.status -eq 200 -and $status -eq 'CANCELED'
}

Test-Step 'cliente NAO acessa a gestao de assinaturas (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/subscriptions" $client
    return $r.status -eq 403
}

} finally {
    if ($customerId) {
        Sql "DELETE FROM financial_transactions WHERE subscription_payment_id IN (SELECT id FROM subscription_payments WHERE subscription_id IN (SELECT id FROM customer_subscriptions WHERE customer_id='$customerId'))" | Out-Null
        Sql "DELETE FROM appointments WHERE customer_id='$customerId'" | Out-Null
        Sql "DELETE FROM customer_subscriptions WHERE customer_id='$customerId'" | Out-Null
        Sql "DELETE FROM customers WHERE id='$customerId'" | Out-Null
    }
    if ($planId) { Sql "DELETE FROM subscription_plans WHERE id='$planId'" | Out-Null }
    if ($userId) { Sql "DELETE FROM users WHERE id='$userId'" | Out-Null }
    Write-Output '  Limpeza concluida.'
}

Write-Output ''
$failed = @($results | Where-Object { $_ -like 'FAIL:*' }).Count
$passed = @($results | Where-Object { $_ -like 'PASS:*' }).Count
Write-Output "RESULTADO: $passed passaram, $failed falharam."
if ($failed -gt 0) { exit 1 }
