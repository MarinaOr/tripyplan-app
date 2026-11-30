// Network lookups: Photon geocoding (cached in localStorage), Overpass, Wikipedia, Wikivoyage, OSRM and exchange rates.
import {countryGuide,placeGuide} from './guide.js';
import {snappedOff,straightKm} from './transport.js';
import {iso} from './util.js';
const GEO_KEY='wayfile:geo:v1';
let geoCache={};
try{geoCache=JSON.parse(localStorage.getItem(GEO_KEY)||'{}')||{}}catch(e){}
const cacheGeo=(key,value)=>{geoCache[key]=value;try{localStorage.setItem(GEO_KEY,JSON.stringify(geoCache))}catch(e){}return value};

// → the cached {lat,lng} or null (a cached miss), or undefined when the place was never looked up.
export const cachedGeocode=place=>{const key=place.toLowerCase();return Object.prototype.hasOwnProperty.call(geoCache,key)?geoCache[key]:undefined};
// → {lat,lng} or null when Photon finds nothing. Misses are cached too.
export async function geocode(place){
  const cached=cachedGeocode(place);
  if(cached!==undefined)return cached;
  const key=place.toLowerCase();
  const response=await fetch('https://photon.komoot.io/api/?q='+encodeURIComponent(place)+'&limit=1');
  if(!response.ok)throw new Error('Place lookup failed');
  const coordinates=(await response.json()).features?.[0]?.geometry?.coordinates;
  return cacheGeo(key,coordinates?{lat:coordinates[1],lng:coordinates[0]}:null);
}
// → {bounds,center,areaId}; areaId is the Overpass area id of the country's OSM relation.
export async function countryView(country){
  const key='country:'+country.trim().toLowerCase();
  if(geoCache[key]?.areaId)return geoCache[key];
  const response=await fetch('https://photon.komoot.io/api/?q='+encodeURIComponent(country)+'&limit=3&osm_tag=place%3Acountry');
  if(!response.ok)throw new Error('Country lookup failed');
  const features=(await response.json()).features||[];
  const feature=features.find(item=>item.properties?.type==='country')||features[0];
  const extent=feature?.properties?.extent,coordinates=feature?.geometry?.coordinates;
  const properties=feature?.properties||{},osmId=Number(properties.osm_id);
  const areaId=(/^r(?:elation)?$/i.test(String(properties.osm_type||''))&&Number.isSafeInteger(osmId)&&osmId>0)?osmId+3600000000:null;
  return cacheGeo(key,{bounds:Array.isArray(extent)&&extent.length===4?[[extent[3],extent[0]],[extent[1],extent[2]]]:null,center:Array.isArray(coordinates)?[coordinates[1],coordinates[0]]:null,areaId});
}

const OVERPASS_ENDPOINTS=['https://overpass-api.de/api/interpreter','https://overpass.openstreetmap.fr/api/interpreter'];
export const TOURISM_FILTER='["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park|aquarium|artwork|heritage|monument)$"]';
export const HISTORIC_FILTER='["historic"~"^(castle|monument|archaeological_site|fort|memorial|ruins)$"]';
// Runs an Overpass QL query, falling back to the next endpoint on network errors and 429/5xx.
// label names the search in error messages, e.g. 'Tourist highlights lookup'.
export async function overpass(query,{timeout,label,unavailable}){
  let lastError=null;
  for(const endpoint of OVERPASS_ENDPOINTS){
    let response;
    try{
      response=await fetch(endpoint,{
        method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},
        body:'data='+encodeURIComponent(query),
        signal:AbortSignal.timeout(timeout)
      });
    }catch(error){lastError=error}
    if(!response)continue;
    if(!response.ok){
      lastError=new Error(`${label} failed (HTTP ${response.status}).`);
      if([429,502,503,504].includes(response.status))continue;
      throw lastError;
    }
    try{return await response.json()}catch(error){lastError=error}
  }
  throw new Error(lastError?.message||unavailable);
}

