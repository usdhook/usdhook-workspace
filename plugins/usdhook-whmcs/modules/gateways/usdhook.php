<?php
/**
 * USDHook Non-Custodial USDT / USDC Payment Gateway for WHMCS.
 *
 * Compatible with WHMCS 8.x & 9.x (PHP 7.4+).
 *
 * @license MIT
 */

if (!defined('WHMCS')) {
    die('This file cannot be accessed directly');
}

require_once __DIR__ . '/usdhook/client.php';

/**
 * Define module related meta data.
 *
 * @return array
 */
function usdhook_MetaData() {
    return array(
        'DisplayName'                 => 'USDHook (USDT / USDC Non-Custodial)',
        'APIVersion'                  => '1.1',
        'DisableLocalCreditCardInput' => true,
        'TokenisedStorage'            => false,
    );
}

/**
 * Define gateway configuration options in WHMCS Admin → Apps & Integrations / Payment Gateways.
 *
 * @return array
 */
function usdhook_config() {
    return array(
        'FriendlyName' => array(
            'Type'  => 'System',
            'Value' => 'USDT / USDC (USDHook Crypto)',
        ),
        'gatewayUrl' => array(
            'FriendlyName' => 'USDHook Gateway Base URL',
            'Type'         => 'text',
            'Size'         => '60',
            'Default'      => '',
            'Description'  => 'Base URL of your self-hosted USDHook instance or managed USDHook gateway (e.g. https://pay.yourdomain.com — without trailing /v1).',
        ),
        'apiKey' => array(
            'FriendlyName' => 'Project API Key',
            'Type'         => 'text',
            'Size'         => '48',
            'Default'      => '',
            'Description'  => 'Your USDHook Project API Key (uh_live_...).',
        ),
        'apiSecret' => array(
            'FriendlyName' => 'Project API Secret',
            'Type'         => 'password',
            'Size'         => '64',
            'Default'      => '',
            'Description'  => 'HMAC-SHA256 secret used to sign server-to-server order requests.',
        ),
        'webhookSecret' => array(
            'FriendlyName' => 'Project Webhook Secret',
            'Type'         => 'password',
            'Size'         => '64',
            'Default'      => '',
            'Description'  => 'HMAC-SHA256 secret used to verify incoming USDHook payment callbacks. Callback URL (auto-sent per order): {SystemURL}/modules/gateways/callback/usdhook.php',
        ),
        'defaultChain' => array(
            'FriendlyName' => 'Default Chain (Optional)',
            'Type'         => 'dropdown',
            'Options'      => array(
                ''         => 'Let customer choose on checkout (Recommended)',
                'tron'     => 'Tron (TRC-20)',
                'solana'   => 'Solana (SPL)',
                'base'     => 'Base (ERC-20)',
                'bsc'      => 'BNB Smart Chain (BEP-20)',
                'ethereum' => 'Ethereum (ERC-20)',
                'polygon'  => 'Polygon PoS (ERC-20)',
                'arbitrum' => 'Arbitrum One (ERC-20)',
            ),
            'Default'      => '',
            'Description'  => 'Leave blank to let clients pick any enabled chain/token on the USDHook hosted checkout.',
        ),
        'defaultAsset' => array(
            'FriendlyName' => 'Default Asset (Optional)',
            'Type'         => 'dropdown',
            'Options'      => array(
                ''      => 'Let customer choose on checkout',
                'USDT'  => 'USDT',
                'USDC'  => 'USDC',
                'USDT0' => 'USDT0 (Polygon / Arbitrum)',
            ),
            'Default'      => '',
            'Description'  => 'Required only if a Default Chain is locked above.',
        ),
        'buttonLabel' => array(
            'FriendlyName' => 'Pay Button Label',
            'Type'         => 'text',
            'Size'         => '35',
            'Default'      => 'Pay with USDT / USDC',
            'Description'  => 'Button text shown on the client invoice page.',
        ),
    );
}

/**
 * Render the payment launch form on the WHMCS invoice page.
 *
 * IMPORTANT: Never call POST /v1/orders directly inside *_link(), because WHMCS executes
 * this function on every invoice view/refresh. Instead, render a signed POST form pointing
 * to modules/gateways/usdhook/checkout.php so orders are created only on explicit click.
 *
 * @param array $params
 * @return string
 */
function usdhook_link($params) {
    $gatewayUrl = usdhook_whmcs_normalize_base_url($params['gatewayUrl'] ?? '');
    $apiKey     = trim((string) ($params['apiKey'] ?? ''));
    $apiSecret  = trim((string) ($params['apiSecret'] ?? ''));

    if ($gatewayUrl === '' || $apiKey === '' || $apiSecret === '') {
        return '<div class="alert alert-warning">USDHook payment gateway is not configured yet.</div>';
    }

    $invoiceId   = (int) ($params['invoiceid'] ?? 0);
    $systemUrl   = rtrim((string) ($params['systemurl'] ?? ''), '/');
    $buttonLabel = trim((string) ($params['buttonLabel'] ?? 'Pay with USDT / USDC'));
    if ($buttonLabel === '') {
        $buttonLabel = 'Pay with USDT / USDC';
    }

    $ts    = time();
    $token = usdhook_whmcs_checkout_token($apiSecret, $invoiceId, $ts);
    $actionUrl = $systemUrl . '/modules/gateways/usdhook/checkout.php';

    $html  = '<form method="post" action="' . htmlspecialchars($actionUrl, ENT_QUOTES, 'UTF-8') . '">';
    $html .= '<input type="hidden" name="invoice_id" value="' . (int) $invoiceId . '" />';
    $html .= '<input type="hidden" name="ts" value="' . (int) $ts . '" />';
    $html .= '<input type="hidden" name="token" value="' . htmlspecialchars($token, ENT_QUOTES, 'UTF-8') . '" />';
    $html .= '<button type="submit" class="btn btn-primary">' . htmlspecialchars($buttonLabel, ENT_QUOTES, 'UTF-8') . '</button>';
    $html .= '</form>';

    return $html;
}
