"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const {createSite,HOST}=require("./server.cjs");

test("Loopback server only serves the app and stays alive through the last viewer", {timeout:8000},async t=>{
  // A random test port avoids interfering with an open user session.
  const server=createSite({idleMs:350,port:17384,nba:async path=>{
    if (path==="/nba/games/401766128") throw Error("source offline");
    return path==="/nba/days/20250622" ? [{id:"401766128"}] : null;
  }});
  await new Promise((ok,fail)=>server.once("error",fail).listen(0,HOST,ok));
  t.after(()=>{ server.closeAllConnections();server.close(); });
  const port=server.address().port;
  const host="localhost:17384";
  const request=(path,headers={},method="GET")=>new Promise((resolve,reject)=>{
    const req=http.request({hostname:HOST,port,path,headers:{Host:host,...headers},method,agent:false},res=>{
      if (res.headers["content-type"]==="text/event-stream") return resolve(res);
      let value="";
      res.setEncoding("utf8");
      res.on("data",part=>value+=part);
      res.on("end",()=>resolve({code:res.statusCode,value}));
    });
    req.once("error",reject);
    req.end();
  });
  const page=await request("/");
  assert.equal(page.code,200);
  assert.match(page.value,/Twitch и VK Видео/);
  assert.equal((await request("/server.cjs")).code,404);
  assert.equal((await request("/../src/app.js")).code,404);
  assert.equal((await request("/",{Host:"other.example"})).code,403);
  assert.equal((await request("/",{},"POST")).code,405);
  const nba={"X-MultiView":"nba"};
  assert.equal((await request("/nba/days/20250622")).code,403);
  assert.equal((await request("/nba/days/20250622",{...nba,Origin:"https://other.example"})).code,403);
  assert.deepEqual(JSON.parse((await request("/nba/days/20250622",nba)).value),[{id:"401766128"}]);
  assert.equal((await request("/nba/games/401766128",nba)).code,502);
  assert.equal((await request("/nba/other",nba)).code,404);
  const headers={Accept:"text/event-stream"};
  assert.equal((await request("/session",{...headers,Origin:"https://other.example"})).code,403);
  const first=await request("/session",headers);
  const second=await request("/session",headers);
  first.destroy();
  await new Promise(ok=>setTimeout(ok,600));
  assert.equal(server.listening,true);
  const closed=new Promise(ok=>server.once("close",ok));
  second.destroy();
  await closed;
  assert.equal(server.listening,false);
});
