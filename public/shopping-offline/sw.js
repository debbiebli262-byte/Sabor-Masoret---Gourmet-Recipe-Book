// Only the dedicated shopping page is controlled. Never cache recipe pages or Firebase.
const CACHE='sabor-shopping-shell-v1';
const PAGE='/shopping-offline/index.html';
async function cachePage(signal) {
  const response=await fetch(PAGE,{cache:'reload',signal});
  if(!response.ok)throw new Error('Shopping page unavailable');
  const html=await response.clone().text();
  const assets=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(match=>match[1]))];
  if(!assets.some(asset=>asset.endsWith('.js')))throw new Error('Shopping bundle unavailable');
  const cache=await caches.open(CACHE);
  // Vite links each static module preload and stylesheet in the HTML.
  // Retain the previous page until the new asset set has loaded successfully.
  await Promise.all(assets.map(async asset=>{
    if(await cache.match(asset))return;
    const resource=await fetch(asset,{signal});
    if(!resource.ok)throw new Error('Shopping asset unavailable');
    await cache.put(asset,resource);
  }));
  await cache.put(PAGE,response.clone());
  return response;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{await cachePage();await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('sabor-shopping-shell-')&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(request.mode==='navigate'&&(url.pathname===PAGE||url.pathname==='/shopping-offline/')){
    event.respondWith((async()=>{
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),4000);
      try{return await cachePage(controller.signal)}
      catch{const cache=await caches.open(CACHE);return await cache.match(PAGE)||fetch(request)}
      finally{clearTimeout(timeout)}
    })());
  }else if(url.pathname.startsWith('/assets/')){
    event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(request)||fetch(request)})());
  }
});
