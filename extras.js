"use strict";
// Photo then-and-now slider, cardio streaks, road-food picker helpers, grocery list from the meal plan.
// ---------- progress photos: then / now slider ----------
const photosAsc=()=>mine("photos").sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.updated||0)-(b.updated||0));
function cmpPair(){const ph=photosAsc(),ids=(ui.cmp||[]).filter(i=>S.col.photos[i]);if(ids.length===2){const [a,b]=ids.map(i=>S.col.photos[i]);return a.date<=b.date?[a,b]:[b,a]}
 if(ph.length>=2)return[ph[0],ph.at(-1)];return null}
function photoCard(){const ph=photosAsc().reverse(),pair=cmpPair(),sel=pair?pair.map(x=>x.id):[];
 const cap=(x,l)=>`${l} · ${x.date}${x.lb?` · ${x.lb} lb`:""}`;
 return`<section class="card"><h2>📸 Progress photos</h2>
 <div class="row"><label class="btn sec filebtn">📷 Take photo<input type="file" accept="image/*" capture="user" id="phIn" hidden></label><label class="btn sec filebtn">🖼 From library<input type="file" accept="image/*" id="phIn2" hidden></label></div>
 ${pair?`<div class="ba" id="ba"><img id="baNow" alt="Now ${pair[1].date}"><img id="baThen" alt="Then ${pair[0].date}" style="clip-path:inset(0 50% 0 0)"><div class="baLine" id="baLine" style="left:50%"></div><span class="baTag l">THEN</span><span class="baTag r">NOW</span><input type="range" min="0" max="100" value="50" id="baR" aria-label="Slide between then and now"></div>
 <div class="row baCap small mute"><span>${esc(cap(pair[0],"Then"))}</span><span style="text-align:right">${esc(cap(pair[1],"Now"))}</span></div>
 ${pair[0].lb&&pair[1].lb?`<p><b>${pair[1].lb-pair[0].lb>=0?"+":""}${(pair[1].lb-pair[0].lb).toFixed(1)} lb</b> over ${Math.max(1,daysBetween(pair[0].date,pair[1].date))} days</p>`:""}`
 :`<p class="small mute">${ph.length?"Add one more photo to unlock the then-and-now slider.":"Add your first photo. Same spot, same light, every 2–4 weeks."}</p>`}
 ${ph.length>1?`<p class="small mute">Drag the slider. To compare other dates, tap two photos below.</p>`:""}
 <div class="photos" id="photos">${ph.map(x=>`<figure data-act="phSel" data-id="${x.id}" class="${sel.includes(x.id)?"sel":""}"><img data-pid="${x.photo}" alt="Progress ${x.date}"><figcaption>${x.date}${x.lb?` · ${x.lb}`:""}</figcaption></figure>`).join("")}</div>
 ${ph.length?`<button class="btn ghost sm" data-act="phDel">Delete the “Now” photo</button>`:""}</section>`}
async function loadPhotos(){for(const im of $$("img[data-pid]")){const v=await pGet(im.dataset.pid);if(v)im.src=v}
 const pair=cmpPair();if(pair&&$("#baNow")){$("#baNow").src=await pGet(pair[1].photo)||"";$("#baThen").src=await pGet(pair[0].photo)||""}}
function baMove(v){const t=$("#baThen"),l=$("#baLine");if(t)t.style.clipPath=`inset(0 ${100-v}% 0 0)`;if(l)l.style.left=v+"%"}
document.addEventListener("input",e=>{if(e.target.id==="baR")baMove(+e.target.value)});
document.addEventListener("change",async e=>{const t=e.target;if(t.id==="phIn2"&&t.files[0]){const url=await resize(t.files[0]),pid=uid();await pPut(pid,url);const ts=trendInfo();put("photos",{id:pid,pid:S.active,date:dkey(),photo:pid,lb:ts.last||null});checkAch();render()}});
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b)return;
 if(b.dataset.act==="phDel"){const pair=cmpPair();if(!pair)return;const x=pair[1];if(confirm(`Delete the "Now" photo from ${x.date}? Pick another pair first to delete a different one.`)){del("photos",x.id);ui.cmp=[];render()}}});
