import fgos from "../curriculum/fgos.json";
import { SCHEMA_VERSION, STAGE_ALIASES } from "../schema/lesson";
import { getCurriculum, bandForGrade } from "../curriculum/registry";

// ============================================================
// KINDRED STUDIO — Repair layer
// Two strategies, in order:
//   1. Structured retry — feed the model its own validation
//      failures and demand corrected JSON (one retry, bounded).
//   2. Deterministic fill — if the model still fails (or we're
//      offline / in demo mode), complete the lesson from the
//      FGOS curriculum preset and profile. Every patched field
//      is recorded so the teacher sees exactly what the
//      template supplied vs. what the AI wrote.
// AI is augmentation; the deterministic layer guarantees the
// floor. A lesson can always be completed without the API.
// ============================================================

export function buildRepairPrompt(issues, rawJson) {
  const list = issues.map((i) => `- ${i.path || "(root)"}: ${i.message}`).join("\n");
  return `Your previous JSON failed schema validation:\n${list}\n\nHere is what you produced:\n${JSON.stringify(rawJson).slice(0, 4000)}\n\nReturn the SAME lesson, corrected to satisfy every failed constraint. Respond with ONLY the JSON object — no prose, no markdown fences.`;
}

// Maps a planner-template "stage" tag to a schema stage kind.
const STAGE_KIND_BY_TEMPLATE = {
  motivation: "motivation", actualization: "actualization", goal: "goal_setting",
  goal_setting: "goal_setting", discovery: "discovery", practice: "practice",
  independent: "independent_work", independent_work: "independent_work", reflection: "reflection",
  engagement: "engagement", exploration: "exploration", co_construction: "co_construction",
  application: "application", introduction: "introduction", core_content: "core_content",
  guided_practice: "guided_practice", activation: "activation", deep_dive: "deep_dive",
  consolidation: "consolidation",
  warm_up: "warm_up", technique: "technique", repertoire: "repertoire", creative: "creative",
};

function lang() {
  const l = (typeof document !== "undefined" && document.documentElement.lang) || "en";
  return l;
}
// Pick the best available locale string from a {en, ru, fi, ...} map.
function loc(map, L) {
  if (!map) return "";
  return map[L] || map.en || map.ru || Object.values(map)[0] || "";
}

function defaultStages(curr) {
  const L = lang();
  const c = curr || fgos;
  return (c.planner_template?.blocks || [])
    .filter((b) => b.stage)
    .map((b) => ({
      kind: STAGE_KIND_BY_TEMPLATE[b.stage] || "other",
      title: loc(b.title, L),
      description: loc(b.title, L),
    }));
}

// Default result entries for an arbitrary result type, drawn from
// the curriculum's competency_framework. metasubject stays typed.
function defaultResultsFor(curr, type) {
  const L = lang();
  const cf = curr?.competency_framework?.[type];
  if (type === "metasubject") {
    const domains = cf?.domains || [];
    return ["cognitive", "communicative", "regulative"].map((g) => {
      const d = domains.find((x) => x.group === g);
      return { group: g, statement: d ? loc(d, L) : g };
    });
  }
  if (Array.isArray(cf?.domains) && cf.domains.length)
    return cf.domains.slice(0, 2).map((d) => loc(d, L));
  // strands live under competency_framework.strands.domains
  if (type === "strands" && curr?.competency_framework?.strands?.domains)
    return curr.competency_framework.strands.domains.slice(0, 2).map((d) => loc(d, L));
  // fall back to the type's label note
  if (cf?.note) return [loc(cf.note, L)];
  return [`${type} result appropriate to the topic`];
}

const FALLBACKS = (profile) => ({
  title: () => `Lesson: ${profile?.interests?.[0] || "exploration"}`,
  bigQuestion: () => "What do we already know — and what changes when we look closer?",
  objectives: () => [
    "Explain the core concept in your own words",
    "Apply the concept to one example from your own interests",
  ],
  keyConcepts: () => ["core concept", "key vocabulary", "real-world connection"],
  wonderMoment: () => "There is a place where this idea breaks our intuition — find it.",
  differentiation: () => ["Offer a verbal, written, or built/drawn pathway to the same objective"],
});

