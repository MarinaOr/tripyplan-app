// App state and its persistence. Every change to trip data goes through commit().
import {BUILTIN_TYPES,migrateTrips,typeOf} from './model.js';
import {claimTrips} from './profiles.js';

// Keeps the app's old name (Wayfile): renaming it would lose saved trips.
export const KEY='wayfile:v1';

// Persisted: trips, categories (the full, editable list shared by all trips), cur, view, currency (the Compare tab's),
// people (who plans on this device; each trip's owner is one of them) and person (who is planning now; null = choose).
// Session-only: tab, filter, q, planMap (phones: show the map above the plan), guests and staySearch (Stays tab overrides).
export const S={trips:[],people:[],person:null,categories:structuredClone(BUILTIN_TYPES),cur:null,tab:'days',filter:'all',q:'',view:'timeline',currency:'EUR',planMap:false,guests:null,staySearch:null};

// Categories are saved as `categoryList`. Data saved before categories could be deleted
// only had the custom ones, in `categories`; those are appended to the defaults.
export function load(storage=globalThis.localStorage){
  try{
    const r=JSON.parse(storage.getItem(KEY));
    if(!r||!r.trips)return;
    const {categories,categoryList,...rest}=r;
    const {people,trips}=claimTrips(Array.isArray(r.people)?r.people:[],migrateTrips(r.trips));
    // Data from before profiles: its one person is chosen already, so nothing changes for them.
    const person=people.some(p=>p.id===r.person)?r.person:'person' in r?null:people[0]?.id??null;
    Object.assign(S,rest,{trips,people,person,categories:categoryList||[...structuredClone(BUILTIN_TYPES),...(categories||[])]});
  }catch(e){}
}
export function save(storage=globalThis.localStorage){
  try{storage.setItem(KEY,JSON.stringify({trips:S.trips,people:S.people,person:S.person,categoryList:S.categories,cur:S.cur,view:S.view,currency:S.currency}));return true}
  catch(e){console.error('Could not save trip data.',e);return false}
}
// The open trip, only if it belongs to the person planning now.
export const trip=()=>S.trips.find(t=>t.id===S.cur&&t.owner===S.person);
export const person=()=>S.people.find(p=>p.id===S.person);
export const findItem=id=>trip()?.items.find(item=>item.id===id);
export const types=()=>S.categories;
export const itemType=item=>typeOf(item,S.categories);

// Apply a change to S.trips/S.categories/S.cur and save it. If saving fails (storage full),
// restore the previous data and return false. The restore swaps in fresh objects,
// so callers must look trips and items up again (trip(), findItem()) rather than
// holding references across a failed commit.
export function commit(mutate,storage){
  const before=structuredClone({trips:S.trips,people:S.people,person:S.person,categories:S.categories,cur:S.cur});
  mutate();
  if(save(storage))return true;
  Object.assign(S,before);
  return false;
}
