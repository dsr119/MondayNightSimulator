// Actual-season statistics and All-Play for the Monday handicap league.
// Reads recorded results only: never simulations, history (except the explicit
// historical-season view) or the projection model.
import {sum,mean,scoreMatch,standings} from './engine.js';

export const STATS_VERSION='monday-stats-1.0.0';
export const GAME_MILESTONES=[200,225,250,275,300];
// Scratch series milestones sized for a handicap league (Thursday uses 600–750).
export const SERIES_MILESTONES=[550,600,650,700];
export const RATING_WEIGHTS={average:.45,consistency:.20,highGame:.10,highSeries:.10,lowGame:.10,aboveRate:.05};
export const STATS_FORMULAS={
 seriesLeaders:'Current season only. Each week, the bowler with the highest actual three-game scratch series among their team’s five positions gets one "team" count, and the highest across both teams in the match (the lane pair) gets one "pair" count. Ties all count. Blind and vacancy games cannot win; a bowler needs three actual games that night. Bye weeks award the team count only.',
 rating:'Qualified-league midrank percentiles (ties share a percentile; one bowler = 50; unavailable series component = 50). Weighted score = 45% average + 20% consistency + 10% high game + 10% high three-game series + 10% low game + 5% share of games strictly above own average. Final rating = 50 + games/(games+18) × (weighted score − 50). Category filters do not change league percentiles. Scratch scores only. Descriptive, not a forecast.',
 consistency:'Sample standard deviation; lower is better. For the rating only, variance is stabilized: ((games−1) × player variance + 12 × pooled variance)/(games−1+12). No standard deviation for fewer than two games.',
 improvement:'Average minus recorded entering average. Missing entering averages stay unavailable.',
 trends:'Last 3/5 weeks use the last 3/5 completed league weeks, not the last appearances. Hot/cold = last-3-week average minus period average. Rolling three-game average spans consecutive actual games. 200+ streaks count consecutive actual games; missed weeks do not break them.',
 series:'Only nights with three actual games count toward series records and series milestones. Partial nights (a blind for one or two games) still count their actual games.',
 categories:'A/B/C are assigned from entering averages: every rostered bowler (team members, not floating subs) is ranked by entering average and split into three groups as equal as possible. Individual bowlers can be changed on their stats card.',
 allPlay:'Each complete week replays every team’s actual lineup against every other team’s actual lineup, position by position, with the handicaps used that night: 1 point per individual game, 4 per team game, 3 for series (30 per virtual match). Ties split. Blind-versus-blind positions award nobody. Win/loss/tie compares points with 15.',
 luck:'Expected points = that week’s All-Play points divided by the number of virtual opponents. Schedule luck = actual points − expected points. Positive means a favorable schedule. Bye weeks use the points actually earned against the bye targets. Standing difference = actual rank − All-Play rank.',
 scheduleStrength:'Mean season All-Play point percentage of the actual opponents faced, counting each meeting (byes skipped). Higher means a harder schedule.',
 eligibility:'Default minimum is 1 game through two completed weeks and 9 after. Historical default is 9.'
};

const realResults=state=>(state.results||[]).filter(r=>Number.isInteger(r.week)&&r.actual!==false).slice().sort((a,b)=>a.week-b.week);
export const lastRecordedWeek=state=>Math.max(0,...realResults(state).map(r=>r.week));
export function defaultMinimum(state,source='current'){return source==='current'?(lastRecordedWeek(state)>=3?9:1):9;}
export function seasonOf(date){const m=String(date||'').match(/^(\d{4})-(\d{2})/);if(!m)return null;const y=+m[1];return +m[2]>=8?`${y}-${y+1}`:`${y-1}-${y}`;}
export function historySeasons(state){return [...new Set(state.bowlers.flatMap(b=>(b.history||[]).map(h=>h.season||seasonOf(h.date)).filter(s=>s&&s!==state.season)))].sort().reverse();}

