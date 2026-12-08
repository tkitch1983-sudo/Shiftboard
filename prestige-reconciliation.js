/* Tony-only Prestige reconciliation: read-only original PDFs and account-history candidates. */
(()=>{"use strict";
const S={busy:false,rows:null,message:"",scope:"",owner:""};
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=x=>new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(x);
const key=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const siteKey=x=>x==="Chester"?"chester-le-street":String(x||"").toLowerCase();
const norm=x=>String(x||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const iso=s=>{const m=String(s||"").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)return null;const v=m[3]+"-"+m[2]+"-"+m[1],d=new Date(v+"T12:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?v:null;};
const days=(a,b)=>Math.abs(Date.parse(a+"T12:00:00Z")-Date.parse(b+"T12:00:00Z"))/86400000;
const allowed=()=>typeof isTonyLogin==="function"&&isTonyLogin();
const rerender=()=>{if(allowed()&&typeof state!=="undefined"&&state.admin?.tab==="remittances"&&typeof window.render==="function")window.render();};
function scope(){
 const site=window.NEASRemittances?.selectedSite?.()||"";
 const items=(window.NEASRemittances?.printableRemittances?.()||[]).filter(t=>key(t.supplier)==="prestige"&&(!site||t.site===site));
 const found=new Map();
 for(const t of items){if(/^[a-f0-9-]{36}$/i.test(t.documentId||"")){const k=t.site+"|"+t.documentId; if(!found.has(k))found.set(k,t);}}
 const docs=[...found.values()].sort((a,b)=>a.site.localeCompare(b.site)||String(a.bankDate).split("/").reverse().join("-").localeCompare(String(b.bankDate).split("/").reverse().join("-")));
 return {site,docs,signature:JSON.stringify(docs.map(t=>[t.site,t.documentId,t.bankDate,t.amount]))};
}
async function get(path){
 if(!allowed())throw Error("Tony sign-in required.");
 const r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{headers:await authHeaders(),cache:"no-store"});
 if(!r.ok)throw Error("Prestige data unavailable (HTTP "+r.status+").");
 const out=await r.json();if(!Array.isArray(out))throw Error("Unexpected data response.");return out;
}
function parse(text){
 const out=[];
 for(const raw of String(text||"").split(/\r?\n/)){
  const m=raw.trim().match(/^(\d{2}\/\d{2}\/\d{4})\s+(\d+)\s+([A-Z0-9]+)\s+(?:(MOT)\s+)?(PI|PC|CI)\s+(-?[\d,]+\.\d{2})$/i);
  if(!m)continue;
  const date=iso(m[1]),amount=Number(m[6].replace(/,/g,""));
  if(!date||!Number.isFinite(amount))continue;
  out.push({date,ref:m[2],reg:norm(m[3]),kind:(m[4]?"MOT ":"")+m[5].toUpperCase(),amount,credit:m[5].toUpperCase()!=="PI"||amount<=0});
 }
 return out;
}
function reconcile(groups,records){
 const index=new Map();
 for(const r of records){if(r.source_file!=="AutoWork Prestige customer history"||!r.invoice_date||!r.invoice_number)continue;const k=r.site_key+"|"+norm(r.registration);if(!index.has(k))index.set(k,[]);index.get(k).push(r);}
 const use=new Map();
 for(const g of groups)for(const l of g.lines){
  if(l.credit){l.status="Credit — no match required";l.candidates=[];continue;}
  const near=(index.get(siteKey(g.site)+"|"+l.reg)||[]).filter(r=>days(l.date,r.invoice_date)<=7);
  const exact=near.filter(r=>r.invoice_date===l.date);
  const preferred=exact.length?exact:near;
  l.candidates=preferred.map(r=>({number:r.invoice_number,date:r.invoice_date,total:r.total_amount}));
  l.status=preferred.length===0?"Not indexed":preferred.length>1?"Multiple candidates — check":exact.length?"Exact date — check value":"Nearby date — check";
  if(preferred.length===1){const id=siteKey(g.site)+"|"+preferred[0].invoice_number;if(!use.has(id))use.set(id,new Set());use.get(id).add(l.ref+"|"+l.reg);}
 }
 for(const g of groups)for(const l of g.lines){
  if(l.candidates?.length===1){const id=siteKey(g.site)+"|"+l.candidates[0].number;if(use.get(id)?.size>1)l.status="Shared invoice / different references — check";}
 }
 return groups;
}
async function load(){
 if(!allowed()||S.busy)return;
 const selected=scope();if(!selected.docs.length){S.message="No found Prestige remittances for this site.";rerender();return;}
 S.busy=true;S.rows=null;S.scope=selected.signature;S.message="Loading matched Prestige documents and invoice history…";rerender();
 try{
  const ids=[...new Set(selected.docs.map(x=>x.documentId))], docs=[];
  for(let i=0;i<ids.length;i+=40)docs.push(...await get("remittance_documents?select=id,extracted_text,payment_amount&id=in.("+ids.slice(i,i+40).join(",")+")"));
  const byId=new Map(docs.map(x=>[x.id,x]));
  const groups=selected.docs.map(t=>{const d=byId.get(t.documentId),lines=parse(d?.extracted_text),expected=Number(String(t.amount).replace(/[£,\s]/g,"")),sum=lines.reduce((n,l)=>n+Math.round(l.amount*100),0)/100;return {...t,lines,sum,balanced:!!d&&lines.length>0&&Number.isFinite(expected)&&Math.abs(sum-expected)<0.005};});
  const registers=[...new Set(groups.flatMap(g=>g.lines.filter(l=>!l.credit).map(l=>l.reg)))].filter(x=>/^[A-Z0-9]{3,12}$/.test(x));
  const records=[];
  for(let i=0;i<registers.length;i+=60){
   const rs=registers.slice(i,i+60);
   for(let offset=0;;offset+=500){
    const page=await get("autowork_invoice_lookup?select=site_key,registration,invoice_number,invoice_date,total_amount,source_file&source_file=eq."+encodeURIComponent("AutoWork Prestige customer history")+"&registration=in.("+rs.join(",")+")&order=site_key.asc,invoice_number.asc&limit=500&offset="+offset);
    records.push(...page);if(page.length<500)break;
   }
  }
  if(!allowed()||scope().signature!==selected.signature){S.message="Site or remittance list changed. Reload reconciliation.";return;}
  S.rows=reconcile(groups,records);
  S.message="Loaded "+groups.length+" remittance(s). Invoice numbers are candidates only; verify against AutoWork before allocating.";
 }catch(e){S.message=e.message||"Could not load Prestige reconciliation.";}
 finally{S.busy=false;rerender();}
}
const summary=groups=>{const l=groups.flatMap(g=>g.lines);return {total:l.length,payable:l.filter(x=>!x.credit).length,credits:l.filter(x=>x.credit).length,candidates:l.filter(x=>!x.credit&&x.candidates?.length).length,exact:l.filter(x=>x.status==="Exact date — check value").length,unbalanced:groups.filter(g=>!g.balanced).length};};
function table(g){
 return '<table><thead><tr><th>Date</th><th>Prestige ref.</th><th>Reg</th><th>Type</th><th>Paid</th><th>AutoWork candidate / invoice date</th><th>Check</th></tr></thead><tbody>'+g.lines.map(l=>'<tr><td>'+esc(l.date.split("-").reverse().join("/"))+'</td><td>'+esc(l.ref)+'</td><td><b>'+esc(l.reg)+'</b></td><td>'+esc(l.kind)+'</td><td class="mono">'+esc(money(l.amount))+'</td><td>'+esc(l.candidates.map(x=>x.number+" / "+x.date.split("-").reverse().join("/")).join("; ")||"—")+'</td><td>'+esc(l.status)+'</td></tr>').join("")+'</tbody></table>';
}
function groupHtml(g){
 return '<section class="prestige-sheet"><h3>'+esc(g.site)+' · '+esc(g.bankDate)+' · '+esc(g.amount)+'</h3><p>'+esc(g.balanced?"Extracted payment lines reconcile to bank payment.":"WARNING: extracted lines do not reconcile to payment; use original PDF.")+' Line total: '+esc(money(g.sum))+'</p>'+table(g)+'</section>';
}
function print(){
 if(!allowed()||!S.rows||scope().signature!==S.scope)return;
 const w=window.open("","_blank");if(!w){S.message="Allow pop-ups to print the reconciliation.";rerender();return;}
 w.opener=null;
 w.document.open();
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Prestige AutoWork reconciliation</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px Arial,sans-serif;color:#17212b;background:white;margin:18px}h1{font-size:20px;margin:0 0 8px}h3{font-size:15px}p{margin:7px 0}table{width:100%;border-collapse:collapse;font-size:10px}th,td{padding:5px 6px;border:1px solid #bbb;text-align:left;vertical-align:top}th{background:#eee}thead{display:table-header-group}tr{break-inside:avoid}.prestige-sheet{break-before:page}.prestige-sheet:first-of-type{break-before:auto}button{padding:10px 16px}@media print{button{display:none}body{margin:0}}</style></head><body><button id="print">Print / Save as PDF</button><h1>Prestige – AutoWork invoice reconciliation</h1><p>North East Auto Services · Internal use. Credits are not matched. Candidate invoice values and split MOT/repair amounts must be checked before allocating.</p>'+S.rows.map(groupHtml).join("")+'</body></html>');
 w.document.close();w.document.getElementById("print").addEventListener("click",()=>w.print());
}
function render(){
 if(!allowed())return "";
 const selected=scope(),owner=typeof _session==="object"&&_session?String(_session.email||"").toLowerCase():"";
 if(S.owner!==owner){Object.assign(S,{rows:null,message:"",scope:"",owner});}
 const loaded=S.rows&&S.scope===selected.signature;
 const m=loaded?summary(S.rows):null;
 return '<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap"><div><b style="font-size:15px">Prestige invoice reconciliation</b><div style="font-size:11px;color:var(--muted-2);margin-top:4px">Found remittances · '+esc(selected.site||"All sites")+' · '+selected.docs.length+' PDF(s). Credits excluded. Invoice candidates from the Prestige customer account.</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-sm approve" type="button" data-prestige-action="load" '+(S.busy||!selected.docs.length?"disabled":"")+'> '+(S.busy?"Loading…":"Load / refresh matches")+'</button><button class="btn-sm" type="button" data-prestige-action="print" '+(!loaded?"disabled":"")+'>Print reconciliation</button><a class="btn-sm" href="https://github.com/tkitch1983-sudo/neas-sales-worker/actions/workflows/prestige-invoice-lookup.yml" target="_blank" rel="noopener noreferrer">Run AutoWork lookup</a></div></div><p style="font-size:11px;color:var(--muted-2)">For new payments, open Run AutoWork lookup and use Run workflow in GitHub, then refresh matches here. No automatic background search.</p>'+(S.message?'<p style="font-size:12px">'+esc(S.message)+'</p>':'')+(m?'<p><b>'+m.candidates+' / '+m.payable+' payable lines with candidates</b> · '+m.credits+' credits excluded · '+m.exact+' unique exact-date candidates'+(m.unbalanced?' · '+m.unbalanced+' payment total warning(s)':'')+'</p><details><summary>View transaction lines</summary><div style="overflow:auto">'+S.rows.map(groupHtml).join("")+'</div></details>':'')+'</div>';
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-prestige-action]");if(!b||!allowed())return;if(b.dataset.prestigeAction==="load")load();if(b.dataset.prestigeAction==="print")print();});
window.NEASPrestigeReconciliation={render};
})();