// Top-level screen. render() rebuilds #app from S on every change, so views are
// plain functions of state that return HTML strings.
import {itineraryStops,mapStopNumber} from '../itinerary.js';
import {isBucketItem,pluralLabel} from '../model.js';
import {person,S,trip,types} from '../store.js';
import {tripsOf} from '../profiles.js';
import {installButton} from '../pwa.js';
import {peopleScreen,personChip} from './people.js';
import {planNights} from '../nights.js';
import {staySegments} from '../stays.js';
import {countdown,tripStats} from '../summary.js';
import {routeLegs} from '../transport.js';
import {$,byTime,D,esc,fmt,iso,plural} from '../util.js';
import {renderCalendar} from './calendar.js';
import {compareTab,wireCompare} from './compare.js';
import {bucketItemCard,card} from './components.js';
import {fillBanners,fillPhotos,renderSuggestions} from './guide.js';
import {renderMap,teardownMap} from './map.js';
import {planSection} from './plan.js';
import {stayRow,staysTab} from './stays.js';
import {legRow,transportTab} from './transport.js';

const MAX_TIMELINE_DAYS=120;
const dateRange=t=>t.start?fmt(t.start,{day:'numeric',month:'short'})+(t.end?' – '+fmt(t.end,{day:'numeric',month:'short',year:'numeric'}):''):'';
const noDatesYet='<div class="empty">Add trip dates or save something with a date and it shows up here.</div>';
const tabButton=(v,label,icon)=>`<button data-act="tab" data-v="${v}" class="${S.tab===v?'on':''}" ${S.tab===v?'aria-current="page"':''}><span class="tab-icon" aria-hidden="true">${icon}</span>${label}</button>`;

// Banner photos to try for a trip (filled in by fillBanners): its country's, then its first place's.
const bannerTitles=t=>[t.country,t.items.filter(item=>item.type==='place'&&item.date).sort((a,b)=>a.date.localeCompare(b.date))[0]?.where].filter(Boolean).map(title=>title.replace(/\|/g,' ')).join('|');
const today=()=>iso(new Date());
// Upcoming and ongoing trips first (soonest first), then trips without dates, then finished ones.
const tripOrder=(a,b)=>{const rank=t=>!t.start?1:t.end&&t.end<today()?2:0;return rank(a)-rank(b)||(rank(a)===2?(b.start||'').localeCompare(a.start||''):(a.start||'').localeCompare(b.start||''))};

function tripList(){
  const mine=tripsOf(S.trips,S.person);
  const cards=mine.sort(tripOrder).map(x=>{
    const when=countdown(x,today());
    return `<button class="trip-card" data-act="open" data-id="${esc(x.id)}"><div class="trip-cover" data-banner="${esc(bannerTitles(x))}">${when?`<span class="hero-pill">${esc(when)}</span>`:''}</div>
    <div class="trip-card-body"><b>${esc(x.name)}</b><span class="mut">${dateRange(x)||'No dates yet'}${x.country?` · ${esc(x.country)}`:''}</span><span class="mut">${x.items.length} ${plural(x.items.length,'thing')} saved</span></div></button>`;
  }).join('');
  return `<header class="home-head"><div><p class="eyebrow">TripyPlan</p><h1>${esc(person().name)}’s trips</h1><p class="mut">Where to go, where to sleep and how to get there, in one place.</p></div>
    <div class="top-actions">${personChip()}${installButton()}<button class="ghost btn" data-act="manageCategories">Categories</button><button class="ghost btn" data-act="importTrip" title="Open a trip saved with “Send to another device”">Import a trip</button><button class="btn" data-act="newTrip">+ New trip</button></div></header>
    <input id="tripFile" type="file" accept=".json,application/json" hidden>`+
    (mine.length?`<div class="trip-grid">${cards}<button class="trip-card new-trip" data-act="newTrip"><span class="plus" aria-hidden="true">+</span><b>Plan a new trip</b></button></div>`
      :`<div class="empty welcome"><b>No trips yet</b><p>Create a trip, then save places, stays, tickets and links into it. TripyPlan works out where you sleep each night and how to get between places.</p><button class="btn" data-act="newTrip">+ Plan your first trip</button></div>`);
}

