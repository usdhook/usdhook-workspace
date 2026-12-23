# USDHook Payment Gateway for WHMCS

Accept **100% non-custodial multi-chain USDT & USDC** payments in WHMCS 8.x & 9.x with **0% gateway transaction fees**.

Funds are sent **directly from your client's wallet to your own watch-only receiving addresses** across Tron, Solana, Base, BNB Smart Chain, Ethereum, Polygon, and Arbitrum.

## Highlights

- **Zero Composer Dependencies**: Uses native PHP cURL and WHMCS Capsule — zero risk of Guzzle/vendor conflicts.
- **Two-Stage Checkout Launch**: Rendering `viewinvoice.php` never creates phantom gateway orders; a USDHook order is created only when the client clicks **Pay with USDT / USDC**.
- **Automatic Retry After Expiration**: Tracks attempts in a lightweight `mod_usdhook_orders` table. Active unexpired checkouts are reused automatically; expired checkouts or modified invoice balances cleanly create a fresh payment attempt without ever locking the invoice.
- **Strict Fiat Accounting**: Credits only the locked fiat invoice amount via `addInvoicePayment()` (never the fingerprinted crypto amount), with full support for WHMCS `Convert To For Processing`.
- **Hardened Webhook Callbacks**: Constant-time HMAC-SHA256 verification, ±5 minute replay window, `X-Webhook-Id` deduplication, `checkCbInvoiceID()`, `checkCbTransID()`, and structured WHMCS Gateway Log entries for paid orders and alerts (`underpaid`, `late_paid`, `reorged`).

## Installation

1. Download or build `usdhook-whmcs.zip` and extract its `modules/` folder directly into your WHMCS root directory so the layout matches:
   ```text
   <whmcs-root>/modules/gateways/usdhook.php
   <whmcs-root>/modules/gateways/callback/usdhook.php
   <whmcs-root>/modules/gateways/usdhook/client.php
   <whmcs-root>/modules/gateways/usdhook/state.php
   <whmcs-root>/modules/gateways/usdhook/checkout.php
   ```
2. Log in to **WHMCS Admin → Configuration (wrench icon) → System Settings → Payment Gateways → All Payment Gateways**.
3. Activate **USDHook (USDT / USDC Non-Custodial)** and configure:
   - **USDHook Gateway Base URL**: e.g. `https://pay.yourdomain.com` (do not include `/v1`).
   - **Project API Key**, **Project API Secret**, and **Project Webhook Secret** from your USDHook console.
   - Leave **Default Chain / Default Asset** blank so clients can pick any enabled chain on the hosted checkout page.
4. Click **Save Changes**.

The callback URL (`https://your-whmcs.example/modules/gateways/callback/usdhook.php`) is automatically sent per order as `notify_url`. Ensure your WHMCS site is served over HTTPS.

## Troubleshooting

Check **WHMCS Admin → Billing → Gateway Log** for all API errors, webhook verification results, and manual review alerts (`order.underpaid`, `order.late_paid`, `order.reorged`).

## License

MIT — see [LICENSE](./LICENSE).