// One session per bowler per week, actual games only.
export function currentSessions(state,id){
 const out=[];
 for(const r of realResults(state))for(const m of r.matches)for(const p of m.players){
  if(p.bowlerId!==id)continue;
  const scores=p.scores.filter((g,i)=>p.types[i]==='actual');
  if(scores.length)out.push({week:r.week,team:p.team,scores,series:sum(scores)});
 }
 return out;
}
export function historicalSessions(b,season){
 return (b.history||[]).filter(h=>(h.season||seasonOf(h.date))===season&&Array.isArray(h.scores)&&h.scores.length&&h.scores.every(x=>Number.isInteger(x)&&x>=0&&x<=300))
  .map(h=>({date:h.date,week:Number.isInteger(h.week)?h.week:null,scores:h.scores.slice()})).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
}
const variance=s=>s.length>1?sum(s.map(v=>(v-mean(s))**2))/(s.length-1):null;
const maxOrNull=a=>a.length?Math.max(...a):null;
export function categoryOf(state,id){const c=state.categories?.[id];return ['A','B','C'].includes(c)?c:'Unassigned';}
export function summarizeSessions(state,b,sessions,lastWeek){
 const games=sessions.flatMap(s=>s.scores),n=games.length,average=n?mean(games):null,sorted=games.slice().sort((a,b)=>a-b);
 const series=sessions.filter(s=>s.scores.length===3).map(s=>sum(s.scores));
 const recent=k=>sessions.filter(s=>Number.isInteger(s.week)&&s.week>lastWeek-k&&s.week<=lastWeek).flatMap(s=>s.scores);
 const recent3=recent(3),recent5=recent(5),last3=recent3.length?mean(recent3):null,last5=recent5.length?mean(recent5):null;
 let bestRolling3=null,streak=0,longest200=0;
 for(let i=0;i<n;i++){streak=games[i]>=200?streak+1:0;longest200=Math.max(longest200,streak);if(i>=2)bestRolling3=Math.max(bestRolling3??0,mean(games.slice(i-2,i+1)));}
 const weekly=new Map();for(const s of sessions){if(!Number.isInteger(s.week))continue;const a=weekly.get(s.week)||[];a.push(...s.scores);weekly.set(s.week,a);}
 const gains=[...weekly].filter(([w])=>weekly.has(w-1)).map(([w,g])=>mean(g)-mean(weekly.get(w-1)));
 const entering=Number.isFinite(b.entering)?b.entering:null,improvement=average!==null&&entering!==null?average-entering:null;
 const v=variance(games),above=n?games.filter(g=>g>average).length:0;
 return {id:b.id,name:b.name,sex:b.sex||null,category:categoryOf(state,b.id),team:b.team||0,entering,games:n,totalPins:sum(games),average,improvement,improvementPct:improvement!==null&&entering>0?improvement/entering*100:null,
  highGame:maxOrNull(games),lowGame:n?Math.min(...games):null,highSeries:maxOrNull(series),lowSeries:series.length?Math.min(...series):null,averageSeries:series.length?mean(series):null,seriesCount:series.length,variance:v,sd:v===null?null:Math.sqrt(v),median:n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null,
  last3,last5,last3Games:recent3.length,last5Games:recent5.length,trend:last3===null?null:last3-average,biggestGain:maxOrNull(gains),bestRolling3,longest200,above,aboveRate:n?above/n:0,
  ...Object.fromEntries(GAME_MILESTONES.map(t=>['g'+t,games.filter(g=>g>=t).length])),...Object.fromEntries(SERIES_MILESTONES.map(t=>['s'+t,series.filter(g=>g>=t).length])),sessions};
}

// A/B/C by entering-average thirds of rostered bowlers. Stored outside bowlers so
// category edits never invalidate forecasts.
export function rosteredIds(state){return [...new Set([...state.teams.flatMap(t=>t.players),...state.bowlers.filter(b=>b.team>0).map(b=>b.id)])].filter(id=>{const b=state.bowlers.find(b=>b.id===id);return b&&!b.vacancy;});}
export function assignEnteringCategories(state){
 const method='monday-entering-thirds-v1',ids=rosteredIds(state),rosterKey=ids.slice().sort().join('|');
 if(state.categoryAssignment?.method===method&&state.categoryAssignment.rosterKey===rosterKey)return false;
 const players=ids.map(id=>state.bowlers.find(b=>b.id===id)).filter(b=>Number.isFinite(b.entering));
 players.sort((a,b)=>b.entering-a.entering||a.name.localeCompare(b.name,'en')||a.id.localeCompare(b.id));
 const categories={...(state.categories||{})};
 players.forEach((b,i)=>{categories[b.id]=['A','B','C'][Math.floor(i*3/players.length)];});
 state.categories=categories;
 state.categoryAssignment={method,rosterKey,counts:['A','B','C'].map(c=>players.filter(b=>categories[b.id]===c).length),skipped:ids.length-players.length};
 return true;
}
export function categoryReadiness(state){const ids=rosteredIds(state),missing=ids.filter(id=>categoryOf(state,id)==='Unassigned');return {ready:ids.length>0&&!missing.length,count:ids.length,missing};}

export function percentile(values,value,lower=false){if(values.length<=1)return 50;const less=values.filter(x=>x<value).length,equal=values.filter(x=>x===value).length;const p=100*(less+(equal-1)/2)/(values.length-1);return lower?100-p:p;}

