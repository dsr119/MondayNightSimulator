import test from 'node:test';import assert from 'node:assert/strict';
import {initialState,scoreMatch,handicap,simulate,profile,sum,applyHandicapRules,isOfficialHandicap,standings,validateWorkspace,LANETALK_HANDICAP,OFFICIAL_HANDICAP,lanetalkAverage,hg} from '../dist/engine.js';
import {calculateStats,calculateAllPlay,analyticsChecks,replayLineups,individualPoints,seasonOf,historySeasons} from '../dist/analytics.js';
import {calculateWindow,windowRange} from '../dist/window-stats.js';
import {unknownScoreIds,resolveScoreIds,importScores} from '../dist/imports.js';
import {historyPreview,mergeHistory,findBowler} from '../dist/history-import.js';

// Eight teams (no bye), team n bowls 150+10n, two weeks played with a sub and a partial blind.
function league(weeks=2){
 const s=initialState();s.rules.assumptionsConfirmed=true;
 for(let n=1;n<=8;n++){const players=[];for(let i=1;i<=5;i++){const id=n+'-'+i;players.push(id);s.bowlers.push({id,name:'Bowler '+n+' '+String.fromCharCode(64+i),entering:150+10*n+i,team:n,history:[]});}s.teams.push({number:n,name:'Team '+n,division:String((n-1)%3+1),players});}
 s.bowlers.push({id:'sub',name:'Sub Person',entering:170,team:0,history:[{date:'2025-10-06',scores:[180,190,200]}]});
 for(let w=1;w<=32;w++)s.schedule.push({week:w,kind:'regular',pairs:[[1,2],[3,4],[5,6],[7,8]],lanes:[]});
 for(let w=1;w<=weeks;w++){
  const row=(team,id,slot,shift=0)=>{const b=s.bowlers.find(b=>b.id===id),g=b.entering+shift+w;return {team,slot,bowlerId:id,average:b.entering,handicap:handicap(b.entering,s.rules),scores:[g,g+5,g-5],types:['actual','actual','actual']};};
  const side=n=>s.teams[n-1].players.map((id,i)=>row(n,w===2&&n===1&&i===4?'sub':id,i+1));
  const matches=[[1,2],[3,4],[5,6],[7,8]].map(([a,b])=>({teamA:a,teamB:b,players:[...side(a),...side(b)]}));
  if(w===2){const p=matches[1].players[0];p.types=['blind','actual','actual'];p.scores[0]=p.average-10;}
  s.results.push({week:w,actual:true,matches});
 }
 return s;
}

