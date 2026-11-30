// A whole trip as one file, to move it to another device (the phone app keeps its own trips): every
// field the trip has (journeys, stays, trip details, options, the chatbot plan), the custom categories
// its items use, and its attached files as base64. Unlike CSV/Excel, nothing is lost. Pure.
import {BUILTIN_TYPES} from './model.js';
import {uid} from './util.js';

export const FORMAT='tripyplan-trip';
const VERSION=1;

// files: [{id, name, type, size, data}] (data: base64), read from local storage by the caller.
export function packTrip(t,categories,files=[],now=new Date()){
  const {owner,...trip}=t;
  const used=new Set(t.items.map(item=>item.type));
  return {format:FORMAT,version:VERSION,exportedAt:now.toISOString(),trip,
    categories:categories.filter(type=>used.has(type.key)&&!BUILTIN_TYPES.some(builtin=>builtin.key===type.key)),files};
}

// The file's text → {trip, files, newCategories} for the person importing it. The trip and its files get
// new ids (the copy is independent of the original), its categories are matched by name to the ones here
// (added when missing), and items whose category isn't known anywhere become Other.
export function unpackTrip(text,owner,categories){
  let data;
  try{data=JSON.parse(text)}catch(e){throw new Error('This isn’t a TripyPlan trip file. Choose the file saved with “Send to another device”.')}
  if(data?.format!==FORMAT||!data.trip||!Array.isArray(data.trip.items))throw new Error('This isn’t a TripyPlan trip file. Choose the file saved with “Send to another device”.');
  if(data.version>VERSION)throw new Error('This trip was saved by a newer TripyPlan. Update the app (reload it while online) and try again.');
  const newCategories=[],keyFor=new Map();
  (Array.isArray(data.categories)?data.categories:[]).forEach(type=>{
    if(!type?.key||!type.label)return;
    const label=String(type.label).trim().toLowerCase();
    const here=[...categories,...newCategories].find(existing=>existing.key===type.key||existing.label.trim().toLowerCase()===label);
    if(here){keyFor.set(type.key,here.key);return}
    const added={key:type.key,label:String(type.label).slice(0,40),color:String(type.color||'#64748b')};
    newCategories.push(added);keyFor.set(type.key,added.key);
  });
  const known=new Set([...categories,...newCategories].map(type=>type.key));
  const fileId=new Map((Array.isArray(data.files)?data.files:[]).map(file=>[file.id,'f-'+uid()+uid()]));
  const trip=structuredClone(data.trip);
  delete trip.owner;
  trip.id=uid();trip.owner=owner;
  trip.items.forEach(item=>{
    const type=keyFor.get(item.type)||item.type;
    item.type=known.has(type)?type:'other';
    if(Array.isArray(item.attachments))item.attachments=item.attachments.filter(file=>fileId.has(file.id)).map(file=>({...file,id:fileId.get(file.id)}));
  });
  const files=(data.files||[]).filter(file=>file?.data&&fileId.has(file.id)).map(file=>({...file,id:fileId.get(file.id)}));
  return {trip,files,newCategories};
}
// "New Zealand" → "new-zealand.tripyplan.json" (the .json ending lets phones pick it in the file chooser).
export const tripFileName=t=>`${(t.name||'trip').trim().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').toLowerCase()||'trip'}.tripyplan.json`;
