import React, { useMemo, useState } from 'react';
import { Category, Language, Recipe } from '../types';
import { UNITS } from '../constants';
import { aggregateIngredients, initialShopping, SHOPPING_KEY, ShoppingState } from '../services/planning';

const PAGE_SIZE = 8;
const ALL = '__all__';
const UNCATEGORIZED = '__uncategorized__';
const buttonStyle = 'min-h-[44px] border border-[#D7C8A9] px-3 text-sm disabled:opacity-40';

export default function ShoppingList({ recipes, categories, loaded, onClose, language = Language.HE }: {
  recipes: Recipe[]; categories: Category[]; loaded: boolean; onClose: () => void; language?: Language;
}) {
  const [state, setState] = useState<ShoppingState>(initialShopping);
  const [storageError, setStorageError] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [page, setPage] = useState(0);
  const [mobileView, setMobileView] = useState<'recipes' | 'groceries'>('recipes');
  const save = (next: ShoppingState) => {
    setState(next);
    try { localStorage.setItem(SHOPPING_KEY, JSON.stringify(next)); setStorageError(false); }
    catch { setStorageError(true); }
  };
  const setRecipes = (recipeIds: string[]) => {
    // Preserve purchased marks only for ingredients with unchanged amounts.
    const old = new Map(aggregateIngredients(state.recipeIds, recipes));
    const updated = new Map(aggregateIngredients(recipeIds, recipes));
    save({ recipeIds, checked: state.checked.filter(key => old.get(key)?.amount === updated.get(key)?.amount && updated.has(key)) });
  };
  const totals = useMemo(() => aggregateIngredients(state.recipeIds, recipes), [state.recipeIds, recipes]);
  const byId = useMemo(() => new Map(recipes.map(r => [r.id, r])), [recipes]);
  const categoryNames = useMemo(() => new Map(categories.map(c => [c.id, c.he])), [categories]);
  const categoryFor = (r: Recipe) => r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED;
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    state.recipeIds.forEach(id => map.set(id, (map.get(id) || 0) + 1));
    return map;
  }, [state.recipeIds]);
  const choices = useMemo(() => {
    const used = new Set(recipes.map(r => r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED));
    return [{ id: ALL, he: 'כל הקטגוריות' }, ...categories.filter(c => used.has(c.id)).sort((a,b) => a.he.localeCompare(b.he,'he')), ...(used.has(UNCATEGORIZED) ? [{ id: UNCATEGORIZED, he: 'ללא קטגוריה' }] : [])];
  }, [categories, recipes, categoryNames]);
  const activeCategory = choices.some(c => c.id === category) ? category : ALL;
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    return recipes.filter(r => {
      const id = r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED;
      return (activeCategory === ALL || activeCategory === id) && (r.he?.title || '').toLowerCase().includes(query);
    }).sort((a,b) => (a.he?.title || '').localeCompare(b.he?.title || '', 'he'));
  }, [recipes, search, activeCategory, categoryNames]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount - 1);
  const purchased = totals.filter(([key]) => state.checked.includes(key)).length;
  const add = (id: string) => {
    if (!byId.has(id)) return;
    setRecipes([...state.recipeIds, id]);
  };
  const removeOne = (id: string) => {
    const next = [...state.recipeIds];
    const index = next.indexOf(id);
    if (index !== -1) { next.splice(index, 1); setRecipes(next); }
  };

  return <section className="max-w-6xl mx-auto pb-16" dir="rtl">
    <header className="text-center py-4 md:py-8">
      <h1 className="serif text-4xl md:text-5xl text-[#333A31] my-3">רשימת הקניות שלי</h1>
      <div className="flourish-line !my-4"/>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D7C8A9] pb-4 mb-4">
      <button onClick={onClose} className={buttonStyle}>חזרה לספר המתכונים</button>
      <span role="status" className="text-xs text-[#58664E]">{storageError?'השמירה המקומית נכשלה — נסי שוב לפני יציאה':'נשמר במכשיר זה'}</span>
      <button disabled={!state.recipeIds.length} className={buttonStyle+' text-[#98594B]'} onClick={()=>{if(confirm('לנקות את רשימת הקניות ואת הסימונים?'))save({recipeIds:[],checked:[]})}}>ניקוי הרשימה</button>
    </div>
    <nav id="shopping-mobile-tabs" className="grid grid-cols-2 gap-1 border border-[#D7C8A9] p-1 mb-4 lg:hidden bg-[#F5F5F0]" aria-label="תצוגת רשימת הקניות">
      <button type="button" aria-pressed={mobileView==='recipes'} onClick={()=>setMobileView('recipes')} className={'min-h-[46px] px-2 text-sm '+(mobileView==='recipes'?'bg-[#333A31] text-white':'text-[#333A31]')}>בחירת מתכונים ({counts.size})</button>
      <button type="button" aria-pressed={mobileView==='groceries'} onClick={()=>setMobileView('groceries')} className={'min-h-[46px] px-2 text-sm '+(mobileView==='groceries'?'bg-[#333A31] text-white':'text-[#333A31]')}>רשימת מצרכים ({totals.length})</button>
    </nav>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5 items-start">
      <section className={(mobileView==='recipes'?'block':'hidden lg:block')+' bg-white border border-[#D7C8A9] p-4 md:p-6 min-w-0'} aria-labelledby="choose-shopping-recipes">
        <div className="flex flex-wrap justify-between items-baseline gap-2 mb-4">
          <h2 id="choose-shopping-recipes" className="serif text-2xl text-[#333A31]">בחרי מתכונים</h2>
          <span className="text-sm text-[#806A47]" aria-live="polite">{counts.size} נבחרו</span>
        </div>
        <label className="block text-sm text-[#806A47] mb-1" htmlFor="shopping-recipe-search">חיפוש מתכון</label>
        <input id="shopping-recipe-search" type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}} placeholder="חיפוש לפי שם מתכון…" className="w-full min-h-[48px] border border-[#D7C8A9] bg-[#F5F5F0] p-3 text-base"/>
        <label className="block text-sm text-[#806A47] mt-3 mb-1" htmlFor="shopping-category">קטגוריה</label>
        <select id="shopping-category" value={activeCategory} onChange={e=>{setCategory(e.target.value);setPage(0)}} className="w-full min-h-[48px] border border-[#D7C8A9] bg-[#F5F5F0] p-3 text-base">
          {choices.map(c=><option key={c.id} value={c.id}>{c.he}</option>)}
        </select>
        <div className="flex justify-between items-center gap-2 my-3 text-xs text-[#806A47]">
          <span aria-live="polite">{loaded ? `${matches.length} מתכונים` : 'טוען מתכונים…'}</span>
          {(search || activeCategory!==ALL)&&<button type="button" onClick={()=>{setSearch('');setCategory(ALL);setPage(0)}} className="min-h-[44px] underline">ניקוי סינון</button>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
          {matches.slice(visiblePage*PAGE_SIZE,(visiblePage+1)*PAGE_SIZE).map(r=>{
            const count=counts.get(r.id)||0;
            return <button key={r.id} type="button" aria-label={count? 'הפחתת כמות של '+r.he.title+' (נבחר '+count+')' : 'הוספת '+r.he.title+' לרשימת הקניות'} aria-pressed={count>0} onClick={()=>{if(!count)add(r.id);else removeOne(r.id)}} className={'w-full min-w-0 flex items-center gap-3 p-2 text-right border min-h-[78px] '+(count?'bg-[#EEF0E8] border-[#87957D]':'bg-[#FAF9F6] border-[#E3D9C6] hover:border-[#806A47]')}>
              {r.image?<img src={r.image} alt="" loading="lazy" className="w-[68px] h-[68px] object-cover shrink-0"/>:<div aria-hidden="true" className="w-[68px] h-[68px] bg-[#F0ECE3] flex items-center justify-center shrink-0 text-xl text-[#806A47]">🍴</div>}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium leading-snug break-words">{r.he.title}</p>
                <p className="text-xs text-[#806A47] mt-1 break-words">{categoryNames.get(categoryFor(r))||'ללא קטגוריה'}</p>
              </div>
              <span aria-hidden="true" className={'w-8 h-8 flex items-center justify-center shrink-0 border text-lg '+(count?'bg-[#333A31] text-white border-[#333A31]':'border-[#D7C8A9] text-[#333A31]')}>{count?'✓':'+'}</span>
            </button>;
          })}
        </div>
        {!matches.length&&<p className="text-center py-8 text-sm text-[#806A47]">{loaded?'לא נמצאו מתכונים. נסי לשנות את החיפוש או הקטגוריה.':'טוען מתכונים…'}</p>}
        {pageCount>1&&<div className="flex items-center justify-between gap-2 mt-4" aria-label="עמודי מתכונים">
          <button type="button" className={buttonStyle} disabled={!visiblePage} onClick={()=>setPage(visiblePage-1)}>הקודם</button>
          <span className="text-xs text-[#806A47]">עמוד {visiblePage+1} מתוך {pageCount}</span>
          <button type="button" className={buttonStyle} disabled={visiblePage+1>=pageCount} onClick={()=>setPage(visiblePage+1)}>הבא</button>
        </div>}
        <button type="button" className="lg:hidden mt-4 w-full min-h-[48px] bg-[#333A31] text-white" onClick={()=>{setMobileView('groceries');document.getElementById('shopping-mobile-tabs')?.scrollIntoView({block:'start'})}}>לרשימת המצרכים ({totals.length})</button>
      </section>

      <div className={(mobileView==='groceries'?'block':'hidden lg:block')+' min-w-0 space-y-4'}>
        <section className="bg-white border border-[#D7C8A9] p-4 md:p-6" aria-labelledby="selected-shopping-recipes">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 id="selected-shopping-recipes" className="serif text-2xl text-[#333A31]">המתכונים שבחרת</h2>
            <span className="text-sm text-[#806A47]">{counts.size} מתכונים</span>
          </div>
          {counts.size===0?<p className="text-sm text-[#806A47] py-3">עדיין לא בחרת מתכונים לרשימה.</p>:<ul className="divide-y divide-[#E9E3D8]">
            {[...counts].map(([id,count])=>{
              const recipe=byId.get(id);
              const title=recipe?.he?.title || (loaded?'מתכון לא זמין כרגע':'טוען מתכון…');
              return <li key={id} className="flex gap-2 items-center justify-between py-2">
                <span className="flex-1 min-w-0 text-sm break-words">{title}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" aria-label={'הפחתת כמות של '+title} className="min-w-[44px] min-h-[44px] border border-[#E9E3D8] text-[#98594B]" onClick={()=>removeOne(id)}>−</button>
                  <span aria-label={'כמות '+count} className="min-w-[24px] text-center text-sm tabular-nums">{count}</span>
                  <button type="button" aria-label={'הגדלת כמות של '+title} disabled={!recipe} className="min-w-[44px] min-h-[44px] border border-[#E9E3D8] text-[#333A31] disabled:opacity-40" onClick={()=>add(id)}>+</button>
                </div>
              </li>;
            })}
          </ul>}
          {counts.size>0 && <p className="text-xs text-[#806A47] mt-3">1 = כמות המתכון המקורית</p>}
        </section>
        <section className="bg-white border border-[#D7C8A9] p-4 md:p-6" aria-labelledby="shopping-ingredients">
          <div className="flex gap-3 items-center justify-between mb-3"><h2 id="shopping-ingredients" className="serif text-2xl text-[#333A31]">מצרכים לקנייה</h2><span className="text-sm text-[#806A47]" aria-live="polite">{purchased} / {totals.length}</span></div>
          <div className="h-1 bg-[#E9E3D8] mb-4"><div className="h-full bg-[#58664E]" style={{width:totals.length?`${100*purchased/totals.length}%`:'0%'}}/></div>
          {totals.length===0?<p className="py-8 text-center text-[#806A47]">{!loaded?'טוען את המצרכים…':'המצרכים של המתכונים שתבחרי יופיעו כאן.'}</p>:totals.map(([key,item])=><label key={key} className="flex gap-3 items-center min-h-[48px] py-3 border-b border-[#E9E3D8] cursor-pointer"><input type="checkbox" className="w-5 h-5 shrink-0 accent-[#333A31]" checked={state.checked.includes(key)} onChange={e=>save({...state,checked:e.target.checked?[...state.checked,key]:state.checked.filter(x=>x!==key)})}/><span className={'flex-1 min-w-0 break-words '+(state.checked.includes(key)?'line-through opacity-50':'')}>{item.name}</span><strong className="text-sm text-left">{Math.round(item.amount*100)/100} {UNITS[item.unit]?.[language]||item.unit}</strong></label>)}
          {totals.length>0&&<p className="text-xs text-[#806A47] mt-4">מצרכים בעלי שם ויחידה זהים מאוחדים אוטומטית.</p>}
        </section>
      </div>
    </div>
  </section>;
}
