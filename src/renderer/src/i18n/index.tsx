import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BUILT_IN_LANGUAGE_CODES } from '@shared/types';
import type { CustomLanguagePackage } from '@shared/types';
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

export const LANGUAGE_STORAGE_KEY = 'dandelion-language';
const LEGACY_LANGUAGE_STORAGE_KEY = 'multipublish-language';

export const LANGUAGE_CODES = BUILT_IN_LANGUAGE_CODES;

export type BuiltInLanguageCode = (typeof LANGUAGE_CODES)[number];
/**
 * Eingebaute Codes bleiben als Literaltypen sichtbar; `(string & {})` lässt
 * zusätzlich dynamische Codes importierter Sprachpakete zu, ohne `string` vollständig
 * ungenau werden zu lassen.
 */
export type LanguageCode = BuiltInLanguageCode | (string & {});
export type TranslationMessages = { [K in keyof typeof de]: string };
export type TranslationKey = keyof TranslationMessages;
export type TranslationParams = Record<string, string | number>;
export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;

/** Alle Master-Keys in der Reihenfolge der deutschen Sprachdatei (für Export/Validierung). */
export const TRANSLATION_KEYS = Object.keys(de) as TranslationKey[];

type CountOtherKey = Extract<TranslationKey, `count.${string}.other`>;
export type PluralBaseKey = CountOtherKey extends `${infer Base}.other` ? Base : never;
export type PluralTranslateFn = (baseKey: PluralBaseKey, count: number, params?: TranslationParams) => string;

/** Native Namen für den Sprachumschalter — bewusst nicht übersetzt. */
export const LANGUAGE_NATIVE_NAMES: Record<BuiltInLanguageCode, string> = {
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
const DICTIONARIES: Record<BuiltInLanguageCode, PartialMessages> = {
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

export function isBuiltInLanguageCode(value: string | null): value is BuiltInLanguageCode {
  return value !== null && (LANGUAGE_CODES as readonly string[]).includes(value);
}

function isValidLanguageCode(value: string | null): value is LanguageCode {
  return value !== null && value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(value);
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_match, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}

// Aktuelle Sprache und importierte Pakete zusätzlich modulweit führen, damit
// auch reine Hilfsfunktionen außerhalb von React (z. B. Validatoren oder
// Formatierer) übersetzen können. React-Komponenten nutzen weiterhin die Hooks,
// damit sie bei Sprachwechsel bzw. Import neu rendern.
let currentLanguage: LanguageCode = 'de';
let currentCustomLanguages: CustomLanguagePackage[] = [];

function lookupCustom(
  language: LanguageCode,
  key: TranslationKey,
  customLanguages: CustomLanguagePackage[],
): string | undefined {
  if (isBuiltInLanguageCode(language)) return undefined;
  const pack = customLanguages.find((candidate) => candidate.code === language);
  return pack?.keys[key];
}

function lookup(
  language: LanguageCode,
  key: TranslationKey,
  customLanguages: CustomLanguagePackage[] = currentCustomLanguages,
): string | undefined {
  // Fallback-Kette bewusst exakt wie vorgegeben: gewählte Sprache → en → de.
  // Bei eingebauten Sprachen ist das ihre Datei; bei eigenen Paketen deren keys-Objekt.
  const own = isBuiltInLanguageCode(language)
    ? DICTIONARIES[language][key]
    : lookupCustom(language, key, customLanguages);
  return own ?? en[key] ?? de[key];
}

function pluralCategory(language: LanguageCode, count: number): Intl.LDMLPluralRule {
  try {
    return new Intl.PluralRules(language).select(count);
  } catch {
    // Eigene Sprachcodes sind nicht zwingend vollständige BCP-47-Tags. Dann ist
    // die englische one/other-Logik der robuste Fallback.
    return new Intl.PluralRules('en').select(count);
  }
}

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  custom: boolean;
}

interface I18nContextValue {
  language: LanguageCode;
  locale: string;
  setLanguage: (language: LanguageCode) => void;
  t: TranslateFn;
  tp: PluralTranslateFn;
  customLanguages: CustomLanguagePackage[];
  languageOptions: LanguageOption[];
  refreshCustomLanguages: () => Promise<void>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * Systemsprache des Rechners auf die eingebauten Sprachen abbilden.
 * Wird nur beim allerersten Start ausgewertet (noch keine gespeicherte Wahl) —
 * sobald der Nutzer einmal manuell wechselt, hat seine Wahl immer Vorrang.
 * Beispiele: de-AT → de, en-US → en, zh-Hans-CN/zh-TW → zh-CN (das einzige
 * ausgelieferte Chinesisch). `navigator.languages` liefert die systemseitige
 * Reihenfolge der bevorzugten Sprachen; die erste abbildbare gewinnt.
 */
function detectSystemLanguage(): BuiltInLanguageCode | null {
  const candidates: string[] = [];
  try {
    if (Array.isArray(window.navigator.languages)) candidates.push(...window.navigator.languages);
    if (window.navigator.language) candidates.push(window.navigator.language);
  } catch {
    return null;
  }
  for (const raw of candidates) {
    const normalized = raw.trim().toLowerCase();
    if (!normalized) continue;
    const exact = LANGUAGE_CODES.find((code) => code.toLowerCase() === normalized);
    if (exact) return exact;
    const base = normalized.split('-')[0];
    if (base === 'zh') return 'zh-CN';
    const baseMatch = LANGUAGE_CODES.find((code) => code.toLowerCase() === base);
    if (baseMatch) return baseMatch;
  }
  return null;
}

function initialLanguage(): LanguageCode {
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isValidLanguageCode(stored)) return stored;
    const legacyStored = window.localStorage.getItem(LEGACY_LANGUAGE_STORAGE_KEY);
    if (isValidLanguageCode(legacyStored)) return legacyStored;
  } catch {
    // localStorage kann in eingeschränkten Kontexten fehlen — dann greift weiter unten
    // die Systemerkennung beziehungsweise Deutsch als sicherer Default.
  }
  return detectSystemLanguage() ?? 'de';
}