// ---------- cardio streaks (weekly) ----------
function cardioWeeks(){const set=new Set();myRuns().forEach(r=>set.add(weekStart(r.date)));return set}
function cardioStreak(){const set=cardioWeeks(),thisW=weekStart();let cur=0,w=set.has(thisW)?thisW:addDays(thisW,-7);const doneThis=set.has(thisW);while(set.has(w)){cur++;w=addDays(w,-7)}
 let best=0,run=0;const all=[...set].sort();for(let i=0;i<all.length;i++){run=i&&daysBetween(all[i-1],all[i])===7?run+1:1;best=Math.max(best,run)}
 const rs=myRuns(),thisWeekRuns=rs.filter(r=>weekStart(r.date)===thisW).length,mo=dkey().slice(0,7),moMiles=rs.filter(r=>r.date.startsWith(mo)).reduce((a,r)=>a+(+r.dist||0),0);
 return{cur,best,doneThis,thisWeekRuns,moMiles,last:rs.length?rs.at(-1).date:null}}
function streakCard(){const s=cardioStreak(),flame=s.cur>=4?"🔥":s.cur>=2?"⚡":"👟";
 return`<section class="card" id="streakCard"><h2>${flame} Cardio streak</h2><div class="tot"><div><b>${s.cur}</b> week${s.cur===1?"":"s"}</div><div><b>${s.best}</b> best</div><div><b>${s.thisWeekRuns}</b> this week</div></div>
 <p class="small mute">${s.doneThis?"This week is counted.":s.cur?"Log a run or cardio session before Saturday to keep it alive.":"Log any run or cardio session to start a streak."} A week counts with at least one logged run, mile test or cardio session.${s.moMiles?` ${s.moMiles.toFixed(1)} miles so far this month.`:""}</p></section>`}
// ---------- food picker helpers ----------
const CHAINS=[["inn_","In-N-Out"],["chip_","Chipotle"],["sub_","Subway"],["panda_","Panda Express"],["sbux_","Starbucks"],["cfa_","Chick-fil-A"],["epl_","El Pollo Loco"]];
const chainOf=f=>(CHAINS.find(([k])=>f.id.startsWith(k))||[])[1]||"Other";
function recentFoods(n=6){const seen=new Set(),out=[];for(const l of mine("logs").sort((a,b)=>b.date<a.date?-1:b.date>a.date?1:(b.updated||0)-(a.updated||0))){const k=l.n+"|"+l.k;if(seen.has(k)||/^Food$/.test(l.n))continue;seen.add(k);out.push({n:l.n,k:l.k,p:l.p});if(out.length>=n)break}return out}
document.addEventListener("input",e=>{if(e.target.id!=="fSearch")return;const q=e.target.value.trim().toLowerCase();
 $$("#sheetCard .fi").forEach(b=>b.classList.toggle("hidden",!!q&&!b.textContent.toLowerCase().includes(q)));
 $$("#sheetCard details.fg").forEach(d=>{const any=[...d.querySelectorAll(".fi")].some(b=>!b.classList.contains("hidden"));d.classList.toggle("hidden",!!q&&!any);if(q)d.open=any;});});
// ---------- grocery list from the meal plan ----------
const staples=p=>p.staples||DEFAULT_STAPLES;
function autoPlan(p){const out={};const days=7,by=t=>RECIPES.filter(r=>r.tags.includes(t));
 const need={};for(const s of p.slots||[]){const tg=s.tag;if(!tg)continue;if(tg==="breakfast")need.breakfast=days;else if(tg==="shake")need.shake=days;else if(tg==="lunch")need.lunch=s.road?5:days}
 const spread=(t,n)=>{const rs=by(t);if(!rs.length||!n)return;const base=Math.floor(n/rs.length);rs.forEach((r,i)=>{out[r.id]=(out[r.id]||0)+base+(i<n%rs.length?1:0)})};
 spread("breakfast",need.breakfast);spread("shake",need.shake);spread("lunch",need.lunch);return out}
