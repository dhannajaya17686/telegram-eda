const LANGUAGE_MAP: Record<string, { name: string; flag: string }> = {
  en: { name: "English", flag: "🇬🇧" },
  de: { name: "German", flag: "🇩🇪" },
  ru: { name: "Russian", flag: "🇷🇺" },
  fr: { name: "French", flag: "🇫🇷" },
  it: { name: "Italian", flag: "🇮🇹" },
  uk: { name: "Ukrainian", flag: "🇺🇦" },
  es: { name: "Spanish", flag: "🇪🇸" },
  pt: { name: "Portuguese", flag: "🇵🇹" },
  nl: { name: "Dutch", flag: "🇳🇱" },
  ro: { name: "Romanian", flag: "🇷🇴" },
  cs: { name: "Czech", flag: "🇨🇿" },
  sk: { name: "Slovak", flag: "🇸🇰" },
  hu: { name: "Hungarian", flag: "🇭🇺" },
  fi: { name: "Finnish", flag: "🇫🇮" },
  pl: { name: "Polish", flag: "🇵🇱" },
  el: { name: "Greek", flag: "🇬🇷" },
  lt: { name: "Lithuanian", flag: "🇱🇹" },
  bg: { name: "Bulgarian", flag: "🇧🇬" },
  hr: { name: "Croatian", flag: "🇭🇷" },
  da: { name: "Danish", flag: "🇩🇰" },
  fa: { name: "Persian", flag: "🇮🇷" },
  ar: { name: "Arabic", flag: "🇸🇦" },
  tr: { name: "Turkish", flag: "🇹🇷" },
  zh: { name: "Chinese", flag: "🇨🇳" },
  ja: { name: "Japanese", flag: "🇯🇵" },
  ko: { name: "Korean", flag: "🇰🇷" },
  hi: { name: "Hindi", flag: "🇮🇳" },
  sv: { name: "Swedish", flag: "🇸🇪" },
  no: { name: "Norwegian", flag: "🇳🇴" },
  sr: { name: "Serbian", flag: "🇷🇸" },
  he: { name: "Hebrew", flag: "🇮🇱" },
};

let displayNames: Intl.DisplayNames | null = null;
function getFallbackName(code: string): string {
  try {
    if (!displayNames) {
      displayNames = new Intl.DisplayNames(["en"], { type: "language" });
    }
    return displayNames.of(code) || code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export function formatLanguage(code: string): {
  code: string;
  name: string;
  flag: string;
  label: string;
} {
  const clean = (code || "").trim().toLowerCase();
  if (!clean) {
    return { code: "", name: "Unknown", flag: "🌐", label: "🌐 Unknown" };
  }
  const entry = LANGUAGE_MAP[clean];
  if (entry) {
    return {
      code: clean,
      name: entry.name,
      flag: entry.flag,
      label: `${entry.flag} ${entry.name}`,
    };
  }
  const name = getFallbackName(clean);
  return {
    code: clean,
    name,
    flag: "🌐",
    label: `🌐 ${name}`,
  };
}

/**
 * Converts summaries like "en (48%), de (15%), it (9%)"
 * into "🇬🇧 English (48%), 🇩🇪 German (15%), 🇮🇹 Italian (9%)".
 */
export function formatLanguageList(summary: string): string {
  if (!summary) return "";
  return summary.replace(/\b([a-z]{2,3})\s*(\([^)]+\))/gi, (_, code: string, pct: string) => {
    return `${formatLanguage(code).label} ${pct}`;
  });
}

