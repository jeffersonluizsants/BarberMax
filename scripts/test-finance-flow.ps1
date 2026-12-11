# Teste de integracao - Etapa 6 (financeiro)
# Valida receita na conclusao, anti-duplicidade, despesas, indicadores e permissoes.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()

$staff = New-Object Microsoft.PowerShell.Commands.WebRequestSession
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

function Post-Json([string]$url, $body) {
    return Invoke-RestMethod -Uri $url -Method POST -ContentType 'application/json' `
        -Body ($body | ConvertTo-Json -Depth 8) -WebSession $staff -TimeoutSec 30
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

Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) `
    -WebSession $staff -TimeoutSec 30 | Out-Null

$meta = Invoke-RestMethod -Uri "$base/api/v1/admin/services/meta" -WebSession $staff -TimeoutSec 30
$professionalId = $meta.professionals[0].id
$catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog"
$service = $catalog.services | Where-Object { $_.name -eq 'Sobrancelha' } | Select-Object -First 1
if (-not $service) { $service = $catalog.services[0] }
Write-Output "  Servico: $($service.name) ($($service.priceCents) cents)"

$summaryBefore = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
Write-Output "  Faturamento mes ANTES: $($summaryBefore.revenue.month)"

Write-Output ''
Write-Output '=== 1. RECEITA NA CONCLUSAO ==='

$customer = Post-Json "$base/api/v1/admin/customers" @{
    name = "Cliente Fin $stamp"
    phone = "71" + (Get-Random -Minimum 10000000 -Maximum 89999999)
}

$appointmentId = $null

Test-Step 'Agenda atendimento' {
    $dates = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?dates=true&serviceId=$($service.id)&professionalId=$professionalId" -WebSession $staff -TimeoutSec 30
    $day = @($dates.dates | Where-Object { $_.hasSlots })[0].date
    $slots = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?serviceId=$($service.id)&professionalId=$professionalId&date=$day" -WebSession $staff -TimeoutSec 30

    $r = Post-Json "$base/api/v1/admin/appointments" @{
        customerId = $customer.id
        serviceId = $service.id
        professionalId = $professionalId
        startsAt = $slots.slots[0].startsAt
        status = 'CONFIRMED'
    }
    $script:appointmentId = $r.appointment.id
    return ($null -ne $r.appointment.id)
}

Test-Step 'Concluir com pagamento gera receita' {
    $r = Post-Json "$base/api/v1/admin/appointments/$($script:appointmentId)/transition" @{
        target = 'COMPLETED'
        payment = @{ method = 'PIX'; markPaid = $true }
    }
    $script:revenue = $r.revenueCents
    return ($r.status -eq 'COMPLETED') -and ($r.revenueCents -eq $service.priceCents)
}

Test-Step 'Faturamento do mes aumenta pelo valor do atendimento' {
    $after = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return ($after.revenue.month - $script:summaryBefore.revenue.month) -eq $service.priceCents
}

Test-Step 'Receita aparece nos lancamentos' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/finance/transactions?type=INCOME" -WebSession $staff -TimeoutSec 30
    $found = $r.transactions | Where-Object { $_.appointmentCode -and $_.amountCents -eq $service.priceCents }
    return [bool]$found
}

Test-Step 'Concluir de novo nao duplica receita (409)' {
    $before = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary.revenue.month
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$($script:appointmentId)/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        if ($_.Exception.Response.StatusCode.value__ -ne 409) { return $false }
    }
    $after = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary.revenue.month
    return $before -eq $after
}

Test-Step 'Conclusao sem pagamento entra como a receber' {
    $dates = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?dates=true&serviceId=$($service.id)&professionalId=$professionalId" -WebSession $staff -TimeoutSec 30
    $day = @($dates.dates | Where-Object { $_.hasSlots })[0].date
    $slots = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?serviceId=$($service.id)&professionalId=$professionalId&date=$day" -WebSession $staff -TimeoutSec 30

    $created = Post-Json "$base/api/v1/admin/appointments" @{
        customerId = $customer.id
        serviceId = $service.id
        professionalId = $professionalId
        startsAt = $slots.slots[0].startsAt
        status = 'CONFIRMED'
    }

    $r = Post-Json "$base/api/v1/admin/appointments/$($created.appointment.id)/transition" @{
        target = 'COMPLETED'
        payment = @{ markPaid = $false }
    }
    $script:pendingAppointmentId = $created.appointment.id

    return ($r.revenueCents -eq 0)
}

