# Teste de integracao - Modulos C/D (loja, pedidos, reserva de estoque)
# Valida catalogo, pedido, reserva, baixa na entrega, pagamento unico,
# estorno, expiracao de reserva e RBAC.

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
$sku = "TEST-$stamp"
$clientEmail = "loja.$stamp@teste.local"
$clientPhone = "75" + ((($stamp + 31) % 90000000) + 10000000)
$productId = $null
$customerId = $null
$userId = $null
$orderIds = @()

Write-Output ''
Write-Output '=== 0. PREPARACAO ==='

$ownerLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $owner @{ email = 'profissional@demo.local'; password = 'Demo1234' }
if ($ownerLogin.status -ne 200) { Write-Output '  ERRO: proprietario nao autenticou'; exit 1 }

$adminPassword = if ($env:ADMIN_PASSWORD) { $env:ADMIN_PASSWORD } else { 'AdminForte!2026x' }
$adminLogin = Invoke-Api 'POST' "$base/api/v1/auth/login" $admin @{ email = 'admin@barbermax.local'; password = $adminPassword }
Write-Output "  Admin: $($adminLogin.status)"

$register = Invoke-Api 'POST' "$base/api/v1/auth/register" $client @{
    name = 'Cliente Loja'
    email = $clientEmail
    phone = $clientPhone
    password = 'SenhaTeste123'
    acceptTerms = $true
}
if ($register.status -ne 200 -and $register.status -ne 201) { Write-Output "  ERRO: cadastro ($($register.status))"; exit 1 }

$customerId = Sql "SELECT c.id FROM customers c JOIN users u ON u.id=c.user_id WHERE u.email='$clientEmail'"
$userId = Sql "SELECT id FROM users WHERE email='$clientEmail'"
$originalTtl = [int](Sql "SELECT order_reservation_ttl_hours FROM business_settings WHERE id='1'")

try {

Write-Output ''
Write-Output '=== 1. PRODUTO E CATALOGO ==='

Test-Step 'admin cria produto visivel na loja com 100 unidades' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/products" $admin @{
        sku = $sku
        name = "Produto Teste $stamp"
        category = 'Testes'
        unit = 'UN'
        initialQuantity = 100
        minStock = 5
        costCents = 2000
        salePriceCents = 4500
        trackStock = $true
        isActive = $true
        isVisibleInStore = $true
        storeDescription = 'Produto de teste automatizado'
    }
    if ($r.status -eq 200 -or $r.status -eq 201) { $script:productId = $r.body.id }
    return ($r.status -eq 200 -or $r.status -eq 201) -and $null -ne $script:productId
}

Test-Step 'loja do cliente mostra o produto com saldo 100' {
    $r = Invoke-Api 'GET' "$base/api/v1/store/products" $client
    $row = $r.body.products | Where-Object { $_.id -eq $script:productId }
    return $r.status -eq 200 -and $null -ne $row -and $row.available -eq 100 -and $row.priceCents -eq 4500
}

Write-Output ''
Write-Output '=== 2. PEDIDO E RESERVA ==='

$orderA = $null

Test-Step 'cliente faz pedido de 2 unidades' {
    $r = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 2 })
        fulfillment = 'PICKUP'
        notes = 'Pedido automatizado'
    }
    if ($r.status -eq 200 -or $r.status -eq 201) {
        $script:orderA = $r.body.order
        $script:orderIds += $r.body.order.id
    }
    return ($r.status -eq 200 -or $r.status -eq 201) -and $script:orderA.totalCents -eq 9000 -and $script:orderA.numberLabel -like '#*'
}

Test-Step 'pedido acima do estoque e recusado (422)' {
    $r = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 999 })
        fulfillment = 'PICKUP'
    }
    return $r.status -eq 422
}

Test-Step 'profissional confirma separacao e reserva o estoque' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/status" $owner @{ action = 'prepare' }
    $store = (Invoke-Api 'GET' "$base/api/v1/store/products" $client).body.products | Where-Object { $_.id -eq $script:productId }
    $reserved = [int](Sql "SELECT count(*) FROM stock_reservations WHERE order_id='$($script:orderA.id)' AND status='ACTIVE'")
    return $r.status -eq 200 -and $store.available -eq 98 -and $reserved -eq 1
}

Write-Output ''
Write-Output '=== 3. PAGAMENTO E ENTREGA ==='

Test-Step 'pagamento confirmado gera receita unica e pontos' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/payment" $owner @{
        action = 'pay'; method = 'PIX'; receivedCents = 9000
    }
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE order_id='$($script:orderA.id)' AND status='PAID'")
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $r.status -eq 200 -and $income -eq 1 -and $wallet.balance -eq 9
}

Test-Step 'pagar duas vezes e recusado (409)' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/payment" $owner @{ action = 'pay'; method = 'CASH' }
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE order_id='$($script:orderA.id)'")
    return $r.status -eq 409 -and $income -eq 1
}

Test-Step 'entrega baixa o estoque fisico com ORDER_OUT' {
    Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/status" $owner @{ action = 'ready' } | Out-Null
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/status" $owner @{ action = 'deliver' }
    $stock = [decimal](Sql "SELECT current_stock FROM products WHERE id='$script:productId'")
    $movement = [int](Sql "SELECT count(*) FROM stock_movements WHERE product_id='$script:productId' AND type='ORDER_OUT'")
    $consumed = [int](Sql "SELECT count(*) FROM stock_reservations WHERE order_id='$($script:orderA.id)' AND status='CONSUMED'")
    return $r.status -eq 200 -and $stock -eq 98 -and $movement -eq 1 -and $consumed -eq 1
}

