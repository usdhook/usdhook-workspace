<?php
/**
 * Zero-dependency cURL & HMAC-SHA256 client for USDHook WHMCS Gateway.
 *
 * @license MIT
 */

if (!defined('USDHOOK_WHMCS_VERSION')) {
    define('USDHOOK_WHMCS_VERSION', '1.0.0');
}

/**
 * Normalize USDHook Gateway Base URL (strip trailing slashes and accidental /v1 or /api/v1 suffix).
 *
 * @param string $url
 * @return string
 */
function usdhook_whmcs_normalize_base_url($url) {
    $url = trim((string) $url);
    $url = rtrim($url, '/');
    $url = preg_replace('#/(api/)?v1$#i', '', $url);
    return rtrim((string) $url, '/');
}

/**
 * Sign an authenticated USDHook v1 request.
 *
 * @param string $apiSecret
 * @param string $timestamp
 * @param string $method
 * @param string $path
 * @param string $rawBody
 * @return string
 */
function usdhook_whmcs_sign_request($apiSecret, $timestamp, $method, $path, $rawBody = '') {
    $canonical = $timestamp . '.' . strtoupper($method) . '.' . $path . '.' . $rawBody;
    return hash_hmac('sha256', $canonical, trim((string) $apiSecret));
}

/**
 * Verify an inbound USDHook webhook signature with replay window protection.
 *
 * @param string $webhookSecret
 * @param string $timestamp
 * @param string $rawBody
 * @param string $signature
 * @param int    $toleranceSeconds
 * @return array{ok:bool, error:string}
 */
function usdhook_whmcs_verify_webhook($webhookSecret, $timestamp, $rawBody, $signature, $toleranceSeconds = 300) {
    $secret    = trim((string) $webhookSecret);
    $timestamp = trim((string) $timestamp);
    $signature = strtolower(trim((string) $signature));

    if ($secret === '' || $timestamp === '' || $signature === '') {
        return array('ok' => false, 'error' => 'missing signature headers or webhook secret');
    }
    if (!ctype_digit($timestamp) || abs(time() - (int) $timestamp) > $toleranceSeconds) {
        return array('ok' => false, 'error' => 'timestamp expired or invalid');
    }
    $expected = hash_hmac('sha256', $timestamp . '.' . $rawBody, $secret);
    if (!hash_equals($expected, $signature)) {
        return array('ok' => false, 'error' => 'invalid signature');
    }
    return array('ok' => true, 'error' => '');
}

/**
 * Generate a short-lived HMAC token authorizing checkout.php to start payment for an invoice.
 *
 * @param string $apiSecret
 * @param int    $invoiceId
 * @param int    $timestamp
 * @return string
 */
function usdhook_whmcs_checkout_token($apiSecret, $invoiceId, $timestamp) {
    $msg = 'whmcs-checkout.' . (int) $invoiceId . '.' . (int) $timestamp;
    return hash_hmac('sha256', $msg, trim((string) $apiSecret));
}

/**
 * Verify checkout.php launch token (valid for 2 hours).
 *
 * @param string $apiSecret
 * @param int    $invoiceId
 * @param string $timestamp
 * @param string $token
 * @param int    $ttlSeconds
 * @return bool
 */
function usdhook_whmcs_verify_checkout_token($apiSecret, $invoiceId, $timestamp, $token, $ttlSeconds = 7200) {
    $apiSecret = trim((string) $apiSecret);
    $timestamp = trim((string) $timestamp);
    $token     = strtolower(trim((string) $token));

    if ($apiSecret === '' || $invoiceId <= 0 || !ctype_digit($timestamp) || $token === '') {
        return false;
    }
    $ts = (int) $timestamp;
    if (abs(time() - $ts) > $ttlSeconds) {
        return false;
    }
    $expected = usdhook_whmcs_checkout_token($apiSecret, $invoiceId, $ts);
    return hash_equals($expected, $token);
}

/**
 * Execute a signed HTTP request to USDHook REST API v1 via cURL.
 *
 * @param string     $baseUrl
 * @param string     $apiKey
 * @param string     $apiSecret
 * @param string     $method
 * @param string     $path
 * @param array|null $bodyData
 * @param array      $extraHeaders
 * @param int        $timeout
 * @return array{ok:bool, status:int, data:?array, error:string}
 */
