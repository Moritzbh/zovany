const fs=require("node:fs"),crypto=require("node:crypto");
const read=name=>fs.readFileSync("demo/"+name,"utf8");
let content=read("index.html");
const hashes=[];
for(const name of ["core.js","model.js","app.js"]){
 const code=read(name);
 hashes.push("'sha256-"+crypto.createHash("sha256").update(code).digest("base64")+"'");
 content=content.replace('<script src="'+name+'"></script>',()=>'<script>'+code+'</script>');
}
const csv=Buffer.from(read("example.csv")).toString("base64");
fs.writeFileSync("docs/index.html",content.replace("script-src 'self'","script-src "+hashes.join(" ")).replaceAll('href="example.csv" download','href="data:text/csv;base64,'+csv+'" download="example.csv"').replace('href="../LICENSE"','href="https://choosealicense.com/licenses/agpl-3.0/"'));

fs.copyFileSync("docs/index.html","public/Zovany.html");