Test-Step 'Valor pendente aparece em "a receber"' {
    $summary = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return $summary.receivable -ge $service.priceCents
}

Write-Output ''
Write-Output '=== 2. DESPESAS ==='

$expenseId = $null

Test-Step 'Cadastra despesa pendente' {
    $r = Post-Json "$base/api/v1/admin/finance/transactions" @{
        kind = 'expense'
        description = "Conta de teste $stamp"
        amountCents = 12345
        status = 'PENDING'
        dueDate = '2026-12-20'
    }
    $script:expenseId = $r.id
    return ($null -ne $r.id)
}

Test-Step 'Despesa pendente aparece como a pagar' {
    $summary = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return $summary.expensesPending -ge 12345
}

Test-Step 'Baixar despesa reduz o pendente' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/finance/transactions/$($script:expenseId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{action='pay'; paidAt='2026-12-10'; method='PIX'} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $summary = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return $summary.expensesPaid -ge 12345
}

Test-Step 'Despesa sem vencimento e rejeitada (422)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/finance/transactions" -Method POST -ContentType 'application/json' `
            -Body (@{kind='expense';description='Sem vencimento';amountCents=100;status='PENDING'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Valor zero e rejeitado (422)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/finance/transactions" -Method POST -ContentType 'application/json' `
            -Body (@{kind='income';description='Zero';amountCents=0;method='CASH';status='PAID'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Write-Output ''
Write-Output '=== 3. INDICADORES ==='

Test-Step 'Lucro = recebido - despesas pagas' {
    $s = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return $s.profit -eq ($s.received - $s.expensesPaid)
}

Test-Step 'Ticket medio coerente' {
    $s = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    if ($s.completedAppointments -eq 0) { return $s.averageTicket -eq 0 }
    $expected = [math]::Round($s.received / $s.completedAppointments)
    return [math]::Abs($s.averageTicket - $expected) -le 1
}

Test-Step 'Serie do periodo tem pelo menos um dia' {
    $s = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return $s.series.Count -ge 1
}

Test-Step 'Receita por forma de pagamento inclui Pix' {
    $s = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=month" -WebSession $staff).summary
    return [bool]($s.byMethod | Where-Object { $_.method -eq 'PIX' })
}

Test-Step 'Periodo anual responde' {
    $s = (Invoke-RestMethod -Uri "$base/api/v1/admin/finance/summary?period=year" -WebSession $staff).summary
    return ($s.period.key -eq 'year') -and ($s.revenue.year -ge $s.revenue.month)
}

Write-Output ''
Write-Output '=== 4. CANCELAMENTO E PERMISSOES ==='

Test-Step 'Cancelar lancamento exige motivo (422)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/finance/transactions/$($script:expenseId)" -Method PATCH `
            -ContentType 'application/json' -Body (@{action='cancel'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Cancelar mantem o registro com status cancelado' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/finance/transactions/$($script:expenseId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{action='cancel'; reason='Teste automatizado'} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/finance/transactions" -WebSession $staff -TimeoutSec 30
    $found = $r.transactions | Where-Object { $_.id -eq $script:expenseId }
    return ($found.status -eq 'CANCELED') -and ($found.amountCents -eq 12345)
}

Test-Step 'Cliente nao acessa resumo financeiro (403)' {
    $email = "fin.$stamp@teste.local"
    Invoke-RestMethod -Uri "$base/api/v1/auth/register" -Method POST -ContentType 'application/json' `
        -Body (@{name='Cliente Fin';email=$email;phone=("71"+(Get-Random -Minimum 10000000 -Maximum 89999999));password='SenhaTeste123';acceptTerms=$true} | ConvertTo-Json) `
        -WebSession $client -TimeoutSec 30 | Out-Null

    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/finance/summary" -WebSession $client -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Test-Step 'Cliente nao acessa pagina financeira' {
    $code = Get-Status "$base/painel/financeiro" $client
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303)
}

Test-Step 'Staff acessa pagina financeira' {
    return (Get-Status "$base/painel/financeiro" $staff) -eq 200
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
