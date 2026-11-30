(function(){
'use strict';

const isTony=()=>{try{return typeof isTonyLogin==='function'&&isTonyLogin()}catch(_e){return false}};
const esc=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const num=v=>{const n=Number(v||0);return Number.isFinite(n)?n:0};
const money=v=>{try{if(typeof bonusMoney==='function')return bonusMoney(v)}catch(_e){}return '£'+num(v).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})};
const order=['peterlee','middlesbrough','fairfield','chester','gateshead','seaham','hartlepool','lido'];

function monthValue(){
 try{return (state&&state.admin&&state.admin.bonusMonth)||new Date().toISOString().slice(0,7)}catch(_e){return new Date().toISOString().slice(0,7)}
}
function monthDraft(month){
 try{return typeof bonusMonthData==='function'?bonusMonthData(month):null}catch(_e){return null}
}
function floaterData(month){
 const d=monthDraft(month);if(!d)return {sites:{},adjustment:'',note:''};
 if(!d.floaterMLanglands||typeof d.floaterMLanglands!=='object')d.floaterMLanglands={sites:{},adjustment:'',note:''};
 if(!d.floaterMLanglands.sites||typeof d.floaterMLanglands.sites!=='object')d.floaterMLanglands.sites={};
 return d.floaterMLanglands;
}
function labelFor(key){
 try{return BONUS_SITE_RULES[key]&&BONUS_SITE_RULES[key].label?BONUS_SITE_RULES[key].label:key}catch(_e){return key}
}
function totalFromData(data){
 let total=num(data.adjustment);
 order.forEach(key=>{total+=num((data.sites[key]||{}).amount)});
 return total;
}
function tabButton(id,label,mode){
 return '<button type="button" data-bonus-view="'+id+'" style="padding:9px 14px;border:1px solid '+(mode===id?'var(--amber)':'var(--line)')+';background:'+(mode===id?'var(--amber-dim)':'var(--panel-2)')+';color:var(--text);cursor:pointer;font-weight:700;">'+label+'</button>';
}
function tabs(mode){
 return '<div class="no-print" style="display:flex;gap:7px;margin-bottom:16px;flex-wrap:wrap;">'+tabButton('sheet','Bonus Sheet',mode)+tabButton('levels','Bonus Levels',mode)+tabButton('floater','M Langlands — Floater',mode)+'</div>';
}
function row(key,data){
 const item=data.sites[key]||{};
 return '<tr><td style="font-weight:700;">'+esc(labelFor(key))+'</td><td><input type="number" step="0.01" inputmode="decimal" data-floater-amount="'+esc(key)+'" value="'+esc(item.amount||'')+'" placeholder="0.00" style="width:130px;"></td><td><input type="text" data-floater-note="'+esc(key)+'" value="'+esc(item.note||'')+'" placeholder="e.g. cover worked / agreed amount" style="width:100%;min-width:260px;"></td></tr>';
}
function page(){
 const month=monthValue(),data=floaterData(month),total=totalFromData(data);
 const titleDate=new Date(month+'-01T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'});
 return tabs('floater')+
 '<div id="bonus-floater-mlanglands">'+
 '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:14px;"><div><h2>M Langlands — Floater Bonus</h2><div class="head-sub" style="margin-bottom:0;">Separate monthly floater bonus sheet. Enter the agreed amount against each site covered.</div></div><div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;"><label style="font-size:11px;color:var(--muted);">Month<input id="floater-bonus-month" type="month" value="'+esc(month)+'" style="display:block;margin-top:4px;width:auto;"></label><button type="button" class="add-btn" data-action="save-floater-bonus">Save Floater Sheet</button><button type="button" class="add-btn secondary" data-action="print-floater-bonus">Print A4</button></div></div>'+
 '<div class="card" style="border-left:4px solid var(--amber);"><b>'+esc(titleDate)+'</b><div style="font-size:12px;color:var(--muted);margin-top:4px;">M Langlands · Floater. Amounts are manual so no unconfirmed site rule is imposed.</div></div>'+
 '<div class="card" style="padding:0;overflow:visible;"><table id="floater-bonus-table" style="width:100%;min-width:0;"><thead><tr><th style="width:24%;">Site</th><th style="width:20%;">Bonus amount</th><th>Notes</th></tr></thead><tbody>'+order.map(k=>row(k,data)).join('')+'</tbody></table></div>'+
 '<div class="card" style="display:grid;grid-template-columns:minmax(220px,1fr) minmax(220px,1fr);gap:14px;align-items:end;">'+
 '<label style="font-size:11px;color:var(--muted);">Final adjustment / other<input id="floater-adjustment" type="number" step="0.01" inputmode="decimal" value="'+esc(data.adjustment||'')+'" placeholder="0.00" style="display:block;width:160px;margin-top:4px;"></label>'+
 '<div style="text-align:right;"><div style="font-size:11px;color:var(--muted);">TOTAL FLOATER BONUS</div><div id="floater-total" style="font-size:28px;font-weight:800;">'+money(total)+'</div></div></div>'+
 '<div class="card"><label style="font-size:11px;color:var(--muted);">Month notes<textarea id="floater-month-note" rows="3" placeholder="Any overall note for this month" style="display:block;width:100%;margin-top:5px;">'+esc(data.note||'')+'</textarea></label></div>'+
 '</div>';
}
function addFloaterTab(html){
 if(typeof html!=='string'||html.includes('data-bonus-view="floater"'))return html;
 const marker='data-bonus-view="levels"';
 const at=html.indexOf(marker);if(at<0)return html;
 const end=html.indexOf('</button>',at);if(end<0)return html;
 return html.slice(0,end+9)+tabButton('floater','M Langlands — Floater',window.__bonusTonyView||'sheet')+html.slice(end+9);
}
function capture(){
 const month=monthValue(),data=floaterData(month);if(!data)return null;
 document.querySelectorAll('[data-floater-amount]').forEach(input=>{const key=input.dataset.floaterAmount;data.sites[key]=data.sites[key]||{};data.sites[key].amount=String(input.value||'').trim()});
 document.querySelectorAll('[data-floater-note]').forEach(input=>{const key=input.dataset.floaterNote;data.sites[key]=data.sites[key]||{};data.sites[key].note=String(input.value||'').trim()});
 const adj=document.getElementById('floater-adjustment');if(adj)data.adjustment=String(adj.value||'').trim();
 const note=document.getElementById('floater-month-note');if(note)data.note=String(note.value||'').trim();
 data.updatedAt=Date.now();
 try{data.updatedBy=String(_session&&_session.email||'')}catch(_e){}
 return data;
}
function refreshTotal(){
 const el=document.getElementById('floater-total');if(!el)return;
 let total=num((document.getElementById('floater-adjustment')||{}).value);
 document.querySelectorAll('[data-floater-amount]').forEach(input=>{total+=num(input.value)});
 el.textContent=money(total);
}

