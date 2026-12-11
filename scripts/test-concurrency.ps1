# Teste de concorrencia REAL via HTTP - Etapa 3
# Dispara varias requisicoes SIMULTANEAS (tarefas assincronas no mesmo processo)
# para o MESMO horario e comprova que apenas uma e aceita.
#
# Usa System.Net.Http com Task.Run: todas as requisicoes saem praticamente
# no mesmo instante, exercitando de verdade o lock + constraint do banco.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3000'

Add-Type -AssemblyName System.Net.Http

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output ''
Write-Output '=== CONCORRENCIA: 8 clientes disputando o mesmo horario ==='
Write-Output ''

$catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog" -TimeoutSec 30
$serviceId = $catalog.services[0].id
$professionalId = $catalog.professionals[0].id

# Cria 8 clientes, cada um com seu proprio cookie de sessao (string).
$sessionCookies = @()
for ($i = 1; $i -le 8; $i++) {
    $s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $phone = "71" + ((($stamp + 100 + $i) % 90000000) + 10000000)
    $body = @{
        name = "Concorrente $i"
        email = "conc.$stamp.$i@teste.local"
        phone = $phone
        password = 'SenhaTeste123'
        acceptTerms = $true
    } | ConvertTo-Json

    Invoke-RestMethod -Uri "$base/api/v1/auth/register" -Method POST -ContentType 'application/json' `
        -Body $body -WebSession $s -TimeoutSec 30 | Out-Null

    # Extrai o cookie de sessao como par nome=valor.
    $cookie = $s.Cookies.GetCookies([Uri]$base) | Where-Object { $_.Name -like '*bm_session*' }
    if ($cookie) {
        $sessionCookies += "$($cookie.Name)=$($cookie.Value)"
    }
}

Write-Output "  $($sessionCookies.Count) clientes criados e autenticados."
if ($sessionCookies.Count -lt 8) {
    Write-Output '  ERRO: nao foi possivel capturar todos os cookies de sessao.'
    exit 1
}

# Escolhe um horario livre.
#
# ARMADILHA do PowerShell 5.1: Invoke-RestMethod materializa datas JSON como
# System.DateTime com Kind=Local, e ConvertTo-Json descarta o offset. Enviar
# esse valor ao servidor produz um horario ambigua e deslocado.
# Solucao: ler a string CRUA da resposta (regex), sem deixar o PowerShell
# interpretar a data.
$datesRaw = (Invoke-WebRequest -Uri "$base/api/v1/availability/dates?serviceId=$serviceId&professionalId=$professionalId" -UseBasicParsing -TimeoutSec 30).Content
$targetDate = [regex]::Matches($datesRaw, '"date":"(\d{4}-\d{2}-\d{2})","hasSlots":true') | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1

$slotsRaw = (Invoke-WebRequest -Uri "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$targetDate" -UseBasicParsing -TimeoutSec 30).Content

# Captura o primeiro par startsAt/label diretamente do JSON.
$slotMatch = [regex]::Match($slotsRaw, '"startsAt":"([^"]+)","endsAt":"[^"]+","label":"([^"]+)"')
if (-not $slotMatch.Success) {
    Write-Output '  ERRO: nao foi possivel extrair slots.'
    exit 1
}

$targetSlot = $slotMatch.Groups[1].Value
$targetLabel = $slotMatch.Groups[2].Value

# Horario esperado no fuso da Bahia (UTC-3, sem horario de verao).
$targetUtc = [datetime]::ParseExact($targetSlot, "yyyy-MM-ddTHH:mm:ss.fffZ", [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
$targetLocal = $targetUtc.AddHours(-3).ToString("HH:mm")

Write-Output "  Alvo: $targetDate as $targetLabel (UTC $targetSlot)"
Write-Output "  Esperado no banco: $targetLocal (America/Bahia)"

# Monta as tarefas. Cada uma usa seu proprio HttpClient (sem pool compartilhado
# que serializaria as conexoes) e dispara no mesmo instante.
$tasks = @()
$payload = @{
    serviceId = $serviceId
    professionalId = $professionalId
    startsAt = $targetSlot
} | ConvertTo-Json -Compress

Write-Output "  Payload enviado: $payload"
Write-Output ''
Write-Output '  Disparando requisicoes simultaneas...'

foreach ($cookieHeader in $sessionCookies) {
    $handler = New-Object System.Net.Http.HttpClientHandler
    # Desabilita o gerenciamento automatico: ele descartaria o header Cookie
    # que enviamos manualmente (sessao especifica de cada cliente).
    $handler.UseCookies = $false
    $client = New-Object System.Net.Http.HttpClient($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(60)

    $request = New-Object System.Net.Http.HttpRequestMessage(
        [System.Net.Http.HttpMethod]::Post,
        "$base/api/v1/appointments"
    )
    $request.Headers.Add('Cookie', $cookieHeader)
    $request.Content = New-Object System.Net.Http.StringContent(
        $payload,
        [System.Text.Encoding]::UTF8,
        'application/json'
    )

    $tasks += @{ Client = $client; Request = $request; Handler = $handler }
}

# Dispara tudo antes de aguardar qualquer resposta.
foreach ($task in $tasks) {
    $task['Task'] = $task['Client'].SendAsync($task['Request'])
}

# Agora coleta os resultados.
$statuses = @()
foreach ($task in $tasks) {
    try {
        $response = $task['Task'].GetAwaiter().GetResult()
        $statuses += [int]$response.StatusCode
        $response.Dispose()
    } catch {
        $statuses += 0
    } finally {
        $task['Request'].Dispose()
        $task['Client'].Dispose()
        $task['Handler'].Dispose()
    }
}

Write-Output ''
Write-Output "  Status retornados: $($statuses -join ', ')"
Write-Output ''

$created = @($statuses | Where-Object { $_ -eq 201 }).Count
$conflicts = @($statuses | Where-Object { $_ -eq 409 }).Count
$other = @($statuses | Where-Object { $_ -ne 201 -and $_ -ne 409 })

Write-Output "  Criados (201):    $created"
Write-Output "  Conflitos (409):  $conflicts"
if ($other.Count -gt 0) {
    Write-Output "  Outros:           $($other -join ', ')"
}
Write-Output ''

$env:PGPASSWORD = 'postgres'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
# Verificacao definitiva: identifica o agendamento pelo status + horario alvo
# convertido no BANCO (sem passar timestamp por texto do PowerShell).
$result = (& $psql -U postgres -h 127.0.0.1 -d barbermax_dev -tAc `
    "SELECT count(*) || '|' || coalesce(string_agg(to_char(starts_at AT TIME ZONE 'America/Bahia','HH24:MI'), ','), '-') FROM appointments WHERE professional_id = '$professionalId'::uuid AND status IN ('PENDING','CONFIRMED','IN_PROGRESS') AND created_at > now() - interval '120 seconds'" ).Trim()

$parts = $result -split '\|'
$count = $parts[0]
$times = $parts[1]

Write-Output "  Agendamentos ativos criados nesta rodada: $count"
Write-Output "  Horarios gravados (America/Bahia):       $times"
Write-Output "  Horario esperado (America/Bahia):        $targetLocal"
Write-Output ''

Write-Output '============================================'
if ($created -eq 1 -and $conflicts -eq 7 -and $count -eq '1' -and $times -eq $targetLocal) {
    Write-Output '  RESULTADO: PASSOU'
    Write-Output '  Exatamente 1 agendamento criado, 7 recusados pelo servidor.'
    Write-Output '  O banco contem apenas 1 registro ativo para o horario.'
    $exitCode = 0
} else {
    Write-Output '  RESULTADO: FALHOU'
    Write-Output "  Esperado: 1 criado, 7 conflitos, 1 registro. Obtido: $created / $conflicts / $count"
    $exitCode = 1
}
Write-Output '============================================'
Write-Output ''

exit $exitCode
