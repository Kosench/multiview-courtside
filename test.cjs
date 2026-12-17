"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("./src/streams.js");

test("Twitch aliases normalize to one channel and never accept a parent supplied by the user",()=>{
  const c=s.parse("https://www.twitch.tv/Some_Streamer");
  assert.equal(c.platform,"Twitch");
  assert.equal(c.page,"https://www.twitch.tv/some_streamer");
  for (const raw of ["twitch.tv/some_streamer/","m.twitch.tv/SOME_STREAMER?tt_content=test",
    "https://player.twitch.tv/?channel=some_streamer&parent=other.example&muted=false",c.url]) {
    assert.deepEqual(s.parse(raw),c);
  }
  assert.notEqual(c.id,s.parse("live.vkvideo.ru/some_streamer").id);
  for (const raw of ["https://twitch.tv/","twitch.tv/directory","twitch.tv/videos/12","twitch.tv/abc/clip/foo",
    "not-twitch.tv/a","twitch.tv/abc.def","twitch.tv/a%20b","https://twitch.tv@other.example/streamer",
    "https://player.twitch.tv/?channel=a%26b","https://twitch.tv.invalid/user"]) assert.equal(s.parse(raw),null);
});
test("Mixed layouts reserve Twitch video dimensions and avoid obscuring it",()=>{
  const tk=s.parse("twitch.tv/example"),vk=s.parse("live.vkvideo.ru/example");
  const saved=new Map([[tk.id,{x:.1,y:.3,w:.18,h:.1}],[vk.id,{x:.12,y:.32,w:.54,h:.5}]]);
  for (const mode of ["grid","free","focus","pair","zoom"]) for (const [w,h] of [[320,460],[640,340],[700,600],[832,700],[975,750],[1100,690],[1366,768],[1600,900],[1920,1080]]) {
    for (const list of [[tk],[tk,vk],[vk,tk],[tk,tk],[tk,vk,vk],[vk,tk,tk],[tk,vk,tk,tk],[vk,tk,tk,vk,tk,tk]]) {
      const {rects,width,height}=s.arrange(list,mode,w,h,saved);
      rects.forEach((r,i)=>{
        assert.ok(r.x>=0 && r.y>=0 && r.x+r.w<=width+.01 && r.y+r.h<=height+.01);
        assert.ok(!s.conflicts(list,rects,i,r));
        if (s.isTwitch(list[i])) {
          assert.ok(Math.round(r.w)-2>=400);
          assert.ok(Math.round(r.h)-38-(mode==="free"?16:0)>=300);
        }
      });
    }
  }
  const hit={x:300,y:0,w:400,h:300};
  assert.equal(s.conflicts([tk,vk],[hit,hit],1,hit),true);
  assert.equal(s.conflicts([vk,vk],[hit,hit],1,hit),false);
});

