<?php
/**
 * Zero-dependency unit test suite for USDHook WooCommerce & WHMCS plugins.
 *
 * Run via Docker:
 *   docker run --rm -v F:\Projects\usdhook-workspace:/src -w /src php:8.2-cli php plugins/tests/run_plugin_tests.php
 */

declare(strict_types=1);

$repoRoot = dirname(__DIR__, 2);
$passed = 0;
$failed = 0;

function assert_true(bool $cond, string $msg): void {
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$msg}\n";
    } else {
        $failed++;
        echo "[FAIL] {$msg}\n";
    }
}

function assert_same($expected, $actual, string $msg): void {
    assert_true($expected === $actual, $msg . ' (expected=' . var_export($expected, true) . ', actual=' . var_export($actual, true) . ')');
}

// ---------------------------------------------------------------------------
// 1. PHP syntax lint across all plugin PHP files
// ---------------------------------------------------------------------------
$phpFiles = [
    $repoRoot . '/plugins/usdhook-woocommerce/usdhook-woocommerce.php',
    $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-api.php',
    $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-gateway.php',
    $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-webhook.php',
    $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-blocks.php',
    $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/usdhook.php',
    $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/usdhook/client.php',
    $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/usdhook/state.php',
    $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/usdhook/checkout.php',
    $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/callback/usdhook.php',
];

foreach ($phpFiles as $file) {
    $out = [];
    $rc = 0;
    exec(escapeshellarg(PHP_BINARY) . ' -l ' . escapeshellarg($file) . ' 2>&1', $out, $rc);
    assert_same(0, $rc, 'php -l ' . basename($file));
}

// ---------------------------------------------------------------------------
// 2. Minimal WordPress / WooCommerce stubs to test real WC API & Webhook classes
// ---------------------------------------------------------------------------
define('ABSPATH', $repoRoot . '/');

class WP_Error {
    private string $code;
    private string $message;
    private array $data;
    public function __construct(string $code, string $message = '', array $data = []) {
        $this->code = $code;
        $this->message = $message;
        $this->data = $data;
    }
    public function get_error_code(): string { return $this->code; }
    public function get_error_message(): string { return $this->message; }
    public function get_error_data(): array { return $this->data; }
}

function is_wp_error($thing): bool { return $thing instanceof WP_Error; }
function __($text, $domain = 'default') { return (string) $text; }
function sanitize_text_field($str): string { return trim(strip_tags((string) $str)); }
function wp_unslash($val) { return $val; }
function esc_html($str): string { return htmlspecialchars((string) $str, ENT_QUOTES, 'UTF-8'); }

class FakeWCOrder {
    public int $id;
    public string $currency;
    public float $total;
    public string $status = 'pending';
    public bool $paid = false;
    public string $transaction_id = '';
    public array $meta = [];
    public array $notes = [];

    public function __construct(int $id, string $currency, float $total) {
        $this->id = $id;
        $this->currency = $currency;
        $this->total = $total;
    }
    public function get_id(): int { return $this->id; }
    public function get_currency(): string { return $this->currency; }
    public function get_total(): float { return $this->total; }
    public function is_paid(): bool { return $this->paid; }
    public function has_status($status): bool {
        if (is_array($status)) return in_array($this->status, $status, true);
        return $this->status === $status;
    }
    public function get_meta(string $key, bool $single = true) {
        return $this->meta[$key] ?? '';
    }
    public function update_meta_data(string $key, $value): void {
        $this->meta[$key] = $value;
    }
    public function payment_complete(string $tx = ''): void {
        $this->paid = true;
        $this->status = 'processing';
        $this->transaction_id = $tx;
    }
    public function update_status(string $status, string $note = ''): void {
        $this->status = $status;
        if ($note !== '') $this->notes[] = $note;
    }
    public function add_order_note(string $note): void {
        $this->notes[] = $note;
    }
    public function save(): void {}
}

$GLOBALS['fake_wc_orders'] = [];
function wc_get_order($id) {
    return $GLOBALS['fake_wc_orders'][(int) $id] ?? false;
}

class FakeWCGateway {
    public string $webhookSecret;
    public bool $cancelOnExpire;
    public array $logs = [];
    public function __construct(string $secret, bool $cancelOnExpire = false) {
        $this->webhookSecret = $secret;
        $this->cancelOnExpire = $cancelOnExpire;
    }
    public function get_webhook_secret(): string { return $this->webhookSecret; }
    public function should_cancel_on_expire(): bool { return $this->cancelOnExpire; }
    public function log(string $msg): void { $this->logs[] = $msg; }
}

require_once $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-api.php';
require_once $repoRoot . '/plugins/usdhook-woocommerce/includes/class-usdhook-webhook.php';

