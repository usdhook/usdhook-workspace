#!/usr/bin/env node
/**
 * USDHook Official Website — Cloudflare Pages Deployment Script
 *
 * Features:
 * - Pure Node.js built-in modules with zero external dependencies (Node.js >= 18, recommended >= 20)
 * - Injects CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID per child process, isolated from global wrangler login state
 * - Windows Node 20.12+/22+/24+ safe (invokes bundled npx-cli.js directly to avoid CVE-2024-27980 EINVAL)
 * - Pre-deploy guardrails: required files, leaked secret/temp file blocker, JSON-LD, canonical/SEO & brand checks
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runBrandCheck } from "./brand-assets.mjs";
import { runChangelogCheck } from "./build-changelog.mjs";
import { runSitemapCheck } from "./sync-sitemap.mjs";
import { runVersionCheck } from "./version-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SITE_DIR = path.join(ROOT, "website");
const STAGE_DIR = path.join(ROOT, ".wrangler", "site-dist");

const REQUIRED_ENTRIES = [
  { relPath: "index.html", type: "file" },
  { relPath: "404.html", type: "file" },
  { relPath: "zh/index.html", type: "file" },
  { relPath: "demo/index.html", type: "file" },
  { relPath: "zh/demo/index.html", type: "file" },
  { relPath: "about/index.html", type: "file" },
  { relPath: "zh/about/index.html", type: "file" },
  { relPath: "benchmarks/index.html", type: "file" },
  { relPath: "zh/benchmarks/index.html", type: "file" },
  { relPath: "changelog/index.html", type: "file" },
  { relPath: "zh/changelog/index.html", type: "file" },
  { relPath: "changelog/feed.xml", type: "file" },
  { relPath: "terms/index.html", type: "file" },
  { relPath: "zh/terms/index.html", type: "file" },
  { relPath: "privacy/index.html", type: "file" },
  { relPath: "zh/privacy/index.html", type: "file" },
  { relPath: ".well-known/security.txt", type: "file" },
  { relPath: "robots.txt", type: "file" },
  { relPath: "sitemap.xml", type: "file" },
  { relPath: "llms.txt", type: "file" },
  { relPath: "llms-full.txt", type: "file" },
  { relPath: "_headers", type: "file" },
  { relPath: "site.webmanifest", type: "file" },
  { relPath: "favicon.svg", type: "file" },
  { relPath: "favicon.ico", type: "file" },
  { relPath: "favicon-48x48.png", type: "file" },
  { relPath: "favicon-32x32.png", type: "file" },
  { relPath: "favicon-16x16.png", type: "file" },
  { relPath: "android-chrome-192x192.png", type: "file" },
  { relPath: "apple-touch-icon-180x180.png", type: "file" },
  { relPath: "assets/og-card.png", type: "file" },
  { relPath: "assets/checkout.png", type: "file" },
  { relPath: "assets/admin-overview.png", type: "file" },
];

const FORBIDDEN_FILE_PATTERNS = [
  /^\.env(\.|$)/i,
  /\.(csv|zip|db|sqlite|sqlite3|key|pem|bak|backup|log)$/i,
  /^CNAME$/i,
];

function printHelp() {
  console.log(`Cloudflare Pages Deployment Script (USDHook Website)

Usage:
  node scripts/deploy-website-cf.mjs [options]
  node scripts/deploy-website-cf.mjs --whoami [--env-file=<path>]
  node scripts/deploy-website-cf.mjs --list-projects [--env-file=<path>]
  node scripts/deploy-website-cf.mjs --list-deployments [--env-file=<path>]

Options:
  --whoami                   Verify wrangler whoami with the configured API token (no upload)
  --list-projects            List Cloudflare Pages project names under the configured account
  --list-deployments         List recent deployments for the configured CF_PROJECT
  --dry-run                  Dry-run mode: run pre-deploy safety & SEO checks without uploading
  --skip-checks              Skip pre-deploy safety & SEO checks (emergency use only)
  --branch=<branch>          Override CF_BRANCH in .env.deploy (e.g. preview)
  --env-file=<path>          Specify env config file path (default: .env.deploy)
  -h, --help                 Show this help message

Examples:
  node scripts/deploy-website-cf.mjs --whoami
  node scripts/deploy-website-cf.mjs --list-projects
  node scripts/deploy-website-cf.mjs --list-deployments
  node scripts/deploy-website-cf.mjs --dry-run
  node scripts/deploy-website-cf.mjs
  node scripts/deploy-website-cf.mjs --branch=preview`);
}

function fail(message, exitCode = 1) {
  console.error(`\n[ERROR] ${message}`);
  process.exit(exitCode);
}

function parseCliArgs(argv) {
  const opts = {
    whoami: false,
    listProjects: false,
    listDeployments: false,
    dryRun: false,
    skipChecks: false,
    branchOverride: "",
    envFile: path.join(ROOT, ".env.deploy"),
    help: false,
  };

  for (const arg of argv) {
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--skip-checks") {
      opts.skipChecks = true;
    } else if (arg === "--whoami" || arg.startsWith("--whoami=")) {
      opts.whoami = true;
    } else if (arg === "--list-projects" || arg.startsWith("--list-projects=")) {
      opts.listProjects = true;
    } else if (arg === "--list-deployments" || arg.startsWith("--list-deployments=")) {
      opts.listDeployments = true;
    } else if (arg.startsWith("--branch=")) {
      opts.branchOverride = arg.slice("--branch=".length).trim();
    } else if (arg.startsWith("--env-file=")) {
      const rawPath = arg.slice("--env-file=".length).trim();
      if (!rawPath) {
        fail("--env-file cannot be empty");
      }
      opts.envFile = path.resolve(ROOT, rawPath);
    } else {
      fail(`Unknown argument: ${arg}\nRun --help to see available options.`);
    }
  }

  return opts;
}

function loadEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;

  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const line = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length).trim()
      : trimmed;

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();

    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }

    result[key] = val;
  }

  return result;
}

function quoteWinShellArg(value) {
  return /[\s"&|<>^()]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

/**
 * On Windows Node.js 20.12+/22+/24+, calling spawnSync('npx.cmd', ..., { shell: false })
 * directly triggers CVE-2024-27980 protection and fails with EINVAL.
 * Locate npx-cli.js bundled with Node and invoke it via process.execPath directly.
 */
