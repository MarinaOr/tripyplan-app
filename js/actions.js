// User interactions. Any element with data-act="<name>" runs ACTIONS[name](el, trip)
// on click; add a new action by adding an entry here. Drag-and-drop and file inputs
// are wired at the bottom.
import {cleanUpAttachments,downloadAttachment} from './attachments.js';
import {exportCsv,exportXlsx,readImportFile} from './io.js';
import {attachmentIds,BUILTIN_TYPES,countryOverride,placeItem} from './model.js';
import {commit,findItem,S,save,trip} from './store.js';
import {$,plural} from './util.js';
import {render} from './views/app.js';
import {categoriesDialog,usageOf} from './views/categories.js';
import {closeDialog,itemForm,refreshCategoryOptions,tripForm} from './views/forms.js';
import {addFromGuide,closePhoto,openGuide,openPhoto,stepPhoto} from './views/guide.js';
import {applyPlan,planDialog,removePlan,usePlan} from './views/plan.js';
import {addPerson,choosePerson,copyTripDialog,copyTripTo,deletePerson,pickPerson,renamePerson} from './views/people.js';
import {installApp} from './pwa.js';
import {chooseTripFile,importTripFile,sendTrip} from './views/transfer.js';
import {findStay,nightDialog,resetGuests,resetStaySearch,saveStay,setGuests,setNight,setStaySearch} from './views/stays.js';
import {chooseTransport,transportDialog} from './views/transport.js';
import {chooseOption,deleteOption,duplicateOption,editCell,editOption,importDialog,optionForm,readPages,setHidden,showAllOptions,vote} from './views/compare.js';
import {discoveryAt,findCountryPlaces,findMapHighlights,focusDiscovery,focusStop,hasMap,highlightStop,showOnPlanMap,stopAt,suggestDestinations} from './views/map.js';

const STORAGE_FULL='Browser storage may be full';
const editingId=()=>$('#f').dataset.id;
const index=el=>Number(el.dataset.index);

// Run an async search and show its failure in the tab's status line.
const withStatus=(task,fallback)=>task().catch(error=>{
  const status=$('#map-status')||$('#suggestions-status');
  if(status)status.textContent=error.message||fallback;
  console.error(error);
});
// Discovered places are mapped by their own name (an address like the city would merge them into one stop).
const discoveryDraft=(place,extra)=>place&&itemForm({...placeItem({title:place.name,where:place.name,note:place.category,coords:{lat:place.lat,lng:place.lon}}),id:'',...extra});

