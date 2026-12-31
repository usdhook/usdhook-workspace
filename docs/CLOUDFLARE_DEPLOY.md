# Cloudflare Pages 官网发布说明（USDHook）

本仓库已内置配置化自动发布脚本 [`scripts/deploy-website-cf.mjs`](../scripts/deploy-website-cf.mjs)（基于 `npx wrangler` + `CLOUDFLARE_API_TOKEN`），无需全局 `wrangler login`，直接通过本地 `.env.deploy` 完成安全/SEO 门禁校验与多账号隔离发布。

| 目标 | 源码目录 | 实际上传内容 | Pages 项目 | 线上域名 |
| --- | --- | --- | --- | --- |
| **USDHook Official Website** | `website/` | `website/` 纯静态站点（含 `_headers`） | `usdhook`（`CF_PROJECT`） | `https://usdhook.com/` |

> **运行时说明**：`wrangler` 需要 **Node >= 18（推荐 >= 20）**。脚本内置 Windows `npx-cli.js` 兼容与子进程级凭据隔离，不会污染全局 `wrangler login` 登录态，也不会影响其他 Cloudflare 账号/项目。

---

## 一、首次配置（仅需做一次）

1. 在目标 Cloudflare 账号下创建最小权限 API Token：**My Profile → API Tokens → Create Token → Create Custom Token**，仅勾选 `Account → Cloudflare Pages → Edit`。
2. 在仓库根目录复制配置模板生成 `.env.deploy`（已被 `.gitignore` 忽略，**切勿放到 `website/` 目录内**）：

```powershell
Copy-Item .env.deploy.example .env.deploy
```

3. 编辑 `.env.deploy`，填入 `CF_API_TOKEN`、`CF_ACCOUNT_ID` 与 `CF_PROJECT`：

```dotenv
CF_API_TOKEN=<你的_API_Token>
CF_ACCOUNT_ID=<你的_Account_ID>
CF_PROJECT=usdhook
CF_BRANCH=main
```

4. 首次发布成功后，在 Cloudflare Dashboard → **Workers & Pages → `usdhook` → Custom domains** 绑定 `usdhook.com`；`www.usdhook.com` 建议配置 `CNAME -> usdhook.com`（Proxied 橙云）并配合 Redirect Rule 将 `(http.host eq "www.usdhook.com")` 动态 301 重定向至 `concat("https://usdhook.com", http.request.uri.path)`（保留 Query 参数）。

---

## 二、验证 Token 与查询 Pages 项目

在仓库根目录运行：

```powershell
# 验证 .env.deploy 中配置的 Cloudflare 账号（自动隔离凭据，不触发浏览器登录）
node scripts/deploy-website-cf.mjs --whoami

# 列出该账号下已有的 Pages 项目名（确认 CF_PROJECT 填法）
node scripts/deploy-website-cf.mjs --list-projects

# 查看当前 CF_PROJECT 最近的部署记录
node scripts/deploy-website-cf.mjs --list-deployments
```

---

## 三、日常发布命令（PowerShell）

```powershell
# 1. 预演检查（必需文件 + 敏感文件拦截 + JSON-LD / canonical / 品牌门禁，不真正上传）
node scripts/deploy-website-cf.mjs --dry-run

# 2. 正式发布（校验通过后自动执行 wrangler pages deploy）
node scripts/deploy-website-cf.mjs
```

### 常用可选参数

```powershell
# 发布到 Preview 预览分支（覆盖 .env.deploy 里的 CF_BRANCH，不影响生产环境）
node scripts/deploy-website-cf.mjs --branch=preview

# 跳过发布前门禁校验（仅限紧急回滚时使用）
node scripts/deploy-website-cf.mjs --skip-checks

# 指定其他配置文件路径
node scripts/deploy-website-cf.mjs --env-file=.env.deploy.staging

# 查看全部命令行参数说明
node scripts/deploy-website-cf.mjs --help
```

---

## 四、内置发布前门禁说明

执行 `node scripts/deploy-website-cf.mjs` 或 `--dry-run` 时，脚本会自动校验：

1. **必需静态资源完整**：`index.html`、`404.html`、`zh/index.html`、`demo/index.html`、`zh/demo/index.html`、`about/index.html`、`benchmarks/index.html`、`changelog/index.html`、`terms/index.html`、`privacy/index.html`、`robots.txt`、`sitemap.xml`、`llms.txt`、`llms-full.txt`、`_headers`、`site.webmanifest`、`favicon.svg`、`favicon.ico`、`assets/og-card.png`、`assets/checkout.png`、`assets/admin-overview.png`。
2. **敏感/冗余文件防误传**：拦截 `website/` 内任何 `.env*`、`*.csv`、`*.zip`、`*.db`、`*.key`、`*.pem`、`*.log` 与 GitHub Pages 专用的 `CNAME`。
3. **SEO / GEO 与品牌门禁**：
   - 全站 HTML 内 JSON-LD 语法合法；
   - 根目录 `404.html` 强制包含 `<meta name="robots" content="noindex">`、无 `canonical` 且使用根绝对路径资源（防止 Cloudflare Pages 触发全局 Soft 404），同时拦截 `_redirects` 全局 `/* /index.html 200` 回退；
   - `_headers` 强制包含 `/sitemap.xml` 的 `X-Robots-Tag: noindex`；
   - 其余页面 `<link rel="canonical">` 必须指向 `https://usdhook.com/...` 且不含会触发 Cloudflare Pages 308 跳转的 `.html` 后缀；
   - `sitemap.xml` 与 `llms.txt` / `llms-full.txt` 通过 `scripts/sync-sitemap.mjs --check` 自动校验中英镜像与最新 `<lastmod>` 日期一致；
   - 全站静态文本不含旧品牌残留。

---

## 五、发布后快速核验

1. **终端回执**：确认输出 `Deployment complete!` 与新的部署地址。
2. **线上访问**：硬刷新 `https://usdhook.com/`、`https://usdhook.com/zh/`、`https://usdhook.com/llms.txt` 与 `https://usdhook.com/sitemap.xml`，确认响应头（`X-Frame-Options: DENY`、HSTS、`/sitemap.xml` 的 `X-Robots-Tag: noindex`）与未知路径真实 `HTTP 404` 生效。
3. **凭据防泄漏核验**：运行 `git status`，确认 `.env.deploy` 与 `.wrangler/` 不会出现在未追踪文件列表中。
