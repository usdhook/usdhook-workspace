<?php
/**
 * WooCommerce Payment Gateway implementation for USDHook.
 *
 * @package USDHook_WooCommerce
 */

if (!defined('ABSPATH')) {
    exit;
}

class USDHook_WC_Gateway extends WC_Payment_Gateway {
    /** @var string */
    private $gateway_url = '';

    /** @var string */
    private $api_key = '';

    /** @var string */
    private $api_secret = '';

    /** @var string */
    private $webhook_secret = '';

    /** @var string */
    private $default_chain = '';

    /** @var string */
    private $default_asset = '';

    /** @var bool */
    private $cancel_on_expire = false;

    /** @var bool */
    private $debug = false;

    public function __construct() {
        $this->id                 = 'usdhook';
        $this->icon               = USDHOOK_WC_PLUGIN_URL . 'assets/images/usdhook-badge.svg';
        $this->method_title       = __('USDHook (USDT / USDC)', 'usdhook-woocommerce');
        $this->method_description = __('Accept 100% non-custodial multi-chain USDT & USDC payments directly to your own watch-only wallets with 0% gateway transaction fees.', 'usdhook-woocommerce');
        $this->has_fields         = false;
        $this->supports           = array('products');

        $this->init_form_fields();
        $this->init_settings();

        $this->enabled          = $this->get_option('enabled', 'no');
        $this->title            = $this->get_option('title', __('USDT / USDC (Crypto)', 'usdhook-woocommerce'));
        $this->description      = $this->get_option('description', __('Pay directly from your crypto wallet with USDT or USDC on Tron, Solana, Base, BSC, Ethereum, Polygon, or Arbitrum.', 'usdhook-woocommerce'));
        $this->gateway_url      = USDHook_WC_API::normalize_base_url($this->get_option('gateway_url', ''));
        $this->api_key          = trim((string) $this->get_option('api_key', ''));
        $this->api_secret       = trim((string) $this->get_option('api_secret', ''));
        $this->webhook_secret   = trim((string) $this->get_option('webhook_secret', ''));
        $this->default_chain    = strtolower(trim((string) $this->get_option('default_chain', '')));
        $this->default_asset    = strtoupper(trim((string) $this->get_option('default_asset', '')));
        $this->cancel_on_expire = ($this->get_option('cancel_on_expire', 'no') === 'yes');
        $this->debug            = ($this->get_option('debug', 'no') === 'yes');

        add_action('woocommerce_update_options_payment_gateways_' . $this->id, array($this, 'process_admin_options'));
        add_action('woocommerce_api_wc_gateway_usdhook', array($this, 'handle_webhook'));
        add_action('admin_enqueue_scripts', array($this, 'enqueue_admin_scripts'));
    }

