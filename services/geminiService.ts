import { translationText, mergeTranslation } from './translationCore';
import { auth } from '../firebase';
import { Language, RecipeContent } from '../types';
async function request(body:object){
 const user=auth.currentUser;
 if(!user)throw new Error('יש להתחבר עם Google');
 const response=await fetch('/api/recipe-ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||'שגיאת ייבוא');
 return data;
}
export async function importRecipeFromUrl(url:string,language:Language,caption='',file?:{mimeType:string;data:string}):Promise<RecipeContent|null>{return (await request({action:'import',url,language,caption,file})).recipe}
export async function generateRecipeImage(prompt:string):Promise<string|null>{try{return (await request({action:'image',prompt})).image}catch(e){alert(e instanceof Error?e.message:'יצירת תמונה נכשלה');return null}}

export async function translateRecipeContent(source:RecipeContent,target:Language):Promise<RecipeContent>{const data=await request({action:'translate',target,text:translationText(source)});return mergeTranslation(source,data.translation) as RecipeContent;}
export async function translateCategoryName(name:string,target:Language):Promise<string>{const data=await request({action:'translateCategory',target,name});if(typeof data.name!=='string'||!data.name.trim())throw Error('Invalid translation');return data.name.trim();}
