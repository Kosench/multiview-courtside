"use strict";

// Only construct player URLs from supported hosts and identifiers.
// Pasted embed markup is never inserted into the page.
const Streams = (() => {
  function split(raw) {
    return raw.replace(/<iframe\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*(?:<\/iframe>)?/gi, " $2 ")
      .replace(/&amp;/gi, "&").trim().split(/[\s,;]+/).filter(Boolean);
  }

  function parse(raw) {
    if (typeof raw !== "string" || !raw.trim()) return null;
    let input = raw.trim().replace(/&amp;/gi, "&").replace(/^\/\//, "https://");
    if (!/^https?:\/\//i.test(input)) input = "https://" + input;
    let url;
    try { url = new URL(input); } catch { return null; }
    if (url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname;
    const query = url.searchParams;
    if (["twitch.tv","m.twitch.tv","player.twitch.tv"].includes(host)) {
      const match = path.match(/^\/([a-z0-9_]{1,25})\/?$/i);
      const value = host === "player.twitch.tv" && path === "/" ? query.get("channel") : match?.[1];
      if (!value || !/^[a-z0-9_]{1,25}$/i.test(value)) return null;
      const name = value.toLowerCase();
      if (/^(directory|downloads|videos|search|subscriptions|settings|login|signup|jobs|store|friends|wallet|turbo|drops|inventory|moderator|payments|team|about|prime|clip|clips|embed|popout|collections|following|browse|p|u|creatorcamp|bits|products|dashboard|activate|teams|home)$/.test(name)) return null;
      const page = "https://www.twitch.tv/" + name;
      return {id:page, url:page, page, name, platform:"Twitch"};
    }
    if (host === "live.vkvideo.ru" || host === "live.vkplay.ru") {
      const match = path.match(/^\/(?:app\/embed\/)?([a-z0-9_-]{1,100})(?:\/stream\/([a-z0-9_-]{1,100}))?\/?$/i);
      if (!match || /^(app|category|categories|catalog|directory|search|settings|studio|following|feed)$/i.test(match[1])) return null;
      const channel = match[1].toLowerCase(), slot = match[2];
      const name = slot ? channel + " · " + slot : channel;
      const route = slot ? channel + "/stream/" + slot : channel;
      const page = new URL("https://live.vkvideo.ru/" + route);
      const frame = new URL("https://live.vkvideo.ru/app/embed/" + route);
      frame.searchParams.set("autoplay", "true");
      frame.searchParams.set("muted", "true");
      return {id:page.href, name, url:page.href, page:page.href, src:frame.href, platform:"VK"};
    }

    if (!["vkvideo.ru","vk.com","m.vk.com","m.vkvideo.ru"].includes(host)) return null;
    const embed = path === "/video_ext.php";
    const video = embed ? "video" + query.get("oid") + "_" + query.get("id")
      : query.get("z") || path.slice(1);
    const match = video.match(/^video(-?\d{1,20})_(\d{1,20})(?:[/?].*)?$/);
    if (!match) return null;
    const [,owner,number] = match;
    const page = "https://vkvideo.ru/video" + owner + "_" + number;
    const frame = new URL("https://vkvideo.ru/video_ext.php");
    frame.searchParams.set("oid", owner);
    frame.searchParams.set("id", number);
    const hash = query.get("hash");
    if (hash && /^[a-z0-9_-]{1,128}$/i.test(hash)) frame.searchParams.set("hash",hash);
    const urlToSave = frame.href;
    frame.searchParams.set("autoplay","1");
    frame.searchParams.set("muted","1");
    return {id:page, name:"Видео " + number, url:urlToSave, page, src:frame.href, platform:"VK"};
  }

  const gap = 10, bar = 38;
  const clamp = (x,lo,hi) => Math.min(hi,Math.max(x,lo));
  const box = (x,y,w,h) => ({x,y,w,h});

  // Select the arrangement that gives each 16:9 picture the largest area.
  // Never shrink below a usable player size just to fit another row.
  // Twitch requires at least 400 x 300 for the iframe itself. The tile also
  // includes a 1px border, a 36px toolbar and, in free mode, a resize strip.
  const twitchWidth=402, twitchHeight=338, grip=16;
  const isTwitch = c=>c.platform==="Twitch";
  function grid(n,W,H,twitch=false,free=false) {
    if (!n) return {rects:[], height:H};
    const minH=twitch ? twitchHeight+(free ? grip : 0) : 175;
    const pitch=twitch ? twitchWidth+gap : 260;
    let best;
    const maxCols = clamp(Math.floor((W-gap)/pitch),1,n);
    for (let cols=1; cols<=maxCols; cols++) {
      const rows = Math.ceil(n/cols);
      const w = (W-gap)/cols-gap;
      const h = Math.max(minH,(H-gap)/rows-gap);
      const size = Math.min(w,(h-bar)*16/9);
      const score = size * Math.min(1,H/(rows*(h+gap)+gap));
      if (!best || score > best.score) best = {rows,cols,w,h,score};
    }
    const {rows,cols,w,h} = best;
    const ph = Math.max(twitch ? minH : 0,Math.min(h,Math.round(w*9/16)+bar+(twitch && free ? grip : 0)));
    const pw = Math.min(w,Math.round((ph-bar)*16/9));
    const height = Math.max(H,rows*(ph+gap)+gap);
    const rects = Array.from({length:n}, (_,i) => {
      const r = Math.floor(i/cols);
      const inRow = Math.min(cols,n-r*cols);
      return box((W-inRow*(pw+gap)+gap)/2+(i%cols)*(pw+gap),
        (height-rows*(ph+gap)+gap)/2+r*(ph+gap),pw,ph);
    });
    return {rects,height};
  }

  function focus(n,W,H,primary=false,others=false) {
    if (n<2) return grid(n,W,H,primary);
    const minSide=others ? twitchWidth+2*gap : 270;
    const minHead=primary ? twitchHeight : 175;
    if (W<Math.max(650,minSide+gap+(primary ? twitchWidth : 320))) {
      const width = W-2*gap;
      const h1 = Math.max(minHead,Math.round(width*9/16)+bar);
      const rest = grid(n-1,W,Math.max(180,H-h1-gap),others);
      return {height:h1+gap+rest.height,rects:[box(gap,gap,width,h1),
        ...rest.rects.map(r=>({...r,y:r.y+h1+gap}))]};
    }
    const side = Math.max(minSide, Math.round(W*(n>4 ? .43 : .34)));
    const mainW = W-side-gap;
    const mainH = Math.max(minHead,Math.min(H-2*gap,mainW*9/16+bar));
    const rest = grid(n-1,side,H,others);
    return {height:Math.max(rest.height,mainH+2*gap),rects:[box(gap,Math.max(gap,(H-mainH)/2),mainW,mainH),
      ...rest.rects.map(r=>({...r,x:r.x+W-side}))]};
  }

  // Keep the other players mounted below the featured row, even in zoom.
  function featured(channels,W,H,zoom) {
    const n=channels.length, count=zoom ? 1 : 2;
    const topTwitch=channels.slice(0,count).some(isTwitch);
    const restTwitch=channels.slice(count).some(isTwitch);
    const minW=topTwitch ? twitchWidth : 250;
    if (!zoom && (n<=2 || W<2*minW+3*gap)) return grid(n,W,H,topTwitch||restTwitch);
    const w=(W-gap)/count-gap;
    const minH=topTwitch ? twitchHeight : 175;
    const room=H-3*gap-(restTwitch ? twitchHeight : 175);
    const h=Math.max(minH,zoom ? H-2*gap : Math.min(Math.round(w*9/16)+bar,room,Math.round(H*.56)));
    const rest=grid(n-count,W,zoom ? H : Math.min(Math.round(h*.8),Math.max(0,H-h-gap)),restTwitch);
    const offset=h+gap;
    const height=rest.rects.length ? offset+rest.height : offset+gap;
    const y=zoom ? 0 : Math.max(0,Math.floor((H-height)/2));
    const rects=Array.from({length:count},(_,i)=>box(gap+i*(w+gap),gap+y,w,h));
    return {height:Math.max(H,height),rects:rects.concat(rest.rects.map(r=>({...r,y:r.y+offset+y})))};
  }

  function constrain(r,W,H,twitch=false) {
    const w=clamp(r.w,Math.min(W,twitch?twitchWidth:220),W);
    const h=clamp(r.h,Math.min(H,twitch?twitchHeight+grip:158),H);
    return box(clamp(r.x,0,W-w),clamp(r.y,0,H-h),w,h);
  }
  function relative(r,W,H) { return box(r.x/W,r.y/H,r.w/W,r.h/H); }
  function absolute(r,W,H,twitch=false) { return constrain(box(r.x*W,r.y*H,r.w*W,r.h*H),W,H,twitch); }
  function intersects(a,b) {
    return a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;
  }
  function conflicts(channels,rects,i,candidate) {
    return rects.some((r,j)=>i!==j && (isTwitch(channels[i]) || isTwitch(channels[j])) && intersects(candidate,r));
  }
  function arrange(channels,mode,width,height,manual) {
    const twitch=channels.some(isTwitch), n=channels.length;
    const W=twitch ? Math.max(twitchWidth+2*gap,width) : width;
    if (n && (mode==="pair" || mode==="zoom")) return {...featured(channels,W,height,mode==="zoom"),width:W};
    const plan=mode==="focus" && n
      ? focus(n,W,height,isTwitch(channels[0]),channels.slice(1).some(isTwitch))
      : grid(n,W,height,twitch,mode==="free");
    // On a smaller screen retain the saved arrangement but temporarily use
    // the grid if restoring it would cover a player or hide its controls.
    if (mode==="free" && manual.size) {
      const custom=channels.map((c,i)=>{
        const r=manual.get(c.id);
        if (!r) return plan.rects[i];
        const scaled=absolute(r,W,plan.height,isTwitch(c));
        return box(...[scaled.x,scaled.y,scaled.w,scaled.h].map(Math.round));
      });
      if (!twitch || !custom.some((r,i)=>conflicts(channels,custom,i,r))) plan.rects=custom;
    }
    return {...plan,width:W};
  }
  return {parse,split,grid,focus,constrain,relative,absolute,arrange,conflicts,isTwitch};
})();
if (typeof module !== "undefined") module.exports = Streams;
