import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import i18n from "./i18n";
import fgos from "./curriculum/fgos.json";
import { getCurriculum, STANDARD_IDS, STANDARD_META } from "./curriculum/registry";
import { kvGet, kvDelete, makeDebouncedSaver, STORAGE_KEYS } from "./lib/persist";
import { validatePlan } from "./schema/lesson";
import PedagogyPanel from "./pedagogy/PedagogyPanel";

// ============================================================
// HEARTHSTONE v2 — Modular Lesson Plan Studio
// Block-based: drag, reorder, add, remove, save templates
// ============================================================

const T = {
  bg: "#f8f5f0", bg2: "#f0ebe3", surface: "#fffcf7", surfaceAlt: "#faf6ee",
  border: "#e2d8c8", borderFocus: "#c8a878",
  text: "#2a2218", textMid: "#5c4e3a", textDim: "#8a7c68", textFaint: "#b8a890",
  hearth: "#b85c2a", hearthGlow: "rgba(184,92,42,0.1)",
  sage: "#4a7a56", slate: "#5a7088", plum: "#7a5a88",
  gold: "#a08a2a", rose: "#a05a5a", sky: "#4a88a0",
  shadow: "0 1px 6px rgba(42,34,24,0.07)",
  shadowLift: "0 4px 16px rgba(42,34,24,0.1)",
};

const BLOCK_TYPES = {
  // label/desc are translated at render time via t(`blocks.${key}.label|desc`)
  text: { icon: "📝", color: T.textMid },
  list: { icon: "📋", color: T.hearth },
  activity: { icon: "🎯", color: T.sage },
  reflection: { icon: "🪞", color: T.plum },
  timer: { icon: "⏱️", color: T.gold },
  resource: { icon: "🔗", color: T.sky },
  assessment: { icon: "🌱", color: T.slate },
  parent: { icon: "💌", color: T.rose },
  outdoor: { icon: "🌿", color: T.plum },
  compliance: { icon: "📁", color: T.sky },
  custom: { icon: "✨", color: T.gold },
  divider: { icon: "—", color: T.textFaint },
};

const gid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

function makeBlock(type) {
  const td = (k) => i18n.t(`blockDefaults.${k}`);
  const b = { id: gid(), type, collapsed: false };
  const m = { text: {title:td("notes"),content:""}, list: {title:td("list"),items:[""]},
    activity: {title:td("activity"),objective:"",procedure:"",notes:""},
    reflection: {title:td("reflection"),prompts:[""],notes:""},
    timer: {title:td("pacing"),duration:"",notes:""},
    resource: {title:td("resources"),links:[{label:"",url:""}],notes:""},
    assessment: {title:td("assessment"),observations:"",criteria:[""],reflectionPrompt:""},
    parent: {title:td("parentComm"),message:"",takeHome:""},
    outdoor: {title:td("outdoor"),location:"",activity:"",connection:""},
    compliance: {title:td("compliance"),setting:"",notes:""},
    custom: {title:td("custom"),content:""}, divider: {title:""} };
  return { ...b, ...(m[type]||{title:td("block"),content:""}) };
}

const DEFAULT_BLOCKS = () => {
  const td = (k) => i18n.t(`blockDefaults.${k}`);
  return [
    {...makeBlock("text"),title:td("lessonOverview")},
    {...makeBlock("list"),title:td("learningObjectives"),items:[""]},
    {...makeBlock("list"),title:td("materialsNeeded"),items:[""]},
    {...makeBlock("divider"),title:td("activitiesProcedures")},
    {...makeBlock("text"),title:td("openingDiscussion")},
    {...makeBlock("activity"),title:td("activity1")},
    {...makeBlock("text"),title:td("wrapUp")},
    {...makeBlock("divider"),title:td("assessmentDoc")},
    {...makeBlock("assessment"),title:td("assessment")},
    {...makeBlock("outdoor"),title:td("outdoor")},
    {...makeBlock("text"),title:td("documentation")},
    {...makeBlock("parent"),title:td("parentComm")},
    {...makeBlock("compliance"),title:td("compliance")},
  ];
};

// Standard lesson template — blocks + localized titles pulled from
// any registered curriculum preset (FGOS, OPH, Lgr22, LK20, Te Whāriki).
const STANDARD_BLOCKS = (standard) => {
  const curr = getCurriculum(standard) || fgos;
  const L = i18n.language || "en";
  const pick = (m) => (m ? (m[L] || m.en || Object.values(m)[0]) : "");
  return (curr.planner_template?.blocks || []).map((spec) => {
    const b = makeBlock(spec.type);
    b.title = pick(spec.title);
    if (spec.type === "list" && spec.items) b.items = Array(spec.items).fill("");
    return b;
  });
};
// Back-compat alias.
const FGOS_BLOCKS = () => STANDARD_BLOCKS("fgos");

// ── Inputs ──
function Inp({value,onChange,placeholder,big,mono,style}) {
  const Tag = big ? "textarea" : "input";
  return <Tag value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}
    rows={big?4:undefined} style={{width:"100%",padding:big?"10px 12px":"8px 12px",borderRadius:"5px",
    border:`1.5px solid ${T.border}`,background:T.bg,fontSize:"13px",
    fontFamily:mono?"'DM Sans',monospace":"'Libre Baskerville',Georgia,serif",
    color:T.text,outline:"none",resize:big?"vertical":"none",lineHeight:big?"1.7":"1.4",
    transition:"border-color 0.2s",...style}}
    onFocus={e=>e.target.style.borderColor=T.borderFocus}
    onBlur={e=>e.target.style.borderColor=T.border} />;
}

