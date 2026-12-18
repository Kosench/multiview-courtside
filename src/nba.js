"use strict";

function createNBAPanel({notice,name,number}) {
  const get=id=>document.getElementById(id);
  const panel=get("nbaPanel"),report=get("nbaReport"),picker=get("nbaPicker");
  const date=get("nbaDate"),games=get("nbaGames"),status=get("nbaStatus");
  const bindings=new Map();
  const storage="multiview.nba.v1";
  const liveSeconds=20;
  let selected=null,tiles,restored=false,requestNumber=0,opener,pollTimer;

  function today() {
    return new Date().toLocaleDateString("sv-SE",{timeZone:"America/New_York"});
  }
  async function load(path) {
    const response=await fetch("/nba/"+path,{headers:{"X-MultiView":"nba"},signal:AbortSignal.timeout(14000)});
    if (!response.ok) throw Error("NBA data unavailable");
    return response.json();
  }
  function message(text,retry=false) {
    status.textContent=text;
    status.classList.toggle("warning",retry);
    get("nbaRetry").hidden=!retry;
  }
  function persist() {
    try {
      const pairs=[];
      for (const [key,{id,pins,alerts,day}] of bindings) {
        if (key) pairs.push([key,{id,pins,alerts,day}]);
      }
      sessionStorage.setItem(storage,JSON.stringify(pairs));
    } catch { /* Session storage is optional. */ }
  }
  function restore(channels) {
    try {
      const saved=new Map(JSON.parse(sessionStorage.getItem(storage) || "[]"));
      for (const c of channels) {
        const item=saved.get(c.id);
        if (!item || !/^\d{9}$/.test(item.id)) continue;
        const pins=Array.isArray(item.pins) ? item.pins.filter(id=>typeof id==="string") : [];
        bindings.set(c.id,{id:item.id,pins,alerts:item.alerts===true,day:item.day,side:0});
      }
    } catch { /* Ignore damaged session data. */ }
  }
  function mark(key) {
    const button=tiles.get(key)?.querySelector(".statsBtn");
    if (!button) return;
    const binding=bindings.get(key);
    button.classList.toggle("linked",!!binding);
    button.classList.toggle("unavailable",!!binding?.failed);
    button.setAttribute("aria-expanded",key===selected);
    button.setAttribute("aria-controls","nbaPanel");
  }
  function draw(record,changes) {
    if (bindings.get(selected)!==record || !picker.hidden) return;
    if (record.game) {
      NBAReport.render(report,record.game,{
        side:record.side,pins:record.pins,sort:record.sort,changes,
        sortBy:key=>{record.sort=NBABox.nextSort(record.sort,key);draw(record);},
        switchTeam:side=>{record.side=side;draw(record);},
        toggle:id=>{
          record.pins=record.pins.includes(id) ? record.pins.filter(p=>p!==id) : [...record.pins,id];
          persist();
          draw(record);
        }
      });
    }
    const updated=record.updated?.toLocaleTimeString("ru-RU");
    if (record.failed) {
      message(updated ? "ESPN не отвечает. Последние данные за "+updated :
        "Не удалось получить статистику ESPN. Проверьте подключение и перезапустите MultiView через ярлык.",true);
    } else {
      const interval=record.game?.state==="in" ? " · каждые "+liveSeconds+" с" : "";
      message(updated ? "ESPN · обновлено в "+updated+interval : "Загружаем статистику…");
    }
  }
  async function refresh(key,record) {
    if (record.loading) return;
    record.loading=true;
    let changes;
    try {
      const game=await load("games/"+record.id);
      if (bindings.get(key)!==record) return;
      if (record.alerts) {
        const events=NBAStats.changes(record.game,game,record.pins);
        if (events.length) notice(events.join("  •  "));
      }
      if (record.game?.state==="in" && key===selected && picker.hidden) {
        const players=data=>data.teams.flatMap(t=>t.players);
        changes=NBABox.changedStats(players(record.game),players(game));
      }
      record.game=game;
      record.updated=new Date();
      record.failed=false;
      record.next=game.state==="post" ? Infinity : Date.now()+(game.state==="pre" ? 60000 : liveSeconds*1000);
    } catch {
      record.failed=true;
      record.next=Date.now()+45000;
    } finally {
      record.loading=false;
      if (bindings.get(key)===record) {
        mark(key);
        draw(record,changes);
        schedule();
      }
    }
  }
  function schedule() {
    clearTimeout(pollTimer);
    if (document.hidden) return;
    let delay=Infinity;
    for (const [key,r] of bindings) {
      if (r.loading) continue;
      const wait=(r.next || 0)-Date.now();
      if (wait<=0) refresh(key,r);
      else delay=Math.min(delay,wait);
    }
    if (Number.isFinite(delay)) pollTimer=setTimeout(schedule,delay);
  }
  function showGame() {
    requestNumber++;
    const record=bindings.get(selected);
    picker.hidden=true;
    get("nbaActions").hidden=false;
    setWide(record.wide ?? !selected);
    get("nbaDetach").hidden=!selected;
    get("nbaFooter").hidden=!selected;
    get("nbaAlerts").checked=record.alerts;
    report.replaceChildren();
    panel.scrollTop=0;
    draw(record);
    schedule();
  }
  function choose(game) {
    if (bindings.get(selected)?.id!==game.id) {
      bindings.set(selected,{id:game.id,day:date.value,side:0,pins:[],alerts:!!selected});
      mark(selected);
      persist();
    }
    showGame();
  }
  async function showDay() {
    const serial=++requestNumber;
    picker.hidden=false;
    get("nbaBack").hidden=!bindings.has(selected);
    report.replaceChildren();
    get("nbaActions").hidden=true;
    get("nbaFooter").hidden=true;
    games.replaceChildren();
    if (!date.value || !date.validity.valid) return message("Выберите дату с 2000 по 2099 год.");
    message("Загружаем матчи…");
    try {
      const schedule=await load("days/"+date.value.replaceAll("-",""));
      if (serial!==requestNumber) return;
      message(schedule.length ? "" : "На этот день у ESPN нет матчей. Выберите другую дату.");
      for (const game of schedule) {
        const button=document.createElement("button");
        const label=document.createElement("strong"),detail=document.createElement("small");
        label.textContent=game.teams.join(" — ");
        detail.textContent=game.state==="pre" ? NBAReport.status(game) : game.state==="post" ? "Завершён" : "Идёт игра";
        button.classList.toggle("live",game.state==="in");
        button.classList.toggle("current",bindings.get(selected)?.id===game.id);
        button.append(label,detail);
        button.onclick=()=>choose(game);
        games.append(button);
      }
    } catch {
      if (serial===requestNumber) message("Не удалось загрузить матчи ESPN. Проверьте подключение и перезапустите MultiView через ярлык.",true);
    }
  }
  function close() {
    if (panel.hidden) return;
    requestNumber++;
    const key=selected;
    selected=null;
    panel.hidden=true;
    document.body.classList.remove("nbaOpen");
    if (!key) bindings.delete("");
    mark(key);
    schedule();
    opener?.focus({preventScroll:true});
  }
  function open(channel) {
    const key=channel?.id || "";
    if (key===selected) return close();
    if (location.protocol==="file:") return notice("Для статистики НБА запустите MultiView через ярлык.");
    const old=selected;
    selected=key;
    opener=channel ? tiles.get(key)?.querySelector(".statsBtn") : get("browseNBA");
    mark(old);
    mark(key);
    get("nbaSource").textContent=channel ? "Окно "+number(channel)+" · "+name(channel) : "Просмотр без трансляции";
    panel.hidden=false;
    document.body.classList.add("nbaOpen");
    panel.scrollTop=0;
    get("nbaClose").focus({preventScroll:true});
    const bound=bindings.get(key);
    date.value=bound?.day || today();
    if (bound) showGame();
    else showDay();
  }
  function sync(channels,elements) {
    tiles=elements;
    if (!restored) {restored=true;restore(channels);}
    get("browseNBA").hidden=!!channels.length;
    if ((selected && !tiles.has(selected)) || (selected==="" && channels.length)) close();
    for (const key of bindings.keys()) if (key && !tiles.has(key)) bindings.delete(key);
    for (const c of channels) {
      mark(c.id);
      if (selected===c.id) get("nbaSource").textContent="Окно "+number(c)+" · "+name(c);
    }
    persist();
    schedule();
  }

  get("nbaClose").onclick=close;
  function setWide(wide) {
    get("nbaWidth").setAttribute("aria-pressed",wide);
    get("nbaWidth").textContent=wide ? "Свернуть" : "Развернуть";
  }
  get("nbaWidth").onclick=()=>{
    const record=bindings.get(selected);
    record.wide=get("nbaWidth").getAttribute("aria-pressed")!=="true";
    setWide(record.wide);
  };
  get("browseNBA").onclick=()=>open(null);
  get("nbaChange").onclick=showDay;
  get("nbaBack").onclick=showGame;
  get("nbaDetach").onclick=()=>{
    bindings.delete(selected);
    persist();
    mark(selected);
    schedule();
    showDay();
  };
  get("nbaRetry").onclick=()=>{
    if (!picker.hidden) return showDay();
    message("Повторяем запрос…");
    refresh(selected,bindings.get(selected));
  };
  get("nbaAlerts").onchange=e=>{
    bindings.get(selected).alerts=e.target.checked;
    persist();
  };
  date.onchange=showDay;
  get("nbaToday").onclick=()=>{date.value=today();showDay();};
  for (const [id,delta] of [["nbaPrev",-1],["nbaNext",1]]) {
    get(id).onclick=()=>{
      if (!date.value) date.value=today();
      date.valueAsNumber+=delta*86400000;
      showDay();
    };
  }
  document.addEventListener("visibilitychange",schedule);
  return {sync,open,close,isOpen:()=>!panel.hidden};
}
