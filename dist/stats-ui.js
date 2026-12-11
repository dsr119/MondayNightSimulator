import {calculateStats,calculateAllPlay,defaultMinimum,historySeasons,STATS_FORMULAS,GAME_MILESTONES,SERIES_MILESTONES} from './analytics.js';
import {sexLeaders} from './stats.js';

export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const num=(v,d=1)=>v==null||Number.isNaN(v)?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:d});
export const pct=v=>v==null?'—':num(v*100)+'%';
export const signed=v=>v==null?'—':(v>0?'+':'')+num(v);
export const record=r=>`${r.w}-${r.l}-${r.t}`;
export const option=(v,label,current)=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(label)}</option>`;
export const apanel=(title,body,note='')=>`<section class="panel analytics"><div class="panel-head"><h2>${esc(title)}</h2>${note}</div>${body}</section>`;
export const player=b=>`<button class="text-button" data-bowler="${esc(b.id)}">${esc(b.name)}</button>`;
export const team=t=>`<button class="text-button" data-team-link="${t.number}">${esc(t.name)}</button>`;
export const C=(key,label,format=v=>num(v))=>({key,label,format});
export function sortAnalytics(rows,key,dir='desc'){
 const value=v=>v&&typeof v==='object'&&'w' in v?v.w+.5*v.t:v;
 return rows.slice().sort((a,b)=>{const x=value(a[key]),y=value(b[key]);if(x==null)return y==null?0:1;if(y==null)return -1;const c=typeof x==='string'?x.localeCompare(y):x-y;return (dir==='asc'?c:-c)||(a.name||'').localeCompare(b.name||'');});
}
export function table(id,columns,rows,settings,defaultKey,defaultDir='desc'){
 const sort=settings.sorts?.[id]||{key:defaultKey,dir:defaultDir};
 return `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(id.replaceAll('-',' '))}"><table><thead><tr>${columns.map(c=>`<th scope="col" ${sort.key===c.key?`aria-sort="${sort.dir==='asc'?'ascending':'descending'}"`:''}><button class="sort-button" data-analytics-table="${esc(id)}" data-analytics-sort="${c.key}" data-default-direction="${c.defaultDir||'desc'}">${esc(c.label)}${sort.key===c.key?(sort.dir==='asc'?' ↑':' ↓'):''}</button></th>`).join('')}</tr></thead><tbody>${sortAnalytics(rows,sort.key,sort.dir).map(row=>`<tr>${columns.map(c=>`<td>${c.format(row[c.key],row)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${columns.length}" class="empty">No qualifying results for these filters.</td></tr>`}</tbody></table></div>`;
}
const base=[C('name','Bowler',(_,b)=>player(b)),C('role','Role',esc),C('games','Games')];
const performance=[C('ratingRank','Rank'),...base,C('average','Average'),C('highGame','High game'),C('highSeries','High series'),C('lowGame','Low game'),C('sd','Std. deviation'),C('rating','Best Bowler Rating')];
performance[0].defaultDir='asc';
function withRanks(rows,key){let last=null,rank=0;return sortAnalytics(rows,key,'desc').map((b,i)=>{if(b[key]!==last)rank=i+1;last=b[key];return {...b,ratingRank:b[key]==null?null:rank};});}
function cards(rows,items){return `<div class="metrics">${items.map(([key,label,lower=false])=>{const leader=sortAnalytics(rows.filter(b=>b[key]!=null),key,lower?'asc':'desc')[0];const tied=leader?rows.filter(b=>b[key]===leader[key]).length:0;return `<div class="metric"><div class="label">${esc(label)}</div><div class="value">${leader?(/Pct$|Rate$/.test(key)?pct(leader[key]):num(leader[key])):'—'}</div><div class="foot">${leader?player(leader)+(tied>1?` · ${tied}-way tie`:''):'No qualifying scores'}</div></div>`;}).join('')}</div>`;}
function formulas(keys){return `<details class="panel-body stats-formulas"><summary>Formulas and data rules</summary>${keys.map(k=>`<p><strong>${esc(k)}:</strong> ${esc(STATS_FORMULAS[k])}</p>`).join('')}</details>`;}
const statKeys=['headToHead','rating','consistency','improvement','trends','series','seriesLeaders','eligibility'];

