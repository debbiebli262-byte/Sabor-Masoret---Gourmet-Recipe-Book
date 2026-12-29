
import { NUTRITION_ENABLED } from '../features';
import React, { useState, useEffect, useRef, useId } from 'react';
import { Recipe, Language, RecipeContent, Ingredient, PrepStep, Unit, Category } from '../types';
import { UI_STRINGS, UNITS, categoryLabel, isQualitativeUnit } from '../constants';
import { ingredientGroups, normalizeIngredientHeading, preparationGroups } from '../services/ingredientGroups';
import { parseIngredientList } from '../services/ingredientParser';
import { auth } from '../firebase';
import { generateRecipeImage, translateRecipeContent } from '../services/geminiService';
import { selectText, recipeContent, hasTranslation } from '../services/localization';

interface Props {
  language: Language;
  initialRecipe?: Recipe;
  variantMode?: boolean;
  draft?: Recipe;
  categories: Category[];
  onSave: (recipe: Partial<Recipe> & {keepOtherLanguage?:boolean}) => Promise<boolean>;
  onCancel: () => void;
  onAddCategory: (cat: Omit<Category, 'id'>) => Promise<Category | null>;
}

const UnitSelect: React.FC<{
  value: string;
  onChange: (val: string) => void;
  language: Language;
}> = ({ value, onChange, language }) => {
  const loc=(he:string,es:string)=>selectText(language,he,es);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const options = Object.entries(UNITS).filter(([key, val]) => 
    val[language].replace(/["״׳']/g,'').toLowerCase().includes(search.replace(/["״׳']/g,'').toLowerCase()) || (key==='kg' && 'קילוגרם קילו'.includes(search.trim())) || (key==='drops' && 'טיפה טיפת gotas gota'.includes(search.trim().toLowerCase())) || 
    key.toLowerCase().includes(search.toLowerCase())
  );

  const selectedLabel = UNITS[value] ? UNITS[value][language] : value;

  return (
    <div className={`unit-select relative ${isQualitativeUnit(value) ? "qualitative-unit col-span-4" : "col-span-2"}`} ref={dropdownRef}>
      <button type="button" aria-label={loc('יחידת מידה: ','Unidad de medida: ')+selectedLabel} aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-[#F5F5F0] p-4 text-xs cursor-pointer flex justify-between items-center group hover:bg-[#F0EEE6] transition-colors"
      >
        <span className="truncate font-medium text-[#1C1C1C] uppercase tracking-wider">{selectedLabel}</span>
        <svg className={`w-3 h-3 text-[#1C1C1C]/30 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-1 w-48 bg-white shadow-2xl border-[0.5px] border-[#1C1C1C]/10 animate-in fade-in zoom-in-95 duration-200">
          <div className="p-2 border-b border-[#1C1C1C]/5">
            <input 
              type="text" 
              autoFocus
              className="w-full bg-[#F5F5F0] p-2 text-[10px] outline-none italic"
              placeholder={loc('חפש...','Buscá…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          <div className="max-h-48 overflow-y-auto">
            {options.map(([key, val]) => (
              <button type="button"
                key={key}
                onClick={() => { onChange(key); setIsOpen(false); setSearch(''); }}
                className={`block w-full text-start p-3 text-[10px] uppercase tracking-[0.1em] cursor-pointer hover:bg-[#8B7355] hover:text-white transition-colors ${value === key ? 'bg-[#1C1C1C] text-white' : 'text-[#1C1C1C]'}`}
              >
                {val[language]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

type FoodValues={kcal:number|null;protein:number|null;carbs:number|null;fat:number|null};
const FoodEditor=({ing,onChange}:{ing:Ingredient;onChange:(v:any)=>void})=>{
 const [query,setQuery]=useState('');const [foods,setFoods]=useState<any[]>([]);const [status,setStatus]=useState('');
 const saved=(ing as Ingredient & {nutrition?:{name:string;unit:string;values:FoodValues;source:string}}).nutrition;
 const valid=saved?.name===ing.name&&saved?.unit===ing.unit;
 const values=valid?saved!.values:{kcal:null,protein:null,carbs:null,fat:null};
 const amount=Number.isFinite(ing.amount)&&ing.amount>0?ing.amount:0;
 const fields=[['kcal','קלוריות'],['protein','חלבון (גרם)'],['carbs','פחמימות (גרם)'],['fat','שומן (גרם)']] as const;
 const save=(v:FoodValues,source:string)=>onChange({name:ing.name,unit:ing.unit,values:v,source});
 const search=async()=>{setStatus('מחפש…');setFoods([]);try{const token=await auth.currentUser?.getIdToken();const r=await fetch('/api/recipe-ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'foodSearch',query:query.trim()})});const d=await r.json();if(!r.ok)throw Error();setFoods(d.foods||[]);setStatus(d.foods?.length?'':'לא נמצאו תוצאות')}catch{setStatus('החיפוש נכשל')}};
 return <div className="col-span-12 border-b border-[#D7C8A9] pb-3 space-y-2"><div className="grid grid-cols-2 md:grid-cols-4 gap-2">{fields.map(([k,label])=><label key={k} className="text-xs">{label}<input type="number" min="0" step="any" className="block w-full border p-2" value={values[k]===null||!amount?'':Math.round(values[k]!*amount*100)/100} onChange={e=>save({...values,[k]:e.target.value===''||!amount?null:Math.max(0,e.target.valueAsNumber)/amount},'manual')}/></label>)}</div><div className="flex gap-2"><input className="min-w-0 flex-1 border p-2 text-xs" placeholder="חיפוש USDA באנגלית" value={query} onChange={e=>setQuery(e.target.value)}/><button type="button" disabled={query.trim().length<2} onClick={search} className="border px-3 text-xs">חיפוש</button></div>{status&&<p className="text-xs">{status}</p>}{foods.map(f=><button key={f.id} type="button" className="block text-xs underline" onClick={()=>{if(ing.unit!=='gram'&&ing.unit!=='kg'){setStatus('יש לבחור גרם או קילוגרם, או להזין ערכים ידנית');return}const factor=ing.unit==='kg'?10:0.01;save({kcal:f.kcal===null?null:f.kcal*factor,protein:f.protein===null?null:f.protein*factor,carbs:f.carbs===null?null:f.carbs*factor,fat:f.fat===null?null:f.fat*factor},'USDA '+f.id);setFoods([])}}>{f.name} {f.brand}</button>)}<p className="text-xs text-[#806A47]">{valid?saved!.source:'ערכים חסרים — ניתן להזין ידנית'}</p></div>
};
const RecipeForm: React.FC<Props> = ({ language, initialRecipe, draft, categories, onSave, onCancel, onAddCategory, variantMode=false }) => {
  const t = UI_STRINGS[language];const loc=(he:string,es:string)=>selectText(language,he,es);
  const [saving,setSaving]=useState(false);const [translating,setTranslating]=useState(false);const [autoSync,setAutoSync]=useState(true);const [languageReady,setLanguageReady]=useState(true);

  const [content, setContent] = useState<RecipeContent>({
    title: '',
    description: '',
    ingredients: [],
    instructions: [],
    notes: '',
    ovenInstructions: ''
  });
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [image, setImage] = useState<string>('');
  const [lowCalorie,setLowCalorie]=useState(false);
  const [bulkIngredients,setBulkIngredients] = useState('');
  const [bulkMessage,setBulkMessage] = useState('');
  const createIngredients = () => {
    const {ingredients,unparsed} = parseIngredientList(bulkIngredients);
    if (ingredients.length) setContent(prev=>{const category=normalizeIngredientHeading(prev.ingredients[prev.ingredients.length-1]?.category);return {...prev,ingredients:[...prev.ingredients.filter(i=>i.name.trim()||normalizeIngredientHeading(i.category)!==category),...ingredients.map(i=>({...i,category}))]}});
    setBulkIngredients(unparsed.join('\n'));
    setBulkMessage(loc('נוספו '+ingredients.length+' מצרכים.','Se agregaron '+ingredients.length+' ingredientes.')+(unparsed.length?loc(' '+unparsed.length+' שורות לא זוהו; בדקי את הכמות או הוסיפי ידנית.',' '+unparsed.length+' renglones no se reconocieron; revisá la cantidad o agregalos manualmente.') :''));
  };
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  
  const [panel,setPanel]=useState(0);
  const dialogRef=useRef<HTMLDialogElement>(null);
  const scrollRef=useRef<HTMLDivElement>(null);
  const nameRef=useRef<HTMLInputElement>(null);
  const headingRef=useRef<HTMLHeadingElement>(null);
  const tabRefs=useRef<Array<HTMLButtonElement|null>>([]);
  const baseId=useId();
  const baseline=useRef({content,categoryId,image,lowCalorie});
  const savedRef=useRef(false);
  const saveLock=useRef(false);
  const leaveRef=useRef<()=>boolean>(()=>true);
  const busyRef=useRef(false);
  const originalFocus=useRef<HTMLElement|null>(null);
  const saveLabel=variantMode?loc('שמירת גרסה כשרה','Guardar versión kasher'):loc('שמירת מתכון','Guardar receta');
  const titleLabel=variantMode?loc('עריכת גרסה כשרה','Editar versión kasher'):initialRecipe?loc('עריכת מתכון','Editar receta'):loc('מתכון חדש','Nueva receta');
  const tabLabels=[loc('פרטים ותמונה','Datos y foto'),loc('מצרכים','Ingredientes'),loc('הכנה','Preparación'),loc('הערות','Notas')];
  const selectPanel=(n:number,focus=false)=>{
    setPanel(n);
    if(scrollRef.current)scrollRef.current.scrollTop=0;
    if(focus)tabRefs.current[n]?.focus({preventScroll:true});
  };
  const focusInvalid=(n:number,selector?:string)=>{
    selectPanel(n);
    requestAnimationFrame(()=>{
      const target=selector?scrollRef.current?.querySelector<HTMLElement>(selector):nameRef.current;
      const details=target?.closest('details');if(details)details.open=true;
      target?.focus();
      target?.scrollIntoView({block:'nearest'});
    });
  };

  // Quick category adding state
  const [isAddingQuickCategory, setIsAddingQuickCategory] = useState(false);
  const [quickCatHe, setQuickCatHe] = useState('');

  useEffect(() => {
    const source=initialRecipe||draft;
    if (source) {
      const existingContent = recipeContent(source,language);setLanguageReady(hasTranslation(source,language));

      
      if (existingContent) {
        const initialized={
          ...existingContent,
          ingredients: (existingContent.ingredients || []).map(i=>i.unit==='gram' && i.amount>=1000 ? {...i,amount:i.amount/1000,unit:'kg' as Unit}:i),
          instructions: existingContent.instructions || []
        };
        baseline.current={content:initialized,categoryId:source.categoryId||undefined,image:source.image||'',lowCalorie:source.lowCalorie===true};
        setContent(initialized);
      }
      
      setImage(source.image||'');
      setCategoryId(source.categoryId||undefined);
      setLowCalorie(source.lowCalorie===true);
    }
  }, [initialRecipe,draft,language]);

  const blankIngredient=(category:string):Ingredient=>({id:crypto.randomUUID(),name:'',amount:1,unit:'gram',category});
  const addIngredient = (afterId?:string) => {
    setContent(prev=>{
      const items=[...prev.ingredients];
      const index=afterId?items.findIndex(i=>i.id===afterId):items.length-1;
      const category=normalizeIngredientHeading(items[index]?.category);
      items.splice(index+1,0,blankIngredient(category));
      return {...prev,ingredients:items};
    });
  };
  const addHeading=()=>{
    const name=window.prompt(loc("שם הכותרת, למשל: לבצק, למילוי או לרוטב","Nombre del grupo, por ejemplo: Masa, Relleno o Salsa"))?.trim();
    if(!name)return;
    if(normalizeIngredientHeading(name)==='כללי'){alert(loc("בחרי שם ייחודי לכותרת","Elegí un nombre distinto para el grupo"));return}
    setContent(prev=>{
      if(normalizeIngredientHeading(prev.ingredients[prev.ingredients.length-1]?.category)===name){alert(loc("כותרת זו כבר נמצאת בסוף הרשימה","Este grupo ya está al final de la lista"));return prev}
      return {...prev,ingredients:[...prev.ingredients,blankIngredient(name)]};
    });
  };
  const renameHeading=(ids:string[],name:string)=>setContent(prev=>({...prev,ingredients:prev.ingredients.map(i=>ids.includes(i.id)?{...i,category:normalizeIngredientHeading(name)}:i)}));
  const ingredientSections=ingredientGroups(content.ingredients);
  const [bulkSteps,setBulkSteps]=useState('');
  const blankStep=(category:string):PrepStep=>({id:crypto.randomUUID(),text:'',category});
  const createSteps=()=>{
    const lines=bulkSteps.split(/\r?\n/).map(x=>x.trim().replace(/^(?:\d+[.)]|[•●▪–*-])\s*/, '')).filter(Boolean);
    if(!lines.length)return;
    setContent(p=>{
      const category=normalizeIngredientHeading(p.instructions[p.instructions.length-1]?.category);
      return {...p,instructions:[...p.instructions.filter(x=>x.text.trim()||normalizeIngredientHeading(x.category)!==category),...lines.map(text=>({...blankStep(category),text}))]};
    });
    setBulkSteps('');
  };
  const addStep=(afterId?:string)=>{
    setContent(prev=>{
      const items=[...prev.instructions];
      const index=afterId?items.findIndex(i=>i.id===afterId):items.length-1;
      const category=normalizeIngredientHeading(items[index]?.category);
      items.splice(index+1,0,blankStep(category));
      return {...prev,instructions:items};
    });
  };
  const addPrepHeading=()=>{
    const name=window.prompt(loc("שם הכותרת, למשל: הכנת הבצק, הכנת המילוי או אפייה","Nombre del grupo, por ejemplo: Masa, Relleno u Horneado"))?.trim();
    if(!name)return;
    if(normalizeIngredientHeading(name)==='כללי'){alert(loc("בחרי שם אחר לכותרת","Elegí otro nombre para el grupo"));return}
    if(normalizeIngredientHeading(content.instructions[content.instructions.length-1]?.category)===name){alert(loc("כותרת זו כבר נמצאת בסוף הרשימה","Este grupo ya está al final de la lista"));return}
    setContent(prev=>({...prev,instructions:[...prev.instructions,blankStep(name)]}));
  };
  const renamePrepHeading=(ids:string[],name:string)=>setContent(prev=>({...prev,instructions:prev.instructions.map(i=>ids.includes(i.id)?{...i,category:normalizeIngredientHeading(name)}:i)}));
  const prepSections=preparationGroups(content.instructions);

  const removeIngredient = (id: string) => {
    setContent(prev => ({ ...prev, ingredients: prev.ingredients.filter(ing => ing.id !== id) }));
  };

  const moveStep = (id:string,direction:-1|1)=>{
    setContent(prev=>{
      const items=[...prev.instructions],index=items.findIndex(s=>s.id===id),next=index+direction;
      if(index<0||next<0||next>=items.length||normalizeIngredientHeading(items[index].category)!==normalizeIngredientHeading(items[next].category))return prev;
      [items[index],items[next]]=[items[next],items[index]];
      return {...prev,instructions:items};
    });
  };
  const removeStep = (id: string) => {
    setContent(prev => ({ ...prev, instructions: prev.instructions.filter(step => step.id !== id) }));
  };

  const updateIngredient = (id: string, field: keyof Ingredient, value: any) => {
    setContent(prev => ({
      ...prev,
      ingredients: (prev.ingredients || []).map(ing => ing.id === id ? (field==='unit' && isQualitativeUnit(value) ? {...ing,unit:value,amount:0} : field==='unit' && isQualitativeUnit(ing.unit) ? {...ing,unit:value,amount:1} : field==='unit' && ing.unit==='gram' && value==='kg' ? {...ing,unit:'kg',amount:ing.amount/1000} : field==='unit' && ing.unit==='kg' && value==='gram' ? {...ing,unit:'gram',amount:ing.amount*1000} : { ...ing, [field]: value }) : ing)
    }));
  };

  const updateStep = (id: string, field: keyof PrepStep, value: any) => {
    setContent(prev => ({
      ...prev,
      instructions: (prev.instructions || []).map(step => step.id === id ? { ...step, [field]: value } : step)
    }));
  };

  const handleAiGen = async () => {
    if (!aiPrompt && !content.title) return;
    setIsGenerating(true);
    const prompt = aiPrompt || `${content.title} ${content.description}`;
    const url = await generateRecipeImage(prompt);
    if (url) setImage(url);
    setIsGenerating(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450000) {
      alert(loc("התמונה גדולה מדי. הגודל המרבי להעלאה הוא 450 KB. מומלץ להשתמש בתמונת JPG מוקטנת.","La imagen es demasiado grande. El límite es 450 KB. Usá un JPG más chico."));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setImage(reader.result as string);
    reader.onerror = () => alert(loc("לא ניתן לקרוא את התמונה.","No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  };

  const handleQuickAddCategory = async () => {
    if (quickCatHe.trim()) {
      const newCat = await onAddCategory({
        [Language.HE]: language===Language.HE?quickCatHe:'',...(language===Language.ES?{es:quickCatHe}:{})
      });
      if (!newCat) { alert(loc("הוספת הקטגוריה נכשלה","No se pudo agregar la categoría")); return; }
      setCategoryId(newCat.id);
      setIsAddingQuickCategory(false);
      setQuickCatHe('');
    }
  };

  const busy=saving||translating||isGenerating;
  const dirty=!savedRef.current&&(!!draft||content!==baseline.current.content||categoryId!==baseline.current.categoryId||image!==baseline.current.image||lowCalorie!==baseline.current.lowCalorie||!autoSync||!!bulkIngredients.trim()||!!bulkSteps.trim()||!!quickCatHe.trim());
  busyRef.current=busy;
  leaveRef.current=()=>!busyRef.current&&(!dirty||window.confirm(loc('יש שינויים שלא נשמרו. לצאת בלי לשמור?','Hay cambios sin guardar. ¿Salir sin guardar?')));
  const closeEditor=()=>{if(leaveRef.current())onCancel()};
  useEffect(()=>{
    const dialog=dialogRef.current;if(!dialog)return;
    originalFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    if(!dialog.open)dialog.showModal();
    const viewport=window.visualViewport;
    const syncViewport=()=>{dialog.style.setProperty('--editor-vh',`${viewport?.height??window.innerHeight}px`)};
    syncViewport();
    viewport?.addEventListener('resize',syncViewport);window.addEventListener('resize',syncViewport);
    headingRef.current?.focus({preventScroll:true});
    return ()=>{
      viewport?.removeEventListener('resize',syncViewport);window.removeEventListener('resize',syncViewport);
      if(dialog.open)dialog.close();
      document.body.style.overflow=oldOverflow;
      if(originalFocus.current?.isConnected)originalFocus.current.focus({preventScroll:true});
    };
  },[]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const handleUnload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};
    window.addEventListener('beforeunload',handleUnload);
    return ()=>window.removeEventListener('beforeunload',handleUnload);
  },[dirty,busy]);
  // The modal prevents background navigation. Also protect same-document browser Back/Forward.
  const cancelRef=useRef(onCancel);cancelRef.current=onCancel;
  useEffect(()=>{
    const startHash=window.location.hash;
    const onHash=(event:HashChangeEvent)=>{
      if(window.location.hash===startHash)return;
      if(!leaveRef.current()){
        event.stopImmediatePropagation();
        window.history.replaceState(window.history.state,'',startHash||window.location.pathname+window.location.search);
      }else cancelRef.current();
    };
    window.addEventListener('hashchange',onHash,true);
    return ()=>window.removeEventListener('hashchange',onHash,true);
  },[]);
  const handleSave=async()=>{
    if(saveLock.current||busy||!languageReady)return;
    if(!content.title.trim()){focusInvalid(0);alert(loc('יש למלא את שם המתכון','Completá el nombre de la receta'));return;}
    const badIngredient=content.ingredients.find(i=>!i.name.trim()||(!isQualitativeUnit(i.unit)&&(!Number.isFinite(i.amount)||i.amount<0)));
    if(badIngredient){focusInvalid(1,`[data-ingredient-id="${badIngredient.id}"] ${!badIngredient.name.trim()?'.ingredient-name':'.ingredient-amount'}`);alert(loc('יש להשלים שם לכל מצרך ולבחור כמות או ״ללא כמות״ / ״לפי הטעם״','Completá el nombre de cada ingrediente y elegí una cantidad, Sin cantidad o A gusto'));return;}
    const badStep=content.instructions.find(step=>!step.text.trim());
    if(badStep){focusInvalid(2,`[data-step-id="${badStep.id}"] textarea`);alert(loc('יש להשלים את הוראות ההכנה או להסיר שלבים ריקים','Completá los pasos o quitá los renglones vacíos'));return;}
    if(bulkIngredients.trim()||bulkSteps.trim()){
      focusInvalid(bulkIngredients.trim()?1:2,bulkIngredients.trim()?'#bulk-ingredients':'#bulk-steps');
      alert(loc('נותר טקסט בהדבקה המהירה. צרי ממנו רשימה או נקי אותו לפני שמירה.','Queda texto pegado sin incorporar. Creá la lista o borralo antes de guardar.'));return;
    }
    if(variantMode&&!window.confirm(loc('לשמור את הגרסה הכשרה לאחר שבדקת את המצרכים וההכנה? המקור יישאר ללא שינוי.','¿Guardar la versión kasher después de revisar ingredientes y preparación? La original no cambiará.')))return;
    saveLock.current=true;setSaving(true);
    try{
      const result=await onSave({[language]:{...content,ingredients:content.ingredients.map(i=>isQualitativeUnit(i.unit)?{...i,amount:0}:i)},originalLanguage:language,keepOtherLanguage:!autoSync,image,categoryId:categoryId||'',lowCalorie,...(draft?.sourceUrl?{sourceUrl:draft.sourceUrl}:{})});
      if(result)savedRef.current=true;
    }finally{saveLock.current=false;setSaving(false)}
  };
  return (
    <dialog ref={dialogRef} className="recipe-editor recipe-form" aria-labelledby={baseId+'-title'} onCancel={e=>{e.preventDefault();closeEditor()}}>
      <div className="recipe-editor-header">
        <div className="recipe-editor-top">
          <div className="min-w-0">
            <h2 ref={headingRef} tabIndex={-1} id={baseId+'-title'} className="serif recipe-editor-title">{titleLabel}</h2>
            <p className="recipe-editor-mode">{variantMode?loc('גרסה כשרה','Versión kasher'):loc('גרסה מקורית','Versión original')} · {language===Language.HE?'עברית':'Español (Argentina)'}</p>
          </div>
          <div className="recipe-editor-actions">
            <button type="button" className="recipe-editor-close" onClick={closeEditor} disabled={busy} aria-label={loc('סגירת עורך המתכון','Cerrar editor de receta')}>{loc('סגירה','Cerrar')}</button>
            <button type="button" className="recipe-editor-save" onClick={handleSave} disabled={busy||!languageReady}>{saving?loc('שומר…','Guardando…'):saveLabel}</button>
          </div>
        </div>
        <div role="tablist" aria-label={loc('חלקי העורך','Secciones del editor')} className="recipe-editor-tabs">
          {tabLabels.map((label,n)=><button type="button" key={n} ref={el=>{tabRefs.current[n]=el}} id={baseId+'-tab-'+n} role="tab" aria-controls={baseId+'-panel-'+n} aria-selected={panel===n} tabIndex={panel===n?0:-1} onClick={()=>selectPanel(n)} onKeyDown={e=>{
            if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
            e.preventDefault();const step=(e.key==='ArrowRight'?1:-1)*(language===Language.HE?-1:1);
            selectPanel(e.key==='Home'?0:e.key==='End'?3:(n+step+4)%4,true);
          }}>{label}</button>)}
        </div>
      </div>
      <div ref={scrollRef} className="recipe-editor-scroll">
      {(initialRecipe||draft)&&!languageReady&&<section className="bg-[#FAF9F6] border border-[#D7C8A9] p-4 mb-6" role="status"><p>{loc('המתכון עדיין לא תורגם לעברית. אפשר לתרגם את כל התוכן לפני עריכה.','Esta receta todavía no está traducida al español. Traducí el contenido completo antes de editarlo.')}</p><button type="button" disabled={translating} onClick={async()=>{setTranslating(true);try{const translated=await translateRecipeContent(content,language);setContent(translated);setLanguageReady(true);setAutoSync(false)}catch{alert(loc('לא ניתן לתרגם כרגע. המקור נשמר ללא שינוי.','No se pudo traducir en este momento. El original no se modificó.'))}finally{setTranslating(false)}}} className="border border-[#8B7355] px-4 py-2 mt-3">{translating?t.translateLoading:loc('תרגם עכשיו','Traducir ahora')}</button></section>}
      {variantMode&&<p className="mb-6 bg-[#FAF9F6] border border-[#D7C8A9] p-4 text-sm">{loc('השינויים יחולו על הגרסה הכשרה בלבד. המתכון המקורי, התמונות והקטגוריה לא ישתנו.','Los cambios se aplicarán solo a la versión kasher. La receta original, la foto y la categoría no cambiarán.')}</p>}
      <fieldset disabled={saving||translating} className="recipe-editor-fields">
        <section role="tabpanel" id={baseId+'-panel-0'} aria-labelledby={baseId+'-tab-0'} hidden={panel!==0}>
          <h3 className="serif text-2xl mb-5">{tabLabels[0]}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-7">
          <div className="space-y-6">
            <div>
              <label htmlFor={baseId+'-name'} className="recipe-editor-label">{t.title}</label>
              <input
                type="text" ref={nameRef} id={baseId+'-name'}
                className="w-full bg-[#F5F5F0] border-none p-4 outline-none focus:ring-1 focus:ring-[#8B7355] transition-all text-lg serif italic"
                value={content.title}
                onChange={e => setContent({ ...content, title: e.target.value })}
              />
            </div>
            
            {/* Category Select with Quick Add */}
            {!variantMode&&<><div>
              <div className="flex justify-between items-center mb-3">
                <label className="text-[10px] uppercase tracking-[0.4em] text-[#1C1C1C]/40 font-bold">{t.category}</label>
                <button 
                  type="button"
                  onClick={() => setIsAddingQuickCategory(!isAddingQuickCategory)}
                  className="text-[#8B7355] hover:text-[#1C1C1C] text-[9px] font-bold uppercase tracking-widest transition-colors"
                >
                  {isAddingQuickCategory ? '-' : loc('+ הוסף קטגוריה חדשה','+ Agregar categoría')}
                </button>
              </div>

              {isAddingQuickCategory ? (
                <div className="bg-[#F5F5F0] p-4 space-y-3 animate-in slide-in-from-top-2 duration-300 border border-[#8B7355]/20">
                  <div className="grid grid-cols-1 gap-2">
                    <input 
                      className="bg-white p-2 text-[10px] outline-none border border-transparent focus:border-[#8B7355]/30" 
                      placeholder={loc('שם קטגוריה','Nombre de la categoría')} 
                      value={quickCatHe} 
                      onChange={e => setQuickCatHe(e.target.value)} 
                    />
                  </div>
                  <div className="flex gap-2">
                    <button 
                      type="button"
                      onClick={handleQuickAddCategory}
                      className="flex-1 bg-[#1C1C1C] text-white py-2 text-[9px] font-bold uppercase tracking-widest hover:bg-[#8B7355]"
                    >
                      {loc('שמירת קטגוריה','Guardar categoría')}
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsAddingQuickCategory(false)}
                      className="px-4 py-2 text-[#1C1C1C]/40 text-[9px] font-bold uppercase tracking-widest hover:text-[#1C1C1C]"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              ) : (
                <select 
                  className="w-full bg-[#F5F5F0] p-4 text-xs outline-none cursor-pointer border-none"
                  value={categoryId || ''}
                  onChange={e => setCategoryId(e.target.value || undefined)}
                >
                  <option value="">{t.uncategorized}</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{categoryLabel(cat,language)}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="border border-[#D7C8A9] p-3 rounded-md space-y-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lowCalorie} onChange={e=>setLowCalorie(e.target.checked)}/>{loc("מתכון דל קלוריות","Receta baja en calorías")}</label>
            </div>
            </>}
            <div>
              <label className="text-[10px] uppercase tracking-[0.4em] text-[#1C1C1C]/40 font-bold block mb-3">{t.description}</label>
              <textarea
                className="w-full bg-[#F5F5F0] border-none p-4 outline-none focus:ring-1 focus:ring-[#8B7355] transition-all min-h-[100px] text-sm font-light italic"
                value={content.description}
                onChange={e => setContent({ ...content, description: e.target.value })}
              />
            </div>
          </div>

          {!variantMode&&<div className="space-y-6">
             <label className="text-[10px] uppercase tracking-[0.4em] text-[#1C1C1C]/40 font-bold block mb-3">{loc("ויזואליה של המנה","Imagen del plato")}</label>
             <div className="bg-[#F5F5F0] p-6 space-y-4">
                <input
                  type="text"
                  className="w-full bg-white border-none p-4 text-[10px] outline-none focus:ring-1 focus:ring-[#8B7355]"
                  placeholder={t.promptPlaceholder}
                  value={aiPrompt}
                  onChange={e => setAiPrompt(e.target.value)}
                />
                <div className="flex gap-2">
                  <button type="button" onClick={handleAiGen} disabled={isGenerating} className="flex-1 bg-[#1C1C1C] text-white text-[9px] font-bold uppercase py-3 tracking-widest hover:bg-[#8B7355] flex items-center justify-center gap-2">
                    {isGenerating ? '...' : <><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" /></svg> {t.generateImage}</>}
                  </button>
                  <label className="flex-1 bg-white text-[#1C1C1C] text-[9px] font-bold uppercase py-3 tracking-widest border border-[#1C1C1C]/10 text-center cursor-pointer hover:bg-[#F5F5F0] flex items-center justify-center gap-2">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg> {t.uploadImage}
                    <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" aria-describedby="recipe-image-limit" />
                  </label>
                </div>
                <p id="recipe-image-limit" className="text-sm text-[#806A47] leading-relaxed">{loc("גודל תמונה מרבי להעלאה:","Tamaño máximo de la imagen:")} <strong>450 KB</strong>{loc(". מומלץ להשתמש בקובץ JPG בגודל של עד 300 KB.",". Se recomienda una imagen JPG de hasta 300 KB.")}</p>
                {image && <img src={image} className="w-full max-h-[260px] object-contain bg-white rounded-lg border border-[#1C1C1C]/5" alt={loc("תצוגה מקדימה","Vista previa")} />}
             </div>
          </div>}
        </div>
        </section>

        <section role="tabpanel" id={baseId+'-panel-1'} aria-labelledby={baseId+'-tab-1'} hidden={panel!==1}>
          <div className="flex justify-between items-baseline border-b border-[#1C1C1C]/5 pb-3 mb-8">
            <h3 className="serif text-2xl text-[#1C1C1C] italic">{t.ingredients}</h3>
            <div className="flex flex-wrap justify-end gap-3"><button type="button" onClick={addHeading} className="text-[#8B7355] text-xs font-bold hover:text-[#1C1C1C]">{loc("+ הוספת כותרת","+ Agregar encabezado")}</button><button type="button" onClick={()=>addIngredient()} className="text-[#8B7355] text-xs font-bold hover:text-[#1C1C1C]">+ {t.addIngredient}</button></div>
          </div>
          <details open={bulkIngredients.trim()?true:undefined} className="recipe-editor-paste bg-[#FAF9F6] border border-[#8B7355]/20 p-4 mb-5 space-y-3">
            <summary>{loc("הדבקה מהירה של מצרכים","Pegá los ingredientes")}</summary>
            <label htmlFor="bulk-ingredients" className="sr-only">{loc("הדבקה מהירה של מצרכים","Pegá los ingredientes")}</label>
            <p className="text-xs text-[#6B6255]">{loc("מצרך אחד בכל שורה, למשל 250 גרם קמח, גזר או מלח לפי הטעם. למצרך ללא כמות ניתן לבחור ״ללא כמות״ או ״לפי הטעם״ ביחידת המידה. הרשימה תתווסף לקבוצת המצרכים האחרונה.","Un ingrediente por renglón, por ejemplo: 250 g de harina, zanahoria o sal a gusto. Si no tiene cantidad elegí «Sin cantidad» o «A gusto». Se agrega al último grupo de ingredientes.")}</p>
            <textarea id="bulk-ingredients" rows={5} className="w-full bg-white border border-[#8B7355]/20 p-3 text-sm outline-none" value={bulkIngredients} onChange={e=>{setBulkIngredients(e.target.value);setBulkMessage('')}} placeholder={loc('250 גרם קמח\n100 גרם סוכר\n2 ביצים\nגזר\nמלח לפי הטעם','250 g de harina\n100 g de azúcar\n2 huevos\nzanahoria\nsal a gusto')}/>
            <button type="button" disabled={!bulkIngredients.trim()} onClick={createIngredients} className="bg-[#333A31] text-white px-5 py-3 text-sm disabled:opacity-40">{loc("צור רשימת מצרכים","Crear lista de ingredientes")}</button>
            {bulkMessage && <p role="status" className="text-sm">{bulkMessage}</p>}
          </details>
          <div className="space-y-3">
            {ingredientSections.map((section,index)=><div key={section.items[0].id} className="space-y-3">
              {section.name!=='כללי'&&<div className="flex items-center gap-2 bg-[#F5F5F0] border-b border-[#D7C8A9] px-3 py-2 mt-4"><input aria-label={loc("שם כותרת המצרכים","Encabezado de ingredientes")} key={section.name} defaultValue={section.name} onBlur={e=>renameHeading(section.items.map(i=>i.id),e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}} className="flex-1 min-w-0 bg-transparent text-sm font-bold text-[#806A47] p-2"/><button type="button" className="text-xs text-[#98594B] px-2" onClick={()=>renameHeading(section.items.map(i=>i.id),ingredientSections[index-1]?.name||'כללי')}>{loc("הסר כותרת","Quitar encabezado")}</button></div>}
              {section.items.map(ing => (
              <div key={ing.id} data-ingredient-id={ing.id} className="ingredient-row grid grid-cols-12 gap-3 items-center animate-in fade-in duration-300">
                <input className="ingredient-name col-span-7 min-w-0 bg-[#F5F5F0] p-3 text-xs outline-none focus:bg-white transition-colors" placeholder={t.ingredients} value={ing.name} onChange={e => updateIngredient(ing.id, 'name', e.target.value)} />
                {!isQualitativeUnit(ing.unit) && <input aria-label={loc("כמות","Cantidad")} type="number" inputMode="decimal" min="0" step="any" className="ingredient-amount col-span-2 min-w-0 bg-[#F5F5F0] p-3 text-xs outline-none text-center focus:bg-white transition-colors" value={Number.isFinite(ing.amount)?ing.amount:""} onChange={e => updateIngredient(ing.id, 'amount', e.target.valueAsNumber)} />}
                <UnitSelect value={ing.unit} onChange={(val) => updateIngredient(ing.id, 'unit', val)} language={language} />

                {NUTRITION_ENABLED && <FoodEditor ing={ing} onChange={v=>updateIngredient(ing.id,'nutrition' as keyof Ingredient,v)}/>}
                <button type="button" aria-label={loc("הסרת מצרך","Quitar ingrediente")} onClick={() => removeIngredient(ing.id)} className="ingredient-delete col-span-1 text-red-300 hover:text-red-600 transition-colors flex justify-center"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
              </div>
            ))}
              {section.name!=='כללי'&&<button type="button" onClick={()=>addIngredient(section.items[section.items.length-1].id)} className="text-xs text-[#806A47] px-2 py-2">{loc("+ הוסף מצרך לקבוצה","+ Agregar ingrediente al grupo")}</button>}
            </div>)}
          </div>
        </section>

        <section role="tabpanel" id={baseId+'-panel-2'} aria-labelledby={baseId+'-tab-2'} hidden={panel!==2}>
          <div className="flex justify-between items-baseline border-b border-[#1C1C1C]/5 pb-3 mb-8">
            <h3 className="serif text-2xl text-[#1C1C1C] italic">{t.instructions}</h3>
            <div className="flex flex-wrap justify-end gap-3"><button type="button" onClick={addPrepHeading} className="text-[#8B7355] text-xs font-bold hover:text-[#1C1C1C]">{loc("+ הוספת כותרת","+ Agregar encabezado")}</button><button type="button" onClick={()=>addStep()} className="text-[#8B7355] text-xs font-bold hover:text-[#1C1C1C]">+ {t.addStep}</button></div>
          </div>
          <details open={bulkSteps.trim()?true:undefined} className="recipe-editor-paste bg-[#FAF9F6] border border-[#8B7355]/20 p-4 mb-5 space-y-3">
            <summary>{loc("הדבקה מהירה של הוראות הכנה","Pegá los pasos de preparación")}</summary>
            <label htmlFor="bulk-steps" className="sr-only">{loc("הדבקה מהירה של הוראות הכנה","Pegá los pasos de preparación")}</label>
            <p className="text-xs text-[#6B6255]">{loc("כל שלב בשורה נפרדת. השלבים יתווספו לקבוצה האחרונה.","Un paso por renglón. Los pasos se agregan al último grupo.")}</p><textarea id="bulk-steps" rows={5} value={bulkSteps} onChange={e=>setBulkSteps(e.target.value)} className="w-full bg-white border p-3 text-sm" placeholder={loc("כל שלב בשורה נפרדת","Un paso por renglón")}/>
            <button type="button" disabled={!bulkSteps.trim()} onClick={createSteps} className="bg-[#333A31] text-white px-5 py-3 text-sm disabled:opacity-40">{loc("צור שלבי הכנה","Crear pasos de preparación")}</button>
          </details>
          <div className="space-y-4">
            {prepSections.map((section,index)=><div key={section.items[0].id} className="space-y-4">
              {section.name!=='כללי'&&<div className="flex items-center gap-2 bg-[#F5F5F0] border-b border-[#D7C8A9] px-3 py-2"><input aria-label={loc("שם כותרת אופן ההכנה","Encabezado de preparación")} key={section.name} defaultValue={section.name} onBlur={e=>renamePrepHeading(section.items.map(i=>i.id),e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}} className="flex-1 min-w-0 bg-transparent text-sm font-bold text-[#806A47] p-2"/><button type="button" className="text-xs text-[#98594B] px-2" onClick={()=>renamePrepHeading(section.items.map(i=>i.id),prepSections[index-1]?.name||'כללי')}>{loc("הסר כותרת","Quitar encabezado")}</button></div>}
              {section.items.map((step, idx) => (
              <div key={step.id} data-step-id={step.id} className="flex gap-3 items-start animate-in fade-in duration-300">
                <span className="serif text-3xl text-[#A68C58] italic">{section.start + idx + 1}</span>
                <div className="flex-1 space-y-3">
                  <textarea className="w-full bg-[#F5F5F0] p-5 text-sm outline-none focus:ring-1 focus:ring-[#8B7355] min-h-[80px] focus:bg-white transition-colors" placeholder={t.instructions} value={step.text} onChange={e => updateStep(step.id, 'text', e.target.value)} />
                  <div className="flex gap-2 items-center">
                    <button type="button" aria-label={loc('העברת שלב למעלה','Subir paso')} disabled={idx===0} onClick={()=>moveStep(step.id,-1)} className="recipe-editor-step-control">↑</button>
                    <button type="button" aria-label={loc('העברת שלב למטה','Bajar paso')} disabled={idx===section.items.length-1} onClick={()=>moveStep(step.id,1)} className="recipe-editor-step-control">↓</button>
                    <button type="button" aria-label={loc('הסרת שלב','Quitar paso')} onClick={() => removeStep(step.id)} className="text-red-300 hover:text-red-600 transition-colors"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                  </div>
                </div>
              </div>
            ))}
              {section.name!=='כללי'&&<button type="button" onClick={()=>addStep(section.items[section.items.length-1].id)} className="text-xs text-[#806A47] px-2 py-2">{loc("+ הוסף שלב לקבוצה","+ Agregar paso al grupo")}</button>}
            </div>)}
          </div>
        </section>

        <section role="tabpanel" id={baseId+'-panel-3'} aria-labelledby={baseId+'-tab-3'} hidden={panel!==3} className="space-y-4"><h3 className="serif text-2xl">{tabLabels[3]}</h3><label htmlFor={baseId+'-notes'}>{t.notes}</label><textarea id={baseId+'-notes'} rows={6} className="w-full bg-[#F5F5F0] p-4" value={content.notes || ""} onChange={e => setContent({...content, notes:e.target.value})}/><label htmlFor={baseId+'-oven'}>{t.oven}</label><textarea id={baseId+'-oven'} rows={4} className="w-full bg-[#F5F5F0] p-4" value={content.ovenInstructions || ""} onChange={e => setContent({...content, ovenInstructions:e.target.value})}/>
        <div className="bg-[#f2f5ed] border border-[#bdc8aa] p-4 text-sm space-y-2"><strong>{loc('מתכון דו־לשוני אחד','Una sola receta bilingüe')}</strong><p>{loc('התמונה, הכמויות ומזהה המתכון משותפים לשתי השפות.','Las fotos, las cantidades y la identidad de la receta se comparten entre ambos idiomas.')}</p>{!variantMode&&initialRecipe?.es&&initialRecipe.he&&<label className="flex gap-2 items-center"><input type="checkbox" checked={autoSync} onChange={e=>setAutoSync(e.target.checked)}/>{loc('עדכון אוטומטי של השפה השנייה בעת שמירה','Actualizar automáticamente la versión en el otro idioma al guardar')}</label>}<p className="text-xs">{loc('אפשר לתקן את נוסח התרגום בלי לשנות את המקור.','Podés ajustar la traducción sin modificar el original.')}</p></div>
        </section>
      </fieldset>
      </div>
      <footer className="recipe-editor-footer">
        <p role="status">{saving?loc('שומר מתכון…','Guardando receta…'):dirty?loc('שינויים שלא נשמרו','Cambios sin guardar'):loc('אפשר לעבור בין הלשוניות','Podés cambiar de sección')}</p>
        <div className="flex gap-2">
          <button type="button" disabled={panel===0} onClick={()=>selectPanel(panel-1,true)}>{loc('הקודם','Anterior')}</button>
          <button type="button" disabled={panel===3} onClick={()=>selectPanel(panel+1,true)}>{loc('הבא','Siguiente')}</button>
        </div>
      </footer>
    </dialog>
  );
};

export default RecipeForm;
