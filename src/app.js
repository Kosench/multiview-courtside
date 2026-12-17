"use strict";

const $ = id => document.getElementById(id);
const {body} = document;
const canvas = $("canvas"), main = canvas.parentElement;
const mobile = matchMedia("(max-width:820px)");
const openedAsFile=location.protocol==="file:";
$("fileHint").hidden=!openedAsFile;
if (!openedAsFile && location.port==="17384") {
  // Keep the on-demand server running only while a MultiView tab is open.
  const session=new EventSource("/session");
  window.addEventListener("pagehide",e=>{ if (!e.persisted) session.close(); });
}
const STORAGE = "multiview.layout.v1";
const tiles = new Map();
const {modes}=View;
const view=View.workspace();
let channels = [], favorites = [], mode = "grid", manual = new Map();
let hiddenPanel = false, drag = null, noteTimer, cinema = false;
let zoomed=null,clickTimer;
let layer = 1;
const timers=createTimeouts({
  getChannels:()=>channels,name:view.name,focus:focusChannel,remaining:View.remaining,control
});
const tools=createTools({view,colors:View.colors,getLayout,applyLayout,render,save,notice,control});
const nba=createNBAPanel({notice,name:view.name,number:view.number});

function notice(message) {
  clearTimeout(noteTimer);
  $("note").textContent = message;
  $("note").hidden = false;
  noteTimer = setTimeout(()=> $("note").hidden = true, 3300);
}
function storageWarning() {
  $("save").textContent = "Сохранение недоступно";
}
function settings() {
  return {channels:channels.map(c=>c.url),favorites:favorites.map(c=>c.url),
    mode,manual:[...manual],hiddenPanel,...view.settings()};
}
function save() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(settings()));
  } catch { storageWarning(); }
}
function loadSettings(data) {
  const empty=!channels.length;
  const combine=(previous,list)=>{
    const all=new Map(previous.map(c=>[c.id,c]));
    for (const raw of Array.isArray(list) ? list : []) {
      const c=Streams.parse(raw);
      if (c && !all.has(c.id)) all.set(c.id,c);
    }
    return [...all.values()];
  };
  channels=combine(channels,data.channels);
  favorites=combine(favorites,data.favorites);
  view.restore(data,channels,favorites,!empty);
  if (!empty) return;
  if (modes.includes(data.mode)) mode=data.mode;
  hiddenPanel=data.hiddenPanel===true && !!channels.length;
  for (const entry of Array.isArray(data.manual) ? data.manual : []) {
    if (!Array.isArray(entry)) continue;
    const [id,raw]=entry;
    const r=View.rect(raw);
    if (r && channels.some(c=>c.id===id)) {
      manual.set(id,r);
      layer=Math.max(layer,r.z);
    }
  }
}
function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE) || "{}");
    loadSettings(data);
  } catch { storageWarning(); }
}
function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  const use = document.createElementNS(ns,"use");
  use.setAttribute("href","#i-"+name);
  svg.setAttribute("aria-hidden","true");
  svg.append(use);
  return svg;
}
function control(image,label,action,classname="") {
  const b = document.createElement("button");
  b.className = "icon "+classname;
  b.type="button";
  b.title=label;
  b.setAttribute("aria-label",label);
  b.append(icon(image));
  b.addEventListener("click",action);
  return b;
}
function platformIcon(c) {
  const id=c.platform.toLowerCase();
  const svg=icon(id);
  svg.classList.add(id,"platform");
  return svg;
}
function isFavorite(c) { return favorites.some(item=>item.id===c.id); }
function favorite(c) {
  if (isFavorite(c)) favorites = favorites.filter(item=>item.id!==c.id);
  else favorites.push(c);
  render();
}
function row(c, saved) {
  const el=document.createElement("div");
  const active=tiles.has(c.id);
  const name=view.name(c);
  el.className="row";
  if (!saved && featured(c)) el.classList.add("selected");
  const pick=document.createElement("button");
  pick.className="channel";
  pick.title=(active ? "Выбрать главным — " : "Открыть — ")+name+" ("+c.platform+")";
  pick.setAttribute("aria-label",name+" · "+c.platform);
  const avatar=document.createElement("span");
  avatar.className="avatar";
  avatar.classList.add(c.platform.toLowerCase());
  if (saved) avatar.append(platformIcon(c));
  else {
    const slot=view.number(c);
    avatar.textContent=slot;
    avatar.style.setProperty("--tint",view.color(c));
    if (slot<=9) {
      pick.title+=" · Shift + "+slot;
      pick.setAttribute("aria-keyshortcuts","Shift+"+slot);
    }
  }
  avatar.setAttribute("aria-hidden","true");
  const title=document.createElement("span");
  title.className="ell";
  title.textContent=name;
  pick.append(avatar,title);
  const select=()=>{
    if (active) focusChannel(c);
    else add(c.url,false);
    if (mobile.matches) panel(false);
  };
  pick.onclick=select;
  el.append(pick);
  if (saved) el.append(control(active?"check":"plus",pick.title,select));
  else el.append(control("edit","Оформить — "+name,()=>tools.openEditor(c)));
  const starred=isFavorite(c);
  el.append(control("star",(starred?"Убрать из избранного — ":"В избранное — ")+name,
    ()=>favorite(c),starred?"starred":""));
  if (!saved) el.append(control("close","Закрыть — "+name,()=>closeChannel(c),"close"));
  return el;
}
function newTile(c) {
  const el=document.createElement("article");
  const twitch=Streams.isTwitch(c);
  el.className="tile "+c.platform.toLowerCase();
  el.setAttribute("aria-label",c.name+" · "+c.platform);
  const handle=document.createElement("div");
  handle.className="tilebar";
  handle.title="Перетащите за заголовок или дважды нажмите, чтобы развернуть";
  const title=document.createElement("strong");
  title.className="ell";
  title.textContent=c.name;
  const open=document.createElement("a");
  open.className="icon";
  open.href=c.page;
  open.target="_blank";
  open.rel="noopener noreferrer";
  open.title="Открыть в "+c.platform;
  open.setAttribute("aria-label",open.title);
  open.append(icon("open"));
  const frame=document.createElement(twitch?"div":"iframe");
  frame.className="player";
  if (!twitch) {
    frame.title="VK — "+c.name;
    frame.allow="autoplay; fullscreen; encrypted-media; picture-in-picture; screen-wake-lock";
    frame.setAttribute("scrolling","no");
    frame.src=c.src;
  }
  const focusBtn=control("focus","Сделать главным",()=>{
    if (zoomed===c) toggleZoom(c);
    else if (!zoomed && mode==="focus" && channels[0]===c) setMode("grid");
    else focusChannel(c);
  },"focusBtn");
  const refresh=()=>{
    if (twitch) TwitchLive.mount(c,el);
    else frame.src=c.src;
  };
  const badge=document.createElement("span");
  badge.className="slot";
  handle.append(badge,platformIcon(c),title);
  if (twitch) handle.append(TwitchLive.controls(c));
  handle.append(control("stats","Статистика НБА",()=>nba.open(c),"statsBtn"),
    control("timer","Тайм-аут",()=>timers.open(c),"timerBtn"),focusBtn,
    control("refresh","Перезагрузить плеер",refresh,"reload"),
    open,control("close","Закрыть "+c.name,()=>closeChannel(c),"close"));
  const grip=document.createElement("div");
  grip.className="resize";
  grip.title="Изменить размер";
  grip.append(icon("size"));
  el.append(handle,frame,grip);
  canvas.append(el);
  tiles.set(c.id,el);
  if (twitch) TwitchLive.mount(c,el);
  handle.onpointerdown=e=>beginDrag(e,c,false);
  handle.ondblclick=e=>{
    if (!e.target.closest("button,a,.audio")) toggleZoom(c);
  };
  grip.onpointerdown=e=>beginDrag(e,c,true);
}
function position(el,r) {
  el.style.left = Math.round(r.x)+"px";
  el.style.top = Math.round(r.y)+"px";
  el.style.width = Math.round(r.w)+"px";
  el.style.height = Math.round(r.h)+"px";
}
function layout() {
  const W=main.clientWidth, H=main.clientHeight;
  if (!W || !H) return;
  const visible=zoomed ? [zoomed,...channels.filter(c=>c!==zoomed)] : channels;
  const plan=Streams.arrange(visible,zoomed?"zoom":mode,W,H,manual);
  canvas.style.height=plan.height+"px";
  canvas.style.width=plan.width+"px";
  visible.forEach((c,i)=>{
    const el=tiles.get(c.id);
    const r=manual.get(c.id);
    position(el,plan.rects[i]);
    el.style.zIndex=!zoomed && mode==="free" && r ? r.z || 1 : 0;
  });
}

