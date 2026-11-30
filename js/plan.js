// Planning with a free chatbot (Claude, ChatGPT, Gemini in the browser): write the question
// from the trip, read the route back from the pasted answer, and spread it over the trip dates. Pure.
import {BUDGETS,countryOf,isBucketItem,optionLabel,PACES,placeItem,profileOf,TRANSPORT,TRAVELERS} from './model.js';
import {arrivalDay,untilOf} from './nights.js';
import {byDateTime,D,iso,normalizedPlace} from './util.js';

export const tripDays=t=>t.start&&t.end&&t.end>=t.start?Math.round((D(t.end)-D(t.start))/86400000)+1:0;
const daysFrom=(start,end)=>start&&end&&end>=start?Math.round((D(end)-D(start))/86400000)+1:0;
const addDays=(date,n)=>{const d=D(date);d.setDate(d.getDate()+n);return iso(d)};
const UNTIL_WORD={ticket:'arrives',stay:'check-out'};
const line=(label,value)=>value?`- ${label}: ${value}`:'';

// The question to paste into the chatbot. Ends with the exact JSON format parsePlan reads.
export function tripPrompt(t){
  const p=profileOf(t),days=tripDays(t),arrival=arrivalDay(t),routeDays=daysFrom(arrival,t.end);
  const who=[optionLabel(TRAVELERS,p.travelers),p.people&&`${p.people} ${p.people===1?'person':'people'}`].filter(Boolean).join(', ');
  // Everything dated, flights and stays included: they decide when the route can start and where we sleep.
  const planned=t.items.filter(item=>item.date).sort(byDateTime).map(item=>{
    const until=untilOf(item),where=item.where?.trim()&&normalizedPlace(item.title)!==normalizedPlace(item.where)?` (${item.where})`:'';
    return `- ${item.date}: ${item.title}${where}${until?` (${UNTIL_WORD[item.type]||'until'} ${until})`:''}${item.dayTrip?' (day trip)':''}`;
  });
  const considering=t.items.filter(isBucketItem).map(item=>`- ${item.where||item.title}${countryOf(item,t)!==t.country?`, ${countryOf(item,t)}`:''}`);
  const when=days?`from ${t.start} to ${t.end} (${days} days)`:t.start?`starting ${t.start} (length not decided yet; suggest a good length)`:'(dates not decided yet; suggest a good length)';
  const about=[line('Who is travelling',who),line('Ages',p.ages),line('Pace',optionLabel(PACES,p.pace)),line('Budget',optionLabel(BUDGETS,p.budget)),
    line('Getting around',optionLabel(TRANSPORT,p.transport)),line('We enjoy',p.interests.join(', ')),line('Other wishes',p.notes)].filter(Boolean);
  // Blocks are separated by a blank line; empty blocks are left out.
  return [
    [`I'm planning a trip to ${t.country||'a destination I have not chosen yet'} ${when}.`,
      ...(arrival&&t.start&&arrival>t.start?[`We are travelling until ${arrival}, so the route starts on ${arrival}${routeDays?` and has ${routeDays} days`:''}.`]:[])],
    about.length?['About us:',...about]:[],
    planned.length?['Already planned or booked:',...planned]:[],
    considering.length?['Places we are considering:',...considering]:[],
    [`Suggest a route: which places to base ourselves in, in order, how many days to spend in each${(routeDays||days)?` (the days should add up to ${routeDays||days})`:''}, and why each place suits us. Prefer staying several nights in one base and visiting nearby places as day trips over changing hotel often; list those under dayTrips of their base (they don't add days). Count travel days between bases. For each base give 3 to 5 highlights that match our interests. Keep what is already planned or booked.`],
    ['After your explanation, repeat the plan as JSON in a ```json code block, exactly in this format, with place names as they appear on a map:','```json',
      '{"route":[{"place":"Lisbon","days":4,"why":"Short reason","highlights":["Highlight 1","Highlight 2"],"dayTrips":["Sintra"]}],"tips":["Practical tip"]}','```'],
  ].filter(block=>block.length).map(block=>block.join('\n')).join('\n\n');
}

