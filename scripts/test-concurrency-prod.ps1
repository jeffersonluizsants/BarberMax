# Teste de concorrencia contra o servidor de PRODUCAO (localhost:3100).
# Em producao o cookie e __Host- (Secure), portanto nao trafega em HTTP.
# Este script envia o header Cookie manualmente para exercitar o fluxo real.

$ErrorActionPreference = 'Continue'
$base = 'http://localhost:3100'

Add-Type -AssemblyName System.Net.Http

$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

Write-Output ''
Write-Output '=== CONCORRENCIA (build de producao): 8 clientes no mesmo horario ==='
Write-Output ''

$catalog = Invoke-RestMethod -Uri "$base/api/v1/catalog" -TimeoutSec 30
$serviceId = $catalog.services[0].id
$professionalId = $catalog.professionals[0].id

# Cadastra 8 clientes e guarda o cookie de sessao.
$sessionCookies = @()
for ($i = 1; $i -le 8; $i++) {
    $phone = "71" + ((($stamp + 200 + $i) % 90000000) + 10000000)
    $body = @{
        name = "Concorrente Prod $i"
        email = "prod.$stamp.$i@teste.local"
        phone = $phone
        password = 'SenhaTeste123'
        acceptTerms = $true
    } | ConvertTo-Json

    $response = Invoke-WebRequest -Uri "$base/api/v1/auth/register" -Method POST `
        -ContentType 'application/json' -Body $body -UseBasicParsing -TimeoutSec 30

    $setCookie = $response.Headers['Set-Cookie']
    if ($setCookie) {
        $value = ($setCookie -split ';')[0]
        $sessionCookies += $value
    }
}

Write-Output "  $($sessionCookies.Count) clientes criados e autenticados."
if ($sessionCookies.Count -lt 8) {
    Write-Output '  ERRO: cookies nao capturados.'
    exit 1
}

# Horario livre (string crua, sem deixar o PowerShell interpretar a data).
$datesRaw = (Invoke-WebRequest -Uri "$base/api/v1/availability/dates?serviceId=$serviceId&professionalId=$professionalId" -UseBasicParsing -TimeoutSec 30).Content
$targetDate = [regex]::Matches($datesRaw, '"date":"(\d{4}-\d{2}-\d{2})","hasSlots":true') | ForEach-Object { $_.Groups[1].Value } | Select-Object -First 1

$slotsRaw = (Invoke-WebRequest -Uri "$base/api/v1/availability?serviceId=$serviceId&professionalId=$professionalId&date=$targetDate" -UseBasicParsing -TimeoutSec 30).Content
$slotMatch = [regex]::Match($slotsRaw, '"startsAt":"([^"]+)","endsAt":"[^"]+","label":"([^"]+)"')
$targetSlot = $slotMatch.Groups[1].Value
$targetLabel = $slotMatch.Groups[2].Value

$targetUtc = [datetime]::ParseExact($targetSlot, "yyyy-MM-ddTHH:mm:ss.fffZ", [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
$targetLocal = $targetUtc.AddHours(-3).ToString("HH:mm")

Write-Output "  Alvo: $targetDate as $targetLabel (UTC $targetSlot)"
Write-Output '  Disparando requisicoes simultaneas...'

$payload = @{
    serviceId = $serviceId
    professionalId = $professionalId
    startsAt = $targetSlot
} | ConvertTo-Json -Compress

$tasks = @()
foreach ($cookieHeader in $sessionCookies) {
    $handler = New-Object System.Net.Http.HttpClientHandler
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

foreach ($task in $tasks) {
    $task['Task'] = $task['Client'].SendAsync($task['Request'])
}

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

$created = @($statuses | Where-Object { $_ -eq 201 }).Count
$conflicts = @($statuses | Where-Object { $_ -eq 409 }).Count
$other = @($statuses | Where-Object { $_ -ne 201 -and $_ -ne 409 })

Write-Output ''
Write-Output "  Status: $($statuses -join ', ')"
Write-Output "  Criados: $created | Conflitos: $conflicts"
if ($other.Count -gt 0) { Write-Output "  Outros: $($other -join ', ')" }
Write-Output ''

$env:PGPASSWORD = 'postgres'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$result = (& $psql -U postgres -h 127.0.0.1 -d barbermax_dev -tAc `
    "SELECT count(*) || '|' || coalesce(string_agg(to_char(starts_at AT TIME ZONE 'America/Bahia','HH24:MI'), ','), '-') FROM appointments WHERE professional_id = '$professionalId'::uuid AND status IN ('PENDING','CONFIRMED','IN_PROGRESS') AND created_at > now() - interval '120 seconds'").Trim()

$parts = $result -split '\|'
$count = $parts[0]
$times = $parts[1]

Write-Output "  Ativos criados nesta rodada: $count"
Write-Output "  Horarios gravados (Bahia):   $times"
Write-Output "  Horario esperado:            $targetLocal"
Write-Output ''

Write-Output '============================================'
if ($created -eq 1 -and $conflicts -eq 7 -and $count -eq '1' -and $times -eq $targetLocal) {
    Write-Output '  RESULTADO: PASSOU (em producao)'
    $exitCode = 0
} else {
    Write-Output '  RESULTADO: FALHOU'
    $exitCode = 1
}
Write-Output '============================================'

exit $exitCode
