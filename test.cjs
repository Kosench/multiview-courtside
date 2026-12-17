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
  for (const mode of ["grid","free","focus"]) for (const [w,h] of [[320,460],[640,340],[700,600],[832,700],[975,750],[1100,690],[1366,768],[1600,900],[1920,1080]]) {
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
