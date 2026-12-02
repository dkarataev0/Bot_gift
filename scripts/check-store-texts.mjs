// Checks store text lengths against Yandex console limits.
import fs from 'node:fs';
const md = fs.readFileSync('store/STORE_TEXTS.md', 'utf8');
const limits = { 'Короткое описание': [1, 70], 'Short description': [1, 70], 'SEO-описание': [50, 160], 'SEO description': [50, 160],
  'Об игре': [100, 1000], 'About': [100, 1000], 'Как играть': [100, 1000], 'How to play': [100, 1000],
  'Ключевые слова': [1, 100], 'Keywords': [1, 100], 'Название': [1, 50], 'Title': [1, 50] };
let ok = true;
for (const [k, [min, max]] of Object.entries(limits)) {
  const re = new RegExp(`\\*\\*${k}:\\*\\*\\s*\\n?([^\\n]+)`);
  const m = md.match(re);
  if (!m) { console.log(`?? ${k}: not found`); ok = false; continue; }
  const len = [...m[1].trim()].length;
  const good = len >= min && len <= max;
  if (!good) ok = false;
  console.log(`${good ? 'OK ' : 'BAD'} ${k}: ${len} (${min}-${max})`);
}
process.exit(ok ? 0 : 1);