function Lbl({children,color}) {
  return <label style={{fontSize:"10px",fontWeight:600,color:color||T.textMid,
    letterSpacing:"0.05em",display:"block",marginBottom:"3px",fontFamily:"'DM Sans',sans-serif"}}>{children}</label>;
}

function ListEd({items,onChange,ph,addLabel}) {
  const up=(i,v)=>{const n=[...items];n[i]=v;onChange(n);};
  return <div style={{display:"flex",flexDirection:"column",gap:"5px"}}>
    {items.map((it,i)=><div key={i} style={{display:"flex",gap:"6px",alignItems:"center"}}>
      <span style={{fontSize:"10px",color:T.textFaint,minWidth:"16px",textAlign:"right"}}>{i+1}</span>
      <Inp value={it} onChange={v=>up(i,v)} placeholder={ph} style={{flex:1}} />
      {items.length>1&&<button onClick={()=>onChange(items.filter((_,j)=>j!==i))} style={{
        background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"15px",padding:"0 2px"}}>×</button>}
    </div>)}
    <button onClick={()=>onChange([...items,""])} style={{background:"none",border:`1px dashed ${T.border}`,
      borderRadius:"5px",padding:"5px 10px",fontSize:"10px",color:T.textDim,cursor:"pointer",
      fontFamily:"'DM Sans',sans-serif"}}>+ {addLabel}</button>
  </div>;
}

