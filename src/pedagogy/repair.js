import fgos from "../curriculum/fgos.json";
import { SCHEMA_VERSION } from "../schema/lesson";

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

const STAGE_KIND_BY_TEMPLATE = {
  motivation: "motivation", actualization: "actualization", goal: "goal_setting",
  discovery: "discovery", practice: "practice", independent: "independent_work", reflection: "reflection",
};

function lang() { return (typeof document !== "undefined" && document.documentElement.lang === "ru") ? "ru" : "en"; }

function defaultStages() {
  const L = lang();
  return fgos.planner_template.blocks
    .filter((b) => b.stage)
    .map((b) => ({
      kind: STAGE_KIND_BY_TEMPLATE[b.stage] || "other",
      title: b.title[L],
      description: b.title[L],
    }));
}

function defaultMetasubject() {
  const L = lang();
  const domains = fgos.competency_framework.metasubject.domains;
  // one statement per УУД group → guaranteed spread
  return ["cognitive", "communicative", "regulative"].map((g) => {
    const d = domains.find((x) => x.group === g);
    return { group: g, statement: d ? d[L] : g };
  });
}

function defaultPersonal() {
  const L = lang();
  return fgos.competency_framework.personal.domains.slice(0, 2).map((d) => d[L]);
}

function subjectDefaults(grade) {
  const L = lang();
  const band = fgos.bands.find((b) => b.grades.includes(Number(grade)));
  const subj = band?.subjects?.[0];
  const r = subj?.core_results;
  return Array.isArray(r) && r.length ? [r[0]] : ["Subject mastery appropriate to the topic"];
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

  // stages
  if (!Array.isArray(v.stages)) v.stages = [];
  v.stages = v.stages.filter((s) => s && s.title && s.description && s.kind);
  if (standards === "fgos" || v.stages.length < 3) {
    const kinds = new Set(v.stages.map((s) => s.kind));
    for (const d of defaultStages()) {
      const slot = d.kind === "practice" || d.kind === "independent_work"
        ? kinds.has("practice") || kinds.has("independent_work") : kinds.has(d.kind);
      if (!slot) { v.stages.push(d); kinds.add(d.kind); patched.push(`stages.${d.kind}`); }
    }
  }

  // results
  if (!v.results || typeof v.results !== "object") v.results = {};
  for (const k of ["personal", "subject"]) {
    if (!Array.isArray(v.results[k])) v.results[k] = [];
    v.results[k] = v.results[k].filter((x) => x && String(x).trim());
  }
  if (!Array.isArray(v.results.metasubject)) v.results.metasubject = [];
  v.results.metasubject = v.results.metasubject.filter((m) => m && m.statement && ["cognitive", "communicative", "regulative"].includes(m.group));
  if (standards === "fgos") {
    if (!v.results.personal.length) v.results.personal = put("results.personal", defaultPersonal());
    if (!v.results.subject.length) v.results.subject = put("results.subject", subjectDefaults(grade));
    const groups = new Set(v.results.metasubject.map((m) => m.group));
    if (groups.size < 2) {
      for (const m of defaultMetasubject())
        if (!groups.has(m.group)) { v.results.metasubject.push(m); groups.add(m.group); }
      patched.push("results.metasubject");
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
