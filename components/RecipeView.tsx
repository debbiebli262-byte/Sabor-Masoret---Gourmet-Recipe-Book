import { recipeContent, hasTranslation, selectText } from '../services/localization';

import { NUTRITION_ENABLED } from '../features';
import React, { useEffect, useState } from 'react';
import { Recipe, Language, RecipeContent, Unit } from '../types';
import { UI_STRINGS, formatIngredientQuantity } from '../constants';
import { ingredientGroups, preparationGroups } from '../services/ingredientGroups';
import { generateRecipeImage } from '../services/geminiService';
import { auth, db } from '../firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { availableKosherVariant, contentForVariant, forVariantPrinting } from '../services/kosherVariants';
import { printCookbook } from '../services/printCookbook';


/* Approximate generic food energy (kcal/100g); household weights are estimates.
   Exact-name matching deliberately leaves ambiguous ingredients unresolved. */
const energyFoods: Array<[string, number, number?, number?]> = [
 ['שמן זית|שמן קנולה|שמן חמניות|שמן צמחי|שמן',884,216],
 ['חמאה',717,227],['קמח|קמח לבן|קמח חיטה',364,125],['קמח מלא',340,120],
 ['סוכר|סוכר לבן',387,200],['סוכר חום',380,200],['אבקת סוכר',389,120],
 ['ביצה|ביצים',143,243,50],['חלב|חלב 3%|חלב 3 אחוז',61,245],
 ['מים',0,240],['מלח|מלח דק',0,288],['פלפל שחור',251,110],
 ['אורז|אורז לבן|אורז יבש',365,185],['אורז מבושל|אורז לבן מבושל',130,158],
 ['פסטה יבשה|ספגטי יבש',371,100],['פסטה מבושלת',158,140],
 ['עדשים יבשות|עדשים אדומות יבשות',352,192],['עדשים מבושלות',116,198],
 ['חומוס מבושל|גרגירי חומוס מבושלים',164,164],['גרגירי חומוס יבשים',378,200],
 ['עגבניה|עגבנייה|עגבניות',18,180,123],['מלפפון|מלפפונים',15,104,150],
 ['בצל|בצל לבן|בצלים',40,160,110],['שום|שיני שום|שן שום',149,136,3],
 ['גזר|גזרים',41,128,61],['תפוח אדמה|תפוחי אדמה',77,150,173],
 ['בטטה|בטטות',86,133,130],['קישוא|קישואים',17,124,196],
 ['חציל|חצילים',25,82,300],['פלפל אדום|גמבה',31,149,119],
 ['אבוקדו',160,150,150],['לימון|לימונים',29,150,58],['מיץ לימון',22,244],
 ['פטרוזיליה',36,60],['כוסברה',23,16],['תרד',23,30],
 ['טחינה גולמית',595,240],['דבש',304,339],['סילאן',310,320],
 ['שיבולת שועל|קוואקר',379,81],['קקאו|אבקת קקאו',228,86],
 ['שוקולד מריר',598],['אגוזי מלך',654,117],['שקדים',579,143],
 ['שומשום',573,144],['קינואה יבשה',368,170],['קינואה מבושלת',120,185],
 ['טופו|טופו קשה',144,248],['גבינת פרמזן|פרמזן',431,100],
 ['גבינה בולגרית|פטה',265,150],['גבינת מוצרלה|מוצרלה',280,112],
 ['יוגורט טבעי',61,245],['שמנת מתוקה 38%',360,238],
 ['אבקת אפייה',53,192],['סודה לשתייה',0,220],['שמרים יבשים',325,144],
 ['תפוח|תפוחים',52,125,182],['בננה|בננות',89,150,118],
 ['תותים',32,152],['אוכמניות',57,148],['צימוקים',299,145],
 ['פירורי לחם',395,108],['קורנפלור',381,128]
];
const energyFor = (ing: RecipeContent['ingredients'][number]): number | null => {
 const name = String(ing.name||'').trim().replace(/[״"]/g,'').replace(/\s+/g,' ');
 const clean=name.replace(/\s*\([^)]*\)\s*$/,'').trim();
 const food = energyFoods.find(f => f[0].split('|').includes(clean));
 if (!food || !Number.isFinite(ing.amount) || ing.amount <= 0) return null;
 const [, kcal, cup, piece] = food;
 if (kcal === 0) return 0;
 const factors: Record<string,number | undefined> = {gram:1,kg:1000,cup, tbsp:cup===undefined?undefined:cup/16,tsp:cup===undefined?undefined:cup/48,ml:cup===undefined?undefined:cup/240,liters:cup===undefined?undefined:cup*1000/240,units:piece};
 const factor = factors[ing.unit];
 return factor===undefined ? null : ing.amount*factor*kcal/100;
};
const NutritionPanel: React.FC<{ingredients:RecipeContent['ingredients'];scale:number;canEdit:boolean;recipe:Recipe}> = ({ingredients,scale,canEdit,recipe}) => {
 const [servings,setServings] = useState('1');
 const [kinderVariant,setKinderVariant]=useState<'finger'|'cards'>('finger');
 const isKinderIceCream=/גליד[הת].*קינדר|קינדר.*גליד[הת]/.test(recipe.he.title);
 const kinderEstimate=(ing:RecipeContent['ingredients'][number]):number|null=>{
  if(!isKinderIceCream||!Number.isFinite(ing.amount)||ing.amount<=0)return null;
  const name=ing.name.trim().replace(/\s+/g,' ');
  if(ing.unit==='tbsp'&&/^(אינסטנט פודינג וניל|פודינג וניל אינסטנט)$/.test(name))return 37.5*ing.amount;
  if(ing.unit!=='units')return null;
  if(/^מעדן פרו וניל 20 גרם חלבון$/.test(name))return 130*ing.amount;
  if(/^משקה חלבון וניל 25 גרם חלבון ללא סוכר$/.test(name))return 140*ing.amount;
  if(/^קינדר קארדס\s*(?:או|\/)\s*אצבעות? קינדר$/.test(name))return (kinderVariant==='cards'?132:71)*ing.amount;
  if(/^אצבעות? קינדר$/.test(name))return 71*ing.amount;
  if(name==='קינדר קארדס')return 132*ing.amount;
  return null;
 };
 const hasKinderChoice=isKinderIceCream&&ingredients.some(i=>i.unit==='units'&&/^קינדר קארדס\s*(?:או|\/)\s*אצבעות? קינדר$/.test(i.name.trim().replace(/\s+/g,' ')));
 const signature=JSON.stringify(ingredients.map(({name,amount,unit})=>({name,amount,unit})));
 const cacheKey='sabor-nutrition-v3:'+signature;
 const saved=(recipe as Recipe & {nutrition?:{signature:string;values:Record<number,number>}}).nutrition;
 const persisted=saved?.signature===signature?saved.values:undefined;
 const [extra,setExtra]=useState<Record<number,number>>({});
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  setExtra({});setStatus('');setBusy(false);
  let initial:Record<number,number>={};
  try{const cached=localStorage.getItem(cacheKey);if(cached){const parsed=JSON.parse(cached);if(parsed&&typeof parsed==='object')initial=parsed;}}catch{}
  initial={...initial,...persisted};
  setExtra(initial);
  const missing=ingredients.map((ing,index)=>({ing,index})).filter(({ing,index})=>kinderEstimate(ing)===null&&energyFor(ing)===null&&initial[index]===undefined&&Number.isFinite(ing.amount)&&ing.amount>0);
  if(canEdit&&Object.keys(initial).length&&!persisted)updateDoc(doc(db,'recipes',recipe.id),{nutrition:{signature,values:initial}}).catch(()=>{});
  if(!missing.length||!canEdit||!auth.currentUser)return ()=>{active=false};
  const controller=new AbortController();
  setBusy(true);
  (async()=>{
   try{
    const token=await auth.currentUser!.getIdToken();
    const response=await fetch('/api/recipe-ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'nutrition',ingredients:missing.map(({ing:{name,amount,unit}})=>({name,amount,unit}))}),signal:controller.signal});
    const data=await response.json();
    if(!response.ok||!Array.isArray(data.values)||data.values.length!==missing.length)throw new Error(data.error||'החישוב נכשל');
    const result:Record<number,number>={...initial};
    missing.forEach(({index},i)=>{const v=data.values[i];if(typeof v==='number'&&Number.isFinite(v)&&v>=0)result[index]=v;});
    if(active){setExtra(result);if(Object.keys(result).length){try{localStorage.setItem(cacheKey,JSON.stringify(result))}catch{}try{await updateDoc(doc(db,'recipes',recipe.id),{nutrition:{signature,values:result}})}catch{if(active)setStatus('החישוב התקבל אך לא נשמר בענן.')}}}
   }catch(e){if(active)setStatus(e instanceof Error?e.message:'לא ניתן להשלים את החישוב');}
   finally{if(active)setBusy(false);}
  })();
  return ()=>{active=false;controller.abort();};
 },[signature,canEdit,retry,recipe.id]);
 const rows = ingredients.map((ing,index)=>({ing,energy:kinderEstimate(ing)??energyFor(ing)??persisted?.[index]??extra[index]??null}));
 const known = rows.filter(r=>r.energy!==null);
 const unknown = rows.length-known.length;
 const total = known.reduce((s,r)=>s+(r.energy??0),0)*scale;
 const n = Number(servings);
 const valid = Number.isFinite(n)&&n>0;
 const fmt = (v:number)=>Math.round(v).toLocaleString('he-IL');
 return <section dir="rtl" aria-label="הערכת קלוריות" className="mb-10 border border-[#D7C8A9] bg-[#FAF9F6] p-5 md:p-8">
   <div className="text-center mb-5"><span className="text-[10px] tracking-[0.25em] text-[#806A47] uppercase">SABOR &amp; MASORET · NUTRITION</span><h2 className="serif text-2xl text-[#333A31] mt-2">קלוריות במתכון</h2></div>
   <div className="grid grid-cols-2 divide-x divide-x-reverse divide-[#D7C8A9] text-center py-4 bg-white border border-[#D7C8A9]/50">
     <div className="px-2"><div className="text-xs text-[#806A47]">{unknown?'סכום רכיבים מזוהים':'כל הכמות הנבחרת'}</div><div className="serif text-3xl md:text-4xl text-[#333A31] my-2">{known.length?'≈ '+fmt(total):'—'}</div><div className="text-xs">קק״ל</div></div>
     <div className="px-2"><div className="text-xs text-[#806A47]">למנה</div><div className="serif text-3xl md:text-4xl text-[#333A31] my-2">{valid&&known.length&&!unknown?'≈ '+fmt(total/n):'—'}</div><div className="text-xs">קק״ל</div></div>
   </div>
   {hasKinderChoice&&<label className="flex flex-wrap items-center justify-center gap-2 text-sm mt-4">סוג קינדר <select value={kinderVariant} onChange={e=>setKinderVariant(e.target.value==='cards'?'cards':'finger')} className="bg-white border border-[#D7C8A9] p-2"><option value="finger">אצבע קינדר (12.5 גרם)</option><option value="cards">קינדר קארדס (25.6 גרם)</option></select></label>}
   {isKinderIceCream&&<p className="text-xs text-[#806A47] text-center mt-3">אומדן לפי מעדן 200 גרם, משקה 350 מ״ל ופודינג 20 גרם לשתי כפות; יש לבדוק את תוויות המוצרים בפועל.</p>}
   <label className="flex flex-wrap items-center justify-center gap-2 text-sm mt-4">מספר מנות בכמות הנבחרת <input type="number" min="1" step="1" value={servings} onChange={e=>setServings(e.target.value)} placeholder="למשל 4" className="w-24 bg-white border border-[#D7C8A9] p-2 text-center" /></label>
   {busy&&<p role="status" className="text-center text-sm text-[#806A47] mt-4">משלים אומדנים לרכיבים נוספים…</p>}
   {status&&<div role="status" className="text-center text-sm mt-4"><p>{status}</p><button type="button" className="underline" onClick={()=>setRetry(v=>v+1)}>נסה שוב</button></div>}
   {unknown>0&&canEdit&&!busy&&<button type="button" className="block mx-auto mt-3 border border-[#806A47] px-4 py-2 text-sm" onClick={()=>setRetry(v=>v+1)}>השלמת חישוב קלוריות</button>}
   {unknown>0&&!canEdit&&<p className="text-xs text-center mt-3">להשלמת רכיבים לא מזוהים יש להתחבר עם הרשאת עריכה.</p>}
   {unknown>0&&<p className="text-sm text-[#806A47] mt-4 text-center" role="status">חישוב חלקי: {unknown} רכיבים ללא אומדן. הסכום אינו סך הקלוריות במתכון.</p>}
   <details open className="mt-5 border-t border-[#D7C8A9] pt-4"><summary className="cursor-pointer font-medium text-[#333A31]">פירוט לפי רכיבים ({rows.length})</summary>
    <div className="mt-3 space-y-3">{rows.map(({ing,energy},idx)=><div key={idx} className="text-sm"><div className="flex justify-between gap-3"><span>{ing.name}{formatIngredientQuantity(ing,Language.HE,scale) && ' · '+formatIngredientQuantity(ing,Language.HE,scale)}</span><span className="shrink-0 text-[#806A47]">{energy===null?'לא חושב':'≈ '+fmt(energy*scale)+' קק״ל'}</span></div>{energy!==null&&total>0&&<div className="h-1 bg-[#EAE5DA] mt-2"><div className="h-full bg-[#8B967F]" style={{width:Math.min(100,energy*scale/total*100)+'%'}}/></div>}</div>)}</div>
   </details>
   <p className="text-xs text-[#806A47] leading-relaxed mt-5">אומדן לפי ערכים כלליים, משקלי מידה מקובלים ובמידת הצורך AI; לא לפי תווית המוצר. גודל רכיבים, מותגים ושיטת הכנה עשויים לשנות את התוצאה. החישוב מתעדכן עם שינוי הכמות.</p>
 </section>;
};

