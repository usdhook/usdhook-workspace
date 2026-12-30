# 易支付（EasyPay）分系统实战接入指南（简体中文）

USDHook 原生兼容标准 **易支付（`submit.php` / `mapi.php`）** 协议，可直接零改动接入 **独角数卡（Dujiaoka）**、**V2Board**、**XBoard** 及任何支持易支付的发卡/电商系统——**0% 手续费，100% 非托管资金直达自有钱包**。

---

## 1. 前置准备：在 USDHook 后台获取易支付凭证

1. 登录 USDHook 管理后台（如 `https://pay.yourdomain.com/admin`）。
2. 进入 **商户项目（Projects） → 新建项目**：
   * 勾选 **启用易支付协议兼容层（Enable EasyPay）**。
   * 妥善保存弹窗中仅展示一次的凭证（若遗忘，可在项目列表点击 **轮换密钥** 重新生成）：
     * **`API Key`（`uh_live_...`）** → 对应易支付的 **商户 ID（`PID`）**
     * **`EasyPay Secret`** → 对应易支付的 **商户密钥（`Key`）**（与 v1 HMAC `API Secret` 物理隔离，泄露或轮换互不影响）
3. 进入 **观察钱包（Wallets） → 添加钱包**，至少添加一个已启用的只读收款公钥地址（例如 Tron `USDT`、BSC `USDT`、Base `USDC`、Polygon `USDT0/USDC`）。
4. 确认至少一条对应公链在 **公链配置（Chains）** 中处于开启状态且 RPC 探活正常。

### `type` 参数自动映射规则

| 上游传入 `type` 值 | USDHook 收银台行为 |
| :--- | :--- |
| `usdt`、`usdt_trc20`、`trc20` | 自动锁定 Tron（TRC-20 `USDT`） |
| `usdt_bsc`、`bep20` | 自动锁定 BNB Smart Chain（BEP-20 `USDT`） |
| `usdc_base` | 自动锁定 Base（ERC-20 `USDC`） |
| `usdc_sol`、`usdc_solana` | 自动锁定 Solana（SPL `USDC`） |
| `usdt_sol`、`usdt_solana` | 自动锁定 Solana（SPL `USDT`） |
| *留空或其他常见值（如 `alipay` / `wxpay` / `qqpay`）* | 打开托管收银台，由买家自选你在后台已启用的任意公链与稳定币 |

> **小技巧**：很多旧版发卡/面板插件的易支付驱动只允许在下拉框中选择 `alipay` 或 `wxpay`。直接选任意一项即可，USDHook 收到非加密 `type` 时会自动进入**多链自由选择收银台**，无需魔改发卡站源码。

---

## 2. 分系统后台配置实战

### 2.1 独角数卡（Dujiaoka）

1. 登录独角数卡管理后台，进入 **配置 → 支付配置**。
2. 找到自带的 **易支付** 支付通道（如「彩虹易支付 / 支付宝易支付 / 微信易支付」均可复用），点击 **编辑**：

| 独角数卡后台字段 | 推荐填写值 | 说明 |
| :--- | :--- | :--- |
| **支付名称** | `USDT / USDC（多链直付）` | 展示在下单页的支付按钮名称 |
| **支付标识（`pay_check`）** | 保持原通道标识（如 `epay` / `ylpay`） | 请勿随意修改已有路由标识 |
| **商户 ID（`merchant_id`）** | `uh_live_xxxxxxxx...` | 填 USDHook 项目的 **`API Key`** |
| **商户密钥（`merchant_pem`）** | `<你的 EasyPay Secret>` | 填 **`EasyPay Secret`**，**切勿填 `API Secret`** |
| **网关地址（`merchant_key` / URL）** | `https://pay.yourdomain.com/easypay/submit.php` | 独角数卡部分版本直接拼接参数到该地址；若你的版本在代码中已自动拼 `/submit.php`，请去掉末尾 `submit.php` 改为 `https://pay.yourdomain.com/easypay/` |
| **支付场景** | `通用（PC + 移动端）` | USDHook 收银台自适应桌面端与手机端 |
| **状态** | `开启` | 保存后前台立即可见 |

