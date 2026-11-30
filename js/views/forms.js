// Modal forms on the shared <dialog id="dlg">. Form buttons with data-act
// (close, delItem, duplicateItem, delTrip) are handled in actions.js and read
// the item being edited from #f's data-id. "close" closes whichever dialog it is in.
import {cleanUpAttachments,storeAttachments} from '../attachments.js';
import {allowedAttachment,attachmentsOf,BOOKED_OPTIONS,bookedOf,BUDGETS,CONFIRMED_OPTIONS,confirmedOf,countryOf,countryOverride,findTypeByLabel,INTERESTS,newCategory,PACES,profileOf,TRANSPORT,TRAVELERS} from '../model.js';
import {placeQuery} from '../itinerary.js';
import {geocode} from '../services.js';
import {commit,S,trip,types} from '../store.js';
import {$,esc,fileSize,normalizedPlace,uid} from '../util.js';
import {render} from './app.js';

// id: 'dlg' for forms, 'dlg-categories' for the category manager, which can open on top of a form.
export function dialog(html,id='dlg'){const d=$('#'+id);d.innerHTML=html;if(!d.open)d.showModal();return d}
export const closeDialog=()=>$('#dlg').close();
// Dialog layout: a fixed header (title, ✕) and footer (actions) around a scrolling body,
// so closing and saving never need scrolling, however long the content is. title is trusted HTML.
export const sheet=({tag='form',id,title,body,actions})=>`<${tag} id="${id}" class="sheet"><header class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button></header><div class="sheet-body">${body}</div><footer class="acts sheet-foot">${actions}</footer></${tag}>`;

const ADD_CATEGORY='__add';
const typeOption=(type,selected)=>`<option value="${esc(type.key)}" ${selected?'selected':''}>${esc(type.label)}</option>`;
const categoryOptions=selected=>types().map(type=>typeOption(type,selected===type.key)).join('')+`<option value="${ADD_CATEGORY}">+ Add category…</option>`;
// The open item form's Category menu, rebuilt after categories are added or deleted elsewhere.
// A deleted category's items moved to Other, so the menu follows.
export function refreshCategoryOptions(){
  const select=$('#item-type');
  if(!select)return;
  const keys=types().map(type=>type.key),value=keys.includes(select.value)?select.value:keys.includes('other')?'other':keys[0];
  select.innerHTML=categoryOptions(value);
}
const statusSelect=(name,label,options,value)=>`<select id="item-${name}" name="${name}" aria-label="${label}">${options.map(([key,text])=>`<option value="${key}" ${key===value?'selected':''}>${label}: ${text}</option>`).join('')}</select>`;
// "Until" means a different thing per category; empty means the same day.
const untilLabel=type=>({stay:'Check-out',ticket:'Arrives',place:'Last day'})[type]||'Until';
// A Place's overnight choice: automatic (no flag), a day trip from the base, or a night here.
const OVERNIGHT=[['','Automatic'],['yes','Day trip from my base'],['no','I sleep here']];
const overnightOf=it=>it.dayTrip===true?'yes':it.dayTrip===false?'no':'';
const searchedWithin=country=>country?`Searched on the map within ${country}.`:'Add a country to search the location within it.';

