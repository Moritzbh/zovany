import { prisma } from "../src/lib/prisma";
import { zaehleTag, type ZaehlEingabe } from "../src/services/tagesreport-zaehlung";
import { DEFAULT_SETTINGS } from "../src/services/tagesreport-settings";
import { saveTagesreport, gesternBerlin, heuteBerlin } from "../src/services/tagesreport-service";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { readFileSync,writeFileSync,existsSync } from "node:fs";

async function seed(){
 const url = new URL(process.env.DATABASE_URL!);
 if(process.env.ZOVANY_LOCAL_DB!=="1" || !["db","127.0.0.1","localhost"].includes(url.hostname) || !["/zovanyfresh","/zovany_demo"].includes(url.pathname)) throw Error("Use a separate local Zovany demo database.");
 const id="local-example", email="demo@example.test";
 if(await prisma.agency.count({where:{id:{not:id}}})) throw Error("This database is in use.");
 const path=process.env.DEMO_FILE||".demo-login";
 if(!existsSync(path))writeFileSync(path,randomBytes(18).toString("hex"),{mode:0o600,flag:"wx"});
 const hashedPassword=await bcrypt.hash(readFileSync(path,"utf8").trim(),12);
 await prisma.agency.upsert({where:{id},update:{},create:{id,name:"Zovany Demo",subscriptionPlan:"DEMO",onboardingCompleted:true,pendingActivation:false}});
 await prisma.user.upsert({where:{id},update:{hashedPassword},create:{id,agencyId:id,hashedPassword,email,name:"Demo",role:"ADMIN",emailVerified:true}});
 await prisma.client.upsert({where:{id},update:{},create:{id,agencyId:id,name:"Nordhain Demo"}});
 for(let i=0;i<30;i++){
 const day=new Date(Date.parse(gesternBerlin())-86400000*i).toISOString().slice(0,10);
 const ads=["Studio","Trail"].map((ad_name,k)=>({ad_name,ad_id:String(k+1),campaign_name:"Nordhain",adset_name:"Launch",spend:"25",impressions:"2500",inline_link_clicks:"50",actions:[{action_type:"purchase","7d_click":"1",value:"1"}],action_values:[{action_type:"purchase","7d_click":"100",value:"100"}]}));
 const orders=ads.map(({ad_id},k)=>({id:ad_id,order_number:"#"+(1000+i*2+k),order_timestamp:day+" 12:00:00",total_price:100,total_tax:0,total_refund_amount:0,refund_status:"none",net_revenue:100,cm1:k?20:40,cm2:k?-5:15,is_first_customer_order:true}));
 const attributed=orders.map(o=>({...o,order_id:o.id,revenue:100}));
 const input={day,heute:heuteBerlin(),gezogen:new Date().toISOString(),kontext:{settings:{...DEFAULT_SETTINGS,mwst:0},zeitzone:"Europe/Berlin",waehrungShop:"EUR",waehrungKonto:"EUR"},quelle:"venon",metaRows:ads,summary:{ad_spend:50,cm1:60,cm2:10},channels:{channels:[]},orders,vorlaeufigNrs:[],testbestellungen:[],metaOrdersRoh:attributed,metaOrdersLifetimeAlle:attributed,metaOrdersErstkontakt:attributed,metaProducts:[],venonAds:[],kanalOrders:new Map(),details:new Map(orders.map(o=>[o.id,{
 order:{id:o.id,name:o.order_number},has_cost_data:true,
 line_items:[{id:o.id,product_id:o.id,variant_id:o.id,title:"Demo "+o.id,quantity:1,sale_price:100,product_cost:100-o.cm1,product_profit:o.cm1}],
 summary:{gross_revenue:100,effective_tax:0,net_revenue:100,total_cogs:100-o.cm1,payment_fees:0,shipping_fees:0,total_refund_amount:0,cm1:o.cm1,cm2:o.cm2}
 }])),orderToAd:new Map(ads.map(a=>[a.ad_id,a.ad_name])),orderToAdId:new Map(ads.map(a=>[a.ad_id,a.ad_id])),shopifyOrders:null,shopDomain:"",shopifySessions:{data:null,error:null},bestellUtm:new Map(),bestellUtmQuelle:null,utmFehler:null} as unknown as ZaehlEingabe;
 const {report}=zaehleTag(input);
 if(report.unvollstaendig||report.db2Meta!==10)throw Error("Demo report mismatch");
 if(!i)console.log(report.ads.map(a=>[a.anzeige,a.spend,a.db1]),report.db2Meta);
 await saveTagesreport(id,report);
 }
 console.log("30 days ready. Login",email,"Password file",path);
}
seed().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
