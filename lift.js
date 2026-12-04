"use strict";
// Hevy-style workout logging: previous numbers per set, double-progression targets, home vs gym swap.
// Workout records stay in the existing "workouts" collection; new optional fields: loc ("gym"|"home"), t0 (start time), set.t (target reps).
const locKey=()=>"gain.loc."+S.active;
const locOf=(p)=>p.equipment==="home"?"home":p.equipment==="gym"?"gym":(ui.loc||localStorage.getItem(locKey())||"gym");
const woLoc=(p,w)=>w.loc||((DAYS[w.day]&&DAYS[w.day].home)||p.equipment==="home"?"home":"gym");
const stepFor=ex=>EX[ex].inc>=5?5:2.5;
const rndTo=(v,s)=>Math.round(v/s)*s;
// Pick a home version of a gym lift that isn't already used that day.
function homeEx(e0,used){const e=EX[e0];if(e.home)return e0;const list=HOME_ALT[e0]||(e.alt&&e.alt.db?[e.alt.db]:[]);
 for(const x of list)if(!used.includes(x))return x;return null}
// The day's exercise list for a location: [{ex,n,lo,hi,from}] (from = the gym lift it replaces).
function dayPlan(p,day,loc,deload){const d=DAYS[day],out=[],used=[];
 for(const[e0,n,lo0,hi0]of d.x){let ex=e0,lo=lo0,hi=hi0;
  if(loc==="home"&&!d.home){ex=homeEx(e0,used);if(!ex)continue;if(ex!==e0&&!EX[e0].home){lo=Math.max(lo0,10);hi=Math.max(hi0,lo+5)}}
  if(used.includes(ex))continue;used.push(ex);
  out.push({ex,n:deload?Math.max(1,Math.ceil(n/2)):n,lo,hi,from:ex!==e0?e0:null})}
 return out}
// Most recent completed sets for an exercise (before the current session).
function lastSets(ex){const ws=mine("workouts").filter(w=>w.done).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.updated||0)-(a.updated||0));
 for(const w of ws){const s=w.sets.filter(x=>x.ex===ex&&x.done);if(s.length)return{date:w.date,sets:s}}return null}
// Double progression. prev = completed sets from the last session ({w,r}), n = sets planned.
// Hit the top of the rep range on every set -> add weight and drop to the bottom of the range. Otherwise same weight, +1 rep per set.
function nextTargets(p,ex,prev,lo,hi,n,home){const e=EX[ex],inc=e.inc||0,bw=!!e.bw;
 if(!prev||!prev.length)return{sets:Array.from({length:n},()=>({w:"",r:lo})),msg:bw?"First time: do as many clean reps as you can":"First time: pick a weight you could lift ~3 more times",first:1};
 const top=Math.max(...prev.map(s=>+s.w||0)),allHit=prev.every(s=>s.r>=hi),st=stepFor(ex),cap=home&&e.home&&!bw?(p.dbMax||25):Infinity;
 const row=i=>prev[Math.min(i,prev.length-1)];
 if(bw||!inc){const sets=Array.from({length:n},(_,i)=>({w:bw?"":top||"",r:allHit?row(i).r+1:Math.min(hi,row(i).r+1)}));
  return{sets,msg:allHit?"Hit the top of the range: add reps, slow the tempo, or add weight":"Same load, aim for +1 rep each set"}}
 if(!allHit&&prev.every(s=>s.r<lo)&&top>0){const w=Math.max(st,rndTo(top*.95,st));return{sets:Array.from({length:n},()=>({w,r:lo})),msg:`Missed the bottom of the range: drop to ${w} lb and build back up`}}
 if(allHit){const w=top+inc;
  if(w>cap){return{sets:Array.from({length:n},(_,i)=>({w:top,r:row(i).r+1})),msg:`At your ${cap} lb dumbbell max: add 1–2 reps per set, slow the tempo (3 s down), or add a set`,maxed:1}}
  return{sets:Array.from({length:n},()=>({w,r:lo})),msg:`Hit ${hi} reps on every set: +${inc} lb, back to ${lo} reps`,up:1}}
 return{sets:Array.from({length:n},(_,i)=>{const r=row(i);return{w:r.w||top,r:r.r>=hi?hi:r.r+1}}),msg:"Same weight, aim for +1 rep on each set"}}
// Back-compat helper used by older code: next target for the first set.
function suggest(p,ex,lo,hi,home){const l=lastSets(ex),t=nextTargets(p,ex,l&&l.sets,lo,hi,3,!!home);return{w:t.sets[0].w,r:t.sets[0].r,msg:t.msg}}
function buildSets(p,day,deload,loc){const sets=[];
 for(const x of dayPlan(p,day,loc,deload)){const l=lastSets(x.ex),t=nextTargets(p,x.ex,l&&l.sets,x.lo,x.hi,x.n,loc==="home");
  t.sets.forEach(s=>sets.push({ex:x.ex,lo:x.lo,hi:x.hi,w:s.w,w0:s.w,r:s.r,t:s.r,done:false}))}
 return sets}
