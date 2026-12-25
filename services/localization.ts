import { Language, Recipe, RecipeContent } from '../types';
export const isES=(language:Language)=>language===Language.ES;
export const direction=(language:Language)=>isES(language)?'ltr':'rtl';
export const locale=(language:Language)=>isES(language)?'es-AR':'he';
export const selectText=(language:Language,he:string,es:string)=>isES(language)?es:he;
export const hasTranslation=(recipe:Recipe,language:Language)=>!!recipe[language]?.title && recipe.translationPending!==language;
export const recipeContent=(recipe:Recipe,language:Language):RecipeContent=>hasTranslation(recipe,language)?recipe[language]!:recipe[recipe.originalLanguage==='es'?Language.ES:Language.HE]||recipe.he;
export const normalizeSearch=(value:string)=>value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
export const languagePreference=():Language=>{try{const l=new URLSearchParams(window.location.search).get('lang');if(l==='es'||l==='he')return l as Language;return localStorage.getItem('sabor-language')==='es'?Language.ES:Language.HE}catch{return Language.HE}};
