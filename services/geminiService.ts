import { translationText, mergeTranslation } from './translationCore';
import { auth } from '../firebase';
import { Language, RecipeContent } from '../types';
async function request(body:object){
 const user=auth.currentUser;
 if(!user)throw new Error('יש להתחבר עם Google');
 const isSpanish=typeof document!=='undefined'&&document.documentElement.lang.startsWith('es');
 const local=(he:string,es:string)=>isSpanish?es:he;
 const isTranslation=['translate','translateCategory'].includes((body as {action?:string}).action||'');
 const response=await fetch('/api/recipe-ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify(body),...(isTranslation?{signal:AbortSignal.timeout(45000)}:{})}).catch((e:unknown)=>{if(e instanceof Error&&['TimeoutError','AbortError'].includes(e.name))throw Error(local('שירות התרגום לא הגיב בזמן','El servicio de traducción no respondió a tiempo'));throw e});
 let data:any;
 try{data=await response.json();}catch{throw new Error(local('שירות AI החזיר תשובה לא תקינה','El servicio de IA devolvió una respuesta inválida')+' (HTTP '+response.status+')');}
 if(!response.ok)throw new Error(typeof data?.error==='string'?data.error:local('שירות AI אינו זמין','El servicio de IA no está disponible')+' (HTTP '+response.status+')');
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error(local('לא התקבלה תשובה תקינה','No se recibió una respuesta válida'));
 return data;
}
export async function importRecipeFromUrl(url:string,language:Language,caption='',file?:{mimeType:string;data:string}):Promise<RecipeContent|null>{return (await request({action:'import',url,language,caption,file})).recipe}
export async function generateRecipeImage(prompt:string):Promise<string|null>{try{return (await request({action:'image',prompt})).image}catch(e){alert(e instanceof Error?e.message:'יצירת תמונה נכשלה');return null}}

export async function translateRecipeContent(source:RecipeContent,target:Language):Promise<RecipeContent>{const data=await request({action:'translate',target,text:translationText(source)});return mergeTranslation(source,data.translation) as RecipeContent;}
export async function translateCategoryName(name:string,target:Language):Promise<string>{const data=await request({action:'translateCategory',target,name});if(typeof data.name!=='string'||!data.name.trim())throw Error('Invalid translation');return data.name.trim();}
