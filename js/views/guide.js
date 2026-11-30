// The travel guide panel for a place (Wikipedia photo and summary, Wikivoyage "See" and "Do"
// listings, districts and nearby destinations), the trip's suggested destinations, and the
// photos on Place cards. All free sources, no key; everything is cached in services.js.
//
// Like the map, async work here can outlive the DOM it started on, so each load checks
// its run token after every await.
import {countryOf,countryOverride,placeItem} from '../model.js';
import {cachedBanner,cachedSummary,placePhotos,placeSummary,voyageBanner,voyageGuide,wikiSummaries} from '../services.js';
import {commit,S,trip} from '../store.js';
import {$,esc,normalizedPlace} from '../util.js';
import {render} from './app.js';
import {dialog,sheet} from './forms.js';
import {openInMenu} from './stays.js';

// Separate state for the guide panel and the Suggestions tab, which can be open at the same time.
// shown[scope] holds what each "+ Bucket list" button adds: {name, description, lat, lon, country}.
const runs={guide:0,list:0},shown={guide:[],list:[]};

const inTrip=name=>trip()?.items.some(item=>[item.title,item.where].some(value=>normalizedPlace(value)===normalizedPlace(name)));
const addButton=([scope,index],name)=>inTrip(name)
  ?'<button type="button" class="ghost btn small" disabled>✓ In your trip</button>'
  :`<button type="button" class="ghost btn small" data-act="guideAdd" data-scope="${scope}" data-index="${index}">+ Bucket list</button>`;
const guideButton=(name,country,page='')=>`<button type="button" class="ghost btn small" data-act="guide" data-name="${esc(name)}" data-country="${esc(country)}"${page?` data-page="${esc(page)}"`:''}>Guide</button>`;
const photo=(src,alt,cls='guide-photo')=>src?`<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`:`<div class="${cls} no-photo" aria-hidden="true"></div>`;
const remember=(scope,entry)=>[scope,shown[scope].push(entry)-1];

function listingCard(scope,listing,country,summary){
  const meta=[listing.price&&`Price: ${listing.price}`,listing.hours&&`Hours: ${listing.hours}`].filter(Boolean).join(' · ');
  const index=remember(scope,{name:listing.name,description:listing.description,lat:listing.lat??summary?.lat,lon:listing.lon??summary?.lon,country});
  return `<article class="guide-card">${photo(summary?.thumb,listing.name)}<div class="guide-card-body"><h4>${esc(listing.name)}</h4>${listing.alt?`<p class="mut">${esc(listing.alt)}</p>`:''}
  ${listing.description?`<p>${esc(listing.description)}</p>`:''}${meta?`<p class="mut">${esc(meta)}</p>`:''}
  <div class="guide-card-actions">${addButton(index,listing.name)}${listing.url?`<a class="ghost btn small" target="_blank" rel="noopener" href="${esc(listing.url)}">Website</a>`:''}</div></div></article>`;
}
function destinationCard(scope,destination,country,summary){
  const index=remember(scope,{name:destination.name,description:destination.description,lat:destination.lat??summary?.lat,lon:destination.lon??summary?.lon,country});
  return `<article class="guide-card">${photo(summary?.thumb,destination.name)}<div class="guide-card-body"><h4>${esc(destination.name)}</h4>
  <p>${esc(destination.description||summary?.extract?.split('. ')[0]||'')}</p><div class="guide-card-actions">${guideButton(destination.name,country,destination.page)}${addButton(index,destination.name)}</div></div></article>`;
}
const section=(title,cards)=>cards.length?`<section class="guide-section"><h3>${title}</h3><div class="guide-grid">${cards.join('')}</div></section>`:'';
// Wikipedia titles worth a photo: the listing's own wikipedia= link, else its name.
const photoTitle=item=>item.wikipedia||item.page?.split('/').pop()||item.name;

