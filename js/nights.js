// Where you are each day and where you sleep each night, read from the whole plan. Pure.
// Stays, journeys, the Calendar's night labels and the chatbot plan all use this, so they agree.
//
// A night is, in order of precedence:
// - transit: a ticket (or chosen transport) that arrives on a later day covers it (overnight flight, night train);
// - base, from a saved Stay that covers it (check-in date ≤ night < check-out);
// - base, at the last place you arrived at that isn't a day trip (through its "last day", if it has one;
//   a stay's check-out day, by contrast, has no night: you leave that morning);
// - travel: before the first place, when tickets are already under way (flights with no arrival date);
// - open: nothing planned.
// A Place is a day trip (you sleep at your base) when it says so (dayTrip: true), unless it says it isn't
// (dayTrip: false); otherwise when it falls inside another place's stay (between its date and last day),
// on a night a saved Stay elsewhere covers (you sleep at the stay), or when the plan goes out and comes back to the same base: back the next
// day (unless it's farther than DAY_TRIP_KM), or after several days of single places that are all within
// DAY_TRIP_KM of the base (without coordinates, only next-day returns count); or, even when the plan moves
// on afterwards, a one-day visit within NEARBY_KM of where you were staying (Rangitoto Island from
// Auckland): nobody changes hotel for one night 12 km away. Worked-out day trips are suggestions the
// card shows with their reason, for the user to keep (dayTrip: true) or turn down (dayTrip: false).
import {countryOf} from './model.js';
import {D,iso,normalizedPlace} from './util.js';

const addDays=(date,n)=>{const d=D(date);d.setDate(d.getDate()+n);return iso(d)};
export const nextDay=date=>addDays(date,1);
const key=(where,country)=>normalizedPlace(where)+'|'+normalizedPlace(country);
// An item's "until" date (arrival, check-out, last day), only when it is after the item's date.
export const untilOf=item=>item.endDate&&item.date&&item.endDate>item.date?item.endDate:'';
const isTravel=item=>item.type==='ticket'||Boolean(item.leg);
// How far a day trip can reach from the base, as the crow flies. Farther and you probably sleep there.
export const DAY_TRIP_KM=120;
const km=(a,b)=>{const rad=Math.PI/180,h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2;return 12742*Math.asin(Math.sqrt(h))};
// One-day visits this close to where you are staying are day trips even when you move on next day.
export const NEARBY_KM=50;
// A place this close to a saved stay's location is the same place (the hotel is in that town).
const SAME_PLACE_KM=5;
// " hotel avenida lisbon " for whole-word matching.
const words=text=>` ${normalizedPlace(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim()} `;
const distance=(place,base)=>place.coords&&base.coords?km(place.coords,base.coords):null;
// Near enough for a day trip; unknown when either place has no coordinates.
const nearBase=(place,base,limit=DAY_TRIP_KM)=>{const d=distance(place,base);return d===null?null:d<=limit};
const byDay=(a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||'');

// The day you arrive: the trip start, moved past overnight transport and back-to-back travel days
// (a flight on the 1st and a connection on the 2nd: you arrive on the 2nd).
export function arrivalDay(t){
  const travel=t.items.filter(item=>item.date&&isTravel(item));
  let day=t.start||'';
  for(let guard=0;day&&guard<60;guard++){
    const overnight=travel.find(item=>item.date<=day&&untilOf(item)>day);
    if(overnight){day=untilOf(overnight);continue}
    if(travel.some(item=>item.date===day)&&travel.some(item=>item.date===nextDay(day))){day=nextDay(day);continue}
    break;
  }
  return day;
}

