"use strict";
// MacroFactor-style weight trend, estimated expenditure and calorie auto-adjust, plus the lean-bulk surplus tracker.
// Everything here is computed from existing collections (weights, logs, profiles); nothing new is stored except profile.kcalAdj/lastAdj/adjLog.
const TREND_ALPHA=0.1; // daily smoothing; a gap of n days counts as n steps
function wSeries(){return mine("weights").sort((a,b)=>a.date<b.date?-1:1)}
// Smoothed (exponential) trend weight for every weigh-in day.
function trendSeries(){const ws=wSeries(),out=[];let tr=null,prev=null;
 for(const w of ws){if(tr==null)tr=w.lb;else{const gap=Math.max(1,daysBetween(prev,w.date)),a=1-Math.pow(1-TREND_ALPHA,gap);tr=tr+a*(w.lb-tr)}prev=w.date;out.push({date:w.date,lb:w.lb,tr})}
 return out}
// Trend weight on any calendar day (carries the last known value forward).
function trendAt(ts,d){let v=null;for(const t of ts){if(t.date<=d)v=t.tr;else break}return v}
function trendInfo(){const ts=trendSeries();if(!ts.length)return{n:0,enough:false,cur:null,rate:null};
 const last=ts.at(-1),first=ts[0],span=daysBetween(first.date,last.date),cur=last.tr,n=ts.length;
 const refDay=span>=14?addDays(last.date,-14):first.date,ref=trendAt(ts,refDay),days=daysBetween(refDay,last.date);
 const enough=n>=4&&days>=8,rate=enough&&days>0?(cur-ref)/days*7:null;
 return{n,enough,cur,last:last.lb,rate,days,ts,need:enough?0:Math.max(1,4-n)}}
const trendRate=()=>trendInfo().rate;
// Average logged intake over the last `n` days that look complete (>= 1000 kcal logged). Returns {avg,days,protein}.
function intakeAvg(n=14,end=dkey()){let k=0,p=0,c=0;for(let i=0;i<n;i++){const t=totals(addDays(end,-i));if(t.k>=1000){k+=t.k;p+=t.p;c++}}return{avg:c?k/c:0,protein:c?p/c:0,days:c}}
// Estimated daily expenditure: average intake minus what the trend says you stored (3500 kcal per lb).
function expenditure(){const ti=trendInfo(),ia=intakeAvg(14);if(!ti.enough||ia.days<7||ti.rate==null)return null;return{kcal:Math.round(ia.avg-ti.rate*500),intake:Math.round(ia.avg),days:ia.days}}
const maintKcal=p=>{const x=expenditure();return x?x.kcal:calcTargets(p).tdee};
function adjustSuggestion(p){const ti=trendInfo();if(!ti.enough||ti.rate==null)return null;const r=ti.rate;
 const since=p.lastAdj||p.startDate;if(p.lastAdj&&daysBetween(p.lastAdj,dkey())<10)return null;if(!p.lastAdj&&p.startDate&&daysBetween(p.startDate,dkey())<10)return null;
 const t=p.goal==="maintain"?0:(p.goal==="lose"?-p.rate:p.rate),base=p.kcal+(p.kcalAdj||0),ex=expenditure();let d=0,why="";
 const fmt=n=>(n>0?"+":"")+n.toFixed(2),capd=x=>Math.max(-600,Math.min(900,(p.kcalAdj||0)+x))-(p.kcalAdj||0);
 if(p.goal==="gain"){
  if(r<t*.5){const want=ex?r50(ex.kcal+t*500):null;d=want?Math.max(100,Math.min(300,want-base)):(r<0?200:150);d=r50(d);
   why=`trend ${fmt(r)} lb/wk vs ${t} goal${ex?`; eating ~${ex.intake} kcal means you burn ~${ex.kcal}`:""}`}
  else if(r>t*1.6&&p.startDate&&daysBetween(p.startDate,dkey())>28){const want=ex?r50(ex.kcal+t*500):null;d=want?Math.max(-200,Math.min(-100,want-base)):-100;d=r50(d);why=`trend ${fmt(r)} lb/wk is fast; the extra is probably fat`}}
 else if(p.goal==="lose"){if(r>t*.5){d=-150;why=`trend ${fmt(r)} lb/wk vs −${p.rate} goal`}else if(r<t*1.6){d=100;why=`losing fast (${fmt(r)} lb/wk)`}}
 else if(Math.abs(r)>.3){d=r>0?-100:100;why=`trend drifting ${fmt(r)} lb/wk`}
 d=capd(d);return d?{d,why,r,since}:null}
