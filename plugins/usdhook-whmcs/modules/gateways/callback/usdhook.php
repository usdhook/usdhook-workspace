<?php
/**
 * Asynchronous Webhook Callback Handler for USDHook WHMCS Gateway.
 *
 * URL: https://your-whmcs.example/modules/gateways/callback/usdhook.php
 *
 * Security & Accounting Invariants:
 *  1. Verifies HMAC-SHA256 signature & 5-minute replay window before parsing JSON.
 *  2. Verifies invoice existence via checkCbInvoiceID() and binds order_id to invoice_id.
 *  3. Deduplicates deliveries by X-Webhook-Id and transaction via checkCbTransID().
 *  4. Credits ONLY the locked fiat invoice amount (never the fingerprinted crypto amount).
 *  5. Logs underpaid / late_paid / reorged alerts without crediting the invoice.
 *
 * @license MIT
 */

require_once dirname(__DIR__, 3) . '/init.php';
require_once dirname(__DIR__, 3) . '/includes/gatewayfunctions.php';
require_once dirname(__DIR__, 3) . '/includes/invoicefunctions.php';
require_once dirname(__DIR__) . '/usdhook/client.php';
require_once dirname(__DIR__) . '/usdhook/state.php';

use WHMCS\Database\Capsule;

function usdhook_whmcs_cb_respond($statusCode, $body) {
    http_response_code((int) $statusCode);
    header('Content-Type: text/plain; charset=utf-8');
    echo $body;
    exit;
}

$gatewayModuleName = 'usdhook';
$gatewayParams     = getGatewayVariables($gatewayModuleName);
if (empty($gatewayParams['type'])) {
    usdhook_whmcs_cb_respond(503, 'module not activated');
}

$rawBody    = (string) file_get_contents('php://input');
$webhookId  = isset($_SERVER['HTTP_X_WEBHOOK_ID']) ? trim((string) $_SERVER['HTTP_X_WEBHOOK_ID']) : '';
$timestamp  = isset($_SERVER['HTTP_X_WEBHOOK_TIMESTAMP']) ? trim((string) $_SERVER['HTTP_X_WEBHOOK_TIMESTAMP']) : '';
$signature  = isset($_SERVER['HTTP_X_WEBHOOK_SIGNATURE']) ? trim((string) $_SERVER['HTTP_X_WEBHOOK_SIGNATURE']) : '';

$verify = usdhook_whmcs_verify_webhook((string) ($gatewayParams['webhookSecret'] ?? ''), $timestamp, $rawBody, $signature);
if (!$verify['ok']) {
    logTransaction($gatewayParams['name'], array(
        'error'      => $verify['error'],
        'webhook_id' => $webhookId,
        'timestamp'  => $timestamp,
    ), 'Webhook Signature Failed');
    usdhook_whmcs_cb_respond(401, $verify['error']);
}

$payload = json_decode($rawBody, true);
if (!is_array($payload) || empty($payload['event']) || empty($payload['data']) || !is_array($payload['data'])) {
    usdhook_whmcs_cb_respond(400, 'invalid json payload');
}

$event           = (string) $payload['event'];
$data            = $payload['data'];
$merchantOrderId = isset($data['merchant_order_id']) ? trim((string) $data['merchant_order_id']) : '';
$uhOrderId       = isset($data['order_id']) ? trim((string) $data['order_id']) : '';

if ($merchantOrderId === '' || !ctype_digit($merchantOrderId)) {
    usdhook_whmcs_cb_respond(400, 'invalid merchant_order_id');
}
$invoiceId = (int) $merchantOrderId;

// Deduplicate by X-Webhook-Id before touching WHMCS state or spamming logs.
if ($webhookId !== '' && usdhook_whmcs_is_webhook_processed($webhookId)) {
    usdhook_whmcs_cb_respond(200, 'ok (duplicate)');
}

// Verify invoice exists in WHMCS (WHMCS helper terminates if invalid).
$invoiceId = checkCbInvoiceID($invoiceId, $gatewayParams['name']);

// Cross-check USDHook order_id against stored attempt table to prevent cross-invoice spoofing.
$attemptRow = $uhOrderId !== '' ? usdhook_whmcs_find_by_order_id($uhOrderId) : null;
if ($attemptRow && (int) $attemptRow->invoice_id !== $invoiceId) {
    logTransaction($gatewayParams['name'], $payload, 'Order/Invoice ID Mismatch');
    usdhook_whmcs_cb_respond(409, 'order id mismatch');
}
if (!$attemptRow && $uhOrderId !== '' && usdhook_whmcs_invoice_has_records($invoiceId)) {
    logTransaction($gatewayParams['name'], $payload, 'Unknown USDHook Order ID');
    usdhook_whmcs_cb_respond(409, 'unknown order id for invoice');
}

$txHash       = isset($data['tx_hash']) ? trim((string) $data['tx_hash']) : '';
$paidCrypto   = isset($data['paid_amount']) ? trim((string) $data['paid_amount']) : '';
$expectedAmt  = isset($data['expected_amount']) ? trim((string) $data['expected_amount']) : '';
$chain        = isset($data['chain']) ? trim((string) $data['chain']) : '';
$asset        = isset($data['asset']) ? trim((string) $data['asset']) : '';
$fiatCurrency = isset($data['fiat_currency']) ? strtoupper(trim((string) $data['fiat_currency'])) : '';
$fiatAmount   = isset($data['fiat_amount']) ? trim((string) $data['fiat_amount']) : '';