// it: an existing item (has id), or a draft for a new one. Draft-only flags:
// duplicate (form title), planDateRequired (date is required: "Add to plan").
export function itemForm(it){
  it=it||{};const t=trip(),locationNames=[...new Set(t.items.map(item=>item.where?.trim()).filter(Boolean))];
  const planDateRequired=Boolean(it.planDateRequired);
  const existingAttachments=attachmentsOf(it);
  const removedAttachments=new Set(),pendingFiles=[];
  dialog(sheet({id:'f',title:it.id?'Edit item':it.duplicate?'Duplicate item':planDateRequired?'Add to plan':'Save to wallet',body:`
  <div class="row"><div><label for="item-type">Category <button type="button" class="link-btn" data-act="manageCategories">Manage</button></label><select id="item-type" name="type">${categoryOptions(it.type)}</select></div>
  <div style="flex-grow:2"><label for="item-title">Title</label><input id="item-title" name="title" required value="${esc(it.title)}" placeholder="Flight CPH → LIS, Hotel, Pastéis de Belém…"></div></div>
  <div class="row"><div><label for="item-date">${planDateRequired?'Plan date':'Date'}</label><input id="item-date" type="date" name="date" value="${esc(it.date)}" min="${t.start||''}" ${planDateRequired?'required':''}></div><div class="narrow"><label for="item-time">Time</label><input id="item-time" type="time" name="time" value="${esc(it.time)}"></div>
  <div class="narrow"><label for="item-until" id="until-label">${untilLabel(it.type)}</label><input id="item-until" type="date" name="endDate" value="${esc(it.endDate)}" title="Leave empty if it's the same day"></div>
  <fieldset class="status-fields"><legend>Status</legend><div class="row">${statusSelect('confirmed','Confirmed',CONFIRMED_OPTIONS,confirmedOf(it))}${statusSelect('booked','Booked',BOOKED_OPTIONS,bookedOf(it))}</div></fieldset></div>
  <div class="row"><div style="flex-grow:3"><label for="item-where">Location</label><input id="item-where" name="where" list="locationNames" value="${esc(it.where)}" placeholder="Exact place name, e.g. Sintra" autocomplete="off"><datalist id="locationNames">${locationNames.map(name=>`<option value="${esc(name)}">`).join('')}</datalist></div>
  <div style="flex-grow:2"><label for="item-country">Country</label><input id="item-country" name="country" value="${esc(countryOf(it,t))}" placeholder="Country" autocomplete="country-name"></div></div>
  <p id="where-check" class="field-note" role="status">${esc(searchedWithin(countryOf(it,t)))}</p>
  <div id="overnight-field" ${it.type==='place'?'':'hidden'}><label for="item-daytrip">Overnight</label><select id="item-daytrip" name="dayTrip">${OVERNIGHT.map(([value,text])=>`<option value="${value}" ${overnightOf(it)===value?'selected':''}>${text}</option>`).join('')}</select>
  <p class="field-note">Automatic spots day trips: a place you visit and come back from the same day, or one inside a stay elsewhere.</p></div>
  <div class="row"><div><label for="item-url">Web page</label><input id="item-url" name="url" value="${esc(it.url)}" placeholder="https://"></div><div><label for="item-ref">Booking ref, seat, code</label><input id="item-ref" name="ref" value="${esc(it.ref)}"></div></div>
  <label for="item-note">Notes</label><textarea id="item-note" name="note" rows="2">${esc(it.note)}</textarea>
  <label for="item-files">Attachments <span class="mut">· PDF, Word, Excel, CSV or images</span></label><input id="item-files" type="file" multiple accept=".pdf,.doc,.docx,.rtf,.odt,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.svg,image/*"><div id="attachment-list" class="attachment-list"></div>`,
  actions:`${it.id?'<button type="button" class="ghost btn del" data-act="delItem">Delete</button><button type="button" class="ghost btn" data-act="duplicateItem">Duplicate</button>':''}<button type="button" class="ghost btn push" data-act="close">Cancel</button><button class="btn">Save</button>`}));
  const form=$('#f');
  form.dataset.id=it.id||'';

  const renderAttachments=()=>{
    const saved=existingAttachments.filter(file=>!removedAttachments.has(file.id)).map(file=>`<div class="attachment-row"><button type="button" data-act="downloadAttachment" data-attachment-id="${esc(file.id)}">${esc(file.name)} <span class="mut">(${fileSize(file.size||0)})</span></button><button type="button" data-remove-attachment="${esc(file.id)}" aria-label="Remove ${esc(file.name)}">Remove</button></div>`).join('');
    const pending=pendingFiles.map((file,index)=>`<div class="attachment-row"><span>${esc(file.name)} <span class="mut">(${fileSize(file.size)})</span></span><button type="button" data-remove-pending="${index}" aria-label="Remove ${esc(file.name)}">Remove</button></div>`).join('');
    $('#attachment-list').innerHTML=saved+pending||'<div class="mut">No files attached.</div>';
  };
  renderAttachments();
  $('#item-files').onchange=e=>{
    const selected=[...e.target.files],invalid=selected.filter(file=>!allowedAttachment.test(file.name));
    if(invalid.length)alert(`Unsupported file type: ${invalid.map(file=>file.name).join(', ')}. Choose PDF, Word, Excel, CSV, or image files.`);
    pendingFiles.push(...selected.filter(file=>allowedAttachment.test(file.name)));
    e.target.value='';renderAttachments();
  };
  form.addEventListener('click',e=>{
    const remove=e.target.closest('[data-remove-attachment],[data-remove-pending]');
    if(!remove)return;
    if(remove.hasAttribute('data-remove-attachment'))removedAttachments.add(remove.dataset.removeAttachment);
    else pendingFiles.splice(Number(remove.dataset.removePending),1);
    renderAttachments();
  });

  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('button[type="submit"],button:not([type])');
    submit.disabled=true;
    // Blobs are written first; if the trip data then fails to save they are removed again.
    const newRecords=pendingFiles.map(file=>({id:uid(),name:file.name,type:file.type,size:file.size,blob:file}));
    try{
      if(newRecords.length)await storeAttachments(newRecords);
      const {country,dayTrip,...v}=Object.fromEntries(new FormData(form));
      if(!v.date||!v.endDate||v.endDate<=v.date)v.endDate='';
      const overnight=v.type==='place'&&dayTrip?{dayTrip:dayTrip==='yes'}:null;
      const attachments=[...existingAttachments.filter(file=>!removedAttachments.has(file.id)),...newRecords.map(({blob,...file})=>file)];
      let missing=false;
      const saved=commit(()=>{
        const current=trip(),items=current.items;
        // The country is stored only when it differs from the trip's, so items follow later trip changes.
        const override=countryOverride(country,current);
        const place=normalizedPlace(v.where)+'|'+normalizedPlace(override||current.country);
        // Coordinates: the ones the location check just found, else the known ones while the location is unchanged.
        const coords=checked.coords&&checked.place===place?checked.coords
          :it.coords&&normalizedPlace(it.where)+'|'+normalizedPlace(countryOf(it,current))===place?it.coords:null;
        if(!it.id){items.push({id:uid(),...v,...(override?{country:override}:{}),...(overnight||{}),attachments,...(coords?{coords}:{})});return}
        const existing=items.find(x=>x.id===it.id);
        if(!existing){missing=true;return}
        Object.assign(existing,v,{attachments});
        if(!existing.endDate)delete existing.endDate;
        if(overnight)existing.dayTrip=overnight.dayTrip;else delete existing.dayTrip;
        if(override)existing.country=override;else delete existing.country;
        if(coords)existing.coords=coords;else delete existing.coords;
      });
      if(missing||!saved){
        try{await storeAttachments([],newRecords.map(file=>file.id))}catch(error){console.error('Could not clean up unsaved attachments.',error)}
        throw new Error(missing?'This item no longer exists. Close the editor and try again.':'Could not save trip data. Browser storage may be full.');
      }
      closeDialog();render();
      cleanUpAttachments(existingAttachments.filter(file=>removedAttachments.has(file.id)).map(file=>file.id),'Item saved, but removed files could not be cleaned up');
    }catch(error){
      submit.disabled=false;
      alert(`Could not save this item or its attachments: ${error.message||'Please try again.'}`);
    }
  };

  // "+ Add category…" asks for a name, creates the category for all trips and selects it.
  const typeSelect=$('#item-type');
  let previousType=typeSelect.value;
  const showTypeFields=()=>{$('#until-label').textContent=untilLabel(typeSelect.value);$('#overnight-field').hidden=typeSelect.value!=='place'};
  typeSelect.onchange=()=>{
    if(typeSelect.value!==ADD_CATEGORY){previousType=typeSelect.value;showTypeFields();return}
    const label=prompt('Name of the new category, e.g. Restaurant')?.trim();
    let type=label&&findTypeByLabel(label,S.categories);
    if(label&&!type){
      const created=newCategory(label,S.categories);
      if(commit(()=>S.categories.push(created))){
        type=created;
        typeSelect.querySelector(`option[value="${ADD_CATEGORY}"]`).insertAdjacentHTML('beforebegin',typeOption(type,false));
      }else alert('Could not save the new category. Browser storage may be full.');
    }
    typeSelect.value=previousType=type?type.key:previousType;
    showTypeFields();
  };

  // Look the location up within its country when either changes, and warn when the map
  // can't find it. Saving is still allowed; found coordinates are kept on save.
  const whereInput=$('#item-where'),countryInput=$('#item-country'),note=$('#where-check');
  let checked={},checkRun=0;
  const showNote=(text,warn=false)=>{note.textContent=text;note.classList.toggle('warn',warn)};
  const checkLocation=async()=>{
    const where=whereInput.value.trim(),country=countryInput.value.trim()||trip().country?.trim()||'',run=++checkRun,within=country?` in ${country}`:'';
    checked={};
    if(!where){showNote(searchedWithin(country));return}
    showNote(`Checking “${where}” on the map${within}…`);
    let coords;
    try{coords=await geocode(placeQuery(where,country))}
    catch(error){if(run===checkRun)showNote('Couldn’t check this location right now. Check your internet connection.',true);return}
    if(run!==checkRun)return;
    checked={place:normalizedPlace(where)+'|'+normalizedPlace(country),coords};
    if(coords)showNote(`Found “${where}” on the map${within}.`);
    else showNote(`⚠ “${where}” wasn’t found on the map${within}. Check the spelling or use the exact place name. You can still save it.`,true);
  };
  whereInput.addEventListener('change',checkLocation);
  countryInput.addEventListener('change',checkLocation);
}

