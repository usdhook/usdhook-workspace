#!/usr/bin/env node
/**
 * USDHook Bilingual SEO Changelog Compiler & Anti-Drift / Privacy Guardrail
 *
 * Pure Node.js (zero external npm dependencies; Node >= 18).
 * Deterministically compiles CHANGELOG.md + CHANGELOG_ZH.md into:
 *   - website/changelog/index.html      (English SEO page + JSON-LD)
 *   - website/zh/changelog/index.html   (Chinese SEO page + JSON-LD)
 *   - website/changelog/feed.xml        (RSS 2.0 feed)
 *   - website/sitemap.xml               (updates/inserts /changelog/ & /zh/changelog/ lastmod)
 *
 * Also enforces:
 *   1. Strict EN/ZH parity (identical version list & ISO dates)
 *   2. Public/private isolation (hard-blocks leaked private SaaS / infra terms)
 *   3. Byte-for-byte freshness check between Markdown sources and compiled website artifacts
 *
 * Usage:
 *   node scripts/build-changelog.mjs          # Build/update all static artifacts
 *   node scripts/build-changelog.mjs --check  # Verify parity, privacy, and zero drift (CI/deploy)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const STYLE_VER = "20261231";
const SITE_ORIGIN = "https://" + "usdhook.com";
const CONSOLE_ORIGIN = "https://" + "console.usdhook.com";
const REPO_URL = "https://github.com/usdhook/usdhook-workspace";

// Hard-blocked private SaaS, billing, and local infrastructure terms.
// Intentionally excludes legitimate open-source code concepts (e.g. multi-tenant webhook fairness).
const PRIVACY_BLOCKLIST = [
  { label: "usdhook-cloud", re: /\busdhook-cloud\b/i },
  { label: "openpaygate", re: /\bopenpaygate\b/i },
  { label: "superadmin", re: /\bsuperadmin\b/i },
  { label: "billing_mode", re: /\bbilling_mode\b/i },
  { label: "starter_purchasable", re: /\bstarter_purchasable\b/i },
  { label: "pro_purchasable", re: /\bpro_purchasable\b/i },
  { label: "max_tenants", re: /\bmax_tenants\b/i },
  { label: "beta_invite_code", re: /\bbeta_invite_code\b/i },
  { label: "racknerd", re: /\bracknerd\b/i },
  { label: "rpc-keeper", re: /\brpc-keeper\b/i },
  { label: "cloud-api", re: /\bcloud-api\b/i },
  { label: "web-console", re: /\bweb-console\b/i },
  { label: "goproxy.cn", re: /goproxy\.cn/i },
  { label: "local Windows path", re: /[A-Z]:\\Projects\\/i },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Safe inline Markdown renderer (escapes raw HTML first, then converts `code`, **bold**, and [text](https://...)).
 */
function renderInline(raw) {
  const codeSpans = [];
  let text = String(raw).replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  text = escapeHtml(text);

  // [label](https://...) links only
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // **bold**
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  // Restore inline code spans
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)]);
  return text;
}

function stripMarkdown(raw) {
  return String(raw)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
}

/**
 * Parse Keep-a-Changelog Markdown into structured releases.
 * Supports:
 *   ## [X.Y.Z] - YYYY-MM-DD
 *   Optional lead summary paragraph(s)
 *   ### Section Title (Added / Changed / Fixed / Security / 新增 / ...)
 *   - Top-level bullet
 *     - Nested sub-bullet (2+ spaces indent)
 */
