// ============================================================
// KINDRED STUDIO — persist.js
// Tiny, dependency-free IndexedDB key-value store with a
// localStorage fallback, built for iOS Safari realities:
//
//   - Safari kills background tabs aggressively → we flush on
//     visibilitychange/pagehide, not just on interval.
//   - IndexedDB can be unavailable (Lockdown Mode, some private
//     sessions) → graceful localStorage fallback, then memory.
//   - Writes are debounced so typing in the Planner doesn't
//     hammer the disk on a phone.
//
// PRIVACY CONTRACT:
//   - This store NEVER touches CryptoCookie key material.
//     Keys live in module memory only and die with the tab.
//   - Everything stored here is teacher-authored draft content
//     that already lives on this device, in this browser, for
//     this origin. Nothing syncs. Nothing uploads.
//   - eraseAll() wipes the entire store in one call — surfaced
//     in the UI as "Erase local drafts".
// ============================================================

const DB_NAME = "kindred-studio";
const STORE = "kv";
const LS_PREFIX = "kindred:kv:";

let dbPromise = null;
const memFallback = new Map();
let mode = "idb"; // "idb" | "ls" | "mem"

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") { mode = "ls"; resolve(null); return; }
    let req;
    try { req = indexedDB.open(DB_NAME, 1); }
    catch { mode = "ls"; resolve(null); return; }
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => {
      const db = req.result;
      // iOS Safari can close the connection under memory pressure
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { try { db.close(); } catch { /* already closed */ } dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { mode = "ls"; resolve(null); };
    req.onblocked = () => { mode = "ls"; resolve(null); };
  });
  return dbPromise;
}

function lsGet(key) {
  try { const v = localStorage.getItem(LS_PREFIX + key); return v == null ? undefined : JSON.parse(v); }
  catch { mode = "mem"; return memFallback.get(key); }
}
function lsSet(key, value) {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)); }
  catch { mode = "mem"; memFallback.set(key, value); }
}
function lsDel(key) {
  try { localStorage.removeItem(LS_PREFIX + key); } catch { /* ignore */ }
  memFallback.delete(key);
}

export async function kvGet(key) {
  const db = await openDb();
  if (!db) return lsGet(key);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(lsGet(key));
    } catch { dbPromise = null; resolve(lsGet(key)); }
  });
}

export async function kvSet(key, value) {
  const db = await openDb();
  if (!db) { lsSet(key, value); return; }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => { lsSet(key, value); resolve(); };
    } catch { dbPromise = null; lsSet(key, value); resolve(); }
  });
}

export async function kvDelete(key) {
  const db = await openDb();
  lsDel(key);
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

// One-call wipe for "Erase local drafts" (logout hygiene).
// Deliberately leaves "kindred:ui-lang" alone — language is a
// device preference, not session data.
export async function eraseAll() {
  memFallback.clear();
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(LS_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

// ── Debounced writer with iOS-safe flush ──
// Usage:
//   const save = makeDebouncedSaver("planner:plans");
//   save(plans);                       // debounced 600ms
//   (flushes automatically on tab hide / page unload)
const pendingFlushes = new Set();

export function makeDebouncedSaver(key, delay = 600) {
  let timer = null;
  let latest;
  let dirty = false;
  const flush = () => {
    if (!dirty) return;
    dirty = false;
    kvSet(key, latest);
  };
  pendingFlushes.add(flush);
  const saver = (value) => {
    latest = value;
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delay);
  };
  saver.flush = flush;
  return saver;
}

function flushAll() { pendingFlushes.forEach((f) => f()); }

if (typeof document !== "undefined") {
  // pagehide is the reliable iOS Safari signal; visibilitychange
  // covers app-switcher backgrounding; beforeunload covers desktop.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
  window.addEventListener("pagehide", flushAll);
  window.addEventListener("beforeunload", flushAll);
}

export const STORAGE_KEYS = {
  plannerPlans: "planner:plans",
  plannerDraft: "planner:active-draft",
  kindlingDraft: "kindling:profile-draft",
  classroom: "classroom:state",
};
