import React, { useMemo, useState } from 'react';
import { Language, Recipe } from '../types';
import { UNITS } from '../constants';
import { aggregateIngredients, initialShopping, SHOPPING_KEY, ShoppingState } from '../services/planning';

export default function ShoppingList({ recipes, loaded, onClose, language = Language.HE }: {
  recipes: Recipe[]; loaded: boolean; onClose: () => void; language?: Language;
}) {
  const [state, setState] = useState<ShoppingState>(initialShopping);
  const [storageError, setStorageError] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const save = (next: ShoppingState) => {
    setState(next);
    try { localStorage.setItem(SHOPPING_KEY, JSON.stringify(next)); setStorageError(false); }
    catch { setStorageError(true); }
  };
  const setRecipes = (recipeIds: string[]) => {
    // Keep checkmarks only for unchanged shopping quantities.
    const old = new Map(aggregateIngredients(state.recipeIds, recipes));
    const updated = new Map(aggregateIngredients(recipeIds, recipes));
    save({ recipeIds, checked: state.checked.filter(key => old.get(key)?.amount === updated.get(key)?.amount && updated.has(key)) });
  };
  const totals = useMemo(() => aggregateIngredients(state.recipeIds, recipes), [state.recipeIds, recipes]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    state.recipeIds.forEach(id => map.set(id, (map.get(id) || 0) + 1));
    return [...map.entries()];
  }, [state.recipeIds]);
  const matches = useMemo(() => recipes.filter(r => r.he?.title?.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b) => a.he.title.localeCompare(b.he.title,'he')), [recipes, search]);
  const purchased = totals.filter(([key]) => state.checked.includes(key)).length;
  const add = () => {
    if (!selected || !recipes.some(r => r.id === selected)) return;
    setRecipes([...state.recipeIds, selected]); setSelected(''); setSearch('');
  };
  const removeOne = (id: string) => { const next = [...state.recipeIds]; const index = next.indexOf(id); if (index !== -1) next.splice(index, 1); setRecipes(next); };

  return <section className="max-w-6xl mx-auto pb-12" dir="rtl">
    <div className="text-center py-5 md:py-9"><h1 className="serif text-4xl md:text-5xl text-[#333A31] my-3">רשימת הקניות שלי</h1><div className="flourish-line !my-4"/></div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D7C8A9] pb-4 mb-6">
      <button onClick={onClose} className="border px-4 py-3 text-sm">חזרה לספר המתכונים</button>
      <span role="status" className="text-xs text-[#58664E]">{storageError?'השמירה המקומית נכשלה — נסי שוב לפני יציאה':'נשמר במכשיר זה'}</span>
      <button disabled={!state.recipeIds.length} className="text-sm text-[#98594B] border border-[#D7C8A9] px-4 py-3 disabled:opacity-40" onClick={()=>{if(confirm('לנקות את רשימת הקניות ואת הסימונים?'))save({recipeIds:[],checked:[]})}}>ניקוי הרשימה</button>
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-5">
      <section className="bg-white border border-[#D7C8A9] p-4 md:p-6 min-w-0">
        <h2 className="serif text-2xl text-[#333A31] mb-4">מתכונים לרשימה</h2>
        <form className="space-y-2" onSubmit={e=>{e.preventDefault();add()}}>
          <label className="block text-sm text-[#806A47]" htmlFor="shopping-recipe-search">חיפוש מתכון</label>
          <input id="shopping-recipe-search" type="search" value={search} onChange={e=>{setSearch(e.target.value);setSelected('')}} placeholder="הקלידי שם מתכון" className="w-full min-h-[48px] border border-[#D7C8A9] bg-[#F5F5F0] p-3 text-base"/>
          <div className="flex gap-2 items-stretch"><select aria-label="בחירת מתכון" value={selected} onChange={e=>setSelected(e.target.value)} className="min-w-0 flex-1 border border-[#D7C8A9] bg-[#F5F5F0] min-h-[48px] p-2 text-base"><option value="">{!loaded?'טוען מתכונים…':matches.length?'בחרי מתכון':'לא נמצאו מתכונים'}</option>{matches.map(r=><option key={r.id} value={r.id}>{r.he.title}</option>)}</select><button type="submit" disabled={!selected} className="bg-[#333A31] text-white px-4 disabled:opacity-40">הוספה</button></div>
        </form>
        <ul className="mt-4 space-y-2">{counts.map(([id,count])=>{const r=recipes.find(r=>r.id===id);return <li key={id} className="flex gap-2 items-center justify-between border-b border-[#E9E3D8] py-3"><div className="min-w-0 flex-1"><p className="break-words text-sm">{r?.he?.title || (loaded?'מתכון לא זמין כרגע':'טוען מתכון…')}</p>{count>1 && <span className="text-xs text-[#806A47]">×{count}</span>}</div><button type="button" aria-label={'הסרת '+(r?.he?.title||'מתכון')} className="min-h-[44px] min-w-[44px] text-[#98594B] border border-[#E9E3D8]" onClick={()=>removeOne(id)}>−</button></li>})}</ul>
        {!counts.length&&<p className="text-sm text-[#806A47] mt-4">בחרי מתכונים כדי ליצור רשימה.</p>}
      </section>
      <section className="bg-white border border-[#D7C8A9] p-4 md:p-6 min-w-0">
        <div className="flex gap-3 items-center justify-between mb-3"><h2 className="serif text-2xl text-[#333A31]">מצרכים</h2><span className="text-sm text-[#806A47]" aria-live="polite">{purchased} / {totals.length}</span></div>
        <div className="h-1 bg-[#E9E3D8] mb-4"><div className="h-full bg-[#58664E]" style={{width:totals.length?`${100*purchased/totals.length}%`:'0%'}}/></div>
        {totals.length===0?<p className="py-8 text-center text-[#806A47]">{!loaded?'טוען את המצרכים…':'המצרכים של המתכונים שתבחרי יופיעו כאן.'}</p>:totals.map(([key,item])=><label key={key} className="flex gap-3 items-center min-h-[48px] py-3 border-b border-[#E9E3D8]"><input type="checkbox" checked={state.checked.includes(key)} onChange={e=>save({...state,checked:e.target.checked?[...state.checked,key]:state.checked.filter(x=>x!==key)})}/><span className={'flex-1 min-w-0 break-words '+(state.checked.includes(key)?'line-through opacity-50':'')}>{item.name}</span><strong className="text-sm whitespace-nowrap">{Math.round(item.amount*100)/100} {UNITS[item.unit]?.[language]||item.unit}</strong></label>)}
        {totals.length>0&&<p className="text-xs text-[#806A47] mt-4">מצרכים בעלי שם ויחידה זהים מאוחדים; הכמויות לפי המתכונים המקוריים.</p>}
      </section>
    </div>
  </section>;
}