// → {days:[{date, places, dayTrips, night}], dayTripBase:Map(item id → {where, country, coords, reason, suggested, km})}
// reason: 'marked' (the user said so), 'within' (inside the base's dates), 'stay' (inside a saved stay),
// 'return' (out and back), 'nearby' (a one-day visit close to the base); suggested: worked out, not marked.
// night: {kind:'base'|'transit'|'travel'|'open', where?, country?, coords?, stay?, item?}
export function planNights(t){
  const places=t.items.filter(item=>item.type==='place'&&item.date&&item.where?.trim()).sort(byDay);
  const stays=t.items.filter(item=>item.type==='stay'&&item.date).sort(byDay);
  const travel=t.items.filter(item=>item.date&&isTravel(item));
  const dated=t.items.filter(item=>item.date);
  if(!dated.length&&!t.start)return {days:[],dayTripBase:new Map()};
  const first=t.start||dated.map(item=>item.date).sort()[0];
  // The trip's last day has no night (you leave). Without an end date, you sleep at the last place once more.
  const last=t.end&&t.end>=first?t.end:nextDay([first,...dated.flatMap(item=>[item.date,untilOf(item)])].filter(Boolean).sort().at(-1));
  const checkOut=stay=>untilOf(stay)||nextDay(stay.date);
  const here=place=>({where:place.where.trim(),country:countryOf(place,t),coords:place.coords||null});
  const placeKey=place=>key(place.where,countryOf(place,t));

  // Day trips. Explicit flags first; then places inside another place's date range or a saved stay
  // elsewhere; then out-and-back (the place before and the place the next day are the same).
  const dayTrip=new Set(places.filter(place=>place.dayTrip===true).map(place=>place.id));
  const reasons=new Map([...dayTrip].map(id=>[id,'marked']));
  const explicit=place=>place.dayTrip===true||place.dayTrip===false;
  // A day's place is its first Place that isn't a day trip (untimed before timed, as sorted), so a
  // timed visit later in the day (Belém at 15:00 on a Lisbon day) doesn't become where you sleep.
  const dayPlace=date=>places.find(place=>place.date===date&&!dayTrip.has(place.id));
  const placeOn=date=>[...places].reverse().map(place=>place.date).filter(day=>day<=date).map(dayPlace).find(Boolean);
  const placeBefore=date=>placeOn(addDays(date,-1));
  places.forEach(place=>{
    if(explicit(place))return;
    const k=placeKey(place);
    const insideRange=places.some(other=>other!==place&&!dayTrip.has(other.id)&&placeKey(other)!==k&&other.date<place.date&&untilOf(other)>place.date);
    // You sleep at your saved stay, so other places that day are day trips from it (check-in day included).
    const insideStay=stays.some(stay=>stay.date<=place.date&&checkOut(stay)>place.date&&stayBase(stay)&&stayBase(stay).key!==k&&!sameAsStay(place,stay));
    const reason=insideRange?'within':insideStay?'stay':outAndBack(place)?'return':nearbyVisit(place)?'nearby':'';
    if(reason){dayTrip.add(place.id);reasons.set(place.id,reason)}
  });
  // One day only (no last day, and somewhere else the next day), close to where you were staying.
  function nearbyVisit(place){
    const base=placeBefore(place.date),next=dayPlace(nextDay(place.date)),k=placeKey(place);
    return Boolean(base&&placeKey(base)!==k&&!untilOf(place)&&(!next||placeKey(next)!==k)&&nearBase(place,base,NEARBY_KM));
  }
  // Out from the base the day before, and back to it: the next day, or within a few days of nearby places.
  function outAndBack(place){
    const base=placeBefore(place.date),k=placeKey(place);
    if(!base||placeKey(base)===k||nearBase(place,base)===false)return false;
    for(let day=nextDay(place.date),hops=0;hops<7;day=nextDay(day),hops++){
      const next=dayPlace(day);
      if(!next)continue;
      if(placeKey(next)===placeKey(base))return hops===0||nearBase(place,base)===true;
      if(nearBase(next,base)!==true)return false;
    }
    return false;
  }
  // The base a saved Stay is in: the place you are at on check-in day, else the stay's own location.
  // The stay's own location is where you sleep. It is named after a Place when it is one (same name,
  // named in the stay's location or title, e.g. "Hotel Avenida, Lisbon", or within SAME_PLACE_KM of the
  // hotel), so a hotel in Lisbon is "Lisbon"; a stay without a location is at the day's place.
  // A hotel name with no map position ("Hotel Avenida") can't be told from a town ("Auckland"), so it
  // takes the place you were at when that run of stays began; a run that began before any other place
  // (Auckland, one Stay per night, with Rangitoto on the second day) keeps its own location.
  function stayBase(stay){
    const own=stay.where?.trim()?{where:stay.where.trim(),country:countryOf(stay,t),coords:stay.coords||null,key:key(stay.where,countryOf(stay,t))}:null;
    const at=placeOn(runStart(stay));
    if(!own)return at?{...here(at),key:placeKey(at)}:null;
    const city=places.find(place=>placeKey(place)===own.key)||places.find(place=>sameAsStay(place,stay))||(!own.coords&&at);
    return city?{...here(city),key:placeKey(city)}:own;
  }
  // The first night of consecutive stays at the same location (one Stay per night counts as one run).
  function runStart(stay){
    let start=stay.date;
    const k=key(stay.where||'',countryOf(stay,t));
    for(let earlier;(earlier=stays.find(other=>checkOut(other)===start&&key(other.where||'',countryOf(other,t))===k));)start=earlier.date;
    return start;
  }
  function sameAsStay(place,stay){
    const name=words(place.where);
    if(name.trim().length>2&&[stay.where,stay.title].some(text=>words(text).includes(name)))return true;
    return Boolean(place.coords&&stay.coords&&km(place.coords,stay.coords)<=SAME_PLACE_KM);
  }

  const days=[],dayTripBase=new Map();
  for(let date=first,guard=0;date<=last&&guard<400;date=nextDay(date),guard++){
    const today=places.filter(place=>place.date===date);
    let night={kind:'open'};
    if(date<last){
      const overnight=travel.find(item=>item.date<=date&&untilOf(item)>date);
      const stay=stays.find(item=>item.date<=date&&checkOut(item)>date);
      const at=placeOn(date);
      if(overnight)night={kind:'transit',item:overnight};
      else if(stay&&stayBase(stay)){const {key:_,...base}=stayBase(stay);night={kind:'base',...base,stay}}
      // A place's "last day" is still a night there; you have left only once it is past, unless today's
      // places are day trips from it (back to the base for the night).
      else if(at&&(!(untilOf(at)&&untilOf(at)<date)||today.some(place=>dayTrip.has(place.id))))night={kind:'base',...here(at),place:at};
      // Out on day trips with nowhere else to sleep: back where you slept last night.
      else if(today.some(place=>dayTrip.has(place.id))&&days.at(-1)?.night.kind==='base'){const {stay:_,...last}=days.at(-1).night;night=last}
      // Travelling: only before you have slept anywhere; later, an unplanned night stays open.
      else if(!at&&travel.some(item=>item.date<=date)&&!days.some(day=>day.night.kind==='base'))night={kind:'travel'};
    }
    days.push({date,places:today,dayTrips:today.filter(place=>dayTrip.has(place.id)),night});
  }
  // Each day trip's base: where you slept the night before, else that night.
  days.forEach((day,i)=>day.dayTrips.forEach(place=>{
    const base=[days[i-1]?.night,day.night].find(night=>night?.kind==='base');
    if(!base)return;
    const d=distance(place,base);
    dayTripBase.set(place.id,{where:base.where,country:base.country,coords:base.coords,reason:reasons.get(place.id),suggested:place.dayTrip!==true,km:d===null?null:Math.round(d)});
  }));
  return {days,dayTripBase};
}

// Consecutive nights at the same base are one stay. → [{where, country, coords, checkIn, checkOut, nights, stays:[Stay items]}]
export function baseStays(t){
  const segments=[];
  planNights(t).days.forEach(({date,night})=>{
    const last=segments.at(-1);
    if(night.kind!=='base')return;
    if(last&&last.checkOut===date&&key(last.where,last.country)===key(night.where,night.country)){
      last.checkOut=nextDay(date);last.nights++;
    }else segments.push({where:night.where,country:night.country,coords:night.coords,checkIn:date,checkOut:nextDay(date),nights:1,stays:[]});
    const current=segments.at(-1);
    if(night.stay&&!current.stays.includes(night.stay))current.stays.push(night.stay);
  });
  return segments;
}
