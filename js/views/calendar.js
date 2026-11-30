// Month-grid view of the plan. Shows up to VISIBLE_EVENTS per day; the rest sit
// behind a "+N more" button (data-act="moreEvents") that un-hides them in place.
import {itemType} from '../store.js';
import {byTime,D,esc,iso,plural,validCalendarDate} from '../util.js';

const VISIBLE_EVENTS=3;
const WEEKDAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

function calendarEvent(item,hidden){
  const {label,color}=itemType(item);
  const title=[item.time,item.title||label].filter(Boolean).join(' · ');
  return `<button type="button" class="calendar-event" draggable="true" style="--event-color:${esc(color)}" data-act="edit" data-id="${esc(item.id)}" title="${esc(title)}" aria-label="Drag ${esc(title)} to another date, or open for details"${hidden?' hidden':''}>${esc(title)}</button>`;
}

export function renderCalendar(t,dated){
  const dateValues=dated.map(item=>item.date).filter(validCalendarDate);
  if(validCalendarDate(t.start))dateValues.push(t.start);
  if(validCalendarDate(t.end))dateValues.push(t.end);
  if(!dateValues.length)return `<div class="empty">Add trip dates or save something with a date and it shows up here.</div>`;

  const eventsByDate=new Map();
  dated.forEach(item=>{
    if(!validCalendarDate(item.date))return;
    if(!eventsByDate.has(item.date))eventsByDate.set(item.date,[]);
    eventsByDate.get(item.date).push(item);
  });
  eventsByDate.forEach(items=>items.sort((a,b)=>byTime(a,b)||(a.title||'').localeCompare(b.title||'')));

  dateValues.sort();
  const first=D(dateValues[0]),last=D(dateValues[dateValues.length-1]);
  const firstMonth=new Date(first.getFullYear(),first.getMonth(),1);
  const lastMonth=new Date(last.getFullYear(),last.getMonth(),1);
  const today=iso(new Date());
  let html='';

  for(let month=new Date(firstMonth);month<=lastMonth;month.setMonth(month.getMonth()+1)){
    const year=month.getFullYear(),monthIndex=month.getMonth();
    const offset=(new Date(year,monthIndex,1).getDay()+6)%7; // Monday-first
    const daysInMonth=new Date(year,monthIndex+1,0).getDate();
    const cellCount=Math.ceil((offset+daysInMonth)/7)*7;
    const monthName=esc(month.toLocaleDateString(undefined,{month:'long',year:'numeric'}));
    html+=`<section class="calendar-month" aria-label="${monthName}"><h2>${monthName}</h2><div class="calendar-weekdays" aria-hidden="true">${WEEKDAYS.map(day=>`<span>${day}</span>`).join('')}</div><div class="calendar-grid">`;
    for(let index=0;index<cellCount;index++){
      const date=new Date(year,monthIndex,1-offset+index),dateKey=iso(date);
      const items=eventsByDate.get(dateKey)||[];
      const hiddenCount=Math.max(0,items.length-VISIBLE_EVENTS);
      html+=`<section class="calendar-cell${date.getMonth()!==monthIndex?' outside':''}${dateKey===today?' today':''}" data-drop-date="${dateKey}" aria-label="${dateKey}, drop an item here to reschedule it"><div class="calendar-date"><time datetime="${dateKey}">${date.getDate()}</time><button type="button" class="calendar-add" data-act="add" data-date="${dateKey}" aria-label="Add item on ${dateKey}">+</button></div><div class="calendar-events">`;
      html+=items.map((item,i)=>calendarEvent(item,i>=VISIBLE_EVENTS)).join('');
      if(hiddenCount)html+=`<button type="button" class="calendar-more" data-act="moreEvents" aria-label="Show ${hiddenCount} more ${plural(hiddenCount,'event')}">+${hiddenCount} more</button>`;
      html+=`</div></section>`;
    }
    html+=`</div></section>`;
  }
  return html;
}
