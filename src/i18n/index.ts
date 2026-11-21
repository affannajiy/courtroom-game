// Every UI string goes through t(). Whole sentences only, with named parameters,
// so a Bahasa Malaysia dictionary can be added later without touching screens.
import { en, type MessageKey } from './en';

export type { MessageKey };

const dictionaries = { en } as const;
let current: keyof typeof dictionaries = 'en';

export function setLanguage(lang: keyof typeof dictionaries): void {
  current = lang;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template: string = dictionaries[current][key] ?? en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}
