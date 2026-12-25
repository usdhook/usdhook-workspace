# Changelog

All notable changes to **USDHook** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-25

Official e-commerce plugins, API verification enhancements, light-first UI overhaul, and website deployment hardening.

### Added

- **Official Zero-Dependency Store Plugins (`v1.0.0`)**:
  - **WooCommerce Plugin (`plugins/usdhook-woocommerce/`, GPL-2.0+)**: Pure WordPress `wp_remote_request` gateway with declared WooCommerce **Checkout Blocks** and **HPOS (Custom Order Tables)** compatibility, 1-click connection test via `GET /v1/project`, active checkout reuse, safe retry on expiry, and strict fiat-verified webhook handling.
  - **WHMCS Gateway Module (`plugins/usdhook-whmcs/`, MIT)**: Native PHP cURL + Capsule module for **WHMCS 8.x & 9.x** with two-stage checkout launch, strict locked fiat crediting via `addInvoicePayment()`, and hardened webhook verification with Gateway Log alerts.
  - Added automated PHP plugin test suite (`plugins/tests/run_plugin_tests.php`), deterministic ZIP packager (`scripts/package-plugins.mjs`), and GitHub Releases plugin artifact publishing (`usdhook-woocommerce-1.0.0.zip`, `usdhook-whmcs-1.0.0.zip`).
- **REST API & Webhook Fiat Verification**:
  - Added `GET /v1/project` HMAC-authenticated self-check endpoint returning `project_id`, `project_name`, `checkout_base_url`, and enabled `available_channels`.
  - Exposed `merchant_order_id`, `fiat_currency`, and `fiat_amount` across v1 API responses and outbound webhook payloads (`docs/API.md`, `docs/openapi.yaml`) for strict merchant-side fiat cross-checking.
- **Website Deployment & GEO Tooling**:
  - Added isolated Cloudflare Pages deployment script (`scripts/deploy-website-cf.mjs`) with pre-deploy JSON-LD / canonical / brand guardrails and automatic CSS/JS content hashing.

### Changed

- **Admin Console, Checkout & Website UI Overhaul**:
  - Migrated to a unified light-first design system with neutral zinc dark surfaces, modular admin modals/controller, and expanded checkout locale support.
- **Docker Multi-Arch Build Reliability**:
  - Switched `Dockerfile` and `deploy/demo/Dockerfile.faucet` to `BUILDPLATFORM` cross-compilation to prevent QEMU `linux/arm64` build hangs.

### Fixed

- Copied `pkg/` in `deploy/demo/Dockerfile.faucet` to satisfy `pkg/chain` imports during faucet image builds.
- Resolved stale CDN CSS/JS caching on Cloudflare Pages via content-hashed asset staging and updated `/assets/*` cache headers.

## [0.1.0] - 2026-12-18

Initial public release of USDHook — a self-hosted, 100% non-custodial multi-chain stablecoin (USDT / USDC) payment gateway.

### Added

- **Multi-Chain Stablecoin Support (7 Chains, 12 Token Contracts)**:
  - Tron (`TRC-20` USDT)
  - Solana (`SPL` USDC, USDT)
  - BNB Smart Chain (`BEP-20` USDT, USDC)
  - Base (`ERC-20` USDC)
  - Ethereum (`ERC-20` USDT, USDC)
  - Polygon PoS (`ERC-20` USDC, USDT0)
  - Arbitrum One (`ERC-20` USDC, USDT0)
- **100% Non-Custodial Settlement Engine**:
  - Watch-only merchant wallet addresses — zero private keys stored.
  - Collision-safe randomized decimal amount fingerprinting backed by a SQLite partial unique index (`idx_orders_active_fingerprint`).
  - Built-in chain reorganization (Reorg) rollback guard, configurable late-payment grace period, and 1-click Orphan Transaction Ledger binding.
- **Single Static Binary & Low-Footprint Storage**:
  - Pure-Go (`CGO_ENABLED=0`) static binary with `modernc.org/sqlite` (WAL mode, split R/W pools) and embedded Vite React SPA (`embed.FS`).
  - Pre-built multi-arch Docker images (`linux/amd64`, `linux/arm64`) plus optional 1-command automatic HTTPS Caddy profile (`--profile caddy`).
- **Checkout & Admin Console**:
  - Bilingual (EN / ZH-CN) hosted checkout with real-time SSE status updates, QR codes, and direct MetaMask / OKX / TronLink wallet connect.
  - Admin Console with first-time setup wizard, TOTP 2FA, CSRF-protected HttpOnly sessions, live chain scanner health dashboard, and AES-256-GCM encrypted secrets.
- **Developer Integrations**:
  - HMAC-SHA256 authenticated REST API (`/v1/*`) and Transactional Outbox webhooks with exponential backoff and anti-DNS-rebinding SSRF protection.
  - Native EasyPay compatibility layer (`/easypay/submit.php` & `/easypay/mapi.php`) with isolated rotatable MD5 secret for Dujiaoka, V2Board, and XBoard.
  - Zero-dependency SDK examples for Node.js, Python, Go, and PHP.
- **Local Foundry Anvil Sandbox**:
  - `docker-compose.test.yml` with local Anvil EVM node (`:8545`), mainnet-address MockERC20 injection, and visual Web Faucet (`:8546`) with 1-click reorg simulation.