test("VK Live channel, embed, URL without a scheme and tracking parameters",()=>{
  const base = s.parse("https://live.vkvideo.ru/er404");
  assert.equal(base.src, "https://live.vkvideo.ru/app/embed/er404?autoplay=true&muted=true");
  for (const raw of ["live.vkvideo.ru/ER404/?utm_source=test",base.src,"https://live.vkplay.ru/er404"]) {
    assert.deepEqual(s.parse(raw),base);
  }
  assert.equal(s.parse("https://live.vkvideo.ru/name-1_2").name,"name-1_2");
});
test("Different stream slots of one channel can be played together",()=>{
  const first = s.parse("https://live.vkvideo.ru/channel/stream/sl_123");
  const second = s.parse("https://live.vkvideo.ru/channel/stream/sl_124");
  assert.notEqual(first.id,second.id);
  assert.equal(first.src,"https://live.vkvideo.ru/app/embed/channel/stream/sl_123?autoplay=true&muted=true");
  assert.deepEqual(s.parse(first.src),first);
});
test("Pasted links and iframe code with hash",()=>{
  const parts=s.split('live.vkvideo.ru/name1\nlive.vkvideo.ru/name2, https://vkvideo.ru/video-444_111\n<iframe src="https://vk.com/video_ext.php?oid=-444&amp;id=111&amp;hash=abc" width="800"></iframe>');
  assert.equal(parts.length,4);
  const links=parts.map(s.parse);
  assert.ok(links.every(Boolean));
  assert.equal(links[2].id,links[3].id);
  assert.equal(links[3].id,s.parse("https://vk.com/wall?z=video-444_111%2Fother").id);
  assert.equal(new URL(links[3].src).searchParams.get("hash"),"abc");
  assert.deepEqual(s.parse(links[3].url),links[3]);
});
test("Untrusted hosts, non-channel links and arbitrary HTML do not become frames",()=>{
  for (const raw of ["","ftp://live.vkvideo.ru/er404","javascript:alert(1)","https://live.vkvideo.ru.evil.com/name",
    "https://live.vkvideo.ru@evil.com/name","https://evil.com@live.vkvideo.ru/name","https://live.vkvideo.ru",
    "https://live.vkvideo.ru/search","vkvideo.ru/video_ext.php?id=x&oid=123","live.vkvideo.ru/x/record/123",
    "<img src=x onerror=alert()>",null]) assert.equal(s.parse(raw),null);
});
for (const fn of ["grid","focus"]) test(fn+" — sizes, bounds and overlap",()=>{
  for (const [w,h] of [[320,490],[390,780],[520,400],[650,300],[800,600],[1150,600],[1690,910],[2560,1440]]) {
    for(let n=0;n<=20;n++) {
      const {rects,height} = s[fn](n,w,h);
      assert.equal(rects.length,n);
      assert.ok(height>=h);
      rects.forEach((r,i)=>{
        assert.ok(r.x>=0 && r.y>=0 && r.x+r.w<=w+.01 && r.y+r.h<=height+.01);
        assert.ok(r.w>=200 && r.h>=150);
        for (const prev of rects.slice(0,i)) {
          assert.ok(prev.x+prev.w<=r.x || r.x+r.w<=prev.x || prev.y+prev.h<=r.y || r.y+r.h<=prev.y);
        }
      });
    }
  }
});
test("Free windows stay visible after viewport changes",()=>{
  const before = {x:170,y:210,w:850,h:530};
  const rel=s.relative(before,1440,900);
  assert.deepEqual(s.absolute(rel,1440,900),before);
  const moved=s.absolute(rel,360,600);
  assert.ok(moved.x+moved.w<=360 && moved.y+moved.h<=600);
  assert.deepEqual(s.constrain({x:-2,y:700,w:70,h:10},600,400),{x:0,y:242,w:220,h:158});
});

test("Two featured games share the top row, with three smaller games below",()=>{
  const games=Array.from({length:5},(_,i)=>s.parse("live.vkvideo.ru/game"+i));
  for(const twitch of [false,true]) {
    if(twitch) games[3]=s.parse("twitch.tv/game3");
    const {rects:[a,b,c,d,e],height}=s.arrange(games,"pair",1600,900,new Map());
    assert.equal(height,900);
    assert.equal(a.y,b.y);
    assert.equal(a.w,b.w);
    assert.ok(a.w>c.w && a.h>c.h && c.y>a.y+a.h);
    assert.equal(c.y,d.y);
    assert.equal(d.y,e.y);
  }
});

test("Zoom reserves the viewport for one game and keeps the remaining windows below",()=>{
  const games=["live.vkvideo.ru/one","twitch.tv/two","live.vkvideo.ru/three"].map(s.parse);
  const {rects,height}=s.arrange(games,"zoom",1366,768,new Map());
  assert.ok(rects[0].w>=1346 && rects[0].h>=748);
  assert.ok(height>768 && rects.slice(1).every(r=>r.y>=768));
});

test("Saved layouts can map slots to other channels but reject invalid imported positions",()=>{
  const view=require("./src/view.js");
  const preset={name:"Два окна",mode:"free",order:[1,0],rects:[
    {x:0,y:0,w:.5,h:1,z:1},{x:.5,y:0,w:.5,h:1,z:2}
  ]};
  assert.deepEqual(view.preset(preset),preset);
  for(const invalid of [{mode:"zoom"},{order:[1,1]},{order:[0,-1]},{order:[0,2]},
      {rects:[]},{rects:[{},{}]},{name:"  "},{order:["0",1]}]) {
    assert.equal(view.preset({...preset,...invalid}),null);
  }
  assert.equal(view.preset(null),null);
});

