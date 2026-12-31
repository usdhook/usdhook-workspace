#!/usr/bin/env node
/**
 * USDHook Version Single Source of Truth (SSOT) & Anti-Drift Guardrail
 *
 * Pure Node.js (zero external npm dependencies; Node >= 18).
 * Reads canonical versions from ./version.json and verifies or syncs all
 * controlled code, API spec, docs, website SEO/GEO, and plugin files without
 * touching historical benchmark versions (e.g. v0.2.1) or past CHANGELOG entries.
 *
 * Usage:
 *   node scripts/version-guard.mjs --check
 *   node scripts/version-guard.mjs --check --expect-tag=v0.2.7
 *   node scripts/version-guard.mjs --sync
 *   node scripts/version-guard.mjs --bump=0.2.8 [--date=2026-12-31]
 *   node scripts/version-guard.mjs --bump-wc=1.0.1
 *   node scripts/version-guard.mjs --bump-whmcs=1.0.1
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const VERSION_FILE = path.join(ROOT, 'version.json');

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function loadVersionConfig(rootDir = ROOT) {
  const filePath = path.join(rootDir, 'version.json');
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing version SSOT file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const cfg = JSON.parse(raw);

  if (!cfg || typeof cfg !== 'object') {
    throw new Error('version.json must be a JSON object');
  }
  if (!SEMVER_RE.test(String(cfg.core ?? ''))) {
    throw new Error(`version.json: invalid core SemVer "${cfg.core}" (expected X.Y.Z)`);
  }
  if (!ISO_DATE_RE.test(String(cfg.releaseDate ?? ''))) {
    throw new Error(`version.json: invalid releaseDate "${cfg.releaseDate}" (expected YYYY-MM-DD)`);
  }
  if (!cfg.plugins || typeof cfg.plugins !== 'object') {
    throw new Error('version.json: missing plugins object');
  }
  if (!SEMVER_RE.test(String(cfg.plugins.woocommerce ?? ''))) {
    throw new Error(`version.json: invalid plugins.woocommerce "${cfg.plugins.woocommerce}"`);
  }
  if (!SEMVER_RE.test(String(cfg.plugins.whmcs ?? ''))) {
    throw new Error(`version.json: invalid plugins.whmcs "${cfg.plugins.whmcs}"`);
  }

  const [major, minor] = cfg.core.split('.');
  return {
    core: cfg.core,
    majorMinor: `${major}.${minor}`,
    releaseDate: cfg.releaseDate,
    plugins: {
      woocommerce: cfg.plugins.woocommerce,
      whmcs: cfg.plugins.whmcs,
    },
  };
}

function buildRules(cfg) {
  const { core, majorMinor, releaseDate, plugins } = cfg;
  const wc = plugins.woocommerce;
  const whmcs = plugins.whmcs;

  return [
    // 1. Go runtime ServiceVersion
    {
      relPath: 'pkg/api/v1/handler.go',
      checks: [
        {
          name: 'Go v1.ServiceVersion',
          regex: /(var\s+ServiceVersion\s*=\s*")([^"]+)(")/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
      ],
    },

    // 2. OpenAPI 3.1 spec
    {
      relPath: 'docs/openapi.yaml',
      checks: [
        {
          name: 'OpenAPI info.version',
          regex: /(^info:\r?\n(?:[ \t]+.*\r?\n)*?[ \t]+version:\s*)(\d+\.\d+\.\d+)\b/gm,
          expected: core,
          replace: `$1${core}`,
          minMatches: 1,
        },
        {
          name: 'OpenAPI /v1/ping version example',
          regex: /(version:\r?\n[ \t]+type:\s*string\r?\n[ \t]+example:\s*)(\d+\.\d+\.\d+)\b/g,
          expected: core,
          replace: `$1${core}`,
          minMatches: 1,
        },
      ],
    },

    // 3. Embedded SPA package.json
    {
      relPath: 'web/package.json',
      jsonField: {
        name: 'web/package.json version',
        key: 'version',
        expected: core,
      },
    },

    // 4. SECURITY.md supported version line
    {
      relPath: 'SECURITY.md',
      checks: [
        {
          name: 'SECURITY.md supported minor branch',
          regex: /(\|\s*`v)(\d+\.\d+)(\.x`\s*\(`v)(\d+\.\d+\.\d+)(`\)\s*\/\s*`main`\s*\|)/g,
          expectedGroups: [majorMinor, core],
          replace: `$1${majorMinor}$3${core}$5`,
          minMatches: 1,
        },
      ],
    },

    // 5. CHANGELOG.md & CHANGELOG_ZH.md top entries (check-only; never auto-fabricated on --sync)
    {
      relPath: 'CHANGELOG.md',
      checkOnly: true,
      checks: [
        {
          name: 'CHANGELOG.md top release heading',
          regex: /^## \[(\d+\.\d+\.\d+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/m,
          singleMatch: true,
          expectedGroups: [core, releaseDate],
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'CHANGELOG_ZH.md',
      checkOnly: true,
      checks: [
        {
          name: 'CHANGELOG_ZH.md top release heading',
          regex: /^## \[(\d+\.\d+\.\d+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/m,
          singleMatch: true,
          expectedGroups: [core, releaseDate],
          minMatches: 1,
        },
      ],
    },

    // 6. README.md
    {
      relPath: 'README.md',
      checks: [
        {
          name: 'README.md core version mention',
          regex: /(USDHook v)(\d+\.\d+\.\d+)( ships with official)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'README.md Roadmap current version',
          regex: /(\*\s*\*\*`v)(\d+\.\d+\.\d+)(`\s*\(Current\)\*\*:)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'README.md WooCommerce plugin version',
          regex: /(\*\*WooCommerce v)(\d+\.\d+\.\d+)(\*\*)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 2,
        },
        {
          name: 'README.md WHMCS plugin version',
          regex: /(\*\*WHMCS v)(\d+\.\d+\.\d+)(\*\*)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 2,
        },
      ],
    },

    // 7. README_ZH.md
    {
      relPath: 'README_ZH.md',
      checks: [
        {
          name: 'README_ZH.md core version mention',
          regex: /(USDHook v)(\d+\.\d+\.\d+)( 官方自带零依赖 PHP 插件)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'README_ZH.md Roadmap current version',
          regex: /(\*\s*\*\*`v)(\d+\.\d+\.\d+)(`（当前版本）\*\*：)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'README_ZH.md WooCommerce plugin version',
          regex: /(\*\*WooCommerce v)(\d+\.\d+\.\d+)(\*\*)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 2,
        },
        {
          name: 'README_ZH.md WHMCS plugin version',
          regex: /(\*\*WHMCS v)(\d+\.\d+\.\d+)(\*\*)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 2,
        },
      ],
    },

    // 8. Website EN & ZH homepages
    {
      relPath: 'website/index.html',
      checks: [
        {
          name: 'website/index.html JSON-LD softwareVersion',
          regex: /("softwareVersion":\s*")(\d+\.\d+\.\d+)(")/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/index.html Releases button',
          regex: /(Binaries &amp; Releases \(v)(\d+\.\d+\.\d+)(\))/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/index.html WooCommerce version',
          regex: /(WooCommerce v)(\d+\.\d+\.\d+)\b/g,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 3,
        },
        {
          name: 'website/index.html WHMCS version',
          regex: /(WHMCS v)(\d+\.\d+\.\d+)\b/g,
          expected: whmcs,
          replace: `$1${whmcs}`,
          minMatches: 3,
        },
        {
          name: 'website/index.html WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 2,
        },
        {
          name: 'website/index.html WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 2,
        },
        {
          name: 'website/index.html WooCommerce badge',
          regex: /(<span class="plugin-badge">v)(\d+\.\d+\.\d+)( · GPL-2\.0\+<\/span>)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/index.html WHMCS badge',
          regex: /(<span class="plugin-badge">v)(\d+\.\d+\.\d+)( · MIT<\/span>)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'website/zh/index.html',
      checks: [
        {
          name: 'website/zh/index.html JSON-LD softwareVersion',
          regex: /("softwareVersion":\s*")(\d+\.\d+\.\d+)(")/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/zh/index.html Releases button',
          regex: /(下载发布包 \(v)(\d+\.\d+\.\d+)(\))/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/zh/index.html WooCommerce version',
          regex: /(WooCommerce v)(\d+\.\d+\.\d+)\b/g,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 2,
        },
        {
          name: 'website/zh/index.html WHMCS version',
          regex: /(WHMCS v)(\d+\.\d+\.\d+)\b/g,
          expected: whmcs,
          replace: `$1${whmcs}`,
          minMatches: 2,
        },
        {
          name: 'website/zh/index.html WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 2,
        },
        {
          name: 'website/zh/index.html WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 2,
        },
        {
          name: 'website/zh/index.html WooCommerce badge',
          regex: /(<span class="plugin-badge">v)(\d+\.\d+\.\d+)( · GPL-2\.0\+<\/span>)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/zh/index.html WHMCS badge',
          regex: /(<span class="plugin-badge">v)(\d+\.\d+\.\d+)( · MIT<\/span>)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },

    // 9. Website EN & ZH demo pages
    {
      relPath: 'website/demo/index.html',
      checks: [
        {
          name: 'website/demo/index.html JSON-LD softwareVersion',
          regex: /("softwareVersion":\s*")(\d+\.\d+\.\d+)(")/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'website/zh/demo/index.html',
      checks: [
        {
          name: 'website/zh/demo/index.html JSON-LD softwareVersion',
          regex: /("softwareVersion":\s*")(\d+\.\d+\.\d+)(")/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
      ],
    },

    // 10. Website EN & ZH about pages
    {
      relPath: 'website/about/index.html',
      checks: [
        {
          name: 'website/about/index.html Current Release badge',
          regex: /(<strong>Current Release:<\/strong>\s*<code>v)(\d+\.\d+\.\d+)(<\/code>)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/about/index.html GitHub Releases link',
          regex: /(GitHub Releases \(v)(\d+\.\d+\.\d+)( \/ Plugins v)(\d+\.\d+\.\d+)(\))/g,
          expectedGroups: [core, wc],
          replace: `$1${core}$3${wc}$5`,
          minMatches: 1,
        },
        {
          name: 'website/about/index.html WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/about/index.html WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'website/zh/about/index.html',
      checks: [
        {
          name: 'website/zh/about/index.html Current Release badge',
          regex: /(<strong>当前版本：<\/strong><code>v)(\d+\.\d+\.\d+)(<\/code>)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/zh/about/index.html GitHub Releases link',
          regex: /(GitHub Releases（v)(\d+\.\d+\.\d+)( \/ 插件 v)(\d+\.\d+\.\d+)(）)/g,
          expectedGroups: [core, wc],
          replace: `$1${core}$3${wc}$5`,
          minMatches: 1,
        },
        {
          name: 'website/zh/about/index.html WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/zh/about/index.html WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },

    // 11. Website llms.txt & llms-full.txt (historical v0.2.1 benchmark & v0.2.0 heading untouched)
    {
      relPath: 'website/llms.txt',
      checks: [
        {
          name: 'website/llms.txt Latest Release & Updated date',
          regex: /(- \*\*Latest Release\*\*: `v)(\d+\.\d+\.\d+)(` \(Updated: `)(\d{4}-\d{2}-\d{2})(`\))/g,
          expectedGroups: [core, releaseDate],
          replace: `$1${core}$3${releaseDate}$5`,
          minMatches: 1,
        },
        {
          name: 'website/llms.txt WooCommerce plugin version',
          regex: /(WooCommerce (?:Plugin \(`)?v)(\d+\.\d+\.\d+)\b/g,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 2,
        },
        {
          name: 'website/llms.txt WHMCS plugin version',
          regex: /(WHMCS (?:Gateway Module \(`)?v)(\d+\.\d+\.\d+)\b/g,
          expected: whmcs,
          replace: `$1${whmcs}`,
          minMatches: 2,
        },
        {
          name: 'website/llms.txt WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms.txt WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'website/llms-full.txt',
      checks: [
        {
          name: 'website/llms-full.txt Last updated & Canonical version',
          regex: /(\*Last updated: `)(\d{4}-\d{2}-\d{2})(` · Canonical version: `v)(\d+\.\d+\.\d+)(`\*)/g,
          expectedGroups: [releaseDate, core],
          replace: `$1${releaseDate}$3${core}$5`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt Latest Release',
          regex: /(- \*\*Latest Release\*\*: `v)(\d+\.\d+\.\d+)(`)/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt Core Technical Capabilities heading',
          regex: /(## 3\. Core Technical Capabilities \(`v)(\d+\.\d+\.\d+)(`\))/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt REST API Contract heading',
          regex: /(## 7\. REST API Contract \(`v)(\d+\.\d+\.\d+)(`\))/g,
          expected: core,
          replace: `$1${core}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt WooCommerce ZIP filename',
          regex: /(usdhook-woocommerce-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt WHMCS ZIP filename',
          regex: /(usdhook-whmcs-)(\d+\.\d+\.\d+)(\.zip)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
        {
          name: 'website/llms-full.txt WooCommerce version mentions',
          regex: /(WooCommerce `?v)(\d+\.\d+\.\d+)\b/g,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 3,
        },
        {
          name: 'website/llms-full.txt WHMCS version mentions',
          regex: /(WHMCS `?v)(\d+\.\d+\.\d+)\b/g,
          expected: whmcs,
          replace: `$1${whmcs}`,
          minMatches: 3,
        },
      ],
    },

    // 12. Official WooCommerce & WHMCS PHP plugins
    {
      relPath: 'plugins/usdhook-woocommerce/usdhook-woocommerce.php',
      checks: [
        {
          name: 'WooCommerce plugin header Version',
          regex: /(\*\s*Version:\s*)(\d+\.\d+\.\d+)\b/g,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 1,
        },
        {
          name: 'WooCommerce USDHOOK_WC_VERSION constant',
          regex: /(define\('USDHOOK_WC_VERSION',\s*')(\d+\.\d+\.\d+)('\);)/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'plugins/usdhook-woocommerce/readme.txt',
      checks: [
        {
          name: 'WooCommerce readme.txt Stable tag',
          regex: /(^Stable tag:\s*)(\d+\.\d+\.\d+)\b/gm,
          expected: wc,
          replace: `$1${wc}`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'plugins/usdhook-woocommerce/includes/class-usdhook-api.php',
      checks: [
        {
          name: 'WooCommerce API fallback User-Agent version',
          regex: /(defined\('USDHOOK_WC_VERSION'\)\s*\?\s*USDHOOK_WC_VERSION\s*:\s*')(\d+\.\d+\.\d+)(')/g,
          expected: wc,
          replace: `$1${wc}$3`,
          minMatches: 1,
        },
      ],
    },
    {
      relPath: 'plugins/usdhook-whmcs/modules/gateways/usdhook/client.php',
      checks: [
        {
          name: 'WHMCS USDHOOK_WHMCS_VERSION constant',
          regex: /(define\('USDHOOK_WHMCS_VERSION',\s*')(\d+\.\d+\.\d+)('\);)/g,
          expected: whmcs,
          replace: `$1${whmcs}$3`,
          minMatches: 1,
        },
      ],
    },
  ];
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

export function runVersionCheck({ rootDir = ROOT, expectTag = '' } = {}) {
  const errors = [];
  let cfg;
  try {
    cfg = loadVersionConfig(rootDir);
  } catch (err) {
    return { ok: false, errors: [err.message], checkedFiles: 0, checkedRules: 0, config: null };
  }

  if (expectTag) {
    const normalized = expectTag.trim();
    const expectedTag = `v${cfg.core}`;
    if (normalized !== expectedTag) {
      errors.push(
        `Git tag mismatch: expected "${expectedTag}" (from version.json core=${cfg.core}), got "${normalized}"`,
      );
    }
  }

  const rules = buildRules(cfg);
  let checkedRules = 0;

  for (const target of rules) {
    const fullPath = path.join(rootDir, target.relPath);
    if (!fs.existsSync(fullPath)) {
      errors.push(`${target.relPath}: file not found`);
      continue;
    }

    const content = fs.readFileSync(fullPath, 'utf8');

    if (target.jsonField) {
      checkedRules += 1;
      try {
        const parsed = JSON.parse(content);
        const actual = parsed[target.jsonField.key];
        if (actual !== target.jsonField.expected) {
          errors.push(
            `${target.relPath}: ${target.jsonField.name} is "${actual}", expected "${target.jsonField.expected}"`,
          );
        }
      } catch (err) {
        errors.push(`${target.relPath}: invalid JSON (${err.message})`);
      }
      continue;
    }

    for (const check of target.checks) {
      checkedRules += 1;
      const flags = check.regex.flags;
      const re = new RegExp(check.regex.source, flags);

      if (check.singleMatch) {
        const m = re.exec(content);
        if (!m) {
          errors.push(`${target.relPath}: pattern not found for "${check.name}"`);
          continue;
        }
        const line = lineNumberAt(content, m.index);
        if (check.expectedGroups) {
          const actualGroups = check.expectedGroups.map((_, idx) => m[idx + 1] ?? '');
          if (actualGroups.some((v, idx) => v !== check.expectedGroups[idx])) {
            errors.push(
              `${target.relPath}:${line}: ${check.name} is [${actualGroups.join(', ')}], expected [${check.expectedGroups.join(', ')}]`,
            );
          }
        } else if (m[2] !== check.expected) {
          errors.push(
            `${target.relPath}:${line}: ${check.name} is "${m[2]}", expected "${check.expected}"`,
          );
        }
        continue;
      }

      const matches = [...content.matchAll(re)];
      if (matches.length < (check.minMatches ?? 1)) {
        errors.push(
          `${target.relPath}: ${check.name} matched ${matches.length} time(s), expected at least ${check.minMatches ?? 1}`,
        );
        continue;
      }

      for (const m of matches) {
        const line = lineNumberAt(content, m.index);
        if (check.expectedGroups) {
          // Even capture groups hold the values (2, 4, ...)
          const actualGroups = check.expectedGroups.map((_, idx) => m[(idx + 1) * 2] ?? '');
          if (actualGroups.some((v, idx) => v !== check.expectedGroups[idx])) {
            errors.push(
              `${target.relPath}:${line}: ${check.name} is [${actualGroups.join(', ')}], expected [${check.expectedGroups.join(', ')}]`,
            );
          }
        } else if (m[2] !== check.expected) {
          errors.push(
            `${target.relPath}:${line}: ${check.name} is "${m[2]}", expected "${check.expected}"`,
          );
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    checkedFiles: rules.length,
    checkedRules,
    config: cfg,
  };
}

export function runVersionSync({ rootDir = ROOT } = {}) {
  const cfg = loadVersionConfig(rootDir);
  const rules = buildRules(cfg);
  const updatedFiles = [];

  for (const target of rules) {
    if (target.checkOnly) continue;

    const fullPath = path.join(rootDir, target.relPath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`${target.relPath}: file not found`);
    }

    const original = fs.readFileSync(fullPath, 'utf8');
    let next = original;

    if (target.jsonField) {
      const parsed = JSON.parse(original);
      if (parsed[target.jsonField.key] !== target.jsonField.expected) {
        parsed[target.jsonField.key] = target.jsonField.expected;
        const eol = original.includes('\r\n') ? '\r\n' : '\n';
        next = JSON.stringify(parsed, null, 2).replace(/\n/g, eol) + eol;
      }
    } else {
      for (const check of target.checks) {
        const re = new RegExp(check.regex.source, check.regex.flags);
        next = next.replace(re, check.replace);
      }
    }

    if (next !== original) {
      fs.writeFileSync(fullPath, next, 'utf8');
      updatedFiles.push(target.relPath);
    }
  }

  return { cfg, updatedFiles };
}

function parseCliArgs(argv) {
  const opts = {
    mode: 'check',
    expectTag: '',
    bumpCore: '',
    bumpWc: '',
    bumpWhmcs: '',
    date: '',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--check') {
      opts.mode = 'check';
    } else if (arg === '--sync') {
      opts.mode = 'sync';
    } else if (arg.startsWith('--expect-tag=')) {
      opts.expectTag = arg.slice('--expect-tag='.length).trim();
    } else if (arg === '--expect-tag') {
      opts.expectTag = (argv[++i] ?? '').trim();
    } else if (arg.startsWith('--bump=')) {
      opts.mode = 'sync';
      opts.bumpCore = arg.slice('--bump='.length).trim().replace(/^v/, '');
    } else if (arg === '--bump') {
      opts.mode = 'sync';
      opts.bumpCore = (argv[++i] ?? '').trim().replace(/^v/, '');
    } else if (arg.startsWith('--bump-wc=')) {
      opts.mode = 'sync';
      opts.bumpWc = arg.slice('--bump-wc='.length).trim().replace(/^v/, '');
    } else if (arg.startsWith('--bump-whmcs=')) {
      opts.mode = 'sync';
      opts.bumpWhmcs = arg.slice('--bump-whmcs='.length).trim().replace(/^v/, '');
    } else if (arg.startsWith('--date=')) {
      opts.date = arg.slice('--date='.length).trim();
    } else if (arg === '--date') {
      opts.date = (argv[++i] ?? '').trim();
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return opts;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`USDHook Version Guard (SSOT: version.json)

Usage:
  node scripts/version-guard.mjs --check [--expect-tag=vX.Y.Z]
  node scripts/version-guard.mjs --sync
  node scripts/version-guard.mjs --bump=X.Y.Z [--date=YYYY-MM-DD]
  node scripts/version-guard.mjs --bump-wc=X.Y.Z
  node scripts/version-guard.mjs --bump-whmcs=X.Y.Z`);
    return;
  }

  if (opts.bumpCore || opts.bumpWc || opts.bumpWhmcs) {
    const raw = JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8'));
    if (opts.bumpCore) {
      if (!SEMVER_RE.test(opts.bumpCore)) {
        throw new Error(`Invalid --bump SemVer "${opts.bumpCore}" (expected X.Y.Z)`);
      }
      raw.core = opts.bumpCore;
      raw.releaseDate = opts.date || todayIsoDate();
    }
    if (opts.bumpWc) {
      if (!SEMVER_RE.test(opts.bumpWc)) {
        throw new Error(`Invalid --bump-wc SemVer "${opts.bumpWc}" (expected X.Y.Z)`);
      }
      raw.plugins.woocommerce = opts.bumpWc;
    }
    if (opts.bumpWhmcs) {
      if (!SEMVER_RE.test(opts.bumpWhmcs)) {
        throw new Error(`Invalid --bump-whmcs SemVer "${opts.bumpWhmcs}" (expected X.Y.Z)`);
      }
      raw.plugins.whmcs = opts.bumpWhmcs;
    }
    if (opts.date && !ISO_DATE_RE.test(opts.date)) {
      throw new Error(`Invalid --date "${opts.date}" (expected YYYY-MM-DD)`);
    }
    fs.writeFileSync(VERSION_FILE, JSON.stringify(raw, null, 2) + '\n', 'utf8');
    console.log(`[ok] Updated version.json -> core=${raw.core}, releaseDate=${raw.releaseDate}, wc=${raw.plugins.woocommerce}, whmcs=${raw.plugins.whmcs}`);
  }

  if (opts.mode === 'sync') {
    const { cfg, updatedFiles } = runVersionSync();
    if (updatedFiles.length === 0) {
      console.log(`[ok] All controlled files already match version.json (v${cfg.core}).`);
    } else {
      console.log(`[ok] Synced ${updatedFiles.length} file(s) to v${cfg.core}:`);
      for (const f of updatedFiles) console.log(`  - ${f}`);
    }
    const checkRes = runVersionCheck({ expectTag: opts.expectTag });
    if (!checkRes.ok) {
      console.warn('\n[WARN] Remaining check items (manual action required, e.g. CHANGELOG.md):');
      for (const e of checkRes.errors) console.warn(`  - ${e}`);
      process.exit(1);
    }
    console.log(`[ok] Version parity verified (${checkRes.checkedFiles} files, ${checkRes.checkedRules} rules).`);
    return;
  }

  const res = runVersionCheck({ expectTag: opts.expectTag });
  if (!res.ok) {
    console.error(`[ERROR] Version drift detected (SSOT: version.json${res.config ? ` v${res.config.core}` : ''}):`);
    for (const e of res.errors) console.error(`  - ${e}`);
    console.error('\nRun `node scripts/version-guard.mjs --sync` (and update CHANGELOG.md if needed) to fix.');
    process.exit(1);
  }

  console.log(
    `[ok] Version parity verified: core=v${res.config.core} (${res.config.releaseDate}), woocommerce=v${res.config.plugins.woocommerce}, whmcs=v${res.config.plugins.whmcs} (${res.checkedFiles} files, ${res.checkedRules} rules).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    main();
  } catch (err) {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }
}
