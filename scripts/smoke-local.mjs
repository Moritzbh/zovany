import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const base="http://127.0.0.1:3194";
const cookies=new Map();
async function request(path,params={}){
 const res=await fetch(base+path,{...params,redirect:"manual",headers:{cookie:[...cookies].map(x=>x.join("=")).join("; "),...params.headers}});
 for(const item of res.headers.getSetCookie()){const [k,v]=item.split(";")[0].split("=");cookies.set(k,v)}
 return res;
}
const path="/api/clients/local-example/";
for(const route of ["/api/ai/creatives/single","/api/settings/api-keys","/api/settings/api-keys/GEMINI_API/test","/api/settings/api-keys/VERTEX_AI/test"]){
  assert.equal((await request(route,{method:"POST"})).status,403);
}
assert.equal((await request("/Zovany.html")).status,200);
assert.equal((await request("/api/cron/meta-sync")).status,403);
assert.equal((await request(path+"tagesreport")).status,401);
const {csrfToken}=await (await request("/api/auth/csrf")).json();
await request("/api/auth/callback/credentials",{method:"POST",body:new URLSearchParams({email:"demo@example.test",password:readFileSync(process.env.DEMO_FILE||".demo-login","utf8").trim(),csrfToken,callbackUrl:base+"/tagesreport"})});
assert.equal((await (await request("/api/auth/session")).json()).user?.email,"demo@example.test");
const r=await (await request(path+"tagesreport?verlauf=30")).json();
assert.equal(r.report?.db2Meta,10);
const end=r.report.tag,start=new Date(Date.parse(end)-29*86400000).toISOString().slice(0,10);
const p=await (await request(path+"profitabilitaet?von="+start+"&bis="+end)).json();
assert.equal(p.summe?.db2Meta,300);
assert.equal((await request("/api/clients/nonexistent/tagesreport")).status,404);
console.log("Login, unauthorized, unknown brand, daily and monthly contribution OK",start,end,p.summe.db2Meta);
