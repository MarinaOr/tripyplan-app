// The Leaflet map tab: itinerary stops plus "discovered" places (nearby highlights,
// country places, AI suggestions) that can be added to the trip.
//
// Async work here can outlive the screen it started on, because render() rebuilds the
// DOM and tears the map down on every change. Each search calls startRun() and
// checks the returned isCurrent() after every await before touching the map or DOM.
import {itineraryStops,mapStopNumber,overpassPlaces,stopDetails} from '../itinerary.js';
import {S,trip} from '../store.js';
import {cachedGeocode,countryView,geocode,HISTORIC_FILTER,overpass,TOURISM_FILTER,voyageGuide,wikiSummaries} from '../services.js';
import {$,esc,mapsSearch,plural,sleep} from '../util.js';
import {discoveryMarker,mapStopMarker,placePopup} from './components.js';

let map=null,mapRun=0,highlightRun=0;
let stops=[],discoveries=[],discoveryMarkers=[];
const NEEDS_SERVER='Open this planner with a TripyPlan launcher to use';

export const stopAt=index=>stops[index];
export const discoveryAt=index=>discoveries[index];

export function teardownMap(){
  if(!map)return;
  mapRun++;clearDiscoveries();map.remove();map=null;stops=[];
}
function clearDiscoveries(){
  highlightRun++;
  discoveryMarkers.forEach(marker=>marker.remove());
  discoveryMarkers=[];
  discoveries=[];
  const places=$('#country-places');
  if(places)places.innerHTML='';
}
function startRun(t,tab=S.tab){
  if(tab==='map')clearDiscoveries();
  const run=++highlightRun;
  return ()=>run===highlightRun&&trip()?.id===t.id&&S.tab===tab&&(tab!=='map'||Boolean(map));
}
function flyToMarker(marker,minZoom){
  if(!marker)return;
  map.flyTo(marker.getLatLng(),Math.max(map.getZoom(),minZoom));
  marker.openPopup();
}
export const focusStop=index=>flyToMarker(stops[index]?.marker,10);
export const focusDiscovery=index=>flyToMarker(discoveries[index]?.marker,9);

const guidePopupButton=(name,country,page)=>`<button type="button" class="bucket-action" data-act="guide" data-name="${esc(name)}" data-country="${esc(country||'')}"${page?` data-page="${esc(page)}"`:''}>Guide</button>`;
const divIcon=(html,size=[30,30],anchor=[15,15])=>L.divIcon({className:'',html,iconSize:size,iconAnchor:anchor});
// Show discovered places as markers with add-to-plan/bucket actions, optionally also as a list.
function showDiscoveries(places,{popupDetail,listDetail}){
  discoveries=places;
  places.forEach((place,index)=>{
    const marker=L.marker([place.lat,place.lon],{icon:divIcon(discoveryMarker(place))}).addTo(map);
    marker.bindPopup(placePopup(place.name,popupDetail(place),`<button type="button" data-act="addHighlightPlan" data-index="${index}">Add to plan</button><button type="button" class="bucket-action" data-act="addHighlight" data-index="${index}">Add to bucket list</button>${guidePopupButton(place.name,trip()?.country,place.page)}`));
    place.marker=marker;
    discoveryMarkers.push(marker);
  });
  if(listDetail)$('#country-places').innerHTML=places.map((place,index)=>`<li><button class="map-stop" data-act="focusDiscovery" data-index="${index}">${discoveryMarker(place)}<span><strong>${esc(place.name)}</strong><span class="detail">${esc(listDetail(place))}</span></span></button></li>`).join('');
}

// Without Leaflet (CDN failure or offline) list the stops as Google Maps links instead.
function renderFallbackList(t,list){
  const countryOffset=t.country?1:0;
  const link=(stop,number,detail)=>`<li><a class="map-stop" target="_blank" rel="noopener" href="${mapsSearch(stop.query||stop.place)}">${mapStopMarker(stop,number)}<span><strong>${esc(stop.place)}</strong>${detail===undefined?'':`<span class="detail">${esc(detail)}</span>`}</span></a></li>`;
  list.innerHTML=(t.country?link({place:t.country,query:t.country},0):'')+stops.map((stop,index)=>link(stop,mapStopNumber(stops,index)+countryOffset,stopDetails(stop))).join('');
}

// The trip's stops on the map. Used by the Map tab and, with plan:true, by the map beside the
// Calendar, which has no stop list, frames the stops rather than the country, and links pins to cards.
// The returned promise settles when every stop has been looked up; stops with saved or cached
// coordinates are on the map as soon as this returns.
export function renderMap(t,{plan=false}={}){return lastRender=drawMap(t,plan)}
let lastRender=Promise.resolve();
export const whenMapReady=()=>lastRender;

