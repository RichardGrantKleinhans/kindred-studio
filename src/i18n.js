import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import ru from "./locales/ru.json";

// ============================================================
// KINDRED STUDIO — i18n
// UI language is a device preference, NOT identity data.
// Stored under its own localStorage key ("kindred:ui-lang"),
// completely separate from CryptoCookie key material (which
// never touches storage at all). Safe to persist, safe to wipe.
// ============================================================

const LANG_KEY = "kindred:ui-lang";

export const UI_LANGUAGES = [
  { code: "en", label: "English", flag: "🇺🇸" },
  { code: "ru", label: "Русский", flag: "🇷🇺" },
];

function detectInitialLanguage() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && UI_LANGUAGES.some((l) => l.code === saved)) return saved;
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    if (UI_LANGUAGES.some((l) => l.code === nav)) return nav;
  } catch { /* storage unavailable (private mode edge cases) — default */ }
  return "en";
}

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ru: { translation: ru },
  },
  lng: detectInitialLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

export function setUiLanguage(code) {
  i18n.changeLanguage(code);
  try { localStorage.setItem(LANG_KEY, code); } catch { /* non-fatal */ }
  try { document.documentElement.lang = code; } catch { /* SSR-safe no-op */ }
}

try { document.documentElement.lang = i18n.language; } catch { /* no-op */ }

export default i18n;