function tripHeader(t){
  const stats=tripStats(t),when=countdown(t,today());
  const stat=(value,label)=>`<span class="hero-stat"><b>${value}</b> ${label}</span>`;
  return `<header class="trip-hero" data-banner="${esc(bannerTitles(t))}"><div class="hero-bar"><button class="hero-btn" data-act="home">← Trips</button>
    <div class="hero-actions"><button class="hero-btn" data-act="editTrip">Edit trip</button><details class="more-menu" data-act="menu"><summary class="hero-btn" aria-label="More: export and import">⋯</summary>
    <div class="more-list"><button type="button" data-act="exportCsv">Export CSV</button><button type="button" data-act="exportXlsx">Export Excel</button><button type="button" data-act="importCsv">Import CSV</button><button type="button" data-act="importExcel">Import Excel</button><button type="button" data-act="sendTrip">Send to another device…</button>${S.people.length>1?'<button type="button" data-act="copyTrip">Copy to someone else…</button>':''}</div></details></div></div>
    <div class="hero-text">${when?`<span class="hero-pill">${esc(when)}</span>`:''}<h1>${esc(t.name)}</h1><p>${dateRange(t)||'Set dates to see your calendar'}${t.country?` · ${esc(t.country)}`:''}</p>
    <div class="hero-stats">${stats.days?stat(stats.days,plural(stats.days,'day')):''}${stat(stats.places,plural(stats.places,'place'))}${stats.stays?stat(`${stats.staysBooked}/${stats.stays}`,'stays booked'):''}${stats.journeys?stat(`${stats.journeysChosen}/${stats.journeys}`,'journeys chosen'):''}</div></div>
    <a class="hero-credit" target="_blank" rel="noopener" hidden></a></header>
  <input id="importFile" type="file" accept=".csv,text/csv" hidden><input id="importExcelFile" type="file" accept=".xlsx,.xls" hidden>
  <nav class="tabs" aria-label="Trip sections">${tabButton('days','Calendar','🗓️')}${tabButton('transport','Transport','🧭')}${tabButton('stays','Stays','🛏️')}${tabButton('wallet',`Wallet (${t.items.length})`,'👛')}${tabButton('map','Map','🗺️')}${tabButton('suggestions','Ideas','✨')}${tabButton('compare',`Compare${t.options?.length?` (${t.options.length})`:''}`,'⚖️')}</nav>`;
}

// Where you sleep that night, as the plan reads it (planNights), so the user can see and correct it.
const nightTag=(night,date)=>night?.kind==='base'?`<button type="button" class="night-tag" data-act="chooseNight" data-date="${date}" title="Where you sleep tonight: change it">🛏️ ${esc(night.where)}</button>`
  :night?.kind==='transit'?`<span class="night-tag travel" title="${esc(night.item.title)}">✈️ Travelling overnight</span>`
  :night?.kind==='travel'?'<span class="night-tag travel" title="Before your first place, with travel booked">✈️ Travelling</span>':'';
function timeline(t,dated,pins){
  const legs=routeLegs(t),stays=staySegments(t),{days:nights,dayTripBase}=planNights(t),nightOf=new Map(nights.map(day=>[day.date,day.night]));
  const set=new Set(dated.map(i=>i.date));
  if(t.start){const e=t.end||t.start;for(let d=D(t.start),n=0;d<=D(e)&&n<MAX_TIMELINE_DAYS;d.setDate(d.getDate()+1),n++)set.add(iso(d))}
  const days=[...set].sort();
  if(!days.length)return noDatesYet;
  return days.map(d=>{
    const its=dated.filter(i=>i.date===d).sort(byTime),dt=D(d);
    return `<section class="timeline-day" data-drop-date="${d}" aria-label="${d}, drop an item here to reschedule it"><div class="day"><span class="n">${dt.getDate()}</span><h2>${fmt(d,{weekday:'long',month:'short'})}</h2>${nightTag(nightOf.get(d),d)}<button class="add" data-act="add" data-date="${d}">+ Add</button></div>`+legs.map((leg,index)=>leg.date===d?legRow(leg,index,t):'').join('')+stays.map((stay,index)=>stay.checkIn===d?stayRow(stay,index,t):'').join('')+(its.map(it=>card(it,pins.get(it.id),dayTripBase.get(it.id))).join('')||`<div class="mut" style="padding:2px 0 6px">Nothing planned</div>`)+`</section>`;
  }).join('');
}

