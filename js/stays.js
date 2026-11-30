// Where to sleep: the stays of the plan (one per visit to a place, with check-in and check-out),
// who the stay is for (read from the trip profile), what kind of stay suits them, search links to
// accommodation sites with all of that filled in, and links to open any place on third-party sites. Pure.
// The site link formats were checked by hand: Booking.com, Airbnb and Vrbo take place, dates and guests;
// Hostelworld can't be filled in (it needs its own city ids), so it opens its home page.
import {countryOverride,profileOf} from './model.js';
import {placeQuery} from './itinerary.js';
import {baseStays} from './nights.js';
import {fmt} from './util.js';


// One stay per base: consecutive nights at the same place (planNights), so day trips, overnight
// travel and saved stays are taken into account. → [{where, country, checkIn, checkOut, nights, stays}]
export const staySegments=t=>baseStays(t);
// Stays already saved for a stay segment: the Stay items covering its nights, else ones dated within it.
export const savedStays=(t,segment)=>segment.stays?.length?segment.stays:t.items.filter(item=>item.type==='stay'&&item.date&&item.date>=segment.checkIn&&item.date<segment.checkOut);

// Children's ages from the free-text "Ages" field: numbers under 18 that aren't decades ("40s"),
// "18+" or counts ("2 adults"). "parents in their 40s, kids 7 and 10" → [7, 10].
export function childAges(text){
  return [...String(text||'').matchAll(/\b(\d{1,2})\b(?!\s*(?:s\b|\+|['’]s|adults?|people|persons?|pax|grown|parents?))/gi)]
    .map(m=>Number(m[1])).filter(age=>age<18);
}
// Who the stay is for. → {adults, children:[ages], rooms}
export function guestsOf(t){
  const p=profileOf(t),children=childAges(p.ages);
  const defaults={solo:1,couple:2};
  const people=p.people||(defaults[p.travelers]??2+children.length);
  const kids=children.slice(0,Math.max(0,people-1));
  const adults=p.travelers==='solo'?1:Math.max(1,people-kids.length);
  return {adults,children:kids,rooms:['friends','group'].includes(p.travelers)?Math.ceil(adults/2):1};
}
export const guestsLabel=({adults,children,rooms})=>[`${adults} ${adults===1?'adult':'adults'}`,children.length&&`${children.length} ${children.length===1?'child':'children'} (${children.join(', ')})`,`${rooms} ${rooms===1?'room':'rooms'}`].filter(Boolean).join(' · ');

// What kind of stay suits the trip, and which searches to show first.
// kind: Booking.com property filter (hostels 203, apartments 201) or stars (4–5) or cheapest first.
export function stayAdvice(t){
  const p=profileOf(t),budget=p.budget,car=p.transport==='car';
  const advice={
    solo:{text:'Hostels (many have private rooms) and small central hotels, close to public transport.',sites:['hostels','booking','airbnb','hostelworld']},
    couple:{text:'Boutique hotels, guesthouses and characterful apartments.',sites:['booking','airbnb','vrbo']},
    family:{text:'Apartments or family rooms, ideally with a kitchen and space for the children to play.',sites:['apartments','vrbo','airbnb','booking']},
    friends:{text:'Apartments or houses with several bedrooms, so you can share a kitchen and living room.',sites:['airbnb','vrbo','apartments','booking']},
    group:{text:'Houses or several apartments in the same building, with a bedroom each for couples.',sites:['vrbo','airbnb','apartments','booking']},
  }[p.travelers]||{text:'Hotels in the centre, or apartments for longer stays.',sites:['booking','airbnb','vrbo']};
  const extras=[budget==='budget'&&'Results are sorted cheapest first.',budget==='luxury'&&'Hotel searches show 4 and 5 stars.',car&&'You’re driving: look for free parking, or a stay just outside the centre.'].filter(Boolean);
  return {...advice,text:[advice.text,...extras].join(' ')};
}

const enc=encodeURIComponent;
// Search links for a stay, in the order stayAdvice suggests. → [{key, label, url}]
export function staySearchLinks(segment,guests,t){
  const p=profileOf(t),where=placeQuery(segment.where,segment.country),{adults,children,rooms}=guests;
  const booking=(label,filter='')=>({label,url:`https://www.booking.com/searchresults.html?ss=${enc(where)}&checkin=${segment.checkIn}&checkout=${segment.checkOut}&group_adults=${adults}&group_children=${children.length}${children.map(age=>`&age=${age}`).join('')}&no_rooms=${rooms}${filter||(p.budget==='luxury'?'&nflt=class%3D4%3Bclass%3D5':'')}${p.budget==='budget'?'&order=price':''}`});
  const all={
    booking:booking('Booking.com · hotels'),
    hostels:booking('Booking.com · hostels','&nflt=ht_id%3D203'),
    apartments:booking('Booking.com · apartments','&nflt=ht_id%3D201'),
    airbnb:{label:'Airbnb',url:`https://www.airbnb.com/s/${enc(where.replace(/,\s*/g,'--').replace(/\s+/g,'-'))}/homes?checkin=${segment.checkIn}&checkout=${segment.checkOut}&adults=${adults}&children=${children.length}`},
    vrbo:{label:'Vrbo · holiday homes',url:`https://www.vrbo.com/search?destination=${enc(where)}&startDate=${segment.checkIn}&endDate=${segment.checkOut}&adults=${adults}${children.length?`&children=${enc(children.map(age=>`1_${age}`).join(','))}`:''}`},
    hostelworld:{label:'Hostelworld (search there)',url:'https://www.hostelworld.com/'},
  };
  return stayAdvice(t).sites.map(key=>({key,...all[key]}));
}

// A Stay item to save once booked: from check-in to check-out at the place, not booked yet.
export function stayItem(segment,t,link){
  return {type:'stay',title:`Stay in ${segment.where}`,date:segment.checkIn,endDate:segment.checkOut,time:'',where:segment.where,...(countryOverride(segment.country,t)?{country:segment.country}:{}),
    url:link||'',booked:'no',confirmed:'no',note:`${segment.nights} ${segment.nights===1?'night':'nights'} · check out ${fmt(segment.checkOut,{weekday:'short',day:'numeric',month:'short'})}`};
}

// Third-party pages for any place (checked by hand: each opens on the place).
export function placeLinks(where,country){
  const q=placeQuery(where,country);
  return [
    {label:'Google Maps',url:`https://www.google.com/maps/search/?api=1&query=${enc(q)}`},
    {label:'Tripadvisor',url:`https://www.tripadvisor.com/Search?q=${enc(q)}`},
    {label:'Things to do (Google)',url:`https://www.google.com/search?q=${enc(`things to do in ${q}`)}`},
    {label:'Stays (Booking.com)',url:`https://www.booking.com/searchresults.html?ss=${enc(q)}`},
    {label:'Wikivoyage',url:`https://en.wikivoyage.org/w/index.php?search=${enc(where)}`},
  ];
}
