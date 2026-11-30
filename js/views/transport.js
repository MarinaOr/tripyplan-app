// Comparing ways to get between two places of the plan, and adding the chosen one to the plan.
// Opened from the travel rows the timeline shows wherever the plan moves to a new place.
import {placeQuery} from '../itinerary.js';
import {cachedGeocode,geocode,roadRoute} from '../services.js';
import {commit,findItem,trip} from '../store.js';
import {chosenFor,formatHours,formatPrice,legItem,legKey,routeLegs,straightKm,transportLinks,transportOptions} from '../transport.js';
import {$,D,esc,fmt,host,plural,uid,url} from '../util.js';
import {render} from './app.js';
import {dialog,sheet} from './forms.js';

const ICONS={car:'🚗',taxi:'🚕',train:'🚆',bus:'🚌',flight:'✈️',ferry:'⛴️'};
let run=0,shown=null;
// "Lisbon → Porto", or "Lisbon ⇄ Sintra · day trip" for a return trip on the same day.
const legTitle=leg=>`${esc(leg.from.where)} ${leg.roundTrip?'⇄':'→'} ${esc(leg.to.where)}${leg.roundTrip?' <span class="day-trip-tag">day trip</span>':''}`;

// The timeline row for a leg: what was chosen, or an invitation to compare.
export function legRow(leg,index,t){
  const chosen=chosenFor(t,leg);
  return `<div class="leg-row"><span class="leg-icon" aria-hidden="true">${chosen?ICONS[chosen.leg.mode]||'🧭':'🧭'}</span><span class="leg-text"><strong>${legTitle(leg)}</strong>
  <span class="mut">${chosen?`${esc(chosen.title.split(' ')[0])} chosen${chosen.booked==='yes'?' · ✓ Booked':' · Not booked'}`:'How will you get there?'}</span></span>
  <button type="button" class="ghost btn small" data-act="transport" data-index="${index}">${chosen?'Change':'Compare transport'}</button></div>`;
}

// The Transport tab: every journey of the trip in date order, with what was chosen and its booking.
export function transportTab(t){
  const legs=routeLegs(t);
  if(!legs.length)return `<div class="empty">No journeys yet. Give your places dates on the Calendar: wherever the plan moves to a new place, a journey appears here to compare transport for.</div>`;
  const chosen=legs.map(leg=>chosenFor(t,leg)),picked=chosen.filter(Boolean),booked=picked.filter(item=>item.booked==='yes');
  const summary=`${legs.length} ${plural(legs.length,'journey')} · ${picked.length} chosen · ${booked.length} booked${picked.length>booked.length?` · <span class="warn-text">${picked.length-booked.length} still to book</span>`:''}`;
  return `<p class="mut transport-summary">${summary}</p><ol class="journeys">${legs.map((leg,index)=>{
    const item=chosen[index];
    const details=item?[item.time&&`Departs ${esc(item.time)}`,item.ref&&`Ref ${esc(item.ref)}`].filter(Boolean).join(' · '):'';
    return `<li class="journey${item?'':' open'}"><div class="journey-date"><span>${esc(fmt(leg.date,{month:'short'}))}</span><span class="n">${D(leg.date).getDate()}</span><span>${esc(fmt(leg.date,{weekday:'short'}))}</span></div>
      <div class="journey-body"><div class="journey-route"><span class="leg-icon" aria-hidden="true">${item?ICONS[item.leg.mode]||'🧭':'🧭'}</span><strong>${legTitle(leg)}</strong></div>
      ${item?`<p><button type="button" class="link-btn journey-item" data-act="edit" data-id="${esc(item.id)}">${esc(item.title)}</button> <span class="status ${item.booked==='yes'?'ok':'warn'}">${item.booked==='yes'?'✓ Booked':'Not booked'}</span></p>${details?`<p class="mut">${details}</p>`:''}`:'<p class="mut">Not chosen yet</p>'}
      <div class="guide-card-actions">${item?.url?`<a class="ghost btn small" target="_blank" rel="noopener" href="${esc(url(item.url))}">${item.booked==='yes'?'Booking page':'Book'} · ${esc(host(item.url))}</a>`:''}<button type="button" class="${item?'ghost ':''}btn small" data-act="transport" data-index="${index}">${item?'Change':'Compare transport'}</button></div></div></li>`;
  }).join('')}</ol><p class="mut transport-note">Only driving distances and times are real; other times and prices are estimates. Open a journey’s booking to set its time, booking reference and status.</p>`;
}

