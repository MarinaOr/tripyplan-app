// Small HTML fragments. Every interpolated user value goes through esc().
import {attachmentsOf,bookedOf,confirmedOf,countryOf} from '../model.js';
import {itemType,trip} from '../store.js';
import {placeQuery} from '../itinerary.js';
import {D,esc,fmt,host,mapsSearch,normalizedPlace,url} from '../util.js';
import {untilOf} from '../nights.js';
import {guideChip,photoFor} from './guide.js';
import {openInMenu} from './stays.js';

// Only the statuses worth noticing: not confirmed is the default and N/A means no booking.
function statusChips(it){
  const chips=[];
  if(confirmedOf(it)==='yes')chips.push('<span class="status ok">✓ Confirmed</span>');
  if(bookedOf(it)==='yes')chips.push('<span class="status ok">✓ Booked</span>');
  if(bookedOf(it)==='no')chips.push('<span class="status warn">Not booked</span>');
  return chips.join('');
}
// The location as shown on a card: its country is added when it differs from the trip's.
const locationLabel=it=>it.country?.trim()?`${it.where}, ${it.country.trim()}`:it.where;

// pin: {number} of the item's map stop beside the plan (0 for a bucket list stop); omitted elsewhere.
// base: for a day trip, the place you sleep at ({where, reason, suggested, km}); omitted otherwise.
// A worked-out day trip is a suggestion: the card says why, with buttons to keep it or sleep there.
const dayTripWhy=({where,reason,km})=>({nearby:`${km} km from ${where}: usually visited as a day trip`,return:`You’re back in ${where} the next day`,
  within:`During your days in ${where}`,stay:`During your stay in ${where}`})[reason]||'';
function dayTripChips(it,base){
  if(!base)return '';
  const why=dayTripWhy(base);
  if(!base.suggested)return `<span class="status day-trip">Day trip from ${esc(base.where)}</span>`;
  return `<span class="status day-trip suggested" title="${esc(why)}">Day trip from ${esc(base.where)}?</span><button type="button" class="chip-btn" data-act="setDayTrip" data-id="${esc(it.id)}" data-v="yes">Keep</button><button type="button" class="chip-btn" data-act="setDayTrip" data-id="${esc(it.id)}" data-v="no">I’ll sleep there</button>${why?`<span class="suggestion-why">${esc(why)}</span>`:''}`;
}
export function card(it,pin,base){
  const {label,color}=itemType(it);
  const nights=it.type==='stay'&&untilOf(it)?Math.round((D(untilOf(it))-D(it.date))/86400000):0;
  const when=[it.date&&(untilOf(it)?`${fmt(it.date)} → ${fmt(untilOf(it))}`:fmt(it.date)),nights&&`${nights} ${nights===1?'night':'nights'}`,it.time].filter(Boolean).join(' · ');
  return `<article class="card" draggable="true" data-act="edit" data-id="${esc(it.id)}" aria-label="Drag ${esc(it.title)} to another date, or open to edit"><div class="stub" style="background:${esc(color)}"></div><div class="body"><span class="cat" style="--cat:${esc(color)}">${esc(label)}</span><h3>${esc(it.title)}</h3>
  ${when?`<p class="mut">${esc(when)}</p>`:''}${it.note?`<p>${esc(it.note)}</p>`:''}
  <div class="chips">${dayTripChips(it,base)}${pin?.number?`<button type="button" class="pin-chip" data-act="showOnMap" title="Show on the map"><span class="tripyplan-marker">${pin.number}</span>Map</button>`:''}${statusChips(it)}${it.where?`<a target="_blank" rel="noopener" href="${mapsSearch(placeQuery(it.where,countryOf(it,trip())))}">${esc(locationLabel(it))}</a>`:''}${it.url?`<a target="_blank" rel="noopener" href="${esc(url(it.url))}">${esc(host(it.url))}</a>`:''}${it.ref?`<span class="ref">${esc(it.ref)}</span>`:''}${attachmentsOf(it).map(file=>`<button type="button" class="file-chip" data-act="downloadAttachment" data-attachment-id="${esc(file.id)}" title="Download ${esc(file.name)}">${esc(file.name)}</button>`).join('')}${guideChip(it,trip())}${it.type==='place'&&it.where?.trim()?openInMenu(it.where,countryOf(it,trip())):''}</div></div>${photoFor(it)}</article>`;
}
export function bucketItemCard(item){
  return `<article class="bucket-item" draggable="true" data-act="edit" data-id="${esc(item.id)}" aria-label="Drag ${esc(item.title)} to a trip day, or open to edit">${photoFor(item)}<span class="bucket-location-dot" aria-hidden="true">●</span><div class="body"><h3>${esc(item.title)}</h3>${item.where&&normalizedPlace(item.where)!==normalizedPlace(item.title)?`<p class="mut">${esc(item.where)}</p>`:''}${item.note?`<p class="mut">${esc(item.note)}</p>`:''}<div class="chips">${guideChip(item,trip())}${item.where?.trim()?openInMenu(item.where,countryOf(item,trip())):''}</div></div></article>`;
}
export function mapStopMarker(stop,index){
  if(stop.isBucket)return '<span class="bucket-marker" aria-label="Bucket list location"></span>';
  return `<span class="tripyplan-marker">${index+1}</span>`;
}
// Marker for a discovered (not yet saved) place: ● for cities/towns, ★ for attractions.
export const discoveryMarker=place=>place.isSettlement
  ?'<span class="settlement-marker" aria-hidden="true">●</span>'
  :'<span class="highlight-marker" aria-hidden="true">★</span>';
export const placePopup=(title,detail,actions)=>`<div class="highlight-popup"><h3>${esc(title)}</h3><p>${esc(detail)}</p><div class="popup-actions">${actions}</div></div>`;
