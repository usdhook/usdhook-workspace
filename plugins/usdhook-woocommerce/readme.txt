=== USDHook for WooCommerce ===
Contributors: usdhook
Tags: woocommerce, usdt, usdc, stablecoin, crypto
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Accept 100% non-custodial multi-chain USDT & USDC payments in WooCommerce with 0% gateway transaction fees.

== Description ==

**USDHook for WooCommerce** connects your WooCommerce store to any USDHook payment gateway (your own self-hosted open-source USDHook server or a compatible hosted USDHook endpoint).

Funds travel **directly from the customer's wallet to your own watch-only wallet addresses**. USDHook never holds private keys, never pools merchant funds, and charges 0% transaction commission.

= Key Features =

* **100% Non-Custodial**: Direct peer-to-peer transfers to your own public addresses across Tron, Solana, Base, BNB Smart Chain, Ethereum, Polygon, and Arbitrum.
* **WooCommerce Checkout Blocks & Classic Checkout**: Full support for modern WooCommerce Cart/Checkout Blocks as well as classic shortcode checkouts.
* **HPOS Ready**: Fully compatible with WooCommerce High-Performance Order Storage (Custom Order Tables).
* **Safe Retry & Checkout Reuse**: Reuses unexpired payment checkouts to avoid duplicate orders, and cleanly starts a new payment attempt if an earlier checkout expires or the order total changes.
* **Cryptographic Security**: All API requests are signed with HMAC-SHA256 (`X-Timestamp` + `X-Signature`), and all inbound webhooks are verified with constant-time HMAC-SHA256, 5-minute replay protection, `X-Webhook-Id` deduplication, and fiat currency/amount cross-checks.
* **Built-In Connection Test**: One-click test button in WooCommerce settings verifies credentials via `GET /v1/project` and displays all active chains and tokens.
* **Zero External PHP Dependencies**: Pure WordPress HTTP API (`wp_remote_request`) with no Composer vendor conflicts.

== Installation ==

1. Upload the `usdhook-woocommerce` folder to `/wp-content/plugins/` or install the zip via **WordPress Admin → Plugins → Add New → Upload Plugin**.
2. Activate the plugin through the **Plugins** menu in WordPress.
3. Go to **WooCommerce → Settings → Payments → USDHook (USDT / USDC)**.
4. Enter your **USDHook Gateway Base URL** (e.g. `https://pay.yourdomain.com`), **Project API Key**, **Project API Secret**, and **Project Webhook Secret**.
5. Click **Test Connection & Fetch Enabled Chains** to verify credentials and active receiving wallets, then click **Save changes**.

== External Services ==

This plugin connects your WooCommerce store to the **USDHook payment gateway URL** that you explicitly configure in the plugin settings. When connected to your own self-hosted open-source USDHook server, no data is sent to any third-party service. If you configure a third-party hosted USDHook endpoint, requests are sent to that operator's server under their terms and privacy policy.

* **When data is sent**:
  1. When an administrator clicks **Test Connection & Fetch Enabled Chains** in WooCommerce settings (`GET /v1/project`).
  2. When a customer initiates checkout or retries payment using USDHook (`POST /v1/orders` and `GET /v1/orders/{order_id}`).
  3. Inbound payment confirmation webhooks are sent from your configured USDHook gateway back to your store's WooCommerce API endpoint (`/?wc-api=wc_gateway_usdhook`).
* **What data is sent**:
  * Order reference ID (`merchant_order_id`), order currency (`fiat_currency`), order total (`fiat_amount`), optional preferred chain/asset, return URL (`redirect_url`), webhook callback URL (`notify_url`), and internal WooCommerce order key metadata.
  * **No customer personally identifiable information (PII)** — such as customer name, email, phone number, billing address, or shipping address — is transmitted to USDHook.
* **Service & Documentation Links**:
  * Project Website & Documentation: https://usdhook.com
  * Open-Source Server Repository (AGPL-3.0): https://github.com/usdhook/usdhook-workspace
  * Privacy & Non-Custodial Architecture Details: https://github.com/usdhook/usdhook-workspace/blob/main/README.md

== Frequently Asked Questions ==

= Does USDHook hold my funds or require my wallet private keys? =

No. You only configure public, watch-only receiving addresses on your USDHook gateway. Customers transfer USDT or USDC straight into your wallet.

= What happens if a customer lets the checkout timer expire? =

By default, the WooCommerce order stays `pending` (not cancelled). When the customer returns to pay the order, the plugin automatically creates a fresh payment attempt while preserving tracking for any late on-chain transfers.

= Does this work with WooCommerce Checkout Blocks and HPOS? =

Yes. Both Checkout Blocks and High-Performance Order Storage (HPOS) are natively supported and declared.

== Changelog ==

= 1.0.0 =
* Initial production release with WooCommerce Checkout Blocks, HPOS compatibility, one-click connection check, checkout reuse/retry handling, and fiat-verified idempotent webhook processing.
