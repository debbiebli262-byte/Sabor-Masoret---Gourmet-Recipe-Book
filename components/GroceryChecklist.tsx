import React, { useState } from 'react';
import { Language } from '../types';
import { direction,locale,selectText } from '../services/localization';
import { departmentLabel,groceryName,groceryQuantity,DEPARTMENTS, Department, GroceryItem, ShoppingListState, manualItem } from '../services/shopping';
import './grocery-checklist.css';

type Props={state:ShoppingListState;change:(update:(value:ShoppingListState)=>ShoppingListState)=>void;offline?:boolean;storageError:boolean;loading?:boolean;language?:Language};
type Draft={name:string;quantity:string;department:Department|'auto'};
const emptyDraft:Draft={name:'',quantity:'',department:'auto'};

export default function GroceryChecklist({state,change,offline=false,storageError,loading=false,language=Language.HE}:Props) {
  const loc=(he:string,es:string)=>selectText(language,he,es);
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
    const lines=[loc('רשימת הקניות שלי – Sabor & Masoret','Mi lista de compras – Sabor & Masoret')];
    DEPARTMENTS.forEach(([id,title])=>{
      const rows=items.filter(i=>i.department===id&&i.status!=='home');
      if(rows.length)lines.push('',departmentLabel(id,title,language),...rows.map(i=>`${i.status==='bought'?'☑':'☐'} ${groceryName(i,language)}${groceryQuantity(i,language)?' – '+groceryQuantity(i,language):''}`));
    });
    return lines.join('\n');
  };
  const copy=async()=>{
    try{await navigator.clipboard.writeText(listText());setNotice(loc('הרשימה הועתקה','Lista copiada'))}
    catch{setNotice(loc('לא ניתן להעתיק בדפדפן הזה. אפשר לשתף בוואטסאפ.','No se puede copiar en este navegador. Podés compartir por WhatsApp.'))}
  };
  return <section className="grocery-checklist" dir={direction(language)} aria-labelledby="grocery-title">
    <div className="gc-heading">
      <div><h2 id="grocery-title">{loc("מצרכים לקנייה","Ingredientes para comprar")}</h2><p>{remaining} {loc('לקנייה','por comprar')} · {purchased} {loc('נרכשו','comprados')}{atHome>0?' · '+atHome+' '+loc('יש בבית','en casa'):''}</p></div>
      <div className="gc-count" dir="ltr" aria-label={`${purchased} ${loc("מתוך","de")} ${needed} ${loc("מוצרים לקנייה נרכשו","productos comprados")}`}>{purchased}<span> / {needed}</span></div>
    </div>
    <div className="gc-track" role="progressbar" aria-label={loc("התקדמות הקניות","Progreso de compras")} aria-valuenow={purchased} aria-valuemin={0} aria-valuemax={Math.max(needed,1)}><div style={{width:needed?100*purchased/needed+'%':'0%'}}/></div>
    <p className={'gc-status'+(storageError?' gc-error':'')} role="status">{storageError?loc("השמירה במכשיר נכשלה. אל תסגרי את הדף לפני שתעתיקי את הרשימה.","No se pudo guardar en el dispositivo. No cierres la página antes de copiar la lista."):loc("השינויים נשמרים אוטומטית במכשיר הזה","Los cambios se guardan automáticamente en este dispositivo")}</p>
    {!offline&&<a className="gc-primary gc-store" href="/shopping-offline/index.html">🛒 {loc("פתיחה במצב סופר","Abrir en modo supermercado")} <span aria-hidden="true">←</span></a>}
    <div className="gc-actions">
      <label className="gc-toggle"><input type="checkbox" checked={state.hideDone} onChange={e=>change(v=>({...v,hideDone:e.target.checked}))}/> {loc("הסתרת מוצרים שסומנו","Ocultar productos marcados")}</label>
      <button className="gc-link" disabled={!purchased} onClick={()=>change(v=>({...v,items:v.items.map(i=>i.status==='bought'?{...i,status:'pending'}:i)}))}>{loc("איפוס סימוני קנייה","Restablecer marcas")}</button>
    </div>
    {items.length===0?<div className="gc-empty">{loading?loc("טוען מצרכים…","Cargando ingredientes…"):loc('הרשימה עדיין ריקה. אפשר להוסיף מוצר ידנית','La lista está vacía. Podés agregar un producto')+(offline?'.':loc(' או לבחור מתכונים.',' o elegir recetas.'))}</div>:visible.length===0?<div className="gc-empty">{loc("סימנת את כל המוצרים! אפשר לבטל את ההסתרה כדי לראות אותם שוב.","¡Marcaste todos los productos! Podés volver a mostrarlos.")}</div>:DEPARTMENTS.map(([id,title])=>{
      const rows=visible.filter(i=>i.department===id).sort((a,b)=>groceryName(a,language).localeCompare(groceryName(b,language),locale(language)));
      if(!rows.length)return null;
      const total=items.filter(i=>i.department===id&&i.status==='pending').length;
      return <div className="gc-group" key={id}><div className="gc-group-title"><h3>{departmentLabel(id,title,language)}</h3><span>{total} {loc("לקנייה","por comprar")}</span></div>{rows.map(item=><div key={item.id} className={'gc-item'+(item.status!=='pending'?' gc-done':'')}>
        {editing?.id===item.id?<form className="gc-edit" onSubmit={e=>{e.preventDefault();if(!editing.name.trim())return;updateItem(item.id,{name:editing.name.trim(),quantity:editing.quantity.trim(),department:editing.department,...(item.status!=='pending'&&(item.name!==editing.name.trim()||item.quantity!==editing.quantity.trim())?{status:'pending'}:{})});setEditing(null)}}>
          <label>{loc("שם המוצר","Producto")}<input value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} required maxLength={160}/></label>
          <div className="gc-edit-grid"><label>{loc("כמות","Cantidad")}<input value={editing.quantity} onChange={e=>setEditing({...editing,quantity:e.target.value})} placeholder={loc("ללא כמות","Sin cantidad")} maxLength={100}/></label><label>{loc("מחלקה","Sección")}<select value={editing.department} onChange={e=>setEditing({...editing,department:e.target.value as Department})}>{DEPARTMENTS.map(([key,label])=><option key={key} value={key}>{departmentLabel(key,label,language)}</option>)}</select></label></div>
          <div className="gc-edit-buttons"><button type="submit" className="gc-primary">{loc("שמירה","Guardar")}</button><button type="button" className="gc-secondary" onClick={()=>setEditing(null)}>{loc("ביטול","Cancelar")}</button><button type="button" className="gc-danger" onClick={()=>{updateItem(item.id,{removed:true});setEditing(null)}}>{loc("הסרה","Quitar")}</button></div>
        </form>:<>
          <div className="gc-item-line">
            <label className="gc-mark"><input type="checkbox" aria-label={loc('נרכש: ','Comprado: ')+groceryName(item,language)} checked={item.status==='bought'} disabled={item.status==='home'} onChange={e=>updateItem(item.id,{status:e.target.checked?'bought':'pending'})}/><span className="gc-item-text"><strong>{groceryName(item,language)}</strong><span>{groceryQuantity(item,language)||loc('ללא כמות','Sin cantidad')}</span></span></label>
            <button type="button" className="gc-edit-icon" aria-label={loc('עריכת ','Editar ')+groceryName(item,language)} title={loc("עריכת מוצר","Editar producto")} onClick={()=>setEditing({id:item.id,name:item.name,quantity:item.quantity,department:item.department})}>✎</button>
          </div>
          <button type="button" className={'gc-home'+(item.status==='home'?' gc-home-active':'')} aria-pressed={item.status==='home'} onClick={()=>updateItem(item.id,{status:item.status==='home'?'pending':'home'})}>{item.status==='home'?loc("✓ יש בבית · החזרה לרשימה","✓ Ya lo tengo · Volver a la lista"):loc("יש לי בבית","Ya lo tengo")}</button>
        </>}
      </div>)}</div>;
    })}
    {removed>0&&<button type="button" className="gc-link" onClick={()=>change(v=>({...v,items:v.items.map(i=>({...i,removed:false}))}))}>{loc("שחזור","Restaurar")} {removed} {loc("מוצרים שהוסרו","productos quitados")}</button>}
    <form className="gc-add" onSubmit={e=>{e.preventDefault();if(!draft.name.trim())return;change(v=>({...v,items:[...v.items,manualItem(draft.name,draft.quantity,draft.department)]}));setDraft(emptyDraft);setNotice(loc('המוצר נוסף לרשימה','Producto agregado'))}}>
      <h3>{loc("הוספת מוצר ידנית","Agregar un producto")}</h3>
      <label>{loc("שם המוצר","Producto")}<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder={loc("למשל נייר סופג","Por ejemplo, rollo de cocina")} required maxLength={160}/></label>
      <div className="gc-edit-grid"><label>{loc("כמות (לא חובה)","Cantidad (opcional)")}<input value={draft.quantity} onChange={e=>setDraft({...draft,quantity:e.target.value})} placeholder={loc("למשל 2 חבילות","Por ejemplo, 2 paquetes")} maxLength={100}/></label><label>{loc("מחלקה","Sección")}<select value={draft.department} onChange={e=>setDraft({...draft,department:e.target.value as Department|'auto'})}><option value="auto">{loc("זיהוי אוטומטי","Detección automática")}</option>{DEPARTMENTS.map(([id,title])=><option value={id} key={id}>{departmentLabel(id,title,language)}</option>)}</select></label></div>
      <button type="submit" className="gc-primary" disabled={!draft.name.trim()}>{loc("+ הוספה לרשימה","+ Agregar a la lista")}</button>
    </form>
    <div className="gc-share"><button className="gc-secondary" disabled={!needed} onClick={copy}>{loc("העתקת רשימה","Copiar lista")}</button><a className={'gc-secondary'+(!needed?' gc-disabled':'')} aria-disabled={!needed} href={needed?'https://wa.me/?text='+encodeURIComponent(listText()):undefined} target="_blank" rel="noopener noreferrer">{loc("שיתוף בוואטסאפ","Compartir por WhatsApp")}</a></div>
    {notice&&<p role="status" className="gc-status">{notice}</p>}
  </section>;
}
