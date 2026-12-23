'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
const icons = {
  search: '<circle cx="10.8" cy="10.8" r="7.7"/><path d="m16.4 16.4 5 5"/>',
  moon: '<path d="M20.9 14.4A9.55 9.55 0 0 1 9.6 3.1a9.5 9.5 0 1 0 11.3 11.3Z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.5 1.5m12.6 12.6 1.5 1.5m0-15.6-1.5 1.5M5.7 18.3l-1.5 1.5"/>',
  filters: '<path d="M3 5h10m4 0h4M3 12h4m4 0h10M3 19h11m4 0h3"/><circle cx="15" cy="5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="19" r="2"/>',
  desc: '<path d="M3 5h18M3 12h12M3 19h6"/>', asc: '<path d="M3 19h18M3 12h12M3 5h6"/>',
  chevron: '<path d="m5.8 9 6.2 6.1L18.2 9"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>', edit: '<path d="m15 5 4 4M4 20l1-5L17 3a2.85 2.85 0 0 1 4 4L9 19Z"/>',
  download: '<path d="M4 15v4q0 1 1 1h14q1 0 1-1v-4M12 3v12m-5-5 5 5 5-5"/>',
  check: '<path d="m4 13 5 5L20 6"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const logos = {
  OpenAI: `<g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" transform="rotate(0 12 12)">${Array.from({length:6},(_,i)=>`<path transform="rotate(${i*60} 12 12)" d="M16.71 3.85A5.5 5.5 0 0 0 6.5 6.7v5.65l7.95 4.59"/>`).join('')}</g>`,
  Anthropic: `<g fill="#dc7047">${[0, 28, 56, 91, 116, 149, 178, 207, 235, 264, 298, 327].map((a,i)=>`<path transform="rotate(${a} 12 12)" d="M11.35 12.3 10.8 ${i%3 ? .65 : 1.5} 13.1 ${i%3 ? .35 : 1.1} 12.65 12.3Z"/>`).join('')}</g>`,
  Google: `<path fill="#4285f4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.09-1.92 3.27-4.75 3.27-8.1Z"/><path fill="#34a853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84A11 11 0 0 0 12 23Z"/><path fill="#fbbc05" d="M5.84 14.09a6.59 6.59 0 0 1 0-4.18V7.07H2.16a11.03 11.03 0 0 0 0 9.86Z"/><path fill="#ea4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.61 10.61 0 0 0 12 1 11 11 0 0 0 2.16 7.07l3.68 2.84C6.71 7.31 9.14 5.38 12 5.38Z"/>`
};
const logo = v => `<svg role="img" aria-label="${v}" viewBox="0 0 24 24" class="vendor-logo">${logos[v]}</svg>`;
const maker = v => `<span class="maker"><span aria-hidden="true">${logo(v)}</span><span>${v}</span></span>`;
const vendors = Object.keys(logos);
const labels = {
  '讨论分档':['plain','按综合能力归入相应档位，图谱中省略常规标注。'],
  '内部候选':['purple','按候选代号记录，名称和能力定位仍待核实。'],
  '传闻预测':['amber','依据传闻推测的名称或位置，等待后续验证。'],
  '暂定':['slate','当前资料可供初步定位，后续可按更多结果调整。'],
  '专项暂定':['slate','主要依据专项表现暂定，综合能力有待补充。'],
  '实验配置':['blue','使用指定的实验设置，和常规配置分开记录。'],
  '下沿':['blue','位于本档内偏低的一侧。'],
  '上沿':['blue','位于本档内偏高的一侧。'],
  'G5 标杆':['green','用于确定 G5 档位的参考模型。']
};
const tag = (label, showAll=false) => label==='讨论分档' && !showAll ? '' :
  `<span class="tag ${labels[label][0]}">${escapeText(label)}</span>`;
