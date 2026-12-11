# Teste de integracao - Etapa 5 (estoque)
# Valida produtos, movimentacoes, baixa automatica e protecao de saldo.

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

function Post-Json([string]$url, $body, $session) {
    return Invoke-RestMethod -Uri $url -Method POST -ContentType 'application/json' `
        -Body ($body | ConvertTo-Json -Depth 8) -WebSession $session -TimeoutSec 30
}

function Get-Status([string]$url, $session) {
    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.AllowAutoRedirect = $false
    $request.Method = 'GET'
    $request.Timeout = 20000
    if ($session) { $request.CookieContainer = $session.Cookies }
    try {
        $response = $request.GetResponse()
        $code = [int]$response.StatusCode
        $response.Close()
        return $code
    } catch [System.Net.WebException] {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return 0
    }
}

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) `
    -WebSession $staff -TimeoutSec 30 | Out-Null
Write-Output '  Staff autenticado.'

$meta = Invoke-RestMethod -Uri "$base/api/v1/admin/services/meta" -WebSession $staff -TimeoutSec 30
$professionalId = $meta.professionals[0].id

Write-Output ''
Write-Output '=== 1. PRODUTOS ==='

$productId = $null

Test-Step 'Cria produto com estoque inicial (gera entrada)' {
    $body = @{
        sku = "TEST-$stamp"
        name = "Lamina Teste $stamp"
        category = 'Descartaveis'
        unit = 'UN'
        initialQuantity = 20
        minStock = 5
        costCents = 150
        trackStock = $true
        isActive = $true
    }
    $r = Post-Json "$base/api/v1/admin/products" $body $staff
    $script:productId = $r.id
    return ($null -ne $r.id)
}

Test-Step 'Saldo inicial refletido no produto' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/products" -WebSession $staff -TimeoutSec 30
    $found = $r.products | Where-Object { $_.id -eq $script:productId }
    return ($null -ne $found) -and ($found.currentStock -eq 20)
}

Test-Step 'Estoque inicial registrado como movimentacao' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/stock/movements?productId=$($script:productId)" -WebSession $staff -TimeoutSec 30
    return ($r.movements.Count -ge 1) -and ($r.movements[0].type -eq 'PURCHASE_IN')
}

