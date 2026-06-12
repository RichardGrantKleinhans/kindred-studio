import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import ru from "./locales/ru.json";

// ============================================================
// KINDRED STUDIO — i18n (multilingual)
// UI language is a device preference, NOT identity data. Stored
// under its own localStorage key, separate from CryptoCookie.
//
// Two tiers of locale:
//   FULL — en, ru: complete, eagerly bundled.
//   SEED — partial locales (locales/seed/*.json) that merge OVER
//          English, so any untranslated key falls back to English
//          automatically (i18next fallbackLng). This supports 38+
//          languages — including low-resource and endangered ones —
//          without shipping 38 complete files or blocking on full
//          translation. Seeds load lazily on first selection.
// Adding a language = drop a JSON in locales/seed/ + register below.
// ============================================================

const LANG_KEY = "kindred:ui-lang";
const FULL = { en, ru };
const seedModules = import.meta.glob("./locales/seed/*.json");

export const UI_LANGUAGES = [
  { code: "en", label: "English", native: "English", flag: "🇺🇸", tier: "full" },
  { code: "ru", label: "Russian", native: "Русский", flag: "🇷🇺", tier: "full" },
  { code: "fi", label: "Finnish", native: "Suomi", flag: "🇫🇮", tier: "seed" },
  { code: "sv", label: "Swedish", native: "Svenska", flag: "🇸🇪", tier: "seed" },
  { code: "nb", label: "Norwegian", native: "Norsk bokmål", flag: "🇳🇴", tier: "seed" },
  { code: "mi", label: "Māori", native: "Te Reo Māori", flag: "🇳🇿", tier: "seed" },
  { code: "udm", label: "Udmurt", native: "Удмурт кыл", flag: "🪶", tier: "seed" },
  { code: "tyv", label: "Tuvan", native: "Тыва дыл", flag: "🐎", tier: "seed" },
  { code: "is", label: "Icelandic", native: "Íslenska", flag: "🇮🇸", tier: "planned" },
  { code: "da", label: "Danish", native: "Dansk", flag: "🇩🇰", tier: "planned" },
  { code: "chr", label: "Cherokee", native: "ᏣᎳᎩ", flag: "🪶", tier: "planned" },
  { code: "haw", label: "Hawaiian", native: "ʻŌlelo Hawaiʻi", flag: "🌺", tier: "planned" },
  { code: "ga", label: "Irish", native: "Gaeilge", flag: "🇮🇪", tier: "planned" },
  { code: "gd", label: "Scottish Gaelic", native: "Gàidhlig", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", tier: "planned" },
  { code: "se", label: "Northern Sámi", native: "Davvisámegiella", flag: "🦌", tier: "planned" },
  { code: "sma", label: "Southern Sámi", native: "Åarjelsaemien gïele", flag: "🦌", tier: "planned" },
  { code: "ckt", label: "Chukchi", native: "Ԓыгъоравэтԓьэн", flag: "❄️", tier: "planned" },
  { code: "mhr", label: "Meadow Mari", native: "Олык марий", flag: "🌾", tier: "seed" },
  { code: "crh", label: "Crimean Tatar", native: "Qırımtatar tili", flag: "🏵️", tier: "planned" },
  { code: "gld", label: "Nanai", native: "Нанай хэсэни", flag: "🐟", tier: "planned" },
  { code: "ovd", label: "Övdalsk", native: "Övdalska", flag: "🌲", tier: "planned" },
];

const KNOWN = new Set(UI_LANGUAGES.map((l) => l.code));
const SEEDS = new Set(UI_LANGUAGES.filter((l) => l.tier === "seed").map((l) => l.code));

function detectInitialLanguage() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && KNOWN.has(saved)) return saved;
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    if (KNOWN.has(nav)) return nav;
  } catch { /* storage unavailable — default */ }
  return "en";
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: FULL.en }, ru: { translation: FULL.ru } },
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

async function ensureSeedLoaded(code) {
  if (!SEEDS.has(code)) return false;
  if (i18n.hasResourceBundle(code, "translation")) return true;
  const loader = seedModules[`./locales/seed/${code}.json`];
  if (!loader) return false;
  try {
    const mod = await loader();
    i18n.addResourceBundle(code, "translation", mod.default || mod, true, true);
    return true;
  } catch { return false; }
}

export async function setUiLanguage(code) {
  if (!KNOWN.has(code)) code = "en";
  await ensureSeedLoaded(code);
  await i18n.changeLanguage(code);
  try { localStorage.setItem(LANG_KEY, code); } catch { /* non-fatal */ }
  try { document.documentElement.lang = code; } catch { /* SSR-safe */ }
}

const initial = detectInitialLanguage();
if (initial !== "en") { setUiLanguage(initial); }
else { try { document.documentElement.lang = "en"; } catch { /* no-op */ } }

export default i18n;
