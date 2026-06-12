import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import i18n from "./i18n";
import fgos from "./curriculum/fgos.json";
import { kvGet, kvDelete, makeDebouncedSaver, STORAGE_KEYS } from "./lib/persist";
import { validateGenLesson, specFromCurriculum, GEN_LESSON_PROMPT_CONTRACT } from "./schema/lesson";
import { evaluatePedagogy } from "./pedagogy/rules";
import { buildRepairPrompt, deterministicRepair } from "./pedagogy/repair";
import { getCurriculum, getStandardMeta, bandForGrade, STANDARD_IDS, STANDARD_META } from "./curriculum/registry";
import { offlineDemoFor, goalTrioPromptFragment, oralTraditionPromptFragment, isOralTradition } from "./pedagogy/alice";
import PedagogyPanel from "./pedagogy/PedagogyPanel";

// ============================================================
// KINDLING — Educational Equality for All
// "The limit of the curriculum is the frontier of knowledge itself."
// 
// Built by: Claude + Richard Grant Kleinhans (@polymathsofa)
// A former dual-licensed elementary/special education teacher
// who believes every student deserves fire, not worksheets.
//
// Architecture: Student Profile → Lesson → Assignment → Assessment
// All generated dynamically. No busywork. No ceiling.
// ============================================================

const WARM = {
  bg: "#faf6f0", bg2: "#f3ede4", surface: "#fff9f2",
  border: "#e8ddd0", borderHover: "#d4c4b0",
  text: "#2c2418", textMid: "#5a4d3e", textDim: "#8a7d6e", textFaint: "#b8ad9e",
  ember: "#c85a28", emberGlow: "rgba(200,90,40,0.12)", emberLight: "#e8956a",
  forest: "#3a6e4e", forestGlow: "rgba(58,110,78,0.1)",
  sky: "#4a7a9a", skyGlow: "rgba(74,122,154,0.1)",
  gold: "#b8942a", goldGlow: "rgba(184,148,42,0.1)",
  warmShadow: "0 2px 20px rgba(44,36,24,0.06)",
  cardShadow: "0 1px 8px rgba(44,36,24,0.08)",
};

const SUBJECTS = [
  { id: "dinosaurs", emoji: "🦕", label: "Dinosaurs" },
  { id: "space", emoji: "🚀", label: "Space & Stars" },
  { id: "ocean", emoji: "🌊", label: "Ocean Life" },
  { id: "music", emoji: "🎵", label: "Music & Composition" },
  { id: "rhythm", emoji: "🥁", label: "Rhythm & Percussion" },
  { id: "robots", emoji: "🤖", label: "Robots & AI" },
  { id: "animals", emoji: "🦊", label: "Animals" },
  { id: "cooking", emoji: "🍳", label: "Cooking" },
  { id: "art", emoji: "🎨", label: "Art & Drawing" },
  { id: "bugs", emoji: "🐛", label: "Insects & Bugs" },
  { id: "weather", emoji: "⛈️", label: "Weather" },
  { id: "volcano", emoji: "🌋", label: "Volcanoes" },
  { id: "plants", emoji: "🌱", label: "Plants & Gardens" },
  { id: "history", emoji: "🏛️", label: "History" },
  { id: "math", emoji: "🔢", label: "Math Puzzles" },
  { id: "stories", emoji: "📖", label: "Storytelling" },
  { id: "sports", emoji: "⚽", label: "Sports Science" },
  { id: "coding", emoji: "💻", label: "Coding & Logic" },
  { id: "geology", emoji: "🪨", label: "Rocks & Geology" },
  { id: "theatre", emoji: "🎭", label: "Theatre & Drama" },
  { id: "language", emoji: "🗣️", label: "Languages & Linguistics" },
  { id: "mythology", emoji: "⚔️", label: "Mythology & Folklore" },
  { id: "ecology", emoji: "🌍", label: "Ecology & Environment" },
  { id: "photography", emoji: "📷", label: "Photography & Film" },
];

const LEVELS = [
  { id: "pre-k", label: "Pre-K (Ages 3-5)", desc: "Exploration & play-based" },
  { id: "early", label: "Early Elementary (K-2)", desc: "Foundational skills" },
  { id: "upper", label: "Upper Elementary (3-5)", desc: "Building complexity" },
  { id: "middle", label: "Middle School (6-8)", desc: "Abstract thinking" },
  { id: "high", label: "High School (9-12)", desc: "Advanced & analytical" },
  { id: "adult", label: "Adult Learner", desc: "Self-directed depth" },
];

const NEEDS = [
  { id: "visual", emoji: "👁️", label: "Visual learner" },
  { id: "auditory", emoji: "👂", label: "Auditory learner" },
  { id: "kinesthetic", emoji: "✋", label: "Hands-on learner" },
  { id: "adhd", emoji: "⚡", label: "ADHD — short segments" },
  { id: "dyslexia", emoji: "📝", label: "Dyslexia support" },
  { id: "esl", emoji: "🌍", label: "ESL / Multilingual" },
  { id: "gifted", emoji: "✨", label: "Gifted / accelerated" },
  { id: "anxiety", emoji: "🫂", label: "Test anxiety" },
  { id: "autism", emoji: "🧩", label: "Autism spectrum" },
  { id: "trauma", emoji: "🛡️", label: "Trauma-informed care" },
  { id: "bullied", emoji: "💛", label: "Bullying-informed support" },
  { id: "none", emoji: "📚", label: "No specific needs" },
];

const LANGUAGES = [
  "English", "Spanish", "Japanese", "French", "German", "Mandarin",
  "Arabic", "Portuguese", "Korean", "Swedish", "Russian", "Hindi",
  "Vietnamese", "Tagalog", "Italian", "Dutch", "Övdalsk",
  "Finnish", "Icelandic", "Norwegian", "Danish",
  "Cherokee (ᏣᎳᎩ)", "Farsi", "Irish", "Scottish Gaelic",
  "Haitian Creole", "Hawaiian", "Māori", "Turkish", "Polish",
  "Greek", "Czech", "Romanian", "Ukrainian", "Hebrew",
  "Indonesian", "Thai", "Swahili", "Welsh"
];

// ── Pedagogical Philosophy System ──
const PHILOSOPHIES = [
  { id: "kindred", label: "Kindred", icon: "🔥", desc: "Frontier-focused, interest-driven, no busywork" },
  { id: "finnish", label: "Finnish (OPH)", icon: "🇫🇮", desc: "Transversal competence, wellbeing, equity" },
  { id: "montessori", label: "Montessori", icon: "🧸", desc: "Self-directed, sensorial, mastery-based" },
  { id: "reggio", label: "Reggio Emilia", icon: "🎨", desc: "Child-led projects, environment as teacher" },
  { id: "waldorf", label: "Waldorf / Steiner", icon: "🌈", desc: "Arts-integrated, developmental stages" },
  { id: "forest", label: "Forest School", icon: "🌲", desc: "Outdoor-based, nature connection, resilience" },
  { id: "swedish", label: "Swedish (Lgr22)", icon: "🇸🇪", desc: "Democracy, creativity, student agency" },
  { id: "norwegian", label: "Norwegian (LK20)", icon: "🇳🇴", desc: "Democracy, sustainability, deep learning" },
  { id: "nz", label: "Te Whāriki (NZ)", icon: "🇳🇿", desc: "Empowerment, holistic, belonging, bicultural" },
  { id: "ib", label: "IB Framework", icon: "🌐", desc: "Inquiry-based, international mindedness" },
  { id: "competency", label: "Competency-Based", icon: "📊", desc: "Skill mastery, flexible pacing, evidence" },
  { id: "classical", label: "Classical", icon: "📜", desc: "Trivium: grammar, logic, rhetoric" },
  { id: "fgos", label: "Russian FSES (ФГОС)", icon: "📕", desc: "System-activity approach, УУД, three result types" },
];

