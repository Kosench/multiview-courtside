"use strict";

const NBAReport=(()=>{
  function element(tag,cls="",text="") {
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    return node;
  }
  function svg(tag,attributes) {
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
    return node;
  }
  const time=date=>new Date(date).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
  const period=n=>n>4 ? "ОТ "+(n-4) : n+" четв.";
  const status=game=>game.state==="pre" ? time(game.date) : game.state==="post" ? "Завершён" :
    [game.period && period(game.period),game.clock].filter(Boolean).join(" · ") || "Идёт игра";

  function leadChart(game,analysis) {
    const {points,biggest}=analysis;
    const plot=element("section","nbaChart");
    const legend=element("div","nbaLegend");
    legend.append(element("b","away",game.teams[0].code+" +"+biggest[0]),
      element("span","","Макс. отрыв"),element("b","home",game.teams[1].code+" +"+biggest[1]));
    const periods=Math.max(4,game.period || 0,points.at(-1).period);
    const total=NBAStats.periodStart(periods+1);
    const scale=42/Math.max(4,...biggest);
    const x=t=>Math.round(t/total*3600)/10;
    const chart=svg("svg",{viewBox:"0 0 360 116",role:"img","aria-label":"Разница в счёте. Сверху "+
      game.teams[0].code+", снизу "+game.teams[1].code});
    for (let i=1;i<=periods;i++) {
      const start=x(NBAStats.periodStart(i)),end=x(NBAStats.periodStart(i+1));
      if (i>1) chart.append(svg("path",{d:"M"+start+" 3V96",stroke:"var(--chart-grid)","stroke-dasharray":"3 4"}));
      const label=svg("text",{x:(start+end)/2,y:111,"text-anchor":"middle"});
      label.textContent=i>4 ? "ОТ"+(i-4) : "Q"+i;
      chart.append(label);
    }
    chart.append(svg("path",{d:"M0 49H360",stroke:"var(--chart-axis)"}));
    const last=points.at(-1);
    const now=game.period && game.clock ? NBAStats.elapsed(game.period,game.clock) : last.time;
    const end=game.state==="post" ? total : Math.min(total,Math.max(last.time,now || 0));
    for (const sign of [1,-1]) {
      let d="M0 49";
      for (const p of points) {
        const y=49-sign*Math.max(0,sign*p.lead)*scale;
        d+="H"+x(p.time)+"V"+y.toFixed(1);
      }
      const color=sign===1 ? "var(--away)" : "var(--home)";
      chart.append(svg("path",{d:d+"H"+x(end)+"V49Z",fill:color,"fill-opacity":".26",stroke:color,"stroke-width":1.4}));
    }
    const readout=element("div","nbaReadout","Проведите по графику, чтобы увидеть счёт");
    chart.onpointermove=e=>{
      const r=chart.getBoundingClientRect();
      const when=Math.max(0,Math.min(end,(e.clientX-r.left)/r.width*total));
      const point=points.findLast(p=>p.time<=when);
      readout.textContent=(point.period ? period(point.period)+" · "+point.clock : "Начало")+
        "   "+game.teams[0].code+" "+point.away+" — "+point.home+" "+game.teams[1].code;
    };
    plot.append(legend,chart,readout);
    return plot;
  }

  function pinButton(player,pins,toggle) {
    const pinned=pins.includes(player.id);
    const button=element("button","nbaPin",pinned?"★":"☆");
    button.setAttribute("aria-pressed",pinned);
    button.title=(pinned ? "Открепить — " : "Следить — ")+player.name;
    button.setAttribute("aria-label",button.title);
    button.dataset.key="pin-"+player.id;
    button.onclick=()=>toggle(player.id);
    return button;
  }
  function playerCard(player,pins,toggle) {
    const card=element("div","nbaPlayer");
    const head=element("div","nbaPlayerHead");
    const pin=pinButton(player,pins,toggle);
    pin.dataset.key="card-"+player.id;
    head.append(element("strong","",player.name),pin);
    card.append(head);
    if (player.dnp || !Object.keys(player.stats).length) {
      card.append(element("p","nbaHint","Пока нет показателей"));
      return card;
    }
    const line=element("div","nbaNumbers");
    for (const [key,label] of Object.entries({...NBAStats.statNames,PF:"фолы"})) {
      const value=element("div",key==="PF" && Number(player.stats.PF)>=5 ? "warning" : "");
      value.append(element("b","",player.stats[key] ?? "–"),element("small","",label));
      line.append(value);
    }
    const missing=NBAStats.triple(player.stats);
    const progress=missing.length ? "До трипл-дабла · "+missing.map(([key,n])=>NBAStats.statNames[key]+" +"+n).join(", ") :
      "Трипл-дабл";
    card.append(line,element("p","nbaProgress",progress));
    return card;
  }

  const franchises={
    ATL:"Хокс",BOS:"Селтикс",BKN:"Нетс",CHA:"Хорнетс",CHI:"Буллз",CLE:"Кавальерс",
    DAL:"Маверикс",DEN:"Наггетс",DET:"Пистонс",GS:"Уорриорз",GSW:"Уорриорз",HOU:"Рокетс",
    IND:"Пэйсерс",LAC:"Клипперс",LAL:"Лейкерс",MEM:"Гриззлис",MIA:"Хит",MIL:"Бакс",
    MIN:"Тимбервулвз",NO:"Пеликанс",NOP:"Пеликанс",NY:"Никс",NYK:"Никс",OKC:"Тандер",
    ORL:"Мэджик",PHI:"Сиксерс",PHX:"Санз",POR:"Блэйзерс",SA:"Спёрс",SAS:"Спёрс",
    SAC:"Кингз",TOR:"Рэпторс",UTAH:"Джаз",UTA:"Джаз",WSH:"Уизардс",WAS:"Уизардс"
  };
  const positions={G:"З",F:"Ф",C:"Ц",PG:"РЗ",SG:"АЗ",SF:"ЛФ",PF:"ТФ","F-C":"Ф-Ц","G-F":"З-Ф"};
  const columns=[
    ["MIN","МИН","Минуты"],["PTS","О","Очки"],["FG","БИ","Броски с игры"],
    ["3PT","3ОЧК","Трёхочковые"],["FT","ШБ","Штрафные броски"],["REB","ПБ","Подборы"],
    ["AST","ПРД","Передачи"],["STL","ПХ","Перехваты"],["BLK","БЛК","Блок-шоты"],
    ["TO","ПТР","Потери"],["PF","ПФ","Персональные фолы"],["+/-","+/−","Плюс-минус"],
    ["OREB","ПБН","Подборы в нападении"],["DREB","ПБЗ","Подборы в защите"]
  ];
  function sortableHeader([key,short,label],{sort,sortBy}) {
    const th=element("th");
    th.scope="col";
    if (sort?.key===key) th.setAttribute("aria-sort",sort.descending ? "descending" : "ascending");
    const button=element("button","",short);
    button.dataset.key="sort-"+key;
    const next=NBABox.nextSort(sort,key);
    button.title=label+" · "+(!next ? "Вернуть порядок состава" : next.descending ? "По убыванию" : "По возрастанию");
    button.setAttribute("aria-label",label);
    button.onclick=()=>sortBy(key);
    th.append(button);
    return th;
  }
  function playerName(p,{pins,toggle}) {
    const name=element("th");
    name.scope="row";
    const line=element("div","nbaIdentity");
    const pos=positions[p.position] || p.position;
    line.title=[p.jersey && "№ "+p.jersey,p.name,pos,p.starter && "Стартовая пятёрка"].filter(Boolean).join(" · ");
    line.append(pinButton(p,pins,toggle));
    if (p.jersey) line.append(element("small","",p.jersey));
    line.append(element("span","ell",p.name));
    if (pos) line.append(element("small","",pos));
    name.append(line);
    return name;
  }
  function boxscore(team,options) {
    const scroller=element("div","nbaScroll");
    const table=element("table","nbaBox");
    table.setAttribute("aria-label","Бокс-скор "+team.code);
    const head=table.createTHead().insertRow();
    head.append(sortableHeader(["name","Игрок","Игрок"],options));
    for (const column of columns) head.append(sortableHeader(column,options));
    const body=table.createTBody();
    let group;
    for (const p of NBABox.ordered(team.players,options.sort)) {
      const title=p.dnp ? "Не выходили на площадку" : options.sort ? "" : p.starter ? "Стартовая пятёрка" : "Запасные";
      if (title && title!==group) {
        const heading=body.insertRow().insertCell();
        heading.className="nbaGroup";
        heading.colSpan=columns.length+1;
        heading.append(element("span","",title));
        group=title;
      }
      const row=body.insertRow();
      row.append(playerName(p,options));
      if (p.dnp) {
        const dnp=row.insertCell();
        dnp.colSpan=columns.length;
        dnp.textContent="—";
        dnp.className="nbaDNP";
        continue;
      }
      for (const [key] of columns) {
        const cell=row.insertCell();
        cell.textContent=p.stats[key] ?? "–";
        if (key==="PF" && Number(p.stats.PF)>=5) cell.classList.add("warning");
        if (options.changes?.get(p.id)?.has(key)) cell.classList.add("nbaChanged");
      }
    }
    scroller.append(table);
    return scroller;
  }

  function gameFlow(game,players) {
    const nodes=[];
    const analysis=NBAStats.analyze(game.plays);
    if (analysis.points.length>1) {
      nodes.push(leadChart(game,analysis));
      for (const r of analysis.runs.slice(-3).reverse()) {
        const live=r.active && game.state==="in";
        nodes.push(element("p","nbaEvent",(live?"Сейчас":"Рывок")+" · "+game.teams[r.side].code+
          " "+r.points+"–0 · "+period(r.period)+" "+r.clock));
      }
    } else nodes.push(element("p","nbaHint","Ход матча пока недоступен."));
    const foulTrouble=players.filter(p=>Number(p.stats.PF)>=5);
    if (foulTrouble.length) nodes.push(element("p","nbaEvent warning","Фолы · "+
      foulTrouble.map(p=>p.name+" ("+p.stats.PF+")").join(", ")));
    return nodes;
  }

  function render(root,game,options) {
    const {side,pins,toggle,switchTeam}=options;
    const previous=root.querySelector(".nbaScroll");
    const focus=root.contains(document.activeElement) && document.activeElement.dataset.key;
    const panel=root.parentElement,top=panel.scrollTop;
    const nodes=[];
    const board=element("div","nbaScore");
    for (const [i,t] of game.teams.entries()) {
      if (i) board.append(element("span","",status(game)));
      const block=element("div",i ? "home" : "away");
      block.append(element("b","",t.code),element("strong","",t.score ?? "–"));
      board.append(block);
    }
    nodes.push(board);
    if (game.state==="pre") {
      nodes.push(element("p","nbaHint","Матч ещё не начался. Статистика появится после начала игры."));
      root.replaceChildren(...nodes);
      return;
    }
    const players=game.teams.flatMap(t=>t.players);
    for (const id of pins) {
      const player=players.find(p=>p.id===id);
      if (player) nodes.push(playerCard(player,pins,toggle));
    }
    const header=element("div","nbaTeam");
    const labels=game.teams.map(t=>franchises[t.code] || t.code);
    labels.push("Ход матча");
    for (const [i,label] of labels.entries()) {
      const button=element("button","",label);
      button.setAttribute("aria-pressed",side===i);
      button.dataset.key="team-"+i;
      button.onclick=()=>switchTeam(i);
      header.append(button);
    }
    nodes.push(header);
    if (side===2) nodes.push(...gameFlow(game,players));
    else if (game.teams[side].players.length) {
      nodes.push(boxscore(game.teams[side],options),
        element("p","nbaHint","Нажмите заголовок для сортировки или ☆, чтобы закрепить игрока."));
    } else nodes.push(element("p","nbaHint","У ESPN пока нет статистики игроков."));
    const left=previous?.scrollLeft || 0,offset=previous?.scrollTop || 0;
    root.replaceChildren(...nodes);
    const scroll=root.querySelector(".nbaScroll");
    if (scroll) {
      scroll.scrollLeft=left;
      scroll.dataset.view=[side,options.sort?.key,options.sort?.descending].join("/");
      if (previous?.dataset.view===scroll.dataset.view) scroll.scrollTop=offset;
    }
    if (focus) [...root.querySelectorAll("button")].find(b=>b.dataset.key===focus)?.focus({preventScroll:true});
    panel.scrollTop=top;
  }
  return {render,status};
})();
