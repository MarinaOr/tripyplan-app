// The Stays tab: one card per stay of the plan, with searches on accommodation sites filled in with
// the place, dates and guests, a tip on what kind of stay suits the trip, and "Save my stay".
// Also the timeline's "where will you sleep?" rows and the "Open in…" menu for places.
import {placeLinks,savedStays,stayAdvice,stayItem,staySearchLinks,staySegments,guestsLabel,guestsOf} from '../stays.js';
import {countryOf,profileOf} from '../model.js';
import {planNights} from '../nights.js';
import {commit,S,trip} from '../store.js';
import {$,D,esc,fmt,iso,normalizedPlace,plural} from '../util.js';
import {render} from './app.js';
import {closeDialog,dialog,itemForm,sheet} from './forms.js';

// Guests can be changed for this session without editing the trip's details (S.guests, by trip id).
const guestsFor=t=>S.guests?.tripId===t.id?S.guests:guestsOf(t);
const range=s=>`${fmt(s.checkIn,{weekday:'short',day:'numeric',month:'short'})} → ${fmt(s.checkOut,{weekday:'short',day:'numeric',month:'short'})}`;

// "Open in…": a small menu of third-party pages for a place. data-act="menu" has no handler, so a
// click on it doesn't reach the card underneath (which would open the edit form).
export const openInMenu=(where,country)=>`<details class="open-in" data-act="menu"><summary>Open in…</summary><div class="open-in-list">${placeLinks(where,country).map(link=>`<a target="_blank" rel="noopener" href="${esc(link.url)}">${esc(link.label)}</a>`).join('')}</div></details>`;

// The timeline row on check-in day, while nothing is saved for that stay.
export function stayRow(segment,index,t){
  if(savedStays(t,segment).length||segment.nights<1)return '';
  return `<div class="leg-row stay-row"><span class="leg-icon" aria-hidden="true">🛏️</span><span class="leg-text"><strong>Where will you sleep in ${esc(segment.where)}?</strong>
  <span class="mut">${segment.nights} ${plural(segment.nights,'night')}</span></span><button type="button" class="ghost btn small" data-act="findStay" data-index="${index}">Find a stay</button></div>`;
}