const cleanText=(value,max)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max);
// The chatbot's answer (the whole reply, or just the JSON) → {route:[{place, days, why, highlights}], tips}.
export function parsePlan(text){
  // The last code block with JSON in it: a pasted conversation also contains the example from the question.
  const s=String(text||''),fenced=[...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m=>m[1]).filter(block=>block.includes('{')).pop();
  const json=fenced||s;
  const start=json.indexOf('{'),end=json.lastIndexOf('}');
  if(start<0)throw new Error('No plan found. Paste the whole answer, including the part in the ```json block.');
  let data;
  try{data=JSON.parse(json.slice(start,end+1))}catch(e){throw new Error('The plan in the answer is not complete. Copy the whole answer again, or ask the chatbot to "repeat the JSON".')}
  const route=(Array.isArray(data?.route)?data.route:[]).map(stop=>({
    place:cleanText(stop?.place,120),
    days:Math.min(60,Math.max(1,Math.round(Number(stop?.days)||1))),
    why:cleanText(stop?.why,400),
    highlights:(Array.isArray(stop?.highlights)?stop.highlights:[]).map(h=>cleanText(h,160)).filter(Boolean).slice(0,8),
    dayTrips:(Array.isArray(stop?.dayTrips)?stop.dayTrips:[]).map(place=>cleanText(place,120)).filter(Boolean).slice(0,6),
  })).filter(stop=>stop.place).slice(0,30);
  if(!route.length)throw new Error('The answer has no places in its route. Ask the chatbot to "repeat the plan in the JSON format".');
  return {route,tips:(Array.isArray(data.tips)?data.tips:[]).map(tip=>cleanText(tip,300)).filter(Boolean).slice(0,10)};
}

// The day each stop starts on, counting from the trip start; '' for every stop when the trip has no start.
export function scheduleRoute(route,start){
  let day=start?D(start):null;
  return route.map(stop=>{
    if(!day)return '';
    const date=iso(day);day.setDate(day.getDate()+stop.days);return date;
  });
}
export const planNote=stop=>[`${stop.days} ${stop.days===1?'day':'days'}${stop.why?` · ${stop.why}`:''}`,...stop.highlights.map(h=>`• ${h}`)].join('\n');

// The day each base's day trips fall on: one a day from the second day of the stay, never past its last day.
// Plans saved before day trips existed have none.
export const dayTripDates=(stop,start)=>(stop.dayTrips||[]).map((_,i)=>start?addDays(start,stop.days>1?Math.min(1+i,stop.days-1):0):'');

// Puts the route on the trip, starting on the day you arrive (arrivalDay: after flights). Each base is a
// Place from its first to its last day; its day trips are Places marked as day trips within that stay.
// An undated Place at the same location gets scheduled instead of duplicated; Places that already have
// a date are kept as they are. Mutates t (call inside commit). → {added, scheduled, kept}
export function applyRoute(t,route){
  const dates=scheduleRoute(route,arrivalDay(t)),result={added:0,scheduled:0,kept:0};
  const put=(name,date,fields,note)=>{
    const same=t.items.filter(item=>item.type==='place'&&[item.where,item.title].some(value=>normalizedPlace(value)===normalizedPlace(name)));
    if(same.some(item=>item.date)||(same.length&&!date)){result.kept++;return}
    if(same.length){Object.assign(same[0],{date,...fields});if(!same[0].note?.trim())same[0].note=note;result.scheduled++;return}
    t.items.push({...placeItem({title:name,where:name,note}),date,...fields});
    result.added++;
  };
  route.forEach((stop,index)=>{
    const start=dates[index];
    put(stop.place,start,start&&stop.days>1?{endDate:addDays(start,stop.days-1)}:{},planNote(stop));
    dayTripDates(stop,start).forEach((date,i)=>put(stop.dayTrips[i],date,{dayTrip:true},`Day trip from ${stop.place}`));
  });
  return result;
}