// Wikipedia (photos, short descriptions, coordinates) and Wikivoyage (what to see and do,
// destinations). Free, no key. Results are cached in localStorage with a size cap, because
// they share the browser's storage quota with the trips themselves.
function cappedCache(key,maxChars){
  let data={};
  try{data=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch(e){}
  const persist=()=>{
    let json=JSON.stringify(data);
    // Oldest entries go first (object keys keep insertion order).
    for(const k of Object.keys(data)){if(json.length<=maxChars)break;delete data[k];json=JSON.stringify(data)}
    try{localStorage.setItem(key,json)}catch(e){}
  };
  return {has:k=>Object.prototype.hasOwnProperty.call(data,k),get:k=>data[k],set:(k,v)=>{delete data[k];data[k]=v;persist();return v}};
}
const summaryCache=cappedCache('wayfile:wiki:v1',400000),guideCache=cappedCache('wayfile:guide:v1',600000),
  photoCache=cappedCache('wayfile:photos:v1',300000),bannerCache=cappedCache('wayfile:banner:v1',40000),routeCache=cappedCache('wayfile:route:v3',60000);
const wikiKey=title=>String(title||'').trim().toLowerCase();
async function mediaWiki(base,params,label){
  const response=await fetch(base+'?'+new URLSearchParams({format:'json',formatversion:'2',origin:'*',...params}));
  if(!response.ok)throw new Error(`${label} failed (HTTP ${response.status}).`);
  return response.json();
}
const WIKIPEDIA='https://en.wikipedia.org/w/api.php',WIKIVOYAGE='https://en.wikivoyage.org/w/api.php',COMMONS='https://commons.wikimedia.org/w/api.php';

// Plain-text extracts keep the husks of pronunciation templates: "Sintra (, Portuguese: [ˈsĩtɾɐ] ), officially…".
const cleanExtract=text=>String(text||'').replace(/\s*\((?:[^()]*\[[^\]]*\][^()]*|\s*[,;][^()]*)\)/g,'').replace(/\s+([,.])/g,'$1').trim();
// Cached summary only, without a request: a summary, null (looked up, nothing found) or undefined.
export const cachedSummary=title=>summaryCache.has(wikiKey(title))?summaryCache.get(wikiKey(title)):undefined;
// Wikipedia articles by title → {title: {title, thumb, extract, url, lat, lon} | null}. Up to 20 per request.
export async function wikiSummaries(titles){
  const wanted=[...new Set(titles.map(title=>String(title||'').trim()).filter(title=>title&&!/[|#<>[\]{}]/.test(title)))];
  const missing=wanted.filter(title=>cachedSummary(title)===undefined);
  for(let i=0;i<missing.length;i+=20){
    const chunk=missing.slice(i,i+20);
    const data=await mediaWiki(WIKIPEDIA,{action:'query',prop:'pageimages|extracts|coordinates|pageprops|info',inprop:'url',exintro:'1',explaintext:'1',exsentences:'3',exlimit:'20',
      piprop:'thumbnail',pithumbsize:'640',ppprop:'disambiguation',redirects:'1',titles:chunk.join('|')},'Wikipedia lookup');
    const q=data.query||{},renamed=new Map([...(q.normalized||[]),...(q.redirects||[])].map(r=>[r.from,r.to]));
    chunk.forEach(title=>{
      let name=title;for(let n=0;n<3&&renamed.has(name);n++)name=renamed.get(name);
      const page=(q.pages||[]).find(candidate=>candidate.title===name);
      const found=page&&!page.missing&&!page.invalid&&!('disambiguation' in (page.pageprops||{}));
      summaryCache.set(wikiKey(title),found?{title:page.title,thumb:page.thumbnail?.source||'',extract:cleanExtract(page.extract).slice(0,700),url:page.fullurl||'',
        lat:page.coordinates?.[0]?.lat??null,lon:page.coordinates?.[0]?.lon??null}:null);
    });
  }
  return Object.fromEntries(wanted.map(title=>[title,cachedSummary(title)]));
}
// A place's Wikipedia summary; ambiguous names are retried as "name, country".
export async function placeSummary(name,country){
  const first=(await wikiSummaries([name]))[name];
  if(first||!country)return first||null;
  return (await wikiSummaries([`${name}, ${country}`]))[`${name}, ${country}`]||null;
}

// A Wikivoyage article's wikitext → {title, url, wikitext} or null. When the page is missing or is a
// disambiguation page, the best search hit for "name country" is used instead.
async function voyageArticle(page,country){
  const parse=async title=>{
    const data=await mediaWiki(WIKIVOYAGE,{action:'parse',page:title,prop:'wikitext',redirects:'1'},'Wikivoyage lookup');
    return data.parse?{title:data.parse.title,wikitext:data.parse.wikitext||''}:null;
  };
  let article=await parse(page);
  if(!article||/\{\{\s*disamb/i.test(article.wikitext)){
    const hits=(await mediaWiki(WIKIVOYAGE,{action:'query',list:'search',srsearch:[page,country].filter(Boolean).join(' '),srlimit:'1'},'Wikivoyage search')).query?.search||[];
    article=hits[0]?await parse(hits[0].title):null;
  }
  return article&&{...article,url:'https://en.wikivoyage.org/wiki/'+encodeURIComponent(article.title.replace(/ /g,'_'))};
}
// Parsed Wikivoyage guide for a place or country (kind: 'place' or 'country'), cached.
export async function voyageGuide(page,country,kind){
  const parse=kind==='country'?countryGuide:placeGuide,key=`${kind}|${wikiKey(page)}|${wikiKey(country)}`;
  if(guideCache.has(key))return guideCache.get(key);
  const article=await voyageArticle(page,country);
  return guideCache.set(key,article?{title:article.title,url:article.url,...parse(article.wikitext)}:null);
}

// Photos used in a Wikipedia article (they live on Wikimedia Commons), without flags, maps,
// coats of arms, icons and portraits. → [{thumb, large, page, title, artist, license}]
const NOT_A_PHOTO=/\b(map|flag|coat|bras[aã]o|logo|icon|locator|location|relief|diagram|plan|seal|emblem|signature)\b/i;
const tagless=html=>String(html||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
export async function placePhotos(title){
  const key=wikiKey(title);
  if(!key)return [];
  if(photoCache.has(key))return photoCache.get(key);
  const data=await mediaWiki(WIKIPEDIA,{action:'query',generator:'images',titles:title,gimlimit:'50',redirects:'1',prop:'imageinfo',
    iiprop:'url|mime|size|extmetadata',iiurlwidth:'1280',iiextmetadatafilter:'Artist|LicenseShortName|ObjectName'},'Wikipedia photos');
  const photos=(data.query?.pages||[]).map(page=>{
    const info=page.imageinfo?.[0],meta=info?.extmetadata||{};
    if(!info||!/^image\/(jpeg|png|webp)$/.test(info.mime)||info.width<800||info.height>info.width*1.05||NOT_A_PHOTO.test(page.title))return null;
    const name=page.title.replace(/^File:/,'').replace(/\.\w+$/,'').replace(/[_-]+/g,' ');
    return {thumb:info.thumburl.replace(/\/\d+px-/,'/400px-'),large:info.thumburl,page:info.descriptionurl,title:tagless(meta.ObjectName?.value)||name,
      artist:tagless(meta.Artist?.value).slice(0,120),license:tagless(meta.LicenseShortName?.value)};
  }).filter(Boolean).slice(0,24);
  return photoCache.set(key,photos);
}

// Driving distance and time from the public OSRM demo server (light use only, so results are cached).
// → {km, hours} or null when there is no road route; throws on network errors. OSRM routes from the
// nearest road it can reach, so an island destination gets snapped to the mainland coast (Funchal:
// 871 km away; Rangitoto Island: 6 km, onto the North Shore), so snappedOff decides there's no road.
export async function roadRoute(a,b){
  const key=[a.lat,a.lng,b.lat,b.lng].map(n=>n.toFixed(3)).join(',');
  if(routeCache.has(key))return routeCache.get(key);
  const response=await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`,{signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>null);
  if(data?.code==='NoRoute'||snappedOff(data?.waypoints||[],straightKm(a,b)))return routeCache.set(key,null);
  if(!response.ok||data?.code!=='Ok'||!data.routes?.[0])throw new Error(`Road route lookup failed (HTTP ${response.status}).`);
  return routeCache.set(key,{km:Math.round(data.routes[0].distance/1000),hours:Math.round(data.routes[0].duration/360)/10});
}

// A Wikivoyage page's banner, the wide panorama at the top of its article ({{pagebanner|File.jpg}}),
// for the trip header and trip cards. → {url, page, artist, license} or null; the credit must be shown.
export const cachedBanner=title=>bannerCache.has(wikiKey(title))?bannerCache.get(wikiKey(title)):undefined;
export async function voyageBanner(title){
  const key=wikiKey(title);
  if(!key)return null;
  if(bannerCache.has(key))return bannerCache.get(key);
  const page=await mediaWiki(WIKIVOYAGE,{action:'parse',page:title,prop:'wikitext',section:'0',redirects:'1'},'Wikivoyage banner');
  const file=page.parse?.wikitext?.match(/\{\{\s*pagebanner\s*\|\s*([^|}\n]+\.(?:jpe?g|png|webp))/i)?.[1]?.trim();
  if(!file)return bannerCache.set(key,null);
  const data=await mediaWiki(COMMONS,{action:'query',prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'1600',iiextmetadatafilter:'Artist|LicenseShortName',
    titles:'File:'+file.replace(/^(?:File|Image):/i,'')},'Wikimedia Commons');
  const info=data.query?.pages?.[0]?.imageinfo?.[0],meta=info?.extmetadata||{};
  return bannerCache.set(key,info?{url:info.thumburl||info.url,page:info.descriptionurl,artist:tagless(meta.Artist?.value).slice(0,80),license:tagless(meta.LicenseShortName?.value)}:null);
}

// Exchange rates per euro: the European Central Bank's daily rates from Frankfurter, else
// open.er-api.com (both free, no key). Cached for 12 hours; an older cache is still used offline.
// → {rates:{EUR:1, USD:…}, date:'YYYY-MM-DD', source}
const RATES_KEY='wayfile:rates:v1',RATES_FRESH=12*3600000;
export const cachedRates=()=>{try{return JSON.parse(localStorage.getItem(RATES_KEY))||null}catch(e){return null}};
export const ratesFresh=cached=>Boolean(cached?.fetchedAt&&Date.now()-cached.fetchedAt<RATES_FRESH);
export async function exchangeRates(){
  const cached=cachedRates();
  if(ratesFresh(cached))return cached;
  const sources=[
    ['https://api.frankfurter.dev/v1/latest?base=EUR',data=>data.rates&&{rates:data.rates,date:data.date,source:'European Central Bank via Frankfurter'}],
    ['https://open.er-api.com/v6/latest/EUR',data=>data.result==='success'&&data.rates&&{rates:data.rates,date:iso(new Date(data.time_last_update_unix*1000)),source:'ExchangeRate-API'}],
  ];
  for(const [address,read] of sources){
    try{
      const response=await fetch(address,{signal:AbortSignal.timeout(10000)});
      const found=response.ok&&read(await response.json());
      if(!found)continue;
      const result={...found,rates:{...found.rates,EUR:1},fetchedAt:Date.now()};
      try{localStorage.setItem(RATES_KEY,JSON.stringify(result))}catch(e){}
      return result;
    }catch(error){console.error(error)}
  }
  if(cached)return cached;
  throw new Error('Could not load exchange rates. Prices in other currencies are not converted.');
}

// A web page's HTML, read by the Python launcher (serve.py /api/page), because the browser can't read
// other sites itself. → {url (after redirects), html}
export async function fetchPage(address){
  // Only the Python launcher on this computer can read other sites; the installed app (GitHub Pages) can't.
  if(!['127.0.0.1','localhost'].includes(location.hostname))throw new Error('Reading web pages only works in TripyPlan on your computer, started with “Start TripyPlan (Python).cmd”. Here, open the page, copy its text and paste it instead.');
  let response;
  try{response=await fetch('/api/page?url='+encodeURIComponent(address),{headers:{'X-TripyPlan':'page'},signal:AbortSignal.timeout(25000)})}
  catch(error){throw new Error('Could not reach the TripyPlan launcher. Is its window still open?')}
  const data=await response.json().catch(()=>null);
  if(!data)throw new Error('Reading web pages needs the Python launcher: start TripyPlan with “Start TripyPlan (Python).cmd”.');
  if(!response.ok)throw new Error(data.error||`Could not read the page (HTTP ${response.status}).`);
  return data;
}