function getLayout() {
  const rects=mode==="free" && !zoomed ? channels.map(c=>relativeTile(tiles.get(c.id))) : undefined;
  return {channels,mode,rects,zoomed};
}
function applyLayout(next) {
  channels=next.channels;
  manual=next.manual;
  for (const r of manual.values()) layer=Math.max(layer,r.z);
  zoomed=null;
  mode=next.mode;
  main.scrollTo(0,0);
  render();
}
function featured(c) {
  if (zoomed) return zoomed===c;
  return (mode==="focus" && channels[0]===c) ||
    (mode==="pair" && (channels[0]===c || channels[1]===c));
}
function toggleZoom(c) {
  clearTimeout(clickTimer);
  zoomed=zoomed===c ? null : c;
  main.scrollTo(0,0);
  render();
}

function updateTile(c,el) {
  const name=view.name(c);
  const slot=view.number(c);
  el.setAttribute("aria-label",name+" · "+c.platform);
  el.style.setProperty("--tint",view.color(c));
  el.classList.toggle("main",featured(c));
  el.querySelector("strong").textContent=name;
  const badge=el.querySelector(".slot");
  badge.textContent=slot;
  badge.title=slot<=9 ? "Shift + "+slot : "Окно "+slot;
  const focusLabel=zoomed===c ? "Вернуться к раскладке" :
    !zoomed && mode==="focus" && channels[0]===c ? "Вернуться к сетке" : "Сделать главным";
  for (const [selector,label] of [[".statsBtn","Статистика НБА — "+name],[".focusBtn",focusLabel],
    [".timerBtn","Тайм-аут — "+name],[".close","Закрыть "+name]]) {
    const button=el.querySelector(selector);
    button.title=label;
    button.setAttribute("aria-label",label);
  }
}

