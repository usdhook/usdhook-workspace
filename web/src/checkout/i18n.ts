import { CORE_LOCALES, type CheckoutStrings } from './locales/core';
import { GLOBAL_LOCALES } from './locales/global';
import type { CheckoutLang } from './types';

export type { CheckoutStrings };

export type CheckoutLocaleMeta = {
  code: CheckoutLang;
  htmlLang: string;
  shortLabel: string;
  nativeLabel: string;
};

export const CHECKOUT_LOCALES: readonly CheckoutLocaleMeta[] = [
  { code: 'en', htmlLang: 'en', shortLabel: 'EN', nativeLabel: 'English' },
  { code: 'zh', htmlLang: 'zh-CN', shortLabel: '简中', nativeLabel: '简体中文' },
  { code: 'zh-TW', htmlLang: 'zh-TW', shortLabel: '繁中', nativeLabel: '繁體中文' },
  { code: 'ru', htmlLang: 'ru', shortLabel: 'RU', nativeLabel: 'Русский' },
  { code: 'es', htmlLang: 'es', shortLabel: 'ES', nativeLabel: 'Español' },
  { code: 'pt', htmlLang: 'pt-BR', shortLabel: 'PT', nativeLabel: 'Português (BR)' },
  { code: 'tr', htmlLang: 'tr', shortLabel: 'TR', nativeLabel: 'Türkçe' },
  { code: 'vi', htmlLang: 'vi', shortLabel: 'VI', nativeLabel: 'Tiếng Việt' },
  { code: 'id', htmlLang: 'id', shortLabel: 'ID', nativeLabel: 'Bahasa Indonesia' },
] as const;

export const CHECKOUT_I18N: Record<CheckoutLang, CheckoutStrings> = {
  ...CORE_LOCALES,
  ...GLOBAL_LOCALES,
};

const STORAGE_CHECKOUT_LANG = 'usdhook_checkout_lang';
const STORAGE_SHARED_LANG = 'usdhook_lang';

export function normalizeCheckoutLang(raw?: string | null): CheckoutLang | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/_/g, '-');
  if (!s) return null;
  if (s === 'zh-tw' || s === 'zh-hk' || s === 'zh-mo' || s.startsWith('zh-hant')) return 'zh-TW';
  if (s === 'zh' || s === 'zh-cn' || s === 'zh-sg' || s.startsWith('zh-hans') || s.startsWith('zh-')) return 'zh';
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s === 'ru' || s.startsWith('ru-')) return 'ru';
  if (s === 'es' || s.startsWith('es-')) return 'es';
  if (s === 'pt' || s.startsWith('pt-')) return 'pt';
  if (s === 'tr' || s.startsWith('tr-')) return 'tr';
  if (s === 'vi' || s.startsWith('vi-')) return 'vi';
  if (s === 'id' || s === 'in' || s.startsWith('id-')) return 'id';
  return null;
}

export function detectCheckoutLang(): CheckoutLang {
  if (typeof window !== 'undefined') {
    const qLang = normalizeCheckoutLang(new URLSearchParams(window.location.search).get('lang'));
    if (qLang) return qLang;
    try {
      const saved =
        normalizeCheckoutLang(localStorage.getItem(STORAGE_CHECKOUT_LANG)) ||
        normalizeCheckoutLang(localStorage.getItem(STORAGE_SHARED_LANG));
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
    for (const candidate of candidates) {
      const matched = normalizeCheckoutLang(candidate);
      if (matched) return matched;
    }
  }
  return 'en';
}

export function saveCheckoutLang(lang: CheckoutLang): void {
  try {
    localStorage.setItem(STORAGE_CHECKOUT_LANG, lang);
    if (lang === 'zh' || lang === 'en') {
      localStorage.setItem(STORAGE_SHARED_LANG, lang);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCheckoutHtmlLang(lang: CheckoutLang): string {
  return CHECKOUT_LOCALES.find((l) => l.code === lang)?.htmlLang || 'en';
}

export function toDemoLang(lang: CheckoutLang): 'zh' | 'en' {
  return lang === 'zh' || lang === 'zh-TW' ? 'zh' : 'en';
}

export function formatI18n(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : `{${key}}`
  );
}
