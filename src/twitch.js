"use strict";

// Load the official player only when the viewer opens a Twitch channel.
const TwitchLive = (() => {
  let sdk, nextId=0;
  const players = new Map();

  function load() {
    if (window.Twitch?.Player) return Promise.resolve(window.Twitch.Player);
    if (!sdk) sdk=new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      const timeout=setTimeout(failed,12000);
      function failed() {
        clearTimeout(timeout);
        tag.remove();
        sdk=null;
        reject(new Error("Twitch Player unavailable"));
      }
      tag.src="https://player.twitch.tv/js/embed/v1.js";
      tag.async=true;
      tag.onerror=failed;
      tag.onload=()=>{
        clearTimeout(timeout);
        if (window.Twitch?.Player) resolve(window.Twitch.Player);
        else failed();
      };
      document.head.append(tag);
    });
    return sdk;
  }

  function controls(c) {
    const group=document.createElement("div");
    group.className="audio";
    const toggle=control("muted","Включить звук — "+c.name,()=>{
      const record=players.get(c.id);
      if (!record?.ready) return;
      const player=record.player;
      const muted=player.getMuted() || player.getVolume()===0;
      if (muted && !player.getVolume()) player.setVolume(.5);
      player.setMuted(!muted);
      paint(record,!muted,player.getVolume() || .5);
    });
    const slider=document.createElement("input");
    slider.type="range";
    slider.min=0;
    slider.max=100;
    slider.value=0;
    slider.setAttribute("aria-label","Громкость Twitch — "+c.name);
    slider.oninput=()=>{
      const record=players.get(c.id);
      if (!record?.ready) return;
      const volume=Number(slider.value)/100;
      record.player.setVolume(volume);
      record.player.setMuted(volume===0);
      paint(record,volume===0,volume);
    };
    slider.disabled=toggle.disabled=true;
    group.title="Подключаем управление звуком Twitch";
    group.append(toggle,slider);
    return group;
  }
  function paint(r,muted,volume) {
    const value=Math.round(volume*100);
    const off=muted || value===0;
    const label=(off?"Включить":"Выключить")+" звук — "+r.name;
    if (r.toggle.title!==label) {
      r.toggle.replaceChildren(icon(off?"muted":"sound"));
      r.toggle.title=label;
      r.toggle.setAttribute("aria-label",label);
    }
    if (!r.slider.matches(":active")) r.slider.value=off?0:value;
    r.slider.title=off?"Звук выключен":"Громкость "+value+"%";
    r.group.classList.toggle("audible",!off);
  }

  function remove(id) {
    const r=players.get(id);
    if (!r) return;
    players.delete(id);
    clearInterval(r.sync);
    clearTimeout(r.wait);
    r.player?.destroy?.();
    r.mount.replaceChildren();
  }

  async function mount(c,el) {
    remove(c.id);
    const group=el.querySelector(".audio");
    const container=el.querySelector(".player");
    const r={name:c.name,group,mount:container,toggle:group.querySelector("button"),slider:group.querySelector("input")};
    players.set(c.id,r);
    const active=()=>players.get(c.id)===r;
    r.toggle.disabled=r.slider.disabled=true;
    paint(r,true,0);
    group.title="Подключаем управление звуком Twitch";
    container.id="twitch-player-"+(++nextId);
    container.textContent="Подключаем Twitch…";
    try {
      const Player=await load();
      if (!active()) return;
      container.replaceChildren();
      const p=r.player=new Player(container.id,{
        channel:c.name,width:"100%",height:"100%",parent:[location.hostname],
        autoplay:true,muted:true,allowfullscreen:true
      });
      const frame=container.querySelector("iframe");
      if (frame) frame.title="Twitch — "+c.name;
      r.wait=setTimeout(()=>{
        if (active() && !r.ready) {
          group.title="Управляйте звуком в плеере Twitch";
          notice("Если Twitch не загрузился, нажмите обновление в заголовке окна");
        }
      },18000);
      p.addEventListener(Player.READY,()=>{
        if (!active() || r.ready) return;
        clearTimeout(r.wait);
        r.ready=true;
        r.toggle.disabled=r.slider.disabled=false;
        group.title="Громкость Twitch";
        // Changes made with Twitch's native controls are reflected here too.
        const sync=()=>paint(r,p.getMuted(),p.getVolume());
        sync();
        r.sync=setInterval(sync,800);
      });
      p.addEventListener(Player.PLAYBACK_BLOCKED,()=>{
        if (active()) notice("Нажмите «Запустить Twitch» или кнопку воспроизведения в плеере");
      });
    } catch {
      if (!active()) return;
      // The non-interactive Twitch iframe still has its own audio controls.
      group.title="Управляйте звуком в плеере Twitch";
      const frame=document.createElement("iframe");
      const url=new URL("https://player.twitch.tv/");
      url.search=new URLSearchParams({channel:c.name,parent:location.hostname,muted:"true",autoplay:"true"});
      frame.title="Twitch — "+c.name;
      frame.allow="autoplay; fullscreen; picture-in-picture; encrypted-media";
      frame.allowFullscreen=true;
      frame.src=url.href;
      container.replaceChildren(frame);
      notice("Для "+c.name+" используйте настройки звука в самом плеере Twitch");
    }
  }
  function play() {
    let waiting=false;
    for (const r of players.values()) {
      if (r.ready) {
        r.player.play();
        setTimeout(()=>{
          if (r.mount.isConnected && r.player.isPaused()) {
            notice("Если эфир не начался, нажмите ▶ в самом плеере Twitch");
          }
        },1800);
      }
      else waiting=true;
    }
    if (waiting) notice("Если эфир не начался, нажмите воспроизведение в плеере Twitch");
  }
  return {mount,remove,controls,play};
})();