export function parseChangelog(markdown, sourceLabel) {
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  const releases = [];
  let curRelease = null;
  let curSection = null;

  const flushSection = () => {
    if (curRelease && curSection && curSection.items.length > 0) {
      curRelease.sections.push(curSection);
    }
    curSection = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const releaseMatch = line.match(/^##\s+\[(\d+\.\d+\.\d+)\]\s+-\s+(\d{4}-\d{2}-\d{2})\s*$/);
    if (releaseMatch) {
      flushSection();
      if (curRelease) releases.push(curRelease);
      curRelease = {
        version: releaseMatch[1],
        date: releaseMatch[2],
        summary: [],
        sections: [],
        line: i + 1,
      };
      continue;
    }

    if (!curRelease) continue;

    const sectionMatch = line.match(/^###\s+(.+?)\s*$/);
    if (sectionMatch) {
      flushSection();
      curSection = { title: sectionMatch[1], items: [] };
      continue;
    }

    const subBulletMatch = line.match(/^ {2,}-\s+(.+?)\s*$/);
    if (subBulletMatch) {
      if (!curSection) {
        curSection = { title: "", items: [] };
      }
      const parent = curSection.items[curSection.items.length - 1];
      if (parent) {
        parent.children.push(subBulletMatch[1]);
      } else {
        curSection.items.push({ text: subBulletMatch[1], children: [] });
      }
      continue;
    }

    const bulletMatch = line.match(/^-\s+(.+?)\s*$/);
    if (bulletMatch) {
      if (!curSection) {
        curSection = { title: "", items: [] };
      }
      curSection.items.push({ text: bulletMatch[1], children: [] });
      continue;
    }

    const trimmed = line.trim();
    if (trimmed && !curSection && curRelease.sections.length === 0) {
      curRelease.summary.push(trimmed);
    }
  }

  flushSection();
  if (curRelease) releases.push(curRelease);

  if (releases.length === 0) {
    throw new Error(`${sourceLabel}: no release headings matching "## [X.Y.Z] - YYYY-MM-DD" found`);
  }

  return releases;
}

function classifySectionBadge(title) {
  const t = String(title).toLowerCase();
  if (t.includes("added") || t.includes("新增")) return "added";
  if (t.includes("fixed") || t.includes("修复")) return "fixed";
  if (t.includes("security") || t.includes("安全")) return "security";
  if (t.includes("changed") || t.includes("优化") || t.includes("变更")) return "changed";
  return "general";
}

function scanPrivacyViolations(text, sourceLabel) {
  const violations = [];
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const rule of PRIVACY_BLOCKLIST) {
      if (rule.re.test(line)) {
        violations.push(`${sourceLabel}:${i + 1}: forbidden private/internal term "${rule.label}"`);
      }
    }
  }
  return violations;
}

function renderReleaseArticle(rel, isLatest, locale) {
  const isZh = locale === "zh";
  const anchorId = `v${rel.version}`;
  const tagUrl = `${REPO_URL}/releases/tag/v${rel.version}`;
  const latestPill = isLatest
    ? `<span class="changelog-latest-pill">${isZh ? "当前最新版本" : "Latest Release"}</span>`
    : "";

  const summaryHtml = rel.summary.length
    ? `<p class="changelog-summary">${renderInline(rel.summary.join(" "))}</p>`
    : "";

  const sectionsHtml = rel.sections
    .map((sec) => {
      const badgeClass = classifySectionBadge(sec.title);
      const headingHtml = sec.title
        ? `<h3 class="changelog-cat changelog-cat-${badgeClass}">${escapeHtml(sec.title)}</h3>`
        : "";
      const itemsHtml = sec.items
        .map((item) => {
          const childrenHtml =
            item.children.length > 0
              ? `\n                <ul class="changelog-sublist">\n${item.children
                  .map((c) => `                  <li>${renderInline(c)}</li>`)
                  .join("\n")}\n                </ul>`
              : "";
          return `              <li>${renderInline(item.text)}${childrenHtml}</li>`;
        })
        .join("\n");
      return `            <div class="changelog-group">
              ${headingHtml}
              <ul class="changelog-list">
${itemsHtml}
              </ul>
            </div>`;
    })
    .join("\n");

  return `        <article class="changelog-card" id="${anchorId}">
          <header class="changelog-card-head">
            <div class="changelog-version-row">
              <h2 class="changelog-version"><a href="#${anchorId}">v${rel.version}</a></h2>
              ${latestPill}
            </div>
            <div class="changelog-meta">
              <time datetime="${rel.date}">${rel.date}</time>
              <span aria-hidden="true">·</span>
              <a href="${tagUrl}" target="_blank" rel="noopener noreferrer">${isZh ? "GitHub 发行版" : "GitHub Release"}</a>
            </div>
          </header>
          ${summaryHtml}
          <div class="changelog-body">
${sectionsHtml}
          </div>
        </article>`;
}