3. **独角数卡避坑提示**：
   * 确认独角数卡 `.env` 中的 `APP_URL` 是 **`https://`** 公网域名（且 `ADMIN_HTTPS=true`）。如果 `APP_URL` 仍是 `http://`，独角数卡拼出来的 `notify_url` 会被 USDHook 默认的 SSRF/HTTPS 安全策略拦截（返回 `400`）。
   * 独角数卡下单后若买家在收银台切换公链，最终金额由 USDHook 按当前汇率与金额指纹精确核算，回调给独角数卡的 `money` 始终与原法币订单金额一致，确保自动发货校验通过。

---

### 2.2 V2Board

1. 登录 V2Board 管理后台，进入 **系统配置 → 支付配置 → 添加支付方式**。
2. 接口文件选择 **`EPay`**，按如下填写：

| V2Board 后台字段 | 推荐填写值 | 说明 |
| :--- | :--- | :--- |
| **显示名称** | `USDT / USDC 稳定币支付` | 用户在充值/购买订阅页看到的名称 |
| **接口文件** | `EPay` | V2Board 内置标准易支付驱动 |
| **URL** | `https://pay.yourdomain.com/easypay/` | V2Board `EPay` 驱动会自动拼接 `submit.php`（注意保留末尾斜杠 `/`） |
| **PID** | `uh_live_xxxxxxxx...` | 填 USDHook 项目的 **`API Key`** |
| **KEY** | `<你的 EasyPay Secret>` | 填项目的 **`EasyPay Secret`** |
| **自定义通知域名（可选）** | `https://panel.yourdomain.com` | 若面板挂在 CDN/反代后导致自动生成的回调域名不对，建议显式填写 `https://` 真实面板域名 |

3. **V2Board 避坑提示**：
   * **确认队列进程运行**：V2Board 收到易支付回调后会通过 Laravel Queue / Horizon 异步开通套餐。若 USDHook 后台显示回调 `200 success` 但用户套餐未到账，请检查 `php artisan horizon` 进程是否存活。
   * **不要把 URL 填成 `submit.php` 结尾**：V2Board 原生 `EPay.php` 会拼接 `submit.php`，多写会导致请求路径变成 `/easypay/submit.php/submit.php` 返回 `404`。

---

### 2.3 XBoard

1. 登录 XBoard 管理后台，进入 **支付配置 → 添加支付方式**。
2. 支付接口选择 **`EPay`**，配置字段如下：

| XBoard 后台字段 | 推荐填写值 | 说明 |
| :--- | :--- | :--- |
| **名称** | `USDT / USDC（多链 0 手续费）` | 前台结账页显示名称 |
| **接口** | `EPay` | 内置易支付适配器 |
| **接口地址（URL）** | `https://pay.yourdomain.com/easypay/` | XBoard 默认在 `URL` 后拼接 `submit.php`（请以你的版本为准，若跳转到 404 请检查是否重复拼接了 `submit.php`） |
| **商户 ID（PID）** | `uh_live_xxxxxxxx...` | USDHook 项目的 **`API Key`** |
| **商户密钥（KEY）** | `<你的 EasyPay Secret>` | USDHook 项目的 **`EasyPay Secret`** |
| **自定义通知域名（Notify Domain）** | `https://panel.yourdomain.com` | **强烈建议显式填写 `https://` 域名** |

3. **XBoard 避坑提示**：
   * **Octane / Swoole + Nginx 反代协议头**：XBoard 常运行在 Docker + Nginx/Caddy 反代后。若反代未透传 `X-Forwarded-Proto: https`，XBoard 自动生成的 `notify_url` 可能退化为 `http://...`，触发 USDHook 拒收。直接在 XBoard 支付配置中填入 `https://` 开头的 **自定义通知域名** 是最稳妥的解法。
   * **图标与手续费设置**：USDHook 不收取任何通道抽成，XBoard 的百分比/固定手续费字段可保持为 `0`。

---

## 3. 汇率配置与防汇损策略（`RATE_MARKUP_BPS` / 固定汇率）

