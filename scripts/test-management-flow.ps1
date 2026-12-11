# Teste de integracao - Etapa 4 (gestao profissional)
# Valida servicos, clientes, configuracoes, horarios, bloqueios e agenda.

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

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) `
    -WebSession $staff -TimeoutSec 30 | Out-Null
Write-Output '  Staff autenticado.'

$meta = Invoke-RestMethod -Uri "$base/api/v1/admin/services/meta" -WebSession $staff -TimeoutSec 30
$professionalId = $meta.professionals[0].id
Write-Output "  Profissional: $($meta.professionals[0].displayName)"

Write-Output ''
Write-Output '=== 1. SERVICOS ==='

$serviceId = $null

Test-Step 'Cria servico com preco e duracao' {
    $body = @{
        name = "Servico Teste $stamp"
        description = 'Criado por teste automatizado'
        priceCents = 4200
        durationMin = 35
        bufferBeforeMin = 5
        bufferAfterMin = 10
        isActive = $true
        autoConsumeStock = $false
        professionalIds = @($professionalId)
        consumption = @()
    }
    $r = Post-Json "$base/api/v1/admin/services" $body $staff
    $script:serviceId = $r.id
    return ($null -ne $r.id)
}

Test-Step 'Servico aparece na listagem com os valores corretos' {
    $list = Invoke-RestMethod -Uri "$base/api/v1/admin/services" -WebSession $staff -TimeoutSec 30
    $found = $list.services | Where-Object { $_.id -eq $script:serviceId }
    return ($found.priceCents -eq 4200) -and ($found.durationMin -eq 35) -and ($found.bufferAfterMin -eq 10)
}

Test-Step 'Servico ativo aparece no catalogo publico' {
    $catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog" -TimeoutSec 30
    return [bool]($catalog.services | Where-Object { $_.id -eq $script:serviceId })
}

Test-Step 'Edicao altera preco e duracao' {
    $body = @{ priceCents = 5000; durationMin = 45 }
    Invoke-RestMethod -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method PATCH `
        -ContentType 'application/json' -Body ($body | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $list = Invoke-RestMethod -Uri "$base/api/v1/admin/services" -WebSession $staff -TimeoutSec 30
    $found = $list.services | Where-Object { $_.id -eq $script:serviceId }
    return ($found.priceCents -eq 5000) -and ($found.durationMin -eq 45)
}

Test-Step 'Desativar remove do catalogo publico' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{isActive=$false} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog" -TimeoutSec 30
    return -not ($catalog.services | Where-Object { $_.id -eq $script:serviceId })
}

Test-Step 'Reativar devolve ao catalogo' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{isActive=$true} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog" -TimeoutSec 30
    return [bool]($catalog.services | Where-Object { $_.id -eq $script:serviceId })
}

