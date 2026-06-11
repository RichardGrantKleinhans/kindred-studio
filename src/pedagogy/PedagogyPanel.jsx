import { useState } from "react";
import { useTranslation } from "react-i18next";

// ============================================================
// PedagogyPanel — renders a pedagogyEvaluation + reasoningTrace.
// Theme-agnostic: pass the host module's palette.
// ============================================================

export default function PedagogyPanel({ evaluation, trace, theme }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  if (!evaluation) return null;
  const C = theme;
  const ok = evaluation.passRequired;
  const badge = ok ? C.sage : C.rose;
  const mark = (c) => (c.pass ? "✓" : c.severity === "required" ? "✗" : "△");
  const markColor = (c) => (c.pass ? C.sage : c.severity === "required" ? C.rose : C.gold);

  return (
    <div style={{ border: `1px solid ${C.border}`, borderLeft: `3px solid ${badge}`, borderRadius: "7px",
      background: C.surface, marginTop: "10px", overflow: "hidden", fontFamily: "'DM Sans',sans-serif" }}>
      <button onClick={() => setOpen(!open)} style={{ width: "100%", display: "flex", alignItems: "center",
        gap: "8px", padding: "10px 12px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
        <span style={{ fontSize: "13px" }}>{ok ? "🌿" : "⚠️"}</span>
        <span style={{ fontSize: "11px", fontWeight: 700, color: C.text }}>
          {t("validator.title")} — {ok ? t("validator.pass") : t("validator.fail")}
        </span>
        <span style={{ fontSize: "10px", color: C.textDim }}>{evaluation.score}%</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: "10px", color: C.textFaint, transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>▾</span>
      </button>
      {open && (
        <div style={{ padding: "0 12px 10px", borderTop: `1px solid ${C.border}` }}>
          {evaluation.checks.map((c) => (
            <div key={c.id} style={{ display: "flex", gap: "8px", padding: "6px 0", borderBottom: `1px dashed ${C.border}`, alignItems: "baseline" }}>
              <span style={{ color: markColor(c), fontWeight: 700, fontSize: "11px", minWidth: "12px" }}>{mark(c)}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "11px", color: C.text, fontWeight: 600 }}>
                  {t(`validator.rules.${c.id}`)}
                  {c.severity === "recommended" && <span style={{ fontWeight: 400, color: C.textFaint }}> · {t("validator.advisory")}</span>}
                </div>
                <div style={{ fontSize: "10px", color: C.textDim, marginTop: "1px" }}>{c.evidence}</div>
              </div>
            </div>
          ))}
          {trace?.length > 0 && (
            <div style={{ marginTop: "8px" }}>
              <button onClick={() => setShowTrace(!showTrace)} style={{ background: "none", border: "none",
                color: C.textDim, fontSize: "10px", cursor: "pointer", padding: 0, textDecoration: "underline" }}>
                {showTrace ? t("validator.hideTrace") : t("validator.showTrace")}
              </button>
              {showTrace && (
                <ol style={{ margin: "6px 0 0", paddingLeft: "16px" }}>
                  {trace.map((s, i) => (
                    <li key={i} style={{ fontSize: "10px", color: C.textDim, lineHeight: 1.5 }}>
                      <b>{s.step}</b>{s.detail ? ` — ${s.detail}` : ""}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