// Keep every playing iframe mounted when rearranging, including when swapping tiles.
function render() {
  clearTimeout(clickTimer);
  view.sync(channels,favorites);
  timers.sync();
  body.dataset.mode=zoomed?"zoom":mode;
  const hasTwitch=channels.some(Streams.isTwitch);
  body.classList.toggle("hasTwitch",hasTwitch);
  $("playTwitch").hidden=!hasTwitch;
  for (const [id,el] of tiles) {
    if (!channels.some(c=>c.id===id)) {
      TwitchLive.remove(id);
      el.remove();
      tiles.delete(id);
      manual.delete(id);
    }
  }
  channels.forEach(c=>{
    if (!tiles.has(c.id)) newTile(c);
    updateTile(c,tiles.get(c.id));
  });
  nba.sync(channels,tiles);
  for (const b of $("modes").children) b.setAttribute("aria-pressed",!zoomed && b.dataset.mode===mode);
  $("active").replaceChildren(...channels.map(c=>row(c,false)));
  $("favorites").replaceChildren(...favorites.map(c=>row(c,true)));
  $("count").textContent=channels.length;
  $("welcome").hidden=$("noActive").hidden=!!channels.length;
  $("noStars").hidden=!!favorites.length;
  layout();
  save();
}
function panel(show,{keepStats=false}={}) {
  if (!keepStats) nba.close();
  body.classList.toggle("closed",!show);
  $("shade").hidden=!mobile.matches || !show;
  $("panel").setAttribute("aria-expanded",show);
  $("panel").title=(show?"Скрыть":"Открыть")+" панель (B)";
  $("panel").setAttribute("aria-label",$("panel").title);
  if (!mobile.matches) hiddenPanel=!show;
  layout();
  save();
}
function setMode(next) {
  if (!zoomed && next==="free" && mode==="free") {
    manual.clear();
    notice("Окна выровнены");
  } else if (next==="free") notice(channels.some(Streams.isTwitch)
    ? "Перетаскивайте за заголовок. Окна Twitch нельзя перекрывать"
    : "Перемещайте за заголовок, меняйте размер за правый нижний угол");
  else if (next==="focus" && channels.length<2) notice("Для фокуса добавьте ещё одну трансляцию");
  else if (next==="pair" && channels.length<3) notice("Для двух главных окон добавьте три трансляции или больше");
  zoomed=null;
  mode=next;
  main.scrollTo(0,0);
  render();
}
function focusChannel(c) {
  if (!c || !tiles.has(c.id)) return;
  view.promote(channels,c);
  setMode("focus");
}
function closeChannel(c) {
  if (zoomed===c) zoomed=null;
  channels=channels.filter(item=>item.id!==c.id);
  if (!channels.length) {
    manual.clear();
    if (!mobile.matches) panel(true);
    if (cinema) toggleCinema();
  }
  render();
}
function error(text) {
  $("error").textContent=text;
  $("error").hidden=!text;
  if (text) {
    panel(true);
    $("links").focus();
    if (cinema) notice(text);
  }
}
function add(input,clearInput=true) {
  const parts=Streams.split(input);
  if (!parts.length) return error("Вставьте ссылку на канал Twitch или VK Видео.");
  const invalid=[], added=[];
  let duplicates=0, needsServer=false;
  for (const part of parts) {
    const c=Streams.parse(part);
    if (!c) invalid.push(part);
    else if (openedAsFile && Streams.isTwitch(c)) { invalid.push(part); needsServer=true; }
    else if (channels.some(item=>item.id===c.id)) duplicates++;
    else {channels.push(c); added.push(c);}
  }
  if (added.length) {
    // When windows have been moved by hand, open the next one on top.
    if (manual.size) {
      for (const c of added) {
        const offset=.055*(channels.indexOf(c)%6);
        manual.set(c.id,{x:.06+offset,y:.06+offset,w:.55,h:.52,z:++layer});
      }
    }
    render();
    if (added.length===1 && (mode==="free" && manual.size || canvas.offsetHeight>main.clientHeight)) {
      tiles.get(added.at(-1).id).scrollIntoView({block:"nearest"});
    }
  }
  if (clearInput) $("links").value=invalid.join("\n");
  error(needsServer ? "Для Twitch запустите MultiView через ярлык на рабочем столе." :
    invalid.length ? "Проверьте оставшиеся ссылки. Нужен канал Twitch или ссылка VK Видео." : "");
  if (!invalid.length) {
    if (mobile.matches && added.length) panel(false);
    if (duplicates) notice(added.length?"Повторные ссылки пропущены":"Уже открыто");
  }
}

