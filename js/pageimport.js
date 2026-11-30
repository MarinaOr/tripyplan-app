// Reading a trip option from a web page (a tour, a hotel, a flight…) for the Compare tab's import:
// its name, price, dates, length, country and places. Pure: works on the page's HTML or on text the
// user pasted, using the page's structured data (schema.org JSON-LD, meta tags) first, then its text.
import {PACKAGE} from './compare.js';
import {D,iso,normalizedPlace} from './util.js';

const ENTITIES={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',euro:'€',pound:'£',yen:'¥',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',hellip:'…',szlig:'ß',oslash:'ø',Oslash:'Ø',aelig:'æ',AElig:'Æ',eth:'ð',thorn:'þ'};
// Accented letters (&atilde; → ã, &Eacute; → É): the letter with its combining mark.
for(const [name,mark] of Object.entries({grave:'̀',acute:'́',circ:'̂',tilde:'̃',uml:'̈',ring:'̊',cedil:'̧'}))
  for(const letter of 'aeiouyncAEIOUYNC'){const char=(letter+mark).normalize('NFC');if(char.length===1)ENTITIES[letter+name]=char}
export const decodeEntities=s=>String(s||'').replace(/&(#x[\da-f]+|#\d+|\w+);/gi,(all,code)=>code[0]==='#'?String.fromCodePoint(code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):Number(code.slice(1))):ENTITIES[code]??ENTITIES[code.toLowerCase()]??all);
const clean=s=>decodeEntities(s).replace(/\s+/g,' ').trim();

// The page as lines of visible text.
export function pageText(html){
  return decodeEntities(String(html||'').replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<\/?(p|div|li|ul|ol|h\d|tr|td|th|section|article|header|footer|br|dt|dd|table|main|aside|nav|option|button|label)\b[^>]*>/gi,'\n').replace(/<[^>]+>/g,' '))
    .split('\n').map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
}

// <meta property|name|itemprop="…" content="…"> → {key: content}, first one wins.
export function metaTags(html){
  const tags={};
  for(const [tag] of String(html||'').matchAll(/<meta\b[^>]*>/gi)){
    const attrs={};
    for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g))attrs[m[1].toLowerCase()]=m[2]??m[3]??m[4];
    const key=(attrs.property||attrs.name||attrs.itemprop||'').toLowerCase();
    if(key&&attrs.content&&!(key in tags))tags[key]=clean(attrs.content);
  }
  return tags;
}

// Every object in the page's JSON-LD blocks, nested ones included.
export function structuredData(html){
  const nodes=[],walk=value=>{
    if(Array.isArray(value)){value.forEach(walk);return}
    if(!value||typeof value!=='object')return;
    nodes.push(value);Object.values(value).forEach(walk);
  };
  for(const [,json] of String(html||'').matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)){
    try{walk(JSON.parse(json.trim().replace(/^<!\[CDATA\[|\]\]>$/g,'')))}catch(e){}
  }
  return nodes;
}
const typesOf=node=>[].concat(node['@type']||[]).map(String);
const isType=(node,pattern)=>typesOf(node).some(type=>pattern.test(type));

// Countries by their English names (from the browser's own list), with common short names and the
// regions trips are often named after ("Hiking the Azores").
const ALIASES={'uk':'United Kingdom','great britain':'United Kingdom','england':'United Kingdom','scotland':'United Kingdom','scottish highlands':'United Kingdom','isle of skye':'United Kingdom','wales':'United Kingdom','northern ireland':'United Kingdom',
  'usa':'United States','united states of america':'United States','hawaii':'United States','holland':'Netherlands','the netherlands':'Netherlands','czech republic':'Czechia','turkey':'Türkiye','burma':'Myanmar',
  'azores':'Portugal','madeira':'Portugal','algarve':'Portugal','canary islands':'Spain','tenerife':'Spain','mallorca':'Spain','majorca':'Spain','ibiza':'Spain','andalusia':'Spain',
  'sicily':'Italy','sardinia':'Italy','tuscany':'Italy','dolomites':'Italy','amalfi coast':'Italy','crete':'Greece','santorini':'Greece','corsica':'France','provence':'France','bali':'Indonesia','lapland':'Finland'};
