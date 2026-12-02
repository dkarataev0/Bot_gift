import en from './en.json';
import ru from './ru.json';

type Dict = Record<string, string>;
const DICTS: Record<string, Dict> = { ru, en };

let lang: 'ru' | 'en' = 'ru';

/** Yandex sends ISO 639-1 codes; CIS languages fall back to Russian, the rest to English. */
export function resolveLang(code: string | undefined | null): 'ru' | 'en' {
  const c = (code ?? '').toLowerCase().slice(0, 2);
  if (['ru', 'be', 'kk', 'uk', 'uz', 'ky', 'tg', 'hy', 'az'].includes(c)) return 'ru';
  return 'en';
}

export function setLang(l: 'ru' | 'en'): void {
  lang = l;
  document.documentElement.lang = l;
  document.title = t('game.title');
}

export function getLang(): 'ru' | 'en' {
  return lang;
}

/** Translate with {name} placeholders. Missing keys fall back to English, then to the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (vars) for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}

export function hasKey(key: string, l: 'ru' | 'en'): boolean {
  return key in DICTS[l];
}