// Each item's map stop: its index in itineraryStops (data-stop, links cards to pins) and the number
// its pin shows (0 for bucket list stops).
function stopPins(t){
  const stops=itineraryStops(t),pins=new Map();
  stops.forEach((stop,index)=>stop.items.forEach(item=>pins.set(item.id,{index,number:stop.isBucket?0:mapStopNumber(stops,index)+1})));
  return pins;
}
// Beside the plan on wide screens; behind "Show map" on narrow ones.
const planMapShown=()=>{const wrap=$('.plan-map-wrap');return Boolean(wrap)&&getComputedStyle(wrap).display!=='none'};
const planMap=()=>`<div class="plan-map-wrap${S.planMap?' open':''}"><div id="itinerary-map" class="plan-map" role="region" aria-label="Map of this trip"></div><p id="map-status" class="mut map-note" role="status"></p></div>`;

function plannerTab(t){
  const bucketItems=t.items.filter(isBucketItem),pins=stopPins(t);
  const dated=t.items.filter(i=>i.date),loose=t.items.filter(i=>!i.date&&!isBucketItem(i));
  const grid=S.view==='grid';
  let h=`<div class="planner-layout"><section class="planner-main" aria-label="Trip plan">`;
  h+=`<div class="view-toggle" role="group" aria-label="Plan view"><button data-act="planView" data-v="timeline" class="${grid?'':'on'}" aria-pressed="${!grid}">Timeline</button><button data-act="planView" data-v="grid" class="${grid?'on':''}" aria-pressed="${grid}">Grid</button></div><button type="button" class="ghost btn plan-chat-btn" data-act="planChat">${t.chatPlan?'Plan with a chatbot again':'How many days where? Ask a free chatbot'}</button>`;
  h+=`<button type="button" class="ghost btn plan-map-toggle" data-act="togglePlanMap" aria-expanded="${Boolean(S.planMap)}">${S.planMap?'Hide map':'Show map'}</button>`;
  h+=`<p class="mut drag-hint">Drag an item onto another date to reschedule it. Hover a card to find it on the map.</p>`;
  h+=grid?renderCalendar(t,dated):timeline(t,dated,pins);
  if(loose.length)h+=`<div class="day"><h2>Not scheduled yet</h2></div>`+loose.map(it=>card(it,pins.get(it.id))).join('');
  h+=`</section><div class="planner-side">${planMap()}<aside class="bucket-list" data-drop-bucket aria-label="Bucket list drop area"><div class="bucket-heading"><h2>Bucket list</h2><span class="mut">${bucketItems.length} ${plural(bucketItems.length,'place')}</span></div><p class="mut">Save places to consider, then drag one onto a day to add it to the plan.</p><div class="bucket-items">${bucketItems.length?bucketItems.map(bucketItemCard).join(''):'<div class="bucket-empty">No bucket list places yet. Add a Place without a date.</div>'}</div></aside></div></div>`;
  return h;
}

