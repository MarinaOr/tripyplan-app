// TripyPlan as an installable app: registers the service worker (sw.js: offline copies of the app's
// files) and offers "Install app" when the browser allows it (Chrome on Android and desktop).
// Service workers need https, or localhost for development.
let installEvent=null,changed=()=>{};

export function startPwa(onChange){
  changed=onChange;
  const secure=location.protocol==='https:'||['127.0.0.1','localhost'].includes(location.hostname);
  if('serviceWorker' in navigator&&secure){
    navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(registration=>{
      // The modules this page loaded, so all of them open offline after this first visit.
      const urls=[location.href.split('#')[0],...performance.getEntriesByType('resource').map(entry=>entry.name)];
      registration.active?.postMessage({type:'cache-these',urls});
    }).catch(error=>console.warn('TripyPlan will not work offline:',error));
  }
  addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;changed()});
  addEventListener('appinstalled',()=>{installEvent=null;changed()});
}
export const installButton=()=>installEvent?'<button type="button" class="btn install-btn" data-act="installApp">⤓ Install app</button>':'';
export async function installApp(){
  if(!installEvent)return;
  const event=installEvent;
  installEvent=null;
  event.prompt();
  try{await event.userChoice}catch(e){}
  changed();
}
