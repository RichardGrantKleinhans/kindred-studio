import { useState, useEffect, useCallback } from "react";

// ============================================================
// KINDRED STUDIO — Accessibility
// Device-local display preferences (NOT identity data). Stored
// under their own key, separate from CryptoCookie material.
//   - OpenDyslexic: swaps the UI to the OpenDyslexic typeface
//     (loaded from a CDN font-face, applied via a body class).
//   - High contrast: raises contrast and thickens focus rings.
// Both are pure CSS toggles — no layout reflow surprises, no
// tracking, no network beyond the optional font file.
// ============================================================

const A11Y_KEY = "kindred:a11y";

const FONT_FACE = `
@font-face{
  font-family:'OpenDyslexic';
  src:url('https://cdn.jsdelivr.net/npm/open-dyslexic@1.0.3/open-dyslexic-regular.woff2') format('woff2');
  font-weight:normal;font-style:normal;font-display:swap;
}
@font-face{
  font-family:'OpenDyslexic';
  src:url('https://cdn.jsdelivr.net/npm/open-dyslexic@1.0.3/open-dyslexic-bold.woff2') format('woff2');
  font-weight:700;font-style:normal;font-display:swap;
}
body.kindred-dyslexic, body.kindred-dyslexic *{
  font-family:'OpenDyslexic','Comic Sans MS',sans-serif !important;
  letter-spacing:0.02em;line-height:1.7 !important;
}
body.kindred-contrast{ filter:contrast(1.18) saturate(1.05); }
body.kindred-contrast :focus-visible{ outline:3px solid #1a73e8 !important; outline-offset:2px; }
body.kindred-contrast a, body.kindred-contrast button{ text-underline-offset:2px; }
`;

function readPrefs() {
  try {
    const raw = localStorage.getItem(A11Y_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* storage unavailable */ }
  return { dyslexic: false, contrast: false };
}

function applyToBody(p) {
  try {
    document.body.classList.toggle("kindred-dyslexic", !!p.dyslexic);
    document.body.classList.toggle("kindred-contrast", !!p.contrast);
  } catch { /* SSR-safe */ }
}

// Inject the font-face + toggle CSS once.
function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.getElementById("kindred-a11y-style")) return;
  const el = document.createElement("style");
  el.id = "kindred-a11y-style";
  el.textContent = FONT_FACE;
  document.head.appendChild(el);
}

export function useA11y() {
  const [prefs, setPrefs] = useState(readPrefs);
  useEffect(() => { ensureStyle(); }, []);
  useEffect(() => {
    applyToBody(prefs);
    try { localStorage.setItem(A11Y_KEY, JSON.stringify(prefs)); } catch { /* non-fatal */ }
  }, [prefs]);
  const toggle = useCallback((key) => setPrefs((p) => ({ ...p, [key]: !p[key] })), []);
  return { prefs, toggle };
}

// Compact header control: two pill toggles.
export function A11yToggle({ t, theme }) {
  const { prefs, toggle } = useA11y();
  const C = theme || {};
  const pill = (on) => ({
    padding: "3px 9px", borderRadius: "12px", cursor: "pointer",
    border: `1px solid ${on ? (C.ember || "#c2703d") : (C.border || "#ddd")}`,
    background: on ? (C.emberGlow || "rgba(194,112,61,0.12)") : "transparent",
    color: on ? (C.ember || "#c2703d") : (C.textDim || "#888"),
    fontSize: "10px", fontWeight: on ? 700 : 400,
    fontFamily: "'DM Sans', sans-serif",
  });
  return (
    <div style={{ display: "flex", gap: "4px" }}>
      <button onClick={() => toggle("dyslexic")} style={pill(prefs.dyslexic)}
        title={t ? t("a11y.dyslexicHint") : "OpenDyslexic font"}
        aria-pressed={prefs.dyslexic}>
        {t ? t("a11y.dyslexic") : "Dyslexia"}
      </button>
      <button onClick={() => toggle("contrast")} style={pill(prefs.contrast)}
        title={t ? t("a11y.contrastHint") : "High contrast"}
        aria-pressed={prefs.contrast}>
        {t ? t("a11y.contrast") : "Contrast"}
      </button>
    </div>
  );
}