function sexPanels(state){
 const male=sexLeaders(state,'male'),female=sexLeaders(state,'female');
 const cell=(r,key,d=2)=>r?player(r)+'<div class="fine muted">'+num(r[key],d)+'</div>':'—';
 const row=x=>`<tr><td>${cell(x.average,'average')}</td><td>${cell(x.pins,'pins',0)}</td><td>${cell(x.game,'high',0)}</td><td>${cell(x.series,'highSeries',0)}</td></tr>`;
 const completed=Math.max(male.completedWeeks,female.completedWeeks),rule=completed<5?'Weeks 1–4: anyone with an actual game qualifies.':'Week '+completed+': minimum '+male.minGames+' actual games (2/3 of completed league games).';
 return apanel('Male & female leaders',`<div class="panel-body"><p class="fine muted">${rule} Bowlers without Male/Female set are excluded.</p></div><div class="table-wrap"><table><thead><tr><th></th><th>Highest average</th><th>Highest pins</th><th>Highest game</th><th>Highest series</th></tr></thead><tbody>${row(male).replace('<tr>','<tr><th>Male</th>')}${row(female).replace('<tr>','<tr><th>Female</th>')}</tbody></table></div>`);
}

export function statsView(state,settings){
 try{return renderStatsView(state,settings);}catch(e){return apanel('Stats unavailable',`<div class="notice error" role="alert">${esc(e.message)} Download the debug report to inspect the imported weeks.</div>`);}
}
function renderStatsView(state,settings){
 const source=settings.source||'current',who=settings.who||'all',stats=calculateStats(state,{source,who,minimum:settings.minimum}),rows=stats.qualified,minimum=stats.minimum;
 const tab=settings.tab||'overview',tabs=['overview','head-to-head','leaders','consistency','milestones','trends'];
 let body='';
 if(tab==='overview'){
  body=cards(rows,[['rating','Best Bowler Rating'],['individualPct','Best head-to-head win %'],['average','Highest average'],['highSeries','High three-game series']]);
  if(source==='current')body+=sexPanels(state);
  body+=apanel('Best bowler · '+({all:'full league',regulars:'regulars',subs:'substitutes'}[who]),table('best',performance,withRanks(rows,'rating'),settings,'rating'));
  body+=apanel('Most improved',table('improved',[...base,C('entering','Entering average'),C('average','Average'),C('improvement','Improvement',signed),C('improvementPct','Improvement %',v=>v==null?'—':signed(v)+'%')],rows.filter(b=>b.improvement!==null),settings,'improvement'));
 }else if(tab==='head-to-head'){
  const h=rows.filter(b=>b.individualPoints!=null);
  body=cards(h,[['individualPoints','Most individual points'],['individualPct','Best head-to-head win %'],['teamPointsPerNight','Most team points per night bowled'],['handicapAverage','Highest handicap average']]);
  body+=apanel('Head-to-head points',`<div class="panel-body fine">${esc(STATS_FORMULAS.headToHead)}</div>`+table('head-to-head',[...base,C('individualPoints','Individual pts'),C('individualLost','Games not won'),C('individualPct','Win %',pct),C('average','Scratch avg'),C('averageHandicap','Avg handicap'),C('handicapAverage','Handicap avg'),C('teamPoints','Team pts on nights bowled'),C('teamPointsPerNight','Team pts / night',v=>num(v,2))],h,settings,'individualPct'));
 }else if(tab==='leaders'){
  body=cards(rows,[['highGame','High game'],['highSeries','High series'],['lowGame','Lowest qualified game',true],['bestRolling3','Best rolling three-game average']]);
  body+=apanel('Scoring leaders',table('leaders',[...base,C('average','Average'),C('totalPins','Pins'),C('highGame','High game'),C('highSeries','High series'),C('lowGame','Low game'),C('bestRolling3','Best rolling 3'),C('biggestGain','Biggest weekly gain',signed),C('above','Games above own average')],rows,settings,'average'));
  if(source==='current')body+=apanel('Series leaders',`<div class="panel-body fine">${esc(STATS_FORMULAS.seriesLeaders)}</div>`+table('series-leaders',[...base,C('seriesCount','3-game nights'),C('pairSeriesLeads','Highest series in match'),C('teamSeriesLeads','Highest series on team')],rows,settings,'teamSeriesLeads'));
 }else if(tab==='consistency'){
  body=cards(rows,[['sd','Most consistent · standard deviation',true],['lowGame','Highest scoring floor'],['longest200','Longest 200+ streak'],['median','Highest median game']]);
  const cols=[...base,C('average','Average'),C('sd','Std. deviation'),C('lowGame','Lowest game'),C('median','Median'),C('above','Games above average'),C('aboveRate','Above-average rate',pct),C('longest200','Longest 200+ streak')];
  body+=apanel('Consistency and scoring floor',table('consistency',cols,rows,settings,'sd','asc'));
 }else if(tab==='milestones'){
  body=apanel('Game milestones',table('game-milestones',[...base,...GAME_MILESTONES.map(t=>C('g'+t,t===300?'300 games':t+'+ games'))],rows,settings,'g200'));
  body+=apanel('Three-game series milestones (scratch)',table('series-milestones',[...base,C('seriesCount','3-game nights'),...SERIES_MILESTONES.map(t=>C('s'+t,t+'+ series'))],rows,settings,'s'+SERIES_MILESTONES[0]));
 }else{
  body=cards(rows,[['last3','Last 3 weeks · highest average'],['last5','Last 5 weeks · highest average'],['trend','Hottest · pins vs average'],['trend','Coldest · pins vs average',true]]);
  body+=apanel('Recent performance',`<div class="panel-body fine">Windows end at Week ${stats.lastWeek}. Missed weeks are not zero scores.</div>`+table('trends',[...base,C('average','Period average'),C('last3','Last 3 weeks'),C('last3Games','3-week games'),C('last5','Last 5 weeks'),C('last5Games','5-week games'),C('trend','Hot / cold',signed),C('biggestGain','Biggest weekly gain',signed),C('bestRolling3','Best rolling 3')],rows,settings,'trend'));
 }
 return `<div class="page-head"><div><h1>Bowler stats</h1><p>${source==='current'?'Current season':esc(source)+' history'} · actual scratch games only</p></div><button data-action="debug">Download debug report</button></div>`+
 apanel('Filters',`<div class="panel-body controls"><label>Scores<select data-stats-setting="source">${option('current','Current season',source)}${historySeasons(state).map(s=>option(s,s+' history',source)).join('')}</select></label><label>Bowlers<select data-stats-setting="who">${option('all','Everyone',who)}${option('regulars','Regulars only',who)}${option('subs','Substitutes only',who)}</select></label><label>Minimum games<input data-stats-setting="minimum" type="number" min="1" step="1" placeholder="Auto: ${defaultMinimum(state,source)}" value="${settings.minimum??''}"></label><span>${rows.length} qualified · ${stats.excluded} below minimum (${minimum})</span></div><div class="panel-body tab-pills">${tabs.map(t=>`<button data-stats-tab="${t}" class="${t===tab?'active':''}" aria-pressed="${t===tab}">${t==='head-to-head'?'Head-to-head':t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div>`)+
 body+formulas(statKeys);
}

const apColumns=[C('rank','All-Play rank'),C('name','Team',(_,t)=>team(t)),C('record','W-L-T',record),C('points','All-Play points'),C('maxPoints','Max points'),C('pointPct','All-Play %',pct),...[0,1,2].map(g=>C('game'+g,`Game ${g+1} W-L-T`,record)),C('seriesRecord','Series W-L-T',record),C('actualPoints','Actual points'),C('actualRank','Actual standing'),C('standingDifference','Standing difference',signed),C('expectedPoints','Expected points'),C('scheduleLuck','Schedule luck',signed),C('scheduleStrength','Schedule strength',pct)];
apColumns[0].defaultDir='asc';apColumns[10].defaultDir='asc';
const flatten=t=>({...t,game0:t.gameRecords[0],game1:t.gameRecords[1],game2:t.gameRecords[2]});
const apFormulas=()=>formulas(['allPlay','luck','scheduleStrength']);
const warnings=ap=>ap.issues.length?`<div class="notice error">${ap.issues.map(esc).join('<br>')}</div>`:'';
function weekColumns(state){const name=n=>n===0?'Bye':state.teams.find(t=>t.number===n)?.name||n;const cols=[C('rank','Weekly rank'),C('name','Team',(_,t)=>team(t)),C('opponent','Actual opponent',v=>esc(name(v))),C('actualPoints','Actual points',(_,t)=>t.opponentPoints==null?num(t.actualPoints)+' vs bye':`${num(t.actualPoints)}–${num(t.opponentPoints)}`),C('handicapSeries','Handicap series',v=>num(v,0)),C('record','All-Play W-L-T',record),C('points','All-Play points',(_,t)=>`${num(t.points)} / ${num(t.maxPoints)}`),C('pointPct','All-Play %',pct),C('scheduleLuck','Schedule luck',signed)];cols[0].defaultDir='asc';return cols;}
export function allPlayView(state,settings){
 const ap=calculateAllPlay(state),w=ap.weeks.find(w=>w.week===Number(settings.week))||ap.weeks.at(-1);
 return `<div class="page-head"><div><h1>All-Play</h1><p>${ap.weeks.length} complete weeks · every team’s actual lineup against every other team’s, 30 points per virtual match</p></div><button data-action="debug">Download debug report</button></div>`+warnings(ap)+
 apanel('Season standings',table('all-play',apColumns,ap.teams.map(flatten),settings,'pointPct'))+
 apanel('Weekly results',`<div class="panel-body controls"><label>Week<select data-allplay-week>${ap.weeks.map(x=>option(x.week,`Week ${x.week}`,w?.week)).join('')||'<option>No complete weeks</option>'}</select></label><span>${w?`${w.teams.length-1} virtual opponents per team`:'Import a full week to begin.'}</span></div>`+table('all-play-week',weekColumns(state),w?.teams||[],settings,'points'))+apFormulas();
}
export function teamAllPlayView(state,number,settings={}){
 const ap=calculateAllPlay(state),t=ap.teams.find(t=>t.number===number);if(!t)return '';
 const rows=ap.weeks.map(w=>({...w.teams.find(t=>t.number===number),week:w.week}));
 const cols=[C('week','Week'),...weekColumns(state).filter(c=>c.key!=='name')];cols[0].defaultDir='asc';
 return apanel('All-Play',warnings(ap)+`<div class="panel-body"><div class="controls"><span><strong>Season:</strong> ${record(t.record)}</span><span><strong>All-Play:</strong> ${pct(t.pointPct)} · rank ${num(t.rank)}</span><span><strong>Actual standing:</strong> ${num(t.actualRank)}</span><span><strong>Standing difference:</strong> ${signed(t.standingDifference)}</span><span><strong>Schedule luck:</strong> ${signed(t.scheduleLuck)} points</span><span><strong>Schedule strength:</strong> ${pct(t.scheduleStrength)}</span></div></div>`+table('team-all-play',cols,rows,settings,'week','asc')+apFormulas());
}

function chart(b){
 const sessions=b.sessions.filter(s=>Number.isInteger(s.week));if(!sessions.length)return '';
 const byWeek=new Map();for(const s of sessions){const a=byWeek.get(s.week)||[];a.push(...s.scores);byWeek.set(s.week,a);}
 const values=[...byWeek].sort((a,b)=>a[0]-b[0]).map(([w,g])=>({week:w,average:g.reduce((a,b)=>a+b,0)/g.length}));
 const lo=Math.min(...values.map(v=>v.week)),hi=Math.max(...values.map(v=>v.week)),x=w=>45+(w-lo)/Math.max(1,hi-lo)*540,y=a=>160-a/300*140;
 const ref=Number.isFinite(b.average)?`<line x1="45" y1="${y(b.average)}" x2="585" y2="${y(b.average)}" stroke="#c99a2e" stroke-dasharray="4 4"><title>Season average ${num(b.average)}</title></line>`:'';
 return `<h3>Week-by-week average</h3><svg class="stats-chart" viewBox="0 0 620 190" role="img" aria-label="Weekly average for ${esc(b.name)}; exact scores in the table below">${[0,100,200,300].map(a=>`<line x1="45" y1="${y(a)}" x2="585" y2="${y(a)}" stroke="#dce3e8"/><text x="4" y="${y(a)+4}">${a}</text>`).join('')}${ref}${values.slice(1).map((v,i)=>v.week===values[i].week+1?`<line x1="${x(values[i].week)}" y1="${y(values[i].average)}" x2="${x(v.week)}" y2="${y(v.average)}" stroke="#087c73" stroke-width="2"/>`:'').join('')}${values.map(v=>`<circle cx="${x(v.week)}" cy="${y(v.average)}" r="4" fill="#087c73"><title>Week ${v.week}: ${num(v.average)}</title></circle>`).join('')}<text x="45" y="184">Week ${lo}</text>${hi>lo?`<text x="530" y="184">Week ${hi}</text>`:''}</svg>`;
}
function distribution(b){
 const games=b.sessions.flatMap(s=>s.scores);if(!games.length)return '';
 const bins=[[0,139],[140,159],[160,179],[180,199],[200,219],[220,239],[240,259],[260,300]],counts=bins.map(([lo,hi])=>games.filter(g=>g>=lo&&g<=hi).length),max=Math.max(...counts);
 return `<h3>Score distribution</h3><svg class="stats-chart" viewBox="0 0 620 170" role="img" aria-label="Distribution of ${games.length} games">${bins.map(([lo,hi],i)=>{const h=max?counts[i]/max*120:0,x=20+i*75;return `<rect x="${x}" y="${135-h}" width="60" height="${h}" fill="#087c73"><title>${lo}–${hi}: ${counts[i]} games</title></rect><text x="${x+30}" y="${130-h}" text-anchor="middle">${counts[i]||''}</text><text x="${x+30}" y="155" text-anchor="middle">${lo===0?'<140':hi===300?'260+':lo+'s'}</text>`;}).join('')}</svg>`;
}
export function statsDetail(state,id,settings,teamName=n=>n){
 const source=settings.source||'current',stats=calculateStats(state,{source,minimum:settings.minimum}),b=stats.bowlers.find(b=>b.id===id);if(!b)return '';
 const current=source==='current'?b:calculateStats(state).bowlers.find(x=>x.id===id),bowler=state.bowlers.find(x=>x.id===id);
 const fields=[['Individual points',current.individualPoints],['Head-to-head win %',current.individualPct==null?null:current.individualPct*100],['Team points on nights bowled',current.teamPoints],['Average handicap',current.averageHandicap],['Current-season average',current.average],['Selected-period average',b.average],['Entering average',b.entering],['Improvement',b.improvement],['Games',b.games],['Total pins',b.totalPins],['High game',b.highGame],['Low game',b.lowGame],['High 3-game series',b.highSeries],['Highest series in match · times',b.pairSeriesLeads],['Highest series on team · times',b.teamSeriesLeads],['Low 3-game series',b.lowSeries],['Average 3-game series',b.averageSeries],['Standard deviation',b.sd],['Median game',b.median],['Last 3-week average',b.last3],['Last 5-week average',b.last5],['Best Bowler Rating',b.rating??null]];
 return `<div class="panel-head"><h2>${esc(b.name)} · Stats</h2><button id="close-dialog" data-action="close-player">Close</button></div><div class="panel-body analytics stack"><p>${source==='current'?'Current season':esc(source)+' history'} · ${b.games>=stats.minimum?'Qualified':'Below '+stats.minimum+'-game minimum'} · ${esc(b.role)} · ${esc(bowler?.sex||'Sex not set')}</p><dl class="stats-detail-grid">${fields.map(([k,v])=>`<div><dt>${k}</dt><dd>${num(v)}</dd></div>`).join('')}</dl><h3>Milestones</h3><p>${GAME_MILESTONES.map(t=>`${t}${t===300?'':'+'} games: <strong>${b['g'+t]}</strong>`).join(' · ')}</p><p>${SERIES_MILESTONES.map(t=>`${t}+ series: <strong>${b['s'+t]}</strong>`).join(' · ')}</p><p>Above-average games: ${b.above} (${pct(b.aboveRate)}) · Longest 200+ streak: ${b.longest200}</p>${b.components?`<details><summary>Rating components</summary><p>${Object.entries(b.components).map(([k,v])=>`${esc(k)}: ${num(v)}`).join(' · ')}</p><p>Weighted percentile score: ${num(b.weightedRating)} · sample weight: ${pct(b.reliability)} · final: ${num(b.rating)}</p></details>`:''}${chart(b)}${distribution(b)}<div class="table-wrap"><table><thead><tr><th>Week / date</th><th>Team that night</th><th>Actual games</th><th>Total</th><th>Handicap</th><th>Indiv pts</th></tr></thead><tbody>${b.sessions.map(s=>`<tr><td>${s.week??'—'}${s.date?' / '+esc(s.date):''}</td><td>${s.team?esc(teamName(s.team)):'—'}</td><td>${s.scores.join(' / ')}</td><td>${s.scores.reduce((a,b)=>a+b,0)}</td><td>${s.handicap??'—'}</td><td>${s.individualPoints==null?'—':num(s.individualPoints)}</td></tr>`).join('')}</tbody></table></div>${formulas(statKeys)}</div>`;
}
