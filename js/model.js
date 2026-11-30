// Trip/item shapes and the rules about them. Pure: no DOM, no storage.
import {normalizedPlace,uid} from './util.js';

// Categories ("types"). The user's list lives in S.categories, is shared by every trip and
// starts as these defaults; any category can be deleted, and "Add category…" adds new ones.
// color is any CSS color value.
export const BUILTIN_TYPES=[
  {key:'ticket',label:'Ticket',color:'var(--t-ticket)'},
  {key:'stay',label:'Stay',color:'var(--t-stay)'},
  {key:'place',label:'Place',color:'var(--t-place)'},
  {key:'activity',label:'Activity',color:'var(--t-activity)'},
  {key:'link',label:'Link',color:'var(--t-link)'},
  {key:'tip',label:'Tip',color:'var(--t-tip)'},
  {key:'other',label:'Other',color:'var(--t-other)'},
];
const CATEGORY_COLORS=['#2f7d32','#8a5a00','#3557c6','#8e3fb0','#b23a2c','#00798a','#6d4c41','#9e2a5e'];
const UNCATEGORIZED={key:'',label:'Uncategorized',color:'var(--t-other)'};
// Unknown keys (a deleted category) show as Other, or Uncategorized if Other was deleted too.
export const typeOf=(item,list=BUILTIN_TYPES)=>list.find(type=>type.key===item.type)||list.find(type=>type.key==='other')||UNCATEGORIZED;
export const findTypeByLabel=(label,list=BUILTIN_TYPES)=>{const wanted=String(label||'').trim().toLowerCase();return list.find(type=>type.key===wanted||type.label.toLowerCase()===wanted)};
export const newCategory=(label,list=[])=>({key:'c-'+uid(),label:label.trim(),color:CATEGORY_COLORS[list.filter(type=>type.key.startsWith('c-')).length%CATEGORY_COLORS.length]});
export const missingDefaults=list=>BUILTIN_TYPES.filter(type=>!list.some(existing=>existing.key===type.key));
export const pluralLabel=label=>/[^aeiou]y$/i.test(label)?label.slice(0,-1)+'ies':label+'s';

// Trip profile: who is travelling and what they like, used to write the chatbot question.
// Stored as trip.profile; older trips have none, so always read it through profileOf.
export const TRAVELERS=[['','Not set'],['solo','Solo'],['couple','Couple'],['family','Family with kids'],['friends','Friends'],['group','Group']];
export const PACES=[['','Not set'],['relaxed','Relaxed'],['balanced','Balanced'],['packed','Packed']];
export const BUDGETS=[['','Not set'],['budget','Budget'],['mid','Mid-range'],['luxury','Luxury']];
export const TRANSPORT=[['','Not set'],['car','Rental car'],['public','Public transport'],['mix','Mix of both']];
export const INTERESTS=['Beach','Hiking','Nature','Relaxing','Culture & history','Museums','Food & wine','Nightlife','Shopping','Big cities','Small towns & villages','Road trip','Adventure sports','Photography','Kid-friendly'];
const optionOf=(options,value)=>options.some(([key])=>key===value)?value:'';
export const profileOf=t=>{
  const p=t?.profile||{},people=Number.parseInt(p.people,10);
  return {travelers:optionOf(TRAVELERS,p.travelers),people:people>0&&people<100?people:'',ages:String(p.ages||'').trim(),pace:optionOf(PACES,p.pace),
    budget:optionOf(BUDGETS,p.budget),transport:optionOf(TRANSPORT,p.transport),interests:Array.isArray(p.interests)?p.interests.filter(i=>typeof i==='string'&&i.trim()):[],notes:String(p.notes||'').trim()};
};
export const optionLabel=(options,value)=>value?options.find(([key])=>key===value)?.[1]||'':'';

// Status. Missing values (older items) read as the defaults: not confirmed, booking N/A.
export const CONFIRMED_OPTIONS=[['yes','Yes'],['no','No']];
export const BOOKED_OPTIONS=[['yes','Yes'],['no','No'],['na','N/A']];
export const confirmedOf=item=>item.confirmed==='yes'?'yes':'no';
export const bookedOf=item=>['yes','no'].includes(item.booked)?item.booked:'na';
// Spreadsheet text → status value; '' when unrecognised.
export function parseStatus(value,options){
  const text=String(value??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
  const synonyms={y:'yes',true:'yes',1:'yes',n:'no',false:'no',0:'no',notapplicable:'na'};
  const key=synonyms[text]||text;
  return options.some(([value])=>value===key)?key:'';
}

export const allowedAttachment=/\.(pdf|docx?|rtf|odt|xlsx?|xlsm|xlsb|ods|csv|png|jpe?g|gif|webp|bmp|tiff?|heic|heif|avif|svg)$/i;
export const attachmentsOf=item=>Array.isArray(item.attachments)?item.attachments.filter(file=>file&&file.id&&file.name):[];
export const attachmentIds=items=>items.flatMap(item=>(item.attachments||[]).map(file=>file.id));

// The item's location is its `where` field: the place name it is mapped by, searched within
// its country. item.country is only stored when it differs from the trip's country.
export const countryOf=(item,t)=>item.country?.trim()||t?.country?.trim()||'';
export const countryOverride=(country,t)=>normalizedPlace(country)===normalizedPlace(t?.country)?'':String(country||'').trim();

// A bucket-list place is a Place with no date; dragging it onto a day schedules it.
export const isBucketItem=item=>item.type==='place'&&!item.date&&Boolean(item.title?.trim());

export function placeItem({title,where,note='',coords}){
  return {id:uid(),type:'place',title,date:'',time:'',where:where||title,url:'',ref:'',note,...(coords?{coords}:{})};
}

// Older data had a separate Location type whose title was the place name. Those become
// Places, keeping the title as their location when they had no address.
export function migrateTrips(trips){
  trips.forEach(t=>(t.items||[]).forEach(item=>{
    if(item.type!=='location')return;
    item.type='place';
    if(!item.where?.trim())item.where=item.title||'';
  }));
  return trips;
}