const ACTIONS={
  // People on this device, and installing the app
  pickPerson:el=>pickPerson(el.dataset.id),
  people:()=>choosePerson(),
  renamePerson:el=>renamePerson(el.dataset.id),
  deletePerson:el=>deletePerson(el.dataset.id),
  copyTrip:()=>copyTripDialog(),
  copyTripTo:el=>copyTripTo(el.dataset.id),
  installApp:()=>installApp(),
  sendTrip:()=>sendTrip(),
  importTrip:()=>chooseTripFile(),

  // Navigation and view state (session UI; saving it is best-effort)
  newTrip:()=>tripForm(),
  editTrip:(el,t)=>tripForm(t),
  open:el=>{S.cur=el.dataset.id;S.tab='days';save();render()},
  home:()=>{S.cur=null;save();render()},
  tab:el=>{S.tab=el.dataset.v;render()},
  planView:el=>{S.view=el.dataset.v;save();render()},
  filter:el=>{S.filter=el.dataset.v;render()},
  moreEvents:el=>{const events=el.closest('.calendar-events');events.classList.add('expanded');events.querySelectorAll('.calendar-event[hidden]').forEach(event=>event.hidden=false)},
  close:el=>el.closest('dialog')?.close(),

  // Items
  add:el=>itemForm({date:el.dataset.date||'',type:S.filter!=='all'&&S.tab==='wallet'?S.filter:'ticket'}),
  edit:el=>itemForm(findItem(el.dataset.id)),
  duplicateItem:()=>{const item=findItem(editingId());if(item)itemForm({...item,id:'',duplicate:true})},
  delItem:()=>{
    const id=editingId(),item=findItem(id);
    if(!item)return;
    if(!commit(()=>{trip().items=trip().items.filter(candidate=>candidate.id!==id)})){alert(`Could not save trip data. ${STORAGE_FULL}; the item was not deleted.`);return}
    closeDialog();render();
    cleanUpAttachments(attachmentIds([item]),'Item deleted, but its files could not be cleaned up');
  },
  delTrip:(el,t)=>{
    if(!confirm('Delete this trip and everything saved in it?'))return;
    if(!commit(()=>{S.trips=S.trips.filter(x=>x!==t);S.cur=null})){alert(`Could not save trip data. ${STORAGE_FULL}; the trip was not deleted.`);return}
    closeDialog();render();
    cleanUpAttachments(attachmentIds(t.items),'Trip deleted, but its files could not be cleaned up');
  },
  downloadAttachment:el=>downloadAttachment(el.dataset.attachmentId).catch(error=>{alert(error.message||'Could not download this attachment.');console.error(error)}),

  // Import/export
  exportCsv:(el,t)=>exportCsv(t,S.categories),
  exportXlsx:(el,t)=>exportXlsx(t,S.categories),
  importCsv:()=>{$('#importFile').value='';$('#importFile').click()},
  importExcel:()=>{$('#importExcelFile').value='';$('#importExcelFile').click()},

  // Map and suggestions
  focusStop:el=>focusStop(index(el)),
  // The map beside the plan: phones show it on request; a card's pin button flies to its stop.
  togglePlanMap:()=>{S.planMap=!S.planMap;render()},
  showOnMap:el=>{
    const stop=Number(el.closest('[data-stop]')?.dataset.stop);
    if(!Number.isInteger(stop))return;
    if(!hasMap()){S.planMap=true;render()}
    showOnPlanMap(stop);
  },
  focusDiscovery:el=>focusDiscovery(index(el)),
  findHighlights:()=>withStatus(findMapHighlights,'Could not load tourist highlights. Please try again.'),
  findCountryPlaces:()=>withStatus(findCountryPlaces,'Could not find country places. Please try again.'),
  suggestDestinations:()=>withStatus(suggestDestinations,'Could not load suggested destinations. Please try again.'),
  addHighlight:el=>discoveryDraft(discoveryAt(index(el))),
  addHighlightPlan:el=>discoveryDraft(discoveryAt(index(el)),{planDateRequired:true}),
  addStopPlan:el=>{
    const stop=stopAt(index(el));
    if(!stop)return;
    const item=stop.items.find(candidate=>candidate.type==='place');
    itemForm(item
      ?{...item,planDateRequired:true}
      :{...placeItem({title:stop.place,where:stop.place,coords:stop.coords}),id:'',planDateRequired:true});
  },
  guide:el=>openGuide({name:el.dataset.name,country:el.dataset.country||trip()?.country||'',page:el.dataset.page||''}),
  guideAdd:el=>addFromGuide(el),
  photoOpen:el=>openPhoto(index(el)),
  photoStep:el=>stepPhoto(Number(el.dataset.step)),
  photoClose:()=>closePhoto(),

  // Getting between places
  transport:el=>transportDialog(index(el)),
  chooseTransport:el=>chooseTransport(el),

  // Day trips: keep a suggested one (dayTrip: true) or sleep there instead (false).
  setDayTrip:el=>{
    const id=el.dataset.id;
    if(!commit(()=>{const item=findItem(id);if(item)item.dayTrip=el.dataset.v==='yes'})){alert(`Could not save this. ${STORAGE_FULL}.`);return}
    render();
  },

  // Where to sleep
  findStay:el=>findStay(index(el)),
  setStaySearch:el=>setStaySearch(index(el)),
  resetStaySearch:el=>resetStaySearch(index(el)),
  chooseNight:el=>nightDialog(el.dataset.date),
  setNight:el=>setNight(el),
  saveStay:el=>saveStay(index(el)),
  setGuests:()=>setGuests(),
  resetGuests:()=>resetGuests(),

  // Planning with a free chatbot
  planChat:()=>planDialog(),
  usePlan:()=>usePlan(),
  applyPlan:()=>applyPlan(),
  removePlan:()=>removePlan(),

  // Comparing trip options
  addOption:()=>optionForm(),
  editOption:el=>editOption(el.dataset.id),
  duplicateOption:el=>duplicateOption(el.dataset.id),
  delOption:()=>deleteOption(),
  vote:el=>vote(el.dataset.id,Number(el.dataset.v)),
  useOption:el=>chooseOption(el.dataset.id),
  importPages:()=>importDialog(),
  readPages:()=>readPages(),
  hideOption:el=>setHidden(el.dataset.id,true),
  showOption:el=>setHidden(el.dataset.id,false),
  showAllOptions:()=>showAllOptions(),
  editCell:el=>editCell(el),
  cancelCell:()=>render(),

  // Categories (shared by all trips)
  manageCategories:()=>categoriesDialog(),
  deleteCategory:el=>{
    const key=el.dataset.key,type=S.categories.find(candidate=>candidate.key===key);
    if(!type)return;
    const used=usageOf(key),target=key!=='other'&&S.categories.some(candidate=>candidate.key==='other')?'other':null;
    if(!confirm(used?`Delete “${type.label}”? ${used} ${plural(used,'item uses','items use')} it and will move to ${target?'Other':'Uncategorized'}.`:`Delete “${type.label}”?`))return;
    const saved=commit(()=>{
      S.categories=S.categories.filter(candidate=>candidate.key!==key);
      if(target)S.trips.forEach(t=>t.items.forEach(item=>{if(item.type===key)item.type=target}));
    });
    if(!saved){alert(`Could not delete this category. ${STORAGE_FULL}.`);return}
    if(S.filter===key)S.filter='all';
    categoriesDialog();refreshCategoryOptions();render();
  },
  // Defaults come back in their usual order, ahead of custom categories.
  restoreCategories:()=>{
    if(!commit(()=>{S.categories=[...BUILTIN_TYPES.map(type=>S.categories.find(existing=>existing.key===type.key)||structuredClone(type)),...S.categories.filter(type=>!BUILTIN_TYPES.some(builtin=>builtin.key===type.key))]})){alert(`Could not restore the categories. ${STORAGE_FULL}.`);return}
    categoriesDialog();refreshCategoryOptions();render();
  },
};