const locate=async place=>place.coords||cachedGeocode(placeQuery(place.where,place.country))||await geocode(placeQuery(place.where,place.country));

export async function transportDialog(index){
  const t=trip(),leg=routeLegs(t)[index];
  if(!leg)return;
  const mine=++run,current=()=>mine===run&&$('#transport')&&$('#dlg').open;
  shown=null;
  dialog(sheet({tag:'div',id:'transport',title:legTitle(leg),
    body:`<p class="mut">Travel day: ${esc(fmt(leg.date,{weekday:'long',day:'numeric',month:'long'}))}</p><p id="transport-status" class="mut" role="status">Working out the distance…</p><div id="transport-options" class="transport-options"></div>`,
    actions:`<span class="mut guide-credit">Driving times from OSRM · map data © OpenStreetMap contributors</span><button type="button" class="ghost btn push" data-act="close">Close</button>`}));
  const status=$('#transport-status');
  try{
    const [a,b]=await Promise.all([locate(leg.from),locate(leg.to)]);
    if(!current())return;
    if(!a||!b){status.textContent=`Could not find ${!a?leg.from.where:leg.to.where} on the map. Check its location, then try again.`;return}
    let road;
    try{road=await roadRoute(a,b)}catch(error){road=undefined;console.error(error)}
    if(!current())return;
    const straight=straightKm(a,b),options=transportOptions(straight,road),chosen=chosenFor(trip(),leg);
    shown={leg:{...leg,from:{...leg.from,coords:a},to:{...leg.to,coords:b}},options};
    status.innerHTML=`${road?`${road.km} km by road (about ${esc(formatHours(road.hours))} driving)`:road===null?`No road connection · ${straight} km as the crow flies`:`About ${straight} km as the crow flies`}.
      Times and prices${road?' other than driving':''} are rough estimates from the distance: <strong>check the links for real ones</strong>.`;
    $('#transport-options').innerHTML=options.map((option,i)=>{
      const picked=chosen?.leg.mode===option.mode;
      return `<article class="transport-option${picked?' picked':''}"><div class="transport-head"><span class="transport-icon" aria-hidden="true">${ICONS[option.mode]}</span><h3>${esc(option.label)}${option.mode==='ferry'&&road===null?' <span class="usual">Usual way</span>':''}</h3>
        <span class="transport-figures"><strong>≈ ${esc(formatHours(option.hours))}</strong><span>${esc(formatPrice(option.price))}</span></span></div>
        <p class="mut">${esc(option.note)}</p>
        <div class="guide-card-actions">${transportLinks(option.mode,shown.leg).map(link=>`<a class="ghost btn small" target="_blank" rel="noopener" href="${esc(link.url)}">${esc(link.label)}</a>`).join('')}
        ${picked?'<span class="status-ok">✓ In your plan</span>':`<button type="button" class="btn small push" data-act="chooseTransport" data-index="${i}">${chosen?'Switch to this':'Add to plan'}</button>`}</div></article>`;
    }).join('')||'<div class="empty">No transport options for this distance.</div>';
  }catch(error){
    if(!current())return;
    console.error(error);
    status.textContent='Could not work out the distance. Check your connection and try again.';
  }
}

// Adds the option as a plan item on the travel day, or switches the item already chosen for this leg
// (keeping its time, booking ref and files, but not its booked status, which belonged to the old option).
export function chooseTransport(el){
  if(!shown)return;
  const option=shown.options[Number(el.dataset.index)],t=trip(),leg=shown.leg,existing=chosenFor(t,leg);
  if(!option)return;
  if(existing?.booked==='yes'&&!confirm(`You marked “${existing.title}” as booked. Switch to ${option.label} anyway?`))return;
  const fields=legItem(leg,option,t);
  const saved=commit(()=>{
    const item=existing&&findItem(existing.id);
    if(item)Object.assign(item,fields);
    else trip().items.push({id:uid(),time:'',ref:'',...fields});
  });
  if(!saved){alert('Could not add this to your plan. Browser storage may be full.');return}
  render();
  transportDialog(routeLegs(trip()).findIndex(other=>legKey(other.from,other.to,other)===legKey(leg.from,leg.to,leg)));
}
