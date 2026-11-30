// Reading Wikivoyage wikitext: the sections of an article, its See/Do listings and its
// destination lists (Cities, Other destinations, Districts, Go next). Pure.

// The article's top-level (==Heading==) sections → {Heading: text, subsections included}.
export function sections(wikitext){
  const out={},parts=String(wikitext||'').split(/^==([^=].*?)==\s*$/m);
  for(let i=1;i<parts.length;i+=2)out[parts[i].trim()]=parts[i+1]||'';
  return out;
}

// End index of the {{…}} or [[…]] that starts at i, honouring nesting; -1 if unclosed.
function closing(text,i){
  const open=text.slice(i,i+2),close=open==='{{'?'}}':']]';
  let depth=0;
  for(let j=i;j<text.length-1;j++){
    const pair=text.slice(j,j+2);
    if(pair==='{{'||pair==='[['){depth++;j++}
    else if(pair==='}}'||pair===']]'){depth--;j++;if(depth===0)return pair===close?j+1:-1}
  }
  return -1;
}
// Every top-level template in text → [{name, params:{key: value}}]. Unnamed params are keyed 1, 2…
export function templates(text){
  const out=[];
  for(let i=text.indexOf('{{');i>=0;i=text.indexOf('{{',i)){
    const end=closing(text,i);
    if(end<0)break;
    const inner=text.slice(i+2,end-2),fields=[];
    let start=0;
    for(let j=0;j<inner.length;j++){
      const pair=inner.slice(j,j+2);
      if(pair==='{{'||pair==='[['){const e=closing(inner,j);if(e<0)break;j=e-1}
      else if(inner[j]==='|'){fields.push(inner.slice(start,j));start=j+1}
    }
    fields.push(inner.slice(start));
    const params={};let n=0;
    fields.slice(1).forEach(field=>{
      const eq=field.indexOf('='),key=eq>=0?field.slice(0,eq).trim():'';
      if(eq>=0&&/^[\w ]+$/.test(key))params[key.toLowerCase()]=field.slice(eq+1).trim();
      else params[++n]=field.trim();
    });
    out.push({name:fields[0].trim().toLowerCase(),params,start:i,end});
    i=end;
  }
  return out;
}

