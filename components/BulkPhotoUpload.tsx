import React,{useMemo,useRef,useState} from 'react';
import type {Recipe} from '../types';
import {MAX_ARCHIVE_BYTES,photoDataUrl,readPhotoArchive,type PhotoEntry} from '../services/photoArchive';
import {matchPhoto} from '../services/photoMatch';
import './bulk-photo-upload.css';

type Preview = PhotoEntry & {dataUrl:string};
type RowStatus = 'saved'|'skipped'|'failed';
export type PhotoSaveResult = 'saved'|'skipped';
type Props={recipes:Recipe[]; ready:boolean; loadError:string; onClose:()=>void; onSave:(photo:PhotoEntry,dataUrl:string)=>Promise<PhotoSaveResult>};
export default function BulkPhotoUpload({recipes,ready,loadError,onClose,onSave}:Props){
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
   if(f.size>MAX_ARCHIVE_BYTES||!f.name.toLowerCase().endsWith('.zip'))throw Error('בחרי קובץ ZIP בגודל עד 50 MB.');
   const data=readPhotoArchive(new Uint8Array(await f.arrayBuffer()));
   const previews:Preview[]=[];
   for(const e of data){
    const dataUrl=await photoDataUrl(e.data);
    const img=new Image();
    await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('לא ניתן לפתוח את התמונה: '+e.title));img.src=dataUrl});
    previews.push({...e,dataUrl});
   }
   setEntries(previews);setSelected(new Set(previews.map(e=>e.recipeId)));setFile({name:f.name,size:f.size});
  }catch(e){setError(e instanceof Error?e.message:'לא ניתן לקרוא את קובץ התמונות.')}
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
     setError(code.includes('resource-exhausted')?'מכסת האתר נוצלה. ההעלאה נעצרה מיד; התמונות שכבר נשמרו נשארו באתר. נסי שוב לאחר שהאתר יתאושש.':'ההעלאה נעצרה. התמונות שכבר נשמרו נשארו באתר; יתר התמונות לא שונו. '+(err instanceof Error?err.message:''));
     break;
    }
    if(done<pending.length)await new Promise(resolve=>setTimeout(resolve,180));
   }
  }finally{running.current=false;setSaving(false)}
 }
 return <div className="bulk-photo-page" dir="rtl">
  <header className="bp-brand"><b dir="ltr">SABOR <i>&amp;</i> MASORET</b><small dir="ltr">L'ART DE LA CUISINE</small></header>
  <div className="bp-top"><button className="bp-back" onClick={onClose} disabled={saving}>חזרה לספר המתכונים ←</button></div>
  <main className="bp-wrap">
   <header className="bp-title"><h1>העלאה מרוכזת של תמונות</h1><p>בחרי קובץ ZIP, בדקי את ההתאמות ואשרי את כל התמונות יחד.</p></header>
   <section className="bp-upload">
    <div className="bp-filelogo">ZIP</div>
    <div className="bp-finfo">{file?<><strong dir="ltr" title={file.name}>{file.name}</strong><span>{entries.length} תמונות · {(file.size/1_000_000).toFixed(1)} MB</span></>:<><strong>קובץ תמונות עם מסמך התאמה</strong><span>עד 100 תמונות, עד 450 KB לתמונה</span></>}</div>
    <input type="file" ref={input} accept=".zip,application/zip,application/x-zip-compressed" aria-label="בחירת קובץ ZIP" className="bp-input" disabled={loading||saving} onChange={e=>{const f=e.target.files?.[0];if(f)void choose(f)}}/>
    <button className="bp-select" disabled={loading||saving} onClick={()=>input.current?.click()}>{file?'החלפת קובץ':'בחירת קובץ'}</button>
   </section>
   {loading&&<p className="bp-notice" role="status">בודק את התמונות וההתאמות…</p>}
   {(!ready||loadError)&&<p className="bp-notice" role="status">{loadError||'ממתינים לטעינת המתכונים מהאתר לפני שמירה.'}</p>}
   {error&&<p className="bp-error" role="alert">{error}</p>}
   {entries.length>0&&<>
    <section className="bp-summary">
     <div className="bp-good"><b>{counts.ready}</b><span>התאימו למתכון</span></div>
     <div><b>{counts.unmatched}</b><span>ללא התאמה</span></div>
     <div><b>{counts.existing}</b><span>כבר יש תמונה</span></div>
    </section>
    <div className="bp-notice">✓ כל התמונות עד 450 KB. תמונות קיימות לא יוחלפו, ותוכן המתכונים לא ישתנה.</div>
    {(saving||progress.done>0)&&<div className="bp-progress" role="status"><progress value={progress.done} max={progress.total||1}/><span>{counts.saved} נשמרו · {counts.skipped} דולגו {saving?'· שומר תמונות…':''}</span></div>}
    {!saving&&counts.saved>0&&!stopped&&pending.length===0&&<p className="bp-success" role="status">✓ {counts.saved} תמונות נשמרו בהצלחה באתר.</p>}
    <div className="bp-heading"><h2>תצוגה מקדימה</h2><label><input type="checkbox" checked={pending.length>0&&pending.length===rows.filter(r=>r.match==='ready'&&!outcomes[r.e.recipeId]).length} disabled={saving||stopped} onChange={e=>setSelected(e.target.checked?new Set(rows.filter(r=>r.match==='ready'&&!outcomes[r.e.recipeId]).map(r=>r.e.recipeId)):new Set())}/> {pending.length} נבחרו</label></div>
    <div className="bp-rows">{rows.map(({e,match})=>{
     const status=outcomes[e.recipeId];const available=match==='ready'&&!status;
     const label=status==='saved'?'נשמרה באתר':status==='failed'?'לא נשמרה':status==='skipped'?'דולגה לאחר בדיקה':match==='existing'?'יש כבר תמונה — לא תוחלף':match==='unmatched'?'מתכון לא נמצא או שמו שונה':'התאמה לפי מזהה מתכון';
     return <article className="bp-row" key={e.recipeId}>
      <input type="checkbox" aria-label={e.title} checked={status==='saved'||(available&&selected.has(e.recipeId))} disabled={!available||saving||stopped} onChange={ev=>setSelected(old=>{const next=new Set(old);ev.target.checked?next.add(e.recipeId):next.delete(e.recipeId);return next})}/>
      <img src={e.dataUrl} alt={e.title} loading="lazy" decoding="async"/>
      <div className="bp-recipe"><strong>{e.title}</strong><span>{Math.round(e.bytes/1000)} KB · תמונה חדשה</span><small className={match==='unmatched'||status==='failed'?'bp-warn':''}>{label}</small></div>
      <div className={'bp-status '+(!available&&status!=='saved'?'bp-muted':'')}>{status==='saved'?'נשמרה':available?'מוכן להעלאה':status==='failed'?'נעצרה':'דולגה'}</div>
     </article>
     })}</div>
   </>}
  </main>
  <footer className="bp-footer"><div className="bp-footerinner"><p>{saving?'המתיני לסיום; אין לסגור את החלון.':'רק לאחר האישור התמונות יישמרו באתר.'}</p><button className="bp-primary" disabled={loading||saving||!ready||!!loadError||stopped||!pending.length} onClick={()=>void save()}>{saving?'שומר את התמונות…':pending.length?'שמירה של '+pending.length+' תמונות':'שמירת תמונות'}</button><button className="bp-cancel" onClick={onClose} disabled={saving}>{counts.saved?'סגירה':'ביטול'}</button></div></footer>
 </div>
}