function currentRect(el) {
  return {x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight};
}
function relativeTile(el) {
  const r=Streams.relative(currentRect(el),canvas.clientWidth,canvas.clientHeight);
  return {...r,z:Number(el.style.zIndex)};
}
function beginDrag(e,c,resize) {
  if (drag || zoomed || e.button!==0 || e.target.closest("button,a,.audio")) return;
  clearTimeout(clickTimer);
  const el=tiles.get(c.id);
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  drag={id:e.pointerId, x:e.clientX, y:e.clientY, rect:currentRect(el),
    scroll:main.scrollTop,left:main.scrollLeft,c,el,resize,active:false};
  if (mode==="free") {
    el.style.zIndex=++layer;
    if (manual.has(c.id)) manual.get(c.id).z=layer;
  }
}
function moveDrag(e) {
  if (!drag || drag.id!==e.pointerId) return;
  const dx=e.clientX-drag.x+main.scrollLeft-drag.left, dy=e.clientY-drag.y+main.scrollTop-drag.scroll;
  if (!drag.active && Math.hypot(dx,dy)<4) return;
  drag.active=true;
  body.classList.add("dragging");
  drag.el.classList.add("moving");
  if (mode==="free") {
    const {x,y,w,h}=drag.rect;
    const W=canvas.clientWidth,H=canvas.clientHeight;
    const next=drag.resize ? {x,y,w:Math.min(W-x,w+dx),h:Math.min(H-y,h+dy)}
      : {x:x+dx,y:y+dy,w,h};
    const rect=Streams.constrain(next,W,H,Streams.isTwitch(drag.c));
    const others=channels.map(c=>currentRect(tiles.get(c.id)));
    const i=channels.indexOf(drag.c);
    drag.blocked=Streams.conflicts(channels,others,i,rect);
    if (!drag.blocked) position(drag.el,rect);
  } else {
    drag.target?.classList.remove("target");
    const hovered=document.elementFromPoint(e.clientX,e.clientY)?.closest(".tile");
    drag.target=hovered===drag.el ? null : hovered;
    drag.target?.classList.add("target");
  }
}
function finishDrag(e) {
  if (!drag || e.pointerId!==drag.id) return;
  const d=drag;
  drag=null;
  body.classList.remove("dragging");
  d.el.classList.remove("moving");
  d.target?.classList.remove("target");
  if (e.type==="pointercancel") return layout();
  if (mode==="free" && d.active) {
    if (d.blocked) notice("Окно Twitch должно оставаться полностью открытым");
    for (const [id,el] of tiles) manual.set(id,relativeTile(el));
    save();
  } else if (d.target && d.active) {
    const i=channels.indexOf(d.c), j=channels.findIndex(c=>tiles.get(c.id)===d.target);
    if (i>=0 && j>=0) {
      [channels[i],channels[j]]=[channels[j],channels[i]];
      render();
    }
  } else if (!d.active && mode==="focus" && channels[0]!==d.c) {
    // Let a double-click on a secondary tile finish before moving it.
    clickTimer=setTimeout(()=>focusChannel(d.c),300);
  }
}
document.addEventListener("pointermove",moveDrag);
document.addEventListener("pointerup",finishDrag);
document.addEventListener("pointercancel",finishDrag);