let countryNames=null;
export function countryList(){
  if(countryNames)return countryNames;
  const names=new Map(Object.entries(ALIASES));
  try{
    const display=new Intl.DisplayNames(['en'],{type:'region'}),letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for(const a of letters)for(const b of letters){
      const name=display.of(a+b);
      if(!name||name===a+b||/union|nations|eurozone|outlying|unknown|pseudo|^world$/i.test(name))continue;
      const plain=name.replace(/\s*\(.*\)$/,'');
      names.set(plain.toLowerCase(),plain);
      if(plain.includes('&'))names.set(plain.replace('&','and').toLowerCase(),plain);
    }
  }catch(e){}
  return countryNames=names;
}
// "PT", "portugal" or {name:"Portugal"} → "Portugal".
export function countryName(value){
  const text=clean(typeof value==='string'?value:value?.name||'');
  if(/^[A-Z]{2}$/.test(text)){try{const name=new Intl.DisplayNames(['en'],{type:'region'}).of(text);return name===text?'':name.replace(/\s*\(.*\)$/,'')}catch(e){return ''}}
  return countryList().get(text.toLowerCase())||(text.length>3?text:'');
}
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// The country named most (names in `first`, the title and places, count ten times as much). A text naming
// many countries (a site's menus, a country picker) only counts when one is named at least twice more.
export function findCountry(text,first=''){
  const count=(source,name)=>(source.match(new RegExp(`(^|[^\\p{L}])${escapeRegex(name)}(?=$|[^\\p{L}])`,'giu'))||[]).length;
  const scores=new Map();
  for(const [key,name] of countryList()){
    if(key.length<4&&key!=='usa'&&key!=='uk')continue;
    const s=scores.get(name)||{first:0,text:0};
    s.first+=count(first,key);s.text+=count(text,key);
    scores.set(name,s);
  }
  const named=[...scores.values()].filter(s=>s.text).length,ranked=[...scores].map(([name,s])=>[name,s.first*10+s.text]).filter(([,score])=>score).sort((a,b)=>b[1]-a[1]);
  const [top,next]=ranked;
  if(!top)return '';
  return scores.get(top[0]).first||named<=3&&top[1]>=1||top[1]>=(next?.[1]||0)+2?top[0]:'';
}

