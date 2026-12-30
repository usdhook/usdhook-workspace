# EasyPay (易支付) Integration Guide (Dujiaoka / V2Board / XBoard)

USDHook natively implements the standard **EasyPay (`submit.php` / `mapi.php`)** protocol so you can drop it into **Dujiaoka (独角数卡)**, **V2Board**, **XBoard**, or any PHP/Node store that supports EasyPay — with **0% fees and 100% non-custodial direct-to-wallet settlement**.

---

## 1. Prerequisites: Enable EasyPay in USDHook Admin

1. Log in to your USDHook Admin Console (`https://pay.yourdomain.com/admin`).
2. Go to **Projects → Create Project**:
   * Check **Enable EasyPay Compatibility**.
   * Save the credentials shown once (if lost, rotate them anytime from the Projects list):
     * **`API Key` (`uh_live_...`)** → used as EasyPay **`PID` (Merchant ID)**
     * **`EasyPay Secret`** → used as EasyPay **`Key` (Merchant Key)** (isolated from your v1 HMAC `API Secret`)
3. Go to **Wallets → Add Wallet** and add at least one enabled watch-only receiving address (e.g. Tron `USDT`, BSC `USDT`, Base `USDC`, Polygon `USDT0/USDC`).
4. Verify that the corresponding chain is enabled and passing RPC health checks under **Chains**.

### Automatic `type` Parameter Mapping

| Incoming `type` Value | USDHook Hosted Checkout Behavior |
| :--- | :--- |
| `usdt`, `usdt_trc20`, `trc20` | Pre-selects Tron (`USDT` TRC-20) |
| `usdt_bsc`, `bep20` | Pre-selects BNB Smart Chain (`USDT` BEP-20) |
| `usdc_base` | Pre-selects Base (`USDC` ERC-20) |
| `usdc_sol`, `usdc_solana` | Pre-selects Solana (`USDC` SPL) |
| `usdt_sol`, `usdt_solana` | Pre-selects Solana (`USDT` SPL) |
| *(empty or other, e.g. `alipay` / `wxpay`)* | Opens the multi-chain checkout so the payer can choose any enabled network & stablecoin |

> **Tip**: If your store's built-in EasyPay driver only offers `alipay` or `wxpay` in its dropdown, pick either one — USDHook automatically falls back to the multi-chain selector without modifying your store code.

---

## 2. System-by-System Configuration

### 2.1 Dujiaoka (独角数卡)

1. Open Dujiaoka Admin → **Configuration → Payment Configuration (`配置 → 支付配置`)**.
2. Edit an existing **EasyPay** channel and fill in:

| Dujiaoka Field | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Display Name** | `USDT / USDC (Multi-Chain)` | Shown to buyers on the product checkout page |
| **Merchant ID (`merchant_id`)** | `uh_live_xxxxxxxx...` | Your USDHook Project **`API Key`** |
| **Merchant Key (`merchant_pem`)** | `<your EasyPay Secret>` | Use **`EasyPay Secret`** (NOT `API Secret`) |
| **Gateway URL (`merchant_key`)** | `https://pay.yourdomain.com/easypay/submit.php` | If your fork automatically appends `/submit.php`, use `https://pay.yourdomain.com/easypay/` instead |
| **Status** | Enabled | Live immediately after saving |

3. **Dujiaoka Pitfalls**:
   * Ensure `APP_URL` in Dujiaoka's `.env` uses **`https://`** (and `ADMIN_HTTPS=true`). Otherwise Dujiaoka generates an `http://` `notify_url` that USDHook's production SSRF/HTTPS guard rejects with HTTP `400`.
   * Even if a buyer switches chains on USDHook checkout, the callback `money` field always echoes the original fiat amount so Dujiaoka's fulfillment check succeeds cleanly.

---

### 2.2 V2Board

1. Open V2Board Admin → **System Config → Payment Config → Add Payment Method**.
2. Select **`EPay`** as the interface driver:

| V2Board Field | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Name** | `USDT / USDC (Crypto)` | Shown to users on the billing page |
| **Interface** | `EPay` | Built-in EasyPay driver |
| **URL** | `https://pay.yourdomain.com/easypay/` | V2Board's `EPay` driver automatically appends `submit.php` (keep trailing `/`) |
| **PID** | `uh_live_xxxxxxxx...` | Your USDHook Project **`API Key`** |
| **KEY** | `<your EasyPay Secret>` | Your USDHook Project **`EasyPay Secret`** |
| **Custom Notify Domain (Optional)** | `https://panel.yourdomain.com` | Recommended behind CDNs/reverse proxies to guarantee an `https://` callback URL |