// ── Block Content Renderers ──
function BlockBody({block,update}) {
  const { t } = useTranslation();
  const f=(k)=>t(`planner.fields.${k}`);
  const s=(k,v)=>update({...block,[k]:v});
  switch(block.type) {
    case "text": case "custom":
      return <Inp value={block.content} big onChange={v=>s("content",v)} placeholder={f("startWriting")} />;
    case "list":
      return <ListEd items={block.items} onChange={v=>s("items",v)} ph={f("item")} addLabel={f("addItem")} />;
    case "activity": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <div><Lbl color={T.sage}>{f("objective")}</Lbl><Inp value={block.objective} onChange={v=>s("objective",v)} placeholder={f("objectivePh")} /></div>
      <div><Lbl color={T.sage}>{f("procedure")}</Lbl><Inp value={block.procedure} big onChange={v=>s("procedure",v)} placeholder={f("procedurePh")} /></div>
      <div><Lbl>{f("notes")}</Lbl><Inp value={block.notes} onChange={v=>s("notes",v)} placeholder={f("notesPh")} /></div>
    </div>;
    case "reflection": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <Lbl color={T.plum}>{f("prompts")}</Lbl>
      <ListEd items={block.prompts} onChange={v=>s("prompts",v)} ph={f("promptsPh")} addLabel={f("addPrompt")} />
      <Lbl>{f("notes")}</Lbl><Inp value={block.notes} onChange={v=>s("notes",v)} placeholder={f("facilitationPh")} />
    </div>;
    case "timer": return <div style={{display:"flex",gap:"8px"}}>
      <div style={{width:"90px"}}><Lbl color={T.gold}>{f("duration")}</Lbl><Inp value={block.duration} onChange={v=>s("duration",v)} placeholder={f("durationPh")} /></div>
      <div style={{flex:1}}><Lbl>{f("pacingNotes")}</Lbl><Inp value={block.notes} onChange={v=>s("notes",v)} placeholder={f("pacingPh")} /></div>
    </div>;
    case "resource": return <div style={{display:"flex",flexDirection:"column",gap:"6px"}}>
      {block.links.map((lk,i)=><div key={i} style={{display:"flex",gap:"6px",alignItems:"center"}}>
        <Inp value={lk.label} onChange={v=>{const n=[...block.links];n[i]={...n[i],label:v};s("links",n);}} placeholder={f("label")} style={{flex:1}} />
        <Inp value={lk.url} onChange={v=>{const n=[...block.links];n[i]={...n[i],url:v};s("links",n);}} placeholder={f("url")} mono style={{flex:2}} />
        {block.links.length>1&&<button onClick={()=>s("links",block.links.filter((_,j)=>j!==i))} style={{
          background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"15px"}}>×</button>}
      </div>)}
      <button onClick={()=>s("links",[...block.links,{label:"",url:""}])} style={{background:"none",
        border:`1px dashed ${T.border}`,borderRadius:"5px",padding:"5px 10px",fontSize:"10px",
        color:T.textDim,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"}}>{f("addResource")}</button>
      <Lbl>{f("notes")}</Lbl><Inp value={block.notes} onChange={v=>s("notes",v)} placeholder={f("contextPh")} />
    </div>;
    case "assessment": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <div><Lbl color={T.slate}>{f("observations")}</Lbl><Inp value={block.observations} big onChange={v=>s("observations",v)} placeholder={f("observationsPh")} /></div>
      <div><Lbl>{f("criteria")}</Lbl><ListEd items={block.criteria} onChange={v=>s("criteria",v)} ph={f("criteriaPh")} addLabel={f("addCriterion")} /></div>
      <div><Lbl>{f("reflectionPrompt")}</Lbl><Inp value={block.reflectionPrompt} onChange={v=>s("reflectionPrompt",v)} placeholder={f("reflectionPh")} /></div>
    </div>;
    case "parent": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <div><Lbl color={T.rose}>{f("messageToParents")}</Lbl><Inp value={block.message} big onChange={v=>s("message",v)} placeholder={f("messagePh")} /></div>
      <div><Lbl>{f("takeHome")}</Lbl><Inp value={block.takeHome} big onChange={v=>s("takeHome",v)} placeholder={f("takeHomePh")} /></div>
    </div>;
    case "outdoor": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <div><Lbl color={T.plum}>{f("location")}</Lbl><Inp value={block.location} onChange={v=>s("location",v)} placeholder={f("locationPh")} /></div>
      <div><Lbl>{f("activity")}</Lbl><Inp value={block.activity} big onChange={v=>s("activity",v)} placeholder={f("activityPh")} /></div>
      <div><Lbl>{f("connection")}</Lbl><Inp value={block.connection} big onChange={v=>s("connection",v)} placeholder={f("connectionPh")} /></div>
    </div>;
    case "compliance": return <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
      <div><Lbl color={T.sky}>{f("setting")}</Lbl><Inp value={block.setting} onChange={v=>s("setting",v)} placeholder={f("settingPh")} /></div>
      <div><Lbl>{f("notes")}</Lbl><Inp value={block.notes} big onChange={v=>s("notes",v)} placeholder={f("minimalDocPh")} /></div>
    </div>;
    case "divider": return null;
    default: return <Inp value={block.content||""} big onChange={v=>s("content",v)} placeholder={f("content")} />;
  }
}

// ── Block Component ──
// onDragStart: pointer-based drag (works on iOS where HTML5 DnD does not).
function Block({block,index,total,onUpdate,onRemove,onMove,onToggle,onLock,onDragStart,dragging,onCopyMd}) {
  const { t } = useTranslation();
  const meta = BLOCK_TYPES[block.type]||BLOCK_TYPES.custom;
  const locked = block.locked || false;
  if (block.type==="divider") return <div style={{display:"flex",alignItems:"center",gap:"10px",padding:"8px 0",margin:"6px 0",opacity:dragging?0.45:1}}>
    <div style={{flex:1,height:"1px",background:T.border}} />
    <input value={block.title} onChange={e=>onUpdate({...block,title:e.target.value})} placeholder={t("planner.sectionHeading")}
      disabled={locked}
      style={{background:"none",border:"none",textAlign:"center",fontSize:"10px",letterSpacing:"0.15em",
        textTransform:"uppercase",color:locked?T.textFaint:T.textDim,fontWeight:600,fontFamily:"'DM Sans',sans-serif",outline:"none",width:"200px"}} />
    <div style={{flex:1,height:"1px",background:T.border}} />
    <button onClick={()=>onLock?.()} style={{background:"none",border:"none",color:locked?T.gold:T.textFaint,cursor:"pointer",fontSize:"12px"}}>{locked?"🔒":"🔓"}</button>
    {!locked&&<button onClick={onRemove} style={{background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"12px"}}>×</button>}
  </div>;

  return <div style={{background:T.surface,border:`1px solid ${locked?T.gold:T.border}`,borderLeft:`3px solid ${meta.color}`,
    borderRadius:"7px",boxShadow:dragging?T.shadowLift:T.shadow,marginBottom:"8px",overflow:"hidden",
    opacity:dragging?0.85:1,transform:dragging?"scale(1.01)":"none",transition:"box-shadow 0.15s, transform 0.15s"}}>
    <div style={{display:"flex",alignItems:"center",gap:"6px",padding:"10px 12px",
      background:block.collapsed?T.surfaceAlt:"transparent",
      borderBottom:block.collapsed?"none":`1px solid ${T.border}`}}>
      {!locked&&<span onPointerDown={e=>onDragStart?.(e)} style={{fontSize:"12px",color:T.textFaint,cursor:"grab",
        userSelect:"none",padding:"4px 6px",margin:"-4px -4px -4px -6px",touchAction:"none"}}>⠿</span>}
      {locked&&<span style={{fontSize:"12px",color:T.gold,padding:"0 2px"}}>⠿</span>}
      <span style={{fontSize:"14px"}}>{meta.icon}</span>
      <input value={block.title} onChange={e=>onUpdate({...block,title:e.target.value})}
        disabled={locked}
        style={{flex:1,background:"none",border:"none",fontSize:"13px",fontWeight:700,color:meta.color,
          outline:"none",fontFamily:"'Libre Baskerville',Georgia,serif",opacity:locked?0.8:1}} />
      <div style={{display:"flex",gap:"2px",alignItems:"center"}}>
        {!locked&&index>0&&<button onClick={()=>onMove(-1)} style={{background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"14px",padding:"0 3px"}}>↑</button>}
        {!locked&&index<total-1&&<button onClick={()=>onMove(1)} style={{background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"14px",padding:"0 3px"}}>↓</button>}
        <button onClick={()=>onCopyMd?.()} title="Markdown" style={{background:"none",border:`1px solid ${T.border}`,borderRadius:"3px",color:T.textFaint,cursor:"pointer",fontSize:"8px",padding:"1px 4px",fontFamily:"'DM Sans',sans-serif",fontWeight:700}}>MD</button>
        <button onClick={()=>onLock?.()} style={{background:"none",border:"none",color:locked?T.gold:T.textFaint,cursor:"pointer",fontSize:"12px",padding:"0 4px"}}>{locked?"🔒":"🔓"}</button>
        <button onClick={onToggle} style={{background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"11px",padding:"0 4px",
          transform:block.collapsed?"rotate(-90deg)":"rotate(0)",transition:"transform 0.2s"}}>▾</button>
        {!locked&&<button onClick={onRemove} style={{background:"none",border:"none",color:T.textFaint,cursor:"pointer",fontSize:"14px",padding:"0 4px"}}>×</button>}
      </div>
    </div>
    {!block.collapsed&&<div style={{padding:"12px",animation:"fadeIn 0.15s ease"}}><BlockBody block={block} update={onUpdate} /></div>}
  </div>;
}

// ── Block Palette ──
function Palette({onAdd,onClose}) {
  const { t } = useTranslation();
  return <div style={{position:"fixed",inset:0,background:"rgba(42,34,24,0.4)",
    display:"flex",alignItems:"flex-end",justifyContent:"center",zIndex:100,animation:"fadeIn 0.15s ease"}} onClick={onClose}>
    <div style={{background:T.surface,borderRadius:"12px 12px 0 0",padding:"16px",width:"100%",maxWidth:"500px",
      maxHeight:"70vh",overflowY:"auto",boxShadow:T.shadowLift,paddingBottom:"max(16px, env(safe-area-inset-bottom))"}} onClick={e=>e.stopPropagation()}>
      <div style={{fontSize:"10px",letterSpacing:"0.15em",textTransform:"uppercase",color:T.textFaint,fontWeight:600,
        marginBottom:"12px",fontFamily:"'DM Sans',sans-serif",textAlign:"center"}}>{t("planner.addBlockTitle")}</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"6px"}}>
        {Object.entries(BLOCK_TYPES).map(([k,m])=><button key={k} onClick={()=>{onAdd(k);onClose();}}
          style={{display:"flex",alignItems:"center",gap:"8px",padding:"10px 12px",borderRadius:"6px",
            border:`1px solid ${T.border}`,background:T.bg,cursor:"pointer",textAlign:"left"}}>
          <span style={{fontSize:"16px"}}>{m.icon}</span>
          <div><div style={{fontSize:"11px",fontWeight:600,color:m.color,fontFamily:"'DM Sans',sans-serif"}}>{t(`blocks.${k}.label`)}</div>
            <div style={{fontSize:"9px",color:T.textFaint,lineHeight:1.3}}>{t(`blocks.${k}.desc`)}</div></div>
        </button>)}
      </div>
    </div>
  </div>;
}

