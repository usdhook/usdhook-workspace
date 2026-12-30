<p align="center">
  <img src="./docs/images/usdhook-logo-rounded.svg" alt="USDHook Logo" width="84" height="84" />
</p>

<h1 align="center">USDHook</h1>

<p align="center">
  <strong>开源、自托管、100% 非托管多链稳定币（USDT / USDC）支付网关</strong><br/>
  0% 交易抽成 · 永不触碰私钥 · 单二进制 + SQLite · 1 条命令 Docker 部署
</p>

<p align="center">
  <a href="https://demo.usdhook.com"><strong>在线体验 Live Demo</strong></a> ·
  <a href="https://usdhook.com/zh/">官方网站</a> ·
  <a href="https://console.usdhook.com">Cloud 免费公测版</a> ·
  <a href="https://usdhook.com/llms.txt">llms.txt</a> ·
  <a href="./README.md">English</a> | 简体中文
</p>

> **USDHook** 是一款采用 AGPL-3.0 协议的开源、自托管、100% 非托管多链稳定币（USDT / USDC）支付网关与 Webhook 引擎（纯 Go 单二进制 + SQLite WAL，空载仅 ~7.4 MiB 内存）。原生支持 Tron、Solana、BSC、Base、Ethereum、Polygon、Arbitrum 7 条链，零私钥存储、0% 交易抽成，内置防分叉回滚、孤儿补单、易支付兼容及官方 WooCommerce / WHMCS 插件，并同步开放限额免费公测的免服务器托管版（USDHook Cloud Beta）。
>
> **想免服务器先快速体验？** 可试用 **[USDHook Cloud（Free Public Beta 免费限额公测）](https://console.usdhook.com)** 搭配官方网店插件或易支付快速试跑；关键生产业务建议优先使用下方开源自托管版。

---

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <strong>多链托管收银台（SSE 实时监听 + 钱包直连）</strong><br/>
      <img src="./docs/images/checkout.png" alt="USDHook 托管收银台" width="100%" />
    </td>
    <td align="center" width="50%">
      <strong>管理后台与公链扫块健康监控</strong><br/>
      <img src="./docs/images/admin-overview.png" alt="USDHook 管理后台" width="100%" />
    </td>
  </tr>
</table>

---

## 为什么选择 USDHook？

资金**直接从付款人钱包进入你自己的钱包地址**。USDHook 不生成托管钱包、不保存任何私钥、不做资金归集、不收取任何比例抽成。

| 特性 | USDHook（开源） | EPUSDT（开源） | 独角支付（闭源） | NOWPayments（托管） | BTCPay Server |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **托管模式** | 100% 非托管直达（只读） | 非托管（只读） | 非托管 | 托管（0.5%+ 抽成） | 非托管 |
| **交易手续费** | **0%** | 0% | 0%（付费 SaaS / 自托管月付） | 0.5% – 1% | 0% |
| **多链 USDT/USDC** | Tron、Solana、BSC、Base、Ethereum、Polygon、Arbitrum | 以 TRC-20 USDT 为主 | 支持 | 支持 | 偏重 BTC/闪电网络 |
| **部署门槛** | 单 Go 二进制 + SQLite（`~7.4 MiB` 空载 · `1C1G` 实测 `290 QPS` / `500 SSE`） | Go + MySQL + Redis 多组件 | 闭源付费 | 仅 SaaS | 需重型全节点 |
| **防分叉与错转兜底** | 内置 Reorg 回滚保护 + 孤儿交易一键补单 | 基础监听（无孤儿台账） | 部分支持 | 托管处理 | 内置（BTC） |
| **网店插件与易支付** | 官方 WooCommerce v1.0.0、WHMCS v1.0.0、原生易支付 | 自有协议（需独立插件） | 易支付 | 托管插件 | WooCommerce / WHMCS（BTC） |
| **本地沙盒/水龙头** | Foundry Anvil（`:8545`）+ Web 水龙头（`:8546`） | 无 | 无 | 沙盒 API | Regtest |

### 1C1G 极限压测实测数据（Go + SQLite WAL 核心引擎）

在严格限制 **`1.0 CPU / 1024 MiB RAM / 0 Swap`** 的 Docker 容器中实测（本地 EVM 模拟链，全程 **0 次 `SQLITE_BUSY`**、**0 次 OOM**、峰值内存 `384.5 MiB`）：

| 测试项目 | 1C1G 实测结果 | 说明 |
| :--- | :--- | :--- |
| **混合 API 压测**（70% 建单 / 20% 查单 / 10% 收银台） | 峰值 **290.2 QPS**（`P50 9.0ms` / `P95 98.4ms`） | 10–150 并发累计完成 `30,976` 次请求，0 报错、0 锁库 |
| **收银台实时 SSE 长连接**（`/v1/checkout/{token}/events`） | **500 并发长连接**（`0` 断连） | `OrderHub` 事件推送，500 连接仅增 `~20 MiB` 内存、CPU `<4%` |
| **Webhook 异步回调引擎**（含 HMAC-SHA256 签名） | **639.8 条/秒**（`1,000/1,000` 验签通过） | 公平轮询队列隔离 3 秒慢端，健康商户维持 `605.9 条/秒` |
| **链上扫块与结算闭环**（300 单 / 50 地址） | **100% 准确率**（`0` 块延迟） | 覆盖正常支付、多付聚合、链重组回滚、少付孤儿单隔离 |

> *说明：真实公网 VPS 吞吐还会受廉价硬盘 IOPS 与外部 RPC 延迟影响，1C1G 生产环境建议按 `80–120 QPS` 与 `300–500` 同时在线买家规划余量。*

### 适用边界（什么场景不适合使用 USDHook？）

USDHook 专注于轻量、零私钥、直达商户钱包的多链稳定币收款。如果你的业务需要以下能力，建议选择其他方案：

- **信用卡 / 借记卡或法币清算通道**：USDHook 仅监听链上 USDT / USDC 转账，不支持 Visa/Mastercard、支付宝/微信或法币银行自动结汇。
- **比特币（BTC）或闪电网络（Lightning）**：USDHook 不支持 BTC 与闪电网络；如需原生比特币收款，推荐使用 **BTCPay Server**。
- **托管钱包或资金自动归集**：USDHook 严格遵循只读观察原则，绝不生成托管钱包、不保存私钥，也不提供多地址自动归集功能。
- **法币承兑、代扣税或合规牌照代理**：USDHook 是开源链上事件监听软件，商户需自行遵守所在司法辖区的财务与合规要求。

---

## 文档导航

* **[生产部署与运维手册（中文）](./docs/DEPLOYMENT_ZH.md)** · [English](./docs/DEPLOYMENT.md) — 预构建镜像一键部署、Caddy 自动 HTTPS + SSE、密码重置、2FA、汇率加点与备份
* **[易支付（EasyPay）接入指南（中文）](./docs/EASYPAY_ZH.md)** · [English](./docs/EASYPAY.md) — 独角数卡 / V2Board / XBoard 零改动对接配置
* **[REST API 与 Webhook 文档](./docs/API.md)** · **[OpenAPI 3.1 规范](./docs/openapi.yaml)** — HMAC-SHA256 签名算法、下单/查单接口、SSE 推送、Webhook 验签与指数退避重试
* **[网店官方插件](./plugins/)** — **[WooCommerce 生产版插件（HPOS + Checkout Blocks，GPLv2+）](./plugins/usdhook-woocommerce/)** · **[WHMCS 8.x/9.x 原生网关模块（MIT）](./plugins/usdhook-whmcs/)** — 运行 `node scripts/package-plugins.mjs` 一键打包 `.zip`
* **[零依赖 SDK 与机器人示例](./examples/)** — [Telegram Bot](./examples/telegram-bot/) · [Cloudflare Worker](./examples/cloudflare-worker/) · [Node.js](./examples/nodejs/index.mjs) · [Python](./examples/python/client.py) · [Go](./examples/go/main.go) · [PHP](./examples/php/client.php)
* **[安全披露策略](./SECURITY.md)** · **[贡献指南](./CONTRIBUTING.md)** · **[更新日志](./CHANGELOG.md)**

---

## 3 分钟本地沙盒体验（基于 Foundry Anvil 真实本地 EVM 链）

> **不想在本地启动 Docker？** 直接访问官方 **[在线 Live Demo 沙盒](https://demo.usdhook.com)**（免钱包、免登录、内置真实 Foundry Anvil 私有链与 Webhook 实时验签，每 6 小时自动重置）。

想在本地零成本完整体验 **下单 → 真实 ERC-20 转账（水龙头或 MetaMask 钱包直连）→ 收银台 SSE 实时跳绿 → 真 Reorg 回滚 → Webhook 回调**？

`docker-compose.test.yml` 内置了 **Foundry `anvil`** 本地真实 EVM 节点（`:8545`，Chain ID `8453`），启动时会自动将 [MockERC20.sol](./sandbox/src/MockERC20.sol) 注入到真实的 Base USDC / BSC USDT 合约地址并铸造 100 万测试币，同时启动可视化 Web 水龙头（`:8546`）：

```bash
git clone https://github.com/usdhook/usdhook-workspace.git
cd usdhook-workspace
docker compose -f docker-compose.test.yml up dev
```

1. 打开 **`http://localhost:8080/admin`** 完成初始化，创建项目，并添加一个观察钱包（例如选择 `base` / `USDC`，填入任意 `0x...` 地址如 `0x1111111111111111111111111111111111111111`）。
2. 在后台点击 **创建测试订单**，打开生成的收银台链接。
3. 任选以下一种方式付款：
   * **一键 Web 水龙头**：打开 **`http://localhost:8546`**，粘贴收银台地址和含指纹精确金额，点击 **Broadcast ERC-20 Transfer**，再点击 **Mine 20 Blocks** 加速确认。
   * **真实 MetaMask / OKX 钱包直连**：在钱包中添加自定义网络（`RPC: http://localhost:8545`，`Chain ID: 8453`），导入 `:8546` 页面显示的 Anvil 预充值测试私钥，即可直接在收银台点击 **连接钱包支付** 弹窗签名！
4. 观察收银台页面通过 SSE 实时变为“支付已完成”！你也可以在 `:8546` 点击 **Trigger Real Reorg (`evm_revert`)** 测试真实链重组回滚保护。

---

## 快速部署（Docker Compose，默认预构建镜像）

`docker-compose.yml` 默认直接拉取多架构预构建镜像（`1C1G VPS` 免编译），并内置可选的 Caddy 自动 HTTPS 模板：

```bash
git clone https://github.com/usdhook/usdhook-workspace.git
cd usdhook-workspace
cp .env.example .env
# 1. 生成主密钥：docker compose run --rm usdhook gen-key
#    填入 .env 的 APP_MASTER_KEY，并设置 APP_BASE_URL（如 https://pay.yourdomain.com）
# 2. 启动服务（如希望自带 Caddy 自动 HTTPS + 关闭 SSE 缓冲，加 --profile caddy）：
docker compose up -d
# 或一键自带 HTTPS：
# docker compose --profile caddy up -d
```

1. 访问 `http://localhost:8080/admin`（或你的域名 `/admin`）完成**首次管理员初始化**（支持中英双语切换与 TOTP 2FA）。
2. 创建一个**项目（Project）**，妥善保存 `api_key`、`api_secret`、`webhook_secret`（如勾选易支付则同步保存 `easypay_secret`；遗忘可随时在后台轮换）。
3. 添加你的**只读收款公钥地址**（支持 Tron `USDT`、Solana `USDC`/`USDT`、BSC `USDT`/`USDC`、Base `USDC`、Ethereum / Polygon / Arbitrum `USDT`/`USDC`）。
4. 正式上线前请阅读 [生产部署与运维手册（中文）](./docs/DEPLOYMENT_ZH.md)，按需配置 `RATE_MARKUP_BPS` / `RATE_FIXED_OVERRIDES` 汇率策略、`TRON_API_KEY` 与定时备份。

> **通过纯 HTTP（如 `http://<VPS-IP>:8080/admin`）先试用？** 请确保 `.env` 中 `SESSION_COOKIE_SECURE=false`；配置好 HTTPS 后再改回 `true`。

---

## 本地源码开发

```bash
# 1. 构建内嵌前端 SPA
cd web && npm install && npm run build && cd ..

# 2. 运行 Go 单元测试与 E2E Reorg/Outbox 测试
go test -v ./...

# 3. 编译纯 Go 静态单二进制（启动时自动读取当前目录的 .env）
CGO_ENABLED=0 go build -o usdhook ./cmd/server
cp .env.example .env
./usdhook serve
```

---

## 支持的公链与默认确认数

USDHook 开箱原生支持 **7 条公链（共 12 个稳定币合约）**，默认确认块数与防分叉回溯深度定义于 [pkg/chain/registry.go](./pkg/chain/registry.go)：

| 公链 | 代币标准 | 支持稳定币 | 默认确认数 | Reorg 回溯深度 |
| :--- | :--- | :--- | :---: | :---: |
| **Tron** | TRC-20 | `USDT` | 19 块 | 20 块 |
| **Solana** | SPL | `USDC`, `USDT` | 32 块（finalized） | 64 块 |
| **BNB Smart Chain** | BEP-20 (`56`) | `USDT`, `USDC` | 15 块 | 20 块 |
| **Base** | ERC-20 (`8453`) | `USDC` | 20 块 | 30 块 |
| **Ethereum** | ERC-20 (`1`) | `USDT`, `USDC` | 12 块 | 12 块 |
| **Polygon PoS** | ERC-20 (`137`) | `USDC`, `USDT0` (`USDT`) | 20 块 | 64 块 |
| **Arbitrum One** | ERC-20 (`42161`) | `USDC`, `USDT0` (`USDT`) | 12 块 | 20 块 |

---

## 常见问题 FAQ

### USDHook 会保存私钥或托管商户资金吗？

不会。USDHook 采用 100% 非托管只读观察架构，商户只需在后台填写公开收款地址（冷钱包、硬件钱包、多签钱包或交易所充值地址）。客户支付的 USDT 与 USDC 直接在链上转入商户钱包，USDHook 仅通过多节点 RPC 读取链上转账事件并派发签名 Webhook，即便服务器遭入侵也无任何私钥可被窃取。

### 同一个钱包地址同时有多个客户付款，USDHook 如何准确区分订单？

USDHook 会为每个活跃订单分配唯一的 4 位随机小数金额指纹（例如 `19.9376 USDT`），并在 SQLite 数据库层通过部分唯一索引（`idx_orders_active_fingerprint`）强制杜绝同链同地址的金额冲突。无需维护复杂的 HD 派生钱包或托管助记词，单个公开地址即可稳定承载高并发收款。

### 客户从交易所提币扣了手续费导致少付，或订单过期后才到账怎么办？

托管收银台会醒目提醒付款人确保实际到账金额与页面金额（含小数尾数）完全一致，并建议优先使用自托管钱包直连支付。若仍出现交易所扣费少转、精度截断或宽限期迟到入账，资金绝不会丢失——系统会自动将其归入后台「孤儿交易台账」，管理员核对哈希后可一键绑定到原订单并补发回调。

### 商业网站或 SaaS 通过 API、Webhook 或易支付接入 USDHook，需要开源自己的代码吗？

不需要。你的商业网站、SaaS、发卡站或机器人通过 HTTP REST API（`/v1/orders`、`/v1/project`）、接收 HMAC-SHA256 Webhook 或对接 `/easypay/submit.php` 调用 USDHook，不构成衍生作品，不会触发 AGPL-3.0 传染。仅当你修改并分发或对外托管 USDHook 服务端程序本身时，才需按 AGPL-3.0 开源修改部分。

### USDHook 开箱支持哪些网店插件与发卡/面板系统？

USDHook v0.2.7 官方自带零依赖 PHP 插件：**WooCommerce v1.0.0**（完整兼容 Checkout Blocks 与 HPOS，GPL-2.0+）和 **WHMCS v1.0.0**（支持 8.x/9.x，MIT），可直接从 GitHub Releases 下载安装包。同时原生兼容易支付协议，零改动对接独角数卡、V2Board、XBoard，并提供 Node.js、Python、Go、PHP 与 Cloudflare Worker 示例。

### 我应该选择开源自托管版，还是 USDHook Cloud 免费公测版？

对于生产环境、开发者或关键营收业务，优先推荐使用 **USDHook 开源自托管版（CE）**——一条 Docker 命令即可在 1C1G VPS 上以 ~7.4 MiB 空载内存稳定运行且零平台依赖。如果你是非技术站长、想免买服务器先快速试跑官方插件或易支付对接，可使用限额免费的 **[USDHook Cloud（Free Public Beta）](https://console.usdhook.com)**。

---

## 公开路线图（Roadmap）

* **`v0.2.7`（当前版本）**：7 条链 / 12 种稳定币合约（含 Tron JSON-RPC 百地址批量扫链）、纯 Go 单二进制 + SQLite WAL、防分叉回滚、孤儿补单、财务资产看板与 CSV 对账导出、中英双语 Telegram 告警、Prometheus `/metrics`、OpenAPI 3.1 规范、`GET /v1/project` 与法币核验 Webhook、原生兼容易支付、官方 **WooCommerce v1.0.0**（HPOS + Checkout Blocks）与 **WHMCS v1.0.0**（8.x/9.x）插件、Cloudflare Worker 验签工具、Telegram Bot 模板、Foundry Anvil 本地沙盒。
* **后续规划**：无代码收款链接（Payment Links）、多币种财务对账报表、只读 xPub HD 地址派生、更多 L2 与稳定币网络支持。

---

## 开源协议（AGPL-3.0）与商业授权

本项目采用 **AGPL-3.0** 协议开源，详见 [LICENSE](./LICENSE)。

* **商业网站/SaaS/机器人通过 REST API、Webhook 或易支付协议接入 USDHook，需要开源我自己的业务代码吗？**
  **不需要。** 通过 HTTP API 调用或接收 Webhook 不构成衍生作品，不触发 AGPL 传染。只有当你修改并分发/对外托管 USDHook 服务端程序本身时，才需要遵循 AGPL-3.0 开源你的修改。
* **商业授权与企业级支持**：
  如需去除 AGPL-3.0 限制进行闭源二次开发/白标嵌入，或需要企业级定制部署与技术支持，欢迎前往 [GitHub Discussions](https://github.com/usdhook/usdhook-workspace/discussions) 联系我们。

## 免责声明

USDHook 仅为开源区块链事件监听与通知软件，不托管用户资金、不处理法币结算、不构成资金传输服务。使用者需自行确保符合所在司法管辖区的法律法规。