// Each note belongs to one bonus month and one person/site, not to employee records.
function mayEditBonusNotes(){
 try{return typeof canAccessBonusSheet==='function'&&canAccessBonusSheet()}catch(_e){return false}
}
function monthlyNotes(month,create=false){
 const draft=monthDraft(month);if(!draft)return {};
 if(!draft.sectionNotes||typeof draft.sectionNotes!=='object'||Array.isArray(draft.sectionNotes)){
   if(!create)return {};
   draft.sectionNotes={};
 }
 return draft.sectionNotes;
}
function noteKeys(){return ['tony','neil',...Object.keys(BONUS_SITE_RULES).map(key=>'site-'+key)]}
function noteBox(key,month){
 const note=monthlyNotes(month)[key]??'';
 return '<label class="bonus-note-editor" style="display:block;padding:10px 12px;font-size:12px;font-weight:600;">Notes'+
 '<textarea data-bonus-section-note="'+esc(key)+'" rows="3" placeholder="Add notes for this month..." style="display:block;width:100%;box-sizing:border-box;margin-top:5px;font-weight:400;resize:vertical;">'+esc(note)+'</textarea></label>';
}
function addMonthlyNoteBoxes(html){
 if(typeof html!=='string'||!mayEditBonusNotes()||!html.includes('id="bonus-sheet-output"'))return html;
 const template=document.createElement('template');template.innerHTML=html;
 const output=template.content.querySelector('#bonus-sheet-output');if(!output)return html;
 const month=monthValue();
 noteKeys().forEach(key=>{
   const id=key==='tony'||key==='neil'?'bonus-'+key+'-output':'bonus-'+key;
   const card=output.querySelector('#'+id);
   if(card&&!card.querySelector('[data-bonus-section-note]'))card.insertAdjacentHTML('beforeend',noteBox(key,month));
 });
 return template.innerHTML;
}
function captureMonthlyNote(field){
 if(!mayEditBonusNotes()||!field||!field.matches('[data-bonus-section-note]'))return;
 const key=field.dataset.bonusSectionNote;
 if(noteKeys().includes(key))monthlyNotes(monthValue(),true)[key]=String(field.value||'');
}
document.addEventListener('input',function(e){captureMonthlyNote(e.target)},true);
document.addEventListener('change',function(e){captureMonthlyNote(e.target)},true);
document.addEventListener('click',function(e){
 if(!mayEditBonusNotes())return;
 const button=e.target&&e.target.closest?e.target.closest('[data-action]'):null;
 if(button&&['save-bonus','bonus-print','bonus-download','bonus-site-print','bonus-site-download','bonus-person-print','bonus-person-download'].includes(button.dataset.action)){
   document.querySelectorAll('[data-bonus-section-note]').forEach(captureMonthlyNote);
 }
},true);
function printedMonthlyNote(key,month){
 return '<div class="bonus-note-printed"><b>Notes</b><div>'+esc(monthlyNotes(month)[key]??'')+'</div></div>';
}
function bonusNotesPrintCss(combined){
 return '<style id="bonus-monthly-notes-print-css">'+
 '.bonus-note-editor,.bonus-note-printed{display:block!important;padding:7px 8px!important;margin-top:8px!important;font-size:11px!important;border:1px solid #aaa;break-inside:avoid;page-break-inside:avoid}'+
 '.bonus-note-editor .report-field-value,.bonus-note-printed>div{display:block!important;min-height:25px!important;font-size:11px!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;font-weight:400!important;margin-top:4px}'+
 (combined?'#bonus-tony-output .bonus-note-editor,#bonus-neil-output .bonus-note-editor{display:none!important}':'')+'</style>';
}

