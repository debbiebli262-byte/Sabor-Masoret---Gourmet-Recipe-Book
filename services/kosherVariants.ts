import {Recipe, RecipeContent, KosherVariant, Unit} from '../types';
import {canonicalSource} from './translationCore';

// The alternative is a separately reviewed recipe body, never an edit of the original.
export function availableKosherVariant(recipe:Recipe):KosherVariant|null {
  const v=recipe.kosherVariant;
  return v?.he?.title&&v.es?.title&&Array.isArray(v.he.ingredients)&&Array.isArray(v.es.ingredients)&&Array.isArray(v.he.instructions)&&Array.isArray(v.es.instructions)?v:null;
}
export function contentForVariant(recipe:Recipe, kosher:boolean):Recipe {
  const v=kosher&&availableKosherVariant(recipe);
  if(!v)return recipe;
  return {...recipe,he:v.he,es:v.es,translationPending:null};
}
export function forVariantPrinting(recipe:Recipe,kosher:boolean):Recipe {
  const v=kosher&&availableKosherVariant(recipe);
  if(!v)return recipe;
  const note=(c:RecipeContent,label:string)=>({...c,notes:[label,c.notes].filter(Boolean).join('\n')});
  return {...recipe,he:note(v.he,'גרסה כשרה: יש להשתמש במצרכים בעלי הכשר ובכלים מתאימים.'),es:note(v.es,'Versión kasher: usá ingredientes con certificación y utensilios adecuados.'),translationPending:null};
}
export function revision(recipe:Recipe):string {
  return JSON.stringify([recipe.he?canonicalSource(recipe.he):null,recipe.es?canonicalSource(recipe.es):null,
    recipe.kosherVariant?.he?canonicalSource(recipe.kosherVariant.he):null,recipe.kosherVariant?.es?canonicalSource(recipe.kosherVariant.es):null]);
}
const allowedUnits=new Set<Unit>(['gram','kg','tsp','tbsp','cup','pinch','drizzle','drops','units','ml','liters','none','toTaste']);
export function cleanVariantContent(raw:RecipeContent):RecipeContent {
  if(!raw||typeof raw.title!=='string'||typeof raw.description!=='string'||!Array.isArray(raw.ingredients)||!Array.isArray(raw.instructions))throw Error('Invalid variant content');
  if(raw.ingredients.some(i=>typeof i.id!=='string'||!i.id||typeof i.name!=='string'||typeof i.category!=='string'||!allowedUnits.has(i.unit)||!Number.isFinite(i.amount)||i.amount<0)||
     raw.instructions.some(s=>typeof s.id!=='string'||!s.id||typeof s.text!=='string'||typeof s.category!=='string'))throw Error('Invalid variant rows');
  const notes=raw.notes??'',ovenInstructions=raw.ovenInstructions??'';
  if(typeof notes!=='string'||typeof ovenInstructions!=='string')throw Error('Invalid variant notes');
  return {title:raw.title,description:raw.description,ingredients:raw.ingredients.map(({id,name,amount,unit,category})=>({id,name,amount,unit,category})),instructions:raw.instructions.map(({id,text,category})=>({id,text,category})),notes,ovenInstructions};
}
export function validateVariantPair(he:RecipeContent,es:RecipeContent):void {
  if(!he.title.trim()||!es.title.trim()||!he.ingredients.length||!he.instructions.length||he.ingredients.length!==es.ingredients.length||he.instructions.length!==es.instructions.length)throw Error('Invalid variant');
  for(const [a,b] of he.ingredients.map((i,n)=>[i,es.ingredients[n]])) {
    if(!a.name.trim()||!b.name.trim()||a.id!==b.id||a.amount!==b.amount||a.unit!==b.unit||!Number.isFinite(a.amount)||a.amount<0)throw Error('Mismatching ingredients');
  }
  if(new Set(he.ingredients.map(i=>i.id)).size!==he.ingredients.length||new Set(he.instructions.map(s=>s.id)).size!==he.instructions.length||he.instructions.some((s,n)=>!s.text.trim()||!es.instructions[n].text.trim()||s.id!==es.instructions[n].id))throw Error('Mismatching instructions');
}
const PREFERENCE_KEY='sabor-kosher-choices-v1';
export function loadVariantChoices():string[] {
  try {const parsed=JSON.parse(localStorage.getItem(PREFERENCE_KEY)||'[]');return Array.isArray(parsed)?parsed.filter(i=>typeof i==='string'):[];}catch{return [];}
}
export function persistVariantChoices(choices:string[]):void {try{localStorage.setItem(PREFERENCE_KEY,JSON.stringify(choices))}catch{}}