// ── Export ──
function blockLines(b) {
  // Shared field walk for text/markdown export. Returns [label, value] pairs.
  const out = [];
  const f = (k) => i18n.t(`planner.fields.${k}`);
  if (b.objective) out.push([f("objective"), b.objective]);
  if (b.procedure) out.push([f("procedure"), b.procedure]);
  if (b.observations) out.push([f("observations"), b.observations]);
  if (b.reflectionPrompt) out.push([f("reflectionPrompt"), b.reflectionPrompt]);
  if (b.message) out.push([null, b.message]);
  if (b.takeHome) out.push([f("takeHome"), b.takeHome]);
  if (b.location) out.push([f("location"), b.location]);
  if (b.activity) out.push([f("activity"), b.activity]);
  if (b.connection) out.push([f("connection"), b.connection]);
  if (b.setting) out.push([f("setting"), b.setting]);
  if (b.duration) out.push([f("duration"), b.duration]);
  if (b.notes) out.push([f("notes"), b.notes]);
  return out;
}

function toText(meta,blocks) {
  let t = `${"═".repeat(50)}\n${meta.title||i18n.t("planner.untitled")}\n${meta.ageGroup?`${meta.ageGroup} · `:""}${meta.date||""}\n${"═".repeat(50)}\n\n`;
  blocks.forEach(b=>{
    const bt=BLOCK_TYPES[b.type];
    if(b.type==="divider"){t+=`\n${"─".repeat(40)}\n${b.title?b.title.toUpperCase():""}\n${"─".repeat(40)}\n\n`;return;}
    t+=`${bt?.icon||"•"} ${b.title}\n`;
    if(b.content)t+=`${b.content}\n`;
    if(b.items)b.items.filter(Boolean).forEach((it,i)=>{t+=`  ${i+1}. ${it}\n`;});
    if(b.prompts)b.prompts.filter(Boolean).forEach(p=>{t+=`  • ${p}\n`;});
    if(b.criteria)b.criteria.filter(Boolean).forEach(c=>{t+=`  • ${c}\n`;});
    blockLines(b).forEach(([lbl,val])=>{t+=lbl?`  ${lbl}: ${val}\n`:`  ${val}\n`;});
    if(b.links)b.links.filter(l=>l.label||l.url).forEach(l=>{t+=`  🔗 ${l.label}: ${l.url}\n`;});
    t+="\n";
  });
  t+=`${"═".repeat(50)}\nHearthstone — ${i18n.t("planner.subtitle")} 🔥 🍵\n${"═".repeat(50)}`;
  return t;
}

function blockToMd(b) {
  const bt=BLOCK_TYPES[b.type];
  if(b.type==="divider")return b.title?`\n## ${b.title}\n\n`:`\n---\n\n`;
  let md=`### ${bt?.icon||"•"} ${b.title}\n\n`;
  if(b.content)md+=`${b.content}\n\n`;
  if(b.items&&b.items.filter(Boolean).length){b.items.filter(Boolean).forEach((it,i)=>{md+=`${i+1}. ${it}\n`;});md+="\n";}
  if(b.prompts&&b.prompts.filter(Boolean).length){b.prompts.filter(Boolean).forEach(p=>{md+=`- ${p}\n`;});md+="\n";}
  if(b.criteria&&b.criteria.filter(Boolean).length){b.criteria.filter(Boolean).forEach(c=>{md+=`- ${c}\n`;});md+="\n";}
  const lines = blockLines(b);
  if(lines.length){lines.forEach(([lbl,val])=>{md+=lbl?`**${lbl}:** ${val}  \n`:`${val}  \n`;});md+="\n";}
  if(b.links){const ls=b.links.filter(l=>l.label||l.url);if(ls.length){ls.forEach(l=>{md+=`- [${l.label||l.url}](${l.url})\n`;});md+="\n";}}
  return md;
}

