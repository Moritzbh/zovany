"use strict";
const byId=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("en-IE",{style:"currency",currency:"EUR",minimumFractionDigits:n%100?2:0}).format(n/100);
const ratio=(s,c)=>c?(s/c).toFixed(2)+"×":"—";
const signed=n=>(n>0?"+":"")+money(n);
let data=readRows(example()),pending=null,sample=true;
function render(){
 const end=data.reduce((max,r)=>r.tag>max?r.tag:max,"");
 const days=Number(byId("period").value);
 const rows=data.filter(r=>!days||Date.parse(end)-Date.parse(r.tag)<days*86400000);
 const list=totals(rows),max=list.reduce((v,r)=>Math.max(v,Math.abs(r.db2)),1);
 byId("scope").textContent=(sample?"Nordhain · Sample data":"Your CSV")+" · "+rows.reduce((min,r)=>r.tag<min?r.tag:min,end)+" to "+end;
 const wrap=byId("rows");wrap.replaceChildren();
 let sales=0,spend=0,total=0;
 for(const ad of list){
  const box=document.createElement("article");
  box.innerHTML='<div class="row"><strong></strong><span></span><span></span><span></span><span class="result"></span></div><div class="chart"><span><em></em></span></div><details><summary>See calculation</summary><p></p><label class="note">Next test<input maxlength="250" placeholder="Write a test idea"></label><small aria-live="polite"></small></details>';
  const fields=box.querySelector(".row").children;
  [ad.name,money(ad.umsatz),money(ad.spend),ratio(ad.umsatz,ad.spend),signed(ad.db2)].forEach((value,i)=>fields[i].textContent=value);
  fields[4].classList.add(ad.db2<0?"bad":"good");
  const bar=box.querySelector("em");bar.style.width=Math.abs(ad.db2)*100/max+"%";if(ad.db2<0)bar.className="bad";
  box.querySelector("p").textContent=ad.adId+" · "+ad.conversions+" orders · "+money(ad.umsatz)+" sales after refunds − "+money(ad.umsatz-ad.netto)+" tax − "+money(ad.netto-ad.db1)+" variable costs − "+money(ad.spend)+" ad spend = "+signed(ad.db2);
  const note=box.querySelector("input"),msg=box.querySelector("small");
  const key="zovany:sample:"+ad.adId;
  if(sample){
   try{note.value=localStorage.getItem(key)||""}catch{msg.textContent="Storage unavailable"}
   note.oninput=()=>{try{localStorage.setItem(key,note.value);msg.textContent="Saved in this browser"}catch{msg.textContent="Storage unavailable"}};
  }else note.parentElement.hidden=true;
  wrap.append(box);sales+=ad.umsatz;spend+=ad.spend;total+=ad.db2;
 }
 byId("sales").textContent=money(sales);byId("spend").textContent=money(spend);
 byId("roas").textContent=ratio(sales,spend);byId("total").textContent=signed(total);
 byId("total").className="result "+(total<0?"bad":"good");
}
function cancel(){pending=null;byId("preview").hidden=true;byId("status").textContent=""}
function change(isSample){
 data=isSample?readRows(example()):pending;sample=isSample;cancel();
 byId("title").innerHTML=sample?"Same ROAS.<br><i>Which ad made money?</i>":"Your ads.<br><i>After costs.</i>";
 byId("intro").textContent=sample?"Both ads returned €4 in sales per euro spent. Follow the orders through to product costs, fulfilment and fees.":"Your file is open in this tab. Reload to clear it.";
 byId("period").value="0";render();
}
byId("file").onchange=async e=>{
 const file=e.target.files[0];if(!file)return;e.target.value="";cancel();
 try{
  if(file.size>2e6)throw Error("Choose a CSV under 2 MB.");
  pending=readRows(await file.text());
  const ads=totals(pending);
  byId("preview").querySelector("span").textContent=pending.length+" rows · "+ads.length+" ads · "+money(ads.reduce((s,a)=>s+a.spend,0))+" spend. Replace this view?";
  byId("preview").hidden=false;
 }catch(error){byId("status").textContent=error.message}
};
byId("period").onchange=render;byId("cancel").onclick=cancel;
byId("accept").onclick=()=>{if(pending)change(false)};
byId("reset").onclick=()=>change(true);
render();