export function staysTab(t){
  const segments=staySegments(t);
  if(!segments.length)return `<div class="empty">No stays yet. Give your places dates on the Calendar: each place you stay at gets a card here with searches for hotels, apartments and hostels.</div>`;
  const guests=guestsFor(t),advice=stayAdvice(t),p=profileOf(t),saved=segments.filter(s=>savedStays(t,s).length).length;
  const noProfile=!p.travelers&&!p.people&&!p.ages;
  return `<section class="plan-card stays-intro"><div class="plan-head"><h3>Searching for ${esc(guestsLabel(guests))}</h3>
    <details class="guests-edit"><summary>Change</summary><div class="row"><div class="narrow"><label for="g-adults">Adults</label><input id="g-adults" type="number" min="1" max="30" value="${guests.adults}"></div>
    <div><label for="g-children">Children’s ages</label><input id="g-children" value="${esc(guests.children.join(', '))}" placeholder="e.g. 7, 10"></div><div class="narrow"><label for="g-rooms">Rooms</label><input id="g-rooms" type="number" min="1" max="30" value="${guests.rooms}"></div></div>
    <div class="plan-actions"><button type="button" class="btn small" data-act="setGuests">Update searches</button>${S.guests?.tripId===t.id?'<button type="button" class="ghost btn small" data-act="resetGuests">Use trip details</button>':''}</div></details></div>
    <p>${esc(advice.text)}</p>${noProfile?'<p class="mut">Tell us who is travelling for better suggestions. <button type="button" class="link-btn" data-act="editTrip">Add trip details</button></p>':''}
    <p class="mut">${segments.length} ${plural(segments.length,'stay')} · ${saved} saved. Prices and availability are on each site; TripyPlan only fills in the search.</p></section>
  <ol class="journeys">${segments.map((planned,index)=>{
    const segment=searchFor(t,planned),changed=segment!==planned,stays=savedStays(t,planned),links=staySearchLinks(segment,guests,t);
    // Done only once every saved stay for it is booked; until then it stays open to search and edit.
    const done=stays.length&&stays.every(item=>item.booked==='yes');
    return `<li class="journey${done?'':' open'}" id="stay-${index}"><div class="journey-date"><span>${esc(fmt(segment.checkIn,{month:'short'}))}</span><span class="n">${esc(fmt(segment.checkIn,{day:'numeric'}))}</span><span>${segment.nights} ${plural(segment.nights,'night')}</span></div>
    <div class="journey-body"><div class="journey-route"><span class="leg-icon" aria-hidden="true">🛏️</span><strong>${esc(segment.where)}</strong>${changed?'<span class="mut">· your search</span>':''}</div><p class="mut">${esc(range(segment))}</p>
    ${stays.map(item=>`<p><button type="button" class="link-btn journey-item" data-act="edit" data-id="${esc(item.id)}">${esc(item.title)}</button> <span class="status ${item.booked==='yes'?'ok':'warn'}">${item.booked==='yes'?'✓ Booked':'Not booked'}</span></p>`).join('')}
    <div class="guide-card-actions">${links.map(link=>`<a class="ghost btn small" target="_blank" rel="noopener" href="${esc(link.url)}">${esc(link.label)}</a>`).join('')}</div>
    <details class="search-edit"${changed?' open':''}><summary>Change search</summary><div class="row"><div><label for="ss-where-${index}">Place to stay</label><input id="ss-where-${index}" value="${esc(segment.where)}"></div>
    <div class="narrow"><label for="ss-in-${index}">Check-in</label><input id="ss-in-${index}" type="date" value="${segment.checkIn}"></div><div class="narrow"><label for="ss-out-${index}">Check-out</label><input id="ss-out-${index}" type="date" value="${segment.checkOut}"></div></div>
    <div class="plan-actions"><button type="button" class="btn small" data-act="setStaySearch" data-index="${index}">Update searches</button>${changed?`<button type="button" class="ghost btn small" data-act="resetStaySearch" data-index="${index}">Back to the plan’s dates</button>`:''}</div></details>
    <div class="guide-card-actions">${stays.length?`<button type="button" class="${done?'ghost ':''}btn small" data-act="edit" data-id="${esc(stays[0].id)}">Edit stay</button>`:''}<button type="button" class="${stays.length?'ghost ':''}btn small" data-act="saveStay" data-index="${index}">${stays.length?'Add another stay':'Save my stay'}</button><button type="button" class="guide-chip" data-act="guide" data-name="${esc(segment.where)}" data-country="${esc(segment.country)}">Guide</button>${openInMenu(segment.where,segment.country)}</div></div></li>`;
  }).join('')}</ol>`;
}

export function findStay(index){
  S.tab='stays';render();
  const card=$(`#stay-${index}`);
  if(!card)return;
  card.scrollIntoView({behavior:'smooth',block:'center'});
  card.classList.add('flash');
}
// Opens the item form with a Stay filled in for the segment; the user adds the name, booking ref and files.
export function saveStay(index){
  const t=trip(),planned=staySegments(t)[index];
  if(!planned)return;
  const segment=searchFor(t,planned);
  itemForm({...stayItem(segment,t,staySearchLinks(segment,guestsFor(t),t)[0]?.url),id:''});
}
export function setGuests(){
  const n=(id,min)=>Math.max(min,Math.min(30,Number.parseInt($(id).value,10)||min));
  const children=$('#g-children').value.split(/[^\d]+/).filter(Boolean).map(Number).filter(age=>age<18);
  S.guests={tripId:trip().id,adults:n('#g-adults',1),children,rooms:n('#g-rooms',1)};
  render();
}
export const resetGuests=()=>{S.guests=null;render()};

