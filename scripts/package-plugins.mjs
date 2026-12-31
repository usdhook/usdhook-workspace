#!/usr/bin/env node
/**
 * Package production zip archives for WooCommerce & WHMCS plugins.
 * Uses pure Node.js (zero external npm dependencies) so it works on Windows, macOS, and Linux CI.
 *
 * Output:
 *   dist/plugins/usdhook-woocommerce-1.0.0.zip  (root folder: usdhook-woocommerce/)
 *   dist/plugins/usdhook-whmcs-1.0.0.zip        (root folder: modules/ + README.md + LICENSE)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadVersionConfig } from './version-guard.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'dist', 'plugins');
const versionCfg = loadVersionConfig(repoRoot);

fs.mkdirSync(outDir, { recursive: true });

// Standard IEEE 802.3 CRC32 table for ZIP archive headers.
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(rootDir, prefix = '') {
  const entries = [];
  const items = fs.readdirSync(rootDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const item of items) {
    if (item.name === '.DS_Store' || item.name === 'Thumbs.db') continue;
    const fullPath = path.join(rootDir, item.name);
    const zipName = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      entries.push(...collectFiles(fullPath, zipName));
    } else if (item.isFile()) {
      entries.push({ fullPath, zipName });
    }
  }
  return entries;
}

function writeZip(zipPath, entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { fullPath, zipName } of entries) {
    const raw = fs.readFileSync(fullPath);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(zipName, 'utf8');
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);          // version needed
    localHeader.writeUInt16LE(0x0800, 6);      // UTF-8 flag
    localHeader.writeUInt16LE(8, 8);           // deflate
    localHeader.writeUInt16LE(0, 10);          // mod time
    localHeader.writeUInt16LE(0x5921, 12);     // fixed deterministic date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5921, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(zipPath, Buffer.concat([...localParts, ...centralParts, eocd]));
}

const wcEntries = collectFiles(path.join(repoRoot, 'plugins', 'usdhook-woocommerce'), 'usdhook-woocommerce');
const wcZip = path.join(outDir, `usdhook-woocommerce-${versionCfg.plugins.woocommerce}.zip`);
writeZip(wcZip, wcEntries);
console.log(`[ok] ${path.relative(repoRoot, wcZip)} (${wcEntries.length} files)`);

const whmcsEntries = collectFiles(path.join(repoRoot, 'plugins', 'usdhook-whmcs'), '');
const whmcsZip = path.join(outDir, `usdhook-whmcs-${versionCfg.plugins.whmcs}.zip`);
writeZip(whmcsZip, whmcsEntries);
console.log(`[ok] ${path.relative(repoRoot, whmcsZip)} (${whmcsEntries.length} files)`);
