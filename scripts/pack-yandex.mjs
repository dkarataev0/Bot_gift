// Packs dist-yandex/ into release/coin-factory-yandex.zip (index.html at the archive root)
// and validates Yandex archive rules: <100 MB unpacked, no spaces / Cyrillic in paths,
// no mock SDK / debug globals in the bundle.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = 'dist-yandex';
const out = path.resolve('release/coin-factory-yandex.zip');
fs.mkdirSync('release', { recursive: true });
if (fs.existsSync(out)) fs.rmSync(out);

let total = 0;
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else { total += st.size; files.push(path.relative(dir, p)); }
  }
})(dir);

const errors = [];
if (!files.includes('index.html')) errors.push('index.html missing at root');
for (const f of files) if (/[\sЀ-ӿ]/.test(f)) errors.push(`bad file name: ${f}`);
if (total > 100 * 1024 * 1024) errors.push(`too big: ${total} bytes`);
const js = files.filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
if (js.includes('MOCK SDK')) errors.push('MockSDK leaked into the Yandex bundle');
if (js.includes('__mockSdk')) errors.push('mock globals leaked into the Yandex bundle');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
if (!html.includes('src="/sdk.js"')) errors.push('index.html does not reference /sdk.js');
if (errors.length) {
  console.error('Yandex pack validation failed:\n - ' + errors.join('\n - '));
  process.exit(1);
}

execFileSync('python3', ['-c', `
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for root, _, fs_ in os.walk(src):
        for f in sorted(fs_):
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, src))
`, dir, out]);
console.log(`OK: ${files.length} files, ${(total / 1024 / 1024).toFixed(2)} MB unpacked -> ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB)`);
