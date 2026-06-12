# Kindred Studio — Multi-Standards + i18n Architecture

This change makes curriculum **standards** and **UI languages** pluggable
*data* rather than hardcoded branches. Adding a standard is now "drop a JSON
+ one registry line"; adding a language is "drop a seed JSON". FGOS remains
fully backward-compatible.

## 1. Standards registry (`src/curriculum/registry.js`)

The single source of truth that makes a standard "real" across schema,
rules, repair, prompts, planner templates, and classroom lenses.

```
CURRICULA      = { fgos, oph, lgr22, lk20, tewhariki, music }
STANDARD_IDS   = ["none","fgos","oph","lgr22","lk20","tewhariki","music"]
STANDARD_META  = { id → {emoji, short, country} }
getCurriculum(id) · requiredStages(id) · requiredResultTypes(id) · bandForGrade(id, gradeOrAge)
```

Each curriculum JSON follows the original `fgos.json` shape and adds two
contract fields the registry reads:

| field             | meaning                                                        |
|-------------------|----------------------------------------------------------------|
| `required_stages` | the lesson arc to enforce. **Empty array = strand-based** (no arc) |
| `result_types`    | which `results.*` arrays must be non-empty for this standard   |

### The four new standards (+ music scaffold)

| id          | country | result types                                   | arc / model              |
|-------------|---------|------------------------------------------------|--------------------------|
| `oph`       | 🇫🇮 FI  | transversal · subject · wellbeing              | engagement→…→reflection (phenomenon-based) |
| `lgr22`     | 🇸🇪 SE  | values · subject_purpose · core_content · criteria | introduction→…→reflection |
| `lk20`      | 🇳🇴 NO  | competence_aims · interdisciplinary · basic_skills | activation→…→reflection (deep learning) |
| `tewhariki` | 🇳🇿 NZ  | strands · dispositions · wellbeing             | **strand-based, no arc** (Learning Stories) |
| `music`     | —       | technique · musicianship · creativity          | warm_up→…→reflection (studio scaffold) |

Te Whāriki deliberately carries `required_stages: []` — the engine then
enforces **woven strands** instead of a staged arc, proving the registry
handles a structurally different framework with no special-casing.

## 2. Schema generalization (`src/schema/lesson.js`)

- `STAGE_KINDS` — union of every standard's stage vocabulary.
- `STAGE_ALIASES` — interchangeable stage slots (e.g. practice ⇄ independent_work ⇄ guided_practice).
- `results` is now an **open record** (`.catchall`) so any standard can
  declare its own result arrays; `metasubject` stays typed as `{group, statement}`.
- `makeStandardSchema(spec)` — factory that builds the per-standard
  refinement from `{id, requiredResultTypes, requiredStages, requiresUudSpread}`.
  `specFromCurriculum(curr)` derives that spec from a curriculum JSON.
- `GenLessonFgos` is now just `makeStandardSchema({fgos…})` — back-compat preserved.
- `validateGenLesson(obj, {spec})` is standards-aware; `{fgos:true}` still works.

## 3. Rule engine (`src/pedagogy/rules.js`)

The four static `fgos_*` rules were replaced by `standardRules(ctx)`, which
synthesizes checks from the selected curriculum:

- `{std}_result_types` (required) — every declared result type present
- `{std}_uud_coverage` (required, FGOS only) — metasubject spans ≥2 УУД groups
- `{std}_stage_arc` (required) **or** `{std}_strands_woven` (strand-based standards)
- `{std}_band_known` (advisory) — grade/age band resolvable

Engine bumped to `kindred-pedagogy/2`; evaluation carries `standardLabel`.
Every check still carries human-verifiable evidence; no AI judges AI.

## 4. Repair (`src/pedagogy/repair.js`)

`deterministicRepair` is now registry-driven: stages come from the selected
curriculum's `planner_template`, results fill exactly the declared
`result_types` (metasubject stays grouped; strands handled), FGOS subject
still prefers the band's `core_results`. The deterministic floor holds for
every standard with **zero network**.

## 5. Generation (`src/kindling.jsx`)

- Pipeline derives `curr`/`spec` from the registry; all validate calls use it.
- `buildStandardContext(standard, grade)` — generic prompt context for any
  standard (FGOS keeps its richer hours-aware builder).
- `standardUserHint(standard)` — one-line "emit these result arrays + arc".
- Standards selector + grade/age sub-panel are registry-driven (numeric
  grades or age bands auto-detected).

## 6. i18n (`src/i18n.js` + `src/locales/seed/*`)

Three tiers:

- **full** — `en`, `ru`, eagerly bundled, complete.
- **seed** — partial JSONs lazy-loaded via `import.meta.glob`, merged **over
  English** so any missing key falls back automatically. Ships: `fi, sv, nb,
  mi, udm, tyv, mhr`.
- **planned** — advertised in the switcher, English-backed until a seed lands.

`UI_LANGUAGES` carries `{code, label, native, flag, tier}` for 20+ languages
incl. Cherokee, Hawaiian, Sámi (N/S), Chukchi, Crimean Tatar, Nanai, Övdalsk.
`setUiLanguage` is async (awaits the seed). The selector shows native script.

The three "spicy" minority-language seeds (Udmurt, Tuvan, Meadow Mari) carry
native translations of the highest-frequency UI strings plus
`_meta.community_review_needed: true`.

### Scaffolding (`scripts/scaffold-locales.mjs`)

```
node scripts/scaffold-locales.mjs            # coverage report per seed
node scripts/scaffold-locales.mjs --stub fi  # fill missing keys as ⟨TODO:fi⟩ English stubs
node scripts/scaffold-locales.mjs --stub-all
```

Stubs never overwrite existing values and set `community_review_needed`, so a
native reviewer can grep `⟨TODO:` and clear them.

## 7. Alice — FGOS feedback hooks (`src/pedagogy/alice.js`)

- **Three-goal trio** (обучающая / развивающая / воспитательная) + a prompt
  fragment that asks the model to state it and map it to objectives/results.
- **Offline volcano demo** ("Вулканы") — a schema-valid, 100%-pedagogy FGOS
  lesson used as the FGOS offline floor (real lesson, not blank template).
- **Oral-tradition prompt** for Indigenous/endangered target languages
  (storytelling-first, elder/community voice, language as living taonga).
- **Session-only interest vector** — in-memory tally, never persisted, never sent.

## 8. Accessibility (`src/a11y.jsx`)

Header toggle: **OpenDyslexic** font (CDN font-face, body class) and **high
contrast**. Prefs stored under their own `kindred:a11y` key, separate from
CryptoCookie. No tracking.

## Privacy posture (unchanged)

No new PII paths. UI language + a11y prefs are device-local under their own
keys, separate from key material. The proxy still never logs bodies; the
deterministic + demo floor means the app works fully offline.

## Verification

- `npm run build` clean.
- All six curricula pass repair→validate→evaluate at 100% from empty input.
- Partial-output detection verified per standard (OPH flags missing
  transversal/wellbeing + arc; Te Whāriki requires strands not stages).
- Volcano demo validates at 100%. Locale audit: every `t()` key resolves in en+ru.

## Caveats (honest)

- Curriculum hour/competence data is **indicative** — verify against official
  sources (OPH/Skolverket/Udir/NZ MoE) before institutional use.
- Seed locales are **partial by design**; spicy minority-language translations
  are flagged `community_review_needed` and want native-speaker review.
- The music curriculum is a **scaffold/example**, not an exam-board standard.