// Prices: "€1,299", "£950 pp", "US$ 2.450", "1 299 kr", "EUR 799". `$` and `kr` depend on the site's country.
const SYMBOLS={'€':'EUR','£':'GBP','¥':'JPY','US$':'USD','A$':'AUD','AU$':'AUD','NZ$':'NZD','C$':'CAD','CA$':'CAD','CHF':'CHF','Fr.':'CHF','zł':'PLN','Kč':'CZK','₹':'INR','฿':'THB','R$':'BRL','₺':'TRY','₩':'KRW','₪':'ILS'};
const CODES='EUR|USD|GBP|CHF|AUD|NZD|CAD|JPY|SEK|NOK|DKK|ISK|PLN|CZK|HUF|RON|TRY|MXN|BRL|ZAR|INR|THB|SGD|HKD|CNY|KRW|IDR|MYR|PHP|ILS';
const SYMBOL=`US\\$|AU?\\$|NZ\\$|CA?\\$|R\\$|\\$|€|£|¥|₹|฿|₺|₩|₪|zł|Kč|kr\\.?|Fr\\.|${CODES}`;
const NUMBER='\\d{1,3}(?:[.,\\u00a0\\u202f ]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const PRICE=new RegExp(`(?:(?<!\\p{L})(${SYMBOL})\\s?(${NUMBER})(?!\\d))|(?:(?<![\\d.,])(${NUMBER})\\s?(${SYMBOL})(?!\\p{L}))`,'giu');
const HAS_PRICE=new RegExp(PRICE.source,'iu');
export function parseAmount(text){
  let s=String(text).replace(/[\s  ]/g,'');
  const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
  if(comma>-1&&dot>-1)s=comma>dot?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
  else if(comma>-1||dot>-1){const mark=comma>-1?',':'.',parts=s.split(mark);s=parts.length>2||parts.at(-1).length===3?parts.join(''):parts.join('.')}
  const value=Number(s);
  return Number.isFinite(value)?value:null;
}
const tld=host=>String(host||'').toLowerCase().split('.').pop();
export function currencyOf(symbol,host=''){
  const s=String(symbol||'').replace(/\.$/,''),code=s.toUpperCase();
  if(new RegExp(`^(${CODES})$`).test(code))return code;
  if(s==='$')return ({au:'AUD',nz:'NZD',ca:'CAD',sg:'SGD',hk:'HKD',mx:'MXN'})[tld(host)]||'USD';
  if(s.toLowerCase()==='kr')return ({no:'NOK',dk:'DKK',is:'ISK'})[tld(host)]||'SEK';
  if(s==='¥'&&tld(host)==='cn')return 'CNY';
  return SYMBOLS[s]||'';
}
const PER_PERSON=/per (person|adult|traveller|traveler|pax)|\bpp\b|p\.p\.|\/ ?(person|pers|adult)|\beach\b|per guest/i;
const PER_GROUP=/\btotal\b|in total|per room|for \d+ (guests|people|adults|travell?ers)|per (booking|group|car|vehicle)/i;
const PER_NIGHT=/per night|\/ ?night|a night|nightly/i;
// The page's main price from its text: the one with the most price words around it ("from", "total",
// "per person"), ignoring savings, deposits and fees. → {amount, currency, per, perNight} or null.
export function textPrice(text,host=''){
  text=String(text||'');
  let best=null;
  for(const m of text.matchAll(PRICE)){
    const symbol=m[1]||m[4],amount=parseAmount(m[2]||m[3]),currency=currencyOf(symbol,host);
    if(!currency||!amount||amount<5||amount>1e7)continue;
    const before=text.slice(Math.max(0,m.index-45),m.index),after=text.slice(m.index+m[0].length,m.index+m[0].length+35),around=before+' '+after;
    let score=0;
    if(/\b(from|price|prices|total|cost|only|now)\b/i.test(before))score+=3;
    if(PER_PERSON.test(around)||PER_GROUP.test(around)||PER_NIGHT.test(around))score+=2;
    // Savings, fees and add-ons ("From +$730 per person · Add Lisbon") aren't the trip's price.
    if(/\+\s*$/.test(before)||/\b(add|additional|extend|extension|upgrade)\b/i.test(before)||/\b(save|saving|off|discount|deposit|was|reduced|fee|fees|tax|taxes|tip|tips|insurance|supplement|extra|single)\b/i.test(around))score-=5;
    if(!best||score>best.score)best={score,amount,currency,around};
  }
  if(!best||best.score<0)return null;
  return {amount:best.amount,currency:best.currency,per:PER_GROUP.test(best.around)?'group':PER_PERSON.test(best.around)?'person':'',perNight:PER_NIGHT.test(best.around)};
}

// Dates: ISO, "6 March 2027", "6 Mar 2027", "March 6, 2027". → 'YYYY-MM-DD'[] in page order.
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const MONTH='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE=new RegExp(`\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}\\s+(20\\d\\d)\\b|\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)\\b`,'gi');
const dateOf=(y,m,d)=>{const date=new Date(Number(y),m,Number(d));return date.getMonth()===m&&date.getDate()===Number(d)?iso(date):''};
export function findDates(text){
  const dates=[];
  for(const m of String(text||'').matchAll(DATE)){
    const date=m[1]?dateOf(m[1],Number(m[2])-1,m[3]):m[4]?dateOf(m[6],MONTHS.indexOf(m[5].slice(0,3).toLowerCase()),m[4]):dateOf(m[9],MONTHS.indexOf(m[7].slice(0,3).toLowerCase()),m[8]);
    if(date)dates.push(date);
  }
  return dates;
}
const isoDate=value=>{const m=String(value||'').match(/^(\d{4}-\d{2}-\d{2})/);return m&&!Number.isNaN(D(m[1]).getTime())?m[1]:''};
const addDays=(date,days)=>{const d=D(date);d.setDate(d.getDate()+days);return iso(d)};
const daysApart=(a,b)=>Math.round((D(b)-D(a))/86400000);

// "7 nights", "8 days / 7 nights", "8-day tour" → nights.
export function findNights(text){
  const nights=String(text||'').match(/\b(\d{1,2})[\s-]*nights?\b/i);
  if(nights&&+nights[1]>0&&+nights[1]<=60)return +nights[1];
  const days=String(text||'').match(/\b(\d{1,2})[\s-]*days?\b(?![\s-]*(ago|before|after|left|notice|cancel))/i);
  return days&&+days[1]>1&&+days[1]<=61?+days[1]-1:0;
}