try{
 if(typeof renderAdminBonus==='function'){
   const previous=renderAdminBonus;
   renderAdminBonus=function(){
     if(isTony()&&window.__bonusTonyView==='floater')return page();
     const html=previous.apply(this,arguments);
     return addMonthlyNoteBoxes(isTony()?addFloaterTab(html):html);
   };
   try{window.renderAdminBonus=renderAdminBonus}catch(_e){}
 }
}catch(_e){}

document.addEventListener('click',async function(e){
 if(!isTony())return;
 const floaterTab=e.target&&e.target.closest?e.target.closest('[data-bonus-view="floater"]'):null;
 if(floaterTab){e.preventDefault();e.stopImmediatePropagation();window.__bonusTonyView='floater';try{if(typeof render==='function')render()}catch(_e){}return;}
 const btn=e.target&&e.target.closest?e.target.closest('[data-action]'):null;if(!btn)return;
 const action=String(btn.dataset.action||'');
 if(action==='save-floater-bonus'){
   e.preventDefault();e.stopImmediatePropagation();capture();
   let ok=false;try{ok=await saveBonusSheets()}catch(_e){}
   try{if(typeof showToast==='function')showToast(ok?'Floater bonus sheet saved.':'Floater bonus sheet could not be saved.',!ok)}catch(_e){}
   try{if(typeof render==='function')render()}catch(_e){}
   return;
 }
 if(action==='print-floater-bonus'){
   e.preventDefault();e.stopImmediatePropagation();capture();refreshTotal();
   const month=monthValue();
   try{if(typeof printSelectedReport==='function')printSelectedReport('#bonus-floater-mlanglands','M Langlands Floater Bonus '+month,'portrait')}catch(_e){}
 }
},true);

document.addEventListener('input',function(e){
 if(!isTony())return;
 if(e.target&&e.target.matches&&e.target.matches('[data-floater-amount],#floater-adjustment'))refreshTotal();
},true);

document.addEventListener('change',function(e){
 if(!isTony()||!e.target||e.target.id!=='floater-bonus-month')return;
 const value=String(e.target.value||'').trim();if(!/^\d{4}-\d{2}$/.test(value))return;
 try{state.admin.bonusMonth=value}catch(_e){}
 try{if(typeof render==='function')render()}catch(_e){}
},true);

