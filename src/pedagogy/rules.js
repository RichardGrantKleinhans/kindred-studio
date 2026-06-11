import fgos from "../curriculum/fgos.json";
import { FGOS_REQUIRED_STAGES } from "../schema/lesson";

// ============================================================
// KINDRED STUDIO — Observable Pedagogy Engine
// Deterministic rules that run AFTER generation and produce a
// verifiable evaluation: every check carries its evidence (or
// the absence that failed it). No AI judges AI here — checks
// are mechanical so they can be trusted and reproduced.
//
// severity: "required"    → must pass for a green badge
//           "recommended" → advisory (yellow)
// evidence: short string the teacher can verify at a glance.
//   Checks against structured fields are exact; checks against
//   free prose are labeled heuristic and never "required".
// ============================================================

const has = (a) => Array.isArray(a) && a.filter((x) => x && String(x).trim()).length > 0;
const count = (a) => (Array.isArray(a) ? a.filter((x) => x && String(x).trim()).length : 0);

// ctx: { philosophy, standards: "none"|"fgos", grade?, phase: "lesson"|"assignment"|"assessment" progress }
// bundle: { structured?, lesson?, assignment?, assessment? }

const RULES = [
  // ── Universal structural completeness ──
  {
    id: "objectives_present", severity: "required", appliesWhen: () => true,
    check: ({ structured }) => {
      const n = count(structured?.objectives);
      return { pass: n >= 2, evidence: n ? `${n} objective(s): "${structured.objectives[0]}"` : "no objectives found" };
    },
  },
  {
    id: "assessment_defined", severity: "required", appliesWhen: () => true,
    check: ({ structured }) => {
      const n = count(structured?.assessment?.criteria);
      return { pass: n >= 2, evidence: n ? `${n} criteria, e.g. "${structured.assessment.criteria[0]}"` : "no assessment criteria" };
    },
  },
  {
    id: "differentiation_present", severity: "required", appliesWhen: () => true,
    check: ({ structured }) => {
      const n = count(structured?.differentiation);
      return { pass: n >= 1, evidence: n ? `"${structured.differentiation[0]}"` : "no differentiation strategies" };
    },
  },
  {
    id: "reflection_built_in", severity: "required", appliesWhen: () => true,
    check: ({ structured }) => {
      const n = count(structured?.assessment?.reflectionPrompts);
      const stage = (structured?.stages || []).some((s) => s.kind === "reflection");
      return { pass: n >= 1 || stage, evidence: n ? `"${structured.assessment.reflectionPrompts[0]}"` : stage ? "reflection stage present" : "no reflection prompts or stage" };
    },
  },

  // ── FGOS / ФГОС ──
  {
    id: "fgos_three_result_types", severity: "required",
    appliesWhen: (ctx) => ctx.standards === "fgos",
    check: ({ structured }) => {
      const r = structured?.results || {};
      const p = count(r.personal), m = count(r.metasubject), s = count(r.subject);
      return {
        pass: p > 0 && m > 0 && s > 0,
        evidence: `личностные: ${p} · метапредметные: ${m} · предметные: ${s}`,
      };
    },
  },
  {
    id: "fgos_uud_coverage", severity: "required",
    appliesWhen: (ctx) => ctx.standards === "fgos",
    check: ({ structured }) => {
      const groups = [...new Set((structured?.results?.metasubject || []).map((x) => x.group))];
      return { pass: groups.length >= 2, evidence: groups.length ? `УУД groups: ${groups.join(", ")}` : "no УУД domains tagged" };
    },
  },
  {
    id: "fgos_system_activity_arc", severity: "required",
    appliesWhen: (ctx) => ctx.standards === "fgos",
    check: ({ structured }) => {
      const kinds = new Set((structured?.stages || []).map((s) => s.kind));
      const missing = FGOS_REQUIRED_STAGES.filter((k) =>
        k === "practice" ? !(kinds.has("practice") || kinds.has("independent_work")) : !kinds.has(k));
      return { pass: missing.length === 0, evidence: missing.length ? `missing stages: ${missing.join(", ")}` : `full arc: ${[...kinds].join(" → ")}` };
    },
  },
  {
    id: "fgos_band_known", severity: "recommended",
    appliesWhen: (ctx) => ctx.standards === "fgos",
    check: (_b, ctx) => {
      const band = fgos.bands.find((b) => b.grades.includes(Number(ctx.grade)));
      return { pass: !!band, evidence: band ? `${band.label.ru} (grades ${band.grades[0]}–${band.grades.at(-1)})` : "grade not set — hours/results context not applied" };
    },
  },

  // ── Philosophy alignment (deterministic on structured fields; prose checks are heuristic+advisory) ──
  {
    id: "competency_measurable_criteria", severity: "recommended",
    appliesWhen: (ctx) => ["competency", "fgos"].includes(ctx.philosophy),
    check: ({ structured }) => {
      const crit = structured?.assessment?.criteria || [];
      const vague = crit.filter((c) => /understand|appreciate|know about|понима|знаком/i.test(c));
      return { pass: crit.length >= 2 && vague.length === 0, evidence: vague.length ? `vague criteria (heuristic): "${vague[0]}"` : "criteria read as demonstrable" };
    },
  },
  {
    id: "inquiry_driving_question", severity: "recommended",
    appliesWhen: (ctx) => ["ib", "reggio", "project", "socratic"].includes(ctx.philosophy),
    check: ({ structured }) => {
      const q = structured?.bigQuestion || "";
      return { pass: q.includes("?"), evidence: q ? `"${q}"` : "no driving question" };
    },
  },
  {
    id: "student_choice_present", severity: "recommended",
    appliesWhen: (ctx) => ["montessori", "unschooling", "democratic", "project"].includes(ctx.philosophy),
    check: ({ structured, assignment }) => {
      const txt = [(structured?.differentiation || []).join(" "), assignment || ""].join(" ");
      const hit = /choice|choose|select|pick|option|выбор|выбер/i.test(txt);
      return { pass: hit, evidence: hit ? "choice language found (heuristic)" : "no student-choice language detected (heuristic)" };
    },
  },

  // ── Later-phase prose checks (advisory; only run once that text exists) ──
  {
    id: "assignment_connects_to_lesson", severity: "recommended",
    appliesWhen: (_ctx, bundle) => !!bundle.assignment,
    check: ({ structured, assignment }) => {
      const concepts = structured?.keyConcepts || [];
      const hit = concepts.find((c) => assignment.toLowerCase().includes(String(c).toLowerCase().slice(0, 12)));
      return { pass: !!hit, evidence: hit ? `references concept "${hit}" (heuristic)` : "no key concept referenced (heuristic)" };
    },
  },
];

export function evaluatePedagogy(bundle, ctx) {
  const checks = RULES
    .filter((r) => r.appliesWhen(ctx, bundle))
    .map((r) => {
      let res;
      try { res = r.check(bundle, ctx); }
      catch { res = { pass: false, evidence: "check error" }; }
      return { id: r.id, severity: r.severity, ...res };
    });
  const required = checks.filter((c) => c.severity === "required");
  const passRequired = required.every((c) => c.pass);
  const score = checks.length
    ? Math.round((checks.filter((c) => c.pass).length / checks.length) * 100)
    : 0;
  return {
    engine: "kindred-pedagogy/1",
    evaluatedAt: new Date().toISOString(),
    standards: ctx.standards, philosophy: ctx.philosophy,
    passRequired, score, checks,
  };
}