// t: the trip to edit, or undefined for a new one. Saving a new trip with a
// country (or changing the country) opens the Map tab and drops stale suggestions.
const select=(id,name,options,value)=>`<select id="${id}" name="${name}">${options.map(([key,text])=>`<option value="${key}" ${key===value?'selected':''}>${esc(text)}</option>`).join('')}</select>`;
// "About this trip": the profile used to write the chatbot question. Fields are named p-…, so the
// trip's own fields can still be read with Object.fromEntries.
function profileFields(t){
  const p=profileOf(t);
  return `<fieldset class="profile-fields"><legend>About this trip <span class="mut">· makes chatbot plans fit you better</span></legend>
  <div class="row"><div><label for="p-travelers">Who is travelling</label>${select('p-travelers','p-travelers',TRAVELERS,p.travelers)}</div>
  <div class="narrow"><label for="p-people">People</label><input id="p-people" name="p-people" type="number" min="1" max="99" inputmode="numeric" value="${esc(p.people)}"></div></div>
  <label for="p-ages">Ages</label><input id="p-ages" name="p-ages" value="${esc(p.ages)}" placeholder="e.g. two adults in their 40s, kids aged 6 and 9">
  <div class="row"><div><label for="p-pace">Pace</label>${select('p-pace','p-pace',PACES,p.pace)}</div><div><label for="p-budget">Budget</label>${select('p-budget','p-budget',BUDGETS,p.budget)}</div>
  <div><label for="p-transport">Getting around</label>${select('p-transport','p-transport',TRANSPORT,p.transport)}</div></div>
  <div class="label" id="p-interests-label">What you enjoy</div><div class="interest-chips" role="group" aria-labelledby="p-interests-label">${INTERESTS.map(interest=>`<label class="interest-chip"><input type="checkbox" name="p-interests" value="${esc(interest)}" ${p.interests.includes(interest)?'checked':''}><span>${esc(interest)}</span></label>`).join('')}</div>
  <label for="p-notes">Anything else</label><textarea id="p-notes" name="p-notes" rows="2" placeholder="e.g. no long drives, one day at a water park, vegetarian food">${esc(p.notes)}</textarea></fieldset>`;
}
const readProfile=data=>({travelers:data.get('p-travelers')||'',people:data.get('p-people')||'',ages:data.get('p-ages')||'',pace:data.get('p-pace')||'',
  budget:data.get('p-budget')||'',transport:data.get('p-transport')||'',interests:data.getAll('p-interests'),notes:data.get('p-notes')||''});

