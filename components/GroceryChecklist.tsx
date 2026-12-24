import React, { useState } from 'react';
import { DEPARTMENTS, Department, GroceryItem, ShoppingListState, manualItem } from '../services/shopping';
import './grocery-checklist.css';

type Props={state:ShoppingListState;change:(update:(value:ShoppingListState)=>ShoppingListState)=>void;offline?:boolean;storageError:boolean;loading?:boolean};
type Draft={name:string;quantity:string;department:Department|'auto'};
const emptyDraft:Draft={name:'',quantity:'',department:'auto'};

export default function GroceryChecklist({state,change,offline=false,storageError,loading=false}:Props) {
  const [draft,setDraft]=useState<Draft>(emptyDraft);
  const [editing,setEditing]=useState<{id:string;name:string;quantity:string;department:Department}|null>(null);
  const [notice,setNotice]=useState('');
  const items=state.items.filter(i=>!i.removed);
  const purchased=items.filter(i=>i.status==='bought').length;
  const atHome=items.filter(i=>i.status==='home').length;
  const needed=items.length-atHome;
  const remaining=needed-purchased;
  const removed=state.items.filter(i=>i.removed).length;
  const visible=items.filter(i=>!state.hideDone||i.status==='pending');
  const updateItem=(id:string,data:Partial<GroceryItem>)=>change(value=>({...value,items:value.items.map(item=>item.id===id?{...item,...data}:item)}));
  const listText=()=>{
    const lines=['רשימת הקניות שלי – Sabor & Masoret'];
    DEPARTMENTS.forEach(([id,title])=>{
      const rows=items.filter(i=>i.department===id&&i.status!=='home');
      if(rows.length)lines.push('',title,...rows.map(i=>`${i.status==='bought'?'☑':'☐'} ${i.name}${i.quantity?' – '+i.quantity:''}`));
    });
    return lines.join('\n');
  };
  const copy=async()=>{
    try{await navigator.clipboard.writeText(listText());setNotice('הרשימה הועתקה')}
    catch{setNotice('לא ניתן להעתיק בדפדפן הזה. אפשר לשתף בוואטסאפ.')}
  };
  return <section className="grocery-checklist" dir="rtl" aria-labelledby="grocery-title">
    <div className="gc-heading">
      <div><h2 id="grocery-title">מצרכים לקנייה</h2><p>{remaining} לקנייה · {purchased} נרכשו{atHome>0?' · '+atHome+' יש בבית':''}</p></div>
      <div className="gc-count" dir="ltr" aria-label={`${purchased} מתוך ${needed} מוצרים לקנייה נרכשו`}>{purchased}<span> / {needed}</span></div>
    </div>
    <div className="gc-track" role="progressbar" aria-label="התקדמות הקניות" aria-valuenow={purchased} aria-valuemin={0} aria-valuemax={Math.max(needed,1)}><div style={{width:needed?100*purchased/needed+'%':'0%'}}/></div>
    <p className={'gc-status'+(storageError?' gc-error':'')} role="status">{storageError?'השמירה במכשיר נכשלה. אל תסגרי את הדף לפני שתעתיקי את הרשימה.':'השינויים נשמרים אוטומטית במכשיר הזה'}</p>
    {!offline&&<a className="gc-primary gc-store" href="/shopping-offline/index.html">🛒 פתיחה במצב סופר <span aria-hidden="true">←</span></a>}
    <div className="gc-actions">
      <label className="gc-toggle"><input type="checkbox" checked={state.hideDone} onChange={e=>change(v=>({...v,hideDone:e.target.checked}))}/> הסתרת מוצרים שסומנו</label>
      <button className="gc-link" disabled={!purchased} onClick={()=>change(v=>({...v,items:v.items.map(i=>i.status==='bought'?{...i,status:'pending'}:i)}))}>איפוס סימוני קנייה</button>
    </div>
    {items.length===0?<div className="gc-empty">{loading?'טוען מצרכים…':'הרשימה עדיין ריקה. אפשר להוסיף מוצר ידנית'+(offline?'.':' או לבחור מתכונים.')}</div>:visible.length===0?<div className="gc-empty">סימנת את כל המוצרים! אפשר לבטל את ההסתרה כדי לראות אותם שוב.</div>:DEPARTMENTS.map(([id,title])=>{
      const rows=visible.filter(i=>i.department===id).sort((a,b)=>a.name.localeCompare(b.name,'he'));
      if(!rows.length)return null;
      const total=items.filter(i=>i.department===id&&i.status==='pending').length;
      return <div className="gc-group" key={id}><div className="gc-group-title"><h3>{title}</h3><span>{total} לקנייה</span></div>{rows.map(item=><div key={item.id} className={'gc-item'+(item.status!=='pending'?' gc-done':'')}>
        {editing?.id===item.id?<form className="gc-edit" onSubmit={e=>{e.preventDefault();if(!editing.name.trim())return;updateItem(item.id,{name:editing.name.trim(),quantity:editing.quantity.trim(),department:editing.department,...(item.status!=='pending'&&(item.name!==editing.name.trim()||item.quantity!==editing.quantity.trim())?{status:'pending'}:{})});setEditing(null)}}>
          <label>שם המוצר<input value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} required maxLength={160}/></label>
          <div className="gc-edit-grid"><label>כמות<input value={editing.quantity} onChange={e=>setEditing({...editing,quantity:e.target.value})} placeholder="ללא כמות" maxLength={100}/></label><label>מחלקה<select value={editing.department} onChange={e=>setEditing({...editing,department:e.target.value as Department})}>{DEPARTMENTS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
          <div className="gc-edit-buttons"><button type="submit" className="gc-primary">שמירה</button><button type="button" className="gc-secondary" onClick={()=>setEditing(null)}>ביטול</button><button type="button" className="gc-danger" onClick={()=>{updateItem(item.id,{removed:true});setEditing(null)}}>הסרה</button></div>
        </form>:<>
          <div className="gc-item-line">
            <label className="gc-mark"><input type="checkbox" aria-label={'נרכש: '+item.name} checked={item.status==='bought'} disabled={item.status==='home'} onChange={e=>updateItem(item.id,{status:e.target.checked?'bought':'pending'})}/><span className="gc-item-text"><strong>{item.name}</strong><span>{item.quantity||'ללא כמות'}</span></span></label>
            <button type="button" className="gc-edit-icon" aria-label={'עריכת '+item.name} title="עריכת מוצר" onClick={()=>setEditing({id:item.id,name:item.name,quantity:item.quantity,department:item.department})}>✎</button>
          </div>
          <button type="button" className={'gc-home'+(item.status==='home'?' gc-home-active':'')} aria-pressed={item.status==='home'} onClick={()=>updateItem(item.id,{status:item.status==='home'?'pending':'home'})}>{item.status==='home'?'✓ יש בבית · החזרה לרשימה':'יש לי בבית'}</button>
        </>}
      </div>)}</div>;
    })}
    {removed>0&&<button type="button" className="gc-link" onClick={()=>change(v=>({...v,items:v.items.map(i=>({...i,removed:false}))}))}>שחזור {removed} מוצרים שהוסרו</button>}
    <form className="gc-add" onSubmit={e=>{e.preventDefault();if(!draft.name.trim())return;change(v=>({...v,items:[...v.items,manualItem(draft.name,draft.quantity,draft.department)]}));setDraft(emptyDraft);setNotice('המוצר נוסף לרשימה')}}>
      <h3>הוספת מוצר ידנית</h3>
      <label>שם המוצר<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder="למשל נייר סופג" required maxLength={160}/></label>
      <div className="gc-edit-grid"><label>כמות (לא חובה)<input value={draft.quantity} onChange={e=>setDraft({...draft,quantity:e.target.value})} placeholder="למשל 2 חבילות" maxLength={100}/></label><label>מחלקה<select value={draft.department} onChange={e=>setDraft({...draft,department:e.target.value as Department|'auto'})}><option value="auto">זיהוי אוטומטי</option>{DEPARTMENTS.map(([id,title])=><option value={id} key={id}>{title}</option>)}</select></label></div>
      <button type="submit" className="gc-primary" disabled={!draft.name.trim()}>+ הוספה לרשימה</button>
    </form>
    <div className="gc-share"><button className="gc-secondary" disabled={!needed} onClick={copy}>העתקת רשימה</button><a className={'gc-secondary'+(!needed?' gc-disabled':'')} aria-disabled={!needed} href={needed?'https://wa.me/?text='+encodeURIComponent(listText()):undefined} target="_blank" rel="noopener noreferrer">שיתוף בוואטסאפ</a></div>
    {notice&&<p role="status" className="gc-status">{notice}</p>}
  </section>;
}
