// The Compare tab: a trip's options (trip.options) side by side, one column each, with dates, places,
// prices converted into the chosen currency (S.currency), the group's votes, and "Use this option".
import {compareOptions,COST_KINDS,gapsOf,CURRENCIES,favourite,formatMoney,newOption,nightsOf,parsePlaces,useOption,weekAfter} from '../compare.js';
import {profileOf} from '../model.js';
import {importedFields,mergeImport,readTripPage,readTripText} from '../pageimport.js';
import {cachedRates,exchangeRates,fetchPage,ratesFresh} from '../services.js';
import {commit,S,save,trip} from '../store.js';
import {$,esc,fmt,host,iso,plural,url} from '../util.js';
import {render} from './app.js';
import {closeDialog,dialog,sheet} from './forms.js';

const STORAGE_FULL='Browser storage may be full';
let rates=cachedRates(),ratesError='',loading=false;
const currencyName=code=>{try{return new Intl.DisplayNames(undefined,{type:'currency'}).of(code)}catch(e){return ''}};
const currencySelect=(id,name,value,label)=>`<select id="${id}" name="${name}" aria-label="${label}">${CURRENCIES.map(code=>`<option value="${code}" ${code===value?'selected':''}>${code}${currencyName(code)&&currencyName(code)!==code?` · ${esc(currencyName(code))}`:''}</option>`).join('')}</select>`;
const optionsOf=t=>Array.isArray(t.options)?t.options:[];
const day=date=>fmt(date,{weekday:'short',day:'numeric',month:'short'});
const lines=text=>esc(text).replace(/\n/g,'<br>');

// Loads rates once per session when the cache is old, then redraws the tab if it is still open.
function loadRates(){
  if(loading||ratesFresh(rates)||ratesError)return;
  loading=true;
  exchangeRates().then(found=>{rates=found;ratesError=''},error=>{ratesError=error.message}).finally(()=>{loading=false;if(trip()&&S.tab==='compare')render()});
}

const costCell=(row,kind,currency)=>{
  const cost=row.lines[kind],line=row.option.costs?.[kind];
  if(!cost)return '<span class="mut">—</span>';
  const original=`${formatMoney(Number(line.amount),line.currency||currency)} ${line.per==='group'?'for the group':'each'}`;
  if(cost.missing)return `${esc(original)}<br><span class="warn-text">No ${esc(cost.missing)} rate</span>`;
  const shown=line.currency&&line.currency!==currency||line.per==='group';
  return `<span class="${row.lowest.has(kind)?'best':''}">${esc(formatMoney(cost.perPerson,currency))}</span>${shown?`<br><span class="mut">${esc(original)}</span>`:''}`;
};

function header(row,t,fav){
  const o=row.option,badges=[t.chosenOption===o.id&&'<span class="badge ok">✓ Chosen</span>',row.cheapest&&'<span class="badge ok">Cheapest</span>',fav?.id===o.id&&'<span class="badge acc">Most votes</span>'].filter(Boolean).join('');
  return `<th scope="col"><div class="option-head"><span class="editable-line"><strong>${esc(o.name||'Untitled option')}</strong>${pencil(o.id,'name',`the name of ${o.name}`)}</span><span class="editable-line mut">${o.country?esc(o.country):'No country'}${pencil(o.id,'country',`the country of ${o.name}`)}</span>${badges?`<span class="badges">${badges}</span>`:''}
    <span class="option-links"><button type="button" class="link-btn" data-act="editOption" data-id="${esc(o.id)}">Edit</button><button type="button" class="link-btn" data-act="hideOption" data-id="${esc(o.id)}" title="Leave this option out of the comparison for now">Hide</button></span></div></th>`;
}

// Hidden options (option.hidden) stay saved but are left out of the table, the cheapest and the votes.
const hiddenBar=hidden=>hidden.length?`<div class="hidden-options"><span class="mut">Hidden:</span>${hidden.map(o=>`<button type="button" class="guide-chip" data-act="showOption" data-id="${esc(o.id)}" title="Show it in the comparison again">${esc(o.name||'Untitled option')}</button>`).join('')}${hidden.length>1?'<button type="button" class="link-btn" data-act="showAllOptions">Show all</button>':''}</div>`:'';