// Print the saved floater breakdown only with Tony's unfiltered monthly pack.
function floaterPrintSection(month){
 const draft=monthDraft(month), saved=draft&&draft.floaterMLanglands;
 const data={sites:(saved&&saved.sites)||{},adjustment:saved&&saved.adjustment,note:saved&&saved.note};
 const titleDate=new Date(month+'-01T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'});
 const rows=order.map(key=>{
   const item=data.sites[key]||{};
   return '<tr><td>'+esc(labelFor(key))+'</td><td style="text-align:right">'+esc(money(item.amount))+'</td><td style="white-space:pre-wrap">'+esc(item.note||'')+'</td></tr>';
 }).join('');
 return '<section id="bonus-site-floaters" class="card floater-print-page" style="break-before:page;page-break-before:always;">'+
 '<h2 style="font-size:16px;margin:0 0 8px;">M Langlands — Floater Bonus</h2><p style="font-size:11px;margin:0 0 10px;">'+esc(titleDate)+'</p>'+
 '<table style="width:100%;min-width:0;"><thead><tr><th style="width:24%;">Site</th><th style="width:20%;">Bonus amount</th><th>Notes</th></tr></thead><tbody>'+rows+
 '<tr><td>Final adjustment / other</td><td style="text-align:right">'+esc(money(data.adjustment))+'</td><td></td></tr>'+
 '<tr style="font-weight:800"><td>Total floater bonus</td><td style="text-align:right">'+esc(money(totalFromData(data)))+'</td><td></td></tr></tbody></table>'+
 '<p style="font-size:10px;white-space:pre-wrap;overflow-wrap:anywhere;"><b>Month notes:</b> '+esc(data.note||'—')+'</p></section>';
}

// Personal print breakdowns use the same month, snapshots and bonus functions as the main sheet.
function personalPrintSection(person,month){
 const draft=monthDraft(month)||{}, tony=person==='tony';
 let snaps=bonusSnapshotsForMonth(month)||{};
 const predicting=month===new Date().toISOString().slice(0,7)&&!!state.admin.bonusPredictMode;
 if(predicting)snaps=Object.fromEntries(Object.entries(snaps).map(([key,snap])=>[key,bonusProjectSnapshot(snap,month)]));
 let sales=0,units=0,salesBonus=0;
 const rows=Object.entries(BONUS_SITE_RULES).filter(([key,rule])=>tony?rule.tonyStart!=null:rule.groupActive!==false).map(([key,rule])=>{
   const value=bonusAmount(snaps[key]?.total_current), count=bonusAmount(snaps[key]?.davanti);
   sales+=value;
   if(tony){
     const pay=window.ShiftboardBonusLevels?window.ShiftboardBonusLevels.siteTurnover(key,'tony',value,month):bonusTier(value,rule.tonyStart,rule.tonyBase);
     salesBonus+=pay;
     return '<tr><td>'+esc(rule.label)+'</td><td>'+esc(money(value))+'</td><td>'+esc(money(pay))+'</td></tr>';
   }
   units+=count;
   return '<tr><td>'+esc(rule.label)+'</td><td>'+esc(money(value))+'</td><td>'+esc(count)+'</td></tr>';
 }).join('');
 if(tony)units=Object.entries(snaps).filter(([key])=>key!=='gateshead').reduce((n,[,snap])=>n+bonusAmount(snap.davanti),0);
 else salesBonus=bonusNeilTurnover(sales);
 const davanti=tony?bonusTonyDavanti(units):bonusNeilDavanti(units);
 const adjustment=bonusAmount(tony?draft.tonyAdjustment:draft.neilOwed);
 const automatic=salesBonus+davanti+adjustment;
 const raw=String((tony?draft.tonyOverride:draft.neilOverride)??'').trim();
 const overridden=isTony()&&raw!==''&&Number.isFinite(Number(raw));
 const total=overridden?Number(raw):automatic;
 const name=tony?'Tony':'Neil';
 const summaryRow=(label,value)=>'<tr><td>'+esc(label)+'</td><td>'+esc(money(value))+'</td></tr>';
 const date=new Date(month+'-01T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'});
 return '<section class="personal-bonus-print" id="bonus-person-breakdown-'+person+'">'+
 '<h2>'+name+' — Bonus Breakdown</h2><p>'+esc(date)+(predicting||Object.values(snaps).some(s=>s&&s.projected)?' · Includes projected figures':'')+'</p>'+
 '<h3>'+(tony?'Site sales bonus':'Group turnover and Davanti')+'</h3>'+
 '<table><thead><tr><th>Site</th><th>Turnover</th><th>'+(tony?'Sales bonus':'Davanti units')+'</th></tr></thead><tbody>'+rows+
 '<tr class="personal-subtotal"><td>Total</td><td>'+esc(money(sales))+'</td><td>'+esc(tony?money(salesBonus):units)+'</td></tr></tbody></table>'+
 '<p class="personal-note">'+(tony?'Gateshead excluded from personal turnover and Davanti calculations.':'Lido excluded from group calculations; turnover bonus is calculated on the group total.')+'</p>'+
 '<h3>Bonus calculation</h3><table><tbody>'+summaryRow(tony?'Site sales bonus':'Group turnover bonus',salesBonus)+
 summaryRow('Davanti bonus ('+units+' units)',davanti)+summaryRow(tony?'Manual adjustment':'Owed / adjustment',adjustment)+
 (overridden?summaryRow('Calculated bonus',automatic)+summaryRow('Manual final override',total):'')+
 '<tr class="personal-total"><td>Final bonus payable</td><td>'+esc(money(total))+'</td></tr></tbody></table>'+
 printedMonthlyNote(person,month)+
 '<p class="personal-note">Uses the selected month and saved adjustments. Save any changes before printing.</p></section>';
}
function personalPrintCss(combined){
 return '<style id="personal-bonus-print-css">'+
 '.personal-bonus-print{color:#111;max-width:100%;'+(combined?'break-before:page;page-break-before:always;':'')+'}'+
 '.personal-bonus-print h2{font-size:19px;margin:0 0 5px}.personal-bonus-print h3{font-size:13px;margin:14px 0 5px}.personal-bonus-print p{font-size:11px;margin:4px 0 8px}'+
 '.personal-bonus-print table{width:100%!important;min-width:0!important;table-layout:auto!important;font-size:11px!important;border-collapse:collapse}'+
 '.personal-bonus-print th,.personal-bonus-print td{font-size:11px!important;padding:5px 7px!important;line-height:1.25!important;border:1px solid #aaa}'+
 '.personal-bonus-print th:not(:first-child),.personal-bonus-print td:not(:first-child){text-align:right}.personal-bonus-print .personal-subtotal{font-weight:bold;background:#eee}'+
 '.personal-bonus-print .personal-total td{font-size:15px!important;font-weight:bold;border-top:2px solid #222}.personal-bonus-print .personal-note{font-size:10px;color:#555}'+
 '</style>';
}