function addSeriesLeaderCounts(state,bowlers){
 const byId=new Map(bowlers.map(b=>[b.id,b]));
 for(const b of bowlers){b.teamSeriesLeads=0;b.pairSeriesLeads=0;}
 const award=(rows,key)=>{if(!rows.length)return;const high=Math.max(...rows.map(r=>r.series));for(const r of rows)if(r.series===high&&byId.has(r.id))byId.get(r.id)[key]++;};
 for(const r of realResults(state))for(const m of r.matches){
  const full=team=>m.players.filter(p=>p.team===team&&p.types.every(t=>t==='actual')).map(p=>({id:p.bowlerId,series:sum(p.scores)}));
  const a=full(m.teamA),b=m.teamB?full(m.teamB):[];
  award(a,'teamSeriesLeads');if(m.teamB){award(b,'teamSeriesLeads');award([...a,...b],'pairSeriesLeads');}
 }
}
export function calculateStats(state,{source='current',minimum,category='all'}={}){
 minimum=Number.isFinite(Number(minimum))&&Number(minimum)>0?Math.floor(Number(minimum)):defaultMinimum(state,source);
 const sessions=state.bowlers.map(b=>source==='current'?currentSessions(state,b.id):historicalSessions(b,source));
 const lastWeek=source==='current'?lastRecordedWeek(state):Math.max(0,...sessions.flatMap(s=>s.map(h=>h.week||0)));
 const bowlers=state.bowlers.map((b,i)=>summarizeSessions(state,b,sessions[i],lastWeek));
 if(source==='current')addSeriesLeaderCounts(state,bowlers);else for(const b of bowlers){b.teamSeriesLeads=null;b.pairSeriesLeads=null;}
 const qualified=bowlers.filter(b=>b.games>=minimum),degrees=sum(qualified.map(b=>Math.max(0,b.games-1)));
 const pooled=degrees?sum(qualified.map(b=>(b.variance??0)*Math.max(0,b.games-1)))/degrees:900;
 for(const b of qualified)b.stabilizedSD=Math.sqrt(((b.games-1)*(b.variance??0)+12*pooled)/(b.games-1+12));
 const raw=(b,k)=>k==='consistency'?b.stabilizedSD:b[k];
 for(const b of qualified){
  b.components=Object.fromEntries(Object.keys(RATING_WEIGHTS).map(k=>[k,raw(b,k)==null?50:percentile(qualified.map(x=>raw(x,k)).filter(x=>x!=null),raw(b,k),k==='consistency')]));
  b.weightedRating=sum(Object.entries(RATING_WEIGHTS).map(([k,w])=>b.components[k]*w));b.reliability=b.games/(b.games+18);b.rating=50+b.reliability*(b.weightedRating-50);
 }
 const categories=categoryReadiness(state);
 const shown=qualified.filter(b=>category==='all'||b.category===category);
 return {version:STATS_VERSION,source,minimum,category,categories,lastWeek,pooledVariance:pooled,bowlers,qualified:shown,qualifiedLeagueCount:qualified.length,excluded:bowlers.filter(b=>b.games>0&&b.games<minimum).length};
}

// Points each lineup position earned in a recorded match (individual points only).
export function individualPoints(m){
 const out=new Map(),rows=n=>m.players.filter(p=>p.team===n).sort((a,b)=>a.slot-b.slot),a=rows(m.teamA),b=m.teamB?rows(m.teamB):[];
 for(const p of [...a,...b])out.set(p.team+'|'+p.slot,0);
 for(let g=0;g<3;g++)for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i],xa=x.scores[g]+x.handicap;
  if(!m.teamB){if(x.types[g]==='actual'&&x.scores[g]>=x.average-10)out.set(x.team+'|'+x.slot,out.get(x.team+'|'+x.slot)+1);continue;}
  const ya=y.scores[g]+y.handicap,xb=x.types[g]!=='actual',yb=y.types[g]!=='actual',kx=x.team+'|'+x.slot,ky=y.team+'|'+y.slot;
  if(xb&&yb)continue;
  if(xb){if(ya>xa)out.set(ky,out.get(ky)+1);}else if(yb){if(xa>ya)out.set(kx,out.get(kx)+1);}
  else if(xa===ya){out.set(kx,out.get(kx)+.5);out.set(ky,out.get(ky)+.5);}else if(xa>ya)out.set(kx,out.get(kx)+1);else out.set(ky,out.get(ky)+1);
 }
 return out;
}