function startWorkout(day,deload,loc){const p=P();loc=loc||(DAYS[day].home?"home":locOf(p));
 put("workouts",{id:uid(),pid:S.active,date:dkey(),day,deload:!!deload,loc,t0:Date.now(),sets:buildSets(p,day,deload,loc),done:false})}
function switchLoc(){const p=P(),w=mine("workouts").find(x=>!x.done);if(!w||w.sets.some(s=>s.done))return;
 const loc=woLoc(p,w)==="home"?"gym":"home";w.loc=loc;w.sets=buildSets(p,w.day,w.deload,loc);put("workouts",w);ui.loc=loc;localStorage.setItem(locKey(),loc)}
// What to do next time from what was logged so far in this session.
function liveNext(p,w,ex){const ss=w.sets.filter(s=>s.ex===ex),done=ss.filter(s=>s.done&&s.r>0);if(!done.length)return null;
 return nextTargets(p,ex,done.map(s=>({w:s.w,r:s.r})),ss[0].lo,ss[0].hi,ss.length,woLoc(p,w)==="home")}
const fmtSet=s=>(s.w===""||s.w==null?"BW":s.w)+"×"+s.r;
function locSeg(p,cur,act){if(p.equipment!=="both")return"";
 return`<div class="seg">${[["gym","🏋️ "+esc(p.gymName||"Gym")],["home","🏠 Home DBs (5–"+(p.dbMax||25)+" lb)"]].map(([k,t])=>`<button data-act="${act}" data-loc="${k}" class="${cur===k?"on":""}">${t}</button>`).join("")}</div>`}
function planPreview(p,day,loc,deload){return`<ul class="plist">${dayPlan(p,day,loc,deload).map(x=>`<li>${esc(EX[x.ex].n)} <span class="mute">${x.n}×${x.lo}–${x.hi}</span>${x.from?` <small class="mute">(instead of ${esc(EX[x.from].n)})</small>`:""}</li>`).join("")}</ul>`}
function workoutView(p,w){const loc=woLoc(p,w),started=w.sets.some(s=>s.done),groups=[];
 w.sets.forEach((s,i)=>{const g=groups.at(-1);if(g&&g.ex===s.ex)g.idx.push(i);else groups.push({ex:s.ex,idx:[i]})});
 const canSwitch=p.equipment==="both"&&!started;
 return`<section class="card"><h2>${esc(DAYS[w.day]?.n||w.day)}${w.deload?" · deload":""} <span class="loc">${loc==="home"?"🏠 Home":"🏋️ Gym"}</span></h2><p class="small mute">Stop 1–3 reps short of failure. Fill in weight × reps, tap ✓. Grey numbers are what you did last time; tap them to copy.</p>
 ${loc==="home"&&DAYS[w.day]&&!DAYS[w.day].home?`<p class="small mute">Home version: dumbbells only, so reps run higher. Targets cap at ${p.dbMax||25} lb per dumbbell.</p>`:""}
 ${canSwitch?`<button class="btn ghost sm" data-act="switchLoc">Switch to ${loc==="home"?"gym":"home"} version</button>`:""}</section>
 ${groups.map(g=>{const e=EX[g.ex],first=w.sets[g.idx[0]],ls=lastSets(g.ex),nx=liveNext(p,w,g.ex),per=!!e.home&&loc==="home"&&!e.bw?" · per dumbbell":"";
  return`<section class="card ex"><h3 class="exh">${esc(e.n)} <small>${first.lo}–${first.hi} reps${per}</small></h3>
  <p class="small mute">${ls?`Last (${ls.date}): ${ls.sets.map(fmtSet).join(", ")}`:"No history yet"}</p>
  <div class="hv hh"><span>SET</span><span>PREVIOUS</span><span>LB</span><span>REPS</span><span></span></div>
  ${g.idx.map((i,n)=>{const s=w.sets[i],pv=ls&&ls.sets[Math.min(n,ls.sets.length-1)];
   return`<div class="hv set ${s.done?"done":""}"><span class="sn">${n+1}</span>${pv?`<button class="prev" data-act="usePrev" data-i="${i}" data-w="${pv.w??""}" data-r="${pv.r}">${fmtSet(pv)}</button>`:`<span class="prev none">–</span>`}<input type="number" inputmode="decimal" step="2.5" value="${s.w}" data-act="setW" data-i="${i}" placeholder="${pv?.w??"lb"}" aria-label="weight set ${n+1}"><input type="number" inputmode="numeric" value="${s.r}" data-act="setR" data-i="${i}" aria-label="reps set ${n+1}"><button class="btn check sm" data-act="setDone" data-i="${i}" aria-label="Done set ${n+1}">${s.done?"✓":"○"}</button></div>`}).join("")}
  <div class="row"><button class="btn ghost sm" data-act="addSetEx" data-i="${g.idx.at(-1)}">+ Add set</button>${g.idx.length>1?`<button class="btn ghost sm" data-act="delSetEx" data-i="${g.idx.at(-1)}">− Remove set</button>`:""}</div>
  ${nx?`<div class="nextup">➡️ ${g.idx.every(i=>w.sets[i].done)?"Next time":"If the rest match, next time"}: <b>${nx.sets.map(fmtSet).join(", ")}</b><br><small>${esc(nx.msg)}</small></div>`:`<p class="small mute">Target: <b>${first.w===""&&!e.bw?`pick a weight, ${first.t??first.r} reps`:fmtSet({w:first.w,r:first.t??first.r})}</b>${ls?" · "+esc(nextTargets(p,g.ex,ls.sets,first.lo,first.hi,g.idx.length,loc==="home").msg):""}</p>`}</section>`}).join("")}
 <section class="card"><div class="row"><button class="btn sec" data-act="rest" data-s="90">⏱ 90s</button><button class="btn sec" data-act="rest" data-s="150">⏱ 2:30</button></div>
 <button class="btn big" data-act="finishWo">Finish workout</button><button class="btn ghost" data-act="cancelWo">Discard</button></section>`}
