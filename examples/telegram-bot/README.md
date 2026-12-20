# USDHook Telegram Store Bot (Zero-Dependency Node.js)

A minimal, zero-dependency Node.js 20+ Telegram Bot template for selling digital goods, SaaS plans, or group memberships with **USDHook** (100% non-custodial USDT / USDC).

## Features

- `/start` & `/buy` interactive inline keyboard catalog
- Creates signed USDHook orders (`POST /v1/orders`) with `Idempotency-Key` and deferred chain selection
- Built-in `/webhook/usdhook` endpoint with constant-time HMAC-SHA256 verification (`X-Webhook-Timestamp` + `X-Webhook-Signature`)
- Instant automatic Telegram fulfillment message upon `order.paid` / `order.overpaid`

## Quick Start

```bash
export TELEGRAM_BOT_TOKEN="123456:ABC-..."
export USDHOOK_BASE_URL="https://pay.yourdomain.com"
export USDHOOK_API_KEY="uh_live_..."
export USDHOOK_API_SECRET="your_api_secret"
export USDHOOK_WEBHOOK_SECRET="your_webhook_secret"
export PUBLIC_WEBHOOK_URL="https://bot.yourdomain.com/webhook/usdhook" # optional if set on Project
export PORT=3001

node bot.mjs
```