// name: shown and searched on Wikipedia; page: the Wikivoyage article if known (e.g. "Lisbon/Belém").
export async function openGuide({name,country='',page=''}){
  const run=++runs.guide,current=()=>run===runs.guide&&$('#guide')&&$('#dlg').open;
  shown.guide=[];galleryPhotos=[];wireGalleryKeys();
  dialog(sheet({tag:'div',id:'guide',title:esc(name),body:'<p class="mut" role="status" id="guide-status">Loading the travel guide…</p><div id="guide-content"></div>',
    actions:`<span class="mut guide-credit">From Wikipedia and Wikivoyage (CC BY-SA)</span><button type="button" class="ghost btn push" data-act="close">Close</button>`}));
  const status=$('#guide-status');
  try{
    const [summary,guide]=await Promise.all([placeSummary(name,country).catch(()=>null),voyageGuide(page||name,country,'place')]);
    if(!current())return;
    const listingsAll=[...(guide?.see||[]),...(guide?.do||[])];
    const [photos,gallery]=await Promise.all([wikiSummaries([...listingsAll,...(guide?.districts||[]),...(guide?.goNext||[])].map(photoTitle)).catch(()=>({})),
      summary?placePhotos(summary.title).catch(()=>[]):[]]);
    if(!current())return;
    galleryPhotos=gallery;
    shown.guide=[];
    const self=remember('guide',{name,description:summary?.extract?.split('. ')[0]||'',lat:summary?.lat,lon:summary?.lon,country});
    const links=[summary?.url&&`<a target="_blank" rel="noopener" href="${esc(summary.url)}">Wikipedia</a>`,guide?.url&&`<a target="_blank" rel="noopener" href="${esc(guide.url)}">Full Wikivoyage guide</a>`].filter(Boolean).join(' · ');
    $('#guide-content').innerHTML=`<div class="guide-hero">${summary?.thumb?photo(summary.thumb,name,'guide-hero-photo'):''}<div><p>${esc(summary?.extract||'No Wikipedia summary found for this place.')}</p>
      <div class="guide-card-actions">${addButton(self,name)}${openInMenu(name,country)}${links?`<span class="mut">${links}</span>`:''}</div></div></div>`+galleryStrip(gallery)+
      section('Things to see',(guide?.see||[]).map(l=>listingCard('guide',l,country,photos[photoTitle(l)])))+
      (guide?.seeOverview?`<section class="guide-section"><h3>Things to see</h3><p>${esc(guide.seeOverview)}</p></section>`:'')+
      section('Things to do',(guide?.do||[]).map(l=>listingCard('guide',l,country,photos[photoTitle(l)])))+
      section('Districts',(guide?.districts||[]).map(d=>destinationCard('guide',d,country,photos[photoTitle(d)])))+
      section('Go next',(guide?.goNext||[]).map(d=>destinationCard('guide',d,country,photos[photoTitle(d)])));
    status.textContent=guide?'':'No Wikivoyage guide found for this place. Try the exact town or attraction name.';
  }catch(error){
    if(!current())return;
    console.error(error);
    status.textContent='Could not load the travel guide. Check your connection and try again.';
  }
}

// Photo gallery: the photos in the place's Wikipedia article, opened full size in a viewer that
// sits over the guide and credits each photo's author and license.
let galleryPhotos=[],galleryIndex=0;
const galleryStrip=photos=>photos.length?`<section class="guide-section"><h3>Photos</h3><div class="gallery" role="list">${photos.map((p,i)=>`<button type="button" class="gallery-thumb" role="listitem" data-act="photoOpen" data-index="${i}" aria-label="View photo: ${esc(p.title)}"><img src="${esc(p.thumb)}" alt="" loading="lazy"></button>`).join('')}</div></section>`:'';
function showPhoto(){
  const p=galleryPhotos[galleryIndex],box=$('#lightbox');
  if(!p||!box)return;
  box.querySelector('img').src=p.large;box.querySelector('img').alt=p.title;
  box.querySelector('figcaption').innerHTML=`<strong>${esc(p.title)}</strong><span>${[p.artist&&`Photo: ${esc(p.artist)}`,p.license&&esc(p.license)].filter(Boolean).join(' · ')} · <a target="_blank" rel="noopener" href="${esc(p.page)}">Wikimedia Commons</a></span><span class="mut">${galleryIndex+1} of ${galleryPhotos.length}</span>`;
}
export function openPhoto(index){
  if(!$('#lightbox'))$('#guide').insertAdjacentHTML('beforeend',`<div class="lightbox" id="lightbox" role="dialog" aria-label="Photo viewer"><button type="button" class="lb-btn lb-close" data-act="photoClose" aria-label="Close photo">✕</button>
    <button type="button" class="lb-btn lb-prev" data-act="photoStep" data-step="-1" aria-label="Previous photo">‹</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="lb-btn lb-next" data-act="photoStep" data-step="1" aria-label="Next photo">›</button></div>`);
  galleryIndex=index;showPhoto();$('#lightbox .lb-close').focus();
}
export const stepPhoto=step=>{galleryIndex=(galleryIndex+step+galleryPhotos.length)%galleryPhotos.length;showPhoto()};
export const closePhoto=()=>$('#lightbox')?.remove();
// Escape and the arrow keys work on the viewer first; Escape closes the guide only when no photo is open.
let keysWired=false;
function wireGalleryKeys(){
  if(keysWired)return;keysWired=true;
  const dlg=$('#dlg');
  dlg.addEventListener('cancel',e=>{if($('#lightbox')){e.preventDefault();closePhoto()}});
  dlg.addEventListener('keydown',e=>{if(!$('#lightbox'))return;if(e.key==='ArrowLeft')stepPhoto(-1);if(e.key==='ArrowRight')stepPhoto(1)});
}