try{
 if(typeof selectedReportHtml==='function'){
   const previousReport=selectedReportHtml;
   selectedReportHtml=function(selector,title,orientation){
     let out=previousReport.apply(this,arguments);
     const sel=String(selector);
     if(out && (sel==='#bonus-tony-output'||sel==='#bonus-neil-output') && typeof canAccessBonusSheet==='function' && canAccessBonusSheet()){
       const person=sel==='#bonus-tony-output'?'tony':'neil';
       const section=personalPrintSection(person,monthValue());
       const doc=new DOMParser().parseFromString(out,'text/html');
       const brand=doc.body.querySelector('.bonus-print-brand');
       doc.body.replaceChildren();
       if(brand)doc.body.appendChild(brand);
       doc.body.insertAdjacentHTML('beforeend',section);
       doc.head.insertAdjacentHTML('beforeend',personalPrintCss(false)+bonusNotesPrintCss(false));
       return '<!doctype html>'+doc.documentElement.outerHTML;
     }
     if(out && sel==='#bonus-sheet-output' && isTony() &&
        (state.admin.bonusSite||'all')==='all'){
       const month=monthValue();
       const section=personalPrintSection('tony',month)+personalPrintSection('neil',month)+floaterPrintSection(month);
       return out.replace('</head>',personalPrintCss(true)+bonusNotesPrintCss(true)+'</head>').replace(/<\/body>/i,()=>section+'</body>');
     }
     if(out&&(sel==='#bonus-sheet-output'||sel.startsWith('#bonus-site-')))return out.replace('</head>',bonusNotesPrintCss(false)+'</head>');
     if(!out||String(selector)!=='#bonus-floater-mlanglands')return out;
     const css='<style>@page{size:A4 portrait!important;margin:10mm!important}body{font-size:10px!important}.card{margin-bottom:5mm!important;padding:8px!important;overflow:visible!important}table{width:100%!important;min-width:0!important;font-size:9px!important}th,td{padding:5px!important}.no-print{display:none!important}.report-field-value{font-size:9px!important}</style>';
     return out.replace('</head>',css+'</head>');
   };
   try{window.selectedReportHtml=selectedReportHtml}catch(_e){}
 }
}catch(_e){}
})();
