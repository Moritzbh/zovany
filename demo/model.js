"use strict";
const aggregate = typeof require==="function" ? require("./core.js").baumAusReports : baumAusReports;
const header="date,ad_id,ad_name,sales,refunds,tax,product_cost,fulfilment,fees,spend,orders";
function example(){
 const rows=[header];
 for(let i=1;i<=30;i++){
  const day="2026-11-"+String(i).padStart(2,"0"), factor=[1,1.2,0.8,1.1,0.9][i%5];
  for(const [id,name,cost] of [["a","Studio",50],["b","Trail",70]]){
   const refund=i===6?10:0;
   rows.push([day,id,name,Math.round(100*factor)+refund,refund,0,Math.round(cost*factor),+(7*factor).toFixed(2),+(3*factor).toFixed(2),+(25*factor).toFixed(2),1].join(","));
  }
 }
 return rows.join("\n");
}
function readRows(text){
 const lines=text.trim().split(/\r?\n/);
 if(lines.shift()!==header||!lines.length||lines.length>10000)throw Error("Use the sample header and 1 to 10,000 rows.");
 const seen=new Set(),names=new Map();
 return lines.map((row,i)=>{
  const [tag,adId,anzeige,...values]=row.split(",");
  const fail=msg=>{throw Error("Row "+(i+2)+" · "+msg)};
  if(!/^\d{4}-\d\d-\d\d$/.test(tag)||!Number.isFinite(Date.parse(tag))||new Date(tag).toISOString().slice(0,10)!==tag)fail("Check the date.");
  if(!/^[a-z0-9_-]{1,60}$/i.test(adId||"")||!anzeige?.trim()||anzeige.length>80||anzeige.includes('"'))fail("Check ID and name.");
  if(seen.has(tag+"|"+adId))fail("Duplicate ad and day.");
  if(names.has(adId)&&names.get(adId)!==anzeige)fail("Use one name per ID.");
  seen.add(tag+"|"+adId);names.set(adId,anzeige);
  if(values.length!==8||values.some(v=>!/^\d{1,9}(\.\d{1,2})?$/.test(v))||!/^\d+$/.test(values[7]))fail("Check costs and orders. No blank cells.");
  const [bestellwert,erstattetBetrag,tax,cost,shipping,fees,spend,orders]=values.map(v=>Math.round(Number(v)*100));
  const netto=bestellwert-erstattetBetrag-tax;
  if(netto<0)fail("Refunds and tax exceed sales.");
  return {tag,ads:[{kampagne:"Shop",adset:"All",adId,anzeige,bestellwert,erstattetBetrag,netto,db1:netto-cost-shipping-fees,spend,conversions:orders/100}]};
 });
}
function totals(rows){return aggregate(rows,null)[0].kinder[0].kinder}
if(typeof module!=="undefined")module.exports={example,readRows,totals};