function resolveNpmCliScript(toolName) {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, "node_modules", "npm", "bin", `${toolName}-cli.js`),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", `${toolName}-cli.js`),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

function runNpmTool(toolName, cmdArgs, { cwd = ROOT, env = process.env } = {}) {
  const cliScript = resolveNpmCliScript(toolName);
  let res;

  if (cliScript) {
    res = spawnSync(process.execPath, [cliScript, ...cmdArgs], {
      cwd,
      env,
      stdio: "inherit",
      shell: false,
    });
  } else if (process.platform === "win32") {
    res = spawnSync(`${toolName}.cmd`, cmdArgs.map(quoteWinShellArg), {
      cwd,
      env,
      stdio: "inherit",
      shell: true,
    });
  } else {
    res = spawnSync(toolName, cmdArgs, {
      cwd,
      env,
      stdio: "inherit",
      shell: false,
    });
  }

  if (res.error) {
    fail(`Failed to start command (${toolName} ${cmdArgs.join(" ")}): ${res.error.message}`);
  }
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function buildIsolatedWranglerEnv(token, accountId) {
  const isolated = {
    ...process.env,
    CLOUDFLARE_API_TOKEN: token,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    WRANGLER_SEND_METRICS: "false",
  };
  delete isolated.CF_API_TOKEN;
  delete isolated.CF_ACCOUNT_ID;
  return isolated;
}

function clearLocalWranglerCache() {
  const cacheDir = path.join(ROOT, ".wrangler", "cache");
  if (fs.existsSync(cacheDir)) {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
}

function assertWranglerNodeVersion() {
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (major < 18) {
    fail(
      `Wrangler requires Node.js >= 18 (recommended >= 20), but current runtime is v${process.versions.node}.`,
    );
  }
}

function runWrangler(wranglerArgs, { label, token, accountId }) {
  assertWranglerNodeVersion();

  if (!token || !accountId) {
    fail(
      `[${label}] Missing API Token or Account ID. Configure CF_API_TOKEN and CF_ACCOUNT_ID in .env.deploy (or process environment variables).`,
    );
  }

  clearLocalWranglerCache();
  const isolatedEnv = buildIsolatedWranglerEnv(token, accountId);
  runNpmTool("npx", ["--yes", "wrangler", ...wranglerArgs], {
    cwd: ROOT,
    env: isolatedEnv,
  });
}

function getDeployConfig(getCfg, branchOverride) {
  const project = getCfg("CF_PROJECT", "usdhook");
  return {
    label: project ? `Cloudflare Pages (${project})` : "Cloudflare Pages",
    token: getCfg("CF_API_TOKEN"),
    accountId: getCfg("CF_ACCOUNT_ID"),
    project,
    branch: branchOverride || getCfg("CF_BRANCH", "main"),
  };
}

function walkFiles(dir, baseDir = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      out.push({ rel, name: entry.name, isDir: true, full });
      out.push(...walkFiles(full, baseDir));
    } else {
      out.push({ rel, name: entry.name, isDir: false, full });
    }
  }
  return out;
}