易支付请求默认计价币种为 **`CNY`**（除非显式传入 `currency=USD` 等参数）。由于公开外汇中间价通常低于 USDT 场外（OTC）实际兑换价格，若不配置上浮或固定汇率，商户可能会承担 1%～2% 的汇率差。

请在 USDHook 部署目录的 `.env` 文件中按业务习惯二选一配置，修改后执行 `docker compose up -d` 生效：

```env
# 方案 A（推荐）：在实时外汇牌价基础上统一上浮（单位：bps，100 bps = 1%）
# 示例：上浮 2%（200 bps），若实时牌价为 7.15，则按 7.15 * 1.02 = 7.293 折算 USDT/USDC
RATE_MARKUP_BPS=200

# 方案 B：锁定固定汇率（完全不随外部汇率源波动，适合需要稳定标价的发卡站）
# 示例：固定 1 USD(T/C) = 7.30 CNY，可同时配置多个币种（逗号分隔）
# RATE_FIXED_OVERRIDES=CNY=7.30,EUR=0.92
```

* **生效优先级**：`RATE_FIXED_OVERRIDES` 中指定的币种优先使用固定汇率；未在固定表中的币种使用实时汇率 + `RATE_MARKUP_BPS` 上浮。
* **零汇损自查**：配置完成后，先在发卡站创建一笔 ¥10 或 ¥100 的测试订单，核对 USDHook 收银台换算出的 USDT 金额是否符合预期。

---

## 4. 异步回调（`notify_url`）机制与排障清单

当链上转账达到目标公链所需确认数后，USDHook 会通过事务发件箱自动向 `notify_url` 发起标准易支付 **`GET`** 回调请求：

* **回调参数**：`pid`、`trade_no`、`out_trade_no`、`type`、`name`、`money`、`trade_status=TRADE_SUCCESS`、`param`（如建单时传入）、`sign`、`sign_type=MD5`。
* **成功判定**：你的发卡/面板回调接口返回 HTTP `200` 且响应体包含 `success`（不区分大小写）即判定投递成功。
* **失败重试与重发**：投递失败会按指数退避自动重试；你也可以随时在 USDHook 管理后台 **回调日志（Webhooks）** 中查看具体 HTTP 状态码与响应体，修复后点击 **重新投递（Replay）** 一键补发。

### 常见报错与避坑速查表

| 现象 / 报错信息 | 常见原因 | 解决方案 |
| :--- | :--- | :--- |
| `easypay not enabled for this merchant` | 项目未开启易支付开关，或 `pid` 填错 | 到 USDHook 后台 **商户项目** 开启易支付，确认 `pid` 填的是 `uh_live_...` 格式的 **`API Key`**（不是项目名称） |
| `invalid md5 signature` | 密钥填错或两端存在前后空格 | 确认填入的是 **`EasyPay Secret`**（不是 `API Secret` 或 `Webhook Secret`），重新复制并去除首尾空格 |
| `400 Bad Request`（提示 `notify_url` 无效或被拦截） | 生产环境默认 `WEBHOOK_ALLOW_HTTP=false` 且开启 SSRF 防护，拒绝 `http://`、本机或内网 IP | 确保发卡站/面板使用 `https://` 公网域名，并在反代配置 `X-Forwarded-Proto: https` 或填写自定义通知域名 |
| 回调日志显示 `403` / `503`（Cloudflare 拦截） | 发卡站开启了 Cloudflare Bot Fight / 5 秒盾，拦截了 USDHook 服务器发出的 `GET` 回调 | 在 Cloudflare WAF 中为回调路径（如 `/payment/notify/*` 或 `/api/v1/guest/payment/notify/*`）添加放行规则（Skip Challenge） |
| 下单跳转提示 `404 Not Found` | 网关地址重复拼接或缺少 `submit.php` | 独角数卡一般填 `.../easypay/submit.php`；V2Board / XBoard 一般填 `.../easypay/`，查看浏览器跳转后的实际 URL 即可一眼定位 |
| 用户已链上付款但原订单已过期 | 买家在倒计时结束后才发出转账，或少转/错转小数尾数 | 打开 USDHook 后台 **孤儿交易（Orphans）** 页面核对链上 `TxHash`，点击 **一键绑定补单** 即可自动补发易支付回调发货 |
