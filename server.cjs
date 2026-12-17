"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const {execFile} = require("node:child_process");
const {createNBA} = require("./nba.cjs");

const HOST="127.0.0.1", PORT=17384, ORIGIN="http://localhost:"+PORT;
const signature="MultiView.local.v2";
const page=path.join(__dirname,"dist","index.html");

// No file paths, application settings, or system commands come from requests.
function createSite({port=PORT,idleMs=90000,nba=createNBA()}={}) {
  const hosts=new Set(["localhost:"+port,HOST+":"+port]);
  const viewers=new Set();
  let idle;
  function scheduleStop() {
    clearTimeout(idle);
    if (!viewers.size && idleMs>0) idle=setTimeout(()=>server.close(),idleMs);
  }
  const server=http.createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    const send=(code,message,type="text/plain")=>{
      res.writeHead(code,{"Content-Type":type+"; charset=utf-8"});
      res.end(message);
    };
    if (!hosts.has(req.headers.host)) return send(403,"Forbidden");
    if (req.method!=="GET" && req.method!=="HEAD") return send(405,"Method not allowed");
    if (req.url==="/health") return send(200,signature);
    if (req.url==="/favicon.ico") return send(204,"");
    if (req.url.startsWith("/nba/")) {
      if (req.method!=="GET" || req.headers["x-multiview"]!=="nba" ||
          (req.headers.origin && req.headers.origin!=="http://"+req.headers.host)) return send(403,"Forbidden");
      scheduleStop();
      nba(req.url).then(data=>{
        if (!data) return send(404,"Not found");
        send(200,JSON.stringify(data),"application/json");
      }).catch(()=>send(502,"Statistics unavailable"));
      return;
    }
    if (req.url==="/session" && req.method==="GET" && req.headers.accept==="text/event-stream") {
      if (req.headers.origin && req.headers.origin!=="http://"+req.headers.host) return send(403,"Forbidden");
      clearTimeout(idle);
      viewers.add(res);
      res.writeHead(200,{"Content-Type":"text/event-stream","Cache-Control":"no-store"});
      res.write(": connected\n\n");
      const ping=setInterval(()=>res.write(": active\n\n"),20000);
      res.once("close",()=>{
        clearInterval(ping);
        viewers.delete(res);
        scheduleStop();
      });
      return;
    }
    if (req.url!=="/" && req.url!=="/index.html") return send(404,"Not found");
    scheduleStop();
    fs.readFile(page,(error,html)=>error ? send(500,"MultiView: dist/index.html missing") : send(200,html,"text/html"));
  });
  server.once("listening",scheduleStop);
  server.once("close",()=>clearTimeout(idle));
  return server;
}

// Repeated launches reuse only this app's listener, never an unknown service.
function alreadyRunning() {
  return new Promise(resolve=>{
    const req=http.get({hostname:HOST,port:PORT,path:"/health",timeout:2500},res=>{
      let value="";
      res.setEncoding("utf8");
      res.on("data",chunk=>{
        value+=chunk;
        if (value.length>signature.length) {resolve(false);res.destroy();}
      });
      res.on("end",()=>resolve(res.statusCode===200 && value===signature));
      res.on("error",()=>resolve(false));
    });
    req.on("timeout",()=>req.destroy());
    req.on("error",()=>resolve(false));
  });
}
function windowsAction(success) {
  const ps=path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
  const script=success
    ? "Start-Process '"+ORIGIN+"/'"
    : "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('MultiView: localhost:17384 is unavailable.','MultiView')";
  execFile(ps,["-NoProfile","-NonInteractive","-Command",script],{windowsHide:true},err=>{
    if (err) console.error(err.message);
  });
}
if (require.main===module) {
  const open=process.argv.includes("--open");
  const server=createSite();
  function ready() {
    console.log(ORIGIN+"/");
    if (open) windowsAction(true);
  }
  server.once("error",async error=>{
    if (error.code==="EADDRINUSE" && await alreadyRunning()) return ready();
    console.error(error.message);
    if (open) windowsAction(false);
    process.exitCode=1;
  });
  server.listen(PORT,HOST,ready);
}
module.exports={createSite,alreadyRunning,PORT,HOST};
