// Getting between the places of a trip: the legs of the plan, rough options for each leg
// (car, train, bus, flight, ferry) with time and price, booking links, and the plan item a
// chosen option becomes. Pure. Driving distance and time come from a router when available;
// everything else is a rough estimate from the distance, so the UI must say so and link to real prices.
import {countryOf,countryOverride} from './model.js';
import {placeQuery} from './itinerary.js';
import {baseStays,planNights} from './nights.js';
import {normalizedPlace} from './util.js';

const placeKey=(where,country)=>normalizedPlace(where)+'|'+normalizedPlace(country);

export const samePlace=(a,b)=>placeKey(a.where,a.country)===placeKey(b.where,b.country);
// Journeys, from where you sleep each night (planNights): one wherever the base changes, on the day you
// leave (an overnight flight in between is part of it), one to a last-day place elsewhere, and a return
// trip for every day trip. → [{from:{where, country, coords}, to:{…}, date, roundTrip?}]
export function routeLegs(t){
  const place=({where,country,coords})=>({where,country,coords:coords||null});
  const segments=baseStays(t),{days,dayTripBase}=planNights(t),legs=[];
  segments.slice(1).forEach((segment,i)=>{if(!samePlace(segments[i],segment))legs.push({from:place(segments[i]),to:place(segment),date:segments[i].checkOut})});
  const lastDay=days.at(-1),lastStay=segments.at(-1),lastPlace=lastDay?.places.find(item=>!lastDay.dayTrips.includes(item));
  if(lastStay&&lastPlace&&lastDay.date>=lastStay.checkOut){
    const final={where:lastPlace.where.trim(),country:countryOf(lastPlace,t),coords:lastPlace.coords||null};
    if(!samePlace(lastStay,final))legs.push({from:place(lastStay),to:final,date:lastDay.date});
  }
  days.forEach(day=>day.dayTrips.forEach(item=>{
    const base=dayTripBase.get(item.id),to={where:item.where.trim(),country:countryOf(item,t),coords:item.coords||null};
    if(base&&!samePlace(base,to)&&!legs.some(leg=>leg.roundTrip&&leg.date===day.date&&samePlace(leg.to,to)))legs.push({from:place(base),to,date:day.date,roundTrip:true});
  }));
  return legs.sort((a,b)=>a.date.localeCompare(b.date)||Boolean(a.roundTrip)-Boolean(b.roundTrip));
}
// Return trips are kept apart by day, so two day trips to the same place each get their own choice.
export const legKey=(from,to,leg={})=>placeKey(from.where,from.country)+'>'+placeKey(to.where,to.country)+(leg.roundTrip?'@'+leg.date:'');
// The plan item already chosen for a leg, if any.
export const chosenFor=(t,leg)=>t.items.find(item=>item.leg&&legKey(item.leg.from,item.leg.to,item.leg)===legKey(leg.from,leg.to,leg));

// The router moves an end it can't reach to the nearest road it can. Moved more than 10 km, or more
// than a quarter of the trip (at least 1.5 km), means that end has no road connection: an island.
// Rangitoto Island from Auckland: moved 6 km on a 12 km trip. → true when there is no road.
export const snappedOff=(waypoints,straight)=>waypoints.some(point=>point.distance>Math.min(10000,Math.max(1500,straight*250)));
export function straightKm(a,b){
  const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLng=(b.lng-a.lng)*rad;
  const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
  return Math.round(12742*Math.asin(Math.sqrt(h)));
}

