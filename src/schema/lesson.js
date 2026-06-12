import { z } from "zod";

// ============================================================
// KINDRED STUDIO — Lesson Schema (v1)
// Single source of truth for what a "complete" lesson IS.
// The AI is asked to produce this shape; the validator enforces
// it; the repair layer fills deterministic gaps; the pedagogy
// engine evaluates against it. Schema is versioned so stored
// plans can be migrated later.
// ============================================================

export const SCHEMA_VERSION = 1;

const nonEmpty = z.string().trim().min(1);

// ── УУД (meta-subject) domains, mirrored from curriculum/fgos.json ──
export const UUD_GROUPS = ["cognitive", "communicative", "regulative"];

export const MetaSubjectResult = z.object({
  group: z.enum(["cognitive", "communicative", "regulative"]),
  statement: nonEmpty,
});

// ── FGOS system-activity lesson stages ──
// Required core arc; extra stages are welcome but these must exist.
export const FGOS_REQUIRED_STAGES = [
  "motivation",      // мотивация
  "goal_setting",    // целеполагание
  "discovery",       // открытие нового знания
  "practice",        // закрепление / самостоятельная работа
  "reflection",      // рефлексия
];

// Union of stage kinds across every supported standard. The
// per-standard required arc is enforced by the registry-driven
// refinement, not by this enum (which only constrains vocabulary).
export const STAGE_KINDS = [
  // FGOS (system-activity)
  "motivation", "actualization", "goal_setting", "discovery",
  "practice", "independent_work", "reflection",
  // OPH (phenomenon-based)
  "engagement", "exploration", "co_construction", "application",
  // Lgr22
  "introduction", "core_content", "guided_practice",
  // LK20 (deep learning)
  "activation", "deep_dive", "consolidation",
  // Music studio scaffold
  "warm_up", "technique", "repertoire", "creative",
  "other",
];

export const LessonStage = z.object({
  kind: z.enum(STAGE_KINDS),
  title: nonEmpty,
  description: nonEmpty,
  minutes: z.number().int().positive().max(120).optional(),
});

// Stage slots that satisfy each other (interchangeable for a
// required-arc check). Practice ⇄ independent work, etc.
export const STAGE_ALIASES = {
  practice: ["practice", "independent_work", "guided_practice", "consolidation"],
  reflection: ["reflection"],
  discovery: ["discovery", "deep_dive", "core_content", "co_construction"],
  motivation: ["motivation", "engagement", "introduction", "activation"],
  goal_setting: ["goal_setting"],
  engagement: ["engagement", "motivation", "introduction", "activation"],
  exploration: ["exploration", "deep_dive", "discovery"],
  co_construction: ["co_construction", "discovery"],
  application: ["application", "consolidation", "practice"],
  introduction: ["introduction", "motivation", "engagement", "activation"],
  core_content: ["core_content", "discovery", "deep_dive"],
  guided_practice: ["guided_practice", "practice"],
  independent_work: ["independent_work", "practice"],
  activation: ["activation", "motivation", "engagement", "introduction"],
  deep_dive: ["deep_dive", "discovery", "core_content"],
  consolidation: ["consolidation", "practice", "application"],
  warm_up: ["warm_up", "motivation", "engagement", "activation", "introduction"],
  technique: ["technique", "practice", "guided_practice"],
  repertoire: ["repertoire", "discovery", "core_content", "deep_dive"],
  creative: ["creative", "application", "discovery"],
};

// ── Structured generation output (what Kindling asks the model for) ──
export const GenLesson = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
  title: nonEmpty,
  bigQuestion: nonEmpty,
  objectives: z.array(nonEmpty).min(2, "at_least_2_objectives"),
  keyConcepts: z.array(nonEmpty).min(3).max(8),
  stages: z.array(LessonStage).min(3),
  wonderMoment: nonEmpty,
  differentiation: z.array(nonEmpty).min(1, "differentiation_required"),
  // Open result map: FGOS uses personal/metasubject/subject; other
  // standards declare their own (transversal, strands, wellbeing, …).
  // metasubject (when present) stays typed as {group, statement}.
  results: z.object({
    personal: z.array(nonEmpty).optional(),
    metasubject: z.array(MetaSubjectResult).optional(),
    subject: z.array(nonEmpty).optional(),
  }).catchall(z.array(z.union([nonEmpty, MetaSubjectResult]))),
  assessment: z.object({
    criteria: z.array(nonEmpty).min(2),
    reflectionPrompts: z.array(nonEmpty).min(1),
  }),
});

// ── Registry-driven standard refinement ──
// A standard declares (via its curriculum JSON) which result types
// must be present and which stage arc is required. We build the
// refinement from those declarations so a new standard needs NO
// schema code — only its JSON. `spec` is { id, requiredResultTypes,
// requiredStages, requiresUudSpread }.
const cnt = (a) => (Array.isArray(a) ? a.filter((x) => x && (typeof x === "string" ? x.trim() : x.statement)).length : 0);