export function I18nProvider(props: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(initialLanguage);
  const [customLanguages, setCustomLanguages] = useState<CustomLanguagePackage[]>([]);
  const [customLanguagesLoaded, setCustomLanguagesLoaded] = useState(false);
  currentLanguage = language;
  currentCustomLanguages = customLanguages;

  const setLanguage = useCallback((nextLanguage: LanguageCode) => {
    if (!isValidLanguageCode(nextLanguage)) return;
    setLanguageState(nextLanguage);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    } catch {
      // Die Sprachumstellung soll auch ohne schreibbaren localStorage sofort funktionieren.
    }
  }, []);

  const refreshCustomLanguages = useCallback(async () => {
    try {
      const packages = await window.multifile.listCustomLanguages();
      currentCustomLanguages = packages;
      setCustomLanguages(packages);
    } catch (err) {
      // Eine beschädigte einzelne Datei wird bereits im Main-Prozess protokolliert.
      // Die App soll auch dann mit den eingebauten Sprachen weiterlaufen.
      console.error('Eigene Sprachpakete konnten nicht geladen werden:', err);
    } finally {
      setCustomLanguagesLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshCustomLanguages();
  }, [refreshCustomLanguages]);

  useEffect(() => {
    if (!customLanguagesLoaded) return;
    if (!isBuiltInLanguageCode(language) && !customLanguages.some((pack) => pack.code === language)) {
      setLanguage('de');
    }
  }, [customLanguages, customLanguagesLoaded, language, setLanguage]);

  const t = useCallback<TranslateFn>(
    (key, params) => interpolate(lookup(language, key, customLanguages) ?? de[key], params),
    [language, customLanguages],
  );

  const tp = useCallback<PluralTranslateFn>(
    (baseKey, count, params) => {
      const category = pluralCategory(language, count);
      const exactKey = `${baseKey}.${category}` as TranslationKey;
      const fallbackKey = `${baseKey}.other` as TranslationKey;
      const template =
        lookup(language, exactKey, customLanguages) ??
        lookup(language, fallbackKey, customLanguages) ??
        de[fallbackKey];
      return interpolate(template, { ...params, count });
    },
    [language, customLanguages],
  );

  const languageOptions = useMemo<LanguageOption[]>(() => {
    const options: LanguageOption[] = LANGUAGE_CODES.map((code) => ({
      code,
      name: LANGUAGE_NATIVE_NAMES[code],
      custom: false,
    }));
    const seen = new Set<string>(options.map((option) => option.code));
    for (const pack of customLanguages) {
      if (seen.has(pack.code)) continue;
      seen.add(pack.code);
      options.push({ code: pack.code, name: pack.name, custom: true });
    }
    return options;
  }, [customLanguages]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      locale: language,
      setLanguage,
      t,
      tp,
      customLanguages,
      languageOptions,
      refreshCustomLanguages,
    }),
    [language, setLanguage, t, tp, customLanguages, languageOptions, refreshCustomLanguages],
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
  const category = pluralCategory(currentLanguage, count);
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
