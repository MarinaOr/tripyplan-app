// A trip at a glance, for its header and its card on the trips page: the countdown and how much of
// the plan is done (places, stays saved and booked, journeys chosen). Pure.
import {baseStays} from './nights.js';
import {chosenFor,routeLegs} from './transport.js';
import {D} from './util.js';

const daysBetween=(a,b)=>Math.round((D(b)-D(a))/86400000);
export const tripLength=t=>t.start&&t.end&&t.end>=t.start?daysBetween(t.start,t.end)+1:0;

// today: 'YYYY-MM-DD'. → "In 90 days", "Tomorrow", "Day 3 of 13", "Finished" or ''.
export function countdown(t,today){
  if(!t.start)return '';
  const until=daysBetween(today,t.start),length=tripLength(t);
  if(until>1)return `In ${until} days`;
  if(until===1)return 'Tomorrow';
  if(t.end&&today>t.end)return 'Finished';
  return length?`Day ${daysBetween(t.start,today)+1} of ${length}`:'Today';
}

export function tripStats(t){
  const stays=baseStays(t),legs=routeLegs(t);
  return {
    days:tripLength(t),
    places:new Set(t.items.filter(item=>item.type==='place'&&item.date).map(item=>item.where?.trim().toLowerCase()||item.title)).size,
    stays:stays.length,
    staysBooked:stays.filter(stay=>stay.stays.length&&stay.stays.every(item=>item.booked==='yes')).length,
    journeys:legs.length,
    journeysChosen:legs.filter(leg=>chosenFor(t,leg)).length,
  };
}