test('Replaying a real matchup reproduces its official points',()=>{
 const s=league();
 for(const r of s.results)for(const m of r.matches){const side=n=>m.players.filter(p=>p.team===n).sort((a,b)=>a.slot-b.slot);assert.deepEqual(replayLineups(side(m.teamA),side(m.teamB)).points,scoreMatch(m).points);}
});
test('Individual points add up to the match minus team points',()=>{
 const m=league().results[1].matches[1],s=scoreMatch(m),ip=individualPoints(m),teamPart=i=>sum(s.gamePoints.map(g=>g[i]))-sum([...ip].filter(([k])=>Number(k.split('|')[0])===[m.teamA,m.teamB][i]).map(([,v])=>v));
 for(const i of [0,1])assert.ok([0,2,4,6,8,10,12].includes(teamPart(i)),'team game points are multiples of 2: '+teamPart(i));
});
test('All-Play compares every team, reconciles and passes the checks',()=>{
 const s=league(),ap=calculateAllPlay(s);
 assert.equal(ap.weeks.length,2);assert.deepEqual(ap.issues,[]);
 for(const w of ap.weeks)for(const t of w.teams){assert.equal(t.record.w+t.record.l+t.record.t,7);assert.equal(t.maxPoints,210);}
 // Team 6 bowls the highest scores but handicap evens it out; points stay within 0–30 per virtual match.
 assert.ok(ap.teams.every(t=>t.points>=0&&t.points<=t.maxPoints));
 assert.ok(analyticsChecks(s).every(c=>c.pass),JSON.stringify(analyticsChecks(s).filter(c=>!c.pass)));
});
test('Stats count actual games only, credit the sub, and rate bowlers 0–100',()=>{
 const s=league(),st=calculateStats(s,{minimum:1}),sub=st.bowlers.find(b=>b.id==='sub'),blind=st.bowlers.find(b=>b.id==='3-1');
 assert.equal(sub.games,3);assert.equal(blind.games,5);assert.equal(blind.seriesCount,1);
 assert.ok(st.qualified.every(b=>b.rating>=0&&b.rating<=100));
 assert.ok(st.bowlers.filter(b=>b.games).every(b=>b.teamSeriesLeads!=null));
 assert.equal(sum(st.bowlers.map(b=>b.teamSeriesLeads))>=12,true);
});
test('Head-to-head stats: individual and team points add up to the match',()=>{
 const s=league(),st=calculateStats(s,{minimum:1});
 for(const r of s.results)for(const m of r.matches)for(const n of [m.teamA,m.teamB]){
  const ids=m.players.filter(p=>p.team===n).map(p=>p.bowlerId),wk=b=>b.sessions.find(x=>x.week===r.week);
  const ind=sum(ids.map(id=>wk(st.bowlers.find(b=>b.id===id))?.individualPoints??0)),team=wk(st.bowlers.find(b=>b.id===ids[1])).teamPoints;
  assert.equal(ind+team,scoreMatch(m).points[n===m.teamA?0:1]);
 }
 const b=st.bowlers.find(b=>b.id==='1-1');assert.equal(b.individualPct,b.individualPoints/b.games);assert.equal(b.role,'Regular');
 assert.equal(st.bowlers.find(b=>b.id==='sub').role,'Substitute');
 assert.ok(calculateStats(s,{minimum:1,who:'subs'}).qualified.every(b=>b.role==='Substitute'));
});
test('Handicap rules rescore every recorded week and restore the official handicaps',()=>{
 const s=league();for(const r of s.results)for(const m of r.matches)for(const p of m.players)p.handicap+=1; // official sheets differ from the formula
 const official=JSON.stringify(s.results),before=standings(s).map(t=>t.points);
 assert.equal(handicap(200,{handicapPercent:100,handicapBase:230}),30);assert.equal(handicap(100,{handicapMax:60}),60);assert.equal(handicap(250,{}),0);
 s.rules={...s.rules,handicapPercent:100,handicapBase:230};assert.equal(isOfficialHandicap(s.rules),false);
 applyHandicapRules(s);validateWorkspace(s);
 for(const r of s.results)for(const m of r.matches)for(const p of m.players)assert.equal(p.handicap,handicap(p.average,s.rules));
 assert.notDeepEqual(standings(s).map(t=>t.points),before);
 s.rules={...s.rules,handicapPercent:85,handicapBase:240};applyHandicapRules(s);
 for(const r of s.results)for(const m of r.matches)for(const p of m.players){assert.equal(p.handicap,p.officialHandicap);delete p.officialHandicap;}
 assert.equal(JSON.stringify(s.results),official);
});
test('History seasons come from dates',()=>{
 assert.equal(seasonOf('2025-10-06'),'2025-2026');assert.equal(seasonOf('2026-03-02'),'2025-2026');assert.equal(seasonOf('2026-09-14'),'2026-2027');
 const s=league();assert.deepEqual(historySeasons(s),['2025-2026']);assert.equal(calculateStats(s,{source:'2025-2026',minimum:1}).qualified[0].games,3);
});
test('Last X weeks uses 30-point results and splits team and individual points',()=>{
 const s=league(),w=calculateWindow(s,{weeks:1});
 assert.deepEqual(windowRange(s,{weeks:1}),{start:2,end:2,weeks:1,last:2});
 for(const t of w.teams)assert.ok(Math.abs(t.points-(t.individualPoints+4*t.teamGamesWon+3*t.seriesWon))<1e-9,'points split for team '+t.number);
 assert.equal(sum(w.teams.map(t=>t.points)),sum(s.results[1].matches.map(m=>sum(scoreMatch(m).points))));
 assert.ok(w.bowlers.find(b=>b.id==='sub').substitute);
});
test('Unknown IDs in a weekly CSV can be added as subs or matched',()=>{
 const s=league(1),csv='week,team,opponent,slot,bowler_id,bowler,game1,game2,game3,type1,type2,type3,average,handicap\n'+[[1,2],[3,4],[5,6],[7,8]].flatMap(([a,b])=>[a,b].flatMap(n=>s.teams[n-1].players.map((id,i)=>[2,n,n===a?b:a,i+1,n===1&&i===0?'new-guy':n===2&&i===0?'typo':id,n===1&&i===0?'New Guy':'',180,180,180,'actual','actual','actual',n===1&&i===0?165:'',''].join(',')))).join('\n')+'\n';
 assert.deepEqual(unknownScoreIds(s,csv).map(u=>u.id),['new-guy','typo']);
 assert.throws(()=>resolveScoreIds(s,csv,{'new-guy':'new'}));
 const r=resolveScoreIds(s,csv,{'new-guy':'new',typo:'2-1'}),next=importScores(r.state,r.text);
 assert.equal(next.bowlers.find(b=>b.id==='new-guy').entering,165);assert.equal(next.results.length,2);
 assert.ok(next.results[1].matches[0].players.some(p=>p.bowlerId==='2-1'));
});
test('History sheets: summary rows skipped, series checked, duplicates merged',()=>{
 const rows=[['Week','Date','Gm1','Gm2','Gm3','SS'],[1,'9/15/2025',200,210,220,630],[2,45922,190,190,190,570],['','Totals','','','',''],[3,'2025-09-29',100,100,100,999]];
 const p=historyPreview(rows,'2025-2026','x.xlsx');assert.equal(p.sessions.length,2);assert.equal(p.skipped,1);assert.equal(p.issues.length,1);
 const m=mergeHistory([{date:'2025-09-15',season:'2025-2026',scores:[200,210,220]}],p.sessions);assert.equal(m.history.length,2);assert.deepEqual(m.duplicates,['2025-09-15']);
 const s=league();assert.equal(findBowler(s,'Sub Person History')?.id,'sub');assert.equal(findBowler(s,'Person, Sub')?.id,'sub');
});
test('Forecast reports playoff path, seeds and average finish; model adds form and uncertainty',()=>{
 const s=league(3),p=profile(s,s.bowlers[0]);assert.ok(p.meanSd>3&&p.meanSd<8);assert.ok(p.form!=null&&p.formGames===9);
 const r=simulate(s,40,9);
 assert.ok(Math.abs(sum(r.teams.map(t=>t.playoffs))-8)<1e-9);assert.ok(Math.abs(sum(r.teams.map(t=>t.semis))-4)<1e-9);assert.ok(Math.abs(sum(r.teams.map(t=>t.finals))-2)<1e-9);
 for(let i=0;i<8;i++)assert.ok(Math.abs(sum(r.teams.map(t=>t.seeds[i]))-1)<1e-9);
 assert.ok(Math.abs(sum(r.teams.map(t=>t.rank))-36)<1e-9);assert.ok(r.id);
 assert.deepEqual(simulate(s,40,9).teams,r.teams,'same seed, same answer');
});