export function compareTab(t){
  const all=optionsOf(t),options=all.filter(o=>!o.hidden),hidden=all.filter(o=>o.hidden);
  if(!all.length)return `<section class="plan-card"><h3>Compare trip options</h3><p class="mut">Weighing up a few weeks away with your group? Add each option with its dates, the places you would visit and what it costs, then compare them side by side in one currency and vote for your favourite. Or import tour, hotel and flight pages and let TripyPlan fill them in.</p><div class="plan-actions"><button type="button" class="btn" data-act="addOption">+ Add an option</button><button type="button" class="ghost btn" data-act="importPages">Import from web pages</button></div></section>`;
  const bar=`<div class="compare-bar"><div><label for="compare-currency">Show prices in</label>${currencySelect('compare-currency','currency',S.currency,'Currency for prices')}</div>
    <div class="narrow"><label for="compare-people">People</label><input id="compare-people" type="number" min="1" max="99" inputmode="numeric" value="${esc(profileOf(t).people)}" placeholder="1"></div>
    <div class="compare-add"><button type="button" class="ghost btn" data-act="importPages">Import from web pages</button><button type="button" class="btn" data-act="addOption">+ Add option</button></div></div>`;
  if(!options.length)return bar+hiddenBar(hidden)+`<div class="empty">All your options are hidden. Show one above to compare it.</div>`;
  const currency=S.currency,people=profileOf(t).people,size=people||1,rows=compareOptions(options,size,currency,rates?.rates),fav=favourite(options);
  const foreign=options.some(o=>Object.values(o.costs||{}).some(line=>Number(line?.amount)>0&&(line.currency||currency)!==currency));
  const cheapest=rows.find(row=>row.cheapest);
  const ratesNote=!foreign?'':rates?`Converted at the rates of ${esc(fmt(rates.date,{day:'numeric',month:'short',year:'numeric'}))} (${esc(rates.source)})${ratesError?', which could not be updated':''}.`:ratesError?`<span class="warn-text">${esc(ratesError)}</span>`:'Loading exchange rates…';
  // Costs other options have but this one doesn't, so a cheap total that is only missing prices stands out.
  const kinds=COST_KINDS.filter(([kind])=>rows.some(row=>row.lines[kind])),unpriced=row=>{const gaps=row.perPerson===null?[]:gapsOf(row,kinds.map(([kind])=>kind)).map(kind=>COST_KINDS.find(([key])=>key===kind)[1].toLowerCase());return gaps.length?`<br><span class="warn-text">No price for ${esc(gaps.join(', '))}</span>`:''};
  // field: what the cell's ✎ edits (see cellEditor); what: its name for screen readers.
  const cells=(label,cell,cls='',field='',what=label)=>`<tr class="${cls}"><th scope="row">${label}</th>${rows.map(row=>`<td${field?' class="editable"':''}>${cell(row)}${field?pencil(row.option.id,field,`${what} for ${row.option.name}`):''}</td>`).join('')}</tr>`;
  return `${bar}
  <p class="mut compare-summary">${options.length} ${plural(options.length,'option')}${hidden.length?` shown, ${hidden.length} hidden`:''}${cheapest?` · cheapest: <b>${esc(cheapest.option.name||'Untitled')}</b> at ${esc(formatMoney(cheapest.perPerson,currency))} each`:''}${fav?` · most votes: <b>${esc(fav.name||'Untitled')}</b>`:''}${people?'':' · <span class="warn-text">Set how many people are going to see group totals</span>'}</p>
  ${hiddenBar(hidden)}<div class="compare-scroll"><table class="compare-table"><thead><tr><td></td>${rows.map(row=>header(row,t,fav)).join('')}</tr></thead><tbody>
  ${cells('Dates',row=>row.option.start?`${esc(day(row.option.start))}${row.option.end?` → ${esc(day(row.option.end))}`:''}<br><span class="mut">${row.nights?`${row.nights} ${plural(row.nights,'night')}`:row.option.end?'Same day':'End date not set'}</span>`:row.nights?`${row.nights} ${plural(row.nights,'night')}<br><span class="mut">Dates not set</span>`:'<span class="mut">Not set</span>','','dates','dates')}
  ${cells('Places to visit',row=>row.option.places?.length?`<div class="option-places">${row.option.places.map(place=>`<button type="button" class="guide-chip" data-act="guide" data-name="${esc(place)}" data-country="${esc(row.option.country||t.country||'')}" title="Open the guide to ${esc(place)}">${esc(place)}</button>`).join('')}</div>`:'<span class="mut">None yet</span>','','places','places to visit')}
  ${cells('Price per person',row=>row.perPerson===null?'<span class="mut">No prices yet</span>':`<span class="price${row.cheapest?' best':''}">${esc(formatMoney(row.perPerson,currency))}</span>${row.extra>0?`<br><span class="mut">${esc(formatMoney(row.extra,currency))} more</span>`:''}${row.missing.length?`<br><span class="warn-text">Without ${row.missing.map(esc).join(', ')} prices</span>`:''}${unpriced(row)}`,'total')}
  ${cells(`For the group${people?` <span class="mut">· ${people}</span>`:''}`,row=>row.group===null?'<span class="mut">—</span>':esc(formatMoney(row.group,currency)))}
  ${cells('Per person, per night',row=>row.perNight===null?'<span class="mut">—</span>':esc(formatMoney(row.perNight,currency)))}
  ${COST_KINDS.map(([kind,label])=>cells(`<span class="cost-label">${label}</span>`,row=>costCell(row,kind,currency),kinds.some(([used])=>used===kind)?'cost':'cost unused',`cost:${kind}`,label)).join('')}
  ${cells('Highlights',row=>row.option.pros?lines(row.option.pros):'<span class="mut">—</span>','','pros')}
  ${cells('Watch out for',row=>row.option.cons?lines(row.option.cons):'<span class="mut">—</span>','','cons')}
  ${cells('Notes',row=>[row.option.note&&lines(row.option.note),row.option.url&&`<a target="_blank" rel="noopener" href="${esc(url(row.option.url))}">${esc(host(row.option.url))}</a>`].filter(Boolean).join('<br>')||'<span class="mut">—</span>','','notes','notes and link')}
  ${cells('Votes',row=>`<div class="votes"><b>${row.option.votes||0}</b><button type="button" class="ghost btn small" data-act="vote" data-id="${esc(row.option.id)}" data-v="1" aria-label="Vote for ${esc(row.option.name)}">👍 Vote</button><button type="button" class="icon-btn" data-act="vote" data-id="${esc(row.option.id)}" data-v="-1" aria-label="Take a vote back from ${esc(row.option.name)}" ${row.option.votes?'':'disabled'}>−</button></div>`)}
  ${cells('',row=>`<div class="option-actions"><button type="button" class="${t.chosenOption===row.option.id?'ghost ':''}btn small" data-act="useOption" data-id="${esc(row.option.id)}">${t.chosenOption===row.option.id?'Use again':'Use this option'}</button><button type="button" class="ghost btn small" data-act="duplicateOption" data-id="${esc(row.option.id)}">Duplicate</button></div>`)}
  </tbody></table></div>
  <p class="mut compare-note">Prices per person; costs for the whole group are shared between ${people?`the ${people} of you`:'everyone going'}. Lowest in each row in green. ${ratesNote}</p>`;
}

