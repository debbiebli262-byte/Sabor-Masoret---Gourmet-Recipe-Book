import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import GroceryChecklist from '../components/GroceryChecklist';
import { useShoppingState } from '../services/shopping';
import { languagePreference,locale,direction,selectText } from '../services/localization';

function Supermarket() {
  const {state,change,storageError}=useShoppingState();const language=languagePreference();const loc=(he:string,es:string)=>selectText(language,he,es);useEffect(()=>{document.documentElement.lang=locale(language);document.documentElement.dir=direction(language)},[language]);
  const [ready,setReady]=useState(false);
  const [online,setOnline]=useState(navigator.onLine);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const updateOnline=()=>setOnline(navigator.onLine);
    window.addEventListener('online',updateOnline);window.addEventListener('offline',updateOnline);
    let live=true;
    if('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/shopping-offline/sw.js',{scope:'/shopping-offline/'}).then(registration=>{
        const worker=registration.installing||registration.waiting;
        worker?.addEventListener('statechange',()=>{if(live&&worker.state==='redundant'&&!registration.active)setFailed(true)});
        return navigator.serviceWorker.ready;
      }).then(()=>{if(live)setReady(true)}).catch(()=>{if(live)setFailed(true)});
    }else setFailed(true);
    return ()=>{live=false;window.removeEventListener('online',updateOnline);window.removeEventListener('offline',updateOnline)};
  },[]);
  return <main className="offline-shell">
    <header className="offline-header"><div><h1>Sabor &amp; Masoret</h1><p>{loc("מצב סופר · רשימת הקניות","Modo supermercado · Lista de compras")}</p></div><a href="/#shopping-list">{loc("חזרה לאתר","Volver al sitio")}</a></header>
    <p className="offline-status" role="status">{!online?loc("אין חיבור לאינטרנט · אפשר להמשיך לסמן ולערוך כאן","Sin conexión · Podés seguir marcando y editando"):failed?loc("שמירה לפתיחה ללא אינטרנט אינה זמינה בדפדפן הזה. אפשר להמשיך לסמן כל עוד הדף פתוח.","Este navegador no puede guardar para abrir sin conexión. Podés seguir marcando mientras la página esté abierta."):ready?loc("✓ מוכן לשימוש ללא אינטרנט. שמרי את הדף הזה פתוח או בסימניות.","✓ Listo para usar sin conexión. Dejá esta página abierta o guardala en favoritos."):loc("מכין את הרשימה לשימוש ללא אינטרנט…","Preparando la lista sin conexión…")}</p>
    {!state.initialized&&<p className="offline-status">{loc("יש רשימה ישנה שטרם נטענה. חזרי לאתר עם חיבור לאינטרנט כדי להשלים את הטעינה.","Hay una lista anterior sin cargar. Volvé al sitio con conexión para terminar de cargarla.")}</p>}
    <GroceryChecklist language={language} state={state} change={change} storageError={storageError} offline/>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Supermarket/>);
