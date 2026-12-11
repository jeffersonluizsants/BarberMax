# Verificacao ponta a ponta: conclusao gera baixa no estoque real.
$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession

function Post-Json([string]$url, $body) {
    return Invoke-RestMethod -Uri $url -Method POST -ContentType 'application/json' `
        -Body ($body | ConvertTo-Json -Depth 8) -WebSession $s -TimeoutSec 30
}

Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) -WebSession $s | Out-Null

$catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog"
$barba = $catalog.services | Where-Object { $_.name -eq 'Barba' } | Select-Object -First 1
$professionalId = $catalog.professionals[0].id

$before = (Invoke-RestMethod -Uri "$base/api/v1/admin/products?q=DEMO-LAM" -WebSession $s).products[0]
Write-Output "Lamina ANTES: $($before.currentStock) $($before.unit)"

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$customer = Post-Json "$base/api/v1/admin/customers" @{
    name = "Cliente Verificacao $stamp"
    phone = "71" + (Get-Random -Minimum 10000000 -Maximum 89999999)
}

$dates = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?dates=true&serviceId=$($barba.id)&professionalId=$professionalId" -WebSession $s
$day = @($dates.dates | Where-Object { $_.hasSlots })[0].date
$slots = Invoke-RestMethod -Uri "$base/api/v1/admin/availability?serviceId=$($barba.id)&professionalId=$professionalId&date=$day" -WebSession $s

$appt = Post-Json "$base/api/v1/admin/appointments" @{
    customerId = $customer.id
    serviceId = $barba.id
    professionalId = $professionalId
    startsAt = $slots.slots[0].startsAt
    status = 'CONFIRMED'
}

$transition = Post-Json "$base/api/v1/admin/appointments/$($appt.appointment.id)/transition" @{ target='COMPLETED' }
Write-Output "Status apos conclusao: $($transition.status)"

$after = (Invoke-RestMethod -Uri "$base/api/v1/admin/products?q=DEMO-LAM" -WebSession $s).products[0]
Write-Output "Lamina DEPOIS: $($after.currentStock) $($after.unit)"

$report = Invoke-RestMethod -Uri "$base/api/v1/admin/stock/reports" -WebSession $s
$used = $report.mostUsed | Where-Object { $_.productId -eq $before.id } | Select-Object -First 1
Write-Output "Relatorio mais usados: $($used.productName) = $($used.totalQuantity) $($used.unit)"

Write-Output ''
if (($before.currentStock - $after.currentStock) -eq 1 -and $used.totalQuantity -ge 1) {
    Write-Output 'RESULTADO: PASSOU - baixa automatica de 1 unidade e relatorio atualizado.'
    exit 0
} else {
    Write-Output 'RESULTADO: FALHOU'
    exit 1
}