function verifySiteArtifacts() {
  if (!fs.existsSync(SITE_DIR)) {
    fail(`Site directory does not exist: ${SITE_DIR}`);
  }

  // 1. Required files check
  const missing = [];
  for (const item of REQUIRED_ENTRIES) {
    const fullPath = path.join(SITE_DIR, item.relPath);
    if (!fs.existsSync(fullPath)) {
      missing.push(item.relPath);
      continue;
    }
    const stat = fs.statSync(fullPath);
    if (item.type === "dir" && !stat.isDirectory()) {
      missing.push(`${item.relPath} (expected directory)`);
    } else if (item.type === "file" && !stat.isFile()) {
      missing.push(`${item.relPath} (expected file)`);
    }
  }
  if (missing.length > 0) {
    fail(`website/ is missing required file(s): ${missing.join(", ")}`);
  }

  // 2. Forbidden / leaked file check
  const allEntries = walkFiles(SITE_DIR);
  const forbidden = allEntries.filter((entry) =>
    FORBIDDEN_FILE_PATTERNS.some((re) => re.test(entry.name) || re.test(entry.rel)),
  );
  if (forbidden.length > 0) {
    fail(
      `Refusing to deploy: found forbidden/sensitive file(s) inside website/:\n  - ${forbidden
        .map((e) => e.rel)
        .join("\n  - ")}`,
    );
  }

  // 3. SEO, JSON-LD & Brand regression checks
  const htmlFiles = allEntries.filter(
    (e) => !e.isDir && e.rel.endsWith(".html") && !e.name.startsWith("google"),
  );
  const seoErrors = [];

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file.full, "utf8");

    // JSON-LD validity
    const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
    for (let i = 0; i < ldBlocks.length; i += 1) {
      try {
        JSON.parse(ldBlocks[i][1]);
      } catch (err) {
        seoErrors.push(`${file.rel}: invalid JSON-LD block #${i + 1} (${err.message})`);
      }
    }

    // 404.html: enforce true noindex error page (no canonical, root-absolute assets & nav)
    if (file.rel === "404.html") {
      if (!/<meta\s+[^>]*name="robots"\s+content="[^"]*\bnoindex\b/i.test(html)) {
        seoErrors.push('404.html: missing <meta name="robots" content="noindex">');
      }
      if (/<link\s+rel="canonical"/i.test(html)) {
        seoErrors.push("404.html: must not declare <link rel=\"canonical\">");
      }
      for (const requiredHref of ['href="/"', 'href="/demo/"', 'href="/benchmarks/"', 'href="/changelog/"']) {
        if (!html.includes(requiredHref)) {
          seoErrors.push(`404.html: missing navigation link ${requiredHref}`);
        }
      }
      if (!html.includes('href="/assets/style.css') || !html.includes('src="/assets/app.js')) {
        seoErrors.push("404.html: CSS/JS assets must use root-absolute /assets/... paths");
      }
    } else {
      // Canonical must point to https://usdhook.com/... and never end with .html
      const canonMatch = html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i);
      if (!canonMatch) {
        seoErrors.push(`${file.rel}: missing <link rel="canonical">`);
      } else {
        if (!canonMatch[1].startsWith("https://usdhook.com/")) {
          seoErrors.push(`${file.rel}: canonical does not use https://usdhook.com/ (${canonMatch[1]})`);
        }
        if (/\.html$/i.test(canonMatch[1])) {
          seoErrors.push(`${file.rel}: canonical points to .html URL (${canonMatch[1]})`);
        }
      }
    }

    // Brand guardrail
    if (/openpaygate/i.test(html)) {
      seoErrors.push(`${file.rel}: contains legacy brand string "openpaygate"`);
    }
  }

  // _headers guardrail: prevent sitemap.xml from being indexed
  const headersRaw = fs.readFileSync(path.join(SITE_DIR, "_headers"), "utf8");
  if (!/^\/sitemap\.xml\r?\n(?:[ \t]+.+\r?\n)*?[ \t]+X-Robots-Tag:\s*noindex\b/im.test(headersRaw)) {
    seoErrors.push("_headers: missing `/sitemap.xml` rule with `X-Robots-Tag: noindex`");
  }

  // _redirects guardrail: block global SPA 200 fallback that would re-introduce Soft 404
  const redirectsPath = path.join(SITE_DIR, "_redirects");
  if (fs.existsSync(redirectsPath)) {
    const redirectsRaw = fs.readFileSync(redirectsPath, "utf8");
    if (/^\s*\/\*\s+\/index\.html\s+200\b/m.test(redirectsRaw)) {
      seoErrors.push("_redirects: forbidden global `/* /index.html 200` SPA fallback causes Soft 404");
    }
  }

  // Text SEO files brand & sitemap URL checks
  const sitemapXml = fs.readFileSync(path.join(SITE_DIR, "sitemap.xml"), "utf8");
  if (/\.html<\/loc>/i.test(sitemapXml)) {
    seoErrors.push("sitemap.xml: contains .html <loc> URL(s) that 308-redirect on Cloudflare Pages");
  }
  if (/openpaygate/i.test(sitemapXml)) {
    seoErrors.push("sitemap.xml: contains legacy brand string");
  }

  for (const textRel of ["robots.txt", "llms.txt", "llms-full.txt", "site.webmanifest"]) {
    const content = fs.readFileSync(path.join(SITE_DIR, textRel), "utf8");
    if (/openpaygate/i.test(content)) {
      seoErrors.push(`${textRel}: contains legacy brand string`);
    }
  }

  // 4. Brand asset SSOT & pixel-fingerprint anti-drift check
  const brandRes = runBrandCheck();
  if (!brandRes.ok) {
    seoErrors.push(...brandRes.errors.map((e) => `brand-assets: ${e}`));
  }

  // 5. Version SSOT parity check (version.json vs website/JSON-LD/llms*.txt/docs/code)
  const versionRes = runVersionCheck();
  if (!versionRes.ok) {
    seoErrors.push(...versionRes.errors.map((e) => `version-guard: ${e}`));
  }

  // 6. Bilingual changelog parity, privacy blocklist & compiled artifact freshness check
  const changelogRes = runChangelogCheck();
  if (!changelogRes.ok) {
    seoErrors.push(...changelogRes.errors.map((e) => `changelog: ${e}`));
  }

  // 7. Automated sitemap.xml & llms*.txt freshness / EN-ZH mirror parity check
  const sitemapRes = runSitemapCheck();
  if (!sitemapRes.ok) {
    seoErrors.push(...sitemapRes.errors.map((e) => `sitemap: ${e}`));
  }

  if (seoErrors.length > 0) {
    fail(`Pre-deploy SEO/Brand/Version guardrail failed:\n  - ${seoErrors.join("\n  - ")}`);
  }

  console.log(
    `==> Verified website/ (${htmlFiles.length} HTML pages incl. 404.html, ${sitemapRes.urlCount} sitemap URLs, ${REQUIRED_ENTRIES.length} required assets, 0 forbidden files, ${brandRes.checkedCount} brand targets, version v${versionRes.config.core} across ${versionRes.checkedFiles} files, JSON-LD / canonical / _headers / brand / version checks passed).`,
  );
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Copy website/ into an isolated staging directory (.wrangler/site-dist),
 * rename CSS/JS assets to <name>.<8-char-sha256>.<ext>, and rewrite HTML references.
 * Keeps source website/ clean for local preview while enabling immutable 1-year CDN caching.
 */
