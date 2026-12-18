"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const {createNBA,summary}=require("./nba.cjs");
const {analyze,triple,changes}=require("./src/analytics.js");

const gameId="401766128";
function payload(state="post") {
  return {
    header:{id:gameId,competitions:[{
      date:"2025-06-23T00:00Z",status:{type:{state},period:4,displayClock:"2:13"},
      competitors:[{homeAway:"home",team:{abbreviation:"OKC"},score:"103"},
        {homeAway:"away",team:{abbreviation:"IND"},score:"91"}]
    }]},
    boxscore:{players:[{team:{abbreviation:"IND"},statistics:[{
      names:["PF","AST","REB","PTS","FG"],athletes:[
        {athlete:{id:"456",displayName:"Test"},stats:["5","8","12","25","9-13"]}
      ]
    }]}]},
    plays:[{period:{number:1},clock:{displayValue:"11:39"},awayScore:2,homeScore:0,scoringPlay:true}]
  };
}
test("ESPN mapping follows team side and stat names, including a missing lineup",()=>{
  const game=summary(payload(),gameId);
  assert.deepEqual(game.teams.map(t=>t.code),["IND","OKC"]);
  assert.equal(game.teams[0].players[0].stats.PTS,"25");
  assert.equal(game.teams[0].players[0].stats.PF,"5");
  assert.deepEqual(game.teams[1].players,[]);
  assert.deepEqual(game.plays,[[1,"11:39",2,0]]);
  const pre=payload("pre");
  delete pre.boxscore;
  delete pre.plays;
  assert.equal(summary(pre,gameId).teams[0].players.length,0);
  assert.throws(()=>summary({},gameId));
  assert.throws(()=>summary(payload(),"401111111"));
});

test("ESPN lineup includes zero jerseys, positions and bench availability",()=>{
  const data=payload("in");
  const rows=data.boxscore.players[0].statistics[0].athletes;
  rows[0].starter=true;
  Object.assign(rows[0].athlete,{jersey:"00",position:{abbreviation:"G"}});
  rows.push({athlete:{id:"2",displayName:"Bench",jersey:0},didNotPlay:true});
  const [first,second]=summary(data,gameId).teams[0].players;
  assert.deepEqual([first.jersey,first.position,first.starter],["00","G",true]);
  assert.deepEqual([second.jersey,second.position,second.dnp],["0","",true]);
});

test("ESPN web service can serve the same game if the first address is unavailable",async()=>{
  const calls=[];
  const nba=createNBA(async url=>{
    calls.push(url);
    return calls.length===1 ? new Response(null,{status:403}) : Response.json(payload("in"));
  });
  assert.equal((await nba("/nba/games/"+gameId)).state,"in");
  assert.deepEqual(calls.map(url=>new URL(url).hostname),["site.api.espn.com","site.web.api.espn.com"]);
  assert.equal(new URL(calls[0]).search,new URL(calls[1]).search);
});

test("Server restricts remote paths, reuses parallel loads and does not cache failures",async()=>{
  let count=0;
  const nba=createNBA(async url=>{
    assert.equal(url,"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event="+gameId);
    count++;
    return Response.json(payload(),{status:count===1 ? 429 : 200});
  });
  const path="/nba/games/"+gameId;
  for (const bad of ["/nba/games/abc","/nba/games/123456789?url=x","/nba/days/20250231","/nba/https://example.com"]) {
    assert.equal(await nba(bad),null);
  }
  await assert.rejects(nba(path));
  await Promise.all([nba(path),nba(path),nba(path)]);
  assert.equal((await nba(path)).teams[0].code,"IND");
  assert.equal(count,2);
});
test("Day list omits scores",async()=>{
  const nba=createNBA(async url=>{
    assert.ok(url.endsWith("scoreboard?dates=20250622"));
    return Response.json({events:[{id:gameId,competitions:payload().header.competitions}]});
  });
  const [game]=await nba("/nba/days/20250622");
  assert.equal(game.id,gameId);
  assert.deepEqual(game.teams,["IND","OKC"]);
  assert.equal(JSON.stringify(game).includes("103"),false);
});