// After render: the currency and group size controls, and fresh exchange rates.
export function wireCompare(){
  const currency=$('#compare-currency'),people=$('#compare-people');
  if(currency)currency.onchange=()=>{S.currency=currency.value;save();render()};
  if(people)people.onchange=()=>{
    if(!commit(()=>{const t=trip();t.profile={...profileOf(t),people:people.value}})){alert(`Could not save the group size. ${STORAGE_FULL}.`);return}
    render();
  };
  if(optionsOf(trip()).length)loadRates();
}

const findOption=id=>optionsOf(trip()).find(o=>o.id===id);
const editingId=()=>$('#option-form').dataset.id;

// option: an existing one (its id is in the trip), or a draft (a new or duplicated one).
export function optionForm(option){
  const t=trip(),o=option||newOption(t,S.currency),existing=Boolean(findOption(o.id));
  // Empty cost lines start in the currency the option's prices are already in.
  const usual=Object.values(o.costs||{})[0]?.currency||o.currency||S.currency;
  const costRow=([kind,label])=>{const line=o.costs?.[kind]||{};return `<div class="cost-row"><label for="c-${kind}">${label}</label>
    <input id="c-${kind}" name="c-${kind}" type="number" min="0" step="any" inputmode="decimal" value="${esc(line.amount)}" placeholder="0">
    ${currencySelect(`c-${kind}-currency`,`c-${kind}-currency`,line.currency||usual,`${label} currency`)}
    <select name="c-${kind}-per" aria-label="${label}: per person or for the group"><option value="person">each</option><option value="group" ${line.per==='group'?'selected':''}>for the group</option></select></div>`};
  dialog(sheet({id:'option-form',title:existing?'Edit option':'New option',body:`
  <div class="row"><div style="flex-grow:2"><label for="o-name">Name</label><input id="o-name" name="name" required value="${esc(o.name)}" placeholder="Azores hiking week, Sicily road trip…"></div>
  <div><label for="o-country">Country</label><input id="o-country" name="country" autocomplete="country-name" value="${esc(o.country)}" placeholder="Portugal"></div></div>
  <div class="row"><div><label for="o-start">From</label><input id="o-start" type="date" name="start" value="${esc(o.start)}"></div><div><label for="o-end">To</label><input id="o-end" type="date" name="end" value="${esc(o.end)}"></div></div>
  <p id="o-nights" class="field-note"></p>
  <label for="o-places">Places to visit</label><textarea id="o-places" name="places" rows="3" placeholder="One per line, or separated by commas: Ponta Delgada, Sete Cidades, Furnas">${esc((o.places||[]).join('\n'))}</textarea>
  <fieldset class="cost-fields"><legend>What it costs <span class="mut">· in any currency, each or for the group</span></legend>${COST_KINDS.map(costRow).join('')}</fieldset>
  <label for="o-pros">Highlights</label><textarea id="o-pros" name="pros" rows="2" placeholder="Whale watching, hot springs, great hiking">${esc(o.pros)}</textarea>
  <label for="o-cons">Watch out for</label><textarea id="o-cons" name="cons" rows="2" placeholder="Rainy in spring, needs a car">${esc(o.cons)}</textarea>
  <div class="row"><div><label for="o-url">Web page</label><input id="o-url" name="url" value="${esc(o.url)}" placeholder="https://"></div></div>
  <label for="o-note">Notes</label><textarea id="o-note" name="note" rows="2">${esc(o.note)}</textarea>`,
  actions:`${existing?'<button type="button" class="ghost btn del" data-act="delOption">Delete</button><button type="button" class="ghost btn" data-act="duplicateOption">Duplicate</button>':''}<button type="button" class="ghost btn push" data-act="close">Cancel</button><button class="btn">Save</button>`}));
  const form=$('#option-form'),start=$('#o-start'),end=$('#o-end'),note=$('#o-nights');
  form.dataset.id=existing?o.id:'';
  const showNights=()=>{const nights=nightsOf({start:start.value,end:end.value});note.textContent=nights?`${nights} ${plural(nights,'night')}`:start.value&&end.value?'Ends before it starts':'A week from the start date fills in the end date.'};
  // A new start keeps the option a week long unless the end date is still after it.
  start.onchange=()=>{if(start.value&&(!end.value||end.value<=start.value))end.value=weekAfter(start.value);showNights()};
  end.onchange=showNights;
  showNights();
  form.onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(form),value=key=>String(data.get(key)||'').trim();
    if(value('start')&&value('end')&&value('end')<value('start')){alert('The option ends before it starts. Check its dates.');return}
    const costs=Object.fromEntries(COST_KINDS.map(([kind])=>[kind,{amount:value(`c-${kind}`),currency:value(`c-${kind}-currency`),per:value(`c-${kind}-per`)}]).filter(([,line])=>Number(line.amount)>0));
    const fields={name:value('name'),country:value('country'),start:value('start'),end:value('end'),places:parsePlaces(data.get('places')),costs,pros:value('pros'),cons:value('cons'),url:value('url'),note:value('note')};
    const saved=commit(()=>{
      const current=trip();
      current.options=optionsOf(current);
      const same=current.options.find(x=>x.id===o.id);
      if(existing&&same)Object.assign(same,fields);
      else current.options.push({...newOption(current,S.currency),...fields,votes:0});
    });
    if(!saved){alert(`Could not save this option. ${STORAGE_FULL}.`);return}
    closeDialog();render();
  };
}