// FGOS standards helpers — grade → band, structured prompt seeds
const FGOS_GRADES = [1,2,3,4,5,6,7,8,9,10,11];
function fgosBandForGrade(grade) {
  return fgos.bands.find(b => b.grades.includes(Number(grade)));
}
function buildFgosContext(grade) {
  const band = fgosBandForGrade(grade);
  if (!band) return "";
  const subjects = band.subjects
    .filter(s => s.hours[String(grade)] != null)
    .map(s => `${s.ru} (${s.en}): ${s.hours[String(grade)]} h/week — ${s.core_results.join("; ")}`)
    .join("\n  ");
  return `${fgos.kindling_seed.prompt_preamble}

GRADE CONTEXT: Grade ${grade} (${band.label.ru})
${fgos.kindling_seed.band_guidance[band.id]}

SUBJECTS AND TYPICAL WEEKLY HOURS THIS GRADE (use to weight depth, never to pad):
  ${subjects}

META-SUBJECT (УУД) MENU — name the ones this lesson exercises:
  ${fgos.competency_framework.metasubject.domains.map(d => `${d.ru} — ${d.en}`).join("\n  ")}

PERSONAL RESULT DOMAINS — name the one this lesson touches:
  ${fgos.competency_framework.personal.domains.map(d => `${d.ru} — ${d.en}`).join("\n  ")}`;
}

// Generic standard context for ANY registered standard (OPH, Lgr22,
// LK20, Te Whāriki, …). FGOS keeps its richer hours-aware builder
// above; everything else is synthesized from the curriculum JSON.
// Map the profile's target-language display name to an oral-tradition
// language code (for the revitalization prompt). Names come from the
// kindling LANGUAGES list, which uses English labels + native scripts.
const ORAL_NAME_TO_CODE = {
  "māori": "mi", "maori": "mi", "te reo māori": "mi",
  "hawaiian": "haw", "cherokee": "chr", "cherokee (ᏣᎳᎩ)": "chr",
  "irish": "ga", "scottish gaelic": "gd", "övdalsk": "ovd",
  "udmurt": "udm", "tuvan": "tyv", "mari": "mhr", "nanai": "gld",
  "chukchi": "ckt", "crimean tatar": "crh",
  "northern sámi": "se", "southern sámi": "sma", "sámi": "se",
};
function oralCodeForLanguageName(name) {
  if (!name) return "";
  return ORAL_NAME_TO_CODE[String(name).trim().toLowerCase()] || "";
}

function buildStandardContext(standard, grade) {
  if (!standard || standard === "none") return "";
  if (standard === "fgos") return grade ? buildFgosContext(grade) : "";
  const curr = getCurriculum(standard);
  if (!curr) return "";
  const L = (typeof document !== "undefined" && document.documentElement.lang) || "en";
  const loc = (m) => (m ? (m[L] || m.en || Object.values(m)[0]) : "");
  const band = bandForGrade(standard, grade);
  const parts = [curr.kindling_seed?.prompt_preamble || ""];

  if (band) {
    parts.push(`\nBAND CONTEXT: ${loc(band.label)}`);
    const g = curr.kindling_seed?.band_guidance?.[band.id];
    if (g) parts.push(g);
  }

  // Enumerate the competency domains the standard expects named.
  const cf = curr.competency_framework || {};
  for (const rt of curr.result_types || []) {
    const block = cf[rt];
    if (!block) continue;
    const label = loc(block.label) || rt;
    if (Array.isArray(block.domains) && block.domains.length) {
      parts.push(`\n${label.toUpperCase()} — name the ones this lesson develops:\n  ` +
        block.domains.map((d) => `${d.id ? d.id + " " : ""}${loc(d)}`).join("\n  "));
    } else if (block.note) {
      parts.push(`\n${label}: ${loc(block.note)}`);
    }
  }

  // Required arc (if any) so the model emits the right stage kinds.
  if ((curr.required_stages || []).length)
    parts.push(`\nREQUIRED LESSON ARC (emit stages with these kinds): ${curr.required_stages.join(" → ")}`);
  else
    parts.push(`\nThis is a strand-based framework — there is no staged lesson arc. Weave the strands rather than sequencing phases.`);

  if (curr.source_note) parts.push(`\nNOTE: ${curr.source_note}`);
  return parts.filter(Boolean).join("\n");
}

