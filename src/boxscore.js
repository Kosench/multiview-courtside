"use strict";

const NBABox=(()=>{
  function nextSort(sort,key) {
    const firstDescending=key!=="name";
    if (sort?.key!==key) return {key,descending:firstDescending};
    if (sort.descending!==firstDescending) return null;
    return {key,descending:!sort.descending};
  }

  function metric(player,key) {
    const raw=player.stats[key]?.trim();
    if (!raw) return null;
    if (key==="MIN" && /^\d+:\d\d$/.test(raw)) {
      const [m,s]=raw.split(":").map(Number);
      return [m+s/60,0];
    }
    if (/^\d+[-–]\d+$/.test(raw)) return raw.split(/[-–]/).map(Number);
    const value=Number(raw.replace("−","-"));
    return Number.isFinite(value) ? [value,0] : null;
  }
  function ordered(players,sort) {
    return [...players].sort((a,b)=>{
      if (!!a.dnp!==!!b.dnp) return a.dnp ? 1 : -1;
      if (!sort) return Number(!!b.starter)-Number(!!a.starter);
      const sign=sort.descending ? -1 : 1;
      if (sort.key==="name") return sign*a.name.localeCompare(b.name);
      const x=metric(a,sort.key),y=metric(b,sort.key);
      if (!x || !y) return Number(!x)-Number(!y);
      return sign*(x[0]-y[0] || x[1]-y[1]);
    });
  }

  function changedStats(previous,players) {
    const old=new Map(previous.map(p=>[p.id,p.stats]));
    const changes=new Map();
    for (const {id,stats} of players) {
      const before=old.get(id);
      if (!before) continue;
      const keys=Object.keys(stats).filter(key=>before[key]!=null && before[key]!==stats[key]);
      if (keys.length) changes.set(id,new Set(keys));
    }
    return changes;
  }
  return {ordered,nextSort,changedStats};
})();
if (typeof module!=="undefined") module.exports=NBABox;