Write-Output ''
Write-Output '=== 4. RESERVA IMPEDE VENDA DUPLA ==='

$orderB = $null
$orderC = $null

Test-Step 'reserva de 90 impede outro pedido de 10 (estoque 98)' {
    $b = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 90 }); fulfillment = 'PICKUP'
    }
    if ($b.status -ne 200 -and $b.status -ne 201) { return $false }
    $script:orderB = $b.body.order
    $script:orderIds += $b.body.order.id

    $prepareB = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderB.id)/status" $owner @{ action = 'prepare' }
    if ($prepareB.status -ne 200) { return $false }

    $c = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 10 }); fulfillment = 'PICKUP'
    }
    if ($c.status -eq 422) { return $true }
    if ($c.status -ne 200 -and $c.status -ne 201) { return $false }
    $script:orderC = $c.body.order
    $script:orderIds += $c.body.order.id

    $prepareC = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderC.id)/status" $owner @{ action = 'prepare' }
    return $prepareC.status -eq 422
}

Test-Step 'cancelar libera a reserva sem mexer no saldo' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderB.id)/status" $owner @{ action = 'cancel'; reason = 'Teste de liberacao' }
    $released = [int](Sql "SELECT count(*) FROM stock_reservations WHERE order_id='$($script:orderB.id)' AND status='RELEASED'")
    $stock = [decimal](Sql "SELECT current_stock FROM products WHERE id='$script:productId'")
    return $r.status -eq 200 -and $released -eq 1 -and $stock -eq 98
}

Write-Output ''
Write-Output '=== 5. ATRASO, ESTORNO E EXPIRACAO ==='

Test-Step 'marcar pagamento como atrasado' {
    $d = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 1 }); fulfillment = 'PICKUP'
    }
    if ($d.status -ne 200 -and $d.status -ne 201) { return $false }
    $script:orderIds += $d.body.order.id
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($d.body.order.id)/payment" $owner @{ action = 'overdue' }
    $status = Sql "SELECT payment_status FROM product_orders WHERE id='$($d.body.order.id)'"
    return $r.status -eq 200 -and $status -eq 'OVERDUE'
}

Test-Step 'estorno cancela receita e reverte pontos' {
    $r = Invoke-Api 'POST' "$base/api/v1/admin/orders/$($script:orderA.id)/payment" $owner @{ action = 'refund'; reason = 'Teste de estorno' }
    $income = [int](Sql "SELECT count(*) FROM financial_transactions WHERE order_id='$($script:orderA.id)' AND status='CANCELED'")
    $wallet = (Invoke-Api 'GET' "$base/api/v1/loyalty/me" $client).body.wallet
    return $r.status -eq 200 -and $income -eq 1 -and $wallet.balance -eq 0
}

Test-Step 'reserva vencida cancela pedido e libera estoque' {
    Sql "UPDATE business_settings SET order_reservation_ttl_hours=1 WHERE id='1'" | Out-Null
    $e = Invoke-Api 'POST' "$base/api/v1/store/orders" $client @{
        items = @(@{ productId = $script:productId; quantity = 1 }); fulfillment = 'PICKUP'
    }
    if ($e.status -ne 200 -and $e.status -ne 201) { Sql "UPDATE business_settings SET order_reservation_ttl_hours=$originalTtl WHERE id='1'" | Out-Null; return $false }
    $script:orderIds += $e.body.order.id

    Invoke-Api 'POST' "$base/api/v1/admin/orders/$($e.body.order.id)/status" $owner @{ action = 'prepare' } | Out-Null
    Sql "UPDATE stock_reservations SET expires_at = now() - interval '1 hour' WHERE order_id='$($e.body.order.id)'" | Out-Null

    # A listagem dispara a rotina de expiração.
    Invoke-Api 'GET' "$base/api/v1/admin/orders" $owner | Out-Null

    $status = Sql "SELECT status FROM product_orders WHERE id='$($e.body.order.id)'"
    $reservation = Sql "SELECT status FROM stock_reservations WHERE order_id='$($e.body.order.id)'"
    Sql "UPDATE business_settings SET order_reservation_ttl_hours=$originalTtl WHERE id='1'" | Out-Null
    return $status -eq 'CANCELED' -and $reservation -eq 'EXPIRED'
}

Test-Step 'cliente NAO acessa a fila administrativa (403)' {
    $r = Invoke-Api 'GET' "$base/api/v1/admin/orders" $client
    return $r.status -eq 403
}

} finally {
    # Limpeza: transações, movimentos, pedidos, produto, cliente e usuário.
    if ($customerId) {
        Sql "DELETE FROM financial_transactions WHERE order_id IN (SELECT id FROM product_orders WHERE customer_id='$customerId')" | Out-Null
        if ($productId) { Sql "DELETE FROM stock_movements WHERE product_id='$productId'" | Out-Null }
        Sql "DELETE FROM product_orders WHERE customer_id='$customerId'" | Out-Null
        Sql "DELETE FROM customers WHERE id='$customerId'" | Out-Null
    }
    if ($productId) { Sql "DELETE FROM products WHERE id='$productId'" | Out-Null }
    if ($userId) { Sql "DELETE FROM users WHERE id='$userId'" | Out-Null }
    Sql "UPDATE business_settings SET order_reservation_ttl_hours=$originalTtl WHERE id='1'" | Out-Null
    Write-Output '  Limpeza concluida.'
}

Write-Output ''
$failed = @($results | Where-Object { $_ -like 'FAIL:*' }).Count
$passed = @($results | Where-Object { $_ -like 'PASS:*' }).Count
Write-Output "RESULTADO: $passed passaram, $failed falharam."
if ($failed -gt 0) { exit 1 }
