// "Who's planning?": choosing, adding, renaming and deleting the people who plan on this device,
// the person chip on the trips page, and copying a trip to someone else.
import {cleanUpAttachments} from '../attachments.js';
import {attachmentIds} from '../model.js';
import {copyTrip,initials,newPerson,tripsOf} from '../profiles.js';
import {commit,person,S,save,trip} from '../store.js';
import {$,esc,plural} from '../util.js';
import {installButton} from '../pwa.js';
import {render} from './app.js';
import {closeDialog,dialog,sheet} from './forms.js';

const avatar=(p,size='')=>`<span class="avatar ${size}" style="--c:${esc(p.color)}" aria-hidden="true">${esc(initials(p.name))}</span>`;
const STORAGE_FULL='Browser storage may be full.';

export function peopleScreen(){
  const first=!S.people.length;
  return `<header class="home-head"><div><p class="eyebrow">TripyPlan</p><h1>${first?'Welcome to TripyPlan':'Who’s planning?'}</h1>
    <p class="mut">${first?'Plan where to go, where to sleep and how to get there. Start with your name.':'Each person has their own trips on this device.'}</p></div><div class="top-actions">${installButton()}</div></header>
  ${first?'':`<div class="people-grid">${S.people.map(p=>{const n=tripsOf(S.trips,p.id).length;return `<div class="person-card">
    <button type="button" class="person-pick" data-act="pickPerson" data-id="${esc(p.id)}">${avatar(p,'big')}<b>${esc(p.name)}</b><span class="mut">${n} ${plural(n,'trip')}</span></button>
    <details class="person-menu" data-act="menu"><summary aria-label="Options for ${esc(p.name)}">⋯</summary><div class="more-list"><button type="button" data-act="renamePerson" data-id="${esc(p.id)}">Rename</button><button type="button" class="del" data-act="deletePerson" data-id="${esc(p.id)}">Delete…</button></div></details></div>`}).join('')}</div>`}
  <form id="person-form" class="add-person"><label for="person-name">${first?'Your name':'Add a person'}</label><div class="row"><input id="person-name" maxlength="40" autocomplete="given-name" placeholder="${first?'e.g. Marina':'Name'}" ${first?'autofocus':''}><button class="btn">${first?'Start planning':'+ Add'}</button></div></form>
  <p class="mut privacy-note">Profiles stay on this device and have no passwords, so anyone using it can switch between them. To take a trip to another phone or computer, export it from the trip’s ⋯ menu and import it there.</p>`;
}
// The chip on the trips page: who is planning, and the way back to "Who's planning?".
export const personChip=()=>{const p=person();return p?`<button type="button" class="person-chip" data-act="people" title="Switch person">${avatar(p,'small')}<span>${esc(p.name)}</span><span class="mut">Switch</span></button>`:''};

export function addPerson(){
  const input=$('#person-name'),name=input?.value.trim();
  if(!name){input?.focus();return}
  const created=newPerson(name,S.people);
  if(!commit(()=>{S.people.push(created);S.person=created.id;S.cur=null})){alert(`Could not add ${name}. ${STORAGE_FULL}`);return}
  render();
}
export function pickPerson(id){
  if(!S.people.some(p=>p.id===id))return;
  S.person=id;S.cur=null;S.tab='days';save();render();
}
export const choosePerson=()=>{S.person=null;S.cur=null;save();render()};
export function renamePerson(id){
  const p=S.people.find(x=>x.id===id);
  const name=p&&prompt('New name',p.name)?.trim();
  if(!name)return;
  if(!commit(()=>{S.people.find(x=>x.id===id).name=name.slice(0,40)})){alert(`Could not rename. ${STORAGE_FULL}`);return}
  render();
}
export function deletePerson(id){
  const p=S.people.find(x=>x.id===id);
  if(!p)return;
  const theirs=tripsOf(S.trips,id);
  if(!confirm(`Delete ${p.name}${theirs.length?` and ${theirs.length} ${plural(theirs.length,'trip')}`:''}? This can’t be undone.`))return;
  if(!commit(()=>{S.people=S.people.filter(x=>x.id!==id);S.trips=S.trips.filter(t=>t.owner!==id);if(S.person===id){S.person=null;S.cur=null}})){alert(`Could not delete. ${STORAGE_FULL}`);return}
  render();
  cleanUpAttachments(attachmentIds(theirs.flatMap(t=>t.items)),'Deleted, but some files could not be cleaned up');
}

// "Copy to someone else…" in a trip's ⋯ menu (only when there is someone else).
export function copyTripDialog(){
  const others=S.people.filter(p=>p.id!==S.person);
  if(!trip()||!others.length)return;
  dialog(sheet({tag:'div',id:'copy-trip',title:`Copy “${esc(trip().name)}” to…`,body:`<p class="mut">They get their own copy to change; yours stays as it is.</p>
    <div class="night-choices">${others.map(p=>`<button type="button" class="night-choice person-choice" data-act="copyTripTo" data-id="${esc(p.id)}">${avatar(p,'small')} ${esc(p.name)}</button>`).join('')}</div>`,
    actions:'<button type="button" class="ghost btn push" data-act="close">Cancel</button>'}));
}
export function copyTripTo(id){
  const to=S.people.find(p=>p.id===id),t=trip();
  if(!to||!t)return;
  if(!commit(()=>S.trips.push(copyTrip(trip(),id)))){alert(`Could not copy the trip. ${STORAGE_FULL}`);return}
  closeDialog();
  alert(`Copied to ${to.name}. Switch to ${to.name} to see it.`);
}
