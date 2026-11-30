// "Send to another device" (a trip's ⋯ menu) and "Import a trip" (the trips page): moving a whole trip,
// files included, between the computer and the phone app as one trip file (tripfile.js).
import {readAttachment,storeAttachments} from '../attachments.js';
import {packTrip,tripFileName,unpackTrip} from '../tripfile.js';
import {commit,S,save,trip} from '../store.js';
import {$,downloadBlob} from '../util.js';
import {render} from './app.js';

const toBase64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
const fromBase64=(data,type)=>{const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));return new Blob([bytes],{type:type||'application/octet-stream'})};

export async function sendTrip(){
  const t=trip();
  if(!t)return;
  const attached=t.items.flatMap(item=>item.attachments||[]),files=[],missing=[];
  for(const file of attached){
    try{const record=await readAttachment(file.id);if(record?.blob)files.push({id:file.id,name:file.name,type:file.type,size:file.size,data:await toBase64(record.blob)});else missing.push(file.name)}
    catch(e){missing.push(file.name)}
  }
  const name=tripFileName(t),blob=new Blob([JSON.stringify(packTrip(t,S.categories,files))],{type:'application/json'});
  // On a phone, the share sheet sends it straight to email, Drive, WhatsApp…; elsewhere it downloads.
  const shareable=new File([blob],name,{type:'application/json'});
  if(navigator.canShare?.({files:[shareable]})&&matchMedia('(pointer:coarse)').matches){
    try{await navigator.share({files:[shareable],title:t.name});return}catch(e){if(e.name==='AbortError')return}
  }
  downloadBlob(blob,name);
  alert(`Saved “${name}”${files.length?` with ${files.length} attached ${files.length===1?'file':'files'}`:''}.\n\nSend it to your phone (email it to yourself, or put it in Google Drive or WhatsApp), then in the TripyPlan app tap “Import a trip” and choose it.${missing.length?`\n\nThese files couldn't be read and are left out: ${missing.join(', ')}.`:''}`);
}

export function chooseTripFile(){const input=$('#tripFile');if(input){input.value='';input.click()}}
export async function importTripFile(file){
  try{
    const {trip:imported,files,newCategories}=unpackTrip(await file.text(),S.person,S.categories);
    if(files.length)await storeAttachments(files.map(({data,...rest})=>({...rest,blob:fromBase64(data,rest.type)})));
    if(!commit(()=>{S.categories.push(...newCategories);S.trips.push(imported);S.cur=imported.id;S.tab='days'})){
      storeAttachments([],files.map(f=>f.id)).catch(()=>{});
      throw new Error('Browser storage may be full.');
    }
    save();render();
  }catch(error){alert(`Could not import this trip. ${error.message||''}`)}
}