function toMarkdown(meta,blocks) {
  let md = `# ${meta.title||i18n.t("planner.untitled")}\n\n`;
  const sub = [meta.ageGroup, meta.date].filter(Boolean).join(" · ");
  if (sub) md += `*${sub}*\n\n`;
  blocks.forEach(b=>{md+=blockToMd(b);});
  md+=`---\n\n*Hearthstone — ${i18n.t("planner.subtitle")}* 🔥\n`;
  return md;
}

// Print-only sheet — hidden on screen, the only thing visible in @media print.
function PrintSheet({meta,blocks}) {
  return <div className="hs-print-only" style={{fontFamily:"Georgia,serif",color:"#1a1a1a"}}>
    <h1 style={{fontSize:"20pt",marginBottom:"2pt"}}>{meta.title||i18n.t("planner.untitled")}</h1>
    <div style={{fontSize:"10pt",color:"#555",marginBottom:"14pt"}}>{[meta.ageGroup,meta.date].filter(Boolean).join(" · ")}</div>
    {blocks.map(b=>{
      if(b.type==="divider")return <h2 key={b.id} style={{fontSize:"12pt",letterSpacing:"0.1em",textTransform:"uppercase",
        borderBottom:"1px solid #999",paddingBottom:"3pt",marginTop:"16pt"}}>{b.title}</h2>;
      const lines = blockLines(b);
      const lists = [b.items,b.prompts,b.criteria].filter(a=>a&&a.filter(Boolean).length);
      const links = (b.links||[]).filter(l=>l.label||l.url);
      if(!b.content&&!lines.length&&!lists.length&&!links.length)return null;
      return <div key={b.id} style={{marginBottom:"10pt",pageBreakInside:"avoid"}}>
        <h3 style={{fontSize:"11pt",margin:"8pt 0 3pt"}}>{b.title}</h3>
        {b.content&&<p style={{fontSize:"10pt",lineHeight:1.5,whiteSpace:"pre-wrap",margin:"0 0 4pt"}}>{b.content}</p>}
        {lists.map((arr,ai)=><ul key={ai} style={{fontSize:"10pt",margin:"2pt 0",paddingLeft:"18pt"}}>
          {arr.filter(Boolean).map((it,i)=><li key={i}>{it}</li>)}</ul>)}
        {lines.map(([lbl,val],i)=><div key={i} style={{fontSize:"10pt",lineHeight:1.5}}>{lbl?<><b>{lbl}:</b> {val}</>:val}</div>)}
        {links.map((l,i)=><div key={i} style={{fontSize:"9pt"}}>🔗 {l.label}: {l.url}</div>)}
      </div>;
    })}
  </div>;
}

// ── Persistence (module-level so debounce survives re-renders) ──
const plansSaver = makeDebouncedSaver(STORAGE_KEYS.plannerPlans);
const draftSaver = makeDebouncedSaver(STORAGE_KEYS.plannerDraft);