function buildHashedStage(srcDir, stageDir) {
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(stageDir), { recursive: true });
  fs.cpSync(srcDir, stageDir, { recursive: true });

  const assetsDir = path.join(stageDir, "assets");
  const hashMap = new Map();

  if (fs.existsSync(assetsDir)) {
    const assetFiles = walkFiles(assetsDir, stageDir).filter(
      (e) => !e.isDir && /\.(css|js)$/i.test(e.name),
    );

    for (const file of assetFiles) {
      const content = fs.readFileSync(file.full);
      const hash = crypto.createHash("sha256").update(content).digest("hex").slice(0, 8);
      const ext = path.extname(file.name);
      const base = file.name.slice(0, -ext.length);
      const hashedName = `${base}.${hash}${ext}`;
      const hashedFull = path.join(path.dirname(file.full), hashedName);
      const hashedRel = path.posix.join(path.posix.dirname(file.rel), hashedName);

      fs.renameSync(file.full, hashedFull);
      hashMap.set(file.rel, hashedRel);
    }
  }

  const htmlFiles = walkFiles(stageDir).filter(
    (e) => !e.isDir && e.rel.endsWith(".html") && !e.name.startsWith("google"),
  );

  let rewriteCount = 0;
  for (const htmlFile of htmlFiles) {
    let html = fs.readFileSync(htmlFile.full, "utf8");
    for (const [origRel, hashedRel] of hashMap.entries()) {
      const re = new RegExp(
        `((?:href|src)=["'][^"']*?)${escapeRegExp(origRel)}(?:\\?[^"']*)?(["'])`,
        "g",
      );
      html = html.replace(re, (_, prefix, quote) => {
        rewriteCount += 1;
        return `${prefix}${hashedRel}${quote}`;
      });
    }
    fs.writeFileSync(htmlFile.full, html, "utf8");
  }

  console.log(`==> Content-hashed ${hashMap.size} CSS/JS asset(s) in ${path.relative(ROOT, stageDir)} (${rewriteCount} HTML refs rewritten):`);
  for (const [origRel, hashedRel] of hashMap.entries()) {
    console.log(`    ${origRel} -> ${hashedRel}`);
  }
  return stageDir;
}