const PHILOSOPHY_PROMPTS = {
  kindred: `PEDAGOGICAL PHILOSOPHY: Kindred (Default)
- The ceiling is the frontier of knowledge itself. Never artificially limit depth.
- Every task must connect to genuine understanding. No busywork.
- Push toward what's unknown, not just what's testable.
- The student's curiosity drives the curriculum.`,
  finnish: `PEDAGOGICAL PHILOSOPHY: Finnish National Curriculum (OPH)
- Emphasize transversal competences: thinking, communication, multiliteracy, ICT, work life, participation, sustainability.
- Wellbeing is a core educational outcome, not a side effect.
- No numerical grades before age 11 — use descriptive feedback.
- Trust the student's capacity for self-direction.
- Equity means every student gets what they need, not what's average.`,
  montessori: `PEDAGOGICAL PHILOSOPHY: Montessori (AMI)
- Follow the child. Observe interests and readiness before presenting.
- Use concrete, sensorial materials before abstract concepts.
- Mixed-age perspectives: reference what younger and older learners explore.
- Self-correction is built into the work — the material teaches, not the teacher.
- Independence is the goal: "Help me do it myself."
- No external rewards or grades. Intrinsic motivation only.`,
  reggio: `PEDAGOGICAL PHILOSOPHY: Reggio Emilia
- The child has a hundred languages — honor all forms of expression.
- Learning emerges from the child's interests through project-based inquiry.
- The environment is the third teacher — reference physical spaces and materials.
- Documentation of thinking is part of learning, not just assessment.
- Collaboration between children is the primary learning mechanism.
- Provocation over instruction — pose questions that spark investigation.`,
  waldorf: `PEDAGOGICAL PHILOSOPHY: Waldorf / Steiner
- Integrate arts into every subject — drawing, movement, music, storytelling.
- Respect developmental stages: imagination (early), feeling (middle), thinking (high).
- Main lesson blocks: deep immersion in one subject over weeks.
- Oral storytelling before written work. Living pictures before abstractions.
- Connect all learning to nature, seasons, and human experience.
- No standardized testing. Portfolio and narrative assessment only.`,
  forest: `PEDAGOGICAL PHILOSOPHY: Forest School / Friluftsliv
- All learning happens outdoors or connects to outdoor experience.
- Risk-taking is healthy — support appropriate challenge.
- Nature is the classroom, the textbook, and the assessment.
- Seasonal awareness frames all content.
- Build resilience, confidence, and independence through direct experience.
- Process over product — the journey of exploration matters more than the answer.`,
  swedish: `PEDAGOGICAL PHILOSOPHY: Swedish National Curriculum (Lgr22 / Skolverket)
- Democratic values are foundational — every student's voice matters.
- Creativity and curiosity drive learning alongside academic rigor.
- Student agency: the learner participates in planning their education.
- Equity and inclusion: education adapts to the student, not the reverse.
- Critical thinking and source evaluation are core skills at every level.`,
  norwegian: `PEDAGOGICAL PHILOSOPHY: Norwegian National Curriculum (LK20)
- Core values: human dignity, identity, cultural diversity, critical thinking, democracy.
- Deep learning over surface coverage — fewer topics, more depth.
- Sustainability and ethical awareness integrated across all subjects.
- The student's voice and participation in their own learning is a right.
- Interdisciplinary topics: health, democracy, sustainability woven through all subjects.`,
  nz: `PEDAGOGICAL PHILOSOPHY: Te Whāriki (New Zealand)
- Four principles: Empowerment (Whakamana), Holistic Development (Kotahitanga), Family and Community (Whānau Tangata), Relationships (Ngā Hononga).
- Five strands: Wellbeing, Belonging, Contribution, Communication, Exploration.
- Bicultural foundation: honor both indigenous and settler knowledge systems.
- Learning is woven (whāriki) — all strands interconnect.
- The child's identity, language, and culture are central to learning.`,
  ib: `PEDAGOGICAL PHILOSOPHY: International Baccalaureate
- Inquiry-based learning structured around essential questions.
- International mindedness: connect local learning to global perspectives.
- Learner profile: knowledgeable, thinker, communicator, principled, open-minded, caring, risk-taker, balanced, reflective.
- Transdisciplinary themes connect subjects to real-world significance.
- Assessment includes both formative and summative, with student reflection.`,
  competency: `PEDAGOGICAL PHILOSOPHY: Competency-Based Education
- Define clear competencies students must demonstrate mastery of.
- Flexible pacing — students advance when they demonstrate proficiency.
- Multiple pathways to demonstrate mastery (not just tests).
- Evidence-based assessment: portfolios, projects, performances.
- Formative feedback is continuous. Summative assessment is criterion-referenced.`,
  classical: `PEDAGOGICAL PHILOSOPHY: Classical Education (Trivium)
- Grammar stage (young): absorb facts, build knowledge base through memorization and song.
- Logic stage (middle): analyze relationships, ask why, build arguments.
- Rhetoric stage (high): synthesize, express, persuade, create original work.
- Great texts and primary sources over textbooks.
- Socratic dialogue as primary teaching method.`,
  fgos: `PEDAGOGICAL PHILOSOPHY: Russian FSES (ФГОС) — system-activity approach
- Knowledge is constructed through the student's own activity (системно-деятельностный подход). The teacher organizes; the student discovers.
- Every lesson advances three result types: personal (личностные), meta-subject УУД (метапредметные), and subject (предметные). Name which.
- The student formulates the lesson goal themselves during целеполагание.
- Mandatory student-voiced reflection (рефлексия): what I learned, how, where I'll use it.
- Lesson arc: мотивация → актуализация → целеполагание → открытие нового знания → закрепление → самостоятельная работа → рефлексия.`,
};

// Demo content generator — works offline, shows the concept
function generateDemoContent(type, profile) {
  const name = profile.name || "Student";
  const interests = profile.interests.map((id) => SUBJECTS.find((s) => s.id === id)?.label || id);
  const level = LEVELS.find((l) => l.id === profile.level)?.label || profile.level;
  const interestStr = interests.join(" and ");
  
  const traumaNote = profile.needs.includes("trauma") 
    ? `\n\n🛡️ Safety Note: This lesson uses predictable structure, offers choices at every step, and avoids content that could trigger stress responses. The student always has permission to pause.` : "";
  const bullyNote = profile.needs.includes("bullied")
    ? `\n\n💛 Belonging Note: All activities are collaborative, not competitive. Emphasis on "what makes each person's perspective valuable" throughout.` : "";

  if (type === "lesson") {
    return `🔥 LESSON: "${interestStr} — Secrets at the Frontier"

📋 Level: ${level} | Language: ${profile.language}
🎯 Personalized for: ${name}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📌 THE BIG QUESTION
What don't we know yet about ${interestStr.toLowerCase()} — and how could YOU be the one to find out?

📚 KEY CONCEPTS
• The difference between what we know, what we think we know, and what's still a mystery
• How scientists and researchers ask questions about ${interestStr.toLowerCase()}
• Why the most important discoveries often come from unexpected connections
• How YOUR unique perspective matters in understanding the world

🎣 THE HOOK
${name}, imagine you're the world's leading expert on ${interestStr.toLowerCase()}. Someone just called you because they found something nobody has ever seen before. What questions would you ask first? That instinct — that curiosity — is exactly what real researchers feel every day. Today, we're going to follow that feeling.

🧠 CORE CONTENT
[This section would be dynamically generated by AI based on the absolute frontier of knowledge in ${interestStr.toLowerCase()}, adapted to ${level} comprehension level, in ${profile.language}.]

The AI engine would pull from current research, adapt terminology and complexity, weave in the student's specific interests, and accommodate their learning needs — all invisibly.

⚡ WONDER MOMENT
Here's something most people don't know: the biggest unsolved question in ${interestStr.toLowerCase()} right now is something a student your age could help answer. Real science doesn't care about your age. It cares about your questions.${traumaNote}${bullyNote}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔥 Generated by Kindling — Educational Equality for All
📝 Note: This is DEMO MODE. With API connected, every lesson is unique and generated at the frontier of current knowledge.`;
  }
  
  if (type === "assignment") {
    return `✏️ ASSIGNMENT: "Your ${interestStr} Investigation"

For: ${name} | ${level}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━

🎯 MISSION
You've just learned about the frontier of ${interestStr.toLowerCase()}. Now it's your turn to investigate.

📋 STEPS

Step 1: Choose Your Path (5 min)
Pick ONE question from today's lesson that made you go "wait, really?" — or write your own question that came up while learning.
${profile.needs.includes("adhd") ? "⏱️ Set a 5-minute timer. When it rings, pick whichever question you're thinking about — it's the right one." : ""}

Step 2: Explore (15 min)  
Investigate your question using any method that works for you:
${profile.needs.includes("visual") ? "• Draw it — sketch, diagram, mind map, comic strip" : "• Write it — notes, story, letter to a scientist"}
${profile.needs.includes("kinesthetic") ? "• Build it — model, demonstration, experiment" : "• Record it — voice memo, video, presentation"}
${profile.needs.includes("auditory") ? "• Talk it through — explain to someone, record yourself thinking aloud" : "• Research it — find one source that adds to what we learned"}

Step 3: The Connection (10 min)
Find ONE way your question connects to something completely different — another subject, something in your life, a problem in the world. The stranger the connection, the better.

Step 4: Share (5 min)
Prepare to share your investigation in whatever format feels right. There's no wrong way to show what you discovered.${traumaNote}${bullyNote}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔥 Kindling Demo Mode — With API, assignments adapt to each student's unique profile in real time.`;
  }
  
  if (type === "assessment") {
    return `🌱 GROWTH REFLECTION: "What Grew Today?"

For: ${name} | ${level}
${profile.needs.includes("anxiety") ? "💚 This is NOT a test. There are no wrong answers. This is a conversation about your learning." : ""}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━

🪞 SELF-REFLECTION

1. "The most interesting thing I learned today was..."
   (Say it in one sentence — then explain why it grabbed you)

2. "Something I thought I knew but turned out to be different..."
   (Changing your mind = growth, not failure)

3. "A question I still have is..."
   (The best learners finish with MORE questions, not fewer)

4. "I would rate my curiosity today as: 🔥🔥🔥🔥🔥" (1-5 flames)
   "Because..."

🎯 UNDERSTANDING CHECK

• Can you explain the Big Question from today's lesson to someone who wasn't here? Try it in 2-3 sentences.
• What was the "Wonder Moment" and why does it matter?
• How did your investigation connect to something outside this subject?

🌱 GROWTH MAP
Instead of a grade, your teacher will note:
• Depth of thinking: Did you go beyond the surface?
• Connections: Did you link ideas together?  
• Curiosity: Did you ask your own questions?
• Courage: Did you try something unfamiliar?

🔮 NEXT STEPS
Based on what ${name} explored today, tomorrow's lesson could branch into:
• [Direction A — deeper into the same topic]
• [Direction B — following the student's own question]
• [Direction C — the unexpected connection they found]

The student chooses. The curriculum follows the learner.${traumaNote}${bullyNote}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔥 Kindling Demo Mode — With API, assessments are fully personalized and track growth across sessions.`;
  }
  
  return "Unknown content type.";
}