function groceryAll(pr,p){const base=grocery(pr).map(x=>({...x,k:x.name+"|"+x.u,src:"plan"})),gk=S.active+":"+pr.week,rec=S.col.grocery[gk]||{},extra=(rec.extra||[]).map((x,i)=>({name:x.n,u:x.u||"",aisle:x.a||"Extras",q:x.q||1,k:x.n+"|x"+i,src:"extra",i}));
 const st=staples(p).map((x,i)=>x.on?{name:x.n,u:x.u,aisle:x.a,q:x.q,k:x.n+"|"+x.u,src:"staple",i}:null).filter(Boolean);
 const m={};for(const x of [...base,...st]){if(m[x.k]){m[x.k].q+=x.q}else m[x.k]={...x}}
 return[...Object.values(m),...extra].sort((a,b)=>a.aisle<b.aisle?-1:a.aisle>b.aisle?1:a.name<b.name?-1:1)}
function groceryView(pr,p){const gk=S.active+":"+pr.week,gc=(S.col.grocery[gk]||{chk:{}}).chk||{},g=groceryAll(pr,p);let aisle="";
 return`<section class="card"><h2>🛒 Grocery list</h2><p class="small mute">Built from this week's meal plan, plus your car-stash staples.</p>${g.length?g.map(x=>{const h=x.aisle!==aisle?`<h4>${aisle=x.aisle}</h4>`:"";
  return h+`<label class="chk big"><input type="checkbox" data-act="gChk" data-k="${esc(x.k)}" ${gc[x.k]?"checked":""}> <span>${+(+x.q).toFixed(2)} ${esc(x.u)} ${esc(x.name)}${x.src==="extra"?` <button class="x" data-act="gxDel" data-i="${x.i}" aria-label="Remove">✕</button>`:""}</span></label>`}).join(""):"<p class='mute'>Add servings in Plan or turn on a staple below.</p>"}
 <div class="row"><input id="gxN" placeholder="Add item (e.g. paper towels)"><button class="btn sec" data-act="gxAdd">Add</button></div>
 <button class="btn ghost" data-act="gClear">Uncheck all</button><button class="btn sec" data-act="gShare">Share / copy list</button>
 <details ${ui.stOpen?"open":""}><summary>🧊 Car stash &amp; staples (weekly)</summary>${staples(p).map((x,i)=>`<div class="li"><label class="chk grow"><input type="checkbox" data-act="stOn" data-i="${i}" ${x.on?"checked":""}> ${esc(x.n)}</label><span class="row"><button class="pill" data-act="stQ" data-i="${i}" data-n="-1">−</button><b>${x.q}</b><button class="pill" data-act="stQ" data-i="${i}" data-n="1">+</button></span></div>`).join("")}</details></section>`}
function groceryText(pr,p){return"Grocery list\n"+groceryAll(pr,p).map(x=>`- ${+(+x.q).toFixed(2)} ${x.u} ${x.name}`.replace(/  +/g," ")).join("\n")}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-act]");if(!b)return;const a=b.dataset.act,d=b.dataset,p=P();if(!p)return;
 switch(a){
 case"autoPlan":{const items=autoPlan(p);if(!Object.keys(items).length){toast("Add breakfast, shake or lunch meals to your schedule first");break}const r=prepRec();r.items=items;put("prep",r);render();toast("Plan filled from your meal schedule");break}
 case"gxAdd":{const n=$("#gxN").value.trim();if(!n)break;const r=prepRec(),k=S.active+":"+r.week,g=S.col.grocery[k]||{id:k,pid:S.active,chk:{}};(g.extra=g.extra||[]).push({n,q:1,u:"",a:"Extras"});put("grocery",g);render();break}
 case"gxDel":{const r=prepRec(),k=S.active+":"+r.week,g=S.col.grocery[k];if(g&&g.extra){g.extra.splice(+d.i,1);put("grocery",g);render()}break}
 case"stOn":{ui.stOpen=1;const st=JSON.parse(JSON.stringify(staples(p)));st[+d.i].on=b.checked?1:0;p.staples=st;put("profiles",p);render();break}
 case"stQ":{ui.stOpen=1;const st=JSON.parse(JSON.stringify(staples(p)));st[+d.i].q=Math.max(1,st[+d.i].q+(+d.n));p.staples=st;put("profiles",p);render();break}
 case"pmult":ui.mult=+d.m;sheet(foodPicker(ui.pslot));break;
 }});
