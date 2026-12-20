import React, { useEffect, useMemo, useState } from 'react';
import { Category, Recipe } from '../types';
import { legacyPlan, readLocal } from '../services/planning';

// Approved desktop category picker / mobile day-by-day design, kept disabled by the feature flag.
const DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const MEALS = ['ארוחת בוקר','ארוחת צהריים','ארוחת ערב'];
const KEY = 'sabor-plan-v2';
type Plan = Record<string,string[]>;
function initialPlan(): Plan {
  const existing = readLocal<Plan|null>(KEY,null);
  if (existing && typeof existing === 'object' && !Array.isArray(existing)) return Object.fromEntries(Object.entries(existing).filter(([,ids])=>Array.isArray(ids)).map(([key,ids])=>[key,ids.filter(id=>typeof id==='string')]));
  const migrated: Plan = {};
  for (const [key,id] of Object.entries(legacyPlan())) { const [day,meal] = key.split('-').map(Number); if (day>=0&&day<7&&(meal===0||meal===1)) migrated[`${day}-${meal+1}`]=[id]; }
  return migrated;
}

export default function WeeklyPlanner({recipes,categories,onClose}:{recipes:Recipe[];categories:Category[];onClose:()=>void}) {
  const [plan,setPlan]=useState<Plan>(initialPlan);
  const [day,setDay]=useState(0);
  const [slot,setSlot]=useState<{day:number;meal:number}|null>(null);
  const [draft,setDraft]=useState<string[]>([]);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('all');
  const [error,setError]=useState(false);
  const [page,setPage]=useState(0);
  const pageSize=12;
  const byId=useMemo(()=>new Map(recipes.map(r=>[r.id,r])),[recipes]);
  const filtered=useMemo(()=>recipes.filter(r=>(category==='all'||(r.categoryId||'uncategorized')===category)&&r.he?.title?.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>a.he.title.localeCompare(b.he.title,'he')),[recipes,category,query]);
  const save=(next:Plan)=>{setPlan(next);try{localStorage.setItem(KEY,JSON.stringify(next));setError(false)}catch{setError(true)}};
  const open=(d:number,m:number)=>{setSlot({day:d,meal:m});setDraft([...(plan[`${d}-${m}`]||[])]);setQuery('');setCategory('all');setPage(0)};
  const close=()=>setSlot(null);
  const apply=()=>{if(slot){save({...plan,[`${slot.day}-${slot.meal}`]:draft});close()}};
  useEffect(()=>{if(!slot)return;const handle=(e:KeyboardEvent)=>{if(e.key==='Escape')setSlot(null)};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[slot]);
  const slotButton=(d:number,m:number)=>{const ids=plan[`${d}-${m}`]||[];return <div className="min-w-0 border border-[#D7C8A9] bg-[#F5F5F0] p-3"><button type="button" onClick={()=>open(d,m)} className="w-full text-right min-h-[44px] flex justify-between gap-2 items-center text-sm"><span className="min-w-0 break-words">{ids.length?ids.map(id=>byId.get(id)?.he?.title||'מתכון לא זמין').join(' · '):'בחרי מתכונים'}</span><span className="shrink-0 text-[#806A47]">+</span></button></div>};
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visiblePage=Math.min(page,pageCount-1);
  return <section dir="rtl" className="max-w-6xl mx-auto pb-12">
    <header className="py-6 text-center"><h1 className="serif text-4xl md:text-5xl text-[#333A31]">התפריט השבועי שלי</h1><div className="flourish-line !my-4"/><button onClick={onClose} className="border px-4 py-2 text-sm">חזרה לספר המתכונים</button><p role="status" className="text-xs text-[#806A47] mt-2">{error?'השמירה נכשלה':'נשמר במכשיר זה'}</p></header>
    <div className="hidden md:block bg-white border border-[#D7C8A9] p-4"><div className="grid grid-cols-[80px_repeat(3,minmax(0,1fr))] gap-3 items-center"><span>יום</span>{MEALS.map(m=><span className="text-sm text-[#806A47]" key={m}>{m}</span>)}{DAYS.map((d,i)=><React.Fragment key={d}><strong className="serif text-lg">{d}</strong>{MEALS.map((m,j)=><React.Fragment key={m}>{slotButton(i,j)}</React.Fragment>)}</React.Fragment>)}</div></div>
    <div className="md:hidden"><div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 mb-5" aria-label="בחירת יום">{DAYS.map((d,i)=><button key={d} type="button" aria-label={'יום '+d} aria-pressed={day===i} onClick={()=>setDay(i)} className={`min-h-[44px] border border-[#D7C8A9] text-sm ${day===i?'bg-[#333A31] text-white':'bg-white'}`}>{d}</button>)}</div><h2 className="serif text-2xl mb-3">יום {DAYS[day]}</h2><div className="space-y-3">{MEALS.map((m,i)=><section key={m} className="bg-white border border-[#D7C8A9] p-3"><div className="flex justify-between items-center gap-2"><h3 className="serif text-lg">{m}</h3><button type="button" className="min-h-[44px] border px-2 text-xs" onClick={()=>open(day,i)}>+ הוסיפי מתכון</button></div>{(plan[`${day}-${i}`]||[]).map(id=><div key={id} className="flex items-center justify-between gap-2 border-t py-2 text-sm"><span className="break-words min-w-0">{byId.get(id)?.he?.title||'מתכון לא זמין'}</span><button type="button" className="min-w-[44px] min-h-[44px] text-[#98594B]" aria-label={'הסרת '+(byId.get(id)?.he?.title||'מתכון')} onClick={()=>save({...plan,[`${day}-${i}`]:(plan[`${day}-${i}`]||[]).filter(x=>x!==id)})}>×</button></div>)}{!(plan[`${day}-${i}`]||[]).length&&<p className="text-xs text-[#806A47] py-3">עדיין לא נבחרו מתכונים</p>}</section>)}</div></div>
    {slot&&<div role="dialog" aria-modal="true" aria-label="בחירת מתכונים" className="fixed inset-0 z-[100] bg-[#1C1C1C]/40 flex items-start md:items-center justify-center md:p-6"><div className="bg-[#FAF9F6] w-full md:max-w-2xl max-h-[100dvh] md:max-h-[90dvh] overflow-y-auto p-4 md:p-6 border border-[#D7C8A9]">
      <div className="flex items-center justify-between gap-3 mb-4"><div><h2 className="serif text-2xl">בחרי מתכונים</h2><p className="text-sm text-[#806A47]">יום {DAYS[slot.day]} · {MEALS[slot.meal]}</p></div><button type="button" onClick={close} aria-label="סגירה" className="min-w-[44px] min-h-[44px] border">×</button></div>
      <input autoFocus type="search" aria-label="חיפוש מתכון" placeholder="חיפוש לפי שם מתכון…" className="w-full min-h-[48px] border border-[#D7C8A9] p-3 text-base bg-white" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
      <div className="flex flex-wrap gap-2 my-3">{[{id:'all',he:'הכל'},...categories,{id:'uncategorized',he:'ללא קטגוריה'}].map(c=><button type="button" key={c.id} aria-pressed={category===c.id} className={`px-3 min-h-[44px] border text-sm ${category===c.id?'bg-[#333A31] text-white':'bg-white'}`} onClick={()=>{setCategory(c.id);setPage(0)}}>{c.he}</button>)}</div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{filtered.slice(visiblePage*pageSize,(visiblePage+1)*pageSize).map(r=><button type="button" aria-pressed={draft.includes(r.id)} key={r.id} className={`flex items-center text-right gap-2 min-h-[64px] border border-[#D7C8A9] p-2 ${draft.includes(r.id)?'bg-[#E5EADB]':'bg-white'}`} onClick={()=>setDraft(old=>old.includes(r.id)?old.filter(id=>id!==r.id):[...old,r.id])}>{r.image&&<img loading="lazy" src={r.image} alt="" className="w-12 h-12 object-cover shrink-0"/>}<span className="flex-1 min-w-0 break-words text-sm">{r.he.title}</span><span>{draft.includes(r.id)?'✓':'+'}</span></button>)}{!filtered.length&&<p className="text-sm text-[#806A47]">לא נמצאו מתכונים.</p>}</div>
      <div className="flex justify-between items-center gap-2 mt-3"><button type="button" className="min-h-[44px] border px-3 disabled:opacity-30" disabled={visiblePage===0} onClick={()=>setPage(visiblePage-1)}>הקודם</button><span className="text-xs">{filtered.length} מתכונים · {visiblePage+1}/{pageCount}</span><button type="button" className="min-h-[44px] border px-3 disabled:opacity-30" disabled={visiblePage+1>=pageCount} onClick={()=>setPage(visiblePage+1)}>הבא</button></div>
      <div className="sticky bottom-0 bg-[#FAF9F6] pt-3 mt-3 border-t border-[#D7C8A9]"><span className="block text-sm text-[#806A47] mb-2">{draft.length} מתכונים נבחרו</span><button type="button" onClick={apply} className="w-full min-h-[48px] bg-[#333A31] text-white">שמירת הארוחה</button></div>
    </div></div>}
  </section>;
}