3. **V2Board Pitfalls**:
   * **Verify queue workers**: V2Board fulfills subscriptions asynchronously via Laravel Queue / Horizon. If USDHook logs HTTP `200 success` on the callback but the user's plan is not activated, verify `php artisan horizon` is running.
   * **Do not append `submit.php` to URL**: V2Board appends `submit.php` internally; adding it twice causes `404`.

---

### 2.3 XBoard

1. Open XBoard Admin → **Payment Configuration → Add Payment Method**.
2. Select **`EPay`** and enter:

| XBoard Field | Recommended Value | Notes |
| :--- | :--- | :--- |
| **Name** | `USDT / USDC (0% Fee)` | Displayed on checkout |
| **Interface** | `EPay` | Built-in EasyPay adapter |
| **URL** | `https://pay.yourdomain.com/easypay/` | XBoard appends `submit.php` by default (verify redirect URL if you see `404`) |
| **PID** | `uh_live_xxxxxxxx...` | Your USDHook Project **`API Key`** |
| **KEY** | `<your EasyPay Secret>` | Your USDHook Project **`EasyPay Secret`** |
| **Notify Domain** | `https://panel.yourdomain.com` | **Strongly recommended** to set explicitly with `https://` |

3. **XBoard Pitfalls**:
   * **Octane / Swoole behind Nginx/Caddy**: If `X-Forwarded-Proto: https` is missing, XBoard may generate an `http://` `notify_url`, which USDHook blocks in production. Explicitly setting **Notify Domain** to `https://panel.yourdomain.com` avoids this completely.
   * **Handling Fee**: USDHook charges `0%`, so you can leave XBoard's fixed/percentage fee fields at `0`.

---

## 3. Exchange Rate Configuration (`RATE_MARKUP_BPS` & Fixed Overrides)

EasyPay requests default to **`CNY`** unless `currency` (e.g. `USD`) is explicitly supplied. Because spot FX mid-rates are often lower than OTC USDT prices, configure a spread or fixed rate in USDHook's `.env` and restart (`docker compose up -d`):

```env
# Option A (Recommended): Add a basis-point markup on top of live FX rates (100 bps = 1%)
# Example: +2% spread (200 bps) -> spot 7.15 becomes 7.293 CNY per USDT/USDC
RATE_MARKUP_BPS=200

# Option B: Lock a fixed exchange rate per fiat currency (comma-separated)
# Example: 1 USDT/USDC = 7.30 CNY
# RATE_FIXED_OVERRIDES=CNY=7.30,EUR=0.92
```

* **Precedence**: Currencies listed in `RATE_FIXED_OVERRIDES` always use the fixed rate; all other currencies use live FX rates plus `RATE_MARKUP_BPS`.

---

## 4. Asynchronous Callback (`notify_url`) & Troubleshooting

Once the on-chain transfer reaches required confirmations, USDHook sends a standard EasyPay **`GET`** callback from its Transactional Outbox:

* **Parameters**: `pid`, `trade_no`, `out_trade_no`, `type`, `name`, `money`, `trade_status=TRADE_SUCCESS`, `param` (if passed), `sign`, `sign_type=MD5`.
* **Success criteria**: HTTP `200` with response body containing `success` (case-insensitive).
* **Retries & Replay**: Failed deliveries retry automatically with exponential backoff and can be inspected or replayed in one click from **Admin Console → Webhooks**.

### Common Troubleshooting Checklist

| Symptom / Error | Root Cause | Fix |
| :--- | :--- | :--- |
| `easypay not enabled for this merchant` | EasyPay toggle disabled or wrong `pid` | Enable EasyPay on the project in Admin Console and set `pid` to the project's **`API Key`** (`uh_live_...`) |
| `invalid md5 signature` | Wrong secret or trailing whitespace | Ensure you entered **`EasyPay Secret`** (NOT `API Secret` or `Webhook Secret`) |
| `400 Bad Request` on `notify_url` | Production SSRF/HTTPS guard (`WEBHOOK_ALLOW_HTTP=false`) blocks `http://` and private/loopback IPs | Serve your store on a public `https://` domain and ensure `X-Forwarded-Proto: https` or Custom Notify Domain is configured |
| Webhook log shows `403` / `503` | Cloudflare WAF / Bot Fight Mode challenged USDHook's `GET` callback | Add a Cloudflare WAF Skip rule for your payment callback route (e.g. `/api/v1/guest/payment/notify/*`) |
| Redirect lands on `404 Not Found` | Duplicate or missing `/submit.php` in Gateway URL | Check the browser URL bar: Dujiaoka typically uses `.../easypay/submit.php`, while V2Board/XBoard append `submit.php` to `.../easypay/` |
| Customer paid late or wrong decimals | Transfer arrived after checkout expiry or missed fingerprint digits | Open **Admin Console → Orphans**, verify the `TxHash`, and click **Bind to Order** to trigger the EasyPay callback |