export const editOption=id=>{const o=findOption(id);if(o)optionForm(o)};
// From a column or from the open form: a draft copy, saved as a new option.
export function duplicateOption(id){
  const o=findOption(id||editingId());
  if(o)optionForm({...structuredClone(o),id:'',name:`${o.name} (copy)`,votes:0});
}
export function deleteOption(){
  const id=editingId(),o=findOption(id);
  if(!o||!confirm(`Delete “${o.name||'this option'}”?`))return;
  if(!commit(()=>{const t=trip();t.options=optionsOf(t).filter(x=>x.id!==id);if(t.chosenOption===id)delete t.chosenOption})){alert(`Could not delete this option. ${STORAGE_FULL}.`);return}
  closeDialog();render();
}
export function vote(id,step){
  if(!commit(()=>{const o=findOption(id);if(o)o.votes=Math.max(0,(o.votes||0)+step)})){alert(`Could not save the vote. ${STORAGE_FULL}.`);return}
  render();
}
export function setHidden(id,hidden){
  if(!commit(()=>{const o=findOption(id);if(!o)return;if(hidden)o.hidden=true;else delete o.hidden})){alert(`Could not save this. ${STORAGE_FULL}.`);return}
  render();
}
export function showAllOptions(){
  if(!commit(()=>optionsOf(trip()).forEach(o=>delete o.hidden))){alert(`Could not save this. ${STORAGE_FULL}.`);return}
  render();
}

