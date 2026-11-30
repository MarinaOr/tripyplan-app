// Comparing trip options (trip.options): a few candidate weeks side by side, by dates, places and
// price, converted into one currency. Pure: rates are passed in ({EUR:1, USD:1.08, …}, per euro).
import {placeItem} from './model.js';
import {D,iso,normalizedPlace,uid} from './util.js';

export const CURRENCIES=['EUR','USD','GBP','CHF','AUD','NZD','CAD','JPY','SEK','NOK','DKK','ISK','PLN','CZK','HUF','RON','TRY','MXN','BRL','ZAR','INR','THB','SGD','HKD','CNY','KRW','IDR','MYR','PHP','ILS'];
// A package (a tour, or flight and hotel together) covers every other kind of cost, so it is never "missing".
export const PACKAGE='package';
export const COST_KINDS=[[PACKAGE,'Package or tour'],['travel','Travel'],['stay','Stays'],['activities','Activities'],['food','Food & drink'],['other','Other']];
export const WEEK=7;

const addDays=(date,days)=>{const d=D(date);d.setDate(d.getDate()+days);return iso(d)};
// From its dates, else the length an imported page gave without dates (o.nights).
export const nightsOf=o=>o.start&&o.end&&o.end>o.start?Math.round((D(o.end)-D(o.start))/86400000):o.start?0:Number(o.nights)||0;
// A new option: a week from the trip's start (or from the option it copies), in the chosen currency.
export const newOption=(t,currency)=>({id:uid(),name:'',country:t?.country||'',start:t?.start||'',end:t?.start?addDays(t.start,WEEK):'',places:[],costs:{},currency,votes:0});
export const weekAfter=start=>start?addDays(start,WEEK):'';
// "Lisbon, Sintra\nPorto" → ['Lisbon','Sintra','Porto'], without repeats.
export const parsePlaces=text=>[...new Map(String(text||'').split(/[\n,;]+/).map(place=>place.trim()).filter(Boolean).map(place=>[normalizedPlace(place),place])).values()];

// → the amount in `to`, or null when either currency has no rate.
export function convert(amount,from,to,rates){
  if(from===to)return amount;
  const a=rates?.[from],b=rates?.[to];
  return a&&b?amount/a*b:null;
}

// A cost line: {amount, currency, per:'person'|'group'}. → its share per person and for the group in
// `currency`, or null when there is no amount; {missing} names a currency that can't be converted.
export function lineCost(line,people,currency,rates){
  const amount=Number(line?.amount);
  if(!line||!Number.isFinite(amount)||amount<=0)return null;
  const value=convert(amount,line.currency||currency,currency,rates);
  if(value===null)return {missing:line.currency};
  return line.per==='group'?{perPerson:value/people,group:value}:{perPerson:value,group:value*people};
}

// The kinds of cost (of those in use) an option has no price for; none when it has a package price.
export const gapsOf=(row,used)=>row.lines[PACKAGE]?[]:used.filter(kind=>kind!==PACKAGE&&!row.lines[kind]);

// Every option's costs in one currency, with the cheapest option and the lowest of each kind marked.
// → [{option, nights, lines:{kind:cost|null}, perPerson, group, perNight, missing[], cheapest, lowest:Set(kinds), extra}]
export function compareOptions(options,people,currency,rates){
  const size=Math.max(1,Number(people)||1);
  const rows=options.map(option=>{
    const lines=Object.fromEntries(COST_KINDS.map(([kind])=>[kind,lineCost(option.costs?.[kind],size,currency,rates)]));
    const known=Object.values(lines).filter(cost=>cost&&!cost.missing),missing=[...new Set(Object.values(lines).filter(cost=>cost?.missing).map(cost=>cost.missing))];
    const priced=known.length>0,perPerson=priced?known.reduce((sum,cost)=>sum+cost.perPerson,0):null,nights=nightsOf(option);
    return {option,nights,lines,missing,perPerson,group:priced?perPerson*size:null,perNight:priced&&nights?perPerson/nights:null,lowest:new Set(),cheapest:false,extra:null};
  });
  // Only options priced for every kind of cost the others have (or with a package price), and with every
  // rate, take part in "cheapest", so one that is only missing prices can't look cheap.
  const used=COST_KINDS.map(([kind])=>kind).filter(kind=>rows.some(row=>row.lines[kind]));
  const complete=rows.filter(row=>row.perPerson!==null&&!row.missing.length&&gapsOf(row,used).length===0);
  if(complete.length>1){
    const min=Math.min(...complete.map(row=>row.perPerson));
    complete.forEach(row=>{row.cheapest=row.perPerson===min;row.extra=row.perPerson-min});
  }
  used.forEach(kind=>{
    const costs=rows.map(row=>row.lines[kind]).filter(cost=>cost&&!cost.missing);
    if(costs.length<2)return;
    const low=Math.min(...costs.map(cost=>cost.perPerson));
    rows.forEach(row=>{if(row.lines[kind]?.perPerson===low)row.lowest.add(kind)});
  });
  return rows;
}

// Most votes, if one option leads.
export function favourite(options){
  const top=Math.max(0,...options.map(option=>option.votes||0));
  const leaders=options.filter(option=>(option.votes||0)===top);
  return top>0&&leaders.length===1?leaders[0]:null;
}

// Makes the option the trip's plan: its country and dates become the trip's, and its places go on the
// bucket list (places the trip already has are skipped). Mutates t (call inside commit). → places added.
export function useOption(t,option){
  if(option.country?.trim())t.country=option.country.trim();
  if(option.start){t.start=option.start;t.end=option.end&&option.end>=option.start?option.end:option.start}
  const known=new Set(t.items.flatMap(item=>[item.where,item.title]).map(normalizedPlace));
  const added=(option.places||[]).filter(place=>!known.has(normalizedPlace(place)));
  t.items.push(...added.map(place=>placeItem({title:place,where:place})));
  t.chosenOption=option.id;
  return added.length;
}

// Whole units: enough to compare trips.
export const formatMoney=(amount,currency)=>{
  try{return new Intl.NumberFormat(undefined,{style:'currency',currency,maximumFractionDigits:0,minimumFractionDigits:0}).format(amount)}
  catch(e){return `${Math.round(amount)} ${currency}`}
};
