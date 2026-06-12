#!/usr/bin/env node
/* ============================================================
 * Kindred Studio — locale scaffolding
 *
 * The seed locales (src/locales/seed/*.json) are PARTIAL by design:
 * any missing key falls back to English at runtime. This script
 * makes that explicit and reviewable:
 *
 *   node scripts/scaffold-locales.mjs            # report coverage
 *   node scripts/scaffold-locales.mjs --stub fi  # write missing
 *                                                 # keys as English-
 *                                                 # prefixed stubs
 *   node scripts/scaffold-locales.mjs --stub-all # stub every seed
 *
 * Stubs are written with a "⟨TODO:xx⟩ " prefix and the English
 * value, plus a `_meta.community_review_needed: true` flag, so a
 * native reviewer can grep untranslated strings and clear them.
 * No key is ever overwritten if it already has a value.
 * ============================================================ */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const LOCALES = join(ROOT, "src", "locales");
const SEED_DIR = join(LOCALES, "seed");

const args = process.argv.slice(2);
const stubAll = args.includes("--stub-all");
const stubIdx = args.indexOf("--stub");
const stubOne = stubIdx >= 0 ? args[stubIdx + 1] : null;

const en = JSON.parse(readFileSync(join(LOCALES, "en.json"), "utf8"));

// Flatten to dotted keys (skip the _meta block).
function flatten(obj, prefix = "") {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (prefix === "" && k === "_meta") continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(out, flatten(v, key));
    else out[key] = v;
  }
  return out;
}
function setDeep(obj, dotted, value) {
  const parts = dotted.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    cur[parts[i]] = cur[parts[i]] || {};
    cur = cur[parts[i]];
  }
  cur[parts.at(-1)] = value;
}

const enFlat = flatten(en);
const enKeys = Object.keys(enFlat);

const seeds = existsSync(SEED_DIR)
  ? readdirSync(SEED_DIR).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""))
  : [];

console.log(`English base: ${enKeys.length} keys`);
console.log(`Seed locales: ${seeds.length} (${seeds.join(", ") || "none"})\n`);

let exit = 0;
for (const code of seeds) {
  const path = join(SEED_DIR, `${code}.json`);
  const seed = JSON.parse(readFileSync(path, "utf8"));
  const seedFlat = flatten(seed);
  const have = Object.keys(seedFlat).filter((k) => seedFlat[k] != null && seedFlat[k] !== "").length;
  const missing = enKeys.filter((k) => seedFlat[k] == null || seedFlat[k] === "");
  const pct = Math.round((have / enKeys.length) * 100);
  console.log(`${code.padEnd(5)} ${String(pct).padStart(3)}% covered · ${have}/${enKeys.length} · ${missing.length} missing`);

  const doStub = stubAll || stubOne === code;
  if (doStub) {
    for (const k of missing) setDeep(seed, k, `⟨TODO:${code}⟩ ${enFlat[k]}`);
    seed._meta = { ...(seed._meta || {}), community_review_needed: true, base: "en", generated: new Date().toISOString().slice(0, 10) };
    writeFileSync(path, JSON.stringify(seed, null, 2) + "\n", "utf8");
    console.log(`      → stubbed ${missing.length} keys into ${code}.json (community_review_needed)`);
    exit = 0;
  }
}

if (!stubAll && !stubOne) {
  console.log(`\nRun with --stub <code> or --stub-all to fill missing keys as reviewable English stubs.`);
}
process.exit(exit);
