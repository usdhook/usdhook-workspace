<?php
/**
 * Lightweight Capsule persistence for USDHook WHMCS invoice attempts & webhook deduplication.
 *
 * @license MIT
 */

use WHMCS\Database\Capsule;

/**
 * Lazily create lightweight tracking tables in the WHMCS database.
 */
function usdhook_whmcs_ensure_tables() {
    $schema = Capsule::schema();

    if (!$schema->hasTable('mod_usdhook_orders')) {
        $schema->create('mod_usdhook_orders', function ($table) {
            $table->increments('id');
            $table->integer('invoice_id')->index();
            $table->integer('attempt')->default(1);
            $table->string('usdhook_order_id', 64)->unique();
            $table->string('fiat_currency', 16);
            $table->string('fiat_amount', 32);
            $table->text('checkout_url');
            $table->string('status', 32)->default('pending');
            $table->dateTime('expires_at')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');
            $table->unique(array('invoice_id', 'attempt'), 'uniq_usdhook_inv_attempt');
        });
    }

    if (!$schema->hasTable('mod_usdhook_webhooks')) {
        $schema->create('mod_usdhook_webhooks', function ($table) {
            $table->string('webhook_id', 64)->primary();
            $table->integer('invoice_id')->index();
            $table->string('event_type', 64);
            $table->dateTime('processed_at');
        });
    }
}

/**
 * Fetch the latest USDHook order attempt for an invoice.
 *
 * @param int $invoiceId
 * @return object|null
 */
function usdhook_whmcs_get_latest_attempt($invoiceId) {
    usdhook_whmcs_ensure_tables();
    return Capsule::table('mod_usdhook_orders')
        ->where('invoice_id', (int) $invoiceId)
        ->orderBy('attempt', 'desc')
        ->first();
}

/**
 * Find a stored attempt by USDHook order ID.
 *
 * @param string $usdhookOrderId
 * @return object|null
 */
function usdhook_whmcs_find_by_order_id($usdhookOrderId) {
    usdhook_whmcs_ensure_tables();
    return Capsule::table('mod_usdhook_orders')
        ->where('usdhook_order_id', (string) $usdhookOrderId)
        ->first();
}

/**
 * Check whether an invoice has any recorded attempts in mod_usdhook_orders.
 *
 * @param int $invoiceId
 * @return bool
 */
function usdhook_whmcs_invoice_has_records($invoiceId) {
    usdhook_whmcs_ensure_tables();
    return Capsule::table('mod_usdhook_orders')
        ->where('invoice_id', (int) $invoiceId)
        ->exists();
}

/**
 * Record a newly created USDHook checkout attempt.
 *
 * @param array $row
 * @return void
 */
function usdhook_whmcs_save_attempt(array $row) {
    usdhook_whmcs_ensure_tables();
    $now = gmdate('Y-m-d H:i:s');
    $expiresAt = null;
    if (!empty($row['expires_at'])) {
        $ts = strtotime((string) $row['expires_at']);
        if ($ts !== false) {
            $expiresAt = gmdate('Y-m-d H:i:s', $ts);
        }
    }

    Capsule::table('mod_usdhook_orders')->insert(array(
        'invoice_id'       => (int) $row['invoice_id'],
        'attempt'          => (int) $row['attempt'],
        'usdhook_order_id' => (string) $row['usdhook_order_id'],
        'fiat_currency'    => strtoupper((string) $row['fiat_currency']),
        'fiat_amount'      => (string) $row['fiat_amount'],
        'checkout_url'     => (string) $row['checkout_url'],
        'status'           => (string) ($row['status'] ?? 'pending'),
        'expires_at'       => $expiresAt,
        'created_at'       => $now,
        'updated_at'       => $now,
    ));
}

/**
 * Update attempt status.
 *
 * @param string $usdhookOrderId
 * @param string $status
 * @return void
 */
function usdhook_whmcs_update_attempt_status($usdhookOrderId, $status) {
    usdhook_whmcs_ensure_tables();
    Capsule::table('mod_usdhook_orders')
        ->where('usdhook_order_id', (string) $usdhookOrderId)
        ->update(array(
            'status'     => (string) $status,
            'updated_at' => gmdate('Y-m-d H:i:s'),
        ));
}

/**
 * Check if a webhook delivery ID was already processed.
 *
 * @param string $webhookId
 * @return bool
 */
function usdhook_whmcs_is_webhook_processed($webhookId) {
    if ($webhookId === '') {
        return false;
    }
    usdhook_whmcs_ensure_tables();
    return Capsule::table('mod_usdhook_webhooks')
        ->where('webhook_id', (string) $webhookId)
        ->exists();
}

/**
 * Mark a webhook delivery ID as processed.
 *
 * @param string $webhookId
 * @param int    $invoiceId
 * @param string $eventType
 * @return void
 */
function usdhook_whmcs_mark_webhook_processed($webhookId, $invoiceId, $eventType) {
    if ($webhookId === '') {
        return;
    }
    usdhook_whmcs_ensure_tables();
    try {
        Capsule::table('mod_usdhook_webhooks')->insert(array(
            'webhook_id'   => (string) $webhookId,
            'invoice_id'   => (int) $invoiceId,
            'event_type'   => (string) $eventType,
            'processed_at' => gmdate('Y-m-d H:i:s'),
        ));
    } catch (\Exception $e) {
        // Ignore duplicate primary key race.
    }
}
