import { useEffect, useRef, useState } from 'react';
import { Language, type Recipe } from '../types';
import { hasTranslation } from './localization';
import { formatIngredientQuantity, isQualitativeUnit } from '../constants';
import { initialShopping, readLocal } from './planning';

export const SHOPPING_V3_KEY = 'sabor-shopping-v3';
export const DEPARTMENTS = [
  ['produce','ירקות ופירות'], ['dairy','חלב וביצים'], ['meat','בשר ודגים'],
  ['bakery','לחמים ומאפים'], ['pantry','מזווה וקטניות'], ['spices','תבלינים ורטבים'],
  ['frozen','מוצרים קפואים'], ['drinks','משקאות'], ['household','ניקיון ובית'], ['other','כללי']
] as const;
export type Department = typeof DEPARTMENTS[number][0];
export type GroceryStatus = 'pending' | 'bought' | 'home';
export type GroceryItem = {
  id: string; name: string; quantity: string; department: Department; status: GroceryStatus;
  source: 'recipe' | 'manual'; baseQuantity?: string; removed?: boolean; nameEs?:string; quantityEs?:string; baseName?:string;
};
export type ShoppingListState = {
  recipeIds: string[]; items: GroceryItem[]; variantKey?: string; hideDone: boolean; initialized: boolean; legacyChecked: string[];
};
export const departmentLabel=(id:Department,label:string,language:Language)=>language===Language.ES?({produce:'Frutas y verduras',dairy:'Lácteos y huevos',meat:'Carnes y pescados',bakery:'Panadería',pantry:'Almacén y legumbres',spices:'Condimentos y salsas',frozen:'Congelados',drinks:'Bebidas',household:'Limpieza y hogar',other:'General'}[id]):label;
export const groceryName=(item:GroceryItem,language:Language)=>language===Language.ES&&item.nameEs&&(!item.baseName||item.name===item.baseName)?item.nameEs:item.name;
export const groceryQuantity=(item:GroceryItem,language:Language)=>language===Language.ES&&item.quantityEs!==undefined&&item.quantity===item.baseQuantity?item.quantityEs:item.quantity;
const rules: [Department, RegExp][] = [
  ['household', /נייר טואלט|נייר סופג|סבון|שמפו|אקונומיקה|מרכך כביסה|שקיות אשפה|ניקוי|מדיח/i],
  ['frozen', /קפוא|גלידה|סורבה/],
  ['dairy', /משקה חלבון|מעדן|חלב(?![ון])|ביצ[היםת]|גבינ|יוגורט|שמנת|חמאה(?!\s*בוטנים)|ריקוטה|מוצרלה|פרמז[ן׳]|מסקרפונה|קוטג|פטה|קשקבל|צפתית|בולגרית|לבנה|חלב מרוכז/],
  ['meat', /בשר|עוף|פרגית|הודו|בקר|עגל|טונה טרי|סלמון|דג[ים]?\s|פילה|שניצל|שרימפס|נקניק/],
  ['spices', /מלח|פלפל שחור|פלפל לבן|פפריקה|כמון|כורכום|קינמון|תבלין|תמצית וניל|מקל וניל|מחית וניל|אורגנו|טימין|רוזמרין|ראס אל|הל |ציפורן|רוטב|חומץ|סויה|טחינה|חרדל|מיונז|קטשופ|שמן|סומק|אבקת מרק/],
  ['pantry', /קמח|סוכר|שמרים|אבקת אפייה|סודה לשתייה|אורז|פסטה|פתיתים|קוסקוס|עדשים|שעועית יבשה|גרגירי חומוס|שיבולת|קוואקר|קקאו|שוקולד|קינדר|אגוז|שקד|בוטנים|פיסטוק|פקאן|קורנפלור|שומשום|דבש|סילאן|ריבה|שימורים|טונה|קרקרים|פירורי לחם|אטריות|נודלס|פודינג|ג׳לטין/],
  ['bakery', /לחם|לחמני|פיתה|פיתות|בגט|טורטיי|חלה|בצק עלים|קרואסון/],
  ['drinks', /מים מינרל|מי סודה|מיץ|קפה|(?:^|\s)תה(?:$|\s)|קולה|יין|בירה|משקה/],
  ['produce', /עגבני|מלפפון|מלפפונ|אבוקדו|בצל|שום|גזר|תפוח|תפו"ח|תפוא|בטטה|קישוא|חציל|פלפל|חסה|כרוב|ברוקולי|כרובית|פטריות|סלרי|פטרוזיליה|כוסברה|שמיר|נענע|בזיליקום|לימון|תפוז|בננה|תות|ענב|מלון|אבטיח|מנגו|אננס|קיווי|אגס|אפרסק|שזיף|צנון|סלק|תרד|כרישה|ארטישוק|אוכמני|פטל|קלמנטינה|רימון|זיתים|תירס טרי/]
];
export function guessDepartment(name: string): Department {
  return rules.find(([, regex])=>regex.test(name))?.[0] || 'other';
}
export const newId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function manualItem(name: string, quantity: string, department: Department | 'auto'): GroceryItem {
  return {id:'manual:'+newId(),name:name.trim(),quantity:quantity.trim(),department:department==='auto'?guessDepartment(name):department,status:'pending',source:'manual'};
}
export function loadShopping(): ShoppingListState {
  const saved = readLocal<ShoppingListState | null>(SHOPPING_V3_KEY,null);
  if (saved && Array.isArray(saved.items) && Array.isArray(saved.recipeIds)) {
    return {...saved,hideDone:!!saved.hideDone,initialized:!!saved.initialized,legacyChecked:Array.isArray(saved.legacyChecked)?saved.legacyChecked:[]};
  }
  const old = initialShopping();
  return {recipeIds:old.recipeIds,items:[],hideDone:false,initialized:old.recipeIds.length===0,legacyChecked:old.checked};
}
export function updateRecipeItems(state: ShoppingListState, recipeIds: string[], recipes: Recipe[]): ShoppingListState {
  const byId = new Map(recipes.map(r=>[r.id,r]));
  const totals = new Map<string,{name:string;nameEs?:string;unit:string;amount:number;legacy:Set<string>}>();
  for (const id of recipeIds) {
    const recipe=byId.get(id);
    for (const ingredient of recipe?.he?.ingredients || []) {
      if (typeof ingredient.name!=='string' || !ingredient.name.trim() || !Number.isFinite(ingredient.amount) || ingredient.amount<0) continue;
      const name=ingredient.name.trim(), normalized=name.toLowerCase().replace(/\s+/g,' ');
      const unit=ingredient.unit==='kg'?'gram':ingredient.unit==='liters'?'ml':ingredient.unit;
      const amount=ingredient.amount*(ingredient.unit==='kg'||ingredient.unit==='liters'?1000:1);
      const key='recipe:'+normalized+'|'+unit;
      const translated=recipe&&hasTranslation(recipe,Language.ES)?recipe.es?.ingredients.find(i=>i.id===ingredient.id)?.name:undefined;
      const entry=totals.get(key)||{name,unit,amount:0,legacy:new Set<string>()};if(!entry.nameEs&&translated)entry.nameEs=translated;
      if(!isQualitativeUnit(unit))entry.amount+=amount;
      entry.legacy.add(name.toLowerCase()+'|'+ingredient.unit);
      totals.set(key,entry);
    }
  }
  const previous=new Map(state.items.map(i=>[i.id,i]));
  const generated:GroceryItem[]=[];
  for (const [id, entry] of totals) {
    const display=entry.unit==='gram'&&entry.amount>=1000?{amount:entry.amount/1000,unit:'kg'}:entry.unit==='ml'&&entry.amount>=1000?{amount:entry.amount/1000,unit:'liters'}:entry;
    const quantity=formatIngredientQuantity(display);const quantityEs=formatIngredientQuantity(display,Language.ES);
    const old=previous.get(id);
    if(old) {
      const unchanged=old.baseQuantity===quantity;
      generated.push({...old,baseName:entry.name,nameEs:entry.nameEs,quantityEs,baseQuantity:quantity,quantity:unchanged?old.quantity:quantity,status:unchanged?old.status:'pending'});
    } else generated.push({id,name:entry.name,baseName:entry.name,nameEs:entry.nameEs,quantityEs,quantity,baseQuantity:quantity,department:guessDepartment(entry.name),status:!state.initialized&&[...entry.legacy].every(key=>state.legacyChecked.includes(key))?'bought':'pending',source:'recipe'});
  }
  return {...state,recipeIds,items:[...generated,...state.items.filter(i=>i.source==='manual')],initialized:true,legacyChecked:[]};
}
export function shoppingVariantKey(ids:string[],versions:Record<string,string>):string {
  return [...new Set(ids)].filter(id=>versions[id]).sort().map(id=>id+':'+versions[id]).join('|');
}
export function addRecipeToShopping(recipeId:string,recipes:Recipe[],versions:Record<string,string>):void {
  const state=loadShopping();
  const ids=state.recipeIds.includes(recipeId)?state.recipeIds:[...state.recipeIds,recipeId];
  if(ids.some(id=>!recipes.some(r=>r.id===id)))throw Error('Some selected recipes are unavailable');
  const next={...updateRecipeItems(state,ids,recipes),variantKey:shoppingVariantKey(ids,versions)};
  localStorage.setItem(SHOPPING_V3_KEY,JSON.stringify(next));
}
export function blankShopping(): ShoppingListState {
  return {recipeIds:[],items:[],hideDone:false,initialized:true,legacyChecked:[]};
}
export function useShoppingState() {
  const [state,setState]=useState(loadShopping);
  const ref=useRef(state);
  const [storageError,setStorageError]=useState(false);
  const change=(update:(value:ShoppingListState)=>ShoppingListState)=>{
    const next=update(ref.current);
    ref.current=next;setState(next);
    try { localStorage.setItem(SHOPPING_V3_KEY,JSON.stringify(next));setStorageError(false); }
    catch {setStorageError(true)}
  };
  useEffect(()=>{
    const refresh=()=>{const next=loadShopping();ref.current=next;setState(next)};
    const onStorage=(event:StorageEvent)=>{if(event.key===SHOPPING_V3_KEY||event.key===null)refresh()};
    window.addEventListener('storage',onStorage);
    window.addEventListener('pageshow',refresh);
    return ()=>{window.removeEventListener('storage',onStorage);window.removeEventListener('pageshow',refresh)};
  },[]);
  return {state,change,storageError};
}
