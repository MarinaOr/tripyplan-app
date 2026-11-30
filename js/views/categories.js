// "Manage categories" dialog, opened from the item form, the Wallet or the trips page. It has
// its own <dialog id="dlg-categories"> so it can sit on top of an open item form. Any category
// can be deleted, including the defaults, which "Restore default categories" brings back.
import {missingDefaults} from '../model.js';
import {S,types} from '../store.js';
import {esc,plural} from '../util.js';
import {dialog,sheet} from './forms.js';

export const usageOf=key=>S.trips.reduce((count,t)=>count+t.items.filter(item=>item.type===key).length,0);

export function categoriesDialog(){
  const list=types(),missing=missingDefaults(list);
  dialog(sheet({tag:'div',id:'categories',title:'Categories',body:`<p class="mut">Shared by all your trips. Deleting a category moves its items to Other.</p>
  <ul class="category-list">${list.map(type=>{const used=usageOf(type.key);return `<li class="category-row"><span class="swatch" style="background:${esc(type.color)}"></span><span class="name">${esc(type.label)}${type.key==='place'?' <span class="mut">· bucket list</span>':''}</span><span class="mut">${used} ${plural(used,'item')}</span><button type="button" class="ghost btn del" data-act="deleteCategory" data-key="${esc(type.key)}" aria-label="Delete ${esc(type.label)}">Delete</button></li>`}).join('')||'<li class="mut">No categories. Add one from an item’s Category menu, or restore the defaults.</li>'}</ul>`,
  actions:`${missing.length?`<button type="button" class="ghost btn" data-act="restoreCategories">Restore defaults (${missing.length})</button>`:''}<button type="button" class="btn push" data-act="close">Done</button>`}),'dlg-categories');
}
