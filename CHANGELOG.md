# Changelog

All notable changes to **USDHook** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.7] - 2026-12-30

Pre-launch security, API contract, and operations hardening release.

### Added

- **Order Lookup Chain Metadata**: `GET /v1/orders/{order_id}` now includes latest non-reorged `tx_hash` and `confirmations` alongside order status and amounts (`docs/API.md`, `docs/openapi.yaml`).
- **Website Legal & Compliance Pages**: Added standalone bilingual `/terms/` and `/privacy/` pages (Terms of Service, Privacy Policy, Acceptable Use Policy, 100% non-custodial disclosure, and AGPL-3.0 boundary) linked from site footers and `sitemap.xml`.

### Fixed

- **Suspended Tenant Checkout Guard**: `buildCheckoutState` now invokes `tenantStatusChecker` on unpaid orders so suspended accounts are immediately blocked on existing checkout links while preserving receipts for already-settled orders.
- **Tron RPC Protocol Safety**: `tron.NewScanner` now rejects mixed JSON-RPC and legacy REST URL pools instead of silently falling back to REST mode.
- **Static Localhost SSRF Defense**: `security.ValidateWebhookURL` now statically rejects `localhost`, `*.localhost`, `*.local`, and `*.internal` hostnames at configuration time.
- **API Version & Docs Parity**: Exposed `v1.ServiceVersion` on `GET /v1/ping`, fixed EasyPay PID example on the website homepage (`API Key` instead of `project_id`), hardened SDK example webhook verifiers with ±300s replay checks and safe buffer length comparisons, and aligned `v0.2.7` version metadata across docs and `llms*.txt`.

## [0.2.6] - 2026-12-29

- Blocked reserved `metadata._protocol` key injection on `POST /v1/orders` to prevent EasyPay webhook protocol hijacking.
- Hardened TOTP replay guard, webhook dispatcher graceful drain, and CE/hosted checkout parity.

## [0.2.5] - 2026-12-29

- Upgraded chain & stablecoin SVG logos and added a compact checkout channel selector across 7 chains / 12 tokens.
- Added strict CSP headers, cross-day finance conversion alignment, and checkout channel selection race fixes.

## [0.2.4] - 2026-12-28

- Added rich bilingual (EN / ZH) Telegram alerts with hot-reloadable alert language and the Finance & Asset Dashboard (`/admin` analytics + CSV ledger export).
- Hardened self-hosted live monitoring (`deploy/live/scripts/monitor-metrics.sh`) with consecutive-failure debouncing.

## [0.2.3] - 2026-12-28

- Added Tron EVM-compatible JSON-RPC 100-address batch scanning (`eth_getLogs`) with automatic legacy TronGrid REST fallback.
- Upgraded `github.com/go-chi/chi/v5` to `v5.2.2` (`GO-2025-3770`), externalized `theme-init.js` for strict CSP, and split admin/checkout React hooks.

## [0.2.2] - 2026-12-27

- Added brand asset single-source-of-truth verifier (`scripts/brand-assets.mjs`), CI/deploy anti-drift guardrails, and monochrome/wordmark brand assets.
- Published 1C1G container and 251 public EVM RPC benchmark pages (`/benchmarks/`, `/about/`, `/.well-known/security.txt`).

## [0.2.1] - 2026-12-26

- Bounded SQLite WAL growth with periodic passive/truncate checkpoints and eliminated multi-tenant webhook head-of-line blocking via fair round-robin dispatching.
- Added multi-chain batch wallet creation in Admin Console and hardened Tron scanner polling.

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
