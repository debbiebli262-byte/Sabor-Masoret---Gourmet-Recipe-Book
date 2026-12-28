import React, { useEffect, useMemo, useState } from 'react';
import { Category, Language, Recipe } from '../types';
import { recipeContent, locale, direction, selectText, normalizeSearch } from '../services/localization';
import { categoryLabel } from '../constants';
import { blankShopping, updateRecipeItems, useShoppingState, shoppingVariantKey } from '../services/shopping';
import GroceryChecklist from './GroceryChecklist';

const PAGE_SIZE = 8;
const ALL = '__all__';
const UNCATEGORIZED = '__uncategorized__';
const NO_VARIANTS:Record<string,string>={};
const buttonStyle = 'min-h-[44px] border border-[#D7C8A9] px-3 text-sm disabled:opacity-40';

export default function ShoppingList({ recipes, categories, loaded, onClose, language=Language.HE, variantVersions=NO_VARIANTS }: {
  recipes: Recipe[]; variantVersions?:Record<string,string>; categories: Category[]; loaded: boolean; onClose: () => void; language?: Language;
}) {
  const {state,change,storageError} = useShoppingState();const loc=(he:string,es:string)=>selectText(language,he,es);
  useEffect(()=>{if(!loaded||!state.initialized||!state.recipeIds.length)return;const updated=updateRecipeItems(state,state.recipeIds,recipes);const lookup=new Map(updated.items.map(i=>[i.id,i]));const next=state.items.map(i=>{const n=lookup.get(i.id);return n&&i.source==='recipe'?{...i,nameEs:n.nameEs,quantityEs:n.quantityEs,baseName:n.baseName}:i});if(JSON.stringify(next)!==JSON.stringify(state.items))change(current=>({...current,items:current.items.map(i=>{const n=lookup.get(i.id);return n&&i.source==='recipe'?{...i,nameEs:n.nameEs,quantityEs:n.quantityEs,baseName:n.baseName}:i})}));},[loaded,recipes,state.recipeIds,state.initialized]);
  const selectedVariantKey=shoppingVariantKey(state.recipeIds,variantVersions);
  useEffect(()=>{
    if(!loaded||!state.recipeIds.every(id=>recipes.some(r=>r.id===id))||(state.variantKey||'')===selectedVariantKey)return;
    change(current=>({...updateRecipeItems(current,current.recipeIds,recipes),variantKey:shoppingVariantKey(current.recipeIds,variantVersions)}));
  },[loaded,recipes,state.recipeIds,state.variantKey,selectedVariantKey,variantVersions]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const [page, setPage] = useState(0);
  const [mobileView, setMobileView] = useState<'recipes' | 'groceries'>(()=>state.items.some(i=>!i.removed)?'groceries':'recipes');
  useEffect(()=>{
    if (loaded && !state.initialized && state.recipeIds.every(id=>recipes.some(r=>r.id===id))) change(current=>current.initialized?current:updateRecipeItems(current,current.recipeIds,recipes));
  },[loaded,state.initialized,recipes]);
  const setRecipes = (recipeIds: string[]) => {
    if(recipeIds.some(id=>!recipes.some(r=>r.id===id))) {
      alert(loc("חלק מהמתכונים שנבחרו עדיין לא זמינים. המתיני לטעינה או הסירי את המתכון שאינו זמין כדי לעדכן את הרשימה.","Algunas recetas seleccionadas todavía no están disponibles. Esperá a que carguen o quitá la receta no disponible."));
      return;
    }
    change(current=>({...updateRecipeItems(current,recipeIds,recipes),variantKey:shoppingVariantKey(recipeIds,variantVersions)}));
  };
  const totals = state.items.filter(i=>!i.removed);
  const byId = useMemo(() => new Map(recipes.map(r => [r.id, r])), [recipes]);
  const categoryNames = useMemo(() => new Map(categories.map(c => [c.id, categoryLabel(c,language)])), [categories,language]);
  const categoryFor = (r: Recipe) => r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED;
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    state.recipeIds.forEach(id => map.set(id, (map.get(id) || 0) + 1));
    return map;
  }, [state.recipeIds]);
  const choices = useMemo(() => {
    const used = new Set(recipes.map(r => r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED));
    return [{ id: ALL, he: loc('כל הקטגוריות','Todas las categorías') }, ...categories.filter(c => used.has(c.id)).sort((a,b) => categoryLabel(a,language).localeCompare(categoryLabel(b,language),locale(language))), ...(used.has(UNCATEGORIZED) ? [{ id: UNCATEGORIZED, he: loc('ללא קטגוריה','Sin categoría') }] : [])];
  }, [categories, recipes, categoryNames,language]);
  const activeCategory = choices.some(c => c.id === category) ? category : ALL;
  const matches = useMemo(() => {
    const query = normalizeSearch(search.trim());
    return recipes.filter(r => {
      const id = r.categoryId && categoryNames.has(r.categoryId) ? r.categoryId : UNCATEGORIZED;
      return (activeCategory === ALL || activeCategory === id) && normalizeSearch(recipeContent(r,language).title||'').includes(query);
    }).sort((a,b) => recipeContent(a,language).title.localeCompare(recipeContent(b,language).title,locale(language)));
  }, [recipes, search, activeCategory, categoryNames,language]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const visiblePage = Math.min(page, pageCount - 1);
  const add = (id: string) => {
    if (!byId.has(id)) return;
    setRecipes([...state.recipeIds, id]);
  };
  const removeOne = (id: string) => {
    const next = [...state.recipeIds];
    const index = next.indexOf(id);
    if (index !== -1) { next.splice(index, 1); setRecipes(next); }
  };

  return <section className="max-w-6xl mx-auto pb-16" dir={direction(language)}>
    <header className="text-center py-4 md:py-8">
      <h1 className="serif text-4xl md:text-5xl text-[#333A31] my-3">{loc("רשימת הקניות שלי","Mi lista de compras")}</h1>
      <div className="flourish-line !my-4"/>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D7C8A9] pb-4 mb-4">
      <button onClick={onClose} className={buttonStyle}>{loc("חזרה לספר המתכונים","Volver al recetario")}</button>
      <span role="status" className="text-xs text-[#58664E]">{storageError?loc("השמירה המקומית נכשלה — נסי שוב לפני יציאה","No se pudo guardar en este dispositivo. Intentá de nuevo antes de salir."):loc("נשמר במכשיר זה","Guardado en este dispositivo")}</span>
      <button disabled={!state.recipeIds.length&&!state.items.length} className={buttonStyle+' text-[#98594B]'} onClick={()=>{if(confirm(loc("ליצור רשימה חדשה? המתכונים שנבחרו, המוצרים והסימונים ברשימה הנוכחית יימחקו מהמכשיר הזה.","¿Crear una lista nueva? Se quitarán de este dispositivo las recetas, los productos y las marcas de la lista actual.")))change(()=>blankShopping())}}>{loc("רשימה חדשה","Lista nueva")}</button>
    </div>
    <nav id="shopping-mobile-tabs" className="grid grid-cols-2 gap-1 border border-[#D7C8A9] p-1 mb-4 lg:hidden bg-[#F5F5F0]" aria-label={loc("תצוגת רשימת הקניות","Vista de la lista de compras")}>
      <button type="button" aria-pressed={mobileView==='recipes'} onClick={()=>setMobileView('recipes')} className={'min-h-[46px] px-2 text-sm '+(mobileView==='recipes'?'bg-[#333A31] text-white':'text-[#333A31]')}>{loc("בחירת מתכונים","Elegir recetas")} ({counts.size})</button>
      <button type="button" aria-pressed={mobileView==='groceries'} onClick={()=>setMobileView('groceries')} className={'min-h-[46px] px-2 text-sm '+(mobileView==='groceries'?'bg-[#333A31] text-white':'text-[#333A31]')}>{loc("רשימת מצרכים","Lista de ingredientes")} ({totals.length})</button>
    </nav>
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5 items-start">
      <section className={(mobileView==='recipes'?'block':'hidden lg:block')+' bg-white border border-[#D7C8A9] p-4 md:p-6 min-w-0'} aria-labelledby="choose-shopping-recipes">
        <div className="flex flex-wrap justify-between items-baseline gap-2 mb-4">
          <h2 id="choose-shopping-recipes" className="serif text-2xl text-[#333A31]">{loc("בחרי מתכונים","Elegí recetas")}</h2>
          <span className="text-sm text-[#806A47]" aria-live="polite">{counts.size} {loc("נבחרו","elegidas")}</span>
        </div>
        <label className="block text-sm text-[#806A47] mb-1" htmlFor="shopping-recipe-search">{loc("חיפוש מתכון","Buscar receta")}</label>
        <input id="shopping-recipe-search" type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}} placeholder={loc("חיפוש לפי שם מתכון…","Buscá por nombre…")} className="w-full min-h-[48px] border border-[#D7C8A9] bg-[#F5F5F0] p-3 text-base"/>
        <label className="block text-sm text-[#806A47] mt-3 mb-1" htmlFor="shopping-category">{loc("קטגוריה","Categoría")}</label>
        <select id="shopping-category" value={activeCategory} onChange={e=>{setCategory(e.target.value);setPage(0)}} className="w-full min-h-[48px] border border-[#D7C8A9] bg-[#F5F5F0] p-3 text-base">
          {choices.map(c=><option key={c.id} value={c.id}>{categoryLabel(c,language)}</option>)}
        </select>
        <div className="flex justify-between items-center gap-2 my-3 text-xs text-[#806A47]">
          <span aria-live="polite">{loaded ? `${matches.length} ${loc("מתכונים","recetas")}` : 'טוען מתכונים…'}</span>
          {(search || activeCategory!==ALL)&&<button type="button" onClick={()=>{setSearch('');setCategory(ALL);setPage(0)}} className="min-h-[44px] underline">{loc("ניקוי סינון","Quitar filtros")}</button>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
          {matches.slice(visiblePage*PAGE_SIZE,(visiblePage+1)*PAGE_SIZE).map(r=>{
            const count=counts.get(r.id)||0;
            return <button key={r.id} type="button" aria-label={count? 'הפחתת כמות של '+recipeContent(r,language).title+' (נבחר '+count+')' : 'הוספת '+recipeContent(r,language).title+' לרשימת הקניות'} aria-pressed={count>0} onClick={()=>{if(!count)add(r.id);else removeOne(r.id)}} className={'w-full min-w-0 flex items-center gap-3 p-2 text-start border min-h-[78px] '+(count?'bg-[#EEF0E8] border-[#87957D]':'bg-[#FAF9F6] border-[#E3D9C6] hover:border-[#806A47]')}>
              {r.image?<img src={r.image} alt="" loading="lazy" className="w-[68px] h-[68px] object-cover shrink-0"/>:<div aria-hidden="true" className="w-[68px] h-[68px] bg-[#F0ECE3] flex items-center justify-center shrink-0 text-xl text-[#806A47]">🍴</div>}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium leading-snug break-words">{recipeContent(r,language).title}{variantVersions[r.id]&&<span className="block text-xs text-[#806A47]">{loc('גרסה כשרה','Versión kasher')}</span>}</p>
                <p className="text-xs text-[#806A47] mt-1 break-words">{categoryNames.get(categoryFor(r))||loc("ללא קטגוריה","Sin categoría")}</p>
              </div>
              <span aria-hidden="true" className={'w-8 h-8 flex items-center justify-center shrink-0 border text-lg '+(count?'bg-[#333A31] text-white border-[#333A31]':'border-[#D7C8A9] text-[#333A31]')}>{count?'✓':'+'}</span>
            </button>;
          })}
        </div>
        {!matches.length&&<p className="text-center py-8 text-sm text-[#806A47]">{loaded?loc("לא נמצאו מתכונים. נסי לשנות את החיפוש או הקטגוריה.","No hay recetas. Probá otro nombre o categoría."):loc("טוען מתכונים…","Cargando recetas…")}</p>}
        {pageCount>1&&<div className="flex items-center justify-between gap-2 mt-4" aria-label={loc("עמודי מתכונים","Páginas de recetas")}>
          <button type="button" className={buttonStyle} disabled={!visiblePage} onClick={()=>setPage(visiblePage-1)}>{loc("הקודם","Anterior")}</button>
          <span className="text-xs text-[#806A47]">{loc("עמוד","Página")} {visiblePage+1} {loc("מתוך","de")} {pageCount}</span>
          <button type="button" className={buttonStyle} disabled={visiblePage+1>=pageCount} onClick={()=>setPage(visiblePage+1)}>{loc("הבא","Siguiente")}</button>
        </div>}
        <section className="mt-5 pt-4 border-t border-[#D7C8A9]" aria-labelledby="selected-shopping-recipes">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 id="selected-shopping-recipes" className="serif text-2xl text-[#333A31]">{loc("המתכונים שבחרת","Recetas elegidas")}</h2>
            <span className="text-sm text-[#806A47]">{counts.size} {loc("מתכונים","recetas")}</span>
          </div>
          {counts.size===0?<p className="text-sm text-[#806A47] py-3">{loc("עדיין לא בחרת מתכונים לרשימה.","Todavía no elegiste recetas.")}</p>:<ul className="divide-y divide-[#E9E3D8]">
            {[...counts].map(([id,count])=>{
              const recipe=byId.get(id);
              const title=recipe?recipeContent(recipe,language).title+(variantVersions[id]?loc(' · גרסה כשרה',' · Versión kasher'):''):loc(loaded?'מתכון לא זמין כרגע':'טוען מתכון…',loaded?'Receta no disponible':'Cargando receta…');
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
          {loaded&&state.recipeIds.some(id=>!byId.has(id))&&<button type="button" className={buttonStyle+' text-[#98594B] mt-2'} onClick={()=>setRecipes(state.recipeIds.filter(id=>byId.has(id)))}>{loc("הסרת מתכונים לא זמינים","Quitar recetas no disponibles")}</button>}
          {counts.size>0 && <p className="text-xs text-[#806A47] mt-3">{loc("1 = כמות המתכון המקורית. מוצרים זהים ביחידות תואמות מתאחדים; שינוי כמות המתכון מעדכן את הכמות ומאפס סימון עבור מצרך שהשתנה.","1 = cantidad original de la receta. Los ingredientes iguales con unidades compatibles se agrupan; si modificás la cantidad, se actualiza y se desmarca el ingrediente cambiado.")}</p>}
        </section>
        <button type="button" className="lg:hidden mt-4 w-full min-h-[48px] bg-[#333A31] text-white" onClick={()=>{setMobileView('groceries');document.getElementById('shopping-mobile-tabs')?.scrollIntoView({block:'start'})}}>{loc("לרשימת המצרכים","Ver ingredientes")} ({totals.length})</button>
      </section>

      <div className={(mobileView==='groceries'?'block':'hidden lg:block')+' min-w-0 space-y-4'}>
        {!state.initialized&&loaded&&<p className="text-sm text-[#98594B] bg-[#FAF9F6] p-3 border border-[#D7C8A9]">{loc("חלק מהמתכונים של הרשימה הישנה לא זמינים. בדקי את המתכונים שנבחרו כדי להשלים את הטעינה.","Algunas recetas de la lista anterior no están disponibles. Revisá las recetas elegidas para terminar de cargarla.")}</p>}
        <GroceryChecklist language={language} state={state} change={change} storageError={storageError} loading={!state.initialized&&!loaded}/>

      </div>
    </div>
  </section>;
}