function renderChangelogHtml(releases, locale) {
  const isZh = locale === "zh";
  const latest = releases[0];
  const rootRel = isZh ? "../../" : "../";
  const langHomeRel = "../";
  const altEnUrl = `${SITE_ORIGIN}/changelog/`;
  const altZhUrl = `${SITE_ORIGIN}/zh/changelog/`;
  const canonicalUrl = isZh ? altZhUrl : altEnUrl;
  const feedUrl = `${SITE_ORIGIN}/changelog/feed.xml`;

  const title = isZh
    ? "USDHook 更新日志（Changelog）— 开源非托管多链 USDT/USDC 支付网关版本记录"
    : "USDHook Changelog — Release Notes for Open-Source Non-Custodial USDT/USDC Payment Gateway";
  const description = isZh
    ? `USDHook 持续更新记录（最新 v${latest.version}，${latest.date}）：涵盖 7 链稳定币监听优化、WooCommerce / WHMCS 插件适配、易支付兼容、SQLite WAL 性能与安全加固历史。`
    : `Official release history for USDHook (latest v${latest.version}, ${latest.date}): multi-chain USDT/USDC scanner upgrades, WooCommerce & WHMCS plugin compatibility, EasyPay support, and security hardening.`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: isZh ? "zh-CN" : "en",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        mainEntity: { "@id": `${SITE_ORIGIN}/#software` },
        datePublished: releases[releases.length - 1].date,
        dateModified: latest.date,
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "USDHook",
            item: isZh ? `${SITE_ORIGIN}/zh/` : `${SITE_ORIGIN}/`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: isZh ? "更新日志" : "Changelog",
            item: canonicalUrl,
          },
        ],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_ORIGIN}/#software`,
        name: "USDHook",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Linux, Docker, macOS, Windows",
        softwareVersion: latest.version,
        releaseNotes: canonicalUrl,
        url: `${SITE_ORIGIN}/`,
        license: "https://www.gnu.org/licenses/agpl-3.0.en.html",
      },
    ],
  };

  const quickNavChips = releases
    .map(
      (r, idx) =>
        `          <a class="changelog-chip${idx === 0 ? " is-latest" : ""}" href="#v${r.version}">v${r.version}<span>${r.date.slice(5)}</span></a>`,
    )
    .join("\n");

  const articlesHtml = releases
    .map((r, idx) => renderReleaseArticle(r, idx === 0, locale))
    .join("\n\n");

  return `<!DOCTYPE html>
<!-- Auto-generated by scripts/build-changelog.mjs from ${isZh ? "CHANGELOG_ZH.md" : "CHANGELOG.md"}. Do not hand-edit. -->
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
  <meta name="author" content="USDHook" />
  <meta name="theme-color" content="#4F46E5" />

  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="alternate" hreflang="${isZh ? "zh-CN" : "en"}" href="${canonicalUrl}" />
  <link rel="alternate" hreflang="${isZh ? "en" : "zh-CN"}" href="${isZh ? altEnUrl : altZhUrl}" />
  <link rel="alternate" hreflang="x-default" href="${altEnUrl}" />
  <link rel="alternate" type="application/rss+xml" title="USDHook Changelog RSS" href="${feedUrl}" />
  <link rel="alternate" type="text/plain" title="LLMs Index" href="${SITE_ORIGIN}/llms.txt" />
  <link rel="shortcut icon" href="${SITE_ORIGIN}/favicon.ico" />
  <link rel="icon" type="image/x-icon" href="${SITE_ORIGIN}/favicon.ico" />
  <link rel="icon" type="image/png" sizes="48x48" href="${SITE_ORIGIN}/favicon-48x48.png" />
  <link rel="icon" type="image/png" sizes="32x32" href="${SITE_ORIGIN}/favicon-32x32.png" />
  <link rel="icon" type="image/png" sizes="16x16" href="${SITE_ORIGIN}/favicon-16x16.png" />
  <link rel="icon" type="image/png" sizes="192x192" href="${SITE_ORIGIN}/android-chrome-192x192.png" />
  <link rel="icon" type="image/svg+xml" href="${SITE_ORIGIN}/favicon.svg" />
  <link rel="apple-touch-icon" sizes="180x180" href="${SITE_ORIGIN}/apple-touch-icon-180x180.png" />
  <link rel="manifest" href="/site.webmanifest" />
  <link rel="stylesheet" href="${rootRel}assets/style.css?v=${STYLE_VER}" />

  <!-- Open Graph -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="USDHook" />
  <meta property="og:locale" content="${isZh ? "zh_CN" : "en_US"}" />
  <meta property="og:locale:alternate" content="${isZh ? "en_US" : "zh_CN"}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:image" content="${SITE_ORIGIN}/assets/og-card.png" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(isZh ? `USDHook 更新日志（最新 v${latest.version}）` : `USDHook Changelog (Latest v${latest.version})`)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${SITE_ORIGIN}/assets/og-card.png" />

  <!-- Structured Data (JSON-LD) -->
  <script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
  </script>
</head>
<body>
  <a class="skip-link" href="#main-content">${isZh ? "跳至主要内容" : "Skip to main content"}</a>

  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${langHomeRel}" aria-label="${isZh ? "USDHook 首页" : "USDHook Home"}">
        <span class="brand-mark" aria-hidden="true">
          <img src="${rootRel}assets/brand/usdhook-mark-white.svg" alt="" width="30" height="30" />
        </span>
        <span>USDHook</span>
        <span class="brand-badge">${isZh ? "0% 抽成 · 开源" : "0% Fee · OSS"}</span>
      </a>

      <nav class="nav-links" id="nav-links" aria-label="${isZh ? "主导航" : "Primary Navigation"}">
        <a href="${langHomeRel}">${isZh ? "返回首页" : "Home"}</a>
        <a href="${langHomeRel}demo/">${isZh ? "在线演示" : "Live Demo"}</a>
        <a href="${langHomeRel}benchmarks/">${isZh ? "性能基准" : "Benchmarks"}</a>
        <a href="./" class="active" aria-current="page">${isZh ? "更新日志" : "Changelog"}</a>
        <a href="${langHomeRel}about/">${isZh ? "关于品牌" : "About"}</a>
        <a href="${CONSOLE_ORIGIN}" target="_blank" rel="noopener noreferrer">${isZh ? "Cloud 公测版" : "Cloud Beta"}</a>
      </nav>

      <div class="header-actions">
        <div class="lang-dropdown">
          <button class="lang-switch" type="button" aria-label="${isZh ? "切换语言" : "Switch language"}" aria-haspopup="menu" aria-expanded="false" title="${isZh ? "切换语言" : "Switch language"}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M2 12h20" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span>${isZh ? "简中" : "EN"}</span>
            <svg class="lang-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <div class="lang-menu" role="menu" aria-label="${isZh ? "切换语言" : "Switch language"}">
            <a class="lang-option${isZh ? "" : " active"}" href="${isZh ? "../../changelog/" : "./"}" hreflang="en" role="menuitem"${isZh ? "" : ' aria-current="page"'}>
              <span>English</span>${isZh ? "" : '\n              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>'}
            </a>
            <a class="lang-option${isZh ? " active" : ""}" href="${isZh ? "./" : "../zh/changelog/"}" hreflang="zh-CN" role="menuitem"${isZh ? ' aria-current="page"' : ""}>
              <span>简体中文</span>${isZh ? '\n              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>' : ""}
            </a>
          </div>
        </div>
        <button class="icon-btn" id="theme-toggle" type="button" aria-label="${isZh ? "切换深浅色主题" : "Toggle dark mode"}" title="${isZh ? "切换主题" : "Toggle theme"}">
          <svg class="theme-icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
          <svg class="theme-icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
        </button>
        <a class="btn btn-primary btn-sm header-github-btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="${isZh ? "USDHook GitHub 仓库" : "USDHook on GitHub"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.38 6.84 9.74.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.85.09-.66.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.38 9.38 0 0 1 12 6.84c.85 0 1.7.12 2.5.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
          </svg>
          <span>GitHub</span>
        </a>
        <button class="icon-btn mobile-menu-btn" id="mobile-menu-btn" type="button" aria-expanded="false" aria-controls="nav-links" aria-label="${isZh ? "展开导航菜单" : "Toggle menu"}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
          </svg>
        </button>
      </div>
    </div>
  </header>

  <main id="main-content">
    <section class="sub-hero">
      <div class="container">
        <span class="section-eyebrow">${isZh ? `持续维护 · 最新版本 v${latest.version}（${latest.date}）` : `Actively Maintained · Latest v${latest.version} (${latest.date})`}</span>
        <h1>${isZh ? "USDHook 更新日志（Changelog）" : "USDHook Changelog"}</h1>
        <p class="sub-hero-desc">
          ${isZh
            ? "透明记录每一次多链监听优化、WooCommerce / WHMCS 插件适配、安全加固与性能演进。由开源仓库更新日志确定性编译生成。"
            : "Every multi-chain scanner upgrade, WooCommerce &amp; WHMCS plugin release, API enhancement, and security hardening patch — compiled deterministically from the open-source repository."}
        </p>
        <div class="changelog-hero-actions">
          <a class="btn btn-primary btn-sm" href="${REPO_URL}/releases" target="_blank" rel="noopener noreferrer">${isZh ? "查看 GitHub Releases" : "GitHub Releases"}</a>
          <a class="btn btn-secondary btn-sm" href="${rootRel}changelog/feed.xml">${isZh ? "订阅 RSS Feed" : "Subscribe RSS"}</a>
        </div>
        <nav class="changelog-quicknav" aria-label="${isZh ? "快速跳转版本" : "Jump to release"}">
${quickNavChips}
        </nav>
      </div>
    </section>

    <section class="section">
      <div class="container changelog-feed">
${articlesHtml}
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a class="brand footer-brand" href="${langHomeRel}">
            <span class="brand-mark footer-brand-mark" aria-hidden="true">
              <img src="${rootRel}assets/brand/usdhook-mark-white.svg" alt="" width="26" height="26" />
            </span>
            <span>USDHook</span>
          </a>
          <p class="footer-desc">
            ${isZh
              ? "开源、自托管、100% 非托管多链稳定币（USDT / USDC）支付网关。永久 0% 抽成，零私钥落盘。"
              : "Open-source, self-hosted, 100% non-custodial multi-chain USDT &amp; USDC payment gateway. Zero fees, zero stored private keys."}
          </p>
        </div>

        <div class="footer-col">
          <h3>${isZh ? "文档与接入" : "Documentation"}</h3>
          <ul>
            <li><a href="${REPO_URL}/blob/main/docs/${isZh ? "DEPLOYMENT_ZH.md" : "API.md"}" target="_blank" rel="noopener noreferrer">${isZh ? "生产部署与运维手册" : "REST API &amp; Webhooks"}</a></li>
            <li><a href="${REPO_URL}/blob/main/docs/${isZh ? "EASYPAY_ZH.md" : "DEPLOYMENT.md"}" target="_blank" rel="noopener noreferrer">${isZh ? "易支付（EasyPay）接入指南" : "Production Deployment"}</a></li>
            <li><a href="${REPO_URL}/releases" target="_blank" rel="noopener noreferrer">${isZh ? "WooCommerce &amp; WHMCS 官方插件" : "WooCommerce &amp; WHMCS Plugins"}</a></li>
            <li><a href="${REPO_URL}/blob/main/docs/${isZh ? "API.md" : "EASYPAY.md"}" target="_blank" rel="noopener noreferrer">${isZh ? "REST API 与 Webhook 文档" : "EasyPay Integration"}</a></li>
          </ul>
        </div>

        <div class="footer-col">
          <h3>${isZh ? "项目链接" : "Project"}</h3>
          <ul>
            <li><a href="${langHomeRel}">${isZh ? "返回中文首页" : "Homepage"}</a></li>
            <li><a href="./" aria-current="page">${isZh ? "更新日志" : "Changelog"}</a></li>
            <li><a href="${langHomeRel}about/">${isZh ? "关于 USDHook" : "About USDHook"}</a></li>
            <li><a href="${langHomeRel}benchmarks/">${isZh ? "1C1G 与 RPC 压测报告" : "1C1G &amp; RPC Benchmarks"}</a></li>
            <li><a href="${langHomeRel}demo/">${isZh ? "在线体验 Live Demo" : "Live Sandbox Demo"}</a></li>
            <li><a href="${langHomeRel}terms/">${isZh ? "服务条款与使用规范" : "Terms &amp; AUP"}</a></li>
            <li><a href="${langHomeRel}privacy/">${isZh ? "隐私政策" : "Privacy Policy"}</a></li>
            <li><a href="${isZh ? "../../changelog/" : "../zh/changelog/"}" hreflang="${isZh ? "en" : "zh-CN"}">${isZh ? "Changelog (EN)" : "简体中文更新日志"}</a></li>
          </ul>
        </div>

        <div class="footer-col">
          <h3>${isZh ? "开发者与 AI 索引" : "Machine-Readable"}</h3>
          <ul>
            <li><a href="${rootRel}llms.txt">${isZh ? "llms.txt（AI 摘要索引）" : "llms.txt (Concise Index)"}</a></li>
            <li><a href="${rootRel}llms-full.txt">${isZh ? "llms-full.txt（完整技术规范）" : "llms-full.txt (Full Spec)"}</a></li>
            <li><a href="${rootRel}changelog/feed.xml">changelog/feed.xml (RSS)</a></li>
            <li><a href="${rootRel}sitemap.xml">sitemap.xml</a></li>
            <li><a href="${rootRel}.well-known/security.txt">security.txt</a></li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <span>${isZh ? "© 2026 USDHook Contributors. 基于 AGPL-3.0 协议开源。" : "© 2026 USDHook Contributors. Released under AGPL-3.0."}</span>
        <span>${isZh ? "免责声明：USDHook 仅为开源区块链事件监听与通知软件，不托管用户资金，不构成资金传输服务。" : "Disclaimer: USDHook is open-source blockchain event monitoring software; it does not custody funds or act as a money transmitter."}</span>
      </div>
    </div>
  </footer>

  <script src="${rootRel}assets/app.js" defer></script>
</body>
</html>
`;
}

