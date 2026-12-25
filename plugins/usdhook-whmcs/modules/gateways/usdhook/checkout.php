<?php
/**
 * Two-stage payment launcher for USDHook WHMCS Gateway.
 *
 * Triggered when a client clicks "Pay with USDT / USDC" on viewinvoice.php.
 * Reuses active unexpired USDHook orders, or creates a fresh attempt if expired
 * or if the invoice balance/currency changed.
 *
 * @license MIT
 */

require_once dirname(__DIR__, 3) . '/init.php';
require_once dirname(__DIR__, 3) . '/includes/gatewayfunctions.php';
require_once dirname(__DIR__, 3) . '/includes/invoicefunctions.php';
require_once __DIR__ . '/client.php';
require_once __DIR__ . '/state.php';

use WHMCS\Database\Capsule;

/**
 * Render a clean, safe HTML error page with a return link to the invoice.
 *
 * @param string $message
 * @param string $backUrl
 * @param int    $statusCode
 */
function usdhook_whmcs_render_error($message, $backUrl = '', $statusCode = 400) {
    http_response_code((int) $statusCode);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    echo '<title>Payment Error — USDHook</title>';
    echo '<style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}.card{max-width:460px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;box-shadow:0 6px 20px rgba(15,23,42,.06)}h1{font-size:18px;margin:0 0 10px}p{font-size:14px;color:#475569;line-height:1.5;margin:0 0 18px}a{display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600}</style>';
    echo '</head><body><div class="card"><h1>Unable to Start Payment</h1><p>' . htmlspecialchars($message, ENT_QUOTES, 'UTF-8') . '</p>';
    if ($backUrl !== '') {
        echo '<a href="' . htmlspecialchars($backUrl, ENT_QUOTES, 'UTF-8') . '">Return to Invoice</a>';
    }
    echo '</div></body></html>';
    exit;
}

/**
 * Validate redirect URLs to prevent header injection or non-HTTP(S) redirects.
 *
 * @param string $url
 * @return string
 */
function usdhook_whmcs_safe_redirect_url($url) {
    $url = trim((string) $url);
    if ($url === '' || preg_match('/[\r\n]/', $url) || !preg_match('#^https?://#i', $url)) {
        return '';
    }
    return $url;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    usdhook_whmcs_render_error('Invalid request method. Please initiate payment from your invoice page.', '', 405);
}

$gatewayModuleName = 'usdhook';
$gatewayParams     = getGatewayVariables($gatewayModuleName);
if (empty($gatewayParams['type'])) {
    usdhook_whmcs_render_error('USDHook payment gateway is not currently active.', '', 503);
}

$gatewayUrl = usdhook_whmcs_normalize_base_url($gatewayParams['gatewayUrl'] ?? '');
$apiKey     = trim((string) ($gatewayParams['apiKey'] ?? ''));
$apiSecret  = trim((string) ($gatewayParams['apiSecret'] ?? ''));

$systemUrl = '';
if (!empty($gatewayParams['systemurl'])) {
    $systemUrl = rtrim((string) $gatewayParams['systemurl'], '/');
} elseif (class_exists('\WHMCS\Config\Setting')) {
    $systemUrl = rtrim((string) \WHMCS\Config\Setting::getValue('SystemURL'), '/');
}

$invoiceId = isset($_POST['invoice_id']) && ctype_digit((string) $_POST['invoice_id']) ? (int) $_POST['invoice_id'] : 0;
$ts        = isset($_POST['ts']) ? (string) $_POST['ts'] : '';
$token     = isset($_POST['token']) ? (string) $_POST['token'] : '';

$invoiceUrl = ($systemUrl !== '' && $invoiceId > 0) ? ($systemUrl . '/viewinvoice.php?id=' . $invoiceId) : '';

if ($invoiceId <= 0 || !usdhook_whmcs_verify_checkout_token($apiSecret, $invoiceId, $ts, $token)) {
    usdhook_whmcs_render_error('Payment session link expired or invalid. Please return to the invoice page and try again.', $invoiceUrl, 403);
}

// Query live invoice, remaining balance, and client currency directly from WHMCS database.
$invoice = Capsule::table('tblinvoices')->where('id', $invoiceId)->first();
if (!$invoice) {
    usdhook_whmcs_render_error('Invoice not found.', '', 404);
}
if (strtolower((string) $invoice->status) === 'paid') {
    header('Location: ' . $invoiceUrl . '&paymentsuccess=true', true, 302);
    exit;
}
if (strtolower((string) $invoice->status) !== 'unpaid') {
    usdhook_whmcs_render_error('This invoice is currently "' . $invoice->status . '" and cannot be paid.', $invoiceUrl, 400);
}

$paidRow = Capsule::table('tblaccounts')
    ->where('invoiceid', $invoiceId)
    ->selectRaw('COALESCE(SUM(amountin - amountout), 0) AS net_paid')
    ->first();
$netPaid = $paidRow ? (float) $paidRow->net_paid : 0.0;
$balance = round(max(0.0, (float) $invoice->total - $netPaid), 2);
if ($balance <= 0.0) {
    header('Location: ' . $invoiceUrl . '&paymentsuccess=true', true, 302);
    exit;
}

$client = Capsule::table('tblclients')->where('id', (int) $invoice->userid)->first();
$clientCurrencyId = $client ? (int) $client->currency : 1;
$targetCurrencyId = !empty($gatewayParams['convertto']) ? (int) $gatewayParams['convertto'] : $clientCurrencyId;

