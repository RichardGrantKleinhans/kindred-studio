import fgos from "./fgos.json";
import oph from "./oph.json";
import lgr22 from "./lgr22.json";
import lk20 from "./lk20.json";
import tewhariki from "./tewhariki.json";
import music from "./music.json";

// ============================================================
// KINDRED STUDIO — Standards Registry
// One place that makes a curriculum standard "real" across the
// app: schema refinements, rule sets, repair source, planner
// template, prompt context, and the UI mode switch all read
// from here. Adding a standard = drop a curriculum JSON in this
// folder, add rules in pedagogy/rules-<id>.js, register below.
//
// Each curriculum JSON follows the fgos.json shape:
//   { id, name, framework, competency_framework, bands?,
//     kindling_seed, planner_template, assessment_lens,
//     required_stages?, result_types? }
// `result_types` declares which result arrays this standard
// enforces (FGOS = personal/metasubject/subject; OPH adds
// transversal; Te Whāriki uses strands instead of stages).
// ============================================================

export const CURRICULA = { fgos, oph, lgr22, lk20, tewhariki, music };

// Order shown in the mode switch. "none" is always first.
export const STANDARD_IDS = ["none", "fgos", "oph", "lgr22", "lk20", "tewhariki", "music"];

export const STANDARD_META = {
  none: { id: "none", emoji: "🎓", short: "—", country: null },
  fgos: { id: "fgos", emoji: "📕", short: "ФГОС", country: "RU" },
  oph: { id: "oph", emoji: "📘", short: "OPH", country: "FI" },
  lgr22: { id: "lgr22", emoji: "📗", short: "Lgr22", country: "SE" },
  lk20: { id: "lk20", emoji: "📙", short: "LK20", country: "NO" },
  tewhariki: { id: "tewhariki", emoji: "🪺", short: "Te Whāriki", country: "NZ" },
  music: { id: "music", emoji: "🎵", short: "Music", country: null },
};

export function getCurriculum(standard) {
  return CURRICULA[standard] || null;
}

export function getStandardMeta(standard) {
  return STANDARD_META[standard] || STANDARD_META.none;
}

// Stages a standard requires in its lesson arc. Empty array =
// no stage arc enforced (e.g. Te Whāriki is strand-based, not
// stage-based — it enforces result strands instead).
export function requiredStages(standard) {
  const c = getCurriculum(standard);
  return (c && c.required_stages) || [];
}

// Which result arrays this standard expects to be non-empty.
// Drives both schema refinement and the rule engine.
export function requiredResultTypes(standard) {
  const c = getCurriculum(standard);
  return (c && c.result_types) || [];
}

// Grade/age band lookup (FGOS/OPH/Lgr22/LK20 use numeric grades;
// Te Whāriki uses age ranges expressed as its own bands).
export function bandForGrade(standard, grade) {
  const c = getCurriculum(standard);
  if (!c || !Array.isArray(c.bands)) return null;
  const g = Number(grade);
  return c.bands.find((b) => Array.isArray(b.grades) ? b.grades.includes(g) : false)
      || c.bands.find((b) => b.age_min != null && g >= b.age_min && g <= b.age_max)
      || null;
}