// Places from an itinerary: "Day 1: Arrive in Lisbon", "Days 3-4 – Porto to the Douro Valley".
const VERBS=/^(arrive(?:s)? (?:in|at|on)|arrival (?:in|at|on)|depart(?:ure)?(?: from)?|leave|explore|exploring|discover|free day in|day in|transfer to|travel to|drive to|fly (?:to|from)|sail to|ferry to|welcome to|visit(?:ing)?|return to|morning in|afternoon in|journey to|cruise to|onward to|head to|on to|hike (?:in|to)|walk (?:in|to)|guided|(?:full|half)[- ]day)\s+/i;
const NOT_A_PLACE=/^(the|a|an|free|leisure|departure|arrival|home|end|optional|breakfast|lunch|dinner|day|morning|afternoon|evening|tour|trip|hike|hiking|walk|rest|at leisure|your|our|with|ferry|flight|flights|bus|train|boat|transfer|cruise|europe|asia|africa|oceania|antarctica|north america|south america|central america|the caribbean|scandinavia|the balkans)$/i;
const SCHEDULE_WORD=/^(day|days|leisure|free|departure|arrival|optional|morning|afternoon|evening|breakfast|lunch|dinner|overnight|home|transfer|transfers)$/i;
// Place names in one day's title: "Arrive in Ponta Delgada", "Pico to São Jorge", "Sete Cidades hike".
export function placesIn(title){
  const head=clean(title).split(/[.(:;!?]|\s[-–—]\s(?=[a-z])/)[0];
  return head.split(/\s+(?:to|and|via|then)\s+|\s*[,→>&|–—]\s*|\s+[-/]\s+/i).map(piece=>{
    // "Aoraki/Mt Cook" is one place with two names: keep the first.
    let place=piece.trim().replace(/\/.*$/,'');
    for(let before='';before!==place;){before=place;place=place.replace(VERBS,'').trim()}
    return place.replace(/\s+(hike|hikes|hiking|walk|walks|tour|trek|cruise|visit|excursion|trail)$/i,'');
  }).filter(place=>{
    const words=place.split(/\s+/);
    return place.length>=3&&place.length<=40&&words.length<=4&&/^\p{Lu}/u.test(place)&&!NOT_A_PLACE.test(place)&&!/\d/.test(place)&&!words.some(word=>SCHEDULE_WORD.test(word));
  });
}
const unique=places=>[...new Map(places.filter(Boolean).map(place=>[normalizedPlace(place),place])).values()];
export const itineraryPlaces=text=>unique([...String(text||'').matchAll(/^\s*days?\s*\d+(?:\s*[-–&+]\s*\d+)?\s*[:.\-–—|]\s*(.+)$/gim)].flatMap(([,rest])=>placesIn(rest)));

// The whole element that starts at `start` (its matching closing tag found by counting nesting).
function elementAt(html,start){
  const tag=html.slice(start).match(/^<(\w+)/)[1],tags=new RegExp(`<(/?)${tag}\\b[^>]*>`,'gi');
  tags.lastIndex=start;
  for(let depth=0,m;(m=tags.exec(html));){depth+=m[1]?-1:1;if(!depth)return html.slice(start,tags.lastIndex)}
  return html.slice(start);
}
// Day titles from an itinerary without "Day 1:" labels: the headings (or accordion buttons, <summary>, <dt>)
// inside the element whose id or class mentions "itinerary" with the most of them, e.g. Flying Kiwi's
// accordion of "Christchurch to Lake Tekapo", "Lake Tekapo", "Queenstown - Final Day of Tour".
const HEADING=/<(h[2-6]|summary|dt|button)\b[^>]*>([\s\S]*?)<\/\1>/gi;
// Page controls and section names that sit among the day titles on many tour pages.
const PAGE_HEADING=/\b(itinerary|day[- ]by[- ]day|read|show|expand|collapse|image|photos?|map|included|inclusions?|meals?|transport|accommodation|introduction|overview|highlights|what'?s|reviews?|dates?|prices?|faq|details|info|notes|activities|talk|book|enquire|contact|download|print|share)\b/i;
export function itineraryTitles(html){
  html=String(html||'');
  let best=[];
  for(const m of [...html.matchAll(/<(?:section|div|ol|ul|article)\b[^>]*\b(?:id|class)\s*=\s*["'][^"']*itinerar[^"']*["'][^>]*>/gi)].slice(0,12)){
    const titles=[...elementAt(html,m.index).matchAll(HEADING)].map(h=>clean(h[2].replace(/<[^>]+>/g,' ')).replace(/^days?\s*\d+(?:\s*[-–&+]\s*\d+)?\s*[:.\-–—|]?\s*/i,''))
      .filter(title=>title&&title.length<=90&&!title.includes('?')&&!PAGE_HEADING.test(title));
    if(titles.length>best.length)best=titles;
  }
  return best;
}

const STAY=/^(hotel|hotelroom|lodgingbusiness|lodgingreservation|accommodation|apartment|house|suite|resort|bedandbreakfast|hostel|vacationrental|campground|motel)$/i;
const TRAVEL=/^(flight|traintrip|bustrip|boattrip|taxiservice|(flight|train|bus|boat|taxi|rentalcar)reservation)$/i;
// Which cost a page's price is: a stay, travel, or a package (a tour covering several days).
function kindOf(nodes,host,text,nights,name){
  if(nodes.some(node=>isType(node,STAY))||/booking\.|airbnb\.|vrbo\.|hotels\.|hostelworld\.|expedia\.[a-z.]+\/.*hotel/i.test(host)||/\b(hotel|hostel|apartment|villa|guesthouse|guest house|b&b|cottage|cabin)\b/i.test(name))return 'stay';
  if(nodes.some(node=>isType(node,TRAVEL))||/skyscanner|kayak|ryanair|easyjet|trainline|flixbus|omio|rome2rio|google\.[a-z.]+\/travel\/flights/i.test(host)||/\b(flights?|airfares?|trains?|ferry|ferries|car hire|car rental)\b/i.test(name))return 'travel';
  if(nights>1||/\bitinerary\b|^\s*day\s*1\b/im.test(text))return PACKAGE;
  return 'activities';
}

// The first schema.org offer with a price and currency.
const offerOf=nodes=>{
  for(const node of nodes.filter(node=>isType(node,/offer|pricespecification/i))){
    const amount=parseAmount(String(node.price??node.lowPrice??'')),currency=String(node.priceCurrency||'').toUpperCase();
    if(amount>0&&/^[A-Z]{3}$/.test(currency))return {amount,currency,per:'',perNight:false};
  }
  return null;
};
const nameOf=value=>typeof value==='string'?clean(value):clean(value?.name||'');
const siteSuffix=(title,site)=>{
  let name=clean(title);
  if(site)name=name.replace(new RegExp(`\\s*[|·•–—-]\\s*${escapeRegex(site)}.*$`,'i'),'');
  return name.split(/\s+[|·•]\s+/)[0].trim();
};

// today ('YYYY-MM-DD'): dates up to then are ignored (past departures, a booking form's default date).
// → {name, country, start, end, nights, places[], kind, price:{amount, currency, per}|null, description, url, found[]}
export function readTripPage(html,url='',today=''){
  const nodes=structuredData(html),meta=metaTags(html),text=pageText(html),host=(()=>{try{return new URL(url).hostname}catch(e){return ''}})();
  const main=nodes.find(node=>isType(node,/^(touristtrip|trip|product|event|hotel|lodgingbusiness|vacationrental|offer|flight)/i)&&node.name)||{};
  const title=(String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1],h1=(String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)||[])[1];
  const name=nameOf(main.name)||siteSuffix(meta['og:title']||title||h1?.replace(/<[^>]+>/g,' ')||'',meta['og:site_name']);
  const description=clean(main.description||meta['og:description']||meta.description||'').slice(0,400);
  const metaPrice=parseAmount(meta['product:price:amount']||meta['og:price:amount']||'');
  const price=offerOf(nodes)||(metaPrice>0?{amount:metaPrice,currency:String(meta['product:price:currency']||meta['og:price:currency']||'').toUpperCase(),per:'',perNight:false}:null)||textPrice(text,host);
  const itinerary=nodes.filter(node=>isType(node,/^(touristtrip|trip)$/i)).flatMap(node=>[].concat(node.itinerary?.itemListElement||node.itinerary||[]).flatMap(entry=>placesIn(nameOf(entry.item||entry))));
  // Only the trip's or the stay's own address: a tour company's office (its seller) isn't a place to visit.
  const located=[main,...nodes.filter(node=>isType(node,STAY))];
  const locality=located.map(node=>node.address?.addressLocality).find(Boolean);
  const country=countryName(located.map(node=>node.address?.addressCountry).find(Boolean));
  const start=isoDate(main.startDate||main.checkinTime||main.departureTime),upcoming=start&&start>today;
  return finish({name,description,price,text,host,url,nodes,today,start:upcoming?start:'',end:upcoming?isoDate(main.endDate||main.checkoutTime||main.arrivalTime):'',
    // Headings are the fallback for itineraries with no "Day 1:" labels and no structured itinerary.
    places:[...itinerary,...(itinerary.length||itineraryPlaces(text).length?[]:itineraryTitles(html).flatMap(placesIn)),...(locality?[clean(locality)]:[])],country});
}
// Text the user copied from a page that couldn't be read. Its first line is usually the page's title.
export function readTripText(text,url='',today=''){
  const lines=String(text||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const host=(()=>{try{return new URL(url).hostname}catch(e){return ''}})();
  const name=lines.find(line=>line.length>7&&line.length<=100&&/\p{L}{3}/u.test(line)&&!HAS_PRICE.test(line)&&!/^(skip|menu|sign|log ?in|home|search|cookie|accept|share|save)\b/i.test(line))||'';
  return finish({name,description:'',price:textPrice(lines.join('\n'),host),text:lines.join('\n'),host,url,nodes:[],today,start:'',end:'',places:[],country:''});
}

// The first upcoming date is the start; the end is the length the page gives ("8 days"), else the next
// date within two months (a stay's check-out), since a tour page often lists one departure after another.
function finish({name,description,price,text,host,url,nodes,today,start,end,places,country}){
  const dates=findDates(text).filter(date=>date>today),length=findNights(`${name}\n${description}`)||findNights(text);
  start=start||dates[0]||'';
  if(!end&&start)end=length?addDays(start,length):dates.find(date=>date>start&&daysApart(start,date)<=60)||'';
  const nights=start&&end&&end>start?daysApart(start,end):length;
  const kind=kindOf(nodes,host,text,nights,name);
  const allPlaces=unique([...places,...itineraryPlaces(text)]);
  country=country||findCountry(text,`${name}\n${description}\n${allPlaces.join('\n')}`);
  const placeList=allPlaces.filter(place=>normalizedPlace(place)!==normalizedPlace(country)).slice(0,12);
  let cost=null;
  if(price?.amount&&price.currency){
    // A price per night is for the whole stay (a room, for the group) once the number of nights is known.
    const amount=price.perNight&&nights?Math.round(price.amount*nights*100)/100:price.amount;
    cost={amount,currency:price.currency,per:price.per||(price.perNight||kind==='stay'?'group':'person')};
  }
  const found=[name&&'name',cost&&'price',start&&'dates',!start&&nights&&'length',country&&'country',placeList.length&&'places'].filter(Boolean);
  return {name:name.slice(0,100),country,start,end:start?end:'',nights,places:placeList,kind,price:cost,description,url,found};
}

// The import as option fields: the price goes under its kind of cost.
export const importedFields=page=>({name:page.name||'Imported option',country:page.country,start:page.start,end:page.end,...(!page.start&&page.nights?{nights:page.nights}:{}),
  places:page.places,costs:page.price?{[page.kind]:page.price}:{},url:page.url,note:page.description});
// Adds a page to an existing option: fills what is empty, adds new places and sets that kind of cost.
// Mutates option (call inside commit).
export function mergeImport(option,page){
  if(!option.country&&page.country)option.country=page.country;
  if(!option.start&&page.start){option.start=page.start;option.end=page.end||option.end}
  if(!option.start&&!option.nights&&page.nights)option.nights=page.nights;
  const known=new Set((option.places||[]).map(normalizedPlace));
  option.places=[...(option.places||[]),...page.places.filter(place=>!known.has(normalizedPlace(place)))];
  if(page.price)option.costs={...(option.costs||{}),[page.kind]:page.price};
  if(!option.url&&page.url)option.url=page.url;
  else if(page.url)option.note=[option.note,page.url].filter(Boolean).join('\n');
}
