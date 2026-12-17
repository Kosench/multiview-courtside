"use strict";
// Produce one portable HTML page with the same iframe allowlist as the source.
const fs = require("node:fs");
const {createHash} = require("node:crypto");
const read = file => fs.readFileSync(__dirname + "/src/" + file,"utf8").replace(/\r\n/g,"\n");
const source=read("index.html");
const tag=/^ *<script defer src="([\w-]+\.js)"><\/script>\n/gm;
const script=[...source.matchAll(tag)].map(([,file])=>read(file)).join("\n");
if (!script) throw Error("No local scripts found");
const theme=read("theme.js");
const hash=code=>"'sha256-"+createHash("sha256").update(code,"utf8").digest("base64")+"'";
let html = source.replace(tag,"")
  .replace("script-src 'self'", "script-src "+hash(theme)+" "+hash(script))
  .replace('<script src="theme.js"></script>',()=>"<script>"+theme+"</script>")
  .replace('<link rel="stylesheet" href="style.css">',()=>"<style>"+read("style.css")+"</style>")
  .replace("</body>",()=>"<script>"+script+"</script>\n</body>");
for (const filename of ["logo.svg","screens.svg"]) {
  const uri = "data:image/svg+xml;base64,"+Buffer.from(read(filename)).toString("base64");
  html=html.replaceAll('"'+filename+'"','"'+uri+'"');
}
if (/<(?:link|img|script)\s[^>]*(?:src|href)="(?!data:)/i.test(html)) throw Error("Unbundled file");
fs.mkdirSync(__dirname+"/dist",{recursive:true});
fs.writeFileSync(__dirname+"/dist/index.html",html,"utf8");
