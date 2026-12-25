/** Draft localization core: translate text only, never quantities or row IDs. */
export type Lang = 'he'|'es';
export type Content={title:string;description:string;ingredients:{id:string;name:string;unit:string;amount:number;category:string}[];instructions:{id:string;text:string;category:string}[];notes?:string;ovenInstructions?:string;suggestedCategory?:string};
export type TranslationText={title:string;description:string;ingredientNames:string[];ingredientGroups:string[];stepTexts:string[];stepGroups:string[];notes:string;ovenInstructions:string};
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function translationText(c:Content):TranslationText{return {title:c.title,description:c.description||'',ingredientNames:c.ingredients.map(i=>i.name),ingredientGroups:c.ingredients.map(i=>i.category||'כללי'),stepTexts:c.instructions.map(i=>i.text),stepGroups:c.instructions.map(i=>i.category||'כללי'),notes:c.notes||'',ovenInstructions:c.ovenInstructions||''};}
export function canonicalSource(c:Content):string{return JSON.stringify({text:translationText(c),ingredients:c.ingredients.map(i=>[i.id,i.amount,i.unit]),steps:c.instructions.map(s=>s.id)});}
export function validateTranslation(source:Content,candidate:unknown):TranslationText{
 if(!isRecord(candidate))throw Error('Translation must be an object');
 const text=translationText(source);const fields=['title','description','notes','ovenInstructions'] as const;const arrays=['ingredientNames','ingredientGroups','stepTexts','stepGroups'] as const;
 const out={} as TranslationText;
 const digits=(s:string)=>[...(s.match(/\d+(?:[.,]\d+)*/g)||[])].map(n=>n.replace(',','.')).sort().join('|');
 const valid=(v:unknown,original:string):v is string=>typeof v==='string'&&v.length<=Math.max(original.length*6,160)&&(!original.trim()||!!v.trim())&&(!original.trim()?v.trim()==='':true)&&digits(v)===digits(original);
 for(const k of fields){if(!valid(candidate[k],text[k]))throw Error('Invalid '+k);out[k]=candidate[k];}
 for(const k of arrays){const a=candidate[k];if(!Array.isArray(a)||a.length!==text[k].length||!a.every((v,i)=>valid(v,text[k][i])))throw Error('Invalid '+k);out[k]=a;}
 // Enforce repeated headings: each group name must map consistently.
 for(const k of ['ingredientGroups','stepGroups'] as const){const mapping=new Map<string,string>();text[k].forEach((g,i)=>{const next=out[k][i];if(mapping.has(g)&&mapping.get(g)!==next)throw Error('Inconsistent group translation');mapping.set(g,next)});}
 return out;
}
export function mergeTranslation(source:Content,raw:unknown):Content{
 const t=validateTranslation(source,raw);
 return {title:t.title,description:t.description,ingredients:source.ingredients.map((i,n)=>({...i,name:t.ingredientNames[n],category:t.ingredientGroups[n]})),instructions:source.instructions.map((s,n)=>({...s,text:t.stepTexts[n],category:t.stepGroups[n]})),notes:t.notes,ovenInstructions:t.ovenInstructions};
}
// Existing quantity changes can be synced without an AI call when the editable
// text structure matches exactly. Translation of new names and instructions is explicit.
export function syncSharedStructure(source:Content,translated:Content):Content|null{
 if(source.ingredients.length!==translated.ingredients.length||source.instructions.length!==translated.instructions.length||source.ingredients.some((i,n)=>i.id!==translated.ingredients[n].id)||source.instructions.some((i,n)=>i.id!==translated.instructions[n].id))return null;
 return {...translated,ingredients:translated.ingredients.map((i,n)=>({...i,id:source.ingredients[n].id,amount:source.ingredients[n].amount,unit:source.ingredients[n].unit})),instructions:translated.instructions.map((s,n)=>({...s,id:source.instructions[n].id}))};
}