function cinemaUI(state) {
  cinema=state;
  body.classList.toggle("cinema",state);
  $("leave").hidden=!state;
  layout();
}
async function toggleCinema() {
  if (cinema) {
    if (document.fullscreenElement) await document.exitFullscreen().catch(()=>{});
    cinemaUI(false);
  } else {
    try { await document.documentElement.requestFullscreen(); }
    catch { notice("Развернули в окне браузера. Для выхода нажмите Esc."); }
    cinemaUI(true);
  }
}
document.addEventListener("fullscreenchange",()=>{
  if (!document.fullscreenElement && cinema) cinemaUI(false);
});
$("fullscreen").onclick=$("leave").onclick=toggleCinema;
$("playTwitch").onclick=()=>TwitchLive.play();
$("form").onsubmit=e=>{e.preventDefault();add($("links").value);};
$("links").onkeydown=e=>{
  if (e.key==="Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    add($("links").value);
  }
};
$("links").oninput=()=>error("");
$("panel").onclick=()=>panel(nba.isOpen() || body.classList.contains("closed"));
$("shade").onclick=()=>panel(false);
$("mobileAdd").onclick=()=>{panel(true);$("links").focus();};
$("modes").onclick=e=>{
  const selected=e.target.closest("[data-mode]");
  if (selected) setMode(selected.dataset.mode);
};
$("paste").onclick=async()=>{
  let content;
  try {content=await navigator.clipboard.readText();} catch {}
  if (!content || !Streams.split(content).some(s=>Streams.parse(s))) {
    panel(true);
    $("links").focus();
    return notice("Вставьте ссылку в поле с помощью Ctrl + V");
  }
  add(content,false);
};
document.addEventListener("paste",e=>{
  if (e.target.closest("textarea,input") || document.querySelector("dialog[open]")) return;
  const input=e.clipboardData?.getData("text/plain") || "";
  if (Streams.split(input).some(s=>Streams.parse(s))) {
    e.preventDefault();add(input,false);
  }
});
function linkDrag(e) {
  return Array.from(e.dataTransfer?.types || []).some(t=>t==="text/uri-list" || t==="text/plain");
}
window.addEventListener("dragover",e=>{
  e.preventDefault();
  if (document.querySelector("dialog[open]")) return;
  if (linkDrag(e)) $("drop").hidden=false;
});
window.addEventListener("dragleave",e=>{
  if (!e.relatedTarget) $("drop").hidden=true;
});
window.addEventListener("dragend",()=>$("drop").hidden=true);
window.addEventListener("drop",e=>{
  e.preventDefault();
  $("drop").hidden=true;
  if (!document.querySelector("dialog[open]") && linkDrag(e)) add(e.dataTransfer.getData("text/uri-list").replace(/^#.*$/gm,"")
    || e.dataTransfer.getData("text/plain"));
});
$("help").onclick=()=>$("guide").showModal();
$("guide").querySelector("button").onclick=()=>$("guide").close();
document.addEventListener("keydown",e=>{
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || drag || document.querySelector("dialog[open]")) return;
  if (e.key==="Escape") {
    if (nba.isOpen()) nba.close();
    else if (zoomed) toggleZoom(zoomed);
    else if (cinema) toggleCinema();
    else if (mobile.matches) panel(false);
    else $("links").blur();
    return;
  }
  if (e.target===$("links") || e.target.matches("input")) return;
  if (e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
    e.preventDefault();
    focusChannel(channels.find(c=>view.number(c)===Number(e.code.at(-1))));
    return;
  }
  if (e.code==="KeyQ") {
    const previous=view.previous(channels);
    if (previous) focusChannel(previous);
    else notice("Сначала выберите другой матч");
  }
  if (e.code==="KeyB") $("panel").click();
  if (e.code==="KeyF") toggleCinema();
  if (e.key==="?") $("guide").showModal();
  const next=modes[Number(e.key)-1];
  if (next) setMode(next);
});
mobile.addEventListener("change",()=>panel(!mobile.matches && !hiddenPanel,{keepStats:true}));
$("exportSettings").onclick=()=>{
  const link=document.createElement("a");
  link.download="MultiView.json";
  link.href=URL.createObjectURL(new Blob([JSON.stringify(settings(),null,2)],{type:"application/json"}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
};
$("importSettings").onclick=()=>$("settingsFile").click();
$("settingsFile").onchange=async e=>{
  const file=e.target.files[0];
  if (!file) return;
  e.target.value="";
  try {
    if (file.size>512000) throw Error();
    const data=JSON.parse(await file.text());
    if (!Array.isArray(data.channels) || !Array.isArray(data.favorites)) throw Error();
    if (openedAsFile && [...data.channels,...data.favorites].some(v=>Streams.parse(v)?.platform==="Twitch")) {
      $("importStatus").textContent="Для переноса Twitch откройте MultiView через ярлык.";
      return;
    }
    loadSettings(data);
    render();
    $("importStatus").textContent="Настройки загружены";
  } catch { $("importStatus").textContent="Выберите файл настроек MultiView.json"; }
};
restore();
render();
panel(!mobile.matches && !hiddenPanel);
new ResizeObserver(layout).observe(main);