async function callClaude(systemPrompt, userMessage) {
  // Prefer the deployed proxy (/api/generate — key stays server-side,
  // bodies never logged). Falls back to the direct endpoint for
  // environments where the artifact-style direct call is available.
  const endpoints = ["/api/generate", "https://api.anthropic.com/v1/messages"];
  for (const url of endpoints) {
    const text = await tryEndpoint(url, systemPrompt, userMessage);
    if (text !== undefined) return text; // null = hard fail → demo; undefined = try next endpoint
  }
  return null;
}

async function tryEndpoint(url, systemPrompt, userMessage) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        messages: [
          { role: "user", content: systemPrompt + "\n\n---\n\n" + userMessage }
        ],
      }),
    });

    if (url.startsWith("/api/") && (response.status === 404 || response.status === 503)) {
      return undefined; // proxy absent/unconfigured — try direct endpoint
    }
    const rawText = await response.text();

    let data;
    try {
      data = JSON.parse(rawText);
    } catch (parseErr) {
      console.error("Response not JSON:", rawText.slice(0, 500));
      return url.startsWith("/api/") ? undefined : null;
    }

    if (data.error) {
      console.error("API error:", data.error);
      return url.startsWith("/api/") ? undefined : null;
    }

    if (!data.content || !Array.isArray(data.content)) {
      console.error("Unexpected shape:", JSON.stringify(data).slice(0, 500));
      return null;
    }

    const text = data.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    return text || null;
  } catch (e) {
    console.error("Fetch failed:", e);
    return url.startsWith("/api/") ? undefined : null; // fall through / demo
  }
}

// ── Structured generation pipeline ──
// generate → parse → validate (Zod) → structured retry (1x, fed its
// own failures) → deterministic repair (template fill, never fails).
// Every step lands in reasoningTrace so the teacher can audit it.
function parseJsonLoose(text) {
  if (!text) return null;
  let s = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

// Per-standard one-line hint appended to the lesson user message,
// telling the model exactly which result arrays + stages to emit.
function standardUserHint(standard) {
  const c = getCurriculum(standard);
  if (!c) return "";
  const rts = (c.result_types || []).map((r) => `"results.${r}"`).join(", ");
  const arc = (c.required_stages || []).length
    ? `cover the arc (${c.required_stages.join(" → ")}) in "stages"`
    : `this is strand-based — weave strands, no staged arc required`;
  const meta = getStandardMeta(standard).short;
  return `\n- ${meta}: ${arc}; fill these result arrays: ${rts}.${(c.result_types || []).includes("metasubject") ? ` Tag each metasubject entry with its УУД group.` : ""}`;
}

async function generateStructuredLesson(sys, userMsg, ctx) {
  const trace = [];
  const tr = (step, detail) => trace.push({ step, detail, ts: new Date().toISOString() });
  const curr = getCurriculum(ctx.standards);
  const spec = specFromCurriculum(curr); // null for "none"
  const vopts = spec ? { spec } : {};

  tr("prompt", `philosophy=${ctx.philosophy} standards=${ctx.standards}${ctx.grade ? ` grade=${ctx.grade}` : ""}`);
  let raw = await callClaude(sys, userMsg);
  let obj = parseJsonLoose(raw);
  tr("generate", raw ? (obj ? "JSON parsed" : "response was not valid JSON") : "API unavailable → demo path");

  let result = obj ? validateGenLesson(obj, vopts) : { ok: false, issues: [{ path: "", message: "no_output" }] };
  if (obj) tr("validate", result.ok ? "schema satisfied" : `${result.issues.length} issue(s): ${result.issues.slice(0, 4).map(i => i.path + ":" + i.message).join("; ")}`);

  if (!result.ok && raw) {
    const retryMsg = buildRepairPrompt(result.issues, obj || raw.slice(0, 1500));
    const raw2 = await callClaude(sys, retryMsg);
    const obj2 = parseJsonLoose(raw2);
    if (obj2) {
      const r2 = validateGenLesson(obj2, vopts);
      tr("retry", r2.ok ? "corrected JSON satisfied schema" : `still ${r2.issues.length} issue(s)`);
      if (r2.ok) result = r2;
      else { obj = obj2; result = r2; }
    } else tr("retry", "retry produced no parseable JSON");
  }

  if (!result.ok) {
    // FGOS offline path: start from the "Вулканы" demo so the floor
    // is a real lesson, not just template-filled blanks.
    const demoSeed = !raw && ctx.standards === "fgos" ? offlineDemoFor("fgos") : null;
    if (demoSeed) tr("demo", 'offline FGOS demo "Вулканы" used as repair seed');
    const { value, patched } = deterministicRepair(result.value || obj || demoSeed || {}, ctx);
    const rf = validateGenLesson(value, vopts);
    tr("repair", patched.length ? `template-filled: ${patched.join(", ")}` : "no fields patched");
    result = rf.ok ? rf : { ok: true, value, issues: rf.issues }; // repair guarantees the floor
    if (!rf.ok) tr("repair", "WARNING: residual issues " + rf.issues.map(i => i.path).join(","));
    result.repairedFields = patched;
  }

  const evaluation = evaluatePedagogy({ structured: result.value }, ctx);
  tr("evaluate", `${evaluation.score}% · required ${evaluation.passRequired ? "PASS" : "FAIL"}`);
  return { structured: result.value, evaluation, trace, usedApi: !!raw };
}

function structuredToDisplay(s) {
  const L = [];
  L.push(`# ${s.title}`);
  L.push(`\n**Big Question:** ${s.bigQuestion}\n`);
  L.push(`**Objectives:**`);
  s.objectives.forEach((o) => L.push(`- ${o}`));
  L.push(`\n**Key concepts:** ${s.keyConcepts.join(" · ")}\n`);
  s.stages.forEach((st) => L.push(`**${st.title}**${st.minutes ? ` (${st.minutes} min)` : ""}\n${st.description}\n`));
  L.push(`✨ **Wonder Moment:** ${s.wonderMoment}\n`);
  L.push(`**Differentiation:**`);
  s.differentiation.forEach((d) => L.push(`- ${d}`));
  return L.join("\n");
}

function buildSystemPrompt(profile) {
  const needsStr = profile.needs.length ? profile.needs.join(", ") : "no specific accommodations";
  const philPrompt = PHILOSOPHY_PROMPTS[profile.philosophy] || PHILOSOPHY_PROMPTS.kindred;
  return `You are Kindling, an adaptive education engine built by a former dual-licensed elementary and special education teacher.

STUDENT PROFILE:
- Name: ${profile.name || "Student"}
- Level: ${profile.level}
- Language: ${profile.language}
- Interests: ${profile.interests.join(", ")}
- Learning needs: ${needsStr}
${profile.customNote ? `- Teacher/parent note: ${profile.customNote}` : ""}

${philPrompt}
${profile.standards && profile.standards !== "none" ? "\n" + buildStandardContext(profile.standards, profile.grade) + "\n" : ""}${profile.standards === "fgos" ? "\n" + goalTrioPromptFragment(i18n.language) + "\n" : ""}${(() => { const code = oralCodeForLanguageName(profile.language); return code ? "\n" + oralTraditionPromptFragment(code, profile.language) + "\n" : ""; })()}
DESIGN PRINCIPLES:
- Never create busywork. Every task must connect to genuine understanding.
- Adapt complexity to the student's level but never patronize.
- Connect to the student's interests whenever possible.
- For students with specific needs, integrate accommodations naturally — don't call them out.
- For ESL students, use clear language with context clues.
- For ADHD learners, use shorter segments with frequent engagement points.
- For gifted students, push toward the frontier — don't cap at grade level.
- For students with test anxiety, frame assessments as exploration, not evaluation.
- For trauma-informed care: create emotional safety first. Avoid sudden surprises, loud/aggressive language, or content involving abandonment, violence, or loss without gentle framing. Build predictability into lesson structure. Always offer choice. Never force participation — invite it. Regulate before you educate.
- For bullying-informed support: weave themes of belonging, strength-in-difference, and social courage into content naturally. Build collaborative tasks that create positive peer identity. Never single out or create competitive ranking. Frame challenges as "us vs. the problem" not "student vs. student."
- Use the student's language (${profile.language}) for all content.
- Be warm. Be real. Be the teacher every kid deserves.`;
}

// ── COMPONENTS ──

function StepIndicator({ current, total, labels }) {
  return (
    <div style={{ display: "flex", gap: "4px", alignItems: "center", padding: "0 4px", marginBottom: "20px" }}>
      {labels.map((label, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "6px" }}>
          <div style={{
            height: "3px", width: "100%", borderRadius: "2px",
            background: i <= current ? WARM.ember : WARM.border,
            transition: "background 0.4s ease",
          }} />
          <span style={{
            fontSize: "9px", letterSpacing: "0.12em", textTransform: "uppercase",
            color: i <= current ? WARM.ember : WARM.textFaint,
            fontWeight: i === current ? 700 : 400,
            transition: "color 0.3s",
          }}>{label}</span>
        </div>
      ))}
    </div>
  );
}