function toRfc2822Utc(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).toUTCString();
}

function renderRssFeed(enReleases) {
  const latest = enReleases[0];
  const itemsXml = enReleases
    .slice(0, 20)
    .map((rel) => {
      const link = `${SITE_ORIGIN}/changelog/#v${rel.version}`;
      const descParts = [];
      if (rel.summary.length) descParts.push(stripMarkdown(rel.summary.join(" ")));
      for (const sec of rel.sections) {
        for (const item of sec.items) {
          descParts.push(`- ${stripMarkdown(item.text)}`);
        }
      }
      const descText = descParts.join("\n");
      return `    <item>
      <title>${escapeXml(`USDHook v${rel.version}`)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${toRfc2822Utc(rel.date)}</pubDate>
      <description>${escapeXml(descText)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>USDHook Changelog</title>
    <link>${SITE_ORIGIN}/changelog/</link>
    <atom:link href="${SITE_ORIGIN}/changelog/feed.xml" rel="self" type="application/rss+xml" />
    <description>Release notes for USDHook — open-source, 100% non-custodial multi-chain USDT &amp; USDC payment gateway.</description>
    <language>en</language>
    <lastBuildDate>${toRfc2822Utc(latest.date)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;
}

function updateSitemapXml(sitemapXml, latestDate) {
  const enLoc = `${SITE_ORIGIN}/changelog/`;
  const zhLoc = `${SITE_ORIGIN}/zh/changelog/`;
  const enEntry = `  <url>
    <loc>${enLoc}</loc>
    <lastmod>${latestDate}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${enLoc}" />
    <xhtml:link rel="alternate" hreflang="zh-CN" href="${zhLoc}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${enLoc}" />
  </url>`;
  const zhEntry = `  <url>
    <loc>${zhLoc}</loc>
    <lastmod>${latestDate}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${enLoc}" />
    <xhtml:link rel="alternate" hreflang="zh-CN" href="${zhLoc}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${enLoc}" />
  </url>`;

  let next = sitemapXml;
  const escapedOrigin = SITE_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const enRe = new RegExp(`  <url>\\r?\\n    <loc>${escapedOrigin}/changelog/</loc>[\\s\\S]*?</url>`);
  const zhRe = new RegExp(`  <url>\\r?\\n    <loc>${escapedOrigin}/zh/changelog/</loc>[\\s\\S]*?</url>`);

  if (enRe.test(next)) {
    next = next.replace(enRe, enEntry);
  } else {
    next = next.replace(/<\/urlset>\s*$/, `${enEntry}\n</urlset>`);
  }

  if (zhRe.test(next)) {
    next = next.replace(zhRe, zhEntry);
  } else {
    next = next.replace(/<\/urlset>\s*$/, `${zhEntry}\n</urlset>`);
  }

  return next;
}

function computeExpectedArtifacts(rootDir = ROOT) {
  const enPath = path.join(rootDir, "CHANGELOG.md");
  const zhPath = path.join(rootDir, "CHANGELOG_ZH.md");

  if (!fs.existsSync(enPath)) {
    throw new Error("Missing CHANGELOG.md at repository root");
  }
  if (!fs.existsSync(zhPath)) {
    throw new Error("Missing CHANGELOG_ZH.md at repository root");
  }

  const enRaw = fs.readFileSync(enPath, "utf8");
  const zhRaw = fs.readFileSync(zhPath, "utf8");

  const errors = [];
  errors.push(...scanPrivacyViolations(enRaw, "CHANGELOG.md"));
  errors.push(...scanPrivacyViolations(zhRaw, "CHANGELOG_ZH.md"));

  const enReleases = parseChangelog(enRaw, "CHANGELOG.md");
  const zhReleases = parseChangelog(zhRaw, "CHANGELOG_ZH.md");

  // Strict EN/ZH version & date parity
  if (enReleases.length !== zhReleases.length) {
    errors.push(
      `EN/ZH release count mismatch: CHANGELOG.md has ${enReleases.length} release(s), CHANGELOG_ZH.md has ${zhReleases.length}`,
    );
  }
  const minLen = Math.min(enReleases.length, zhReleases.length);
  for (let i = 0; i < minLen; i += 1) {
    const e = enReleases[i];
    const z = zhReleases[i];
    if (e.version !== z.version || e.date !== z.date) {
      errors.push(
        `EN/ZH release #${i + 1} mismatch: CHANGELOG.md has [${e.version}] - ${e.date}, CHANGELOG_ZH.md has [${z.version}] - ${z.date}`,
      );
    }
  }

  const enHtml = renderChangelogHtml(enReleases, "en");
  const zhHtml = renderChangelogHtml(zhReleases, "zh");
  const rssXml = renderRssFeed(enReleases);

  const sitemapPath = path.join(rootDir, "website", "sitemap.xml");
  const currentSitemap = fs.existsSync(sitemapPath) ? fs.readFileSync(sitemapPath, "utf8") : "";
  const expectedSitemap = currentSitemap ? updateSitemapXml(currentSitemap, enReleases[0].date) : "";

  return {
    errors,
    enReleases,
    zhReleases,
    latest: enReleases[0],
    outputs: [
      { relPath: "website/changelog/index.html", content: enHtml },
      { relPath: "website/zh/changelog/index.html", content: zhHtml },
      { relPath: "website/changelog/feed.xml", content: rssXml },
    ],
    sitemap: { relPath: "website/sitemap.xml", current: currentSitemap, expected: expectedSitemap },
  };
}