function usdhook_whmcs_api_request($baseUrl, $apiKey, $apiSecret, $method, $path, $bodyData = null, array $extraHeaders = array(), $timeout = 15) {
    $baseUrl   = usdhook_whmcs_normalize_base_url($baseUrl);
    $apiKey    = trim((string) $apiKey);
    $apiSecret = trim((string) $apiSecret);
    $method    = strtoupper($method);

    if ($baseUrl === '' || $apiKey === '' || $apiSecret === '') {
        return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'USDHook gateway URL, API key, and API secret are required');
    }
    if (!preg_match('#^https?://#i', $baseUrl)) {
        return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'USDHook Base URL must start with https:// or http://');
    }

    $rawBody = '';
    if ($bodyData !== null) {
        $encoded = json_encode($bodyData, JSON_UNESCAPED_SLASHES);
        if (!is_string($encoded)) {
            return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'failed to encode JSON payload');
        }
        $rawBody = $encoded;
    }

    $ts  = (string) time();
    $sig = usdhook_whmcs_sign_request($apiSecret, $ts, $method, $path, $rawBody);

    $headers = array(
        'Accept: application/json',
        'X-API-Key: ' . $apiKey,
        'X-Timestamp: ' . $ts,
        'X-Signature: ' . $sig,
        'User-Agent: USDHook-WHMCS/' . USDHOOK_WHMCS_VERSION,
    );
    if ($method !== 'GET' && $method !== 'HEAD') {
        $headers[] = 'Content-Type: application/json';
    }
    foreach ($extraHeaders as $k => $v) {
        $headers[] = $k . ': ' . $v;
    }

    $ch = curl_init($baseUrl . $path);
    if ($ch === false) {
        return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'failed to initialize cURL');
    }

    $opts = array(
        CURLOPT_CUSTOMREQUEST  => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => max(5, (int) $timeout),
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_HTTPHEADER     => $headers,
    );
    if ($method !== 'GET' && $method !== 'HEAD') {
        $opts[CURLOPT_POSTFIELDS] = $rawBody;
    }

    curl_setopt_array($ch, $opts);
    $respBody = curl_exec($ch);
    $curlErr  = curl_error($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($respBody === false) {
        return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'transport error: ' . $curlErr);
    }

    $decoded = json_decode((string) $respBody, true);
    if ($httpCode < 200 || $httpCode >= 300) {
        $errMsg = 'HTTP ' . $httpCode;
        if (is_array($decoded) && !empty($decoded['error'])) {
            $errMsg = (string) $decoded['error'];
        } elseif (is_array($decoded) && !empty($decoded['message'])) {
            $errMsg = (string) $decoded['message'];
        }
        return array('ok' => false, 'status' => $httpCode, 'data' => is_array($decoded) ? $decoded : null, 'error' => $errMsg);
    }

    if (!is_array($decoded)) {
        return array('ok' => false, 'status' => $httpCode, 'data' => null, 'error' => 'unexpected non-JSON response from USDHook');
    }

    return array('ok' => true, 'status' => $httpCode, 'data' => $decoded, 'error' => '');
}

/**
 * Convenience helpers.
 */
function usdhook_whmcs_create_order($baseUrl, $apiKey, $apiSecret, array $payload, $idempotencyKey = '') {
    $headers = array();
    if ($idempotencyKey !== '') {
        $headers['Idempotency-Key'] = $idempotencyKey;
    }
    return usdhook_whmcs_api_request($baseUrl, $apiKey, $apiSecret, 'POST', '/v1/orders', $payload, $headers);
}

function usdhook_whmcs_get_order($baseUrl, $apiKey, $apiSecret, $orderId) {
    $orderId = trim((string) $orderId);
    if ($orderId === '' || !preg_match('/^[a-zA-Z0-9_-]{4,64}$/', $orderId)) {
        return array('ok' => false, 'status' => 0, 'data' => null, 'error' => 'invalid order_id');
    }
    return usdhook_whmcs_api_request($baseUrl, $apiKey, $apiSecret, 'GET', '/v1/orders/' . rawurlencode($orderId));
}

function usdhook_whmcs_get_project($baseUrl, $apiKey, $apiSecret) {
    return usdhook_whmcs_api_request($baseUrl, $apiKey, $apiSecret, 'GET', '/v1/project');
}
