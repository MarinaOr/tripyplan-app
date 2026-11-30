// "Plan with a free chatbot": TripyPlan writes the question, the user asks it in their own free
// Claude, ChatGPT or Gemini chat, then pastes the answer back. Nothing is sent from TripyPlan itself.
// The parsed plan is saved on the trip as chatPlan and shown on the Suggestions tab.
import {profileOf} from '../model.js';
import {arrivalDay} from '../nights.js';
import {applyRoute,parsePlan,scheduleRoute,tripDays,tripPrompt} from '../plan.js';
import {commit,S,trip} from '../store.js';
import {$,esc,fmt,iso,plural} from '../util.js';
import {render} from './app.js';
import {closeDialog,dialog,sheet} from './forms.js';

// q= opens the chat with the question filled in; Gemini has no such link, so it relies on the copy.
const CHATBOTS=[
  {name:'Claude',url:q=>'https://claude.ai/new?q='+encodeURIComponent(q)},
  {name:'ChatGPT',url:q=>'https://chatgpt.com/?q='+encodeURIComponent(q)},
  {name:'Gemini',url:()=>'https://gemini.google.com/app'},
];
const profileIsEmpty=t=>{const p=profileOf(t);return !p.travelers&&!p.people&&!p.ages&&!p.pace&&!p.budget&&!p.transport&&!p.interests.length&&!p.notes};

async function copyQuestion(){
  const box=$('#plan-question'),status=$('#plan-status');
  try{await navigator.clipboard.writeText(box.value)}
  catch(e){box.select();document.execCommand('copy')}
  status.textContent='Question copied. If the chat opens empty, paste it in (Ctrl+V).';
}

export function planDialog(){
  const t=trip();
  if(!t)return;
  const question=tripPrompt(t);
  dialog(sheet({id:'f',title:'Plan with a free chatbot',body:`
  <p class="mut">Ask your free Claude, ChatGPT or Gemini chat for a route with how many days to stay in each place. TripyPlan doesn’t send anything: it opens the chat with the question, and you paste the answer back here.</p>
  ${profileIsEmpty(t)?'<p class="plan-hint">Tip: tell us who is travelling and what you enjoy for a better plan. <button type="button" class="link-btn" data-act="editTrip">Add trip details</button></p>':''}
  <h3 class="plan-step">1. Ask the chatbot</h3>
  <div class="plan-bots">${CHATBOTS.map(bot=>`<a class="btn ghost" target="_blank" rel="noopener" href="${esc(bot.url(question))}" data-copy>Open ${bot.name}</a>`).join('')}<button type="button" class="btn ghost" data-copy>Copy question</button></div>
  <details class="plan-question"><summary>See the question</summary><textarea id="plan-question" rows="10" readonly>${esc(question)}</textarea></details>
  <h3 class="plan-step">2. Paste the whole answer</h3>
  <textarea id="plan-answer" rows="6" placeholder="Paste the chatbot’s answer here. TripyPlan reads the plan from its JSON part."></textarea>
  <p id="plan-status" class="field-note" role="status"></p>`,
  actions:`<button type="button" class="ghost btn push" data-act="close">Cancel</button><button type="button" class="btn" data-act="usePlan">Use this plan</button>`}));
  // Links open the chat themselves; the copy is the fallback when the chat opens empty (Gemini, or not signed in).
  $('#f').addEventListener('click',e=>{if(e.target.closest('[data-copy]'))copyQuestion()});
}

export function usePlan(){
  const status=$('#plan-status');
  let plan;
  try{plan=parsePlan($('#plan-answer').value)}catch(error){status.textContent=error.message;return}
  if(!commit(()=>{trip().chatPlan={...plan,savedAt:iso(new Date())}})){status.textContent='Could not save the plan. Browser storage may be full.';return}
  closeDialog();S.tab='suggestions';render();
}
export function applyPlan(){
  const t=trip();
  if(!t?.chatPlan)return;
  let result;
  if(!commit(()=>{result=applyRoute(trip(),trip().chatPlan.route)})){alert('Could not add the plan to your trip. Browser storage may be full.');return}
  const parts=[result.added&&`added ${result.added} ${plural(result.added,'place')}`,result.scheduled&&`scheduled ${result.scheduled} from your bucket list`,result.kept&&`kept ${result.kept} you had already planned`].filter(Boolean);
  alert(`Plan added: ${parts.join(', ')||'nothing new to add'}.`);
  S.tab='days';render();
}
export function removePlan(){
  if(!confirm('Remove this plan? Places already added to your trip stay.'))return;
  if(!commit(()=>{delete trip().chatPlan})){alert('Could not remove the plan. Browser storage may be full.');return}
  render();
}

// The Suggestions tab's plan section: the saved plan, or the invitation to make one.
export function planSection(t){
  const plan=t.chatPlan;
  if(!plan?.route?.length)return `<section class="plan-card"><h3>How many days in each place?</h3><p class="mut">Get a route that fits ${profileIsEmpty(t)?'your trip':'who you are and what you enjoy'}, with days per place, from your free Claude, ChatGPT or Gemini chat.</p><button type="button" class="btn" data-act="planChat">Plan with a free chatbot</button></section>`;
  const arrival=arrivalDay(t),dates=scheduleRoute(plan.route,arrival),total=plan.route.reduce((sum,stop)=>sum+stop.days,0),days=tripDays({start:arrival,end:t.end});
  return `<section class="plan-card"><div class="plan-head"><h3>Your route · ${total} ${plural(total,'day')}</h3><span class="mut">${days&&days!==total?`You have ${days} days${arrival!==t.start?' after you arrive':''}`:''}</span></div>
  <ol class="plan-route">${plan.route.map((stop,index)=>`<li><div class="plan-stop"><span class="plan-days">${stop.days}<small>${plural(stop.days,'day')}</small></span><div><strong>${esc(stop.place)}</strong>${dates[index]?`<span class="mut"> · from ${esc(fmt(dates[index]))}</span>`:''}
    ${stop.why?`<p>${esc(stop.why)}</p>`:''}${stop.highlights.length?`<ul>${stop.highlights.map(h=>`<li>${esc(h)}</li>`).join('')}</ul>`:''}${stop.dayTrips?.length?`<p class="mut">Day trips: ${stop.dayTrips.map(esc).join(', ')}</p>`:''}
    <button type="button" class="guide-chip" data-act="guide" data-name="${esc(stop.place)}" data-country="${esc(t.country||'')}">Guide</button></div></div></li>`).join('')}</ol>
  ${plan.tips?.length?`<details class="plan-tips"><summary>Tips</summary><ul>${plan.tips.map(tip=>`<li>${esc(tip)}</li>`).join('')}</ul></details>`:''}
  <div class="plan-actions"><button type="button" class="btn" data-act="applyPlan">${t.start?'Add to calendar':'Add to bucket list'}</button><button type="button" class="ghost btn" data-act="planChat">Ask again</button><button type="button" class="ghost btn del" data-act="removePlan">Remove plan</button></div>
  <p class="mut plan-note">${t.start?'Each place is added on the day you arrive, with its highlights in the notes. Places you already scheduled stay as they are.':'Add trip dates to put the route on your calendar.'} Suggestions come from a chatbot: check opening times and distances before you book.</p></section>`;
}