function deployPages({ label, dir, token, accountId, project, branch, dryRun }) {
  const effectiveProject = project || (dryRun ? "<UNSET_CF_PROJECT>" : "");
  if (!effectiveProject) {
    fail(`[${label}] Missing Cloudflare Pages project name. Check CF_PROJECT in .env.deploy.`);
  }
  if (!fs.existsSync(dir)) {
    fail(`[${label}] Upload directory does not exist: ${dir}`);
  }

  const wranglerArgs = [
    "pages",
    "deploy",
    dir,
    `--project-name=${effectiveProject}`,
    `--branch=${branch}`,
    "--commit-dirty=true",
  ];

  console.log(`\n==> [${label}] Pages project: ${effectiveProject}`);
  console.log(`==> [${label}] Deploy branch: ${branch}`);
  console.log(`==> [${label}] Upload directory: ${dir}`);

  if (dryRun) {
    console.log(
      `==> [${label}] Credentials: token=${token ? "configured" : "missing"}, accountId=${accountId ? "configured" : "missing"}`,
    );
    console.log(`[DRY-RUN] npx --yes wrangler ${wranglerArgs.join(" ")}`);
    return;
  }

  runWrangler(wranglerArgs, { label, token, accountId });
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const fileEnv = loadEnvFile(opts.envFile);
  const getCfg = (key, fallback = "") => process.env[key] || fileEnv[key] || fallback;
  const cfg = getDeployConfig(getCfg, opts.branchOverride);

  if (opts.whoami) {
    console.log(`\n=== [WHOAMI] ${cfg.label} ===`);
    runWrangler(["whoami"], cfg);
    return;
  }

  if (opts.listProjects) {
    console.log(`\n=== [PAGES PROJECTS] ${cfg.label} ===`);
    runWrangler(["pages", "project", "list"], cfg);
    return;
  }

  if (opts.listDeployments) {
    if (!cfg.project) {
      fail(`[${cfg.label}] Missing CF_PROJECT in .env.deploy.`);
    }
    console.log(`\n=== [PAGES DEPLOYMENTS] ${cfg.label} (${cfg.project}) ===`);
    runWrangler(["pages", "deployment", "list", `--project-name=${cfg.project}`], cfg);
    return;
  }

  console.log("\n=== [USDHook Website] Pre-Deploy Verification ===");
  if (opts.skipChecks) {
    console.log("Skipping pre-deploy checks (--skip-checks).");
  } else {
    verifySiteArtifacts();
  }

  const uploadDir = buildHashedStage(SITE_DIR, STAGE_DIR);

  deployPages({
    label: cfg.label,
    dir: uploadDir,
    token: cfg.token,
    accountId: cfg.accountId,
    project: cfg.project,
    branch: cfg.branch,
    dryRun: opts.dryRun,
  });

  console.log(`\n✅ ${opts.dryRun ? "Dry-run" : "Deployment"} completed.`);
}

main();
