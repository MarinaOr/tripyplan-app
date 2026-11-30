// Attachment files live as blobs in IndexedDB; items only keep {id,name,type,size}.
import {S} from './store.js';
import {attachmentIds} from './model.js';
import {downloadBlob} from './util.js';

const ATTACHMENT_DB='wayfile:attachments:v1';
let dbPromise=null;

function db(){
  if(!('indexedDB' in window))return Promise.reject(new Error('This browser does not support local file storage.'));
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(ATTACHMENT_DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('files',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error('Could not open local file storage.'));
    request.onblocked=()=>reject(new Error('Local file storage is busy. Close other TripyPlan tabs and try again.'));
  });
  return dbPromise;
}
export function storeAttachments(records=[],removeIds=[]){
  return db().then(db=>new Promise((resolve,reject)=>{
    const transaction=db.transaction('files','readwrite'),store=transaction.objectStore('files');
    records.forEach(record=>store.put(record));
    removeIds.forEach(id=>store.delete(id));
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error||new Error('Could not update local file storage.'));
    transaction.onabort=()=>reject(transaction.error||new Error('Local file storage update was cancelled.'));
  }));
}
// The stored record {id, name, type, size, blob}, or null.
export const readAttachment=id=>getAttachment(id);
function getAttachment(id){
  return db().then(db=>new Promise((resolve,reject)=>{
    const request=db.transaction('files','readonly').objectStore('files').get(id);
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error||new Error('Could not read the attachment.'));
  }));
}
export async function downloadAttachment(id){
  const record=await getAttachment(id);
  if(!record)throw new Error('The attachment file could not be found in local storage.');
  downloadBlob(record.blob,record.name||'attachment');
}
// Delete the given blobs unless some item in any trip still references them.
export async function removeUnusedAttachments(ids){
  const referenced=new Set(attachmentIds(S.trips.flatMap(t=>t.items)));
  const unused=[...new Set(ids)].filter(id=>id&&!referenced.has(id));
  if(unused.length)await storeAttachments([],unused);
}
// Fire-and-forget cleanup after a delete/edit has already been saved.
// failMessage is shown to the user, e.g. 'Trip deleted, but its files could not be cleaned up'.
export function cleanUpAttachments(ids,failMessage){
  removeUnusedAttachments(ids).catch(error=>{console.error('Could not clean up attachments.',error);alert(`${failMessage}: ${error.message}`)});
}