function InterestPill({ item, selected, onClick }) {
  const active = selected.includes(item.id);
  return (
    <button onClick={() => onClick(item.id)} style={{
      display: "inline-flex", alignItems: "center", gap: "6px",
      padding: "8px 14px", borderRadius: "20px",
      border: `1.5px solid ${active ? WARM.ember : WARM.border}`,
      background: active ? WARM.emberGlow : "transparent",
      color: active ? WARM.ember : WARM.textMid,
      fontSize: "13px", fontFamily: "'Libre Baskerville', Georgia, serif",
      cursor: "pointer", transition: "all 0.2s",
      fontWeight: active ? 600 : 400,
    }}>
      <span style={{ fontSize: "16px" }}>{item.emoji}</span>
      {item.label}
    </button>
  );
}

function Card({ children, style }) {
  return (
    <div style={{
      background: WARM.surface, border: `1px solid ${WARM.border}`,
      borderRadius: "10px", padding: "20px",
      boxShadow: WARM.cardShadow,
      ...style,
    }}>{children}</div>
  );
}

function Button({ children, onClick, primary, disabled, style }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      padding: "12px 28px", borderRadius: "8px",
      border: primary ? "none" : `1.5px solid ${WARM.border}`,
      background: primary ? (disabled ? WARM.textFaint : WARM.ember) : "transparent",
      color: primary ? "#fff" : WARM.textMid,
      fontSize: "13px", fontFamily: "'Libre Baskerville', Georgia, serif",
      fontWeight: 600, letterSpacing: "0.04em",
      cursor: disabled ? "default" : "pointer",
      opacity: disabled ? 0.6 : 1,
      transition: "all 0.2s",
      ...style,
    }}>{children}</button>
  );
}

function SectionLabel({ children }) {
  return (
    <div style={{
      fontSize: "10px", letterSpacing: "0.18em", textTransform: "uppercase",
      color: WARM.textFaint, marginBottom: "10px", fontWeight: 600,
    }}>{children}</div>
  );
}

