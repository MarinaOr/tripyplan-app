// People planning on this device. Each person has their own trips (trip.owner = their id); categories
// are shared. Profiles live in this browser only: there are no passwords (anyone using the device can
// switch) and nothing syncs between devices; trips move between devices with Export/Import. Pure.
import {uid} from './util.js';

const COLORS=['#3a5bf0','#0d9488','#ea580c','#db2777','#7c3aed','#ca8a04','#15803d','#b23a2c'];
export const newPerson=(name,people=[])=>({id:'u-'+uid(),name:String(name||'').trim().slice(0,40)||'Me',color:COLORS[people.length%COLORS.length]});
// "Ana Lima" → "AL", "marina" → "M".
export const initials=name=>String(name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>[...word][0].toUpperCase()).join('')||'?';

// Data saved before profiles existed: every trip becomes the first person's ("Me" if there is none yet),
// and trips whose owner was deleted go to the first person too. Mutates and returns {people, trips}.
export function claimTrips(people,trips){
  if(!people.length&&trips.length)people.push(newPerson('Me'));
  trips.forEach(t=>{if(!people.some(person=>person.id===t.owner))t.owner=people[0]?.id});
  return {people,trips};
}
export const tripsOf=(trips,personId)=>trips.filter(t=>t.owner===personId);
// A copy of a trip for someone else: their own id, so each can change it without affecting the other.
// Attachments are shared by id; their files are only removed once no trip uses them.
export const copyTrip=(t,owner)=>({...structuredClone(t),id:uid(),owner});
