<?php
/**
 * Inbound Webhook verifier and idempotent order updater for USDHook WooCommerce.
 *
 * @package USDHook_WooCommerce
 */

if (!defined('ABSPATH')) {
    exit;
}

class USDHook_WC_Webhook {
    /**
     * Handle incoming HTTP webhook from USDHook.
     *
     * @param USDHook_WC_Gateway $gateway
     * @return void
     */
    public static function handle($gateway) {
        // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Reading raw JSON webhook body from php://input.
        $raw_body   = (string) file_get_contents('php://input');
        $webhook_id = isset($_SERVER['HTTP_X_WEBHOOK_ID']) ? sanitize_text_field(wp_unslash($_SERVER['HTTP_X_WEBHOOK_ID'])) : '';
        $timestamp  = isset($_SERVER['HTTP_X_WEBHOOK_TIMESTAMP']) ? sanitize_text_field(wp_unslash($_SERVER['HTTP_X_WEBHOOK_TIMESTAMP'])) : '';
        $signature  = isset($_SERVER['HTTP_X_WEBHOOK_SIGNATURE']) ? sanitize_text_field(wp_unslash($_SERVER['HTTP_X_WEBHOOK_SIGNATURE'])) : '';

        $res = self::process($gateway, $raw_body, $webhook_id, $timestamp, $signature);
        self::respond($res['status'], $res['message']);
    }

    /**
     * Pure testable webhook processor returning HTTP status and body message.
     *
     * @param USDHook_WC_Gateway $gateway
     * @param string             $raw_body
     * @param string             $webhook_id
     * @param string             $timestamp
     * @param string             $signature
     * @return array{status:int, message:string}
     */
    public static function process($gateway, $raw_body, $webhook_id, $timestamp, $signature) {
        $verified = USDHook_WC_API::verify_webhook_signature(
            $gateway->get_webhook_secret(),
            $timestamp,
            $raw_body,
            $signature
        );
        if (is_wp_error($verified)) {
            $gateway->log('Webhook auth failed: ' . $verified->get_error_message());
            return array('status' => 401, 'message' => $verified->get_error_message());
        }

        $payload = json_decode($raw_body, true);
        if (!is_array($payload) || empty($payload['event']) || empty($payload['data']) || !is_array($payload['data'])) {
            $gateway->log('Webhook rejected: malformed JSON payload.');
            return array('status' => 400, 'message' => 'invalid payload');
        }

        $event = sanitize_text_field((string) $payload['event']);
        $data  = $payload['data'];
        $merchant_order_id = isset($data['merchant_order_id']) ? trim((string) $data['merchant_order_id']) : '';

        if ($merchant_order_id === '' || !ctype_digit($merchant_order_id)) {
            $gateway->log('Webhook rejected: invalid merchant_order_id "' . $merchant_order_id . '".');
            return array('status' => 400, 'message' => 'invalid merchant_order_id');
        }

        $order = wc_get_order((int) $merchant_order_id);
        if (!$order) {
            $gateway->log('Webhook 404: WooCommerce order #' . $merchant_order_id . ' not found.');
            return array('status' => 404, 'message' => 'order not found');
        }

        // Verify incoming USDHook order_id matches either current or historical attempts on this WC order.
        $incoming_uh_id = isset($data['order_id']) ? sanitize_text_field((string) $data['order_id']) : '';
        $current_uh_id  = (string) $order->get_meta('_usdhook_order_id', true);
        $known_ids      = $order->get_meta('_usdhook_order_ids', true);
        if (!is_array($known_ids)) {
            $known_ids = array();
        }
        if ($current_uh_id !== '' && !in_array($current_uh_id, $known_ids, true)) {
            $known_ids[] = $current_uh_id;
        }
        if (!empty($known_ids) && $incoming_uh_id !== '') {
            $matched = false;
            foreach ($known_ids as $known_id) {
                if (is_string($known_id) && hash_equals($known_id, $incoming_uh_id)) {
                    $matched = true;
                    break;
                }
            }
            if (!$matched) {
                $gateway->log(sprintf(
                    'Webhook 409: order #%d order_id mismatch (incoming=%s, known=%s).',
                    $order->get_id(),
                    $incoming_uh_id,
                    implode(',', $known_ids)
                ));
                return array('status' => 409, 'message' => 'order id mismatch');
            }
        }

        // Deduplicate by X-Webhook-Id so redeliveries never duplicate order notes or state changes.
        $processed_ids = $order->get_meta('_usdhook_processed_webhooks', true);
        if (!is_array($processed_ids)) {
            $processed_ids = array();
        }
        if ($webhook_id !== '' && in_array($webhook_id, $processed_ids, true)) {
            $gateway->log(sprintf('Webhook %s already processed for order #%d; ack 200.', $webhook_id, $order->get_id()));
            return array('status' => 200, 'message' => 'ok (duplicate)');
        }

        $tx_hash       = isset($data['tx_hash']) ? sanitize_text_field((string) $data['tx_hash']) : '';
        $paid_amount   = isset($data['paid_amount']) ? sanitize_text_field((string) $data['paid_amount']) : '';
        $expected_amt  = isset($data['expected_amount']) ? sanitize_text_field((string) $data['expected_amount']) : '';
        $asset         = isset($data['asset']) ? sanitize_text_field((string) $data['asset']) : '';
        $chain         = isset($data['chain']) ? sanitize_text_field((string) $data['chain']) : '';
        $fiat_currency = isset($data['fiat_currency']) ? strtoupper(sanitize_text_field((string) $data['fiat_currency'])) : '';
        $fiat_amount   = isset($data['fiat_amount']) ? sanitize_text_field((string) $data['fiat_amount']) : '';

        $gateway->log(sprintf(
            'Webhook received: event=%s wc_order=#%d usdhook_order=%s amount=%s %s on %s tx=%s',
            $event,
            $order->get_id(),
            $incoming_uh_id,
            $paid_amount,
            $asset,
            $chain,
            $tx_hash
        ));

        if ($event === 'order.paid' || $event === 'order.overpaid') {
            self::handle_settled($gateway, $order, $event, $incoming_uh_id, $tx_hash, $paid_amount, $asset, $chain, $fiat_currency, $fiat_amount);
        } elseif ($event === 'order.underpaid' || $event === 'order.late_paid' || $event === 'order.reorged') {
            self::handle_alert($order, $event, $incoming_uh_id, $tx_hash, $paid_amount, $expected_amt, $asset, $chain);
        } elseif ($event === 'order.expired' || $event === 'order.cancelled') {
            self::handle_expired_or_cancelled($gateway, $order, $event, $incoming_uh_id, $current_uh_id);
        }

        if ($webhook_id !== '') {
            $processed_ids[] = $webhook_id;
            if (count($processed_ids) > 30) {
                $processed_ids = array_slice($processed_ids, -30);
            }
            $order->update_meta_data('_usdhook_processed_webhooks', $processed_ids);
            $order->save();
        }

        return array('status' => 200, 'message' => 'ok');
    }

