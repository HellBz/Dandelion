import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import de from './lang/de';
import en from './lang/en';
import es from './lang/es';
import fr from './lang/fr';
import it from './lang/it';
import pt from './lang/pt';
import nl from './lang/nl';
import pl from './lang/pl';
import cs from './lang/cs';
import sk from './lang/sk';
import tr from './lang/tr';
import ru from './lang/ru';
import uk from './lang/uk';
import zhCN from './lang/zh-CN';
import ja from './lang/ja';
import ko from './lang/ko';
import sv from './lang/sv';
import da from './lang/da';
import fi from './lang/fi';
import el from './lang/el';

export const LANGUAGE_STORAGE_KEY = 'multipublish-language';

export const LANGUAGE_CODES = [
  'de',
  'en',
  'es',
  'fr',
  'it',
  'pt',
  'nl',
  'pl',
  'cs',
  'sk',
  'tr',
  'ru',
  'uk',
  'zh-CN',
  'ja',
  'ko',
  'sv',
  'da',
  'fi',
  'el',
] as const;

export type LanguageCode = (typeof LANGUAGE_CODES)[number];
export type TranslationMessages = { [K in keyof typeof de]: string };
export type TranslationKey = keyof TranslationMessages;
export type TranslationParams = Record<string, string | number>;
export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;

type CountOtherKey = Extract<TranslationKey, `count.${string}.other`>;
export type PluralBaseKey = CountOtherKey extends `${infer Base}.other` ? Base : never;
export type PluralTranslateFn = (baseKey: PluralBaseKey, count: number, params?: TranslationParams) => string;

/** Native Namen für den Sprachumschalter — bewusst nicht übersetzt. */
export const LANGUAGE_NATIVE_NAMES: Record<LanguageCode, string> = {
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  pt: 'Português',
  nl: 'Nederlands',
  pl: 'Polski',
  cs: 'Čeština',
  sk: 'Slovenčina',
  tr: 'Türkçe',
  ru: 'Русский',
  uk: 'Українська',
  'zh-CN': '简体中文',
  ja: '日本語',
  ko: '한국어',
  sv: 'Svenska',
  da: 'Dansk',
  fi: 'Suomi',
  el: 'Ελληνικά',
};

type PartialMessages = Partial<TranslationMessages>;

/**
 * Lange Dokumentations-Texte (docs.*) sind bewusst nur in de/en vollständig.
 * Alle anderen Sprachen nutzen dafür automatisch den englischen Fallback.
 * Die eigentlichen Bedienoberflächen-Texte sind dagegen in allen Sprachen gepflegt.
 */
const DICTIONARIES: Record<LanguageCode, PartialMessages> = {
  de,
  en,
  es,
  fr,
  it,
  pt,
  nl,
  pl,
  cs,
  sk,
  tr,
  ru,
  uk,
  'zh-CN': zhCN,
  ja,
  ko,
  sv,
  da,
  fi,
  el,
};

function isLanguageCode(value: string | null): value is LanguageCode {
  return value !== null && (LANGUAGE_CODES as readonly string[]).includes(value);
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_match, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}

function lookup(language: LanguageCode, key: TranslationKey): string | undefined {
  // Fallback-Kette bewusst exakt wie vorgegeben: gewählte Sprache → en → de.
  return DICTIONARIES[language][key] ?? en[key] ?? de[key];
}

interface I18nContextValue {
  language: LanguageCode;
  locale: string;
  setLanguage: (language: LanguageCode) => void;
  t: TranslateFn;
  tp: PluralTranslateFn;
}

const I18nContext = createContext<I18nContextValue | null>(null);

// Aktuelle Sprache zusätzlich modulweit führen, damit auch reine Hilfsfunktionen
// außerhalb von React (z. B. Validatoren oder Formatierer) übersetzen können.
// React-Komponenten nutzen weiterhin die Hooks, damit sie bei Sprachwechsel neu rendern.
let currentLanguage: LanguageCode = 'de';

function initialLanguage(): LanguageCode {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguageCode(stored)) return stored;
  } catch {
    // localStorage kann in eingeschränkten Kontexten fehlen; Deutsch ist der sichere Default.
  }
  return 'de';
}

export function I18nProvider(props: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(initialLanguage);
  currentLanguage = language;

  const setLanguage = useCallback((nextLanguage: LanguageCode) => {
    setLanguageState(nextLanguage);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    } catch {
      // Die Sprachumstellung soll auch ohne schreibbaren localStorage sofort funktionieren.
    }
  }, []);

  const t = useCallback<TranslateFn>(
    (key, params) => interpolate(lookup(language, key) ?? de[key], params),
    [language],
  );

  const tp = useCallback<PluralTranslateFn>(
    (baseKey, count, params) => {
      const category = new Intl.PluralRules(language).select(count);
      const exactKey = `${baseKey}.${category}` as TranslationKey;
      const fallbackKey = `${baseKey}.other` as TranslationKey;
      const template = lookup(language, exactKey) ?? lookup(language, fallbackKey) ?? de[fallbackKey];
      return interpolate(template, { ...params, count });
    },
    [language],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ language, locale: language, setLanguage, t, tp }),
    [language, setLanguage, t, tp],
  );

  return <I18nContext.Provider value={value}>{props.children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n muss innerhalb von I18nProvider verwendet werden.');
  return context;
}


/** Übersetzung für nichtreaktive Hilfsfunktionen. In Komponenten bevorzugt useT/useI18n verwenden. */
export function staticT(key: TranslationKey, params?: TranslationParams): string {
  return interpolate(lookup(currentLanguage, key) ?? de[key], params);
}


/** BCP-47-Locale der aktuell gewählten Sprache für nichtreaktive Formatierer. */
export function currentLocale(): string {
  return currentLanguage;
}

/** Pluralübersetzung für nichtreaktive Hilfsfunktionen. */
export function staticTp(baseKey: PluralBaseKey, count: number, params?: TranslationParams): string {
  const category = new Intl.PluralRules(currentLanguage).select(count);
  const exactKey = `${baseKey}.${category}` as TranslationKey;
  const fallbackKey = `${baseKey}.other` as TranslationKey;
  const template = lookup(currentLanguage, exactKey) ?? lookup(currentLanguage, fallbackKey) ?? de[fallbackKey];
  return interpolate(template, { ...params, count });
}

export function useT(): TranslateFn {
  return useI18n().t;
}

export function useTp(): PluralTranslateFn {
  return useI18n().tp;
}

export function useLanguage(): {
  language: LanguageCode;
  locale: string;
  setLanguage: (language: LanguageCode) => void;
} {
  const { language, locale, setLanguage } = useI18n();
  return { language, locale, setLanguage };
}