    /**
     * Define WooCommerce gateway settings form fields.
     */
    public function init_form_fields() {
        $webhook_url = $this->get_webhook_url();

        $this->form_fields = array(
            'enabled' => array(
                'title'   => __('Enable / Disable', 'usdhook-woocommerce'),
                'type'    => 'checkbox',
                'label'   => __('Enable USDHook non-custodial USDT / USDC payments', 'usdhook-woocommerce'),
                'default' => 'no',
            ),
            'title' => array(
                'title'       => __('Title', 'usdhook-woocommerce'),
                'type'        => 'text',
                'description' => __('Payment method title displayed to customers at checkout.', 'usdhook-woocommerce'),
                'default'     => __('USDT / USDC (Crypto)', 'usdhook-woocommerce'),
                'desc_tip'    => true,
            ),
            'description' => array(
                'title'       => __('Description', 'usdhook-woocommerce'),
                'type'        => 'textarea',
                'description' => __('Short instructions shown under the payment title at checkout.', 'usdhook-woocommerce'),
                'default'     => __('Pay directly from your crypto wallet with USDT or USDC on Tron, Solana, Base, BSC, Ethereum, Polygon, or Arbitrum.', 'usdhook-woocommerce'),
                'desc_tip'    => true,
            ),
            'gateway_url' => array(
                'title'       => __('USDHook Gateway Base URL', 'usdhook-woocommerce'),
                'type'        => 'url',
                'placeholder' => 'https://pay.yourdomain.com',
                'description' => sprintf(
                    /* translators: %s: webhook callback URL */
                    __('Base URL of your self-hosted USDHook instance or managed USDHook gateway endpoint (without trailing <code>/v1</code>).<br>Webhook callback URL (auto-sent per order): <code>%s</code>', 'usdhook-woocommerce'),
                    esc_html($webhook_url)
                ),
            ),
            'api_key' => array(
                'title'       => __('Project API Key', 'usdhook-woocommerce'),
                'type'        => 'text',
                'placeholder' => 'uh_live_...',
                'description' => __('Found in your USDHook console under Projects.', 'usdhook-woocommerce'),
                'desc_tip'    => true,
            ),
            'api_secret' => array(
                'title'       => __('Project API Secret', 'usdhook-woocommerce'),
                'type'        => 'password',
                'description' => __('Used to sign server-to-server order requests with HMAC-SHA256.', 'usdhook-woocommerce'),
                'desc_tip'    => true,
            ),
            'webhook_secret' => array(
                'title'       => __('Project Webhook Secret', 'usdhook-woocommerce'),
                'type'        => 'password',
                'description' => __('Used to verify incoming USDHook payment confirmation webhooks.', 'usdhook-woocommerce'),
                'desc_tip'    => true,
            ),
            'connection_test' => array(
                'title' => __('Connection & Channels Check', 'usdhook-woocommerce'),
                'type'  => 'usdhook_test_button',
            ),
            'default_chain' => array(
                'title'       => __('Default Chain (Optional)', 'usdhook-woocommerce'),
                'type'        => 'select',
                'default'     => '',
                'description' => __('Leave blank to let customers pick any enabled chain and token on the USDHook hosted checkout page.', 'usdhook-woocommerce'),
                'options'     => array(
                    ''         => __('Let customer choose on checkout (Recommended)', 'usdhook-woocommerce'),
                    'tron'     => 'Tron (TRC-20)',
                    'solana'   => 'Solana (SPL)',
                    'base'     => 'Base (ERC-20)',
                    'bsc'      => 'BNB Smart Chain (BEP-20)',
                    'ethereum' => 'Ethereum (ERC-20)',
                    'polygon'  => 'Polygon PoS (ERC-20)',
                    'arbitrum' => 'Arbitrum One (ERC-20)',
                ),
            ),
            'default_asset' => array(
                'title'       => __('Default Asset (Optional)', 'usdhook-woocommerce'),
                'type'        => 'select',
                'default'     => '',
                'description' => __('Required only when a Default Chain is locked above.', 'usdhook-woocommerce'),
                'options'     => array(
                    ''      => __('Let customer choose on checkout', 'usdhook-woocommerce'),
                    'USDT'  => 'USDT',
                    'USDC'  => 'USDC',
                    'USDT0' => 'USDT0 (Polygon / Arbitrum)',
                ),
            ),
            'cancel_on_expire' => array(
                'title'       => __('Auto-Cancel Expired Orders', 'usdhook-woocommerce'),
                'type'        => 'checkbox',
                'label'       => __('Automatically cancel pending WooCommerce orders when a USDHook checkout expires', 'usdhook-woocommerce'),
                'description' => __('Disabled by default so customers can safely retry payment from their order page if a checkout timer expires.', 'usdhook-woocommerce'),
                'default'     => 'no',
            ),
            'debug' => array(
                'title'       => __('Debug Logging', 'usdhook-woocommerce'),
                'type'        => 'checkbox',
                'label'       => __('Write USDHook API and webhook events to WooCommerce logs', 'usdhook-woocommerce'),
                'description' => __('View logs under WooCommerce → Status → Logs (source: usdhook).', 'usdhook-woocommerce'),
                'default'     => 'no',
            ),
        );
    }

