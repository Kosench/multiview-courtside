"use strict";

// Reminders belong to one tab. Use absolute deadlines so background throttling
// or a reload cannot extend a timeout.
function createTimeouts({getChannels,name,focus,remaining,control}) {
  const get=id=>document.getElementById(id);
  const dialog=get("timeout"), strip=get("reminders");
  const seconds=get("seconds"), during=get("during");
  const active=new Map();
  const storageKey="multiview.timeouts.v1";
  const title=document.title;
  let selected,interval,restored=false;

  function persist() {
    try {
      sessionStorage.setItem(storageKey,JSON.stringify([...active].map(([id,t])=>[id,t.deadline])));
    } catch { /* The in-memory timers still work when browser storage is disabled. */ }
  }
  function tick() {
    const now=Date.now();
    let pending=false,due=0;
    for (const t of active.values()) {
      if (t.deadline>now) {
        pending=true;
        t.clock.textContent=remaining(t.deadline,now);
      } else {
        due++;
        if (!t.el.classList.contains("due")) {
          t.el.classList.add("due");
          t.clock.textContent="Вернуться";
          get("announce").textContent="Тайм-аут завершён. "+t.label.textContent;
        }
      }
    }
    const nextTitle=due ? "Пора вернуться ("+due+") · "+title : title;
    if (document.title!==nextTitle) document.title=nextTitle;
    strip.hidden=!active.size;
    if (pending && !interval) interval=setInterval(tick,500);
    if (!pending) {
      clearInterval(interval);
      interval=null;
    }
  }
  function cancel(id) {
    active.get(id)?.el.remove();
    active.delete(id);
    persist();
    tick();
  }
  function start(c,deadline) {
    const el=document.createElement("div");
    const back=document.createElement("button");
    const label=document.createElement("span");
    const clock=document.createElement("b");
    label.className="ell";
    label.textContent=name(c);
    back.title="Вернуться к матчу";
    back.append(label,clock);
    back.onclick=()=>{
      cancel(c.id);
      focus(c);
    };
    const close=control("close","Отменить таймер — "+name(c),()=>cancel(c.id));
    el.append(back,close);
    active.get(c.id)?.el.remove();
    active.set(c.id,{deadline,el,label,clock,close});
    strip.append(el);
  }
  function sync() {
    const channels=getChannels();
    if (!restored) {
      restored=true;
      try {
        const saved=new Map(JSON.parse(sessionStorage.getItem(storageKey) || "[]"));
        for (const c of channels) {
          const end=saved.get(c.id);
          if (Number.isSafeInteger(end) && Math.abs(end-Date.now())<=3600000) start(c,end);
        }
      } catch { /* Ignore malformed session data. */ }
    }
    for (const [id,t] of active) {
      const c=channels.find(item=>item.id===id);
      if (!c) {cancel(id);continue;}
      t.label.textContent=name(c);
      t.close.title="Отменить таймер — "+name(c);
      t.close.setAttribute("aria-label",t.close.title);
    }
    tick();
  }
  function highlight() {
    for (const b of get("durations").children) b.setAttribute("aria-pressed",b.dataset.seconds===seconds.value);
  }
  get("durations").onclick=e=>{
    if (!e.target.dataset.seconds) return;
    seconds.value=e.target.dataset.seconds;
    highlight();
  };
  seconds.oninput=highlight;
  function open(c) {
    selected=c;
    get("timeoutName").textContent=name(c);
    get("startTimer").textContent=active.has(c.id) ? "Перезапустить таймер" : "Запустить таймер";
    during.replaceChildren();
    for (const other of getChannels()) {
      if (other.id!==c.id) during.add(new Option("Смотреть "+name(other),other.id));
    }
    during.add(new Option("Оставить текущую раскладку",""));
    highlight();
    dialog.showModal();
  }
  get("timeoutForm").onsubmit=e=>{
    e.preventDefault();
    const target=getChannels().find(c=>c.id===during.value);
    start(selected,Date.now()+seconds.valueAsNumber*1000);
    persist();
    tick();
    dialog.close();
    if (target) focus(target);
  };
  document.addEventListener("visibilitychange",tick);
  return {open,sync};
}
