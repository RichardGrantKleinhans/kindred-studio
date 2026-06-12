import fgos from "../curriculum/fgos.json";
import { FGOS_REQUIRED_STAGES, STAGE_ALIASES } from "../schema/lesson";
import { getCurriculum, bandForGrade, getStandardMeta } from "../curriculum/registry";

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

// ── Dynamic, registry-driven standard rules ──
// For the selected standard we synthesize checks from its
// curriculum JSON: one "result types present" check, an optional
// УУД-spread check (FGOS only), a "required stage arc" check, and
// a "band known" advisory. Rule ids are namespaced by standard so
// locale keys can be specific where useful and generic otherwise.
const RESULT_LABELS = {
  personal: { en: "personal", ru: "личностные" },
  metasubject: { en: "meta-subject", ru: "метапредметные" },
  subject: { en: "subject", ru: "предметные" },
  transversal: { en: "transversal", ru: "универсальные" },
  wellbeing: { en: "wellbeing", ru: "благополучие" },
  values: { en: "values", ru: "ценности" },
  subject_purpose: { en: "purpose", ru: "цель" },
  core_content: { en: "core content", ru: "содержание" },
  criteria: { en: "criteria", ru: "критерии" },
  competence_aims: { en: "competence aims", ru: "цели" },
  interdisciplinary: { en: "interdisciplinary", ru: "междисц." },
  basic_skills: { en: "basic skills", ru: "базовые умения" },
  strands: { en: "strands", ru: "нити" },
  dispositions: { en: "dispositions", ru: "установки" },
};

function standardRules(ctx) {
  const std = ctx.standards;
  if (!std || std === "none") return [];
  const curr = getCurriculum(std);
  if (!curr) return [];
  const out = [];

  const resultTypes = curr.result_types || [];
  if (resultTypes.length) {
    out.push({
      id: `${std}_result_types`, severity: "required", appliesWhen: () => true,
      check: ({ structured }) => {
        const r = structured?.results || {};
        const summary = resultTypes.map((rt) => `${(RESULT_LABELS[rt]?.ru) || rt}: ${count(r[rt])}`).join(" · ");
        const missing = resultTypes.filter((rt) => count(r[rt]) === 0);
        return { pass: missing.length === 0, evidence: summary };
      },
    });
  }

  if (resultTypes.includes("metasubject")) {
    out.push({
      id: `${std}_uud_coverage`, severity: "required", appliesWhen: () => true,
      check: ({ structured }) => {
        const groups = [...new Set((structured?.results?.metasubject || []).map((x) => x.group).filter(Boolean))];
        return { pass: groups.length >= 2, evidence: groups.length ? `УУД groups: ${groups.join(", ")}` : "no УУД domains tagged" };
      },
    });
  }

  const stages = curr.required_stages || [];
  if (stages.length) {
    out.push({
      id: `${std}_stage_arc`, severity: "required", appliesWhen: () => true,
      check: ({ structured }) => {
        const kinds = new Set((structured?.stages || []).map((s) => s.kind));
        const missing = stages.filter((slot) => {
          const accept = STAGE_ALIASES[slot] || [slot];
          return !accept.some((k) => kinds.has(k));
        });
        return { pass: missing.length === 0, evidence: missing.length ? `missing stages: ${missing.join(", ")}` : `arc: ${[...kinds].join(" → ")}` };
      },
    });
  } else {
    // Strand-based standards (Te Whāriki): require strands woven, not stages.
    out.push({
      id: `${std}_strands_woven`, severity: "required", appliesWhen: () => true,
      check: ({ structured }) => {
        const n = count(structured?.results?.strands);
        return { pass: n >= 2, evidence: n ? `${n} strand(s) woven` : "no strands identified" };
      },
    });
  }

  out.push({
    id: `${std}_band_known`, severity: "recommended", appliesWhen: () => true,
    check: (_b, c) => {
      const band = bandForGrade(std, c.grade);
      return { pass: !!band, evidence: band ? (band.label?.en || band.id) : "grade/age band not set — context not applied" };
    },
  });

  return out;
}

export function evaluatePedagogy(bundle, ctx) {
  const allRules = [...RULES, ...standardRules(ctx)];
  const checks = allRules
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
    engine: "kindred-pedagogy/2",
    evaluatedAt: new Date().toISOString(),
    standards: ctx.standards, standardLabel: getStandardMeta(ctx.standards).short, philosophy: ctx.philosophy,
    passRequired, score, checks,
  };
}
