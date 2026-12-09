(() => {
  "use strict";

  const API = "https://disgpocvqitpeceqhuim.supabase.co/functions/v1/shiftboard-remittances";
  const local = {
    loaded:false, loading:false, busy:false, error:"",
    status:null, docs:[], targets:[], rules:[],
    filter:{date:"",amount:"",supplier:""},
    selectedTargetId:null,
    showCleared:false, siteFilter:"",
    connectSession:null, connectCode:"", connectUri:"", connectInterval:8,
    notice:"",
    autoSupplier:"arval", autoPayment:"", autoValues:"", autoResults:[], autoGrossTarget:null,
    ocrBusy:false, ocrMessage:""
  };
  let pollTimer = null;
  const CONNECT_STORE = "neas-remittance-connect-v1";
  function saveConnectState(){
    try{
      if(!local.connectSession){ localStorage.removeItem(CONNECT_STORE); return; }
      localStorage.setItem(CONNECT_STORE,JSON.stringify({
        session:local.connectSession,code:local.connectCode,uri:local.connectUri,
        interval:local.connectInterval,savedAt:Date.now()
      }));
    }catch(_e){}
  }
  function restoreConnectState(){
    try{
      const raw=localStorage.getItem(CONNECT_STORE); if(!raw) return;
      const x=JSON.parse(raw);
      if(!x||!x.session||Date.now()-Number(x.savedAt||0)>30*60*1000){ localStorage.removeItem(CONNECT_STORE); return; }
      local.connectSession=String(x.session);
      local.connectCode=String(x.code||"");
      local.connectUri=String(x.uri||"https://microsoft.com/devicelogin");
      local.connectInterval=Math.max(6,Number(x.interval||8));
    }catch(_e){}
  }
  restoreConnectState();

  function esc(v){
    return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }
  function money(v){
    const n = Number(v);
    return Number.isFinite(n)
      ? new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP",minimumFractionDigits:2,maximumFractionDigits:2}).format(n)
      : "—";
  }
  function dateLabel(v){
    if(!v) return "—";
    const d = new Date(String(v).slice(0,10) + "T12:00:00");
    return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("en-GB");
  }
  function dateTimeLabel(v){
    if(!v) return "—";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleString("en-GB",{dateStyle:"short",timeStyle:"short"});
  }
  function number2(v){ return Math.round((Number(v)||0)*100)/100; }
  function supplierKey(v){ return String(v||"").toLowerCase().replace(/[^a-z0-9]/g,""); }
  function renderNow(){ if(typeof window.render === "function") window.render(); }

  async function api(action, extra){
    const headers = await authHeaders();
    headers["Content-Type"] = "application/json";
    const res = await fetch(API,{
      method:"POST",headers,cache:"no-store",
      body:JSON.stringify(Object.assign({action},extra||{}))
    });
    let body;
    try{ body = await res.json(); }catch(_e){ body = {}; }
    if(!res.ok) throw new Error(body.error || "Remittance service failed.");
    return body;
  }
  async function rest(path, options){
    const baseHeaders = await authHeaders();
    const opts = Object.assign({method:"GET",cache:"no-store"},options||{});
    const headers = Object.assign({},baseHeaders,(options&&options.headers)||{});
    opts.headers=headers;
    if(opts.body && typeof opts.body !== "string"){
      headers["Content-Type"]="application/json";
      opts.body=JSON.stringify(opts.body);
    }
    const res = await fetch(SUPABASE_URL + "/rest/v1/" + path, opts);
    const txt = await res.text();
    if(!res.ok) throw new Error("Remittance data " + res.status + (txt ? ": " + txt.slice(0,160) : ""));
    return txt ? JSON.parse(txt) : null;
  }

  async function restAll(path){
    const rows=[];
    for(let offset=0;;offset+=1000){
      const page=await rest(path+"&limit=1000&offset="+offset);
      if(!Array.isArray(page)) throw new Error("Invalid remittance data page");
      rows.push(...page);
      if(page.length<1000) return rows;
    }
  }

  async function load(force){
    if(local.loading) return;
    if(local.loaded && !force) return;
    local.loading=true; local.error="";
    try{
      const results = await Promise.all([
        api("status"),
        restAll("remittance_documents?select=id,supplier,site_hint,payment_date,payment_amount,candidate_amounts,received_at,sender_email,sender_name,subject,attachment_name,attachment_size,indexed_at&order=received_at.desc,id.asc"),
        restAll("remittance_targets?select=id,supplier,payment_date,amount,status,matched_document_id,matched_amount_difference_pence,matched_date_lag_days,matched_rule,possible_invoice_site,possible_invoice_number,possible_job_number,possible_invoice_date,possible_invoice_amount,possible_invoice_account,possible_invoice_confidence,possible_invoice_reason,source_subject,source_text,source_received_at,created_at,updated_at&order=payment_date.desc,amount.desc,id.asc"),
        rest("remittance_supplier_rules?select=supplier_key,display_name,deduction_percent,deduction_vat_percent,notes&active=eq.true&order=display_name.asc")
      ]);
      local.status=results[0]||{};
      local.docs=Array.isArray(results[1])?results[1]:[];
      local.targets=Array.isArray(results[2])?results[2]:[];
      local.rules=Array.isArray(results[3])?results[3]:[];
      local.loaded=true;
    }catch(e){
      local.error=e.message||String(e);
    }finally{
      local.loading=false;
      if(state && state.admin && state.admin.tab==="remittances") renderNow();
    }
  }

  function scheduleLoad(){
    if(!local.loading && !local.loaded) setTimeout(()=>load(false),0);
  }

  function supplierOptions(selected, includeAll){
    const seen=new Map();
    (local.rules||[]).forEach(r=>seen.set(supplierKey(r.display_name),r.display_name));
    (local.targets||[]).forEach(r=>{ const k=supplierKey(r.supplier); if(k&&!seen.has(k)) seen.set(k,r.supplier); });
    (local.docs||[]).forEach(r=>{ const k=supplierKey(r.supplier); if(k&&!seen.has(k)) seen.set(k,r.supplier); });
    const arr=[...seen.values()].sort((a,b)=>String(a).localeCompare(String(b)));
    return (includeAll?'<option value="">All suppliers</option>':'') +
      arr.map(v=>'<option value="'+esc(v)+'" '+(String(selected||"")===String(v)?"selected":"")+'>'+esc(v)+'</option>').join("");
  }

  function docById(id){ return (local.docs||[]).find(d=>d.id===id)||null; }
  function targetById(id){ return (local.targets||[]).find(t=>t.id===id)||null; }
  function bankDateWindow(docDate,bankDate){
    if(!docDate||!bankDate) return false;
    const lag=(Date.parse(bankDate+"T12:00:00Z")-Date.parse(docDate+"T12:00:00Z"))/86400000;
    return lag>=0&&lag<=7;
  }
  function amountEvidence(d,target,supplier){
    const raw=[d.payment_amount].concat(Array.isArray(d.candidate_amounts)?d.candidate_amounts:[])
      .map(Number).filter(Number.isFinite);
    const vals=[];
    raw.forEach(v=>{if(!vals.some(x=>Math.abs(x-v)<0.0001)) vals.push(v);});
    if(vals.some(v=>Math.abs(v-target)<=0.021)) return true;
    const shortlist=vals.slice(0,18);
    const tests=[];
    for(let i=0;i<shortlist.length;i++) tests.push([shortlist[i]]);
    for(let i=0;i<shortlist.length;i++) for(let j=i+1;j<shortlist.length;j++) tests.push([shortlist[i],shortlist[j]]);
    for(let i=0;i<shortlist.length;i++) for(let j=i+1;j<shortlist.length;j++) for(let k=j+1;k<shortlist.length;k++) tests.push([shortlist[i],shortlist[j],shortlist[k]]);
    const rule=ruleForSupplier(supplier||d.supplier||"");
    for(const arr of tests){
      const sum=number2(arr.reduce((a,b)=>a+b,0));
      if(Math.abs(sum-target)<=0.021) return true;
      if(supplierKey(rule.supplier_key)==="arval"){
        if(Math.abs(expectedNet(sum,rule)-target)<=0.021) return true;
        if(Math.abs(expectedNetLinewise(arr,rule)-target)<=0.021) return true;
      }
    }
    return false;
  }

  function filteredDocs(){
    const f=local.filter||{};
    const amountRaw=String(f.amount||"").replace(/[£,\s]/g,"");
    const amount=amountRaw===""?null:Number(amountRaw);
    const supplier=supplierKey(f.supplier);
    return (local.docs||[]).filter(d=>{
      if(f.date){
        const received=String(d.received_at||"").slice(0,10);
        if(!bankDateWindow(String(d.payment_date||received),f.date)) return false;
      }
      if(Number.isFinite(amount)){
        if(!amountEvidence(d,amount,f.supplier||d.supplier||"")) return false;
      }
      if(supplier){
        const hay=supplierKey([d.supplier,d.sender_name,d.sender_email,d.subject].join(" "));
        if(!hay.includes(supplier)) return false;
      }
      return true;
    });
  }

  function renderConnection(){
    const s=local.status||{};
    const scan=s.scan||{};
    if(!s.connected){
      const connect = local.connectSession
        ? '<div class="card" style="border-left:4px solid var(--amber);margin-top:12px;">'
          +'<b>Microsoft sign-in code</b>'
          +'<div class="mono" style="font-size:28px;margin:12px 0;letter-spacing:2px;">'+esc(local.connectCode)+'</div>'
          +'<div style="display:flex;gap:8px;flex-wrap:wrap;">'
          +'<a class="add-btn" href="'+esc(local.connectUri||"https://microsoft.com/devicelogin")+'" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Open Microsoft sign-in</a>'
          +'<button class="add-btn" type="button" data-remit-action="copy-code">Copy code</button>'
          +'<button class="add-btn" type="button" data-remit-action="poll-connect">Check connection</button>'
          +'</div><div style="font-size:12px;color:var(--muted);margin-top:10px;">Sign in as Tony. Shift Board requests read-only access to mail Tony can already access, then tests the remittance mailbox.</div></div>'
        : '<button type="button" class="action-btn" data-remit-action="connect" style="max-width:360px;">Connect remittance mailbox (read only)</button>';
      return '<div class="card" style="border-left:4px solid var(--amber);">'
        +'<b>Remittance mailbox is not connected yet</b>'
        +'<div style="font-size:12px;color:var(--muted);margin-top:5px;line-height:1.5;">Connect Tony to <b>remittance@neautoservices.com</b>. Shift Board will only read/index messages and PDF attachments; it will not move, delete or send mail from that mailbox.</div>'
        +connect+'</div>';
    }
    const msg=scan.last_scan_message||"Connected and ready.";
    const rawState=scan.last_scan_status||"idle";
    const lastActivity=Date.parse(scan.updated_at||scan.last_scan_started_at||"");
    const stale=rawState==="running" && (!Number.isFinite(lastActivity)||Date.now()-lastActivity>180000);
    const status=stale?"error":rawState;
    const active=status==="running";
    const queued=status==="partial";
    const scanBusy=active||queued;
    const tone=status==="error"?"#ef4444":active||status==="ok"?"#57bd91":"#e8b04c";
    const label=active?"SCANNING":status==="error"?"STOPPED / NEEDS RETRY":status==="partial"?"MANUAL SCAN — NEXT BATCH QUEUED":status==="ok"?"IDLE — LAST CHECK FINISHED":status==="needs_connection"?"NOT CONNECTED":"IDLE";
    const activityText=scan.updated_at?dateTimeLabel(scan.updated_at):"—";
    return '<div class="card" style="border-left:4px solid '+tone+';">'
      +'<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">'
      +'<div><b>9 approved mailboxes available</b>'
      +'<div role="status" aria-live="polite" style="display:flex;align-items:center;gap:8px;margin:10px 0 4px;color:'+tone+';font-weight:700;font-size:12px;"><span aria-hidden="true" style="width:10px;height:10px;border-radius:50%;background:'+tone+';display:inline-block;"></span>'+esc(label)+'</div>'
      +'<div style="font-size:11px;color:var(--muted-2);">Last scanner activity: '+activityText+' · Started: '+dateTimeLabel(scan.last_scan_started_at)+'</div>'
      +'<div style="font-size:12px;color:var(--muted);margin-top:4px;">'+esc(msg)+'</div>'
      +'<div style="font-size:11px;color:var(--muted-2);margin-top:5px;">Last completed: '+dateTimeLabel(scan.last_scan_completed_at)+' · manual checks only</div>'
      +'<div style="font-size:11px;color:var(--muted-2);margin-top:3px;">Sites: Peterlee, Hartlepool, Middlesbrough, Gateshead, Fairfield, Chester-le-Street, Seaham and Lido + Remittance. Existing authorised Tony, Jack and Shiftboard sources are retained. Read only.</div></div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;">'
      +'<button type="button" class="add-btn" data-remit-action="scan"'+(scanBusy?' disabled aria-disabled="true"':'')+'>Check now</button>'
      +'<button type="button" class="add-btn" data-remit-action="full-scan"'+(scanBusy?' disabled aria-disabled="true"':'')+'>Build / extend library</button>'
      +'</div></div></div>';
  }

  function renderKpis(){
    const s=local.status||{}, c=s.counts||{};
    const open=(local.targets||[]).filter(t=>t.status==="to_find"||t.status==="review").length;
    const found=(local.targets||[]).filter(t=>t.status==="found").length;
    return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:14px 0;">'
      +'<div class="tony-kpi primary"><div class="tony-kpi-label">PDFs indexed</div><div class="tony-kpi-value">'+Number(c.documents||local.docs.length||0)+'</div><div class="tony-kpi-note">Private remittance library</div></div>'
      +'<div class="tony-kpi"><div class="tony-kpi-label">To find</div><div class="tony-kpi-value">'+open+'</div><div class="tony-kpi-note">Unmatched / review payments</div></div>'
      +'<div class="tony-kpi good"><div class="tony-kpi-label">Found</div><div class="tony-kpi-value">'+found+'</div><div class="tony-kpi-note">Matched to a stored PDF</div></div>'
      +'</div>';
  }

  function renderSearch(){
    const selected=local.selectedTargetId?targetById(local.selectedTargetId):null;
    const hasSearch=Boolean(
      selected ||
      String(local.filter.date||"").trim() ||
      String(local.filter.amount||"").trim() ||
      String(local.filter.supplier||"").trim()
    );
    const allMatches=hasSearch?filteredDocs():[];
    const docs=allMatches.slice(0,50);
    const rows=docs.map(d=>{
      const exact=Number.isFinite(Number(d.payment_amount))?money(d.payment_amount):"Amount not extracted";
      const matchButton=selected
        ? '<button type="button" class="btn-sm approve" data-remit-action="match-doc" data-doc="'+esc(d.id)+'">Match this PDF</button>'
        : '';
      return '<tr>'
        +'<td><b>'+(esc(d.supplier||"Unknown"))+'</b>'+(d.site_hint?'<div style="font-size:11px;color:var(--muted);">'+esc(d.site_hint)+'</div>':'')+'<div style="font-size:11px;color:var(--muted-2);">'+esc(d.subject||"")+'</div></td>'
        +'<td class="mono">'+dateLabel(d.payment_date||String(d.received_at||"").slice(0,10))+'</td>'
        +'<td class="mono"><b>'+exact+'</b></td>'
        +'<td>'+esc(d.attachment_name||"remittance.pdf")+'</td>'
        +'<td style="white-space:nowrap;"><button type="button" class="btn-sm" data-remit-action="open-pdf" data-doc="'+esc(d.id)+'">Open / Print PDF</button>'+matchButton+'</td>'
        +'</tr>';
    }).join("");
    const results=hasSearch
      ? '<div style="font-size:11px;color:var(--muted-2);margin-bottom:8px;">'+docs.length+' result'+(docs.length===1?"":"s")+(allMatches.length>50?" · showing first 50":"")+'</div>'
        +'<div style="overflow:auto;"><table style="min-width:850px;"><thead><tr><th>Supplier</th><th>Payment date</th><th>Value</th><th>PDF</th><th>Action</th></tr></thead><tbody>'
        +(rows||'<tr><td colspan="5" class="empty-state">No indexed remittance matches those filters.</td></tr>')
        +'</tbody></table></div>'
      : '<div class="empty-state" style="padding:16px 10px;">Remittance library hidden. Search above, or press <b>Find</b> on a payment, to show matching PDFs only.</div>';
    return '<div class="card">'
      +'<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:12px;">'
      +'<div><b style="font-size:15px;">Find a remittance</b><div style="font-size:11px;color:var(--muted-2);margin-top:3px;">Search by payment date, value, supplier, or any combination. The full library stays hidden.</div></div>'
      +(selected?'<div class="pill pill-pending">Matching: '+esc(selected.supplier)+' '+money(selected.amount)+' · '+dateLabel(selected.payment_date)+'</div>':'')
      +'</div>'
      +'<div class="form-row">'
      +'<div class="field"><label>Date</label><input type="date" data-remit-filter="date" value="'+esc(local.filter.date)+'"></div>'
      +'<div class="field"><label>Payment value</label><input inputmode="decimal" placeholder="636.80" data-remit-filter="amount" value="'+esc(local.filter.amount)+'"></div>'
      +'<div class="field"><label>Supplier</label><select data-remit-filter="supplier">'+supplierOptions(local.filter.supplier,true)+'</select></div>'
      +'<button type="button" class="add-btn" data-remit-action="apply-search">Search</button>'
      +'<button type="button" class="add-btn" data-remit-action="clear-search">Clear</button>'
      +'</div>'
      +results+'</div>';
  }

  function remittanceSite(t){
    const subject=String(t.source_subject||"").replace(/^\s*(?:(?:fw|fwd|re)\s*:\s*)+/i,"").trim().toLowerCase();
    const names={"chester":"Chester","chester-le-street":"Chester","fairfield":"Fairfield","gateshead":"Gateshead","hartlepool":"Hartlepool","middlesbrough":"Middlesbrough","boro":"Middlesbrough","peterlee":"Peterlee","seaham":"Seaham","lido":"Lido"};
    return names[subject]||"Unassigned";
  }
  function evidenceItem(t){
    const candidate=t.possible_invoice_number?["Possible invoice: "+t.possible_invoice_number,t.possible_invoice_site,t.possible_job_number?"Job "+t.possible_job_number:"",t.possible_invoice_date,t.possible_invoice_amount!=null?money(t.possible_invoice_amount):"",t.possible_invoice_account,t.possible_invoice_confidence].filter(Boolean).join(" | "):"";
    return {targetId:t.id,documentId:t.matched_document_id,site:remittanceSite(t),supplier:t.supplier,bankDate:dateLabel(t.payment_date),amount:money(t.amount),status:t.status,allocationNote:[t.matched_rule,candidate,t.possible_invoice_reason].filter(Boolean).join("\n")};
  }
  function printableRemittances(){
    return (local.targets||[]).filter(t=>t.status==="found"&&t.matched_document_id).map(evidenceItem);
  }
  function printableEvidence(){
    return (local.targets||[]).filter(t=>(t.status!=="ignored"||local.showCleared)&&(t.matched_document_id||t.matched_rule||t.possible_invoice_number||t.possible_invoice_reason)).map(evidenceItem);
  }
  function renderTargets(){
    const clearedCount=(local.targets||[]).filter(t=>t.status==="ignored").length;
    const foundCount=(local.targets||[]).filter(t=>t.status==="found"&&(!local.siteFilter||remittanceSite(t)===local.siteFilter)).length;
    const visible=(local.targets||[]).filter(t=>(local.showCleared || t.status!=="ignored")&&(!local.siteFilter||remittanceSite(t)===local.siteFilter));
    const rows=visible.slice(0,250).map(t=>{
      const doc=t.matched_document_id?docById(t.matched_document_id):null;
      const status=t.status==="found"
        ? '<span class="pill pill-approved">FOUND</span>'
        : t.status==="review"
          ? '<span class="pill pill-pending">REVIEW</span>'
          : t.status==="ignored"
            ? '<span class="pill">CLEARED</span>'
            : '<span class="pill pill-rejected">TO FIND</span>';
      const invoiceButton=t.possible_invoice_number
        ? '<button type="button" class="btn-sm" data-remit-action="open-invoice" data-target="'+esc(t.id)+'">Open invoice</button>'
        : '';
      const action=t.status==="found"&&doc
        ? '<div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn-sm" data-remit-action="open-pdf" data-doc="'+esc(doc.id)+'">Open / Print PDF</button><button type="button" class="btn-sm approve" data-remit-action="clear-target" data-target="'+esc(t.id)+'">Printed & clear</button></div>'
        : t.status==="ignored"
          ? '<button type="button" class="btn-sm" data-remit-action="restore-target" data-target="'+esc(t.id)+'">Restore</button>'
          : '<div style="display:flex;gap:6px;flex-wrap:wrap;">'+(t.status==="review"&&doc&&/^Cross-site payment/i.test(t.matched_rule||"")?'<button type="button" class="btn-sm" data-remit-action="open-pdf" data-doc="'+esc(doc.id)+'">View cross-site PDF</button><button type="button" class="btn-sm approve" data-remit-action="confirm-cross-site" data-target="'+esc(t.id)+'">Confirm match</button>':'')+'<button type="button" class="btn-sm" data-remit-action="search-target" data-target="'+esc(t.id)+'">Find</button>'+invoiceButton+'</div>';
      const evidence=t.matched_rule
        ? '<div style="font-size:10px;color:var(--muted-2);margin-top:4px;">'+esc(t.matched_rule)
          +(Number.isFinite(Number(t.matched_date_lag_days))?' · PDF '+Number(t.matched_date_lag_days)+' day'+(Number(t.matched_date_lag_days)===1?'':'s')+' before bank':'')
          +(Number.isFinite(Number(t.matched_amount_difference_pence))&&Number(t.matched_amount_difference_pence)>0
            ?' · '+(Number(t.matched_amount_difference_pence)>=100
              ?'£'+(Number(t.matched_amount_difference_pence)/100).toFixed(2)
              :Number(t.matched_amount_difference_pence)+'p')+' difference'
            :'')
          +'</div>'
        : '';
      const possibleInvoice=t.possible_invoice_number
        ? '<div style="margin-top:7px;padding:7px 8px;border:1px solid var(--line-soft);border-radius:8px;background:var(--panel-2);">'
          +'<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;"><span class="pill pill-pending">POSSIBLE INVOICE</span><b class="mono">'+esc(t.possible_invoice_number)+'</b>'
          +(t.possible_job_number?'<span class="mono" style="font-size:11px;color:var(--muted);">Job '+esc(t.possible_job_number)+'</span>':'')+'</div>'
          +'<div style="font-size:10px;color:var(--muted);margin-top:5px;">'
          +(t.possible_invoice_site?esc(String(t.possible_invoice_site).replace(/(^|-)([a-z])/g,(_,a,b)=>(a?"-":"")+b.toUpperCase()))+' · ':'')
          +(t.possible_invoice_date?dateLabel(t.possible_invoice_date)+' · ':'')
          +(Number.isFinite(Number(t.possible_invoice_amount))?money(t.possible_invoice_amount)+' · ':'')
          +esc(t.possible_invoice_account||'AutoWork candidate')+'</div>'
          +(t.possible_invoice_reason?'<div style="font-size:10px;color:var(--muted-2);margin-top:4px;">'+esc(t.possible_invoice_reason)+'</div>':'')
          +'</div>'
        : '';
      return '<tr><td>'+status+'</td><td><b>'+esc(t.supplier)+'</b><div style="font-size:10px;color:var(--muted-2);">'+esc(t.source_text||t.source_subject||"Manual")+'</div>'+evidence+possibleInvoice+'</td>'
        +'<td class="mono">'+dateLabel(t.payment_date)+'</td><td class="mono"><b>'+money(t.amount)+'</b></td><td>'+action+((t.matched_rule||t.possible_invoice_number||t.possible_invoice_reason||t.matched_document_id)?'<button type="button" class="btn-sm" data-remit-print-note="'+esc(t.id)+'">Print evidence &amp; notes</button>':'')+'</td></tr>';
    }).join("");
    return '<div class="card">'
      +'<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:12px;">'
      +'<div><b style="font-size:15px;">Remittances to find</b><div style="font-size:11px;color:var(--muted-2);margin-top:3px;">Forward Jack’s list to Shiftboard and these entries are created automatically. Once printed, clear completed matches to keep this list tidy.</div></div>'
      +'<div style="display:flex;gap:7px;flex-wrap:wrap;">'
      +(foundCount?'<button type="button" class="btn-sm approve" data-remit-action="clear-all-found">Clear '+foundCount+' found — '+esc(local.siteFilter||'all sites')+'</button>':'')
      +(clearedCount?'<button type="button" class="btn-sm" data-remit-action="toggle-cleared">'+(local.showCleared?'Hide cleared':'Show cleared ('+clearedCount+')')+'</button>':'')
      +'</div></div>'
      +'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px;"><label for="remit-site-filter">Site</label><select id="remit-site-filter"><option value="">All sites</option>'+[...new Set((local.targets||[]).filter(t=>t.status!=="ignored").map(remittanceSite))].sort().map(site=>'<option value="'+esc(site)+'"'+(local.siteFilter===site?' selected':'')+'>'+esc(site)+'</option>').join("")+'</select></div>'
      +'<div class="form-row" style="padding:10px;border:1px solid var(--line-soft);">'
      +'<div class="field"><label>Supplier</label><input id="remit-add-supplier" placeholder="Arval"></div>'
      +'<div class="field"><label>Bank date</label><input id="remit-add-date" type="date"></div>'
      +'<div class="field"><label>Amount</label><input id="remit-add-amount" inputmode="decimal" placeholder="636.80"></div>'
      +'<button type="button" class="add-btn" data-remit-action="add-target">Add manually</button></div>'
      +'<div style="overflow:auto;"><table style="min-width:720px;"><thead><tr><th>Status</th><th>Supplier / evidence</th><th>Bank date</th><th>Payment</th><th>Action</th></tr></thead><tbody>'
      +(rows||'<tr><td colspan="5" class="empty-state">No remittance requests have been imported yet.</td></tr>')
      +'</tbody></table></div></div>';
  }

  function ruleForSupplier(value){
    const k=supplierKey(value);
    return (local.rules||[]).find(r=>supplierKey(r.supplier_key)===k||supplierKey(r.display_name)===k) || {supplier_key:k,display_name:value||"Other",deduction_percent:0,deduction_vat_percent:0};
  }
  function expectedNet(gross,rule){
    const d=Number(rule.deduction_percent||0), vat=Number(rule.deduction_vat_percent||0);
    const fee=number2(gross*d);
    const feeVat=number2(fee*vat);
    return number2(gross-fee-feeVat);
  }
  function expectedNetLinewise(values,rule){
    return number2(values.reduce((n,v)=>n+expectedNet(v,rule),0));
  }
  function parseValues(text){
    const matches=String(text||"").match(/\d{1,6}(?:,\d{3})*\.\d{2}/g)||[];
    return matches.map(v=>Number(v.replace(/,/g,""))).filter(v=>Number.isFinite(v)&&v>0&&v<100000).slice(0,150);
  }
  function calculateAutoWork(){
    const payment=Number(String(local.autoPayment||"").replace(/[£,\s]/g,""));
    if(!Number.isFinite(payment)||payment<=0){ local.autoResults=[]; local.ocrMessage="Enter the remittance payment amount."; return; }
    const values=parseValues(local.autoValues);
    if(!values.length){ local.autoResults=[]; local.ocrMessage="Paste AutoWork values or upload a screenshot first."; return; }
    const rule=ruleForSupplier(local.autoSupplier);
    const d=Number(rule.deduction_percent||0), vat=Number(rule.deduction_vat_percent||0);
    const multiplier=1-d*(1+vat);
    local.autoGrossTarget=multiplier>0?number2(payment/multiplier):payment;
    const found=[];
    function consider(indexes){
      const vals=indexes.map(i=>values[i]);
      const gross=number2(vals.reduce((a,b)=>a+b,0));
      const netCombined=expectedNet(gross,rule);
      const netLine=expectedNetLinewise(vals,rule);
      const diff=Math.min(Math.abs(netCombined-payment),Math.abs(netLine-payment));
      const grossDiff=Math.abs(gross-local.autoGrossTarget);
      if(diff<=0.06 || grossDiff<=0.06){
        found.push({indexes,vals,gross,netCombined,netLine,diff,grossDiff});
      }
    }
    for(let i=0;i<values.length;i++) consider([i]);
    for(let i=0;i<values.length;i++) for(let j=i+1;j<values.length;j++) consider([i,j]);
    if(values.length<=120){
      for(let i=0;i<values.length;i++) for(let j=i+1;j<values.length;j++) for(let k=j+1;k<values.length;k++) consider([i,j,k]);
    }
    found.sort((a,b)=>a.diff-b.diff||a.grossDiff-b.grossDiff||a.vals.length-b.vals.length);
    local.autoResults=found.slice(0,12);
    local.ocrMessage=found.length ? found.length+" possible match"+(found.length===1?"":"es")+" found." : "No close 1, 2 or 3-value match found.";
  }

  function renderAutoWork(){
    const rule=ruleForSupplier(local.autoSupplier);
    const results=(local.autoResults||[]).map((r,i)=>{
      const vals=r.vals.map(v=>money(v)).join(" + ");
      const netDiff=Math.min(Math.abs(r.netCombined-Number(local.autoPayment||0)),Math.abs(r.netLine-Number(local.autoPayment||0)));
      return '<tr><td class="mono">'+(i+1)+'</td><td class="mono"><b>'+vals+'</b></td><td class="mono">'+money(r.gross)+'</td><td class="mono">'+money(r.netCombined)+'</td><td class="mono">'+money(r.netLine)+'</td><td class="mono">'+money(netDiff)+'</td></tr>';
    }).join("");
    return '<div class="card">'
      +'<div><b style="font-size:15px;">AutoWork value finder</b><div style="font-size:11px;color:var(--muted-2);margin-top:3px;">Paste values or upload an AutoWork screenshot. It tests single values and combinations of 2 or 3.</div></div>'
      +'<div class="form-row" style="margin-top:14px;">'
      +'<div class="field"><label>Supplier</label><select data-remit-auto="supplier">'+supplierOptions(local.autoSupplier,false)+'</select></div>'
      +'<div class="field"><label>Remittance payment</label><input inputmode="decimal" data-remit-auto="payment" value="'+esc(local.autoPayment)+'" placeholder="636.80"></div>'
      +'<div class="field"><label>Screenshot / photo</label><input type="file" id="remit-autowork-image" accept="image/*"></div>'
      +'</div>'
      +'<div class="field"><label>AutoWork values</label><textarea rows="6" data-remit-auto="values" placeholder="550.78&#10;135.43&#10;155.03">'+esc(local.autoValues)+'</textarea></div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="add-btn" data-remit-action="calculate-autowork">Find combinations</button>'
      +'<button type="button" class="add-btn" data-remit-action="clear-autowork">Clear</button></div>'
      +(local.ocrBusy?'<div style="font-size:12px;color:var(--amber);margin-top:10px;">Reading screenshot on this device…</div>':'')
      +(local.ocrMessage?'<div style="font-size:12px;color:var(--muted);margin-top:10px;">'+esc(local.ocrMessage)+'</div>':'')
      +(local.autoGrossTarget!==null?'<div style="font-size:12px;margin-top:10px;">Expected gross before supplier deduction: <b class="mono">'+money(local.autoGrossTarget)+'</b> · '+esc(rule.notes||"No deduction rule stored.")+'</div>':'')
      +(results?'<div style="overflow:auto;margin-top:12px;"><table style="min-width:760px;"><thead><tr><th>#</th><th>AutoWork values</th><th>Gross total</th><th>Net if fee on total</th><th>Net if fee per line</th><th>Difference</th></tr></thead><tbody>'+results+'</tbody></table></div>':'')
      +'<div style="font-size:10px;color:var(--muted-2);margin-top:10px;">Screenshot OCR runs in your browser; the image is not saved to the remittance library. Always confirm the highlighted values against AutoWork before posting.</div>'
      +'</div>';
  }

  function renderPanel(){
    if(!isTonyLogin()) return '<h2>Remittances</h2><div class="card">This page is private to Tony.</div>';
    scheduleLoad();
    if(local.loading && !local.loaded) return '<h2>Remittances</h2><div class="card">Loading the private remittance library…</div>';
    if(local.error && !local.loaded) return '<h2>Remittances</h2><div class="card" style="color:var(--red);">'+esc(local.error)+'</div>';
    return '<div class="tony-dashboard">'
      +'<div class="tony-hero"><div><div class="tony-hero-title">Remittance Finder</div><div class="tony-hero-sub">Tony only. Search the remittance PDF library by date and value, print the original PDF, match Jack’s missing-payment list, and solve AutoWork combinations.</div></div>'
      +'<button type="button" class="add-btn" data-admin-tab="tonydashboard">← Tony Dashboard</button></div>'
      +(local.notice?'<div class="card" style="border-left:4px solid var(--green);">'+esc(local.notice)+'</div>':'')
      +(local.error?'<div class="card" style="border-left:4px solid var(--red);color:var(--red);">'+esc(local.error)+'</div>':'')
      +renderConnection()+renderKpis()+renderSearch()+renderTargets()+(window.NEASPrestigeReconciliation?.render?.()||'')+(window.NEASInvoiceLookup?.render?.()||'')+renderAutoWork()
      +'</div>';
  }

  async function refresh(){
    local.loaded=false;
    await load(true);
  }

  function showPdfViewer(url,title){
    if(!url) throw new Error("No PDF URL returned.");
    const existing=document.getElementById("remit-pdf-viewer");
    if(existing) existing.remove();

    const overlay=document.createElement("div");
    overlay.id="remit-pdf-viewer";
    overlay.setAttribute("role","dialog");
    overlay.setAttribute("aria-modal","true");
    overlay.style.cssText="position:fixed;inset:0;z-index:99999;background:rgba(8,12,18,.86);display:flex;flex-direction:column;padding:max(10px,env(safe-area-inset-top)) 10px max(10px,env(safe-area-inset-bottom));";
    overlay.innerHTML=
      '<div style="display:flex;align-items:center;gap:8px;justify-content:space-between;background:var(--panel,#151a21);padding:10px 12px;border-radius:10px 10px 0 0;">'
      +'<b style="font-size:13px;">'+esc(title||"PDF")+'</b>'
      +'<div style="display:flex;gap:7px;align-items:center;">'
      +'<a class="btn-sm" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open separately</a>'
      +'<button type="button" class="btn-sm" data-remit-viewer-close>Close</button>'
      +'</div></div>'
      +'<iframe title="'+esc(title||"PDF")+'" src="'+esc(url)+'" style="width:100%;flex:1;border:0;background:#fff;border-radius:0 0 10px 10px;min-height:0;"></iframe>';

    overlay.addEventListener("click",e=>{
      if(e.target===overlay || e.target.closest("[data-remit-viewer-close]")) overlay.remove();
    });
    document.body.appendChild(overlay);
  }

  async function openPdf(id){
    try{
      const result=await api("pdf_url",{document_id:id});
      if(result?.access_code && window.NEASRemittanceProtectedPdf){
        const response=await fetch(result.url,{cache:"no-store"});
        if(!response.ok) throw new Error("Protected remittance download failed");
        const bytes=await window.NEASRemittanceProtectedPdf(await response.arrayBuffer(),result.access_code);
        const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
        showPdfViewer(url,"ALD remittance — print copy");
        setTimeout(()=>URL.revokeObjectURL(url),10*60*1000);
      }else if(result?.access_code){
        showPdfViewer(result.url,"ALD remittance — use the separate access-code email");
      }else showPdfViewer(result&&result.url,"Remittance PDF");
    }catch(e){
      showToast(e.message||"Could not open PDF.",true);
    }
  }

  async function openInvoice(targetId){
    try{
      const result=await api("invoice_url",{target_id:targetId});
      showPdfViewer(result&&result.url,"Possible invoice");
    }catch(e){
      showToast(e.message||"Invoice PDF is not stored in Shift Board yet.",true);
    }
  }

  async function startConnection(){
    if(local.busy) return;
    local.busy=true; local.error="";
    try{
      const result=await api("connect_start");
      local.connectSession=result.session_id;
      local.connectCode=result.user_code||"";
      local.connectUri=result.verification_uri||"https://microsoft.com/devicelogin";
      local.connectInterval=Math.max(6,Number(result.interval_seconds||5)+2);
      saveConnectState();
      startPolling();
      renderNow();
    }catch(e){
      local.error=e.message||String(e); renderNow();
    }finally{ local.busy=false; }
  }

  function startPolling(){
    if(pollTimer) clearInterval(pollTimer);
    if(!local.connectSession) return;
    pollTimer=setInterval(()=>pollConnection(true),local.connectInterval*1000);
  }
  async function pollConnection(silent){
    if(!local.connectSession||local.busy) return;
    local.busy=true;
    try{
      const result=await api("connect_poll",{session_id:local.connectSession});
      if(result.status==="connected"){
        if(pollTimer){clearInterval(pollTimer);pollTimer=null;}
        local.connectSession=null; local.connectCode="";
        saveConnectState();
        local.notice="Remittance mailbox connected. Shift Board can now build the PDF library.";
        local.loaded=false; await load(true);
      }else if(!silent){
        showToast("Still waiting for Microsoft sign-in.");
      }
    }catch(e){
      if(pollTimer){clearInterval(pollTimer);pollTimer=null;}
      const msg=e.message||String(e);
      if(/expired|declined|invalid connection session/i.test(msg)){
        local.connectSession=null;
        local.connectCode="";
        local.connectUri="";
        saveConnectState();
      }else{
        saveConnectState();
      }
      local.error=msg;
      renderNow();
    }finally{ local.busy=false; }
  }

  async function runScan(full){
    if(local.busy) return;
    local.busy=true; local.error="";
    local.notice=full?"Building the remittance library…":"Checking for new remittances…";
    renderNow();
    try{
      const result=await api("scan",{full:!!full});
      local.notice=result.message||"Remittance check complete.";
      local.loaded=false; await load(true);
    }catch(e){
      local.notice="";
      const failure=e.message||String(e);
      local.loaded=false; await load(true);
      local.error=failure; renderNow();
    }finally{ local.busy=false; }
  }

  async function addTarget(){
    const supplier=document.getElementById("remit-add-supplier")?.value.trim();
    const date=document.getElementById("remit-add-date")?.value;
    const raw=document.getElementById("remit-add-amount")?.value||"";
    const amount=Number(raw.replace(/[£,\s]/g,""));
    if(!supplier||!date||!Number.isFinite(amount)||amount<=0){ showToast("Enter supplier, date and amount.",true); return; }
    try{
      await rest("remittance_targets",{
        method:"POST",
        headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
        body:[{supplier,payment_date:date,amount:number2(amount),status:"to_find",created_by:"tony@neautoservices.com",updated_at:new Date().toISOString()}]
      });
      local.notice="Added "+supplier+" "+money(amount)+" to the find list.";
      local.loaded=false; await load(true);
    }catch(e){ showToast(e.message||"Could not add payment.",true); }
  }

  async function clearTarget(id){
    const t=targetById(id);
    if(!t || t.status!=="found") return;
    try{
      await rest("remittance_targets?id=eq."+encodeURIComponent(t.id),{
        method:"PATCH",
        headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
        body:{status:"ignored",updated_at:new Date().toISOString()}
      });
      local.notice="Cleared "+t.supplier+" "+money(t.amount)+" after printing. The record is still kept in cleared history.";
      local.loaded=false; await load(true);
    }catch(e){ showToast(e.message||"Could not clear remittance.",true); }
  }

  async function clearAllFound(){
    const site=local.siteFilter;
    const found=(local.targets||[]).filter(t=>t.status==="found"&&(!site||remittanceSite(t)===site));
    if(!found.length) return;
    if(!window.confirm("Confirm "+found.length+" matched payments for "+(site||"all sites")+" have been printed and can be cleared?")) return;
    try{
      for(let i=0;i<found.length;i+=50){
        const ids=found.slice(i,i+50).map(t=>t.id).filter(id=>/^[a-f0-9-]{36}$/i.test(id));
        if(!ids.length) continue;
        await rest("remittance_targets?status=eq.found&id=in.("+ids.join(",")+")",{
          method:"PATCH",
          headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
          body:{status:"ignored",updated_at:new Date().toISOString()}
        });
      }
      local.notice="Cleared "+found.length+" printed remittance"+(found.length===1?"":"s")+" for "+(site||"all sites")+". They remain available under Show cleared.";
      local.loaded=false; await load(true);
    }catch(e){ showToast(e.message||"Could not clear completed remittances.",true); }
  }

  async function restoreTarget(id){
    const t=targetById(id);
    if(!t || t.status!=="ignored") return;
    try{
      await rest("remittance_targets?id=eq."+encodeURIComponent(t.id),{
        method:"PATCH",
        headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
        body:{status:"found",updated_at:new Date().toISOString()}
      });
      local.notice="Restored "+t.supplier+" "+money(t.amount)+" to the live list.";
      local.loaded=false; await load(true);
    }catch(e){ showToast(e.message||"Could not restore remittance.",true); }
  }

  function searchTarget(id){
    const t=targetById(id); if(!t) return;
    local.selectedTargetId=id;
    local.filter.date=t.payment_date||"";
    local.filter.amount=Number(t.amount).toFixed(2);
    local.filter.supplier=t.supplier||"";
    renderNow();
    setTimeout(()=>document.querySelector("[data-remit-filter='amount']")?.scrollIntoView({behavior:"smooth",block:"center"}),50);
  }

  async function confirmCrossSite(id){
    const t=targetById(id);
    if(!t||t.status!=="review"||!t.matched_document_id||!/^Cross-site payment/i.test(t.matched_rule||""))return;
    if(!window.confirm(t.matched_rule+"\n\nConfirm this remittance belongs to the payment on the bank list?"))return;
    await rest("remittance_targets?id=eq."+encodeURIComponent(t.id)+"&status=eq.review&matched_document_id=eq."+encodeURIComponent(t.matched_document_id),{
      method:"PATCH",headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
      body:{status:"found",matched_rule:t.matched_rule+" Confirmed by Tony.",updated_at:new Date().toISOString()}
    });
    local.loaded=false;await load(true);
  }
  async function matchDoc(docId){
    const t=targetById(local.selectedTargetId);
    if(!t){ showToast("Choose a payment to match first.",true); return; }
    const doc=docById(docId),bankSite=remittanceSite(t),pdfSite=String(doc?.site_hint||"");
    const canonical=x=>String(x||"").toLowerCase().replace(/chester-le-street|chester le street/g,"chester");
    let note="";
    if(bankSite!=="Unassigned"&&pdfSite&&canonical(bankSite)!==canonical(pdfSite)){
      note="Cross-site payment — bank list: "+bankSite+"; remittance garage: "+pdfSite+". Bank name/account not verified; confirm allocation with accounts.";
      if(!window.confirm(note+"\n\nConfirm this remittance belongs to the bank payment?"))return;
      note+=" Confirmed by Tony.";
    }
    try{
      await rest("remittance_targets?id=eq."+encodeURIComponent(t.id),{
        method:"PATCH",
        headers:Object.assign(await authHeaders(),{"Prefer":"return=minimal"}),
        body:{status:"found",matched_document_id:docId,...(note?{matched_rule:note}:{}),updated_at:new Date().toISOString()}
      });
      local.notice="Matched "+t.supplier+" "+money(t.amount)+" to the selected PDF.";
      local.selectedTargetId=null; local.loaded=false; await load(true);
    }catch(e){ showToast(e.message||"Could not match PDF.",true); }
  }

  function loadScript(src){
    return new Promise((resolve,reject)=>{
      const existing=[...document.scripts].find(s=>s.src===src);
      if(existing){
        if(window.Tesseract) return resolve();
        existing.addEventListener("load",resolve,{once:true});
        existing.addEventListener("error",reject,{once:true});
        return;
      }
      const s=document.createElement("script");
      s.src=src; s.async=true; s.crossOrigin="anonymous";
      s.onload=resolve; s.onerror=()=>reject(new Error("Screenshot reader could not load."));
      document.head.appendChild(s);
    });
  }
  async function ocrImage(file){
    if(!file||local.ocrBusy) return;
    local.ocrBusy=true; local.ocrMessage="Loading screenshot reader…"; renderNow();
    try{
      await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js");
      if(!window.Tesseract) throw new Error("Screenshot reader did not initialise.");
      local.ocrMessage="Reading numbers from the screenshot…"; renderNow();
      const worker=await window.Tesseract.createWorker("eng");
      const result=await worker.recognize(file);
      await worker.terminate();
      const values=parseValues(result?.data?.text||"");
      if(!values.length) throw new Error("No monetary values were recognised. Try a clearer crop of the AutoWork values.");
      local.autoValues=values.map(v=>v.toFixed(2)).join("\n");
      local.ocrMessage="Read "+values.length+" value"+(values.length===1?"":"s")+" from the screenshot. Check them, then press Find combinations.";
    }catch(e){
      local.ocrMessage=e.message||"Could not read screenshot.";
    }finally{
      local.ocrBusy=false; renderNow();
    }
  }

  document.addEventListener("click", async e=>{
    const el=e.target.closest("[data-remit-action]");
    if(!el) return;
    const action=el.dataset.remitAction;
    try{
      if(action==="connect") return await startConnection();
      if(action==="copy-code"){
        await navigator.clipboard.writeText(local.connectCode||"");
        return showToast("Microsoft code copied.");
      }
      if(action==="poll-connect") return await pollConnection(false);
      if(action==="scan") return await runScan(false);
      if(action==="full-scan") return await runScan(true);
      if(action==="open-pdf") return await openPdf(el.dataset.doc);
      if(action==="open-invoice") return await openInvoice(el.dataset.target);
      if(action==="clear-target") return await clearTarget(el.dataset.target);
      if(action==="clear-all-found") return await clearAllFound();
      if(action==="restore-target") return await restoreTarget(el.dataset.target);
      if(action==="toggle-cleared"){ local.showCleared=!local.showCleared; return renderNow(); }
      if(action==="apply-search") return renderNow();
      if(action==="clear-search"){
        local.filter={date:"",amount:"",supplier:""}; local.selectedTargetId=null; return renderNow();
      }
      if(action==="search-target") return searchTarget(el.dataset.target);
      if(action==="confirm-cross-site") return await confirmCrossSite(el.dataset.target);
      if(action==="match-doc") return await matchDoc(el.dataset.doc);
      if(action==="add-target") return await addTarget();
      if(action==="calculate-autowork"){ calculateAutoWork(); return renderNow(); }
      if(action==="clear-autowork"){
        local.autoPayment="";local.autoValues="";local.autoResults=[];local.autoGrossTarget=null;local.ocrMessage="";return renderNow();
      }
    }catch(err){
      console.error("Remittance action failed",err);
      showToast(err.message||"Remittance action failed.",true);
    }
  });

  document.addEventListener("input", e=>{
    const filter=e.target.closest("[data-remit-filter]");
    if(filter){
      local.filter[filter.dataset.remitFilter]=filter.value;
      return;
    }
    const auto=e.target.closest("[data-remit-auto]");
    if(auto){
      const k=auto.dataset.remitAuto;
      if(k==="supplier") local.autoSupplier=auto.value;
      if(k==="payment") local.autoPayment=auto.value;
      if(k==="values") local.autoValues=auto.value;
      local.autoResults=[]; local.autoGrossTarget=null;
    }
  });
  document.addEventListener("change", e=>{
    if(e.target.id==="remit-site-filter"){local.siteFilter=e.target.value;renderNow();return;}
    const filter=e.target.closest("[data-remit-filter]");
    if(filter){ local.filter[filter.dataset.remitFilter]=filter.value; renderNow(); return; }
    const auto=e.target.closest("[data-remit-auto]");
    if(auto){
      const k=auto.dataset.remitAuto;
      if(k==="supplier") local.autoSupplier=auto.value;
      if(k==="payment") local.autoPayment=auto.value;
      if(k==="values") local.autoValues=auto.value;
      local.autoResults=[]; local.autoGrossTarget=null; renderNow(); return;
    }
    if(e.target && e.target.id==="remit-autowork-image"){
      const file=e.target.files&&e.target.files[0];
      if(file) ocrImage(file);
    }
  });

  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden && local.connectSession){
      startPolling();
      setTimeout(()=>pollConnection(true),150);
    }
  });
  window.addEventListener("focus",()=>{
    if(local.connectSession) setTimeout(()=>pollConnection(true),150);
  });
  if(local.connectSession){
    startPolling();
    setTimeout(()=>pollConnection(true),500);
  }

  window.NEASRemittances = {
    render: renderPanel,
    printableRemittances,
    printableEvidence,
    selectedSite:()=>local.siteFilter,
    refresh,
    load: ()=>load(true)
  };
})();

;(() => {
  const helpers=[
    ["./remittance-ask.js?v=1","remitAskDirectLoader"],
    ["./remittance-live-refresh.js?v=2","remitLiveDirectLoader"],
    ["./remittance-print-found.js?v=4","remitPrintDirectLoader"]
  ];
  for(const [src,key] of helpers){
    if(document.querySelector('script[data-'+key+']')) continue;
    const s=document.createElement("script");
    s.src=src;
    s.dataset[key]="1";
    document.head.appendChild(s);
  }
})();