// Editing one value right in the table: a cell's ✎ opens a small form in its place. Save (or Enter)
// keeps it; Cancel or Esc puts the table back.
const pencil=(id,field,what)=>`<button type="button" class="cell-edit-btn" data-act="editCell" data-id="${esc(id)}" data-field="${field}" aria-label="Edit ${esc(what)}" title="Edit ${esc(what)}">✎</button>`;
const usualCurrency=o=>Object.values(o.costs||{})[0]?.currency||o.currency||S.currency;
function cellEditor(o,field){
  const input=(name,value,label,attrs='')=>`<input name="${name}" value="${esc(value)}" aria-label="${label}" ${attrs}>`;
  const area=(name,value,label,rows=3)=>`<textarea name="${name}" rows="${rows}" aria-label="${label}">${esc(value)}</textarea>`;
  if(field==='name')return input('name',o.name,'Name','required');
  if(field==='country')return input('country',o.country,'Country','autocomplete="country-name"');
  if(field==='dates')return `<div class="row"><div><label>From</label><input type="date" name="start" value="${esc(o.start)}"></div><div><label>To</label><input type="date" name="end" value="${esc(o.end)}"></div></div>
    <label>Or just the length, in nights</label><input type="number" name="nights" min="0" max="60" inputmode="numeric" value="${o.start?'':esc(o.nights||'')}">`;
  if(field==='places')return area('places',(o.places||[]).join('\n'),'Places to visit, one per line',4);
  if(field.startsWith('cost:')){
    const kind=field.slice(5),line=o.costs?.[kind]||{},label=COST_KINDS.find(([key])=>key===kind)?.[1]||'Cost';
    return `${input('amount',line.amount,label,'type="number" min="0" step="any" inputmode="decimal" placeholder="0"')}${currencySelect('cell-currency','currency',line.currency||usualCurrency(o),`${label} currency`)}
    <select name="per" aria-label="${label}: per person or for the group"><option value="person">each</option><option value="group" ${line.per==='group'?'selected':''}>for the group</option></select>`;
  }
  if(field==='pros'||field==='cons')return area(field,o[field],field==='pros'?'Highlights':'Watch out for');
  return area('note',o.note,'Notes')+input('url',o.url,'Web page','placeholder="https://"');
}
function applyCell(o,field,data){
  const value=key=>String(data.get(key)??'').trim();
  if(field==='name')o.name=value('name')||o.name;
  else if(field==='country')o.country=value('country');
  else if(field==='dates'){
    o.start=value('start');o.end=o.start?value('end'):'';
    const nights=Number(value('nights'));
    if(!o.start&&nights>0)o.nights=nights;else delete o.nights;
  }
  else if(field==='places')o.places=parsePlaces(value('places'));
  else if(field.startsWith('cost:')){
    const kind=field.slice(5),costs={...(o.costs||{})};
    if(Number(value('amount'))>0)costs[kind]={amount:value('amount'),currency:value('currency'),per:value('per')};else delete costs[kind];
    o.costs=costs;
  }
  else if(field==='pros'||field==='cons')o[field]=value(field);
  else{o.note=value('note');o.url=value('url')}
}
export function editCell(el){
  const o=findOption(el.dataset.id),field=el.dataset.field,cell=el.closest('td,th');
  if(!o||!cell)return;
  cell.innerHTML=`<form class="cell-form">${cellEditor(o,field)}<div class="cell-form-acts"><button class="btn small">Save</button><button type="button" class="ghost btn small" data-act="cancelCell">Cancel</button></div></form>`;
  const form=cell.querySelector('form');
  form.querySelector('input,textarea')?.focus();
  form.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();render()}};
  form.onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(form);
    if(field==='dates'&&data.get('start')&&data.get('end')&&data.get('end')<data.get('start')){alert('The option ends before it starts. Check its dates.');return}
    if(!commit(()=>{const current=findOption(o.id);if(current)applyCell(current,field,data)})){alert(`Could not save this. ${STORAGE_FULL}.`);return}
    render();
  };
}