// Returns { value, patched: [field paths] } — never throws.
export function deterministicRepair(raw, { profile, standards, grade } = {}) {
  const v = typeof raw === "object" && raw ? structuredClone(raw) : {};
  const patched = [];
  const fb = FALLBACKS(profile);
  const put = (path, val) => { patched.push(path); return val; };

  v.schemaVersion = SCHEMA_VERSION;
  for (const k of ["title", "bigQuestion", "wonderMoment"])
    if (!v[k] || !String(v[k]).trim()) v[k] = put(k, fb[k]());
  for (const k of ["objectives", "keyConcepts", "differentiation"]) {
    if (!Array.isArray(v[k])) v[k] = [];
    v[k] = v[k].filter((x) => x && String(x).trim());
    const min = k === "keyConcepts" ? 3 : k === "objectives" ? 2 : 1;
    if (v[k].length < min) v[k] = put(k, [...v[k], ...fb[k]()].slice(0, Math.max(min, v[k].length)));
  }
  if (v.keyConcepts.length > 8) v.keyConcepts = v.keyConcepts.slice(0, 8);

  // stages — driven by the selected standard's required arc + template
  const curr = getCurriculum(standards);
  const requiredStages = curr?.required_stages || (standards === "fgos" ? ["motivation","goal_setting","discovery","practice","reflection"] : []);
  if (!Array.isArray(v.stages)) v.stages = [];
  v.stages = v.stages.filter((s) => s && s.title && s.description && s.kind);
  const needStages = requiredStages.length > 0;
  if (needStages || v.stages.length < 3) {
    const kinds = new Set(v.stages.map((s) => s.kind));
    const tmpl = defaultStages(curr);
    for (const d of (tmpl.length ? tmpl : defaultStages(fgos))) {
      // satisfy a slot if any aliased kind is already present
      const alias = STAGE_ALIASES[d.kind] || [d.kind];
      if (!alias.some((k) => kinds.has(k))) { v.stages.push(d); kinds.add(d.kind); patched.push(`stages.${d.kind}`); }
    }
  }

  // results — fill exactly the result types the standard requires
  if (!v.results || typeof v.results !== "object") v.results = {};
  const resultTypes = curr?.result_types || (standards === "fgos" ? ["personal","metasubject","subject"] : []);
  // normalize any existing arrays
  for (const k of Object.keys(v.results)) {
    if (k === "metasubject") {
      v.results[k] = Array.isArray(v.results[k])
        ? v.results[k].filter((m) => m && m.statement && ["cognitive","communicative","regulative"].includes(m.group)) : [];
    } else if (Array.isArray(v.results[k])) {
      v.results[k] = v.results[k].filter((x) => x && String(x).trim());
    }
  }
  for (const rt of resultTypes) {
    if (rt === "metasubject") {
      if (!Array.isArray(v.results.metasubject)) v.results.metasubject = [];
      const groups = new Set(v.results.metasubject.map((m) => m.group));
      if (groups.size < 2) {
        for (const m of defaultResultsFor(curr, "metasubject"))
          if (!groups.has(m.group)) { v.results.metasubject.push(m); groups.add(m.group); }
        patched.push("results.metasubject");
      }
    } else {
      if (!Array.isArray(v.results[rt])) v.results[rt] = [];
      if (!v.results[rt].length) {
        // subject for FGOS prefers the band's core_results when available
        if (rt === "subject" && standards === "fgos") {
          const band = bandForGrade("fgos", grade);
          const r0 = band?.subjects?.[0]?.core_results;
          v.results[rt] = put(`results.${rt}`, Array.isArray(r0) && r0.length ? [r0[0]] : defaultResultsFor(curr, rt));
        } else {
          v.results[rt] = put(`results.${rt}`, defaultResultsFor(curr, rt));
        }
      }
    }
  }

  // assessment
  if (!v.assessment || typeof v.assessment !== "object") v.assessment = {};
  if (!Array.isArray(v.assessment.criteria)) v.assessment.criteria = [];
  v.assessment.criteria = v.assessment.criteria.filter(Boolean);
  if (v.assessment.criteria.length < 2)
    v.assessment.criteria = put("assessment.criteria", [
      ...v.assessment.criteria,
      "Explains the core concept accurately in their own words",
      "Applies the concept correctly to a new, self-chosen example",
    ].slice(0, Math.max(2, v.assessment.criteria.length)));
  if (!Array.isArray(v.assessment.reflectionPrompts)) v.assessment.reflectionPrompts = [];
  v.assessment.reflectionPrompts = v.assessment.reflectionPrompts.filter(Boolean);
  if (!v.assessment.reflectionPrompts.length)
    v.assessment.reflectionPrompts = put("assessment.reflectionPrompts", ["What surprised you? What do you want to explore next?"]);

  return { value: v, patched };
}