// ---------------------------------------------------------------------------
// 3. WooCommerce API tests
// ---------------------------------------------------------------------------
$sampleBase = 'http://localhost:8080';
assert_same($sampleBase, USDHook_WC_API::normalize_base_url($sampleBase . '/'), 'WC strip trailing slash');
assert_same($sampleBase, USDHook_WC_API::normalize_base_url($sampleBase . '/v1'), 'WC strip /v1');
assert_same($sampleBase, USDHook_WC_API::normalize_base_url($sampleBase . '/api/v1/'), 'WC strip /api/v1/');

$api = new USDHook_WC_API($sampleBase, 'uh_live_test', 'sec_123');
$sig = $api->sign_request('1700000000', 'POST', '/v1/orders', '{"a":1}');
$expectedSig = hash_hmac('sha256', '1700000000.POST./v1/orders.{"a":1}', 'sec_123');
assert_same($expectedSig, $sig, 'WC HMAC canonical request signature matches Go backend');

$nowTs = (string) time();
$raw = '{"event":"order.paid"}';
$whSig = hash_hmac('sha256', $nowTs . '.' . $raw, 'whsec_test');
assert_true(true === USDHook_WC_API::verify_webhook_signature('whsec_test', $nowTs, $raw, $whSig), 'WC valid webhook signature accepted');
assert_true(is_wp_error(USDHook_WC_API::verify_webhook_signature('whsec_test', (string) (time() - 305), $raw, $whSig)), 'WC expired webhook timestamp rejected');
assert_true(is_wp_error(USDHook_WC_API::verify_webhook_signature('whsec_test', $nowTs, $raw, 'deadbeef')), 'WC bad webhook signature rejected');

// ---------------------------------------------------------------------------
// 4. WooCommerce Webhook behavior tests
// ---------------------------------------------------------------------------
$gw = new FakeWCGateway('whsec_test', true);

// Order #101 with 2 attempts: ord_old (attempt 1) -> ord_new (attempt 2 active)
$ord101 = new FakeWCOrder(101, 'EUR', 49.90);
$ord101->update_meta_data('_usdhook_order_id', 'ord_new');
$ord101->update_meta_data('_usdhook_order_ids', ['ord_old', 'ord_new']);
$GLOBALS['fake_wc_orders'][101] = $ord101;

$signWh = function (array $payload) use ($nowTs): array {
    $raw = json_encode($payload, JSON_UNESCAPED_SLASHES);
    return [$raw, hash_hmac('sha256', $nowTs . '.' . $raw, 'whsec_test')];
};

// 4a. Unknown order_id must be rejected with 409
[$raw409, $sig409] = $signWh([
    'event' => 'order.paid',
    'data' => ['order_id' => 'ord_forged', 'merchant_order_id' => '101', 'fiat_currency' => 'EUR', 'fiat_amount' => '49.90'],
]);
$res409 = USDHook_WC_Webhook::process($gw, $raw409, 'wh_409', $nowTs, $sig409);
assert_same(409, $res409['status'], 'WC rejects forged/unrecognized usdhook order_id with 409');
assert_same(false, $ord101->is_paid(), 'WC order stays unpaid after 409');

// 4b. Expiration of superseded ord_old must NOT cancel order #101 even when cancel_on_expire=true
[$rawExpOld, $sigExpOld] = $signWh([
    'event' => 'order.expired',
    'data' => ['order_id' => 'ord_old', 'merchant_order_id' => '101'],
]);
$resExpOld = USDHook_WC_Webhook::process($gw, $rawExpOld, 'wh_exp_old', $nowTs, $sigExpOld);
assert_same(200, $resExpOld['status'], 'WC acks superseded attempt expiration');
assert_same('pending', $ord101->status, 'WC superseded expiration does not cancel active order');

// 4c. Late payment on historical ord_old is accepted (not 409) and places order on-hold
[$rawLate, $sigLate] = $signWh([
    'event' => 'order.late_paid',
    'data' => [
        'order_id' => 'ord_old', 'merchant_order_id' => '101',
        'paid_amount' => '54.1234', 'expected_amount' => '54.1234',
        'asset' => 'USDC', 'chain' => 'base', 'tx_hash' => '0xlate',
    ],
]);
$resLate = USDHook_WC_Webhook::process($gw, $rawLate, 'wh_late', $nowTs, $sigLate);
assert_same(200, $resLate['status'], 'WC accepts late_paid on historical attempt');
assert_same('on-hold', $ord101->status, 'WC puts order on-hold for late_paid');