// ── Main ──
export default function Hearthstone({ initialFromKindling }) {
  const { t } = useTranslation();
  const [plans,setPlans]=useState([]);
  const [ap,setAp]=useState(null);
  const [view,setView]=useState("list");
  const [showPal,setShowPal]=useState(false);
  const [toast,setToast]=useState("");
  const [hydrated,setHydrated]=useState(false);
  const [dragIdx,setDragIdx]=useState(null);
  const blockRefs=useRef([]);
  const apRef=useRef(null); apRef.current=ap;
  const flash=m=>{setToast(m);setTimeout(()=>setToast(""),2000);};

  // Hydrate saved plans + any unsaved draft from this device (IndexedDB).
  // Drafts mean an iOS tab suspension or accidental reload loses nothing.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = await kvGet(STORAGE_KEYS.plannerPlans);
        if (alive && Array.isArray(saved) && saved.length) setPlans(saved);
        const draft = await kvGet(STORAGE_KEYS.plannerDraft);
        if (alive && draft?.plan && !initialFromKindling) {
          setAp(draft.plan); setView("edit"); flash(t("planner.restored"));
        }
      } catch { /* first run or storage unavailable — start fresh */ }
      if (alive) setHydrated(true);
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave: plan library + active draft, debounced, on-device only.
  useEffect(() => { if (hydrated) plansSaver(plans); }, [plans, hydrated]);
  useEffect(() => { if (hydrated && ap && view==="edit") draftSaver({ plan: ap }); }, [ap, view, hydrated]);

  // Auto-load from Kindling when bridge passes data
  useEffect(() => {
    if (initialFromKindling && !ap) {
      const td = (k) => i18n.t(`blockDefaults.${k}`);
      const s = initialFromKindling.structured;
      const sBlocks = [];
      if (s) {
        if (s.objectives?.length) sBlocks.push({ ...makeBlock("list"), title: td("learningObjectives"), items: [...s.objectives] });
        (s.stages || []).forEach((st) => sBlocks.push({ ...makeBlock("activity"), title: st.title, objective: "", procedure: st.description, notes: st.minutes ? `${st.minutes} min` : "" }));
        const res = s.results || {};
        const resItems = [
          ...(res.personal || []).map((r) => `[Л] ${r}`),
          ...(res.metasubject || []).map((m) => `[М·${m.group}] ${m.statement}`),
          ...(res.subject || []).map((r) => `[П] ${r}`),
        ];
        if (resItems.length) sBlocks.push({ ...makeBlock("list"), title: i18n.t("fgos.competencyMeta") + " / " + i18n.t("fgos.competencyPersonal") + " / " + i18n.t("fgos.competencySubject"), items: resItems });
      }
      const imported = {
        id: gid(),
        meta: {
          title: "Kindling → " + (initialFromKindling.profile?.name || t("kindling.student")),
          ageGroup: initialFromKindling.profile?.level || "",
          date: new Date().toISOString().split("T")[0],
          standards: initialFromKindling.profile?.standards || "none",
          evaluation: initialFromKindling.evaluation || null,
        },
        blocks: [
          { ...makeBlock("text"), title: td("lessonOverview"), content: initialFromKindling.lesson || "" },
          ...sBlocks,
          { ...makeBlock("activity"), title: td("activity1"), objective: initialFromKindling.assignment || "", procedure: "", notes: "" },
          { ...makeBlock("assessment"), title: td("growthAssessment"),
            observations: "", criteria: s?.assessment?.criteria?.length ? [...s.assessment.criteria] : [""],
            reflectionPrompt: s?.assessment?.reflectionPrompts?.[0] || initialFromKindling.assessment || "" },
          { ...makeBlock("divider"), title: td("teacherNotes") },
          { ...makeBlock("text"), title: td("documentation"), content: "" },
          { ...makeBlock("parent"), title: td("parentComm"), message: "", takeHome: "" },
        ],
      };
      setAp(imported);
      setView("edit");
    }
  }, [initialFromKindling]); // eslint-disable-line react-hooks/exhaustive-deps

  const [tmplOpen,setTmplOpen]=useState(false);
  const newPlan=(blocks,standards)=>{setAp({id:gid(),meta:{title:"",ageGroup:"",date:new Date().toISOString().split("T")[0],standards:standards||"none"},blocks:blocks||DEFAULT_BLOCKS()});setView("edit");};
  const open=p=>{setAp(JSON.parse(JSON.stringify(p)));setView("edit");};
  const save=()=>{if(!ap)return;
    const vr=validatePlan(ap);
    if(!vr.ok)flash(t("validator.planWarning",{n:vr.issues.length}));
    const i=plans.findIndex(p=>p.id===ap.id);
    const next=i>=0?plans.map(p=>p.id===ap.id?ap:p):[...plans,ap];
    setPlans(next);plansSaver(next);plansSaver.flush();
    kvDelete(STORAGE_KEYS.plannerDraft).catch(()=>{});flash(t("planner.saved"));};
  const backToList=()=>{setView("list");};
  const del=id=>{setPlans(plans.filter(p=>p.id!==id));if(ap?.id===id){setAp(null);setView("list");
    kvDelete(STORAGE_KEYS.plannerDraft).catch(()=>{});}flash(t("planner.deleted"));};
  const dup=p=>{const d=JSON.parse(JSON.stringify(p));d.id=gid();d.meta.title=(d.meta.title||t("planner.untitled"))+" "+t("planner.copySuffix");setPlans([...plans,d]);flash(t("planner.duplicated"));};

  const ub=(i,b)=>{const n=[...ap.blocks];n[i]=b;setAp({...ap,blocks:n});};
  const rb=i=>setAp({...ap,blocks:ap.blocks.filter((_,j)=>j!==i)});
  const mb=(i,d)=>{const n=[...ap.blocks];const j=i+d;if(j<0||j>=n.length)return;[n[i],n[j]]=[n[j],n[i]];setAp({...ap,blocks:n});};
  const tb=i=>{const n=[...ap.blocks];n[i]={...n[i],collapsed:!n[i].collapsed};setAp({...ap,blocks:n});};
  const ab=type=>setAp({...ap,blocks:[...ap.blocks,makeBlock(type)]});
  const lb=i=>{const n=[...ap.blocks];n[i]={...n[i],locked:!n[i].locked};setAp({...ap,blocks:n});};

  const colAll=()=>setAp({...ap,blocks:ap.blocks.map(b=>({...b,collapsed:true}))});
  const expAll=()=>setAp({...ap,blocks:ap.blocks.map(b=>({...b,collapsed:false}))});

  // ── Pointer drag-to-reorder (iOS-safe: HTML5 DnD does not fire on touch) ──
  const startDrag=(i,e)=>{
    e.preventDefault();
    setDragIdx(i);
    let cur=i;
    const move=(ev)=>{
      const y=ev.clientY;
      const cap=apRef.current; if(!cap)return;
      for(let j=0;j<cap.blocks.length;j++){
        if(j===cur)continue;
        const el=blockRefs.current[j]; if(!el)continue;
        const r=el.getBoundingClientRect();
        if(y>r.top&&y<r.bottom){
          const mid=r.top+r.height/2;
          if((j>cur&&y>mid)||(j<cur&&y<mid)){
            const n=[...cap.blocks];const[bl]=n.splice(cur,1);n.splice(j,0,bl);
            setAp({...cap,blocks:n});cur=j;setDragIdx(j);
          }
          break;
        }
      }
    };
    const up=()=>{setDragIdx(null);
      window.removeEventListener("pointermove",move);
      window.removeEventListener("pointerup",up);
      window.removeEventListener("pointercancel",up);};
    window.addEventListener("pointermove",move);
    window.addEventListener("pointerup",up);
    window.addEventListener("pointercancel",up);
  };

  const download=(text,ext,mime)=>{const b=new Blob([text],{type:mime});
    const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;
    a.download=`${(ap.meta.title||"plan").replace(/[^a-z0-9а-яё]/gi,"-").toLowerCase()}.${ext}`;a.click();URL.revokeObjectURL(u);};
  const doExp=()=>{if(!ap)return;download(toText(ap.meta,ap.blocks),"txt","text/plain;charset=utf-8");flash(t("planner.exported"));};
  const doExpMd=()=>{if(!ap)return;download(toMarkdown(ap.meta,ap.blocks),"md","text/markdown;charset=utf-8");flash(t("planner.exported"));};
  const doPrint=()=>{if(!ap)return;window.print();};
  const doCopy=()=>{if(!ap)return;navigator.clipboard.writeText(toText(ap.meta,ap.blocks)).then(()=>flash(t("planner.copied"))).catch(()=>flash(t("planner.copyFailed")));};

  const btnS={background:"none",border:`1px solid ${T.border}`,borderRadius:"4px",padding:"5px 10px",fontSize:"10px",
    color:T.textDim,cursor:"pointer",fontFamily:"'DM Sans',sans-serif"};

  return <div style={{minHeight:"100vh",background:T.bg,fontFamily:"'Libre Baskerville',Georgia,serif"}}>
    <style>{`@import url('https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=DM+Sans:wght@400;500;600;700&display=swap');
      @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
      *{box-sizing:border-box}body{margin:0}::selection{background:${T.hearthGlow};color:${T.hearth}}
      .hs-print-only{display:none}
      @media print{.hs-print-only{display:block!important}.hs-screen{display:none!important}}`}</style>

    <div className="hs-screen">
    <header style={{padding:"14px 16px",borderBottom:`1px solid ${T.border}`,background:T.surface,textAlign:"center"}}>
      <div style={{fontSize:"8px",letterSpacing:"0.4em",textTransform:"uppercase",color:T.textFaint,marginBottom:"3px"}}>{t("planner.subtitle")}</div>
      <h1 style={{fontSize:"18px",fontWeight:700,color:T.text,margin:0}}>{t("planner.title")}</h1>
      <p style={{fontSize:"10px",color:T.textDim,fontStyle:"italic",margin:"2px 0 0"}}>{t("planner.tagline")}</p>
    </header>

    <main style={{maxWidth:"640px",margin:"0 auto",padding:"12px"}}>

      {view==="list"&&<div style={{animation:"fadeIn 0.3s ease"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px",gap:"6px",flexWrap:"wrap"}}>
          <span style={{fontSize:"11px",color:T.textFaint,letterSpacing:"0.1em",textTransform:"uppercase",
            fontFamily:"'DM Sans',sans-serif"}}>{t("planner.planCount",{count:plans.length})}</span>
          <div style={{display:"flex",gap:"6px"}}>
            <div style={{position:"relative"}}>
              <button onClick={()=>setTmplOpen(o=>!o)} style={{...btnS,padding:"10px 14px",borderRadius:"7px",fontSize:"11px",fontWeight:600}}>{t("planner.templatePick")} ▾</button>
              {tmplOpen&&(<>
                <div onClick={()=>setTmplOpen(false)} style={{position:"fixed",inset:0,zIndex:90}}/>
                <div style={{position:"absolute",top:"calc(100% + 6px)",left:0,zIndex:100,minWidth:"190px",
                  background:T.surface,border:`1px solid ${T.border}`,borderRadius:"9px",boxShadow:T.shadow,padding:"6px"}}>
                  {STANDARD_IDS.filter(id=>id!=="none").map(id=>(
                    <button key={id} onClick={()=>{newPlan(STANDARD_BLOCKS(id),id);setTmplOpen(false);}}
                      style={{display:"flex",alignItems:"center",gap:"8px",width:"100%",padding:"8px 10px",borderRadius:"6px",
                        border:"none",background:"transparent",color:T.text,cursor:"pointer",textAlign:"left",
                        fontFamily:"'DM Sans',sans-serif",fontSize:"12px"}}>
                      <span style={{fontSize:"15px"}}>{STANDARD_META[id].emoji}</span>
                      <span>{STANDARD_META[id].short}</span>
                    </button>
                  ))}
                </div>
              </>)}
            </div>
            <button onClick={()=>newPlan()} style={{padding:"10px 20px",borderRadius:"7px",border:"none",
              background:T.hearth,color:"#fff",fontSize:"12px",fontFamily:"'DM Sans',sans-serif",fontWeight:600,
              cursor:"pointer",boxShadow:T.shadow}}>{t("planner.newPlan")}</button>
          </div>
        </div>
        {plans.length===0&&<div style={{textAlign:"center",padding:"48px 20px",color:T.textDim,fontStyle:"italic",
          fontSize:"14px",lineHeight:1.8,whiteSpace:"pre-line"}}>{t("planner.noPlans")}</div>}
        {plans.map(p=><div key={p.id} onClick={()=>open(p)} style={{background:T.surface,border:`1px solid ${T.border}`,
          borderRadius:"7px",padding:"12px 14px",marginBottom:"8px",boxShadow:T.shadow,cursor:"pointer"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <div style={{fontSize:"13px",fontWeight:700,color:T.text}}>{p.meta.title||t("planner.untitled")}</div>
              <div style={{fontSize:"10px",color:T.textDim,marginTop:"2px",fontFamily:"'DM Sans',sans-serif"}}>
                {t("planner.blocksMeta",{count:p.blocks.length})} · {p.meta.date||""}</div>
            </div>
            <div style={{display:"flex",gap:"4px"}} onClick={e=>e.stopPropagation()}>
              <button onClick={()=>dup(p)} style={{...btnS,fontSize:"9px",padding:"4px 8px"}}>{t("planner.dup")}</button>
              <button onClick={()=>del(p.id)} style={{...btnS,fontSize:"9px",padding:"4px 8px",color:T.rose}}>{t("planner.del")}</button>
            </div>
          </div>
        </div>)}
      </div>}

      {view==="edit"&&ap&&<div style={{animation:"fadeIn 0.3s ease"}}>
        {ap.meta?.evaluation&&<PedagogyPanel evaluation={ap.meta.evaluation} theme={{border:T.border,surface:T.surface,text:T.text,textDim:T.textDim,textFaint:T.textFaint,sage:T.sage,rose:T.rose,gold:T.gold}} />}
        {/* Meta */}
        <div style={{display:"flex",flexDirection:"column",gap:"8px",marginBottom:"12px",padding:"12px",
          background:T.surface,borderRadius:"7px",border:`1px solid ${T.border}`,boxShadow:T.shadow}}>
          <input value={ap.meta.title} onChange={e=>setAp({...ap,meta:{...ap.meta,title:e.target.value}})}
            placeholder={t("planner.titlePlaceholder")} style={{background:"none",border:"none",fontSize:"16px",fontWeight:700,
            color:T.text,outline:"none",fontFamily:"'Libre Baskerville',Georgia,serif",width:"100%"}} />
          <div style={{display:"flex",gap:"8px"}}>
            <input value={ap.meta.ageGroup} onChange={e=>setAp({...ap,meta:{...ap.meta,ageGroup:e.target.value}})}
              placeholder={t("planner.ageGroup")} style={{background:T.bg,border:`1px solid ${T.border}`,borderRadius:"4px",
              padding:"5px 8px",fontSize:"11px",color:T.textMid,outline:"none",fontFamily:"'DM Sans',sans-serif",width:"110px"}} />
            <input type="date" value={ap.meta.date} onChange={e=>setAp({...ap,meta:{...ap.meta,date:e.target.value}})}
              style={{background:T.bg,border:`1px solid ${T.border}`,borderRadius:"4px",padding:"5px 8px",
              fontSize:"11px",color:T.textMid,outline:"none",fontFamily:"'DM Sans',sans-serif"}} />
          </div>
        </div>

        {/* Toolbar */}
        <div style={{display:"flex",flexWrap:"wrap",gap:"4px",marginBottom:"12px",position:"sticky",top:0,
          zIndex:50,padding:"8px 0",background:T.bg}}>
          <button onClick={backToList} style={btnS}>{t("planner.backToPlans")}</button>
          <button onClick={save} style={{...btnS,background:T.hearth,border:"none",color:"#fff",fontWeight:600}}>{t("planner.save")}</button>
          <button onClick={doExp} style={btnS}>{t("planner.export")}</button>
          <button onClick={doExpMd} style={btnS}>{t("planner.exportMd")}</button>
          <button onClick={doPrint} style={btnS}>{t("planner.print")}</button>
          <button onClick={doCopy} style={btnS}>{t("planner.copy")}</button>
          <div style={{flex:1}} />
          <button onClick={colAll} style={{...btnS,fontSize:"9px"}}>{t("planner.collapseAll")}</button>
          <button onClick={expAll} style={{...btnS,fontSize:"9px"}}>{t("planner.expandAll")}</button>
        </div>

        {/* Blocks */}
        {ap.blocks.map((b,i)=><div key={b.id} ref={el=>blockRefs.current[i]=el}>
          <Block block={b} index={i} total={ap.blocks.length} dragging={dragIdx===i}
            onUpdate={bl=>ub(i,bl)} onRemove={()=>rb(i)} onMove={d=>mb(i,d)} onToggle={()=>tb(i)} onLock={()=>lb(i)}
            onDragStart={e=>startDrag(i,e)}
            onCopyMd={()=>navigator.clipboard.writeText(blockToMd(b)).then(()=>flash(t("planner.copied"))).catch(()=>flash(t("planner.copyFailed")))} />
        </div>)}

        <button onClick={()=>setShowPal(true)} style={{width:"100%",padding:"14px",marginTop:"4px",
          border:`2px dashed ${T.border}`,borderRadius:"7px",background:"transparent",color:T.textDim,
          fontSize:"12px",fontFamily:"'DM Sans',sans-serif",fontWeight:500,cursor:"pointer"}}>{t("planner.addBlock")}</button>

        <div style={{display:"flex",justifyContent:"center",padding:"16px 0 24px"}}>
          <button onClick={save} style={{padding:"12px 32px",borderRadius:"7px",border:"none",background:T.hearth,
            color:"#fff",fontSize:"12px",fontFamily:"'DM Sans',sans-serif",fontWeight:600,cursor:"pointer",boxShadow:T.shadow}}>
            {t("planner.saveLessonPlan")}</button>
        </div>
      </div>}

      <footer style={{marginTop:"20px",paddingTop:"10px",borderTop:`1px solid ${T.border}`,textAlign:"center"}}>
        <p style={{fontSize:"9px",color:T.textFaint,lineHeight:1.6,fontStyle:"italic"}}>
          {t("planner.footer")}<br/>{t("planner.tagline")} 🔥 🍵</p>
      </footer>
    </main>

    {showPal&&<Palette onAdd={ab} onClose={()=>setShowPal(false)} />}
    {toast&&<div style={{position:"fixed",bottom:"20px",left:"50%",transform:"translateX(-50%)",
      background:T.text,color:T.bg,padding:"8px 20px",borderRadius:"5px",fontSize:"11px",
      fontFamily:"'DM Sans',sans-serif",fontWeight:600,boxShadow:T.shadowLift,zIndex:200,
      animation:"fadeIn 0.15s ease"}}>{toast}</div>}
    </div>

    {ap&&<PrintSheet meta={ap.meta} blocks={ap.blocks} />}
  </div>;
}