test('LaneTalk LHCP: 70% of 220, 0–50, game capped at 250, trimmed average after 20 games',()=>{
 const R={...LANETALK_HANDICAP,rounding:'floor'};
 assert.equal(handicap(150,R),49);assert.equal(handicap(100,R),50);assert.equal(handicap(230,R),0);assert.equal(handicap(200,R),14);
 assert.equal(hg({scores:[240,260,200],handicap:20,cap:250},0),250);assert.equal(hg({scores:[240,260,200],handicap:20,cap:250},1),260);assert.equal(hg({scores:[240,260,200],handicap:20,cap:250},2),220);
 const s=league(7);
 assert.equal(lanetalkAverage(s,'1-1',7,R),null,'18 games is below 20');
 const games=[];for(const r of s.results.filter(r=>r.week<8))for(const m of r.matches)for(const p of m.players)if(p.bowlerId==='1-1')games.push(...p.scores);
 const sorted=games.slice().sort((a,b)=>a-b),kept=sorted.slice(1,-1),t=kept.reduce((a,b)=>a+b,0)/kept.length,bonus=games.slice(-9).filter(g=>g>t&&g>=sorted[1]&&g<=sorted.at(-2));
 assert.equal(lanetalkAverage(s,'1-1',8,R),Math.floor([...kept,...bonus].reduce((a,b)=>a+b,0)/(kept.length+bonus.length)));
 s.rules={...s.rules,...LANETALK_HANDICAP};applyHandicapRules(s);validateWorkspace(s);
 for(const r of s.results)for(const m of r.matches){for(const p of m.players){assert.equal(p.cap,250);assert.ok(p.handicap>=0&&p.handicap<=50);}const side=n=>m.players.filter(p=>p.team===n).sort((a,b)=>a.slot-b.slot);assert.deepEqual(replayLineups(side(m.teamA),side(m.teamB)).points,scoreMatch(m).points);}
 const r=simulate(s,5,3);assert.equal(r.teams.length,8);
 s.rules={...s.rules,...OFFICIAL_HANDICAP};applyHandicapRules(s);assert.ok(s.results.every(r=>r.matches.every(m=>m.players.every(p=>p.cap===undefined&&p.handicap===p.officialHandicap))));
});
