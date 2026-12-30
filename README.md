<p align="center">
  <img src="./docs/images/usdhook-logo-rounded.svg" alt="USDHook Logo" width="84" height="84" />
</p>

<h1 align="center">USDHook</h1>

<p align="center">
  <strong>Open-source, self-hosted, 100% non-custodial multi-chain stablecoin (USDT / USDC) payment gateway</strong><br/>
  0% transaction fees · Zero private keys stored · Single Go binary + SQLite · 1-command Docker deployment
</p>

<p align="center">
  <a href="https://demo.usdhook.com"><strong>Live Demo (30s)</strong></a> ·
  <a href="https://usdhook.com/">Official Website</a> ·
  <a href="https://console.usdhook.com">Cloud (Free Public Beta)</a> ·
  <a href="https://usdhook.com/llms.txt">llms.txt</a> ·
  English | <a href="./README_ZH.md">简体中文</a>
</p>

> **USDHook** is an open-source (AGPL-3.0), self-hosted, 100% non-custodial multi-chain stablecoin (USDT / USDC) payment gateway and webhook engine written in Go with SQLite WAL. It supports 7 chains (Tron, Solana, BSC, Base, Ethereum, Polygon, Arbitrum), requires zero private keys, runs in ~7.4 MiB idle RAM on a 1C1G VPS, charges 0% transaction fees, and ships with native WooCommerce, WHMCS, and EasyPay integrations (plus an optional free public-beta hosted console for zero-server testing).
>
> **Prefer zero-server testing first?** Try **[USDHook Cloud (Free Public Beta)](https://console.usdhook.com)** — quota-limited free public beta for quick evaluation with official plugins (for mission-critical production workloads, self-host the open-source binary below).

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <strong>Hosted Multi-Chain Checkout (SSE Real-Time)</strong><br/>
      <img src="./docs/images/checkout.png" alt="USDHook Hosted Checkout" width="100%" />
    </td>
    <td align="center" width="50%">
      <strong>Admin Console &amp; Live Chain Scanner Health</strong><br/>
      <img src="./docs/images/admin-overview.png" alt="USDHook Admin Console" width="100%" />
    </td>
  </tr>
</table>

---

## Why USDHook?

Funds go **directly from the customer's wallet to your own wallet address**. USDHook never generates custodial wallets, never holds private keys, never pools funds, and never charges percentage commissions.

| Feature | USDHook (Open-Source) | SHKeeper (Open-Source) | DujiaoPay (Closed) | NOWPayments (Custodial) | BTCPay Server |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Custody Model** | 100% Non-custodial (watch-only) | Self-hosted (hot keys / HD wallets) | Non-custodial | Custodial (0.5%+ fee) | Non-custodial |
| **Transaction Fee** | **0%** | 0% | 0% (Paid SaaS / \$300/mo self-host) | 0.5% – 1% | 0% |
| **Multi-Chain USDT/USDC** | Tron, Solana, BSC, Base, Ethereum, Polygon, Arbitrum | Multi-chain (+ BTC & altcoins) | Yes | Yes | BTC/LN focused |
| **Deployment Footprint** | Single Go binary + SQLite (`~7.4 MiB` idle · `290 QPS` & `500 SSE` on `1C1G`) | Docker / K8s + heavier chain daemons | Closed SaaS / Paid license | SaaS only | Heavy full-node stack |
| **Reorg & Orphan Tx Guard** | Built-in Reorg rollback + Orphan 1-click bind | Confirmation tracking | Partial | Managed | Built-in (BTC) |
| **Plugins & EasyPay** | WooCommerce v1.0.0, WHMCS v1.0.0, native EasyPay | WooCommerce / WHMCS | EasyPay | Custodial plugins | WooCommerce / WHMCS (BTC) |
| **Local Sandbox / Faucet** | Foundry Anvil (`:8545`) + Web Faucet (`:8546`) | Testnets | No | Sandbox API | Regtest |

### Verified 1C1G Container Benchmarks (Go + SQLite WAL Core Engine)

Measured in a strictly capped **`1.0 vCPU / 1024 MiB RAM / 0 Swap`** Docker container (local EVM mockchain, zero `SQLITE_BUSY`, zero `OOMKilled`):

| Workload | Measured Result (1C1G) | Notes |
| :--- | :--- | :--- |
| **Mixed REST API** (`70%` create order / `20%` query / `10%` checkout) | **290.2 QPS peak** (`P50 9.0ms`, `P95 98.4ms`) | `30,976` total requests across 10–150 workers; `0` errors / `0` DB lock errors |
| **Live Checkout SSE Streams** (`/v1/checkout/{token}/events`) | **500 concurrent streams** (`0` drops) | Event-driven `OrderHub`; `~20 MiB` delta RAM (`~40 KiB/stream`), `<4%` idle CPU |
| **Transactional Outbox Webhooks** (HMAC-SHA256) | **639.8 webhooks/s** (`1,000/1,000` verified) | Fair multi-tenant queue isolates 3s slow endpoints (`605.9/s` healthy throughput) |
| **On-Chain Settlement & Reorg E2E** (`300` orders / `50` wallets) | **100% accuracy** (`0` lag blocks) | `195` exact paid, `30` overpaid, `15` reorg rollbacks, `30` orphan captures, `30` unpaid |

> *Production throughput on budget cloud VPS instances also depends on disk IOPS and external RPC provider latency; we recommend sizing 1C1G production workloads around `80–120 QPS` and `300–500` concurrent SSE buyers.*

### When NOT to Use USDHook

USDHook is intentionally focused on lightweight, watch-only stablecoin settlement. Choose another tool if you need:

- **Credit/debit cards or fiat bank clearing**: USDHook tracks on-chain USDT/USDC only and does not process cards, Apple Pay, PayPal, or automatic fiat off-ramps.
- **Bitcoin (BTC) or Lightning Network**: USDHook does not support BTC or Lightning; use **BTCPay Server** for Bitcoin-native checkout.
- **Private key custody or automatic fund sweeping**: USDHook never stores private keys, generates custodial deposit wallets, or auto-sweeps balances across addresses.
- **Turnkey Merchant-of-Record / KYC / tax compliance**: USDHook is open-source monitoring software; merchants remain responsible for local compliance and accounting.

---

## Documentation

* **[REST API & Webhook Reference](./docs/API.md)** · **[OpenAPI 3.1 Spec](./docs/openapi.yaml)** — HMAC-SHA256 signing, order endpoints, SSE events, Webhook verification & retry policy
* **[EasyPay Integration Guide](./docs/EASYPAY.md)** — Drop-in setup for Dujiaoka, V2Board, XBoard, etc.
* **[Production Deployment & Ops](./docs/DEPLOYMENT.md)** — Pre-built Docker images, Caddy/Nginx HTTPS + SSE config, RPC rate-limit tips, SQLite WAL backup
* **[E-Commerce Plugins](./plugins/)** — **[WooCommerce Plugin (HPOS + Checkout Blocks, GPLv2+)](./plugins/usdhook-woocommerce/)** · **[WHMCS 8.x/9.x Gateway Module (MIT)](./plugins/usdhook-whmcs/)** — build release zips anytime via `node scripts/package-plugins.mjs`
* **[SDK & Bot Examples](./examples/)** — [Telegram Bot](./examples/telegram-bot/) · [Cloudflare Worker](./examples/cloudflare-worker/) · [Node.js](./examples/nodejs/index.mjs) · [Python](./examples/python/client.py) · [Go](./examples/go/main.go) · [PHP](./examples/php/client.php)
* **[Security Policy](./SECURITY.md)** · **[Contributing Guide](./CONTRIBUTING.md)** · **[Changelog](./CHANGELOG.md)**

---

## 3-Minute Local Sandbox (Powered by Foundry Anvil)

> **Want to try it right now without Docker?** Open the hosted **[Live Demo Sandbox](https://demo.usdhook.com)** (zero-wallet, zero-login, real Foundry Anvil EVM node, live HMAC-SHA256 webhook verification; auto-resets every 6h).

Want to experience the full **Order → Real ERC-20 Transfer (Web Faucet or MetaMask) → Real-time SSE Checkout → Real Reorg Guard → Webhook** loop locally without spending real crypto?

`docker-compose.test.yml` spins up a **real local EVM node via Foundry `anvil`** (`:8545`, Chain ID `8453`), automatically injects [MockERC20.sol](./sandbox/src/MockERC20.sol) at the real mainnet Base USDC / BSC USDT contract addresses, and launches a visual Web Faucet (`:8546`):

```bash
git clone https://github.com/usdhook/usdhook-workspace.git
cd usdhook-workspace
docker compose -f docker-compose.test.yml up dev
```

1. Open **`http://localhost:8080/admin`**, complete first-time setup, create a Project, and add a watch-only wallet (e.g. `base` / `USDC` with any `0x...` address such as `0x1111111111111111111111111111111111111111`).
2. Click **Create Test Order** in the Admin Console and open the generated Checkout URL.
3. Pay using **either** method:
   * **One-Click Web Faucet**: Open **`http://localhost:8546`**, paste the checkout address & exact decimal amount, click **Broadcast ERC-20 Transfer**, then click **Mine 20 Blocks**.
   * **Real MetaMask / OKX Wallet**: Add a custom network (`RPC: http://localhost:8545`, `Chain ID: 8453`), import Anvil's pre-funded test key shown on `:8546`, and click **Connect Wallet** directly on the USDHook checkout page!
4. Watch the checkout page turn green in real time via SSE — or click **Trigger Real Reorg (`evm_revert`)** on `:8546` to verify reorg rollback protection.

---

## Quick Start (Docker Compose — Pre-Built Image by Default)

`docker-compose.yml` uses the pre-built multi-arch image by default (safe on `1C1G VPS` with zero on-server compilation) and includes an optional automatic HTTPS Caddy profile:

```bash
git clone https://github.com/usdhook/usdhook-workspace.git
cd usdhook-workspace
cp .env.example .env
# 1. Generate APP_MASTER_KEY: docker compose run --rm usdhook gen-key
#    Paste it into .env and set APP_BASE_URL (e.g. https://pay.yourdomain.com)
# 2. Start USDHook:
docker compose up -d
# Or start with built-in automatic HTTPS + SSE-ready Caddy proxy (set APP_DOMAIN in .env):
# docker compose --profile caddy up -d
```

1. Open `http://localhost:8080/admin` (or `https://pay.yourdomain.com/admin`) and complete **First-Time Setup** (bilingual EN/ZH UI with built-in TOTP 2FA).
2. Create a **Project** and save your `api_key`, `api_secret`, `webhook_secret` (and `easypay_secret` if EasyPay is enabled; rotatable anytime from the Admin Console).
3. Add your public **watch-only wallet addresses** (Tron `USDT`, Solana `USDC`/`USDT`, BSC `USDT`/`USDC`, Base `USDC`, or enable `SOLANA_RPC_URLS` / `ETH_RPC_URLS` / `POLYGON_RPC_URLS` / `ARBITRUM_RPC_URLS` in `.env` or Admin UI).
4. Before going live, review [Production Deployment & Ops](./docs/DEPLOYMENT.md) for rate markup/overrides, dedicated RPCs, `reset-password` CLI recovery, and SQLite WAL backups.

> **Testing over plain HTTP (`http://<VPS-IP>:8080/admin`)?** Keep `SESSION_COOKIE_SECURE=false` in `.env` until you put USDHook behind HTTPS (Caddy / Nginx / Cloudflare), then switch it to `true`.

---

## Core Architecture

```mermaid
flowchart TB
    subgraph External["Clients & Merchants"]
        Merchant["Merchant Backend (Node / Python / Go / PHP)"]
        EasyPaySys["EasyPay Ecosystem (Dujiaoka / V2Board)"]
        Payer["Payer Wallet (TronLink / MetaMask / Exchange)"]
        AdminUser["Admin Browser"]
    end

    subgraph Binary["USDHook Single Binary (Go 1.23+, CGO_ENABLED=0)"]
        subgraph Edge["HTTP Edge (Chi Router)"]
            V1API["REST & Checkout API (/v1/* + SSE)"]
            EasyPayAPI["EasyPay Adapter (/easypay/submit.php)"]
            AdminAPI["Admin API (/admin/api/*, Cookie+CSRF)"]
            SPA["Embedded Vite React SPA (embed.FS)"]
        end

        subgraph Core["Domain & Services (Unidirectional -> pkg/domain)"]
            OrderSvc["Order Service & Random Fingerprint (pkg/order)"]
            RateSvc["Multi-Source Rate Provider (pkg/rate)"]
            SettleSvc["Settlement Engine: Match / Orphan / Reorg / Grace (pkg/settlement)"]
            Security["Security: AES-GCM / HMAC / Anti-DNS-Rebinding SSRF"]
            ChainReg["Chain Registry: Contracts / Decimals / Address Norm"]
        end

        subgraph Workers["Background Workers (Graceful Shutdown)"]
            ScanMgr["Multi-Chain Scanner Manager (pkg/scanner)"]
            RPCPool["Multi-Node RPC Circuit Breaker (EVM Chunked / Tron / Solana)"]
            WHWorker["Outbox Webhook Dispatcher (Exponential Backoff)"]
        end
    end

    subgraph Storage["Persistence Layer"]
        SQLite["SQLite WAL (modernc.org/sqlite, R/W Pools, Partial Unique Index)"]
        PG["PostgreSQL 16+ & Redis (v0.2 / SaaS Mode)"]
    end

    subgraph Blockchain["Blockchains & Merchant Wallets"]
        RPC["Multi-Chain RPC Nodes (TronGrid / BSC / Base / ETH / Polygon / Arbitrum)"]
        MerchantWallet["Merchant Own Wallet (Watch-Only Public Address)"]
    end

    Payer -. "100% Non-Custodial Direct Stablecoin Transfer" .-> MerchantWallet
    Merchant -->|"HMAC-SHA256"| V1API
    EasyPaySys -->|"Isolated MD5 Secret"| EasyPayAPI
    Payer -->|"QR / Wallet / Switch Chain / SSE"| SPA
    SPA --> V1API
    AdminUser --> SPA
    SPA --> AdminAPI

    V1API --> OrderSvc
    EasyPayAPI --> OrderSvc
    AdminAPI --> SettleSvc
    OrderSvc --> RateSvc
    OrderSvc --> ChainReg
    OrderSvc --> Security

    OrderSvc --> SQLite
    SettleSvc -->|"RunInTx Atomic Outbox"| SQLite
    WHWorker -->|"Claim Due Jobs"| SQLite
    WHWorker -->|"SSRF-Safe HTTP + HMAC"| Merchant

    ScanMgr --> RPCPool
    RPCPool -->|"eth_getLogs Chunked / TRC20"| RPC
    RPC -. "Transfer Events" .- MerchantWallet
    ScanMgr -->|"TransferHandler Callback"| SettleSvc
    SQLite -. "v0.2 Seamless Switch" .-> PG
```

* **Single Binary, Zero CGO**: Pure-Go `modernc.org/sqlite` (WAL mode, separate read/write pools) + embedded Vite React SPA (`embed.FS`), auto-loads `.env` when run directly.
* **Transactional Outbox**: On-chain tx upsert, optimistic-locked order state transition, and webhook queueing commit atomically in one database transaction.
* **Collision-Safe Amount Fingerprinting**: Randomized decimal tail allocation backed by a database Partial Unique Index (`idx_orders_active_fingerprint`).
* **Hardened Security**: Custom `DialContext` SSRF protection (blocks IPv4/IPv6 private ranges, DNS rebinding, and 30x redirects), AES-256-GCM secret encryption, HMAC-SHA256 API/Webhook signatures, and HttpOnly DB-backed Admin Sessions with CSRF tokens.

---

## Local Development

```bash
# 1. Build embedded frontend SPA
cd web && npm install && npm run build && cd ..

# 2. Run Go unit & E2E Reorg/Outbox tests
go test -v ./...

# 3. Build static single binary (automatically reads .env in working directory)
CGO_ENABLED=0 go build -o usdhook ./cmd/server
cp .env.example .env
./usdhook serve
```

---

## Supported Chains & Default Confirmations

USDHook natively supports **7 blockchains (12 stablecoin contracts)** out of the box. Confirmations and reorg lookback windows are defined in [pkg/chain/registry.go](./pkg/chain/registry.go):

| Chain | Standard | Supported Stablecoins | Default Confirmations | Reorg Lookback |
| :--- | :--- | :--- | :---: | :---: |
| **Tron** | TRC-20 | `USDT` | 19 blocks | 20 blocks |
| **Solana** | SPL | `USDC`, `USDT` | 32 blocks (finalized) | 64 blocks |
| **BNB Smart Chain** | BEP-20 (`56`) | `USDT`, `USDC` | 15 blocks | 20 blocks |
| **Base** | ERC-20 (`8453`) | `USDC` | 20 blocks | 30 blocks |
| **Ethereum** | ERC-20 (`1`) | `USDT`, `USDC` | 12 blocks | 12 blocks |
| **Polygon PoS** | ERC-20 (`137`) | `USDC`, `USDT0` (`USDT`) | 20 blocks | 64 blocks |
| **Arbitrum One** | ERC-20 (`42161`) | `USDC`, `USDT0` (`USDT`) | 12 blocks | 20 blocks |

---

## Frequently Asked Questions

### Does USDHook store private keys or custody merchant funds?

No. USDHook is 100% non-custodial and watch-only. Merchants configure only public receiving addresses—such as hardware wallets, cold wallets, multisigs, or exchange deposit addresses. Customer USDT and USDC transfers move directly on-chain from payer to merchant while USDHook reads public RPC logs and dispatches signed webhooks. Even a full server compromise exposes zero private keys.

### How does USDHook handle concurrent payments to the same wallet address?

USDHook assigns a collision-safe randomized decimal amount fingerprint (4 decimal places, such as `19.9376 USDT`) to every active order on a given chain and address, enforced at the database layer by a SQLite Partial Unique Index (`idx_orders_active_fingerprint`). Incoming on-chain transfers match their exact order unambiguously without requiring HD wallet key derivation or private key management.

### What happens if a customer withdraws from an exchange and pays less than the expected amount?

The hosted checkout warns payers that the exact net received amount must match the displayed fingerprint and recommends paying from a self-custody wallet or adding the exchange withdrawal fee. If a short-paid, rounded, or late transfer still arrives, USDHook never drops it—it captures the transaction in the Admin Console's Orphan Transaction Ledger for 1-click manual binding and webhook replay.

### Does integrating USDHook via REST API, Webhooks, or EasyPay trigger AGPL-3.0 copyleft?

No. Calling USDHook over HTTP REST APIs (`/v1/orders`, `/v1/project`), receiving HMAC-SHA256 webhooks, or connecting via `/easypay/submit.php` from a proprietary SaaS, store, or bot does not create a derivative work and does not require open-sourcing your application. AGPL-3.0 only applies if you modify and distribute or host the USDHook server software itself.

### Which e-commerce plugins and billing systems work out of the box?

USDHook v0.2.7 ships with official zero-dependency PHP plugins for **WooCommerce v1.0.0** (full Checkout Blocks and HPOS compatibility, GPL-2.0+) and **WHMCS v1.0.0** (8.x and 9.x, MIT), downloadable as ready-to-install ZIPs from GitHub Releases. It also includes a native EasyPay compatibility layer for Dujiaoka, V2Board, and XBoard, plus Node.js, Python, Go, PHP, and Cloudflare Worker examples.

### Should I self-host USDHook Open-Source or use USDHook Cloud (Free Public Beta)?

For production revenue, developers, or custom backends, self-host **USDHook Open-Source (CE)**—it runs in ~7.4 MiB idle RAM on any 1C1G VPS via one Docker Compose command with zero vendor dependency. If you are a non-technical merchant who wants to test WooCommerce, WHMCS, or EasyPay without provisioning a server first, **[USDHook Cloud (Free Public Beta)](https://console.usdhook.com)** offers quota-limited free evaluation.

---

## Roadmap

* **`v0.2.7` (Current)**: 7 chains / 12 stablecoins (incl. Tron JSON-RPC 100-address batch scanner), pure-Go single binary + SQLite WAL, Reorg guard, Orphan Ledger, Finance & Asset Dashboard + CSV reconciliation export, rich bilingual Telegram alerts, Prometheus `/metrics`, OpenAPI 3.1 spec, `GET /v1/project` & fiat-verified webhooks, EasyPay compatibility, official **WooCommerce v1.0.0** (HPOS + Checkout Blocks) & **WHMCS v1.0.0** (8.x/9.x) plugins, Cloudflare Worker verifier, Telegram Bot template, Foundry Anvil sandbox.
* **Upcoming**: Multi-currency invoice reporting, payment links, xPub watch-only HD address derivation, and additional L2 / stablecoin networks.

---

## License, AGPL-3.0 FAQ & Commercial Licensing

USDHook is licensed under **AGPL-3.0** — see [LICENSE](./LICENSE).

* **Does integrating USDHook via REST API, Webhook, or EasyPay trigger AGPL?**
  **No.** Calling USDHook over HTTP APIs or receiving Webhooks from your proprietary e-commerce site, SaaS app, or bot does **not** require you to open-source your own application. AGPL-3.0 only applies if you modify and distribute/host the USDHook server software itself.
* **Need a Commercial License or Enterprise Support?**
  If you want to embed, white-label, or modify USDHook in a proprietary offering without AGPL-3.0 obligations — or need dedicated integration support — please reach out via [GitHub Discussions](https://github.com/usdhook/usdhook-workspace/discussions).

## Disclaimer

USDHook is strictly open-source blockchain event monitoring and notification software. It does not custody funds, process fiat currency, or act as a money transmitter. Users are solely responsible for complying with applicable laws in their jurisdiction.
