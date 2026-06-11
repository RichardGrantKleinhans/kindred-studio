# Kindred Studio — Architecture: Schema + Observable Pedagogy Layer

Branch: `feature/lesson-schema-validator`

## 1. Updated architectural map

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (browser / PWA)                  │
│                                                                 │
│  ┌──────────────┐   CryptoCookie (ECDSA P-256, memory-only)     │
│  │  Auth layer  │   PII stripping · ephemeral roles             │
│  └──────┬───────┘                                               │
│         │                                                       │
│  ┌──────▼────────────────────────────────────────────────┐      │
│  │                    KINDLING (generator)               │      │
│  │  profile → buildSystemPrompt (+FGOS context)          │      │
│  │       │                                               │      │
│  │       ▼                                               │      │
│  │  ┌─ STRUCTURED GENERATION PIPELINE ────────────────┐  │      │
│  │  │ 1 generate (JSON contract in prompt)            │  │      │
│  │  │ 2 parse (fence-tolerant)                        │  │      │
│  │  │ 3 validate ── src/schema/lesson.js (Zod)        │  │      │
│  │  │ 4 retry ×1 ── repair prompt w/ its own failures │  │      │
│  │  │ 5 deterministic repair ── template fill from    │  │      │
│  │  │   curriculum/fgos.json (NEVER fails)            │  │      │
│  │  │ 6 evaluate ── src/pedagogy/rules.js             │  │      │
│  │  │ → { structured, evaluation, reasoningTrace }    │  │      │
│  │  └─────────────────────────────────────────────────┘  │      │
│  └──────┬────────────────────────────────────────────────┘      │
│         │ bridge: { profile, lesson, assignment, assessment,    │
│         │           structured, evaluation }                    │
│  ┌──────▼────────────────────────────────────────────────┐      │
│  │              HEARTHSTONE (planner)                    │      │
│  │  structured → real blocks (objectives, stages,        │      │
│  │  three result types, criteria)                        │      │
│  │  save → validatePlan (Zod, non-blocking warning)      │      │
│  │  PedagogyPanel renders evaluation + trace             │      │
│  └──────┬────────────────────────────────────────────────┘      │
│         │                                                       │
│  IndexedDB (persist.js) ── drafts, plans, classroom state       │
└─────────┼───────────────────────────────────────────────────────┘
          │ ONLY network call (no PII; profile is pseudonymous)
   ┌──────▼──────────┐        ┌────────────────────────────┐
   │ /api/generate   │───────▶│ api.anthropic.com          │
   │ Vercel function │        │ (key server-side, bodies   │
   │ whitelist-only  │        │  never logged)             │
   └─────────────────┘        └────────────────────────────┘
   Fallback chain: /api/generate → direct endpoint → demo mode
   (demo mode = deterministic repair from empty = always a valid lesson)