    /**
     * Process order.paid and order.overpaid events with fiat cross-check.
     */
    private static function handle_settled($gateway, $order, $event, $uh_order_id, $tx_hash, $paid_amount, $asset, $chain, $fiat_currency, $fiat_amount) {
        if ($order->is_paid()) {
            return;
        }

        // Cross-check fiat currency and amount when provided by USDHook backend.
        $order_currency = strtoupper((string) $order->get_currency());
        $order_total    = (float) $order->get_total();

        if ($fiat_currency !== '' && $fiat_currency !== $order_currency) {
            $order->update_status(
                'on-hold',
                sprintf(
                    /* translators: 1: webhook currency, 2: order currency, 3: usdhook order id */
                    __('USDHook currency mismatch: webhook reported %1$s but WooCommerce order expects %2$s (USDHook order %3$s). Manual review required.', 'usdhook-woocommerce'),
                    $fiat_currency,
                    $order_currency,
                    $uh_order_id
                )
            );
            $order->save();
            return;
        }

        if ($fiat_amount !== '' && is_numeric($fiat_amount)) {
            $webhook_fiat = (float) $fiat_amount;
            if (abs($webhook_fiat - $order_total) > 0.015) {
                $order->update_status(
                    'on-hold',
                    sprintf(
                        /* translators: 1: webhook amount, 2: order total, 3: currency, 4: usdhook order id */
                        __('USDHook amount mismatch: webhook settled %1$s %3$s but WooCommerce order total is %2$s %3$s (USDHook order %4$s). Manual review required.', 'usdhook-woocommerce'),
                        $fiat_amount,
                        number_format($order_total, 2, '.', ''),
                        $order_currency,
                        $uh_order_id
                    )
                );
                $order->save();
                return;
            }
        }

        $order->update_meta_data('_usdhook_settled_order_id', $uh_order_id);
        $order->update_meta_data('_usdhook_tx_hash', $tx_hash);
        $order->update_meta_data('_usdhook_paid_chain', $chain);
        $order->update_meta_data('_usdhook_paid_asset', $asset);
        $order->update_meta_data('_usdhook_paid_amount', $paid_amount);

        $order->payment_complete($tx_hash !== '' ? $tx_hash : $uh_order_id);
        $order->add_order_note(sprintf(
            /* translators: 1: event, 2: paid amount, 3: asset, 4: chain, 5: tx hash, 6: usdhook order id */
            __('USDHook %1$s confirmed: %2$s %3$s on %4$s (tx: %5$s, order: %6$s).', 'usdhook-woocommerce'),
            $event,
            $paid_amount,
            $asset,
            $chain,
            $tx_hash !== '' ? $tx_hash : 'n/a',
            $uh_order_id
        ));
        $order->save();

        $gateway->log(sprintf('Order #%d marked paid via %s (%s).', $order->get_id(), $event, $uh_order_id));
    }

