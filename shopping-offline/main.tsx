import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import GroceryChecklist from '../components/GroceryChecklist';
import { useShoppingState } from '../services/shopping';

function Supermarket() {
  const {state,change,storageError}=useShoppingState();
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
    <header className="offline-header"><div><h1>Sabor &amp; Masoret</h1><p>מצב סופר · רשימת הקניות</p></div><a href="/#shopping-list">חזרה לאתר</a></header>
    <p className="offline-status" role="status">{!online?'אין חיבור לאינטרנט · אפשר להמשיך לסמן ולערוך כאן':failed?'שמירה לפתיחה ללא אינטרנט אינה זמינה בדפדפן הזה. אפשר להמשיך לסמן כל עוד הדף פתוח.':ready?'✓ מוכן לשימוש ללא אינטרנט. שמרי את הדף הזה פתוח או בסימניות.':'מכין את הרשימה לשימוש ללא אינטרנט…'}</p>
    {!state.initialized&&<p className="offline-status">יש רשימה ישנה שטרם נטענה. חזרי לאתר עם חיבור לאינטרנט כדי להשלים את הטעינה.</p>}
    <GroceryChecklist state={state} change={change} storageError={storageError} offline/>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Supermarket/>);