export function tripForm(t){
  t=t||{};
  dialog(sheet({id:'f',title:t.id?'Edit trip':'New trip',body:`<label for="trip-name">Name</label><input id="trip-name" name="name" required value="${esc(t.name)}" placeholder="Lisbon in May">
  <label for="trip-country">Country</label><input id="trip-country" name="country" autocomplete="country-name" value="${esc(t.country)}" placeholder="Portugal">
  <div class="row"><div><label for="trip-start">Start</label><input id="trip-start" type="date" name="start" value="${esc(t.start)}"></div><div><label for="trip-end">End</label><input id="trip-end" type="date" name="end" value="${esc(t.end)}"></div></div>${profileFields(t)}`,
  actions:`${t.id?'<button type="button" class="ghost btn del" data-act="delTrip">Delete trip</button>':''}<button type="button" class="ghost btn push" data-act="close">Cancel</button><button class="btn">Save</button>`}));
  $('#f').onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(e.target),v=Object.fromEntries([...data].filter(([key])=>!key.startsWith('p-')));
    v.profile=profileOf({profile:readProfile(data)});
    if(v.end&&v.start&&v.end<v.start)v.end=v.start;
    const hasCountry=String(v.country||'').trim();
    let tab=S.tab;
    const saved=commit(()=>{
      if(t.id){
        const current=S.trips.find(x=>x.id===t.id);
        const countryChanged=hasCountry&&normalizedPlace(current.country)!==normalizedPlace(hasCountry);
        Object.assign(current,v);
        if(countryChanged){delete current.suggestions;tab='map'}
      }else{
        const n={id:uid(),owner:S.person,items:[],...v};S.trips.push(n);S.cur=n.id;
        tab=hasCountry?'map':'days';
      }
    });
    if(!saved){alert('Could not save trip data. Browser storage may be full.');return}
    S.tab=tab;closeDialog();render();
  };
}