```

**The core inversion:** the AI no longer defines what a lesson is. `src/schema/lesson.js` does. The model is asked to *satisfy* the schema; the validator enforces it; the repair layer guarantees the floor; the rule engine produces evidence. AI is augmentation — the deterministic path can produce a complete, FGOS-valid lesson with the network unplugged.

## 2. Core schema (src/schema/lesson.js)

- `GenLesson` — structured generation contract: title, bigQuestion, objectives (≥2), keyConcepts (3–8), stages (≥3, typed kinds), wonderMoment, differentiation (≥1), results {personal, metasubject[{group: cognitive|communicative|regulative, statement}], subject}, assessment {criteria ≥2, reflectionPrompts ≥1}. `schemaVersion: 1` for future migration.
- `GenLessonFgos` — superRefine tightening: all three result types non-empty, УУД spread across ≥2 groups, full system-activity arc (motivation → goal_setting → discovery → practice|independent_work → reflection).
- `LessonPlan` / `PlanBlock` — discriminated union over all 12 planner block types; validated on every save.
- `GEN_LESSON_PROMPT_CONTRACT` — the same contract embedded verbatim in the prompt, so model and validator read one source of truth.

## 3. Validation / retry logic (src/kindling.jsx → generateStructuredLesson)

1. **Generate** — prompt demands JSON-only against the contract; FGOS context appended when standards=fgos.
2. **Parse** — fence/preamble tolerant (`parseJsonLoose`).
3. **Validate** — Zod safeParse; issues collected as `{path, message}`.
4. **Structured retry (×1)** — `buildRepairPrompt` feeds the model its own failures + its own output, demands corrected JSON. Bounded: one retry, no loops.
5. **Deterministic repair** — `deterministicRepair` fills every remaining gap from `curriculum/fgos.json` (УУД framework, system-activity template, band subject results) and neutral fallbacks. Cannot fail; every patched field path is recorded.
6. **Evaluate** — `evaluatePedagogy` runs the rule engine; result attached as `pedagogyEvaluation`.

`reasoningTrace` records each step with detail (issue counts, patched fields, score) — visible in the UI under "Show reasoning trace".

## 4. Observable pedagogy engine (src/pedagogy/rules.js)

Rules are deterministic and carry evidence. Structured-field checks can be `required`; free-prose checks are heuristic and always advisory:

| Rule | Severity | Applies |
|---|---|---|
| objectives_present, assessment_defined, differentiation_present, reflection_built_in | required | always |
| fgos_three_result_types, fgos_uud_coverage, fgos_system_activity_arc | required | FGOS |
| fgos_band_known | advisory | FGOS |
| competency_measurable_criteria | advisory | competency/FGOS |
| inquiry_driving_question | advisory | IB/Reggio/project/Socratic |
| student_choice_present | advisory | Montessori/unschooling/democratic/project |
| assignment_connects_to_lesson | advisory | once assignment exists |

Evaluation = `{passRequired, score, checks[{id, severity, pass, evidence}]}` — rendered by `PedagogyPanel` (green 🌿 / red ⚠️ badge, expandable evidence) in Kindling and on imported plans in the Planner.

## 5. What shipped beyond the validator

- **Vercel proxy** — `api/generate.js` + `vercel.json`. Whitelist-only forwarding, no body logging, key in `ANTHROPIC_API_KEY` env var. `callClaude` tries `/api/generate` first, falls back to direct, then demo. Service worker excludes `/api/` from interception. Deploy: `vercel --prod`, set the env var, done.
- **Richer Kindling→Planner import** — structured objectives/stages/results/criteria become real editable blocks (results tagged [Л]/[М·group]/[П]).
- **Copy block as Markdown** — MD button on every block header.
- **FGOS template plans** tagged `meta.standards="fgos"` for future plan-level enforcement.

## 6. Multi-user / v2 hooks present now

- `schemaVersion` on lessons → migration path.
- `STORAGE_KEYS` namespacing in persist.js → maps 1:1 onto a future server KV/SQLite table; a sync adapter only needs `kvGet/kvSet` parity.
- `pedagogyEvaluation` is serialized into plan meta → IEP/compliance logging is an export away.
- Proxy is the single network seam → external pulls (arXiv/Wikipedia) and LMS exports slot in as sibling functions under `/api/`.
- Rule engine is data-driven → new frameworks (IEP, state standards) are new rule arrays, not new architecture.

## 7. Prioritized next steps (PR-sized)

1. **Plan-level FGOS enforcement** — stage-tag planner blocks on FGOS template creation; extend rules to evaluate plans directly (not just imports). ~1 day.
2. **Batch PDF export from Classroom** — print-sheet per student via existing PrintSheet + paged @media print; DOCX via `docx` package server-side if needed. ~1–2 days.
3. **Accessibility pass** — OpenDyslexic toggle + high-contrast theme as a third palette; persisted next to ui-lang. ~0.5 day.
4. **Template save/share** — serialize validated `LessonPlan` → AES-GCM encrypt with a share passphrase → base64 blob/URL fragment. Schema validation on import is already free. ~1 day.
5. **SQLite single-instance** — wa-sqlite/absurd-sql behind the persist.js interface (no call-site changes). Only worth it when query needs outgrow KV. ~2 days.
6. **Musical curriculum module** — new curriculum/*.json following the fgos.json shape (the loader, prompt-seed, and template machinery is now generic). ~1 day for the scaffold.
