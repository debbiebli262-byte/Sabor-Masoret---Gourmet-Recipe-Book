
import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { Recipe, Language, Category, RecipeContent } from './types';
import { UI_STRINGS, DEFAULT_CATEGORIES, categoryLabel } from './constants';
import { printCookbook } from './services/printCookbook';
const WeeklyPlanner = lazy(() => import('./components/WeeklyPlanner'));
const ShoppingList = lazy(() => import('./components/ShoppingList'));
import { WEEKLY_PLANNER_ENABLED } from './features';
const RecipeForm = lazy(() => import('./components/RecipeForm'));
const RecipeView = lazy(() => import('./components/RecipeView'));
const BulkPhotoUpload = lazy(() => import('./components/BulkPhotoUpload'));
import { matchPhoto } from './services/photoMatch';
import type { PhotoEntry } from './services/photoArchive';
const CategoryManager = lazy(() => import('./components/CategoryManager'));
import ScrollToTop from './components/ScrollToTop';
import { compactRecipeImage, checkRecipeDocumentSize } from './services/recipeImage';
import { importRecipeFromUrl, translateRecipeContent, translateCategoryName } from './services/geminiService';
import { availableKosherVariant, contentForVariant, forVariantPrinting, revision, validateVariantPair, cleanVariantContent, loadVariantChoices, persistVariantChoices } from './services/kosherVariants';
import { recipeContent, hasTranslation, direction, languagePreference, locale, normalizeSearch, selectText } from './services/localization';
import { canonicalSource, translationText, syncSharedStructure, mergeTranslation } from './services/translationCore';
import LanguageFlags from './components/LanguageFlags';
import { db, auth } from './firebase';
import { addRecipeToShopping } from './services/shopping';
import { useCatalogCollection, type CatalogRole } from './services/catalogSubscription';
import { GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut, User } from 'firebase/auth';

const EDITORS = new Set(["debbiebli262@gmail.com","cblinder.cpa@gmail.com","javierblinder@gmail.com"]);
import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  addDoc,
  runTransaction
} from 'firebase/firestore';

type SortOption = 'newest' | 'oldest' | 'alphabetical';

