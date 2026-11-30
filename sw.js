// TripyPlan's service worker: makes the app installable and lets it open offline.
// The app's own files are fetched from the network first (so a new version shows as soon as it is
// online) and kept in the cache for when there is no connection. The page tells it which files it
// loaded (message 'cache-these'), so every module is available offline after the first visit.
// Libraries from CDNs are served from the cache once fetched. Other requests (maps, Wikipedia,
// routing, exchange rates) go to the network untouched; the app keeps its own caches for those.
const CACHE='tripyplan-v1';
const SHELL=['./','./TripyPlan.html','./styles.css','./js/main.js','./manifest.json','./icons/icon-192.png'];
const CDN=/^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).catch(()=>{}).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
  if(event.data?.type!=='cache-these')return;
  const urls=(event.data.urls||[]).filter(url=>url.startsWith(self.registration.scope)||CDN.test(url));
  event.waitUntil(caches.open(CACHE).then(cache=>Promise.all(urls.map(url=>cache.match(url).then(hit=>hit||cache.add(url).catch(()=>{}))))));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=request.url;
  if(url.startsWith(self.registration.scope)&&!url.includes('/api/')){
    event.respondWith(fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}
      return response;
    }).catch(()=>caches.match(request,{ignoreSearch:true}).then(hit=>hit||caches.match('./TripyPlan.html'))));
  }else if(CDN.test(url)){
    event.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(response=>{
      if(response.ok||response.type==='opaque'){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}
      return response;
    })));
  }
});
