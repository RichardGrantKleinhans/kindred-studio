// ============================================================
// KINDRED STUDIO — Alice (FGOS "режим РФ" feedback hooks)
// A thin layer of Russian-pedagogy helpers requested for the
// FGOS workflow. No network, no logging, no moderation — pure
// local scaffolding the teacher can take or leave.
//
//   1. THREE-GOAL TRIO — the обучающая/развивающая/воспитательная
//      goal structure every FGOS lesson plan is expected to state.
//   2. VOLCANO DEMO — a complete offline FGOS lesson ("Вулканы")
//      so the structured pipeline always has something real to
//      show when the API is unavailable.
//   3. ORAL-TRADITION PROMPT — for Indigenous / endangered target
//      languages, a revitalization-minded instruction added to the
//      generation context (oral storytelling before written work).
//   4. INTEREST VECTOR — a session-only tally of a learner's
//      surfaced interests. In memory for the session only; never
//      persisted, never sent anywhere.
// ============================================================

// ── 1. Three-goal trio (триединая цель урока) ──
export const FGOS_GOAL_TRIO = {
  ru: {
    label: "Триединая цель урока",
    goals: [
      { id: "obuchayushchaya", ru: "Обучающая (образовательная)", en: "Teaching / knowledge",
        hint: "Что ученик узнает и научится делать (предметный результат)." },
      { id: "razvivayushchaya", ru: "Развивающая", en: "Developmental",
        hint: "Какие УУД развиваются: мышление, речь, самоорганизация (метапредметный результат)." },
      { id: "vospitatelnaya", ru: "Воспитательная", en: "Upbringing / values",
        hint: "Какие ценности и личностные качества формируются (личностный результат)." },
    ],
  },
  en: {
    label: "Three-fold lesson goal",
    goals: [
      { id: "obuchayushchaya", ru: "Обучающая", en: "Teaching goal", hint: "What the pupil will know and be able to do (subject result)." },
      { id: "razvivayushchaya", ru: "Развивающая", en: "Developmental goal", hint: "Which УУД develop: thinking, speech, self-organisation (meta-subject result)." },
      { id: "vospitatelnaya", ru: "Воспитательная", en: "Values goal", hint: "Which values and personal qualities are formed (personal result)." },
    ],
  },
};

export function goalTrio(lang) {
  return FGOS_GOAL_TRIO[lang === "ru" ? "ru" : "en"];
}

// Prompt fragment that asks the model to state the trio explicitly.
export function goalTrioPromptFragment(lang) {
  const g = goalTrio(lang);
  return lang === "ru"
    ? `Сформулируй триединую цель урока: обучающую (предметный результат), развивающую (метапредметные УУД) и воспитательную (личностный результат). Отрази их в "objectives" и "results".`
    : `State the three-fold FGOS lesson goal — teaching (subject), developmental (meta-subject УУД) and values (personal) — and reflect each in "objectives" and "results".`;
}