// Whole euros under €20, steps of €5 above; the high end always stays above the low end.
const roundPrice=n=>n<20?Math.max(2,Math.round(n)):Math.round(n/5)*5;
const range=(km,low,high,min)=>{const from=roundPrice(Math.max(min,km*low));return [from,Math.max(roundPrice(km*high),from+(from<20?2:5))]};
// Options for a leg, only where they make sense. straight: km as the crow flies. road: {km, hours}
// from the router, null when there is no road (islands), undefined when unknown (router offline).
// - Taxi: short trips (up to 80 km by road).
// - Ferry: no road, or a road that goes more than twice the straight distance (water in between).
// - Flight: over 300 km with more than 4 hours of driving, or over 100 km with no road.
// → [{mode, label, hours, price:[low, high], note}] in euros; only car and taxi times (and car distance) can be real.
export const TAXI_MAX_KM=80;
export function transportOptions(straight,road){
  const roadKm=road?.km??Math.round(straight*1.25),driveHours=road?.hours??roadKm/75,options=[];
  if(road!==null){
    if(roadKm>=5)options.push({mode:'car',label:'Car',hours:driveHours,price:range(roadKm,.1,.15,5),
      note:`${roadKm} km by road${road?'':' (estimated)'}. Fuel only: add tolls, parking and car rental.`});
    if(roadKm>=2&&roadKm<=TAXI_MAX_KM)options.push({mode:'taxi',label:'Taxi',hours:driveHours,price:[roundPrice(4+roadKm*.9),roundPrice(6+roadKm*1.5)],
      note:'Door to door. Fares vary by country and time of day; ride apps show the price before you book.'});
    if(roadKm>=25&&roadKm<=1500)options.push({mode:'train',label:'Train',hours:roadKm/110+.3,price:range(roadKm,.08,.2,3),note:'Where there is a rail line. Faster and cheaper when booked early.'});
    if(roadKm>=15&&roadKm<=1200)options.push({mode:'bus',label:'Bus',hours:roadKm/85+.3,price:range(roadKm,.05,.1,3),note:'Usually the cheapest option.'});
  }
  const detour=road&&straight>=5&&road.km>straight*2;
  if((road===null&&straight<=600)||detour)options.push({mode:'ferry',label:'Ferry',hours:straight/30+.3,price:range(straight,.1,.3,detour?5:15),
    note:road===null?'No road connection: check ferry routes and timetables.':'The road goes a long way round, so there may be a ferry or boat across: check before you go.'});
  if((straight>=300&&(road===null||driveHours>=4))||(road===null&&straight>=100))options.push({mode:'flight',label:'Flight',hours:straight/700+3,
    price:[roundPrice(30+straight*.04),roundPrice(90+straight*.15)],note:'Includes about 3 hours for getting to the airport, security and boarding.'});
  return options;
}
export const formatHours=hours=>{const minutes=Math.max(5,Math.round(hours*60/5)*5),h=Math.floor(minutes/60),m=minutes%60;return h?`${h} h${m?` ${m} min`:''}`:`${m} min`};
export const formatPrice=([low,high])=>`€${low}–${high}`;

const enc=encodeURIComponent;
// Uber opens with pickup and drop-off filled in (coordinates when known, else the place names).
function uberLink(leg,from,to){
  const point=(role,place,query)=>[place.coords&&`${role}[latitude]=${place.coords.lat}&${role}[longitude]=${place.coords.lng}`,`${role}[nickname]=${enc(place.where)}&${role}[formatted_address]=${enc(query)}`].filter(Boolean).join('&');
  return `https://m.uber.com/ul/?action=setPickup&${point('pickup',leg.from,from)}&${point('dropoff',leg.to,to)}`;
}
// Where to compare and book a leg. The first link is the one saved on the plan item.
export function transportLinks(mode,leg){
  const from=placeQuery(leg.from.where,leg.from.country),to=placeQuery(leg.to.where,leg.to.country);
  const compare={label:'Compare on Rome2rio',url:`https://www.rome2rio.com/map/${enc(leg.from.where)}/${enc(leg.to.where)}`};
  const maps=travelmode=>({label:'Google Maps',url:`https://www.google.com/maps/dir/?api=1&origin=${enc(from)}&destination=${enc(to)}&travelmode=${travelmode}`});
  return {
    car:[{label:'Rent a car (DiscoverCars)',url:'https://www.discovercars.com/'},{label:'Rentalcars.com',url:'https://www.rentalcars.com/'},maps('driving')],
    taxi:[{label:'Uber',url:uberLink(leg,from,to)},{label:'Bolt',url:'https://bolt.eu/'},maps('driving')],
    train:[compare,{label:'Trainline',url:'https://www.thetrainline.com/'},{label:'Omio',url:'https://www.omio.com/'},maps('transit')],
    bus:[compare,{label:'FlixBus',url:'https://global.flixbus.com/'},{label:'Omio',url:'https://www.omio.com/'},maps('transit')],
    flight:[{label:'Google Flights',url:`https://www.google.com/travel/flights?q=${enc(`Flights from ${from} to ${to}`)}`},{label:'Skyscanner',url:'https://www.skyscanner.net/'},compare],
    ferry:[{label:'Direct Ferries',url:'https://www.directferries.com/'},compare],
  }[mode]||[compare];
}

// The plan item for a chosen option: on the travel day, at the place you leave from, not booked yet.
export function legItem(leg,option,t){
  const links=transportLinks(option.mode,leg);
  return {type:['car','taxi'].includes(option.mode)?'other':'ticket',title:`${option.label} ${leg.from.where} ${leg.roundTrip?'⇄':'→'} ${leg.to.where}`,date:leg.date,where:leg.from.where,
    ...(countryOverride(leg.from.country,t)?{country:leg.from.country}:{}),url:links[0].url,booked:'no',confirmed:'no',
    note:`${leg.roundTrip?'Day trip there and back. Each way: a':'A'}bout ${formatHours(option.hours)} · roughly ${formatPrice(option.price)} (estimate). ${option.note}`,
    leg:{from:{where:leg.from.where,country:leg.from.country},to:{where:leg.to.where,country:leg.to.country},mode:option.mode,...(leg.roundTrip?{roundTrip:true,date:leg.date}:{})}};
}
