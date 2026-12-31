#!/usr/bin/env node
/**
 * USDHook Automated Sitemap & SEO/GEO Date Synchronizer
 *
 * Pure Node.js (zero external npm dependencies; Node >= 18).
 * Deterministically builds and verifies website/sitemap.xml across all indexable
 * bilingual (EN + /zh/) static HTML pages and enforces release-date parity with
 * version.json, CHANGELOG*.md, website/llms.txt, and website/llms-full.txt.
 *
 * How <lastmod> is computed per page (deterministic, CI-safe):
 *   1. Reads canonical release baseline from version.json (core + releaseDate)
 *      and verifies parity with the top entry of CHANGELOG.md & CHANGELOG_ZH.md.
 *   2. Discovers all indexable EN & /zh/ routes under website/ (skipping 404.html,
 *      noindex pages, and verification files) and enforces strict EN/ZH mirroring.
 *   3. Extracts each page's latest JSON-LD "dateModified" (YYYY-MM-DD), if present,
 *      and sets <lastmod> = max(pageDateModified, releaseDate) so no route stays
 *      stuck on an outdated pre-release date while recent page edits remain accurate.
 *   4. Syncs / verifies website/llms.txt and website/llms-full.txt update dates &
 *      canonical version against the latest release.
 *
 * Usage:
 *   node scripts/sync-sitemap.mjs          # Sync sitemap.xml (+ llms*.txt release dates if stale)
 *   node scripts/sync-sitemap.mjs --check  # Verify zero drift (CI / pre-deploy guardrail)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadVersionConfig } from "./version-guard.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const SITE_ORIGIN = "https://" + "usdhook.com";
const SITEMAP_NS = "http://" + "www.sitemaps.org/schemas/sitemap/0.9";
const XHTML_NS = "http://" + "www.w3.org/1999/xhtml";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PREFERRED_ROUTE_ORDER = [
  "",
  "demo",
  "about",
  "benchmarks",
  "terms",
  "privacy",
  "changelog",
];
const IGNORED_TOP_DIRS = new Set(["assets", ".well-known", "zh"]);

function maxIsoDate(a, b) {
  if (!a) return b || "";
  if (!b) return a;
  return a >= b ? a : b;
}

function parseTopChangelogRelease(rootDir, filename) {
  const fullPath = path.join(rootDir, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing ${filename} at repository root`);
  }
  const raw = fs.readFileSync(fullPath, "utf8");
  const m = raw.match(/^##\s+\[(\d+\.\d+\.\d+)\]\s+-\s+(\d{4}-\d{2}-\d{2})\s*$/m);
  if (!m) {
    throw new Error(`${filename}: no release heading matching "## [X.Y.Z] - YYYY-MM-DD" found`);
  }
  return { version: m[1], date: m[2] };
}

function isNoindexHtml(html) {
  return /<meta\s+[^>]*name=["']robots["'][^>]*content=["'][^"']*\bnoindex\b/i.test(html);
}

function extractLatestDateModified(html) {
  let latest = "";
  for (const m of html.matchAll(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})"/g)) {
    if (ISO_DATE_RE.test(m[1])) {
      latest = maxIsoDate(latest, m[1]);
    }
  }
  return latest;
}

function discoverRoutes(baseDir, relPrefix = "", skipDirs = new Set()) {
  const routes = [];
  if (!fs.existsSync(baseDir)) return routes;

  const indexFile = path.join(baseDir, "index.html");
  if (fs.existsSync(indexFile) && fs.statSync(indexFile).isFile()) {
    const html = fs.readFileSync(indexFile, "utf8");
    if (!isNoindexHtml(html)) {
      routes.push({
        slug: relPrefix,
        filePath: indexFile,
        dateModified: extractLatestDateModified(html),
      });
    }
  }

  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    if (!relPrefix && skipDirs.has(entry.name)) continue;

    const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    routes.push(...discoverRoutes(path.join(baseDir, entry.name), nextRel));
  }

  return routes;
}

function sortSlugs(slugs) {
  const orderMap = new Map(PREFERRED_ROUTE_ORDER.map((slug, idx) => [slug, idx]));
  return [...slugs].sort((a, b) => {
    const ia = orderMap.has(a) ? orderMap.get(a) : Number.MAX_SAFE_INTEGER;
    const ib = orderMap.has(b) ? orderMap.get(b) : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return a.localeCompare(b);
  });
}

function buildRouteUrl(slug, lang) {
  if (lang === "zh") {
    return slug ? `${SITE_ORIGIN}/zh/${slug}/` : `${SITE_ORIGIN}/zh/`;
  }
  return slug ? `${SITE_ORIGIN}/${slug}/` : `${SITE_ORIGIN}/`;
}

function renderUrlEntry({ loc, lastmod, enUrl, zhUrl }) {
  return [
    "  <url>",
    `    <loc>${loc}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
    `    <xhtml:link rel="alternate" hreflang="en" href="${enUrl}" />`,
    `    <xhtml:link rel="alternate" hreflang="zh-CN" href="${zhUrl}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${enUrl}" />`,
    "  </url>",
  ].join("\n");
}

function computeLlmsSync(rootDir, { core, releaseDate }) {
  const results = [];

  const llmsPath = path.join(rootDir, "website", "llms.txt");
  if (fs.existsSync(llmsPath)) {
    const current = fs.readFileSync(llmsPath, "utf8");
    const re = /(- \*\*Latest Release\*\*: `v)(\d+\.\d+\.\d+)(` \(Updated: `)(\d{4}-\d{2}-\d{2})(`\))/g;
    const matches = [...current.matchAll(re)];
    const expected = current.replace(re, `$1${core}$3${releaseDate}$5`);
    results.push({
      relPath: "website/llms.txt",
      fullPath: llmsPath,
      matched: matches.length > 0,
      current,
      expected,
    });
  }

  const llmsFullPath = path.join(rootDir, "website", "llms-full.txt");
  if (fs.existsSync(llmsFullPath)) {
    const current = fs.readFileSync(llmsFullPath, "utf8");
    const re = /(\*Last updated: `)(\d{4}-\d{2}-\d{2})(` · Canonical version: `v)(\d+\.\d+\.\d+)(`\*)/g;
    const matches = [...current.matchAll(re)];
    const expected = current.replace(re, `$1${releaseDate}$3${core}$5`);
    results.push({
      relPath: "website/llms-full.txt",
      fullPath: llmsFullPath,
      matched: matches.length > 0,
      current,
      expected,
    });
  }

  return results;
}

export function computeExpectedSitemap({ rootDir = ROOT, releaseDateOverride = "" } = {}) {
  const siteDir = path.join(rootDir, "website");
  const errors = [];

  const versionCfg = loadVersionConfig(rootDir);
  const enTop = parseTopChangelogRelease(rootDir, "CHANGELOG.md");
  const zhTop = parseTopChangelogRelease(rootDir, "CHANGELOG_ZH.md");

  if (enTop.version !== versionCfg.core || enTop.date !== versionCfg.releaseDate) {
    errors.push(
      `CHANGELOG.md top release [${enTop.version}] - ${enTop.date} does not match version.json (v${versionCfg.core} / ${versionCfg.releaseDate})`,
    );
  }
  if (zhTop.version !== versionCfg.core || zhTop.date !== versionCfg.releaseDate) {
    errors.push(
      `CHANGELOG_ZH.md top release [${zhTop.version}] - ${zhTop.date} does not match version.json (v${versionCfg.core} / ${versionCfg.releaseDate})`,
    );
  }

  const releaseDate = maxIsoDate(
    releaseDateOverride || versionCfg.releaseDate,
    maxIsoDate(enTop.date, zhTop.date),
  );

  const enRoutes = discoverRoutes(siteDir, "", IGNORED_TOP_DIRS);
  const zhRoutes = discoverRoutes(path.join(siteDir, "zh"), "");

  const enMap = new Map(enRoutes.map((r) => [r.slug, r]));
  const zhMap = new Map(zhRoutes.map((r) => [r.slug, r]));
  const allSlugs = sortSlugs(new Set([...enMap.keys(), ...zhMap.keys()]));

  const urlBlocks = [];
  const routeSummary = [];

  for (const slug of allSlugs) {
    const enRoute = enMap.get(slug);
    const zhRoute = zhMap.get(slug);
    const displaySlug = slug ? `/${slug}/` : "/";

    if (!enRoute) {
      errors.push(`website/zh${displaySlug}: missing English mirror page at website${displaySlug}index.html`);
      continue;
    }
    if (!zhRoute) {
      errors.push(`website${displaySlug}: missing Chinese mirror page at website/zh${displaySlug}index.html`);
      continue;
    }

    const enUrl = buildRouteUrl(slug, "en");
    const zhUrl = buildRouteUrl(slug, "zh");
    const enLastmod = maxIsoDate(enRoute.dateModified, releaseDate);
    const zhLastmod = maxIsoDate(zhRoute.dateModified, releaseDate);

    urlBlocks.push(renderUrlEntry({ loc: enUrl, lastmod: enLastmod, enUrl, zhUrl }));
    urlBlocks.push(renderUrlEntry({ loc: zhUrl, lastmod: zhLastmod, enUrl, zhUrl }));
    routeSummary.push({ slug: displaySlug, enLastmod, zhLastmod });
  }

  const expectedXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<urlset",
    `  xmlns="${SITEMAP_NS}"`,
    `  xmlns:xhtml="${XHTML_NS}">`,
    ...urlBlocks,
    "</urlset>",
    "",
  ].join("\n");

  const sitemapPath = path.join(siteDir, "sitemap.xml");
  const currentXml = fs.existsSync(sitemapPath) ? fs.readFileSync(sitemapPath, "utf8") : "";

  const llmsTargets = computeLlmsSync(rootDir, {
    core: versionCfg.core,
    releaseDate: versionCfg.releaseDate,
  });

  for (const item of llmsTargets) {
    if (!item.matched) {
      errors.push(`${item.relPath}: missing canonical version / updated date header`);
    }
  }

  return {
    errors,
    versionCfg,
    releaseDate,
    routeSummary,
    sitemap: {
      relPath: "website/sitemap.xml",
      fullPath: sitemapPath,
      current: currentXml,
      expected: expectedXml,
    },
    llmsTargets,
  };
}

export function syncSitemap({ rootDir = ROOT, releaseDateOverride = "" } = {}) {
  const plan = computeExpectedSitemap({ rootDir, releaseDateOverride });
  if (plan.errors.length > 0) {
    throw new Error(`Sitemap sync blocked:\n  - ${plan.errors.join("\n  - ")}`);
  }

  const written = [];
  const normCurrent = plan.sitemap.current.replace(/\r\n/g, "\n");
  const normExpected = plan.sitemap.expected.replace(/\r\n/g, "\n");
  if (normCurrent !== normExpected) {
    fs.writeFileSync(plan.sitemap.fullPath, plan.sitemap.expected, "utf8");
    written.push(plan.sitemap.relPath);
  }

  for (const item of plan.llmsTargets) {
    if (item.current.replace(/\r\n/g, "\n") !== item.expected.replace(/\r\n/g, "\n")) {
      fs.writeFileSync(item.fullPath, item.expected, "utf8");
      written.push(item.relPath);
    }
  }

  return {
    releaseDate: plan.releaseDate,
    core: plan.versionCfg.core,
    urlCount: plan.routeSummary.length * 2,
    written,
  };
}

export function runSitemapCheck({ rootDir = ROOT, releaseDateOverride = "" } = {}) {
  let plan;
  try {
    plan = computeExpectedSitemap({ rootDir, releaseDateOverride });
  } catch (err) {
    return { ok: false, errors: [err.message], urlCount: 0, releaseDate: "", core: "" };
  }

  const errors = [...plan.errors];

  if (!fs.existsSync(plan.sitemap.fullPath)) {
    errors.push("website/sitemap.xml: missing file (run `node scripts/sync-sitemap.mjs`)");
  } else {
    const actual = plan.sitemap.current.replace(/\r\n/g, "\n").trimEnd();
    const expected = plan.sitemap.expected.replace(/\r\n/g, "\n").trimEnd();
    if (actual !== expected) {
      errors.push(
        `website/sitemap.xml: out of sync with website pages or latest release date (${plan.releaseDate}); run \`node scripts/sync-sitemap.mjs\``,
      );
    }
  }

  for (const item of plan.llmsTargets) {
    if (item.matched && item.current.replace(/\r\n/g, "\n") !== item.expected.replace(/\r\n/g, "\n")) {
      errors.push(
        `${item.relPath}: version/date out of sync with latest release v${plan.versionCfg.core} (${plan.versionCfg.releaseDate}); run \`node scripts/sync-sitemap.mjs\``,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    urlCount: plan.routeSummary.length * 2,
    releaseDate: plan.releaseDate,
    core: plan.versionCfg.core,
  };
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  if (args.includes("-h") || args.includes("--help")) {
    console.log(
      `USDHook Automated Sitemap & SEO/GEO Date Synchronizer\n\nUsage:\n  node scripts/sync-sitemap.mjs          Sync website/sitemap.xml & llms*.txt dates\n  node scripts/sync-sitemap.mjs --check  Verify sitemap.xml & llms*.txt have zero date drift`,
    );
    return;
  }

  if (checkOnly) {
    const res = runSitemapCheck();
    if (!res.ok) {
      console.error("[ERROR] Sitemap & SEO date guardrail failed:");
      for (const e of res.errors) console.error(`  - ${e}`);
      process.exit(1);
    }
    console.log(
      `[ok] Sitemap & SEO/GEO dates verified (${res.urlCount} URLs, baseline v${res.core} · ${res.releaseDate}).`,
    );
    return;
  }

  const res = syncSitemap();
  if (res.written.length === 0) {
    console.log(
      `[ok] Sitemap & llms*.txt already up to date (${res.urlCount} URLs, baseline v${res.core} · ${res.releaseDate}).`,
    );
  } else {
    console.log(
      `[ok] Synced sitemap & SEO/GEO dates (${res.urlCount} URLs, baseline v${res.core} · ${res.releaseDate}):`,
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