async function importFile(file,kind){
  const fallback=`Could not import this ${kind==='csv'?'CSV':'Excel'} file.`;
  try{
    const {items,skipped}=await readImportFile(file,kind,S.categories);
    // Imported countries matching the trip's are dropped, so those items follow the trip's country.
    items.forEach(item=>{const override=countryOverride(item.country,trip());if(override)item.country=override;else delete item.country});
    if(!commit(()=>trip().items.push(...items)))throw new Error(`Could not save the imported items. ${STORAGE_FULL}.`);
    render();
    alert(`Imported ${items.length} ${plural(items.length,'item')}${skipped?`; skipped ${skipped} ${plural(skipped,'row')} without a place or title`:''}.`);
  }catch(error){alert(error.message||fallback)}
}

// Drop targets: [data-drop-date] (timeline day, calendar cell) and [data-drop-bucket]
// (bucket list, Places only — dropping there clears the date).
let draggedItemId=null,activeDropTarget=null;
const dropTarget=e=>e.target.closest('[data-drop-date],[data-drop-bucket]');
const draggedItem=e=>findItem(e.dataTransfer.getData('text/plain')||draggedItemId);
const accepts=(target,item)=>!target.hasAttribute('data-drop-bucket')||item?.type==='place';
function clearDropTarget(){activeDropTarget?.classList.remove('drop-target');activeDropTarget=null}

export function wireEvents(){
  // "Add a person" / "Start planning" (Enter or the button).
  document.addEventListener('submit',e=>{if(e.target.id==='person-form'){e.preventDefault();addPerson()}});
  document.addEventListener('click',e=>{
    // The header's "⋯" menu closes on a click outside it or on one of its items.
    document.querySelectorAll('details.more-menu[open],details.person-menu[open]').forEach(menu=>{if(!menu.contains(e.target)||e.target.closest('.more-list button'))menu.open=false});
    if(e.target.closest('a'))return;
    const el=e.target.closest('[data-act]');
    if(el)ACTIONS[el.dataset.act]?.(el,trip());
  });
  const app=$('#app');
  app.addEventListener('dragstart',e=>{
    const item=e.target.closest('[data-act="edit"][data-id]');
    if(!item)return;
    draggedItemId=item.dataset.id;
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('text/plain',draggedItemId);
  });
  app.addEventListener('dragover',e=>{
    const target=dropTarget(e);
    if(!target||!accepts(target,draggedItem(e)))return;
    e.preventDefault();
    e.dataTransfer.dropEffect='move';
    if(activeDropTarget!==target){clearDropTarget();activeDropTarget=target;target.classList.add('drop-target')}
  });
  app.addEventListener('dragleave',e=>{
    const target=dropTarget(e);
    if(target&&target===activeDropTarget&&!target.contains(e.relatedTarget))clearDropTarget();
  });
  app.addEventListener('drop',e=>{
    const target=dropTarget(e);
    if(!target)return;
    e.preventDefault();
    clearDropTarget();
    const item=draggedItem(e);
    draggedItemId=null;
    if(!item||!accepts(target,item))return;
    const date=target.hasAttribute('data-drop-bucket')?'':target.dataset.dropDate;
    if(item.date===date)return;
    if(!commit(()=>{item.date=date})){alert(`Could not save the updated plan. ${STORAGE_FULL}.`);return}
    render();
  });
  app.addEventListener('dragend',()=>{clearDropTarget();draggedItemId=null});
  // Hovering a card or bucket item highlights its pin on the plan map.
  let hoveredStop=null;
  const hoverStop=index=>{if(index===hoveredStop)return;if(hoveredStop!==null)highlightStop(hoveredStop,false);hoveredStop=index;if(index!==null)highlightStop(index,true)};
  app.addEventListener('pointerover',e=>{const el=e.target.closest('[data-stop]');hoverStop(el?Number(el.dataset.stop):null)});
  app.addEventListener('pointerleave',()=>hoverStop(null));
  // The plan map shows beside the plan only on wide screens, so crossing the breakpoint redraws.
  matchMedia('(max-width:760px)').addEventListener('change',()=>{if(trip()&&S.tab==='days')render()});
  app.addEventListener('change',e=>{
    const file=e.target.files?.[0];
    if(!file)return;
    if(e.target.id==='importFile')importFile(file,'csv');
    if(e.target.id==='importExcelFile')importFile(file,'excel');
    if(e.target.id==='tripFile')importTripFile(file);
  });
}