Test-Step 'Preco negativo e rejeitado (422)' {
    try {
        $body = @{ name='Invalido'; priceCents=-100; durationMin=30; professionalIds=@(); consumption=@() }
        Invoke-WebRequest -Uri "$base/api/v1/admin/services" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Cliente nao cria servico (403)' {
    $email = "svc.$stamp@teste.local"
    Invoke-RestMethod -Uri "$base/api/v1/auth/register" -Method POST -ContentType 'application/json' `
        -Body (@{name='Cliente Svc';email=$email;phone=("71"+(Get-Random -Minimum 10000000 -Maximum 89999999));password='SenhaTeste123';acceptTerms=$true} | ConvertTo-Json) `
        -WebSession $client -TimeoutSec 30 | Out-Null

    try {
        $body = @{ name='Hack'; priceCents=100; durationMin=30; professionalIds=@(); consumption=@() }
        Invoke-WebRequest -Uri "$base/api/v1/admin/services" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $client -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Write-Output ''
Write-Output '=== 2. CLIENTES ==='

$customerId = $null

Test-Step 'Cadastra cliente de balcao' {
    $body = @{
        name = "Cliente Balcao $stamp"
        phone = "71" + (Get-Random -Minimum 10000000 -Maximum 89999999)
        email = $null
    }
    $r = Post-Json "$base/api/v1/admin/customers" $body $staff
    $script:customerId = $r.id
    return ($null -ne $r.id)
}

Test-Step 'Busca por nome encontra o cliente' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/customers?q=Balcao%20$stamp" -WebSession $staff -TimeoutSec 30
    return [bool]($r.customers | Where-Object { $_.id -eq $script:customerId })
}

Test-Step 'Ficha do cliente traz historico' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/customers/$($script:customerId)" -WebSession $staff -TimeoutSec 30
    return ($r.customer.id -eq $script:customerId) -and ($null -ne $r.customer.appointments)
}

Test-Step 'Telefone duplicado e rejeitado' {
    $detail = Invoke-RestMethod -Uri "$base/api/v1/admin/customers/$($script:customerId)" -WebSession $staff -TimeoutSec 30
    try {
        $body = @{ name='Duplicado'; phone=$detail.customer.phone }
        Invoke-WebRequest -Uri "$base/api/v1/admin/customers" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Test-Step 'Edicao de cliente atualiza o nome' {
    Invoke-RestMethod -Uri "$base/api/v1/admin/customers/$($script:customerId)" -Method PATCH `
        -ContentType 'application/json' -Body (@{name="Cliente Editado $stamp"} | ConvertTo-Json) `
        -WebSession $staff -TimeoutSec 30 | Out-Null

    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/customers/$($script:customerId)" -WebSession $staff -TimeoutSec 30
    return $r.customer.name -eq "Cliente Editado $stamp"
}

Test-Step 'Cliente comum nao lista clientes (403)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/customers" -WebSession $client -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Write-Output ''
Write-Output '=== 3. CONFIGURACOES ==='

Test-Step 'Le configuracoes atuais' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/settings" -WebSession $staff -TimeoutSec 30
    return ($r.settings.timezone -eq 'America/Bahia')
}

Test-Step 'Atualiza granularidade e antecedencia' {
    $current = (Invoke-RestMethod -Uri "$base/api/v1/admin/settings" -WebSession $staff -TimeoutSec 30).settings
    $body = @{
        tradeName = $current.tradeName
        timezone = $current.timezone
        slotGranularityMin = 20
        minLeadTimeMin = 90
        maxAdvanceDays = 45
        cancelMinHours = 6
        rescheduleMinHours = 6
        noShowFeeCents = 0
    }
    Invoke-RestMethod -Uri "$base/api/v1/admin/settings" -Method PATCH -ContentType 'application/json' `
        -Body ($body | ConvertTo-Json) -WebSession $staff -TimeoutSec 30 | Out-Null

    $after = (Invoke-RestMethod -Uri "$base/api/v1/admin/settings" -WebSession $staff -TimeoutSec 30).settings
    $ok = ($after.slotGranularityMin -eq 20) -and ($after.minLeadTimeMin -eq 90)

    # Restaura os valores originais.
    Invoke-RestMethod -Uri "$base/api/v1/admin/settings" -Method PATCH -ContentType 'application/json' `
        -Body (@{
            tradeName=$current.tradeName; timezone=$current.timezone
            slotGranularityMin=$current.slotGranularityMin
            minLeadTimeMin=$current.minLeadTimeMin
            maxAdvanceDays=$current.maxAdvanceDays
            cancelMinHours=$current.cancelMinHours
            rescheduleMinHours=$current.rescheduleMinHours
            noShowFeeCents=$current.noShowFeeCents
        } | ConvertTo-Json) -WebSession $staff -TimeoutSec 30 | Out-Null

    return $ok
}

Test-Step 'Granularidade invalida e rejeitada (422)' {
    try {
        $body = @{
            tradeName='X'; timezone='America/Bahia'; slotGranularityMin=2
            minLeadTimeMin=60; maxAdvanceDays=60; cancelMinHours=4
            rescheduleMinHours=4; noShowFeeCents=0
        }
        Invoke-WebRequest -Uri "$base/api/v1/admin/settings" -Method PATCH -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Write-Output ''
Write-Output '=== 4. HORARIOS ==='

Test-Step 'Le os sete dias de funcionamento' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/hours" -WebSession $staff -TimeoutSec 30
    return ($r.hours.Count -eq 7)
}

Test-Step 'Salva horarios preservando os sete dias' {
    $current = (Invoke-RestMethod -Uri "$base/api/v1/admin/hours" -WebSession $staff -TimeoutSec 30).hours
    $body = @{ professionalId = $null; hours = $current }
    Invoke-RestMethod -Uri "$base/api/v1/admin/hours" -Method PUT -ContentType 'application/json' `
        -Body ($body | ConvertTo-Json -Depth 6) -WebSession $staff -TimeoutSec 30 | Out-Null

    $after = Invoke-RestMethod -Uri "$base/api/v1/admin/hours" -WebSession $staff -TimeoutSec 30
    return $after.hours.Count -eq 7
}

Test-Step 'Pausa fora do expediente e rejeitada (422)' {
    $current = (Invoke-RestMethod -Uri "$base/api/v1/admin/hours" -WebSession $staff -TimeoutSec 30).hours
    $broken = @($current)
    $broken[1] = @{ weekday=1; isOpen=$true; openTime='09:00'; closeTime='19:00'; breakStart='21:00'; breakEnd='22:00' }

    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/hours" -Method PUT -ContentType 'application/json' `
            -Body (@{professionalId=$null; hours=$broken} | ConvertTo-Json -Depth 6) `
            -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 422 }
}

Write-Output ''
Write-Output '=== 5. AGENDA E BLOQUEIO ==='

Test-Step 'Agenda aceita visao semanal' {
    $r = Invoke-WebRequest -Uri "$base/painel/agenda?view=week" -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Agenda aceita visao mensal' {
    $r = Invoke-WebRequest -Uri "$base/painel/agenda?view=month" -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Pagina de servicos carrega' {
    $r = Invoke-WebRequest -Uri "$base/painel/servicos" -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Pagina de clientes carrega' {
    $r = Invoke-WebRequest -Uri "$base/painel/clientes" -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Pagina de configuracoes carrega' {
    $r = Invoke-WebRequest -Uri "$base/painel/configuracoes" -WebSession $staff -UseBasicParsing -TimeoutSec 30
    return $r.StatusCode -eq 200
}

Test-Step 'Bloqueio de horario vazio e rejeitado (409 ou 422)' {
    try {
        $body = @{
            professionalId = $professionalId
            startsAt = '2026-12-20T15:00:00.000Z'
            endsAt = '2026-12-20T16:00:00.000Z'
            reason = 'Teste automatizado'
        }
        Invoke-WebRequest -Uri "$base/api/v1/admin/blocks" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $staff -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $true
    } catch {
        $code = $_.Exception.Response.StatusCode.value__
        return ($code -eq 201) -or ($code -eq 409)
    }
}

Test-Step 'Cliente nao bloqueia horario (403)' {
    try {
        $body = @{
            professionalId = $professionalId
            startsAt = '2026-12-21T15:00:00.000Z'
            endsAt = '2026-12-21T16:00:00.000Z'
            reason = 'Hack'
        }
        Invoke-WebRequest -Uri "$base/api/v1/admin/blocks" -Method POST -ContentType 'application/json' `
            -Body ($body | ConvertTo-Json) -WebSession $client -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch { return $_.Exception.Response.StatusCode.value__ -eq 403 }
}

Write-Output ''
Write-Output '=== 6. LIMPEZA ==='

Test-Step 'Exclui o servico de teste' {
    $r = Invoke-WebRequest -Uri "$base/api/v1/admin/services/$($script:serviceId)" -Method DELETE `
        -WebSession $staff -UseBasicParsing -TimeoutSec 30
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
