"use strict";

// Only these two ESPN endpoints are used. Player URLs never leave the browser.
const origins=["https://site.api.espn.com","https://site.web.api.espn.com"];
const BASE="/apis/site/v2/sports/basketball/nba/";
const GAME=/^\d{9}$/;
const columns=["MIN","PTS","REB","AST","STL","BLK","PF","FG","3PT","FT","TO","OREB","DREB","+/-"];
function teams(competition) {
  const sides=["away","home"].map(side=>competition.competitors.find(t=>t.homeAway===side));
  if (!sides.every(t=>/^[A-Z0-9]{2,5}$/.test(t?.team?.abbreviation || ""))) throw Error("Missing teams");
  return sides;
}
function state(c) {
  return c.status?.type?.state || "pre";
}
function schedule(data) {
  return data.events.filter(e=>GAME.test(e.id)).map(e=>{
    const c=e.competitions[0];
    return {id:e.id,date:c.date,state:state(c),teams:teams(c).map(t=>t.team.abbreviation)};
  });
}
function players(box,abbreviation) {
  const team=box?.players?.find(t=>t.team.abbreviation===abbreviation);
  const group=team?.statistics?.[0];
  const names=group?.names || group?.labels || [];
  return (group?.athletes || []).filter(p=>p.athlete?.id && p.athlete.displayName).map(p=>{
    const stats={};
    for (const key of columns) {
      const value=p.stats?.[names.indexOf(key)];
      if (value!=null && value!=="") stats[key]=String(value);
    }
    const {id,displayName,jersey,position}=p.athlete;
    return {id:String(id),name:displayName,jersey:String(jersey ?? ""),position:position?.abbreviation || "",
      starter:!!p.starter,dnp:!!p.didNotPlay,stats};
  });
}
function summary(data,id) {
  if (data.header?.id!==id) throw Error("Unexpected game");
  const c=data.header.competitions[0];
  const sides=teams(c).map(({team,score})=>({
    code:team.abbreviation,score:score==null ? null : Number(score),
    players:players(data.boxscore,team.abbreviation)
  }));
  const plays=(data.plays || []).filter(p=>p.scoringPlay && p.period?.number && p.clock?.displayValue &&
    Number.isInteger(p.awayScore) && Number.isInteger(p.homeScore))
    .map(p=>[p.period.number,p.clock.displayValue,p.awayScore,p.homeScore]);
  return {id,teams:sides,state:state(c),date:c.date,period:c.status?.period,
    clock:c.status?.displayClock,plays};
}

function endpoint(path) {
  const day=/^\/nba\/days\/(20\d{6})$/.exec(path)?.[1];
  if (day) {
    const iso=day.slice(0,4)+"-"+day.slice(4,6)+"-"+day.slice(6);
    const date=new Date(iso);
    if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso)) {
      return {url:BASE+"scoreboard?dates="+day,parse:schedule};
    }
  }
  const id=/^\/nba\/games\/(\d{9})$/.exec(path)?.[1];
  if (id) return {url:BASE+"summary?event="+id,parse:data=>summary(data,id)};
}
function createNBA(request=fetch) {
  const cache=new Map(),pending=new Map();
  let preferred=0;
  async function fetchESPN(url) {
    const first=preferred;
    for (const index of [first,1-first]) {
      let response;
      try {
        response=await request(origins[index]+url,{signal:AbortSignal.timeout(6000),redirect:"error"});
        if (response.ok) {
          const data=await response.json();
          preferred=index;
          return data;
        }
      } catch (error) {
        if (index!==first) throw error;
        continue;
      }
      if (response.status!==403 && response.status<500) break;
    }
    throw Error("ESPN unavailable");
  }
  async function load(path,{url,parse}) {
    const result=parse(await fetchESPN(url));
    const ttl=result.state==="post" ? 300000 : result.state==="in" ? 15000 : 45000;
    cache.delete(path);
    if (cache.size>=64) cache.delete(cache.keys().next().value);
    cache.set(path,{result,until:Date.now()+ttl});
    return result;
  }
  return async path=>{
    const target=endpoint(path);
    if (!target) return null;
    const saved=cache.get(path);
    if (saved?.until>Date.now()) return saved.result;
    if (pending.has(path)) return pending.get(path);
    if (pending.size>=12) throw Error("Too many pending requests");
    const task=load(path,target).finally(()=>pending.delete(path));
    pending.set(path,task);
    return task;
  };
}
module.exports={createNBA,summary};
