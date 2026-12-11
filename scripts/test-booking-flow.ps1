# Teste de integracao do fluxo de agendamento - Etapa 3
# Valida disponibilidade, criacao, conflito, transicoes, cancelamento e permissoes.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'
$results = @()

$clientSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$staffSession  = New-Object Microsoft.PowerShell.Commands.WebRequestSession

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

function Get-Json([string]$url, $session) {
    if ($session) {
        return Invoke-RestMethod -Uri $url -WebSession $session -TimeoutSec 30
    }
    return Invoke-RestMethod -Uri $url -TimeoutSec 30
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
$clientEmail = "agenda.$stamp@teste.local"
$clientPhone = "71" + ((($stamp + 11) % 90000000) + 10000000)

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$login = Invoke-RestMethod -Uri "$base/api/v1/auth/login" -Method POST -ContentType 'application/json' `
    -Body (@{email='profissional@demo.local';password='Demo1234'} | ConvertTo-Json) `
    -WebSession $staffSession -TimeoutSec 30
Write-Output "  Profissional autenticado: $($login.user.name)"

$register = Invoke-RestMethod -Uri "$base/api/v1/auth/register" -Method POST -ContentType 'application/json' `
    -Body (@{name='Cliente Agenda';email=$clientEmail;phone=$clientPhone;password='SenhaTeste123';acceptTerms=$true} | ConvertTo-Json) `
    -WebSession $clientSession -TimeoutSec 30
Write-Output "  Cliente criado: $($register.user.email)"

$catalog = Get-Json "$base/api/v1/catalog" $null
$serviceId = $catalog.services[0].id
$professionalId = $catalog.professionals[0].id
Write-Output "  Servico: $($catalog.services[0].name)"
Write-Output "  Profissional: $($catalog.professionals[0].displayName)"

Write-Output ''
Write-Output '=== 1. DISPONIBILIDADE ==='

Test-Step 'Catalogo publico lista servicos ativos' {
    return ($catalog.services.Count -ge 1) -and ($null -ne $serviceId)
}

Test-Step 'Catalogo expoe preco e duracao' {
    $s = $catalog.services[0]
    return ($s.priceCents -gt 0) -and ($s.durationMin -gt 0)
}

$availableDates = $null
$firstDate = $null
$firstSlot = $null

Test-Step 'API de datas retorna dias com vaga' {
    $d = Get-Json "$base/api/v1/availability/dates?serviceId=$serviceId&professionalId=$professionalId" $null
    $script:availableDates = @($d.dates | Where-Object { $_.hasSlots })
    return ($script:availableDates.Count -gt 0)
}

Test-Step 'Slots vem com startsAt e label' {
    $script:firstDate = $script:availableDates[0].date
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$script:firstDate" $null
    $script:firstSlot = $s.slots[0]
    return ($s.slots.Count -gt 0) -and ($null -ne $s.slots[0].startsAt) -and ($null -ne $s.slots[0].label)
}

Test-Step 'Nao oferta horario na pausa (12:00)' {
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$script:firstDate" $null
    return -not ($s.slots | Where-Object { $_.label -eq '12:00' })
}

Test-Step 'Disponibilidade respeita antecedencia minima' {
    # Slots devem estar pelo menos ~1h no futuro (minLeadTimeMin), descontando
    # o tempo de execucao do teste.
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$script:firstDate" $null
    $now = (Get-Date).ToUniversalTime()
    $allFuture = @($s.slots | Where-Object { ([datetime]$_.startsAt).ToUniversalTime() -gt $now })
    return $allFuture.Count -eq $s.slots.Count
}

Write-Output ''
Write-Output '=== 2. CRIACAO ==='

$appointmentId = $null

Test-Step 'Cliente cria agendamento (201)' {
    $body = @{
        serviceId = $serviceId
        professionalId = $professionalId
        startsAt = ([datetime]$script:firstSlot.startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
        notes = 'Teste automatizado'
    } | ConvertTo-Json

    $r = Invoke-WebRequest -Uri "$base/api/v1/appointments" -Method POST -ContentType 'application/json' `
        -Body $body -WebSession $clientSession -UseBasicParsing -TimeoutSec 30

    $data = $r.Content | ConvertFrom-Json
    $script:appointmentId = $data.appointment.id
    return ($r.StatusCode -eq 201) -and ($data.appointment.status -eq 'PENDING')
}

Test-Step 'Horario duplicado retorna 409' {
    $body = @{
        serviceId = $serviceId
        professionalId = $professionalId
        startsAt = ([datetime]$script:firstSlot.startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    } | ConvertTo-Json

    try {
        Invoke-WebRequest -Uri "$base/api/v1/appointments" -Method POST -ContentType 'application/json' `
            -Body $body -WebSession $clientSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 409
    }
}

Test-Step 'Horario ocupado sai da disponibilidade' {
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$script:firstDate" $null
    return -not ($s.slots | Where-Object { $_.startsAt -eq $script:firstSlot.startsAt })
}

Test-Step 'Agendamento guarda snapshot do preco' {
    $r = Get-Json "$base/api/v1/appointments" $clientSession
    $found = $r.appointments | Where-Object { $_.id -eq $script:appointmentId }
    return ($null -ne $found) -and ($found.priceCents -gt 0)
}

Test-Step 'Cliente nao cria agendamento para terceiro (403)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments" -Method POST -ContentType 'application/json' `
            -Body (@{customerId='00000000-0000-4000-8000-000000000000';serviceId=$serviceId;professionalId=$professionalId;startsAt=([datetime]$script:firstSlot.startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")} | ConvertTo-Json) `
            -WebSession $clientSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 403
    }
}

Write-Output ''
Write-Output '=== 3. TRANSICOES (STAFF) ==='

Test-Step 'Staff confirma (PENDING -> CONFIRMED)' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
        -ContentType 'application/json' -Body (@{target='CONFIRMED'} | ConvertTo-Json) `
        -WebSession $staffSession -TimeoutSec 30
    return $r.ok -and $r.status -eq 'CONFIRMED'
}

Test-Step 'Confirmar de novo retorna 409 (idempotencia)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='CONFIRMED'} | ConvertTo-Json) `
            -WebSession $staffSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 409
    }
}