function bestE1(ex,before){let b=0;mine("workouts").filter(w=>w.done&&(!before||w!==before)).forEach(w=>w.sets.forEach(s=>{if(s.ex===ex&&s.done&&s.w)b=Math.max(b,e1rm(s.w,s.r))}));return b}
function finishSummary(p,w){const vol=w.sets.reduce((a,s)=>a+(+s.w||0)*(+s.r||0),0),mins=w.t0?Math.max(1,Math.round((Date.now()-w.t0)/60000)):null,exs=[...new Set(w.sets.map(s=>s.ex))],prs=[];
 for(const ex of exs){const b=bestE1(ex,w),m=Math.max(0,...w.sets.filter(s=>s.ex===ex&&s.w).map(s=>e1rm(s.w,s.r)));if(b>0&&m>b+.1)prs.push(EX[ex].n)}
 return`<h2>Workout saved 💪</h2><div class="tot"><div><b>${w.sets.length}</b> sets</div><div><b>${Math.round(vol).toLocaleString()}</b> lb volume</div>${mins?`<div><b>${mins}</b> min</div>`:""}</div>
 ${prs.length?`<p>⭐ New PR: ${prs.map(esc).join(", ")}</p>`:""}<h4>Next time</h4>
 ${exs.map(ex=>{const ss=w.sets.filter(s=>s.ex===ex),nx=nextTargets(p,ex,ss.map(s=>({w:s.w,r:s.r})),ss[0].lo,ss[0].hi,ss.length,woLoc(p,w)==="home");
  return`<div class="li"><span><b>${esc(EX[ex].n)}</b><br><small class="mute">${esc(nx.msg)}</small></span><span><b>${nx.sets.map(fmtSet).join(", ")}</b></span></div>`}).join("")}
 <button class="btn big" data-act="close">Done</button>`}
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b)return;const a=b.dataset.act,d=b.dataset,p=P();if(!p)return;
 switch(a){
 case"locSet":ui.loc=d.loc;localStorage.setItem(locKey(),d.loc);render();break;
 case"switchLoc":switchLoc();render();break;
 case"usePrev":{const w=mine("workouts").find(x=>!x.done),s=w.sets[+d.i];s.w=d.w===""?"":+d.w;s.r=+d.r;put("workouts",w);render();break}
 case"addSetEx":{const w=mine("workouts").find(x=>!x.done),i=+d.i,l=w.sets[i];w.sets.splice(i+1,0,{...l,done:false});put("workouts",w);render();break}
 case"delSetEx":{const w=mine("workouts").find(x=>!x.done),i=+d.i;if(w.sets[i]&&!w.sets[i].done){w.sets.splice(i,1);put("workouts",w);render()}else toast("Un-check that set first");break}
 case"setDone":{const w=mine("workouts").find(x=>!x.done),i=+d.i,s=w.sets[i];s.done=!s.done;
  if(s.done){ // carry a changed weight to the sets after it that still hold the old prefill; flag a PR
   const b=bestE1(s.ex,w);if(s.w!==""&&s.w!==s.w0)for(let j=i+1;j<w.sets.length&&w.sets[j].ex===s.ex;j++){if(!w.sets[j].done&&w.sets[j].w===s.w0)w.sets[j].w=s.w}
   if(b>0&&s.w&&e1rm(s.w,s.r)>b+.1)toast("⭐ New PR on "+EX[s.ex].n)}
  put("workouts",w);render();if(s.done)rest(EX[s.ex].m==="quads"||EX[s.ex].m==="hams"?150:90);break}
 case"finishWo":{const w=mine("workouts").find(x=>!x.done);if(!w)break;if(!w.sets.some(s=>s.done)){toast("Log at least one set first");break}
  w.done=true;w.sets=w.sets.filter(s=>s.done);put("workouts",w);checkAch();render();sheet(finishSummary(p,w));break}
 }});