interface Props {
  recipe: Recipe;
  canEdit: boolean;
  language: Language;
  onUpdate: (updated: Recipe) => void;
  onEdit: () => void;
  onDelete: () => void;
  kosher?: boolean;
  onVariantChange?: (kosher:boolean) => void;
  onEditKosher?: () => void;
  onAddToShopping?: () => void;
}

const RecipeView: React.FC<Props> = ({ recipe, language, onUpdate, onEdit, onDelete, canEdit, kosher=false, onVariantChange, onEditKosher, onAddToShopping }) => {
  const t = UI_STRINGS[language];const loc=(he:string,es:string)=>selectText(language,he,es);


  const [cooking,setCooking]=useState(false);
  const [checked,setChecked]=useState<string[]>([]);
  const [stepIndex,setStepIndex]=useState(0);
  const [minutes,setMinutes]=useState(5);
  const [deadline,setDeadline]=useState(0);
  const [remaining,setRemaining]=useState(0);
  const available=availableKosherVariant(recipe);const activeKosher=!!(kosher&&available);
  const displayed=contentForVariant(recipe,activeKosher);
  const comparison=available?recipeContent(contentForVariant(recipe,!activeKosher),language):null;
  const otherIngredients=new Map(comparison?.ingredients.map(i=>[i.id,i])||[]);
  const changedIngredient=(ing:RecipeContent['ingredients'][number])=>{const other=otherIngredients.get(ing.id);return !!available&&(!other||other.name!==ing.name||(other.unit==='kg'?other.amount*1000:other.amount)!==(ing.unit==='kg'?ing.amount*1000:ing.amount)||(other.unit==='kg'?'gram':other.unit)!==(ing.unit==='kg'?'gram':ing.unit))};
  const currentContent=recipeContent(displayed,language);const content={...currentContent,ingredients:(currentContent.ingredients||[]).map(i=>i.unit==='gram'&&i.amount>=1000?{...i,amount:i.amount/1000,unit:'kg' as Unit}:i)};
  useEffect(()=>{setCooking(false);setChecked([]);setStepIndex(0);setDeadline(0);setRemaining(0)},[recipe.id,language,activeKosher]);
  useEffect(()=>{if(!deadline)return;const tick=()=>{const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));setRemaining(left);if(!left)setDeadline(0)};tick();const id=window.setInterval(tick,250);return()=>clearInterval(id)},[deadline]);
  useEffect(()=>{if(!cooking)return;let lock:any;let active=true;const acquire=async()=>{try{if(document.visibilityState==='visible'){const next=await (navigator as any).wakeLock?.request('screen');if(active)lock=next;else await next?.release()}}catch{}};acquire();document.addEventListener('visibilitychange',acquire);return()=>{active=false;document.removeEventListener('visibilitychange',acquire);lock?.release().catch(()=>{})}},[cooking]);

  const [isGeneratingImg, setIsGeneratingImg] = useState(false);
  const [scale, setScale] = useState<number>(1);

  const handleAiGen = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!content || !canEdit) return;
    setIsGeneratingImg(true);
    try {
      const url = await generateRecipeImage(`${content.title} ${content.description}`);
      if (url) {
        onUpdate({ ...recipe, image: url });
      }
    } catch (err) {
      console.error("AI Image Generation failed:", err);
    } finally {
      setIsGeneratingImg(false);
    }
  };

  if (!content) {
    return (
      <div className="flex flex-col items-center justify-center py-40">
        <div className="w-8 h-8 border-[1px] border-[#1C1C1C] border-t-transparent rounded-full animate-spin mb-6"></div>
      </div>
    );
  }

  const groupedIngredients = ingredientGroups(content.ingredients || []);

  const groupedInstructions = preparationGroups(content.instructions || []);

  const activeGroup = groupedInstructions.find(g=>stepIndex>=g.start && stepIndex<g.start+g.items.length);
  const generalGroup = (name:string)=>['כללי','General','Général'].includes(name);
  return (
    <div id={`recipe-${recipe.id}`} className="recipe-detail max-w-5xl mx-auto bg-white shadow-[0_40px_100px_rgba(0,0,0,0.05)] border-[0.5px] border-[#1C1C1C]/5 mb-16 overflow-hidden animate-in fade-in slide-in-from-bottom-12 duration-1000 will-change-transform">
      
      {!hasTranslation(displayed,language)&&<div role="status" className="p-3 text-sm bg-[#FAF9F6] border-b border-[#D7C8A9]">{loc("התרגום לעברית ממתין להשלמה. מוצגת גרסת המקור.","La traducción al español está pendiente. Se muestra la versión original.")}</div>}
      {/* Editorial Header Image - Height reduced for PDF efficiency */}
      <div className="relative h-[300px] md:h-[470px] overflow-hidden group/header">
        {recipe.image ? (
          <img 
            src={recipe.image} 
            loading="lazy"
            className="w-full h-full object-cover  transition-all duration-[2s] scale-105 hover:scale-100" 
            alt={content.title} 
          />
        ) : (
          <div className="w-full h-full bg-[#F5F5F0] flex flex-col items-center justify-center">
            {canEdit && <button 
              type="button"
              onClick={handleAiGen} 
              disabled={isGeneratingImg}
              className="text-[#1C1C1C]/30 text-[10px] uppercase tracking-[0.5em] font-bold border-b border-[#1C1C1C]/10 pb-2 hover:text-[#1C1C1C] transition-all"
            >
              {isGeneratingImg ? loc('מייצר...','Generando…') : t.generateImage}
            </button>}
          </div>
        )}
        
        {/* Actions - Floating Bar */}
        {canEdit && <div className="absolute top-3 left-3 md:top-6 md:left-6 flex flex-col gap-3 z-30 print:hidden">
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(); }} 
            className="flex items-center justify-center w-10 h-10 bg-white/90 backdrop-blur-md hover:bg-[#1C1C1C] hover:text-white transition-all duration-500 shadow-xl border border-white/20" 
            aria-label={loc("עריכת המתכון המקורי","Editar receta original")}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
            </svg>
          </button>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(); }} 
            className="flex items-center justify-center w-10 h-10 bg-white/90 backdrop-blur-md hover:bg-red-600 hover:text-white transition-all duration-500 shadow-xl border border-white/20" 
            aria-label={loc("מחיקה","Eliminar")}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>}

        <div className="absolute top-3 right-3 md:top-6 md:right-6 z-30 print:hidden">
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); printCookbook([forVariantPrinting(recipe,activeKosher)], [], false, scale,{language}); }}
            className="bg-[#1C1C1C] text-white px-6 py-3 text-[10px] font-bold uppercase tracking-[0.3em] hover:bg-[#8B7355] transition-all shadow-xl flex items-center gap-2 active:scale-95"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {t.exportPdf}
          </button>
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1C1C]/70 via-transparent to-transparent pointer-events-none"></div>
        
        <div className="absolute bottom-6 left-5 right-5 md:bottom-10 md:left-10 md:right-10 pointer-events-none">
          <span className="text-[9px] uppercase tracking-[0.5em] text-white/70 font-bold mb-2 block">SABOR & MASORET</span>
          <h1 className="serif text-3xl md:text-6xl text-white font-light tracking-tight leading-none">{content.title}</h1>
          <div className="w-16 h-[1px] bg-white/40 mt-4"></div>
        </div>
      </div>

      <div className="detail-body p-8 md:p-12">
        {(available||canEdit&&onEditKosher)&&<div className="max-w-md mx-auto mb-6">
          {available&&<><div role="group" aria-label={loc('בחירת גרסה','Elegir versión')} className="flex border border-[#C4B28A] bg-[#F0ECE2] p-1 rounded-md">
            <button type="button" aria-pressed={!activeKosher} onClick={()=>onVariantChange?.(false)} className={`flex-1 min-h-[44px] rounded px-2 text-sm font-bold ${!activeKosher?'bg-[#6B593F] text-white shadow-sm':'text-[#746348]'}`}>{loc('גרסה מקורית','Versión original')}</button>
            <button type="button" aria-pressed={activeKosher} onClick={()=>onVariantChange?.(true)} className={`flex-1 min-h-[44px] rounded px-2 text-sm font-bold ${activeKosher?'bg-[#6B593F] text-white shadow-sm':'text-[#746348]'}`}>{loc('גרסה כשרה','Versión kasher')}</button>
          </div><p role="status" className="mt-2 text-xs text-[#776D59] text-center">{activeKosher?loc('יש להשתמש במצרכים בעלי הכשר ובכלים מתאימים.','Usá ingredientes con certificación kasher y utensilios adecuados.'):loc('מוצגת הגרסה המקורית.','Se muestra la versión original.')}</p></>}
          {canEdit&&onEditKosher&&<button type="button" onClick={onEditKosher} className="block mx-auto mt-3 underline text-sm text-[#806A47] min-h-[44px] print:hidden">{available?loc('עריכת גרסה כשרה','Editar versión kasher'):loc('הוספת גרסה כשרה','Agregar versión kasher')}</button>}
        </div>}
        <div className="flex flex-wrap justify-center gap-3 mb-6 print:hidden"><button className="border border-[#A68C58] px-4 py-2 text-sm" onClick={()=>setCooking(v=>!v)}>{loc("מצב בישול","Modo cocina")}</button>{onAddToShopping&&<button type="button" className="border border-[#A68C58] px-4 py-2 text-sm" onClick={onAddToShopping}>{loc("הוספה לרשימת קניות","Agregar a la lista de compras")}</button>}</div>

        {cooking&&<section role="dialog" aria-label={loc("מצב בישול","Modo cocina")} className="cook-screen fixed inset-0 z-[100] bg-[#FAF9F6] overflow-y-auto p-5 md:p-12"><div className="max-w-3xl mx-auto space-y-6"><div className="flex justify-between items-center"><h2 className="serif text-3xl">{content.title}</h2><button className="border p-2" onClick={()=>setCooking(false)}>{loc("סיום","Cerrar")}</button></div><h3 className="serif text-xl">{loc("מצרכים","Ingredientes")}</h3>{groupedIngredients.map(({name,items},groupIndex)=><div key={groupIndex} className="space-y-2 border border-[#A68C58]/30 p-3">{!generalGroup(name)&&<h4 className="serif text-xl text-[#806A47]">{name}</h4>}{items.map(i=><label className="flex gap-3 border-b py-2 text-lg" key={i.id}><input type="checkbox" checked={checked.includes(i.id)} onChange={e=>setChecked(p=>e.target.checked?[...p,i.id]:p.filter(x=>x!==i.id))}/><span className={checked.includes(i.id)?'line-through opacity-50':''}>{i.name}{formatIngredientQuantity(i,language,scale) && ' · '+formatIngredientQuantity(i,language,scale)}</span></label>)}</div>)}{groupedInstructions.length>1&&<nav aria-label={loc("קבוצות הכנה","Grupos de preparación")} className="flex flex-wrap gap-2">{groupedInstructions.map(g=><button key={g.start} type="button" aria-pressed={activeGroup?.start===g.start} className={activeGroup?.start===g.start?'bg-[#333A31] text-white p-2':'border p-2'} onClick={()=>setStepIndex(g.start)}>{g.name}</button>)}</nav>}<div className="border border-[#A68C58] p-6"><h3 className="text-[#806A47]">{activeGroup&&!generalGroup(activeGroup.name)&&<span className="block serif text-2xl mb-2">{activeGroup.name}</span>}{loc('שלב','Paso')} {activeGroup?stepIndex-activeGroup.start+1:0} {loc('מתוך','de')} {activeGroup?.items.length||0}</h3><p className="text-2xl leading-relaxed my-6 whitespace-pre-wrap">{content.instructions[stepIndex]?.text||loc("אין הוראות הכנה","No hay indicaciones")}</p><div className="flex justify-between"><button disabled={!stepIndex} className="border p-3 disabled:opacity-30" onClick={()=>setStepIndex(i=>i-1)}>{loc("הקודם","Anterior")}</button><button disabled={stepIndex>=content.instructions.length-1} className="bg-[#333A31] text-white p-3 disabled:opacity-30" onClick={()=>setStepIndex(i=>i+1)}>{loc("הבא","Siguiente")}</button></div></div><div className="border p-4 flex flex-wrap items-center gap-3"><label>{loc("דקות","Minutos")} <input type="number" min="1" max="180" value={minutes} onChange={e=>setMinutes(+e.target.value)} className="w-20 border p-2"/></label><button disabled={!Number.isFinite(minutes)||minutes<=0||minutes>180} className="border p-2" onClick={()=>{setRemaining(Math.ceil(minutes*60));setDeadline(Date.now()+minutes*60000)}}>{loc("הפעל טיימר","Iniciar temporizador")}</button><strong className="text-2xl" aria-live={remaining===0?'polite':'off'}>{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</strong><button className="border p-2" onClick={()=>{setDeadline(0);setRemaining(0)}}>{loc("איפוס","Reiniciar")}</button></div><p className="text-xs">{loc("המסך יישאר פעיל במכשירים תומכים כל עוד מצב הבישול פתוח. הטיימר חזותי.","La pantalla seguirá activa en dispositivos compatibles mientras esté abierto el modo cocina. El temporizador es visual.")}</p></div></section>}

        {/* Intro Description & Scaling Controls */}
        <div className="max-w-2xl mx-auto text-center mb-10 space-y-8">
          <p className="serif text-xl italic text-[#1C1C1C]/70 leading-relaxed font-light">
            "{content.description}"
          </p>

          <div className="flex flex-col items-center gap-4 print:hidden">
            <span className="text-[10px] uppercase tracking-[0.3em] text-[#8B7355] font-bold">{t.servings}</span>
            <div className="flex bg-[#F5F5F0] p-1 rounded-full border border-[#1C1C1C]/5 overflow-x-auto max-w-full">
              {[
                { label: t.fifthPortion, value: 0.2, short: '1/5' },
                { label: t.quarterPortion, value: 0.25, short: '1/4' },
                { label: t.halfPortion, value: 0.5, short: '1/2' },
                { label: t.fullPortion, value: 1, short: '1x' },
                { label: t.doublePortion, value: 2, short: 'x2' }
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setScale(opt.value)}
                  className={`px-4 md:px-6 py-2 rounded-full text-[10px] uppercase tracking-widest font-bold transition-all whitespace-nowrap ${scale === opt.value ? 'bg-[#1C1C1C] text-white shadow-lg' : 'text-[#1C1C1C]/40 hover:text-[#1C1C1C]'}`}
                  title={opt.label}
                >
                  {opt.short}
                </button>
              ))}
            </div>
          </div>
        </div>

        {NUTRITION_ENABLED && <NutritionPanel key={recipe.id} ingredients={content.ingredients || []} scale={scale} canEdit={canEdit&&!activeKosher} recipe={displayed} />}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          
          {/* Ingredients Column */}
          <div className="detail-ingredients lg:col-span-4 border-e-[0.5px] border-[#1C1C1C]/10 pe-6">
            <h2 className="serif text-lg uppercase tracking-widest text-[#8B7355] mb-6 font-bold italic">{t.ingredients}</h2>
            <div className="space-y-4">
              {groupedIngredients.map(({name:cat,items:ings},index) => (
                <div key={index} className="space-y-2">
                  {!['כללי','General','Général'].includes(cat)&&<h3 className="text-xs font-bold text-[#806A47] border-b pb-1">{cat}</h3>}
                  <ul className="space-y-1">
                    {ings.map((ing: any) => (
                       <li key={ing.id} className={'flex justify-between items-baseline gap-2 group '+(changedIngredient(ing)?'bg-[#F0E9D9] px-2 py-1 rounded-sm':'')}>
                        <span className="text-sm font-medium text-[#1C1C1C]">{ing.name}</span>
                        <span className="text-[10px] uppercase tracking-wider text-[#1C1C1C]/40 italic ml-2">
                          {formatIngredientQuantity(ing,language,scale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Preparation Column */}
          <div className="lg:col-span-8">
            <h2 className="serif text-lg uppercase tracking-widest text-[#8B7355] mb-6 font-bold italic">{t.instructions}</h2>
            <div className="space-y-6">
              {groupedInstructions.map(({name:cat,items:steps,start},index) => (
                <div key={index} className="space-y-4">
                  {!['כללי','General','Général'].includes(cat)&&<div className="flex items-center gap-4 mb-2">
                    <h3 className="text-[9px] font-bold text-[#1C1C1C]/40 uppercase tracking-[0.3em] whitespace-nowrap">{cat}</h3>
                    <div className="w-full h-[0.5px] bg-[#1C1C1C]/5"></div>
                  </div>}
                  <div className="space-y-4">
                    {steps.map((step: any, idx: number) => (
                      <div key={step.id} className="relative group flex gap-4">
                        <span className="serif text-3xl text-[#A68C58] font-light leading-none select-none">
                          {start + idx + 1}
                        </span>
                        <p className="text-base text-[#1C1C1C] leading-relaxed font-light">
                          {step.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Flourish */}
        <div className="flourish-line !my-6"></div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
          {content.ovenInstructions && (
            <div className="space-y-1">
              <h4 className="text-[9px] uppercase tracking-[0.3em] text-[#8B7355] font-bold">{t.oven}</h4>
              <p className="text-sm text-[#1C1C1C]/60 italic font-light leading-snug">{content.ovenInstructions}</p>
            </div>
          )}
          {content.notes && (
            <div className="space-y-1">
              <h4 className="text-[9px] uppercase tracking-[0.3em] text-[#8B7355] font-bold">{t.notes}</h4>
              <p className="text-sm text-[#1C1C1C]/60 italic font-light leading-snug">{content.notes}</p>
            </div>
          )}
        </div>

        <div className="mt-8 text-center">
           <p className="serif text-4xl text-[#1C1C1C]/5 italic lowercase tracking-tighter animate-pulse select-none">
             {t.bonAppetit}
           </p>
        </div>
      </div>
    </div>
  );
};

export default RecipeView;
