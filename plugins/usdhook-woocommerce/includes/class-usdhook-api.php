<?php
/**
 * Zero-dependency HTTP & HMAC-SHA256 client for USDHook REST API v1.
 *
 * @package USDHook_WooCommerce
 */

if (!defined('ABSPATH')) {
    exit;
}

class USDHook_WC_API {
    /** @var string */
    private $base_url;

    /** @var string */
    private $api_key;

    /** @var string */
    private $api_secret;

    /** @var int */
    private $timeout;

    /**
     * @param string $base_url
     * @param string $api_key
     * @param string $api_secret
     * @param int    $timeout
     */
    public function __construct($base_url, $api_key, $api_secret, $timeout = 15) {
        $this->base_url   = self::normalize_base_url($base_url);
        $this->api_key    = trim((string) $api_key);
        $this->api_secret = trim((string) $api_secret);
        $this->timeout    = max(5, (int) $timeout);
    }

    /**
     * Normalize gateway base URL by stripping trailing slashes and accidental /v1 or /api/v1 suffixes.
     *
     * @param string $url
     * @return string
     */
    public static function normalize_base_url($url) {
        $url = trim((string) $url);
        $url = rtrim($url, '/');
        $url = preg_replace('#/(api/)?v1$#i', '', $url);
        return rtrim((string) $url, '/');
    }

    /**
     * Sign an authenticated v1 request: HMAC-SHA256(secret, "{ts}.{METHOD}.{path}.{raw_body}").
     *
     * @param string $timestamp
     * @param string $method
     * @param string $path
     * @param string $raw_body
     * @return string
     */
    public function sign_request($timestamp, $method, $path, $raw_body = '') {
        $canonical = $timestamp . '.' . strtoupper($method) . '.' . $path . '.' . $raw_body;
        return hash_hmac('sha256', $canonical, $this->api_secret);
    }

    /**
     * Verify an inbound webhook signature with replay-window protection.
     *
     * @param string $secret
     * @param string $timestamp
     * @param string $raw_body
     * @param string $signature
     * @param int    $tolerance_seconds
     * @return true|WP_Error
     */
    public static function verify_webhook_signature($secret, $timestamp, $raw_body, $signature, $tolerance_seconds = 300) {
        $secret    = trim((string) $secret);
        $timestamp = trim((string) $timestamp);
        $signature = strtolower(trim((string) $signature));

        if ($secret === '' || $timestamp === '' || $signature === '') {
            return new WP_Error('usdhook_missing_sig', 'Missing webhook signature headers or secret.', array('status' => 401));
        }
        if (!ctype_digit($timestamp) || abs(time() - (int) $timestamp) > $tolerance_seconds) {
            return new WP_Error('usdhook_expired_ts', 'Webhook timestamp expired or invalid.', array('status' => 401));
        }
        $expected = hash_hmac('sha256', $timestamp . '.' . $raw_body, $secret);
        if (!hash_equals($expected, $signature)) {
            return new WP_Error('usdhook_invalid_sig', 'Invalid webhook signature.', array('status' => 401));
        }
        return true;
    }

    /**
     * Verify credentials and fetch project metadata + enabled payment channels.
     *
     * @return array|WP_Error
     */
    public function get_project() {
        return $this->request('GET', '/v1/project');
    }

    /**
     * Create a payment order.
     *
     * @param array  $payload
     * @param string $idempotency_key
     * @return array|WP_Error
     */
    public function create_order(array $payload, $idempotency_key = '') {
        $headers = array();
        if ($idempotency_key !== '') {
            $headers['Idempotency-Key'] = $idempotency_key;
        }
        return $this->request('POST', '/v1/orders', $payload, $headers);
    }

    /**
     * Query an existing order by USDHook order ID.
     *
     * @param string $order_id
     * @return array|WP_Error
     */
    public function get_order($order_id) {
        $order_id = trim((string) $order_id);
        if ($order_id === '' || !preg_match('/^[a-zA-Z0-9_-]{4,64}$/', $order_id)) {
            return new WP_Error('usdhook_invalid_order_id', 'Invalid USDHook order ID.');
        }
        return $this->request('GET', '/v1/orders/' . rawurlencode($order_id));
    }

    /**
     * Execute a signed request to USDHook API v1.
     *
     * @param string     $method
     * @param string     $path
     * @param array|null $body_data
     * @param array      $extra_headers
     * @return array|WP_Error
     */
    private function request($method, $path, $body_data = null, array $extra_headers = array()) {
        if ($this->base_url === '' || $this->api_key === '' || $this->api_secret === '') {
            return new WP_Error('usdhook_not_configured', __('USDHook gateway URL, API key, and API secret are required.', 'usdhook-woocommerce'));
        }
        if (!preg_match('#^https?://#i', $this->base_url)) {
            return new WP_Error('usdhook_invalid_url', __('USDHook Base URL must start with https:// or http://.', 'usdhook-woocommerce'));
        }

        $method   = strtoupper($method);
        $raw_body = '';
        if ($body_data !== null) {
            $encoded = wp_json_encode($body_data);
            if (!is_string($encoded)) {
                return new WP_Error('usdhook_encode_error', __('Failed to encode request payload.', 'usdhook-woocommerce'));
            }
            $raw_body = $encoded;
        }

        $ts  = (string) time();
        $sig = $this->sign_request($ts, $method, $path, $raw_body);

        $headers = array_merge(
            array(
                'Accept'       => 'application/json',
                'X-API-Key'    => $this->api_key,
                'X-Timestamp'  => $ts,
                'X-Signature'  => $sig,
                'User-Agent'   => 'USDHook-WooCommerce/' . (defined('USDHOOK_WC_VERSION') ? USDHOOK_WC_VERSION : '1.0.0'),
            ),
            $extra_headers
        );

        $args = array(
            'method'      => $method,
            'timeout'     => $this->timeout,
            'redirection' => 0,
            'headers'     => $headers,
        );
        if ($method !== 'GET' && $method !== 'HEAD') {
            $args['headers']['Content-Type'] = 'application/json';
            $args['body'] = $raw_body;
        }

        $response = wp_remote_request($this->base_url . $path, $args);
        if (is_wp_error($response)) {
            return new WP_Error(
                'usdhook_http_error',
                sprintf(
                    /* translators: %s: transport error message */
                    __('Unable to reach USDHook gateway: %s', 'usdhook-woocommerce'),
                    $response->get_error_message()
                )
            );
        }

        $status_code = (int) wp_remote_retrieve_response_code($response);
        $resp_body   = (string) wp_remote_retrieve_body($response);
        $decoded     = json_decode($resp_body, true);

        if ($status_code < 200 || $status_code >= 300) {
            $msg = is_array($decoded) && !empty($decoded['error'])
                ? (string) $decoded['error']
                : (is_array($decoded) && !empty($decoded['message']) ? (string) $decoded['message'] : ('HTTP ' . $status_code));
            return new WP_Error(
                'usdhook_api_error',
                $msg,
                array(
                    'status' => $status_code,
                    'body'   => $decoded,
                )
            );
        }

        if (!is_array($decoded)) {
            return new WP_Error('usdhook_invalid_json', __('USDHook returned an unexpected non-JSON response.', 'usdhook-woocommerce'));
        }

        return $decoded;
    }
}