test("Box score sorts numbers, clocks and shot pairs with missing stats and DNP last",()=>{
  const {ordered,nextSort}=require("./src/boxscore.js");
  const players=[
    {id:1,stats:{PTS:"9",MIN:"10:12",FG:"3-8","+/-":"+2"}},
    {id:2,starter:true,stats:{PTS:"21",MIN:"9:42",FG:"10-18","+/-":"-1"}},
    {id:3,dnp:true,stats:{PTS:"0"}},
    {id:4,stats:{PTS:"0",MIN:"10:06",FG:"3-9","+/-":"-11"}},
    {id:5,stats:{PTS:"–"}}
  ];
  const ids=sort=>ordered(players,sort).map(p=>p.id);
  const desc=nextSort(null,"PTS"),asc=nextSort(desc,"PTS");
  assert.deepEqual(ids(desc),[2,1,4,5,3]);
  assert.deepEqual(ids(asc),[4,1,2,5,3]);
  assert.deepEqual(ids(nextSort(asc,"MIN")),[1,4,2,5,3]);
  assert.deepEqual(ids(nextSort(null,"FG")),[2,4,1,5,3]);
  assert.deepEqual(ids(nextSort(null,"+/-")),[1,2,4,5,3]);
  assert.equal(nextSort(asc,"PTS"),null);
  assert.deepEqual(ids(null),[2,1,4,5,3]);
  assert.deepEqual(players.map(p=>p.id),[1,2,3,4,5]);
});

test("Only a new value for a known player and metric is highlighted",()=>{
  const {changedStats}=require("./src/boxscore.js");
  const old=[{id:"1",stats:{PTS:"2",REB:"2",PF:"0",AST:"0"}},{id:"2",stats:{PTS:"2"}}];
  const fresh=[{id:"2",stats:{PTS:"2"}},{id:"1",stats:{PTS:"4",REB:"1",PF:"0",STL:"1"}}];
  assert.equal(changedStats([],fresh).size,0);
  assert.deepEqual(changedStats(old,fresh),new Map([["1",new Set(["PTS","REB"])]]));
});

test("Lead chart accounts for quarter boundaries, fractions and overtime",()=>{
  const result=analyze([[1,"11:30",2,0],[1,"0.4",2,3],[2,"12:00",2,4],[5,"4:30",4,4]]);
  assert.deepEqual(result.points.map(p=>p.time),[0,30,719.6,720,2910]);
  assert.deepEqual(result.points.map(p=>p.lead),[0,2,-1,-2,0]);
  assert.deepEqual(result.biggest,[2,2]);
});
test("Runs reset on a reply or score correction and duplicates do not inflate them",()=>{
  const run=[[1,"12:00",0,2],[1,"11:00",3,2],[1,"10:00",6,2],[1,"9:00",6,2],
    [1,"8:00",9,2],[1,"7:00",12,2],[1,"6:00",14,2],[1,"5:00",14,4]];
  const data=analyze(run);
  assert.equal(data.runs.length,1);
  assert.equal(data.runs[0].side,0);
  assert.equal(data.runs[0].points,14);
  assert.equal(data.runs[0].active,false);
  assert.equal(analyze(run.slice(0,6)).runs[0].active,true);
  assert.equal(analyze([[1,"10:00",12,5],[1,"9:00",10,5],[1,"8:00",13,5]]).runs.length,0);
});
test("Triple-double progress uses all five positive categories and excludes turnovers",()=>{
  const stats={PTS:"25",REB:"12",AST:"8",BLK:"2",STL:"0",TO:"12"};
  assert.deepEqual(triple(stats),[["AST",2]]);
  assert.deepEqual(triple({...stats,STL:"10"}),[]);
  assert.deepEqual(triple({PTS:"30",AST:"3",REB:"6"}),[["REB",4],["AST",7]]);
});
test("Only new live events produce alerts, including a burst between polls",()=>{
  const game=summary(payload("in"),gameId);
  const old=structuredClone(game);
  old.teams[0].players[0].stats.PF="4";
  game.plays.push([1,"10:00",5,0],[1,"9:00",8,0],[1,"8:00",10,0],[1,"7:00",12,0],[1,"6:00",12,2]);
  assert.equal(changes(null,game).length,0);
  assert.equal(changes(game,game).length,0);
  assert.equal(changes(old,game).length,2);
  assert.equal(changes({...old,state:"post"},{...game,state:"post"}).length,0);
});
