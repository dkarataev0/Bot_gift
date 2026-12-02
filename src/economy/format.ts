const SUFFIX_EN = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
const SUFFIX_RU = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

let suffixes = SUFFIX_EN;
export function setNumberLocale(lang: string): void {
  suffixes = lang === 'ru' ? SUFFIX_RU : SUFFIX_EN;
}

/** Compact number formatting: 999, 1.23K, 45.6M, 1.00e42 ... */
export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  const neg = n < 0;
  n = Math.abs(n);
  let out: string;
  if (n < 1000) {
    out = n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
  } else {
    const e = Math.floor(Math.log10(n) / 3);
    if (e < suffixes.length) {
      const v = n / Math.pow(1000, e);
      out = (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + suffixes[e];
    } else {
      out = n.toExponential(2).replace('+', '');
    }
  }
  return (neg ? '-' : '') + out;
}

export function fmtMoney(n: number): string {
  return '$' + fmt(n);
}

export function fmtTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
