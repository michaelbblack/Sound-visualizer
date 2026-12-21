// Renders src/icon.svg to src/icon-180.png (the iPhone Home Screen icon).
//   node hibi/tools/make-icon.mjs   (needs Playwright's Chromium)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const here = dirname(fileURLToPath(import.meta.url));
const svg = readFileSync(join(here, '../src/icon.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
await page.setContent(`<style>html,body{margin:0}svg{display:block;width:180px;height:180px}</style>${svg}`);
writeFileSync(join(here, '../src/icon-180.png'), await page.screenshot({ type: 'png' }));
await browser.close();
