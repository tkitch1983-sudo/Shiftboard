(() => {
  "use strict";

  let busy=false;

  function findCard(){
    return [...document.querySelectorAll(".card")].find(card =>
      /Remittances to find/i.test(card.textContent || "")
    ) || null;
  }

  function foundRows(card){
    return [...card.querySelectorAll("tbody tr")].map(row => {
      const cells=row.querySelectorAll("td");
      if(cells.length<5) return null;
      const status=(cells[0].textContent||"").trim().toUpperCase();
      if(status!=="FOUND") return null;
      const open=row.querySelector('[data-remit-action="open-pdf"][data-doc]');
      if(!open) return null;
      return {
        documentId:open.dataset.doc,
        supplier:(cells[1].querySelector("b")?.textContent||"Remittance").trim(),
        bankDate:(cells[2].textContent||"").trim(),
        amount:(cells[3].textContent||"").trim()
      };
    }).filter(Boolean);
  }

  function uniqueFound(card){
    const seen=new Set();
    return foundRows(card).filter(item=>{
      if(!item.documentId || seen.has(item.documentId)) return false;
      seen.add(item.documentId);
      return true;
    });
  }

  async function loadPdfLib(){
    if(window.PDFLib?.PDFDocument) return;
    await new Promise((resolve,reject)=>{
      const existing=[...document.scripts].find(s=>/pdf-lib@1\.17\.1/.test(s.src||""));
      if(existing){
        existing.addEventListener("load",resolve,{once:true});
        existing.addEventListener("error",reject,{once:true});
        return;
      }
      const s=document.createElement("script");
      s.src="https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
      s.async=true;
      s.crossOrigin="anonymous";
      s.onload=resolve;
      s.onerror=()=>reject(new Error("PDF print pack could not load."));
      document.head.appendChild(s);
    });
    if(!window.PDFLib?.PDFDocument) throw new Error("PDF print pack did not initialise.");
  }

  async function getPdfUrl(documentId){
    if(typeof authHeaders!=="function" || typeof SUPABASE_URL==="undefined" || !SUPABASE_URL) throw new Error("Shift Board sign-in is not available.");
    const res=await fetch(SUPABASE_URL+"/functions/v1/shiftboard-remittances",{
      method:"POST",
      headers:await authHeaders(),
      body:JSON.stringify({action:"pdf_url",document_id:documentId}),
      cache:"no-store"
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok || !data.url) throw new Error(data.error||"Could not open a matched remittance PDF.");
    return data;
  }

  let pdfJsPromise=null;
  async function protectedPdf(bytes,password){
    await loadPdfLib();
    const base="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/";
    if(!pdfJsPromise) pdfJsPromise=import(base+"pdf.min.mjs").then(lib=>{
      lib.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";return lib;
    }).catch(e=>{pdfJsPromise=null;throw e;});
    const lib=await pdfJsPromise;
    const task=lib.getDocument({data:new Uint8Array(bytes),password,isEvalSupported:false,maxImageSize:16777216});
    try{
      const doc=await task.promise;
      if(doc.numPages>30) throw new Error("Protected PDF exceeds print page limit");
      const output=await window.PDFLib.PDFDocument.create();
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);
        const size=page.getViewport({scale:1}), viewport=page.getViewport({scale:2.5});
        const canvas=document.createElement("canvas");
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        try{
          await page.render({canvasContext:canvas.getContext("2d"),viewport,background:"white"}).promise;
          const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Page render failed")),"image/png"));
          const image=await output.embedPng(await blob.arrayBuffer());
          output.addPage([size.width,size.height]).drawImage(image,{x:0,y:0,width:size.width,height:size.height});
        }finally{canvas.width=canvas.height=0;page.cleanup();}
      }
      return output;
    }finally{await task.destroy();}
  }
  window.NEASRemittanceProtectedPdf=async(bytes,password)=>await (await protectedPdf(bytes,password)).save();

  function setStatus(card,message){
    let el=card.querySelector("[data-remit-print-status]");
    if(!el){
      el=document.createElement("div");
      el.dataset.remitPrintStatus="1";
      el.style.cssText="font-size:11px;color:var(--muted);margin:8px 0;";
      const header=[...card.children].find(x=>x.querySelector?.("b") && /Remittances to find/i.test(x.textContent||""));
      (header||card).insertAdjacentElement("afterend",el);
    }
    el.textContent=message||"";
  }

  async function appendNote(merged,item){
    const font=await merged.embedFont(window.PDFLib.StandardFonts.Helvetica);
    const bold=await merged.embedFont(window.PDFLib.StandardFonts.HelveticaBold);
    const safe=s=>String(s||"").replace(/[–—]/g,"-").replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7e£\n]/g," ");
    let page,y;
    function next(){
      page=merged.addPage([595.28,841.89]);
      page.drawText(item.status==="found"?"Reconciliation notes":"Unconfirmed payment - review notes",{x:42,y:787,size:17,font:bold});y=755;
    }
    function line(s){if(y<50)next();page.drawText(s,{x:42,y,size:11,font});y-=15;}
    function wrap(s){for(const p of safe(s).split("\n")){let out="";for(const w of p.split(/\s+/)){for(let off=0;off<Math.max(1,w.length);off+=65){const part=w.slice(off,off+65),candidate=out?out+" "+part:part;if(out&&font.widthOfTextAtSize(candidate,11)>510){line(out);out=part;}else out=candidate;}}line(out);}}
    next();wrap([item.site,item.supplier,item.bankDate,item.amount,String(item.status||"found").toUpperCase()].filter(Boolean).join(" | "));y-=12;
    wrap(item.allocationNote||"No reconciliation note recorded.");
    if(item.status!=="found")wrap("Not a confirmed remittance. Verify allocation before clearing.");
    if(!item.documentId)wrap("No supporting remittance PDF is linked.");
  }

  async function printFound(targetId){
    if(busy) return;
    const card=findCard();
    if(!card) return;
    const selectedSite=window.NEASRemittances?.selectedSite?.()||"";
    const api=window.NEASRemittances;
    const data=targetId?api?.printableEvidence?.():api?.printableRemittances?.();
    const seen=new Set();
    const items=Array.isArray(data)?data.filter(x=>targetId?x.targetId===targetId:(!selectedSite||x.site===selectedSite)&&!!x.documentId&&!seen.has(x.documentId)&&seen.add(x.documentId)):targetId?[]:uniqueFound(card);
    if(!items.length){
      if(typeof window.showToast==="function") window.showToast("There is no remittance evidence to print.");
      return;
    }

    const printWindow=window.open("about:blank","_blank");
    if(printWindow){
      try{
        printWindow.document.title="Preparing "+(selectedSite||"all sites")+" remittance print pack";
        printWindow.document.body.innerHTML="<p style='font-family:Arial,sans-serif;padding:24px'>Preparing "+items.length+" remittance evidence item"+(items.length===1?"":"s")+"…</p>";
      }catch(_e){}
    }

    busy=true;
    const button=card.querySelector("[data-remit-print-found]");
    if(button) button.disabled=true;
    setStatus(card,"Preparing "+items.length+" remittance evidence item"+(items.length===1?"":"s")+"…");

    try{
      if(!targetId&&selectedSite){
        try{
          setStatus(card,"Preparing "+selectedSite+" print pack on server…");
          const response=await fetch(SUPABASE_URL+"/functions/v1/shiftboard-remittances",{
            method:"POST",headers:await authHeaders(),body:JSON.stringify({action:"print_found_site",site:selectedSite}),cache:"no-store",signal:AbortSignal.timeout(60000)
          });
          const result=await response.json();
          if(!response.ok||!result.url||result.added!==result.expected)throw new Error(result.error||"Server pack unavailable");
          const link=document.createElement("a");
          link.href=result.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open "+selectedSite+" print pack";
          link.className="btn-sm approve";
          setStatus(findCard()||card,"Print pack ready: "+result.added+" remittances · "+result.pages+" pages. ");
          (findCard()||card).querySelector("[data-remit-print-status]")?.appendChild(link);
          if(printWindow)printWindow.location.replace(result.url);
          return;
        }catch(err){
          setStatus(card,"Server print unavailable; trying browser print…");
        }
      }
      await loadPdfLib();
      const merged=await window.PDFLib.PDFDocument.create();
      let added=0, skipped=0; const failed=[];

      for(let i=0;i<items.length;i++){
        const item=items[i];
        setStatus(card,"Preparing print pack: "+(i+1)+" of "+items.length+" · "+item.supplier+" "+item.amount);
        try{
          const includeNote=targetId?!!(item.allocationNote||!item.documentId||item.status==="review"):/^Cross-site payment/i.test(item.allocationNote||"");
          if(includeNote) await appendNote(merged,item);
          if(item.documentId){
            const result=await getPdfUrl(item.documentId);
            const response=await fetch(result.url,{cache:"no-store"});
            if(!response.ok) throw new Error("PDF download failed");
            const bytes=await response.arrayBuffer();
            let source;try{source=await window.PDFLib.PDFDocument.load(bytes);}catch(err){if(!result.access_code)throw err;source=await protectedPdf(bytes,result.access_code);}
            const pages=await merged.copyPages(source,source.getPageIndices());
            pages.forEach(page=>merged.addPage(page));
          }
          added++;
        }catch(err){
          console.warn("Skipped remittance in print pack",item.documentId);
          skipped++; failed.push(item.supplier+" "+item.amount+" ("+(err.message||"PDF failed")+")");
        }
      }

      if(!merged.getPageCount()) throw new Error("No printable evidence could be prepared.");

      const bytes=await merged.save();
      const blob=new Blob([bytes],{type:"application/pdf"});
      const blobUrl=URL.createObjectURL(blob);
      const msg="Print pack ready: "+added+" remittance"+(added===1?"":"s")+(skipped?" · "+skipped+" skipped":"")+".";
      setStatus(findCard()||card,msg+" Use the print button in the PDF viewer."+(failed.length?" Not included: "+failed.join("; "):""));
      if(typeof window.showToast==="function") window.showToast(msg);

      if(printWindow){
        printWindow.location.replace(blobUrl);
      }else{
        const a=document.createElement("a");
        a.href=blobUrl;
        a.target="_blank";
        a.rel="noopener noreferrer";
        a.textContent="Open combined remittance print pack";
        a.className="btn-sm approve";
        a.style.display="inline-block";
        const status=card.querySelector("[data-remit-print-status]");
        status?.append(" ");
        status?.appendChild(a);
      }

      setTimeout(()=>URL.revokeObjectURL(blobUrl),10*60*1000);
    }catch(err){
      if(printWindow) try{printWindow.close();}catch(_e){}
      setStatus(card,err.message||"Could not prepare remittance evidence for printing.");
      if(typeof window.showToast==="function") window.showToast(err.message||"Could not prepare print pack.",true);
    }finally{
      busy=false;
      if(button) button.disabled=false;
    }
  }

  function install(){
    const card=findCard();
    if(!card || card.querySelector("[data-remit-print-found]")) return;
    const title=[...card.querySelectorAll("b")].find(el=>/Remittances to find/i.test(el.textContent||""));
    const header=title?.parentElement?.parentElement;
    const controls=header?.querySelector("div:last-child");
    if(!controls) return;

    const site=window.NEASRemittances?.selectedSite?.()||"";
    const items=window.NEASRemittances?.printableRemittances?.()||[];
    const found=new Set(items.filter(x=>(!site||x.site===site)&&x.documentId).map(x=>x.documentId)).size;
    if(!found) return;

    const button=document.createElement("button");
    button.type="button";
    button.className="btn-sm approve";
    button.dataset.remitPrintFound="1";
    button.textContent="Print remittances — "+(site||"all sites")+" ("+found+")";
    button.addEventListener("click",()=>printFound());
    controls.prepend(button);
  }

  document.addEventListener("click",event=>{
    const button=event.target?.closest?.("[data-remit-print-note]");
    if(button){event.preventDefault();printFound(button.dataset.remitPrintNote);}
  });
  new MutationObserver(install).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener("DOMContentLoaded",install);
  install();
})();