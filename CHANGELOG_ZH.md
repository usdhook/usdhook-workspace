# 更新日志（Changelog）

本文件记录 **USDHook** 开源非托管多链稳定币（USDT / USDC）支付网关的所有重要版本更新。

格式遵循 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) 规范，版本号严格遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

## [0.2.7] - 2026-12-30

面向生产上线前的安全加固、API 合约完善与合规文档对齐版本。

### 新增

- **订单查询链上元数据**：`GET /v1/orders/{order_id}` 接口新增最新未回滚的 `tx_hash`（链上交易哈希）与 `confirmations`（区块确认数）字段，方便商户系统直接展示链上核验进度（同步更新 `docs/API.md` 与 `docs/openapi.yaml`）。
- **官网双语合规与法律页面**：上线独立双语 `/terms/`（服务条款与可接受使用规范）与 `/privacy/`（隐私政策）页面，明确 100% 非托管零私钥边界与 AGPL-3.0 开源协议声明，并接入全站页脚与 `sitemap.xml`。

### 修复

- **停用商户收银台状态校验**：`buildCheckoutState` 在未支付订单上即时校验账户状态钩子（`tenantStatusChecker`），停用状态下的未付收银台链接会被立即拦截，同时保留已结算订单的历史回执查询。
- **波场（Tron）RPC 协议混配防护**：`tron.NewScanner` 启动时直接拦截混合配置的 JSON-RPC 与传统 REST 节点池，避免静默回退导致扫链行为不一致。
- **Webhook 静态本地 SSRF 防护**：`security.ValidateWebhookURL` 在配置阶段即静态拦截 `localhost`、`*.localhost`、`*.local` 与 `*.internal` 主机名，收紧内网探测攻击面。
- **API 版本与文档对齐**：`GET /v1/ping` 暴露 `v1.ServiceVersion`；修正官网首页易支付（EasyPay）PID 示例（应为 `API Key` 而非 `project_id`）；为各语言 SDK 示例的 Webhook 验签代码补充 ±300 秒防重放校验与等长缓冲区安全比较；全站文档与 `llms*.txt` 统一对齐 `v0.2.7`。

## [0.2.6] - 2026-12-29

收紧订单元数据安全边界，强化 2FA 防重放与 Webhook 优雅停机能力。

- 拦截 `POST /v1/orders` 中注入保留字段 `metadata._protocol` 的请求，防止易支付（EasyPay）Webhook 协议被劫持。
- 加固 TOTP 双重认证防重放机制、Webhook 投递器优雅排水（Graceful Drain）及自托管收银台体验一致性。

## [0.2.5] - 2026-12-29

全面升级 7 链 12 币种收银台视觉与紧凑选链交互，强化浏览器 CSP 安全策略。

- 升级全套公链与稳定币高清 SVG 图标，并为 7 条公链 / 12 种 USDT & USDC 通道新增紧凑型收银台选择器。
- 增加严格 CSP 安全响应头，对齐跨日财务统计汇率折算口径，修复收银台快速切换通道时的竞态问题。

## [0.2.4] - 2026-12-28

上线财务与资产总览看板及双语 Telegram 实时通知，提升商户对账与运维效率。

- 新增中英文双语富文本 Telegram 实时告警（支持热重载通知语言），并上线管理后台 `/admin` 财务与资产数据看板（支持一键导出 CSV 账本）。
- 强化自托管生产监控脚本（`deploy/live/scripts/monitor-metrics.sh`），加入连续失败防抖动机制，减少偶发网络抖动误报。

## [0.2.3] - 2026-12-28

大幅提升波场（Tron）高并发扫链吞吐，完成依赖安全升级与前端架构拆分。

- 新增波场（Tron）EVM 兼容 JSON-RPC 百地址批量扫描（`eth_getLogs`），并支持异常时自动平滑回退至传统 TronGrid REST 接口。
- 升级 `github.com/go-chi/chi/v5` 至 `v5.2.2`（修复 `GO-2025-3770`），外置 `theme-init.js` 以满足严格 CSP 策略，拆分管理后台与收银台 React Hooks。

## [0.2.2] - 2026-12-27

上线 1C1G 压测与 251 个公共 EVM RPC 实测基准报告，建立品牌资产防漂移门禁。

- 新增品牌资产单一真相源校验脚本（`scripts/brand-assets.mjs`）、CI/发布防漂移门禁以及单色/字标品牌素材包。
- 在官网发布 1C1G 低配容器全链路压测报告与 251 个公共 EVM RPC 严选基准页（`/benchmarks/`、`/about/` 与 `/.well-known/security.txt`）。

## [0.2.1] - 2026-12-26

优化 SQLite WAL 存储体积控制与多项目 Webhook 公平调度，提升长期运行稳定性。

- 引入周期性 SQLite WAL 被动/截断检查点控制磁盘膨胀，通过轮询公平调度消除多项目 Webhook 队头阻塞问题。
- 管理后台新增多链批量创建收款钱包功能，并加固波场（Tron）扫链器轮询容错。

## [0.2.0] - 2026-12-25

正式发布零依赖 WooCommerce 与 WHMCS 官方收款插件、API 法币核验增强及浅色优先 UI 全面重构。

### 新增

