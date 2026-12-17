"use strict";
// Produce one portable HTML page with the same iframe allowlist as the source.
const fs = require("node:fs");
const {createHash} = require("node:crypto");
const read = file => fs.readFileSync(__dirname + "/src/" + file,"utf8").replace(/\r\n/g,"\n");
const script = ["streams.js","twitch.js","app.js"].map(read).join("\n");
const hash = createHash("sha256").update(script,"utf8").digest("base64");
let html = read("index.html")
  .replace("script-src 'self'", "script-src 'sha256-" + hash + "'")
  .replace('<link rel="stylesheet" href="style.css">',()=>"<style>"+read("style.css")+"</style>")
  .replace(/<script defer src="(?:streams|twitch|app)\.js"><\/script>/g,"")
  .replace("</body>",()=>"<script>"+script+"</script>\n</body>");
for (const filename of ["logo.svg","screens.svg"]) {
  const uri = "data:image/svg+xml;base64,"+Buffer.from(read(filename)).toString("base64");
  html=html.replaceAll('"'+filename+'"','"'+uri+'"');
}
if (/<(?:link|img|script)\s[^>]*(?:src|href)="(?!data:)/i.test(html)) throw Error("Unbundled file");
fs.mkdirSync(__dirname+"/dist",{recursive:true});
fs.writeFileSync(__dirname+"/dist/index.html",html,"utf8");