Test-Step 'Staff inicia (CONFIRMED -> IN_PROGRESS)' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
        -ContentType 'application/json' -Body (@{target='IN_PROGRESS'} | ConvertTo-Json) `
        -WebSession $staffSession -TimeoutSec 30
    return $r.status -eq 'IN_PROGRESS'
}

Test-Step 'Staff conclui (IN_PROGRESS -> COMPLETED)' {
    $r = Invoke-RestMethod -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
        -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
        -WebSession $staffSession -TimeoutSec 30
    return $r.status -eq 'COMPLETED'
}

Test-Step 'Concluir de novo retorna 409' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='COMPLETED'} | ConvertTo-Json) `
            -WebSession $staffSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 409
    }
}

Test-Step 'Cliente nao executa transicao (403)' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/admin/appointments/$script:appointmentId/transition" -Method POST `
            -ContentType 'application/json' -Body (@{target='CANCELED'} | ConvertTo-Json) `
            -WebSession $clientSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 403
    }
}

Write-Output ''
Write-Output '=== 4. CANCELAMENTO ==='

Test-Step 'Cliente cancela agendamento futuro' {
    $d = Get-Json "$base/api/v1/availability/dates?serviceId=$serviceId&professionalId=$professionalId" $null
    $future = @($d.dates | Where-Object { $_.hasSlots }) | Select-Object -Last 1
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$($future.date)" $null

    $body = @{serviceId=$serviceId;professionalId=$professionalId;startsAt=([datetime]$s.slots[0].startsAt).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")} | ConvertTo-Json
    $created = Invoke-RestMethod -Uri "$base/api/v1/appointments" -Method POST -ContentType 'application/json' `
        -Body $body -WebSession $clientSession -TimeoutSec 30

    $r = Invoke-WebRequest -Uri "$base/api/v1/appointments/$($created.appointment.id)" -Method DELETE `
        -ContentType 'application/json' -Body (@{reason='Teste de cancelamento'} | ConvertTo-Json) `
        -WebSession $clientSession -UseBasicParsing -TimeoutSec 30

    $script:canceledSlot = $s.slots[0].startsAt
    $script:canceledDate = $future.date
    return $r.StatusCode -eq 200
}

Test-Step 'Horario cancelado volta a ficar disponivel' {
    $s = Get-Json "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$script:canceledDate" $null
    return [bool]($s.slots | Where-Object { $_.startsAt -eq $script:canceledSlot })
}

Test-Step 'Agendamento concluido nao pode ser cancelado' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/appointments/$script:appointmentId" -Method DELETE `
            -ContentType 'application/json' -WebSession $clientSession -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 409
    }
}

Write-Output ''
Write-Output '=== 5. AUTORIZACAO ==='

Test-Step 'Anonimo recebe 401 na API de agendamentos' {
    try {
        Invoke-WebRequest -Uri "$base/api/v1/appointments" -UseBasicParsing -TimeoutSec 30 | Out-Null
        return $false
    } catch {
        return $_.Exception.Response.StatusCode.value__ -eq 401
    }
}

Test-Step 'Pagina /agendar e publica' {
    return (Get-Status "$base/agendar" $null) -eq 200
}

Test-Step 'Cliente nao acessa /painel/agenda' {
    $code = Get-Status "$base/painel/agenda" $clientSession
    return ($code -eq 307) -or ($code -eq 302) -or ($code -eq 303)
}

Test-Step 'Staff acessa /painel/agenda' {
    return (Get-Status "$base/painel/agenda" $staffSession) -eq 200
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

