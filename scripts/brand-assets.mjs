#!/usr/bin/env node
/**
 * USDHook Brand Asset Single Source of Truth (SSOT) & Anti-Drift Guardrail
 *
 * Pure Node.js (zero external npm dependencies; Node >= 18).
 *
 * Modes:
 *   node scripts/brand-assets.mjs --check   Verify SVGs, inline IconLogo, PNG pixel fingerprints,
 *                                           and cross-directory hash parity (default).
 *   node scripts/brand-assets.mjs --sync    Regenerate stale/missing brand-kit PNGs & canonical SVGs
 *                                           and sync all target copies across this repository.
 *
 * Optional flags:
 *   --strict-kit                            Fail if local git-ignored usdhook-brand-kit/ is absent.
 *   --extra-favicon-dir=<path>              Also check or sync favicon assets in an external directory.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ============================================================================
// Canonical Brand Geometry & SVG Definitions (Single Source of Truth)
// ============================================================================

const CANONICAL_PATH_512 = 'M156 144V284A100 100 0 0 0 356 284V212L308 256';
const CANONICAL_PATH_24 = 'M7.3 6.8V13.3A4.7 4.7 0 0 0 16.7 13.3V9.9L14.4 12.0';

const CANONICAL_SVGS = {
  'favicon.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <rect width="24" height="24" rx="6" fill="url(#uh-bg)"/>
  <path d="${CANONICAL_PATH_24}" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="16.7" cy="6.5" r="1.65" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#uh-bg)"/>
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo-rounded.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <rect width="512" height="512" fill="#0B1120"/>
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo-rounded-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <rect width="512" height="512" rx="112" fill="#09090B"/>
  <rect x="2" y="2" width="508" height="508" rx="110" stroke="#27272A" stroke-width="4"/>
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <rect width="512" height="512" fill="#FFFFFF"/>
  <path d="${CANONICAL_PATH_512}" stroke="#4F46E5" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-logo-rounded-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <rect width="512" height="512" rx="112" fill="#FFFFFF"/>
  <rect x="2" y="2" width="508" height="508" rx="110" stroke="#E4E4E7" stroke-width="4"/>
  <path d="${CANONICAL_PATH_512}" stroke="#4F46E5" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-mark-brand.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <path d="${CANONICAL_PATH_512}" stroke="#4F46E5" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-mark-brand-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#34D399"/>
</svg>\n`,

  'usdhook-mark-indigo.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <path d="${CANONICAL_PATH_512}" stroke="#4F46E5" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#4F46E5"/>
</svg>\n`,

  'usdhook-mark-white.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#FFFFFF"/>
</svg>\n`,

  'usdhook-mark-black.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <path d="${CANONICAL_PATH_512}" stroke="#09090B" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="356" cy="138" r="34" fill="#09090B"/>
</svg>\n`,

  'usdhook-wordmark-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <g transform="translate(20, 24) scale(0.21875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="158" y="109" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="84" font-weight="800" letter-spacing="-2.5">USDHook</text>
</svg>\n`,

  'usdhook-wordmark-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <g transform="translate(20, 24) scale(0.21875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="158" y="109" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="84" font-weight="800" letter-spacing="-2.5">USDHook</text>
</svg>\n`,

  'usdhook-wordmark-mono-black.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <g transform="translate(20, 24) scale(0.21875)">
    <path d="${CANONICAL_PATH_512}" stroke="#09090B" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#09090B"/>
  </g>
  <text x="158" y="109" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="84" font-weight="800" letter-spacing="-2.5">USDHook</text>
</svg>\n`,

  'usdhook-wordmark-mono-white.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <g transform="translate(20, 24) scale(0.21875)">
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#FFFFFF"/>
  </g>
  <text x="158" y="109" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="84" font-weight="800" letter-spacing="-2.5">USDHook</text>
</svg>\n`,

  'usdhook-wordmark-card-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <rect width="640" height="160" fill="#FFFFFF"/>
  <rect x="1" y="1" width="638" height="158" stroke="#E4E4E7" stroke-width="2"/>
  <g transform="translate(44, 28) scale(0.203125)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="174" y="107" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="78" font-weight="800" letter-spacing="-2.3">USDHook</text>
</svg>\n`,

  'usdhook-wordmark-card-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <defs>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
  </defs>
  <rect width="640" height="160" fill="#09090B"/>
  <rect x="1" y="1" width="638" height="158" stroke="#27272A" stroke-width="2"/>
  <g transform="translate(44, 28) scale(0.203125)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="174" y="107" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="78" font-weight="800" letter-spacing="-2.3">USDHook</text>
</svg>\n`,

  'usdhook-og-card-dark-1200x630.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" fill="none">
  <defs>
    <linearGradient id="uh-canvas" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#09090B"/>
      <stop offset="100%" stop-color="#111114"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo" cx="20%" cy="18%" r="58%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald" cx="85%" cy="82%" r="44%">
      <stop offset="0%" stop-color="#34D399" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#34D399" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#FFFFFF" stroke-opacity="0.035" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#uh-canvas)"/>
  <rect width="1200" height="630" fill="url(#uh-grid)"/>
  <rect width="1200" height="630" fill="url(#uh-glow-indigo)"/>
  <rect width="1200" height="630" fill="url(#uh-glow-emerald)"/>
  <rect x="28" y="28" width="1144" height="574" rx="24" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="1.5"/>
  <g transform="translate(88, 76) scale(0.1640625)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="194" y="138" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="56" font-weight="800" letter-spacing="-1.8">USDHook</text>
  <rect x="866" y="96" width="246" height="40" rx="20" fill="#FFFFFF" fill-opacity="0.05" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1.2"/>
  <text x="989" y="122" text-anchor="middle" fill="#D4D4D8" font-family="'JetBrains Mono', 'Inter', 'Segoe UI', sans-serif" font-size="16" font-weight="600" letter-spacing="0.8">OPEN-SOURCE · AGPL-3.0</text>
  <rect x="88" y="192" width="388" height="44" rx="22" fill="#34D399" fill-opacity="0.12" stroke="#34D399" stroke-opacity="0.38" stroke-width="1.5"/>
  <text x="282" y="221" text-anchor="middle" fill="#34D399" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="600">0% Fees  ·  100% Non-Custodial</text>
  <text x="88" y="318" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="64" font-weight="800" letter-spacing="-2">Accept USDT &amp; USDC</text>
  <text x="88" y="394" fill="#818CF8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="58" font-weight="800" letter-spacing="-1.6">Directly Into Your Own Wallet.</text>
  <text x="88" y="454" fill="#D4D4D8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="23" font-weight="400">Self-hosted payment gateway  ·  Single Go binary + SQLite  ·  Zero private keys</text>
  <line x1="88" y1="496" x2="1112" y2="496" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1"/>
  <text x="88" y="544" fill="#A1A1AA" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="1112" y="544" text-anchor="end" fill="#818CF8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="700">usdhook.com</text>
</svg>\n`,

  'usdhook-og-card-light-1200x630.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" fill="none">
  <defs>
    <linearGradient id="uh-canvas-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F6F8FA"/>
      <stop offset="100%" stop-color="#FFFFFF"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo-light" cx="18%" cy="16%" r="54%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald-light" cx="86%" cy="84%" r="42%">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid-light" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#09090B" stroke-opacity="0.04" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="url(#uh-canvas-light)"/>
  <rect width="1200" height="630" fill="url(#uh-grid-light)"/>
  <rect width="1200" height="630" fill="url(#uh-glow-indigo-light)"/>
  <rect width="1200" height="630" fill="url(#uh-glow-emerald-light)"/>
  <rect x="28" y="28" width="1144" height="574" rx="24" fill="#FFFFFF" fill-opacity="0.72" stroke="#E4E4E7" stroke-width="1.5"/>
  <g transform="translate(88, 76) scale(0.1640625)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="194" y="138" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="56" font-weight="800" letter-spacing="-1.8">USDHook</text>
  <rect x="866" y="96" width="246" height="40" rx="20" fill="#F4F4F5" stroke="#E4E4E7" stroke-width="1.2"/>
  <text x="989" y="122" text-anchor="middle" fill="#3F3F46" font-family="'JetBrains Mono', 'Inter', 'Segoe UI', sans-serif" font-size="16" font-weight="600" letter-spacing="0.8">OPEN-SOURCE · AGPL-3.0</text>
  <rect x="88" y="192" width="388" height="44" rx="22" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="1.5"/>
  <text x="282" y="221" text-anchor="middle" fill="#047857" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="600">0% Fees  ·  100% Non-Custodial</text>
  <text x="88" y="318" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="64" font-weight="800" letter-spacing="-2">Accept USDT &amp; USDC</text>
  <text x="88" y="394" fill="#4F46E5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="58" font-weight="800" letter-spacing="-1.6">Directly Into Your Own Wallet.</text>
  <text x="88" y="454" fill="#3F3F46" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="23" font-weight="400">Self-hosted payment gateway  ·  Single Go binary + SQLite  ·  Zero private keys</text>
  <line x1="88" y1="496" x2="1112" y2="496" stroke="#E4E4E7" stroke-width="1.5"/>
  <text x="88" y="544" fill="#52525B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="1112" y="544" text-anchor="end" fill="#4F46E5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="700">usdhook.com</text>
</svg>\n`,

  'usdhook-banner-1500x500.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500" width="1500" height="500" fill="none">
  <defs>
    <linearGradient id="uh-canvas" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#09090B"/>
      <stop offset="100%" stop-color="#111114"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo" cx="50%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald" cx="76%" cy="84%" r="38%">
      <stop offset="0%" stop-color="#34D399" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#34D399" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#FFFFFF" stroke-opacity="0.035" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1500" height="500" fill="url(#uh-canvas)"/>
  <rect width="1500" height="500" fill="url(#uh-grid)"/>
  <rect width="1500" height="500" fill="url(#uh-glow-indigo)"/>
  <rect width="1500" height="500" fill="url(#uh-glow-emerald)"/>
  <g transform="translate(502, 86) scale(0.1875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="626" y="160" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="78" font-weight="800" letter-spacing="-2.4">USDHook</text>
  <rect x="498" y="218" width="504" height="46" rx="23" fill="#34D399" fill-opacity="0.12" stroke="#34D399" stroke-opacity="0.38" stroke-width="1.5"/>
  <text x="750" y="248" text-anchor="middle" fill="#34D399" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600" letter-spacing="0.2">0% Fees  ·  100% Non-Custodial  ·  Self-Hosted</text>
  <text x="750" y="324" text-anchor="middle" fill="#F4F4F5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="34" font-weight="600" letter-spacing="-0.6">Open-Source Multi-Chain Stablecoin Payment Gateway</text>
  <text x="750" y="378" text-anchor="middle" fill="#A1A1AA" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="750" y="434" text-anchor="middle" fill="#818CF8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="600">usdhook.com   |   Single Go Binary + SQLite   |   AGPL-3.0</text>
</svg>\n`,

  'usdhook-banner-light-1500x500.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500" width="1500" height="500" fill="none">
  <defs>
    <linearGradient id="uh-canvas-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F6F8FA"/>
      <stop offset="100%" stop-color="#FFFFFF"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo-light" cx="50%" cy="16%" r="55%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald-light" cx="76%" cy="84%" r="38%">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid-light" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#09090B" stroke-opacity="0.04" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1500" height="500" fill="url(#uh-canvas-light)"/>
  <rect width="1500" height="500" fill="url(#uh-grid-light)"/>
  <rect width="1500" height="500" fill="url(#uh-glow-indigo-light)"/>
  <rect width="1500" height="500" fill="url(#uh-glow-emerald-light)"/>
  <g transform="translate(502, 86) scale(0.1875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="626" y="160" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="78" font-weight="800" letter-spacing="-2.4">USDHook</text>
  <rect x="498" y="218" width="504" height="46" rx="23" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="1.5"/>
  <text x="750" y="248" text-anchor="middle" fill="#047857" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600" letter-spacing="0.2">0% Fees  ·  100% Non-Custodial  ·  Self-Hosted</text>
  <text x="750" y="324" text-anchor="middle" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="34" font-weight="600" letter-spacing="-0.6">Open-Source Multi-Chain Stablecoin Payment Gateway</text>
  <text x="750" y="378" text-anchor="middle" fill="#52525B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="750" y="434" text-anchor="middle" fill="#4F46E5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="600">usdhook.com   |   Single Go Binary + SQLite   |   AGPL-3.0</text>
</svg>\n`,

  'usdhook-social-preview-1280x640.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" width="1280" height="640" fill="none">
  <defs>
    <linearGradient id="uh-canvas" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#09090B"/>
      <stop offset="100%" stop-color="#111114"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo" cx="22%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald" cx="84%" cy="80%" r="45%">
      <stop offset="0%" stop-color="#34D399" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#34D399" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#FFFFFF" stroke-opacity="0.035" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1280" height="640" fill="url(#uh-canvas)"/>
  <rect width="1280" height="640" fill="url(#uh-grid)"/>
  <rect width="1280" height="640" fill="url(#uh-glow-indigo)"/>
  <rect width="1280" height="640" fill="url(#uh-glow-emerald)"/>
  <rect x="32" y="32" width="1216" height="576" rx="24" stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="1.5"/>
  <g transform="translate(96, 88) scale(0.1875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="216" y="156" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="62" font-weight="800" letter-spacing="-2">USDHook</text>
  <rect x="96" y="214" width="388" height="46" rx="23" fill="#34D399" fill-opacity="0.12" stroke="#34D399" stroke-opacity="0.38" stroke-width="1.5"/>
  <text x="290" y="244" text-anchor="middle" fill="#34D399" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600">0% Fees  ·  100% Non-Custodial</text>
  <text x="96" y="344" fill="#FFFFFF" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="68" font-weight="800" letter-spacing="-2">Accept USDT &amp; USDC</text>
  <text x="96" y="424" fill="#818CF8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="64" font-weight="800" letter-spacing="-1.8">Directly Into Your Own Wallet.</text>
  <text x="96" y="486" fill="#D4D4D8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="25" font-weight="400">Open-source self-hosted payment gateway  ·  Single Go binary + SQLite  ·  Zero private keys</text>
  <line x1="96" y1="526" x2="1184" y2="526" stroke="#FFFFFF" stroke-opacity="0.1" stroke-width="1"/>
  <text x="96" y="566" fill="#A1A1AA" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="1184" y="566" text-anchor="end" fill="#818CF8" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600">usdhook.com  |  AGPL-3.0</text>
</svg>\n`,

  'usdhook-social-preview-light-1280x640.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 640" width="1280" height="640" fill="none">
  <defs>
    <linearGradient id="uh-canvas-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F6F8FA"/>
      <stop offset="100%" stop-color="#FFFFFF"/>
    </linearGradient>
    <radialGradient id="uh-glow-indigo-light" cx="22%" cy="20%" r="58%">
      <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="uh-glow-emerald-light" cx="84%" cy="80%" r="44%">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="uh-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#312E81"/>
    </linearGradient>
    <pattern id="uh-grid-light" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#09090B" stroke-opacity="0.04" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1280" height="640" fill="url(#uh-canvas-light)"/>
  <rect width="1280" height="640" fill="url(#uh-grid-light)"/>
  <rect width="1280" height="640" fill="url(#uh-glow-indigo-light)"/>
  <rect width="1280" height="640" fill="url(#uh-glow-emerald-light)"/>
  <rect x="32" y="32" width="1216" height="576" rx="24" fill="#FFFFFF" fill-opacity="0.72" stroke="#E4E4E7" stroke-width="1.5"/>
  <g transform="translate(96, 88) scale(0.1875)">
    <rect width="512" height="512" rx="112" fill="url(#uh-bg)"/>
    <path d="${CANONICAL_PATH_512}" stroke="#FFFFFF" stroke-width="54" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="356" cy="138" r="34" fill="#34D399"/>
  </g>
  <text x="216" y="156" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="62" font-weight="800" letter-spacing="-2">USDHook</text>
  <rect x="96" y="214" width="388" height="46" rx="23" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="1.5"/>
  <text x="290" y="244" text-anchor="middle" fill="#047857" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600">0% Fees  ·  100% Non-Custodial</text>
  <text x="96" y="344" fill="#09090B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="68" font-weight="800" letter-spacing="-2">Accept USDT &amp; USDC</text>
  <text x="96" y="424" fill="#4F46E5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="64" font-weight="800" letter-spacing="-1.8">Directly Into Your Own Wallet.</text>
  <text x="96" y="486" fill="#3F3F46" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="25" font-weight="400">Open-source self-hosted payment gateway  ·  Single Go binary + SQLite  ·  Zero private keys</text>
  <line x1="96" y1="526" x2="1184" y2="526" stroke="#E4E4E7" stroke-width="1.5"/>
  <text x="96" y="566" fill="#52525B" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="21" font-weight="500">Tron  ·  Solana  ·  BSC  ·  Base  ·  Ethereum  ·  Polygon  ·  Arbitrum</text>
  <text x="1184" y="566" text-anchor="end" fill="#4F46E5" font-family="'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="600">usdhook.com  |  AGPL-3.0</text>
</svg>\n`,
};

// Tracked SVG targets inside this repository
const REPO_SVG_TARGETS = [
  { rel: 'website/favicon.svg', canonical: 'favicon.svg' },
  { rel: 'web/public/favicon.svg', canonical: 'favicon.svg' },
  { rel: 'cmd/faucet/favicon.svg', canonical: 'favicon.svg' },
  { rel: 'website/assets/brand/usdhook-logo-rounded.svg', canonical: 'usdhook-logo-rounded.svg' },
  { rel: 'docs/images/usdhook-logo-rounded.svg', canonical: 'usdhook-logo-rounded.svg' },
  { rel: 'website/assets/brand/usdhook-mark-indigo.svg', canonical: 'usdhook-mark-indigo.svg' },
  { rel: 'website/assets/brand/usdhook-mark-white.svg', canonical: 'usdhook-mark-white.svg' },
  { rel: 'website/assets/brand/usdhook-mark-black.svg', canonical: 'usdhook-mark-black.svg' },
  { rel: 'website/assets/brand/usdhook-wordmark-light.svg', canonical: 'usdhook-wordmark-light.svg' },
  { rel: 'website/assets/brand/usdhook-wordmark-dark.svg', canonical: 'usdhook-wordmark-dark.svg' },
  { rel: 'docs/images/usdhook-wordmark-light.svg', canonical: 'usdhook-wordmark-light.svg' },
  { rel: 'docs/images/usdhook-wordmark-dark.svg', canonical: 'usdhook-wordmark-dark.svg' },
];

// Tracked PNG/ICO parity groups (all files in a group must be byte-identical)
const REPO_BINARY_GROUPS = [
  {
    name: 'usdhook-logo-rounded-512.png',
    spec: { size: 512, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/usdhook-logo-rounded-512.png',
    repoRels: [
      'website/assets/brand/usdhook-logo-rounded-512.png',
      'docs/images/usdhook-logo-rounded-512.png',
      'website/android-chrome-512x512.png',
      'web/public/android-chrome-512x512.png',
    ],
    kitAliases: ['usdhook-brand-kit/png/android-chrome-512x512.png'],
  },
  {
    name: 'android-chrome-192x192.png',
    spec: { size: 192, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/android-chrome-192x192.png',
    repoRels: [
      'website/android-chrome-192x192.png',
      'web/public/android-chrome-192x192.png',
    ],
  },
  {
    name: 'apple-touch-icon-180x180.png',
    spec: { size: 180, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/apple-touch-icon-180x180.png',
    repoRels: [
      'website/apple-touch-icon-180x180.png',
      'web/public/apple-touch-icon-180x180.png',
    ],
  },
  {
    name: 'favicon-48x48.png',
    spec: { size: 48, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/favicon-48x48.png',
    repoRels: [
      'website/favicon-48x48.png',
    ],
  },
  {
    name: 'favicon-32x32.png',
    spec: { size: 32, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/favicon-32x32.png',
    repoRels: [
      'website/favicon-32x32.png',
      'web/public/favicon-32x32.png',
    ],
  },
  {
    name: 'favicon-16x16.png',
    spec: { size: 16, variant: 'rounded' },
    kitRel: 'usdhook-brand-kit/png/favicon-16x16.png',
    repoRels: [
      'website/favicon-16x16.png',
      'web/public/favicon-16x16.png',
    ],
  },
  {
    name: 'favicon.ico',
    spec: null, // multi-resolution ICO binary
    kitRel: 'usdhook-brand-kit/ico/favicon.ico',
    repoRels: [
      'website/favicon.ico',
      'web/public/favicon.ico',
    ],
  },
];

// Additional PNGs inside local git-ignored usdhook-brand-kit/png/ (pure Node SDF)
const KIT_ONLY_PNGS = [
  { rel: 'usdhook-brand-kit/png/github-avatar-512.png', size: 512, variant: 'square' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-1024.png', size: 1024, variant: 'square' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-dark-512.png', size: 512, variant: 'dark' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-dark-1024.png', size: 1024, variant: 'dark' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-rounded-dark-512.png', size: 512, variant: 'rounded-dark' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-light-512.png', size: 512, variant: 'light' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-light-1024.png', size: 1024, variant: 'light' },
  { rel: 'usdhook-brand-kit/png/usdhook-logo-rounded-light-512.png', size: 512, variant: 'rounded-light' },
  { rel: 'usdhook-brand-kit/png/usdhook-mark-brand-512.png', size: 512, variant: 'mark-brand' },
  { rel: 'usdhook-brand-kit/png/usdhook-mark-brand-dark-512.png', size: 512, variant: 'mark-brand-dark' },
  { rel: 'usdhook-brand-kit/png/usdhook-mark-indigo-512.png', size: 512, variant: 'mark-indigo' },
  { rel: 'usdhook-brand-kit/png/usdhook-mark-white-512.png', size: 512, variant: 'mark-white' },
  { rel: 'usdhook-brand-kit/png/usdhook-mark-black-512.png', size: 512, variant: 'mark-black' },
];

// Typography-rich PNGs inside local git-ignored usdhook-brand-kit/png/ (rasterized from canonical SVG)
const KIT_SVG_RENDERED_PNGS = [
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-light-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-light.svg',
    width: 1280,
    height: 320,
    transparent: true,
    bgMode: 'transparent',
    iconMode: 'indigo',
    iconBox: { x: 40, y: 48, size: 224 },
  },
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-dark-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-dark.svg',
    width: 1280,
    height: 320,
    transparent: true,
    bgMode: 'transparent',
    iconMode: 'indigo',
    iconBox: { x: 40, y: 48, size: 224 },
  },
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-mono-black-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-mono-black.svg',
    width: 1280,
    height: 320,
    transparent: true,
    bgMode: 'transparent',
    iconMode: 'mono-black',
    iconBox: { x: 40, y: 48, size: 224 },
  },
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-mono-white-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-mono-white.svg',
    width: 1280,
    height: 320,
    transparent: true,
    bgMode: 'transparent',
    iconMode: 'mono-white',
    iconBox: { x: 40, y: 48, size: 224 },
  },
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-card-light-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-card-light.svg',
    width: 1280,
    height: 320,
    transparent: false,
    bgMode: 'light',
    iconMode: 'indigo',
    iconBox: { x: 88, y: 56, size: 208 },
  },
  {
    rel: 'usdhook-brand-kit/png/usdhook-wordmark-card-dark-1280x320.png',
    canonicalSvg: 'usdhook-wordmark-card-dark.svg',
    width: 1280,
    height: 320,
    transparent: false,
    bgMode: 'dark',
    iconMode: 'indigo',
    iconBox: { x: 88, y: 56, size: 208 },
  },
  {
    rel: 'usdhook-brand-kit/png/og-card-dark-1200x630.png',
    canonicalSvg: 'usdhook-og-card-dark-1200x630.svg',
    width: 1200,
    height: 630,
    transparent: false,
    bgMode: 'dark',
    iconMode: 'indigo',
    iconBox: { x: 88, y: 76, size: 84 },
  },
  {
    rel: 'usdhook-brand-kit/png/og-card-light-1200x630.png',
    canonicalSvg: 'usdhook-og-card-light-1200x630.svg',
    width: 1200,
    height: 630,
    transparent: false,
    bgMode: 'light',
    iconMode: 'indigo',
    iconBox: { x: 88, y: 76, size: 84 },
  },
  {
    rel: 'usdhook-brand-kit/png/social-banner-1500x500.png',
    canonicalSvg: 'usdhook-banner-1500x500.svg',
    width: 1500,
    height: 500,
    transparent: false,
    bgMode: 'dark',
    iconMode: 'indigo',
    iconBox: { x: 502, y: 86, size: 96 },
  },
  {
    rel: 'usdhook-brand-kit/png/social-banner-light-1500x500.png',
    canonicalSvg: 'usdhook-banner-light-1500x500.svg',
    width: 1500,
    height: 500,
    transparent: false,
    bgMode: 'light',
    iconMode: 'indigo',
    iconBox: { x: 502, y: 86, size: 96 },
  },
  {
    rel: 'usdhook-brand-kit/png/github-social-preview-1280x640.png',
    canonicalSvg: 'usdhook-social-preview-1280x640.svg',
    width: 1280,
    height: 640,
    transparent: false,
    bgMode: 'dark',
    iconMode: 'indigo',
    iconBox: { x: 96, y: 88, size: 96 },
  },
  {
    rel: 'usdhook-brand-kit/png/github-social-preview-light-1280x640.png',
    canonicalSvg: 'usdhook-social-preview-light-1280x640.svg',
    width: 1280,
    height: 640,
    transparent: false,
    bgMode: 'light',
    iconMode: 'indigo',
    iconBox: { x: 96, y: 88, size: 96 },
  },
];

// ============================================================================
// Pure Node.js PNG Encoder & Decoder (Zero Dependencies)
// ============================================================================

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    raw[rowOut] = 0; // filter type None
    rgba.copy(raw, rowOut + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePNG(buf) {
  if (buf.length < 33 || buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) {
    throw new Error('Invalid PNG signature');
  }
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType] || 4;
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);
  let rOff = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rOff++];
    for (let x = 0; x < stride; x++) {
      const byte = raw[rOff++];
      const a = x >= bpp ? recon[y * stride + x - bpp] : 0;
      const b = y > 0 ? recon[(y - 1) * stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[(y - 1) * stride + x - bpp] : 0;
      let val = byte;
      if (filter === 1) val = (byte + a) & 0xff;
      else if (filter === 2) val = (byte + b) & 0xff;
      else if (filter === 3) val = (byte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paeth(a, b, c)) & 0xff;
      recon[y * stride + x] = val;
    }
  }
  function getRGBA(px, py) {
    const x = Math.max(0, Math.min(width - 1, px));
    const y = Math.max(0, Math.min(height - 1, py));
    const idx = y * stride + x * bpp;
    if (colorType === 6) return [recon[idx], recon[idx + 1], recon[idx + 2], recon[idx + 3]];
    if (colorType === 2) return [recon[idx], recon[idx + 1], recon[idx + 2], 255];
    if (colorType === 3 && palette) {
      const pi = recon[idx];
      const a = trns && pi < trns.length ? trns[pi] : 255;
      return [palette[pi * 3], palette[pi * 3 + 1], palette[pi * 3 + 2], a];
    }
    return [recon[idx], recon[idx], recon[idx], 255];
  }
  return { width, height, getRGBA };
}

// ============================================================================
// Exact Analytical SDF Rasterizer (Matches Canonical 512x512 SVG Geometry)
// ============================================================================

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function distSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = clamp(((x - x1) * dx + (y - y1) * dy) / len2, 0, 1);
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

function sdfHook512(x, y) {
  const d1 = distSegment(x, y, 156, 144, 156, 284);
  const d2 = y >= 284
    ? Math.abs(Math.hypot(x - 256, y - 284) - 100)
    : Math.min(Math.hypot(x - 156, y - 284), Math.hypot(x - 356, y - 284));
  const d3 = distSegment(x, y, 356, 284, 356, 212);
  const d4 = distSegment(x, y, 356, 212, 308, 256);
  return Math.min(d1, d2, d3, d4) - 27;
}

function sdfDot512(x, y) {
  return Math.hypot(x - 356, y - 138) - 34;
}

function sdfRoundedRect512(x, y, rx) {
  const qx = Math.abs(x - 256) - (256 - rx);
  const qy = Math.abs(y - 256) - (256 - rx);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rx;
}

function overRGBA(dst, srcR, srcG, srcB, srcA) {
  if (srcA <= 0) return dst;
  const outA = srcA + dst[3] * (1 - srcA);
  if (outA <= 0) return [0, 0, 0, 0];
  const r = (srcR * srcA + dst[0] * dst[3] * (1 - srcA)) / outA;
  const g = (srcG * srcA + dst[1] * dst[3] * (1 - srcA)) / outA;
  const b = (srcB * srcA + dst[2] * dst[3] * (1 - srcA)) / outA;
  return [r, g, b, outA];
}

function renderBrandPNG(size, variant) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = 512 / size;
  // Smooth anti-aliasing feather width in 512-space (~1.1 output pixels)
  const aa = Math.max(scale * 1.1, 0.5);

  let hookColor = [255, 255, 255];
  let dotColor = [52, 211, 153]; // #34D399
  if (variant === 'light' || variant === 'rounded-light' || variant === 'mark-brand') {
    hookColor = [79, 70, 229]; // #4F46E5
    dotColor = [52, 211, 153]; // #34D399
  } else if (variant === 'mark-brand-dark') {
    hookColor = [255, 255, 255];
    dotColor = [52, 211, 153]; // #34D399
  } else if (variant === 'mark-indigo') {
    hookColor = [79, 70, 229]; // #4F46E5
    dotColor = [79, 70, 229];
  } else if (variant === 'mark-white') {
    hookColor = [255, 255, 255];
    dotColor = [255, 255, 255];
  } else if (variant === 'mark-black') {
    hookColor = [9, 9, 11]; // #09090B
    dotColor = [9, 9, 11];
  }

  for (let py = 0; py < size; py++) {
    const sy = (py + 0.5) * scale;
    for (let px = 0; px < size; px++) {
      const sx = (px + 0.5) * scale;
      let col = [0, 0, 0, 0];

      if (variant === 'square' || variant === 'rounded') {
        const bgA = variant === 'rounded'
          ? clamp(0.5 - sdfRoundedRect512(sx, sy, 112) / aa, 0, 1)
          : 1;
        if (bgA > 0) {
          const t = clamp((sx + sy) / 1024, 0, 1);
          const br = 79 + (49 - 79) * t;
          const bg = 70 + (46 - 70) * t;
          const bb = 229 + (129 - 229) * t;
          col = overRGBA(col, br, bg, bb, bgA);
        }
      } else if (variant === 'dark') {
        col = [11, 17, 32, 1]; // #0B1120
      } else if (variant === 'light') {
        col = [255, 255, 255, 1]; // #FFFFFF
      } else if (variant === 'rounded-dark' || variant === 'rounded-light') {
        const dRect = sdfRoundedRect512(sx, sy, 112);
        const bgA = clamp(0.5 - dRect / aa, 0, 1);
        if (bgA > 0) {
          const fill = variant === 'rounded-light' ? [255, 255, 255] : [9, 9, 11];
          const border = variant === 'rounded-light' ? [228, 228, 231] : [39, 39, 42];
          col = overRGBA(col, fill[0], fill[1], fill[2], bgA);
          const borderA = clamp(0.5 - Math.abs(dRect + 2) / Math.max(aa, 1.5), 0, 1) * bgA;
          if (borderA > 0) {
            col = overRGBA(col, border[0], border[1], border[2], borderA);
          }
        }
      }

      const hookA = clamp(0.5 - sdfHook512(sx, sy) / aa, 0, 1);
      if (hookA > 0) {
        col = overRGBA(col, hookColor[0], hookColor[1], hookColor[2], hookA);
      }

      const dotA = clamp(0.5 - sdfDot512(sx, sy) / aa, 0, 1);
      if (dotA > 0) {
        col = overRGBA(col, dotColor[0], dotColor[1], dotColor[2], dotA);
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(clamp(col[0], 0, 255));
      rgba[idx + 1] = Math.round(clamp(col[1], 0, 255));
      rgba[idx + 2] = Math.round(clamp(col[2], 0, 255));
      rgba[idx + 3] = Math.round(clamp(col[3] * 255, 0, 255));
    }
  }
  return encodePNG(size, size, rgba);
}

// ============================================================================
// Pixel Fingerprint Validation (Rejects Legacy Pre-Rebrand Logos)
// ============================================================================

function sample512(img, x512, y512) {
  const px = Math.round((x512 / 512) * (img.width - 1));
  const py = Math.round((y512 / 512) * (img.height - 1));
  return img.getRGBA(px, py);
}

function isWhite([r, g, b, a]) {
  return a > 160 && r > 195 && g > 195 && b > 195;
}

function isEmerald([r, g, b, a]) {
  return a > 160 && g > 155 && g > r + 40 && b > 95 && b < 210;
}

function isIndigo([r, g, b, a]) {
  return a > 160 && b > 110 && r < 130 && g < 130;
}

function isDarkBg([r, g, b, a]) {
  return a > 200 && r < 30 && g < 35 && b < 55;
}

function isLightBg([r, g, b, a]) {
  return a > 200 && r > 230 && g > 230 && b > 235;
}

function isBlack([r, g, b, a]) {
  return a > 160 && r < 30 && g < 30 && b < 35;
}

function isTransparent([, , , a]) {
  return a < 40;
}

function findHeadlessBrowser() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'];
  for (const c of candidates) {
    if (path.isAbsolute(c)) {
      if (fs.existsSync(c)) return c;
    } else {
      const probe = spawnSync('which', [c], { encoding: 'utf8' });
      if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim();
    }
  }
  return null;
}

function renderSVGToPNG(svgContent, width, height, transparent, bgMode = 'dark') {
  const browser = findHeadlessBrowser();
  if (!browser) {
    throw new Error('No headless Chrome/Edge found to rasterize typography SVG to PNG');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'usdhook-brand-'));
  try {
    const htmlPath = path.join(tmpDir, 'render.html');
    const outPath = path.join(tmpDir, 'out.png');
    const scaledSvg = svgContent.replace(
      /<svg\b([^>]*)>/,
      `<svg$1 style="display:block;width:${width}px;height:${height}px;">`,
    );
    const pageBg = transparent ? 'transparent' : (bgMode === 'light' ? '#FFFFFF' : '#09090B');
    const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: ${pageBg}; }
</style></head>
<body>${scaledSvg}</body>
</html>`;
    fs.writeFileSync(htmlPath, html, 'utf8');
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${width},${height}`,
      `--screenshot=${outPath}`,
    ];
    if (transparent) {
      args.push('--default-background-color=00000000');
    }
    args.push(`file:///${htmlPath.replace(/\\/g, '/')}`);
    const res = spawnSync(browser, args, { stdio: 'pipe', timeout: 30000 });
    if (res.status !== 0 || !fs.existsSync(outPath)) {
      throw new Error(`Headless browser render failed: ${res.stderr?.toString() || res.error?.message || 'unknown error'}`);
    }
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function verifyCompositePNGFingerprint(filePath, spec) {
  const errs = [];
  const buf = fs.readFileSync(filePath);
  const img = decodePNG(buf);
  if (img.width !== spec.width || img.height !== spec.height) {
    errs.push(`expected ${spec.width}x${spec.height}, got ${img.width}x${img.height}`);
    return errs;
  }
  const bgMode = spec.bgMode || (spec.transparent ? 'transparent' : 'dark');
  const iconMode = spec.iconMode || 'indigo';
  const corner = img.getRGBA(4, 4);
  if (bgMode === 'transparent') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
  } else if (bgMode === 'light') {
    if (!isLightBg(corner)) errs.push(`corner should be light canvas, got rgba(${corner})`);
  } else {
    if (!isDarkBg(corner)) errs.push(`corner should be dark canvas, got rgba(${corner})`);
  }
  const { x, y, size } = spec.iconBox;
  const sampleIcon = (x512, y512) => img.getRGBA(
    Math.round(x + (x512 / 512) * size),
    Math.round(y + (y512 / 512) * size),
  );
  const center = sampleIcon(256, 256);
  const leftStem = sampleIcon(156, 220);
  const bottomArc = sampleIcon(256, 384);
  const dot = sampleIcon(356, 138);
  if (iconMode === 'indigo') {
    if (!isIndigo(center)) errs.push(`embedded icon center should be indigo bg, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`embedded icon left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`embedded icon bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`embedded icon dot missing emerald #34D399, got rgba(${dot})`);
  } else if (iconMode === 'mono-black') {
    if (!isTransparent(center)) errs.push(`embedded mono-black icon center should be transparent, got rgba(${center})`);
    if (!isBlack(leftStem)) errs.push(`embedded mono-black icon left U-stem missing black stroke, got rgba(${leftStem})`);
    if (!isBlack(bottomArc)) errs.push(`embedded mono-black icon bottom U-arc missing black stroke, got rgba(${bottomArc})`);
    if (!isBlack(dot)) errs.push(`embedded mono-black icon dot missing black fill, got rgba(${dot})`);
  } else if (iconMode === 'mono-white') {
    if (!isTransparent(center)) errs.push(`embedded mono-white icon center should be transparent, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`embedded mono-white icon left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`embedded mono-white icon bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isWhite(dot)) errs.push(`embedded mono-white icon dot missing white fill, got rgba(${dot})`);
  }
  return errs;
}

function verifyPNGFingerprint(filePath, expectedSize, variant) {
  const errs = [];
  const buf = fs.readFileSync(filePath);
  const img = decodePNG(buf);
  if (img.width !== expectedSize || img.height !== expectedSize) {
    errs.push(`expected ${expectedSize}x${expectedSize}, got ${img.width}x${img.height}`);
    return errs;
  }

  const corner = img.getRGBA(0, 0);
  const center = sample512(img, 256, 256); // Hollow inside of U-hook
  const leftStem = sample512(img, 156, 220); // Left vertical stem of U
  const bottomArc = sample512(img, 256, 384); // Bottom curve of U
  const dot = sample512(img, 356, 138); // Top-right settlement dot

  if (variant === 'rounded') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isIndigo(center)) errs.push(`center should be hollow indigo bg, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'square') {
    if (!isIndigo(corner)) errs.push(`corner should be indigo gradient, got rgba(${corner})`);
    if (!isIndigo(center)) errs.push(`center should be hollow indigo bg, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'dark') {
    if (!isDarkBg(corner)) errs.push(`corner should be dark #0B1120, got rgba(${corner})`);
    if (!isDarkBg(center)) errs.push(`center should be hollow #0B1120, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'rounded-dark') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isDarkBg(center)) errs.push(`center should be hollow dark #09090B, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'light') {
    if (!isLightBg(corner)) errs.push(`corner should be white #FFFFFF, got rgba(${corner})`);
    if (!isLightBg(center)) errs.push(`center should be hollow white #FFFFFF, got rgba(${center})`);
    if (!isIndigo(leftStem)) errs.push(`left U-stem missing indigo #4F46E5 stroke, got rgba(${leftStem})`);
    if (!isIndigo(bottomArc)) errs.push(`bottom U-arc missing indigo #4F46E5 stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'rounded-light') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isLightBg(center)) errs.push(`center should be hollow white #FFFFFF, got rgba(${center})`);
    if (!isIndigo(leftStem)) errs.push(`left U-stem missing indigo #4F46E5 stroke, got rgba(${leftStem})`);
    if (!isIndigo(bottomArc)) errs.push(`bottom U-arc missing indigo #4F46E5 stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'mark-brand') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isTransparent(center)) errs.push(`center should be transparent hollow U, got rgba(${center})`);
    if (!isIndigo(leftStem)) errs.push(`left U-stem missing indigo #4F46E5, got rgba(${leftStem})`);
    if (!isIndigo(bottomArc)) errs.push(`bottom U-arc missing indigo #4F46E5, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'mark-brand-dark') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isTransparent(center)) errs.push(`center should be transparent hollow U, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isEmerald(dot)) errs.push(`top-right dot missing emerald #34D399, got rgba(${dot})`);
  } else if (variant === 'mark-indigo') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isTransparent(center)) errs.push(`center should be transparent hollow U, got rgba(${center})`);
    if (!isIndigo(leftStem)) errs.push(`left U-stem missing indigo #4F46E5, got rgba(${leftStem})`);
    if (!isIndigo(bottomArc)) errs.push(`bottom U-arc missing indigo #4F46E5, got rgba(${bottomArc})`);
    if (!isIndigo(dot)) errs.push(`top-right dot missing indigo #4F46E5, got rgba(${dot})`);
  } else if (variant === 'mark-white') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isTransparent(center)) errs.push(`center should be transparent hollow U, got rgba(${center})`);
    if (!isWhite(leftStem)) errs.push(`left U-stem missing white stroke, got rgba(${leftStem})`);
    if (!isWhite(bottomArc)) errs.push(`bottom U-arc missing white stroke, got rgba(${bottomArc})`);
    if (!isWhite(dot)) errs.push(`top-right dot missing white dot, got rgba(${dot})`);
  } else if (variant === 'mark-black') {
    if (!isTransparent(corner)) errs.push(`corner should be transparent, got rgba(${corner})`);
    if (!isTransparent(center)) errs.push(`center should be transparent hollow U, got rgba(${center})`);
    if (!isBlack(leftStem)) errs.push(`left U-stem missing black #09090B stroke, got rgba(${leftStem})`);
    if (!isBlack(bottomArc)) errs.push(`bottom U-arc missing black #09090B stroke, got rgba(${bottomArc})`);
    if (!isBlack(dot)) errs.push(`top-right dot missing black #09090B dot, got rgba(${dot})`);
  }

  return errs;
}

// ============================================================================
// Sync & Check Commands
// ============================================================================

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
}

function normalizeSVG(text) {
  return text.replace(/\r\n/g, '\n').trim();
}

function writeIfChanged(fullPath, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  if (fs.existsSync(fullPath)) {
    const existing = fs.readFileSync(fullPath);
    if (existing.equals(buf)) return false;
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buf);
  return true;
}

export function runBrandCheck({ strictKit = false, extraFaviconDirs = [] } = {}) {
  const errors = [];
  const checked = [];
  const kitDir = path.join(ROOT, 'usdhook-brand-kit');
  const hasKit = fs.existsSync(kitDir);

  if (strictKit && !hasKit) {
    errors.push('usdhook-brand-kit/ directory is missing (--strict-kit)');
  }

  // 1. Canonical SVGs in tracked repo
  for (const target of REPO_SVG_TARGETS) {
    const full = path.join(ROOT, target.rel);
    if (!fs.existsSync(full)) {
      errors.push(`missing SVG: ${target.rel}`);
      continue;
    }
    const actual = normalizeSVG(fs.readFileSync(full, 'utf8'));
    const expected = normalizeSVG(CANONICAL_SVGS[target.canonical]);
    if (actual !== expected) {
      errors.push(`SVG drift in ${target.rel} (does not match canonical ${target.canonical})`);
    } else {
      checked.push(target.rel);
    }
  }

  // 2. Canonical SVGs inside local usdhook-brand-kit/ (if present)
  if (hasKit) {
    for (const [name, expectedSvg] of Object.entries(CANONICAL_SVGS)) {
      const rel = `usdhook-brand-kit/svg/${name}`;
      const full = path.join(ROOT, rel);
      if (!fs.existsSync(full)) {
        errors.push(`missing brand-kit SVG: ${rel}`);
        continue;
      }
      if (normalizeSVG(fs.readFileSync(full, 'utf8')) !== normalizeSVG(expectedSvg)) {
        errors.push(`brand-kit SVG drift: ${rel}`);
      } else {
        checked.push(rel);
      }
    }
  }

  // 3. Inline React IconLogo in web/src/icons.tsx
  const iconsPath = path.join(ROOT, 'web', 'src', 'icons.tsx');
  if (!fs.existsSync(iconsPath)) {
    errors.push('missing web/src/icons.tsx');
  } else {
    const src = fs.readFileSync(iconsPath, 'utf8');
    if (!src.includes(CANONICAL_PATH_24) || !src.includes('#4F46E5') || !src.includes('#312E81') || !src.includes('#34D399')) {
      errors.push('web/src/icons.tsx IconLogo drifted from canonical 24x24 USDHook vector');
    } else {
      checked.push('web/src/icons.tsx#IconLogo');
    }
  }

  // 4. Tracked PNG/ICO parity & pixel fingerprint validation
  for (const group of REPO_BINARY_GROUPS) {
    const allRels = [...group.repoRels];
    if (hasKit) {
      allRels.push(group.kitRel);
      if (group.kitAliases) allRels.push(...group.kitAliases);
    }
    let baselineHash = null;
    let baselineRel = null;
    for (const rel of allRels) {
      const full = path.join(ROOT, rel);
      if (!fs.existsSync(full)) {
        errors.push(`missing brand binary: ${rel}`);
        continue;
      }
      const buf = fs.readFileSync(full);
      const h = sha256(buf);
      if (baselineHash === null) {
        baselineHash = h;
        baselineRel = rel;
      } else if (h !== baselineHash) {
        errors.push(`hash drift: ${rel} (${h}) != ${baselineRel} (${baselineHash})`);
      }
      if (group.spec) {
        const fpErrs = verifyPNGFingerprint(full, group.spec.size, group.spec.variant);
        for (const e of fpErrs) {
          errors.push(`pixel fingerprint mismatch in ${rel}: ${e}`);
        }
      }
      checked.push(rel);
    }
  }

  // 5. Kit-only PNGs (when local usdhook-brand-kit/ exists)
  if (hasKit) {
    for (const item of KIT_ONLY_PNGS) {
      const full = path.join(ROOT, item.rel);
      if (!fs.existsSync(full)) {
        errors.push(`missing brand-kit PNG: ${item.rel}`);
        continue;
      }
      const fpErrs = verifyPNGFingerprint(full, item.size, item.variant);
      for (const e of fpErrs) {
        errors.push(`stale/invalid brand-kit PNG ${item.rel}: ${e}`);
      }
      if (fpErrs.length === 0) checked.push(item.rel);
    }
    for (const item of KIT_SVG_RENDERED_PNGS) {
      const full = path.join(ROOT, item.rel);
      if (!fs.existsSync(full)) {
        errors.push(`missing brand-kit composite PNG: ${item.rel}`);
        continue;
      }
      const fpErrs = verifyCompositePNGFingerprint(full, item);
      for (const e of fpErrs) {
        errors.push(`stale/invalid brand-kit composite PNG ${item.rel}: ${e}`);
      }
      if (fpErrs.length === 0) checked.push(item.rel);
    }
  }

  // 6. Optional external favicon directories
  for (const dir of extraFaviconDirs) {
    const resolved = path.resolve(ROOT, dir);
    const svgPath = path.join(resolved, 'favicon.svg');
    if (!fs.existsSync(svgPath)) {
      errors.push(`missing extra favicon.svg: ${svgPath}`);
    } else if (normalizeSVG(fs.readFileSync(svgPath, 'utf8')) !== normalizeSVG(CANONICAL_SVGS['favicon.svg'])) {
      errors.push(`extra favicon.svg drift: ${svgPath}`);
    } else {
      checked.push(svgPath);
    }
    for (const name of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon-180x180.png']) {
      const targetPath = path.join(resolved, name);
      if (!fs.existsSync(targetPath)) {
        errors.push(`missing extra favicon asset: ${targetPath}`);
        continue;
      }
      const refPath = path.join(ROOT, 'website', name);
      if (!fs.readFileSync(targetPath).equals(fs.readFileSync(refPath))) {
        errors.push(`extra favicon asset hash drift: ${targetPath} != website/${name}`);
      } else {
        checked.push(targetPath);
      }
    }
  }

  return { ok: errors.length === 0, errors, checkedCount: checked.length, hasKit };
}

function runBrandSync({ extraFaviconDirs = [] } = {}) {
  const updated = [];
  const kitDir = path.join(ROOT, 'usdhook-brand-kit');
  const hasKit = fs.existsSync(kitDir);

  // 1. Write canonical SVGs to repo targets & kit
  for (const target of REPO_SVG_TARGETS) {
    const full = path.join(ROOT, target.rel);
    if (writeIfChanged(full, CANONICAL_SVGS[target.canonical])) {
      updated.push(target.rel);
    }
  }
  if (hasKit) {
    for (const [name, svg] of Object.entries(CANONICAL_SVGS)) {
      const rel = `usdhook-brand-kit/svg/${name}`;
      if (writeIfChanged(path.join(ROOT, rel), svg)) {
        updated.push(rel);
      }
    }
  }

  // 2. Ensure kit-only PNGs exist and pass pixel fingerprint (regenerate if missing or stale)
  if (hasKit) {
    for (const item of KIT_ONLY_PNGS) {
      const full = path.join(ROOT, item.rel);
      const needsRender = !fs.existsSync(full) || verifyPNGFingerprint(full, item.size, item.variant).length > 0;
      if (needsRender) {
        const png = renderBrandPNG(item.size, item.variant);
        if (writeIfChanged(full, png)) {
          updated.push(`${item.rel} (regenerated ${item.size}x${item.size} ${item.variant})`);
        }
      }
    }
    for (const item of KIT_SVG_RENDERED_PNGS) {
      const full = path.join(ROOT, item.rel);
      const png = renderSVGToPNG(
        CANONICAL_SVGS[item.canonicalSvg],
        item.width,
        item.height,
        item.transparent,
        item.bgMode || (item.transparent ? 'transparent' : 'dark'),
      );
      if (writeIfChanged(full, png)) {
        updated.push(`${item.rel} (rendered ${item.width}x${item.height} from ${item.canonicalSvg})`);
      }
    }
  }

  // 3. Sync binary parity groups (preferring canonical website/ copy if valid, else regenerate)
  for (const group of REPO_BINARY_GROUPS) {
    const primaryRel = group.repoRels[0];
    const primaryFull = path.join(ROOT, primaryRel);
    let sourceBuf = null;
    if (fs.existsSync(primaryFull)) {
      const fpErrs = group.spec ? verifyPNGFingerprint(primaryFull, group.spec.size, group.spec.variant) : [];
      if (fpErrs.length === 0) {
        sourceBuf = fs.readFileSync(primaryFull);
      }
    }
    if (!sourceBuf && group.spec) {
      sourceBuf = renderBrandPNG(group.spec.size, group.spec.variant);
    }
    if (!sourceBuf) {
      throw new Error(`Cannot sync ${group.name}: primary file missing (${primaryRel})`);
    }
    const allTargets = [...group.repoRels];
    if (hasKit) {
      allTargets.push(group.kitRel);
      if (group.kitAliases) allTargets.push(...group.kitAliases);
    }
    for (const rel of allTargets) {
      if (writeIfChanged(path.join(ROOT, rel), sourceBuf)) {
        updated.push(rel);
      }
    }
  }

  // 4. Optional external favicon directories
  for (const dir of extraFaviconDirs) {
    const resolved = path.resolve(ROOT, dir);
    if (writeIfChanged(path.join(resolved, 'favicon.svg'), CANONICAL_SVGS['favicon.svg'])) {
      updated.push(path.join(resolved, 'favicon.svg'));
    }
    for (const name of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon-180x180.png']) {
      const refBuf = fs.readFileSync(path.join(ROOT, 'website', name));
      const dest = path.join(resolved, name);
      if (writeIfChanged(dest, refBuf)) {
        updated.push(dest);
      }
    }
  }

  return updated;
}

// ============================================================================
// CLI Entrypoint
// ============================================================================

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const args = process.argv.slice(2);
  const doSync = args.includes('--sync');
  const strictKit = args.includes('--strict-kit');
  const extraFaviconDirs = args
    .filter((a) => a.startsWith('--extra-favicon-dir='))
    .map((a) => a.slice('--extra-favicon-dir='.length).trim())
    .filter(Boolean);

  if (doSync) {
    const updated = runBrandSync({ extraFaviconDirs });
    if (updated.length === 0) {
      console.log('==> Brand assets already in sync (0 files changed).');
    } else {
      console.log(`==> Synced ${updated.length} brand asset(s):`);
      for (const u of updated) console.log(`  - ${u}`);
    }
  }

  const res = runBrandCheck({ strictKit, extraFaviconDirs });
  if (!res.ok) {
    console.error(`\n[ERROR] Brand asset anti-drift check failed (${res.errors.length} issue(s)):`);
    for (const e of res.errors) console.error(`  - ${e}`);
    console.error('\nRun `node scripts/brand-assets.mjs --sync` to repair.');
    process.exit(1);
  }
  console.log(
    `==> Brand asset check passed (${res.checkedCount} target(s) verified, brand-kit=${res.hasKit ? 'checked' : 'absent/skipped'}).`,
  );
}
