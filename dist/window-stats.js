// "Last X weeks": results for a stretch of recorded weeks, scored with Monday rules.
// Recorded results only. Team numbers use official lineups (blinds included);
// bowler numbers use actual games only, like the Stats page.
import {sum,mean,scoreMatch} from './engine.js';
import {individualPoints,calculateAllPlay,categoryOf,rosteredIds} from './analytics.js';

const maxOrNull=a=>a.length?Math.max(...a):null;
const recorded=state=>(state.results||[]).filter(r=>Number.isInteger(r.week)&&r.actual!==false).slice().sort((a,b)=>a.week-b.week);

export function windowRange(state,{weeks=4,through=null}={}){
 const last=Math.max(0,...recorded(state).map(r=>r.week));
 if(!last)return {start:0,end:0,weeks:0,last};
 const end=Math.max(1,Math.min(last,Number.isInteger(Number(through))&&Number(through)>0?Number(through):last));
 const size=Math.max(1,Math.min(end,Number.isInteger(Number(weeks))&&Number(weeks)>0?Number(weeks):end));
 return {start:end-size+1,end,weeks:size,last};
}
function rankRows(rows){
 const sorted=rows.slice().sort((a,b)=>b.points-a.points||(b.average??0)-(a.average??0)||a.number-b.number);
 sorted.forEach((r,i)=>{r.rank=i+1;});return sorted;
}
export function calculateWindow(state,options={}){
 const range=windowRange(state,options),results=recorded(state).filter(r=>r.week<=range.end),inWindow=r=>r.week>=range.start&&r.week<=range.end;
 const weeks=results.filter(inWindow).map(r=>({week:r.week}));
 const teamName=n=>n===0?'Bye':state.teams.find(t=>t.number===n)?.name||'Team '+n;
 const regulars=new Set(rosteredIds(state)),bowlerById=new Map(state.bowlers.map(b=>[b.id,b]));
 const blank=n=>({number:n,name:teamName(n),points:0,weeksPlayed:0,w:0,l:0,t:0,teamGamesWon:0,seriesWon:0,individualPoints:0,pins:0,games:0,handicapPins:0,highGame:null,highSeries:null,highHandicapSeries:null,weekly:{},bestWeek:null,worstWeek:null});
 const win=new Map(state.teams.map(t=>[t.number,blank(t.number)])),season=new Map(state.teams.map(t=>[t.number,blank(t.number)])),before=new Map(state.teams.map(t=>[t.number,{pins:0,games:0}]));
 const teamGames=[],teamSeries=[],bowlerGames=[],bowlerSeries=[],sessions=new Map();
 for(const r of results){
  const inside=inWindow(r);
  for(const m of r.matches){
   const s=scoreMatch(m),indiv=individualPoints(m);
   [m.teamA,m.teamB].forEach((n,i)=>{
    if(!n)return;
    const mine=s.scratch[i],series=sum(mine),hcp=sum(s.adjusted[i]),p=s.points[i],opp=i?m.teamA:m.teamB,op=opp?s.points[1-i]:null;
    const st=season.get(n);st.points+=p;st.pins+=series;st.games+=3;
    if(!inside){const b=before.get(n);b.pins+=series;b.games+=3;return;}
    const t=win.get(n);
    t.points+=p;t.weeksPlayed++;t.pins+=series;t.handicapPins+=hcp;t.games+=3;
    if(p>15)t.w++;else if(p<15)t.l++;else t.t++;
    // Team game points are 4 per game (2 each on a tie); individual points are the rest.
    const teamGamePts=s.gamePoints.map(gp=>gp[i]);
    let individual=0;for(const x of m.players.filter(x=>x.team===n))individual+=indiv.get(x.team+'|'+x.slot)||0;
    t.individualPoints+=individual;
    const teamOnly=sum(teamGamePts)-individual;t.teamGamesWon+=teamOnly/4;t.seriesWon+=s.series[i]/3;
    t.highGame=Math.max(t.highGame??0,...mine);t.highSeries=Math.max(t.highSeries??0,series);t.highHandicapSeries=Math.max(t.highHandicapSeries??0,hcp);
    t.weekly[r.week]={points:p,opponent:opp,opponentPoints:op,series,handicapSeries:hcp,games:mine.slice()};
    if(!t.bestWeek||p>t.bestWeek.points||(p===t.bestWeek.points&&series>t.bestWeek.series))t.bestWeek={week:r.week,points:p,series};
    if(!t.worstWeek||p<t.worstWeek.points||(p===t.worstWeek.points&&series<t.worstWeek.series))t.worstWeek={week:r.week,points:p,series};
    mine.forEach((score,g)=>teamGames.push({number:n,name:teamName(n),week:r.week,game:g+1,score}));
    teamSeries.push({number:n,name:teamName(n),week:r.week,score:series,handicap:hcp});
   });
   if(!inside)continue;
   for(const p of m.players){
    const scores=p.scores.filter((g,i)=>p.types[i]==='actual');if(!scores.length)continue;
    const list=sessions.get(p.bowlerId)||[],full=scores.length===3,teamPts=s.points[p.team===m.teamA?0:1];
    list.push({week:r.week,team:p.team,scores,series:full?sum(scores):null,teamPoints:teamPts,individualPoints:indiv.get(p.team+'|'+p.slot)||0,individualPossible:p.types.filter(t=>t==='actual').length});
    sessions.set(p.bowlerId,list);
    const name=bowlerById.get(p.bowlerId)?.name||'Unknown bowler';
    p.scores.forEach((score,g)=>{if(p.types[g]==='actual')bowlerGames.push({id:p.bowlerId,name,team:p.team,week:r.week,game:g+1,score});});
    if(full)bowlerSeries.push({id:p.bowlerId,name,team:p.team,week:r.week,score:sum(scores),scores:scores.slice()});
   }
  }
 }
 // All-Play for the window comes from the season All-Play weeks inside it.
 const ap=calculateAllPlay(state);
 for(const w of ap.weeks.filter(w=>w.week>=range.start&&w.week<=range.end))for(const x of w.teams){const t=win.get(x.number);if(!t)continue;t.allPlayPoints=(t.allPlayPoints||0)+x.points;t.allPlayMax=(t.allPlayMax||0)+x.maxPoints;t.expectedPoints=(t.expectedPoints||0)+x.expectedPoints;}
 const seasonRank=new Map(rankRows([...season.values()].map(t=>({...t,average:t.games?t.pins/t.games:0}))).map(t=>[t.number,t.rank]));
 const teams=rankRows([...win.values()].map(t=>{
  const average=t.games?t.pins/t.games:0,b=before.get(t.number),beforeAverage=b.games?b.pins/b.games:null,s=season.get(t.number);
  return {...t,average,pointsPerWeek:t.weeksPlayed?t.points/t.weeksPlayed:null,pointPct:t.weeksPlayed?t.points/(30*t.weeksPlayed):null,
   allPlayPct:t.allPlayMax?t.allPlayPoints/t.allPlayMax:null,luck:t.allPlayMax?t.points-t.expectedPoints:null,
   seasonPoints:s.points,seasonAverage:s.games?s.pins/s.games:null,beforeAverage,averageChange:beforeAverage==null||!t.games?null:average-beforeAverage,seasonRank:seasonRank.get(t.number)};
 }));
 teams.forEach(t=>{t.rankChange=t.seasonRank-t.rank;});
 const seasonGames=new Map(),beforeGames=new Map();
 for(const r of results)for(const m of r.matches)for(const p of m.players){
  const scores=p.scores.filter((g,i)=>p.types[i]==='actual');if(!scores.length)continue;
  (seasonGames.get(p.bowlerId)||seasonGames.set(p.bowlerId,[]).get(p.bowlerId)).push(...scores);
  if(r.week<range.start)(beforeGames.get(p.bowlerId)||beforeGames.set(p.bowlerId,[]).get(p.bowlerId)).push(...scores);
 }
 const bowlers=[...sessions].map(([id,list])=>{
  const b=bowlerById.get(id),games=list.flatMap(s=>s.scores),series=list.filter(s=>s.series!=null).map(s=>s.series),average=mean(games);
  const all=seasonGames.get(id)||[],prior=beforeGames.get(id)||[],priorAverage=prior.length?mean(prior):null,entering=Number.isFinite(b?.entering)?b.entering:null;
  const teamsBowled=[...new Set(list.map(s=>s.team))],sd=games.length>1?Math.sqrt(sum(games.map(g=>(g-average)**2))/(games.length-1)):null;
  const firstHalf=list.slice(0,Math.floor(list.length/2)).flatMap(s=>s.scores),secondHalf=list.slice(Math.ceil(list.length/2)).flatMap(s=>s.scores);
  const ip=sum(list.map(s=>s.individualPoints)),possible=sum(list.map(s=>s.individualPossible));
  const category=categoryOf(state,id);
  return {id,name:b?.name||'Unknown bowler',category:category==='Unassigned'?null:category,substitute:!regulars.has(id),teams:teamsBowled,teamLabel:teamsBowled.map(teamName).join(', '),
   weeks:list.length,games:games.length,pins:sum(games),average,seasonAverage:all.length?mean(all):null,priorAverage,change:priorAverage==null?null:average-priorAverage,entering,vsEntering:entering==null?null:average-entering,
   highGame:maxOrNull(games),lowGame:games.length?Math.min(...games):null,highSeries:maxOrNull(series),lowSeries:series.length?Math.min(...series):null,sd,
   g200:games.filter(g=>g>=200).length,g250:games.filter(g=>g>=250).length,s550:series.filter(s=>s>=550).length,s600:series.filter(s=>s>=600).length,
   individualPoints:ip,individualPct:possible?ip/possible:null,teamPoints:sum(list.map(s=>s.teamPoints)),teamPointsPerWeek:list.length?sum(list.map(s=>s.teamPoints))/list.length:null,
   trend:firstHalf.length&&secondHalf.length?mean(secondHalf)-mean(firstHalf):null,weekly:Object.fromEntries(list.map(s=>[s.week,s]))};
 });
 const top=(rows,k)=>rows.slice().sort((a,b)=>b.score-a.score||a.week-b.week||String(a.name).localeCompare(String(b.name))).slice(0,k);
 const leagueGames=bowlerGames.map(g=>g.score),withGames=teams.filter(t=>t.games);
 return {range:{...range,weeks:weeks.length},weeks,teams,bowlers,
  leaders:{bowlerGames:top(bowlerGames,60),bowlerSeries:top(bowlerSeries,60),teamGames:top(teamGames,5),teamSeries:top(teamSeries,5),teamHandicapSeries:top(teamSeries.map(s=>({...s,score:s.handicap})),5)},
  league:{average:leagueGames.length?mean(leagueGames):null,games:leagueGames.length,g200:leagueGames.filter(g=>g>=200).length,g300:leagueGames.filter(g=>g===300).length,bowlers:bowlers.length,
   teamAverage:withGames.length?sum(withGames.map(t=>t.pins))/sum(withGames.map(t=>t.games)):null}};
}
