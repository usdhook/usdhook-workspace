<?php
/**
 * WooCommerce Checkout Blocks integration for USDHook.
 *
 * @package USDHook_WooCommerce
 */

if (!defined('ABSPATH')) {
    exit;
}

use Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType;

final class USDHook_WC_Blocks_Support extends AbstractPaymentMethodType {
    /** @var string */
    protected $name = 'usdhook';

    /** @var array */
    protected $settings = array();

    /**
     * Load saved gateway settings.
     */
    public function initialize() {
        $this->settings = get_option('woocommerce_usdhook_settings', array());
    }

    /**
     * Check if the payment method is enabled and minimally configured.
     *
     * @return bool
     */
    public function is_active() {
        $enabled     = isset($this->settings['enabled']) && $this->settings['enabled'] === 'yes';
        $gateway_url = isset($this->settings['gateway_url']) ? trim((string) $this->settings['gateway_url']) : '';
        $api_key     = isset($this->settings['api_key']) ? trim((string) $this->settings['api_key']) : '';
        $api_secret  = isset($this->settings['api_secret']) ? trim((string) $this->settings['api_secret']) : '';

        return ($enabled && $gateway_url !== '' && $api_key !== '' && $api_secret !== '');
    }

    /**
     * Register frontend script for WooCommerce Checkout Blocks (zero build step required).
     *
     * @return array
     */
    public function get_payment_method_script_handles() {
        $handle = 'usdhook-wc-blocks-integration';

        wp_register_script(
            $handle,
            USDHOOK_WC_PLUGIN_URL . 'assets/js/blocks-checkout.js',
            array('wc-blocks-registry', 'wc-settings', 'wp-element', 'wp-html-entities', 'wp-i18n'),
            USDHOOK_WC_VERSION,
            true
        );

        return array($handle);
    }

    /**
     * Expose public display data to the Checkout Blocks JS runtime (never expose secrets).
     *
     * @return array
     */
    public function get_payment_method_data() {
        return array(
            'title'       => $this->get_setting('title', __('USDT / USDC (Crypto)', 'usdhook-woocommerce')),
            'description' => $this->get_setting('description', __('Pay directly from your crypto wallet with USDT or USDC on Tron, Solana, Base, BSC, Ethereum, Polygon, or Arbitrum.', 'usdhook-woocommerce')),
            'icon'        => USDHOOK_WC_PLUGIN_URL . 'assets/images/usdhook-badge.svg',
            'supports'    => array('products'),
        );
    }
}