export function chooseOption(id){
  const o=findOption(id);
  if(!o)return;
  const what=[o.start&&`its dates (${day(o.start)}${o.end?` → ${day(o.end)}`:''})`,o.country&&`its country (${o.country})`].filter(Boolean).join(' and ');
  if(!confirm(`Use “${o.name||'this option'}” for this trip? ${what?`The trip takes ${what}`:'Nothing about the trip changes'}${o.places?.length?`, and its places go on your bucket list`:''}. Your other options stay here.`))return;
  let added=0;
  if(!commit(()=>{added=useOption(trip(),findOption(id))})){alert(`Could not update the trip. ${STORAGE_FULL}.`);return}
  S.tab='days';render();
  if(o.places?.length)alert(added?`Added ${added} ${plural(added,'place')} to your bucket list. Drag them onto days to plan them.`:'Its places were already in your trip.');
}

// Import: reads tour, hotel and flight pages (or text pasted from one) into options, after a look at what was found.
let importRun=0,imported=[];
const IMPORT_HINT='Open the page, select everything (Ctrl+A), copy it and paste it under “A page won’t load?”.';
const describe=page=>[page.price&&`${formatMoney(page.price.amount,page.price.currency)} ${page.price.per==='group'?'for the group':'each'}`,
  page.start?`${day(page.start)}${page.end?` → ${day(page.end)}`:''}`:page.nights&&`${page.nights} ${plural(page.nights,'night')}`,page.country].filter(Boolean).map(esc).join(' · ');