// Wikitext → readable plain text: links keep their label, templates, files, refs and markup go.
export function plainText(text){
  let s=String(text||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g,'');
  for(const t of templates(s).reverse()){
    const keep=t.name==='unesco'?'UNESCO World Heritage Site':t.name==='marker'||t.name==='listing'||['see','do','eat','drink','buy','sleep','go'].includes(t.name)?t.params.name||'':t.name==='lang'||t.name==='lang-pt'?t.params[2]||t.params[1]||'':'';
    s=s.slice(0,t.start)+keep+s.slice(t.end);
  }
  for(let i=s.search(/\[\[(?:File|Image):/i);i>=0;i=s.search(/\[\[(?:File|Image):/i)){
    const end=closing(s,i);
    s=s.slice(0,i)+(end<0?'':s.slice(end));
  }
  return s
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g,'$2').replace(/\[\[([^\]]*)\]\]/g,(m,link)=>link.split('/').pop())
    .replace(/\[https?:\/\/\S+ ([^\]]*)\]/g,'$1').replace(/\[https?:\/\/\S+\]/g,'')
    .replace(/'''?/g,'').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ')
    .replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim();
}
const firstSentences=(text,max=280)=>{
  const s=plainText(text).replace(/\s+/g,' ');
  if(s.length<=max)return s.replace(/[\s,;:–—-]+$/,'');
  const cut=s.slice(0,max),stop=cut.lastIndexOf('. ');
  return (stop>max/3?cut.slice(0,stop+1):cut.replace(/\s+\S*$/,'')+'…');
};
const coord=value=>{const n=Number.parseFloat(value);return Number.isFinite(n)?n:null};
const LISTING_KINDS=['see','do','eat','drink','buy','sleep','go'];

// See/Do/… listings in a section: {{see|name=…}} and {{listing|type=see|…}} templates, plus
// bullet lines that start with a '''bold name'''. → [{name, alt, description, lat, lon, url, wikipedia, price, hours}]
export function listings(text){
  const out=[],seen=new Set();
  const add=listing=>{const key=listing.name.toLowerCase();if(listing.name&&!seen.has(key)){seen.add(key);out.push(listing)}};
  for(const t of templates(String(text||''))){
    if(!LISTING_KINDS.includes(t.name)&&t.name!=='listing')continue;
    const p=t.params;
    add({name:plainText(p.name||''),alt:plainText(p.alt||''),description:firstSentences(p.content||''),lat:coord(p.lat),lon:coord(p.long),
      url:/^https?:\/\//.test(p.url||'')?p.url:'',wikipedia:p.wikipedia||'',price:plainText(p.price||''),hours:plainText(p.hours||'')});
  }
  String(text||'').split('\n').forEach(line=>{
    const m=line.match(/^\*+\s*'''(.+?)'''(.*)$/);
    if(!m)return;
    add({name:plainText(m[1]),alt:'',description:firstSentences(m[2].replace(/^[\s,.:;–—-]+/,'')),lat:null,lon:null,url:'',wikipedia:'',price:'',hours:''});
  });
  return out;
}

// Linked destinations (Cities, Other destinations, Districts, Go next), from bullet lists and
// {{Regionlist|region1name=[[Lisbon/Alfama|Alfama]]|region1description=…}}.
// → [{name, page, description, lat, lon}]; page is the linked Wikivoyage article.
export function destinations(text){
  const out=[],seen=new Set();
  templates(String(text||'')).filter(t=>t.name==='regionlist').forEach(({params})=>{
    for(let n=1;params[`region${n}name`]!==undefined;n++){
      const link=params[`region${n}name`].match(/\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/),page=link?.[1].trim();
      if(!link||seen.has(page.toLowerCase()))continue;
      seen.add(page.toLowerCase());
      out.push({name:plainText(link[2]||page.split('/').pop()),page,description:firstSentences(params[`region${n}description`]||'',200),lat:null,lon:null});
    }
  });
  String(text||'').split('\n').forEach(line=>{
    if(!/^\*/.test(line))return;
    const marker=templates(line).find(t=>t.name==='marker');
    const linkSource=marker?marker.params.name||'':line;
    const link=linkSource.match(/\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/);
    if(!link||/^(File|Image|Category):/i.test(link[1]))return;
    const page=link[1].trim(),name=plainText(link[2]||page.split('/').pop());
    if(!name||seen.has(page.toLowerCase()))return;
    seen.add(page.toLowerCase());
    // What follows the link, minus a leading "(local name)" and dash: "(''Lisboa'') – the capital" → "the capital".
    const rest=plainText(marker?line.slice(marker.end):line.slice(line.indexOf(link[0])+link[0].length)).replace(/^\s*\([^)]*\)/,'').replace(/^[\s,.:;–—-]+/,'');
    out.push({name,page,description:firstSentences(rest,200),
      lat:coord(marker?.params.lat),lon:coord(marker?.params.long)});
  });
  return out;
}

const MAX_LISTINGS=30;
const pick=(all,names)=>names.map(name=>all[name]||'').join('\n');
// A place's guide from its Wikivoyage article.
export function placeGuide(wikitext){
  const all=sections(wikitext),see=pick(all,['See']);
  return {
    see:listings(see).slice(0,MAX_LISTINGS),
    do:listings(pick(all,['Do'])).slice(0,MAX_LISTINGS),
    // Big cities keep their listings in district articles; their See section is an overview.
    seeOverview:listings(see).length?'':firstSentences(see,600),
    districts:destinations(pick(all,['Districts'])),
    goNext:destinations(pick(all,['Go next'])),
    disambiguation:/\{\{\s*disamb/i.test(wikitext||''),
  };
}
// A country's suggested destinations from its Wikivoyage article.
export function countryGuide(wikitext){
  const all=sections(wikitext);
  return {cities:destinations(all.Cities),other:destinations(all['Other destinations']),itineraries:destinations(all.Itineraries)};
}
