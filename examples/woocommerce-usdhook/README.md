# USDHook for WooCommerce (Legacy Single-File Prototype)

> **Deprecated Prototype**: Use the production **USDHook for WooCommerce** plugin in [`../../plugins/usdhook-woocommerce/`](../../plugins/usdhook-woocommerce/) instead (licensed under `GPL-2.0-or-later`, with full WooCommerce Checkout Blocks, HPOS compatibility, one-click connection test, expired checkout retry, and fiat-verified webhooks).

Drop-in WordPress / WooCommerce payment gateway plugin for accepting **100% non-custodial multi-chain USDT & USDC** payments with **0% transaction fees**.

## Installation

1. Copy the `woocommerce-usdhook/` directory into your WordPress plugins folder:
   ```text
   wp-content/plugins/woocommerce-usdhook/woocommerce-usdhook.php
   ```
   (Or zip `woocommerce-usdhook/` and upload it via **WordPress Admin → Plugins → Add New → Upload Plugin**.)
2. Activate **USDHook for WooCommerce**.
3. Go to **WooCommerce → Settings → Payments → USDHook (USDT / USDC)** and enter:
   - **USDHook Base URL**: e.g. `https://pay.yourdomain.com`
   - **Project API Key**, **API Secret**, and **Webhook Secret** from your USDHook Admin Console.
   - Leave **Default Chain / Asset** blank to let customers pick any enabled chain/token on the hosted checkout page.

## How It Works

- On checkout, the plugin creates a signed order via `POST /v1/orders` with an `Idempotency-Key` and redirects the customer to USDHook's hosted SSE checkout.
- When on-chain confirmations finish, USDHook sends a signed webhook (`X-Webhook-Timestamp` + `X-Webhook-Signature`) to `/?wc-api=wc_gateway_usdhook`.
- The plugin verifies the HMAC-SHA256 signature (with 5-minute replay window) and marks the WooCommerce order as paid idempotently, or places it `on-hold` for `underpaid` / `late_paid` / `reorged` alerts.
