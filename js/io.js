// CSV/Excel import and export. The row-shaping functions are pure; the file
// functions at the bottom touch the browser (FileReader, downloads, SheetJS global).
import {BOOKED_OPTIONS,BUILTIN_TYPES,bookedOf,CONFIRMED_OPTIONS,confirmedOf,countryOf,findTypeByLabel,parseStatus,typeOf} from './model.js';
import {byDateTime,downloadBlob,filename,iso,uid,validCalendarDate} from './util.js';

// One column layout for both formats. parseImportRows' aliases must keep accepting these headers.
// categories: the user's category list (S.categories), so labels export by name.
const statusLabel=(value,options)=>options.find(([key])=>key===value)[1];
export const exportRows=(t,categories=BUILTIN_TYPES)=>[
  ['Trip','Start date','End date','Category','Title','Date','Time','Location','Country','Confirmed','Booked','Web page','Booking reference','Notes','Until','Day trip'],
  ...[...t.items].sort(byDateTime).map(i=>[
    t.name,t.start||'',t.end||'',typeOf(i,categories).label,i.title||'',i.date||'',i.time||'',i.where||'',i.where?countryOf(i,t):'',
    statusLabel(confirmedOf(i),CONFIRMED_OPTIONS),statusLabel(bookedOf(i),BOOKED_OPTIONS),i.url||'',i.ref||'',i.note||'',
    i.endDate||'',i.dayTrip===true?'Yes':i.dayTrip===false?'No':''
  ])
];
// Cells starting with = + @ - get a leading ' so spreadsheet apps don't run them as formulas.
export function toCsv(rows){
  return rows.map(row=>row.map(value=>{
    const text=String(value??'');
    const safe=/^[\s]*[=+@-]/.test(text)?"'"+text:text;
    return '"'+safe.replace(/"/g,'""')+'"';
  }).join(',')).join('\r\n');
}
export function parseCsv(text){
  const rows=[];let row=[],field='',quoted=false;
  text=String(text||'').replace(/^﻿/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'&&text[i+1]==='"'){field+='"';i++}
      else if(c==='"')quoted=false;
      else field+=c;
    }else if(c==='"'&&!field)quoted=true;
    else if(c===','){row.push(field);field=''}
    else if(c==='\r'||c==='\n'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      row.push(field);field='';
      if(row.some(value=>value.trim()))rows.push(row);
      row=[];
    }else field+=c;
  }
  if(quoted)throw new Error('CSV contains an unclosed quoted field.');
  if(field||row.length){row.push(field);if(row.some(value=>value.trim()))rows.push(row)}
  return rows;
}
export function importDate(value){
  if(value instanceof Date)return Number.isNaN(value.getTime())?'':iso(value);
  if(typeof value==='number'&&Number.isFinite(value)&&globalThis.XLSX){
    const parts=XLSX.SSF.parse_date_code(value);
    if(parts?.y&&parts.m&&parts.d)return `${parts.y}-${String(parts.m).padStart(2,'0')}-${String(parts.d).padStart(2,'0')}`;
  }
  const text=String(value??'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(text))return validCalendarDate(text)?text:'';
  if(!text)return '';
  const parsed=new Date(text);
  return Number.isNaN(parsed.getTime())?'':iso(parsed);
}
const PLACE_HEADERS=['place','places','destination','stop','attraction','city','town','poi'];
const ALIASES={
  type:['type','category'],
  title:['title','name',...PLACE_HEADERS],
  date:['date','visitdate','day','planneddate'],
  time:['time','starttime'],
  where:['location','addressorplace','address','where','addressplace'],
  country:['country'],
  confirmed:['confirmed'],
  booked:['booked'],
  url:['webpage','url','link','website'],
  ref:['bookingreference','bookingref','ref','reference'],
  note:['notes','note','description','details'],
  // "Until" is an item's own end (arrival, check-out, last day); "End date" is the trip's, so it isn't an alias.
  until:['until','checkout','arrives','arrival','lastday'],
  dayTrip:['daytrip']
};
// rows: array of arrays, first row usually headers. Returns {items, skipped}.
// A single unlabeled column is treated as a list of titles, and a sheet with a Location
// column but no title column uses the location as the title. Rows without a type become
// Places when the title column is place-like (or assumePlaces), otherwise Tips; such
// Places (and old exports' "Location" type) are mapped by their title if they have no location.
export function parseImportRows(rows,assumePlaces=false,categories=BUILTIN_TYPES){
  if(!rows.length)throw new Error('The spreadsheet is empty.');
  const normalize=value=>String(value??'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
  const headers=rows[0].map(normalize);
  const col=key=>headers.findIndex(header=>ALIASES[key].includes(header));
  let titleCol=col('title'),dataRows=rows.slice(1);
  const hasHeader=Object.values(ALIASES).flat().some(alias=>headers.includes(alias));
  if(titleCol<0&&!hasHeader){
    const nonemptyColumns=headers.map((_,index)=>rows.some(row=>String(row[index]??'').trim()));
    if(nonemptyColumns.filter(Boolean).length===1){
      titleCol=nonemptyColumns.findIndex(Boolean);
      dataRows=rows;
    }
  }
  const typeCol=col('type'),dateCol=col('date'),timeCol=col('time'),whereCol=col('where'),urlCol=col('url'),refCol=col('ref'),noteCol=col('note'),countryCol=col('country'),confirmedCol=col('confirmed'),bookedCol=col('booked'),untilCol=col('until'),dayTripCol=col('dayTrip');
  if(titleCol<0&&whereCol>=0)titleCol=whereCol;
  if(titleCol<0)throw new Error('The spreadsheet needs a Title, Name, Place, Location, or Destination column.');
  const isPlaceColumn=PLACE_HEADERS.includes(headers[titleCol])||titleCol===whereCol;
  const items=[];
  let skipped=0;
  dataRows.forEach(row=>{
    const get=index=>index<0?'':String(row[index]??'').trim().replace(/^'(?=[=+@-])/,'');
    const title=get(titleCol);
    if(!title){skipped++;return}
    const rawType=get(typeCol).toLowerCase();
    const knownType=rawType==='location'?null:findTypeByLabel(rawType,categories)?.key;
    const inferredPlace=!knownType&&(rawType==='location'||isPlaceColumn||assumePlaces);
    const date=importDate(row[dateCol]),until=untilCol<0?'':importDate(row[untilCol]),dayTrip=get(dayTripCol).toLowerCase();
    const time=get(timeCol),confirmed=parseStatus(get(confirmedCol),CONFIRMED_OPTIONS),booked=parseStatus(get(bookedCol),BOOKED_OPTIONS);
    items.push({id:uid(),type:knownType||(inferredPlace?'place':'tip'),title,date,
      time:/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)?time:'',where:get(whereCol)||(inferredPlace?title:''),url:get(urlCol),ref:get(refCol),note:get(noteCol),
      ...(get(countryCol)?{country:get(countryCol)}:{}),...(confirmed?{confirmed}:{}),...(booked?{booked}:{}),
      ...(date&&until>date?{endDate:until}:{}),...(['yes','no'].includes(dayTrip)?{dayTrip:dayTrip==='yes'}:{})});
  });
  return {items,skipped};
}

export function exportCsv(t,categories){
  downloadBlob(new Blob(['﻿',toCsv(exportRows(t,categories))],{type:'text/csv;charset=utf-8'}),filename(t)+'.csv');
}
export function exportXlsx(t,categories){
  if(!window.XLSX){alert('Excel export could not load. Check your internet connection and try again.');return}
  const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(exportRows(t,categories)),'Trip plan');
  XLSX.writeFile(book,filename(t)+'.xlsx');
}
const readFile=(file,as)=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(new Error(`Could not read the ${as==='text'?'CSV':'Excel'} file.`));
  if(as==='text')reader.readAsText(file);else reader.readAsArrayBuffer(file);
});
// Resolves to {items, skipped}; rejects with a user-readable message.
export async function readImportFile(file,kind,categories){
  if(kind==='csv')return parseImportRows(parseCsv(await readFile(file,'text')),false,categories);
  if(!window.XLSX)throw new Error('Excel import could not load. Check your internet connection and try again.');
  const workbook=XLSX.read(await readFile(file,'buffer'),{type:'array',cellDates:true});
  const sheet=workbook.Sheets[workbook.SheetNames[0]];
  if(!sheet)throw new Error('The Excel workbook does not contain a readable worksheet.');
  return parseImportRows(XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:true}),true,categories);
}
