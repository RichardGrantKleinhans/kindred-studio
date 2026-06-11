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

export const LessonStage = z.object({
  kind: z.enum([
    "motivation", "actualization", "goal_setting", "discovery",
    "practice", "independent_work", "reflection", "other",
  ]),
  title: nonEmpty,
  description: nonEmpty,
  minutes: z.number().int().positive().max(120).optional(),
});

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
  results: z.object({
    personal: z.array(nonEmpty),
    metasubject: z.array(MetaSubjectResult),
    subject: z.array(nonEmpty),
  }),
  assessment: z.object({
    criteria: z.array(nonEmpty).min(2),
    reflectionPrompts: z.array(nonEmpty).min(1),
  }),
});

// FGOS tightening: all three result types must be non-empty and
// meta-subject results must span ≥2 of the three УУД groups.
export const GenLessonFgos = GenLesson.superRefine((v, ctx) => {
  if (!v.results.personal.length)
    ctx.addIssue({ code: "custom", path: ["results", "personal"], message: "fgos_personal_required" });
  if (!v.results.subject.length)
    ctx.addIssue({ code: "custom", path: ["results", "subject"], message: "fgos_subject_required" });
  if (!v.results.metasubject.length)
    ctx.addIssue({ code: "custom", path: ["results", "metasubject"], message: "fgos_metasubject_required" });
  const groups = new Set(v.results.metasubject.map((m) => m.group));
  if (v.results.metasubject.length && groups.size < 2)
    ctx.addIssue({ code: "custom", path: ["results", "metasubject"], message: "fgos_uud_spread" });
  const kinds = new Set(v.stages.map((s) => s.kind));
  for (const k of FGOS_REQUIRED_STAGES) {
    // practice|independent_work are interchangeable for the practice slot
    if (k === "practice" && (kinds.has("practice") || kinds.has("independent_work"))) continue;
    if (!kinds.has(k))
      ctx.addIssue({ code: "custom", path: ["stages"], message: `fgos_stage_missing:${k}` });
  }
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

export function validateGenLesson(obj, { fgos = false } = {}) {
  const schema = fgos ? GenLessonFgos : GenLesson;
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