    /**
     * Render custom "Test Connection" button field in WooCommerce settings.
     *
     * @param string $key
     * @param array  $data
     * @return string
     */
    public function generate_usdhook_test_button_html($key, $data) {
        $field_key = $this->get_field_key($key);
        $title     = isset($data['title']) ? $data['title'] : '';

        ob_start();
        ?>
        <tr valign="top">
            <th scope="row" class="titledesc">
                <label for="<?php echo esc_attr($field_key); ?>"><?php echo esc_html($title); ?></label>
            </th>
            <td class="forminp">
                <button type="button" class="button button-secondary" id="usdhook-test-connection-btn">
                    <?php esc_html_e('Test Connection & Fetch Enabled Chains', 'usdhook-woocommerce'); ?>
                </button>
                <span id="usdhook-test-connection-status" style="margin-left:10px;font-weight:500;"></span>
                <p class="description">
                    <?php esc_html_e('Verifies your Gateway Base URL, API Key, and HMAC API Secret via GET /v1/project and lists all currently enabled payment channels.', 'usdhook-woocommerce'); ?>
                </p>
            </td>
        </tr>
        <?php
        return (string) ob_get_clean();
    }

    /**
     * Enqueue admin script only on the USDHook WooCommerce settings screen.
     *
     * @param string $hook
     */
    public function enqueue_admin_scripts($hook) {
        if ($hook !== 'woocommerce_page_wc-settings') {
            return;
        }
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        $section = isset($_GET['section']) ? sanitize_text_field(wp_unslash($_GET['section'])) : '';
        if ($section !== $this->id) {
            return;
        }

        wp_enqueue_script(
            'usdhook-wc-admin',
            USDHOOK_WC_PLUGIN_URL . 'assets/js/admin-settings.js',
            array(),
            USDHOOK_WC_VERSION,
            true
        );

        wp_localize_script('usdhook-wc-admin', 'usdhookAdminCfg', array(
            'ajaxUrl' => admin_url('admin-ajax.php'),
            'nonce'   => wp_create_nonce('usdhook_test_conn'),
            'i18n'    => array(
                'testing'    => __('Testing connection...', 'usdhook-woocommerce'),
                'noChannels' => __('Connected, but no active receiving wallets were returned. Add at least one enabled watch-only wallet in your USDHook console.', 'usdhook-woocommerce'),
                'error'      => __('Connection failed: ', 'usdhook-woocommerce'),
            ),
        ));
    }

    /**
     * AJAX handler for the admin "Test Connection" button.
     */
    public static function ajax_test_connection() {
        check_ajax_referer('usdhook_test_conn', 'nonce');
        if (!current_user_can('manage_woocommerce')) {
            wp_send_json_error(array('message' => __('Permission denied.', 'usdhook-woocommerce')), 403);
        }

        $saved       = get_option('woocommerce_usdhook_settings', array());
        $gateway_url = isset($_POST['gateway_url']) ? esc_url_raw(wp_unslash($_POST['gateway_url'])) : '';
        $api_key     = isset($_POST['api_key']) ? sanitize_text_field(wp_unslash($_POST['api_key'])) : '';
        $api_secret  = isset($_POST['api_secret']) ? sanitize_text_field(wp_unslash($_POST['api_secret'])) : '';

        if ($gateway_url === '' && isset($saved['gateway_url'])) {
            $gateway_url = (string) $saved['gateway_url'];
        }
        if ($api_key === '' && isset($saved['api_key'])) {
            $api_key = (string) $saved['api_key'];
        }
        if ($api_secret === '' && isset($saved['api_secret'])) {
            $api_secret = (string) $saved['api_secret'];
        }

        $client = new USDHook_WC_API($gateway_url, $api_key, $api_secret);
        $res    = $client->get_project();
        if (is_wp_error($res)) {
            wp_send_json_error(array('message' => $res->get_error_message()), 400);
        }

        $channels = array();
        if (!empty($res['available_channels']) && is_array($res['available_channels'])) {
            foreach ($res['available_channels'] as $ch) {
                if (is_array($ch) && !empty($ch['label'])) {
                    $channels[] = sanitize_text_field((string) $ch['label']);
                }
            }
        }

        wp_send_json_success(array(
            'project_name'      => isset($res['project_name']) ? sanitize_text_field((string) $res['project_name']) : '',
            'checkout_base_url' => isset($res['checkout_base_url']) ? esc_url_raw((string) $res['checkout_base_url']) : '',
            'channels'          => $channels,
        ));
    }

