# Kindred Studio — i18n + FGOS + iOS Reliability Package

Branch: `feature/i18n-fgos-reliability`

## What changed

### Priority 1 — Internationalization (react-i18next)
- **New:** `src/i18n.js` — i18next config. UI language lives under its own localStorage key (`kindred:ui-lang`), fully separate from CryptoCookie key material (which never touches storage). Browser-language detection on first run, English fallback.
- **New:** `src/locales/en.json`, `src/locales/ru.json` — complete native-quality string sets: login, dashboard, student/parent views, Classroom Mode, all 24 subjects, 12 needs, 13 philosophies, 6 levels, Kindling wizard, every Planner block type, field label, and placeholder. Russian uses proper plural forms (`_one/_few/_many/_other`).
- Language selector (🇺🇸/🇷🇺 pills) on the login screen and in the app header — switchable before *and* after auth.
- All three main components fully externalized: zero hardcoded UI strings remain in render paths.

### Priority 2 — FGOS (ФГОС) curriculum preset
- **New:** `src/curriculum/fgos.json` — structured preset:
  - Three bands: НОО (1–4), ООО (5–9), СОО (10–11) with per-grade subject tables, typical weekly hours (variant-1, 5-day week — flagged as approximate, verify against the current ФООП revision), and core results per subject (ru + en).
  - Competency framework: 7 personal-result domains, 7 УУД domains (cognitive / communicative / regulative), subject-result note.
  - `kindling_seed` — system-activity lesson arc (мотивация → актуализация → целеполагание → открытие → закрепление → самостоятельная работа → рефлексия) plus per-band guidance, injected into the Claude prompt.
  - `planner_template` — 11-block FGOS lesson structure with ru/en titles.
  - `assessment_lens` — a 13th lens with personal / meta-subject / subject result fields and a УУД narrative field.
  - `philosophy_mappings` — explicit rationale links to Competency-Based, Kindred, Finnish, IB, and Classical philosophies.
- **Kindling:** new "Standards alignment" step — toggle ФГОС on, pick grade 1–11, band auto-detected. `buildSystemPrompt` appends the full FGOS context (hours, core results, УУД menu, three mandatory result types). 📕 FGOS added as the 13th pedagogical philosophy.
- **Classroom Mode:** FGOS assessment lens selectable; narrative fields render as textareas, scale fields as 1–5.
- **Planner:** "📕 FGOS lesson (РФ)" template button next to New Plan — instantiates the system-activity block sequence localized to the active UI language.

### Priority 3 — iOS / session reliability
- **New:** `src/lib/persist.js` — dependency-free IndexedDB KV store with localStorage → memory fallback chain. iOS-hardened: flushes pending writes on `visibilitychange`/`pagehide`/`beforeunload` (Safari tab suspension), survives `db.onclose` under memory pressure. Debounced savers (600 ms) with `.flush()`.
- **Planner persistence:** plan library + active draft autosave to IndexedDB. Reload or tab-kill mid-edit → the draft resumes automatically with a "restored" toast. Saving a plan clears the draft.
- **Kindling drafts:** profile wizard state autosaves and resumes the same way.
- **Classroom Mode:** roster/state persists across reloads.
- **Privacy contract:** everything is on-device only; an "Erase local drafts" button on the Teacher Dashboard wipes all of it (preserving only the UI language choice). CryptoCookie keys are never persisted. The service worker never intercepts or caches `*.anthropic.com` traffic.
- **PWA:** `manifest.webmanifest`, icons, apple-touch meta, `viewport-fit=cover`; `sw.js` (network-first navigations with cache fallback, cache-first hashed assets + fonts) registered in production builds only.
- **Touch drag-and-drop:** pointer-event reordering on the ⠿ handle (`touch-action: none`) — works on iOS where HTML5 DnD silently fails. Live reorder while dragging, lift shadow + scale feedback. ↑/↓ buttons retained as the accessible fallback.
- **Exports (side effect):** Markdown export and Print/PDF (print-only sheet, clean typographic layout — on iOS: Print → pinch out → Share → Save to Files as PDF) added alongside the existing text export and copy.

## Install & run

```bash
git checkout -b feature/i18n-fgos-reliability
npm install react-i18next i18next
npm run dev      # development
npm run build    # production (service worker active only here)
npm run preview  # test the PWA/service worker locally
```

## iOS classroom testing checklist (iPhone / iPad Safari)

1. **Language:** open the app → tap 🇷🇺 on the login screen → entire UI including block palette, lens fields, and wizard switches to Russian. Kill the tab, reopen — Russian persists.
2. **Draft resume (the big one):** start a lesson plan, type into a few blocks, *don't* save. Swipe to another app for several minutes (or open ~10 other Safari tabs to force suspension). Return → plan restores with the "restored" toast.
3. **Hard reload:** mid-edit, pull to refresh. Draft resumes.
4. **Touch drag:** press and hold the ⠿ handle, drag a block up/down. Page must not scroll while dragging; block reorders live under your finger.
5. **PWA install:** Share → Add to Home Screen. Launch from the icon — standalone, no Safari chrome, ember icon, warm theme color. Airplane mode → relaunch → shell loads from cache (Claude generation correctly unavailable offline).
6. **FGOS flow:** Kindling → profile → Standards: ФГОС → grade 7 → band shows "Основное общее (5–9)" → generate; lesson reflects the system-activity arc and three result types. Planner → 📕 FGOS lesson → 11 localized blocks.
7. **Print/PDF:** open a plan → Print / PDF → pinch out on the preview → Share → Save to Files. Clean serif sheet, no app chrome.
8. **Erase:** Dashboard → Erase local drafts → reload → no drafts, language still Russian, passphrase auth unaffected.

## Commit strategy (one commit per priority for a reviewable PR)

```bash
git add src/i18n.js src/locales src/main.jsx index.html package.json package-lock.json \
        src/kindred-studio.jsx src/kindling.jsx src/Hearthstone.jsx
git commit -m "i18n: full UI internationalization (en/ru) via react-i18next"

git add src/curriculum/fgos.json src/kindling.jsx src/kindred-studio.jsx src/Hearthstone.jsx src/locales
git commit -m "curriculum: FGOS preset — bands, hours, competencies, prompt seeds, lens, planner template"

git add src/lib/persist.js public/ src/Hearthstone.jsx src/kindling.jsx src/kindred-studio.jsx src/main.jsx
git commit -m "reliability: IndexedDB drafts + resume, PWA shell, iOS touch drag, md/print export"
```

(If you prefer a single squash, the branch name carries the story.)

## Privacy invariants (verified)

- No new network calls. No analytics. No tracking.
- The only new dependency is react-i18next + i18next (both client-side, zero telemetry).
- Persistence is IndexedDB on-device, opt-out via Erase, and never includes passphrase/key material.
- `sw.js` explicitly skips anything to `api.anthropic.com` — generation requests are never cached or observed.
- FGOS hour tables are labeled approximate with a verification note in `source_note` — the preset informs, it doesn't assert compliance.
