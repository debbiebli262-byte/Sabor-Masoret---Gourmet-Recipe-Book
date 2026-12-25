import React,{useMemo,useRef,useState} from 'react';
import {Language,type Recipe} from '../types';
import {direction,selectText,recipeContent} from '../services/localization';
import {MAX_ARCHIVE_BYTES,photoDataUrl,readPhotoArchive,type PhotoEntry} from '../services/photoArchive';
import {matchPhoto} from '../services/photoMatch';
import './bulk-photo-upload.css';

type Preview = PhotoEntry & {dataUrl:string};
type RowStatus = 'saved'|'skipped'|'failed';
export type PhotoSaveResult = 'saved'|'skipped';
type Props={language?:Language;recipes:Recipe[]; ready:boolean; loadError:string; onClose:()=>void; onSave:(photo:PhotoEntry,dataUrl:string)=>Promise<PhotoSaveResult>};
export default function BulkPhotoUpload({recipes,ready,loadError,onClose,onSave,language=Language.HE}:Props){
 const loc=(he:string,es:string)=>selectText(language,he,es);
 const [entries,setEntries]=useState<Preview[]>([]);
 const [selected,setSelected]=useState<Set<string>>(new Set());
 const [outcomes,setOutcomes]=useState<Record<string,RowStatus>>({});
 const [file,setFile]=useState<{name:string;size:number}|null>(null);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [progress,setProgress]=useState({done:0,total:0});
 const [stopped,setStopped]=useState(false);
 const running=useRef(false);
 const input=useRef<HTMLInputElement>(null);
 const recipeById=useMemo(()=>new Map(recipes.map(r=>[r.id,r])),[recipes]);
 const rows=useMemo(()=>entries.map(e=>({e,match:matchPhoto(e,recipeById.get(e.recipeId))})),[entries,recipeById]);
 const pending=rows.filter(r=>r.match==='ready'&&selected.has(r.e.recipeId)&&!outcomes[r.e.recipeId]);
 const counts={ready:rows.filter(r=>r.match==='ready'||outcomes[r.e.recipeId]==='saved').length,unmatched:rows.filter(r=>r.match==='unmatched').length,existing:rows.filter(r=>r.match==='existing'&&outcomes[r.e.recipeId]!=='saved').length,saved:Object.values(outcomes).filter(v=>v==='saved').length,skipped:Object.values(outcomes).filter(v=>v==='skipped').length};
 async function choose(f:File){
  if(running.current||loading)return;
  setEntries([]);setSelected(new Set());setOutcomes({});setProgress({done:0,total:0});setError('');setStopped(false);setFile(null);setLoading(true);
  try{
   if(f.size>MAX_ARCHIVE_BYTES||!f.name.toLowerCase().endsWith('.zip'))throw Error(loc("בחרי קובץ ZIP בגודל עד 50 MB.","Elegí un archivo ZIP de hasta 50 MB."));
   const data=readPhotoArchive(new Uint8Array(await f.arrayBuffer()));
   const previews:Preview[]=[];
   for(const e of data){
    const dataUrl=await photoDataUrl(e.data);
    const img=new Image();
    await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error(loc('לא ניתן לפתוח את התמונה: ','No se pudo abrir la imagen: ')+e.title));img.src=dataUrl});
    previews.push({...e,dataUrl});
   }
   setEntries(previews);setSelected(new Set(previews.map(e=>e.recipeId)));setFile({name:f.name,size:f.size});
  }catch(e){setError(e instanceof Error?e.message:loc("לא ניתן לקרוא את קובץ התמונות.","No se pudo leer el archivo de fotos."))}
  finally{setLoading(false);if(input.current)input.current.value=''}
 }
 async function save(){
  if(!ready||loadError||running.current||stopped||!pending.length)return;
  running.current=true;setSaving(true);setError('');setProgress({done:0,total:pending.length});
  let done=0;
  try{
   // Save only the explicitly selected, matching, currently missing images.
   // Sequential server transactions keep quota usage predictable.
   for(const row of pending){
    try{
     const result=await onSave(row.e,row.e.dataUrl);
     setOutcomes(old=>({...old,[row.e.recipeId]:result}));
     setProgress({done:++done,total:pending.length});
    }catch(err){
     setOutcomes(old=>({...old,[row.e.recipeId]:'failed'}));
     setStopped(true);
     const code=String((err as {code?:unknown})?.code||'');
     setError(code.includes('resource-exhausted')?loc('מכסת האתר נוצלה. ההעלאה נעצרה מיד; התמונות שכבר נשמרו נשארו באתר. נסי שוב לאחר שהאתר יתאושש.','Se alcanzó el límite del sitio. La carga se detuvo; las fotos guardadas se conservaron. Intentá cuando el servicio se recupere.'):loc('ההעלאה נעצרה. התמונות שכבר נשמרו נשארו באתר; יתר התמונות לא שונו. ','La carga se detuvo. Las fotos guardadas se conservaron; las demás no cambiaron. ')+(err instanceof Error?err.message:''));
     break;
    }
    if(done<pending.length)await new Promise(resolve=>setTimeout(resolve,180));
   }
  }finally{running.current=false;setSaving(false)}
 }
 return <div className="bulk-photo-page" dir={direction(language)}>
  <header className="bp-brand"><b dir="ltr">SABOR <i>&amp;</i> MASORET</b><small dir="ltr">L'ART DE LA CUISINE</small></header>
  <div className="bp-top"><button className="bp-back" onClick={onClose} disabled={saving}>{loc("חזרה לספר המתכונים ←","← Volver al recetario")}</button></div>
  <main className="bp-wrap">
   <header className="bp-title"><h1>{loc("העלאה מרוכזת של תמונות","Carga de fotos en lote")}</h1><p>{loc("בחרי קובץ ZIP, בדקי את ההתאמות ואשרי את כל התמונות יחד.","Elegí un archivo ZIP, revisá las coincidencias y confirmá todas las fotos juntas.")}</p></header>
   <section className="bp-upload">
    <div className="bp-filelogo">ZIP</div>
    <div className="bp-finfo">{file?<><strong dir="ltr" title={file.name}>{file.name}</strong><span>{entries.length} {loc("תמונות","fotos")} · {(file.size/1_000_000).toFixed(1)} MB</span></>:<><strong>{loc("קובץ תמונות עם מסמך התאמה","Archivo de fotos con índice de recetas")}</strong><span>{loc("עד 100 תמונות, עד 450 KB לתמונה","Hasta 100 fotos, hasta 450 KB por foto")}</span></>}</div>
    <input type="file" ref={input} accept=".zip,application/zip,application/x-zip-compressed" aria-label={loc("בחירת קובץ ZIP","Elegir archivo ZIP")} className="bp-input" disabled={loading||saving} onChange={e=>{const f=e.target.files?.[0];if(f)void choose(f)}}/>
    <button className="bp-select" disabled={loading||saving} onClick={()=>input.current?.click()}>{file?loc("החלפת קובץ","Cambiar archivo"):loc("בחירת קובץ","Elegir archivo")}</button>
   </section>
   {loading&&<p className="bp-notice" role="status">{loc("בודק את התמונות וההתאמות…","Revisando fotos y coincidencias…")}</p>}
   {(!ready||loadError)&&<p className="bp-notice" role="status">{loadError||loc("ממתינים לטעינת המתכונים מהאתר לפני שמירה.","Esperando que carguen las recetas antes de guardar.")}</p>}
   {error&&<p className="bp-error" role="alert">{error}</p>}
   {entries.length>0&&<>
    <section className="bp-summary">
     <div className="bp-good"><b>{counts.ready}</b><span>{loc("התאימו למתכון","Coinciden con recetas")}</span></div>
     <div><b>{counts.unmatched}</b><span>{loc("ללא התאמה","Sin coincidencia")}</span></div>
     <div><b>{counts.existing}</b><span>{loc("כבר יש תמונה","Ya tiene foto")}</span></div>
    </section>
    <div className="bp-notice">{loc("✓ כל התמונות עד 450 KB. תמונות קיימות לא יוחלפו, ותוכן המתכונים לא ישתנה.","✓ Todas las fotos pesan hasta 450 KB. Las existentes no se reemplazarán y el contenido de las recetas no cambiará.")}</div>
    {(saving||progress.done>0)&&<div className="bp-progress" role="status"><progress value={progress.done} max={progress.total||1}/><span>{counts.saved} {loc("נשמרו","guardadas")} · {counts.skipped} {loc("דולגו","omitidas")} {saving?'· שומר תמונות…':''}</span></div>}
    {!saving&&counts.saved>0&&!stopped&&pending.length===0&&<p className="bp-success" role="status">✓ {counts.saved} {loc("תמונות נשמרו בהצלחה באתר.","fotos guardadas correctamente.")}</p>}
    <div className="bp-heading"><h2>{loc("תצוגה מקדימה","Vista previa")}</h2><label><input type="checkbox" checked={pending.length>0&&pending.length===rows.filter(r=>r.match==='ready'&&!outcomes[r.e.recipeId]).length} disabled={saving||stopped} onChange={e=>setSelected(e.target.checked?new Set(rows.filter(r=>r.match==='ready'&&!outcomes[r.e.recipeId]).map(r=>r.e.recipeId)):new Set())}/> {pending.length} {loc("נבחרו","elegidas")}</label></div>
    <div className="bp-rows">{rows.map(({e,match})=>{
     const status=outcomes[e.recipeId];const available=match==='ready'&&!status;
     const label=status==='saved'?loc("נשמרה באתר","Guardada en el sitio"):status==='failed'?loc("לא נשמרה","No guardada"):status==='skipped'?loc("דולגה לאחר בדיקה","Omitida tras verificar"):match==='existing'?loc("יש כבר תמונה — לא תוחלף","Ya tiene foto; no se reemplazará"):match==='unmatched'?loc("מתכון לא נמצא או שמו שונה","Receta no encontrada o renombrada"):loc("התאמה לפי מזהה מתכון","Coincidencia por identificador");
     return <article className="bp-row" key={e.recipeId}>
      <input type="checkbox" aria-label={e.title} checked={status==='saved'||(available&&selected.has(e.recipeId))} disabled={!available||saving||stopped} onChange={ev=>setSelected(old=>{const next=new Set(old);ev.target.checked?next.add(e.recipeId):next.delete(e.recipeId);return next})}/>
      <img src={e.dataUrl} alt={e.title} loading="lazy" decoding="async"/>
      <div className="bp-recipe"><strong>{recipeById.get(e.recipeId)?recipeContent(recipeById.get(e.recipeId)!,language).title:e.title}</strong><span>{Math.round(e.bytes/1000)} KB · {loc("תמונה חדשה","Foto nueva")}</span><small className={match==='unmatched'||status==='failed'?'bp-warn':''}>{label}</small></div>
      <div className={'bp-status '+(!available&&status!=='saved'?'bp-muted':'')}>{status==='saved'?loc("נשמרה","Guardada"):available?loc("מוכן להעלאה","Lista para subir"):status==='failed'?loc("נעצרה","Detenida"):loc("דולגה","Omitida")}</div>
     </article>
     })}</div>
   </>}
  </main>
  <footer className="bp-footer"><div className="bp-footerinner"><p>{saving?loc("המתיני לסיום; אין לסגור את החלון.","Esperá a que termine. No cierres la ventana."):loc("רק לאחר האישור התמונות יישמרו באתר.","Las fotos se guardarán recién después de confirmar.")}</p><button className="bp-primary" disabled={loading||saving||!ready||!!loadError||stopped||!pending.length} onClick={()=>void save()}>{saving?loc("שומר את התמונות…","Guardando fotos…"):pending.length?loc('שמירה של '+pending.length+' תמונות','Guardar '+pending.length+' fotos'):loc("שמירת תמונות","Guardar fotos")}</button><button className="bp-cancel" onClick={onClose} disabled={saving}>{counts.saved?loc("סגירה","Cerrar"):loc("ביטול","Cancelar")}</button></div></footer>
 </div>
}