export function makeStandardSchema(spec) {
  if (!spec || !spec.id || spec.id === "none") return GenLesson;
  return GenLesson.superRefine((v, ctx) => {
    for (const rt of spec.requiredResultTypes || []) {
      if (cnt(v.results?.[rt]) === 0)
        ctx.addIssue({ code: "custom", path: ["results", rt], message: `${spec.id}_result_required:${rt}` });
    }
    // УУД spread only applies to standards that use a grouped
    // metasubject result (FGOS). Detect by presence of typed entries.
    if (spec.requiresUudSpread) {
      const ms = v.results?.metasubject || [];
      const groups = new Set(ms.map((m) => m.group).filter(Boolean));
      if (ms.length && groups.size < 2)
        ctx.addIssue({ code: "custom", path: ["results", "metasubject"], message: `${spec.id}_uud_spread` });
    }
    const kinds = new Set((v.stages || []).map((s) => s.kind));
    for (const slot of spec.requiredStages || []) {
      const accept = STAGE_ALIASES[slot] || [slot];
      if (!accept.some((k) => kinds.has(k)))
        ctx.addIssue({ code: "custom", path: ["stages"], message: `${spec.id}_stage_missing:${slot}` });
    }
  });
}

// Back-compat: the FGOS schema is just the registry refinement for fgos.
export const GenLessonFgos = makeStandardSchema({
  id: "fgos",
  requiredResultTypes: ["personal", "metasubject", "subject"],
  requiredStages: FGOS_REQUIRED_STAGES,
  requiresUudSpread: true,
});

// ── Planner plan schema (what Hearthstone saves/exports) ──
const base = { id: nonEmpty, title: z.string(), collapsed: z.boolean().optional(), locked: z.boolean().optional() };
const blockShapes = {
  text: z.object({ ...base, type: z.literal("text"), content: z.string() }),
  custom: z.object({ ...base, type: z.literal("custom"), content: z.string() }),
  list: z.object({ ...base, type: z.literal("list"), items: z.array(z.string()) }),
  activity: z.object({ ...base, type: z.literal("activity"), objective: z.string(), procedure: z.string(), notes: z.string() }),
  reflection: z.object({ ...base, type: z.literal("reflection"), prompts: z.array(z.string()), notes: z.string() }),
  timer: z.object({ ...base, type: z.literal("timer"), duration: z.string(), notes: z.string() }),
  resource: z.object({ ...base, type: z.literal("resource"), links: z.array(z.object({ label: z.string(), url: z.string() })), notes: z.string() }),
  assessment: z.object({ ...base, type: z.literal("assessment"), observations: z.string(), criteria: z.array(z.string()), reflectionPrompt: z.string() }),
  parent: z.object({ ...base, type: z.literal("parent"), message: z.string(), takeHome: z.string() }),
  outdoor: z.object({ ...base, type: z.literal("outdoor"), location: z.string(), activity: z.string(), connection: z.string() }),
  compliance: z.object({ ...base, type: z.literal("compliance"), setting: z.string(), notes: z.string() }),
  divider: z.object({ ...base, type: z.literal("divider") }),
};
export const PlanBlock = z.discriminatedUnion("type", Object.values(blockShapes));

export const LessonPlan = z.object({
  id: nonEmpty,
  meta: z.object({
    title: z.string(),
    ageGroup: z.string(),
    date: z.string(),
    standards: z.enum(["none", "fgos"]).optional(),
    schemaVersion: z.number().optional(),
  }),
  blocks: z.array(PlanBlock).min(1),
});

// ── Helpers ──
export function zodIssues(error) {
  return (error?.issues || []).map((i) => ({
    path: i.path.join("."),
    message: i.message,
  }));
}

// Build a refinement spec from a curriculum definition (registry).
export function specFromCurriculum(curr) {
  if (!curr || curr.id === "none") return null;
  return {
    id: curr.id,
    requiredResultTypes: curr.result_types || [],
    requiredStages: curr.required_stages || [],
    requiresUudSpread: (curr.result_types || []).includes("metasubject"),
  };
}

// `standard` may be an id-string spec resolved by the caller, or a
// boolean (legacy `fgos:true`). Pass a curriculum-derived spec via
// the `spec` option for non-FGOS standards.
export function validateGenLesson(obj, opts = {}) {
  let schema = GenLesson;
  if (opts.spec) schema = makeStandardSchema(opts.spec);
  else if (opts.fgos) schema = GenLessonFgos;
  const r = schema.safeParse(obj);
  return r.success
    ? { ok: true, value: r.data, issues: [] }
    : { ok: false, value: obj, issues: zodIssues(r.error) };
}

export function validatePlan(plan) {
  const r = LessonPlan.safeParse(plan);
  return r.success
    ? { ok: true, issues: [] }
    : { ok: false, issues: zodIssues(r.error) };
}

// JSON Schema-ish description embedded in prompts so the model
// sees the exact contract it must satisfy (kept in one place).
export const GEN_LESSON_PROMPT_CONTRACT = `{
  "title": string,
  "bigQuestion": string,
  "objectives": string[]            // >= 2, measurable, student-facing
  "keyConcepts": string[]           // 3-8
  "stages": [                       // >= 3; FGOS requires the full arc:
    { "kind": "motivation" | "actualization" | "goal_setting" | "discovery" | "practice" | "independent_work" | "reflection" | "other",
      "title": string, "description": string, "minutes": number? }
  ],
  "wonderMoment": string,
  "differentiation": string[]       // >= 1 concrete adaptation
  "results": {
    "personal": string[],           // личностные
    "metasubject": [ { "group": "cognitive" | "communicative" | "regulative", "statement": string } ],  // метапредметные УУД
    "subject": string[]             // предметные
  },
  "assessment": { "criteria": string[] /* >= 2 */, "reflectionPrompts": string[] /* >= 1 */ }
}`;
