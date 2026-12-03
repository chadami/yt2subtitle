export function t(key: string, fallback: string, substitutions?: string | string[]): string {
  const msg = typeof chrome !== "undefined" ? chrome.i18n?.getMessage?.(key, substitutions) : "";
  return msg || fallback;
}