- **官方零依赖网店收款插件（`v1.0.0`）**：
  - **WooCommerce 收款插件（`plugins/usdhook-woocommerce/`，GPL-2.0+）**：纯 WordPress 原生 `wp_remote_request` 实现，完整声明兼容 WooCommerce **Checkout Blocks（区块结账）** 与 **HPOS（高性能订单表）**，支持通过 `GET /v1/project` 一键测试连接、活跃收银台复用、过期安全重试及严格法币金额核验 Webhook。
  - **WHMCS 收款网关模块（`plugins/usdhook-whmcs/`，MIT）**：原生 PHP cURL + Capsule 编写，适配 **WHMCS 8.x 与 9.x**，支持两阶段收银台拉起、基于锁定法币金额的 `addInvoicePayment()` 严格入账及带网关日志告警的 Webhook 验签。
  - 配套自动化 PHP 插件测试套件（`plugins/tests/run_plugin_tests.php`）、确定性 ZIP 打包脚本（`scripts/package-plugins.mjs`）及 GitHub Releases 官方插件安装包自动发布（`usdhook-woocommerce-1.0.0.zip`、`usdhook-whmcs-1.0.0.zip`）。
- **REST API 与 Webhook 法币金额核验**：
  - 新增 HMAC 鉴权的 `GET /v1/project` 自检接口，返回 `project_id`、`project_name`、`checkout_base_url` 及已启用的 `available_channels`。
  - 在 v1 API 响应与出站 Webhook 载荷中透出 `merchant_order_id`、`fiat_currency` 与 `fiat_amount`（同步更新 `docs/API.md`、`docs/openapi.yaml`），便于商户端进行严格的法币金额交叉校验。
- **官网部署与 GEO 工程化工具**：
  - 新增隔离式 Cloudflare Pages 静态部署脚本（`scripts/deploy-website-cf.mjs`），内置发布前 JSON-LD / Canonical / 品牌防漂移门禁以及 CSS/JS 内容哈希防缓存。

### 优化与变更

- **管理后台、收银台与官网视觉重构**：
  - 统一升级为浅色优先（Light-First）设计语言与中性深灰暗色模式，模块化拆分管理后台弹窗与控制器，扩展收银台多语言支持。
- **Docker 多架构镜像构建稳定性**：
  - 将 `Dockerfile` 与 `deploy/demo/Dockerfile.faucet` 切换为 `BUILDPLATFORM` 交叉编译，彻底解决 QEMU 构建 `linux/arm64` 镜像时的卡死问题。

### 修复

- 补充 `deploy/demo/Dockerfile.faucet` 中的 `pkg/` 复制步骤，修复测试水龙头镜像构建时的 `pkg/chain` 依赖报错。
- 通过内容哈希资源暂存与 `/assets/*` 缓存头优化，解决 Cloudflare Pages 上静态 CSS/JS 缓存滞后问题。

## [0.1.0] - 2026-12-18

USDHook 首个公开开源版本发布 —— 自托管、100% 非托管、0% 交易抽成的多链稳定币（USDT / USDC）支付网关。

### 新增

- **多链稳定币收款支持（7 条公链，12 个代币合约）**：
  - Tron（`TRC-20` USDT）
  - Solana（`SPL` USDC、USDT）
  - BNB Smart Chain（`BEP-20` USDT、USDC）
  - Base（`ERC-20` USDC）
  - Ethereum（`ERC-20` USDT、USDC）
  - Polygon PoS（`ERC-20` USDC、USDT0）
  - Arbitrum One（`ERC-20` USDC、USDT0）
- **100% 非托管结算引擎**：
  - 仅监听商户自有观察钱包地址，零私钥存储、零资金托管。
  - 基于 SQLite 局部唯一索引（`idx_orders_active_fingerprint`）的无碰撞随机小数位金额指纹匹配。
  - 内置区块链分叉重组（Reorg）回滚防护、可配置超时迟到付款宽限期以及孤儿交易账本一键关联补单。
- **单二进制与超低内存架构**：
  - 纯 Go（`CGO_ENABLED=0`）静态单二进制文件，内置 `modernc.org/sqlite`（WAL 模式 + 读写池分离）与嵌入式 Vite React 前端（`embed.FS`）。
  - 提供多架构预编译 Docker 镜像（`linux/amd64`、`linux/arm64`）以及一条命令自动申请 HTTPS 证书的 Caddy 配置（`--profile caddy`）。
- **收银台与管理后台**：
  - 中英双语托管收银台，支持 SSE 实时到账推送、收款二维码以及 MetaMask / OKX / TronLink 钱包直连支付。
  - 内置管理后台，提供首次初始化向导、TOTP 双重认证、CSRF 防护的 HttpOnly 会话、实时扫链器健康状态面板与 AES-256-GCM 密钥加密存储。
- **开发者与发卡系统集成**：
  - 提供 HMAC-SHA256 签名鉴权的 REST API（`/v1/*`）与事务型 Outbox 可靠 Webhook（支持指数退避重试与防 DNS 重绑定 SSRF 保护）。
  - 原生内置易支付（EasyPay）兼容协议层（`/easypay/submit.php` 与 `/easypay/mapi.php`），独立可轮换 MD5 密钥，开箱对接独角数卡（Dujiaoka）、V2Board、XBoard。
  - 提供 Node.js、Python、Go 与 PHP 零依赖 SDK 接入示例。
- **本地 Foundry Anvil 全真沙盒**：
  - 提供 `docker-compose.test.yml` 一键拉起本地 Anvil EVM 节点（`:8545`）、主网合约地址 MockERC20 注入以及支持一键模拟分叉重组的可视化水龙头（`:8546`）。