export function buildChangelog({ rootDir = ROOT } = {}) {
  const plan = computeExpectedArtifacts(rootDir);
  if (plan.errors.length > 0) {
    throw new Error(`Changelog build blocked:\n  - ${plan.errors.join("\n  - ")}`);
  }

  const written = [];
  for (const out of plan.outputs) {
    const fullPath = path.join(rootDir, out.relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    const prev = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, "utf8") : null;
    if (prev !== out.content) {
      fs.writeFileSync(fullPath, out.content, "utf8");
      written.push(out.relPath);
    }
  }

  if (plan.sitemap.expected && plan.sitemap.expected !== plan.sitemap.current) {
    fs.writeFileSync(path.join(rootDir, plan.sitemap.relPath), plan.sitemap.expected, "utf8");
    written.push(plan.sitemap.relPath);
  }

  return {
    latest: plan.latest,
    releaseCount: plan.enReleases.length,
    written,
  };
}

export function runChangelogCheck({ rootDir = ROOT } = {}) {
  let plan;
  try {
    plan = computeExpectedArtifacts(rootDir);
  } catch (err) {
    return { ok: false, errors: [err.message], releaseCount: 0, latest: null };
  }

  const errors = [...plan.errors];

  for (const out of plan.outputs) {
    const fullPath = path.join(rootDir, out.relPath);
    if (!fs.existsSync(fullPath)) {
      errors.push(`${out.relPath}: missing generated artifact (run \`node scripts/build-changelog.mjs\`)`);
      continue;
    }
    const actual = fs.readFileSync(fullPath, "utf8").replace(/\r\n/g, "\n");
    const expected = out.content.replace(/\r\n/g, "\n");
    if (actual !== expected) {
      errors.push(
        `${out.relPath}: out of sync with CHANGELOG*.md (run \`node scripts/build-changelog.mjs\`)`,
      );
    }
  }

  if (
    plan.sitemap.expected &&
    plan.sitemap.expected.replace(/\r\n/g, "\n") !== plan.sitemap.current.replace(/\r\n/g, "\n")
  ) {
    errors.push(
      `website/sitemap.xml: /changelog/ or /zh/changelog/ entry missing or stale lastmod (expected ${plan.latest.date}; run \`node scripts/build-changelog.mjs\`)`,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    releaseCount: plan.enReleases.length,
    latest: plan.latest,
  };
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  if (args.includes("-h") || args.includes("--help")) {
    console.log(`USDHook Bilingual SEO Changelog Compiler\n\nUsage:\n  node scripts/build-changelog.mjs          Compile website/changelog/* from CHANGELOG*.md\n  node scripts/build-changelog.mjs --check  Verify EN/ZH parity, privacy blocklist, and zero drift`);
    return;
  }

  if (checkOnly) {
    const res = runChangelogCheck();
    if (!res.ok) {
      console.error("[ERROR] Changelog guardrail failed:");
      for (const e of res.errors) console.error(`  - ${e}`);
      process.exit(1);
    }
    console.log(
      `[ok] Changelog parity, privacy & static artifacts verified (${res.releaseCount} releases, latest v${res.latest.version} · ${res.latest.date}).`,
    );
    return;
  }

  const res = buildChangelog();
  if (res.written.length === 0) {
    console.log(
      `[ok] Changelog artifacts already up to date (${res.releaseCount} releases, latest v${res.latest.version} · ${res.latest.date}).`,
    );
  } else {
    console.log(
      `[ok] Built bilingual changelog (${res.releaseCount} releases, latest v${res.latest.version} · ${res.latest.date}):`,
    );
    for (const f of res.written) console.log(`  - ${f}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    main();
  } catch (err) {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }
}