function ContentBlock({ title, icon, content, color, loading, loadingLabel }) {
  return (
    <Card style={{ marginBottom: "16px", borderLeft: `3px solid ${color || WARM.ember}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
        <span style={{ fontSize: "20px" }}>{icon}</span>
        <h3 style={{ fontSize: "15px", fontWeight: 700, color: WARM.text, margin: 0,
          fontFamily: "'Libre Baskerville', Georgia, serif" }}>{title}</h3>
      </div>
      {loading ? (
        <div style={{ display: "flex", alignItems: "center", gap: "8px", color: WARM.textDim }}>
          <span style={{ animation: "pulse 1.5s infinite", fontSize: "18px" }}>🔥</span>
          <span style={{ fontSize: "13px", fontStyle: "italic" }}>{loadingLabel}</span>
        </div>
      ) : (
        <div style={{
          fontSize: "14px", lineHeight: 1.75, color: WARM.textMid,
          fontFamily: "'Libre Baskerville', Georgia, serif",
          whiteSpace: "pre-wrap",
        }}>{content}</div>
      )}
    </Card>
  );
}

// ── MAIN APP ──

const draftSaver = makeDebouncedSaver(STORAGE_KEYS.kindlingDraft);

export default function Kindling({ onSendToPlanner }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState("profile"); // profile | generating | lesson | assignment | assessment | review
  const [profile, setProfile] = useState({
    name: "", level: "", language: "English", philosophy: "kindred",
    standards: "none", grade: "",
    interests: [], needs: [], customNote: "",
  });
  const [hydrated, setHydrated] = useState(false);

  // Resume the in-progress profile after iOS tab suspension/reload.
  // On-device only; wiped by Save & New Student and "Erase local drafts".
  useEffect(() => {
    kvGet(STORAGE_KEYS.kindlingDraft).then(saved => {
      if (saved) setProfile(p => ({ ...p, ...saved }));
      setHydrated(true);
    });
  }, []);
  useEffect(() => {
    if (hydrated) draftSaver(profile);
  }, [profile, hydrated]);
  const [lesson, setLesson] = useState("");
  const [structured, setStructured] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [trace, setTrace] = useState([]);
  const [assignment, setAssignment] = useState("");
  const [assessment, setAssessment] = useState("");
  const [loading, setLoading] = useState({ lesson: false, assignment: false, assessment: false });
  const [profileStep, setProfileStep] = useState(0); // 0=name/level, 1=interests, 2=needs, 3=review
  const [history, setHistory] = useState([]);
  const topRef = useRef(null);

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth" });

  const toggleInterest = (id) => {
    setProfile((p) => ({
      ...p,
      interests: p.interests.includes(id)
        ? p.interests.filter((i) => i !== id)
        : p.interests.length < 5 ? [...p.interests, id] : p.interests,
    }));
  };

  const toggleNeed = (id) => {
    setProfile((p) => ({
      ...p,
      needs: id === "none" ? ["none"]
        : p.needs.includes(id)
          ? p.needs.filter((n) => n !== id)
          : [...p.needs.filter((n) => n !== "none"), id],
    }));
  };

  const generateLesson = async () => {
    setPhase("lesson");
    setLoading((l) => ({ ...l, lesson: true }));
    scrollTop();
    const sys = buildSystemPrompt(profile);
    const interestLabels = profile.interests.map((id) => SUBJECTS.find((s) => s.id === id)?.label || id);
    const ctx = { philosophy: profile.philosophy, standards: profile.standards || "none", grade: profile.grade };
    const userMsg = `Generate a single focused lesson plan that connects to the student's interests: ${interestLabels.join(", ")}.

Respond with ONLY a JSON object (no prose, no markdown fences) matching exactly this contract:
${GEN_LESSON_PROMPT_CONTRACT}

Content requirements:
- A compelling title that would make this student excited
- "bigQuestion" is the driving inquiry
- Core content lives in the stage descriptions — teach something real, at the frontier of what's known
- "wonderMoment" is one mind-blowing fact or connection
- Warm but substantive. No fluff. No busywork.${spec ? standardUserHint(ctx.standards) : ""}`;

    const out = await generateStructuredLesson(sys, userMsg, ctx);
    let s = out.structured;
    if (!out.usedApi) {
      // Demo mode: deterministic repair over an empty object yields a
      // complete, schema-valid lesson; enrich with the prose demo text.
      const demoText = generateDemoContent("lesson", profile);
      s = { ...s };
      setLesson(demoText + "\n\n---\n\n" + structuredToDisplay(s));
    } else {
      setLesson(structuredToDisplay(s));
    }
    setStructured(s);
    setEvaluation(out.evaluation);
    setTrace(out.trace);
    setLoading((l) => ({ ...l, lesson: false }));
  };

  const generateAssignment = async () => {
    setLoading((l) => ({ ...l, assignment: true }));
    scrollTop();
    const sys = buildSystemPrompt(profile);
    const text = await callClaude(sys,
      `Based on this lesson:\n\n${lesson}\n\nCreate a meaningful assignment that:
1. Connects directly to the lesson content
2. Lets the student explore through their interests
3. Has multiple entry points (not one right answer)
4. Includes a creative/expressive component
5. Can be completed in 20-40 minutes
6. For students with specific needs, naturally accommodates without labeling

Include clear instructions and any resources needed. No busywork. Every step should build understanding.`
    );
    setAssignment(text || generateDemoContent("assignment", profile));
    { const txt = text || ""; const ev = evaluatePedagogy({ structured, lesson, assignment: txt,  }, { philosophy: profile.philosophy, standards: profile.standards || "none", grade: profile.grade }); setEvaluation(ev); }
    setLoading((l) => ({ ...l, assignment: false }));
  };

  const generateAssessment = async () => {
    setLoading((l) => ({ ...l, assessment: true }));
    scrollTop();
    const sys = buildSystemPrompt(profile);
    const text = await callClaude(sys,
      `Based on this lesson and assignment:\n\nLESSON:\n${lesson}\n\nASSIGNMENT:\n${assignment}\n\nCreate a growth-focused assessment that:
1. Measures actual understanding, not memorization
2. Uses multiple modalities (not just written answers)
3. Includes self-reflection prompts ("What surprised you?", "What do you want to explore next?")
4. Frames everything as exploration, not testing
5. Provides clear rubric categories focused on depth of thinking
6. Identifies natural "next steps" for continued learning
${profile.needs.includes("anxiety") ? "7. Frame as a 'learning reflection' not a 'test' — this student has test anxiety" : ""}

This should feel like a conversation about what they learned, not an exam.`
    );
    setAssessment(text || generateDemoContent("assessment", profile));
    { const txt = text || ""; const ev = evaluatePedagogy({ structured, lesson, assessment: txt, assignment, }, { philosophy: profile.philosophy, standards: profile.standards || "none", grade: profile.grade }); setEvaluation(ev); }
    setLoading((l) => ({ ...l, assessment: false }));
  };

  const saveAndReset = () => {
    setHistory((h) => [...h, {
      timestamp: new Date().toISOString(),
      profile: { ...profile },
      lesson, assignment, assessment,
    }]);
    setLesson(""); setAssignment(""); setAssessment("");
    setStructured(null); setEvaluation(null); setTrace([]);
    setPhase("profile"); setProfileStep(1);
    kvDelete(STORAGE_KEYS.kindlingDraft);
    scrollTop();
  };

  const canProceedProfile = () => {
    if (profileStep === 0) return profile.name && profile.level && profile.language
      && (!profile.standards || profile.standards === "none" || profile.grade);
    if (profileStep === 1) return profile.interests.length > 0;
    if (profileStep === 2) return profile.needs.length > 0;
    return true;
  };

  return (
    <div style={{
      minHeight: "100vh", background: WARM.bg,
      fontFamily: "'Libre Baskerville', Georgia, serif",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=DM+Sans:wght@400;500;600;700&display=swap');
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        input, select, textarea { font-family: 'DM Sans', sans-serif; }
        * { box-sizing: border-box; }
        body { margin: 0; }
        ::selection { background: ${WARM.emberGlow}; color: ${WARM.ember}; }
      `}</style>
      <div ref={topRef} />

      {/* Header */}
      <header style={{
        padding: "20px 16px 16px", borderBottom: `1px solid ${WARM.border}`,
        background: WARM.surface, textAlign: "center",
      }}>
        <div style={{
          fontSize: "9px", letterSpacing: "0.4em", textTransform: "uppercase",
          color: WARM.textFaint, marginBottom: "6px",
        }}>{t("app.tagline")}</div>
        <h1 style={{
          fontSize: "22px", fontWeight: 700, color: WARM.text, margin: "0 0 4px",
          fontFamily: "'Libre Baskerville', Georgia, serif",
        }}>{t("kindling.title")}</h1>
        <p style={{
          fontSize: "11px", color: WARM.textDim, fontStyle: "italic", margin: 0,
        }}>{t("kindling.tagline")}</p>
      </header>

      <main style={{ maxWidth: "600px", margin: "0 auto", padding: "16px" }}>

        {/* ── PROFILE BUILDER ── */}
        {phase === "profile" && (
          <div style={{ animation: "fadeIn 0.4s ease" }}>
            <StepIndicator current={profileStep} total={4}
              labels={[t("kindling.stepStudent"), t("kindling.stepInterests"), t("kindling.stepNeeds"), t("kindling.stepReady")]} />

            {profileStep === 0 && (
              <Card>
                <SectionLabel>{t("kindling.whoIsStudent")}</SectionLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div>
                    <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                      {t("kindling.nameLabel")}
                    </label>
                    <input value={profile.name}
                      onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                      placeholder={t("kindling.namePlaceholder")}
                      style={{
                        width: "100%", padding: "10px 12px", borderRadius: "6px",
                        border: `1.5px solid ${WARM.border}`, background: WARM.bg,
                        fontSize: "14px", color: WARM.text, outline: "none",
                      }} />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                      {t("kindling.levelLabel")}
                    </label>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {LEVELS.map((lv) => (
                        <button key={lv.id} onClick={() => setProfile((p) => ({ ...p, level: lv.id }))}
                          style={{
                            display: "flex", justifyContent: "space-between", alignItems: "center",
                            padding: "10px 14px", borderRadius: "6px",
                            border: `1.5px solid ${profile.level === lv.id ? WARM.ember : WARM.border}`,
                            background: profile.level === lv.id ? WARM.emberGlow : "transparent",
                            cursor: "pointer", transition: "all 0.2s",
                          }}>
                          <span style={{ fontSize: "13px", fontWeight: 600, color: profile.level === lv.id ? WARM.ember : WARM.text,
                            fontFamily: "'Libre Baskerville', Georgia, serif" }}>{t(`levels.${lv.id}.label`)}</span>
                          <span style={{ fontSize: "11px", color: WARM.textDim }}>{t(`levels.${lv.id}.desc`)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                      {t("kindling.languageLabel")}
                    </label>
                    <select value={profile.language}
                      onChange={(e) => setProfile((p) => ({ ...p, language: e.target.value }))}
                      style={{
                        width: "100%", padding: "10px 12px", borderRadius: "6px",
                        border: `1.5px solid ${WARM.border}`, background: WARM.bg,
                        fontSize: "14px", color: WARM.text, outline: "none",
                      }}>
                      {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                      {t("kindling.philosophyLabel")}
                    </label>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {PHILOSOPHIES.map((ph) => (
                        <button key={ph.id} onClick={() => setProfile((p) => ({ ...p, philosophy: ph.id }))}
                          style={{
                            display: "flex", alignItems: "center", gap: "10px",
                            padding: "8px 12px", borderRadius: "6px",
                            border: `1.5px solid ${profile.philosophy === ph.id ? WARM.forest : WARM.border}`,
                            background: profile.philosophy === ph.id ? WARM.forestGlow : "transparent",
                            cursor: "pointer", transition: "all 0.2s", textAlign: "left",
                          }}>
                          <span style={{ fontSize: "16px" }}>{ph.icon}</span>
                          <div>
                            <span style={{ fontSize: "12px", fontWeight: 600, color: profile.philosophy === ph.id ? WARM.forest : WARM.text,
                              fontFamily: "'Libre Baskerville', Georgia, serif" }}>{t(`philosophies.${ph.id}.label`)}</span>
                            <span style={{ fontSize: "10px", color: WARM.textDim, marginLeft: "8px" }}>{t(`philosophies.${ph.id}.desc`)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                      {t("kindling.standardsLabel")}
                    </label>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {STANDARD_IDS.map((id) => ({ id, label: id === "none" ? t("kindling.standardsNone") : STANDARD_META[id].emoji + " " + STANDARD_META[id].short })).map((st) => (
                        <button key={st.id} onClick={() => setProfile((p) => ({ ...p, standards: st.id, grade: st.id === "none" ? "" : p.grade }))}
                          style={{
                            padding: "8px 14px", borderRadius: "20px",
                            border: `1.5px solid ${profile.standards === st.id ? WARM.sky : WARM.border}`,
                            background: profile.standards === st.id ? WARM.skyGlow : "transparent",
                            color: profile.standards === st.id ? WARM.sky : WARM.textMid,
                            fontSize: "12px", cursor: "pointer", transition: "all 0.2s",
                            fontFamily: "'Libre Baskerville', Georgia, serif",
                            fontWeight: profile.standards === st.id ? 600 : 400,
                          }}>{st.label}</button>
                      ))}
                    </div>
                    {profile.standards && profile.standards !== "none" && (() => {
                      const curr = getCurriculum(profile.standards);
                      // grade options: explicit grade lists from bands, or ages for age-banded standards
                      const grades = curr?.bands?.some((b) => Array.isArray(b.grades))
                        ? [...new Set(curr.bands.flatMap((b) => b.grades || []))].sort((a, b) => a - b)
                        : [...new Set((curr?.bands || []).flatMap((b) => {
                            const out = []; for (let a = b.age_min; a <= b.age_max; a++) out.push(a); return out;
                          }))].sort((a, b) => a - b);
                      const ageBanded = !curr?.bands?.some((b) => Array.isArray(b.grades));
                      const band = bandForGrade(profile.standards, profile.grade);
                      const L = i18n.language || "en";
                      return (
                        <div style={{ marginTop: "8px" }}>
                          <label style={{ fontSize: "11px", color: WARM.textDim, display: "block", marginBottom: "4px" }}>
                            {ageBanded ? t("kindling.ageLabel") : t("kindling.gradeLabel")}
                          </label>
                          <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                            {grades.map((g) => (
                              <button key={g} onClick={() => setProfile((p) => ({ ...p, grade: g }))}
                                style={{
                                  minWidth: "34px", height: "34px", padding: "0 6px", borderRadius: "6px",
                                  border: `1.5px solid ${profile.grade === g ? WARM.sky : WARM.border}`,
                                  background: profile.grade === g ? WARM.skyGlow : "transparent",
                                  color: profile.grade === g ? WARM.sky : WARM.textMid,
                                  fontSize: "13px", cursor: "pointer",
                                  fontWeight: profile.grade === g ? 700 : 400,
                                }}>{g}</button>
                            ))}
                          </div>
                          {band && (
                            <div style={{ fontSize: "10px", color: WARM.textFaint, marginTop: "6px", fontStyle: "italic" }}>
                              {(band.label && (band.label[L] || band.label.en)) || band.id}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </Card>
            )}

            {profileStep === 1 && (
              <Card>
                <SectionLabel>{t("kindling.interestsTitle", { name: profile.name || t("kindling.them") })}</SectionLabel>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {SUBJECTS.map((s) => (
                    <InterestPill key={s.id} item={{ ...s, label: t(`subjects.${s.id}`) }} selected={profile.interests} onClick={toggleInterest} />
                  ))}
                </div>
                <p style={{ fontSize: "11px", color: WARM.textFaint, marginTop: "12px", fontStyle: "italic" }}>
                  {t("kindling.interestsCount", { count: profile.interests.length })}
                </p>
              </Card>
            )}

            {profileStep === 2 && (
              <Card>
                <SectionLabel>{t("kindling.needsTitle")}</SectionLabel>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {NEEDS.map((n) => (
                    <InterestPill key={n.id} item={{ ...n, label: t(`needs.${n.id}`) }} selected={profile.needs} onClick={toggleNeed} />
                  ))}
                </div>
                <div style={{ marginTop: "14px" }}>
                  <label style={{ fontSize: "12px", color: WARM.textMid, display: "block", marginBottom: "4px" }}>
                    {t("kindling.customNoteLabel")}
                  </label>
                  <textarea value={profile.customNote}
                    onChange={(e) => setProfile((p) => ({ ...p, customNote: e.target.value }))}
                    placeholder={t("kindling.customNotePlaceholder")}
                    rows={3}
                    style={{
                      width: "100%", padding: "10px 12px", borderRadius: "6px",
                      border: `1.5px solid ${WARM.border}`, background: WARM.bg,
                      fontSize: "13px", color: WARM.text, outline: "none", resize: "vertical",
                    }} />
                </div>
              </Card>
            )}

            {profileStep === 3 && (
              <Card>
                <SectionLabel>{t("kindling.readyTitle")}</SectionLabel>
                <div style={{ fontSize: "14px", lineHeight: 1.8, color: WARM.textMid }}>
                  <p><strong>{profile.name}</strong> · {t(`levels.${profile.level}.label`)} · {profile.language}</p>
                  <p>{t("kindling.interests")}: {profile.interests.map((id) => SUBJECTS.find((s) => s.id === id)?.emoji + " " + t(`subjects.${id}`)).join(", ")}</p>
                  <p>{t("kindling.needs")}: {profile.needs.map((id) => t(`needs.${id}`)).join(", ")}</p>
                  {profile.standards === "fgos" && <p>{t("kindling.standards")}: 📕 {t("philosophies.fgos.label")} · {t("kindling.gradeLabel")} {profile.grade}</p>}
                  {profile.customNote && <p style={{ fontStyle: "italic" }}>{t("kindling.note")}: {profile.customNote}</p>}
                </div>
              </Card>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: "16px", gap: "12px" }}>
              {profileStep > 0 && (
                <Button onClick={() => setProfileStep((s) => s - 1)}>{t("kindling.back")}</Button>
              )}
              <div style={{ flex: 1 }} />
              {profileStep < 3 ? (
                <Button primary disabled={!canProceedProfile()}
                  onClick={() => setProfileStep((s) => s + 1)}>
                  {t("kindling.continue")}
                </Button>
              ) : (
                <Button primary onClick={generateLesson}>
                  {t("kindling.generateLesson")}
                </Button>
              )}
            </div>

            {history.length > 0 && profileStep === 0 && (
              <div style={{ marginTop: "24px" }}>
                <SectionLabel>{t("kindling.previousSessions", { count: history.length })}</SectionLabel>
                {history.map((h, i) => (
                  <div key={i} style={{
                    padding: "10px 14px", borderRadius: "6px",
                    border: `1px solid ${WARM.border}`, marginBottom: "6px",
                    fontSize: "12px", color: WARM.textMid,
                  }}>
                    {new Date(h.timestamp).toLocaleDateString()} — {h.profile.interests.map((id) => SUBJECTS.find((s) => s.id === id)?.emoji).join(" ")}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── LESSON ── */}
        {phase === "lesson" && (
          <div style={{ animation: "fadeIn 0.4s ease" }}>
            <StepIndicator current={0} total={3} labels={[t("kindling.stepLesson"), t("kindling.stepAssignment"), t("kindling.stepAssessment")]} />
            <ContentBlock title={t("kindling.todaysLesson")} icon="📖" content={lesson}
              color={WARM.ember} loading={loading.lesson} loadingLabel={t("kindling.preparing")} />
            <PedagogyPanel evaluation={evaluation} trace={trace} theme={{ border: WARM.border, surface: WARM.surface, text: WARM.text, textDim: WARM.textDim, textFaint: WARM.textFaint, sage: WARM.forest, rose: WARM.rust || "#a05a5a", gold: WARM.gold }} />
            {lesson && !loading.lesson && (
              <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
                <Button onClick={() => { setPhase("profile"); setProfileStep(3); }}>{t("kindling.toProfile")}</Button>
                <Button primary onClick={() => { setPhase("assignment"); generateAssignment(); }}>
                  {t("kindling.createAssignment")}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ── ASSIGNMENT ── */}
        {phase === "assignment" && (
          <div style={{ animation: "fadeIn 0.4s ease" }}>
            <StepIndicator current={1} total={3} labels={[t("kindling.stepLesson"), t("kindling.stepAssignment"), t("kindling.stepAssessment")]} />
            <ContentBlock title={t("kindling.todaysLesson")} icon="📖" content={lesson} color={WARM.ember} />
            <PedagogyPanel evaluation={evaluation} trace={trace} theme={{ border: WARM.border, surface: WARM.surface, text: WARM.text, textDim: WARM.textDim, textFaint: WARM.textFaint, sage: WARM.forest, rose: WARM.rust || "#a05a5a", gold: WARM.gold }} />
            <ContentBlock title={t("kindling.assignment")} icon="✏️" content={assignment}
              color={WARM.forest} loading={loading.assignment} loadingLabel={t("kindling.preparing")} />
            {assignment && !loading.assignment && (
              <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
                <Button onClick={() => setPhase("lesson")}>{t("kindling.toLesson")}</Button>
                <Button primary onClick={() => { setPhase("assessment"); generateAssessment(); }}>
                  {t("kindling.createAssessment")}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ── ASSESSMENT ── */}
        {phase === "assessment" && (
          <div style={{ animation: "fadeIn 0.4s ease" }}>
            <StepIndicator current={2} total={3} labels={[t("kindling.stepLesson"), t("kindling.stepAssignment"), t("kindling.stepAssessment")]} />
            <ContentBlock title={t("kindling.todaysLesson")} icon="📖" content={lesson} color={WARM.ember} />
            <PedagogyPanel evaluation={evaluation} trace={trace} theme={{ border: WARM.border, surface: WARM.surface, text: WARM.text, textDim: WARM.textDim, textFaint: WARM.textFaint, sage: WARM.forest, rose: WARM.rust || "#a05a5a", gold: WARM.gold }} />
            <ContentBlock title={t("kindling.assignment")} icon="✏️" content={assignment} color={WARM.forest} />
            <ContentBlock title={t("kindling.growthAssessment")} icon="🌱" content={assessment}
              color={WARM.sky} loading={loading.assessment} loadingLabel={t("kindling.preparing")} />
            {assessment && !loading.assessment && (
              <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                <Button onClick={() => setPhase("assignment")}>{t("kindling.toAssignment")}</Button>
                <Button onClick={generateLesson} style={{ borderColor: WARM.ember, color: WARM.ember }}>
                  {t("kindling.newLessonSameStudent")}
                </Button>
                {onSendToPlanner && (
                  <Button onClick={() => onSendToPlanner({ profile: { ...profile }, lesson, assignment, assessment, structured, evaluation })}
                    style={{ borderColor: WARM.gold, color: WARM.gold }}>
                    {t("kindling.sendToPlanner")}
                  </Button>
                )}
                <Button primary onClick={saveAndReset}>
                  {t("kindling.saveAndNew")}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <footer style={{
          marginTop: "40px", paddingTop: "16px",
          borderTop: `1px solid ${WARM.border}`, textAlign: "center",
        }}>
          <p style={{ fontSize: "10px", color: WARM.textFaint, lineHeight: 1.6, fontStyle: "italic" }}>
            {t("kindling.footer1")}<br />
            {t("app.builtOn")}<br />
            {t("kindling.footer2")}<br />
            🔥 🍵
          </p>
        </footer>
      </main>
    </div>
  );
}