const data = window.ATLAS;
const editable = Number.isInteger(data.revision);
const tiers = Object.keys(data.tiers).reverse();
const mainGroup = tier => tier.match(/^G\d+/)[0];
const all = tiers.flatMap(tier => data.tiers[tier].map(m => ({status:'讨论分档', ...m, tier})));
all.forEach((m, i) => m.key=i);
const filled = [...new Set(all.map(m=>m.tier))];
const groups = [...new Set(filled.map(mainGroup))];
const state = {page:'atlas', group:'', sort:'desc', vendors:[], labels:[], compare:[]};
const modelName = m => `<button type="button" class="model" data-model="${m.key}"><span>${escapeText(m.name)}</span>${tag(m.status)}</button>`;
const tierText = t => t.replace('-', '−');
const tierButton = t => `<button class="tier" data-tier="${t}">${tierText(t)}</button>`;
const stamp = s => s ? s.replaceAll('-','.') : '—';
const modal = $('#panel');
const inside = $('#inside');
const counts = rows => `${rows.length} 个模型与配置`;
function syncTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#theme').innerHTML=icon(dark?'sun':'moon');
  $('#theme').setAttribute('aria-label',dark?'切换浅色模式':'切换深色模式');
  $('meta[name="theme-color"]').content = dark ? '#10141e' : '#ffffff';
}
function sortRows(rows) {
  if(state.sort==='date') return rows.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  if(state.sort==='name') return rows.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
  if(state.sort==='asc') rows.sort((a,b)=>tiers.indexOf(b.tier)-tiers.indexOf(a.tier));
  return rows;
}
function entries() {
  return sortRows(all.filter(m=>
    (!state.group || mainGroup(m.tier)===state.group) &&
    (!state.vendors.length || state.vendors.includes(m.vendor)) &&
    (!state.labels.length || state.labels.includes(m.status))
  ));
}
function options(list,selected) {
  return list.map(([k,v])=>`<option value="${escapeText(k)}" ${k===selected?'selected':''}>${escapeText(v)}</option>`).join('');
}
function draw() {
  const atlas = state.page==='atlas', rows = entries(), current = [...new Set(rows.map(m=>m.tier))];
  const sorts = {desc:'从高到低',asc:'从低到高',...(!atlas?{date:'日期最新',name:'名称 A–Z'}:{})};
  $('#sort').innerHTML=options(Object.entries(sorts),state.sort);
  $('#sort-icon').innerHTML=icon(state.sort==='asc'?'asc':'desc');
  $('#sort-text').textContent=sorts[state.sort];
  $('#generations').innerHTML=['',...groups].map(g=>`<button data-group="${g}" aria-pressed="${state.group===g}">${g||'全部'}</button>`).join('');
  const active = [...state.vendors,...state.labels];
  $('#applied').hidden=!active.length;
  $('#applied').innerHTML=active.map(item=>`<button class="chip" data-remove="${item}">${item}${icon('close')}</button>`).join('') + '<button class="text-button" data-clear="filters">清除筛选</button>';
  $('#filter-count').hidden=!active.length;
  $('#filter-count').textContent=active.length;
  $('#count').textContent=counts(rows)+' · '+current.length+' 个档位';
  $('#csv').disabled=!rows.length;
  $('#results').innerHTML=rows.length ? atlas ? atlasTable(rows,current) : indexTable(rows) :
    '<div class="empty">当前范围内没有匹配的模型。<button class="text-button" data-clear="all">显示全部模型</button></div>';
}
function atlasTable(rows, current) {
  const columns=vendors.filter(v=>!state.vendors.length||state.vendors.includes(v));
  return `<table class="matrix" aria-label="按能力档位对照"><thead><tr><th scope="col">世代</th>${columns.map(v=>`<th scope="col">${maker(v)}</th>`).join('')}</tr></thead><tbody>${current.map(t=>{
    const group=rows.filter(m=>m.tier===t);
    return `<tr data-row="${t}"><th scope="row">${tierButton(t)}</th>${columns.map(v=>{
      const models=group.filter(m=>m.vendor===v);
      return models.length ? `<td><span class="mobile-logo">${logo(v)}</span><div class="cell">${models.map(modelName).join('')}</div></td>` : '<td class="absent">—</td>';
    }).join('')}</tr>`;
  }).join('')}</tbody></table>`;
}
function indexTable(rows) {
  return `<table class="list" aria-label="模型索引"><thead><tr><th>模型与配置</th><th>厂商</th><th>档位</th><th>年表日期</th></tr></thead><tbody>${rows.map(m=>
    `<tr><td>${modelName(m)}</td><td>${maker(m.vendor)}</td><td>${tierButton(m.tier)}</td><td>${stamp(m.date)}</td></tr>`).join('')}</tbody></table>`;
}
function renderPage() {
  const hash=location.hash.slice(1);
  const next = ['index','guide'].includes(hash) ? hash : 'atlas';
  if(next!==state.page) {
    if(!['asc','desc'].includes(state.sort)) state.sort='desc';
    state.page=next;
  }
  const details={
    atlas:['大模型世代图谱','按能力分档，横向对照三家厂商的模型与配置。'],
    index:['模型索引','查看每个模型的能力档位与年表记录日期。'],
    guide:['分代说明','读懂能力档位、推理配置和候选模型的标注。']
  }[next];
  $$('nav a').forEach(a=>a.hash==='#'+next?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('#title').textContent=details[0];
  document.title=details[0]+' · Model Atlas';
  $('#subtitle').textContent=details[1];
  $('#browse').hidden=next==='guide';
  $('#guide').hidden=next!=='guide';
  if(next!=='guide') draw();
  window.scrollTo(0,0);
}
function locate(tier, key=null) {
  modal.close();
  state.vendors=[];state.labels=[];state.group='';
  if(location.hash!=='#atlas') history.pushState(null,'','#atlas');
  renderPage();
  const target = key===null ? $(`[data-row="${tier}"] .tier`) : $(`#results [data-model="${key}"]`);
  if(!target) return;
  target.scrollIntoView({block:'center'});
  target.focus({preventScroll:true});
  target.closest('tr').classList.add('spotlight');
  target.classList.add('located');
  window.setTimeout(()=>{target.closest('tr')?.classList.remove('spotlight');target.classList.remove('located')},2700);
}
function panel(title,body,mode,focus) {
  modal.className=mode;
  inside.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-close aria-label="关闭">${icon('close')}</button></div>${body}`;
  if(!modal.open) modal.showModal();
  (focus ? $(focus) : $('[data-close]')).focus({preventScroll:true});
  modal.scrollTop=0;
}
function openFilters() {
  function choices(type,list,active) {
    return list.map(k=>`<label><input name="${type}" type="checkbox" value="${k}" ${active.includes(k)?'checked':''}>${type==='vendors'?maker(k):k}</label>`).join('');
  }
  panel('筛选模型',`<form id="criteria">
    <fieldset><legend>厂商</legend><div class="vendor-choices">${choices('vendors',vendors,state.vendors)}</div></fieldset>
    <fieldset><legend>分档标注</legend><div class="label-choices">${choices('labels',Object.keys(labels),state.labels)}</div></fieldset>
    <div class="dialog-actions"><button type="button" class="text-button" id="reset">重置</button><button type="submit" class="btn primary" id="apply">应用筛选</button></div>
    </form>`,'filter-panel');
  const form=$('#criteria');
  const values = key=>new FormData(form).getAll(key);
  function updateNumber() {
    const v=values('vendors'), l=values('labels');
    const n=all.filter(m=>(!state.group||mainGroup(m.tier)===state.group)&&(!v.length||v.includes(m.vendor))&&(!l.length||l.includes(m.status))).length;
    $('#apply').textContent=`显示 ${n} 项`;
  }
  form.onchange=updateNumber;
  $('#reset').onclick=()=>{form.querySelectorAll('input').forEach(input=>input.checked=false);updateNumber()};
  form.onsubmit=e=>{e.preventDefault();state.vendors=values('vendors');state.labels=values('labels');modal.close();draw()};
  updateNumber();
}
function matches(m, query) {
  const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[−–—]/g,'-').trim();
  const q=clean(query);
  if(/^g\d+(?:\.5)?[+-]?$/.test(q)) return m.tier.toLowerCase()===q;
  const corpus=clean(`${m.name} ${m.tier} ${m.vendor} ${m.status}`).replace(/[\s()_-]/g,'');
  return q.split(/\s+/).every(term=>corpus.includes(term.replace(/[()_-]/g,'')));
}
function openSearch(pick=false) {
  panel(pick?'选择对比模型':'搜索模型',`<label class="query">${icon('search')}<input id="query" placeholder="输入模型、厂商或档位" aria-label="搜索关键词" type="search" autocomplete="off"></label>
    <div id="found-count" role="status"></div><div id="found"></div>`,'search-panel','#query');
  const input=$('#query'), box=$('#found');
  function find() {
    const rows=all.filter(m=>matches(m,input.value)&&(!pick||!state.compare.includes(m.key)));
    $('#found-count').textContent=`${rows.length} 个结果`;
    box.innerHTML=rows.map(m=>`<button class="found-row" data-${pick?'pick':'model'}="${m.key}">${logo(m.vendor)}<span>${escapeText(m.name)} ${tag(m.status)}</span><b>${tierText(m.tier)}</b></button>`).join('')||'<p class="empty">没有匹配的模型，请换个关键词。</p>';
    box.scrollTop=0;
  }
  input.oninput=find;
  input.onkeydown=e=>{
    if(e.isComposing) return;
    if(e.key==='Enter'){e.preventDefault();box.firstElementChild?.click()}
    if(e.key==='ArrowDown'){e.preventDefault();box.querySelector('button')?.focus()}
  };
  box.onkeydown=e=>{
    if(e.key==='ArrowDown'){e.preventDefault();e.target.nextElementSibling?.focus()}
    if(e.key==='ArrowUp'){e.preventDefault();(e.target.previousElementSibling||input).focus()}
  };
  find();
}
function description(m) {
  const record = m.record==='AA' ? 'Artificial Analysis' : m.record==='Epoch' ? 'Epoch AI' : m.record;
  return `${record?escapeText(record):''}`;
}
function openModel(m) {
  const peers=all.filter(other=>other.tier===m.tier && other.key!==m.key);
  const active=state.compare.includes(m.key);
  panel(escapeText(m.name),`
    <div class="profile">${maker(m.vendor)}<b>${tierText(m.tier)}</b>${tag(m.status,true)}</div>
    <p class="intro-note">${labels[m.status][1]}</p>
    ${m.date||m.record?`<div class="record"><span>年表日期</span><b>${stamp(m.date)}</b><span>${description(m)}</span></div>`:''}
    ${m.note?`<p class="notes">${escapeText(m.note)}</p>`:''}
    ${peers.length?`<h3>同档模型与配置</h3><div class="peer-list">${peers.map(row=>`<button data-model="${row.key}">${logo(row.vendor)}<span>${escapeText(row.name)}</span></button>`).join('')}</div>`:''}
    <div class="dialog-actions">
      <button class="btn" data-jump="${m.key}">图谱定位</button>
      <button class="btn ${editable?'':'primary'}" data-compare="${m.key}" ${!active&&state.compare.length>=3?'disabled':''}>${active?'移出对比':state.compare.length>=3?'已选满 3 项':'加入对比'}</button>
      ${editable?`<button class="btn primary" data-edit="${m.key}">${icon('edit')}调整档位</button>`:''}
    </div>`,'detail-panel');
}
function showTier(tier) {
  const rows=all.filter(m=>m.tier===tier);
  panel(tierText(tier)+' 同档对照',`<div class="by-maker">${vendors.map(v=>{
    const items=rows.filter(m=>m.vendor===v);
    return items.length?`<div>${maker(v)}<div class="cell">${items.map(modelName).join('')}</div></div>`:'';
  }).join('')}</div>
    <div class="dialog-actions"><button class="btn" data-locate-tier="${tier}">图谱定位</button>
    ${editable?`<button class="btn primary" data-new="${tier}">在此档新增</button>`:''}</div>`,'detail-panel');
}
function tray() {
  const keys=state.compare;
  const holder=$('#tray');
  holder.hidden=!keys.length;
  document.body.classList.toggle('has-tray',!!keys.length);
  holder.innerHTML=`<button class="icon-button" aria-label="清空对比" data-clear="compare">${icon('close')}</button><strong>已选 ${keys.length} / 3</strong>
    ${keys.length<3?`<button class="btn" data-pick-more>${icon('plus')}添加</button>`:''}
    <button class="btn primary" data-show-compare ${keys.length<2?'disabled':''}>对比模型</button>`;
}
function toggleCompare(key) {
  if(state.compare.includes(key)) state.compare=state.compare.filter(k=>k!==key);
  else if(state.compare.length<3) state.compare.push(key);
  tray();modal.close();
}
function showComparison() {
  const rows=state.compare.map(k=>all[k]).sort((a,b)=>a.key-b.key);
  const fields=[['模型',m=>`<button class="inline-link" data-model="${m.key}">${escapeText(m.name)}</button>`],['档位',m=>tierButton(m.tier)],['厂商',m=>maker(m.vendor)],['标注',m=>tag(m.status,true)],['年表日期',m=>stamp(m.date)],['记录来源',m=>description(m)||'—']];
  if(rows.some(m=>m.note)) fields.push(['备注',m=>escapeText(m.note)||'—']);
  panel('模型对比',`<div class="compare-table"><table><tbody>${fields.map(([label,fn])=>`<tr><th scope="row">${label}</th>${rows.map(m=>`<td>${fn(m)}</td>`).join('')}</tr>`).join('')}
    <tr><th></th>${rows.map(m=>`<td><button class="text-button" data-unpick="${m.key}">移除</button></td>`).join('')}</tr></tbody></table></div>
    <div class="dialog-actions">${rows.length<3?`<button data-pick-more class="btn">添加模型</button>`:''}<button class="btn primary" data-close>完成</button></div>`,'compare-panel');
}
function openEditor(m={}, preset='') {
  if(!editable) return;
  const current=m.tier||preset||'';
  panel(m.id?'调整档位与资料':'新增模型',`<form id="editor">
    <label class="wide">模型或配置<input name="name" maxlength="120" required value="${escapeText(m.name)}" placeholder="输入模型名及配置"></label>
    <label>能力档位<select name="tier" required>${options([['','选择档位'],...tiers.map(t=>[t,tierText(t)]),['new','新建档位…']],current)}</select></label>
    <label>厂商<select name="vendor">${options(vendors.map(v=>[v,v]),m.vendor)}</select></label>
    <label class="wide" hidden id="new-tier">新档位<input name="custom" maxlength="7" placeholder="例如 G6+、G6.5 或 G7"></label>
    <label>分档标注<select name="status">${options(Object.keys(labels).map(k=>[k,k]),m.status)}</select></label>
    <label>年表日期<input name="date" type="date" value="${escapeText(m.date)}"></label>
    <label class="wide">记录来源<input name="record" maxlength="300" value="${escapeText(m.record)}"></label>
    <label class="wide">备注<textarea rows="2" name="note" maxlength="2000">${escapeText(m.note)}</textarea></label>
    <p class="wide form-message" role="status">保存到本机 SQLite。导出静态网站时会包含备注。</p>
    <div class="wide dialog-actions"><button type="button" data-close class="btn">取消</button><button type="submit" class="btn primary">保存</button></div>
    </form>`,'edit-panel',m.id?'#editor select[name=tier]':'#editor input[name=name]');
  const form=$('#editor');
  form.elements.tier.onchange=()=>{
    const useNew=form.elements.tier.value==='new';
    $('#new-tier').hidden=!useNew;
    form.elements.custom.required=useNew;
    if(useNew) form.elements.custom.focus();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(form));
    if(fields.tier==='new') fields.tier=fields.custom;
    delete fields.custom;
    const submit=form.querySelector('[type=submit]');
    submit.disabled=true;
    try {
      const response=await fetch('./api/models',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,id:m.id,revision:data.revision})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error);
      history.replaceState(null,'','#saved-'+result.id);
      location.reload();
    } catch(err) {
      submit.disabled=false;
      const message=form.querySelector('.form-message');
      message.classList.add('error');
      message.textContent=err.message||'保存失败，请检查本机服务。';
    }
  };
}
function download() {
  const lines=[['世代','厂商','模型或配置','定位','年表日期','记录来源','备注'],...entries().map(m=>[m.tier,m.vendor,m.name,m.status,m.date,m.record,m.note])];
  function safe(field) {
    const value=String(field??'');
    return `"${/^[\s]*[=+\-@]/.test(value)?"'":''}${value.replaceAll('"','""')}"`;
  }
  const csv='\ufeff'+lines.map(row=>row.map(safe).join(',')).join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  link.download=`Model-Atlas-${state.group||'all'}-${data.updated}.csv`;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
function start() {
  $$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
  $('#meta').innerHTML=`<span>${counts(all)}</span><span>${filled.length} 个档位</span><span>${stamp(data.updated)} 更新</span>`;
  $('#key').innerHTML=Object.entries(labels).slice(1).map(([key,value])=>`<dt>${tag(key)}</dt><dd>${value[1]}</dd>`).join('');
  $('#scale').innerHTML=['G5-','G5','G5+','G5.5-','G5.5','G5.5+'].map(t=>`<span>${tierText(t)}</span>`).join('');
  if(editable) $('.table-actions').insertAdjacentHTML('afterbegin',`<button class="btn primary" data-new="" aria-label="新增模型">${icon('plus')}<span class="control-label">新增模型</span></button>`);
  $('#theme').onclick=()=>{
    const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=theme;
    try{localStorage.setItem('atlas.theme',theme)}catch{}
    syncTheme();
  };
  $('#top').onclick=()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  $('#search').onclick=()=>openSearch();
  $('#filter').onclick=openFilters;
  $('#sort').onchange=e=>{state.sort=e.target.value;draw()};
  $('#csv').onclick=download;
  modal.onclick=e=>{if(e.target===modal) modal.close()};
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
      e.preventDefault();
      if(!$('#editor')) openSearch();
    }
  });
  document.addEventListener('click',e=>{
    const a=e.target.closest('a');
    if(a?.classList.contains('brand')) {
      state.vendors=[];state.labels=[];state.sort='desc';state.group='';
    }
    if(a?.hash&&a.hash===location.hash) {e.preventDefault();renderPage()}
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if('group' in d) {state.group=d.group;draw();$(`[data-group="${d.group}"]`)?.focus({preventScroll:true})}
    else if('model' in d) openModel(all[+d.model]);
    else if('tier' in d) showTier(d.tier);
    else if('edit' in d) openEditor(all[+d.edit]);
    else if('new' in d) openEditor({},d.new);
    else if('compare' in d) toggleCompare(+d.compare);
    else if('pickMore' in d) openSearch(true);
    else if('pick' in d) {toggleCompare(+d.pick);if(state.compare.length>1) showComparison()}
    else if('showCompare' in d) showComparison();
    else if('unpick' in d) {toggleCompare(+d.unpick);if(state.compare.length>1)showComparison()}
    else if(d.clear==='compare') {state.compare=[];tray()}
    else if('clear' in d) {state.vendors=[];state.labels=[];if(d.clear==='all')state.group='';draw()}
    else if('remove' in d) {for(const k of ['vendors','labels'])state[k]=state[k].filter(v=>v!==d.remove);draw()}
    else if('close' in d) modal.close();
    else if('locateTier' in d) locate(d.locateTier);
    else if('jump' in d||'locate' in d){
      const m='jump' in d?all[+d.jump]:all.find(m=>m.name===d.locate);
      if(m)locate(m.tier,m.key);
      else openSearch();
    }
  });
  window.addEventListener('hashchange',renderPage);
  syncTheme();
  renderPage();
  const saved=editable && location.hash.match(/^#saved-(\d+)$/);
  if(saved) {
    const m=all.find(m=>m.id===Number(saved[1]));
    history.replaceState(null,'','#atlas');
    if(m) {
      locate(m.tier,m.key);
      const msg=$('#message');
      msg.textContent=`已保存到 ${tierText(m.tier)}`;
      window.setTimeout(()=>msg.textContent='',2500);
    }
  }
}
start();