// Replays two actual lineups against each other under the 30-point rules.
export function replayLineups(a,b){
 const pts=[0,0],games=[];
 for(let g=0;g<3;g++){
  for(let i=0;i<5;i++){
   const x=a[i],y=b[i],xa=x.scores[g]+x.handicap,ya=y.scores[g]+y.handicap,xb=x.types[g]!=='actual',yb=y.types[g]!=='actual';
   if(xb&&yb)continue;
   if(xb){if(ya>xa)pts[1]++;}else if(yb){if(xa>ya)pts[0]++;}else if(xa===ya){pts[0]+=.5;pts[1]+=.5;}else pts[xa>ya?0:1]++;
  }
  const ta=sum(a.map(p=>p.scores[g]+p.handicap)),tb=sum(b.map(p=>p.scores[g]+p.handicap));
  if(ta===tb){pts[0]+=2;pts[1]+=2;}else pts[ta>tb?0:1]+=4;
  games.push([ta,tb]);
 }
 const sa=sum(games.map(g=>g[0])),sb=sum(games.map(g=>g[1]));
 if(sa===sb){pts[0]+=1.5;pts[1]+=1.5;}else pts[sa>sb?0:1]+=3;
 return {points:pts,games,series:[sa,sb]};
}

const record=()=>({w:0,l:0,t:0}),count=r=>r.w+r.l+r.t;
const outcome=(r,a,b)=>r[a>b?'w':a<b?'l':'t']++;
function rank(rows){const sorted=rows.slice().sort((a,b)=>(b.pointPct??-1)-(a.pointPct??-1)||b.points-a.points||a.number-b.number);for(let i=0;i<sorted.length;i++)sorted[i].rank=i&&sorted[i].pointPct===sorted[i-1].pointPct&&sorted[i].points===sorted[i-1].points?sorted[i-1].rank:i+1;return sorted;}
const teamRow=t=>({number:t.number,name:t.name,record:record(),gameRecords:[record(),record(),record()],seriesRecord:record(),points:0,maxPoints:0,pointPct:null,actualPoints:0,expectedPoints:0,scheduleLuck:0,weeks:0});

// Lineups each team actually bowled in a week, with the points they earned.
export function weekLineups(result){
 const out=new Map();
 for(const m of result.matches){
  const s=scoreMatch(m);
  [m.teamA,m.teamB].forEach((n,i)=>{if(!n)return;out.set(n,{number:n,rows:m.players.filter(p=>p.team===n).sort((a,b)=>a.slot-b.slot),actualPoints:s.points[i],opponentPoints:i?s.points[0]:(m.teamB?s.points[1]:null),opponent:i?m.teamA:m.teamB,scratch:sum(s.scratch[i]),handicapSeries:sum(s.adjusted[i])});});
 }
 return out;
}
export function calculateAllPlay(state){
 const issues=[],weeks=[],eligible=[],known=new Set(state.teams.map(t=>t.number));
 for(const r of realResults(state)){
  let lineups;try{lineups=weekLineups(r);}catch(e){issues.push(`Week ${r.week}: ${e.message} Week excluded.`);continue;}
  if(lineups.size!==known.size||![...known].every(n=>lineups.get(n)?.rows.length===5)){issues.push(`Week ${r.week}: not every team has a complete lineup; week excluded.`);continue;}
  const rows=state.teams.map(teamRow),map=new Map(rows.map(t=>[t.number,t])),comparisons=[];
  for(const t of rows){const l=lineups.get(t.number);Object.assign(t,{opponent:l.opponent,actualPoints:l.actualPoints,opponentPoints:l.opponentPoints,scratch:l.scratch,handicapSeries:l.handicapSeries,weeks:1});}
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
   const a=rows[i],b=rows[j],x=replayLineups(lineups.get(a.number).rows,lineups.get(b.number).rows);
   comparisons.push({teamA:a.number,teamB:b.number,a:x.points[0],b:x.points[1]});
   [a,b].forEach((t,k)=>{t.points+=x.points[k];outcome(t.record,x.points[k],15);for(let g=0;g<3;g++)outcome(t.gameRecords[g],x.games[g][k],x.games[g][1-k]);outcome(t.seriesRecord,x.series[k],x.series[1-k]);});
  }
  for(const t of rows){t.opponents=rows.length-1;t.maxPoints=t.opponents*30;t.pointPct=t.maxPoints?t.points/t.maxPoints:null;t.expectedPoints=t.opponents?t.points/t.opponents:0;t.scheduleLuck=t.actualPoints-t.expectedPoints;}
  weeks.push({week:r.week,teams:rank(rows),comparisons});eligible.push(r);
 }
 const rows=state.teams.map(teamRow),map=new Map(rows.map(t=>[t.number,t]));
 for(const w of weeks)for(const t of w.teams){const row=map.get(t.number);for(const k of ['points','maxPoints','actualPoints','expectedPoints','weeks'])row[k]+=t[k];for(const k of ['w','l','t']){row.record[k]+=t.record[k];row.seriesRecord[k]+=t.seriesRecord[k];for(let g=0;g<3;g++)row.gameRecords[g][k]+=t.gameRecords[g][k];}}
 const actual=standings({...state,results:eligible});
 for(const t of rows){t.pointPct=t.maxPoints?t.points/t.maxPoints:null;t.actualRank=weeks.length?actual.findIndex(a=>a.number===t.number)+1:null;t.scheduleLuck=t.actualPoints-t.expectedPoints;}
 const ranked=rank(rows);
 for(const t of ranked){if(!weeks.length)t.rank=null;t.standingDifference=t.actualRank==null?null:t.actualRank-t.rank;const opp=weeks.map(w=>w.teams.find(r=>r.number===t.number).opponent).filter(Boolean).map(n=>map.get(n)?.pointPct).filter(p=>p!=null);t.scheduleStrength=opp.length?mean(opp):null;}
 return {version:STATS_VERSION,weeks,teams:ranked,issues,eligibleWeeks:weeks.map(w=>w.week)};
}