// "Change search": a different place or dates for one stay's searches, for this session (S.staySearch,
// by trip and by the stay's planned place and check-in). → the segment to search for.
const searchKey=(t,segment)=>`${t.id}|${segment.where}|${segment.checkIn}`;
function searchFor(t,segment){
  const own=S.staySearch?.[searchKey(t,segment)];
  if(!own)return segment;
  return {...segment,...own,nights:Math.max(1,Math.round((D(own.checkOut)-D(own.checkIn))/86400000))};
}
export function setStaySearch(index){
  const t=trip(),segment=staySegments(t)[index];
  if(!segment)return;
  const where=$(`#ss-where-${index}`).value.trim()||segment.where,checkIn=$(`#ss-in-${index}`).value||segment.checkIn;
  let checkOut=$(`#ss-out-${index}`).value||segment.checkOut;
  if(checkOut<=checkIn){const next=D(checkIn);next.setDate(next.getDate()+1);checkOut=iso(next)}
  S.staySearch={...S.staySearch,[searchKey(t,segment)]:{where,checkIn,checkOut}};
  render();
}
export function resetStaySearch(index){
  const t=trip(),segment=staySegments(t)[index];
  if(segment&&S.staySearch){delete S.staySearch[searchKey(t,segment)];render()}
}

// "Where do you sleep?" from a night label on the Calendar: the night's base, the previous night's,
// and each place that day. A choice sets that day's Places' overnight flags (dayTrip): the chosen
// place "I sleep here", the others day trips; "Automatic" clears them. A saved stay still wins.
let nightChoices=[];
const placeKey=(where,country)=>normalizedPlace(where)+'|'+normalizedPlace(country);
export function nightDialog(date){
  const t=trip(),{days}=planNights(t),i=days.findIndex(day=>day.date===date),day=days[i];
  if(!day)return;
  const night=day.night,prev=days[i-1]?.night;
  nightChoices=[];
  const add=(where,country)=>{if(where&&!nightChoices.some(c=>placeKey(c.where,c.country)===placeKey(where,country)))nightChoices.push({where,country})};
  if(night.kind==='base')add(night.where,night.country);
  if(prev?.kind==='base')add(prev.where,prev.country);
  day.places.forEach(place=>add(place.where.trim(),countryOf(place,t)));
  const now=night.kind==='base'?placeKey(night.where,night.country):'';
  dialog(sheet({tag:'div',id:'night',title:`Where do you sleep on ${esc(fmt(date,{weekday:'long',day:'numeric',month:'long'}))}?`,
    body:`${nightChoices.length?`<div class="night-choices">${nightChoices.map((choice,index)=>`<button type="button" class="night-choice${placeKey(choice.where,choice.country)===now?' on':''}" data-act="setNight" data-date="${date}" data-index="${index}">🛏️ ${esc(choice.where)}${placeKey(choice.where,choice.country)===now?' <span class="mut">· now</span>':''}</button>`).join('')}</div>`:'<p class="mut">Add a place on this day first.</p>'}
    <p class="field-note">The others that day become day trips from where you sleep. “Automatic” lets TripyPlan work it out again.</p>
    ${night.stay?`<p class="plan-hint">Your saved stay “${esc(night.stay.title)}” covers this night, so it decides where you sleep. <button type="button" class="link-btn" data-act="edit" data-id="${esc(night.stay.id)}">Edit the stay</button></p>`:''}`,
    actions:`<button type="button" class="ghost btn" data-act="setNight" data-date="${date}" data-index="auto">Automatic</button><button type="button" class="ghost btn push" data-act="close">Close</button>`}));
}
export function setNight(el){
  const date=el.dataset.date,auto=el.dataset.index==='auto',choice=nightChoices[Number(el.dataset.index)];
  if(!auto&&!choice)return;
  const saved=commit(()=>trip().items.filter(item=>item.type==='place'&&item.date===date).forEach(place=>{
    if(auto){delete place.dayTrip;return}
    place.dayTrip=placeKey(place.where,countryOf(place,trip()))!==placeKey(choice.where,choice.country);
  }));
  if(!saved){alert('Could not save this. Browser storage may be full.');return}
  closeDialog();render();
}