const PAGE_SIZE=24;
const RecipeCard = React.memo(({ recipe, language, onOpen, categories, priority }: { recipe: Recipe, language: Language, onOpen: (r:Recipe) => void, categories: Category[], priority: boolean }) => {
  const content = recipeContent(recipe,language);
  const loc=(he:string,es:string)=>selectText(language,he,es);
  const category = categories.find(c => c.id === recipe.categoryId);
  const catLabel = categoryLabel(category,language);


  return (
    <div onClick={()=>onOpen(recipe)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen(recipe)}}} className="mobile-card group cursor-pointer flex flex-col items-center">
      <div className="card-photo relative w-full aspect-[4/5] overflow-hidden mb-8 transition-all duration-700 shadow-sm">
        {recipe.image ? (
          <img 
            src={recipe.image} 
            loading={priority?'eager':'lazy'}
            decoding="async"
            fetchPriority={priority?'high':'auto'}
            className="w-full h-full object-cover transition-transform duration-[1.5s] group-hover:scale-105" 
            alt={content?.title} 
          />
        ) : (
          <div className="w-full h-full bg-[#F5F5F0] flex items-center justify-center text-[#1C1C1C]/10 uppercase text-[10px] tracking-[0.5em]">{loc('ללא תמונה','Sin imagen')}</div>
        )}
        {recipe.lowCalorie===true&&<span className="absolute top-2 start-2 rounded-sm bg-[#FAF9F6]/95 text-[#46563e] shadow-sm px-2 py-1 text-[10px]">{loc('דל קלוריות','Bajo en calorías')}</span>}
        <div className="absolute inset-0 pointer-events-none bg-[#1C1C1C]/0 group-hover:bg-[#1C1C1C]/5 transition-colors duration-700"></div>
      </div>
      <div className="card-caption text-center space-y-3">
        <p className="text-[9px] uppercase tracking-[0.4em] text-[#8B7355] font-bold">{catLabel}</p>
        <h3 className="serif text-3xl text-[#1C1C1C] group-hover:italic transition-all">
          {content?.title || loc('ללא שם','Sin nombre')}
        </h3>
        {!hasTranslation(recipe,language)&&<small className="text-[10px] text-[#806A47]">{loc('תרגום בהמתנה','Traducción pendiente')}</small>}
        <div className="w-8 h-[1px] bg-[#1C1C1C]/10 mx-auto mt-4 group-hover:w-20 transition-all"></div>
      </div>
    </div>
  );
});

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [catalogRole, setCatalogRole] = useState<CatalogRole>('pending');
  useEffect(() => onIdTokenChanged(auth, async account => {
    setUser(account);
    setCanEdit(false);
    if (!account) { setCatalogRole('viewer'); return; }
    try {
      const token = await account.getIdTokenResult();
      if (auth.currentUser === account) {
        const editor=token.signInProvider === 'google.com' && token.claims.email_verified === true && EDITORS.has(String(token.claims.email));
        setCanEdit(editor);
        setCatalogRole(editor?'editor':'viewer');
      }
    } catch { if (auth.currentUser===account) { setCanEdit(false); setCatalogRole('viewer'); } }
  }), []);
  const login = async () => {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch { alert(selectText(language,'לא ניתן להתחבר עם Google. בדקי את הגדרות ההתחברות ונסי שוב.','No se pudo ingresar con Google. Revisá la configuración e intentá de nuevo.')); }
  };
  const [reloadRecipes,setReloadRecipes]=useState(0);
  const recipeCatalog=useCatalogCollection<Recipe>('recipes',catalogRole,reloadRecipes);
  const categoryCatalog=useCatalogCollection<Category>('categories',catalogRole,reloadRecipes);
  const recipes=recipeCatalog.data, categories=categoryCatalog.data;
  const recipesLoaded=recipeCatalog.complete;
  const recipesConfirmed=recipeCatalog.serverConfirmed;
  const catalogError=recipeCatalog.error||categoryCatalog.error;
  const [language,setLanguage]=useState<Language>(languagePreference);
  const loc=(he:string,es:string)=>selectText(language,he,es);
  useEffect(()=>{document.documentElement.lang=locale(language);document.documentElement.dir=direction(language);try{localStorage.setItem('sabor-language',language)}catch{}},[language]);
  const [kosherChoices,setKosherChoices]=useState<string[]>(loadVariantChoices);
  const kosherIds=useMemo(()=>new Set(kosherChoices),[kosherChoices]);
  useEffect(()=>persistVariantChoices(kosherChoices),[kosherChoices]);
  const chooseVersion=useCallback((id:string,kosher:boolean)=>setKosherChoices(prev=>kosher?[...new Set([...prev,id])]:prev.filter(item=>item!==id)),[]);
  const shoppingRecipes=useMemo(()=>recipes.filter(r=>!r.deletedAt).map(r=>contentForVariant(r,kosherIds.has(r.id))),[recipes,kosherIds]);
  const variantVersions=useMemo(()=>Object.fromEntries(recipes.flatMap(r=>{const variant=kosherIds.has(r.id)&&availableKosherVariant(r);return variant?[[r.id,String(variant.updatedAt)]]:[];})),[recipes,kosherIds]);
  const printEdition=(items:Recipe[],book=true)=>{if(book&&(!recipeCatalog.complete||!categoryCatalog.complete)){alert(loc('ספר המתכונים טרם נטען במלואו. נסי שוב לאחר סיום הטעינה.','El recetario todavía no se cargó por completo. Intentá de nuevo cuando termine de cargar.'));return}const active=items.filter(r=>!r.deletedAt).map(r=>forVariantPrinting(r,kosherIds.has(r.id)));if(active.some(r=>!hasTranslation(r,language))){alert(loc('חלק מהמתכונים עדיין ממתינים לתרגום בשפה זו. יש להשלים תרגום לפני הדפסת הספר המלא.','Todavía faltan traducir algunas recetas. Completá las traducciones antes de imprimir el libro completo.'));return}printCookbook(active,categories,book,1,{language})};
  const [showForm, setShowForm] = useState(false);
  const readRecipeId = () => { const hash=window.location.hash; if(!hash.startsWith('#recipe/'))return null; try{return decodeURIComponent(hash.slice(8))||null}catch{return null} };
  const [selectedRecipeId,setSelectedRecipeId]=useState<string|null>(readRecipeId);
  const recipesError=catalogError?loc('לא ניתן לטעון את המתכונים כרגע ('+catalogError+').','No se pudieron cargar las recetas ('+catalogError+').'):'';
  const selectedRecipe=recipes.find(r=>r.id===selectedRecipeId&&!r.deletedAt)||null;
  const setSelectedRecipe=useCallback((recipe:Recipe|null)=>{
    setSelectedRecipeId(recipe?.id||null);
    const next=recipe?'#recipe/'+encodeURIComponent(recipe.id):'#book';
    if(window.location.hash!==next)window.location.hash=next;
  },[]);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [editingVariant,setEditingVariant]=useState<{original:Recipe;initial:Recipe}|null>(null);
  useEffect(()=>{setEditingVariant(null)},[selectedRecipeId,canEdit]);
  const beginKosherVariant=(r:Recipe)=>{if(canEdit&&recipesConfirmed&&!recipesError)setEditingVariant({original:r,initial:contentForVariant(r,true)})};
  const handleSaveKosherVariant=async(data:Partial<Recipe>):Promise<boolean>=>{
    // Refuse edits if the editor session or authoritative source changed.
    if(!canEdit||!editingVariant||!auth.currentUser||!recipesConfirmed||recipesError)return false;
    const uid=auth.currentUser.uid;const reviewed=editingVariant.original;
    const from=data.originalLanguage==='es'?Language.ES:Language.HE;
    const target=from===Language.HE?Language.ES:Language.HE;
    if(!data[from])return false;
    try{
      const content=cleanVariantContent(data[from]!);
      if(canonicalSource(content)===canonicalSource(recipeContent(reviewed,from))&&!availableKosherVariant(reviewed)){
        alert(loc('יש לעדכן את הגרסה החלופית לפני שמירתה.','Modificá la versión alternativa antes de guardarla.'));return false;
      }
      const old=availableKosherVariant(reviewed);
      let translated:RecipeContent|undefined;
      if(old&&canonicalSource(old[from])===canonicalSource(content))translated=old[target];
      else if(old&&JSON.stringify(translationText(old[from]))===JSON.stringify(translationText(content)))translated=syncSharedStructure(content,old[target]) as RecipeContent||undefined;
      if(!translated)translated=await translateRecipeContent(content,target);
      if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
      const pair={he:from===Language.HE?content:cleanVariantContent(translated),es:from===Language.ES?content:cleanVariantContent(translated),updatedAt:Date.now()};
      validateVariantPair(pair.he,pair.es);
      await runTransaction(db,async transaction=>{
        const ref=doc(db,'recipes',reviewed.id);const snap=await transaction.get(ref);
        if(!snap.exists()||snap.data().deletedAt||revision(snap.data() as Recipe)!==revision(reviewed))throw Error('Recipe changed');
        if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
        checkRecipeDocumentSize({...snap.data(),kosherVariant:pair});
        transaction.update(ref,{kosherVariant:pair});
      },{maxAttempts:1});
      setEditingVariant(null);chooseVersion(reviewed.id,true);return true;
    }catch(e){console.error('Kosher variant save failed',e);alert(loc('לא ניתן לשמור את הגרסה הכשרה. המקור נשמר ללא שינוי והעריכה נשארה בטופס.','No se pudo guardar la versión kasher. La original sigue intacta y los cambios quedan en el formulario.'));return false}
  };
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | 'all'>('all');

  const [draft,setDraft]=useState<Recipe|null>(null);
  const [mobileMenu,setMobileMenu]=useState(false);
  const [installEvent,setInstallEvent]=useState<any>(null);
  useEffect(()=>{const onPrompt=(e:Event)=>{e.preventDefault();setInstallEvent(e)};const installed=()=>setInstallEvent(null);window.addEventListener('beforeinstallprompt',onPrompt);window.addEventListener('appinstalled',installed);return()=>{window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',installed)}},[]);
  const installApp=async()=>{if(installEvent){await installEvent.prompt();setInstallEvent(null)}else alert(loc('ב-Chrome באנדרואיד: לחצי על ⋮ ובחרי הוספה למסך הבית או התקנת אפליקציה. אם האפשרות אינה מופיעה, פתחי את האתר בדפדפן Chrome.','En Chrome para Android, tocá ⋮ y elegí Agregar a la pantalla de inicio o Instalar aplicación.'))};
  type UtilityPage = 'shopping' | 'weekly' | 'photos' | null;
  const readUtilityPage = (): UtilityPage => window.location.hash === '#bulk-photos' ? 'photos' : window.location.hash === '#shopping-list' ? 'shopping' : window.location.hash === '#weekly-menu' ? (WEEKLY_PLANNER_ENABLED ? 'weekly' : 'shopping') : null;
  const [utilityPage,setUtilityPage]=useState<UtilityPage>(readUtilityPage);
  const showPlanner=utilityPage!==null;
  useEffect(()=>{const change=()=>{if(!WEEKLY_PLANNER_ENABLED&&window.location.hash==='#weekly-menu')window.history.replaceState(null,'','#shopping-list');setUtilityPage(readUtilityPage());setSelectedRecipeId(readRecipeId());setShowFilters(false);setMobileMenu(false);window.scrollTo(0,0)};if(!WEEKLY_PLANNER_ENABLED&&window.location.hash==='#weekly-menu')change();window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[]);
  const goShopping=()=>{setEditingVariant(null);setUtilityPage('shopping');setShowFilters(false);setMobileMenu(false);setSelectedRecipeId(null);window.location.hash='shopping-list';window.scrollTo(0,0)};
  const goWeeklyPlanner=()=>{if(!WEEKLY_PLANNER_ENABLED)return;setUtilityPage('weekly');setShowFilters(false);setMobileMenu(false);setSelectedRecipeId(null);window.location.hash='weekly-menu';window.scrollTo(0,0)};
  const goBulkPhotos=()=>{setUtilityPage('photos');setMobileMenu(false);setShowFilters(false);setSelectedRecipeId(null);window.location.hash='bulk-photos';window.scrollTo(0,0)};
  const goBook=()=>{setEditingVariant(null);setUtilityPage(null);setMobileMenu(false);setSelectedRecipe(null);window.scrollTo(0,0)};
  const [importFile,setImportFile]=useState<{mimeType:string;data:string}|null>(null);
  const [fileName,setFileName]=useState('');
  const [showTrash,setShowTrash]=useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [showImportBar, setShowImportBar] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchInTitle, setSearchInTitle] = useState(true);
  const [searchInIngredients, setSearchInIngredients] = useState(true);
  const [onlyCurrentLanguage, setOnlyCurrentLanguage] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [lowCalorieOnly,setLowCalorieOnly]=useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('newest');

  // Scroll to top on view changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedRecipe, showForm, editingRecipe, selectedCategoryId]);

  // Default-category creation requires an authoritative editor snapshot, never
  // an empty, stale or evicted offline cache.
  const categoriesEmptyOnServer=categoryCatalog.serverConfirmed&&!categories.length;
  const seedingCategories=useRef(false);
  // Preserve the original default-category initialization, but only after an
  // authoritative empty response, never from an empty local cache.
  useEffect(()=>{
    if(!canEdit||!categoriesEmptyOnServer||seedingCategories.current)return;
    seedingCategories.current=true;
    void Promise.all(DEFAULT_CATEGORIES.map(cat=>setDoc(doc(db,'categories',cat.id),cat)))
      .catch(err=>console.error('Failed to seed default categories',err))
      .finally(()=>{seedingCategories.current=false});
  },[canEdit,categoriesEmptyOnServer]);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // This editor-only feature updates the image field alone. A fresh server
  // transaction prevents replacing a photo supplied concurrently, recreating a
  // deleted recipe, or changing an entry whose identity/title has changed.
  const handleBulkPhoto = useCallback(async (photo:PhotoEntry,dataUrl:string):Promise<'saved'|'skipped'>=>{
    if(!canEdit||!auth.currentUser||!recipesConfirmed||recipesError)throw Error('הפעולה דורשת חיבור פעיל עם הרשאת עריכה.');
    const editorUid=auth.currentUser.uid;
    const image=await compactRecipeImage(dataUrl);
    if(auth.currentUser?.uid!==editorUid)throw Error('חשבון העריכה השתנה.');
    return runTransaction(db,async transaction=>{
      const ref=doc(db,'recipes',photo.recipeId);
      const snap=await transaction.get(ref);
      if(!snap.exists()||matchPhoto(photo,{...snap.data(),id:snap.id} as Recipe)!=='ready')return 'skipped';
      checkRecipeDocumentSize({...snap.data(),image});
      transaction.update(ref,{image});
      return 'saved';
    },{maxAttempts:1});
  },[canEdit,recipesConfirmed,recipesError]);

  const handleSaveRecipe = useCallback(async (recipeData: Partial<Recipe> & {keepOtherLanguage?:boolean}) => {
    if(!canEdit)return false;
    try{
      const sourceLanguage=recipeData.originalLanguage==='es'?Language.ES:Language.HE;
      const target=sourceLanguage===Language.HE?Language.ES:Language.HE;
      const source=recipeData[sourceLanguage];if(!source)throw Error('Missing recipe');
      const {originalLanguage,translationPending,keepOtherLanguage,...data}=recipeData;
      const saveData:Partial<Recipe>={...data,originalLanguage:sourceLanguage};
      if(editingRecipe&&saveData.lowCalorie===(editingRecipe.lowCalorie===true))delete saveData.lowCalorie;
      const existingSource=editingRecipe?.[sourceLanguage];const existingTarget=editingRecipe?.[target];
      let translated:RecipeContent|undefined;let pending=false;
      if(keepOtherLanguage&&existingTarget&&editingRecipe?.translationPending!==target)translated=syncSharedStructure(source,existingTarget) as RecipeContent||undefined;
      if(!translated&&existingSource&&existingTarget&&editingRecipe?.translationPending!==target&&canonicalSource(existingSource)===canonicalSource(source))translated=existingTarget;
      else if(!translated&&existingSource&&existingTarget&&editingRecipe?.translationPending!==target&&JSON.stringify(translationText(existingSource))===JSON.stringify(translationText(source)))translated=syncSharedStructure(source,existingTarget) as RecipeContent||undefined;
      try{if(!translated)translated=await translateRecipeContent(source,target);}catch(e){console.warn('Translation pending',e);pending=true;}
      if(translated){saveData[target]=translated;saveData.translationPending=null;saveData.translationUpdatedAt=Date.now();}
      else {saveData.translationPending=target; if(target===Language.HE&&!editingRecipe?.he)saveData.he=source;}
      if(typeof saveData.image==='string')saveData.image=await compactRecipeImage(saveData.image);
      if(!canEdit||!auth.currentUser)throw Error('Editor not active');
      if(editingRecipe){
        await runTransaction(db,async transaction=>{const ref=doc(db,'recipes',editingRecipe.id);const snap=await transaction.get(ref);if(!snap.exists()||snap.data().deletedAt)throw Error('Recipe unavailable');const latest=snap.data() as Recipe;for(const l of [Language.HE,Language.ES])if((latest[l]?canonicalSource(latest[l]!):null)!==(editingRecipe[l]?canonicalSource(editingRecipe[l]!):null))throw Error('Recipe changed in another session');if(saveData.lowCalorie!==undefined&&(latest.lowCalorie===true)!==(editingRecipe.lowCalorie===true)&&(latest.lowCalorie===true)!==saveData.lowCalorie)throw Error('Recipe classification changed in another session');if(saveData.image===editingRecipe.image)delete saveData.image;checkRecipeDocumentSize({...latest,...saveData});transaction.update(ref,saveData as any)},{maxAttempts:1});setEditingRecipe(null);
      }else{checkRecipeDocumentSize(saveData);await addDoc(collection(db,'recipes'),{...saveData,createdAt:Date.now()});}
      setShowForm(false);setDraft(null);setSearchQuery('');setSelectedCategoryId('all');if(pending)alert(loc('המתכון נשמר. התרגום לשפה השנייה ממתין להשלמה; המקור לא השתנה.','La receta se guardó. La traducción al otro idioma está pendiente; el original se conservó.'));return true;
    }catch(e){console.error('Recipe save failed',e);alert(loc((e instanceof Error&&/תמונה|גדול מדי/.test(e.message)?e.message:'שמירת המתכון נכשלה.')+' המתכון נשאר בטופס; אפשר לנסות שוב.','No se pudo guardar la receta. Los datos siguen en el formulario; intentá de nuevo.'));return false}
  },[editingRecipe,canEdit,language]);

  const [showKosherImport,setShowKosherImport]=useState(false);
  const [kosherImport,setKosherImport]=useState('');
  const [kosherImportBusy,setKosherImportBusy]=useState(false);
  const [kosherImportNotice,setKosherImportNotice]=useState('');
  const pasteKosherVariants=async()=>{
    if(!canEdit||!recipesConfirmed||recipesError||kosherImportBusy||!auth.currentUser)return;
    const uid=auth.currentUser.uid;let done=0;
    setKosherImportBusy(true);setKosherImportNotice('');
    try{
      if(kosherImport.length>350000)throw Error('Import too large');
      const rows=JSON.parse(kosherImport);
      if(!Array.isArray(rows)||!rows.length||rows.length>5||new Set(rows.map(x=>x.recipeId)).size!==rows.length)throw Error('Choose 1–5 distinct recipes');
      const entries=rows.map(x=>{
        const recipe=recipes.find(r=>r.id===x.recipeId&&!r.deletedAt);
        if(!recipe||recipe.kosherVariant||revision(recipe)!==x.sourceRevision)throw Error('Original changed or a variant already exists');
        const he=cleanVariantContent(x.he),es=cleanVariantContent(x.es);
        validateVariantPair(he,es);
        if(canonicalSource(he)===canonicalSource(recipe.he))throw Error('No changes in variant');
        const pair={he,es,updatedAt:Date.now()};
        checkRecipeDocumentSize({...recipe,kosherVariant:pair});
        return {recipe,pair};
      });
      for(const {recipe,pair} of entries){
        if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
        await runTransaction(db,async tx=>{
          const ref=doc(db,'recipes',recipe.id);const snap=await tx.get(ref);
          if(!snap.exists()||snap.data().deletedAt||snap.data().kosherVariant||revision(snap.data() as Recipe)!==revision(recipe))throw Error('Recipe changed');
          if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
          checkRecipeDocumentSize({...snap.data(),kosherVariant:pair});tx.update(ref,{kosherVariant:pair});
        },{maxAttempts:1});
        done++;
      }
      setKosherImportNotice(loc(`נשמרו ${done} גרסאות כשרות. המקורות לא השתנו.`,`Se guardaron ${done} versiones kasher. Las originales no cambiaron.`));setKosherImport('');
    }catch(e){setKosherImportNotice(loc(`השמירה נעצרה אחרי ${done} גרסאות: `,`Se detuvo después de ${done} versiones: `)+(e instanceof Error?e.message:'Error'));}
    finally{setKosherImportBusy(false)}
  };
  const [showTranslations,setShowTranslations]=useState(false);
  const [translationRunning,setTranslationRunning]=useState(false);
  const [translationNotice,setTranslationNotice]=useState('');
  const [manualTranslation,setManualTranslation]=useState('');
  const [showManualTranslation,setShowManualTranslation]=useState(false);
  const pendingTranslations=recipes.filter(r=>!r.deletedAt&&(!hasTranslation(r,Language.HE)||!hasTranslation(r,Language.ES)));
  const translatePending=async()=>{
    if(!canEdit||!recipesConfirmed||recipesError||translationRunning||!auth.currentUser)return;
    setTranslationRunning(true);setTranslationNotice('');const uid=auth.currentUser.uid;let done=0;
    try{
      for(const r of pendingTranslations.slice(0,5)){
        if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
        const sourceLanguage=r.originalLanguage==='es'?Language.ES:Language.HE;
        const target=sourceLanguage===Language.HE?Language.ES:Language.HE;const source=r[sourceLanguage];if(!source)throw Error('Missing source');
        const content=await translateRecipeContent(source,target);
        if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');
        const result=await runTransaction(db,async transaction=>{const ref=doc(db,'recipes',r.id);const snap=await transaction.get(ref);if(!snap.exists()||snap.data().deletedAt)return false;const latest=snap.data() as Recipe;if(hasTranslation(latest,target)||!latest[sourceLanguage]||canonicalSource(latest[sourceLanguage]!)!==canonicalSource(source))return false;const patch={[target]:content,translationPending:null,translationUpdatedAt:Date.now(),originalLanguage:sourceLanguage};checkRecipeDocumentSize({...latest,...patch});transaction.update(ref,patch);return true;},{maxAttempts:1});
        if(result)done++;
        setTranslationNotice(loc(`תורגמו ${done} מתכונים מתוך ${Math.min(pendingTranslations.length,5)}.`,`Se tradujeron ${done} de ${Math.min(pendingTranslations.length,5)} recetas.`));
      }
    }catch(e){console.warn('Translation batch stopped',e);setTranslationNotice(loc(`התרגום נעצר אחרי ${done} מתכונים. המקורות נשמרו. ${e instanceof Error?e.message:''}`,`La traducción se detuvo después de ${done} recetas. Los originales se conservaron. ${e instanceof Error?e.message:''}`));}
    finally{setTranslationRunning(false)}
  };
  const pasteReviewedTranslations=async()=>{
    if(!canEdit||!recipesConfirmed||recipesError||translationRunning||!auth.currentUser)return;
    setTranslationRunning(true);setTranslationNotice('');let done=0;const uid=auth.currentUser.uid;
    try{if(manualTranslation.length>350000)throw Error(loc('הקובץ הטקסטואלי ארוך מדי','El texto es demasiado largo'));const entries=JSON.parse(manualTranslation);if(!Array.isArray(entries)||!entries.length||entries.length>5||new Set(entries.map(x=>x.recipeId)).size!==entries.length)throw Error(loc('יש להזין עד 5 תרגומים נפרדים','Ingresá hasta 5 traducciones distintas'));
      // Prevalidate all rows before any write and match them to the source revision.
      const records=entries.map(x=>{const r=recipes.find(r=>r.id===x.recipeId&&!r.deletedAt);if(!r)throw Error('Recipe not found');const from=r.originalLanguage==='es'?Language.ES:Language.HE,target=from===Language.HE?Language.ES:Language.HE;const source=r[from];if(!source||hasTranslation(r,target)||x.sourceRevision!==canonicalSource(source))throw Error(loc('המקור השתנה או שכבר קיים תרגום','El original cambió o ya tiene traducción'));return {r,from,target,source,translated:mergeTranslation(source,x.translatedText)};});
      for(const item of records){if(auth.currentUser?.uid!==uid)throw Error('Editor session changed');const result=await runTransaction(db,async transaction=>{const ref=doc(db,'recipes',item.r.id);const snap=await transaction.get(ref);if(!snap.exists()||snap.data().deletedAt)return false;const latest=snap.data() as Recipe;if(hasTranslation(latest,item.target)||!latest[item.from]||canonicalSource(latest[item.from]!)!==canonicalSource(item.source))return false;const patch={[item.target]:item.translated,originalLanguage:item.from,translationPending:null,translationUpdatedAt:Date.now()};checkRecipeDocumentSize({...latest,...patch});transaction.update(ref,patch);return true},{maxAttempts:1});if(result)done++;}
      setTranslationNotice(loc(`נשמרו ${done} תרגומים.`,`Se guardaron ${done} traducciones.`));setManualTranslation('');
    }catch(e){setTranslationNotice(loc(`השמירה נעצרה אחרי ${done} תרגומים: `,`La importación se detuvo después de ${done} traducciones: `)+(e instanceof Error?e.message:'Error'))}
    finally{setTranslationRunning(false)}
  };
  const handleAddCategory = useCallback(async (cat: Omit<Category, 'id'>) => {
    if (!canEdit) return null;
    try {
      const categoriesCol = collection(db, 'categories');
      const full={...cat};try{if(!full.es&&full.he)full.es=await translateCategoryName(full.he,Language.ES);else if(!full.he&&full.es)full.he=await translateCategoryName(full.es,Language.HE)}catch{}if(!full.he)throw Error('Missing Hebrew category');
      const docRef = await addDoc(categoriesCol, full);
      return { ...full, id: docRef.id } as Category;
    } catch (e) {
      console.error("Error adding category:", e);
      return null as any;
    }
  }, [canEdit]);

  const handleUpdateCategory = async (cat: Category) => {
    if (!canEdit) return;
    try {
      const catRef = doc(db, 'categories', cat.id);
      await setDoc(catRef, cat, { merge: true });
    } catch (e) {
      console.error("Error updating category:", e);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!canEdit) return;
    if (window.confirm(loc('האם למחוק קטגוריה זו? מתכונים תחתיה יהפכו לללא קטגוריה.','¿Eliminar la categoría? Las recetas quedarán sin categoría.'))) {
      try {
        await deleteDoc(doc(db, 'categories', id));
      } catch (e) {
        console.error("Error deleting category:", e);
      }
    }
  };

  const handleUrlImport = async () => {
    if (!canEdit) return;
    if (!importUrl.trim() && !importText.trim() && !importFile) return;
    setIsImporting(true);
    try {
      const scrapedContent = await importRecipeFromUrl(importUrl, language, importText, importFile || undefined);
      if (scrapedContent) {
        const categoryId = categories.find(c => c.he === scrapedContent.suggestedCategory || categoryLabel(c,language)===scrapedContent.suggestedCategory)?.id || '';
        const recipesCol = collection(db, 'recipes');
        const newRecipe = {
          createdAt: Date.now(),
          categoryId,
          sourceUrl: importUrl.trim(),

          [Language.HE]: scrapedContent, ...(language===Language.ES?{es:scrapedContent,originalLanguage:'es' as const}:{originalLanguage:'he' as const}),

        };
        setDraft({...newRecipe,id:'draft'}); setEditingRecipe(null); setSelectedRecipe(null); setShowForm(true); setImportFile(null); setFileName('');
        setImportText('');
        setImportUrl('');
        setShowImportBar(false);
      } else {
        alert(UI_STRINGS[language].importError);
      }
    } catch (e) {
      alert(e instanceof Error?e.message:UI_STRINGS[language].importError);
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteRecipe = async (id: string) => {
    if (!canEdit) return;
    if (window.confirm(loc('להעביר את המתכון לסל המחזור?','¿Mover la receta a la papelera?'))) {
      try {
        await setDoc(doc(db, 'recipes', id), {deletedAt:Date.now()}, {merge:true});
        setSelectedRecipe(null);
      } catch (e) {
        console.error("Error deleting recipe:", e);
      }
    }
  };

  useEffect(() => { if (!canEdit) { setShowForm(false); setEditingRecipe(null); setDraft(null); setShowCategoryManager(false); setShowImportBar(false); setShowTrash(false); } }, [canEdit]);

  const t = UI_STRINGS[language];

  const searchIndex=useMemo(()=>new Map(recipes.map(r=>{const c=recipeContent(r,language);return [r.id,{title:normalizeSearch(c.title||''),ingredients:(c.ingredients||[]).map(i=>normalizeSearch(i.name||''))}]})),[recipes,language]);
  const processedRecipes = useMemo(() => {
    const query = normalizeSearch(debouncedQuery.trim());
    const terms = query.split(/\s+/).filter(t => t.length > 0);

    let filtered = recipes.filter(recipe => {
      if(recipe.deletedAt)return false;
      // Category Filter
      if (selectedCategoryId !== 'all' && recipe.categoryId !== selectedCategoryId) return false;
      if(lowCalorieOnly&&recipe.lowCalorie!==true)return false;

      // Text Filter
      if (terms.length === 0) return true;
      const indexed=searchIndex.get(recipe.id);
      return !!indexed&&terms.every(term=>(searchInTitle&&indexed.title.includes(term))||
        (searchInIngredients&&indexed.ingredients.some(name=>name.includes(term))));
    });

    return filtered.sort((a, b) => {
      if (sortOption === 'newest') return b.createdAt - a.createdAt;
      if (sortOption === 'oldest') return a.createdAt - b.createdAt;
      if (sortOption === 'alphabetical') {
        const titleA = recipeContent(a,language).title;
        const titleB = recipeContent(b,language).title;
        return titleA.localeCompare(titleB,locale(language));
      }
      return 0;
    });
  }, [recipes, searchIndex, debouncedQuery, searchInTitle, searchInIngredients, sortOption, selectedCategoryId,language,lowCalorieOnly]);

  // Render the full searchable library progressively instead of mounting every
  // full-resolution image and card on the phone at once.
  const [visibleCount,setVisibleCount]=useState(PAGE_SIZE);
  const moreRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>setVisibleCount(PAGE_SIZE),[debouncedQuery,searchInTitle,searchInIngredients,sortOption,selectedCategoryId,lowCalorieOnly]);
  const galleryActive=!showPlanner&&!selectedRecipeId&&!showForm&&!editingRecipe;
  useEffect(()=>{
    const target=moreRef.current;
    if(!galleryActive||!target||visibleCount>=processedRecipes.length||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();setVisibleCount(n=>Math.min(processedRecipes.length,n+PAGE_SIZE))}},{rootMargin:'480px'});
    observer.observe(target);return()=>observer.disconnect();
  },[galleryActive,visibleCount,processedRecipes.length]);

  if(utilityPage==='photos'){
    if(!canEdit)return <main dir={direction(language)} className="max-w-xl mx-auto p-7 text-center">
      <h1 className="serif text-3xl">{loc("העלאה מרוכזת של תמונות","Carga de fotos en lote")}</h1>
      <p className="my-5">{loc("האפשרות זמינה רק לאחר כניסה לחשבון עם הרשאת עריכה.","Esta opción está disponible al ingresar con permiso de edición.")}</p>
      {!user&&<button className="bg-[#333A31] text-white px-5 py-3" onClick={login}>{loc("כניסה עם Google לעריכה","Ingresar con Google para editar")}</button>}
      <button className="block underline mx-auto mt-5" onClick={goBook}>{loc("חזרה לספר המתכונים","Volver al recetario")}</button>
    </main>;
    return <Suspense fallback={<main className="text-center py-20" role="status">{loc("טוען…","Cargando…")}</main>}><BulkPhotoUpload language={language} recipes={recipes} ready={recipesConfirmed} loadError={recipesError} onClose={goBook} onSave={handleBulkPhoto}/></Suspense>;
  }

  return (
    <div className="mobile-main min-h-screen pb-32 px-3 md:px-12 transition-colors duration-700 font-heebo" dir={direction(language)}>
      <header className="glass-header site-header py-6 mb-8">
        <div className="header-layout max-w-7xl mx-auto flex flex-col items-center gap-4">
          <div className="flex flex-col items-center">
            <h1 
              dir="ltr" className="serif text-3xl md:text-4xl font-light tracking-widest text-[#1C1C1C] cursor-pointer hover:opacity-70 transition-opacity uppercase"
              onClick={() => { goBook(); setSelectedRecipe(null); setShowForm(false); setEditingRecipe(null); setSearchQuery(''); setSelectedCategoryId('all'); }}
            >
              SABOR & MASORET
            </h1>
            <span className="text-[10px] tracking-[0.3em] uppercase text-[#8B7355] mt-1 font-semibold" dir="ltr">L'Art de la Cuisine</span>
          </div>
          
          <LanguageFlags language={language} onChange={l=>{setLanguage(l);const url=new URL(window.location.href);url.searchParams.set('lang',l);window.history.replaceState(null,'',url.href);setSearchQuery('')}} disabled={showForm||!!editingRecipe}/>
          {!showPlanner && <div className="search-area max-w-2xl w-full">
            <div className="relative group">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={loc("חפש מתכון...","Buscá una receta…")}
                className="w-full bg-white border border-[#D7C8A9] rounded-md py-3 ps-4 pe-14 outline-none focus:border-[#8B7355] transition-all text-sm tracking-wide"
              />
              <div className="absolute top-1/2 -translate-y-1/2 flex items-center gap-4 end-2">
                <button aria-label={loc("אפשרויות חיפוש ומיון","Opciones de búsqueda y orden")} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)} className={`p-1.5 transition-colors ${showFilters||lowCalorieOnly ? 'text-[#8B7355]' : 'text-[#1C1C1C]/30 hover:text-[#1C1C1C]'}`}>
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 6h18M6 12h12m-9 6h6" strokeLinecap="round"/></svg>
                </button>
              </div>
            </div>
            {showFilters && (
              <div className="mt-3 w-full bg-white premium-border p-4 rounded-md">
                <div className="mb-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#8B7355] font-bold"><span>{loc("סינון מתכונים","Filtrar recetas")}</span><button type="button" className="underline font-normal" onClick={()=>{setLowCalorieOnly(false)}}>{loc("נקה סינונים","Limpiar filtros")}</button></div>
                  <div className="text-xs text-[#8B7355]">{loc("סוג מתכון","Tipo de receta")}</div>
                  <div className="flex gap-2 flex-wrap" role="group" aria-label={loc("סוג מתכון","Tipo de receta")}>
                    {[false,true].map(value=><button key={String(value)} type="button" aria-pressed={lowCalorieOnly===value} className={`rounded-full border border-[#D7C8A9] px-3 py-2 text-xs ${lowCalorieOnly===value?'bg-[#333A31] text-white':'text-[#806A47]'}`} onClick={()=>setLowCalorieOnly(value)}>{value?loc("דלי קלוריות","Bajas en calorías"):loc("הכל","Todas")}</button>)}
                  </div>
                </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-[11px] uppercase tracking-[0.1em] font-bold text-[#1C1C1C]/60">
                  <div className="space-y-4">
                    <p className="text-[#8B7355] border-b border-[#8B7355]/10 pb-2">{loc("אפשרויות","Opciones")}</p>
                    <div className="flex gap-6">
                      <label className="flex items-center gap-3 cursor-pointer hover:text-[#1C1C1C]">
                        <input type="checkbox" checked={searchInTitle} onChange={() => setSearchInTitle(!searchInTitle)} className="accent-[#1C1C1C]" />
                        <span>{t.title}</span>
                      </label>
                      <label className="flex items-center gap-3 cursor-pointer hover:text-[#1C1C1C]">
                        <input type="checkbox" checked={searchInIngredients} onChange={() => setSearchInIngredients(!searchInIngredients)} className="accent-[#1C1C1C]" />
                        <span>{t.ingredients}</span>
                      </label>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <p className="text-[#8B7355] border-b border-[#8B7355]/10 pb-2">{loc("מיון","Ordenar")}</p>
                    <select value={sortOption} onChange={(e) => setSortOption(e.target.value as SortOption)} className="bg-transparent border-none outline-none cursor-pointer hover:text-[#1C1C1C] w-full">
                      <option value="newest">{loc("חדש ביותר","Más recientes")}</option>
                      <option value="oldest">{loc("ישן ביותר","Más antiguas")}</option>
                      <option value="alphabetical">{loc("א-ת","A-Z")}</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>}

          <div className="desktop-actions flex flex-wrap justify-center items-center gap-2">
            {user ? <button onClick={() => signOut(auth).catch(() => alert(loc("ההתנתקות נכשלה","No se pudo cerrar sesión")))} className="border px-3 py-2 text-xs">{loc("התנתקות","Cerrar sesión")} · {canEdit?loc("עריכה","Edición"):loc("צפייה בלבד","Solo lectura")}</button> : <button onClick={login} className="border px-3 py-2 text-xs">{loc("כניסה עם Google לעריכה","Ingresar con Google para editar")}</button>}
            <button onClick={goBook} className={!showPlanner?"bg-[#333A31] text-white px-4 py-2 text-sm":"border px-4 py-2 text-sm"}>{loc("ספר המתכונים","Recetario")}</button><button onClick={goShopping} className={utilityPage==='shopping'?"bg-[#333A31] text-white px-4 py-2 text-sm":"border border-[#A68C58] px-4 py-2 text-sm"}>{loc("רשימת קניות","Lista de compras")}</button>{WEEKLY_PLANNER_ENABLED&&<button onClick={goWeeklyPlanner} className={utilityPage==='weekly'?"bg-[#333A31] text-white px-4 py-2 text-sm":"border px-4 py-2 text-sm"}>{loc("תפריט שבועי","Menú semanal")}</button>}
            {canEdit && <><button onClick={()=>{goBook();setShowKosherImport(v=>!v)}} className="border border-[#8B7355] px-3 py-2 text-xs">{loc("ייבוא גרסאות כשרות","Importar versiones kasher")}</button><button onClick={()=>{goBook();setShowTranslations(v=>!v)}} className="border border-[#8B7355] px-3 py-2 text-xs">{loc("תרגום מתכונים","Traducir recetas")}</button><button onClick={goBulkPhotos} className="border border-[#8B7355] px-3 py-2 text-xs">{loc("העלאה מרוכזת של תמונות","Carga de fotos en lote")}</button><button onClick={()=>{goBook();setShowTrash(v=>!v)}} className="border px-3 py-2 text-xs">{loc("סל מחזור","Papelera")}</button><button disabled={!recipesConfirmed||!categoryCatalog.serverConfirmed||!!recipesError} onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({recipes,categories,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}));a.download='sabor-masoret-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}} className="border px-3 py-2 text-xs">{loc("גיבוי","Copia de seguridad")}</button></>}
            {!canEdit && <span className="text-xs text-[#8B7355]">{loc("צפייה בלבד","Solo lectura")}</span>}
            <button disabled={!recipes.length} onClick={() => printEdition(recipes)} className="border border-[#8B7355] px-3 py-2 text-xs">{loc("הדפסת כל הספר / PDF","Imprimir libro completo / PDF")}</button>
            {selectedRecipe && <button onClick={() => printEdition([selectedRecipe],false)} className="border border-[#8B7355] px-3 py-2 text-xs">{loc("הדפסת מתכון","Imprimir receta")}</button>}
            {canEdit && <><button 
              onClick={() => {goBook();setShowImportBar(!showImportBar)}} 
              className={`p-2 transition-colors ${showImportBar ? 'text-[#8B7355]' : 'text-[#1C1C1C]/40 hover:text-[#1C1C1C]'}`}
              title={t.importFromUrl}
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
            <button onClick={() => {goBook();setShowCategoryManager(true)}} className="p-2 text-[#1C1C1C]/40 hover:text-[#1C1C1C] transition-colors" title={t.manageCategories}>
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            </button>
            <button onClick={() => { goBook(); setDraft(null); setShowForm(true); setSelectedRecipe(null); setEditingRecipe(null); }} className="bg-[#1C1C1C] text-white px-6 py-3 text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-[#8B7355] transition-all">
              {t.addRecipe}
            </button></>}
          </div>
        </div>
      </header>

      <Suspense fallback={<main className="max-w-7xl mx-auto text-center py-24 text-[#806A47]" role="status">{loc("טוען…","Cargando…")}</main>}>
      {showPlanner ? <main className="max-w-7xl mx-auto">{WEEKLY_PLANNER_ENABLED&&utilityPage==='weekly'?<WeeklyPlanner recipes={recipes.filter(r=>!r.deletedAt)} categories={categories} onClose={goBook}/>:<ShoppingList recipes={shoppingRecipes} variantVersions={variantVersions} categories={categories} loaded={recipesLoaded} onClose={goBook} language={language}/>}</main> : <>
      {canEdit&&showKosherImport&&<section className="max-w-3xl mx-auto border border-[#D7C8A9] bg-white p-5 mb-6">
        <div className="flex justify-between items-center"><h2 className="serif text-2xl">{loc('ייבוא גרסאות כשרות','Importar versiones kasher')}</h2><button type="button" aria-label={loc('סגירת ייבוא גרסאות','Cerrar importación de versiones')} onClick={()=>setShowKosherImport(false)}>✕</button></div>
        <p className="text-xs my-3">{loc('אפשר להדביק עד 5 גרסאות בדוקות בשתי השפות. המקור, התמונה והקטגוריה נשארים ללא שינוי. גרסה קיימת לא תוחלף.','Pegá hasta 5 versiones revisadas en ambos idiomas. La original, foto y categoría se conservan. No se reemplazan versiones existentes.')}</p>
        <textarea aria-label={loc('נתוני גרסאות כשרות','Datos de versiones kasher')} value={kosherImport} onChange={e=>setKosherImport(e.target.value)} dir="ltr" className="w-full min-h-[100px] border p-3"/>
        <button type="button" disabled={!recipesConfirmed||!!recipesError||kosherImportBusy||!kosherImport.trim()} onClick={pasteKosherVariants} className="bg-[#6B593F] text-white p-3 disabled:opacity-40">{loc('שמירת גרסאות בדוקות','Guardar versiones revisadas')}</button>
        <p role="status" className="text-sm mt-2">{kosherImportNotice}</p>
      </section>}
      {canEdit&&showTranslations&&<section className="max-w-3xl mx-auto bg-white border border-[#D7C8A9] p-5 mb-6"><div className="flex justify-between items-center gap-2"><h2 className="serif text-2xl">{loc('תרגום המתכונים','Traducción de recetas')}</h2><button type="button" className="p-2" onClick={()=>setShowTranslations(false)} aria-label={loc('סגירה','Cerrar')}>✕</button></div><p className="text-sm my-3">{loc(`${pendingTranslations.length} מתכונים ממתינים לתרגום. התרגום נשמר באותו מתכון, בלי לשנות את המקור או התמונות.`,`${pendingTranslations.length} recetas pendientes. La traducción se guarda en la misma receta sin modificar el original ni las imágenes.`)}</p><button type="button" disabled={!pendingTranslations.length||!recipesConfirmed||translationRunning||!!recipesError} onClick={translatePending} className="bg-[#333A31] text-white px-4 py-3 disabled:opacity-40">{translationRunning?t.translateLoading:loc('תרגם עד 5 מתכונים','Traducir hasta 5 recetas')}</button><button type="button" className="block text-xs underline mt-3" onClick={()=>setShowManualTranslation(v=>!v)}>{loc('הדבקת תרגום בדוק','Pegar traducción revisada')}</button>{showManualTranslation&&<div className="mt-3 space-y-2"><p className="text-xs">{loc('הדביקי נתוני תרגום מובנים (עד 5 מתכונים), כולל מזהה המתכון וגרסת המקור. רק מתכונים שטרם תורגמו יעודכנו.','Pegá datos de hasta 5 traducciones con identificador y versión original. Solo se actualizarán recetas sin traducción.')}</p><textarea aria-label={loc('נתוני תרגום','Datos de traducción')} value={manualTranslation} onChange={e=>setManualTranslation(e.target.value)} className="block w-full border p-2 min-h-[100px]" dir="ltr"/><button type="button" disabled={translationRunning||!manualTranslation.trim()||!recipesConfirmed||!!recipesError} onClick={pasteReviewedTranslations} className="border px-3 py-2">{loc('שמירת תרגומים בדוקים','Guardar traducciones revisadas')}</button></div>}<p role="status" className="text-sm mt-3">{translationNotice}</p></section>}
      {language===Language.ES&&pendingTranslations.length>0&&!canEdit&&<div role="status" className="max-w-3xl mx-auto text-center text-xs text-[#806A47] mb-5">{pendingTranslations.length} recetas todavía están pendientes de traducción.</div>}
      {canEdit && showTrash && <section className="max-w-5xl mx-auto border p-5 mb-6 bg-white"><h2 className="serif text-2xl">{loc("סל מחזור","Papelera")}</h2>{recipes.filter(r=>r.deletedAt).length===0&&<p>{loc("אין מתכונים בסל","No hay recetas en la papelera")}</p>}{recipes.filter(r=>r.deletedAt).map(r=><div key={r.id} className="flex justify-between border-b p-3"><span>{recipeContent(r,language).title}</span><button className="underline" onClick={async()=>{try{await setDoc(doc(db,'recipes',r.id),{deletedAt:null},{merge:true})}catch{alert(loc("השחזור נכשל","No se pudo restaurar"))}}}>{loc("שחזור","Restaurar")}</button></div>)}</section>}
      {canEdit && showImportBar && (
        <div className="max-w-7xl mx-auto mb-12 animate-in slide-in-from-top-4 duration-500">
          <div className="bg-white premium-border p-6 flex flex-col md:flex-row gap-4 items-center shadow-xl">
            <input 
              type="text" 
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder={loc("קישור לאינסטגרם או לאתר מתכונים","Enlace a Instagram o a una receta")}
              className="flex-1 w-full bg-[#F5F5F0] border-none py-3 px-4 outline-none text-sm"
            />
            <textarea value={importText} onChange={e => setImportText(e.target.value)} placeholder={loc("אם הקישור חסום, הדביקי כאן את תיאור הפוסט או המתכון","Si el enlace está bloqueado, pegá el texto de la publicación o de la receta")} className="w-full bg-[#F5F5F0] p-3 text-sm" />
            <label className="text-xs">{loc("צילום או PDF","Foto o PDF")}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2500000){alert('הקובץ גדול מדי, עד 2.5MB');return;}const reader=new FileReader();reader.onload=()=>{setImportFile({mimeType:file.type,data:String(reader.result).split(',')[1]});setFileName(file.name)};reader.readAsDataURL(file)}} />{fileName&&<button onClick={()=>{setImportFile(null);setFileName('')}}>{loc("הסר","Quitar")} {fileName}</button>}</label>
            <button 
              onClick={handleUrlImport}
              disabled={isImporting || (!importUrl.trim() && !importText.trim() && !importFile)}
              className="bg-[#8B7355] text-white px-8 py-3 text-[10px] font-bold uppercase tracking-[0.2em] disabled:opacity-50 min-w-[180px] flex items-center justify-center gap-2"
            >
              {isImporting && <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>}
              {isImporting ? t.importing : t.importFromUrl}
            </button>
            <button onClick={() => setShowImportBar(false)} className="text-[#1C1C1C]/30 hover:text-[#1C1C1C] p-2">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        </div>
      )}

      {/* Category Tabs */}
      {!showForm && !editingRecipe && !selectedRecipeId && (
        <div className="mobile-category-tabs max-w-7xl mx-auto mb-16 overflow-x-auto">
          <div className="flex gap-8 border-b border-[#1C1C1C]/5 pb-4 min-w-max items-center">
            <button 
              onClick={() => setSelectedCategoryId('all')}
              className={`text-[10px] uppercase tracking-[0.3em] font-bold transition-all ${selectedCategoryId === 'all' ? 'text-[#1C1C1C] border-b border-[#1C1C1C] pb-4 -mb-[17px]' : 'text-[#1C1C1C]/30 hover:text-[#1C1C1C]'}`}
            >
              {t.allCategories}
            </button>
            {categories.map(cat => (
              <button 
                key={cat.id} 
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`text-[10px] uppercase tracking-[0.3em] font-bold transition-all ${selectedCategoryId === cat.id ? 'text-[#1C1C1C] border-b border-[#1C1C1C] pb-4 -mb-[17px]' : 'text-[#1C1C1C]/30 hover:text-[#1C1C1C]'}`}
              >
                {categoryLabel(cat,language)}
              </button>
            ))}
            {canEdit && <button 
              onClick={() => setShowCategoryManager(true)}
              className="text-[#8B7355] hover:text-[#1C1C1C] transition-colors p-2 flex items-center justify-center border border-[#8B7355]/20 rounded-full w-6 h-6 ml-4"
              title={t.manageCategories}
            >
              <span className="text-xs font-bold">+</span>
            </button>}
          </div>
        </div>
      )}

      {canEdit && showCategoryManager && (
        <CategoryManager 
          categories={categories} 
          language={language} 
          onAdd={handleAddCategory} 
          onUpdate={handleUpdateCategory} 
          onDelete={handleDeleteCategory} 
          onClose={() => setShowCategoryManager(false)} 
        />
      )}

      <main className="max-w-7xl mx-auto">
        {canEdit&&editingVariant&&selectedRecipe?.id===editingVariant.original.id ? (
          <RecipeForm key={'kosher:'+editingVariant.original.id} variantMode language={language} categories={categories} initialRecipe={editingVariant.initial} onSave={handleSaveKosherVariant} onCancel={()=>setEditingVariant(null)} onAddCategory={async()=>null}/>
        ) : (canEdit && (showForm || editingRecipe)) ? (
          <RecipeForm 
            language={language} 
            categories={categories}
            initialRecipe={editingRecipe || undefined}
            draft={draft || undefined}
            onSave={handleSaveRecipe} 
            onCancel={() => { setShowForm(false); setEditingRecipe(null); setDraft(null); }} 
            onAddCategory={handleAddCategory}
          />
        ) : selectedRecipeId && !selectedRecipe ? (
          <div className="text-center py-24 text-[#806A47]" role="status">{recipesLoaded?loc('המתכון לא נמצא או הוסר.','No se encontró la receta o fue eliminada.'):loc('טוען את המתכון…','Cargando receta…')}{recipesLoaded&&<button className="block mx-auto mt-4 underline" onClick={()=>setSelectedRecipe(null)}>{loc("חזרה לספר המתכונים","Volver al recetario")}</button>}</div>
        ) : selectedRecipe ? (
          <div className="animate-in fade-in duration-700">
            <button onClick={() => setSelectedRecipe(null)} className="mb-12 text-[#1C1C1C]/40 hover:text-[#8B7355] text-[10px] uppercase tracking-[0.3em] font-bold flex items-center gap-4 transition-all">
              <span className="text-lg">{language===Language.HE?"←":"←"}</span> {loc("חזרה לגלריה","Volver al recetario")}
            </button>
            <RecipeView 
              recipe={selectedRecipe} 
              canEdit={canEdit}
              language={language} 
              onUpdate={async (updated) => { if (!canEdit) return; try { const image=await compactRecipeImage(updated.image||'');checkRecipeDocumentSize({...updated,image});await setDoc(doc(db, "recipes", updated.id), {image}, { merge: true }); setSelectedRecipe({...updated,image}); } catch { alert(loc("שמירת התמונה נכשלה","No se pudo guardar la imagen")); } }}
              kosher={kosherIds.has(selectedRecipe.id)}
              onVariantChange={value=>chooseVersion(selectedRecipe.id,value)}
              onAddToShopping={recipesLoaded&&!recipesError?()=>{try{addRecipeToShopping(selectedRecipe.id,shoppingRecipes,variantVersions);goShopping()}catch{alert(loc('לא ניתן לעדכן את רשימת הקניות. נסי שוב לאחר טעינת המתכונים.','No se pudo actualizar la lista. Intentá cuando terminen de cargar las recetas.'))}}:undefined}
              onEditKosher={canEdit&&recipesConfirmed&&!recipesError?()=>beginKosherVariant(selectedRecipe):undefined}
              onEdit={() => { setEditingRecipe(selectedRecipe); }}
              onDelete={() => handleDeleteRecipe(selectedRecipe.id)}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 md:gap-10 lg:gap-16 animate-in fade-in duration-1000">
            {lowCalorieOnly&&<div className="col-span-full text-xs text-[#806A47] flex justify-between items-center"><span>{processedRecipes.length} {loc("מתכונים","recetas")}{lowCalorieOnly?loc(" • דלי קלוריות"," • Bajas en calorías"):""}</span><button type="button" className="underline" onClick={()=>{setLowCalorieOnly(false)}}>{loc("נקה סינונים","Limpiar filtros")}</button></div>}
            {recipesError&&<div role="alert" className="col-span-full text-center border border-[#D7C8A9] p-5"><p>{recipesError}</p><button className="underline mt-3" onClick={()=>setReloadRecipes(v=>v+1)}>{loc("נסה שוב","Intentá de nuevo")}</button></div>}
            {processedRecipes.length === 0 ? (
              <div className="col-span-full py-40 text-center text-[#1C1C1C]/20 serif italic text-3xl">{recipesError?loc('טעינת המתכונים נכשלה','No se pudieron cargar las recetas'):!recipesLoaded?loc('טוען את המתכונים…','Cargando recetas…'):recipes.length?loc('אין מתכונים התואמים לסינון','No hay recetas que coincidan con los filtros'):loc('לא נמצאו מתכונים במסד הנתונים','No hay recetas guardadas')}</div>
            ) : (
              processedRecipes.slice(0,visibleCount).map((recipe,index) => (
                <RecipeCard 
                  key={recipe.id} 
                  recipe={recipe} 
                  language={language} 
                  onOpen={setSelectedRecipe} 
                  categories={categories} 
                  priority={index<3}
                />
              ))
            )}
            {visibleCount<processedRecipes.length&&<div ref={moreRef} className="col-span-full text-center py-7"><button type="button" onClick={()=>setVisibleCount(n=>Math.min(processedRecipes.length,n+PAGE_SIZE))} className="border border-[#D7C8A9] px-5 py-3 text-sm">{loc("הצגת מתכונים נוספים","Mostrar más recetas")} ({Math.min(visibleCount,processedRecipes.length)} {loc("מתוך","de")} {processedRecipes.length})</button></div>}
          </div>
        )}
      </main>
      </>}
      </Suspense>
      {mobileMenu&&<div className="mobile-menu md:hidden" role="dialog" aria-label={loc("תפריט","Menú")}>{WEEKLY_PLANNER_ENABLED&&<button onClick={goWeeklyPlanner}>{loc("תפריט שבועי","Menú semanal")}</button>}<button onClick={()=>{setMobileMenu(false);installApp()}}>{loc("התקנה במסך הבית","Instalar en la pantalla de inicio")}</button><button onClick={()=>{setMobileMenu(false);printEdition(recipes)}}>{loc("הדפסת הספר","Imprimir recetario")}</button>{user?<button onClick={()=>{setMobileMenu(false);signOut(auth).catch(()=>alert(loc('ההתנתקות נכשלה','No se pudo cerrar sesión')))}}>{loc("התנתקות","Cerrar sesión")}</button>:<button onClick={()=>{setMobileMenu(false);login()}}>{loc("כניסה עם Google לעריכה","Ingresar con Google para editar")}</button>}{canEdit&&<><button onClick={()=>{goBook();setShowKosherImport(true)}}>{loc("ייבוא גרסאות כשרות","Importar versiones kasher")}</button><button onClick={()=>{goBook();setShowTranslations(true)}}>{loc("תרגום מתכונים","Traducir recetas")}</button><button onClick={goBulkPhotos}>{loc("העלאה מרוכזת של תמונות","Carga de fotos en lote")}</button><button onClick={()=>{goBook();setShowImportBar(true);window.scrollTo(0,0)}}>{loc("ייבוא מתכון באמצעות AI","Importar receta con IA")}</button><button onClick={()=>{goBook();setShowCategoryManager(true)}}>{loc("ניהול קטגוריות","Administrar categorías")}</button><button onClick={()=>{goBook();setShowTrash(true);window.scrollTo(0,0)}}>{loc("סל מחזור","Papelera")}</button><button disabled={!recipesConfirmed||!categoryCatalog.serverConfirmed||!!recipesError} onClick={()=>{setMobileMenu(false);const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({recipes,categories},null,2)],{type:'application/json'}));a.download='sabor-masoret-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}>{loc("הורדת גיבוי","Descargar copia de seguridad")}</button></>}</div>}
      <nav className="mobile-nav" aria-label={loc("ניווט ראשי","Navegación principal")}><button onClick={()=>{goBook();setShowForm(false);setEditingRecipe(null);setDraft(null);setSelectedRecipe(null);setShowImportBar(false);setShowTrash(false);setSelectedCategoryId('all');setSearchQuery('');setLowCalorieOnly(false);window.scrollTo(0,0)}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 10l9-7 9 7v10H3z M9 20v-7h6v7"/></svg>{loc("ספר","Recetario")}</button><button onClick={goShopping} aria-label={loc("רשימת קניות","Lista de compras")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h7M9 14h7M9 18h7"/></svg>{loc("קניות","Compras")}</button><button onClick={()=>{setMobileMenu(false);if(!canEdit){login();return}setDraft(null);setSelectedRecipe(null);setEditingRecipe(null);setShowForm(true);goBook();setShowImportBar(false)}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg>{loc("מתכון חדש","Nueva receta")}</button><button aria-expanded={mobileMenu} onClick={()=>setMobileMenu(v=>!v)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 6h16M4 12h16M4 18h16"/></svg>{loc("עוד","Más")}</button></nav>
      <div className="hidden md:block"><ScrollToTop /></div>
    </div>
  );
};

export default App;