// "+ Bucket list" in the guide panel or the Suggestions tab.
export function addFromGuide(el){
  const entry=shown[el.dataset.scope]?.[Number(el.dataset.index)],t=trip();
  if(!entry||!t)return;
  const coords=Number.isFinite(entry.lat)&&Number.isFinite(entry.lon)?{lat:entry.lat,lng:entry.lon}:undefined;
  const item=placeItem({title:entry.name,where:entry.name,note:entry.description||'',coords});
  const override=countryOverride(entry.country,t);if(override)item.country=override;
  if(!commit(()=>trip().items.push(item))){alert('Could not add this place. Browser storage may be full.');return}
  el.outerHTML='<button type="button" class="ghost btn small" disabled>✓ In your trip</button>';
  render();
}

// Suggestions tab: the country's cities and other destinations from Wikivoyage, with photos.
export async function renderSuggestions(t){
  const run=++runs.list,current=()=>run===runs.list&&S.tab==='suggestions'&&trip()?.id===t.id&&$('#trip-suggestions');
  const status=$('#suggestions-status'),list=$('#trip-suggestions');
  if(!t.country||!list)return;
  shown.list=[];
  status.textContent=`Finding destinations in ${t.country}…`;
  try{
    const guide=await voyageGuide(t.country,'','country');
    if(!current())return;
    const all=[...(guide?.cities||[]),...(guide?.other||[]),...(guide?.itineraries||[])];
    const photos=await wikiSummaries(all.map(photoTitle)).catch(()=>({}));
    if(!current())return;
    shown.list=[];
    list.innerHTML=section('Cities',(guide?.cities||[]).map(d=>destinationCard('list',d,t.country,photos[photoTitle(d)])))+
      section('Other destinations',(guide?.other||[]).map(d=>destinationCard('list',d,t.country,photos[photoTitle(d)])))+
      section('Suggested routes',(guide?.itineraries||[]).map(d=>destinationCard('list',d,t.country,photos[photoTitle(d)])));
    status.innerHTML=all.length?`${all.length} destinations from the <a target="_blank" rel="noopener" href="${esc(guide.url)}">Wikivoyage guide to ${esc(guide.title)}</a>. Open a guide to see what to do there.`:`No Wikivoyage destinations found for ${esc(t.country)}. Check the country name in Edit trip.`;
  }catch(error){
    if(!current())return;
    console.error(error);
    status.textContent='Could not load destination suggestions. Check your connection and try again.';
  }
}

// Fill <img data-photo="title"> placeholders (Place cards, bucket list) from Wikipedia, one request per render at most.
export async function fillPhotos(){
  const nodes=[...document.querySelectorAll('img[data-photo]:not([src])')];
  const show=node=>{const s=cachedSummary(node.dataset.photo);if(s?.thumb){node.src=s.thumb;node.hidden=false}};
  nodes.forEach(show);
  const missing=nodes.filter(node=>cachedSummary(node.dataset.photo)===undefined).map(node=>node.dataset.photo);
  if(!missing.length)return;
  try{await wikiSummaries(missing.slice(0,20))}catch(e){return}
  nodes.filter(node=>node.isConnected).forEach(show);
}
export const photoFor=item=>item.type==='place'?`<img class="card-photo" data-photo="${esc(item.where||item.title)}" alt="" hidden>`:'';
export const guideChip=(item,t)=>item.where?.trim()||item.type==='place'?`<button type="button" class="guide-chip" data-act="guide" data-name="${esc(item.where||item.title)}" data-country="${esc(countryOf(item,t))}">Guide</button>`:'';

// Banner photos for elements with data-banner="Title|Fallback" (trip header, trip cards): the first
// title with a Wikivoyage banner wins. Cached banners show at once; the credit goes in .hero-credit
// (or the element's tooltip), since the photos' licenses require it.
export async function fillBanners(){
  for(const node of document.querySelectorAll('[data-banner]:not([data-banner-done])')){
    node.dataset.bannerDone='';
    for(const title of node.dataset.banner.split('|').filter(Boolean)){
      let banner=cachedBanner(title);
      if(banner===undefined){try{banner=await voyageBanner(title)}catch(e){banner=null}}
      if(!node.isConnected)break;
      if(!banner)continue;
      const credit=`Photo: ${banner.artist||'Wikimedia Commons'}${banner.license?` · ${banner.license}`:''}`;
      node.style.setProperty('--banner',`url("${banner.url.replace(/["\\]/g,encodeURIComponent)}")`);
      node.classList.add('has-banner');
      const link=node.querySelector('.hero-credit');
      if(link){link.href=banner.page;link.textContent=credit;link.hidden=false}else node.title=credit;
      break;
    }
  }
}