// 4d. Fiat amount mismatch puts order on-hold instead of marking paid
$ord102 = new FakeWCOrder(102, 'USD', 100.00);
$ord102->update_meta_data('_usdhook_order_id', 'ord_102');
$ord102->update_meta_data('_usdhook_order_ids', ['ord_102']);
$GLOBALS['fake_wc_orders'][102] = $ord102;
[$rawMismatch, $sigMismatch] = $signWh([
    'event' => 'order.paid',
    'data' => [
        'order_id' => 'ord_102', 'merchant_order_id' => '102',
        'fiat_currency' => 'USD', 'fiat_amount' => '50.00',
        'paid_amount' => '50.0012', 'asset' => 'USDT', 'chain' => 'tron', 'tx_hash' => 'tx_bad',
    ],
]);
$resMismatch = USDHook_WC_Webhook::process($gw, $rawMismatch, 'wh_mis', $nowTs, $sigMismatch);
assert_same(200, $resMismatch['status'], 'WC acks fiat-mismatch webhook without crashing');
assert_same(false, $ord102->is_paid(), 'WC does not mark paid on fiat amount mismatch');
assert_same('on-hold', $ord102->status, 'WC places order on-hold on fiat amount mismatch');

// 4e. Valid order.paid marks paid and X-Webhook-Id deduplicates retries
$ord103 = new FakeWCOrder(103, 'USD', 29.99);
$ord103->update_meta_data('_usdhook_order_id', 'ord_103');
$ord103->update_meta_data('_usdhook_order_ids', ['ord_103']);
$GLOBALS['fake_wc_orders'][103] = $ord103;
[$rawPaid, $sigPaid] = $signWh([
    'event' => 'order.paid',
    'data' => [
        'order_id' => 'ord_103', 'merchant_order_id' => '103',
        'fiat_currency' => 'USD', 'fiat_amount' => '29.99',
        'paid_amount' => '29.9942', 'asset' => 'USDC', 'chain' => 'base', 'tx_hash' => '0xabc123',
    ],
]);
$resPaid1 = USDHook_WC_Webhook::process($gw, $rawPaid, 'wh_paid_103', $nowTs, $sigPaid);
assert_same(200, $resPaid1['status'], 'WC processes valid order.paid');
assert_same(true, $ord103->is_paid(), 'WC marks order paid');
assert_same('0xabc123', $ord103->transaction_id, 'WC records tx_hash on payment_complete');
$noteCountBefore = count($ord103->notes);

$resPaid2 = USDHook_WC_Webhook::process($gw, $rawPaid, 'wh_paid_103', $nowTs, $sigPaid);
assert_same('ok (duplicate)', $resPaid2['message'], 'WC deduplicates repeated X-Webhook-Id');
assert_same($noteCountBefore, count($ord103->notes), 'WC duplicate webhook adds no extra notes');

// ---------------------------------------------------------------------------
// 5. WHMCS client & gateway link tests
// ---------------------------------------------------------------------------
define('WHMCS', true);
require_once $repoRoot . '/plugins/usdhook-whmcs/modules/gateways/usdhook.php';

assert_same($sampleBase, usdhook_whmcs_normalize_base_url($sampleBase . '/api/v1/'), 'WHMCS normalize_base_url strips /api/v1/');
assert_same($expectedSig, usdhook_whmcs_sign_request('sec_123', '1700000000', 'POST', '/v1/orders', '{"a":1}'), 'WHMCS HMAC signing matches Go backend');

$whmcsWhOk = usdhook_whmcs_verify_webhook('whsec_test', $nowTs, $raw, $whSig);
assert_same(true, $whmcsWhOk['ok'], 'WHMCS accepts valid webhook signature');
$whmcsWhBad = usdhook_whmcs_verify_webhook('whsec_test', $nowTs, $raw, '0000');
assert_same(false, $whmcsWhBad['ok'], 'WHMCS rejects bad webhook signature');

$tokTs = time();
$tok = usdhook_whmcs_checkout_token('api_secret_xyz', 7788, $tokTs);
assert_true(usdhook_whmcs_verify_checkout_token('api_secret_xyz', 7788, (string) $tokTs, $tok), 'WHMCS valid checkout token accepted');
assert_true(!usdhook_whmcs_verify_checkout_token('api_secret_xyz', 7789, (string) $tokTs, $tok), 'WHMCS checkout token bound to invoice_id');
assert_true(!usdhook_whmcs_verify_checkout_token('api_secret_xyz', 7788, (string) ($tokTs - 8000), $tok), 'WHMCS expired checkout token rejected');

$formHtml = usdhook_link([
    'gatewayUrl'  => $sampleBase,
    'apiKey'      => 'uh_live_host',
    'apiSecret'   => 'api_secret_xyz',
    'invoiceid'   => 7788,
    'systemurl'   => 'http://localhost:9000/',
    'buttonLabel' => 'Pay Crypto Now',
]);
assert_true(strpos($formHtml, 'action="http://localhost:9000/modules/gateways/usdhook/checkout.php"') !== false, 'WHMCS usdhook_link renders POST form to checkout.php');
assert_true(strpos($formHtml, 'name="invoice_id" value="7788"') !== false, 'WHMCS usdhook_link embeds invoice_id');
assert_true(strpos($formHtml, 'Pay Crypto Now') !== false, 'WHMCS usdhook_link renders custom button label');

echo "\nSummary: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
