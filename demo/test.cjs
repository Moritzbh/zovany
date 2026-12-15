const {test}=require("node:test"),assert=require("node:assert/strict"),{example,readRows,totals}=require("./model.js");
const rows=readRows(example());
test("sample matches file",()=>assert.equal(require("fs").readFileSync(__dirname+"/example.csv","utf8").trim(),example()));
test("30 days, two ads, opposite signs",()=>{assert.equal(rows.length,60);assert.deepEqual(totals(rows).map(a=>[a.roasEcht,a.db2]),[[4,45000],[4,-15000]])});
test("duplicate rejected",()=>assert.throws(()=>readRows(example()+"\n"+example().split("\n")[1])));
test("invalid cost and date rejected",()=>{for(const t of [example().replace(",60,",",,"),example().replace("11-01","11-31")])assert.throws(()=>readRows(t))});
test("refund, tax, zero spend",()=>{const r=totals(readRows(example().split("\n")[0]+"\n2026-03-01,a,Studio,119,19,10,40,5,1,0,1"))[0];assert.equal(r.db2,4400);assert.equal(r.roasEcht,null)});