    /**
     * Process underpaid, late_paid, or reorged events.
     */
    private static function handle_alert($order, $event, $uh_order_id, $tx_hash, $paid_amount, $expected_amt, $asset, $chain) {
        $note = sprintf(
            /* translators: 1: event, 2: paid amount, 3: expected amount, 4: asset, 5: chain, 6: tx hash, 7: usdhook order id */
            __('USDHook alert (%1$s): received %2$s / expected %3$s %4$s on %5$s (tx: %6$s, order: %7$s). Please review in your USDHook console.', 'usdhook-woocommerce'),
            $event,
            $paid_amount !== '' ? $paid_amount : '0',
            $expected_amt !== '' ? $expected_amt : 'n/a',
            $asset,
            $chain,
            $tx_hash !== '' ? $tx_hash : 'n/a',
            $uh_order_id
        );

        if ($order->has_status(array('pending', 'processing', 'on-hold'))) {
            $order->update_status('on-hold', $note);
        } else {
            $order->add_order_note($note);
        }
        $order->save();
    }

    /**
     * Process order.expired and order.cancelled events without clobbering newer payment attempts.
     */
    private static function handle_expired_or_cancelled($gateway, $order, $event, $uh_order_id, $current_uh_id) {
        if ($order->is_paid()) {
            return;
        }

        // Ignore expiration of superseded attempts when the buyer already started a newer attempt.
        if ($current_uh_id !== '' && $uh_order_id !== '' && !hash_equals($current_uh_id, $uh_order_id)) {
            $order->add_order_note(sprintf(
                /* translators: 1: event, 2: superseded order id */
                __('Previous USDHook payment attempt %2$s reported %1$s (ignored because a newer attempt is active).', 'usdhook-woocommerce'),
                $event,
                $uh_order_id
            ));
            $order->save();
            return;
        }

        if ($gateway->should_cancel_on_expire() && $order->has_status('pending')) {
            $order->update_status(
                'cancelled',
                sprintf(
                    /* translators: 1: event, 2: usdhook order id */
                    __('USDHook order %2$s %1$s.', 'usdhook-woocommerce'),
                    $event,
                    $uh_order_id
                )
            );
        } else {
            $order->add_order_note(sprintf(
                /* translators: 1: event, 2: usdhook order id */
                __('USDHook checkout %2$s %1$s. Customer can still retry payment from the order page.', 'usdhook-woocommerce'),
                $event,
                $uh_order_id
            ));
        }
        $order->save();
    }

    /**
     * Emit plain-text HTTP status response and halt execution.
     *
     * @param int    $status
     * @param string $message
     * @return void
     */
    private static function respond($status, $message) {
        status_header((int) $status);
        header('Content-Type: text/plain; charset=utf-8');
        echo esc_html($message);
        exit;
    }
}