export function analyticsChecks(state,stats=calculateStats(state),allPlay=calculateAllPlay(state)){
 const checks=[],check=(name,pass,detail)=>checks.push({name,pass:!!pass,detail}),close=(a,b)=>Math.abs(a-b)<1e-7;
 check('All-Play eligible weeks',!allPlay.issues.length,allPlay.issues.join(' ')||'Every recorded week has complete lineups.');
 for(const w of allPlay.weeks){
  const n=w.teams.length-1;
  check(`All-Play Week ${w.week} coverage`,w.teams.every(t=>count(t.record)===n&&t.gameRecords.every(r=>count(r)===n)&&count(t.seriesRecord)===n),'Each team meets every other team once.');
  check(`All-Play Week ${w.week} points`,w.comparisons.every(c=>c.a>=0&&c.b>=0&&c.a+c.b<=30+1e-9)&&close(sum(w.teams.map(t=>t.points)),sum(w.comparisons.map(c=>c.a+c.b))),'Each virtual match awards at most 30 points; team totals equal the matches.');
 }
 // The replay must reproduce the real result when two teams actually met.
 let replayOk=true;
 for(const r of realResults(state))for(const m of r.matches){if(!m.teamB)continue;try{const s=scoreMatch(m),side=n=>m.players.filter(p=>p.team===n).sort((a,b)=>a.slot-b.slot),x=replayLineups(side(m.teamA),side(m.teamB));if(!close(x.points[0],s.points[0])||!close(x.points[1],s.points[1]))replayOk=false;}catch{replayOk=false;}}
 check('All-Play replay matches real matches',replayOk,'Replaying each real matchup reproduces its official points.');
 check('All-Play season rollup',allPlay.teams.every(t=>{const weekly=allPlay.weeks.map(w=>w.teams.find(r=>r.number===t.number));return close(t.points,sum(weekly.map(r=>r.points)))&&close(t.expectedPoints,sum(weekly.map(r=>r.expectedPoints)))&&['w','l','t'].every(k=>t.record[k]===sum(weekly.map(r=>r.record[k])));}),'Season totals equal weekly totals.');
 const actualCount=id=>realResults(state).flatMap(r=>r.matches.flatMap(m=>m.players.filter(p=>p.bowlerId===id).flatMap(p=>p.scores.filter((g,i)=>p.types[i]==='actual')))).length;
 check('Stats actual-game totals',stats.source!=='current'||stats.bowlers.every(b=>b.games===actualCount(b.id)),'Only actual games count; blind and vacancy games do not.');
 const altered={...state,bowlers:state.bowlers.map(b=>({...b,history:[{date:'2000-01-01',scores:[300,300,300]}],entering:300}))},again=calculateStats(altered);
 check('Stats isolated from history and model',stats.source!=='current'||stats.bowlers.every(b=>{const a=again.bowlers.find(x=>x.id===b.id);return ['games','totalPins','average','highGame','lowGame','highSeries'].every(k=>a[k]===b[k]);}),'Changing history or entering averages cannot change actual scoring stats.');
 check('Stats minimum games',stats.qualified.every(b=>b.games>=stats.minimum),'Displayed leaders meet the minimum.');
 check('Stats rating bounds',stats.qualified.every(b=>Number.isFinite(b.rating)&&b.rating>=0&&b.rating<=100),'Ratings lie in 0–100.');
 return checks;
}