test("Timeout uses wall clock time and never shows a negative countdown",()=>{
  const view=require("./src/view.js");
  assert.equal(view.remaining(91000,1000),"1:30");
  assert.equal(view.remaining(91000,90999),"0:01");
  assert.equal(view.remaining(91000,91000),"0:00");
  assert.equal(view.remaining(91000,184000),"0:00");
});

test("Focus, labels and templates follow stable slots across swaps and reloads",()=>{
  const {workspace}=require("./src/view.js");
  const a={id:"a",name:"alpha"}, b={id:"b",name:"beta"}, c={id:"c",name:"gamma"};
  const view=workspace();
  view.sync([a,b,c],[]);
  view.rename(b,"  DEN — LAL  ","#66b3ff");
  assert.equal(view.name(b),"DEN — LAL");
  assert.equal(view.name(a),"alpha");
  const order=[a,b,c];
  view.promote(order,b);
  assert.deepEqual(order,[b,a,c]);
  assert.equal(view.previous(order),a);
  assert.equal(view.number(b),2);
  assert.equal(view.capture("Матчи","pair",order),true);
  assert.equal(view.capture("Матчи","grid",order),false);
  const other=workspace();
  other.restore(JSON.parse(JSON.stringify(view.settings())),order,[]);
  assert.equal(other.number(b),2);
  assert.equal(other.name(b),"DEN — LAL");
  const fresh=[{id:"x"},{id:"y"},{id:"z"}];
  other.sync(fresh,[]);
  const layout=other.resolve("Матчи",fresh);
  assert.deepEqual(layout.channels.map(c=>c.id),["y","x","z"]);
  assert.equal(other.resolve("Матчи",fresh.slice(1)),null);
  assert.equal(other.name(b),"beta");
});

test("Profile import filters invalid data and manual layouts scale safely",()=>{
  const {workspace}=require("./src/view.js");
  const a={id:"a",name:"alpha"}, b={id:"b",name:"beta"};
  const view=workspace();
  view.restore({labels:[null,["a",{name:4,color:"invalid"}]],slots:["a","a","c"],presets:[{}]},[a,b],[]);
  assert.equal(view.name(a),"alpha");
  assert.equal(view.number(b),2);
  assert.equal(view.settings().presets.length,0);
  const boxes=[{x:0,y:0,w:.5,h:1,z:2},{x:.5,y:0,w:.5,h:1,z:1}];
  view.capture("Свободно","free",[b,a],boxes);
  const result=view.resolve("Свободно",[a,b]);
  assert.equal(result.manual.get("b").z,2);
  result.manual.get("b").z++;
  assert.equal(view.resolve("Свободно",[a,b]).manual.get("b").z,2);
});

test("Portable HTML initializes the theme before CSS and verifies both script hashes",()=>{
  const {readFileSync}=require("node:fs");
  const {createHash}=require("node:crypto");
  const read=file=>readFileSync(__dirname+"/"+file,"utf8").replace(/\r\n/g,"\n");
  const scripts=[...read("src/index.html").matchAll(/<script defer src="([^"]+)"><\/script>/g)];
  const expected=scripts.map(([,src])=>read("src/"+src)).join("\n");
  const page=read("dist/index.html");
  const embedded=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match=>match[1]);
  assert.equal(embedded.length,2);
  assert.ok(page.indexOf("<script>")<page.indexOf("<style>"));
  assert.ok(embedded[0]===read("src/theme.js") && embedded[1]===expected,"Run node build.cjs to refresh dist/index.html");
  for (const script of embedded) {
    const hash=createHash("sha256").update(script).digest("base64");
    assert.ok(page.includes("'sha256-"+hash+"'"));
  }
  assert.doesNotMatch(page,/<script[^>]+src=/);
});
