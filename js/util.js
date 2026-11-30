// Pure helpers shared across the app. No DOM state, no app state.
export const $=s=>document.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const uid=()=>Math.random().toString(36).slice(2,9);
export const plural=(n,word,many=word+'s')=>n===1?word:many;

// Dates are 'YYYY-MM-DD' strings in local time. Never use toISOString(): it shifts days across timezones.
export const D=d=>new Date(d+'T00:00');
export const fmt=(d,o)=>D(d).toLocaleDateString(undefined,o||{weekday:'short',month:'short',day:'numeric'});
export const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
export function validCalendarDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;
  const date=D(value);
  return !Number.isNaN(date.getTime())&&iso(date)===value;
}
export const byTime=(a,b)=>(a.time||'99').localeCompare(b.time||'99');
export const byDateTime=(a,b)=>(a.date||'').localeCompare(b.date||'')||byTime(a,b);

export const url=u=>/^https?:\/\//i.test(u)?u:'https://'+u;
export const host=u=>{try{return new URL(url(u)).hostname.replace(/^www\./,'')}catch(e){return 'Open link'}};
export const mapsSearch=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
export function normalizedPlace(place){return String(place||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()}
export const filename=t=>(t.name||'trip').trim().replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'trip';
export function fileSize(size){
  if(size<1024)return `${size} B`;
  if(size<1024*1024)return `${(size/1024).toFixed(1)} KB`;
  return `${(size/(1024*1024)).toFixed(1)} MB`;
}
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function downloadBlob(blob,name){
  const href=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=href;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}