const MISSING=['price','dates','places'];
const choice=(attr,index,choices,value)=>`<select ${attr}="${index}">${choices.map(([key,label])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(label)}</option>`).join('')}</select>`;

export function importDialog(){
  imported=[];importRun++;
  dialog(sheet({id:'import-form',title:'Import from web pages',body:`<p class="mut">Paste links to tour, holiday, hotel or flight pages. TripyPlan reads each page’s name, price, dates and places, then adds it to the comparison.</p>
  <label for="import-urls">Web page addresses <span class="mut">· one per line, up to 10</span></label><textarea id="import-urls" rows="3" placeholder="https://…"></textarea>
  <details class="import-paste"><summary>A page won’t load? Paste its text instead</summary><p class="field-note">Many booking sites block other programs. Open the page in your browser, select everything (Ctrl+A), copy it (Ctrl+C) and paste it here.</p>
  <textarea id="import-text" rows="4" aria-label="Text copied from a web page"></textarea><label for="import-text-url">Its address <span class="mut">· optional, saved as the option’s link</span></label><input id="import-text-url" placeholder="https://…"></details>
  <div class="plan-actions"><button type="button" class="btn" data-act="readPages">Read pages</button></div>
  <p id="import-status" class="mut" role="status"></p><ol id="import-results" class="import-results"></ol>`,
  actions:`<button type="button" class="ghost btn push" data-act="close">Cancel</button><button class="btn" id="import-add" disabled>Add to comparison</button>`}));
  $('#import-form').onsubmit=e=>{e.preventDefault();addImported()};
}

export async function readPages(){
  const addresses=[...new Set($('#import-urls').value.split(/\s+/).filter(address=>/\w\.\w/.test(address)))].slice(0,10);
  const text=$('#import-text').value.trim(),textUrl=$('#import-text-url').value.trim(),status=$('#import-status');
  if(!addresses.length&&!text){status.textContent='Paste at least one link, or the text of a page.';return}
  const run=++importRun,count=addresses.length+(text?1:0);
  status.textContent=`Reading ${count} ${plural(count,'page')}…`;$('#import-results').innerHTML='';$('#import-add').disabled=true;
  const results=await Promise.all([
    ...addresses.map(address=>fetchPage(url(address)).then(page=>({page:readTripPage(page.html,page.url,iso(new Date()))}),error=>({address,error:error.message}))),
    ...(text?[Promise.resolve({page:readTripText(text,textUrl&&url(textUrl),iso(new Date()))})]:[])]);
  if(run!==importRun||!$('#import-form'))return;
  imported=results;
  const read=results.filter(result=>result.page).length,options=optionsOf(trip());
  status.textContent=read?`Read ${read} of ${results.length} ${plural(results.length,'page')}. Check what was found, then add ${plural(read,'it','them')}. You can edit any option afterwards.`:'No page could be read.';
  $('#import-results').innerHTML=results.map((result,index)=>{
    if(!result.page)return `<li class="import-result failed"><strong>${esc(host(result.address))}</strong><p class="warn-text">${esc(result.error)}</p><p class="mut">${IMPORT_HINT}</p></li>`;
    const page=result.page,missing=MISSING.filter(key=>!page.found.includes(key)&&!(key==='dates'&&page.nights));
    // A page can start a new option, join one made from a page above it (flight + hotel), or fill in an existing one.
    const targets=[['','New option'],...results.slice(0,index).map((earlier,i)=>earlier.page&&[`page:${i}`,`With “${earlier.page.name||'page '+(i+1)}”`]).filter(Boolean),...options.map(o=>[o.id,`Add to “${o.name||'Untitled'}”`])];
    return `<li class="import-result"><div class="import-head"><input type="checkbox" data-pick="${index}" ${page.price||page.start||page.nights?"checked":""} aria-label="Add this page"><input data-name="${index}" value="${esc(page.name)}" aria-label="Option name" placeholder="Name this option"></div>
    <p>${describe(page)||'<span class="mut">No price or dates found</span>'}${page.url?` <span class="mut">· ${esc(host(page.url))}</span>`:''}</p>${page.places.length?`<p class="mut">Places: ${page.places.map(esc).join(', ')}</p>`:''}
    ${missing.length?`<p class="warn-text">Not found: ${missing.join(', ')}. You can add ${plural(missing.length,'it','them')} after importing.</p>`:''}
    <div class="row"><div><label>Add as</label>${choice('data-target',index,targets,'')}</div><div><label>Price is for</label>${choice('data-kind',index,COST_KINDS,page.kind)}</div></div></li>`;
  }).join('');
  $('#import-add').disabled=!read;
}

function addImported(){
  const value=(attr,index)=>$(`[${attr}="${index}"]`)?.value||'';
  const picks=imported.map((result,index)=>result.page&&$(`[data-pick="${index}"]`)?.checked?{index,target:value('data-target',index),page:{...result.page,name:value('data-name',index).trim()||result.page.name,kind:value('data-kind',index)}}:null).filter(Boolean);
  if(!picks.length){$('#import-status').textContent='Tick at least one page to add.';return}
  const saved=commit(()=>{
    const t=trip(),made=new Map();
    t.options=optionsOf(t);
    picks.forEach(({index,target,page})=>{
      const existing=target.startsWith('page:')?made.get(Number(target.slice(5))):t.options.find(o=>o.id===target);
      if(existing){mergeImport(existing,page);made.set(index,existing);return}
      const option={...newOption(t,S.currency),start:'',end:'',...importedFields(page),votes:0};
      t.options.push(option);made.set(index,option);
    });
  });
  if(!saved){alert(`Could not add the imported options. ${STORAGE_FULL}.`);return}
  closeDialog();S.tab='compare';render();
}