// ── 2. Offline FGOS demo lesson: "Вулканы" ──
// A schema-valid GenLesson the pipeline can fall back to with zero
// network. Grade ~5 geography/natural science, full system-activity
// arc, all three result types, УУД spread across groups.
export const VOLCANO_DEMO = {
  schemaVersion: 1,
  title: "Вулканы: почему «горит» земля",
  bigQuestion: "Что происходит глубоко под землёй — и почему иногда это вырывается наружу?",
  objectives: [
    "Объяснить своими словами, как устроен вулкан и почему происходит извержение",
    "Смоделировать извержение и связать модель с реальными процессами в мантии",
    "Оценить, где на карте мира чаще встречаются вулканы, и предположить почему",
  ],
  keyConcepts: ["магма", "лава", "мантия", "литосферные плиты", "извержение", "кратер"],
  stages: [
    { kind: "motivation", title: "Мотивация (1–2 мин)", description: "Видео или фото извержения; вопрос: «Откуда берётся огонь под землёй?»", minutes: 3 },
    { kind: "goal_setting", title: "Постановка цели", description: "Формулируем вместе: хотим понять, как устроен вулкан и почему он извергается.", minutes: 4 },
    { kind: "discovery", title: "Открытие нового знания", description: "Схема строения вулкана; роль мантии и плит; новые термины вводятся через наблюдение.", minutes: 15 },
    { kind: "practice", title: "Практика — модель вулкана", description: "Сода + уксус: моделируем извержение, фиксируем наблюдения, связываем с теорией.", minutes: 15 },
    { kind: "reflection", title: "Рефлексия", description: "Что нас удивило? Где мы видим вулканы на карте и почему именно там?", minutes: 5 },
  ],
  wonderMoment: "Под нашими ногами — расплавленный камень горячее 1000 °C, и целые горы рождаются из него.",
  differentiation: [
    "Путь через рисунок-схему, устный рассказ или практическую модель — на выбор",
    "Для опережающих: сравнить щитовой и стратовулкан",
  ],
  results: {
    personal: [
      "Интерес к познанию природы и бережное отношение к планете",
      "Готовность задавать вопросы и проверять догадки",
    ],
    metasubject: [
      { group: "cognitive", statement: "Устанавливать причинно-следственные связи (давление → извержение)" },
      { group: "communicative", statement: "Объяснять наблюдения и слушать версии одноклассников" },
      { group: "regulative", statement: "Планировать опыт и оценивать результат по плану" },
    ],
    subject: [
      "Знает строение вулкана и причины извержения",
      "Связывает расположение вулканов с границами литосферных плит",
    ],
  },
  assessment: {
    criteria: [
      "Верно объясняет причину извержения своими словами",
      "Связывает модель (сода-уксус) с реальным процессом в мантии",
    ],
    reflectionPrompts: [
      "Что удивило тебя сильнее всего?",
      "Где ещё на Земле ты бы стал искать вулканы — и почему?",
    ],
  },
};

// Return the demo when the selected standard is FGOS; null otherwise
// (other standards fall through to the generic deterministic repair).
export function offlineDemoFor(standard) {
  return standard === "fgos" ? structuredClone(VOLCANO_DEMO) : null;
}

// ── 3. Oral-tradition prompt for Indigenous / endangered languages ──
// Codes whose teaching traditions are predominantly oral; when the
// target language is one of these, we ask for storytelling-first design.
export const ORAL_TRADITION_LANGS = new Set([
  "mi", "haw", "chr", "se", "sma", "ckt", "udm", "tyv", "mhr", "gld", "crh", "ovd", "ga", "gd",
]);

export function isOralTradition(langCode) {
  return ORAL_TRADITION_LANGS.has(langCode);
}

export function oralTraditionPromptFragment(langCode, langLabel) {
  if (!isOralTradition(langCode)) return "";
  return `LANGUAGE REVITALIZATION: The target language (${langLabel || langCode}) has a strong oral tradition. Favour storytelling, call-and-response, song, and spoken practice BEFORE written work. Where natural, invite an elder/whānau/community voice and local place-based knowledge. Treat the language and its concepts as living taonga, not vocabulary to drill.`;
}

// ── 4. Session-only interest vector ──
// A tiny in-memory tally. Not persisted. Use updateInterestVector as
// the learner surfaces interests; topInterests biases prompt seeds.
export function createInterestVector(seed = []) {
  const v = new Map();
  for (const s of seed) v.set(String(s).toLowerCase(), (v.get(String(s).toLowerCase()) || 0) + 1);
  return v;
}

export function bumpInterest(vector, interest, weight = 1) {
  if (!vector || !interest) return vector;
  const k = String(interest).toLowerCase();
  vector.set(k, (vector.get(k) || 0) + weight);
  return vector;
}

export function topInterests(vector, n = 3) {
  if (!vector) return [];
  return [...vector.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}