function walletTab(t){
  const q=S.q.toLowerCase();
  const filters=[{key:'all',label:'All'},...types().map(type=>({key:type.key,label:pluralLabel(type.label)}))].map(({key,label})=>`<button data-act="filter" data-v="${esc(key)}" class="${S.filter===key?'on':''}">${esc(label)}</button>`).join('');
  const list=t.items.filter(i=>(S.filter==='all'||i.type===S.filter)&&(!q||[i.title,i.note,i.where,i.country,i.ref,i.url].join(' ').toLowerCase().includes(q)));
  return `<input id="q" placeholder="Search your wallet" value="${esc(S.q)}" style="margin-bottom:10px"><div class="filters">${filters}</div><button type="button" class="categories-link" data-act="manageCategories">Manage categories</button>`+
    (list.length?list.map(it=>card(it)).join(''):`<div class="empty">${t.items.length?'Nothing matches.':'Your wallet is empty. Save a ticket, booking, place or link.'}</div>`);
}

function suggestionsTab(t){
  return planSection(t)+`<h2 class="ideas-heading">Ideas for ${esc(t.country||'your destination')}</h2>`+
    (t.country
      ?`<p id="suggestions-status" class="mut" role="status"></p><div id="trip-suggestions"></div><p class="mut guide-credit">Destinations and guides from Wikivoyage, photos and descriptions from Wikipedia (CC BY-SA).</p>`
      :`<div class="empty">Edit this trip and add a country to get destination suggestions.</div>`);
}

function mapTab(t){
  const needsCountry=t.country?'':'disabled';
  return `<div class="map-actions"><button class="ghost btn" data-act="findCountryPlaces" ${needsCountry} title="${t.country?'Find cities, towns and visitor attractions across '+esc(t.country):'Add a country to this trip to explore places'}">Explore cities &amp; places</button><button class="ghost btn" data-act="suggestDestinations" ${needsCountry} title="${t.country?'Show the main destinations in '+esc(t.country)+' from Wikivoyage':'Add a country to this trip to see suggested destinations'}">Suggested destinations</button><button class="ghost btn" data-act="findHighlights">Find nearby highlights</button><span id="map-status" class="mut" role="status">Preparing map...</span></div><div id="itinerary-map" role="region" aria-label="Itinerary map"></div><ol id="map-stops" class="map-stops"></ol><ol id="country-places" class="map-stops" aria-label="Cities, towns and visitor attractions"></ol><div class="mut" style="margin-top:8px">Map data © OpenStreetMap contributors · Country places and nearby highlights from OpenStreetMap · Geocoding via Photon · Suggested destinations from Wikivoyage, photos from Wikipedia</div>`;
}

const TABS={days:plannerTab,transport:transportTab,stays:staysTab,wallet:walletTab,suggestions:suggestionsTab,compare:compareTab,map:mapTab};

export function render(){
  teardownMap();
  const t=trip(),app=$('#app');
  if(!person()){app.innerHTML=peopleScreen();$('#person-name')?.focus();return}
  if(!t){app.innerHTML=tripList();fillBanners();return}
  app.innerHTML=tripHeader(t)+(TABS[S.tab]||mapTab)(t)+`<button class="btn fab" data-act="add">+ Save</button>`;
  // On phones the tabs scroll sideways: keep the selected one in view.
  const tabs=$('.tabs'),on=tabs?.querySelector('.on');
  if(on&&tabs.scrollWidth>tabs.clientWidth)tabs.scrollLeft=Math.max(0,on.offsetLeft-(tabs.clientWidth-on.offsetWidth)/2);
  const q=$('#q');if(q)q.oninput=e=>{S.q=e.target.value;const p=e.target.selectionStart;render();const n=$('#q');n.focus();n.setSelectionRange(p,p)};
  if(S.tab==='map')renderMap(t);
  if(S.tab==='days'){
    const pins=stopPins(t);
    app.querySelectorAll('.planner-layout [data-act="edit"][data-id]').forEach(el=>{const pin=pins.get(el.dataset.id);if(pin)el.dataset.stop=pin.index});
    if(planMapShown())renderMap(t,{plan:true});
  }
  if(S.tab==='suggestions')renderSuggestions(t);
  if(S.tab==='compare')wireCompare();
  fillPhotos();
  fillBanners();
}