Test-Step 'SKU duplicado e rejeitado (422)' {
    try {
        $body = @{
            sku = "TEST-$stamp"; name='Duplicado'; unit='UN'
            initialQuantity=0; minStock=0; costCents=1; trackStock=$true; isActive=$true
        }
        Invoke-WebRequest -Uri "$base/api/v1/admin/products" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Entrada de compra soma ao saldo' {
    $body = @{ productId=$script:productId; type='PURCHASE_IN'; quantity=10; unitCostCents=150; reason='Compra teste' }
    $r = Post-Json "$base/api/v1/admin/stock/movements" $body $staff
    return $r.newStock -eq 30
}

Test-Step 'Saida maior que o saldo e recusada (422)' {
    try {
        $body = @{ productId=$script:productId; type='LOSS'; quantity=999; reason='Teste' }
        Invoke-WebRequest -Uri "$base/api/v1/admin/stock/movements" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Ajuste de inventario sem motivo e recusado (422)' {
    try {
        $body = @{ productId=$script:productId; type='ADJUSTMENT'; quantity=25 }
        Invoke-WebRequest -Uri "$base/api/v1/admin/stock/movements" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Ajuste de inventario corrige o saldo' {
    $body = @{ productId=$script:productId; type='ADJUSTMENT'; quantity=18; reason='Contagem mensal' }
    $r = Post-Json "$base/api/v1/admin/stock/movements" $body $staff
    return $r.newStock -eq 18
}

Test-Step 'Cliente nao cadastra produto (403)' {
    $email = "stock.$stamp@teste.local"
    Invoke-RestMethod -Uri "$base/api/v1/auth/register" -Method POST -ContentType 'application/json' `
        -Body (@{name='Cliente Stock';email=$email;phone=("71"+(Get-Random -Minimum 10000000 -Maximum 89999999));password='SenhaTeste123';acceptTerms=$true} | ConvertTo-Json) `
        -WebSession $client -TimeoutSec 30 | Out-Null

    try {
        $body = @{ sku="X-$stamp"; name='Hack'; unit='UN'; initialQuantity=0; minStock=0; costCents=1; trackStock=$true; isActive=$true }
        Invoke-WebRequest -Uri "$base/api/v1/admin/products" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $client -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Write-Output ''
Write-Output '=== 2. BAIXA AUTOMATICA NA CONCLUSAO ==='

$serviceId = $null
$appointmentId = $null
$customerId = $null

Test-Step 'Cria servico que consome o produto' {
    $body = @{
        name = "Servico Consumo $stamp"
        priceCents = 5000
        durationMin = 30
        isActive = $true
        autoConsumeStock = $true
        professionalIds = @($professionalId)
        consumption = @(@{ productId = $script:productId; quantity = 2 })
    }
    $r = Post-Json "$base/api/v1/admin/services" $body $staff
    $script:serviceId = $r.id
    return ($null -ne $r.id)
}

$customerBody = @{
    name = "Cliente Consumo $stamp"
    phone = "71" + (Get-Random -Minimum 10000000 -Maximum 89999999)
}
$customer = Post-Json "$base/api/v1/admin/customers" $customerBody $staff
$script:customerId = $customer.id

Test-Step 'Agenda atendimento do servico' {
    $dates = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?dates=true&serviceId=$($script:serviceId)&professionalId=$professionalId" -WebSession $staff -TimeoutSec 30
    $day = @($dates.dates | Where-Object { $_.hasSlots })[0].date
    $slots = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?serviceId=$($script:serviceId)&professionalId=$professionalId&date=$day" -WebSession $staff -TimeoutSec 30

    $body = @{
        customerId = $script:customerId
        serviceId = $script:serviceId
        professionalId = $professionalId
        startsAt = $slots.slots[0].startsAt
        status = 'CONFIRMED'
    }
    $r = Post-Json "$base/api/v1/admin/appointments" $body $staff
    $script:appointmentId = $r.appointment.id
    return ($null -ne $r.appointment.id)
}

Test-Step 'Concluir atendimento desconta 2 unidades' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/appointments/$($script:appointmentId)/transition" -Method POST `
        -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/products?q=TEST-$stamp" -WebSession $staff -TimeoutSec 30
    $found = $r.products | Where-Object { $_.id -eq $script:productId }
    return $found.currentStock -eq 16
}

Test-Step 'Baixa aparece como SERVICE_OUT vinculada ao atendimento' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/stock/movements?productId=$($script:productId)&type=SERVICE_OUT" -WebSession $staff -TimeoutSec 30
    return ($r.movements.Count -ge 1) -and ($null -ne $r.movements[0].appointmentCode)
}

Test-Step 'Concluir novamente nao desconta de novo (409)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$($script:appointmentId)/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 409 }
}

Test-Step 'Saldo permanece 16 apos tentativa duplicada' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/products?q=TEST-$stamp" -WebSession $staff -TimeoutSec 30
    $found = $r.products | Where-Object { $_.id -eq $script:productId }
    return $found.currentStock -eq 16
}

Write-Output ''
Write-Output '=== 3. SALDO INSUFICIENTE ==='

Test-Step 'Zera o estoque do produto' {
    $body = @{ productId=$script:productId; type='ADJUSTMENT'; quantity=1; reason='Zerando para teste' }
    $r = Post-Json "$base/api/v1/admin/stock/movements" $body $staff
    return $r.newStock -eq 1
}

Test-Step 'Conclusao sem saldo e bloqueada (422) e nao desconta' {
    $dates = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?dates=true&serviceId=$($script:serviceId)&professionalId=$professionalId" -WebSession $staff -TimeoutSec 30
    $day = @($dates.dates | Where-Object { $_.hasSlots })[0].date
    $slots = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?serviceId=$($script:serviceId)&professionalId=$professionalId&date=$day" -WebSession $staff -TimeoutSec 30

    $body = @{
        customerId = $script:customerId
        serviceId = $script:serviceId
        professionalId = $professionalId
        startsAt = $slots.slots[0].startsAt
        status = 'CONFIRMED'
    }
    $created = Post-Json "$base/api/v1/admin/appointments" $body $staff
    $script:pendingAppointmentId = $created.appointment.id

    $blocked = $false
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$($created.appointment.id)/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
    } catch {
        $blocked = $_.Exception.Response.StatusCode.value__ -eq 422
    }

    if (-not $blocked) { return $false }

    # O status nao pode ter virado COMPLETED (rollback completo).
    $detail = Invoke-RestMethod -Uri "$base/api/v1/appointments/$($created.appointment.id)" -WebSession $staff -TimeoutSec 30
    if ($detail.appointment.status -eq 'COMPLETED') { return $false }

    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/products?q=TEST-$stamp" -WebSession $staff -TimeoutSec 30
    $found = $r.products | Where-Object { $_.id -eq $script:productId }
    return $found.currentStock -eq 1
}

Write-Output ''
Write-Output '=== 4. RELATORIOS E PERMISSOES ==='

Test-Step 'Relatorio traz dados de conciliacao' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/stock/reports" -WebSession $staff -TimeoutSec 30
    return ($null -ne $r.mostUsed) -and ($null -ne $r.mostSold) -and ($null -ne $r.discrepancies)
}

Test-Step 'Produto aparece nos mais usados' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/stock/reports" -WebSession $staff -TimeoutSec 30
    return [bool]($r.mostUsed | Where-Object { $_.productId -eq $script:productId })
}

Test-Step 'Pagina de estoque carrega' {
    return (Get-Status "$base/painel/estoque" $staff) -eq 200
}

Test-Step 'Cliente nao acessa pagina de estoque' {
    $code = Get-Status "$base/painel/estoque" $client
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303)
}

Write-Output ''
Write-Output '=== 5. LIMPEZA ==='

Test-Step 'Exclusao bloqueada quando ha agendamento futuro (409)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method DELETE -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 409 }
}

Test-Step 'Apos cancelar o atendimento, o servico pode ser excluido' {
    try {
        Invoke-RestMethod -Uri "$base/api/v1/admin/appointments/$($script:pendingAppointmentId)/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='CANCELED'; reason='Limpeza de teste'} | ConvertTo-Json) `
            -WebSession $staff -TimeoutSec 30 | Out-Null
    } catch {}

    $r = Invoke-WebRequest -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method DELETE -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Desativa o produto de teste' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/admin/products/$($script:productId)" -Method DELETE -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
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