    /**
     * Check whether the gateway is configured and ready for checkout.
     *
     * @return bool
     */
    public function is_available() {
        if (!parent::is_available()) {
            return false;
        }
        return ($this->gateway_url !== '' && $this->api_key !== '' && $this->api_secret !== '');
    }

    /**
     * Build API client instance.
     *
     * @return USDHook_WC_API
     */
    public function get_api_client() {
        return new USDHook_WC_API($this->gateway_url, $this->api_key, $this->api_secret);
    }

    /**
     * @return string
     */
    public function get_webhook_secret() {
        return $this->webhook_secret;
    }

    /**
     * @return bool
     */
    public function should_cancel_on_expire() {
        return $this->cancel_on_expire;
    }

    /**
     * @return string
     */
    public function get_webhook_url() {
        if (function_exists('WC') && WC()) {
            return WC()->api_request_url('wc_gateway_usdhook');
        }
        return home_url('/?wc-api=wc_gateway_usdhook');
    }

    /**
     * Process payment: reuse active checkout if still valid, or create a new attempt if expired/modified.
     *
     * @param int $order_id
     * @return array
     */
    public function process_payment($order_id) {
        $order = wc_get_order($order_id);
        if (!$order) {
            wc_add_notice(__('Order not found.', 'usdhook-woocommerce'), 'error');
            return array('result' => 'fail');
        }

        if ($this->gateway_url === '' || $this->api_key === '' || $this->api_secret === '') {
            wc_add_notice(__('USDHook payment gateway is not configured yet.', 'usdhook-woocommerce'), 'error');
            return array('result' => 'fail');
        }

        $client        = $this->get_api_client();
        $fiat_currency = strtoupper((string) $order->get_currency());
        $fiat_amount   = number_format((float) $order->get_total(), 2, '.', '');

        // Attempt to reuse an existing unexpired USDHook order when currency & total have not changed.
        $existing_uh_id    = (string) $order->get_meta('_usdhook_order_id', true);
        $existing_checkout = (string) $order->get_meta('_usdhook_checkout_url', true);
        $existing_total    = (string) $order->get_meta('_usdhook_fiat_total', true);
        $existing_currency = (string) $order->get_meta('_usdhook_fiat_currency', true);

        if (
            $existing_uh_id !== '' &&
            $existing_checkout !== '' &&
            $existing_total === $fiat_amount &&
            $existing_currency === $fiat_currency
        ) {
            $remote = $client->get_order($existing_uh_id);
            if (!is_wp_error($remote) && !empty($remote['status'])) {
                $status = (string) $remote['status'];
                if ($status === 'paid' || $status === 'overpaid') {
                    return array(
                        'result'   => 'success',
                        'redirect' => $this->get_return_url($order),
                    );
                }
                if ($status === 'detected' || $status === 'confirming') {
                    $url = !empty($remote['checkout_url']) ? (string) $remote['checkout_url'] : $existing_checkout;
                    return array(
                        'result'   => 'success',
                        'redirect' => $url,
                    );
                }
                if ($status === 'created' || $status === 'pending') {
                    $exp_ts = !empty($remote['expires_at']) ? strtotime((string) $remote['expires_at']) : 0;
                    if ($exp_ts > time() + 120) {
                        $url = !empty($remote['checkout_url']) ? (string) $remote['checkout_url'] : $existing_checkout;
                        $this->log(sprintf('Reusing active USDHook order %s for WC #%d.', $existing_uh_id, $order->get_id()));
                        return array(
                            'result'   => 'success',
                            'redirect' => $url,
                        );
                    }
                }
            }
        }

        // Increment attempt counter so expired or modified orders cleanly create a fresh checkout.
        $attempt = (int) $order->get_meta('_usdhook_attempt', true) + 1;
        $idempotency_key = sprintf('wc-%d-%s-a%d', $order->get_id(), $order->get_order_key(), $attempt);

        $payload = array(
            'merchant_order_id' => (string) $order->get_id(),
            'fiat_currency'     => $fiat_currency,
            'fiat_amount'       => $fiat_amount,
            'redirect_url'      => $this->get_return_url($order),
            'notify_url'        => $this->get_webhook_url(),
            'metadata'          => array(
                'source'       => 'woocommerce',
                'wc_order_id'  => $order->get_id(),
                'wc_order_key' => $order->get_order_key(),
                'attempt'      => $attempt,
            ),
        );
        if ($this->default_chain !== '' && $this->default_asset !== '') {
            $payload['chain'] = $this->default_chain;
            $payload['asset'] = $this->default_asset;
        }

        $res = $client->create_order($payload, $idempotency_key);
        if (is_wp_error($res) || empty($res['checkout_url']) || empty($res['order_id'])) {
            $err_msg = is_wp_error($res) ? $res->get_error_message() : __('Missing checkout URL from USDHook.', 'usdhook-woocommerce');
            $this->log(sprintf('CreateOrder failed for WC #%d (attempt %d): %s', $order->get_id(), $attempt, $err_msg));
            wc_add_notice(esc_html__('Unable to start crypto checkout: ', 'usdhook-woocommerce') . esc_html($err_msg), 'error');
            return array('result' => 'fail');
        }

        $new_uh_id    = sanitize_text_field((string) $res['order_id']);
        $checkout_url = esc_url_raw((string) $res['checkout_url']);

        $known_ids = $order->get_meta('_usdhook_order_ids', true);
        if (!is_array($known_ids)) {
            $known_ids = array();
        }
        if (!in_array($new_uh_id, $known_ids, true)) {
            $known_ids[] = $new_uh_id;
        }

        $order->update_meta_data('_usdhook_attempt', $attempt);
        $order->update_meta_data('_usdhook_order_id', $new_uh_id);
        $order->update_meta_data('_usdhook_order_ids', $known_ids);
        $order->update_meta_data('_usdhook_checkout_url', $checkout_url);
        $order->update_meta_data('_usdhook_fiat_total', $fiat_amount);
        $order->update_meta_data('_usdhook_fiat_currency', $fiat_currency);

        if (!$order->has_status('pending')) {
            $order->update_status('pending', sprintf(
                /* translators: 1: usdhook order id, 2: attempt number */
                __('Awaiting USDHook stablecoin payment (%1$s, attempt #%2$d).', 'usdhook-woocommerce'),
                $new_uh_id,
                $attempt
            ));
        } else {
            $order->add_order_note(sprintf(
                /* translators: 1: usdhook order id, 2: attempt number */
                __('Created USDHook payment checkout %1$s (attempt #%2$d).', 'usdhook-woocommerce'),
                $new_uh_id,
                $attempt
            ));
        }
        $order->save();

        if (function_exists('WC') && WC()->cart) {
            WC()->cart->empty_cart();
        }

        $this->log(sprintf('Created USDHook order %s (attempt #%d) for WC #%d.', $new_uh_id, $attempt, $order->get_id()));

        return array(
            'result'   => 'success',
            'redirect' => $checkout_url,
        );
    }

    /**
     * Dispatch incoming webhook to USDHook_WC_Webhook.
     */
    public function handle_webhook() {
        USDHook_WC_Webhook::handle($this);
    }

    /**
     * Write structured debug log entry when debug mode is enabled.
     *
     * @param string $message
     */
    public function log($message) {
        if (!$this->debug || !function_exists('wc_get_logger')) {
            return;
        }
        wc_get_logger()->info((string) $message, array('source' => 'usdhook'));
    }
}