$chargeAmount = $balance;
if ($targetCurrencyId !== $clientCurrencyId && function_exists('convertCurrency')) {
    $chargeAmount = round((float) convertCurrency($balance, $clientCurrencyId, $targetCurrencyId), 2);
}

$currencyRow = Capsule::table('tblcurrencies')->where('id', $targetCurrencyId)->first();
if (!$currencyRow) {
    $currencyRow = Capsule::table('tblcurrencies')->where('default', 1)->first();
}
$fiatCurrency = $currencyRow ? strtoupper(trim((string) $currencyRow->code)) : 'USD';
$fiatAmount   = number_format($chargeAmount, 2, '.', '');

// 1. Check whether the latest USDHook order attempt can be safely reused.
$latest = usdhook_whmcs_get_latest_attempt($invoiceId);
$attempt = $latest ? ((int) $latest->attempt + 1) : 1;

if (
    $latest &&
    strtoupper((string) $latest->fiat_currency) === $fiatCurrency &&
    (string) $latest->fiat_amount === $fiatAmount &&
    !empty($latest->usdhook_order_id)
) {
    $remote = usdhook_whmcs_get_order($gatewayUrl, $apiKey, $apiSecret, (string) $latest->usdhook_order_id);
    if ($remote['ok'] && is_array($remote['data'])) {
        $st = (string) ($remote['data']['status'] ?? '');
        if ($st === 'paid' || $st === 'overpaid') {
            header('Location: ' . $invoiceUrl . '&paymentsuccess=true', true, 302);
            exit;
        }
        if ($st === 'detected' || $st === 'confirming') {
            $url = usdhook_whmcs_safe_redirect_url(!empty($remote['data']['checkout_url']) ? (string) $remote['data']['checkout_url'] : (string) $latest->checkout_url);
            if ($url !== '') {
                header('Location: ' . $url, true, 302);
                exit;
            }
        }
        if ($st === 'created' || $st === 'pending') {
            $expTs = !empty($remote['data']['expires_at']) ? strtotime((string) $remote['data']['expires_at']) : 0;
            if ($expTs > time() + 120) {
                $url = usdhook_whmcs_safe_redirect_url(!empty($remote['data']['checkout_url']) ? (string) $remote['data']['checkout_url'] : (string) $latest->checkout_url);
                if ($url !== '') {
                    header('Location: ' . $url, true, 302);
                    exit;
                }
            }
        }
    }
}

// 2. Create a fresh USDHook checkout order for this attempt.
$notifyUrl = $systemUrl . '/modules/gateways/callback/usdhook.php';
$returnUrl = $invoiceUrl . '&paymentsuccess=true';

$payload = array(
    'merchant_order_id' => (string) $invoiceId,
    'fiat_currency'     => $fiatCurrency,
    'fiat_amount'       => $fiatAmount,
    'redirect_url'      => $returnUrl,
    'notify_url'        => $notifyUrl,
    'metadata'          => array(
        'source'             => 'whmcs',
        'whmcs_invoice_id'   => $invoiceId,
        'whmcs_currency_id'  => $targetCurrencyId,
        'invoice_currency_id'=> $clientCurrencyId,
        'attempt'            => $attempt,
    ),
);

$defaultChain = strtolower(trim((string) ($gatewayParams['defaultChain'] ?? '')));
$defaultAsset = strtoupper(trim((string) ($gatewayParams['defaultAsset'] ?? '')));
if ($defaultChain !== '' && $defaultAsset !== '') {
    $payload['chain'] = $defaultChain;
    $payload['asset'] = $defaultAsset;
}

$idempotencyKey = sprintf('whmcs-%d-a%d', $invoiceId, $attempt);
$created = usdhook_whmcs_create_order($gatewayUrl, $apiKey, $apiSecret, $payload, $idempotencyKey);

if (!$created['ok'] || empty($created['data']['checkout_url']) || empty($created['data']['order_id'])) {
    logTransaction($gatewayParams['name'], array(
        'invoice_id' => $invoiceId,
        'attempt'    => $attempt,
        'status'     => $created['status'],
        'error'      => $created['error'],
        'response'   => $created['data'],
    ), 'Create Order Failed');
    usdhook_whmcs_render_error('Could not create crypto checkout (' . $created['error'] . '). Please try again or contact support.', $invoiceUrl, 502);
}

$orderData = $created['data'];
$safeCheckoutUrl = usdhook_whmcs_safe_redirect_url((string) $orderData['checkout_url']);
if ($safeCheckoutUrl === '') {
    usdhook_whmcs_render_error('Gateway returned an invalid checkout redirect URL.', $invoiceUrl, 502);
}

usdhook_whmcs_save_attempt(array(
    'invoice_id'       => $invoiceId,
    'attempt'          => $attempt,
    'usdhook_order_id' => (string) $orderData['order_id'],
    'fiat_currency'    => $fiatCurrency,
    'fiat_amount'      => $fiatAmount,
    'checkout_url'     => $safeCheckoutUrl,
    'status'           => (string) ($orderData['status'] ?? 'pending'),
    'expires_at'       => (string) ($orderData['expires_at'] ?? ''),
));

header('Location: ' . $safeCheckoutUrl, true, 302);
exit;
