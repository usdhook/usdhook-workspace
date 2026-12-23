<?php
/**
 * Plugin Name: USDHook for WooCommerce
 * Plugin URI: https://usdhook.com
 * Description: Accept 100% non-custodial multi-chain USDT & USDC payments with 0% gateway transaction fees via USDHook (self-hosted or managed).
 * Version: 1.0.0
 * Requires at least: 6.2
 * Requires PHP: 7.4
 * Author: USDHook
 * Author URI: https://usdhook.com
 * License: GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: usdhook-woocommerce
 * Domain Path: /languages
 * WC requires at least: 8.0
 * WC tested up to: 10.0
 */

if (!defined('ABSPATH')) {
    exit;
}

define('USDHOOK_WC_VERSION', '1.0.0');
define('USDHOOK_WC_PLUGIN_FILE', __FILE__);
define('USDHOOK_WC_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('USDHOOK_WC_PLUGIN_URL', plugin_dir_url(__FILE__));

/**
 * Declare WooCommerce HPOS (Custom Order Tables) & Checkout Blocks compatibility.
 */
add_action('before_woocommerce_init', function () {
    if (class_exists(\Automattic\WooCommerce\Utilities\FeaturesUtil::class)) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', USDHOOK_WC_PLUGIN_FILE, true);
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('cart_checkout_blocks', USDHOOK_WC_PLUGIN_FILE, true);
    }
});

/**
 * Bootstrap gateway classes after plugins are loaded.
 */
add_action('plugins_loaded', function () {
    if (!class_exists('WC_Payment_Gateway')) {
        return;
    }

    require_once USDHOOK_WC_PLUGIN_DIR . 'includes/class-usdhook-api.php';
    require_once USDHOOK_WC_PLUGIN_DIR . 'includes/class-usdhook-webhook.php';
    require_once USDHOOK_WC_PLUGIN_DIR . 'includes/class-usdhook-gateway.php';

    add_filter('woocommerce_payment_gateways', function ($gateways) {
        $gateways[] = 'USDHook_WC_Gateway';
        return $gateways;
    });

    add_action('wp_ajax_usdhook_test_connection', array('USDHook_WC_Gateway', 'ajax_test_connection'));
}, 11);

/**
 * Register WooCommerce Checkout Blocks payment method integration.
 */
add_action('woocommerce_blocks_loaded', function () {
    if (!class_exists(\Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType::class)) {
        return;
    }

    require_once USDHOOK_WC_PLUGIN_DIR . 'includes/class-usdhook-blocks.php';

    add_action(
        'woocommerce_blocks_payment_method_type_registration',
        function (\Automattic\WooCommerce\Blocks\Payments\PaymentMethodRegistry $registry) {
            $registry->register(new USDHook_WC_Blocks_Support());
        }
    );
});

/**
 * Add direct "Settings" action link on the WordPress Plugins page.
 */
add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
    $settings_url = admin_url('admin.php?page=wc-settings&tab=checkout&section=usdhook');
    $settings_link = '<a href="' . esc_url($settings_url) . '">' . esc_html__('Settings', 'usdhook-woocommerce') . '</a>';
    array_unshift($links, $settings_link);
    return $links;
});