if ($event === 'order.paid' || $event === 'order.overpaid') {
    $transId = $txHash !== '' ? $txHash : $uhOrderId;
    if ($transId === '') {
        usdhook_whmcs_cb_respond(400, 'missing transaction identifier');
    }

    // WHMCS exits if this transaction ID has already been recorded.
    checkCbTransID($transId);

    // Determine exact locked fiat amount and currency to credit (NEVER pass crypto paid_amount).
    $lockedFiatAmount   = null;
    $lockedFiatCurrency = '';

    if ($attemptRow) {
        $lockedFiatCurrency = strtoupper((string) $attemptRow->fiat_currency);
        $lockedFiatAmount   = (float) $attemptRow->fiat_amount;

        // Cross-verify against webhook fiat fields when present.
        if ($fiatCurrency !== '' && $fiatCurrency !== $lockedFiatCurrency) {
            logTransaction($gatewayParams['name'], array(
                'payload'         => $payload,
                'stored_currency' => $lockedFiatCurrency,
            ), 'Currency Mismatch — Manual Review Required');
            usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
            usdhook_whmcs_cb_respond(200, 'flagged currency mismatch');
        }
        if ($fiatAmount !== '' && is_numeric($fiatAmount) && abs((float) $fiatAmount - $lockedFiatAmount) > 0.015) {
            logTransaction($gatewayParams['name'], array(
                'payload'       => $payload,
                'stored_amount' => $lockedFiatAmount,
            ), 'Fiat Amount Mismatch — Manual Review Required');
            usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
            usdhook_whmcs_cb_respond(200, 'flagged amount mismatch');
        }
    } elseif ($fiatAmount !== '' && is_numeric($fiatAmount)) {
        $lockedFiatAmount   = (float) $fiatAmount;
        $lockedFiatCurrency = $fiatCurrency;
    }

    if ($lockedFiatAmount === null || $lockedFiatAmount <= 0.0) {
        logTransaction($gatewayParams['name'], $payload, 'Missing Fiat Amount — Manual Review Required');
        usdhook_whmcs_cb_respond(200, 'missing fiat amount');
    }

    // Handle WHMCS "Convert To For Processing" currency conversion back to the invoice's currency.
    $invoice = Capsule::table('tblinvoices')->where('id', $invoiceId)->first();
    $creditAmount = $lockedFiatAmount;
    if ($invoice) {
        $client = Capsule::table('tblclients')->where('id', (int) $invoice->userid)->first();
        $invoiceCurrencyId = $client ? (int) $client->currency : 1;
        $invoiceCurrencyRow = Capsule::table('tblcurrencies')->where('id', $invoiceCurrencyId)->first();
        $invoiceCurrencyCode = $invoiceCurrencyRow ? strtoupper(trim((string) $invoiceCurrencyRow->code)) : '';

        if ($lockedFiatCurrency !== '' && $invoiceCurrencyCode !== '' && $lockedFiatCurrency !== $invoiceCurrencyCode) {
            if (!empty($gatewayParams['convertto']) && function_exists('convertCurrency')) {
                $gatewayCurrencyId = (int) $gatewayParams['convertto'];
                $creditAmount = round((float) convertCurrency($lockedFiatAmount, $gatewayCurrencyId, $invoiceCurrencyId), 2);
            } else {
                logTransaction($gatewayParams['name'], array(
                    'payload'          => $payload,
                    'invoice_currency' => $invoiceCurrencyCode,
                ), 'Invoice Currency Mismatch — Manual Review Required');
                usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
                usdhook_whmcs_cb_respond(200, 'flagged invoice currency mismatch');
            }
        }
    }

    addInvoicePayment(
        $invoiceId,
        $transId,
        round($creditAmount, 2),
        0.0,
        $gatewayModuleName
    );

    if ($uhOrderId !== '') {
        usdhook_whmcs_update_attempt_status($uhOrderId, $event);
    }

    logTransaction($gatewayParams['name'], array(
        'event'            => $event,
        'invoice_id'       => $invoiceId,
        'usdhook_order_id' => $uhOrderId,
        'fiat_credited'    => number_format(round($creditAmount, 2), 2, '.', ''),
        'fiat_currency'    => $lockedFiatCurrency,
        'crypto_paid'      => $paidCrypto . ' ' . $asset,
        'chain'            => $chain,
        'tx_hash'          => $txHash,
    ), 'Paid (' . $chain . ' ' . $asset . ')');

    usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
    usdhook_whmcs_cb_respond(200, 'ok');
}

if ($event === 'order.underpaid' || $event === 'order.late_paid' || $event === 'order.reorged') {
    if ($uhOrderId !== '') {
        usdhook_whmcs_update_attempt_status($uhOrderId, $event);
    }
    logTransaction($gatewayParams['name'], array(
        'event'            => $event,
        'invoice_id'       => $invoiceId,
        'usdhook_order_id' => $uhOrderId,
        'crypto_paid'      => $paidCrypto,
        'crypto_expected'  => $expectedAmt,
        'asset'            => $asset,
        'chain'            => $chain,
        'tx_hash'          => $txHash,
    ), 'Alert: ' . $event . ' (Manual Review Required)');

    usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
    usdhook_whmcs_cb_respond(200, 'ok');
}

if ($event === 'order.expired' || $event === 'order.cancelled') {
    if ($uhOrderId !== '') {
        usdhook_whmcs_update_attempt_status($uhOrderId, $event);
    }
    logTransaction($gatewayParams['name'], array(
        'event'            => $event,
        'invoice_id'       => $invoiceId,
        'usdhook_order_id' => $uhOrderId,
    ), 'Info: ' . $event);

    usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
    usdhook_whmcs_cb_respond(200, 'ok');
}

usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $event);
usdhook_whmcs_cb_respond(200, 'ok');