async function drawMap(t,plan){
  const statusNode=$('#map-status'),node=$('#itinerary-map'),list=$('#map-stops'),run=++mapRun;
  const status=text=>{if(statusNode)statusNode.textContent=text};
  stops=itineraryStops(t);
  if(!window.L){
    status('The map could not load. Open a place in Google Maps instead:');
    if(list)renderFallbackList(t,list);
    return;
  }
  map=L.map(node).setView([20,0],2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
  clearDiscoveries();
  const current=()=>run===mapRun&&Boolean(map);
  const located=()=>stops.filter(stop=>stop.marker).map(stop=>stop.marker.getLatLng());
  const fitStops=()=>{const points=located();if(points.length===1)map.setView(points[0],11);else if(points.length>1)map.fitBounds(points,{padding:[28,28],maxZoom:12});return points.length>0};
  const countryRequest=t.country?countryView(t.country).catch(()=>null):Promise.resolve(null);
  // Frame the country as soon as it is known, instead of after every stop is located.
  // The plan map frames the stops instead, and uses the country only when none are located.
  countryRequest.then(country=>{
    if(!current()||(plan&&located().length))return;
    if(country?.center){
      const extentZoom=country.bounds?map.getBoundsZoom(country.bounds):6;
      map.setView(country.center,Math.min(8,Math.max(6,extentZoom)),{animate:false});
    }else if(country?.bounds)map.fitBounds(country.bounds,{padding:[24,24],maxZoom:8,animate:false});
  });
  const route=L.polyline([],{color:'#2447f5',weight:3,opacity:.8,dashArray:'5 7'}).addTo(map);
  // Markers appear as each stop is located; numbers match the stop list even when some stops can't be found.
  const placeStop=index=>{
    const stop=stops[index],point=[stop.coords.lat,stop.coords.lng];
    const html=mapStopMarker(stop,mapStopNumber(stops,index));
    stop.marker=L.marker(point,{icon:stop.isBucket?divIcon(html,[30,40],[15,39]):divIcon(html)}).addTo(map);
    stop.marker.bindPopup(placePopup(stop.place,stopDetails(stop),`${plan?'':`<button type="button" data-act="addStopPlan" data-index="${index}">Add to plan</button>`}${guidePopupButton(stop.place,stop.country)}`));
    if(plan)stop.marker.on('click',()=>flashCards(index));
    route.setLatLngs(stops.filter(s=>s.marker&&!s.isBucket).map(s=>s.marker.getLatLng()));
  };
  // Stops with saved or cached coordinates go on the map at once; only the rest wait for Photon.
  const pending=[];let failed=0;
  stops.forEach((stop,index)=>{
    stop.coords=stop.coords||cachedGeocode(stop.query||stop.place);
    if(stop.coords)placeStop(index);else if(stop.coords===undefined)pending.push(index);else failed++;
  });
  if(plan)fitStops();
  for(let n=0;n<pending.length;n++){
    if(!current())return;
    const stop=stops[pending[n]];
    status(`Finding place ${n+1} of ${pending.length}: ${stop.place}`);
    try{stop.coords=await geocode(stop.query||stop.place)}catch(e){stop.coords=null}
    if(!current())return;
    if(stop.coords)placeStop(pending[n]);else failed++;
    if(n<pending.length-1)await sleep(300); // Photon rate limit
  }
  const selectedCountry=await countryRequest;
  if(!current())return;
  const allPoints=located();
  if(plan?pending.length:!selectedCountry?.center&&!selectedCountry?.bounds)fitStops();
  if(list)list.innerHTML=stops.map((stop,index)=>`<li><button class="map-stop" data-act="focusStop" data-index="${index}" ${stop.marker?'':'disabled'}>${mapStopMarker(stop,mapStopNumber(stops,index))}<span><strong>${esc(stop.place)}</strong><span class="detail">${esc(stopDetails(stop))}${stop.marker?'':' · Could not locate'}</span></span></button></li>`).join('');
  if(plan){status(stops.length?(failed?`${failed} ${plural(failed,'place')} could not be located.`:''):'Give items a location to see them here.');return}
  // An empty trip still gets the world map so you can explore before adding anything.
  if(!stops.length&&!t.country){status('Add a country, or give an item a location, to put this trip on the map, or zoom in and find nearby highlights.');return}
  status(`${allPoints.length} of ${stops.length} places mapped${t.country?` · ${t.country} map${selectedCountry?'':' unavailable'}`:''}${failed?`; ${failed} could not be located`:''}. Map data © OpenStreetMap contributors.`);
}

// Plan map ↔ cards. Cards and bucket items carry data-stop (their stop's index in itineraryStops).
export function highlightStop(index,on){
  const marker=stops[index]?.marker;
  if(!marker)return;
  marker.getElement()?.classList.toggle('is-active',on);
  marker.setZIndexOffset(on?1000:0);
}
export const hasMap=()=>Boolean(map);
// Fly to a stop on the plan map; waits for the stop to be located if it is still being looked up.
export async function showOnPlanMap(index){
  if(!stops[index]?.marker)await lastRender;
  if(!map||!stops[index]?.marker)return;
  $('.plan-map-wrap')?.scrollIntoView({behavior:'smooth',block:'nearest'});
  focusStop(index);
}
// Highlights the stop's cards without scrolling: the user is looking at the map, so the page stays put.
export function flashCards(index){
  const cards=[...document.querySelectorAll(`[data-stop="${index}"]`)];
  cards.forEach(card=>{card.classList.remove('flash');void card.offsetWidth;card.classList.add('flash')});
}

export async function findMapHighlights(){
  const status=$('#map-status');
  if(!map){status.textContent=`${NEEDS_SERVER} the interactive map and find tourist highlights.`;return}
  if(map.getZoom()<10){status.textContent='Zoom in closer to the area where you want to find tourist highlights, then try again.';return}
  const isCurrent=startRun(trip());
  const b=map.getBounds(),bbox=`${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`;
  status.textContent='Finding tourist highlights in the visible area…';
  const data=await overpass(`[out:json][timeout:15];(nwr${TOURISM_FILTER}(${bbox});nwr${HISTORIC_FILTER}(${bbox}););out center tags 20;`,
    {timeout:20000,label:'Tourist highlights lookup',unavailable:'Tourist highlights services are unavailable. Please try again.'});
  if(!isCurrent())return;
  const places=overpassPlaces(data.elements).map(place=>({...place,isSettlement:false}));
  showDiscoveries(places,{popupDetail:place=>place.category});
  status.textContent=places.length
    ?`Found ${places.length} tourist ${plural(places.length,'highlight')} in this area. Select a star to view it and add it to your plan.`
    :'No mapped tourist highlights found in this area. Try zooming out slightly.';
}

export async function findCountryPlaces(){
  const status=$('#map-status'),t=trip();
  if(!map){status.textContent=`${NEEDS_SERVER} country place discovery.`;return}
  if(!t?.country){status.textContent='Edit the trip and add a country before exploring places.';return}
  const isCurrent=startRun(t);
  status.textContent=`Finding cities, towns and visitor attractions in ${t.country}…`;
  const country=await countryView(t.country);
  if(!isCurrent())return;
  if(!country.areaId)throw new Error(`Could not identify an OpenStreetMap country boundary for "${t.country}". Check the country name in Edit trip and try again.`);
  const data=await overpass(`[out:json][timeout:30];area(${country.areaId})->.country;(nwr["place"~"^(city|town|village)$"](area.country););out center tags 60;(nwr${TOURISM_FILTER}(area.country);nwr${HISTORIC_FILTER}(area.country););out center tags 60;`,
    {timeout:35000,label:'Country place search',unavailable:'Country place search services are unavailable. Please try again.'});
  if(!isCurrent())return;
  const places=overpassPlaces(data.elements,t.country);
  const detail=place=>`${place.category} · ${t.country}`;
  showDiscoveries(places,{popupDetail:detail,listDetail:detail});
  status.textContent=places.length
    ?`Found ${places.length} mapped cities, towns and visitor places in ${t.country}. Select a marker or list item to explore it; add places to your bucket list, then drag them onto a trip day.`
    :`No mapped cities, towns or visitor places found for ${t.country}.`;
}

// The country's main destinations from Wikivoyage, placed with Wikipedia coordinates.
export async function suggestDestinations(){
  const status=$('#map-status'),t=trip();
  if(!map){status.textContent=`${NEEDS_SERVER} suggested destinations.`;return}
  if(!t?.country){status.textContent='Edit the trip and add a country before asking for suggested destinations.';return}
  const isCurrent=startRun(t);
  status.textContent=`Finding suggested destinations in ${t.country}…`;
  const guide=await voyageGuide(t.country,'','country');
  if(!isCurrent())return;
  const all=[...(guide?.cities||[]),...(guide?.other||[])];
  const summaries=await wikiSummaries(all.map(d=>d.page.split('/').pop()));
  if(!isCurrent())return;
  const places=all.map((d,index)=>{
    const s=summaries[d.page.split('/').pop()],lat=d.lat??s?.lat,lon=d.lon??s?.lon;
    return Number.isFinite(lat)&&Number.isFinite(lon)?{id:`wv/${index}`,name:d.name,page:d.page,category:d.description||'Destination',lat,lon,isSettlement:Boolean(guide.cities.includes(d))}:null;
  }).filter(Boolean);
  const detail=place=>place.category;
  showDiscoveries(places,{popupDetail:detail,listDetail:detail});
  if(places.length)map.fitBounds(L.latLngBounds(places.map(place=>[place.lat,place.lon])),{padding:[28,28],maxZoom:9});
  status.textContent=places.length
    ?`${places.length} suggested destinations in ${t.country} from Wikivoyage. Select one and open its guide to see what to do there.`
    :`No suggested destinations found for ${t.country}. Check the country name in Edit trip.`;
}
