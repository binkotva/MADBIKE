import { selectLocale, translate, type CopyKey } from './copy.ts';

export let locale = selectLocale(window.location.search, navigator.language);
document.documentElement.lang = locale;

export function setPlatformLanguage(language: string | undefined): void {
  if (!language) return;
  locale = selectLocale('', language);
  document.documentElement.lang = locale;
}

export function t(key: CopyKey, values: Readonly<Record<string, string | number>> = {}): string {
  return translate(key, locale, values);
}
