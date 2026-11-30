// Turning trip items and OpenStreetMap results into map stops/places. Pure.
import {countryOf,isBucketItem} from './model.js';
import {byDateTime,fmt,normalizedPlace} from './util.js';

// What to search the map for: the location name within its country (the item's, else the trip's),
// unless the name already ends with that country.
export function placeQuery(where,country){
  const place=String(where||'').trim().replace(/\s+/g,' '),land=String(country||'').trim();
  if(!land||normalizedPlace(place).endsWith(normalizedPlace(land)))return place;
  return `${place}, ${land}`;
}

// Map stops: items grouped by their location (`where` plus country, compared case- and
// space-insensitively) and ordered by each stop's earliest dated item, so pin 1 is the first day's
// place; stops with no dated items come last. A stop holding only
// undated items, at least one of them a bucket-list Place, is a bucket-list stop (isBucket).
export function itineraryStops(t){
  const grouped=new Map();
  const spelling=item=>item.where.trim().replace(/\s+/g,' ');
  // Undated items sort after dated ones: an undated item (a bucket list entry, an unscheduled booking)
  // must not pull its stop ahead of the days when that place is actually visited.
  [...t.items].filter(item=>item.where?.trim()).sort((a,b)=>!a.date-!b.date||byDateTime(a,b)).forEach(item=>{
    const key=normalizedPlace(item.where)+'|'+normalizedPlace(countryOf(item,t));
    if(!grouped.has(key))grouped.set(key,{country:countryOf(item,t),coords:null,items:[]});
    const stop=grouped.get(key);
    if(!stop.coords&&item.coords)stop.coords=item.coords;
    stop.items.push(item);
  });
  return [...grouped.values()].map(stop=>{
    // Name the stop as its Place spells it, else as its earliest item does.
    const place=spelling(stop.items.find(item=>item.type==='place')||stop.items[0]);
    return {...stop,place,query:placeQuery(place,stop.country),isBucket:stop.items.some(isBucketItem)&&!stop.items.some(item=>item.date)};
  });
}
// Planned stops are numbered 1..n; bucket stops are skipped in the count.
export function mapStopNumber(stops,index){
  return stops.slice(0,index).filter(stop=>!stop.isBucket).length;
}
export function stopDetails(stop){
  return stop.items.map(item=>{
    const when=[item.date&&fmt(item.date),item.time].filter(Boolean).join(' · ');
    return (when?when+' · ':'')+(item.title||'Untitled stop');
  }).join(' / ');
}

function highlightCategory(tags){
  const kind=tags.tourism||tags.historic||tags.place||'place of interest';
  return kind.replace(/_/g,' ').replace(/\b\w/g,letter=>letter.toUpperCase());
}
function highlightAddress(tags){
  return [tags['addr:place'],tags['addr:city'],tags['addr:town'],tags['addr:village'],tags['addr:state'],tags['addr:country']]
    .filter(Boolean).join(', ');
}
// Overpass elements → named, de-duplicated places with coordinates.
export function overpassPlaces(elements,fallbackAddress=''){
  const seen=new Set();
  return (elements||[]).map(element=>{
    const tags=element.tags||{},lat=element.lat??element.center?.lat,lon=element.lon??element.center?.lon;
    if(!tags.name||!Number.isFinite(lat)||!Number.isFinite(lon))return null;
    const id=`${element.type}/${element.id}`;
    if(seen.has(id))return null;
    seen.add(id);
    return {id,name:tags['name:en']||tags.name,category:highlightCategory(tags),address:highlightAddress(tags)||fallbackAddress,lat,lon,isSettlement:Boolean(tags.place)};
  }).filter(Boolean);
}