function applyAdjust(p,s){p.kcalAdj=(p.kcalAdj||0)+s.d;p.lastAdj=dkey();(p.adjLog=p.adjLog||[]).push({date:dkey(),d:s.d,why:s.why});put("profiles",p)}
function autoAdjust(){const p=P();if(!p||!p.autoAdjust)return;const s=adjustSuggestion(p);if(s){applyAdjust(p,s);toast(`Calorie target ${s.d>0?"+":""}${s.d} (${s.why})`)}}
// Plain-English state of the trend for the Progress card.
function trendStatus(p,ti){if(!ti.n)return{t:"No weigh-ins yet",c:"mute"};if(!ti.enough)return{t:`Need ${ti.need>0?ti.need+" more weigh-in"+(ti.need>1?"s":""):"a few more days"} to see a trend`,c:"mute"};
 const r=ti.rate,t=p.goal==="maintain"?0:(p.goal==="lose"?-p.rate:p.rate);
 if(p.goal==="gain"){if(r<t*.5)return{t:r<0?"Losing weight":"Stalled",c:"bad"};if(r>t*1.6)return{t:"Gaining fast",c:"warn"};return{t:"On pace",c:"ok"}}
 if(p.goal==="lose"){if(r>t*.5)return{t:"Stalled",c:"bad"};if(r<t*1.6)return{t:"Dropping fast",c:"warn"};return{t:"On pace",c:"ok"}}
 return Math.abs(r)>.3?{t:"Drifting",c:"warn"}:{t:"Steady",c:"ok"}}
function weeklyRows(n=6){const ts=trendSeries(),ws=wSeries(),ws0=weekStart(),rows=[];
 for(let i=0;i<n;i++){const s=addDays(ws0,-7*i),e=addDays(s,6),pts=ws.filter(w=>w.date>=s&&w.date<=e);let k=0,pr=0,c=0;for(let j=0;j<7;j++){const t=totals(addDays(s,j));if(t.k>=1000){k+=t.k;pr+=t.p;c++}}
  rows.push({s,avg:pts.length?pts.reduce((a,w)=>a+w.lb,0)/pts.length:null,tr:trendAt(ts,e>dkey()?dkey():e),k:c?Math.round(k/c):null,p:c?Math.round(pr/c):null,n:pts.length})}
 return rows}
function weightCard(p){const ti=trendInfo(),st=trendStatus(p,ti),r=ti.rate,cur=ti.cur!=null?ti.cur:p.weight,toGo=p.goalWeight?Math.abs(p.goalWeight-cur):0;
 const eta=r&&p.goal!=="maintain"&&Math.sign(r)===Math.sign(p.goalWeight-cur)?Math.ceil(toGo/Math.abs(r)):null,ts=ti.ts||[],raw=ts.map(x=>[new Date(x.date+"T12:00").getTime(),x.lb]),tr=ts.map(x=>[new Date(x.date+"T12:00").getTime(),x.tr]);
 const rows=weeklyRows(6).filter(x=>x.avg!=null||x.k!=null),ex=expenditure(),pct=p.goalWeight&&p.startWeight&&p.goalWeight!==p.startWeight?Math.max(0,Math.min(100,(cur-p.startWeight)/(p.goalWeight-p.startWeight)*100)):0;
 return`<section class="card"><h2>⚖️ Weight trend</h2><div class="tot"><div><b>${cur.toFixed(1)}</b> trend lb</div><div><b>${p.goalWeight||"—"}</b> goal</div><div><b>${r==null?"—":(r>0?"+":"")+r.toFixed(2)}</b> lb/wk</div></div>
 <p><span class="chip ${st.c}">${esc(st.t)}</span>${ti.last!=null?` <span class="small mute">last weigh-in ${ti.last} lb</span>`:""}</p>
 ${bar(pct,100)}<p class="small mute">${Math.round(pct)}% of the way from ${p.startWeight||"—"} to ${p.goalWeight||"—"} lb${eta?` · about ${eta} weeks at this pace`:""}</p>
 ${lineChart([{pts:raw,cls:"raw",dots:1},{pts:tr,cls:"ln"}],{goal:p.goalWeight||null})}
 ${st.c==="bad"&&p.goal==="gain"?`<p class="small">${p.autoAdjust?"Auto-adjust will raise your target at the next check.":"Turn on auto-adjust in Me, or add a few hundred kcal."}</p>`:""}<p class="small mute">Grey dots are daily weigh-ins (they bounce with water and food). The orange line is your trend, so judge progress by that.</p>
 <div class="row"><input id="wIn2" type="number" inputmode="decimal" step="0.1" placeholder="lb"><input id="wD" type="date" value="${dkey()}"><button class="btn" data-act="logW2">Add</button></div>
 <p class="small">Target now: <b>${kcalT(p)} kcal</b>${p.kcalAdj?` (base ${p.kcal} ${p.kcalAdj>0?"+":""}${p.kcalAdj} from your trend)`:""} · ${p.protein} g protein · auto-adjust ${p.autoAdjust?"ON":"off"}</p>
 ${ex?`<p class="small mute">Estimated burn: ~${ex.kcal} kcal/day (from ${ex.days} logged days and your trend).</p>`:`<p class="small mute">Log most meals for 7+ days and the app will estimate what you really burn.</p>`}
 ${(p.adjLog||[]).slice(-4).reverse().map(a=>`<p class="small mute">${a.date}: ${a.d>0?"+":""}${a.d} kcal, ${esc(a.why)}</p>`).join("")}
 ${rows.length?`<h4>Weekly check</h4><div class="wtab"><div class="wr hd"><span>Week of</span><span>Avg</span><span>Trend</span><span>Eat</span></div>${rows.map(x=>`<div class="wr"><span>${x.s.slice(5)}</span><span>${x.avg!=null?x.avg.toFixed(1):"–"}</span><span>${x.tr!=null?x.tr.toFixed(1):"–"}</span><span>${x.k!=null?x.k:"–"}</span></div>`).join("")}</div>`:""}</section>`}
