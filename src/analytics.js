"use strict";

const NBAStats=(()=>{
  const categories=["PTS","REB","AST","STL","BLK"];
  const statNames={PTS:"очки",REB:"подборы",AST:"передачи",STL:"перехваты",BLK:"блоки"};
  function triple(stats) {
    return categories.map(key=>[key,Math.max(0,10-(Number(stats[key]) || 0))])
      .sort((a,b)=>a[1]-b[1]).slice(0,3).filter(([,missing])=>missing);
  }
  function periodStart(period) {
    return Math.min(4,period-1)*720+Math.max(0,period-5)*300;
  }
  function elapsed(period,clock) {
    const parts=String(clock).split(":");
    const left=Number(parts.pop())+60*Number(parts[0] || 0);
    return periodStart(period+1)-left;
  }
  // Score differences, not play descriptions, account for free throws and corrections.
  function analyze(plays) {
    const points=[{time:0,lead:0,away:0,home:0}],biggest=[0,0],runs=[];
    let run=null;
    for (const [period,clock,away,home] of plays) {
      const time=elapsed(period,clock),last=points.at(-1);
      if (!Number.isFinite(time) || time<last.time || time<periodStart(period)) continue;
      const a=away-last.away,h=home-last.home;
      if (!a && !h) continue;
      const lead=away-home;
      points.push({time,lead,away,home,period,clock});
      biggest[0]=Math.max(biggest[0],lead);
      biggest[1]=Math.max(biggest[1],-lead);
      const side=a>0 ? 0 : 1;
      const gap=a<0 || h<0 || (a>0 && h>0) || a+h>4;
      if (run && (side!==run.side || gap)) {
        run.active=false;
        run=null;
      }
      // A gap in play-by-play is not evidence of an unanswered run.
      if (gap) continue;
      if (!run) run={id:[side,away,home].join("-"),side,points:0,active:true};
      const before=run.points;
      run.points+=a+h;
      run.period=period;
      run.clock=clock;
      if (before<12 && run.points>=12) runs.push(run);
    }
    return {points,biggest,runs};
  }
  function changes(before,game,pins=[]) {
    if (!before || before.id!==game.id || before.state==="post" || game.state!=="in") return [];
    const messages=[];
    const prior=new Set(analyze(before.plays).runs.map(run=>run.id));
    if (before.plays.length || before.state==="pre") {
      for (const run of analyze(game.plays).runs) {
        if (!prior.has(run.id)) messages.push(game.teams[run.side].code+" · рывок "+run.points+"–0");
      }
    }
    const players=new Map(before.teams.flatMap(t=>t.players.map(p=>[p.id,p.stats])));
    for (const player of game.teams.flatMap(t=>t.players)) {
      const old=players.get(player.id);
      if (!old) continue;
      const fouls=Number(player.stats.PF);
      if (fouls>=5 && Number(old.PF)<fouls) messages.push(player.name+" · "+fouls+" фолов");
      if (pins.includes(player.id) && triple(old).length && !triple(player.stats).length)
        messages.push(player.name+" · трипл-дабл");
    }
    return messages;
  }
  return {triple,statNames,elapsed,periodStart,analyze,changes};
})();
if (typeof module!=="undefined") module.exports=NBAStats;