// ---- lean-bulk surplus tracker ----
function fuelCard(p){const days=[];for(let i=6;i>=0;i--){const d=addDays(dkey(),-i),t=totals(d);days.push({d,k:t.k,p:t.p,K:kcalT(p,d)})}
 const ok=days.filter(x=>x.k>=1000),ia=ok.length?ok.reduce((a,x)=>a+x.k,0)/ok.length:0,pa=ok.length?ok.reduce((a,x)=>a+x.p,0)/ok.length:0,m=maintKcal(p),ex=expenditure(),tg=calcTargets(p);
 const gain=p.goal==="gain",sur=Math.round(ia-m),hitK=ok.filter(x=>x.k>=x.K*.9).length,hitP=ok.filter(x=>x.p>=p.protein*.95).length,mx=Math.max(...days.map(x=>Math.max(x.k,x.K)),1);
 return`<section class="card"><h2>🔥 ${gain?"Lean-bulk fuel":"Energy balance"}</h2>
 <div class="tot"><div><b>${kcalT(p)}</b> kcal/day goal</div><div><b>${p.protein}</b> g protein</div><div><b>${ok.length?(sur>0?"+":"")+sur:"—"}</b> vs burn</div></div>
 <div class="fuel">${days.map(x=>`<div class="fd"><i class="${x.k>=x.K*.9?"hit":x.k>0?"mid":""}" style="height:${Math.max(3,Math.round(x.k/mx*60))}px"></i><small>${new Date(x.d+"T12:00").toLocaleDateString([], {weekday:"narrow"})}</small></div>`).join("")}</div>
 <p class="small mute">Last 7 days: ${ok.length?`averaging ${Math.round(ia)} kcal and ${Math.round(pa)} g protein. Hit calories ${hitK}/${ok.length} days, protein ${hitP}/${ok.length}.`:"log meals to see your average."} Bars turn green at 90% of the day's goal.</p>
 <details><summary>How this target is built</summary><p class="small">Basal burn ${tg.bmr} kcal × ${p.activity} activity = about ${tg.tdee} kcal to hold weight${ex?` (your logs say ~${ex.kcal})`:""}.${gain?` Add ${Math.round(p.rate*500)} kcal for ${p.rate} lb/week${p.hardGainer?` plus a 100 kcal hard-gainer buffer`:""}. That is ${p.kcal} kcal${p.kcalAdj?`, then ${p.kcalAdj>0?"+":""}${p.kcalAdj} from your trend`:""}.`:""} Protein ${p.protein} g (about ${(p.protein/p.weight).toFixed(2)} g per lb).</p></details></section>`}
