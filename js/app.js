'use strict';
/* HYPERIONX workout app. Data: LIB, ROUT, MUS, BODY (js/data.js); EX, REV, MN, TX (js/i18n.js).
   Every button carries data-act (handled by ACT) and every field data-in (handled by IN). */
{
/* ---------- helpers ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let acctSwitching=false;/* Phase 4B.1 follow-up: true while one owner's data is put aside; no write may reach storage until the page reloads */
/* account data (Phase 4B.1 follow-up): everything that belongs to the owner on screen */
const ACCT_KEYS=['gym.hist','gym.routines','gym.bw','gym.meas','gym.cardio','gym.stretch','gym.photos','gym.settings','gym.program','gym.lang','gym.cur','gym.profile','gym.food','gym.myfood',
  'gym.sync','gym.timer','gym.cc','gym.vbt','gym.wkSeen','gym.pgopen','gym.lastBk','gym.gsx','gym.cdK'],ACCT_SET=new Set(ACCT_KEYS);
/* final hardening: '' normal; 'owner' an account's data could not be put aside (storage full) and stays locked in place;
   'busy' an account switch is unfinished (another tab, or interrupted). While locked the app reads none of the account
   data (every account key reads as empty) and writes none of it: nothing is shown, nothing is deleted. */
let acctLocked='',acctPage=null;/* acctPage: the owner whose data this page loaded; a write for any other owner is refused */
/* another tab changed the owner, or a switch has started: this page must not write. Returns true when the write is refused. */
function acctStale(){if(acctPage===null)return false;try{if((localStorage.getItem('gym.owner')||'')===acctPage&&!localStorage.getItem('gym.acct.txn'))return false}catch{return false}
  if(!acctSwitching){acctSwitching=true;setTimeout(()=>location.reload(),50)}return true}
const ls={get(k,d){if(acctLocked&&k!=='gym.lang'&&ACCT_SET.has(k))return d;try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch{return d}},set(k,v){if(acctSwitching||(acctLocked&&ACCT_SET.has(k))||(ACCT_SET.has(k)&&acctStale()))return true;try{localStorage.setItem(k,JSON.stringify(v));if(k in lsPend){delete lsPend[k];setTimeout(()=>lsDone())}return true}catch(e){lsFail++;lsPend[k]=v;lsErr=e&&e.name||'';setTimeout(()=>lsWarn());return false}}};
/* B1: a write that fails (storage full or blocked) is counted and shown; nothing already saved is touched, because a failed setItem leaves the old value in place */
/* lsPend: every key whose last write failed, with the value it should hold. lsBlk: the browser refuses storage altogether.
   finPend: id of a workout whose finish could not be saved. Nothing counts as saved until lsPend is empty. */
let lsFail=0,lsErr='',lsPend={},lsBlk=false,finPend=null;
const lsBad=()=>lsBlk||Object.keys(lsPend).length>0;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
/* ---------- Phase 4B.1 follow-up: shared-device account isolation ----------
   The normal storage keys (the workspace) always hold exactly one owner's data: one account (gym.owner = its uid) or
   data not linked to any account (guest, no gym.owner). Every other owner's data is kept unchanged under
   gym.acct.<owner>.<key> (guest: gym.acct.-.<key>) and is never shown, uploaded or synced until that owner signs in
   again. Nothing is ever moved into another account without the user's explicit choice. Switching stops sync, blocks
   writes and reloads the page, so no data of the previous owner stays in memory. Photo images stay in IndexedDB by id;
   only the owner's photo list makes them visible. No existing key changes its format. */
const ACCT_LISTS=['gym.hist','gym.routines','gym.bw','gym.meas','gym.cardio','gym.stretch','gym.photos'];
const ACCT_DATA=[...ACCT_LISTS,'gym.program','gym.cur','gym.profile','gym.food','gym.myfood'];
const acctOwner=()=>{try{return localStorage.getItem('gym.owner')||''}catch{return''}};
const acctPre=o=>`gym.acct.${o||'-'}.`;
const acctMeta=o=>{try{return JSON.parse(localStorage.getItem(acctPre(o)+'meta')||'null')}catch{return null}};
/* personal data in the workspace (pre '') or in a kept owner's data; settings and language alone do not count */
function acctHasData(pre=''){for(const k of ACCT_DATA){const v=localStorage.getItem(pre+k);if(v==null)continue;let x;try{x=JSON.parse(v)}catch{return true}
  if(Array.isArray(x)?x.length:x&&(typeof x!=='object'||Object.keys(x).length))return true}return false}
/* owners whose data is kept on this device: [{id, email, name, t}] (id '' = guest) */
function acctList(){const o=[];try{for(let i=0;i<localStorage.length;i++){const m=/^gym\.acct\.([^.]+)\.meta$/.exec(localStorage.key(i)||'');if(m){const x=acctMeta(m[1]==='-'?'':m[1]);if(x)o.push({...x,id:m[1]==='-'?'':m[1]})}}}catch{}return o}
/* the raw sync record of the workspace (read directly: while locked, ls.get hides it) */
const acctSyRaw=()=>{try{return JSON.parse(localStorage.getItem('gym.sync')||'{}')||{}}catch{return{}}};
/* ---------- switch journal (final hardening): every switch is recorded in gym.acct.txn before anything moves ----------
   {id, f: from, t: to, p: phase, at, lang}. Phases: 'w' waiting for other tabs (nothing moved), 'c' copying `from` aside
   (the workspace is untouched until gym.acct.<from>.meta is written, which commits the copy), 'o' opening `to` (the
   workspace was cleared; `to`'s kept keys are moved in one by one, each removed from the kept copy only after it is in
   place). After a crash or reload, acctResume finishes a committed switch or undoes an uncommitted one; no step loses or
   mixes data, and while a switch is unfinished the app stays locked. Phase codes have one letter, so rewriting the
   journal never needs more storage. */
const TXN='gym.acct.txn';
const acctTxn=()=>{try{return JSON.parse(localStorage.getItem(TXN)||'null')}catch{return null}};
function acctTxnSet(j){try{localStorage.setItem(TXN,JSON.stringify(j));return true}catch{return false}}
/* keep the workspace as `from`'s data, then open `to`'s kept data (or an empty workspace). true: done; false: if the
   journal is gone nothing was changed, otherwise the switch is pending and the app must stay locked. */
function acctMove(from,to,meta,j0){const P=acctPre(from),kept=[];
  if(from===to||acctMeta(from)||(j0&&acctTxn()?.id!==j0.id)){if(j0&&acctTxn()?.id===j0.id)localStorage.removeItem(TXN);return false}
  const j={...(j0||{id:uid()}),f:from,t:to,p:'c',at:Date.now(),lang:localStorage.getItem('gym.lang')};if(!acctTxnSet(j))return false;
  try{for(const k of ACCT_KEYS){const v=localStorage.getItem(k);if(v!=null){localStorage.setItem(P+k,v);kept.push(k)}}localStorage.setItem(P+'meta',JSON.stringify({...(meta||{}),t:Date.now(),keys:kept}))}
  catch{for(const k of kept)localStorage.removeItem(P+k);localStorage.removeItem(P+'meta');localStorage.removeItem(TXN);return false}
  return acctFinish(j)}
/* the copy of `from` is committed: clear the workspace, open `to`. Can run again from any point. */
function acctFinish(j){if(j.p==='c'){for(const k of ACCT_KEYS)localStorage.removeItem(k);j.p='o';if(!acctTxnSet(j))return false}
  const Q=acctPre(j.t),back=acctMeta(j.t);let ok=true;
  if(back){for(const k of back.keys||[]){const v=localStorage.getItem(Q+k);if(v==null)continue;try{localStorage.setItem(k,v);localStorage.removeItem(Q+k)}catch{ok=false}}if(ok)localStorage.removeItem(Q+'meta')}
  try{if(localStorage.getItem('gym.lang')==null&&j.lang!=null)localStorage.setItem('gym.lang',j.lang);if(j.t)localStorage.setItem('gym.owner',j.t);else localStorage.removeItem('gym.owner')}catch{ok=false}
  if(ok)localStorage.removeItem(TXN);return ok}
/* after a crash or a reload in the middle of a switch: undo it if the copy was not committed, otherwise finish it */
function acctResume(j){if(!j)return true;if(j.p==='w'||(j.p==='c'&&!acctMeta(j.f))){const P=acctPre(j.f);if(!acctMeta(j.f))for(const k of ACCT_KEYS)localStorage.removeItem(P+k);localStorage.removeItem(TXN);return true}
  return acctFinish(j)}
/* every switch made while the app runs: one tab at a time (Web Locks where the browser has them), announced in the journal
   first and started after a short pause, so other tabs stop writing before anything is copied */
function acctSwitch(from,to,meta){acctSwitching=true;
  const run=async()=>{if(acctTxn()||acctOwner()!==(from&&from[0]!=='~'?from:''))return false;const j={id:uid(),f:from,t:to,p:'w',at:Date.now()};if(!acctTxnSet(j))return false;
    await new Promise(r=>setTimeout(r,350));return acctMove(from,to,meta,j)};
  try{if(navigator.locks)return navigator.locks.request('hx-acct',run)}catch{}return run()}
/* Phase 4B.2 legacy checkpoint: data with no account whose sync record shows it was synced with an account before
   (versions up to gym-v91 signed out without putting it aside). Its owner is uncertain, so at start-up it is moved into
   its own hidden kept copy (gym.acct.~<id>.*), never shown, uploaded or merged. It is offered back only to an account
   whose own cloud data proves this device synced with it (acctLegacyCheck), and only with the user's confirmation. */
const acctIsLegacy=s=>!!s&&!s.uid&&!!(s.email||Object.values(s.snap||{}).some(v=>v&&Object.keys(v).length));
/* start-up, before any data is read */
try{const j=acctTxn();
  if(j){acctLocked='busy';/* finished below by this tab, unless another tab is still switching */}
  else{const o=acctOwner(),s=acctSyRaw();
    if(o&&s.uid!==o&&sessionStorage.getItem('hx.own')!==o){/* an account's data must not be on screen while that account is not signed in */
      if(acctMove(o,'',{email:s.email||'',name:s.name||''})){if(s.uid){/* a sync record of another account is not part of o's data */localStorage.removeItem(acctPre(o)+'gym.sync');const m=acctMeta(o);if(m){m.keys=m.keys.filter(k=>k!=='gym.sync');localStorage.setItem(acctPre(o)+'meta',JSON.stringify(m))}}}
      else acctLocked=acctTxn()?'busy':'owner'}
    else if(!o&&s.uid)localStorage.setItem('gym.owner',s.uid);/* signed in before this version: the data already belongs to that account */
    else if(!o&&acctIsLegacy(s)&&acctHasData()){/* Phase 4B.2 legacy checkpoint: synced before, owner uncertain: hidden and isolated */
      if(acctMove('~'+uid(),'',{legacy:true,email:String(s.email||''),t:Date.now()}))sessionStorage.setItem('hx.legHid','1');else acctLocked=acctTxn()?'busy':'legacy'}}}catch{}
if(!acctLocked)acctPage=acctOwner();
if(acctLocked==='busy'){const fin=()=>{let ok=false;try{ok=acctResume(acctTxn())}catch{}if(ok){acctSwitching=true;location.reload()}else{acctLocked='stuck';setTimeout(()=>{try{render()}catch{}})}};
  try{if(navigator.locks)navigator.locks.request('hx-acct',{ifAvailable:true},l=>{if(l)fin()});/* held: the other tab's switch reloads this one */
    else setTimeout(()=>{const j=acctTxn();if(!j||Date.now()-(j.at||0)>5000)fin();else setTimeout(()=>location.reload(),3000)},500)}catch{}}
/* another tab switched owner or started a switch: reload so this tab never writes the previous owner's data back */
addEventListener('storage',e=>{if(e.key==='gym.owner'||e.key===TXN||e.key===null){if(e.key===TXN&&!e.newValue&&acctLocked!=='busy'&&!acctSwitching&&acctOwner()===acctPage)return;acctSwitching=true;location.reload()}});
const DAY=864e5,RESTS=[30,45,60,90,120,150,180,240,300],PLATES=[25,20,15,10,5,2.5,1.25];
const first=(...a)=>a.find(x=>x!==undefined&&x!==null&&x!=='')??'';

let lang=LANGS.some(l=>l.k===ls.get('gym.lang','he'))?ls.get('gym.lang','he'):'he',T=TX[lang];
const L1=()=>LANGS.find(l=>l.k===lang);
const loc=()=>L1().loc;
/* names saved in English (e.g. a workout started while the app was in English) still show in the current language */
const REV1={};for(const[h,e]of Object.entries(EX)){const k=e.toLowerCase();if(!(k in REV1))REV1[k]=h}
const nm=n=>{const k=EX[n]?n:(REV1[String(n).toLowerCase()]||n);return lang==='he'?k:lang==='ru'?(EXR[k]||EX[k]||n):(EX[k]||n)};
const mn=k=>MN[k][{he:0,en:1,ru:2}[lang]]||MN[k][1];
const tipOf=n=>lang==='ru'?TIPR[n]||'':TIP[n]?.[lang==='en'?1:0]||'';
const num=(n,d=1)=>(+n||0).toLocaleString(loc(),{maximumFractionDigits:d});
const fmtD=t=>new Date(t).toLocaleDateString(loc(),{weekday:'long',day:'numeric',month:'long'});
const fmtS=t=>new Date(t).toLocaleDateString(loc(),{day:'numeric',month:'numeric'});
const fmtM=t=>new Date(t).toLocaleDateString(loc(),{month:'long',year:'numeric'});
const fmtDur=ms=>{const m=Math.max(0,Math.round(ms/6e4));return m<60?`${m} ${T.min}`:`${Math.floor(m/60)}:${String(m%60).padStart(2,'0')} ${T.hr}`};
const clock=ms=>{const s=Math.max(0,Math.floor(ms/1e3)),h=Math.floor(s/3600),m=Math.floor(s/60)%60,x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`};
const e1rm=(w,r)=>w>0&&r>0?Math.round(r===1?w:w*(1+r/30)):0;
const sx=s=>`<bdi dir="ltr">${esc(wS(first(s.w,'0')))}×${esc(s.r)}</bdi>`;
const doneSets=e=>e.sets.filter(s=>s.done&&!s.wu);
const vol=w=>w.ex.reduce((a,e)=>a+doneSets(e).reduce((b,s)=>b+(+s.w||0)*(+s.r||0),0),0);
const nSets=w=>w.ex.reduce((a,e)=>a+doneSets(e).length,0);
const weekStart=t=>{const d=new Date(t);d.setHours(0,0,0,0);d.setDate(d.getDate()-d.getDay());return d.getTime()};
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()};
const keyT=k=>{const[y,m,d]=String(k).split('-').map(Number);const t=new Date(y,m,d,12).getTime();return isFinite(t)?t:Date.now()};
const kpi=(v,l)=>`<div><b>${v}</b><span>${l}</span></div>`;

/* ---------- state ---------- */
const DEF={rest:90,bar:20,restBy:{},plan:JSON.parse(JSON.stringify(PLAN0)),prog:true,range:[8,12],remT:'18:00',vid:{},tSound:true,tVib:true,tNotif:false,tLock:false};
const RANGES=[[6,10],[8,12],[12,15]];
const inClaude=!!window.claude?.use;
const st=Object.assign({},DEF,ls.get('gym.settings',{}));
/* weight unit: everything is stored in kg; lbs is only how weights are shown and typed */
const LB=2.20462262,isLb=()=>st.unit==='lb';
const wU=kg=>isLb()?(+kg||0)*LB:(+kg||0);                     /* kg -> shown unit */
const wK=u=>isLb()?(+u||0)/LB:(+u||0);                        /* shown unit -> kg */
const nW=(kg,d=1)=>num(wU(kg),d);
const wS=v=>v===''||v==null||isNaN(+v)?(v??''):String(isLb()?+(+v*LB).toFixed(1):+(+v).toFixed(2));           /* stored kg string -> shown string */
const wIn=v=>{v=String(v??'').trim().replace(',','.');return v===''||!isLb()||isNaN(+v)?v:String(+(+v/LB).toFixed(4))};/* typed string -> stored kg string */
const rKg=x=>isLb()?Math.round(x*100)/100:Math.round(x*10)/10;
const lbR5=kg=>Math.round(kg*LB/5)*5/LB;                        /* nearest 5 lbs, back in kg */
const barW=()=>isLb()?(st.barLb||45):st.bar,barOpts=()=>isLb()?[45,35,25]:[20,15,10],setBar=v=>{if(isLb())st.barLb=+v;else st.bar=+v;saveSt()};
const barLab=b=>isLb()?`\u2066${b} lbs\u2069`:`${b} ${T.kg}`;
const plates=()=>isLb()?[45,35,25,10,5,2.5]:PLATES;
function uTx(t){if(!isLb())return t;const Rp=x=>typeof x==='string'?x.replace(/ק״ג|\bkg\b|кг/g,'lbs'):x,
  F=f=>typeof f!=='function'?f:(...a)=>{const r=f(...a);return r&&typeof r==='object'?Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Rp(v)])):Rp(r)};
  return {...t,kg:'lbs',weight:'lbs',bwA:Rp(t.bwA),kVol7:Rp(t.kVol7),rmBest:F(t.rmBest),cantExact:F(t.cantExact),coI_pr:F(t.coI_pr),
    bwBad:Rp(t.bwBad).replace('20','44').replace('400','880'),pfBad:Rp(t.pfBad).replace('30–300','66–660'),
    progP:Rp(t.progP).replace(/2[.,]5 lbs/,'@@').replace(/5 lbs/,'10 lbs').replace('@@','5 lbs')}}
T=uTx(TX[lang]);
const saveSt=()=>ls.set('gym.settings',st);
const restFor=n=>st.restBy[n]||st.rest;

const byStart=l=>l.sort((a,b)=>b.start-a.start);
const byMade=l=>l.sort((a,b)=>(b.created||0)-(a.created||0));
const byT=l=>l.sort((a,b)=>b.t-a.t);
const merge=(sort,...lists)=>{const m=new Map();lists.flat().forEach(x=>x&&x.id&&m.set(x.id,x));return sort([...m.values()])};

let hist=byStart(ls.get('gym.hist',[])),routines=byMade(ls.get('gym.routines',[])),bw=byT(ls.get('gym.bw',[]));
let libG='',planDay=new Date().getDay();
let cur=ls.get('gym.cur',null),tab='now',progEx='',hq='',status='';
let prevMap={},bests={},chartPts=[];
const saveCur=()=>ls.set('gym.cur',cur);

/* ---------- storage: the account's db when it allows, else this device ---------- */
let wcol=null,rcol=null,bcol=null,unsubs=[],cloudOff=false;
const persistLocal=()=>{ls.set('gym.hist',hist);ls.set('gym.routines',routines);ls.set('gym.bw',bw)};
function goLocal(){
  if(cloudOff)return;cloudOff=true;wcol=rcol=bcol=null;
  unsubs.forEach(f=>{try{f()}catch{}});unsubs=[];
  hist=merge(byStart,ls.get('gym.hist',[]),hist);routines=merge(byMade,ls.get('gym.routines',[]),routines);bw=merge(byT,ls.get('gym.bw',[]),bw);
  persistLocal();status=`<p class="sub">${T.saveFail}</p>`;render();
}
const colOf=k=>k==='w'?wcol:k==='b'?bcol:rcol;
async function put(kind,o){
  if(kind==='w')hist=merge(byStart,hist,[o]);else if(kind==='b')bw=merge(byT,bw,[o]);else routines=merge(byMade,routines,[o]);
  const c=colOf(kind);
  if(c){try{await c.doc(o.id).set(o)}catch{goLocal()}}else persistLocal();
}
async function del(kind,id){
  if(kind==='w')hist=hist.filter(x=>x.id!==id);else if(kind==='b')bw=bw.filter(x=>x.id!==id);else routines=routines.filter(x=>x.id!==id);
  const c=colOf(kind);
  if(c){try{await c.doc(id).delete()}catch{goLocal()}}else persistLocal();
}
async function connect(){try{
  const [d,u]=await Promise.all([window.claude?.use?.('db'),window.claude?.use?.('user')]);
  if(!d||!u)return;const id=await u.id();if(!id||cloudOff)return;
  wcol=d.collection('data/users/'+id);rcol=d.collection('data/users/'+id+'/lists/routines');bcol=d.collection('data/users/'+id+'/lists/bw');
  const sync=(col,key,ok,apply)=>{let local=ls.get(key,[]),moving=false;
    const un=col.onSnapshot(snap=>{if(cloudOff)return;
      const remote=snap.docs.map(x=>x.data()).filter(ok);
      if(!snap.metadata?.fromCache&&local.length&&!moving){moving=true;const ids=new Set(remote.map(r=>r.id));
        Promise.all(local.filter(x=>!ids.has(x.id)).map(x=>col.doc(x.id).set(x))).then(()=>{ls.set(key,[]);local=[]}).catch(goLocal)}
      apply(remote,local);status='';
      if(!document.activeElement?.closest?.('#view input,#view textarea'))render()},goLocal);
    if(typeof un==='function')unsubs.push(un)};
  sync(wcol,'gym.hist',x=>x&&x.id&&x.start&&Array.isArray(x.ex),(r,l)=>{hist=merge(byStart,r,l)});
  sync(rcol,'gym.routines',x=>x&&x.id&&Array.isArray(x.ex),(r,l)=>{routines=merge(byMade,r,l)});
  sync(bcol,'gym.bw',x=>x&&x.id&&+x.t&&+x.kg>0,(r,l)=>{bw=merge(byT,r,l)});
}catch{}}

/* ---------- derived data ---------- */
function derive(){
  prevMap={};bests={};
  for(const w of hist)for(const e of w.ex){
    const d=doneSets(e).filter(s=>+s.r>0);if(!d.length)continue;
    if(!prevMap[e.name]&&!w.dl)prevMap[e.name]=d;
    const b=bests[e.name]||(bests[e.name]={w:0,rm:0});
    for(const s of d){b.w=Math.max(b.w,+s.w||0);b.rm=Math.max(b.rm,e1rm(+s.w||0,+s.r))}
  }
}
/* Double progression: work in a rep range at one weight; once every top set reaches the top of the range, add weight and start again at the bottom. */
const LEGS=new Set([...LIB['רגליים'],'דדליפט']);
function suggest(n){
  const p=prevMap[n];if(!st.prog||!p)return null;const[lo,hi]=st.range;
  const W=Math.max(...p.map(s=>+s.w||0)),top=p.filter(s=>(+s.w||0)===W),reps=top.map(s=>+s.r),fs=top.map(s=>+s.f||0);
  const hard=fs.includes(3),easy=fs.every(f=>f===1),inc=EQ(n)==='db'?2:LEGS.has(n)?5:2.5;
  if(isDeload())return W>0?{w:String(rndW(n,W*.7)),r:String(Math.max(...reps)),k:'deload'}:{w:'',r:String(Math.max(1,Math.ceil(Math.max(...reps)*.6))),k:'deload'};
  if(W<=0)return hard?{w:'',r:String(Math.max(...reps)),k:'hold'}:{w:'',r:String(Math.max(...reps)+(easy?2:1)),k:easy?'easy':'bw'};
  if(hard)return{w:String(W),r:String(Math.min(...reps)),k:'hold'};
  const up=()=>String(isLb()?+lbR5(W+(EQ(n)==='db'?5:LEGS.has(n)?10:5)/LB).toFixed(4):W+inc);
  if(easy&&Math.min(...reps)>=lo)return{w:up(),r:String(Math.min(...reps)>=hi?lo:Math.min(...reps)),k:'easy'};
  if(reps.every(r=>r>=hi))return{w:up(),r:String(lo),k:'up'};
  return{w:String(W),r:String(Math.max(lo,Math.min(hi,Math.min(...reps)+1))),k:'reps'};
}
const ph=(e,j)=>{const x=e.sets[j];if(x?.wu)return{w:x.w,r:x.r};const ws=e.sets.filter(q=>!q.wu);j=Math.max(0,ws.indexOf(x));
  const g=suggest(e.name);if(g)return{w:first(g.w,prevMap[e.name]?.[j]?.w),r:g.r};const p=prevMap[e.name];return{w:first(p?.[j]?.w,ws[j-1]?.w,p?.at(-1)?.w),r:first(p?.[j]?.r,ws[j-1]?.r,p?.at(-1)?.r)}};
const setLab=(e,j)=>{const x=e.sets[j];let k=0;for(let q=0;q<=j;q++)if(!!e.sets[q].wu===!!x.wu)k++;return x.wu?T.wuShort+k:String(k)};
function muscleLoad(ws){const m={};for(const w of ws)for(const e of w.ex){const mm=MUS[e.name];if(!mm)continue;const n=doneSets(e).length;
  mm[0].forEach(k=>m[k]=(m[k]||0)+n);mm[1].forEach(k=>m[k]=(m[k]||0)+n/2)}return m}
/* Recovery: every set leaves fatigue on its muscles that fades over a muscle-specific window (big muscles take longer, more sets take longer). */
const RECH={qd:72,hm:72,gl:72,lb:72,lt:60,ub:60,ch:60,fd:48,sd:48,tr:42,bi:42,fa:36,cf:36,ab:36};
function fatigue(t,ws){const f={};
  for(const[w,load]of ws){const h=(t-(w.end||w.start))/36e5;if(h<0||h>110)continue;
    for(const k in load){if(!RECH[k]||!load[k])continue;const R=RECH[k]*(.6+.4*Math.min(1,load[k]/8)),rem=1-h/R;if(rem>0)f[k]=Math.min(1,(f[k]||0)+Math.min(1,.3+load[k]*.12)*rem)}}
  return f}
/* with no workout logged yet there is nothing to base a readiness score on, so screens show "no data" instead of 100% */
const recNo=()=>!hist.length&&!(cur&&nSets(cur));
function recovery(){const t=Date.now(),ws=[...(cur?[cur]:[]),...hist.filter(w=>w.start>t-6*DAY)].map(w=>[w,muscleLoad([w])]),f0=fatigue(t,ws),r={},eta={};
  for(const k in RECH)r[k]=Math.round(100*(1-(f0[k]||0)));
  const open=Object.keys(r).filter(k=>r[k]<90);
  for(let h=1;h<=110&&open.some(k=>!eta[k]);h++){const f=fatigue(t+h*36e5,ws);for(const k of open)if(!eta[k]&&(f[k]||0)<=.1)eta[k]=h}
  return{r,eta}}
const grpReady=(r,g)=>Math.round(MUS[g][0].reduce((a,k)=>a+r[k],0)/MUS[g][0].length);
/* recovery states, always shown with a word: below 50 % fatigued, 50-89 % recovering, 90 %+ ready */
const recSt=v=>v>=90?2:v>=50?1:0,recWord=v=>T.recLeg[recSt(v)];
/* Phase 3B step 6: the colour follows the state instead of blending (approved scale: red / amber / green, grey = no data) */
const recCol=v=>['var(--hi)','var(--warn)','var(--ok)'][recSt(v)];
const recFill=v=>v>=90?'color-mix(in srgb,var(--ok) 42%,var(--mus))':recCol(v);
const musGrp=k=>Object.keys(LIB).find(g=>MUS[g]?.[0].includes(k));
let rmAll=false;
function recFig(r,cls){const lab=Object.keys(r).sort((a,b)=>r[a]-r[b]).map(k=>`${mn(k)} ${r[k]}%`).join(', ');
  return figSVG(ks=>{const vs=ks.map(k=>kv(r,k)).filter(v=>v!=null);if(!vs.length)return'var(--mus)';const v=Math.min(...vs);return v>=90?'color-mix(in srgb,var(--ok) 62%,var(--mus))':recCol(v)},lab,cls)}
let mapMode=ls.get('gym.map','rec')==='week'?'week':'rec';
function mapCard(last7){
  const seg=`<div class="seg mseg">${[['rec',T.recT],['week',T.weekT]].map(([m,l])=>`<button id="mm-${m}" data-act="mapMode" data-m="${m}" aria-pressed="${mapMode===m}">${l}</button>`).join('')}</div>`;
  if(mapMode==='week'){const ld=muscleLoad(last7),max=Math.max(1,...Object.values(ld)),sets=last7.reduce((a,w)=>a+w.ex.reduce((b,e)=>b+doneSets(e).length,0),0);
    const lab=Object.keys(ld).filter(k=>ld[k]>0).sort((a,b)=>ld[b]-ld[a]).map(mn).join(', ')||T.none;
    mapInfo=r=>{const k=BREG[r]?.find(x=>kv(ld,x)!=null)||BREG[r]?.[0];if(!k||!MN[k])return'';const v=kv(ld,k)||0;return`${esc(mn(k))} · ${v?T.bmSetsOf(Math.round(v*10)/10):T.bmRest}`};
    return `<div class="mapcard">${seg}<div class="bmx">${bmStat(last7.length,T.bmWk)}${figHero(ks=>{const v=Math.max(0,...ks.map(k=>kv(ld,k)||0));return v?`color-mix(in srgb,var(--hi) ${Math.round(35+65*v/max)}%,var(--mus))`:'var(--mus)'},lab)}${bmStat(sets,T.bmSets)}</div>${bmSide()}<p class="bmtip" aria-live="polite">${T.bmTap}</p><p class="cap">${T.weekMap}</p></div>`}
  /* Phase 3B step 6: counts per state, the estimate note up front, a selected-muscle panel (word, %, ready time, its exercises)
     and a muscle list that selects on the figure, for keyboard and screen readers. The calculation is unchanged. */
  const{r,eta}=recovery(),K=Object.keys(RECH),groups=Object.keys(LIB).filter(g=>g!=='בטן').map(g=>[g,grpReady(r,g)]).sort((a,b)=>b[1]-a[1]);
  const lastT=hist.length?Math.max(...hist.map(w=>w.end||w.start)):0,hrs=lastT?(Date.now()-lastT)/36e5:0,ready=K.filter(k=>r[k]>=90).length;
  const nd=recNo(),C=[0,0,0];K.forEach(k=>C[recSt(r[k])]++);
  mapInfo=x=>{const k0=BREG[x]?.find(q=>kv(r,q)!=null);if(!k0||!MN[k0])return'';const k=k0==='ob'?'ab':k0,v=r[k];if(nd)return`<b>${esc(mn(k0))}</b> · ${T.hRdNone}`;const g=musGrp(k);
    return`<b>${esc(mn(k0))}</b> <span class="rst rs${recSt(v)}"><i></i>${recWord(v)}</span> <bdi>${T.recPct(v)}</bdi>${v<90&&eta[k]?' · '+T.recIn(eta[k]):''}${g?` <button class="slink bmgo" data-act="libGo" data-g="${esc(g)}">${T.rmFor(esc(nm(g)))}</button>`:''}`};
  const lab=Object.keys(r).sort((a,b)=>r[a]-r[b]).map(k=>`${mn(k)} ${r[k]}% ${recWord(r[k])}`).join(', ');
  const rows=K.slice().sort((a,b)=>r[a]-r[b]),low=rows.filter(k=>r[k]<90),shown=rmAll?rows:low.slice(0,4);
  const li=k=>`<li><button data-act="musPick" data-k="${k}" aria-pressed="false"><span class="rmn">${esc(mn(k))}</span><span class="trk" aria-hidden="true"><i style="width:${Math.max(4,r[k])}%;background:${recCol(r[k])}"></i></span><span class="rst rs${recSt(r[k])}"><i></i>${recWord(r[k])} <bdi>${r[k]}%</bdi></span><small>${r[k]<90?T.recIn(eta[k]||'110+'):''}</small></button></li>`;
  return `<div class="mapcard">${seg}${nd?'':`<div class="rcnt">${[0,1,2].map(x=>`<span class="rs${x}"><i></i><b><bdi>${C[x]}</bdi></b> ${T.recLeg[x]}</span>`).join('')}</div>`}<p class="note rmest">${T.recP}</p>
   <div class="bmx">${lastT?(hrs<48?bmStat(Math.max(0,Math.round(hrs)),T.bmHours):bmStat(Math.floor(hrs/24),T.bmDays)):bmStat('–',T.bmDays)}${figHero(ks=>{const vs=ks.map(k=>kv(r,k)).filter(v=>v!=null);if(nd||!vs.length)return'var(--mus)';return recFill(Math.min(...vs))},lab)}${bmStat(nd?'–':`${ready}/${K.length}`,T.bmReady)}</div>${bmSide()}<p class="bmtip" aria-live="polite">${T.bmTap}</p>
   ${nd?`<div class="rleg">${T.recLeg.map((l,i)=>`<span class="rs${i}"><i></i>${l}</span>`).join('')}<span class="rs-"><i></i>${T.hRdNone}</span></div><p class="cap">${T.recNone}</p>`
    :`${shown.length?`<ul class="rmus" aria-label="${T.rmList}">${shown.map(li).join('')}</ul>`:`<p class="cap">${T.recAll}</p>`}<button class="slink rmall" id="rmall" data-act="rmAll" aria-expanded="${rmAll}">${rmAll?T.rmLess:T.rmAll(K.length)}</button>
   <p class="rbest">${T.recBest}</p><div class="rgroups">${groups.slice(0,3).map(([g,v])=>`<button data-act="libGo" data-g="${esc(g)}">${exFig(g,'rg')}<b>${esc(nm(g))}</b><span class="rst rs${recSt(v)}"><i></i>${recWord(v)} <bdi>${v}%</bdi></span></button>`).join('')}</div>`}</div>`}
const loadOf=names=>{const m={};names.forEach(n=>{const mm=MUS[n];if(mm){mm[0].forEach(k=>m[k]=(m[k]||0)+1);mm[1].forEach(k=>m[k]=(m[k]||0)+.5)}});return m};
function streak(){const has=new Set(hist.map(h=>weekStart(h.start)));let w=weekStart(Date.now());if(!has.has(w))w=weekStart(w-1);let n=0;while(has.has(w)){n++;w=weekStart(w-1)}return n}
function series(name){return hist.slice().reverse().map(w=>{const e=w.ex.find(x=>x.name===name);if(!e)return null;const d=doneSets(e).filter(s=>+s.r>0);if(!d.length)return null;
  const top=d.reduce((a,s)=>(+s.w||0)>(+a.w||0)?s:a,d[0]);
  return{t:w.start,w:+top.w||0,r:+top.r,rm:Math.max(...d.map(s=>e1rm(+s.w||0,+s.r))),vol:d.reduce((a,s)=>a+(+s.w||0)*(+s.r),0)}}).filter(Boolean)}

/* ---------- body figures ---------- */
const poly=(list,dx,c)=>`<g transform="translate(${dx} 0)">${list.map(([k,p])=>`<polygon points="${p}" fill="${c(k)}"/>`).join('')}</g>`;
/* Anatomical figures (js/body.js) live once in a hidden sprite; each figure only sets a fill per muscle region through CSS variables. */
const BREG={},bRegion=k=>k.join('');
function bodySprite(){if(document.getElementById('bdsprite'))return;const VB={m:['0 0 724 1448','724 0 724 1448'],w:['-50 -40 734 1538','756 0 774 1448']};let h='';
  for(const g of['m','w'])['f','b'].forEach((sd,i)=>{h+=`<symbol id="bd-${g}${sd}" viewBox="${VB[g][i]}">${BODY2[g][sd].map(([k,d])=>{const r=bRegion(k);BREG[r]=k;return`<path d="${d}" style="fill:var(--b-${r});stroke:var(--bst);stroke-width:var(--bsw);stroke-linejoin:round;paint-order:stroke;mix-blend-mode:var(--bbl,normal)"/>`}).join('')}</symbol>`});
  const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.id='bdsprite';el.setAttribute('aria-hidden','true');el.style.cssText='position:absolute;width:0;height:0;overflow:hidden';el.innerHTML=h;document.body.prepend(el)}
const bSex=()=>{try{return prof&&prof.sex==='f'?'w':'m'}catch(e){return'm'}};
const SIL=new Set(['h','hr','x','-']);
const bVars=c=>{bodySprite();return Object.entries(BREG).map(([r,k])=>`--b-${r}:${SIL.has(k[0])?(k[0]==='hr'?'var(--sil2)':'var(--sil)'):c(k)}`).join(';')};
const bUse=(g,dx=0)=>`<use href="#bd-${g}f" x="${dx}" y="0" width="100" height="200"/><use href="#bd-${g}b" x="${dx+100}" y="0" width="100" height="200"/>`;
const figSVG=(c,label,cls)=>/\bbig\b/.test(cls)?figBig(c,label,cls):`<svg class="fig bfig ${cls}" viewBox="0 0 200 200" role="img" aria-label="${esc(label)}" style="${bVars(c)}">${bUse(bSex())}</svg>`;
/* the large map: muscles with their own sheen, a soft colour glow, spotlight, floor shadows and front/back labels */
function figBig(c,label,cls){const g=bSex(),base=bVars(c),
  over=v=>Object.keys(BREG).map(r=>`--b-${r}:${typeof v==='function'?v(BREG[r]):v}`).join(';');
  return `<svg class="fig bfig figx ${cls}" viewBox="-4 -6 208 226" role="img" aria-label="${esc(label)}" style="${base}"><defs>
  <linearGradient id="fxS" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".5" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
  <radialGradient id="fxF"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <radialGradient id="fxL" cy=".42" r=".5"><stop offset="0" stop-color="var(--figlt)" stop-opacity=".16"/><stop offset="1" stop-color="var(--figlt)" stop-opacity="0"/></radialGradient>
  <filter id="fxG" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter></defs>
  <ellipse cx="50" cy="96" rx="52" ry="98" fill="url(#fxL)"/><ellipse cx="150" cy="96" rx="52" ry="98" fill="url(#fxL)"/>
  <ellipse cx="50" cy="199" rx="26" ry="4" fill="url(#fxF)"/><ellipse cx="150" cy="199" rx="26" ry="4" fill="url(#fxF)"/>
  <g class="fxg" filter="url(#fxG)" style="${over(k=>SIL.has(k[0])?'transparent':c(k))};--bsw:0">${bUse(g)}</g>
  <g class="fxm">${bUse(g)}</g>
  <g class="fxs" style="${over('url(#fxS)')};--bsw:0;--bbl:soft-light">${bUse(g)}</g>
  <text x="50" y="216" class="fxl">${T.figF}</text><text x="150" y="216" class="fxl">${T.figB}</text></svg>`}
/* The hero map: one large figure that flips between front and back, muscles shaded as rounded forms; tap a muscle for its status. */
let mapSide=ls.get('gym.mapSide','f')==='b'?'b':'f',mapInfo=()=>'';
/* select a muscle region: highlight it on the figure, show its status, mark it in the muscle list */
function musShow(rg,key){const t=mapInfo(rg);document.querySelectorAll('.bmface path.sel').forEach(p=>p.classList.remove('sel'));
  document.querySelectorAll(`.bmface path[data-r="${rg}"]`).forEach(p=>p.classList.add('sel'));const tip=document.querySelector('.bmtip');if(tip&&t)tip.innerHTML=t;
  const ks=BREG[rg]||[];document.querySelectorAll('.rmus button').forEach(b=>b.setAttribute('aria-pressed',String(key?b.dataset.k===key:ks.some(q=>q===b.dataset.k||(b.dataset.k==='ab'&&q==='ob')))))}
const BVB={m:['0 0 724 1448','724 0 724 1448'],w:['-50 -40 734 1538','756 0 774 1448']};
function figHero(c,label){const g=bSex(),base=bVars(c),over=v=>Object.keys(BREG).map(r=>`--b-${r}:${typeof v==='function'?v(BREG[r]):v}`).join(';');
  const face=(sd,i)=>`<svg class="bfig bmface bm-${sd}" viewBox="-8 -6 116 214" role="img" aria-label="${esc(label)} · ${sd==='f'?T.figF:T.figB}" style="${base}">${i?'':`<defs>
   <radialGradient id="bmR" cx=".4" cy=".32" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".35" stop-color="#fff" stop-opacity=".1"/><stop offset=".65" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
   <radialGradient id="bmF"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
   <radialGradient id="bmL" cy=".4" r=".55"><stop offset="0" stop-color="var(--figlt)" stop-opacity=".2"/><stop offset="1" stop-color="var(--figlt)" stop-opacity="0"/></radialGradient>
   <filter id="bmG" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="5"/></filter></defs>`}
   <ellipse cx="50" cy="98" rx="58" ry="104" fill="url(#bmL)"/><ellipse cx="50" cy="201" rx="30" ry="4.5" fill="url(#bmF)"/>
   <g class="fxg" filter="url(#bmG)" style="${over(k=>SIL.has(k[0])?'transparent':c(k))};--bsw:0"><use href="#bd-${g}${sd}" width="100" height="200"/></g>
   <svg class="fxm" viewBox="${BVB[g][i]}" width="100" height="200">${BODY2[g][sd].map(([k,d])=>{const r=bRegion(k);return`<path d="${d}" style="fill:var(--b-${r})"${SIL.has(k[0])?'':` data-act="musTap" data-r="${r}"`}/>`}).join('')}</svg>
   <g class="fxs" style="${over('url(#bmR)')};--bsw:0"><use href="#bd-${g}${sd}" width="100" height="200"/></g></svg>`;
  return `<div class="bmfig"><div class="bmfl${mapSide==='b'?' bk':''}">${face('f',0)}${face('b',1)}</div></div>`}
const bmStat=(v,l)=>`<div class="bmst"><b><bdi>${v}</bdi></b><span>${l}</span></div>`;
const bmSide=()=>`<div class="seg bmsd">${['f','b'].map(x=>`<button data-act="mapSide" data-s="${x}" aria-pressed="${mapSide===x}">${x==="f"?T.bmFront:T.bmBack}</button>`).join('')}</div>`;
const kv=(o,k)=>o[k==='ob'?'ab':k];
function exFig(n,cls){const m=MUS[n];if(!m)return`<span class="fig nofig ${cls}"></span>`;const[p,s]=m;
  return figSVG(ks=>ks.some(k=>p.includes(k))?'var(--hi)':ks.some(k=>s.includes(k))?'var(--hi2)':'var(--mus)',p.map(mn).join(', '),cls)}
function heatFig(load,cls){const max=Math.max(1,...Object.values(load));
  const lab=Object.keys(load).filter(k=>load[k]>0).sort((a,b)=>load[b]-load[a]).map(mn).join(', ')||T.none;
  return figSVG(ks=>{const v=Math.max(0,...ks.map(k=>kv(load,k)||0));return v?`color-mix(in srgb,var(--hi) ${Math.round(30+70*v/max)}%,var(--mus))`:'var(--mus)'},lab,cls)}
const musTxt=n=>{const m=MUS[n];return m?`<span class="mus"><i>${esc(m[0].map(mn).join(' · '))}</i>${m[1].length?' · '+esc(m[1].map(mn).join(' · ')):''}</span>`:''};

/* ---------- views ---------- */
/* home: the four quick actions as one compact grid */
function qGrid(){const ws=weekStart(Date.now()),m=cdWeekMin(ws),today=hist.some(w=>dayKey(w.start)===dayKey(Date.now())),r=today?'post':'warm';
  const t=(act,ico,b,sm,cls='')=>`<button class="qtile ${cls}" ${act}><i class="qic">${ico}</i><b>${b}</b><small>${sm}</small></button>`;
  return `<h3 class="qah">${T.qaH}</h3><div class="qgrid">
   ${t('data-act="random"','<i class="ldice" aria-hidden="true"></i>',T.qaRand,T.qaRandS,'qrand')}
   ${cc?t('data-act="cdOpen"',cdIco(cc.k),`${T.cdLive}`,`<span class="cdclk" dir="ltr">${clk(cdEl())}</span>`,'qcd live'):t('data-act="cdOpen"',cdIco('heart'),T.cdH,T.cdWk(m),'qcd')}
   ${t('data-act="stOpen"',stIco(r),T.stH,`${stMin(r)} ${T.cdMin}`,'qst')}
   ${t('data-act="blank"','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',T.qaEmpty,T.qaEmptyS,'qblank')}</div>`}
/* first steps for a new user: three ticks, then it goes away */
function gsCard(S){if(ls.get('gym.gsx',0))return'';const st3=[[profOk(),T.gsProf,T.gsProfS,'data-act="navGo" data-go="nutri"'],[!!prog,T.gsProg,T.gsProgS,'data-act="coachPlan"'],[hist.length>0,T.gsWk,T.gsWkS,S.act]];
  const n=st3.filter(x=>x[0]).length;if(n===3)return'';
  return `<section class="gscard"><div class="gsh"><div><b>${T.gsH}</b><small>${T.gsN(n,3)}</small></div><button class="icon x" data-act="gsHide" aria-label="${T.close}">✕</button></div>
   <div class="gsbar"><i style="width:${n/3*100}%"></i></div>
   <ol class="gsl">${st3.map(([ok,b,sm,act],i)=>`<li><button ${ok?'class="ok" tabindex="-1" aria-disabled="true"':act}><span class="gsn">${ok?'✓':i+1}</span><span><b>${b}</b><small>${sm}</small></span>${ok?'':'<i class="lchev" aria-hidden="true"></i>'}</button></li>`).join('')}</ol></section>`}
/* first steps on one line: progress and the next step (Phase 3B step 5); the full card is gone, the steps are the same */
function gsLine(S){if(ls.get('gym.gsx',0))return'';const st3=[[profOk(),T.gsProf,'data-act="navGo" data-go="nutri"'],[!!prog,T.gsProg,'data-act="coachPlan"'],[hist.length>0,T.gsWk,S.act]];
  const n=st3.filter(x=>x[0]).length;if(n===3)return'';const nx=st3.find(x=>!x[0]);
  return `<div class="hxline gsline"><button ${nx[2]}><span class="gsn">${n}/3</span><span><b>${T.gsH}</b><small>${nx[1]}</small></span><i class="lchev" aria-hidden="true"></i></button><button class="x" data-act="gsHide" aria-label="${T.close}">✕</button></div>`}
function viewStart(){
  const now=Date.now(),wk=hist.filter(w=>w.start>=weekStart(now)).length,last7=hist.filter(w=>w.start>now-7*DAY),last=hist[0];
  const card=(title,exs,attrs,extra)=>`<div class="rt">${heatFig(loadOf(exs),'rf')}<button class="rtb" ${attrs}><b>${esc(title)}</b><span>${exs.map(x=>esc(nm(x))).join(' · ')}</span></button>${extra}</div>`;
  const S=sessInfo();
  return `<h2 class="vh">${T.today}</h2>${dash(S,wk)}
  <section class="hero" id="hxmap"><div>${mapCard(last7)}</div>
  <div class="hside">
   ${histBtn()+qGrid()}
   <div class="qrow">${last&&!/repeat/.test(S.act)?`<button class="ghost" data-act="repeat" data-id="${esc(last.id)}"><b>${T.repeatBtn}</b><span>${esc(nm(last.name))} · ${esc(fmtS(last.start))}</span></button>`:''}${/blank/.test(S.act)?'':`<button class="ghost" data-act="blank" hidden><b>${T.blank}</b><span>${T.blankSub}</span></button>`}</div></div></section>
  <h3>${T.myRoutines}</h3>
  ${routines.length?`<div class="routines">${routines.map(r=>card(nm(r.name),r.ex,`data-act="ur" data-id="${esc(r.id)}"`,`<button class="x" data-act="urDel" data-id="${esc(r.id)}" aria-label="${T.del}">✕</button>`)).join('')}</div>`:`<p class="sub">${T.noRoutines}</p>`}
  <h3>${T.readyRoutines}</h3>
  <div class="routines">${ROUT.map((r,i)=>card(nm(r.n),r.ex,`data-act="rt" data-i="${i}"`,'')).join('')}</div>`;
}
/* ---------- dashboard (home top) ---------- */
/* the least recovered main muscle of a list of exercises: {k,v} (v in %) */
function sessScore(ex,r){const ks=[...new Set(ex.flatMap(n=>MUS[n]?.[0]||[]))].filter(k=>r[k]!=null);if(!ks.length)return null;const k=ks.reduce((a,b)=>r[b]<r[a]?b:a);return{k,v:r[k]}}
function sessInfo(){const dow=new Date().getDay(),pd=prog?prog.days.findIndex(d=>d.dow===dow):-1;
  if(pd>=0){const d=prog.days[pd],L=d[pgVar()],sc=sessScore(L.map(x=>x.n),recovery().r);return{t:T.split[d.t],sub:T.pgWeek(pgVar())+(isDeload()?' · '+T.dlOn:''),ex:L.map(x=>x.n),sets:L.reduce((a,x)=>a+(+x.s||3),0),act:`data-act="pgStart" data-i="${pd}"`,alt:`data-act="pgDay" data-i="${pd}"`,altL:T.pgOpen,note:sc&&sc.v<60?T.recWarn(esc(mn(sc.k)),sc.v):''}}
  const tg=(st.plan[dow]||[]).filter(g=>LIB[g]);
  if(tg.length){const per=tg.length>1?3:5,ex=tg.flatMap(g=>LIB[g].slice(0,per)),r=recovery().r,tired=tg.filter(g=>MUS[g]).map(g=>[g,grpReady(r,g)]).sort((a,b)=>a[1]-b[1])[0];
    return{t:tg.map(g=>nm(g)).join(' + '),sub:'',ex,sets:ex.length*3,act:'data-act="startToday"',alt:'data-act="tab" data-t="lib"',altL:T.editPlan,warn:tired&&tired[1]<60?T.recWarn(esc(nm(tired[0])),tired[1]):''}}
  const last=hist[0];
  if(last){const ex=last.ex.map(e=>e.name),rep={t:nm(last.name),sub:T.repeat,ex,sets:last.ex.reduce((a,e)=>a+doneSets(e).length,0)||ex.length*3,act:`data-act="repeat" data-id="${esc(last.id)}"`,alt:'data-act="tab" data-t="lib"',altL:T.editPlan};
    /* no program day and no weekly plan: do not suggest repeating a session whose muscles are still recovering.
       Suggest the freshest of the user's routines and the ready routines instead; repeating stays one tap away. */
    const r=recovery().r,s0=sessScore(ex,r);
    if(s0&&s0.v<90){const key=a=>[...a].sort().join('|'),same=key(ex);
      const best=[...routines.map(x=>({n:x.name,ex:x.ex,act:`data-act="ur" data-id="${esc(x.id)}"`})),...ROUT.map((x,i)=>({n:x.n,ex:x.ex,act:`data-act="rt" data-i="${i}"`}))]
        .filter(c=>c.ex.length&&key(c.ex)!==same).map(c=>({...c,s:sessScore(c.ex,r)})).filter(c=>c.s).sort((a,b)=>b.s.v-a.s.v)[0];
      if(best&&best.s.v>=60&&best.s.v>s0.v)return{t:nm(best.n),sub:T.hxFresh,ex:best.ex,sets:best.ex.length*3,act:best.act,alt:`data-act="repeat" data-id="${esc(last.id)}"`,altL:T.hxRepAlt(esc(nm(last.name))),note:T.hxFreshWhy(esc(mn(s0.k)),s0.v),fresh:1};
      if(s0.v<60)rep.note=T.recWarn(esc(mn(s0.k)),s0.v)}
    return rep}
  return{t:T.hFree,sub:T.todayRest,ex:[],sets:0,act:'data-act="blank"'}}
const smooth=pts=>pts.map((p,i)=>{if(!i)return`M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;const a=pts[i-2]||pts[i-1],b=pts[i-1],c=p,d=pts[i+1]||p;
  return`C${(b[0]+(c[0]-a[0])/6).toFixed(1)} ${(b[1]+(c[1]-a[1])/6).toFixed(1)} ${(c[0]-(d[0]-b[0])/6).toFixed(1)} ${(c[1]-(d[1]-b[1])/6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`}).join('');
function spark(vals,w,h,pad,fill){const n=vals.length;if(n<2)vals=[.35,.35],w=w;const mx=Math.max(...vals),mn0=Math.min(...vals),rg=mx-mn0||1,N=vals.length;
  const pts=vals.map((v,i)=>[pad+(w-2*pad)*i/(N-1),h-pad-(h-2*pad)*(n<2?.3:.08+.84*(v-mn0)/rg)]),d=smooth(pts),L=pts[N-1];
  return{d,area:`${d}L${L[0].toFixed(1)} ${h}L${pts[0][0].toFixed(1)} ${h}Z`,L,empty:n<2}}
function glowRing(f){const C=2*Math.PI*50,c2=2*Math.PI*38;
  return `<svg class="gring" viewBox="0 0 124 124" aria-hidden="true"><circle cx="62" cy="62" r="50" class="gtr"/><circle cx="62" cy="62" r="50" class="gar" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C*(1-Math.max(.02,f))).toFixed(1)}"/>
  <circle cx="62" cy="62" r="38" class="gin" style="stroke-dasharray:${(c2*.86).toFixed(1)} ${(c2*.14).toFixed(1)}"/></svg>`}
function dash(S,wk){
  const nd=recNo(),{r}=recovery(),ks=Object.keys(r),avg=Math.round(ks.reduce((a,k)=>a+r[k],0)/ks.length),rd=ks.filter(k=>r[k]>=90).length,
    /* the average can stay high while a few muscles are still fatigued (one bench set: 92% with chest at 58%), so "full recovery" needs every muscle ready */
    lv=avg<60?2:avg>=85&&rd===ks.length?0:1,last=hist[0];
  const days=last?Math.max(0,Math.floor((new Date().setHours(0,0,0,0)-new Date(last.start).setHours(0,0,0,0))/DAY)):0;
  /* session forecast: last volume of each planned exercise, planned sets, typical duration */
  const est=S.ex.reduce((a,n)=>a+(series(n).at(-1)?.vol||0),0),recent=hist.slice(0,10),vmax=Math.max(est,...recent.map(vol),1);
  const durs=hist.slice(0,6).map(w=>(w.end||0)-w.start).filter(d=>d>5*6e4&&d<4*36e5),dur=S.sets?Math.round(durs.length?durs.reduce((a,b)=>a+b,0)/durs.length/6e4:S.sets*2.6):0;
  const bar=(l,v,f)=>`<div class="obar"><span>${l}</span><b>${v}</b><i><em style="width:${Math.round(Math.max(.03,Math.min(1,f))*100)}%"></em></i></div>`;
  const tv=hist.slice(0,8).reverse().map(vol),sp=spark(tv,150,96,6);
  /* weekly load and consistency */
  const goal=Object.values(st.plan).filter(a=>a&&a.length).length||3,ws0=weekStart(Date.now()),wsets=wkSets(hist.filter(w=>w.start>=ws0));
  const tgt=prog?prog.days.reduce((a,d)=>a+d[pgVar()].reduce((b,x)=>b+(+x.s||3),0),0):goal*16;
  const wkc=[6,5,4,3,2,1].map(i=>{const a=weekStart(ws0-i*7*DAY+DAY*3);return hist.filter(w=>weekStart(w.start)===a).length});
  const cons=Math.round(100*wkc.slice(2).reduce((a,c)=>a+Math.min(c,goal),0)/(goal*4)),cs=spark(wkc,110,44,4);
  /* Phase 3B step 5: greeting, notices on one line each, today card with readiness, three key numbers, recovery summary, coach line */
  const hr=new Date().getHours(),who=(prof?.name||'').trim(),pw=hist.filter(w=>w.start>=weekStart(ws0-1)&&w.start<ws0),cv=hist.filter(w=>w.start>=ws0).reduce((a,w)=>a+vol(w),0),pv=pw.reduce((a,w)=>a+vol(w),0);
  const dv=pv?Math.round((cv/pv-1)*100):null,wgoal=prog?prog.days.length:goal,sk=streak();
  const gs=Object.keys(LIB).filter(g=>MUS[g]&&g!=='בטן').map(g=>[g,grpReady(r,g)]),sg=new Set(S.ex.flatMap(n=>Object.keys(LIB).filter(g=>MUS[g]&&MUS[n]&&MUS[g][0].some(k=>MUS[n][0].includes(k)))));
  const rows=gs.sort((a,b)=>(sg.has(b[0])-sg.has(a[0]))||a[1]-b[1]).slice(0,3);
  const dl=dlCard(),co=dl&&coBrief().k==='dl'?dl:coCard()+dl;
  const notes=[syBanner(),gsLine(S),wkBanner(),phBanner()].filter(Boolean).join('');
  const meta=[S.ex.length?T.hxEx(S.ex.length):'',S.sets?T.hxSets(S.sets):'',dur?T.hxMin(dur):''].filter(Boolean).join(' · ');
  const num=(v,l)=>`<div class="hxnum"><b dir="ltr">${v}</b><span>${l}</span></div>`;
  return `<section class="dash hxhome">
  <div class="hxgreet"><small>${esc(fmtD(Date.now()))}</small><h2 class="hxhi">${T.coHi[hr<12?0:hr<18?1:2]}${who?`, <bdi>${esc(who)}</bdi>`:''}</h2></div>
  ${notes?`<div class="hxnotes">${notes}</div>`:''}
  <div class="hx-card hx-card--hero hxtoday">
   <div class="hxtd"><span class="hxey">${T.hxToday}${S.sub?` · ${esc(S.sub)}`:''}</span><b class="sst">${esc(S.t)}</b>${meta?`<p class="hxmeta">${meta}</p>`:''}
    ${S.ex.length?`<ul class="hxex">${S.ex.slice(0,3).map(n=>`<li>${esc(nm(n))}</li>`).join('')}${S.ex.length>3?`<li class="more">${T.hxMore(S.ex.length-3)}</li>`:''}</ul>`:''}</div>
   <div class="hxring" role="img" aria-label="${T.hReady} ${nd?'–':avg}"><div class="hxrg">${glowRing(nd?0:avg/100)}<b class="rdn" dir="ltr">${nd?'–':avg}</b></div><span class="rdst">${nd?T.hRdNone:T.hRdSt[lv]}</span></div>
   ${S.warn||S.note?`<p class="rwarn">${S.warn||S.note}</p>`:''}
   ${S.alt?`<button class="slink" ${S.alt}>${S.altL}</button>`:''}</div>
  <div class="hxnums">${num(sk,T.hxStreak)}${num(`${wk}/${wgoal}`,T.hxWeek)}${num(dv==null?'—':(dv>0?'+':'')+dv+'%',T.hxVol)}</div>
  <div class="hx-card hxrec"><div class="hxrh"><b>${T.hxRec}</b><button class="slink" data-act="hxMap">${T.hxMap}</button></div>
   ${nd?'':`<ul class="hxbars">${rows.map(([g,v])=>`<li><span>${esc(nm(g))}</span><i><em style="width:${Math.max(4,v)}%;background:${recCol(v)}"></em></i><b>${T.recPct(v)}</b></li>`).join('')}</ul>`}
   <p class="rdft">${nd?T.hRdNoneTip:T.hRdTip[lv]}</p><small class="hxlast">${last?T.hLast(days):T.hNoLast}${nd?'':` · ${T.hMus(rd,ks.length)}`}</small></div>
  <div class="hxco">${co}</div>
  <button class="gocta" ${S.act}><i class="tmark" aria-hidden="true"></i>${T.hGo}</button>
  </section>`}
function ringCard(wk,stk,v7){
  const goal=Object.values(st.plan).filter(a=>a&&a.length).length||3,f=Math.min(1,wk/goal),C=2*Math.PI*40;
  return `<div class="ringcard"><svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="rtrack"/><circle cx="50" cy="50" r="40" class="rbar" style="--c:${C.toFixed(1)};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C*(1-f)).toFixed(1)}"/></svg>
  <div class="rtext"><b>${T.ringOf(wk,goal)}</b><span>${T.ringT}</span><small>${T.ringGoal(goal)}</small></div>
  <div class="rmini">${kpi(stk,T.kStreak)}${kpi(v7,T.kVol7)}</div></div>`}
function todayCard(){
  const pd=prog?.days.findIndex(d=>d.dow===new Date().getDay());
  if(prog&&pd>=0){const d=prog.days[pd],L=d[pgVar()];return `<div class="today"><span>${T.pgToday} · ${T.pgWeek(pgVar())}</span><b>${T.split[d.t]}</b><p class="tdl">${L.map(x=>esc(nm(x.n))).join(' · ')}</p>
    <div class="row"><button class="pri" data-act="pgStart" data-i="${pd}">${T.startToday}</button><button class="ghost" data-act="pgDay" data-i="${pd}">${T.pgOpen}</button></div></div>`}
  return todayCard0()}
const histBtn=()=>`<button class="hiscta" data-act="tab" data-t="hist"><i class="hisic" aria-hidden="true">${nIco('hist')}</i><span><b>${T.hisH}</b><small>${T.hisSub(hist.length,hist[0]?esc(fmtS(hist[0].start)):'')}</small></span><i class="lchev" aria-hidden="true"></i></button>`;
const rnBtn=()=>`<button class="lostcta" data-act="random"><i class="ldice" aria-hidden="true"></i><span><b>${T.rnH}</b><small>${T.rnSub}</small></span><i class="lchev" aria-hidden="true"></i></button>`;
function todayCard0(){
  const tg=st.plan[new Date().getDay()]||[],r=tg.length?recovery().r:{},tired=tg.filter(g=>MUS[g]).map(g=>[g,grpReady(r,g)]).sort((a,b)=>a[1]-b[1])[0];
  return tg.length?`<div class="today"><span>${T.todayPlan}</span><b>${tg.map(g=>esc(nm(g))).join(' + ')}</b>${tired&&tired[1]<60?`<p class="rwarn">${T.recWarn(esc(nm(tired[0])),tired[1])}</p>`:''}<div class="row"><button class="pri" data-act="startToday">${T.startToday}</button><button class="ghost" data-act="tab" data-t="lib">${T.editPlan}</button></div></div>`
    :`<div class="today"><span>${T.todayRest}</span><div class="row"><button class="ghost sm" data-act="tab" data-t="lib">${T.editPlan}</button></div></div>`;
}
const dayName=d=>new Date(2026,0,4+d).toLocaleDateString(loc(),{weekday:'short'});
let lvF=-1;
/* Phase 3B step 6: exercise library. One search field, one row of muscle-group chips, filters (level, equipment) in a
   sheet, then the list. Tapping an exercise opens its details. Same exercises, groups, search, demos and add flow. */
let eqF='';const EQK=['bb','db','mc','bw'];
const libFiltOk=n=>(lvF<0||LVL(n)===lvF+1)&&(!eqF||EQ(n)===eqF);
function viewLib(){
  const G=Object.keys(LIB),today=new Date().getDay();
  if(!G.includes(libG))libG=(st.plan[today]||[])[0]||G[0];
  const inCur=new Set(cur?.ex.map(e=>e.name)||[]),pd=st.plan[planDay]||[];
  if(libQ.trim())return `<h2>${T.lib}</h2>${libSearchBox()}`;
  const all=LIB[libG],L=all.map((n,i)=>[n,i]).filter(([n])=>libFiltOk(n)),nf=(lvF>=0?1:0)+(eqF?1:0),rv=recNo()?null:grpReady(recovery().r,libG);
  return `<h2>${T.lib}</h2>${libSearchBox()}
  <div class="lbgrp" role="tablist" aria-label="${T.lbGroups}">${G.map((g,i)=>`<button role="tab" id="gt-${i}" data-act="libG" data-g="${esc(g)}" aria-selected="${g===libG}"><span>${esc(nm(g))}</span><small><bdi>${LIB[g].length}</bdi></small></button>`).join('')}</div>
  <section class="lbhd" aria-labelledby="lbh"><div class="lbt"><h3 id="lbh">${esc(nm(libG))}</h3><p>${nf?T.lbShown(L.length,all.length):T.exCount(all.length)}${rv==null?'':` <span class="rchip" style="--rc:${recCol(rv)}">${recWord(rv)} · <bdi>${rv}%</bdi></span>`}</p></div>
   <button class="hx-btn hx-btn--secondary lbsg" data-act="startGroup" data-g="${esc(libG)}" aria-describedby="lbsgp">${T.startGroup(nm(libG))}</button><span class="vh" id="lbsgp">${T.startGroupP}</span>
   <button class="hx-btn hx-btn--secondary lbfb" id="lbfb" data-act="libFilt" aria-haspopup="dialog">${T.lbFilt}${nf?` <b class="lbn"><bdi>${nf}</bdi></b>`:''}</button></section>
  ${nf?`<div class="lbact">${lvF>=0?`<button id="lbx-l" data-act="lvF" data-v="-1" aria-label="${esc(T.lbRm(T.lvls[lvF]))}"><i class="lvd l${lvF}"></i>${T.lvls[lvF]} <span aria-hidden="true">✕</span></button>`:''}${eqF?`<button id="lbx-e" data-act="eqF" data-v="" aria-label="${esc(T.lbRm(T.eqN[eqF]))}">${T.eqN[eqF]} <span aria-hidden="true">✕</span></button>`:''}<button id="lbx-a" class="slink" data-act="libClr">${T.lbClear}</button></div>`:''}
  ${L.length?`<ul class="lblist">${L.map(([n,i])=>{const on=inCur.has(n),lv=LVL(n)-1;return `<li class="lbr"><button class="lbi" id="xi-${i}" data-act="exInfo" data-n="${esc(n)}" aria-haspopup="dialog">${exFig(n,'pf')}<span class="lbx"><b>${esc(nm(n))}</b><small class="lbm">${i<5?`<em class="rec">${T.recStar}</em>`:''}<span><i class="lvd l${lv}"></i> ${T.lvls[lv]}</span><span>· ${T.eqN[EQ(n)]}</span></small>${musTxt(n)}</span><i class="hx-chev" aria-hidden="true"></i></button><button id="al-${i}" class="hx-btn ${on?'hx-btn--secondary':'hx-btn--primary'} lba" data-act="addLib" data-n="${esc(n)}" ${on?'disabled':''} aria-label="${esc((on?T.inW:T.addToW)+': '+nm(n))}">${on?'✓':T.lbAdd}</button></li>`}).join('')}</ul>`
   :`<div class="lbnone"><p class="sub">${T.lbNone}</p><button class="hx-btn hx-btn--secondary" id="lbx-n" data-act="libClr">${T.lbClear}</button></div>`}
  <h3 id="plan">${T.weekPlan}</h3><p class="sub">${T.planHint}</p>
  <div class="week">${[0,1,2,3,4,5,6].map(d=>`<button id="pd-${d}" class="day${d===today?' tdy':''}" data-act="planDay" data-d="${d}" aria-pressed="${d===planDay}"><b>${esc(dayName(d))}${d===today?` · ${T.todayIs}`:''}</b><span>${(st.plan[d]||[]).length?st.plan[d].map(g=>esc(nm(g))).join(' + '):T.restDay}</span></button>`).join('')}</div>
  <div class="chips">${G.map((g,i)=>`<button id="pc-${i}" data-act="planTog" data-g="${esc(g)}" aria-pressed="${pd.includes(g)}">${esc(nm(g))}</button>`).join('')}</div>`;
}
/* filters sheet: level and equipment; both are view filters only (nothing is saved) */
function openLibFilt(){const n=LIB[libG].filter(libFiltOk).length;
  openM(`<div class="row lbfs"><h2 class="grow">${T.lbFilt}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <span class="fl">${T.pgLvl}</span><div class="chips lvf">${[-1,0,1,2].map(l=>`<button id="lf-${l+1}" data-act="lvF" data-v="${l}" aria-pressed="${lvF===l}">${l<0?T.lvlAll:`<i class="lvd l${l}"></i>${T.lvls[l]}`}</button>`).join('')}</div>
  <span class="fl">${T.lbEq}</span><div class="chips">${['',...EQK].map(k=>`<button id="ef-${k||'all'}" data-act="eqF" data-v="${k}" aria-pressed="${eqF===k}">${k?T.eqN[k]:T.lbEqAll}</button>`).join('')}</div>
  <div class="row lbfx"><button class="ghost" id="lbf-clr" data-act="libClr">${T.lbClear}</button><button class="pri grow" id="lbf-go" data-act="close">${T.lbShow(n)}</button></div>`)}
const libFiltRe=id=>{if(mOpen&&$('mp').querySelector('.lbfs')){render();openLibFilt();$(id)?.focus()}else renderKeep(id)};
/* exercise details: muscles, level, equipment, rest, how-to, the lifter's own history and current recovery; add and demo */
function openExInfo(n){derive();const m=MUS[n]||[[],[]],lv=LVL(n)-1,s=series(n),b=bests[n],last=s.at(-1),on=!!cur?.ex.some(e=>e.name===n),nd=recNo(),r=nd?null:recovery().r;
  const rk=[...new Set(m[0].map(k=>k==='ob'?'ab':k))].filter(k=>r&&r[k]!=null);
  openM(`<div class="row"><h2 class="grow">${esc(nm(n))}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="xdtop">${exFig(n,'xdf')}<dl class="xdkv"><div><dt>${T.xdMain}</dt><dd>${esc(m[0].map(mn).join(' · '))||'–'}</dd></div>${m[1].length?`<div><dt>${T.xdHelp}</dt><dd>${esc(m[1].map(mn).join(' · '))}</dd></div>`:''}<div><dt>${T.pgLvl}</dt><dd><i class="lvd l${lv}"></i> ${T.lvls[lv]}</dd></div><div><dt>${T.lbEq}</dt><dd>${T.eqN[EQ(n)]}</dd></div><div><dt>${T.restL}</dt><dd><bdi dir="ltr">${clock(restFor(n)*1e3)}</bdi></dd></div></dl></div>
  ${tipOf(n)?`<h3>${T.xdHow}</h3><p class="tipbig">${esc(tipOf(n))}</p>`:''}
  <h3>${T.xdYou}</h3>${s.length?`<div class="xdh"><div><b><bdi>${s.length}</bdi></b><span>${T.xdSess}</span></div><div><b><bdi dir="ltr">${esc(wS(last.w))}×${esc(last.r)}</bdi></b><span>${T.xdLast} · ${esc(fmtS(last.t))}</span></div><div><b><bdi dir="ltr">${esc(nW(b.rm))}</bdi> <small>${T.kg}</small></b><span>${T.xdBest}</span></div></div><button class="slink" id="xd-prog" data-act="xdProg" data-n="${esc(n)}">${T.xdProg}</button>`:`<p class="sub">${T.xdNoH}</p>`}
  ${rk.length?`<h3>${T.xdRec}</h3><ul class="xdrec">${rk.map(k=>`<li><span>${esc(mn(k))}</span><span class="rst rs${recSt(r[k])}"><i></i>${recWord(r[k])} · <bdi>${r[k]}%</bdi></span></li>`).join('')}</ul><p class="note">${T.recP}</p>`:''}
  <div class="row xdact"><button class="${on?'ghost':'pri'} grow" id="xd-add" data-act="addLib" data-n="${esc(n)}" ${on?'disabled':''}>${on?T.inW:T.addToW}</button>${demoBtn(n,'ghost')}</div>`)}
const sugLine=n=>{const g=suggest(n);return g?`<span class="sug${g.k==='up'||g.k==='easy'?' up':g.k==='hold'?' hold':g.k==='deload'?' dl':''}"><small>${T.sugL.replace(/[:：]\s*$/,'')}</small><b><bdi dir="ltr">${g.w?esc(wS(g.w))+' × ':''}${esc(g.r)}</bdi></b><em>${T['sug_'+g.k]}</em></span>`:''};
function exCard(e,i){
  /* body-weight exercises the lifter logged with body weight before start that way again */
  if(e.bw===undefined&&st.bwEx?.[e.name]&&pKg()){e.bw=true;const k=String(pKg());e.sets.forEach(s=>{if(!s.done&&!s.wu&&s.w==='')s.w=k});saveCur()}
  const p=prevMap[e.name],b=bests[e.name];
  return `<section class="ex" id="ex-${i}">
  <div class="exh">${exFig(e.name,'ex')}<div class="exn">${(t=>t?`<span class="ssb">${t[0]}${t[1]}</span>`:'')(ssTags()[i])}<b>${esc(nm(e.name))}</b>${musTxt(e.name)}<span class="exl">${demoBtn(e.name,'add dlink')}${EQ(e.name)==='bw'?`<button class="add dlink bwb${e.bw?' bwon':''}" data-act="bwFill" data-i="${i}" aria-pressed="${!!e.bw}"><i class="bwic" aria-hidden="true"></i>${T.bwUse}${pKg()?` · <bdi>${nW(pKg())}</bdi> ${T.kg}`:''}</button>`:''}<button class="add dlink vbb" data-act="spot" data-i="${i}"><i class="spic" aria-hidden="true"></i>${T.spBtn}</button>${EQ(e.name)!=='bw'&&!e.sets.some(s=>s.wu||s.done)?`<button class="add dlink wuc" data-act="wu" data-i="${i}">${T.wuBtn}</button>`:''}</span></div>
  <div class="exact"><button class="icon" data-act="exMenu" data-i="${i}" aria-label="${T.options}">⋯</button><button class="icon exdel" data-act="rmEx" data-i="${i}" aria-label="${T.removeEx}"><i aria-hidden="true"></i></button></div></div>
  ${p||suggest(e.name)?`<div class="exmeta">${p?`<span class="prev"><small>${T.prevL.replace(/[:：]\s*$/,'')}</small><bdi dir="ltr">${p.map(sx).join(' · ')}</bdi></span>`:''}${sugLine(e.name)}</div>`:''}
  ${e.note?`<p class="enote">${esc(e.note)}</p>`:''}
  <table class="sets"><thead><tr><th>${T.set}</th><th>${T.weight}</th><th>${T.reps}</th><th><span class="vh">${T.done}</span></th><th></th></tr></thead><tbody>
  ${e.sets.map((s,j)=>{const h=ph(e,j),pr=!s.wu&&s.done&&b&&(+s.w>b.w||e1rm(+s.w,+s.r)>b.rm),L=setLab(e,j);
    return `<tr class="${s.done?'done':''}${s.wu?' wu':''}"><td class="n">${L}${pr?`<small class="badge">${T.pr}</small>`:''}${s.done&&!s.wu?`<button class="fdot${s.f?' f'+s.f:''}" data-act="feelOpen" data-i="${i}" data-j="${j}" aria-label="${T.fQ}${s.f?': '+T.fN[s.f-1]:''}"></button>`:''}</td>
    <td><input inputmode="decimal" enterkeyhint="next" id="w-${i}-${j}" data-in="set" data-f="w" data-i="${i}" data-j="${j}" value="${esc(wS(s.w))}" placeholder="${esc(wS(h.w))}" aria-label="${T.wA(L)}"></td>
    <td><input inputmode="numeric" enterkeyhint="next" id="r-${i}-${j}" data-in="set" data-f="r" data-i="${i}" data-j="${j}" value="${esc(s.r)}" placeholder="${esc(h.r)}" aria-label="${T.rA(L)}"></td>
    <td><button class="chk" id="c-${i}-${j}" data-act="done" data-i="${i}" data-j="${j}" aria-pressed="${s.done}" aria-label="${T.mark(L)}">✓</button></td>
    <td><button class="x" data-act="rmSet" data-i="${i}" data-j="${j}" aria-label="${T.delSet}">✕</button></td></tr>${fq&&fq[0]===i&&fq[1]===j&&s.done?`<tr class="frow"><td colspan="5">${feelBtns(i,j,s.f,'')}</td></tr>`:''}`}).join('')}
  </tbody></table>
  <div class="exf"><button class="add" data-act="addSet" data-i="${i}">${T.addSet}</button><span class="sp"></span><span class="rest">${T.restL} ${clock(restFor(e.name)*1e3)}</span></div></section>`;
}
const ssLinkBtn=(k,on)=>`<div class="sslink${on?' on':''}"><button data-act="ssTog" data-i="${k}" id="ssl-${k}" aria-pressed="${on}">${on?T.ssUnlink:T.ssLink}</button></div>`;
function wBody(c){let out='';for(let i=0;i<c.ex.length;){const M=ssMembers(i),tg=ssTags()[i];
  const cards=M.map((k,x)=>exCard(c.ex[k],k)+(x<M.length-1?ssLinkBtn(k,true):'')).join('');
  out+=M.length>1?`<div class="ssg"><div class="ssh"><b>${T.ssTitle(tg[0])}</b><span>${T.ssP}</span></div>${cards}</div>`:cards;
  const last=M.at(-1);if(last<c.ex.length-1)out+=ssLinkBtn(last,false);i=last+1}return out}
/* ---------- Phase 3B: current-set card ----------
   Shows the next set in the order sets are performed (seq/nextSet, same as gym mode). It writes the same set fields
   through the same handlers: steppers change s.w / s.r like gym mode's gmStep, the fields use the "set" input handler,
   "Done set" calls ACT.done (validation, rest timer, supersets). The full exercise list below stays as it was, so every
   exercise, set, warm-up, superset, option and earlier set can still be edited there. */
/* QA-2: editing a done set updates its chip, the header sets/volume and the PR badge in place (text only, no re-render,
   so the field being typed in keeps focus and the caret) */
function wkLive(i,j){if(!cur)return;const e=cur.ex[i],s=e?.sets[j];if(!s)return;
  const ch=document.querySelector(`.cwchip[data-i="${i}"][data-j="${j}"] bdi`);if(ch)ch.textContent=`${setLab(e,j)} · ${wS(first(s.w,'0'))} × ${s.r}`;
  const a=$('wsets'),v=$('wvol');if(a)a.textContent=nSets(cur);if(v)v.textContent=nW(vol(cur),0);
  const td=$(`w-${i}-${j}`)?.closest('tr')?.querySelector('td.n');if(td){const b=bests[e.name],pr=!s.wu&&s.done&&b&&(+s.w>b.w||e1rm(+s.w,+s.r)>b.rm),bg=td.querySelector('.badge');
    if(pr&&!bg){const f=td.querySelector('.fdot'),h=`<small class="badge">${T.pr}</small>`;f?f.insertAdjacentHTML('beforebegin',h):td.insertAdjacentHTML('beforeend',h)}
    else if(!pr&&bg)bg.remove()}}
/* QA-3: after Done set on a phone, keep the card's weight/reps controls clear of the rest timer, the dock and the
   sticky header: scroll just enough (never hides them under the header when the screen is too short for both) */
function cwReveal(){const f=document.querySelector('#cwc .cwf');if(!f||innerWidth>=760)return;
  const vis=el=>el&&!el.hidden&&getComputedStyle(el).display!=='none'&&el.getBoundingClientRect().height>0,tm=$('timer'),dk=$('dock');
  const low=Math.min(innerHeight,...[tm&&tm.classList.contains('on')?tm:null,dk].filter(vis).map(el=>innerHeight-parseFloat(getComputedStyle(el).bottom)-el.offsetHeight))-8,/* resting position: the timer slides in */
    high=(document.querySelector('header')?.getBoundingClientRect().bottom||0)+8,r=f.getBoundingClientRect();
  let dy=r.bottom>low?r.bottom-low:r.top<high?r.top-high:0;if(r.top-dy<high)dy=r.top-high;
  if(dy)scrollBy({top:dy,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
function cwCard(){const c=cur,q=seq();if(!c||!q.length)return'';const nx=nextSet(),doneN=q.filter(([i,j])=>c.ex[i].sets[j].done).length,pc=Math.round(100*doneN/q.length);
  const prog=`<div class="cwp"><span>${T.wcProg(`<bdi>${doneN}</bdi>`,`<bdi>${q.length}</bdi>`)}</span><span dir="ltr">${pc}%</span><i aria-hidden="true"><em style="width:${pc}%"></em></i></div>`;
  if(!nx)return prog+`<section class="hx-card cw cwall"><h2 class="hx-title">${T.gmAll}</h2><p class="hx-cap">${T.gmAllP}</p></section>`;
  const[i,j]=nx,e=c.ex[i],s=e.sets[j],h=ph(e,j),tag=ssTags()[i],ws=e.sets.filter(x=>!!x.wu===!!s.wu),nth=ws.indexOf(s)+1,p=prevMap[e.name];
  const pj=s.wu?null:p?.[ws.indexOf(s)],sug=!s.wu&&suggest(e.name),stp=gmStepOf(e.name);
  const meta=[sug?`${T.gmTarget} <bdi dir="ltr">${sug.w?esc(wS(sug.w))+' × ':''}${esc(sug.r)}</bdi>`:'',pj?`${T.gmLast} <bdi dir="ltr">${sx(pj)}</bdi>`:''].filter(Boolean).join(' · ');
  const field=(f,lab,val,phv,step,mode)=>`<div class="hx-field"><span class="hx-stepper__label">${lab}</span><div class="hx-stepper">
    <button data-act="cwStep" data-i="${i}" data-j="${j}" data-f="${f}" data-d="-1" aria-label="${T.gmLess(step)}">−</button>
    <input id="cw-${f}" data-in="set" data-f="${f}" data-i="${i}" data-j="${j}" inputmode="${mode}" enterkeyhint="done" value="${esc(val)}" placeholder="${esc(phv)}" aria-label="${lab}">
    <button data-act="cwStep" data-i="${i}" data-j="${j}" data-f="${f}" data-d="1" aria-label="${T.gmMoreA(step)}">+</button></div></div>`;
  const chips=e.sets.map((x,k)=>x.done?`<button class="cwchip" data-act="cwEdit" data-i="${i}" data-j="${k}"><i aria-hidden="true"></i><bdi dir="ltr">${setLab(e,k)} · ${esc(wS(first(x.w,'0')))} × ${esc(x.r)}</bdi></button>`:'').join('');
  /* next up: the following exercises that still have sets to do, in workout order */
  const seen=new Set([i]),up=[];for(const[a,b]of q){if(seen.has(a)||c.ex[a].sets[b].done)continue;seen.add(a);const E=c.ex[a],left=E.sets.filter(x=>!x.done&&!x.wu).length,hh=ph(E,E.sets.findIndex(x=>!x.done));
    up.push(`<button class="hx-row cwup" data-act="cwGo" data-i="${a}"><span class="hx-row__main"><b>${esc(nm(E.name))}</b></span><span class="hx-row__end"><bdi dir="ltr">${left}${hh.r?` × ${esc(hh.r)}`:''}</bdi></span><i class="hx-chev" aria-hidden="true"></i></button>`);if(up.length>=3)break}
  return prog+`<section class="hx-card hx-card--hero cw${s.wu?' cwwu':''}" id="cwc" aria-label="${esc(nm(e.name))}">
    <div class="cwh"><div class="cwt"><span class="cwset">${tag?`${T.ssTitle(tag[0])} · `:''}${(s.wu?T.gmWarmOf:T.gmSetOf)(nth,ws.length)}</span><h2 class="hx-title">${esc(nm(e.name))}</h2>${musTxt(e.name)}</div>${demoBtn(e.name,'cwdemo')}</div>
    ${meta?`<p class="cwmeta">${meta}</p>`:''}
    <div class="cwf">${field('w',`${T.wcW}, ${T.kg}`,wS(s.w),wS(h.w),stp,'decimal')}${field('r',T.reps,s.r,h.r,1,'numeric')}</div>
    ${chips?`<div class="cwchips">${chips}</div>`:''}
    ${fq&&c.ex[fq[0]]?.sets[fq[1]]?.done&&!c.ex[fq[0]].sets[fq[1]].wu?`<div class="cwfeel"><small><bdi dir="ltr">${esc(nm(c.ex[fq[0]].name))} · ${setLab(c.ex[fq[0]],fq[1])}</bdi></small>${feelBtns(fq[0],fq[1],c.ex[fq[0]].sets[fq[1]].f,'cwf2')}</div>`:''}
    <button class="hx-btn hx-btn--primary hx-btn--done hx-btn--block cwdone" data-act="cwDone" data-i="${i}" data-j="${j}"><span>${s.wu?T.gmDone:T.wcDone(setLab(e,j))}</span></button>
  </section>${up.length?`<h3 class="cwnh">${T.wcNext}</h3><div class="cwnext">${up.join('')}</div>`:''}`}
function viewWorkout(){
  const c=cur,body=wBody(c),card=cwCard();
  return `<div class="whead"><input class="wname" id="wname" data-in="wname" value="${esc(nm(c.name))}" aria-label="${T.wname}">
  <div class="wstat"><div><span>${T.hDur}</span><b id="wclock" dir="ltr">${clock(Date.now()-c.start)}</b></div><div><span>${T.hSets}</span><b id="wsets">${nSets(c)}</b></div><div><span>${T.hVol}</span><b><bdi id="wvol">${nW(vol(c),0)}</bdi> <small>${T.kg}</small></b></div></div>
  <p class="legend"><span><i class="lg1"></i>${T.main}</span><span><i class="lg2"></i>${T.helper}</span></p></div>
  ${isDeload()?`<p class="dlnote"><b>${T.dlOn}</b> ${T.dlW}</p>`:''}
  ${card}
  ${c.ex.length?`<button class="ghost gmb" data-act="gm">${T.gmBtn}</button>`:''}
  ${card?`<h3 class="cwnh cwallh">${T.wcAll}</h3>`:''}
  ${body||`<p class="sub empty">${T.noEx}</p>`}
  <div class="wfoot"><button class="ghost" data-act="addEx">${T.addEx}</button><span class="sp"></span><button class="ghost" data-act="cancelW">${T.cancel}</button><button class="pri" data-act="finish">${T.finish}</button></div>`;
}
/* 80×5, 80×5, 80×5 → 80×5 ×3 */
function setRuns(L){const out=[];for(const s of L){const k=wS(first(s.w,'0'))+'×'+s.r,o=out.at(-1);if(o&&o.k===k)o.n++;else out.push({k,s,n:1})}
  return out.map(o=>`<bdi dir="ltr">${esc(wS(first(o.s.w,'0')))}×${esc(o.s.r)}${o.n>1?`<em class="srn"> ×${o.n}</em>`:''}</bdi>`).join('<i class="sdot"> · </i>')||'—'}
function histList(){
  const q=hq.trim().toLowerCase();
  const list=[...hist.filter(w=>!q||[w.name,nm(w.name),...w.ex.flatMap(e=>[e.name,nm(e.name)])].some(s=>String(s).toLowerCase().includes(q))),
    ...cardio.filter(x=>!q||[T.cdH,T.cdN[x.k],x.k,'cardio'].some(s=>String(s).toLowerCase().includes(q))).map(x=>({...x,start:x.t,cd:1})),
    ...stLog.filter(x=>!q||[T.stH,T.stR[x.r][0],'stretch'].some(s=>String(s).toLowerCase().includes(q))).map(x=>({...x,start:x.t,sx:1}))].sort((a,b)=>b.start-a.start);
  let lastM='';
  return list.map(w=>{const m=fmtM(w.start),head=m!==lastM?`<li class="mh">${esc(m)}</li>`:'';lastM=m;
    if(w.cd)return head+cdItem(w);
    if(w.sx)return head+stItem(w);
    return head+`<li class="hw">${heatFig(muscleLoad([w]),'hf')}<div class="hb"><div class="hd"><b>${esc(nm(w.name))}</b><small>${esc(fmtD(w.start))} · ${fmtDur((w.end||w.start)-w.start)} · ${nSets(w)} ${T.sets} · ${nW(vol(w),0)} ${T.kg}</small></div>
    <ul class="hel">${w.ex.map(e=>`<li><span>${esc(nm(e.name))}</span><small>${setRuns(doneSets(e))}</small></li>`).join('')}</ul>
    <div class="row ha"><button class="ghost sm" data-act="repeat" data-id="${esc(w.id)}">${T.repeatBtn}</button><button class="ghost sm" data-act="saveRt" data-id="${esc(w.id)}">${T.saveAsRoutine}</button></div></div><button class="x hdel" data-act="delW" data-id="${esc(w.id)}" aria-label="${T.del}" title="${T.del}">✕</button></li>`}).join('')||`<li class="sub">${T.noMatch}</li>`;
}
function viewHist(){
  if(!hist.length&&!cardio.length&&!stLog.length)return `<button class="ghost sm hback" data-act="tab" data-t="now">${lang==='he'?'→':'←'} ${T.hisBack}</button><h2>${T.hist}</h2><p class="sub es es-h">${T.histEmpty}</p>${status}`;
  return `<button class="ghost sm hback" data-act="tab" data-t="now">${lang==='he'?'→':'←'} ${T.hisBack}</button><h2>${T.hist}</h2><p class="sub">${T.histSub(hist.length)}${cardio.length?' · '+T.cdCount(cardio.length):''}${stLog.length?' · '+T.stCountH(stLog.length):''}</p>${status}
  <input type="search" id="hq" data-in="hq" value="${esc(hq)}" placeholder="${T.hSearch}" aria-label="${T.hSearch}">
  <ul class="hist" id="hlist">${histList()}</ul>`;
}
function heatCal(){
  const counts={};hist.forEach(w=>{const k=dayKey(w.start);counts[k]=(counts[k]||0)+1});cardio.forEach(x=>{const k=dayKey(x.t);counts[k]=(counts[k]||0)+1});stLog.forEach(x=>{const k=dayKey(x.t);counts[k]=(counts[k]||0)+.5});
  const d=new Date(weekStart(Date.now()));d.setDate(d.getDate()-77);const now=Date.now();let out='';
  for(let i=0;i<84;i++){const t=d.getTime(),c=counts[dayKey(t)]||0;out+=`<i class="${t>now?'f':c>1?'c2':c?'c1':''}" title="${esc(fmtS(t))}${c?' · '+c:''}"></i>`;d.setDate(d.getDate()+1)}
  return `<div class="cal" aria-hidden="true">${out}</div><p class="note">${T.calNote}</p>`;
}
/* stats is split into pages: one topic at a time, tabs at the top */
const SUBS=['sum','ach','str','cd','st','body'];let stSub=SUBS.includes(ls.get('gym.stsub','sum'))?ls.get('gym.stsub','sum'):'sum';
/* Phase 3B step 7: Stats overview "Progress" card. A period switch (4 weeks, 12 weeks, 1 year; view state only), one large
   estimated-max trend for the lift chosen from the three most logged in the period, three totals for the period and its
   records. New records are the weekly summary's records (weekRep) of every week in the period, counted once per exercise, so a
   record shown for a week is always counted for a period that contains it. */
let stPer=84,stLift='';
function prsWin(from,to){const by={};
  for(let ws=weekStart(from);ws<to;ws=weekStart(ws+7.5*DAY))for(const p of weekRep(ws).prs){const w=hist.find(w=>w.ex.some(e=>e.sets.includes(p.s)));
    if(!w||w.start<from||w.start>=to)continue;if(!by[p.n]||w.start>by[p.n].t)by[p.n]={n:p.n,rm:p.rm,d:p.d,s:p.s,t:w.start}}
  return Object.values(by).sort((a,b)=>b.t-a.t)}
function stProgress(){const now=Date.now(),from=now-stPer*DAY,W=hist.filter(w=>w.start>=from);
  const uses={};W.forEach(w=>w.ex.forEach(e=>{if(doneSets(e).some(x=>+x.r>0&&+x.w>0))uses[e.name]=(uses[e.name]||0)+1}));
  const lifts=Object.keys(uses).sort((a,b)=>uses[b]-uses[a]).slice(0,3);if(!lifts.includes(stLift))stLift=lifts[0]||'';
  const P=stLift?series(stLift).filter(p=>p.t>=from):[],last=P.at(-1),ch=P.length>1?last.rm-P[0].rm:0,prs=prsWin(from,now+1),v=W.reduce((a,w)=>a+vol(w),0);
  const per=`<div class="seg stper" role="group" aria-label="${T.stPerL}">${[28,84,365].map(d=>`<button id="sp-${d}" data-act="stPer" data-v="${d}" aria-pressed="${stPer===d}">${T.stPer[d]}</button>`).join('')}</div>`;
  let chart='';if(P.length>1){const x0=from,x1=now,ys=P.map(p=>p.rm),lo=Math.min(...ys),hi=Math.max(...ys),pad=(hi-lo)*.15||1,X=t=>((t-x0)/(x1-x0)*300).toFixed(1),Y=v=>(110-(v-lo+pad)/(hi-lo+2*pad)*100).toFixed(1);
    const pts=P.map(p=>`${X(p.t)},${Y(p.rm)}`),line='M'+pts.join(' L');
    chart=`<div class="stch" dir="ltr"><svg viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label="${esc(T.stChartA(nm(stLift),nW(P[0].rm),nW(last.rm)))}"><path class="ar" d="${line} L${X(P.at(-1).t)},120 L${X(P[0].t)},120 Z"/><path class="ln" d="${line}" vector-effect="non-scaling-stroke"/><circle cx="${X(last.t)}" cy="${Y(last.rm)}" r="3.5"/></svg><div class="stax"><span>${T.stAgo[stPer]}</span><span>${T.todayW}</span></div></div>`}
  return `${per}<section class="hx-card stprog" aria-labelledby="stph"><h3 id="stph" class="vh">${T.stProgH}</h3>
   ${lifts.length?`<div class="stlifts" role="group" aria-label="${T.stLiftL}">${lifts.map((n,i)=>`<button id="sl-${i}" data-act="stLift" data-n="${esc(n)}" aria-pressed="${n===stLift}">${esc(nm(n))}</button>`).join('')}</div>
   <p class="stk">${T.rmL}</p><p class="stv"><b><bdi>${last?nW(last.rm):'–'}</bdi></b> <small>${T.kg}</small>${P.length>1?` <em class="${ch>=0?'up':'dn'}"><bdi dir="ltr">${ch>0?'+':''}${nW(ch)}</bdi> ${T.kg}</em>`:''}</p>
   ${chart||`<p class="sub">${T.needMore}</p>`}`:`<p class="sub">${T.stNoLift}</p>`}</section>
  <div class="hxnums sttot">${[[W.length,T.stW],[volF(v),T.stVol],[prs.length,T.stRec]].map(([a,b])=>`<div class="hxnum"><b><bdi>${a}</bdi></b><span>${b}</span></div>`).join('')}</div>
  <h3>${T.stRecH}</h3><p class="note strecp">${T.stRecP}</p>${prs.length?`<ul class="strec">${prs.slice(0,5).map(p=>`<li><i class="stcup" aria-hidden="true"></i><span><b>${esc(nm(p.n))}</b><small>${T.rmL} · ${esc(fmtS(p.t))}</small></span><em><b><bdi dir="ltr">${nW(p.rm)}</bdi> ${T.kg}</b><small><bdi dir="ltr">${esc(wS(p.s.w))}×${esc(p.s.r)}</bdi></small></em></li>`).join('')}</ul>`:`<p class="sub">${T.stRecNone}</p>`}`}
function viewStats(){
  chartPts=[];const now=Date.now(),has=hist.length>0;
  const nav=`<nav class="jmp sub stnav" role="tablist" aria-label="${T.stats}">${SUBS.map(k=>`<button role="tab" data-act="stSub" data-v="${k}" aria-selected="${stSub===k}">${T.sub[k]}</button>`).join('')}</nav>`;
  let body='';
  if(stSub==='sum'){
    if(!has)body=`<p class="sub es es-s">${T.statsEmpty}</p>`;
    else{const load7=muscleLoad(hist.filter(w=>w.start>now-7*DAY)),keys=Object.keys(MN).filter(k=>load7[k]>0).sort((a,b)=>load7[b]-load7[a]),rest=Object.keys(MN).filter(k=>!(load7[k]>0)),maxL=Math.max(1,...keys.map(k=>load7[k]));
      body=`${stProgress()}${wkCard()}
  <h3>${T.stAll}</h3><div class="kpis">${kpi(hist.length,T.kTotal)}${kpi(hist.filter(w=>w.start>now-30*DAY).length,T.k30)}${kpi(streak(),T.kStreak)}</div>
  <h3>${T.consistency}</h3>${heatCal()}
  <h3>${T.muscles7}</h3>
  <div class="mgrid">${heatFig(load7,'big')}<div class="bars">${keys.map(k=>`<div class="br"><span>${esc(mn(k))}</span><span class="trk"><i style="width:${load7[k]/maxL*100}%"></i></span><em>${num(load7[k])}</em></div>`).join('')||`<p class="sub">${T.none}</p>`}${rest.length?`<p class="note">${T.untrained}: ${rest.map(k=>esc(mn(k))).join(' · ')}</p>`:''}</div></div>
  <p class="note">${T.setsNote}</p>`}}
  else if(stSub==='ach')body=achSection(achState());
  else if(stSub==='cd')body=cdSection();
  else if(stSub==='st')body=stSection();
  else if(stSub==='body')body=bwSection()+msSection()+phSection();
  else if(stSub==='str'){
    if(!has)body=`<p class="sub es es-s">${T.statsEmpty}</p><div class="row" style="margin-top:18px"><button class="ghost" data-act="rm" data-n="-">${T.rmH}</button></div>`;
    else{const names=[...new Set(hist.flatMap(w=>w.ex.filter(e=>doneSets(e).length).map(e=>e.name)))];
      if(!names.includes(progEx))progEx=names[0];
      const pts=chartPts=series(progEx),b=bests[progEx]||{w:0,rm:0},ch=pts.length>1?pts.at(-1).rm-pts[0].rm:0;
      const top=names.map(n=>[n,bests[n]?.rm||0]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
      body=`<div class="achh"><h3>${T.rmLifts}</h3><button class="ghost sm" data-act="rm" data-n="-">${T.rmH}</button></div>
  <div class="rml">${top.map(([n,v])=>`<button data-act="rm" data-n="${esc(n)}">${exFig(n,'rmf')}<span>${esc(nm(n))}</span><b><bdi>${nW(v,0)}</bdi> ${T.kg}</b></button>`).join('')}</div>
  <h3>${T.exProgress}</h3>
  <select id="pex" data-in="pex" aria-label="${T.exProgress}">${names.map(n=>`<option value="${esc(n)}" ${n===progEx?'selected':''}>${esc(nm(n))}</option>`).join('')}</select>
  <div class="kpis" style="margin-top:14px">${kpi(nW(b.w)+' '+T.kg,T.prW)}${kpi(nW(b.rm)+' '+T.kg,T.rmL)}${kpi(`<bdi dir="ltr">${ch>0?'+':''}${nW(ch)}</bdi> ${T.kg}`,T.rmChange)}</div>
  ${pts.length>1?`<svg id="chart" class="chart" role="img" aria-label="${T.chartA}"></svg><div class="clg"><span><i></i>${T.legRm}</span><span><i class="w"></i>${T.legW}</span></div>`:`<p class="sub">${T.needMore}</p>`}
  <table class="ptab"><thead><tr><th>${T.date}</th><th>${T.topSet}</th><th>${T.rmL}</th><th>${T.volL}</th></tr></thead>
  <tbody>${pts.slice(-8).reverse().map(p=>`<tr><td>${fmtS(p.t)}</td><td>${sx(p)}</td><td>${nW(p.rm)}</td><td>${nW(p.vol,0)}</td></tr>`).join('')}</tbody></table>
  <p class="note">${T.epley}</p>`}}
  return `<h2>${T.stats}</h2>${nav}<div class="stpage" id="stpage">${body}</div>`;
}
/* ---------- body weight ---------- */
function bwSection(){
  const last=bw[0],first_=bw.at(-1),now=Date.now(),old=bw.find(x=>x.t<=now-30*DAY)||first_;
  const d30=last&&old&&old!==last?last.kg-old.kg:0,dAll=last&&first_!==last?last.kg-first_.kg:0,sg=v=>`<bdi dir="ltr">${v>0?'+':''}${nW(v)}</bdi> ${T.kg}`;
  return `<h3 id="bwh">${T.bwTitle}</h3><p class="sub">${T.bwP}</p>
  <div class="bwin"><label class="vh" for="bwv">${T.bwA}</label><input id="bwv" inputmode="decimal" enterkeyhint="done" placeholder="${last?esc(nW(last.kg)):(isLb()?'165':'75')}"><span>${T.kg}</span><button class="pri" id="bwsave" data-act="bwAdd">${T.bwSave}</button></div>
  ${last?`<div class="kpis" style="margin-top:14px">${kpi(nW(last.kg)+' '+T.kg,T.bwNow)}${kpi(sg(d30),T.bw30)}${kpi(sg(dAll),T.bwAll)}</div>`:''}
  ${bw.length>1?`<svg id="bwchart" class="chart" role="img" aria-label="${T.bwChartA}"></svg>`:''}
  ${bw.length?`<ul class="bwl">${bw.slice(0,6).map(x=>`<li><span>${esc(fmtD(x.t))}</span><b><bdi dir="ltr">${esc(nW(x.kg))}</bdi> ${T.kg}</b><button class="x" data-act="bwDel" data-id="${esc(x.id)}" aria-label="${T.del}">✕</button></li>`).join('')}</ul>`:''}`;
}
function paintBw(){
  const svg=$('bwchart');if(!svg||bw.length<2)return;
  const P=bw.slice(0,60).reverse(),W=svg.clientWidth||320,H=180,L=40,R=14,Tp=12,B=26;
  let lo=Math.min(...P.map(p=>p.kg)),hi=Math.max(...P.map(p=>p.kg));if(hi-lo<2){lo-=1;hi+=1}
  const t0=P[0].t,span=(P.at(-1).t-t0)||1,x=t=>L+(W-L-R)*(t-t0)/span,y=v=>Tp+(H-Tp-B)*(1-(v-lo)/(hi-lo));
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.innerHTML=[lo,(lo+hi)/2,hi].map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${nW(v)}</text>`).join('')
    +`<polyline fill="none" stroke="var(--blue)" stroke-width="2.5" points="${P.map(p=>x(p.t).toFixed(1)+','+y(p.kg).toFixed(1)).join(' ')}"/>`+P.map(p=>`<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3.5" fill="var(--blue)"/>`).join('')
    +`<text x="${L}" y="${H-6}">${esc(fmtS(t0))}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${esc(fmtS(P.at(-1).t))}</text>`;
}
function paintChart(){
  const svg=$('chart');if(!svg||chartPts.length<2)return;
  const P=chartPts,W=svg.clientWidth||320,H=200,L=40,R=14,Tp=12,B=26;
  let lo=Math.min(...P.map(p=>p.w)),hi=Math.max(...P.map(p=>p.rm));if(hi<=lo){hi=lo+5}
  const pad=(hi-lo)*.12;lo=Math.max(0,lo-pad);hi+=pad;
  const t0=P[0].t,span=(P.at(-1).t-t0)||1,x=t=>L+(W-L-R)*(t-t0)/span,y=v=>Tp+(H-Tp-B)*(1-(v-lo)/(hi-lo));
  const line=(k,c,dash)=>`<polyline fill="none" stroke="${c}" stroke-width="2.5" ${dash?'stroke-dasharray="5 4"':''} points="${P.map(p=>x(p.t).toFixed(1)+','+y(p[k]).toFixed(1)).join(' ')}"/>`+P.map(p=>`<circle cx="${x(p.t).toFixed(1)}" cy="${y(p[k]).toFixed(1)}" r="3.5" fill="${c}"/>`).join('');
  const grid=[lo,(lo+hi)/2,hi].map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${Math.round(wU(v))}</text>`).join('');
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.innerHTML=grid+line('w','var(--blue)',1)+line('rm','var(--red)')+`<text x="${L}" y="${H-6}">${esc(fmtS(t0))}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${esc(fmtS(P.at(-1).t))}</text>`;
}
const chartRO=new ResizeObserver(()=>{paintChart();paintBw()});

function render(){
  T=uTx(TX[lang]);derive();
  for(const b of document.querySelectorAll('nav [data-t]'))b.setAttribute('aria-selected',String(b.dataset.t===(tab==='hist'?'now':tab)));
  const hs={},V=$('view'),hk=e=>{const c=e.className,f=c.split(' ')[0];return c+'|'+[...V.getElementsByClassName(f)].indexOf(e)};
  for(const e of V.querySelectorAll('*'))if(e.scrollLeft&&typeof e.className==='string'&&e.className)hs[hk(e)]=e.scrollLeft;
  const sameTab=render.lt===tab;render.lt=tab;
  if(sameTab){V.classList.remove('sx-fwd','sx-back');V.classList.add('still');clearTimeout(render.st);render.st=setTimeout(()=>V.classList.remove('still'),600)}
  if(acctLocked){$('view').innerHTML=viewLocked();const d=$('dock');if(d){d.hidden=true;d.innerHTML=''}return}
  $('view').innerHTML=tab==='now'?(cur?viewWorkout():viewStart()):tab==='lib'?viewLib():tab==='pg'?viewPlan():tab==='me'?viewMe():tab==='hist'?viewHist():viewStats();
  for(const id of ['chart','bwchart']){const c=$(id);if(c)chartRO.observe(c)}
  if(sameTab)for(const k in hs){const j=k.lastIndexOf('|'),c=k.slice(0,j),e=V.getElementsByClassName(c.split(' ')[0])[+k.slice(j+1)];if(e&&e.className===c)e.scrollLeft=hs[k]}
  cdSync();phHydrate();dockSync();
}
/* Phase 3B: action dock. On phones the screen's primary action sits above the bottom tab bar, in thumb reach.
   It repeats an existing button's data-act, so the same handler runs. Home: start; open workout: Done set and the spotter. */
function dockSync(){const d=$('dock');if(!d)return;const S=tab==='now'&&!cur?sessInfo():null,nx=tab==='now'&&cur?nextSet():null,all=!!(tab==='now'&&cur&&cur.ex.length&&!nx),none=!!(tab==='now'&&cur&&!cur.ex.length);
  /* in a workout the dock holds "Done set N" (the set table's own done handler) and the camera spotter for that exercise */
  d.innerHTML=S?`<button class="hx-btn hx-btn--primary hx-btn--block" ${S.act}><i class="tmark" aria-hidden="true"></i><span>${T.hGo}</span></button>`:
    nx?(([i,j])=>{const e=cur.ex[i],s=e.sets[j];return `<div class="hx-dockrow"><button class="hx-btn hx-btn--primary hx-btn--done" id="dkdone" data-act="done" data-i="${i}" data-j="${j}"><i class="cwtick" aria-hidden="true"></i><span>${s.wu?T.gmDone:T.wcDone(setLab(e,j))}</span></button><button class="hx-btn hx-btn--secondary hx-btn--icon dkspot" data-act="spot" data-i="${i}" aria-label="${T.spBtn}"><i class="spic" aria-hidden="true"></i></button></div>`})(nx):
    all?`<button class="hx-btn hx-btn--primary hx-btn--done hx-btn--block" id="dkfin" data-act="finish"><span>${T.finish}</span></button>`:
    none?`<button class="hx-btn hx-btn--primary hx-btn--block" id="dkadd" data-act="addEx"><span>${T.addEx}</span></button>`:'';
  const on=!!(S||nx||all||none);d.hidden=!on;d.classList.toggle('hx-dock--wk',!!(nx||all||none));document.body.classList.toggle('hx-has-dock',on);dockH()}
function dockH(){const d=$('dock');document.documentElement.style.setProperty('--hx-dock',d&&!d.hidden&&d.offsetHeight?d.offsetHeight+'px':'0px')}
if(window.ResizeObserver&&$('dock'))new ResizeObserver(dockH).observe($('dock'));
function renderKeep(focusId){const a=focusId||document.activeElement?.id;render();if(a&&$(a))$(a).focus({preventScroll:true})}

/* ---------- phone back button / back gesture closes the open sheet or gym mode instead of leaving the app ---------- */
const navOK=!inClaude&&!!history.pushState;let navSkip=0,navStack=[];
/* ---------- side navigation drawer ---------- */
const NI={nutri:'M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4M16 7c0-2 2-2 2-4',me:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',pg:'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4M8 14h3M8 17h6',coach:'M5 18.5V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9l-4 2.5zM9 9.5h6M9 12.5h4',now:'M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12',lib:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',hist:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',stats:'M5 20V11M12 20V4M19 20v-7',
  random:'M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M15.5 8.5h.01M8.5 15.5h.01M12 12h.01',prog:'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4M8 14h3M8 17h6',wk:'M4 20h16M7 16v-4M12 16V7M17 16v-6',
  rm:'M5 3h14v18H5zM8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8',ach:'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6',
  ms:'M3 12a9 4 0 1 0 18 0 9 4 0 1 0-18 0M3 12v3c0 2.2 4 4 9 4s9-1.8 9-4v-3M7 15v2M12 16v2M17 15v2',bw:'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8.5 10a4.5 4.5 0 0 1 7 0M12 10l1.5-2',
  blank:'M12 5v14M5 12h14',ph:'M4 8h3l2-2.5h6L17 8h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6',settings:'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',backup:'M12 3v11m0 0 4-4m-4 4-4-4M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2',x:'M6 6l12 12M18 6 6 18'};
const nIco=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${NI[k]}"/></svg>`;
let navOn=false;
function navHTML(){
  const row=(k,l,sub)=>`<button class="nvrow${tab===k&&!navAway?' on':''}" data-act="navGo" data-go="${k}" ${tab===k?'aria-current="page"':''}><i class="nvic">${nIco(k)}</i><span><b>${l}</b><small>${sub}</small></span><i class="nvchev" aria-hidden="true"></i></button>`;
  const tile=(k,l,cls='')=>`<button class="nvtile ${cls}" data-act="navGo" data-go="${k}"><i class="nvic">${nIco(k)}</i><b>${l}</b></button>`;
  return `<div class="nvbg" data-act="navClose"></div><aside class="nvp" role="dialog" aria-modal="true" aria-label="${T.nvMenu}">
  <div class="nvh"><img src="icons/mark.png" alt=""><div><b dir="ltr">HYPERION<em>X</em></b><small dir="ltr">WORKOUT &amp; PERFORMANCE</small></div><button class="nvx" data-act="navClose" aria-label="${T.close}">${nIco('x')}</button></div>
  <div class="nvs"><p class="nvl">${T.nvMain}</p><div class="nvgrp">${row('now',T.now,T.nvSub.now)}${row('pg',T.tabPg,T.nvSub.pg)}${row('lib',T.lib,T.nvSub.lib)}${row('hist',T.hist,T.nvSub.hist)}${row('me',T.meTab,T.nvSub.me)}${row('stats',T.stats,T.nvSub.stats)}</div>
  <p class="nvl">${T.nvTools}</p>
  <button class="nvlost" data-act="navGo" data-go="random"><i class="nvic">${nIco('random')}</i><span><b>${T.rnH}</b><small>${T.rnSub}</small></span></button>
  <div class="nvduo"><button class="nvcd" data-act="navGo" data-go="cardio">${cdIco(cc?cc.k:'heart')}<span><b>${cc?T.cdLive:T.cdH}</b><small${cc?' class="cdclk" dir="ltr"':''}>${cc?clk(cdEl()):T.cdWk(cdWeekMin(weekStart(Date.now())))}</small></span></button><button class="nvcd nvst" data-act="navGo" data-go="stretch">${stIco('post')}<span><b>${T.stH}</b><small>${T.stNavSub}</small></span></button></div>
  <div class="nvgrid">${tile('coach',T.coH)}${tile('nutri',T.nuH)}${tile('prog',T.pgBuild)}${tile('wk',T.wkH)}${tile('rm',T.rmH)}${tile('ach',T.achH)}${tile('ms',T.msH)}${tile('ph',T.phH)}</div>
  ${cur?'':`<button class="nvrow nvsm" data-act="navGo" data-go="blank"><i class="nvic">${nIco('blank')}</i><span><b>${T.blank}</b></span></button>`}
  <p class="nvl">${T.nvMore}</p><div class="nvgrp">${row('settings',T.settings,T.nvSub.settings)}${sy.uid?'':row('backup',T.backup,T.nvSub.backup)}</div></div></aside>`}
let navAway=false;
function navOpen(){if(navOn)return;if(mOpen){closeM();render()}const n=$('nav');n.innerHTML=navHTML();n.hidden=false;requestAnimationFrame(()=>n.classList.add('on'));navOn=true;
  $('hmenu').setAttribute('aria-expanded','true');navPush('n');n.querySelector('.nvrow.on,.nvrow')?.focus({preventScroll:true})}
function navClose(fromBack){if(!navOn)return;const n=$('nav');n.classList.remove('on');navOn=false;$('hmenu').setAttribute('aria-expanded','false');
  setTimeout(()=>{if(!navOn){n.hidden=true;n.innerHTML=''}},320);if(!fromBack)navPop('n')}
function navGo(k){navClose();const toStats=(sel,sub)=>{if(sub){stSub=sub;ls.set('gym.stsub',sub)}goTab('stats',()=>setTimeout(()=>{const e=document.querySelector(sel);if(e)e.scrollIntoView({behavior:'smooth',block:'start'})},380))};
  const go={now:()=>ACT.tab({t:'now'}),lib:()=>ACT.tab({t:'lib'}),pg:()=>ACT.tab({t:'pg'}),hist:()=>ACT.tab({t:'hist'}),me:()=>ACT.tab({t:'me'}),nutri:()=>goTab('me',()=>setTimeout(()=>{const e=document.querySelector('.goalseg,.pfsetup');if(e)e.scrollIntoView({behavior:'smooth',block:'start'})},380)),stats:()=>ACT.tab({t:'stats'}),
    random:()=>ACT.random(),cardio:()=>openCd(),stretch:()=>openStHub(),prog:()=>openPgNew(prog?.lvl??0),wk:()=>openWk(weekStart(Date.now())),rm:()=>openRM('-'),
    ach:()=>toStats('#stpage','ach'),ms:()=>toStats('#msh','body'),ph:()=>openPh(),coach:()=>openCoach(),bw:()=>toStats('#bwh','body'),blank:()=>ACT.blank(),settings:()=>openSettings(),
    backup:()=>{openSettings();setTimeout(()=>{const h=[...document.querySelectorAll('#mp h3')].find(x=>x.textContent===T.backup);if(h)h.scrollIntoView({block:'start'})},60)}};
  setTimeout(()=>go[k]?.(),navOK?40:0)}
/* ---------- screen transitions ---------- */
const TABS=['now','hist','pg','lib','me','stats'];
function goTab(t,after){const from=TABS.indexOf(tab),to=TABS.indexOf(t),v=$('view');
  if(t===tab){render();scrollTo({top:0,behavior:'smooth'});after?.();return}
  const dir=to>from?'fwd':'back',rm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const swap=()=>{tab=t;render();scrollTo(0,0);v.classList.remove('enter','sx-fwd','sx-back','sx-out','still');void v.offsetWidth;v.classList.add('sx-'+dir);
    [...v.children].slice(0,8).forEach((c,i)=>c.style.setProperty('--sx',i));
    clearTimeout(goTab.t2);goTab.t2=setTimeout(()=>v.classList.remove('sx-fwd','sx-back'),800);
    const b=document.querySelector(`nav [data-t="${t}"]`);if(b){b.classList.remove('tpop');void b.offsetWidth;b.classList.add('tpop')}after?.()};
  if(rm){swap();return}
  v.classList.remove('sx-fwd','sx-back');v.classList.add('sx-out','sx-o'+dir);clearTimeout(goTab.t);goTab.t=setTimeout(()=>{v.classList.remove("sx-out","sx-ofwd","sx-oback");swap()},110)}
let navQ=[];
function navPush(k){if(!navOK)return;navStack.push(k);if(navSkip)navQ.push(k);else history.pushState({tork:k},'')}
function navPop(k){if(!navOK)return;const i=navStack.lastIndexOf(k);if(i<0)return;navStack.splice(i,1);const qi=navQ.lastIndexOf(k);if(qi>=0){navQ.splice(qi,1);return}navSkip++;history.back()}
addEventListener('popstate',()=>{if(navSkip){navSkip--;if(!navSkip&&navQ.length){for(const q of navQ)history.pushState({tork:q},'');navQ=[]}return}const k=navStack.pop();
  if(k==='n'&&navOn){navClose(true);return}
  if(k==='c'&&cam.on){camClose(true);return}
  if(k==='s'&&spot.on){spotClose(true);return}
  if(k==='m'&&mOpen){closeM(true);render()}else if(k==='g'&&gmOn){if(tBigOn)tBig(false);gmClose(true)}});
/* ---------- modal, confirm, toast ---------- */
let mOpen=false,lastFocus=null,askFn=null,toastT=null,undoFn=null;
function openM(html){cancelAnimationFrame(demoRaf);$('toast').classList.remove('on');if(!mOpen){lastFocus=document.activeElement;navPush('m')}$('mp').innerHTML=html;$('m').classList.add('on');mOpen=true;$('mp').scrollTop=0;$('mp').focus()}
function closeM(fromBack){if(mOpen&&!fromBack)navPop('m');cancelAnimationFrame(demoRaf);$('m').classList.remove('on');mOpen=false;$('mp').innerHTML='';setTimeout(cdSync);try{lastFocus?.focus?.({preventScroll:true})}catch{}}
function ask(title,text,yes,fn){askFn=fn;openM(`<h2>${esc(title)}</h2><p class="sub">${esc(text)}</p><div class="row"><button class="pri" data-act="askY">${esc(yes)}</button><button class="ghost" data-act="close">${T.no}</button></div>`)}
/* B1: persistent warning while saving fails; offers a backup file and a retry */
function lsWarn(){if(!lsBad()||typeof T==='undefined')return;let el=$('lswarn');
  if(!el){el=document.createElement('div');el.id='lswarn';el.className='lswarn';el.setAttribute('role','alert');document.body.append(el)}
  el.innerHTML=`<b>${lsErr==='SecurityError'?T.lsBlockedH:T.lsFullH}</b><span>${lsErr==='SecurityError'?T.lsBlockedP:T.lsFullP}</span><div class="row"><button class="pri sm" data-act="bkFile">${T.lsBackup}</button><button class="ghost sm" data-act="lsRetry">${T.lsRetry}</button></div>`}
/* can this browser write at all? rewrites one existing key with its own value, so it adds and changes nothing */
function lsProbe(){try{const k=['gym.settings','gym.lang','gym.hist','gym.cur'].find(k=>localStorage.getItem(k)!=null);if(k)localStorage.setItem(k,localStorage.getItem(k));else void localStorage.length;lsBlk=false}catch(e){lsFail++;lsBlk=true;lsErr=e&&e.name||''}}
/* Try again: rewrite every failed key; report success only when all of them, and an unsaved finish, are saved */
function lsRetry(){lsProbe();if(!lsBlk)for(const k of Object.keys(lsPend))ls.set(k,lsPend[k]);
  if(lsBad()){lsWarn();toast(T.lsToast);return}
  $('lswarn')?.remove();if(finPend&&cur&&cur.id===finPend){finishNow();return}finPend=null;toast(T.lsOk)}
function lsDone(){if(!lsBad()&&$('lswarn')&&!(finPend&&cur&&cur.id===finPend)){$('lswarn').remove();toast(T.lsOk)}}
function toast(msg,undo){$('toastm').textContent=lsBad()&&msg!==T.lsOk?T.lsToast:msg;undoFn=undo||null;$('toastu').hidden=!undo;$('toast').classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>{$('toast').classList.remove('on');undoFn=null},5500)}

/* ---------- animated exercise demo (js/anim.js) ---------- */
let demoRaf=0,demoName='',demoT0=0,demoPaused=false,demoSlow=false,demoPhase=0,demoMode='',d3=false;
const ytId=s=>{s=String(s).trim();const m=s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})/);return m?m[1]:/^[\w-]{11}$/.test(s)?s:''};
const ytSearch=n=>'https://www.youtube.com/results?search_query='+encodeURIComponent((EX[n]||n)+' exercise proper form');
const demoLen=()=>demoDur(demoName)*(demoSlow?2.2:1);
function demoPaint(){const p=(1-Math.cos(demoPhase*2*Math.PI))/2;if(d3&&$('demo3')&&draw3(p))return true;const svg=$('demo');if(!svg)return false;svg.innerHTML=demoFrame(demoName,p);return true}
function demoLoop(){if(!mOpen||demoPaused)return;demoPhase=((performance.now()-demoT0)/demoLen())%1;if(demoPaint())demoRaf=requestAnimationFrame(demoLoop)}
function openDemo(n){
  if(n!==demoName)demoMode='';demoName=n;demoSlow=false;demoPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;demoPhase=demoPaused?.5:0;
  const vid=st.vid?.[n],showVid=vid&&!inClaude&&demoMode!=='anim';
  openM(`<div class="row"><h2 class="grow">${esc(nm(n))}</h2><button class="ghost" data-act="close">${T.close}</button></div>${musTxt(n)}
  ${vid&&!inClaude?`<div class="seg dseg"><button data-act="demoMode" data-m="video" aria-pressed="${showVid}">${T.vidTab}</button><button data-act="demoMode" data-m="anim" aria-pressed="${!showVid}">${T.animTab}</button></div>`:''}
  ${showVid?`<div class="vwrap"><iframe src="https://www.youtube-nocookie.com/embed/${esc(vid)}?rel=0&playsinline=1" title="${esc(T.demoA(nm(n)))}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
   :`<div id="demo3" class="demo3" role="img" aria-label="${esc(T.demoA(nm(n)))}"><svg id="demo" class="demo" viewBox="0 -24 200 182" aria-hidden="true"></svg></div>
  <p class="legend"><span><i class="lg1"></i>${T.demoNote}</span><span><i class="lg2"></i>${T.helper}</span><span id="d3hint" hidden>${T.drag3}</span></p>`}
  ${tipOf(n)?`<p class="tipbig">${esc(tipOf(n))}</p>`:''}
  ${showVid?'':`<div class="row"><button class="pri" id="dplay" data-act="dPlay">${demoPaused?T.play:T.pause}</button><button class="ghost" id="dslow" data-act="dSlow" aria-pressed="false">${T.slow}</button></div>`}
  <h3>${T.vidH}</h3>
  <div class="row"><a class="btn ghost" href="${esc(vid&&inClaude?'https://youtu.be/'+vid:ytSearch(n))}" target="_blank" rel="noopener">${vid&&inClaude?T.vidOpen:T.vidFind}</a></div>
  <p class="sub" style="margin-top:10px">${vid?T.vidHave:T.vidHow}</p>
  <div class="row"><label class="vh" for="vidIn">${T.vidPaste}</label><input id="vidIn" class="grow vin" inputmode="url" placeholder="${T.vidPaste}" value=""><button class="ghost" data-act="vidSave">${T.vidSave}</button>${vid?`<button class="ghost danger" data-act="vidDel">${T.vidDel}</button>`:''}</div>
  <p id="vidMsg" class="sub" aria-live="polite"></p>`);
  d3=false;demoPaint();demoT0=performance.now()-demoPhase*demoLen();demoLoop();
  const box=$('demo3');
  if(box)load3().then(()=>{if(!mOpen||demoName!==n||$('demo3')!==box)return;if(mount3(box,n)){d3=true;$('d3hint').hidden=false;demoPaint()}}).catch(()=>{});
}
const demoBtn=(n,cls)=>DEMO[n]?`<button class="${cls}" data-act="demo" data-n="${esc(n)}">${T.demo}</button>`:'';

/* ---------- exercise picker ---------- */
function openPicker(){openM(`<div class="row"><h2 class="grow">${T.addTitle}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="legend"><span><i class="lg1"></i>${T.main}</span><span><i class="lg2"></i>${T.helper}</span></p>
  <div class="row"><input type="search" id="pq" data-in="pq" placeholder="${T.search}" aria-label="${T.search}" class="grow" enterkeyhint="done"><button class="pri" data-act="pickNew">${T.add}</button></div><div id="plist"></div>`);drawPick()}
function drawPick(){
  const q=($('pq')?.value||'').trim().toLowerCase(),all=Object.values(LIB).flat();
  const used=[...new Set(hist.flatMap(w=>w.ex.map(e=>e.name)))],inCur=new Set(cur?.ex.map(e=>e.name)||[]);
  const groups=[...(q?[]:[['recent',used.slice(0,8)]]),...Object.entries(LIB),['mine',used.filter(n=>!all.includes(n))]];
  const match=n=>!q||n.toLowerCase().includes(q)||(EX[n]||'').toLowerCase().includes(q)||(EXR[n]||'').toLowerCase().includes(q);
  if(q){const Rr=exSearch($('pq').value,40),C=exComplete($('pq').value);$('plist').innerHTML=(C.length?`<div class="xcomp"><span>${T.xsComp}</span>${C.map(w=>`<button data-act="pkWord" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>`:'')+(Rr.length?`<div class="pick">${Rr.map(r=>`<button data-act="pick" data-n="${esc(r.n)}" ${inCur.has(r.n)?'class="in"':''}>${exFig(r.n,'pf')}<span>${hl(nm(r.n),$('pq').value)}</span></button>`).join('')}</div>`:`<p class="sub">${T.xsNone}</p>`);return}
  $('plist').innerHTML=groups.map(([g,l])=>{const f=l.filter(match);if(!f.length)return'';
    const title=g==='recent'?T.recent:g==='mine'?T.mine:nm(g);
    return `<div class="grp">${MUS[g]?exFig(g,'gf'):''}<span>${esc(title)}</span></div><div class="pick">${f.map(n=>`<button data-act="pick" data-n="${esc(n)}" ${inCur.has(n)?'class="in"':''}>${exFig(n,'pf')}<span>${esc(nm(n))}</span></button>`).join('')}</div>`}).join('')||`<p class="sub">${T.noMatch}</p>`;
}

/* ---------- plate calculator ---------- */
const PCOL={45:'#1e4fd8',35:'#f2c200',25:'#d7263d',20:'#1e4fd8',15:'#f2c200',10:'#1f9d55',5:'#f4f4f4',2.5:'#2a2a2a',1.25:'#9aa0a6'},PH={45:96,35:90,25:96,20:96,15:84,10:68,5:50,2.5:40,1.25:32},PW={45:16,35:14,25:16,20:14,15:12,10:10,5:8,2.5:7,1.25:6};
function platesOut(w){
  w=+String(w).replace(',','.');const bar=barW();if(!(w>0))return `<p class="sub">${T.enterW}</p>`;if(w<bar)return `<p class="sub">${T.lessThanBar}</p>`;
  let side=(w-bar)/2;const out=[];for(const p of plates())while(side>=p-1e-9){out.push(p);side-=p}
  let x=70;const rects=out.map(p=>{const r=`<rect x="${x}" y="${60-PH[p]/2}" width="${PW[p]}" height="${PH[p]}" rx="2" fill="${PCOL[p]}" stroke="#0005"/>`;x+=PW[p]+2;return r}).join('');
  return `<svg class="plates" viewBox="0 0 300 120" aria-hidden="true"><rect x="0" y="54" width="60" height="12" rx="3" fill="#bdbdb7"/><rect x="56" y="44" width="10" height="32" rx="2" fill="#8a8a85"/><rect x="66" y="52" width="230" height="16" rx="3" fill="#d6d6d2"/>${rects}</svg>
  <p class="plo"><span class="sub">${T.perSide}: </span><b dir="ltr">${out.length?out.map(p=>num(p,2)).join(' + '):T.barOnly}</b></p>${side>1e-6?`<p class="sub">${T.cantExact(num(side,2))}</p>`:''}`;
}
function openPlates(w){openM(`<h2>${T.plates}</h2><div class="row">
  <label class="grow"><span class="fl">${T.target}</span><input id="plw" data-in="plw" inputmode="decimal" value="${esc(w)}" style="width:100%;height:48px;padding:0 12px"></label>
  <label class="grow"><span class="fl">${T.bar}</span><select id="plb" data-in="plb">${barOpts().map(b=>`<option value="${b}" ${b===barW()?'selected':''}>${barLab(b)}</option>`).join('')}</select></label></div>
  <div id="plo">${platesOut(w)}</div><button class="pri" data-act="close">${T.close}</button>`)}

/* ---------- exercise selection engine: level, movement type, freshness and the lifter's own numbers ---------- */
const ALL_EX=()=>Object.values(LIB).flat();
const LV3=/^(Deadlift|Ab wheel|Hanging leg raise)$/,LV2=/^(Squat|Romanian deadlift|Barbell row|T-bar row|Pull-ups|Chin-ups|Dips|Triceps dips|Overhead press|Incline bench press|Decline bench press|Close-grip bench press|Bulgarian split squat|Lunges|Hip thrust|Skull crushers|Upright row|Arnold press|Pullover|Hack squat)$/;
const LVL=n=>{const e=EX[n]||'';return LV3.test(e)?3:LV2.test(e)?2:1};
const CMP=n=>/press|row|pull-?up|chin|pulldown|dip|squat|deadlift|lunge|thrust|push-up/i.test(EX[n]||'');
/* rough strength ratios to an anchor lift, used to suggest a first weight on a lift you have not logged yet */
const ANCH={'לחיצת חזה במוט':{'לחיצת חזה בשיפוע עליון':.82,'לחיצת חזה במשקולות':.38,'לחיצת חזה בשיפוע שלילי':.95,'לחיצת חזה במכונה':.9,'פרפר במכונה':.45,'פרפר במשקולות':.17,'קרוסאובר':.2,'לחיצת כתפיים במוט':.62,'לחיצת כתפיים במשקולות':.26,'לחיצת ארנולד':.23,'הרחקה לצדדים':.09,'הרחקה לצדדים בכבל':.08,'הרמה קדמית':.1,'לחיצה צרפתית':.33,'פשיטת מרפקים בכבל':.33,'פשיטה מעל הראש':.3,'לחיצת חזה צרה':.85},
  'סקוואט':{'לחיצת רגליים':1.8,'האק סקוואט':1.05,'גובלט סקוואט':.32,'סקוואט בולגרי':.22,'מכרעים':.24,'פשיטת ברכיים':.5,'כפיפת ברכיים':.38,'היפ תראסט':1.05,'תאומים':.9},
  'דדליפט':{'דדליפט רומני':.68,'חתירה במוט':.5,'היפ תראסט':.9,'שראגס':.6},
  'פולי עליון':{'חתירה בכבל':1,'חתירה במשקולת':.45,'חתירת T':.95,'חתירה במוט':.95,'כפיפת מרפקים במוט':.45,'כפיפת מרפקים במשקולות':.2,'פטישים':.22,'כפיפה בכבל':.4,'כפיפה בספסל סקוט':.38,'פייס פול':.35,'הרחקה אחורית':.12,'חתירה אנכית':.45}};
const rndW=(n,v)=>isLb()?+Math.max(5/LB,lbR5(v)).toFixed(4):EQ(n)==='db'?Math.max(2,Math.round(v/2)*2):Math.max(2.5,r25(v));
function estW(n,reps){const r=+String(reps).split('-')[0]||8,b=bests[n];
  if(b?.rm>0)return{w:rndW(n,b.rm/(1+r/30)*.95),own:1};
  for(const a in ANCH){const k=ANCH[a][n];if(k&&bests[a]?.rm>0)return{w:rndW(n,bests[a].rm*k/(1+r/30)*.9),own:0}}
  return null}
const recentNames=days=>{const t=Date.now()-days*DAY,m=new Set();hist.forEach(w=>{if(w.start>t)w.ex.forEach(e=>m.add(e.name))});return m};
/* session templates: slots of [muscle, compound?] */
const TPL={full:[['qd',1],['ch',1],['lt',1],['hm',1],['fd',1],['sd',0],['bi',0],['tr',0],['ab',0]],
  upper:[['ch',1],['lt',1],['fd',1],['ub',1],['ch',0],['sd',0],['bi',0],['tr',0]],lower:[['qd',1],['hm',1],['gl',1],['qd',0],['hm',0],['cf',0],['ab',0]],
  push:[['ch',1],['fd',1],['ch',1],['sd',0],['ch',0],['tr',0],['tr',0]],pull:[['lt',1],['ub',1],['lt',1],['sd',0],['bi',0],['bi',0],['lb',1]],legs:[['qd',1],['hm',1],['qd',1],['gl',1],['hm',0],['qd',0],['cf',0]],
  chest:[['ch',1],['ch',1],['ch',1],['ch',0],['ch',0],['tr',0]],back:[['lt',1],['ub',1],['lt',1],['lb',1],['bi',0],['ub',0]],shoulders:[['fd',1],['sd',0],['sd',0],['fd',0],['ub',0],['tr',0]],arms:[['bi',0],['tr',0],['bi',0],['tr',1],['fa',0],['bi',0]]};
const TGRP={full:['חזה','גב','רגליים'],upper:['חזה','גב','כתפיים','ידיים'],lower:['רגליים','בטן'],push:['חזה','כתפיים','ידיים'],pull:['גב','ידיים'],legs:['רגליים','בטן'],chest:['חזה'],back:['גב'],shoulders:['כתפיים'],arms:['ידיים']};
const SPLITS=[{2:['full','full'],3:['full','full','full'],4:['upper','lower','upper','lower'],5:['upper','lower','full','upper','lower'],6:['upper','lower','upper','lower','upper','lower']},
  {2:['full','full'],3:['push','pull','legs'],4:['upper','lower','upper','lower'],5:['push','pull','legs','upper','lower'],6:['push','pull','legs','push','pull','legs']},
  {2:['upper','lower'],3:['push','pull','legs'],4:['upper','lower','upper','lower'],5:['chest','back','legs','shoulders','arms'],6:['push','pull','legs','push','pull','legs']}];
const splitKey=(l,d)=>{const t=SPLITS[l][d];return t.includes('chest')?'bro':t.includes('push')&&t.includes('upper')?'mix':t.includes('push')?'ppl':t.includes('upper')?'ul':'fb'};
const NEX=[5,6,7];
/* sets x reps by goal (0 strength, 1 muscle, 2 general) and level */
function dose(c,lvl,goal){const S=[[3,2],[4,3],[5,3]][lvl],sets=c?S[0]:S[1];
  if(goal===0)return c?{s:sets+(lvl?1:0),r:lvl?'3-5':'5-6',rest:lvl?180:150}:{s:sets,r:'8-10',rest:90};
  if(goal===1)return c?{s:sets,r:'6-10',rest:120}:{s:sets,r:'10-15',rest:75};
  return c?{s:Math.max(2,sets-1),r:'10-12',rest:90}:{s:2,r:'12-15',rest:60}}
function pickFor(k,c,lvl,used,avoid){const pool=ALL_EX().filter(n=>MUS[n]&&!used.has(n)&&LVL(n)<=lvl+1);
  let cand=pool.filter(n=>MUS[n][0].includes(k)&&CMP(n)===!!c);if(!cand.length)cand=pool.filter(n=>MUS[n][0].includes(k));if(!cand.length)cand=pool.filter(n=>MUS[n][1].includes(k));if(!cand.length)return null;
  const sc=n=>Math.random()*1.2+(avoid.has(n)?-2.5:0)+(bests[n]&&c?.35:0)+(LVL(n)===lvl+1?.25:0)-(MUS[n][0].length>2&&!c?.3:0);
  return cand.map(n=>[n,sc(n)]).sort((a,b)=>b[1]-a[1])[0][0]}
function genSession(type,lvl,goal,count,avoid=new Set()){const used=new Set(),out=[];
  for(const[k,c]of TPL[type]){if(out.length>=count)break;const n=pickFor(k,c,lvl,used,avoid);if(!n)continue;used.add(n);out.push({n,k,c,...dose(c&&CMP(n),lvl,goal)})}
  return out}
const exLine=x=>{const e=estW(x.n,x.r);return{e,txt:`${x.s} × ${x.r}`}};

/* ---------- training program ---------- */
let prog=ls.get('gym.program',null),pgDraft=null;
const saveProg=()=>ls.set('gym.program',prog);
const DOWS={2:[0,3],3:[0,2,4],4:[0,1,3,4],5:[0,1,2,4,5],6:[0,1,2,3,4,5]};
const pgVar=()=>prog?(Math.floor((weekStart(Date.now())-weekStart(prog.created))/(7*DAY))%2?'B':'A'):'A';
function buildProg(d){const types=SPLITS[d.lvl][d.n],avoid=recentNames(10),days=[];
  let cus=false;d.dows.slice().sort((a,b)=>a-b).forEach((dow,i)=>{const rec=types[i%types.length],t=d.ov&&TPL[d.ov[dow]]?d.ov[dow]:rec;if(t!==rec)cus=true;const A=genSession(t,d.lvl,d.goal,NEX[d.lvl],avoid);A.forEach(x=>avoid.add(x.n));
    const B=genSession(t,d.lvl,d.goal,NEX[d.lvl],new Set([...avoid,...A.map(x=>x.n)]));days.push({dow,t,A,B})});
  return{lvl:d.lvl,goal:d.goal,split:cus?'custom':splitKey(d.lvl,d.n),days,created:Date.now(),dl:d.dl!==false}}
function exRow(x,act){const L=exLine(x);
  return `<li class="pex">${exFig(x.n,'pf')}<div><b>${esc(nm(x.n))}</b><span><bdi dir="ltr">${L.txt}</bdi>${L.e?` · <bdi>${L.e.own?'':'~'}${nW(L.e.w,1)}</bdi> ${T.kg}`:''} · ${T.pgRestL(clock(x.rest*1e3))}</span></div>${act||''}</li>`}
function pgCard(inTab){
  if(!prog)return `<section class="pgcard pg0"><div><span class="eyebrow2">${T.pgH}</span><h3>${T.pgBuild}</h3><p>${T.pgP}</p></div>
    <button class="cwcta" data-act="coachPlan">${coAv('sm')}<span><b>${T.cwBtn}</b><small>${T.cwBtnSub}</small></span><i class="lchev" aria-hidden="true"></i></button><p class="cwor">${T.cwOr}</p>
    <div class="lvls">${T.lvls.map((l,i)=>`<button data-act="pgNew" data-l="${i}"><i class="lvd l${i}"></i><b>${l}</b><span>${T.lvlP[i]}</span></button>`).join('')}</div></section>`;
  const v=pgVar(),today=new Date().getDay();
  return `<section class="pgcard"><div class="pgh"><div><span class="eyebrow2">${T.pgH} · ${T.pgWk(progWeekN())} · ${T.pgWeek(v)}${isDeload()?` · ${T.dlOn}`:''}</span><h3>${T.splitN[prog.split]}</h3><p>${T.lvls[prog.lvl]} · ${T.goals[prog.goal]} · ${T.pgDaysN(prog.days.length)}</p></div>
   <div class="pgbtns"><button class="ghost sm" data-act="coachPlan">${T.cwBtnShort}</button><button class="ghost sm" data-act="pgNew" data-l="${prog.lvl}">${T.pgRebuild}</button></div></div>
   ${inTab?(prog.coach?`<div class="pgchips"><span>${T.rnMin(prog.coach.len)}</span>${prog.coach.foc.map(i=>`<span>${T.cwFoc[i]}</span>`).join('')}<span>${T.cwEx[prog.coach.ex]}</span></div>`:'')+'</section>':`<div class="pgdays">${prog.days.map((d,i)=>`<button data-act="pgDay" data-i="${i}" class="${d.dow===today?'tdy':''}">${heatFig(loadOf(d[v].map(x=>x.n)),'rf')}<span class="pgdw">${esc(dayName(d.dow))}</span><b>${T.split[d.t]}</b><small>${T.pgEx(d[v].length)}</small></button>`).join('')}</div></section>`}`}
/* which program days are expanded: the user's choice, else today's (or the next) workout */
let pgOpen=ls.get('gym.pgopen',null);
function pgIsOpen(i){if(Array.isArray(pgOpen)&&pgOpen.length<=7&&pgOpen.every(x=>Number.isInteger(x)))return pgOpen.includes(i);
  const td=new Date().getDay(),ds=prog.days;let best=0,bd=9;ds.forEach((d,j)=>{const dd=(d.dow-td+7)%7;if(dd<bd){bd=dd;best=j}});return i===best}
/* Phase 3B step 5: which week's exercises the Program tab shows (A or B); null = this week. View only: swaps and Start always act on this week. */
let pgVw=null;
function viewPlan(){if(!prog)return `<h2>${T.tabPg}</h2>${pgCard()}<p class="note pgempty">${T.pgTabEmpty}</p>`;
  const cv=pgVar(),v=pgVw&&pgVw!==cv?pgVw:cv,now_=v===cv,today=new Date().getDay(),n=progWeekN(),dlOn=prog.dl!==false,b0=Math.floor((n-1)/4)*4,ws=weekStart(Date.now());
  /* QA-5 (gym-v84): a planned day counts as done only when ONE workout logged on that weekday this week contains every
     planned exercise of the current A/B week with at least its planned number of completed sets (halved in a deload
     week, as Start does). Workouts carry no link to a program day, so anything less (a partial session, a different
     workout) is shown as a neutral "workout logged". 2 = done, 1 = workout logged, 0 = none. */
  const setsFor=x=>isDeload()?Math.max(2,Math.ceil(x.s/2)):x.s;
  const dayState=d=>{if(d.dow>today)return 0;const W=hist.filter(w=>w.start>=ws&&new Date(w.start).getDay()===d.dow);if(!W.length)return 0;
    const plan=d[cv];if(!plan||!plan.length)return 1;
    return W.some(w=>plan.every(x=>w.ex.reduce((n,e)=>n+(e.name===x.n?doneSets(e).length:0),0)>=setsFor(x)))?2:1};
  const seg=[1,2,3,4].map(k=>{const wn=b0+k;return `<i class="${wn<n?'past':wn===n?'now':''}${dlOn&&wn%4===0?' dl':''}"></i>`}).join('');
  const meta=L=>{const st_=L.reduce((a,x)=>a+(+x.s||3),0);return [T.hxEx(L.length),T.hxSets(st_),T.hxMin(Math.round(st_*2.6))].join(' · ')};
  const strip=[0,1,2,3,4,5,6].map(k=>{const i=prog.days.findIndex(d=>d.dow===k),d=prog.days[i];
    return `<li><button class="pgs${k===today?' tdy':''}${i<0?' off':''}" ${i<0?'disabled':`data-act="pgJump" data-i="${i}"`} aria-label="${esc(dayName(k))}${d?' · '+T.split[d.t]:''}${d&&dayState(d)===2?' · '+T.pgDoneWk:d&&dayState(d)===1?' · '+(k===today?T.pgLoggedT:T.pgLogged):''}"><b>${esc(new Date(2026,0,4+k).toLocaleDateString(loc(),{weekday:lang==='he'?'narrow':'short'}))}</b><i class="${d?['on','lg','ok'][dayState(d)]:''}" aria-hidden="true"></i></button></li>`}).join('');
  return `<div class="pghx"><div><h2>${T.tabPg}</h2><p>${T.splitN[prog.split]} · ${T.pgDaysN(prog.days.length)}</p><small>${T.lvls[prog.lvl]} · ${T.goals[prog.goal]}</small></div></div>
  <section class="hx-card pgwk"><div class="pgwkh"><b>${T.pgWk(n)}${isDeload()?` · ${T.dlOn}`:''}</b>${dlOn&&!isDeload()?`<small>${T.pgLightAt(b0+4)}</small>`:''}</div>
   <div class="pgseg" aria-hidden="true">${seg}</div>
   ${prog.coach?`<div class="pgchips"><span>${T.rnMin(prog.coach.len)}</span>${prog.coach.foc.map(i=>`<span>${T.cwFoc[i]}</span>`).join('')}<span>${T.cwEx[prog.coach.ex]}</span></div>`:''}
   <div class="pgbtns"><button class="hx-btn hx-btn--secondary" data-act="coachPlan">${T.cwBtnShort}</button><button class="hx-btn hx-btn--secondary" data-act="pgNew" data-l="${prog.lvl}">${T.pgRebuild}</button></div></section>
  <ol class="pgstrip">${strip}</ol>
  <div class="hx-seg pgab" role="group" aria-label="${T.pgThisWeek(cv)}">${['A','B'].map(x=>`<button id="pgvw-${x}" data-act="pgVw" data-v="${x}" aria-pressed="${v===x}">${T.pgWeek(x)}${x===cv?`<i class="pgcur" aria-hidden="true"></i><span class="vh"> · ${T.pgThisWk}</span>`:''}</button>`).join('')}</div>
  ${now_?'':`<p class="note pgprev">${T.pgPrevNote(T.pgWeek(v),T.pgWeek(cv))}</p>`}
  <div class="pgfull">${prog.days.map((d,i)=>{const t=d.dow===today,op=pgIsOpen(i),ds=dayState(d);return `<section class="pgday hx-card${t?' tdy':''}${op?' open':''}" id="pgd-${i}"><div class="pgdh"><button class="pghd" data-act="pgFold" data-i="${i}" aria-expanded="${op}" aria-controls="pgb-${i}"><span class="pgdw">${esc(dayName(d.dow))}</span><span class="pghm"><b>${T.split[d.t]}${t?` <em class="pgtd">${T.pgToday}</em>`:''}</b><small>${meta(d[v])}</small>${ds===1?`<small class="pglog">${t?T.pgLoggedT:T.pgLogged}</small>`:''}</span>${ds===2?`<i class="pgok" role="img" aria-label="${T.pgDoneWk}"></i>`:''}<i class="hx-chev" aria-hidden="true"></i></button>${t&&now_?`<button class="hx-btn hx-btn--primary pgst" data-act="pgStart" data-i="${i}">${T.hxStart}</button>`:''}</div>
   ${op?`<div id="pgb-${i}"><ol class="pexl">${d[v].map((x,k)=>exRow(x,now_?`<button class="icon swap" data-act="pgSwap" data-i="${i}" data-k="${k}" data-from="tab" aria-label="${T.pgSwap}"></button>`:'')).join('')}</ol>
   ${now_?`<button class="${t?'pri':'ghost'} pgstart" data-act="pgStart" data-i="${i}">${T.pgStart}</button>`:''}</div>`:''}</section>`}).join('')}</div>
  <p class="note">${T.pgFromYou}</p>
  <button class="ghost pgdel" data-act="pgDel">${T.pgDel}</button>`}
function openPgDay(i){const d=prog?.days[i];if(!d)return;const v=pgVar(),L=d[v];
  openM(`<div class="row"><h2 class="grow">${T.split[d.t]} <span class="vtag">${v}</span></h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="sub">${esc(dayName(d.dow))} · ${T.lvls[prog.lvl]} · ${T.goals[prog.goal]}</p>
  <ol class="pexl">${L.map((x,k)=>exRow(x,`<button class="icon swap" data-act="pgSwap" data-i="${i}" data-k="${k}" aria-label="${T.pgSwap}"></button>`)).join('')}</ol>
  <p class="note">${T.pgFromYou}</p><button class="pri" data-act="pgStart" data-i="${i}">${T.pgStart}</button>`)}
/* builder sheet */
const PGT=['full','upper','lower','push','pull','legs','chest','back','shoulders','arms'];
function pgOut(){const d=pgDraft,types=SPLITS[d.lvl][d.n],ov=d.ov||{},ds=d.dows.slice().sort((a,b)=>a-b),rec=w=>types[ds.indexOf(w)%types.length],tOf=w=>TPL[ov[w]]?ov[w]:rec(w),cus=ds.some(w=>tOf(w)!==rec(w));
  return `<div class="pgprev"><b>${T.splitN[cus?'custom':splitKey(d.lvl,d.n)]}</b><p class="pghint">${T.pgTapDay}</p><div class="pgtl">${ds.map(w=>`<button data-act="pgDayT" data-w="${w}" aria-pressed="${d.ed===w}" class="${tOf(w)!==rec(w)?'ov':''}"><small>${esc(dayName(w))}</small>${T.split[tOf(w)]}</button>`).join('')}</div>
  ${ds.includes(d.ed)?`<div class="pgtpick"><span class="fl">${T.pgPickH(esc(dayName(d.ed)))}</span><div class="chips">${PGT.map(t=>`<button data-act="pgPickT" data-t="${t}" aria-pressed="${tOf(d.ed)===t}">${T.split[t]}${t===rec(d.ed)?` <small>· ${T.pgRec}</small>`:''}</button>`).join('')}</div></div>`:''}</div>`}
function openPgNew(l){pgDraft={dl:prog?prog.dl!==false:true,lvl:+l||0,goal:prog?.goal??1,n:prog?.days.length||[3,4,5][+l||0]};pgDraft.dows=prog&&prog.days.length===pgDraft.n?prog.days.map(d=>d.dow):DOWS[pgDraft.n].slice();pgDraft.ov={};if(prog&&prog.split==='custom'&&prog.days.length===pgDraft.n)prog.days.forEach(d=>pgDraft.ov[d.dow]=d.t);pgSheet()}
function pgSheet(){const d=pgDraft;openM(`<div class="row"><h2 class="grow">${T.pgBuild}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.pgP}</p>
  <span class="fl">${T.pgLvl}</span><div class="lvls lvsel">${T.lvls.map((l,i)=>`<button id="pl-${i}" data-act="pgSet" data-f="lvl" data-v="${i}" aria-pressed="${d.lvl===i}"><i class="lvd l${i}"></i><b>${l}</b><span>${T.lvlP[i]}</span></button>`).join('')}</div>
  <span class="fl">${T.pgGoal}</span><div class="seg">${T.goals.map((g,i)=>`<button id="pg-${i}" data-act="pgSet" data-f="goal" data-v="${i}" aria-pressed="${d.goal===i}">${g}</button>`).join('')}</div>
  <span class="fl">${T.pgDays}</span><div class="seg">${[2,3,4,5,6].map(n=>`<button id="pn-${n}" data-act="pgSet" data-f="n" data-v="${n}" aria-pressed="${d.n===n}" dir="ltr">${n}</button>`).join('')}</div>
  <span class="fl">${T.pgWhich}</span><div class="chips">${[0,1,2,3,4,5,6].map(w=>`<button id="pw-${w}" data-act="pgSet" data-f="dow" data-v="${w}" aria-pressed="${d.dows.includes(w)}">${esc(dayName(w))}</button>`).join('')}</div>
  <button class="tgl pgdl" role="switch" id="pgdl" aria-checked="${d.dl!==false}" data-act="pgDlT"><span><b>${T.pgDl}</b><small>${T.pgDlP}</small></span><i aria-hidden="true"></i></button>
  <h3>${T.pgPreview}</h3>${pgOut()}
  <button class="pri" data-act="pgCreate" ${d.dows.length===d.n?'':'disabled'}>${T.pgCreate}</button>`)}
function startProgDay(i){const d=prog?.days[i];if(!d||busy())return;derive();const L=d[pgVar()];
  cur={id:uid(),name:T.split[d.t],start:Date.now(),ex:L.map(x=>{const g=suggest(x.n),e=g?null:estW(x.n,x.r),lo=String(x.r).split('-')[0];
    return{name:x.n,note:'',rest:x.rest,sets:Array.from({length:isDeload()?Math.max(2,Math.ceil(x.s/2)):x.s},()=>({w:g?'':e?String(e.w):'',r:g?'':lo,done:false}))}})};
  saveCur();closeM();tab='now';render();scrollTo(0,0);wake()}

/* ---------- feeling lost: an instant, sensible random workout ---------- */
let rnD={f:0,m:45,lvl:0,list:[],why:''};
function rnGen(){const lvl=prog?.lvl??rnD.lvl,cnt={30:4,45:5,60:6}[rnD.m]||5;let type=['full','upper','lower'][rnD.f-1]||'',why='';
  if(!type){const{r}=recovery(),opts=['push','pull','legs','upper','lower','full'].map(t=>[t,TPL[t].slice(0,4).reduce((a,[k])=>a+(r[k]??100),0)/4+Math.random()*12]).sort((a,b)=>b[1]-a[1]);
    type=opts[0][0];why=T.rnWhy(TGRP[type].map(nm).join(', '))}
  rnD.type=type;rnD.why=why;rnD.list=genSession(type,lvl,1,cnt,recentNames(7))}
function rnOut(){return `<div class="rnhead"><b>${T.split[rnD.type]}</b>${rnD.why?`<span>${esc(rnD.why)}</span>`:''}</div>
  <ol class="pexl rnl">${rnD.list.map((x,k)=>exRow(x,'').replace('<li class="pex">',`<li class="pex" style="--d:${k*60}ms">`)).join('')}</ol>`}
function openRandom(){rnGen();openM(`<div class="row"><h2 class="grow">${T.rnH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.rnP}</p>
  <span class="fl">${T.rnFocus}</span><div class="seg wrap s4">${T.rnFoci.map((f,i)=>`<button id="rf-${i}" data-act="rnSet" data-f="f" data-v="${i}" aria-pressed="${rnD.f===i}">${f}</button>`).join('')}</div>
  <span class="fl">${T.rnLen}</span><div class="seg">${[30,45,60].map(m=>`<button id="rm-${m}" data-act="rnSet" data-f="m" data-v="${m}" aria-pressed="${rnD.m===m}">${T.rnMin(m)}</button>`).join('')}</div>
  <div id="rno">${rnOut()}</div>
  <div class="row rnbtns"><button class="ghost dice" data-act="rnShuffle">${T.rnShuffle}</button><button class="pri grow" data-act="rnGo">${T.rnGo}</button></div>`)}

/* ---------- 1RM calculator ---------- */
const rmF=(w,r)=>{w=+w;r=+r;if(!(w>0&&r>0))return null;if(r===1)return{e:w,lo:w,hi:w};const ep=w*(1+r/30),br=r<37?w*36/(37-r):ep,lm=w*Math.pow(r,.1);return{e:ep,lo:Math.min(ep,br,lm),hi:Math.max(ep,br,lm)}};
const r25=x=>Math.round(x/2.5)*2.5;
const RMROWS=[[100,1,0],[95,2,0],[90,4,0],[85,6,1],[80,8,1],[75,10,1],[70,12,2],[65,15,2],[60,20,2],[50,30,2]];
let rmN='';
function bestSet(n){let b=null;for(const w of hist)for(const e of w.ex)if(e.name===n)for(const s of doneSets(e)){const v=e1rm(+s.w||0,+s.r);if(v&&(!b||v>b.v))b={v,w:s.w,r:s.r,t:w.start}}return b}
function rmOut(){const w=+String($('rmw')?.value||'').replace(',','.'),r=+($('rmr')?.value||0),f=rmF(w,r);
  if(!f)return `<p class="sub rmempty">${T.rmEnter}</p>`;
  const one=Math.round(f.e*2)/2,b=rmN&&bestSet(rmN),lastBw=bw[0]?.kg?wU(bw[0].kg):0,near=RMROWS.reduce((a,x)=>Math.abs(x[1]-r)<Math.abs(a[1]-r)?x:a);
  return `<div class="rmres"><span>${T.rmRes}</span><b><bdi>${num(one,1)}</bdi> <small>${T.kg}</small></b>
    <p>${T.rmRange(num(Math.round(f.lo*2)/2,1),num(Math.round(f.hi*2)/2,1))}</p>
    ${lastBw?`<p class="rmbw">${T.rmBw(num(one/lastBw,2))}</p>`:''}${b?`<p class="rmbest">${T.rmBest(nW(b.v),esc(fmtD(b.t)))}</p>`:''}${r>12?`<p class="rmwarn">${T.rmWarn}</p>`:''}</div>
   <h3>${T.rmTbl}</h3><ol class="rmtab">${RMROWS.map(([p,n,z])=>`<li class="z${z}${n===near[1]?' me':''}" style="--p:${p/100}"><span class="rp" dir="ltr">${p}%</span><b><bdi>${num(isLb()?Math.round(one*p/500)*5:r25(one*p/100),1)}</bdi> ${T.kg}</b><span class="rr">${T.rmRepsN(n)}</span><span class="rz">${T.rmZ[z]}</span></li>`).join('')}</ol>`}
function openRM(n){rmN=n&&n!=='-'?n:'';const used=[...new Set(hist.flatMap(w=>w.ex.filter(e=>doneSets(e).length).map(e=>e.name)))],b=rmN&&bestSet(rmN),src=b||{w:'',r:''};
  openM(`<div class="row"><h2 class="grow">${T.rmH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.rmP}</p>
  <label class="fl" for="rmex">${T.rmEx}</label><select id="rmex" data-in="rmex"><option value="-">${T.rmNone}</option>${(()=>{const op=x=>`<option value="${esc(x)}" ${x===rmN?'selected':''}>${esc(nm(x))}</option>`,mine=[...new Set([...(rmN?[rmN]:[]),...used])],seen=new Set(mine);
    return (mine.length?`<optgroup label="${esc(T.rmMine)}">${mine.map(op).join('')}</optgroup>`:'')+Object.entries(LIB).map(([g,l])=>{const r=l.filter(x=>!seen.has(x)&&EQ(x)!=='bw');r.forEach(x=>seen.add(x));return r.length?`<optgroup label="${esc(nm(g))}">${r.map(op).join('')}</optgroup>`:''}).join('')})()}</select>
  <div class="row rmin"><label class="grow"><span class="fl">${T.weight} (${T.kg})</span><input id="rmw" data-in="rmIn" inputmode="decimal" value="${esc(wS(src.w))}"></label>
  <label class="grow"><span class="fl">${T.reps}</span><input id="rmr" data-in="rmIn" inputmode="numeric" value="${esc(src.r)}"></label></div>
  <div id="rmo">${rmOut()}</div>`);$('rmo').innerHTML=rmOut()}

/* ---------- achievements: tiered families replayed from history, so each tier keeps the date it was reached ---------- */
const ACH=[{k:'wk',ic:'db',t:[1,10,25,50,100,250,500]},{k:'st',ic:'flame',t:[2,4,8,12,26,52]},{k:'vol',ic:'stack',t:[1e4,5e4,1e5,2.5e5,5e5,1e6],u:1},{k:'wv',ic:'bolt',t:[5e3,1e4,2e4,3e4,5e4],u:1},
  {k:'pr',ic:'trophy',t:[1,10,25,50,100]},{k:'bp',ic:'BP',t:[60,80,100,120,140],u:2},{k:'sq',ic:'SQ',t:[80,100,140,180,220],u:2},{k:'dl',ic:'DL',t:[100,140,180,220,260],u:2},
  {k:'var',ic:'grid',t:[5,10,20,30,45]},{k:'early',ic:'sun',t:[1,5,20,50]},{k:'night',ic:'moon',t:[1,5,20,50]}];
const TIER=['#C98A4B','#C3C7CF','#EAC54F','#8FE3FF','#FF6B1A','#FF7AB8','#FFFFFF'];
const AICON={db:'M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11',flame:'M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 1 1.5 2 2 3 2-1-3 0-5 0-7Z',stack:'M4 19h16M6 15h12M8 11h8M10 7h4',
  bolt:'M13 2 4 14h7l-1 8 9-12h-7Z',trophy:'M8 4h8v5a4 4 0 0 1-8 0ZM8 6H5a3 3 0 0 0 3 4.5M16 6h3a3 3 0 0 1-3 4.5M12 13v4M8 21h8M9.5 17h5',grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',moon:'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z'};
const achFmt=(a,x)=>a.u===1?(isLb()?nW(x,0)+' '+T.kg:x>=1000?num(x/1000,1)+' '+T.ton:num(x,0)+' '+T.kg):a.u===2?nW(x,0)+' '+T.kg:num(x,0);
function achState(){const H=hist.slice().sort((a,b)=>a.start-b.start),v={},at={},best={},seen=new Set(),wv={},weeks=new Set();ACH.forEach(a=>v[a.k]=0);
  for(const w of H){const t=w.end||w.start,V=vol(w),ws=weekStart(w.start),hr=new Date(w.start).getHours();v.wk++;v.vol+=V;wv[ws]=(wv[ws]||0)+V;v.wv=Math.max(v.wv,wv[ws]);weeks.add(ws);
    let n=0,x=ws;while(weeks.has(x)){n++;x=weekStart(x-1)}v.st=Math.max(v.st,n);if(hr>=4&&hr<7)v.early++;if(hr>=21||hr<3)v.night++;
    for(const e of w.ex){const d=doneSets(e);if(!d.length)continue;seen.add(e.name);const rm=Math.max(0,...d.map(s=>e1rm(+s.w||0,+s.r)));if(!rm)continue;if(best[e.name]!=null&&rm>best[e.name])v.pr++;best[e.name]=Math.max(best[e.name]||0,rm)}
    v.var=seen.size;v.bp=best['לחיצת חזה במוט']||0;v.sq=best['סקוואט']||0;v.dl=best['דדליפט']||0;
    for(const a of ACH)a.t.forEach((x,i)=>{if(v[a.k]>=x&&!at[a.k+i])at[a.k+i]=t})}
  return ACH.map(a=>{const lv=a.t.filter(x=>v[a.k]>=x).length;return{...a,v:v[a.k],lv,next:a.t[lv],prev:a.t[lv-1]||0,ats:a.t.map((_,i)=>at[a.k+i]||0)}})}
/* self-contained SVG (inline colors) so it also renders inside the share image */
function medal(a,lv,cls=''){const c=lv?TIER[lv-1]:'#4a4a52',ink=lv?c:'#6b6b73',id='g'+a.k+lv+cls.replace(/\W/g,'');
  const ic=AICON[a.ic]?`<path d="${AICON[a.ic]}" fill="none" stroke="${ink}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`:`<text x="12" y="16.3" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="10.5" fill="${ink}">${a.ic}</text>`;
  return `<svg class="medal ${cls}${lv?'':' locked'}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset=".55" stop-color="${c}" stop-opacity="${lv?.55:.35}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
   <path d="M50 3 90.7 26.5v47L50 97 9.3 73.5v-47Z" fill="url(#${id})"/><path d="M50 11.5 83.3 30.7v38.6L50 88.5 16.7 69.3V30.7Z" fill="#0F0F12"/>
   <path d="M50 11.5 83.3 30.7v6L50 17.5 16.7 36.7v-6Z" fill="#fff" fill-opacity=".05"/>
   <g transform="translate(29 28) scale(1.75)">${ic}</g>${lv?Array.from({length:Math.min(lv,7)},(_,i)=>`<circle cx="${50+(i-(Math.min(lv,7)-1)/2)*6}" cy="80" r="1.8" fill="${c}"/>`).join(''):''}</svg>`}
function achSection(S){const got=S.reduce((a,x)=>a+x.lv,0),tot=S.reduce((a,x)=>a+x.t.length,0);
  return `<div class="achh"><h3 id="achH">${T.achH}</h3><span>${T.achOf(got,tot)}</span></div>
  <div class="achg">${(achAll?S:[...S].sort((a,b)=>(b.lv>0)-(a.lv>0)||b.lv-a.lv).slice(0,6)).map(a=>{const pr=a.next?Math.min(1,(a.v-a.prev)/(a.next-a.prev)):1;
    return `<button class="ach${a.lv?'':' off'}" data-act="ach" data-k="${a.k}">${medal(a,a.lv)}<b>${T.achN[a.k]}</b><span>${a.lv?T.achTiers[a.lv-1]:T.achLocked}</span><i class="ap" style="--p:${pr.toFixed(3)}"></i></button>`}).join('')}</div>${S.length>6?`<button class="ghost sm achmore" data-act="achAll">${achAll?T.achLess:T.achAllB(S.length)}</button>`:''}`}
let achAll=false;
function openAch(k){const S=achState(),a=S.find(x=>x.k===k);if(!a)return;const pr=a.next?Math.min(1,(a.v-a.prev)/(a.next-a.prev)):1;
  openM(`<div class="row"><span class="grow"></span><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="achd"><div class="achbig">${medal(a,a.lv,'big')}</div><h2>${T.achN[a.k]}</h2><p class="achtier" style="--mc:${a.lv?TIER[a.lv-1]:'#71717A'}">${a.lv?T.achTiers[a.lv-1]:T.achLocked}</p>
   ${a.next?`<div class="achnext"><span>${T.achNext}: ${T.achD[a.k](achFmt(a,a.next))}</span><div class="trk"><i style="width:${(pr*100).toFixed(1)}%"></i></div><small dir="ltr">${achFmt(a,a.v)} / ${achFmt(a,a.next)}</small></div>`:`<p class="sub">${T.achMax}</p>`}
   ${a.lv?`<button class="pri" data-act="achShare" data-k="${a.k}">${T.achShare}</button>`:''}</div>
  <h3>${T.achLadder}</h3><ol class="ladder">${a.t.map((x,i)=>`<li class="${i<a.lv?'got':''}" style="--mc:${TIER[i]}">${medal(a,i<a.lv?i+1:0,'lm')}<div><b>${T.achTiers[i]}</b><span>${T.achD[a.k](achFmt(a,x))}</span></div><em>${a.ats[i]?esc(new Date(a.ats[i]).toLocaleDateString(loc(),{day:'numeric',month:'short',year:'numeric'})):''}</em></li>`).join('')}</ol>`)}
async function achShare(k){const a=achState().find(x=>x.k===k);if(!a||!a.lv)return;
  const c=document.createElement('canvas');c.width=1080;c.height=1350;const g=c.getContext('2d'),col=TIER[a.lv-1];
  g.fillStyle='#0A0A0C';g.fillRect(0,0,1080,1350);const rg=g.createRadialGradient(540,560,40,540,560,620);rg.addColorStop(0,col+'40');rg.addColorStop(1,'#0A0A0C00');g.fillStyle=rg;g.fillRect(0,0,1080,1350);
  const mk=new Image();mk.src='icons/mark.png';await mk.decode().catch(()=>{});try{g.drawImage(mk,78,70,96,80)}catch{}
  const F=(w,sz)=>`${w} ${sz}px -apple-system,BlinkMacSystemFont,"Segoe UI",Heebo,Roboto,Arial,sans-serif`;
  g.fillStyle='#F4F4F6';g.font=F(800,52);g.textAlign='left';g.direction='ltr';g.fillText('HYPERION',190,130);g.fillStyle='#FF6B1A';g.fillText('X',190+g.measureText('HYPERION').width,130);
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(medal(a,a.lv));await img.decode().catch(()=>{});try{g.drawImage(img,290,250,500,500)}catch{}
  g.textAlign='center';g.direction=document.dir==='rtl'?'rtl':'ltr';g.fillStyle=col;g.font=F(700,40);g.fillText(T.achCard,540,860);
  g.fillStyle='#F4F4F6';g.font=F(800,96);g.fillText(T.achN[a.k],540,975);g.fillStyle=col;g.font=F(700,54);g.fillText(T.achTiers[a.lv-1],540,1050);
  g.fillStyle='#A1A1AA';g.font=F(500,36);g.fillText(T.achD[a.k](achFmt(a,a.t[a.lv-1])),540,1120);
  if(a.ats[a.lv-1]){g.font=F(500,30);g.fillStyle='#71717A';g.fillText(new Date(a.ats[a.lv-1]).toLocaleDateString(loc(),{day:'numeric',month:'long',year:'numeric'}),540,1175)}
  g.fillStyle='#FF6B1A';g.fillRect(440,1250,200,6);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)return;const file=new File([blob],`tork-${a.k}.png`,{type:'image/png'});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'HYPERIONX'});return}}catch(e){if(e?.name==='AbortError')return}
  const u=URL.createObjectURL(blob),l=document.createElement('a');l.href=u;l.download=file.name;document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4);toast(T.achSaved)}
const confetti=()=>`<div class="confetti" aria-hidden="true">${Array.from({length:28},(_,i)=>`<i style="--x:${(Math.random()*200-100).toFixed(0)}px;--y:${(-60-Math.random()*160).toFixed(0)}px;--r:${(Math.random()*720-360).toFixed(0)}deg;--d:${(Math.random()*.25).toFixed(2)}s;--c:${['#FF6B1A','#F4F4F6','#FF6B1A','#8FE3FF','#EAC54F'][i%5]}"></i>`).join('')}</div>`;

/* ---------- supersets: neighbouring exercises with the same sg are done round by round, resting after each round ---------- */
function ssMembers(i,c=cur){const sg=c?.ex[i]?.sg;if(!sg)return[i];let a=i,b=i;while(a>0&&c.ex[a-1].sg===sg)a--;while(b<c.ex.length-1&&c.ex[b+1].sg===sg)b++;return Array.from({length:b-a+1},(_,k)=>a+k)}
function ssNorm(){cur?.ex.forEach((e,i)=>{if(e.sg&&cur.ex[i-1]?.sg!==e.sg&&cur.ex[i+1]?.sg!==e.sg)delete e.sg})}
function ssTags(){const t={};let n=0;if(!cur)return t;for(let i=0;i<cur.ex.length;){const M=ssMembers(i);if(M.length>1){const L=String.fromCharCode(65+n++);M.forEach((k,x)=>t[k]=[L,x+1,M.length])}i=M.at(-1)+1}return t}
/* the order sets are actually performed in: straight through for single exercises, round-robin inside a superset */
function seq(){const out=[];if(!cur)return out;for(let i=0;i<cur.ex.length;){const M=ssMembers(i),mx=Math.max(...M.map(k=>cur.ex[k].sets.length));
  for(let j=0;j<mx;j++)for(const k of M)if(j<cur.ex[k].sets.length)out.push([k,j]);i=M.at(-1)+1}return out}
const nextSet=()=>seq().find(([i,j])=>!cur.ex[i].sets[j].done);
/* after a set: go straight to the next exercise of the same superset round, otherwise start the rest */
function afterSet(i,j){const s=cur.ex[i].sets[j],nx=nextSet(),M=ssMembers(i);
  if(nx&&M.length>1&&M.indexOf(nx[0])>M.indexOf(i)){stopT();vib(15);toast(T.ssNext(nm(cur.ex[nx[0]].name)));if(!gmOn&&!$('cwc'))$(`w-${nx[0]}-${nx[1]}`)?.scrollIntoView({block:'center',behavior:'smooth'});return false}
  const rs=cur.ex[i].rest||restFor(cur.ex[i].name);startT(s.wu?Math.min(60,rs):rs);return true}

/* ---------- gym mode: one big set at a time, thumb-sized controls ---------- */
let gmOn=false,gmK=0,gmX=null;
const gmStepOf=n=>isLb()?5:EQ(n)==='db'?2:2.5;
function gmOpen(){if(!cur||!cur.ex.length)return;closeM();const q=seq(),k=q.findIndex(([i,j])=>!cur.ex[i].sets[j].done);gmK=k<0?q.length:k;if(!gmOn)navPush('g');gmOn=true;
  const g=$('gym');g.hidden=false;document.body.classList.add('gymon');gymRender();wake();$('gmdone')?.focus({preventScroll:true})}
function gmClose(fromBack){if(gmOn&&!fromBack)navPop('g');gmOn=false;$('gym').hidden=true;document.body.classList.remove('gymon');render()}
function gymRender(){if(!gmOn)return;const q=seq(),g=$('gym');if(!cur){gmClose();return}gmK=Math.max(0,Math.min(gmK,q.length));
  const doneN=q.filter(([i,j])=>cur.ex[i].sets[j].done).length;
  const ticks=q.map(([i,j],k)=>`<i class="${cur.ex[i].sets[j].done?'d':''}${k===gmK?' c':''}${cur.ex[i].sets[j].wu?' w':''}"></i>`).join('');
  const top=`<div class="gtop"><button class="gx" data-act="gm">${T.gmExit}</button><b class="gclk" id="gclk" dir="ltr">${clock(Date.now()-cur.start)}</b><span class="gcnt" dir="ltr">${doneN}/${q.length}</span></div>
   <div class="gticks" style="--n:${q.length}" aria-hidden="true">${ticks}</div>`;
  if(gmK>=q.length){g.innerHTML=top+`<div class="gall"><div class="gcheck" aria-hidden="true"></div><h2>${T.gmAll}</h2><p>${T.gmAllP}</p>
    <div class="gallb"><button class="gdone" data-act="gmFinish">${T.finish}</button><button class="gsec" data-act="gmMore">${T.gmMore}</button></div>
    <button class="gnavt" data-act="gmGo" data-d="-1">${T.gmPrev}</button></div>`;return}
  const[i,j]=q[gmK],e=cur.ex[i],s=e.sets[j],h=ph(e,j),tag=ssTags()[i],ws=e.sets.filter(x=>!!x.wu===!!s.wu),nth=ws.indexOf(s)+1,p=prevMap[e.name];
  const pj=s.wu?null:p?.[ws.indexOf(s)],sug=!s.wu&&suggest(e.name),stp=gmStepOf(e.name);
  const meta=[pj?`${T.gmLast} ${sx(pj)}`:'',sug?`${T.gmTarget} <bdi dir="ltr">${sug.w?esc(wS(sug.w))+'×':''}${esc(sug.r)}</bdi>`:''].filter(Boolean).join(' · ');
  const field=(f,lab,val,phv,step,mode)=>`<div class="gf"><span class="gfl">${lab}</span><div class="gst"><button class="gpm" data-act="gmStep" data-f="${f}" data-d="-1" aria-label="${T.gmLess(step)}">−</button>
    <input id="gm${f}" data-in="gmIn" data-f="${f}" inputmode="${mode}" value="${esc(val)}" placeholder="${esc(phv)}" aria-label="${lab}"><button class="gpm" data-act="gmStep" data-f="${f}" data-d="1" aria-label="${T.gmMoreA(step)}">+</button></div></div>`;
  g.innerHTML=top+`<div class="gmain${s.done?' isdone':''}" id="gmain">
    <div class="gfig">${exFig(e.name,'gmf')}</div>
    <div class="ghd">${tag?`<span class="ssb">${T.ssTitle(tag[0])} · ${tag[1]}/${tag[2]}</span>`:''}<h2>${esc(nm(e.name))}</h2>
     <p class="gset${s.wu?' wu':''}">${(s.wu?T.gmWarmOf:T.gmSetOf)(nth,ws.length)}</p>${meta?`<p class="gmeta">${meta}</p>`:''}
     ${demoBtn(e.name,'gdemo')}</div>
    <div class="gfs">${field('w',T.kg,wS(s.w),wS(h.w),stp,'decimal')}${field('r',T.reps,s.r,h.r,1,'numeric')}</div></div>
   <div class="gfoot"><button class="gnav prev" data-act="gmGo" data-d="-1" aria-label="${T.gmPrev}" ${gmK?'':'disabled'}></button>
    <button class="gdone${s.done?' on':''}" id="gmdone" data-act="gmDone">${s.done?T.gmUndo:T.gmDone}</button>
    <button class="gnav next" data-act="gmGo" data-d="1" aria-label="${T.gmNext}"></button></div>
   <p class="ghint">${T.gmSwipe}</p>`}
function gmGo(d){const n=seq().length;gmK=Math.max(0,Math.min(n,gmK+d));gymRender();const m=$('gmain');if(m){m.classList.remove('in-n','in-p');void m.offsetWidth;m.classList.add(d>0?'in-n':'in-p')}}

/* ---------- warm-up: stepped sets up to the working weight, rounded to loadable weights ---------- */
const EQ=n=>{const e=EX[n]||'';
  if(/^(Pull-ups|Chin-ups|Dips|Triceps dips|Push-ups|Plank|Side plank|Hanging leg raise|Ab wheel|Crunches|Bicycle crunch|Mountain climbers|Back extension|Russian twist)$/.test(e))return'bw';
  if(/^(Barbell|Incline bench|Decline bench|Deadlift|Squat|Romanian|Hip thrust|Overhead press|Upright row|Skull|Close-grip)/.test(e))return'bb';
  if(/Dumbbell|Hammer|Goblet|Arnold|Bulgarian|Lunges|Front raise|Rear delt|Wrist|Shrugs|Pullover|Overhead triceps|Preacher|^Lateral raise/.test(e))return'db';return'mc'};
function wuPlan(n,W,bar){W=+String(W).replace(',','.');if(!(W>0))return null;const eq=EQ(n),inc=isLb()?5:eq==='db'?2:2.5,out=[],rd=x=>Math.floor(x/inc+1e-9)*inc,Wk=wK(W);
  const steps=eq==='bb'?[[0,10],[.4,5],[.6,3],[.8,2],...(Wk>=100?[[.9,1]]:[])]:eq==='db'?[[.5,10],[.75,5]]:[[.5,10],[.7,5],...(Wk>=40?[[.85,2]]:[])];
  let prev=0;for(const[p,r]of steps){const w=p?rd(W*p):bar;if(w<=0||(eq==='bb'&&w<bar)||w<=prev||w>W-inc+1e-9)continue;out.push({p,w,r});prev=w}
  return out}
function plateChips(w){let side=(w-barW())/2;const out=[];for(const p of plates())while(side>=p-1e-9){out.push(p);side-=p}
  return `<span class="pchips"><small>${T.perSide}</small>${out.length?out.map(p=>`<span class="pch${(isLb()?[35,5]:[15,5,1.25]).includes(p)?' lt':''}" style="--pc:${PCOL[p]}">${num(p,2)}</span>`).join(''):`<span class="pch bar">${T.barOnly}</span>`}</span>`}
let wuI=0;
const wuDefault=e=>{const j=e.sets.findIndex(s=>!s.wu);return first(e.sets[j]?.w,j>=0?ph(e,j).w:'',lastW(e))};
function wuOut(W){const e=cur?.ex[wuI];if(!e)return'';const eq=EQ(e.name),plan=wuPlan(e.name,W,barW()),w0=+String(W).replace(',','.');
  const close=`<button class="ghost" data-act="close">${T.close}</button>`;
  if(!plan)return `<p class="sub">${T.wuEnter}</p>${close}`;
  if(!plan.length)return `<p class="sub wunone">${T.wuNone}</p>${close}`;
  return `<ol class="wul">${plan.map((x,k)=>`<li style="--p:${(x.w/w0).toFixed(3)};--d:${k*70}ms"><span class="wup">${x.p?Math.round(x.p*100)+'%':T.wuBar}</span><b><bdi>${num(x.w,2)}</bdi> ${T.kg} <em>× ${x.r}</em></b>${eq==='bb'?plateChips(x.w):''}</li>`).join('')}
   <li class="work" style="--p:1;--d:${plan.length*70}ms"><span class="wup">${T.wuWorkRow}</span><b><bdi>${num(w0,2)}</bdi> ${T.kg}</b>${eq==='bb'?plateChips(w0):''}</li></ol>
   <p class="note">${T.wuRest}</p><div class="row"><button class="pri grow" data-act="wuAdd">${T.wuAdd}</button>${close}</div>`}
function openWU(i){wuI=i;const e=cur.ex[i],W=wS(wuDefault(e));
  openM(`<h2>${T.wuTitle(esc(nm(e.name)))}</h2><p class="sub">${T.wuP}</p>
  <div class="row"><label class="grow"><span class="fl">${T.wuWork}</span><input id="wuw" data-in="wuw" inputmode="decimal" value="${esc(W)}" style="width:100%;height:48px;padding:0 12px"></label>
  ${EQ(e.name)==='bb'?`<label class="grow"><span class="fl">${T.bar}</span><select id="wub" data-in="wub">${barOpts().map(b=>`<option value="${b}" ${b===barW()?'selected':''}>${barLab(b)}</option>`).join('')}</select></label>`:''}</div>
  <div id="wuo">${wuOut(W)}</div>`)}

/* ---------- workout reminders: weekly calendar events with an alert, one per training day ---------- */
const BYDAY=['SU','MO','TU','WE','TH','FR','SA'],pad2=n=>String(n).padStart(2,'0');
const appUrl=()=>/^https?:/.test(location.href)&&!inClaude?location.href.split('#')[0]:'';
const nextAt=d=>{const[h,m]=st.remT.split(':').map(Number),s=new Date();s.setHours(h||0,m||0,0,0);let k=(d-s.getDay()+7)%7;if(!k&&s<new Date())k=7;s.setDate(s.getDate()+k);return s};
const icsT=s=>`${s.getFullYear()}${pad2(s.getMonth()+1)}${pad2(s.getDate())}T${pad2(s.getHours())}${pad2(s.getMinutes())}00`;
const remTitle=d=>T.remTitle(st.plan[d].map(nm).join(' + '));
const icsEsc=s=>String(s).replace(/[\\;,]/g,c=>'\\'+c).replace(/\n/g,'\\n');
function fold(line){const enc=new TextEncoder();let out='',cur='',n=0;for(const ch of line){const b=enc.encode(ch).length;if(n+b>73){out+=cur+'\r\n ';cur='';n=1}cur+=ch;n+=b}return out+cur}
function icsText(){
  const now=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,''),url=appUrl();
  const ev=[0,1,2,3,4,5,6].filter(d=>(st.plan[d]||[]).length).map(d=>['BEGIN:VEVENT',`UID:workout-day-${d}@workout-log`,`DTSTAMP:${now}`,`DTSTART:${icsT(nextAt(d))}`,'DURATION:PT1H',
    `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[d]}`,`SUMMARY:${icsEsc(remTitle(d))}`,`DESCRIPTION:${icsEsc(T.remDesc+(url?' '+url:''))}`,url&&`URL:${url}`,
    'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${icsEsc(remTitle(d))}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT']);
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//workout-log//reminders//EN','CALSCALE:GREGORIAN',...ev.flat(),'END:VCALENDAR'].filter(Boolean).map(fold).join('\r\n')+'\r\n';
}
const gcalUrl=d=>{const s=nextAt(d),e=new Date(s.getTime()+36e5),url=appUrl();
  return 'https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:remTitle(d),dates:icsT(s)+'/'+icsT(e),recur:'RRULE:FREQ=WEEKLY;BYDAY='+BYDAY[d],details:T.remDesc+(url?' '+url:'')})};
function openReminders(){
  const days=[0,1,2,3,4,5,6].filter(d=>(st.plan[d]||[]).length);
  openM(`<div class="row"><h2 class="grow">${T.remH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="sub">${T.remP}</p>
  ${days.length?`<label class="fl" for="sRem">${T.remTime}</label><input type="time" id="sRem" data-in="sRem" value="${esc(st.remT)}" class="tm">
  <h3>${T.remApple}</h3>${inClaude?`<p class="sub">${T.remClaude}</p>`:`<p class="sub">${T.remAppleP}</p><button class="pri" data-act="ics">${T.remIcs}</button>`}
  <h3>${T.remGoogle}</h3><p class="sub">${T.remGoogleP}</p>
  <div class="gcal" id="gcal">${gcalLinks(days)}</div>
  <p class="note">${T.remNote}</p>`:`<p class="sub">${T.remNoPlan}</p><button class="pri" data-act="tab" data-t="lib">${T.editPlan}</button>`}`)}
const gcalLinks=days=>days.map(d=>`<a class="btn ghost" href="${esc(gcalUrl(d))}" target="_blank" rel="noopener"><b>${esc(dayName(d))}</b> ${esc(st.plan[d].map(nm).join(' + '))}</a>`).join('');

/* ---------- how the set felt (1 easy, 2 good, 3 very hard) ---------- */
let fq=null;
const feelBtns=(i,j,f,ctx)=>`<div class="feel ${ctx}" role="group" aria-label="${T.fQ}"><span>${T.fQ}</span><div>${[1,2,3].map(v=>`<button class="f${v}" data-act="feel" data-i="${i}" data-j="${j}" data-v="${v}" aria-pressed="${f===v}" aria-label="${T.fN[v-1]}"><i></i>${(ctx==='big'?T.fN:T.fShort)[v-1]}</button>`).join('')}</div></div>`;
/* ---------- deload: a lighter week, either every 4th program week or when fatigue builds up ---------- */
const progWeekN=()=>prog?Math.floor((weekStart(Date.now())-weekStart(prog.created))/(7*DAY))+1:0;
function isDeload(){const cw=weekStart(Date.now());if(st.dlOff===cw)return false;return st.dlW===cw||!!(prog&&prog.dl!==false&&progWeekN()%4===0)}
function dlCheck(){const now=Date.now(),cw=weekStart(now),out={rec:false,why:[]};if(isDeload()||hist.length<6)return out;
  const cnt={},dlw=new Set();for(const w of hist){const k=weekStart(w.start);cnt[k]=(cnt[k]||0)+1;if(w.dl)dlw.add(k)}
  let wk=cnt[cw]>=2?cw:weekStart(cw-1),run=0;while(cnt[wk]>=2&&!dlw.has(wk)){run++;wk=weekStart(wk-1)}
  const by={};for(const w of hist.filter(w=>w.start>now-35*DAY&&!w.dl).slice().reverse())for(const e of w.ex){const rm=Math.max(0,...doneSets(e).map(s=>e1rm(+s.w||0,+s.r)));if(rm)(by[e.name]=by[e.name]||[]).push(rm)}
  const stall=Object.keys(by).filter(n=>by[n].length>=4&&Math.max(...by[n].slice(-2))<=Math.max(...by[n].slice(0,-2))+.01);
  const fs=hist.filter(w=>w.start>now-14*DAY).flatMap(w=>w.ex.flatMap(e=>doneSets(e).map(s=>+s.f||0))).filter(Boolean),hp=fs.length>=8?Math.round(fs.filter(f=>f===3).length/fs.length*100):0;
  if(run>=6)out.why.push(T.dlR_weeks(run));if(stall.length>=2)out.why.push(T.dlR_stall(stall.slice(0,3).map(nm).join(', ')));if(hp>=35)out.why.push(T.dlR_hard(hp));
  out.rec=run>=8||(run>=4&&(stall.length>=2||hp>=35))||(stall.length>=2&&hp>=35);return out}
function dlCard(){if(isDeload())return `<div class="dlcard on"><i class="dlic" aria-hidden="true"></i><div><b>${T.dlOn}</b><p>${T.dlOnP}</p><button class="ghost sm" data-act="dlEnd">${T.dlEnd}</button></div></div>`;
  if((st.dlSnz||0)>Date.now())return'';const c=dlCheck();if(!c.rec)return'';
  return `<div class="dlcard"><i class="dlic" aria-hidden="true"></i><div><b>${T.dlH}</b><ul>${c.why.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p>${T.dlP}</p>
   <div class="row"><button class="pri sm" data-act="dlStart">${T.dlStart}</button><button class="ghost sm" data-act="dlLater">${T.dlLater}</button></div></div></div>`}

/* ---------- weekly summary ---------- */
const exG=n=>{for(const g in LIB)if(LIB[g].includes(n))return g;const m=MUS[n];if(!m)return null;for(const g in LIB)if(MUS[g]&&MUS[g][0].some(k=>m[0].includes(k)))return g;return null};
const volF=v=>isLb()?nW(v,0)+' '+T.kg:v>=1e4?num(v/1000,1)+' '+T.ton:num(v,0)+' '+T.kg;
const wkSets=W=>W.reduce((a,w)=>a+w.ex.reduce((b,e)=>b+doneSets(e).length,0),0);
const wkTime=W=>W.reduce((a,w)=>{const d=(w.end||0)-w.start;return a+(d>0&&d<6*36e5?d:0)},0);
const wkRange=(ws,we)=>{const o={day:'numeric',month:'short'},f=t=>new Date(t).toLocaleDateString(loc(),o).replace(/ /g,'\u00a0');return `${f(ws)} – ${f(we-1)}`};
function weekRep(ws){
  const we=weekStart(ws+7.5*DAY),pws=weekStart(ws-1),live=Date.now()<we,pe=live?Math.min(ws,pws+(Date.now()-ws)):ws,W=hist.filter(w=>w.start>=ws&&w.start<we),P=hist.filter(w=>w.start>=pws&&w.start<pe);
  const before={},inW={},top={};
  for(const w of hist){if(w.start>=we)continue;const pre=w.start<ws;
    for(const e of w.ex)for(const s of doneSets(e)){const rm=e1rm(+s.w||0,+s.r);if(!rm)continue;
      if(pre)before[e.name]=Math.max(before[e.name]||0,rm);else if(rm>(inW[e.name]||0)){inW[e.name]=rm;top[e.name]=s}}}
  const prs=Object.keys(inW).filter(n=>before[n]&&inW[n]>before[n]+.01).map(n=>({n,rm:inW[n],d:inW[n]-before[n],p:(inW[n]/before[n]-1)*100,s:top[n]})).sort((a,b)=>b.p-a.p);
  const grp={};Object.keys(LIB).forEach(g=>grp[g]=0);for(const w of W)for(const e of w.ex){const g=exG(e.name);if(g)grp[g]+=doneSets(e).length}
  const goal=Object.values(st.plan).filter(a=>a&&a.length).length||3;
  const bIn=bw.filter(x=>x.t>=ws&&x.t<we),bRef=bw.find(x=>x.t<ws)||bIn.at(-1),bwN=bIn[0]?.kg,bwD=bIn[0]&&bRef&&bRef!==bIn[0]?bIn[0].kg-bRef.kg:null;
  const ach=[];for(const a of achState()){let lv=0;a.ats.forEach((t,i)=>{if(t>=ws&&t<we)lv=i+1});if(lv)ach.push({a,lv})}
  const v=W.reduce((a,w)=>a+vol(w),0),pv=P.reduce((a,w)=>a+vol(w),0),n=W.length;
  const tips=[];let miss=[];
  if(n){tips.push(n>=goal?['ok',T.tGoal]:live?['warn',T.tLeft(goal-n)]:['warn',T.tGoalMiss(n,goal)]);
    if(pv>0){const c=Math.round((v/pv-1)*100);if(c>=10)tips.push(['ok',T.tVolUp(c)]);else if(c<=-15&&!live)tips.push(['warn',T.tVolDown(-c)])}
    miss=Object.keys(grp).filter(g=>!grp[g]);
    if(miss.length)tips.push(['miss',T.tMissed(miss.map(nm).join(', '))]);
    else{const lo=Object.keys(grp).filter(g=>g!=='בטן'&&grp[g]<10).sort((a,b)=>grp[a]-grp[b])[0];
      if(lo&&n>=2)tips.push(['warn',T.tLow(nm(lo),grp[lo])]);else tips.push(['ok',T.tBalanced])}}
  if(n&&W.some(w=>w.dl))tips.unshift(['ok',T.tDlDone]);else if(n&&live&&dlCheck().rec)tips.unshift(['warn',T.tDl]);
  const cdW=cardio.filter(x=>x.t>=ws&&x.t<we),stW=stLog.filter(x=>x.t>=ws&&x.t<we);
  return{st:stW,cd:cdW,cdm:cdW.reduce((a,x)=>a+cdMin(x.dur),0),live,ws,we,W,P,n,pn:P.length,goal,v,pv,sets:wkSets(W),psets:wkSets(P),time:wkTime(W),ptime:wkTime(P),prs,grp,bwN,bwD,ach,meas:ms.filter(x=>x.t>=ws&&x.t<we),tips,miss,load:muscleLoad(W)}}
const dChip=(a,b,pct=true)=>{if(!b||a===b)return b&&a===b?`<em class="dc eq">=</em>`:'';const d=pct?Math.round((a/b-1)*100):a-b;if(!d)return`<em class="dc eq">=</em>`;
  return `<em class="dc ${d>0?'up':'dn'}"><bdi dir="ltr">${d>0?'+':''}${pct?d+'%':num(d)}</bdi></em>`};
let wkWs=0;
function openWk(ws){const now=Date.now(),cw=weekStart(now);wkWs=Math.min(ws,cw);const R=weekRep(wkWs),first=hist.length?weekStart(Math.min(...hist.map(w=>w.start))):cw;
  if(wkWs<cw)ls.set('gym.wkSeen',Math.max(ls.get('gym.wkSeen',0),wkWs));
  const star=R.prs[0],maxS=Math.max(12,...Object.values(R.grp));
  openM(`<div class="row"><h2 class="grow">${T.wkH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="wknav"><button class="icon" data-act="wkGo" data-d="-1" aria-label="${T.wkPrev}" ${wkWs<=first?'disabled':''}><i class="chv p"></i></button>
   <div><b>${wkWs===cw?T.wkThis:esc(wkRange(R.ws,R.we))}</b>${wkWs===cw?`<span>${esc(wkRange(R.ws,R.we))}</span>`:''}</div>
   <button class="icon" data-act="wkGo" data-d="1" aria-label="${T.wkNext}" ${wkWs>=cw?'disabled':''}><i class="chv n"></i></button></div>
  ${!R.n?`<p class="sub es">${T.wkEmpty}</p>`:`
  <div class="wkhero"><div class="wkring">${ringSVG(Math.min(1,R.n/R.goal))}<div><b>${R.n}<small>/${R.goal}</small></b><span>${T.wkW}</span></div></div>
   <div class="wkk">
    <div><span>${T.wkVol}</span><b>${volF(R.v)}</b>${dChip(R.v,R.pv)}</div>
    <div><span>${T.wkSets}</span><b>${R.sets}</b>${dChip(R.sets,R.psets)}</div>
    <div><span>${T.wkTime}</span><b>${R.time?fmtDur(R.time):'—'}</b>${R.time&&R.ptime?dChip(R.time,R.ptime):''}</div>
    <div><span>${T.wkPRs}</span><b>${R.prs.length}</b></div></div>
   <p class="note wkvs">${R.P.length?R.live?T.wkVsLive:T.wkVs:''}</p></div>
  ${star?`<div class="wkstar">${exFig(star.n,'wsf')}<div><span>${T.wkStar}</span><b>${esc(nm(star.n))}</b><small><bdi dir="ltr">${nW(+star.s.w||0)} × ${+star.s.r}</bdi> · 1RM <bdi dir="ltr">${nW(star.rm)}</bdi> ${T.kg}</small></div><em><bdi dir="ltr">+${nW(star.d)}</bdi> ${T.kg}</em></div>`:''}
  ${R.prs.length>1?`<h3>${T.wkPRs}</h3><ul class="wkpr">${R.prs.slice(1,6).map(p=>`<li><span>${esc(nm(p.n))}</span><bdi dir="ltr">${nW(+p.s.w||0)} × ${+p.s.r}</bdi><em><bdi dir="ltr">+${nW(p.d)}</bdi> ${T.kg}</em></li>`).join('')}</ul>`:''}
  <h3>${T.wkMus}</h3>
  <div class="wkmus">${heatFig(R.load,'wkf')}<div class="wkbars">${Object.keys(R.grp).map(g=>`<div class="${R.grp[g]?R.grp[g]>=10?'ok':'':'zero'}"><span>${esc(nm(g))}</span><span class="trk"><i style="width:${(R.grp[g]/maxS*100).toFixed(1)}%"></i><u style="inset-inline-start:${(10/maxS*100).toFixed(1)}%"></u></span><em>${R.grp[g]}</em></div>`).join('')}</div></div>
  ${R.bwN!=null||R.meas.length||R.cd.length||R.st.length?`<div class="wkbody">${R.st.length?`<div><span>${T.stH}</span><b>${R.st.length}× · ${R.st.reduce((a,x)=>a+Math.round(x.dur/6e4),0)} ${T.cdMin}</b></div>`:''}${R.cd.length?`<div><span>${T.cdH}</span><b>${R.cdm} ${T.cdMin} · ${R.cd.length}×</b></div>`:''}${R.bwN!=null?`<div><span>${T.wkBw}</span><b><bdi dir="ltr">${nW(R.bwN)}</bdi> ${T.kg}</b>${R.bwD!=null?`<em class="dc ${R.bwD>0?'up':R.bwD<0?'dn':'eq'} nt"><bdi dir="ltr">${R.bwD>0?'+':''}${nW(R.bwD)}</bdi></em>`:''}</div>`:''}
   ${R.meas.length?`<div><span>${T.wkMs}</span><b>${Object.keys(R.meas[0].v).length} · <bdi dir="ltr">${MSK.filter(k=>R.meas[0].v[k]).slice(0,2).map(k=>T.msN[k]+' '+num(R.meas[0].v[k])).join(' · ')}</bdi></b></div>`:''}</div>`:''}
  ${R.ach.length?`<h3>${T.wkAch}</h3><div class="wkach">${R.ach.map(({a,lv})=>`<button data-act="ach" data-k="${a.k}">${medal(a,lv,'wm')}<span>${T.achN[a.k]}</span><small style="color:${TIER[lv-1]}">${T.achTiers[lv-1]}</small></button>`).join('')}</div>`:''}
  <h3>${T.wkTips}</h3><ul class="tips">${R.tips.map(([k,t])=>`<li class="${k}">${esc(t)}</li>`).join('')}</ul>
  <div class="row wkcta">${R.miss.length&&wkWs>=cw-7.5*DAY&&!cur?`<button class="pri" data-act="startGroup" data-g="${esc(R.miss[0])}">${T.wkStart(nm(R.miss[0]))}</button>`:''}<button class="ghost" data-act="wkShare">${T.wkShare}</button></div>`}`)}
const ringSVG=f=>{const C=2*Math.PI*40;return `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="rtrack"/><circle cx="50" cy="50" r="40" class="rbar" style="--c:${C.toFixed(1)};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C*(1-f)).toFixed(1)}"/></svg>`};
/* compact card for the stats tab, and a one-time banner on the home screen early in the week */
function wkCard(){const cw=weekStart(Date.now()),R=weekRep(cw);
  return `<button class="wkcard" data-act="wk" data-w="${cw}"><div><span class="eyebrow">${T.wkH} · ${esc(wkRange(R.ws,R.we))}</span>
   <b>${T.ringOf(R.n,R.goal)}</b><small>${volF(R.v)} · ${R.sets} ${T.wkSets.toLocaleLowerCase(loc())} · ${R.prs.length} ${T.wkPRs.toLocaleLowerCase(loc())}</small></div><span class="wkgo">${T.wkOpen}</span></button>`}
function wkBanner(){const lw=weekStart(weekStart(Date.now())-1);if(new Date().getDay()>2||ls.get('gym.wkSeen',0)>=lw||!hist.some(w=>w.start>=lw&&w.start<weekStart(Date.now())))return'';
  const R=weekRep(lw);return `<button class="wkban" data-act="wk" data-w="${lw}"><i class="wkic" aria-hidden="true"></i><span><b>${T.wkReady}</b><small>${T.ringOf(R.n,R.goal)} · ${volF(R.v)}${R.prs.length?` · ${R.prs.length} ${T.wkPRs.toLocaleLowerCase(loc())}`:''}</small></span><i class="lchev" aria-hidden="true"></i></button>`}
async function wkShare(){const R=weekRep(wkWs);if(!R.n)return;
  const c=document.createElement('canvas');c.width=1080;c.height=1350;const g=c.getContext('2d'),F=(w,sz)=>`${w} ${sz}px -apple-system,BlinkMacSystemFont,"Segoe UI",Heebo,Roboto,Arial,sans-serif`,rtl=document.dir==='rtl';
  g.fillStyle='#0A0A0C';g.fillRect(0,0,1080,1350);const rg=g.createRadialGradient(540,430,40,540,430,640);rg.addColorStop(0,'#FF6B1A33');rg.addColorStop(1,'#0A0A0C00');g.fillStyle=rg;g.fillRect(0,0,1080,1350);
  const mk=new Image();mk.src='icons/mark.png';await mk.decode().catch(()=>{});try{g.drawImage(mk,78,70,96,80)}catch{}
  g.fillStyle='#F4F4F6';g.font=F(800,52);g.textAlign='left';g.direction='ltr';g.fillText('HYPERION',190,130);g.fillStyle='#FF6B1A';g.fillText('X',190+g.measureText('HYPERION').width,130);
  g.textAlign='center';g.direction=rtl?'rtl':'ltr';g.fillStyle='#FF6B1A';g.font=F(700,40);g.fillText(T.wkH,540,250);
  g.fillStyle='#A1A1AA';g.font=F(500,34);g.fillText(wkRange(R.ws,R.we),540,305);
  const f=Math.min(1,R.n/R.goal);g.lineWidth=34;g.lineCap='round';g.strokeStyle='#26262C';g.beginPath();g.arc(540,520,150,0,Math.PI*2);g.stroke();
  if(f>0){g.strokeStyle='#FF6B1A';g.beginPath();g.arc(540,520,150,-Math.PI/2,-Math.PI/2+Math.PI*2*f);g.stroke()}
  g.fillStyle='#F4F4F6';g.font=F(800,120);g.direction='ltr';g.fillText(String(R.n),540,560);g.direction=rtl?'rtl':'ltr';g.fillStyle='#A1A1AA';g.font=F(600,34);g.fillText(`${T.wkW} · \u2066${R.n}/${R.goal}\u2069`,540,615);
  const K=[[volF(R.v),T.wkVol],[String(R.sets),T.wkSets],[R.time?fmtDur(R.time):'—',T.wkTime],[String(R.prs.length),T.wkPRs]];
  K.forEach(([v,l],i)=>{const x=150+(i%2)*780/2+195,y=790+Math.floor(i/2)*190;g.fillStyle='#17171B';g.beginPath();g.roundRect(x-180,y-90,360,160,28);g.fill();
    g.fillStyle='#F4F4F6';g.font=F(800,58);g.fillText(v,x,y+4);g.fillStyle='#8A8A93';g.font=F(500,30);g.fillText(l,x,y+50)});
  if(R.prs[0]){g.fillStyle='#FF6B1A';g.font=F(700,36);g.fillText(`${T.wkStar}: ${nm(R.prs[0].n)} \u2066+${nW(R.prs[0].d)}\u2069 ${T.kg}`,540,1210)}
  g.fillStyle='#FF6B1A';g.fillRect(440,1265,200,6);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)return;const file=new File([blob],`tork-week-${new Date(R.ws).toISOString().slice(0,10)}.png`,{type:'image/png'});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'HYPERIONX'});return}}catch(e){if(e?.name==='AbortError')return}
  const u=URL.createObjectURL(blob),l=document.createElement('a');l.href=u;l.download=file.name;document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4);toast(T.achSaved)}

/* ---------- body measurements ---------- */
const MSK=['neck','shoulders','chest','arm','forearm','waist','hips','thigh','calf'];
const MSR={neck:[10,250],shoulders:[50,250],chest:[50,250],arm:[15,80],forearm:[15,60],waist:[40,250],hips:[50,250],thigh:[25,120],calf:[20,80]};
let ms=(ls.get('gym.meas',[])||[]).filter(x=>x&&x.id&&x.v).sort((a,b)=>b.t-a.t);
const saveMs=()=>{ms.sort((a,b)=>b.t-a.t);ls.set('gym.meas',ms)};
/* where each tape goes on the front figure (viewBox 0 0 100 200) */
const MSL={neck:[27,44,56],shoulders:[37,17,83],chest:[47,28,72],arm:[58,12,27],forearm:[80,4,20],waist:[80,33,67],hips:[99,30,70],thigh:[113,27,50],calf:[166,29,45]};
function msFig(on){const c=k=>k==='h'||k==='x'?'var(--sil)':'var(--mus)';
  return `<svg class="msfig" viewBox="-4 0 108 200" aria-hidden="true">${poly(BODY.f,0,c)}${MSK.map(k=>{const[y,a,b]=MSL[k];return `<g class="tape${k===on?' on':''}" data-k="${k}"><line x1="${a}" x2="${b}" y1="${y}" y2="${y}"/><circle cx="${a}" cy="${y}" r="1.6"/><circle cx="${b}" cy="${y}" r="1.6"/></g>`}).join('')}</svg>`}
function msSection(){const last=ms[0],first=ms.at(-1);
  const rows=last?MSK.filter(k=>last.v[k]).map(k=>{const f=ms.slice().reverse().find(x=>x.v[k]),d=f&&f!==last&&f.v[k]?last.v[k]-f.v[k]:null;
    return `<li><span>${T.msN[k]}</span><b><bdi dir="ltr">${num(last.v[k])}</bdi> ${T.msCm}</b>${d!=null&&Math.abs(d)>=.05?`<em class="dc ${d>0?'up':'dn'} nt"><bdi dir="ltr">${d>0?'+':''}${num(d)}</bdi></em>`:'<em></em>'}</li>`}).join(''):'';
  const whr=last&&last.v.waist&&last.v.hips?num(last.v.waist/last.v.hips,2):'';
  return `<div class="achh"><h3 id="msh">${T.msH}</h3><button class="pri sm" data-act="msNew">${T.msNew}</button></div>
  ${last?`<div class="mscard">${msFig()}<div><p class="note">${T.msLast(esc(fmtD(last.t)))}${ms.length>1?' · '+T.msSince:''}</p><ul class="msl">${rows}</ul>${whr?`<p class="note">${T.msWhr(whr)}</p>`:''}</div></div>
   ${ms.length>1?`<details class="mshist"><summary>${T.msHist} (${ms.length})</summary><ul class="bwl">${ms.map(x=>`<li><span>${esc(fmtD(x.t))}</span><b>${MSK.filter(k=>x.v[k]).map(k=>`${T.msN[k]} <bdi dir="ltr">${num(x.v[k])}</bdi>`).join(' · ')}</b><button class="x" data-act="msDel" data-id="${esc(x.id)}" aria-label="${T.del}">✕</button></li>`).join('')}</ul></details>`:''}`
  :`<p class="sub">${T.msNone}</p>`}`}
function openMs(){const last=ms[0];
  openM(`<div class="row"><h2 class="grow">${T.msNew}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.msP}</p>
  <div class="msform">${msFig('waist')}<div class="msin"><label class="msrow msbw" data-k="bw"><span><b>${T.pfW}</b><small>${T.msBwTip}</small></span><input id="ms-bw" inputmode="decimal" enterkeyhint="next" placeholder="${bw[0]?esc(nW(bw[0].kg)):'—'}"><i>${T.kg}</i></label>${MSK.map(k=>`<label class="msrow" data-k="${k}"><span><b>${T.msN[k]}</b><small>${T.msTip[k]}</small></span><input id="ms-${k}" data-k="${k}" inputmode="decimal" enterkeyhint="next" placeholder="${last&&last.v[k]?esc(num(last.v[k])):'—'}"><i>${T.msCm}</i></label>`).join('')}</div></div>
  <p class="note err" id="msmsg" role="status"></p><button class="pri wide1" data-act="msSave">${T.msSave}</button>`)}
document.addEventListener('focusin',e=>{const k=e.target?.dataset?.k;if(!k||!e.target.id?.startsWith('ms-'))return;document.querySelectorAll('.msform .tape').forEach(t=>t.classList.toggle('on',t.dataset.k===k));document.querySelectorAll('.msrow').forEach(r=>r.classList.toggle('on',r.dataset.k===k))});

/* ---------- cardio: live timer or after-the-fact log, calories from MET ---------- */
const CDK={run:{m:[7,9.8,11.5],d:1,p:1,i:'M13.5 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M8 21l2.5-5 3 2.5V22M10.5 16l1.5-6.5 3.5 2 2.5 2.5M12 9.5 8.5 10.5l-2 3'},
  walk:{m:[3,3.8,5],d:1,p:1,i:'M12 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M10 21.5l2-6.5 2.5 3v3.5M12 15l.8-5.5-3 2v3M12.8 9.5l2.7 3H18'},
  bike:{m:[5.8,7.5,10],d:1,i:'M2.5 17a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M14.5 17a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M6 17l3.5-7h5.5l3 7M9.5 10 8 7H6.5M14.5 6.5h2l-1.5 3.5'},
  ellip:{m:[4.6,5,6.5],i:'M4 20h16M7 20l3.5-11M17 20l-3.5-11M10.5 9h3M12 9V4M9 4h6'},
  row:{m:[4.8,7,8.5],d:1,i:'M3 19h18M5 19l4-5h6M15 14l4-7M10 10.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M12 12l1.5 2'},
  stairs:{m:[4,8.8,9],i:'M3 20h5v-4h5v-4h5V8h3M14.5 3.5a1.5 1.5 0 1 0 3 0'},
  rope:{m:[8.8,11.8,12.3],i:'M10.5 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M12 7v6l-2 6M12 13l2 6M8 9l4-1 4 1M5 10c-1 9 15 9 14 0'},
  swim:{m:[5.8,8,9.8],d:1,i:'M3 17c2 0 2-1.5 4.5-1.5S10 17 12 17s2-1.5 4.5-1.5S19 17 21 17M3 21c2 0 2-1.5 4.5-1.5S10 21 12 21s2-1.5 4.5-1.5S19 21 21 21M15 6.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M5 13l4.5-4 3 2.5L15 13'},
  hiit:{m:[6,8,10],i:'M13 3 5 14h6l-1 7 8-11h-6z'}};
const CD_HEART='M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20zM2 12.5h5l1.5-2.5 3 5 2-3H22';
const cdIco=(k,cls='')=>`<i class="cdic ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${k==='heart'?CD_HEART:CDK[k].i}"/></svg></i>`;
let cardio=(ls.get('gym.cardio',[])||[]).filter(x=>x&&x.id&&CDK[x.k]).sort((a,b)=>b.t-a.t);
const saveCd=()=>{cardio.sort((a,b)=>b.t-a.t);ls.set('gym.cardio',cardio)};
let cc=ls.get('gym.cc',null);if(cc&&!CDK[cc.k])cc=null;
const saveCc=()=>ls.set('gym.cc',cc);
let cdD={k:ls.get('gym.cdK','run'),int:1},cdTick=0;if(!CDK[cdD.k])cdD.k='run';
const cdKg=()=>bw[0]?.kg||75;
const cdKcal=(k,int,ms)=>Math.round(CDK[k].m[int]*cdKg()*ms/36e5);
const cdEl=()=>cc?cc.acc+(cc.run?Date.now()-cc.t0:0):0;
const clk=ms=>{const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s/60)%60,x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
const cdMin=ms=>Math.round(ms/6e4);
const cdWeekMin=ws=>cardio.filter(x=>weekStart(x.t)===ws).reduce((a,x)=>a+cdMin(x.dur),0);
const cdPaceTxt=x=>{if(!x.dist||!CDK[x.k].d)return '';const h=x.dur/36e5;
  if(CDK[x.k].p){const s=Math.round(x.dur/1000/x.dist);return `${T.cdPace} <bdi dir="ltr">${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}</bdi> ${T.cdPerKm}`}
  return `${T.cdSpeed} <bdi dir="ltr">${num(x.dist/h)}</bdi> ${T.cdKmh}`};
function cdBtn(){const ws=weekStart(Date.now()),m=cdWeekMin(ws),f=Math.min(1,m/150);
  if(cc)return `<button class="cdcta live" data-act="cdOpen">${cdIco(cc.k)}<span><b>${T.cdLive} · ${T.cdN[cc.k]}</b><small class="cdclk" dir="ltr">${clk(cdEl())}</small></span><i class="cddot" aria-hidden="true"></i></button>`;
  return `<button class="cdcta" data-act="cdOpen">${cdIco('heart')}<span><b>${T.cdH}</b><small>${T.cdWk(m)}</small></span><span class="cdmini" style="--f:${f.toFixed(3)}" aria-hidden="true"></span></button>`}
function openCd(){if(cc){openCdLive();return}
  openM(`<div class="row"><h2 class="grow">${T.cdH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="sub">${T.cdP}</p><h3 class="mh">${T.cdPick}</h3>
  <div class="cdgrid" role="radiogroup" aria-label="${T.cdPick}">${Object.keys(CDK).map(k=>`<button role="radio" aria-checked="${k===cdD.k}" data-act="cdK" data-k="${k}">${cdIco(k)}<b>${T.cdN[k]}</b></button>`).join('')}</div>
  <h3 class="mh">${T.cdInt}</h3>
  <div class="seg cdint" role="group" aria-label="${T.cdInt}">${T.cdInts.map((l,i)=>`<button data-act="cdInt" data-i="${i}" aria-pressed="${i===cdD.int}">${l}</button>`).join('')}</div>
  <p class="note cdhint" id="cdhint">${T.cdIntTip[cdD.int]}</p>
  <div class="cdgo"><button class="pri" data-act="cdStart"><i class="cdplay" aria-hidden="true"></i>${T.cdStart}</button><button class="ghost" data-act="cdLog">${T.cdLog}</button></div>`)}
function openCdLive(){const k=cc.k;
  openM(`<div class="row"><h2 class="grow">${T.cdN[k]}</h2><button class="ghost" data-act="close">${T.cdMinimize}</button></div>
  <div class="cdlive${cc.run?'':' paused'}" id="cdlive">
   <div class="cdorb">${cdIco(k,'big')}<svg class="cdsec" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" class="t"/><circle cx="60" cy="60" r="54" class="b" id="cdarc" pathLength="60" style="stroke-dasharray:60;stroke-dashoffset:${60-(Math.floor(cdEl()/1000)%60)}"/></svg></div>
   <b class="cdbig" id="cdclock" dir="ltr">${clk(cdEl())}</b>
   <p class="cdst" id="cdst">${cc.run?T.cdInts[cc.int]+' · '+T.cdInt:T.cdPaused}</p>
   <div class="cdlk"><div><span>${T.cdKcal}</span><b id="cdkc">${cdKcal(k,cc.int,cdEl())}</b></div><div><span>${T.cdInt}</span><b>${T.cdInts[cc.int]}</b></div></div>
   <div class="cdctl"><button class="ghost cdx" data-act="cdCancel" aria-label="${T.cdCancel}">${T.cdCancel}</button>
    <button class="pri cdpp" data-act="cdPP" aria-label="${cc.run?T.cdPause:T.cdResume}"><i class="${cc.run?'cdpause':'cdplay'}" aria-hidden="true"></i></button>
    <button class="ghost cdfin" data-act="cdFin">${T.cdFinish}</button></div></div>`)}
function openCdLog(pre){const k=pre?.k||cdD.k,int=pre?.int??cdD.int,d=CDK[k].d,today=new Date();today.setMinutes(today.getMinutes()-today.getTimezoneOffset());
  openM(`<div class="row"><h2 class="grow">${pre?T.cdDone:T.cdLog}</h2><button class="ghost" data-act="close">${pre?T.cdBack:T.close}</button></div>
  <div class="cdsum">${cdIco(k)}<div><b>${T.cdN[k]}</b><span>${T.cdInts[int]} · ${T.cdInt}</span></div></div>
  <div class="cdform" data-k="${k}" data-int="${int}" ${pre?`data-t0="${pre.t0}"`:''}>
   <label class="msrow"><span><b>${T.cdDur}</b></span><input id="cdm" inputmode="decimal" enterkeyhint="next" value="${pre?Math.max(1,cdMin(pre.dur)):''}" placeholder="30"><i>${T.cdMin}</i></label>
   ${d?`<label class="msrow"><span><b>${T.cdDist}</b><small>${T.cdOpt}</small></span><input id="cdd" inputmode="decimal" enterkeyhint="next" placeholder="—"><i>${T.cdKm}</i></label>`:''}
   <label class="msrow"><span><b>${T.cdHr}</b><small>${T.cdOpt}</small></span><input id="cdh" inputmode="numeric" enterkeyhint="done" placeholder="—"><i>bpm</i></label>
   ${pre?'':`<label class="msrow"><span><b>${T.date}</b></span><input id="cddt" type="date" value="${today.toISOString().slice(0,10)}" max="${today.toISOString().slice(0,10)}"><i></i></label>`}
  </div>
  <p class="note cdkn" id="cdkn">${T.cdKcal}: <b id="cdkv">${pre?cdKcal(k,int,pre.dur):'—'}</b> · ${T.cdKcalNote}</p>
  <p class="note err" id="cdmsg" role="status"></p><button class="pri wide1" data-act="cdSave">${T.cdSave}</button>`);
  if(pre)cc=null,saveCc()}
document.addEventListener('input',e=>{if(e.target?.id!=='cdm')return;const f=e.target.closest('.cdform'),m=+e.target.value.replace(',','.');const o=$('cdkv');if(o)o.textContent=m>0&&m<=600?cdKcal(f.dataset.k,+f.dataset.int,m*6e4):'—'});
function cdSync(){const live=mOpen&&$('cdclock');
  if(cc&&live){const e=cdEl();$('cdclock').textContent=clk(e);const a=$('cdarc');if(a)a.style.strokeDashoffset=60-(Math.floor(e/1000)%60);const kc=$('cdkc');if(kc)kc.textContent=cdKcal(cc.k,cc.int,e)}
  document.querySelectorAll('.cdclk').forEach(x=>x.textContent=clk(cdEl()));
  let p=$('cdpill');const want=cc&&!live&&!navOn;
  if(want&&!p){p=document.createElement('button');p.id='cdpill';p.dataset.act='cdOpen';document.body.append(p)}
  if(p&&!want){p.remove();p=null}
  if(p)p.innerHTML=`<i class="cddot"></i>${cdIco(cc.k)}<b dir="ltr">${clk(cdEl())}</b>`;
  clearInterval(cdTick);if(cc&&cc.run)cdTick=setInterval(cdSync,1000)}
function cdItem(x){return `<li class="hw cdw">${cdIco(x.k,'hic')}<div class="hb"><div class="hd"><b>${T.cdH} · ${T.cdN[x.k]}</b><small>${esc(fmtD(x.t))} · ${fmtDur(x.dur)}${x.dist?` · <bdi dir="ltr">${num(x.dist,2)}</bdi> ${T.cdKm}`:''} · ${x.kcal} ${T.cdKc}</small></div>
  <div class="cdtags"><span>${T.cdInts[x.int]}</span>${x.hr?`<span>♥ <bdi dir="ltr">${x.hr}</bdi> bpm</span>`:''}${cdPaceTxt(x)?`<span>${cdPaceTxt(x)}</span>`:''}</div>
  <div class="row ha"><button class="ghost sm" data-act="cdAgain" data-k="${x.k}" data-i="${x.int}">${T.cdAgain}</button><span class="sp"></span><button class="x" data-act="cdDel" data-id="${esc(x.id)}">${T.del}</button></div></div></li>`}
function cdSection(){const now=Date.now(),cw=weekStart(now),m=cdWeekMin(cw),f=Math.min(1,m/150),L=cardio.filter(x=>x.t>now-30*DAY);
  const head=`<div class="achh"><h3 id="cdsec">${T.cdH}</h3><button class="pri sm" data-act="cdOpen">${T.cdNew}</button></div>`;
  if(!cardio.length)return head+`<button class="cdempty" data-act="cdOpen">${cdIco('heart')}<span>${T.cdNone}</span></button>`;
  const wk=[];for(let i=7;i>=0;i--){const ws=weekStart(cw-i*7*DAY+DAY);wk.push({ws,m:cdWeekMin(ws)})}const mx=Math.max(150,...wk.map(w=>w.m));
  const by={};for(const x of L){by[x.k]=by[x.k]||{n:0,m:0};by[x.k].n++;by[x.k].m+=cdMin(x.dur)}const bk=Object.keys(by).sort((a,b)=>by[b].m-by[a].m),bm=Math.max(1,...bk.map(k=>by[k].m));
  return head+`<div class="cdstat"><div class="cdring">${ringSVG(f)}<div><b>${m}</b><span>/150 ${T.cdMin}</span></div></div>
   <div><p class="eyebrow">${T.cdThis}</p><p class="cdgl">${m>=150?T.cdGoalOk:T.cdGoalLeft(150-m)}</p>
   <div class="cdk">${kpi(L.length,T.cdSess)}${kpi(L.reduce((a,x)=>a+cdMin(x.dur),0),T.cdMin)}${kpi(num(L.reduce((a,x)=>a+(x.dist||0),0)),T.cdKm)}${kpi(num(L.reduce((a,x)=>a+x.kcal,0),0),T.cdKc)}</div><p class="note">${T.cd30}</p></div></div>
  <div class="cdbars" role="img" aria-label="${T.cdWeeks}">${wk.map((w,i)=>`<div class="${i===7?'now':''}${w.m>=150?' ok':''}"><em>${w.m||''}</em><i style="height:${(w.m/mx*100).toFixed(1)}%"></i><span>${fmtS(w.ws)}</span></div>`).join('')}</div>
  <p class="note">${T.cdWeeks} · ${T.cdGoal}</p>
  ${bk.length?`<ul class="cdby">${bk.map(k=>`<li>${cdIco(k)}<span>${T.cdN[k]}</span><span class="trk"><i style="width:${(by[k].m/bm*100).toFixed(1)}%"></i></span><em>${by[k].m} ${T.cdMin} · ${by[k].n}×</em></li>`).join('')}</ul>`:''}`}
const CD_ACT={
  cdOpen:()=>openCd(),
  cdK:d=>{cdD.k=d.k;ls.set('gym.cdK',d.k);document.querySelectorAll('.cdgrid [data-k]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.k===d.k)))},
  cdInt:d=>{cdD.int=+d.i;document.querySelectorAll('.cdint button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.i===d.i)));$('cdhint').textContent=T.cdIntTip[cdD.int]},
  cdStart:()=>{cc={k:cdD.k,int:cdD.int,t0:Date.now(),start:Date.now(),acc:0,run:true};saveCc();openCdLive();cdSync();try{navigator.vibrate?.(20)}catch{}},
  cdPP:()=>{if(!cc)return;if(cc.run){cc.acc+=Date.now()-cc.t0;cc.run=false}else{cc.t0=Date.now();cc.run=true}saveCc();openCdLive();cdSync()},
  cdFin:()=>{if(!cc)return;const dur=cdEl();if(dur<60e3){ask(T.cdShort,T.cdShortP,T.discard,()=>{cc=null;saveCc();render();cdSync()});return}openCdLog({k:cc.k,int:cc.int,dur,t0:cc.start});cdSync()},
  cdCancel:()=>ask(T.cdDiscard,T.cdDiscardP,T.discard,()=>{cc=null;saveCc();render();cdSync()}),
  cdLog:()=>openCdLog(),
  cdAgain:d=>{cdD.k=d.k;cdD.int=+d.i;openCd()},
  cdSave:()=>{const f=document.querySelector('.cdform'),k=f.dataset.k,int=+f.dataset.int,msg=$('cdmsg');
    const m=+$('cdm').value.replace(',','.'),dist=$('cdd')?.value.trim()?+$('cdd').value.replace(',','.'):null,hr=$('cdh').value.trim()?+$('cdh').value:null;
    if(!(m>=1&&m<=600)){msg.textContent=T.cdBadDur;$('cdm').focus();return}
    if(dist!=null&&!(dist>0&&dist<=300)){msg.textContent=T.cdBadDist;$('cdd').focus();return}
    if(hr!=null&&!(hr>=40&&hr<=230)){msg.textContent=T.cdBadHr;$('cdh').focus();return}
    let t=f.dataset.t0?+f.dataset.t0:Date.now()-m*6e4;const dv=$('cddt')?.value;
    if(dv){const d=new Date(dv+'T12:00');const td=new Date();if(d.toDateString()!==td.toDateString())t=d.getTime()}
    const dur=Math.round(m*6e4);cardio.push({id:uid(),t,k,int,dur,dist:dist?Math.round(dist*100)/100:null,hr:hr?Math.round(hr):null,kcal:cdKcal(k,int,dur)});saveCd();
    closeM();render();cdSync();toast(T.cdSaved);try{navigator.vibrate?.([15,40,15])}catch{}},
  cdDel:d=>{const x=cardio.find(y=>y.id===d.id);if(!x)return;cardio=cardio.filter(y=>y!==x);saveCd();render();toast(T.cdDeleted,()=>{cardio.push(x);saveCd();render()})}};
function cleanCd(a){return(Array.isArray(a)?a:[]).slice(0,5000).map(x=>x&&x.id&&CDK[x.k]&&isNum(+x.t,0,Date.now()+DAY)&&isNum(+x.dur,6e4,36e6)&&[0,1,2].includes(+x.int)?{id:String(x.id).slice(0,40),t:+x.t,k:x.k,int:+x.int,dur:+x.dur,dist:isNum(+x.dist,.01,300)?+x.dist:null,hr:isNum(+x.hr,40,230)?Math.round(+x.hr):null,kcal:isNum(+x.kcal,0,1e4)?Math.round(+x.kcal):cdKcal(x.k,+x.int,+x.dur)}:null).filter(Boolean)}

/* ---------- stretching: guided routines, timer, breathing, log ---------- */
const STX={armc:{m:['fd','sd','ch'],d:1},hipc:{m:['gl','lb','ab'],d:1},torso:{m:['ab','lb'],d:1},cat:{m:['lb','ub','ab'],d:1},legsw:{m:['hm','qd','gl'],d:1,s:1,t:20},
  inch:{m:['hm','ch','ab'],d:1},wgs:{m:['hm','qd','gl','ub'],d:1,s:1},lunge:{m:['qd','gl','ab'],d:1},
  chest:{m:['ch','fd']},cross:{m:['sd'],s:1},tri:{m:['tr','lt'],s:1},bic:{m:['bi','fa','fd'],s:1},wrist:{m:['fa']},child:{m:['lt','lb','ub'],t:40},side:{m:['lt','ab'],s:1},
  neck:{m:['ub'],s:1},cobra:{m:['ab','ch']},knee:{m:['lb','gl']},twist:{m:['lb','gl','ab'],s:1},fig4:{m:['gl'],s:1},hipf:{m:['qd','ab'],s:1},quad:{m:['qd'],s:1},
  ham:{m:['hm','lb'],t:40},fly:{m:['qd','gl']},calf:{m:['cf'],s:1},thread:{m:['ub','sd'],s:1}};
const STR={warm:{l:['armc','hipc','torso','cat','legsw','inch','wgs','lunge'],c:'#FF6B1A'},post:{l:[],c:'#3DDC97'},
  full:{l:['neck','cross','chest','tri','side','cat','child','cobra','hipf','quad','ham','fig4','calf'],c:'#1EA7FF'},
  back:{l:['cat','child','knee','twist','hipf','fig4','ham','cobra'],c:'#B78CFF'},hips:{l:['hipf','fig4','fly','quad','ham','wgs'],c:'#FFC23D'},
  upper:{l:['neck','cross','tri','chest','thread','bic','wrist'],c:'#1EA7FF'},sleep:{l:['child','knee','twist','fly','fig4','side'],c:'#8C9EFF',slow:1}};
const ST_ICO={warm:'M12 3c1 3 4 4.5 4 8.5a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 0-7.5z',post:'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.5-7 10-7 10z',full:'M12 3.5a1.8 1.8 0 1 0 0 .01M4 8h16M12 8v6l-4 7M12 14l4 7',
  back:'M12 3v18M8 6c2 1 6 1 8 0M8 10c2 1 6 1 8 0M8 14c2 1 6 1 8 0M8 18c2 1 6 1 8 0',hips:'M5 6c0 6 3 8 7 8s7-2 7-8M8 14l-2 7M16 14l2 7',upper:'M12 4a2 2 0 1 0 0 .01M5 11c2-2 4-3 7-3s5 1 7 3M12 8v7',sleep:'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'};
const stIco=(k,cls='')=>`<i class="stic ${cls}" style="--c:${STR[k].c}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ST_ICO[k]}"/></svg></i>`;
let stLog=(ls.get('gym.stretch',[])||[]).filter(x=>x&&x.id&&STR[x.r]).sort((a,b)=>b.t-a.t);
const saveSt2=()=>{stLog.sort((a,b)=>b.t-a.t);ls.set('gym.stretch',stLog)};
/* the release routine follows the muscles you trained: today, else the last 3 days */
function stPostList(){const now=Date.now(),today=hist.filter(w=>dayKey(w.start)===dayKey(now)),src=today.length?today:hist.filter(w=>w.start>now-3*DAY);
  const load=muscleLoad(src),mus=Object.keys(load).filter(k=>load[k]>0).sort((a,b)=>load[b]-load[a]);
  if(!mus.length)return{l:['chest','cross','tri','child','hipf','quad','ham','calf'],mus:[]};
  const pick=[];for(const m of mus)for(const k of Object.keys(STX))if(!STX[k].d&&STX[k].m[0]===m&&!pick.includes(k)&&pick.filter(p=>STX[p].m[0]===m).length<(load[m]>=6?2:1))pick.push(k);
  for(const m of mus)if(!pick.some(p=>STX[p].m.includes(m))){const k=Object.keys(STX).find(k=>!STX[k].d&&STX[k].m.includes(m));if(k&&!pick.includes(k))pick.push(k)}
  if(!pick.includes('child'))pick.push('child');return{l:pick.slice(0,9),mus:mus.slice(0,3)}}
const stList=r=>r==='post'?stPostList().l:STR[r].l;
function stSteps(r){const steps=[],slow=STR[r].slow;for(const k of stList(r)){const x=STX[k],sec=(x.t||30)+(slow&&!x.d?10:0);
  if(x.s){steps.push({k,side:1,sec},{k,side:2,sec})}else steps.push({k,sec})}return steps}
const stDur=r=>stSteps(r).reduce((a,s,i,A)=>a+s.sec+(i?(A[i-1].k===s.k?3:5):5),0);
const stMin=r=>Math.max(1,Math.round(stDur(r)/60));
function stBtn(){const today=hist.some(w=>dayKey(w.start)===dayKey(Date.now())),r=today?'post':'warm',P=today?stPostList():null;
  return `<div class="stcta"><button class="stmain" data-act="stOpen">${stIco(r)}<span><b>${T.stH}</b><small>${today&&P.mus.length?T.stPostFor(P.mus.map(mn).join(', ')):T.stHomeSub}</small></span></button>
  <button class="stq" data-act="stGo" data-r="${r}" aria-label="${T.stStart}: ${T.stR[r][0]}"><i class="cdplay" aria-hidden="true"></i>${stMin(r)} ${T.cdMin}</button></div>`}
function openStHub(){const today=hist.some(w=>dayKey(w.start)===dayKey(Date.now())),P=stPostList(),order=today?['post','warm','full','back','hips','upper','sleep']:['warm','post','full','back','hips','upper','sleep'];
  const wk=stLog.filter(x=>x.t>=weekStart(Date.now())).length;
  openM(`<div class="row"><h2 class="grow">${T.stH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="sub">${T.stP}${wk?' · '+T.stWk(wk):''}</p>
  <div class="stlist">${order.map((r,i)=>{const l=stList(r),load={};l.forEach(k=>STX[k].m.forEach((m,j)=>load[m]=Math.max(load[m]||0,j?1:2)));
    return `<button class="strt${i===0?' feat':''}" data-act="stGo" data-r="${r}" style="--c:${STR[r].c}">${stIco(r)}<span class="stt"><b>${T.stR[r][0]}</b><small>${r==='post'&&P.mus.length?T.stPostFor(P.mus.map(mn).join(', ')):T.stR[r][1]}</small>
     <em>${stMin(r)} ${T.cdMin} · ${T.stN2(l.length)}</em></span>${heatFig(load,'stf')}</button>`}).join('')}</div>`)}
let sp=null,spRaf=0,spWl=null;
function spState(){const s=sp.steps[sp.i];return{s,x:STX[s.k],next:sp.steps[sp.i+1]}}
function spStart(r){const steps=stSteps(r);sp={r,steps,i:0,ph:'ready',left:5e3,run:true,last:performance.now(),t0:Date.now(),done:0,lastSec:-1};
  try{if(navigator.wakeLock&&!spWl)navigator.wakeLock.request('screen').then(w=>{spWl=w}).catch(()=>{})}catch{}
  openSp();spLoop()}
function spEnd(){cancelAnimationFrame(spRaf);sp=null;try{spWl?.release()}catch{}spWl=null}
const spTone=(f,d=.12)=>{if(st.tSound!==false){try{ac();tone(f,0,d)}catch{}}};
function spLoop(){cancelAnimationFrame(spRaf);const tick=now=>{if(!sp)return;if(!mOpen||!$('spr')){spEnd();return}
  const dt=now-sp.last;sp.last=now;if(sp.run){sp.left-=dt;const sec=Math.ceil(sp.left/1000);
    if(sec!==sp.lastSec){sp.lastSec=sec;if(sec<=3&&sec>0)spTone(sp.ph==='ready'?660:520,.08)}
    if(sp.left<=0){if(sp.ph==='ready'){sp.ph='go';sp.left=sp.steps[sp.i].sec*1e3;spTone(990,.2);try{navigator.vibrate?.(30)}catch{}}
      else{sp.done=Math.max(sp.done,sp.i+1);if(sp.i>=sp.steps.length-1){spFinish();return}const prev=sp.steps[sp.i];sp.i++;sp.ph='ready';sp.left=(sp.steps[sp.i].k===prev.k?3:5)*1e3;spTone(784,.15);try{navigator.vibrate?.([20,60,20])}catch{}}
      spPaint(true)}}
  spPaint(false);spRaf=requestAnimationFrame(tick)};spRaf=requestAnimationFrame(tick)}
function openSp(){const n=sp.steps.length;
  openM(`<div class="spl" id="spr" style="--c:${STR[sp.r].c}"><div class="row sph"><div class="grow"><p class="eyebrow">${T.stR[sp.r][0]}</p><b id="spn">${sp.i+1}/${n}</b></div><button class="ghost" data-act="spQuit">${T.close}</button></div>
   <div class="spbar">${sp.steps.map((s,i)=>`<i data-i="${i}"><u></u></i>`).join('')}</div>
   <div class="spstage"><div class="spfig" id="spfig"></div><div class="spring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" class="t"/><circle cx="60" cy="60" r="54" class="b" id="sparc" pathLength="100"/></svg><div class="spbreath" aria-hidden="true"></div><b id="spsec" aria-live="off">5</b><span id="spph"></span></div></div>
   <div class="sptxt"><div class="spname"><h2 id="spname"></h2><em id="spside"></em></div><p id="spcue"></p><p class="spnext" id="spnext"></p></div>
   <div class="spctl"><button class="icon spb" data-act="spPrev" aria-label="${T.stPrev}"><i class="chv p"></i></button><button class="pri sppp" data-act="spPP" aria-label="${T.cdPause}"><i id="sppi" class="cdpause"></i></button><button class="icon spb" data-act="spNext" aria-label="${T.stNext}"><i class="chv n"></i></button></div>
   <div class="spquit" role="alertdialog" aria-label="${T.stQuit}"><b>${T.stQuit}</b><p>${T.stQuitP}</p><div class="row"><button class="ghost" id="spqy" data-act="spQuitY">${T.stQuitY}</button><button class="pri" data-act="spQuitN">${T.stKeep}</button></div></div></div>`);
  spPaint(true)}
function spPaint(full){if(!sp||!$('spr'))return;const{s,x,next}=spState(),tot=sp.ph==='ready'?(sp.i&&sp.steps[sp.i-1].k===s.k?3:5)*1e3:s.sec*1e3,f=Math.max(0,Math.min(1,sp.left/tot));
  $('sparc').style.strokeDashoffset=(100-f*100).toFixed(2);$('spsec').textContent=Math.max(0,Math.ceil(sp.left/1000));
  const bar=document.querySelector(`.spbar [data-i="${sp.i}"] u`);if(bar)bar.style.width=(sp.ph==='go'?(1-f)*100:0).toFixed(1)+'%';
  if(!full)return;const r=$('spr');r.classList.toggle('sprd',sp.ph==='ready');r.classList.toggle('sppa',!sp.run);r.classList.toggle('spdy',!!x.d);
  document.querySelectorAll('.spbar i').forEach((b,i)=>{b.classList.toggle('done',i<sp.i);b.classList.toggle('on',i===sp.i);if(i!==sp.i)b.querySelector('u').style.width=i<sp.i?'100%':'0%'});
  $('spn').textContent=`${sp.i+1}/${sp.steps.length}`;
  const load={};x.m.forEach((m,j)=>load[m]=j?1:2);$('spfig').innerHTML=heatFig(load,'spf');
  $('spname').textContent=T.stN[s.k][0];$('spside').textContent=s.side?T.stSide[s.side-1]:'';$('spside').hidden=!s.side;
  $('spcue').textContent=T.stN[s.k][1];
  $('spph').textContent=!sp.run?T.cdPaused:sp.ph==='ready'?(sp.i&&sp.steps[sp.i-1].k===s.k?T.stSwitch:T.stReady):x.d?T.stMove:T.stBreathe;
  $('spnext').innerHTML=next?`${T.stNextUp}: <b>${esc(T.stN[next.k][0])}${next.side?' · '+T.stSide[next.side-1]:''}</b>`:T.stLast;
  $('sppi').className=sp.run?'cdpause':'cdplay';document.querySelector('.sppp').setAttribute('aria-label',sp.run?T.cdPause:T.cdResume)}
function spFinish(){const r=sp.r,dur=Date.now()-sp.t0,n=new Set(sp.steps.map(s=>s.k)).size,load={};sp.steps.forEach(s=>STX[s.k].m.forEach(m=>load[m]=(load[m]||0)+1));
  stLog.push({id:uid(),t:sp.t0,r,dur,n});saveSt2();spEnd();try{navigator.vibrate?.([30,80,30,80,60])}catch{}spTone(1318.5,.5);
  openM(`<div class="spdone" style="--c:${STR[r].c}"><div class="spok" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
   <h2>${T.stDone}</h2><p class="sub">${T.stR[r][0]}</p>
   <div class="sumgrid">${heatFig(load,'big')}<div class="kpis">${kpi(fmtDur(dur),T.kDur)}${kpi(n,T.stCount)}${kpi(stLog.filter(x=>x.t>=weekStart(Date.now())).length,T.stThisWk)}</div></div>
   <button class="pri wide1" data-act="close">${T.close}</button></div>`);render()}
function stItem(x){return `<li class="hw stw">${stIco(x.r,'hic')}<div class="hb"><div class="hd"><b>${T.stH} · ${T.stR[x.r][0]}</b><small>${esc(fmtD(x.t))} · ${fmtDur(x.dur)} · ${T.stN2(x.n)}</small></div>
  <div class="row ha"><button class="ghost sm" data-act="stGo" data-r="${x.r}">${T.cdAgain}</button><span class="sp"></span><button class="x" data-act="stDel" data-id="${esc(x.id)}">${T.del}</button></div></div></li>`}
function stSection(){const now=Date.now(),L=stLog.filter(x=>x.t>now-30*DAY),cw=weekStart(now);
  const days=[];for(let i=6;i>=0;i--){const d=new Date(now);d.setHours(0,0,0,0);d.setDate(d.getDate()-i);const k=dayKey(d.getTime());days.push({d,on:stLog.some(x=>dayKey(x.t)===k)})}
  let streak=0;for(let i=0;;i++){const d=new Date(now);d.setHours(0,0,0,0);d.setDate(d.getDate()-i);const k=dayKey(d.getTime());if(stLog.some(x=>dayKey(x.t)===k))streak++;else if(i)break}
  const head=`<div class="achh"><h3 id="sth">${T.stH}</h3><button class="pri sm" data-act="stOpen">${T.stNew}</button></div>`;
  if(!stLog.length)return head+`<button class="stempty" data-act="stOpen">${stIco('post')}<span>${T.stNone}</span></button>`;
  return head+`<div class="ststat"><div class="stdays">${days.map(x=>`<div class="${x.on?'on':''}"><i></i><span>${x.d.toLocaleDateString(loc(),{weekday:'narrow'})}</span></div>`).join('')}</div>
   <div class="cdk">${kpi(stLog.filter(x=>x.t>=cw).length,T.stThisWk)}${kpi(streak,T.stStreak)}${kpi(L.length,T.cdSess)}${kpi(L.reduce((a,x)=>a+Math.round(x.dur/6e4),0),T.cdMin)}</div><p class="note">${T.stNote}</p></div>`}
const ST_ACT={
  stOpen:()=>openStHub(),
  stGo:d=>{if(STR[d.r])spStart(d.r)},
  spPP:()=>{if(!sp)return;sp.run=!sp.run;sp.last=performance.now();spPaint(true)},
  spNext:()=>{if(!sp)return;if(sp.ph==='ready'){sp.ph='go';sp.left=sp.steps[sp.i].sec*1e3}else if(sp.i<sp.steps.length-1){sp.done=Math.max(sp.done,sp.i+1);sp.i++;sp.ph='ready';sp.left=3e3}else{spFinish();return}sp.lastSec=-1;spPaint(true)},
  spPrev:()=>{if(!sp)return;if(sp.ph==='go'&&sp.left<sp.steps[sp.i].sec*1e3-3e3){sp.left=sp.steps[sp.i].sec*1e3}else if(sp.i>0){sp.i--;sp.ph='ready';sp.left=3e3}else{sp.ph='ready';sp.left=5e3}sp.lastSec=-1;spPaint(true)},
  spQuit:()=>{if(!sp){closeM();return}if(sp.i===0&&sp.ph==='ready'){spEnd();closeM();render();return}sp.run=false;spPaint(true);$('spr').classList.add('quit');$('spqy').focus()},
  spQuitY:()=>{spEnd();closeM();render()},
  spQuitN:()=>{if(!sp)return;$('spr').classList.remove('quit');sp.run=true;sp.last=performance.now();spPaint(true)},
  stDel:d=>{const x=stLog.find(y=>y.id===d.id);if(!x)return;stLog=stLog.filter(y=>y!==x);saveSt2();render();toast(T.stDeleted,()=>{stLog.push(x);saveSt2();render()})}};
function cleanSt(a){return(Array.isArray(a)?a:[]).slice(0,5000).map(x=>x&&x.id&&STR[x.r]&&isNum(+x.t,0,Date.now()+DAY)&&isNum(+x.dur,0,36e5)?{id:String(x.id).slice(0,40),t:+x.t,r:x.r,dur:+x.dur,n:isNum(+x.n,1,40)?+x.n:1}:null).filter(Boolean)}

/* ---------- progress photos: on this device only (IndexedDB), camera with ghost overlay, compare, share ---------- */
const PDB={db:null,open(){return this.db||(this.db=new Promise((res,rej)=>{try{const r=indexedDB.open('hx-photos',1);r.onupgradeneeded=()=>r.result.createObjectStore('p',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}}))},
  async tx(mode,fn){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('p',mode),q=fn(t.objectStore('p'));t.oncomplete=()=>res(q?.result);t.onerror=t.onabort=()=>rej(t.error)})},
  put(o){return this.tx('readwrite',s=>s.put(o))},get(id){return this.tx('readonly',s=>s.get(id))},del(id){return this.tx('readwrite',s=>s.delete(id))}};
const PH_ANG=['f','s','b'];
let phs=(ls.get('gym.photos',[])||[]).filter(x=>x&&x.id&&PH_ANG.includes(x.a)).sort((a,b)=>b.t-a.t);
const savePh=()=>{phs.sort((a,b)=>b.t-a.t);ls.set('gym.photos',phs)};
const phU={};let phC={a:'f',b:'',x:'',mode:'side',pos:50},phNew=[];
async function phUrl(id,q){const k=id+q;if(phU[k])return phU[k];let b=null;try{const o=await PDB.get(id);b=o&&(q==='t'?o.th:o.full)}catch{}
  if(!b&&typeof syGetPhoto==='function')b=await syGetPhoto(id,q);return b?(phU[k]=URL.createObjectURL(b)):''}
function phHydrate(root=document){root.querySelectorAll('img[data-ph]:not([src])').forEach(async im=>{const u=await phUrl(im.dataset.ph,im.dataset.q||'t');if(u){im.src=u}else im.closest('.phbox')?.classList.add('miss')})}
const phImg=(id,q='t',cls='')=>`<span class="phbox ${cls}"><img data-ph="${esc(id)}" data-q="${q}" alt="" decoding="async"></span>`;
const phDays=()=>{const g={};for(const p of phs){const k=dayKey(p.t);(g[k]=g[k]||{k,t:p.t,list:[]}).list.push(p)}return Object.values(g).sort((a,b)=>b.t-a.t)};
const near=(arr,t,f)=>{let best=null,bd=8*DAY;for(const x of arr){const d=Math.abs(x.t-t);if(d<bd&&f(x)){bd=d;best=x}}return best};
const phBw=t=>near(bw,t,()=>true)?.kg??null;
const phWaist=t=>near(ms,t,x=>x.v.waist)?.v.waist??null;
const wksApart=(a,b)=>Math.max(0,Math.round(Math.abs(b-a)/(7*DAY)));
const phDue=()=>phs.length&&Date.now()-phs[0].t>28*DAY;
/* image → jpeg full + thumb */
function phLoadImg(src){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=src})}
async function phEncode(srcCanvasOrImg,w,h){const out={};for(const [k,max,q] of [['full',1600,.86],['th',420,.8]]){const s=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(h*s);
  const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(srcCanvasOrImg,0,0,c.width,c.height);out[k]=await new Promise(r=>c.toBlob(r,'image/jpeg',q))}return{...out,w,h}}
async function phFromFile(f){const u=URL.createObjectURL(f);try{const im=await phLoadImg(u);return await phEncode(im,im.naturalWidth,im.naturalHeight)}finally{URL.revokeObjectURL(u)}}
async function phStore(enc,a,t){const id=uid();await PDB.put({id,full:enc.full,th:enc.th});phs.push({id,t,a,w:enc.w,h:enc.h});savePh();return id}
/* ---- hub ---- */
function phSection(){const head=`<div class="achh"><h3 id="phh">${T.phH}</h3><button class="pri sm" data-act="phAdd">${T.phNew}</button></div>`;
  if(!phs.length)return head+`<button class="phempty" data-act="phOpen"><i class="phcam" aria-hidden="true"></i><span><b>${T.phEmptyH}</b><small>${sy.uid?T.phPrivCloud:T.phPriv}</small></span></button>`;
  const D=phDays(),first=D.at(-1),last=D[0],fa=PH_ANG.find(a=>first.list.some(p=>p.a===a)&&last.list.some(p=>p.a===a))||last.list[0].a;
  const pf=first.list.find(p=>p.a===fa)||first.list[0],pl=last.list.find(p=>p.a===fa)||last.list[0];
  return head+`<button class="phmini" data-act="phOpen">${D.length>1?`<span class="phpair">${phImg(pf.id)}${phImg(pl.id)}</span>`:`<span class="phpair one">${phImg(pl.id)}</span>`}
   <span class="phmt"><b>${D.length>1?T.phWeeks(wksApart(pf.t,pl.t)):T.phFirst}</b><small>${T.phCount(phs.length)} · ${esc(fmtS(last.t))}</small>${phDue()?`<em>${T.phDue}</em>`:''}</span><i class="nvchev" aria-hidden="true"></i></button>`}
function phBanner(){return phDue()?`<button class="wide phban" data-act="phAdd"><b>${T.phDueH}</b><span>${T.phDueP(Math.floor((Date.now()-phs[0].t)/(7*DAY)))}</span></button>`:''}
function phCmpHTML(){const D=phDays();if(D.length<2)return'';
  const angs=PH_ANG.filter(a=>phs.filter(p=>p.a===a).length>=2);if(!angs.length)return'';if(!angs.includes(phC.a))phC.a=angs[0];
  const L=phs.filter(p=>p.a===phC.a);if(!L.some(p=>p.id===phC.b))phC.b=L.at(-1).id;if(!L.some(p=>p.id===phC.x)||phC.x===phC.b)phC.x=L[0].id===phC.b?L[1]?.id:L[0].id;
  const B=phs.find(p=>p.id===phC.b),X=phs.find(p=>p.id===phC.x);const[b0,x0]=B.t<=X.t?[B,X]:[X,B];
  const wb=phBw(b0.t),wx=phBw(x0.t),sb=phWaist(b0.t),sx=phWaist(x0.t);
  const opt=sel=>L.map(p=>`<option value="${p.id}" ${p.id===sel?'selected':''}>${esc(fmtD(p.t))}</option>`).join('');
  return `<div class="phcmpw"><div class="row phcmph"><h3 class="mh grow">${T.phCmp}</h3><div class="seg phmode" role="group" aria-label="${T.phCmp}">${['side','slide'].map(m=>`<button data-act="phMode" data-m="${m}" aria-pressed="${phC.mode===m}">${T.phModes[m]}</button>`).join('')}</div></div>
   ${angs.length>1?`<div class="seg phang" role="group" aria-label="${T.phAng}">${angs.map(a=>`<button data-act="phCA" data-a="${a}" aria-pressed="${a===phC.a}">${T.phAngs[a]}</button>`).join('')}</div>`:''}
   ${phC.mode==='side'?`<div class="phside"><figure>${phImg(b0.id,'f')}<figcaption><b>${T.phBefore}</b>${esc(fmtS(b0.t))}</figcaption></figure><figure>${phImg(x0.id,'f')}<figcaption><b>${T.phAfter}</b>${esc(fmtS(x0.t))}</figcaption></figure></div>`
   :`<div class="phslide" style="--p:${phC.pos}%">${phImg(x0.id,'f','x')}${phImg(b0.id,'f','b')}<i class="phhandle" aria-hidden="true"></i><em class="l b">${T.phBefore}</em><em class="l x">${T.phAfter}</em>
     <input type="range" min="0" max="100" value="${phC.pos}" data-in="phPos" aria-label="${T.phCmp}"></div>`}
   <div class="phsel"><label><span>${T.phBefore}</span><select data-in="phB">${opt(phC.b)}</select></label><label><span>${T.phAfter}</span><select data-in="phX">${opt(phC.x)}</select></label></div>
   <div class="phdl"><div><span>${T.phApart}</span><b>${T.phWeeks(wksApart(b0.t,x0.t))}</b></div>
    ${wb!=null&&wx!=null?`<div><span>${T.bwTitle}</span><b><bdi dir="ltr">${wx-wb>0?'+':''}${nW(wx-wb)}</bdi> ${T.kg}</b></div>`:''}
    ${sb!=null&&sx!=null?`<div><span>${T.msN.waist}</span><b><bdi dir="ltr">${sx-sb>0?'+':''}${num(sx-sb)}</bdi> ${T.msCm}</b></div>`:''}</div>
   <button class="ghost phshare" data-act="phShare" data-b="${b0.id}" data-x="${x0.id}"><i class="phsh" aria-hidden="true"></i>${T.phShare}</button></div>`}
function openPh(){const D=phDays();
  openM(`<div class="row"><h2 class="grow">${T.phH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="phpriv"><i class="phlock" aria-hidden="true"></i>${sy.uid?T.phPrivCloud:T.phPriv}</p>
  <div class="phadd"><button class="pri" data-act="phCam"><i class="phcam" aria-hidden="true"></i>${T.phShoot}</button><button class="ghost" data-act="phPick"><i class="phgal" aria-hidden="true"></i>${T.phGallery}</button></div>
  ${phDue()?`<p class="note phdue">${T.phDueP(Math.floor((Date.now()-phs[0].t)/(7*DAY)))}</p>`:''}
  <div id="phcmp">${phCmpHTML()}</div>
  ${D.length?`<h3 class="mh">${T.phTimeline}</h3><ol class="phtl">${D.map(d=>{const w=phBw(d.t),s=phWaist(d.t);
    return `<li><div class="phtlh"><b>${esc(fmtD(d.t))}</b><span>${w!=null?`<em><bdi dir="ltr">${nW(w)}</bdi> ${T.kg}</em>`:''}${s!=null?`<em>${T.msN.waist} <bdi dir="ltr">${num(s)}</bdi></em>`:''}</span></div>
     <div class="phrow">${d.list.sort((a,b)=>PH_ANG.indexOf(a.a)-PH_ANG.indexOf(b.a)).map(p=>`<button class="phth" data-act="phView" data-id="${p.id}" aria-label="${T.phAngs[p.a]} · ${esc(fmtD(p.t))}">${phImg(p.id)}<small>${T.phAngs[p.a]}</small></button>`).join('')}</div></li>`}).join('')}</ol>`
   :`<div class="phhow"><b>${T.phHowH}</b><ul>${T.phHow.map(x=>`<li>${x}</li>`).join('')}</ul></div>`}
  <div class="phfoot">${inClaude?'':`<button class="ghost sm" data-act="phIcs">${T.phRem}</button>`}${phs.length?`<button class="ghost sm" data-act="phExport">${T.phExport}</button>`:''}</div>`);
  phHydrate($('mp'))}
function openPhView(id){const p=phs.find(x=>x.id===id);if(!p)return;const w=phBw(p.t);
  openM(`<div class="row"><h2 class="grow">${T.phAngs[p.a]}</h2><button class="ghost" data-act="phOpen">${T.phBack}</button></div>
  <p class="sub">${esc(fmtD(p.t))}${w!=null?` · <bdi dir="ltr">${num(w)}</bdi> ${T.kg}`:''}</p>
  <div class="phbig">${phImg(p.id,'f')}</div>
  <div class="row phva"><button class="ghost" data-act="phSave" data-id="${p.id}">${T.phSaveDev}</button><span class="sp"></span><button class="x" data-act="phDel" data-id="${p.id}">${T.del}</button></div>`);phHydrate($('mp'))}
/* after picking files: angle + date per photo */
function openPhNew(){openM(`<div class="row"><h2 class="grow">${T.phNewH}</h2><button class="ghost" data-act="phOpen">${T.cdCancel}</button></div>
  <p class="sub">${T.phNewP}</p><div class="phnew">${phNew.map((n,i)=>`<div class="phnc"><span class="phbox"><img src="${n.url}" alt=""></span><div>
   <div class="seg" role="group" aria-label="${T.phAng}">${PH_ANG.map(a=>`<button data-act="phNA" data-i="${i}" data-a="${a}" aria-pressed="${n.a===a}">${T.phAngs[a]}</button>`).join('')}</div>
   <input type="date" data-in="phND" data-i="${i}" value="${n.d}" max="${new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)}" aria-label="${T.date}"></div></div>`).join('')}</div>
  <p class="note err" id="phmsg" role="status"></p><button class="pri wide1" data-act="phSaveNew">${T.phSaveN(phNew.length)}</button>`)}
document.addEventListener('change',async e=>{if(e.target?.id!=='phfile')return;const files=[...e.target.files].slice(0,12);if(!files.length)return;
  phNew.forEach(n=>URL.revokeObjectURL(n.url));const iso=t=>new Date(t-new Date(t).getTimezoneOffset()*6e4).toISOString().slice(0,10);
  phNew=files.map((f,i)=>({f,url:URL.createObjectURL(f),a:PH_ANG[i%3],d:iso(Math.min(Date.now(),f.lastModified||Date.now()))}));openPhNew()});
/* ---- camera ---- */
function phInput(){let i=$('phfile');if(!i){i=document.createElement('input');i.type='file';i.id='phfile';i.accept='image/*';i.multiple=true;i.hidden=true;document.body.append(i)}i.value='';return i}
function openPhChoose(){openM(`<div class="row"><h2 class="grow">${T.phNewH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="phpriv"><i class="phlock" aria-hidden="true"></i>${sy.uid?T.phPrivCloud:T.phPriv}</p>
  <div class="phch"><button data-act="phCam"><i class="phcam" aria-hidden="true"></i><b>${T.phShoot}</b><small>${T.phShootSub}</small></button><button data-act="phPick"><i class="phgal" aria-hidden="true"></i><b>${T.phGallery}</b><small>${T.phGallerySub}</small></button></div>`)}
let cam={on:false,stream:null,face:'environment',a:'f',ghost:true,timer:0,shot:null,cd:0};
async function camOpen(){if(!navigator.mediaDevices?.getUserMedia){ACT.phPick();return}
  if(mOpen)closeM();cam.on=true;cam.shot=null;let el=$('cam');if(!el){el=document.createElement('div');el.id='cam';el.className='cam';document.body.append(el)}
  camPaint();navPush('c');await camStart()}
async function camStart(){camStopStream();try{cam.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:cam.face,width:{ideal:1920},height:{ideal:1440}},audio:false});
  const v=$('camv');if(v){v.srcObject=cam.stream;await v.play().catch(()=>{})}$('cam')?.classList.remove('err')}
  catch{$('cam')?.classList.add('err')}}
function camStopStream(){cam.stream?.getTracks().forEach(t=>t.stop());cam.stream=null}
function camClose(fromBack){if(!cam.on)return;cam.on=false;clearInterval(cam.cd);camStopStream();$('cam')?.remove();if(!fromBack)navPop('c');render()}
function camGhost(){const p=phs.find(x=>x.a===cam.a);return p?p.id:''}
function camPaint(){const el=$('cam');if(!el)return;const g=camGhost();
  el.classList.toggle('mir',cam.face==='user');el.classList.toggle('shot',!!cam.shot);
  el.innerHTML=`<div class="camf"><video id="camv" playsinline muted autoplay></video>${g&&cam.ghost?`<img class="camg" data-ph="${g}" data-q="f" alt="">`:''}<div class="camgrid" aria-hidden="true"><i></i><i></i></div>
   ${cam.shot?`<img class="camshot" src="${cam.shot.url}" alt="">`:''}<b class="camcd" id="camcd" aria-live="assertive"></b>
   <p class="camerr">${T.phCamErr}<button class="pri sm" data-act="phPick">${T.phGallery}</button></p></div>
  <div class="camtop"><button class="camx" data-act="camClose" aria-label="${T.close}"></button>
   <div class="seg camang" role="group" aria-label="${T.phAng}">${PH_ANG.map(a=>`<button data-act="camA" data-a="${a}" aria-pressed="${cam.a===a}">${T.phAngs[a]}</button>`).join('')}</div>
   <div class="camtr"><button class="camtm" data-act="camTimer" aria-label="${T.phTimer}">${cam.timer?cam.timer+'s':'0s'}</button><button class="camtg${cam.ghost?' on':''}" data-act="camGhost" aria-pressed="${cam.ghost}" ${g?'':'disabled'} aria-label="${T.phGhost}"><i class="phghost" aria-hidden="true"></i></button></div></div>
  ${cam.shot?`<div class="cambot rev"><button class="ghost" data-act="camRetake">${T.phRetake}</button><button class="pri" data-act="camKeep">${T.phKeep}</button></div>`
   :`<p class="camtip">${g&&cam.ghost?T.phGhostTip:T.phTip}</p><div class="cambot"><button class="camgal" data-act="phPick" aria-label="${T.phGallery}">${phs[0]?`<img data-ph="${phs[0].id}" data-q="t" alt="">`:'<i class="phgal" aria-hidden="true"></i>'}</button>
   <button class="camsh" data-act="camShoot" aria-label="${T.phShoot}"><i></i></button><button class="camfl" data-act="camFlip" aria-label="${T.phFlip}"></button></div>`}`;
  phHydrate(el);const v=$('camv');if(v&&cam.stream){v.srcObject=cam.stream;v.play().catch(()=>{})}}
function camCapture(){const v=$('camv');if(!v||!v.videoWidth)return;const vw=v.videoWidth,vh=v.videoHeight,R=3/4;let sw=vw,sh=vh;if(vw/vh>R)sw=vh*R;else sh=vw/R;
  const c=document.createElement('canvas');c.width=Math.round(sw);c.height=Math.round(sh);const x=c.getContext('2d');if(cam.face==='user'){x.translate(c.width,0);x.scale(-1,1)}
  x.drawImage(v,(vw-sw)/2,(vh-sh)/2,sw,sh,0,0,c.width,c.height);c.toBlob(b=>{if(!b)return;cam.shot={c,url:URL.createObjectURL(b)};try{navigator.vibrate?.(25)}catch{}spTone(1200,.06);camPaint()},'image/jpeg',.9)}
/* ---- share card ---- */
async function phCard(bId,xId){const [b,x]=[phs.find(p=>p.id===bId),phs.find(p=>p.id===xId)];const [ub,ux]=await Promise.all([phUrl(bId,'f'),phUrl(xId,'f')]);if(!ub||!ux)return null;
  const [ib,ix,logo]=await Promise.all([phLoadImg(ub),phLoadImg(ux),phLoadImg('icons/mark.png').catch(()=>null)]);await document.fonts?.ready;
  const W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.fillStyle='#0A0A0C';g.fillRect(0,0,W,H);
  const gr=g.createRadialGradient(W,0,0,W,0,900);gr.addColorStop(0,'rgba(255,107,26,.28)');gr.addColorStop(1,'rgba(255,107,26,0)');g.fillStyle=gr;g.fillRect(0,0,W,H);
  const gb=g.createRadialGradient(0,H,0,0,H,800);gb.addColorStop(0,'rgba(30,167,255,.18)');gb.addColorStop(1,'rgba(30,167,255,0)');g.fillStyle=gb;g.fillRect(0,0,W,H);
  const rtl=document.dir==='rtl',fw=486,fh=648,y=230,pad=36,xs=rtl?[W-pad-fw,pad]:[pad,W-pad-fw];
  const rr=(x0,y0,w,h,r)=>{g.beginPath();g.roundRect?g.roundRect(x0,y0,w,h,r):g.rect(x0,y0,w,h)};
  [[ib,b,T.phBefore],[ix,x,T.phAfter]].forEach(([im,p,l],i)=>{const X=xs[i];g.save();rr(X,y,fw,fh,34);g.clip();const s=Math.max(fw/im.naturalWidth,fh/im.naturalHeight),dw=im.naturalWidth*s,dh=im.naturalHeight*s;
    g.drawImage(im,X+(fw-dw)/2,y+(fh-dh)/2,dw,dh);const sh=g.createLinearGradient(0,y+fh-170,0,y+fh);sh.addColorStop(0,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,.75)');g.fillStyle=sh;g.fillRect(X,y+fh-170,fw,170);g.restore();
    g.strokeStyle=i?'rgba(255,107,26,.9)':'rgba(255,255,255,.22)';g.lineWidth=i?4:2;rr(X,y,fw,fh,34);g.stroke();
    g.direction=rtl?'rtl':'ltr';g.textAlign='center';g.fillStyle=i?'#FF6B1A':'#fff';g.font='800 44px Heebo, Archivo, sans-serif';g.fillText(l,X+fw/2,y+fh-66);
    g.fillStyle='rgba(255,255,255,.8)';g.font='500 30px Heebo, sans-serif';g.fillText(fmtS(p.t)+'.'+new Date(p.t).getFullYear(),X+fw/2,y+fh-24)});
  if(logo)g.drawImage(logo,W/2-120-60,74,92,80);g.direction='ltr';g.textAlign='left';g.fillStyle='#fff';g.font='800 56px Archivo, sans-serif';g.fillText('HYPERION',W/2-70,136);const tw=g.measureText('HYPERION').width;g.fillStyle='#FF6B1A';g.fillText('X',W/2-70+tw,136);
  const wk=wksApart(b.t,x.t),wb=phBw(b.t),wx=phBw(x.t),parts=[T.phWeeks(wk)];if(wb!=null&&wx!=null)parts.push('\u2066'+(wx-wb>0?'+':'')+nW(wx-wb)+'\u2069 '+T.kg);
  g.direction=rtl?'rtl':'ltr';g.textAlign='center';g.fillStyle='#fff';g.font='800 64px Heebo, Archivo, sans-serif';g.fillText(parts[0],W/2,1010);
  if(parts[1]){g.fillStyle='#1EA7FF';g.font='700 46px Heebo, Archivo, sans-serif';g.fillText(parts[1],W/2,1080)}
  g.fillStyle='rgba(255,255,255,.45)';g.font='600 26px Archivo, sans-serif';g.direction='ltr';g.fillText('WORKOUT & PERFORMANCE',W/2,1290);
  return new Promise(r=>c.toBlob(r,'image/jpeg',.92))}
async function phShareBlob(blob,name){const file=new File([blob],name,{type:blob.type});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'HYPERIONX'});return}}catch(e){if(e?.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
/* ---------- camera spotter (beta): counts reps and measures rep speed with on-device pose tracking.
   Nothing leaves the phone: the model and engine are served from this app and run in the browser. ---------- */
const SPOT_DIR='js/vendor/mp/';
let spot={on:false,i:-1,face:'user',stream:null,raf:0,lt:-1,err:'',ready:false,st:null};
let spotLm=null,spotLoading=null,spotMk=null,spotDel='',spotMs=[];
const vbAbs=p=>new URL(SPOT_DIR+p,location.href).href;
/* lazily load the engine once per app session; GPU first, CPU if the GPU path is not available */
function spotLoad(){if(spotLm)return Promise.resolve(spotLm);if(spotLoading)return spotLoading;
  spotLoading=(async()=>{const {FilesetResolver,PoseLandmarker}=await import(vbAbs('vision_bundle.mjs'));const fs=await FilesetResolver.forVisionTasks(vbAbs('wasm'));
    const mk=d=>PoseLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:vbAbs('pose_landmarker_lite.task'),delegate:d},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:.5,minTrackingConfidence:.5});
    spotMk=mk;if(window.__vbCPU){spotLm=await mk('CPU');spotDel='CPU'}else try{spotLm=await mk('GPU');spotDel='GPU'}catch{spotLm=await mk('CPU');spotDel='CPU'}return spotLm})();
  spotLoading.catch(()=>{spotLoading=null});return spotLoading}
/* exercises whose working (concentric) phase moves the tracked point down: pulldowns and pushdowns */
const vbDown=n=>/pulldown|pushdown|pull-down|push-down/i.test(EX[n]||n);
/* rep detector: follows the point that moves most (hips, shoulders or wrists), in torso lengths so distance to the camera does not matter.
   A rep is one full cycle away from the rest position and back; its speed is taken from the phase that works against the load. */
function vbReset(){spot.st={reps:[],R:null,c:null,cand:null,lock:false,hist:[],seen:0,last:0,warn:false,ready:null,ema:{},out:0}}
function vbFeed(lm,t,vw,vh){const S=spot.st;const P=k=>lm[k],ok=k=>(P(k).visibility??1)>.5;
  const mid=(a,b)=>ok(a)&&ok(b)?{x:(P(a).x+P(b).x)/2,y:(P(a).y+P(b).y)/2}:ok(a)?P(a):ok(b)?P(b):null;
  const sh=mid(11,12),hp=mid(23,24),wr=mid(15,16);if(!sh||!hp){S.seen=0;return}
  const torso=Math.hypot((sh.x-hp.x)*vw,(sh.y-hp.y)*vh)/vh;if(torso<.05){S.seen=0;return}
  S.seen++;S.last=t;
  /* body scale: torso length while not mid-rep (leaning forward shortens it on screen, so it is frozen during a rep) */
  if(!S.c)S.scale=S.scale==null?torso:S.scale+(torso-S.scale)*.1;const sc=S.scale;
  const raw={hp:hp.y/sc,sh:sh.y/sc,...(wr?{wr:wr.y/sc}:{})};
  /* a single bad frame (tracking glitch) is ignored; a jump that holds for 3 frames is real */
  const jump=Object.keys(raw).some(k=>S.ema[k]!=null&&Math.abs(raw[k]-S.ema[k])>1.2);if(jump&&++S.out<3)return;S.out=0;
  for(const k in raw)S.ema[k]=S.ema[k]==null||jump?raw[k]:S.ema[k]+(raw[k]-S.ema[k])*.5;
  S.hist.push({t,...S.ema});while(S.hist.length&&t-S.hist[0].t>2500)S.hist.shift();
  /* pick the point to follow while idle: the one that moved most in the last 2.5 s */
  if(!S.lock&&!S.c){let best=S.cand,br=0;for(const k of['hp','sh','wr']){const v=S.hist.map(h=>h[k]).filter(x=>x!=null);if(v.length<5)continue;const r=Math.max(...v)-Math.min(...v);if(r>br+.05){br=r;best=k}}
    if(best!==S.cand){S.cand=best;S.R=null}}
  const k=S.cand||'hp',s=S.ema[k];if(s==null)return;
  if(window.__vbLog)window.__vbLog.push([Math.round(t),k,+s.toFixed(3),S.R==null?null:+S.R.toFixed(3),S.c?1:0]);
  const THR=.2,MIN=.3;
  if(S.c&&t-S.c.t0>8000){S.c=null;S.R=null}
  if(!S.c){
    /* the rest position is where the body holds still for ~0.4 s; after a rep the body must come back near it before the next one can start */
    const w=S.hist.filter(h=>t-h.t<=400&&h[k]!=null).map(h=>h[k]);
    if(w.length>=3&&Math.max(...w)-Math.min(...w)<.12){S.R=w.reduce((a,b)=>a+b)/w.length;S.t0=t;S.arm=true}
    if(S.R!=null&&Math.abs(s-S.R)<THR*.5){S.arm=true;S.t0=t}
    if(S.R!=null&&S.arm&&Math.abs(s-S.R)>THR)S.c={t0:S.t0??t,E:s,tE:t,dir:Math.sign(s-S.R),pts:[]};
    if(!S.c)return}
  const c=S.c;c.pts.push([t,s]);if((s-S.R)*c.dir>(c.E-S.R)*c.dir){c.E=s;c.tE=t}
  const amp=Math.abs(c.E-S.R);
  if(Math.abs(s-S.R)<.35*amp||(s-S.R)*c.dir<0){
    if(amp>=MIN&&amp<=3.5&&t-c.t0>400){
      /* speed of the working phase, timed over the middle of its travel so pauses at either end do not count */
      const up=vbDown(cur?.ex[spot.i]?.name)?c.dir<0:c.dir>0;/* dir>0: it first moved down, so the return trip was upward */
      const seg=up?c.pts.filter(p=>p[0]>=c.tE).map(p=>[p[0],Math.abs(c.E-p[1])/amp]):c.pts.filter(p=>p[0]<=c.tE).map(p=>[p[0],Math.abs(p[1]-S.R)/amp]);
      const at=f=>{for(let i=1;i<seg.length;i++)if(seg[i][1]>=f){const [t1,f1]=seg[i-1],[t2,f2]=seg[i];return t1+(t2-t1)*((f-f1)/Math.max(1e-6,f2-f1))}return null};
      const lo=.15,hi=up?.6:.85,ta=at(lo),tb=at(hi);
      const v=ta!=null&&tb!=null&&tb>ta?(hi-lo)*amp/((tb-ta)/1e3):amp/Math.max(.1,((up?t-c.tE:c.tE-c.t0))/1e3);
      if(v>8){S.c=null;S.arm=false;return}/* impossible speed: a tracking jump, not a rep */
      S.reps.push({v,amp});S.lock=true;if(window.__vbLog)window.__vbLog.push(['rep',Math.round(t),+v.toFixed(3),+amp.toFixed(2)]);vbRep()}
    S.c=null;S.arm=false;S.t0=t}}
function vbLoss(){const r=spot.st.reps;if(r.length<2)return 0;const b=Math.max(...r.map(x=>x.v));return Math.max(0,Math.round((1-r[r.length-1].v/b)*100))}
/* first-rep speed at the same weight, compared with earlier sets of this exercise */
function vbTarget(){const e=cur?.ex[spot.i];if(!e)return null;const j=e.sets.findIndex(s=>!s.done&&!s.wu);return {e,j}}
function vbW(){const x=vbTarget();if(!x)return '';const s=x.j>=0?x.e.sets[x.j]:null;return s?(s.w!==''?s.w:ph(x.e,x.j).w):(ph(x.e,x.e.sets.length-1)?.w??'')}
function vbRep(){const S=spot.st,n=S.reps.length;try{navigator.vibrate?.(20)}catch{}spTone(n>1&&vbLoss()>=25?520:980,.07);
  if(n===1){const nm0=cur?.ex[spot.i]?.name,w=String(vbW()),all=ls.get('gym.vbt',{}),L=(all[nm0]||[]).filter(x=>String(x.w)===w&&w!=='');
    if(L.length>=2){const m=[...L.map(x=>x.v)].sort((a,b)=>a-b)[L.length>>1];S.ready=Math.round((S.reps[0].v/m-1)*100)}}
  if(n>=2&&vbLoss()>=25&&!S.warn){S.warn=true;try{navigator.vibrate?.([60,60,60])}catch{}}
  vbHud()}
function vbSaveVbt(){const S=spot.st,e=cur?.ex[spot.i];if(!e||!S.reps.length)return;const all=ls.get('gym.vbt',{}),w=vbW();
  (all[e.name]=all[e.name]||[]).push({t:Date.now(),w,v:+S.reps[0].v.toFixed(3)});all[e.name]=all[e.name].slice(-12);ls.set('gym.vbt',all)}
function vbHud(){const el=$('sphud');if(!el)return;const S=spot.st,n=S.reps.length,loss=vbLoss(),mx=Math.max(1e-6,...S.reps.map(r=>r.v));
  const msg=spot.err?spot.err:!spot.ready?T.spLoad:!S.seen?T.spFind:n?(loss>=25?T.spStop(loss):T.spLoss(loss)):T.spReady;
  el.innerHTML=`<div class="spn"><b dir="ltr">${n}</b><small>${T.spReps}</small></div>
   <div class="spbars" aria-hidden="true">${S.reps.map((r,i)=>`<i style="height:${Math.max(12,Math.round(r.v/mx*100))}%" class="${i&&(1-r.v/mx)>=.25?'lo':''}"></i>`).join('')}</div>
   <p class="spmsg${loss>=25?' warn':''}" role="status">${msg}</p>${S.ready!=null?`<p class="spready ${S.ready>=0?'up':'dn'}">${S.ready>=0?T.spFaster(Math.abs(S.ready)):T.spSlower(Math.abs(S.ready))}</p>`:''}
   <div class="spbtns"><button class="ghost" data-act="vbReset" ${n?'':'disabled'}>${T.spReset}</button><button class="pri" data-act="spSave" ${n?'':'disabled'}>${T.spSave(n)}</button></div>`}
function vbPaint(){const el=$('spot');if(!el)return;const e=cur?.ex[spot.i];
  el.classList.toggle('mir',spot.face==='user');
  el.innerHTML=`<div class="spf"><video id="spv" playsinline muted autoplay></video><canvas id="spc"></canvas></div>
  <div class="sptop"><button class="camx" data-act="spClose" aria-label="${T.close}"></button><div class="spt"><b>${e?esc(nm(e.name)):''}</b><small>${T.spBeta} · ${T.spPriv}</small></div><button class="camfl" data-act="spFlip" aria-label="${T.phFlip}"></button></div>
  <div class="sphud" id="sphud"></div>`;
  const v=$('spv');if(v&&spot.stream){v.srcObject=spot.stream;v.play().catch(()=>{})}vbHud()}
async function spotOpen(i){if(!cur?.ex[i])return;if(!navigator.mediaDevices?.getUserMedia){toast(T.spErr);return}
  if(mOpen)closeM();spot.on=true;spot.i=+i;spot.err='';spot.ready=!!spotLm;vbReset();
  let el=$('spot');if(!el){el=document.createElement('div');el.id='spot';el.className='spot';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');document.body.append(el)}
  vbPaint();navPush('s');await vbStart();
  spotLoad().then(()=>{if(!spot.on)return;spot.ready=true;vbHud();vbLoop()},()=>{spot.err=T.spFail;vbHud()})}
async function vbStart(){vbStop();try{spot.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:spot.face,width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},audio:false});
  const v=$('spv');if(v){v.srcObject=spot.stream;await v.play().catch(()=>{})}}catch{spot.err=T.spErr;vbHud()}}
function vbStop(){cancelAnimationFrame(spot.raf);spot.stream?.getTracks().forEach(t=>t.stop());spot.stream=null}
function vbLoop(){cancelAnimationFrame(spot.raf);const v=$('spv'),c=$('spc');spot.lt=-1;
  const tick=()=>{if(!spot.on)return;spot.raf=requestAnimationFrame(tick);if(!v||!v.videoWidth||v.currentTime===spot.lt||!spotLm)return;spot.lt=v.currentTime;
    const now=performance.now();let res;try{res=spotLm.detectForVideo(v,now)}catch{return}if(window.__vbLog)window.__vbLog.push(['ms',Math.round(performance.now()-now)]);
    /* some phones run the GPU path slower than the CPU one: measure the first frames and switch once if needed */
    if(spotDel==='GPU'&&spotMs.length<20){spotMs.push(performance.now()-now);if(spotMs.length===20&&[...spotMs].sort((a,b)=>a-b)[10]>60){spotDel='CPU';const old=spotLm;spotMk('CPU').then(l=>{spotLm=l;try{old.close()}catch{}}).catch(()=>{spotDel='GPU'})}}const lm=res?.landmarks?.[0];
    const had=spot.st.seen;if(lm)vbFeed(lm,now,v.videoWidth,v.videoHeight);else spot.st.seen=0;if(!!had!==!!spot.st.seen)vbHud();vbDraw(c,v,lm)};tick()}
/* skeleton overlay, mapped through the same object-fit:cover crop as the video */
const VB_BONES=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
function vbDraw(c,v,lm){if(!c)return;const W=c.clientWidth,H=c.clientHeight,d=devicePixelRatio||1;if(c.width!==Math.round(W*d)){c.width=Math.round(W*d);c.height=Math.round(H*d)}
  const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,W,H);if(!lm)return;
  const s=Math.max(W/v.videoWidth,H/v.videoHeight),ox=(W-v.videoWidth*s)/2,oy=(H-v.videoHeight*s)/2,X=p=>ox+p.x*v.videoWidth*s,Y=p=>oy+p.y*v.videoHeight*s;
  g.lineWidth=4;g.lineCap='round';g.strokeStyle='rgba(255,107,26,.9)';for(const[a,b]of VB_BONES){if((lm[a].visibility??1)<.5||(lm[b].visibility??1)<.5)continue;g.beginPath();g.moveTo(X(lm[a]),Y(lm[a]));g.lineTo(X(lm[b]),Y(lm[b]));g.stroke()}
  const k=spot.st.cand,pt=k==='wr'?[15,16]:k==='sh'?[11,12]:[23,24];g.fillStyle='#1EA7FF';for(const i of pt){if((lm[i].visibility??1)<.5)continue;g.beginPath();g.arc(X(lm[i]),Y(lm[i]),7,0,7);g.fill()}}
function spotClose(fromBack){if(!spot.on)return;spot.on=false;vbStop();$('spot')?.remove();if(!fromBack)navPop('s')}
const SP_ACT={
  spot:d=>spotOpen(+d.i),
  spClose:()=>spotClose(),
  spFlip:async()=>{spot.face=spot.face==='user'?'environment':'user';vbPaint();await vbStart();if(spot.ready)vbLoop()},
  vbReset:()=>{vbReset();vbHud()},
  /* write the counted reps into the next open set and tick it, as if done by hand */
  spSave:()=>{const S=spot.st,x=vbTarget();if(!x||!S.reps.length)return;vbSaveVbt();const n=S.reps.length,i=spot.i;let j=x.j;
    if(j<0){x.e.sets.push({w:'',r:'',done:false});j=x.e.sets.length-1}x.e.sets[j].r=String(n);saveCur();spotClose();renderKeep();ACT.done({i:String(i),j:String(j)})},
};
const PH_ACT={
  phOpen:()=>openPh(),
  phAdd:()=>openPhChoose(),
  phCam:()=>camOpen(),
  phPick:()=>{phInput().click();if(cam.on)camClose()},
  phView:d=>openPhView(d.id),
  phMode:d=>{phC.mode=d.m;$('phcmp').innerHTML=phCmpHTML();phHydrate($('phcmp'))},
  phCA:d=>{phC.a=d.a;phC.b=phC.x='';$('phcmp').innerHTML=phCmpHTML();phHydrate($('phcmp'))},
  phNA:d=>{phNew[+d.i].a=d.a;document.querySelectorAll(`[data-act=phNA][data-i="${d.i}"]`).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.a===d.a)))},
  phSaveNew:async()=>{const btn=document.querySelector('[data-act=phSaveNew]');btn.disabled=true;btn.textContent=T.phSaving;
    try{for(const n of phNew){const enc=await phFromFile(n.f),today=new Date().toDateString(),d=new Date(n.d+'T12:00');const t=d.toDateString()===today?Date.now():d.getTime();await phStore(enc,n.a,t)}}
    catch{$('phmsg').textContent=T.phFail;btn.disabled=false;btn.textContent=T.phSaveN(phNew.length);return}
    phNew.forEach(n=>URL.revokeObjectURL(n.url));phNew=[];toast(T.phSaved);openPh();render()},
  phSave:async d=>{const o=await PDB.get(d.id).catch(()=>null);if(o)phShareBlob(o.full,`hyperionx-${d.id}.jpg`)},
  phDel:d=>ask(T.phDelQ,T.phDelP,T.del,async()=>{if(!acctPhotoRefs().has(String(d.id)))await PDB.del(d.id).catch(()=>{});phs=phs.filter(p=>p.id!==d.id);savePh();for(const q of['t','f'])if(phU[d.id+q]){URL.revokeObjectURL(phU[d.id+q]);delete phU[d.id+q]}render();openPh()}),
  phShare:async d=>{const b=await phCard(d.b,d.x);if(b)phShareBlob(b,'hyperionx-before-after.jpg')},
  phExport:async()=>{const files=[];for(const p of phs){const o=await PDB.get(p.id).catch(()=>null);if(o)files.push(new File([o.full],`hyperionx-${new Date(p.t).toISOString().slice(0,10)}-${p.a}.jpg`,{type:'image/jpeg'}))}
    try{if(files.length&&navigator.canShare?.({files})){await navigator.share({files,title:'HYPERIONX'});return}}catch(e){if(e?.name==='AbortError')return}
    for(const f of files)phShareBlob(f,f.name)},
  phIcs:()=>{const s=new Date(Date.now()+28*DAY);s.setHours(9,0,0,0);const now=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
    const txt=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//workout-log//photos//EN','BEGIN:VEVENT','UID:progress-photo@workout-log',`DTSTAMP:${now}`,`DTSTART:${icsT(s)}`,'DURATION:PT15M','RRULE:FREQ=WEEKLY;INTERVAL=4',`SUMMARY:${icsEsc(T.phRemTitle)}`,`DESCRIPTION:${icsEsc(T.phRemDesc)}`,'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${icsEsc(T.phRemTitle)}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT','END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/calendar;charset=utf-8'}));a.download='progress-photo-reminder.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)},
  camClose:()=>camClose(),
  camA:d=>{cam.a=d.a;camPaint()},
  camGhost:()=>{cam.ghost=!cam.ghost;camPaint()},
  camTimer:()=>{cam.timer=cam.timer===0?3:cam.timer===3?10:0;camPaint()},
  camFlip:async()=>{cam.face=cam.face==='user'?'environment':'user';camPaint();await camStart()},
  camShoot:()=>{if(!cam.timer){camCapture();return}let n=cam.timer;const o=$('camcd');clearInterval(cam.cd);o.textContent=n;spTone(660,.08);
    cam.cd=setInterval(()=>{n--;if(!cam.on){clearInterval(cam.cd);return}if(n<=0){clearInterval(cam.cd);o.textContent='';camCapture()}else{o.textContent=n;spTone(n===1?880:660,.08)}},1000)},
  camRetake:()=>{if(cam.shot)URL.revokeObjectURL(cam.shot.url);cam.shot=null;camPaint()},
  camKeep:async()=>{const s=cam.shot;if(!s)return;try{const enc=await phEncode(s.c,s.c.width,s.c.height);await phStore(enc,cam.a,Date.now())}catch{toast(T.phFail);return}
    URL.revokeObjectURL(s.url);cam.shot=null;const i=PH_ANG.indexOf(cam.a);toast(T.phSaved);if(i<2&&!phs.some(p=>p.a===PH_ANG[i+1]&&dayKey(p.t)===dayKey(Date.now()))){cam.a=PH_ANG[i+1];camPaint()}else{camClose();openPh()}}};
const PH_IN={phPos:el=>{phC.pos=+el.value;el.closest('.phslide').style.setProperty('--p',el.value+'%')},
  phB:el=>{phC.b=el.value;$('phcmp').innerHTML=phCmpHTML();phHydrate($('phcmp'))},phX:el=>{phC.x=el.value;$('phcmp').innerHTML=phCmpHTML();phHydrate($('phcmp'))},
  phND:el=>{phNew[+el.dataset.i].d=el.value}};

/* ---------- cloud sync: Firebase sign-in, Firestore over REST, photos included ----------
   Every synced localStorage key is diffed per record and written as its own document under
   users/{uid}/d; photo images live under users/{uid}/p. Pull asks only for what changed since
   the last server timestamp it saw, so opening the app costs a few bytes. */
const SY_ARR={'gym.hist':'w','gym.routines':'r','gym.bw':'b','gym.meas':'m','gym.cardio':'c','gym.stretch':'s','gym.photos':'p'};
const SY_KV=['gym.settings','gym.program','gym.lang','gym.cur','gym.profile','gym.food','gym.myfood'];
const syOK=()=>!!window.HX_FB&&!inClaude;
let sy=Object.assign({uid:'',email:'',name:'',last:'',snap:{},kvU:{},phUp:{},at:0},ls.get('gym.sync',{}));
let syUser=null,syBusy=false,syDirty=new Set(),syT=0,syErr='',syApplying=false,syLoad=null;
const sySave=()=>{if(acctSwitching||syHold||acctLocked||acctStale())return;try{localStorage.setItem('gym.sync',JSON.stringify(sy))}catch{}};
let syHold=false;/* signed in, waiting for the user's choice about data not linked to any account: no sync */
const hsh=s=>{let h=5381;for(let i=0;i<s.length;i++)h=(h*33^s.charCodeAt(i))>>>0;return h.toString(36)+s.length.toString(36)};
const _lsSet=ls.set.bind(ls);
ls.set=(k,v)=>{_lsSet(k,v);if(!syApplying&&(SY_ARR[k]||SY_KV.includes(k))){syDirty.add(k);if(sy.uid){clearTimeout(syT);syT=setTimeout(syRun,1200)}}};
let syA=null;
function syLoadSdk(){if(!syOK())return Promise.resolve(null);return syLoad||(syLoad=new Promise((res,rej)=>{const add=s=>new Promise((r,j)=>{const e=document.createElement('script');e.src=s;e.onload=r;e.onerror=j;document.head.append(e)});
  add('js/vendor/firebase-app-compat.js').then(()=>add('js/vendor/firebase-auth-compat.js')).then(()=>{const app=firebase.apps[0]||firebase.initializeApp(window.HX_FB);const a=firebase.auth();
    syA=a;a.onAuthStateChanged(u=>{if(acctSwitching)return;syUser=u;if(acctLocked){acctLockedAuth(u);return}if(u&&acctOwner()!==u.uid&&acctSignIn(u))return;
      if(!u&&acctOwner()){acctAway(T.acOut(bidi(sy.email||sy.name||acctSyRaw().email||'')));return}/* signed out elsewhere or the session ended: put this account's data aside */
      if(u){const fresh=sy.uid!==u.uid;if(fresh){sy={uid:u.uid,email:u.email||'',name:u.displayName||'',last:'',snap:{},kvU:{},phUp:{},at:0}}else{sy.email=u.email||sy.email;sy.name=u.displayName||sy.name}sySave();syRun(true)}
      else if(sy.uid){sy.uid='';sySave()}syPaint();
      /* settings open while signing in or out: redraw it, since the manual backup section shows only when signed out */
      const card=$('sycard');if(card&&card.classList.contains('on')!==!!sy.uid&&document.querySelector('#m.on [data-act=setTheme]'))openSettings()});res(a)}).catch(e=>{syLoad=null;rej(e)})}))}
const syBase=()=>`https://firestore.googleapis.com/v1/projects/${window.HX_FB.projectId}/databases/(default)/documents`;
const syDoc=(c,id)=>`projects/${window.HX_FB.projectId}/databases/(default)/documents/users/${sy.uid}/${c}/${String(id).replace(/\//g,'_')}`;
async function syFetch(path,body,method='POST'){const u0=sy.uid,usr=syUser;if(acctSwitching||!usr)throw new Error('switch');const tok=await usr.getIdToken();if(acctSwitching||sy.uid!==u0||syUser!==usr)throw new Error('switch');const r=await fetch(path.startsWith('http')?path:syBase()+path,{method,headers:{'Authorization':'Bearer '+tok,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(!r.ok){const t=await r.text().catch(()=>'');throw new Error(r.status+' '+t.slice(0,160))}return r.status===204?null:r.json()}
const syW=(id,k,j,x)=>({update:{name:syDoc('d',id),fields:{k:{stringValue:k},j:{stringValue:j},x:{booleanValue:!!x},u:{integerValue:String(Date.now())}}},updateTransforms:[{fieldPath:'s',setToServerValue:'REQUEST_TIME'}]});
async function syCommit(writes){for(let i=0;i<writes.length;i+=400)await syFetch(':commit',{writes:writes.slice(i,i+400)})}
/* local → cloud: records whose content changed since the last push, and tombstones for removed ones */
function syDiff(keys){const W=[];
  for(const k of keys){if(SY_ARR[k]){const kind=SY_ARR[k],arr=ls.get(k,[])||[],old=sy.snap[k]||{},now={};
      for(const x of arr){if(!x||!x.id)continue;const j=JSON.stringify(x),h=hsh(j);now[x.id]=h;if(old[x.id]!==h)W.push([syW(kind+'~'+x.id,kind,j,false),k,x.id,h])}
      for(const id of Object.keys(old))if(!(id in now))W.push([syW(kind+'~'+id,kind,'',true),k,id,null])}
    else{const v=localStorage.getItem(k),j=v==null?'':v,h=hsh(j),old=sy.snap[k]?.v;if(old!==h)W.push([syW('kv~'+k,'kv',JSON.stringify({key:k,v:j}),v==null),k,'v',h])}}
  return W}
async function syPush(keys){if(acctSwitching)return 0;const W=syDiff(keys);if(!W.length)return 0;await syCommit(W.map(w=>w[0]));if(acctSwitching)return 0;
  for(const[,k,id,h]of W){sy.snap[k]=sy.snap[k]||{};if(h==null)delete sy.snap[k][id];else sy.snap[k][id]=h;if(!SY_ARR[k])sy.kvU[k]=Date.now()}sySave();return W.length}
/* cloud → local */
async function syPull(){const q={structuredQuery:{from:[{collectionId:'d'}],orderBy:[{field:{fieldPath:'s'}}]}};
  if(sy.last)q.structuredQuery.where={fieldFilter:{field:{fieldPath:'s'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:sy.last}}};
  const res=await syFetch(`/users/${sy.uid}:runQuery`,q);if(acctSwitching||acctStale())return 0;const docs=(res||[]).map(r=>r.document).filter(Boolean);if(!docs.length)return 0;
  const by={};let maxS=sy.last,n=0;
  for(const d of docs){const f=d.fields||{},k=f.k?.stringValue,j=f.j?.stringValue||'',x=!!f.x?.booleanValue,u=+(f.u?.integerValue||0),s=f.s?.timestampValue||'';if(s>maxS)maxS=s;
    const id=d.name.split('/').pop().replace(/^[a-z]+~/,'');(by[k]=by[k]||[]).push({id,j,x,u})}
  syApplying=true;try{
  for(const[key,kind]of Object.entries(SY_ARR)){const L=by[kind];if(!L)continue;const arr=(ls.get(key,[])||[]).filter(x=>x&&x.id),m=new Map(arr.map(x=>[String(x.id),x])),snap=sy.snap[key]=sy.snap[key]||{};let ch=false;
    for(const r of L){const local=m.get(r.id),lh=local?hsh(JSON.stringify(local)):null;
      if(r.x){if(local&&snap[r.id]===lh){m.delete(r.id);ch=true}if(!local||snap[r.id]===lh)delete snap[r.id];continue}
      const rh=hsh(r.j);if(lh===rh){snap[r.id]=rh;continue}
      /* workouts (Phase 4B.1): the copy with every completed set of the other wins, whichever device or client wrote it */
      if(key==='gym.hist'&&local){let rw;try{rw=JSON.parse(r.j)}catch{continue}const v=syWk(local,rw);
        if(v==='remote'){m.set(r.id,rw);snap[r.id]=rh;ch=true;n++;continue}
        if(v==='local'){snap[r.id]=rh;syDirty.add(key);continue}/* fuller here: keep it and upload it again */
        if(v==='conflict'){snap[r.id]=lh;continue}/* neither contains the other: keep this device's copy, leave the cloud's */}
      if(local&&snap[r.id]!==lh&&syDirty.has(key))continue;/* edited here and not pushed yet: ours wins, push follows */
      try{m.set(r.id,JSON.parse(r.j));snap[r.id]=rh;ch=true;n++}catch{}}
    if(ch)_lsSet(key,[...m.values()])}
  for(const r of by.kv||[]){let o;try{o=JSON.parse(r.j)}catch{continue}const k=o.key;if(!SY_KV.includes(k))continue;
    if((sy.kvU[k]||0)>r.u&&syDirty.has(k))continue;const h=hsh(r.x?'':o.v);if(sy.snap[k]?.v===h)continue;
    if(r.x)localStorage.removeItem(k);else localStorage.setItem(k,o.v);sy.snap[k]={v:h};sy.kvU[k]=r.u;n++}
  }finally{syApplying=false}
  sy.last=maxS;sySave();if(n)syReload();return n}
/* which copy of one workout to keep: 'remote', 'local', 'same' (same completed sets) or 'conflict' */
function syWk(a,b){const l=cleanW(a),r=cleanW(b),rl=bkCovers(l,r),lr=bkCovers(r,l);return rl&&lr?'same':rl?'remote':lr?'local':'conflict'}
function syReload(){hist=byStart(ls.get('gym.hist',[])||[]);routines=byMade(ls.get('gym.routines',[])||[]);bw=byT(ls.get('gym.bw',[])||[]);
  ms=(ls.get('gym.meas',[])||[]).filter(x=>x&&x.id&&x.v).sort((a,b)=>b.t-a.t);cardio=(ls.get('gym.cardio',[])||[]).filter(x=>x&&x.id&&CDK[x.k]).sort((a,b)=>b.t-a.t);
  stLog=(ls.get('gym.stretch',[])||[]).filter(x=>x&&x.id&&STR[x.r]).sort((a,b)=>b.t-a.t);phs=(ls.get('gym.photos',[])||[]).filter(x=>x&&x.id&&PH_ANG.includes(x.a)).sort((a,b)=>b.t-a.t);
  const s2=ls.get('gym.settings',null);if(s2&&typeof s2==='object')Object.assign(st,s2);prog=ls.get('gym.program',null);prof=ls.get('gym.profile',null);food=ls.get('gym.food',{})||{};myFood=ls.get('gym.myfood',[])||[];fIdx=null;xIdx=null;
  const c2=ls.get('gym.cur',null);if(JSON.stringify(c2)!==JSON.stringify(cur))cur=c2;
  const l2=ls.get('gym.lang',lang);if(LANGS.some(l=>l.k===l2)&&l2!==lang){lang=l2;applyLang()}
  if(!mOpen||!document.querySelector('#mp input:focus,#mp textarea:focus'))render()}
/* photos: upload images that the cloud does not have yet; fetch on demand on other devices */
const b2u=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',')[1]||'');f.readAsDataURL(b)});
const u2b=s=>{const bin=atob(s),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:'image/jpeg'})};
async function syShrink(blob){const u=URL.createObjectURL(blob);try{const im=await phLoadImg(u),s=Math.min(1,1200/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*s);c.height=Math.round(im.naturalHeight*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(r,'image/jpeg',.72))}finally{URL.revokeObjectURL(u)}}
async function syPhotos(){let n=0;for(const p of phs){if(sy.phUp[p.id])continue;const o=await PDB.get(p.id).catch(()=>null);if(!o||!o.full||!o.th){if(!o)sy.phUp[p.id]=1;continue}
    let full=await b2u(o.full);if(full.length>900000)full=await b2u(await syShrink(o.full));const th=await b2u(o.th);
    await syFetch(':commit',{writes:[{update:{name:syDoc('p',p.id),fields:{th:{stringValue:th},full:{stringValue:full}}}}]});sy.phUp[p.id]=1;sySave();n++}
  const gone=Object.keys(sy.phUp).filter(id=>!phs.some(p=>p.id===id));if(gone.length){await syCommit(gone.map(id=>({delete:syDoc('p',id)})));gone.forEach(id=>delete sy.phUp[id]);sySave()}return n}
async function syGetPhoto(id,q){if(!sy.uid||!syUser)return null;try{const d=await syFetch(`/users/${sy.uid}/p/${encodeURIComponent(id)}?mask.fieldPaths=${q==='t'?'th':'full'}`,null,'GET');const s=d?.fields?.[q==='t'?'th':'full']?.stringValue;if(!s)return null;
  const b=u2b(s),old=await PDB.get(id).catch(()=>null)||{id};old[q==='t'?'th':'full']=b;await PDB.put(old).catch(()=>{});sy.phUp[id]=1;sySave();return b}catch{return null}}
let syFails=0;
async function syRun(initial){if(!sy.uid||!syUser||syBusy||syHold||acctSwitching)return;syBusy=true;syErr='';syPaint();let keys=[];
  try{if(initial){keys=[...Object.keys(SY_ARR),...SY_KV];await syPull();await syPush(keys);syDirty.clear()}
    else{/* workouts are uploaded only after the download, so a partial copy here never replaces a fuller one in the cloud */
      keys=[...syDirty];const h=keys.includes('gym.hist');syDirty.clear();if(h)syDirty.add('gym.hist');
      await syPush(keys.filter(k=>k!=='gym.hist'));await syPull();if(h){syDirty.delete('gym.hist');await syPush(['gym.hist'])}}
    await syPhotos();sy.at=Date.now();sySave();syFails=0;if(initial&&phs.length&&!mOpen)render();if(initial)acctLegacyCheck()}
  catch(e){syErr=navigator.onLine===false?'off':String(e.message||e);console.warn('sync',e);
    /* Phase 4B.1: what was not uploaded stays pending and is retried, with a growing pause (15 s doubling to 5 min) */
    if(!initial)keys.forEach(k=>syDirty.add(k));syFails++}
  finally{syBusy=false;syPaint();if(syDirty.size||(initial&&syErr)){clearTimeout(syT);syT=setTimeout(()=>syRun(initial&&!!syErr),syErr?Math.min(3e5,15e3*2**(syFails-1)):1500)}}}
addEventListener('online',()=>sy.uid&&syRun());
/* Phase 4B.2: the sign-in form never submits (no inline handler, which the Content Security Policy forbids) */
document.addEventListener('submit',e=>{if(e.target&&e.target.id==='syf')e.preventDefault()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&sy.uid&&Date.now()-sy.at>15e3)syRun()});
/* UI */
const syAgo=t=>{const m=Math.round((Date.now()-t)/6e4);return !t?'':m<1?T.syNow:m<60?T.syMin(m):fmtS(t)};
function syCard(){if(!syOK())return'';
  if(sy.uid)return `<div class="sycard on" id="sycard"><div class="syh"><span class="syav">${esc((sy.name||sy.email||'?').trim()[0]?.toUpperCase()||'?')}</span><div><b>${esc(sy.name||sy.email)}</b><small id="syst">${syStatus()}</small></div></div>
   <p class="note">${T.syOnP}</p><div class="row">${syHold?`<button class="pri sm" data-act="acChoose">${T.acChooseB}</button>`:acctLegOk?`<button class="pri sm" data-act="acLegReview">${T.acLegB}</button>`:`<button class="ghost sm" data-act="syNow">${T.syNowB}</button>`}<span class="sp"></span><button class="x" data-act="syOut">${T.syOut}</button></div></div>`;
  if(!syA)setTimeout(()=>syLoadSdk().catch(()=>{}),0);
  return `<div class="sycard" id="sycard"><div class="syh"><i class="sycl" aria-hidden="true"></i><div><b>${T.syH}</b><small>${T.syP}</small></div></div>
   <button class="sygo" data-act="syGoogle"><i class="syg" aria-hidden="true"></i>${T.syGoogle}</button>
   <details class="syem" ${syErr==='email'?'open':''}><summary>${T.syEmail}</summary><form id="syf">
    <input type="email" id="sye" autocomplete="email" inputmode="email" placeholder="${T.syEmailPh}" required><input type="password" id="syp" autocomplete="current-password" placeholder="${T.syPassPh}" minlength="6" required>
    <div class="row"><button type="button" class="pri" data-act="syIn">${T.syIn}</button><button type="button" class="ghost" data-act="syUp">${T.syUp}</button></div><button type="button" class="linkb" data-act="syReset">${T.syReset}</button></form></details>
   ${(k=>k.length?`<p class="note" id="ackept">${T.acKept(k.map(x=>x.email||x.name?`<bdi>${esc(x.email||x.name)}</bdi>`:'').filter(Boolean).join(', ')||'…')}</p>`:'')(acctList().filter(x=>x.id&&!x.legacy))}
   ${acctList().some(x=>x.legacy&&!x.added)?`<p class="note" id="aclegacy">${T.acLegOut}</p>`:''}
   <p class="note err" id="symsg" role="status"></p></div>`}
const syStatus=()=>syHold?T.acHold:syBusy?T.syBusy:syErr?(syErr==='off'?T.syOff:T.syFail):sy.at?T.syDone(syAgo(sy.at)):T.syBusy;
function syPaint(){const s=$('syst');if(s)s.textContent=syStatus();const s2=$('mesyst');if(s2)s2.textContent=syStatus();const b=document.querySelector('.sybadge');if(b){b.classList.toggle('busy',syBusy);b.classList.toggle('err',!!syErr&&!syBusy)}
  if(mOpen&&$('sycard')&&!!sy.uid!==$('sycard').classList.contains('on')){$('sycard').outerHTML=syCard()}}
const syMsg=m=>{const e=$('symsg');if(e)e.textContent=m};
const syAuthErr=e=>{const c=String(e?.code||'');return c.includes('wrong-password')||c.includes('invalid-credential')||c.includes('user-not-found')?T.syBadLogin:c.includes('email-already')?T.syExists:c.includes('weak-password')||c.includes('password-does-not-meet')?T.syWeak:c.includes('invalid-email')?T.syBadEmail:c.includes('popup')||c.includes('cancelled')?T.syPopup:c.includes('network')?T.syOff:T.syFail}
function syBanner(){if(!syOK()||sy.uid||ls.get('gym.syHide',0)>Date.now()||!(hist.length||phs.length||cardio.length))return'';
  return `<div class="syban"><button class="wide" data-act="syOpen"><b>${T.syBanH}</b><span>${T.syBanP}</span></button><button class="x" data-act="syHide" aria-label="${T.close}">✕</button></div>`}
const SY_ACT={
  syOpen:()=>{openSettings();setTimeout(()=>$('sycard')?.scrollIntoView({block:'start'}),60)},
  syHide:()=>{ls.set('gym.syHide',Date.now()+14*DAY);render()},
  /* the popup must open inside the tap itself, or the browser blocks it: the SDK is preloaded when the card shows */
  syGoogle:()=>{syMsg('');const bad=e=>{syMsg(syAuthErr(e));const d=document.querySelector('.syem');if(d)d.open=true},go=a=>a.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(bad);
    if(syA){go(syA);return}syMsg(T.syBusy);syLoadSdk().then(a=>{syMsg('');go(a)},bad)},
  syIn:async()=>{const e=$('sye').value.trim(),p=$('syp').value;if(!e||p.length<6){syMsg(T.syFill);return}syMsg(T.syBusy);try{const a=await syLoadSdk();await a.signInWithEmailAndPassword(e,p);syMsg('')}catch(x){syMsg(syAuthErr(x))}},
  syUp:async()=>{const e=$('sye').value.trim(),p=$('syp').value;if(!e||p.length<6){syMsg(T.syFill);return}if(p.length<8){syMsg(T.syWeak);return}/* Phase 4B.2: new accounts 8+ (existing 6-7 character passwords still sign in) */syMsg(T.syBusy);try{const a=await syLoadSdk();await a.createUserWithEmailAndPassword(e,p);syMsg('')}catch(x){syMsg(syAuthErr(x))}},
  syReset:async()=>{const e=$('sye').value.trim();if(!e){syMsg(T.syBadEmail);$('sye').focus();return}try{const a=await syLoadSdk();await a.sendPasswordResetEmail(e);syMsg(T.syResetSent)}catch(x){const c=String(x?.code||'');/* Phase 4B.2: the same answer whether or not an account exists */syMsg(c.includes('invalid-email')||c.includes('network')||c.includes('too-many')?syAuthErr(x):T.syResetSent)}},
  syNow:()=>syRun(),
  syOut:()=>{const pend=sy.uid&&syUser?syDiff([...Object.keys(SY_ARR),...SY_KV]).length:0;
    ask(T.syOutQ,[T.syOutP,pend?T.syOutPend(pend):'',cur?T.syOutCur:''].filter(Boolean).join(' '),T.syOut,async()=>{
      if(!await acctAway(T.acOut(bidi(sy.email||sy.name||'')),true,true))return;try{const a=await syLoadSdk();await a.signOut()}catch{}location.reload()})},
  acRetry:()=>location.reload(),acLegReview:()=>acctLegAsk(),acLegAdd:()=>acctLegAdd(),acLegKeep:()=>{closeM()},acAdd:()=>acctChoice('add'),acSep:()=>acctChoice('sep'),acCancel:()=>acctChoice('cancel'),acChoose:()=>syUser&&syHold&&acctAsk(syUser)};
/* ---------- Phase 4B.1 follow-up: signing in and out on a shared device ---------- */
const bidi=t=>t?'\u2068'+t+'\u2069':t;/* keeps an email in one piece inside right-to-left text */
const acctSy=u=>({uid:u.uid,email:u.email||'',name:u.displayName||'',last:'',snap:{},kvU:{},phUp:{},at:0});
const syEmpty=()=>({uid:'',email:'',name:'',last:'',snap:{},kvU:{},phUp:{},at:0});
/* could not switch safely: nothing was changed; the new account is signed out again */
function acctFail(msg){toast(msg||T.acErr);syHold=false;sy=syEmpty();syLoadSdk().then(a=>a.signOut()).catch(()=>{});syPaint();render()}
/* a switch ended without finishing (storage failed half-way): reload, the app starts locked and finishes it */
const acctPending=()=>{if(acctTxn()){acctSwitching=true;location.reload();return true}acctSwitching=false;return false};
/* keep the workspace as `from`'s data and open u's on this device (its kept data, or empty), then reload */
async function acctOpen(u,from,meta){clearTimeout(syT);
  if(!await acctSwitch(from,u.uid,meta)){if(!acctPending())acctFail();return}
  try{if(!localStorage.getItem('gym.sync'))localStorage.setItem('gym.sync',JSON.stringify(acctSy(u)));sessionStorage.setItem('hx.acct',T.acIn(bidi(u.email||u.displayName||'')))}catch{}
  location.reload()}
/* fail closed (final hardening): the account's data could not be put aside, so it stays where it is, locked. The sync record
   loses only its uid (a shorter value, so it can be written on a full device; if not, the sync record alone is removed:
   it holds bookkeeping, no workout data, and the next sign-in rebuilds it from the account). At the next start the app
   finds the account's data without its account signed in and keeps it locked until it signs in. Nothing is deleted. */
function acctLockHere(msg){acctSwitching=true;clearTimeout(syT);const r=acctSyRaw();
  try{localStorage.setItem('gym.sync',JSON.stringify({...r,uid:''}))}catch{try{localStorage.removeItem('gym.sync')}catch{}}
  try{sessionStorage.removeItem('hx.own');sessionStorage.setItem('hx.acct',msg||T.acLocked)}catch{}return true}
/* the signed-in account's data is put aside (signing out, or the session ended elsewhere); data without an account opens.
   If it cannot be put aside, it is locked in place: an account's data never stays on screen without its account.
   ask: the user signed out here and can still be told to save first (unsaved changes are waiting for storage). */
async function acctAway(msg,noReload,ask){if(ask&&lsBad()){toast(T.acSave);return false}const o=acctOwner()||sy.uid;clearTimeout(syT);
  if(!o){acctSwitching=false;return false}
  if(lsBad()||!await acctSwitch(o,'',{email:sy.email||'',name:sy.name||''})){if(!acctTxn())acctLockHere(T.acLocked)}
  else try{sessionStorage.setItem('hx.acct',msg)}catch{}
  acctSwitching=true;if(!noReload)location.reload();return true}
/* locked: only the account whose data it is can open it. Any other account is handled as a normal sign-in (its own data
   opens only if the locked data can now be put aside; otherwise it is signed out again and nothing is shown). */
function acctLockedAuth(u){if(!u||acctLocked==='busy')return;const o=acctOwner();
  if(acctLocked==='legacy'){syUser=u;acctOpen(u,'~'+uid(),{legacy:true,email:String(acctSyRaw().email||''),t:Date.now()});return}
  if(u.uid===o){acctSwitching=true;try{localStorage.setItem('gym.sync',JSON.stringify({...acctSyRaw(),uid:u.uid}))}catch{try{sessionStorage.setItem('hx.own',o)}catch{}}location.reload();return}
  syUser=u;acctOpen(u,o,{email:acctSyRaw().email||'',name:acctSyRaw().name||''})}
/* data with no account whose sync record says it was synced before (gym-v91 and earlier signed out without putting it
   aside): its owner is uncertain. It is never linked automatically; the choice sheet says so and leads with Keep separate. */
function acctLegacy(){if(acctOwner())return null;const r=acctSyRaw();return!r.uid&&(r.email||Object.keys(r.snap||{}).length)?{email:String(r.email||'')}:null}
/* a different account than the one whose data is on screen signed in. Returns true when it took over the flow. */
function acctSignIn(u){if(lsBad()){acctFail(T.acSave);return true}const o=acctOwner();
  if(o){acctOpen(u,o,sy.uid===o?{email:sy.email||'',name:sy.name||''}:{email:acctSyRaw().email||''});return true}/* another account's data: never transferred */
  if(!acctHasData()){if(acctMeta(u.uid)){acctOpen(u,'',{guest:true});return true}try{localStorage.setItem('gym.owner',u.uid);acctPage=u.uid}catch{acctFail();return true}return false}
  syHold=true;sy=acctSy(u);syPaint();acctAsk(u);return true}/* data not linked to any account: only with the user's choice */
function acctAsk(u){const L=acctLegacy(),other=!!L&&L.email.toLowerCase()!==String(u.email||'').toLowerCase(),em=`<bdi>${esc(u.email||u.displayName||'')}</bdi>`;
  openM(`<h2 id="acq">${T.acQ}</h2><p class="sub">${other?T.acPOther(em):T.acP(em)}${cur?' '+T.acCur:''}</p>
  <div class="acbtns">${other?`<button class="pri" data-act="acSep">${T.acSep}</button><button class="ghost" data-act="acAdd">${T.acAdd}</button>`:`<button class="pri" data-act="acAdd">${T.acAdd}</button><button class="ghost" data-act="acSep">${T.acSep}</button>`}<button class="linkb" data-act="acCancel">${T.acCancel}</button></div><p class="note">${T.acNote}</p>`)}
function acctChoice(k){const u=syUser;if(!u||!syHold)return;closeM();
  if(k==='cancel'){syHold=false;sy=syEmpty();syLoadSdk().then(a=>a.signOut()).catch(()=>{});syPaint();render();return}
  if(k==='sep'){acctOpen(u,'',{guest:true});return}
  if(!acctMeta(u.uid)){try{localStorage.setItem('gym.owner',u.uid);acctPage=u.uid}catch{acctFail();return}syHold=false;sy=acctSy(u);sySave();syPaint();toast(T.acAdded);render();syRun(true);return}
  acctAddKept(u)}
/* "add" when this account also has data kept on this device: open it and add the data without an account to it. Lists are
   joined by id (for the same workout the copy with every completed set of the other wins, otherwise the account's);
   single values are added only where the account has none, the rest stays as data without an account. */
async function acctAddKept(u){const G={};for(const k of ACCT_DATA){const v=localStorage.getItem(k);if(v!=null)G[k]=v}clearTimeout(syT);
  if(!await acctSwitch('',u.uid,{guest:true})){if(!acctPending())acctFail();return}
  const P=acctPre('');try{for(const k of Object.keys(G)){
      if(ACCT_LISTS.includes(k)){const A=JSON.parse(localStorage.getItem(k)||'[]'),m=new Map((Array.isArray(A)?A:[]).filter(x=>x&&x.id).map(x=>[String(x.id),x]));
        for(const x of JSON.parse(G[k])||[]){if(!x||!x.id)continue;const a=m.get(String(x.id));if(!a||(k==='gym.hist'&&syWk(a,x)==='remote'))m.set(String(x.id),x)}
        localStorage.setItem(k,JSON.stringify([...m.values()]))}
      else if(localStorage.getItem(k)==null)localStorage.setItem(k,G[k]);else continue;
      localStorage.removeItem(P+k)}
    const m=acctMeta('');if(m){m.keys=m.keys.filter(k=>localStorage.getItem(P+k)!=null);localStorage.setItem(P+'meta',JSON.stringify(m))}
    if(!localStorage.getItem('gym.sync'))localStorage.setItem('gym.sync',JSON.stringify(acctSy(u)));sessionStorage.setItem('hx.acct',T.acAdded)}catch{}
  location.reload()}
/* photo images of every owner share one IndexedDB store, keyed by id; a list decides what each owner sees. An image is
   deleted only when no kept owner's list on this device still names it. */
function acctPhotoRefs(){const r=new Set();try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i)||'';if(/^gym\.acct\.[^.]+\.gym\.photos$/.test(k))for(const p of JSON.parse(localStorage.getItem(k)||'[]')||[])if(p&&p.id)r.add(String(p.id))}}catch{}return r}
/* locked: nothing of the account is in memory; this screen replaces every view */
function viewLocked(){const r=acctSyRaw(),who=r.email||r.name||'';
  return acctLocked==='stuck'?`<section class="card aclock"><h2 id="aclockh">${T.acStuckH}</h2><p class="sub">${T.acStuckP}</p><button class="pri" data-act="acRetry">${T.lsRetry}</button></section>`
  :acctLocked==='busy'?`<section class="card aclock"><h2 id="aclockh">${T.acBusyH}</h2><p class="sub">${T.acBusyP}</p></section>`
  :`<section class="card aclock"><h2 id="aclockh">${T.acLockH}</h2><p class="sub">${who&&acctLocked!=='legacy'?T.acLockP(`<bdi>${esc(who)}</bdi>`):T.acLockAnon}</p><p class="note">${T.acLockNote}</p><button class="pri" data-act="settings">${T.acLockIn}</button></section>`}
/* ---------- Phase 4B.2 legacy checkpoint: establishing ownership of hidden legacy data ----------
   Evidence, never the email alone: the hidden copy's sync record holds, for every record this device last synced, a hash
   of exactly what it uploaded (snap[key][id], the same function in gym-v73). The signed-in account's own cloud is read;
   ownership is established only if (1) the email of the account the device last synced with equals this account's and
   (2) at least one record of the hidden copy's sync record is in this account's cloud with exactly that content. Even
   then the data is only offered: the user confirms, the account's newer copies win, and the hidden copy is kept. */
let acctLegOk=null;/* {id, n} once established for the signed-in account */
async function acctLegacyCheck(){acctLegOk=null;if(!sy.uid||acctOwner()!==sy.uid||syHold||acctSwitching)return;
  const em=String(sy.email||'').toLowerCase(),C=acctList().filter(x=>x.legacy&&!(x.added||[]).includes(sy.uid)&&x.email&&String(x.email).toLowerCase()===em);if(!em||!C.length)return;
  let docs;try{const r=await syFetch(`/users/${sy.uid}:runQuery`,{structuredQuery:{from:[{collectionId:'d'}]}});docs=(r||[]).map(x=>x.document).filter(Boolean)}catch{return}
  if(acctSwitching||acctOwner()!==sy.uid)return;
  const cloud={};for(const d of docs){const f=d.fields||{};if(f.x?.booleanValue)continue;cloud[d.name.split('/').pop()]=hsh(f.j?.stringValue||'')}
  for(const c of C){const P=acctPre(c.id);let snap={};try{snap=JSON.parse(localStorage.getItem(P+'gym.sync')||'{}').snap||{}}catch{}
    let match=0;for(const[key,kind]of Object.entries(SY_ARR))for(const[id,h]of Object.entries(snap[key]||{}))if(cloud[kind+'~'+id]===h)match++;
    if(!match)continue;
    /* what the hidden copy has that the account's cloud does not have exactly: the changes never uploaded */
    let n=0;for(const[key,kind]of Object.entries(SY_ARR)){let L=[];try{L=JSON.parse(localStorage.getItem(P+key)||'[]')||[]}catch{}for(const x of L)if(x&&x.id&&cloud[kind+'~'+x.id]!==hsh(JSON.stringify(x)))n++}
    if(!n)continue;/* everything in it is already in the account: nothing to offer, the hidden copy stays */
    acctLegOk={id:c.id,n};syPaint();if(!sessionStorage.getItem('hx.leg.'+c.id)){try{sessionStorage.setItem('hx.leg.'+c.id,'1')}catch{}acctLegAsk()}return}}
function acctLegAsk(){if(!acctLegOk)return;openM(`<h2 id="aclegq">${T.acLegH}</h2><p class="sub">${T.acLegP(acctLegOk.n)}</p>
  <div class="acbtns"><button class="pri" data-act="acLegAdd">${T.acLegAdd}</button><button class="ghost" data-act="acLegKeep">${T.acLegKeep}</button></div><p class="note">${T.acLegNote}</p>`)}
/* add the hidden copy's records to the signed-in account: joined by id (for a workout the copy with every completed set
   of the other wins, otherwise the account's), single values only where the account has none. Nothing is removed from
   the hidden copy; it is marked as added for this account. */
function acctLegAdd(){const L=acctLegOk;if(!L||!sy.uid||acctOwner()!==sy.uid||lsBad())return;closeM();const P=acctPre(L.id),m0=acctMeta(L.id);if(!m0)return;acctSwitching=true;clearTimeout(syT);
  try{for(const k of ACCT_DATA){const v=localStorage.getItem(P+k);if(v==null)continue;
      if(ACCT_LISTS.includes(k)){const A=JSON.parse(localStorage.getItem(k)||'[]'),m=new Map((Array.isArray(A)?A:[]).filter(x=>x&&x.id).map(x=>[String(x.id),x]));
        for(const x of JSON.parse(v)||[]){if(!x||!x.id)continue;const a=m.get(String(x.id));if(!a||(k==='gym.hist'&&syWk(a,x)==='remote'))m.set(String(x.id),x)}
        localStorage.setItem(k,JSON.stringify([...m.values()]))}
      else if(localStorage.getItem(k)==null)localStorage.setItem(k,v)}
    localStorage.setItem(P+'meta',JSON.stringify({...m0,added:[...(m0.added||[]),sy.uid]}));sessionStorage.setItem('hx.acct',T.acLegAdded)}catch{toast(T.acErr)}
  location.reload()}
setTimeout(()=>{let m='';try{m=sessionStorage.getItem('hx.acct')||'';sessionStorage.removeItem('hx.acct');if(!m&&sessionStorage.getItem('hx.legHid')){m=T.acLegHid;sessionStorage.removeItem('hx.legHid')}}catch{}if(m)toast(m)},900);
if(syOK()&&(sy.uid||(!acctLocked&&acctOwner()&&sessionStorage.getItem('hx.own')===acctOwner())))syLoadSdk().catch(()=>{});

/* ---------- coach: offline and rule-based. Reads history, recovery and the plan, and says a few specific things ---------- */
const CO_MAJ=['ch','lt','ub','sd','qd','hm','gl','tr','bi'];
const coSg=n=>{const o=st.prog;st.prog=true;try{return suggest(n)}finally{st.prog=o}};
const coRm=(e)=>Math.max(0,...doneSets(e).map(s=>e1rm(+s.w||0,+s.r)));
function coSets(days){const now=Date.now(),t=now-days*DAY,m=muscleLoad(hist.filter(w=>w.start>t&&!w.dl)),first=hist.at(-1)?.start??now,span=Math.min(days,Math.max(7,Math.ceil((now-first)/DAY)));for(const k in m)m[k]=Math.round(m[k]*7/span);return m}
function coSeries(n,days=56){const t=Date.now()-days*DAY;return hist.filter(w=>w.start>t&&!w.dl).slice().reverse().map(w=>{const e=w.ex.find(x=>x.name===n);return e?coRm(e):0}).filter(Boolean)}
function coStalls(){return [...new Set(hist.slice(0,24).flatMap(w=>w.ex.map(e=>e.name)))].map(n=>{const s=coSeries(n);if(s.length<4)return null;const b=Math.max(...s.slice(0,-3)),r=Math.max(...s.slice(-3));return r<=b?{n,b,r}:null}).filter(Boolean)}
function coPRs(days=10){const t=Date.now()-days*DAY,out=[];
  for(const n of new Set(hist.filter(w=>w.start>t).flatMap(w=>w.ex.map(e=>e.name)))){const rm=ws=>Math.max(0,...ws.flatMap(w=>w.ex.filter(e=>e.name===n).map(coRm)));
    const b=rm(hist.filter(w=>w.start<=t)),a=rm(hist.filter(w=>w.start>t));if(b&&a>b)out.push({n,a,b})}
  return out.sort((x,y)=>(y.a-y.b)/y.b-(x.a-x.b)/x.b)}
function coCtx(){const s14=coSets(14),bw0=bw[0]?.kg,wk4=[1,2,3,4].map(i=>hist.filter(w=>weekStart(w.start)===weekStart(Date.now()-i*7*DAY)).length),act=wk4.filter(Boolean).length;
  const old=bw.find(x=>x.t<Date.now()-25*DAY);
  return{s14,bw:bw0,plo:bw0?Math.round(bw0*1.6):0,phi:bw0?Math.round(bw0*2.2):0,pm:bw0?Math.round(bw0*1.9/4/5)*5:0,
    sets:CO_MAJ.filter(k=>s14[k]).map(k=>`${mn(k)} ${s14[k]}`).join(' · '),stalls:coStalls().slice(0,3).map(x=>nm(x.n)).join(', '),
    rest:clock(st.rest*1e3),freq:act?num(wk4.reduce((a,b)=>a+b,0)/4,1):'',bwT:bw0&&old?`${num(old.kg,1)} → ${num(bw0,1)} ${T.kg}`:''}}
function coBrief(){const S=sessInfo(),now=Date.now(),last=hist[0],today=last&&dayKey(last.start)===dayKey(now);
  const{r}=recovery(),ks=Object.keys(r),avg=Math.round(ks.reduce((a,k)=>a+r[k],0)/ks.length);
  const go=`<button class="pri" ${S.act}>${T.coStart}</button>`,stb=`<button class="ghost" data-act="stGo" data-r="${today?'post':'full'}">${T.coStretch}</button>`;
  if(!hist.length)return{...T.coB_new,a:`<button class="pri" data-act="random">${T.rnH}</button>`,k:'new'};
  if(today)return{...T.coB_done,a:stb,k:'done'};
  if(dlCheck().rec)return{...T.coB_dl,a:`<button class="pri" data-act="dlStart">${T.coDl}</button>`,k:'dl'};
  const days=Math.floor((now-last.start)/DAY);
  if(days>=6)return{...T.coB_back(days),a:go,k:'back'};
  if(S.warn){const gs=Object.keys(LIB).filter(g=>MUS[g]).map(g=>[g,grpReady(r,g)]).sort((a,b)=>b[1]-a[1]),alt=gs[0];
    const tg=(st.plan[new Date().getDay()]||[]).filter(g=>MUS[g]).map(g=>[g,grpReady(r,g)]).sort((a,b)=>a[1]-b[1])[0];
    if(tg&&alt&&alt[0]!==tg[0])return{...T.coB_tired(nm(tg[0]),tg[1],nm(alt[0])),a:`<button class="pri" data-act="libGo" data-g="${esc(alt[0])}">${T.coSwap(nm(alt[0]))}</button>${go.replace('class="pri"','class="ghost"')}`,k:'tired'}}
  if(!S.ex.length||S.t===T.hFree)return{...T.coB_rest,a:stb+`<button class="ghost" data-act="cdOpen">${T.cdH}</button>`,k:'rest'};
  return{...T.coB_go(esc(S.t),avg),a:go,k:'go'}}
function coPlan(){const S=sessInfo();if(!S.ex.length||!hist.length)return'';
  const rows=S.ex.slice(0,8).map(n=>{const p=prevMap[n],g=p&&coSg(n);
    if(!p)return `<li class="new"><span><b>${esc(nm(n))}</b><small>${T.coNew}</small></span><em class="k-new">${T.coNewTag}</em></li>`;
    const W=Math.max(...p.map(s=>+s.w||0)),top=p.find(s=>(+s.w||0)===W)||p[0];
    return `<li><span><b>${esc(nm(n))}</b><small>${T.coLast} <bdi dir="ltr">${esc(wS(first(top.w,'0')))}×${esc(top.r)}</bdi> · ${T.coWhy[g?.k]||''}</small></span><em class="k-${g?.k||''}"><bdi dir="ltr">${g?`${g.w?esc(wS(g.w))+'×':''}${esc(g.r)}`:'—'}</bdi></em></li>`}).join('');
  return `<h3 class="coh3">${T.coPlanH}</h3><p class="note">${dlCheck().rec&&!isDeload()?T.coPlanDl:T.coPlanP(st.range[0],st.range[1])}</p><ul class="coplan">${rows}</ul>`}
function coInsights(){const out=[],now=Date.now();if(hist.length<3)return out;
  const prs=coPRs();if(prs[0])out.push({k:'win',...T.coI_pr(esc(nm(prs[0].n)),nW(prs[0].a),nW(prs[0].b))});
  const stl=coStalls();for(const x of stl.slice(0,2))out.push({k:'warn',...T.coI_stall(esc(nm(x.n)))});
  const s=coSets(14),seen=coSets(28);
  const low=CO_MAJ.filter(k=>seen[k]>=2&&s[k]<8&&['ch','lt','qd','hm','sd'].includes(k)).sort((a,b)=>s[a]-s[b])[0];if(low)out.push({k:'tip',...T.coI_low(esc(mn(low)),s[low])});
  const high=CO_MAJ.filter(k=>s[k]>22).sort((a,b)=>s[b]-s[a])[0];if(high)out.push({k:'warn',...T.coI_high(esc(mn(high)),s[high])});
  const m=coSets(28),push=Math.round((m.ch||0)+(m.fd||0)),pull=Math.round((m.lt||0)+(m.ub||0));if(push>=8&&push>pull*1.5)out.push({k:'tip',...T.coI_bal(push,pull)});
  if((m.qd||0)>=8&&(m.qd||0)>(m.hm||0)*2)out.push({k:'tip',...T.coI_ham(Math.round(m.qd),Math.round(m.hm||0))});
  const sk=streak();if(sk>=3)out.push({k:'win',...T.coI_streak(sk)});
  if(cardio.length){const cm=cdWeekMin(weekStart(now));if(cm<150)out.push({k:'tip',...T.coI_cd(cm)})}
  if(!stLog.some(x=>x.t>now-7*DAY)&&hist.filter(w=>w.start>now-7*DAY).length>=2)out.push({k:'tip',...T.coI_st,a:`<button class="ghost sm" data-act="stGo" data-r="post">${T.coStretch}</button>`});
  if(bw[0])out.push({k:'tip',...T.coI_prot(Math.round(bw[0].kg*1.6),Math.round(bw[0].kg*2.2))});
  return out.slice(0,6)}
const CO_IC={win:'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z',warn:'M12 4l9 16H3zM12 10v4M12 17v.5',tip:'M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.6.5-1 1.2-1 2.1H9.5c0-.9-.4-1.6-1-2.1A6 6 0 0 1 12 3z'};
const coIco=k=>`<i class="coic ${k}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${CO_IC[k]}"/></svg></i>`;
const coAv=(cls='')=>`<i class="coav ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 4.5h9A3.5 3.5 0 0 1 20 8v5a3.5 3.5 0 0 1-3.5 3.5H14l-2 2.75-2-2.75H7.5A3.5 3.5 0 0 1 4 13V8a3.5 3.5 0 0 1 3.5-3.5zM8.5 9h7M10 12.5h4"/></svg></i>`;
function coCard(){const b=coBrief();return `<button class="cocta" data-act="coach">${coAv()}<span><small class="colab">${T.coH}</small><b>${b.h}</b><em>${b.p}</em></span><i class="lchev" aria-hidden="true"></i></button>`}
/* Phase 3B step 7: facts shown under today's call. They are read from data the call already uses (recovery estimate, this
   week's workouts, the last workout); they do not change the call. */
function coWhy(){if(!hist.length)return[];const now=Date.now(),{r}=recovery(),ks=Object.keys(r),avg=Math.round(ks.reduce((a,k)=>a+r[k],0)/ks.length),R=weekRep(weekStart(now)),d=Math.floor((now-hist[0].start)/DAY);
  return [T.coR_rec(avg),T.coR_wk(R.n,R.goal),T.coR_last(dayKey(hist[0].start)===dayKey(now)?0:Math.max(1,d))]}
function openCoach(){const b=coBrief(),ins=coInsights(),c=coCtx(),hr=new Date().getHours();
  const why=coWhy();
  openM(`<div class="cosh"><div class="row"><h2 class="grow">${T.coH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <section class="cobrief k-${b.k}" aria-labelledby="cobh"><small class="cocall">${T.coCall}</small><h3 id="cobh">${b.h}</h3><p>${b.p}</p>${why.length?`<ul class="cowhy" aria-label="${T.coWhyL}">${why.map(x=>`<li>${x}</li>`).join('')}</ul>`:''}<div class="row coact">${b.a}</div></section>
  <button class="cwcta" data-act="coachPlan"><i class="cwic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h3M8 16h6"/></svg></i><span><b>${prog?.coach?T.cwBtnRe:T.cwBtn}</b><small>${T.cwBtnSub}</small></span><i class="lchev" aria-hidden="true"></i></button>
  ${coPlan()}
  <h3 class="coh3">${T.coInsH}</h3>${ins.length?`<ul class="coins">${ins.map(x=>`<li class="${x.k}">${coIco(x.k)}<div><b>${x.t}</b><p>${x.p}</p>${x.a||''}</div></li>`).join('')}</ul>`:`<p class="sub">${T.coI_none}</p>`}
  <h3 class="coh3">${T.coAskH}</h3><div class="cofaq">${T.coQ.map(([q,f],i)=>`<details><summary>${q}</summary><p>${f(c)}</p></details>`).join('')}</div>
  <p class="note conote">${T.coNote}</p></div>`)}
function coAfter(w){const prev=hist.find(x=>x.id!==w.id&&x.name===w.name&&!x.dl);if(!prev||w.dl)return'';const a=vol(w),b=vol(prev);if(!a||!b)return'';
  const d=Math.round((a/b-1)*100),best=w.ex.map(e=>{const p=prev.ex.find(x=>x.name===e.name);return p?[e.name,coRm(e)-coRm(p)]:null}).filter(x=>x&&x[1]>0).sort((x,y)=>y[1]-x[1])[0];
  const t=d>=3?T.coA_up(d):d<=-40?'':d<=-10?T.coA_down(-d):T.coA_same;if(!t&&!best)return'';return `<p class="coafter">${coAv('sm')}<span>${t}${best?(t?' ':'')+T.coA_best(esc(nm(best[0]))):''}</span></p>`}

/* ---------- coach-built program: a short interview with defaults read from the user's own data ---------- */
const CW_FOC=[['ch'],['lt','ub'],['sd','fd'],['bi','tr'],['qd'],['hm','gl'],['ab']];
const CW_LEN={30:4,45:5,60:6,75:7};
let cw=null;
function cwFacts(){const now=Date.now(),wk4=[1,2,3,4].map(i=>hist.filter(w=>weekStart(w.start)===weekStart(now-i*7*DAY)).length),act=wk4.filter(Boolean).length;
  const avg=act?wk4.reduce((a,b)=>a+b,0)/4:0,dc=[0,0,0,0,0,0,0];hist.filter(w=>w.start>now-56*DAY).forEach(w=>dc[new Date(w.start).getDay()]++);
  const durs=hist.slice(0,8).map(w=>(w.end||0)-w.start).filter(d=>d>10*6e4&&d<3*36e5),dur=durs.length?Math.round(durs.reduce((a,b)=>a+b,0)/durs.length/6e4):0;
  const uses={};hist.slice(0,30).forEach(w=>w.ex.forEach(e=>{if(doneSets(e).length)uses[e.name]=(uses[e.name]||0)+1}));
  const fav=Object.keys(uses).filter(n=>MUS[n]&&uses[n]>=2).sort((a,b)=>uses[b]-uses[a]);
  const rm=n=>Math.max(0,...hist.flatMap(w=>w.ex.filter(e=>e.name===n).map(coRm))),kg=bw[0]?.kg||0;
  const bench=rm('לחיצת חזה במוט'),sq=rm('סקוואט');
  let lvl=hist.length<24?0:hist.length<100?1:2;if(kg&&lvl<1&&(bench>=kg||sq>=kg*1.4))lvl=1;if(kg&&lvl<2&&(bench>=kg*1.4||sq>=kg*1.9))lvl=2;
  const s=coSets(14),seen=coSets(28),low=CW_FOC.map((ks,i)=>[i,ks.reduce((a,k)=>a+(s[k]||0),0)/ks.length,ks.some(k=>seen[k]>=2)]).filter(x=>x[2]&&x[1]<8&&x[0]!==6).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);
  return{avg,days:avg?Math.max(2,Math.min(6,Math.round(avg))):0,dc,dur,fav,lvl,low,n:hist.length}}
function cwDows(n,dc){const best=[0,1,2,3,4,5,6].filter(d=>dc[d]>0).sort((a,b)=>dc[b]-dc[a]).slice(0,n);
  if(best.length===n)return best.sort((a,b)=>a-b);const base=DOWS[n].filter(d=>!best.includes(d));return [...best,...base].slice(0,n).sort((a,b)=>a-b)}
function openCw(){const F=cwFacts(),len=F.dur?[30,45,60,75].reduce((a,m)=>Math.abs(m-F.dur)<Math.abs(a-F.dur)?m:a):60,n=F.days||3;
  cw={s:0,F,goal:prog?.goal??1,n,dows:cwDows(n,F.dc),len,foc:F.low.slice(0,1),ex:F.fav.length>=4?0:1,lvl:F.lvl};cwSheet()}
const CW_STEPS=['goal','days','len','focus','ex','sum'];
function cwBody(){const F=cw.F,k=CW_STEPS[cw.s],tip=t=>t?`<p class="cwtip">${coAv('sm')}<span>${t}</span></p>`:'';
  const opt=(f,v,b,sm,on)=>`<button class="cwopt" data-act="cwSet" data-f="${f}" data-v="${v}" aria-pressed="${on}"><b>${b}</b>${sm?`<small>${sm}</small>`:''}</button>`;
  if(k==='goal')return `<h3>${T.cwQ.goal}</h3>${tip(T.cwTipGoal)}<div class="cwopts">${T.goals.map((g,i)=>opt('goal',i,g,T.cwGoalP[i],cw.goal===i)).join('')}</div>`;
  if(k==='days')return `<h3>${T.cwQ.days}</h3>${tip(F.avg?T.cwTipDays(num(F.avg,1)):T.cwTipDays0)}
    <div class="seg cwn">${[2,3,4,5,6].map(n=>`<button data-act="cwSet" data-f="n" data-v="${n}" aria-pressed="${cw.n===n}" dir="ltr">${n}</button>`).join('')}</div>
    <span class="fl">${T.pgWhich}</span><div class="chips">${[0,1,2,3,4,5,6].map(w=>`<button data-act="cwSet" data-f="dow" data-v="${w}" aria-pressed="${cw.dows.includes(w)}">${esc(dayName(w))}</button>`).join('')}</div>
    <p class="note ${cw.dows.length===cw.n?'':'err'}">${cw.dows.length===cw.n?(F.dc.some(Boolean)?T.cwTipDows:T.cwTipDows0):T.cwPick(cw.n)}</p>`;
  if(k==='len')return `<h3>${T.cwQ.len}</h3>${tip(F.dur?T.cwTipLen(F.dur):'')}<div class="cwopts c4">${[30,45,60,75].map(m=>opt('len',m,T.rnMin(m),T.cwLenP(CW_LEN[m]),cw.len===m)).join('')}</div>`;
  if(k==='focus')return `<h3>${T.cwQ.focus}</h3>${tip(F.low.length?T.cwTipFocus(F.low.slice(0,2).map(i=>T.cwFoc[i]).join(', ')):'')}<p class="note">${T.cwFocusP}</p>
    <div class="chips cwfoc">${T.cwFoc.map((f,i)=>`<button data-act="cwSet" data-f="foc" data-v="${i}" aria-pressed="${cw.foc.includes(i)}">${f}</button>`).join('')}</div>`;
  if(k==='ex')return `<h3>${T.cwQ.ex}</h3>${tip(F.fav.length?T.cwTipEx(F.fav.length,F.fav.slice(0,3).map(nm).join(', ')):T.cwTipEx0)}<div class="cwopts">${T.cwEx.map((e,i)=>opt('ex',i,e,T.cwExP[i],cw.ex===i)).join('')}</div>`;
  /* summary */
  cw.p=cwBuild();const P=cw.p,v='A',fav=new Set(F.fav),kept=[...new Set(P.days.flatMap(d=>d.A.map(x=>x.n)))].filter(n=>fav.has(n));
  const why=[T.cwW.split(T.splitN[P.split],cw.n),cw.foc.length?T.cwW.focus(cw.foc.map(i=>T.cwFoc[i]).join(', ')):'',kept.length?T.cwW.fav(kept.slice(0,4).map(nm).join(', ')):'',T.cwW.len(cw.len,CW_LEN[cw.len]),T.cwW.ab,T.cwW.dl].filter(Boolean);
  return `<h3>${T.cwQ.sum}</h3>
   <div class="cwlvl"><span>${T.pgLvl}</span><div class="seg">${T.lvls.map((l,i)=>`<button data-act="cwSet" data-f="lvl" data-v="${i}" aria-pressed="${cw.lvl===i}">${l}</button>`).join('')}</div><small>${F.n?T.cwLvlWhy(F.n):T.cwLvlNew}</small></div>
   <div class="cwsum"><b>${T.splitN[P.split]}</b><span>${T.goals[P.goal]} · ${T.pgDaysN(P.days.length)} · ${T.rnMin(cw.len)}</span></div>
   <div class="cwdays">${P.days.map(d=>`<details><summary><span class="pgdw">${esc(dayName(d.dow))}</span><b>${T.split[d.t]}</b><small>${T.pgEx(d[v].length)}</small></summary><ol class="pexl">${d[v].map(x=>exRow(x,fav.has(x.n)?`<span class="cwfav" title="${T.cwKnown}">★</span>`:'')).join('')}</ol></details>`).join('')}</div>
   <h3 class="coh3">${T.cwWhyH}</h3><ul class="cwwhy">${why.map(x=>`<li>${x}</li>`).join('')}</ul>
   ${prog?`<p class="note">${T.cwReplace}</p>`:''}`}
function cwSheet(){const last=cw.s===CW_STEPS.length-1,ok=CW_STEPS[cw.s]!=='days'||cw.dows.length===cw.n;
  openM(`<div class="row"><h2 class="grow">${T.cwH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="cwprog" aria-label="${T.cwStep(cw.s+1,CW_STEPS.length)}">${CW_STEPS.map((_,i)=>`<i class="${i<cw.s?'done':i===cw.s?'on':''}"></i>`).join('')}</div>
  <div class="cwbody" id="cwb">${cwBody()}</div>
  <div class="row cwnav">${cw.s?`<button class="ghost" data-act="cwBack">${T.cwBack}</button>`:'<span></span>'}<span class="sp"></span>
   ${last?`<button class="ghost" data-act="cwRe" title="${T.rnShuffle}">${T.cwShuffle}</button><button class="pri" data-act="cwMake">${T.cwCreate}</button>`:`<button class="pri" data-act="cwNext" ${ok?'':'disabled'}>${T.cwNext}</button>`}</div>`);
  $('mp')?.scrollTo(0,0)}
function cwSession(type,count,avoid,fav,foc,lvl,goal){const tpl=TPL[type].slice(),fk=foc.flatMap(i=>CW_FOC[i]);
  /* a focus muscle that this session already trains gets one more slot, right after the big lifts */
  for(const i of foc){const k=CW_FOC[i][0];if(tpl.some(([m])=>CW_FOC[i].includes(m)))tpl.splice(Math.min(3,tpl.length),0,[k,0])}
  const used=new Set(),out=[],n=Math.min(count+(foc.length?1:0),tpl.length);
  for(const[k,c]of tpl){if(out.length>=n)break;const pool=ALL_EX().filter(x=>MUS[x]&&!used.has(x)&&LVL(x)<=lvl+1);
    let cand=pool.filter(x=>MUS[x][0].includes(k)&&CMP(x)===!!c);if(!cand.length)cand=pool.filter(x=>MUS[x][0].includes(k));if(!cand.length)continue;
    const sc=x=>Math.random()*(cw.ex===2?2:.8)+(fav.has(x)?(cw.ex===0?3:cw.ex===1?1.2:0):0)+(avoid.has(x)?-2.5:0)+(LVL(x)===lvl+1?.2:0)-(MUS[x][0].length>2&&!c?.3:0);
    const pick=cand.map(x=>[x,sc(x)]).sort((a,b)=>b[1]-a[1])[0][0];used.add(pick);const d=dose(c&&CMP(pick),lvl,goal);
    out.push({n:pick,k,c,...d,s:d.s+(MUS[pick][0].some(m=>fk.includes(m))?1:0)})}
  return out}
function cwBuild(){const types=SPLITS[cw.lvl][cw.n],fav=new Set(cw.F.fav),cnt=CW_LEN[cw.len],days=[];let avoid=new Set();
  cw.dows.slice().sort((a,b)=>a-b).forEach((dow,i)=>{const t=types[i%types.length];
    const A=cwSession(t,cnt,cw.ex===2?avoid:new Set(),fav,cw.foc,cw.lvl,cw.goal);A.forEach(x=>avoid.add(x.n));
    const B=cwSession(t,cnt,new Set(A.map(x=>x.n).filter(n=>!fav.has(n)||cw.ex!==0)),fav,cw.foc,cw.lvl,cw.goal);days.push({dow,t,A,B})});
  return{lvl:cw.lvl,goal:cw.goal,split:splitKey(cw.lvl,cw.n),days,created:Date.now(),dl:true,coach:{len:cw.len,foc:cw.foc,ex:cw.ex}}}
const CW_ACT={
  coachPlan:()=>openCw(),
  cwNext:()=>{if(CW_STEPS[cw.s]==='days'&&cw.dows.length!==cw.n)return;cw.s=Math.min(CW_STEPS.length-1,cw.s+1);cwSheet()},
  cwBack:()=>{cw.s=Math.max(0,cw.s-1);cwSheet()},
  cwRe:()=>{const y=$('mp')?.scrollTop||0;$('cwb').innerHTML=cwBody();$('mp')?.scrollTo(0,y)},
  cwSet:d=>{const v=+d.v;if(d.f==='n'){cw.n=v;cw.dows=cwDows(v,cw.F.dc)}else if(d.f==='dow'){const s=new Set(cw.dows);s.has(v)?s.delete(v):s.size<cw.n&&s.add(v);cw.dows=[...s].sort((a,b)=>a-b)}
    else if(d.f==='foc'){const s=new Set(cw.foc);s.has(v)?s.delete(v):s.add(v);cw.foc=[...s].slice(-2)}else cw[d.f]=v;
    const y=$('mp')?.scrollTop||0;cwSheet();$('mp')?.scrollTo(0,y)},
  cwMake:()=>{if(!cw?.p)return;prog=cw.p;saveProg();const plan={};[0,1,2,3,4,5,6].forEach(w=>plan[w]=[]);prog.days.forEach(d=>plan[d.dow]=TGRP[d.t].slice());st.plan=plan;saveSt();
    closeM();goTab('pg');toast(T.cwDone)}};

/* ---------- search: forgiving matching (Hebrew prefixes, final letters, typos, describing words) ---------- */
const nrm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0591-\u05C7\u0300-\u036f]/g,'').replace(/ё/g,'е').replace(/й/g,'и')
  .replace(/[ךםןףץ]/g,c=>({'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'}[c])).replace(/[׳'"״`’\-–(),.\/+%:]/g,' ').replace(/\s+/g,' ').trim();
function lev(a,b,max){if(Math.abs(a.length-b.length)>max)return max+1;let q=null,p=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){const c=[i];let lo=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));
    if(q&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])c[j]=Math.min(c[j],q[j-2]+1);lo=Math.min(lo,c[j])}if(lo>max)return max+1;q=p;p=c}return p[b.length]}
const STOP=new Set(nrm('על את עם של זה זו אני לא יודע איך קוראים לו תרגיל תרגילים שבו כמו גם או עושים עושה the a an on with of for to and in exercise exercises how called i dont know и на с в для по к как это упражнение упражнения не знаю называется').split(' '));
const qTok=q=>nrm(q).split(' ').filter(t=>t.length>1&&!STOP.has(t));
/* a Hebrew word may carry a one-letter prefix: ו ה ב ל מ ש כ */
const tVars=t=>/^[והבלמשכ]/.test(t)&&t.length>=4?[t,t.slice(1)]:[t];
function tokScore(t,words){let b=0;
  for(const v of tVars(t))for(const w of words){if(w===v)return 10;if(w.startsWith(v))b=Math.max(b,v.length>=2?8:0);else if(v.length>=4&&v.startsWith(w)&&w.length>=3)b=Math.max(b,6);else if(v.length>=3&&w.includes(v))b=Math.max(b,5);
    else if(v.length>=4){const m=v.length>=7?2:1;if(lev(v,w,m)<=m)b=Math.max(b,4);else if(w.length>v.length&&lev(v,w.slice(0,v.length),1)<=1)b=Math.max(b,3)}}
  return b}
/* describing words: each concept lists words people use and how to tell if an exercise fits it */
const XCON=[
 ['bench',['ספסל','bench','скамья','скамье'],n=>/bench|incline|decline|skull|preacher|french/i.test(EX[n]||'')],
 ['bb',['מוט','barbell','bar','штанга','штангой'],n=>EQ(n)==='bb'],
 ['db',['משקולות','משקולת','dumbbell','dumbbells','гантели','гантелями'],n=>EQ(n)==='db'],
 ['cable',['כבל','כבלים','פולי','cable','pulley','блок','трос','кроссовер'],n=>/cable|pulldown|crossover|face pull|pushdown/i.test(EX[n]||'')],
 ['mc',['מכונה','מכשיר','machine','тренажер'],n=>EQ(n)==='mc'&&!/cable|pulldown|crossover|face pull|pushdown/i.test(EX[n]||'')],
 ['bw',['משקל גוף','בלי משקל','bodyweight','body weight','без веса','собственный вес'],n=>EQ(n)==='bw'],
 ['lying',['שוכב','שוכבים','שכיבה','lying','лежа'],n=>/bench press|incline|decline|skull|lying|pullover|crunch|bicycle|fly|hip thrust|leg curl|leg raise|press$/i.test(EX[n]||'')&&!/overhead|shoulder|arnold|leg press/i.test(EX[n]||'')],
 ['seated',['יושב','יושבים','ישיבה','seated','sitting','сидя'],n=>/seated|preacher|leg extension|cable row|pulldown|calf|arnold/i.test(EX[n]||'')],
 ['standing',['עומד','עומדים','standing','стоя'],n=>/standing|overhead|barbell curl|hammer|lateral|front raise|upright|shrugs|squat|deadlift|lunge|face pull/i.test(EX[n]||'')],
 ['push',['דוחף','דוחפים','דחיפה','לוחץ','לחיצה','push','press','pushing','жим','толкать','выжимать'],n=>/press|push|dip/i.test(EX[n]||'')],
 ['pull',['מושך','מושכים','משיכה','חתירה','pull','row','pulling','тяга','тянуть','подтягивания'],n=>/\b(row|pull|chin|deadlift|shrug)/i.test(EX[n]||'')],
 ['curl',['כפיפה','מכופף','לכופף','curl','сгибание'],n=>/curl/i.test(EX[n]||'')],
 ['ext',['פשיטה','ליישר','extension','straighten','разгибание'],n=>/extension|pushdown|skull|kickback|french/i.test(EX[n]||'')],
 ['raise',['הרמה','הרחקה','להרים','מרים','raise','lift','подъем','разведение','махи'],n=>/raise|lateral|fly|shrug/i.test(EX[n]||'')],
 ['squat',['כריעה','כורע','כורעים','סקוואט','squat','squats','присед','приседания','выпад'],n=>/squat|lunge|leg press|hack/i.test(EX[n]||'')],
 ['hang',['תלייה','תלוי','מוט מתח','hang','hanging','турник','вис'],n=>/\b(pull-up|chin|hanging)/i.test(EX[n]||'')],
 ['fly',['פרפר','fly','flyes','разводка'],n=>/fly|crossover|pec deck/i.test(EX[n]||'')],
 ['ab',['בטן','קוביות','abs','core','stomach','пресс','живот'],n=>MUS[n]?.[0].includes('ab')],
 ['gl',['ישבן','טוסיק','glutes','butt','ягодицы','попа'],n=>MUS[n]?.flat().includes('gl')],
 ['cf',['תאומים','שוקיים','calves','calf','икры'],n=>MUS[n]?.[0].includes('cf')],
 ['bi',['יד קדמית','בייספס','biceps','бицепс'],n=>MUS[n]?.[0].includes('bi')],
 ['tr',['יד אחורית','טרייספס','triceps','трицепс'],n=>MUS[n]?.[0].includes('tr')],
 ['sh',['כתף','כתפיים','shoulder','shoulders','delts','плечи','дельты'],n=>MUS[n]?.[0].some(m=>m==='fd'||m==='sd')],
 ['ch',['חזה','chest','pecs','грудь'],n=>MUS[n]?.[0].includes('ch')],
 ['back',['גב','back','lats','спина','широчайшие'],n=>MUS[n]?.[0].some(m=>m==='lt'||m==='ub'||m==='lb')],
 ['leg',['רגל','רגליים','ירך','legs','thigh','quads','hamstrings','ноги','бедро','квадрицепс'],n=>MUS[n]?.[0].some(m=>m==='qd'||m==='hm')]];
XCON.forEach(c=>c.w=c[1].map(nrm));
const XCON_UI=['bench','db','bb','cable','mc','bw','lying','seated','standing','push','pull','squat'];
let xIdx=null;
function xIndex(){if(xIdx)return xIdx;const grp={};for(const[g,l]of Object.entries(LIB))l.forEach(n=>grp[n]=g);
  const mine=[...new Set(hist.flatMap(w=>w.ex.map(e=>e.name)))].filter(n=>!grp[n]);
  xIdx=[...ALL_EX(),...mine].map(n=>{const g=grp[n],name=[n,EX[n],EXR[n]].map(nrm).join(' ');
    const words=[...new Set((name+' '+(g?[g,EX[g],EXR[g]].map(nrm).join(' '):'')+' '+(MUS[n]?MUS[n][0].flatMap(k=>MN[k]).map(nrm).join(' '):'')).split(' ').filter(Boolean))];
    return{n,g,name:nrm(nm(n)),words,con:new Set(XCON.filter(c=>{try{return c[2](n)}catch{return false}}).map(c=>c[0]))}});return xIdx}
function exSearch(q,lim=30){const toks=qTok(q);if(!toks.length)return[];const nq=nrm(q),use={};hist.slice(0,40).forEach(w=>w.ex.forEach(e=>use[e.name]=(use[e.name]||0)+1));
  const out=[];for(const x of xIndex()){let sc=0,miss=0;const why=new Set();
    for(const t of toks){let b=tokScore(t,x.words);for(const c of XCON){if(!x.con.has(c[0]))continue;const s=tokScore(t,c.w);if(s>=4){b=Math.max(b,s-1);why.add(c[0])}}
      if(b)sc+=b;else miss++}
    if(miss>(toks.length>=3?1:0))continue;if(x.name.startsWith(nq))sc+=15;else if(x.name.includes(nq))sc+=6;
    out.push({n:x.n,g:x.g,sc:sc-miss*6+Math.min(3,use[x.n]||0),why:[...why]})}
  return out.sort((a,b)=>b.sc-a.sc).slice(0,lim)}
/* word completion: the last, unfinished word -> real words from exercise names and describing words */
const vocOf=texts=>{const m=new Map();texts.forEach(t=>String(t||'').split(/[\s()\/,.׳'"״\-–]+/).forEach(w=>{const k=nrm(w);if(k.length>2&&!m.has(k))m.set(k,w.toLowerCase())}));return m};
function completeFrom(q,voc){const last=nrm(q).split(' ').at(-1);if(!last||last.length<2||/\s$/.test(q)||voc.has(last))return[];
  return [...voc.keys()].filter(w=>w!==last&&(w.startsWith(last)||(last.length>=4&&lev(last,w.slice(0,last.length),1)<=1))).sort((a,b)=>a.length-b.length).slice(0,5).map(w=>voc.get(w))}
let xVoc=null;
function exComplete(q){if(!xVoc||xVoc.l!==lang){xVoc=vocOf([...xIndex().map(x=>nm(x.n)),...XCON.flatMap(c=>c[1].filter(w=>!w.includes(' ')&&(lang==='he'?/[\u05d0-\u05ea]/:lang==='ru'?/[а-я]/:/[a-z]/).test(w)))]);xVoc.l=lang}return completeFrom(q,xVoc)}
const hl=(txt,q)=>{const toks=qTok(q);if(!toks.length)return esc(txt);const n=nrm(txt);let best=null;
  for(const t of toks){const i=n.indexOf(t);if(i>=0&&(!best||t.length>best[1]))best=[i,t.length]}
  if(!best||nrm(txt).length!==txt.length)return esc(txt);return esc(txt.slice(0,best[0]))+'<mark>'+esc(txt.slice(best[0],best[0]+best[1]))+'</mark>'+esc(txt.slice(best[0]+best[1]))};
let libQ='';
function libSearchBox(){return `<div class="xsearch"><div class="xsin"><i class="xsic" aria-hidden="true"></i><input type="search" id="lq" data-in="libQ" value="${esc(libQ)}" placeholder="${T.xsPh}" aria-label="${T.xsPh}" autocomplete="off" enterkeyhint="search">${libQ?`<button class="xsx" data-act="libQx" aria-label="${T.close}">✕</button>`:''}</div>
  <div id="xsres">${libRes()}</div></div>`}
function libRes(){if(!libQ.trim())return `<div class="xshelp"><p>${T.xsHelp}</p><div class="chips xcon xrow">${XCON_UI.map(k=>`<button data-act="xsCon" data-k="${k}">${esc(T.xcon[k])}</button>`).join('')}</div></div>`;
  const R=exSearch(libQ,24),C=exComplete(libQ),inCur=new Set(cur?.ex.map(e=>e.name)||[]);
  return `${C.length?`<div class="xcomp"><span>${T.xsComp}</span>${C.map(w=>`<button data-act="xsWord" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>`:''}
  ${R.length?`<p class="xsn">${T.xsN(R.length)}</p><div class="xsl">${R.map((r,i)=>{const on=inCur.has(r.n);return `<article class="xsr"><button class="xsi" data-act="exInfo" data-n="${esc(r.n)}" aria-haspopup="dialog" aria-label="${esc(nm(r.n))}">${exFig(r.n,'pf')}</button><div><b><button class="xsnm" data-act="exInfo" data-n="${esc(r.n)}" aria-haspopup="dialog">${hl(nm(r.n),libQ)}</button></b><span>${r.g?esc(nm(r.g)):T.mine}${(w=>w.length?` · ${w.join(' · ')}`:'')(r.why.filter(k=>T.xcon[k]).slice(0,3).map(k=>esc(T.xcon[k])))}</span>${musTxt(r.n)}</div>
    <div class="xsa"><button class="${on?'ghost':'pri'} sm" data-act="addLib" data-n="${esc(r.n)}" ${on?'disabled':''}>${on?T.inW:T.addToW}</button>${demoBtn(r.n,'ghost sm')}</div></article>`}).join('')}</div>`
  :`<div class="xsnone"><p>${T.xsNone}</p><div class="chips xcon">${XCON_UI.map(k=>`<button data-act="xsCon" data-k="${k}">${esc(T.xcon[k])}</button>`).join('')}</div></div>`}`}
const libQset=v=>{libQ=v;const i=$('lq');if(i){i.value=v;i.focus();const b=i.parentNode.querySelector('.xsx');if(!!v!==!!b){render();$('lq')?.focus()}}$('xsres')&&($('xsres').innerHTML=libRes())};
const XS_ACT={
  libQx:()=>{libQ='';render();$('lq')?.focus()},
  xsCon:d=>{const w=T.xcon[d.k];libQset((libQ.trim()?libQ.trim()+' ':'')+w)},
  xsWord:d=>{const t=libQ.replace(/\S+$/,'');libQset(t+d.w+' ')},
  pkWord:d=>{const i=$('pq');if(!i)return;i.value=i.value.replace(/\S+$/,'')+d.w+' ';i.focus();drawPick()}};

/* ---------- personal profile and nutrition ---------- */
let prof=ls.get('gym.profile',null),food=ls.get('gym.food',{})||{},myFood=ls.get('gym.myfood',[])||[],fDay=dayKey(Date.now()),fMenu=null,fPostI=0;
const saveProf=()=>ls.set('gym.profile',prof),saveFood=()=>{const ks=Object.keys(food).sort();while(ks.length>150)delete food[ks.shift()];ls.set('gym.food',food)},saveMy=()=>ls.set('gym.myfood',myFood);
const ALLF=()=>[...FOOD,...myFood];
let fMap=null;const FD=id=>{if(!fMap||fMap.n!==myFood.length){fMap=new Map(ALLF().map(r=>[r[0],r]));fMap.n=myFood.length}return fMap.get(id)};
const fnm=r=>r?(r[{he:2,en:3,ru:4}[lang]]||r[2]):'?';
const fUnits=r=>String(r?.[10]||'').split(',').filter(Boolean).map(s=>{const[u,g]=s.split(':');return{u,g:+g}}).filter(x=>x.g>0);
const fMac=(id,g)=>{const r=FD(id);if(!r)return{k:0,p:0,c:0,f:0,fi:0};const m=g/100;return{k:r[5]*m,p:r[6]*m,c:r[7]*m,f:r[8]*m,fi:r[9]*m}};
const sumMac=L=>L.reduce((a,e)=>{const m=fMac(e.f,e.g);for(const k in a)a[k]+=m[k];return a},{k:0,p:0,c:0,f:0,fi:0});
const fAmt=(id,g)=>{const u=fUnits(FD(id)).find(x=>Math.abs(g/x.g-Math.round(g/x.g*2)/2)<.01&&g/x.g<=12);if(u){const q=g/u.g;return `${num(q,1)} ${T.fU(u.u,q)}`}return `${num(g,0)} ${T.g}`};
const MEALS=['b','l','d','s','post'];
const dayEntries=d=>food[d]||[];
/* body weight for nutrition: latest weigh-in, else what the profile says */
const pKg=()=>bw[0]?.kg||prof?.w||0;
const profOk=()=>!!(prof&&prof.age>0&&prof.h>0&&pKg()>0);
/* training energy for a day, from logged workouts and cardio */
function trainKcal(d){let k=0;const W=hist.filter(w=>dayKey(w.start)===d);
  for(const w of W){const m=Math.min(150,Math.max(15,((w.end||w.start)-w.start)/6e4||w.ex.reduce((a,e)=>a+doneSets(e).length,0)*2.5));k+=m*(pKg()||75)*0.075}
  cardio.filter(x=>dayKey(x.t)===d).forEach(x=>k+=+x.kcal||0);return{k:Math.round(k/10)*10,W}}
const ACTF=[1.2,1.35,1.5,1.7];
function nTarget(d=fDay){if(!profOk())return null;const P=prof,kg=pKg(),bmr=10*kg+6.25*P.h-5*P.age+(P.sex==='f'?-161:5),base=bmr*ACTF[P.act??1],tr=trainKcal(d);
  const adj={cut:.8,keep:1,bulk:1.1}[P.goal||'keep'],k=Math.round((base*adj+tr.k)/10)*10,p=Math.round(kg*(P.goal==='cut'?2.2:P.goal==='bulk'?1.8:1.7));
  const f=Math.round(Math.max(kg*.7,k*.25/9)),c=Math.max(60,Math.round((k-p*4-f*9)/4));
  return{k,p,c,f,fi:Math.round(k/1000*14),bmr:Math.round(bmr),base:Math.round(base*adj/10)*10,tr:tr.k,W:tr.W}}
/* post-workout meal, from what was trained, for how long, and the goal */
const POST=[['whey','banana','dated'],['chk','rice'],['yogp','oats','blue'],['tuna','pita'],['egg','sweet'],['greek','gran','straw'],['cott1','breadw','tomato'],['salmon','potato'],['tofu','quin'],['shake','dated']];
const VEGF=new Set(FOOD.filter(r=>r[1]==='prot').map(r=>r[0]));
function postRec(w,shift=0){const kg=pKg()||75,goal=prof?.goal||'keep',mus=new Set(w.ex.flatMap(e=>MUS[e.name]?MUS[e.name][0]:[]));
  const big=['qd','hm','gl','lt','ub','lb'].filter(m=>mus.has(m)).length+(mus.has('ch')?.5:0),dur=((w.end||w.start)-w.start)/6e4||45;
  const p=Math.min(45,Math.max(25,Math.round(kg*.4/5)*5)),cf={cut:.5,keep:.8,bulk:1.1}[goal]*(big>=2?1.2:big?1:.85)*(dur>70?1.15:1),c=Math.round(kg*cf/5)*5;
  const opts=POST.filter(o=>prof?.diet!=='veg'||!VEGF.has(o[0])||o[0]==='tofu');const o=opts[(shift%opts.length+opts.length)%opts.length];
  const P=FD(o[0]),C=FD(o[1]),X=o[2]?FD(o[2]):null,gx=X?(fUnits(X)[0]?.g||80):0,cx=X?X[7]*gx/100:0;
  const rnd=(r,g,cap)=>{const u=fUnits(r)[0];if(u&&g/u.g>=.75&&g/u.g<=6){const q=Math.min(cap||6,Math.max(1,Math.round(g/u.g*2)/2));if(Math.abs(q*u.g-g)/g<.35||q===cap)return q*u.g}return Math.max(10,Math.round(g/10)*10)};
  let gc=rnd(C,Math.max(0,(c-cx-P[7]*(p/P[6]))/(C[7]/100)),C[1]==='fruit'?2:0);let gp=rnd(P,Math.max(0,(p-C[6]*gc/100)/(P[6]/100)));
  const items=[{f:o[0],g:gp},{f:o[1],g:gc},...(X?[{f:o[2],g:gx}]:[])],m=sumMac(items);
  const why=[big>=2?T.poWhyBig:big>=.5?T.poWhyMid:T.poWhySmall,T.poWhyGoal[goal]];if(dur>70)why.push(T.poWhyLong);
  return{p,c,items,m,why}}
const postDone=(d,w)=>dayEntries(d).some(e=>e.m==='post'&&(!w||e.w===w.id));
function postCard(w,d,where){if(!w)return'';const R=postRec(w,fPostI),done=postDone(d,w);
  if(done)return `<div class="pocard ok"><i class="poic" aria-hidden="true"></i><div><b>${T.poDoneH}</b><span>${T.poDoneP(esc(nm(w.name)))}</span></div></div>`;
  return `<section class="pocard"><div class="poh"><i class="poic" aria-hidden="true"></i><div><span class="eyebrow2">${T.poEy}</span><b>${T.poH}</b><small>${T.poSub(R.p,R.c)}</small></div></div>
  <ul class="pol">${R.items.map(e=>`<li><span>${esc(fnm(FD(e.f)))}</span><em>${fAmt(e.f,e.g)}</em></li>`).join('')}</ul>
  <p class="pom"><bdi>${Math.round(R.m.k)}</bdi> ${T.kcal} · ${T.mP} <bdi>${Math.round(R.m.p)}</bdi>${T.g} · ${T.mC} <bdi>${Math.round(R.m.c)}</bdi>${T.g} · ${T.mF} <bdi>${Math.round(R.m.f)}</bdi>${T.g}</p>
  <p class="powhy">${R.why.join(' ')}</p>
  <div class="row"><button class="pri grow" data-act="poLog" data-w="${esc(w.id)}" data-d="${d}" data-where="${where}">${T.poLog}</button><button class="ghost" data-act="poShuf" data-where="${where}" data-w="${esc(w.id)}">${T.poShuf}</button></div></section>`}
/* daily menu templates: [food, grams]; m marks meat or fish */
const MENU={b:[[['oats',50],['milk1',200],['banana',120],['pb',15]],[['egg',110],['breadw',60],['cott',60],['salad',150]],[['greek',200],['gran',40],['blue',80],['honey',7]],[['omel',120],['pitaw',70],['labne',30],['cucum',100]],[['syrn',150],['yog',150],['straw',100]],[['eggw',132],['egg',55],['tort',60],['avoc',40],['tomato',120]]],
 l:[[['chk',150],['rice',200],['salad',200],['olive',8],'m'],[['beef',120],['pasta',180],['salad',150],'m'],[['salmon',150],['potato',200],['brocc',150],'m'],[['lent',200],['riceb',150],['salad',200],['tahs',20]],[['turk',150],['quin',185],['zucc',200],'m'],[['chick',165],['bulg',180],['salad',200],['tahs',20]]],
 d:[[['tuna',112],['breadw',60],['salad',200],['avoc',50],'m'],[['shaksh',300],['bread',60]],[['egg',110],['cott',100],['breadw',60],['salad',200]],[['tilap',150],['sweet',150],['salad',150],'m'],[['chkth',110],['ptit',160],['salad',150],'m'],[['tofu',150],['riceb',160],['brocc',150]]],
 s:[[['apple',180],['almond',25]],[['yogp',200]],[['rcake',27],['cott',90]],[['banana',120],['pb',16]],[['pbar',60]],[['dated',48],['walnut',15]]]};
const SHARE={b:.25,l:.33,d:.28,s:.14};
const FILL={b:[['breadw',60],['banana',120],['pb',16],['honey',14]],l:[['pitaw',70],['olive',13],['rice',160],['tahs',20]],d:[['breadw',60],['olive',13],['avoc',75],['potato',170]],s:[['banana',120],['almond',25],['dated',48]]};
function menuGen(d){const t=nTarget(d);if(!t)return null;const seed=[...d].reduce((a,c)=>a+c.charCodeAt(0),0),tr=t.W[0];
  fMenu=fMenu&&fMenu.d===d?fMenu:{d,off:{b:0,l:0,d:0,s:0}};
  const slots=tr?['b','l','s','d','post']:['b','l','s','d'],sh=tr?{b:.22,l:.3,s:.1,d:.24,post:.14}:SHARE;
  const out=slots.map(m=>{if(m==='post'){const R=postRec(tr,fPostI);return{m,items:R.items}}
    const L=MENU[m].filter(x=>prof.diet!=='veg'||x.at(-1)!=='m'),tp=L[(seed+fMenu.off[m])%L.length].filter(x=>Array.isArray(x));
    const isP=f=>{const r=FD(f);return r[6]*4/Math.max(1,r[5])>=.35&&r[1]!=='veg'},isV=f=>['veg','fruit','drink'].includes(FD(f)[1])&&FD(f)[5]<100,PI=tp.filter(([f])=>isP(f)),OI=tp.filter(([f])=>!isP(f)&&!isV(f)),VI=tp.filter(([f])=>isV(f)),mac=L2=>sumMac(L2.map(([f,g])=>({f,g})));
    const kT=t.k*sh[m],pT=t.p*sh[m];let sp=1,so=1;
    const vk=mac(VI);for(let i=0;i<3;i++){const po=mac(OI).p*so+vk.p;sp=PI.length?Math.min(2.2,Math.max(.5,(pT-po)/Math.max(1,mac(PI).p))):1;const kp=mac(PI).k*sp+vk.k;so=OI.length?Math.min(2.2,Math.max(.5,(kT-kp)/Math.max(1,mac(OI).k))):1}
    const items=tp.map(([f,g])=>{const u=fUnits(FD(f))[0];let G=g*(isV(f)?1:isP(f)?sp:so);if(u&&G/u.g>=.9&&G/u.g<=4){const q=Math.max(1,Math.round(G/u.g*2)/2);G=q*u.g}else G=Math.max(5,Math.round(G/(G>60?10:5))*(G>60?10:5));return{f,g:G}});
    /* still well short of the meal's share: add a plain side people actually eat */
    for(const [f,g] of (FILL[m]||[])){const gap=kT-sumMac(items).k;if(gap<110)break;if(items.some(x=>x.f===f))continue;const k1=FD(f)[5]*g/100;if(k1>gap+90)continue;items.push({f,g})}
    return{m,items}});
  return{t,meals:out,tot:sumMac(out.flatMap(x=>x.items))}}
/* food search */
const FALIAS={whey:'שייק פרוטאין protein shake протеин',chk:'עוף chicken курица',chkth:'עוף chicken курица',beef:'בשר meat мясо',steak:'בשר meat мясо',oats:'קוואקר דייסה porridge каша',cott:'קוטג cottage творог',cott1:'קוטג cottage творог',breadw:'לחם bread хлеб',rice:'אורז rice рис',egg:'ביצים eggs яйца',yogp:'דנונה פרו יופלה',hummus:'חומוס chickpea',salad:'ירקות vegetables овощи'};
let fIdx=null;const fIndex=()=>{if(fIdx&&fIdx.n===myFood.length)return fIdx;fIdx=ALLF().map(r=>({r,words:[...new Set(nrm([r[2],r[3],r[4],FALIAS[r[0]]||'',T.fcat?.[r[1]]||''].join(' ')).split(' ').filter(Boolean))],name:nrm(fnm(r))}));fIdx.n=myFood.length;return fIdx};
function foodSearch(q){const toks=qTok(q);if(!toks.length)return[];const nq=nrm(q),used={};Object.values(food).flat().forEach(e=>used[e.f]=(used[e.f]||0)+1);
  return fIndex().map(x=>{let sc=0,miss=0;for(const t of toks){const b=tokScore(t,x.words);b?sc+=b:miss++}if(miss)return null;if(x.name.startsWith(nq))sc+=15;return{r:x.r,sc:sc+Math.min(4,used[x.r[0]]||0)}}).filter(Boolean).sort((a,b)=>b.sc-a.sc).slice(0,30).map(x=>x.r)}
let fVoc=null;function foodComplete(q){if(!fVoc||fVoc.l!==lang||fVoc.n!==myFood.length){fVoc=vocOf(ALLF().map(fnm));fVoc.l=lang;fVoc.n=myFood.length}return completeFrom(q,fVoc)}
/* ---------- profile tab ---------- */
const kcalRing=(v,t)=>{const C=2*Math.PI*52,f=t?Math.min(1,v/t):0,over=t&&v>t*1.05;
  return `<svg class="kring${over?' over':''}" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="52" class="krt"/><circle cx="64" cy="64" r="52" class="krb" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C*(1-Math.max(.001,f))).toFixed(1)}"/></svg>`};
const mbar=(l,v,t,cls)=>`<div class="mbar ${cls}"><div><span>${l}</span><b><bdi>${Math.round(v)}</bdi><small> / <bdi>${t}</bdi> ${T.g}</small></b></div><i><em style="width:${Math.round(Math.min(1,t?v/t:0)*100)}%"></em></i></div>`;
/* Phase 3B step 7: Profile tiles (body weight, eaten today), one settings list using the existing handlers, and sync and
   backup status. Nothing here stores anything new: values come from bw, the food log, settings and the sync state. */
function meTiles(){const k=pKg(),now=Date.now();
  let bwT;if(bw[0]){const ref=bw.find(x=>x.t<=now-21*DAY)||bw.at(-1),d=ref!==bw[0]?bw[0].kg-ref.kg:null,L=bw.slice(0,12).reverse();
    let sp='';if(L.length>1){const ys=L.map(x=>x.kg),lo=Math.min(...ys),hi=Math.max(...ys),r=hi-lo||1;sp=`<svg class="mesp" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d="M${L.map((x,i)=>`${(i/(L.length-1)*100).toFixed(1)},${(21-(x.kg-lo)/r*18).toFixed(1)}`).join(' L')}" vector-effect="non-scaling-stroke"/></svg>`}
    bwT=`<button class="hx-card metile" data-act="navGo" data-go="bw"><small>${T.meBw}</small><b><bdi>${nW(bw[0].kg,1)}</bdi> <i>${T.kg}</i></b>${d!=null&&Math.abs(d)>=.05?`<em><bdi dir="ltr">${d>0?'+':'−'}${nW(Math.abs(d),1)}</bdi> ${T.kg} · ${T.meSince(esc(fmtS(ref.t)))}</em>`:`<em>${esc(fmtS(bw[0].t))}</em>`}${sp}</button>`}
  else bwT=`<button class="hx-card metile" data-act="navGo" data-go="bw"><small>${T.meBw}</small><b>${k?`<bdi>${nW(k,1)}</bdi> <i>${T.kg}</i>`:'–'}</b><em>${T.meBwAdd}</em></button>`;
  let nuT='';if(profOk()){const t=nTarget(),S=sumMac(dayEntries(dayKey(now))),f=Math.min(1,t.k?S.k/t.k:0);
    nuT=`<button class="hx-card metile" data-act="navGo" data-go="nutri"><small>${T.meEat}</small><b><bdi>${num(Math.round(S.k),0)}</bdi></b><em>${T.kcalOf(t.k)}</em><span class="mebar" aria-hidden="true"><i style="width:${(f*100).toFixed(0)}%"></i></span><em>${T.meProt(Math.round(S.p),t.p)}</em></button>`}
  else nuT=`<button class="hx-card metile" data-act="profEdit"><small>${T.meEat}</small><b>–</b><em>${T.meSetH}</em></button>`;
  return `<div class="metiles">${bwT}${nuT}</div>`}
function meSet(){const row=(l,c,id='')=>`<div class="mesr"${id?` id="${id}"`:''}><span class="mesl">${l}</span>${c}</div>`,go=(k,l,v='')=>`<button class="mesr mesb" data-act="${k==='rem'?'reminders':'navGo'}"${k==='rem'?'':` data-go="${k}"`}><span class="mesl">${l}</span>${v?`<small>${v}</small>`:''}<i class="lchev" aria-hidden="true"></i></button>`;
  const lastBk=ls.get('gym.lastBk',0);
  const sync=!syOK()?`<span><b>${T.meSyLocal}</b><small>${lastBk?T.bkLast(esc(fmtD(lastBk))):T.bkNever}</small></span>`:sy.uid?`<span><b>${T.meSyOn}</b><small id="mesyst">${syStatus()}</small></span>`:`<span><b>${T.meSyLocal}</b><small>${lastBk?T.bkLast(esc(fmtD(lastBk))):T.bkNever}</small></span>`;
  return `<h3 id="mesh">${T.settings}</h3><div class="hx-card meset">
   ${row(T.unitL,`<div class="seg mesg" role="group" aria-label="${T.unitL}">${['kg','lb'].map(u=>`<button id="mu-${u}" data-act="setUnit" data-u="${u}" aria-pressed="${(isLb()?'lb':'kg')===u}">${u==='kg'?TX[lang].kg:'lbs'}</button>`).join('')}</div>`)}
   ${row(T.language,`<div class="seg mesg" role="group" aria-label="${T.language}">${LANGS.map(l=>`<button id="ml-${l.k}" data-act="setLang" data-l="${l.k}" aria-pressed="${lang===l.k}" lang="${l.k}">${l.n}</button>`).join('')}</div>`,'mesl-lang')}
   ${row(T.thH,`<div class="seg mesg" role="group" aria-label="${T.thH}">${['light','dark','auto'].map(k=>`<button id="mt-${k}" data-act="setTheme" data-v="${k}" aria-pressed="${theme===k}">${T.th[k]}</button>`).join('')}</div>`)}
   ${row(`<label for="mRest">${T.defRest}</label>`,`<select id="mRest" data-in="sRest">${RESTS.map(x=>`<option value="${x}" ${x===st.rest?'selected':''}>${clock(x*1e3)}</option>`).join('')}</select>`)}
   ${go('rem',T.remH)}${go('settings',T.meAll,T.meAllP)}</div>
  <section class="hx-card mesync${sy.uid?' on':''}" aria-labelledby="mesyh"><h3 id="mesyh" class="vh">${T.meSyH}</h3><i class="sycl" aria-hidden="true"></i>${sync}
   <div class="mesyb">${syOK()&&!sy.uid?`<button class="hx-btn hx-btn--secondary sm" data-act="syOpen">${T.syIn}</button>`:sy.uid?`<button class="hx-btn hx-btn--secondary sm" data-act="syNow">${T.syNowB}</button>`:''}<button class="hx-btn hx-btn--secondary sm" data-act="bkFile">${T.meBk}</button></div></section>`}
function viewMe(){const n=hist.length,stk=streak(),kg=pKg(),P=prof||{};
  const init=(P.name||'').trim().slice(0,1).toUpperCase();
  let h=`<h2>${T.meH}</h2>
  <section class="pfhead"><div class="pfav${init?'':' e'}" aria-hidden="true">${init?esc(init):''}</div><div class="pfn"><b>${esc(P.name||T.meNoName)}</b><span>${T.meStats(n,stk)}${kg?` · <bdi>${nW(kg,1)}</bdi> ${T.kg}`:''}</span></div><button class="ghost sm" data-act="profEdit">${profOk()?T.meEdit:T.meSet}</button></section>`;
  h+=meTiles()+meSet();
  if(!profOk())return h+`<section class="pfsetup"><div><span class="eyebrow2">${T.nuH}</span><h3>${T.meSetH}</h3><p>${T.meSetP}</p></div><button class="pri" data-act="profEdit">${T.meSetBtn}</button></section>${meLinks()}`;
  const t=nTarget(),E=dayEntries(fDay),S=sumMac(E),isToday=fDay===dayKey(Date.now()),W=t.W,left=t.k-Math.round(S.k);
  h+=`<h3 id="nuh">${T.nuH}</h3><div class="seg goalseg" role="group" aria-label="${T.goalH}">${['cut','keep','bulk'].map(g=>`<button data-act="profGoal" data-v="${g}" aria-pressed="${P.goal===g}"><b>${T.goal3[g]}</b></button>`).join('')}</div>
  <section class="nuday"><div class="nudn"><button class="icon" data-act="fDay" data-v="-1" aria-label="${T.prevDay}">‹</button><button class="nucal" data-act="fCal" aria-label="${T.calOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg><b>${isToday?T.todayW:esc(fmtD(keyT(fDay)))}</b></button><button class="icon" data-act="fDay" data-v="1" aria-label="${T.nextDay}" ${isToday?'disabled':''}>›</button></div>
   <div class="nutop"><div class="kwrap">${kcalRing(S.k,t.k)}<div class="kin"><b><bdi>${Math.round(S.k)}</bdi></b><span>${T.kcalOf(t.k)}</span></div></div>
    <div class="nuside"><p class="kleft ${left<0?'over':''}">${left>=0?T.kLeft(left):T.kOver(-left)}</p>
     ${t.tr?`<p class="trb"><i aria-hidden="true"></i>${T.trDay(t.tr)}</p>`:`<p class="trb rest">${T.restDayN}</p>`}
     ${mbar(T.mProt,S.p,t.p,'p')}${mbar(T.mCarb,S.c,t.c,'c')}${mbar(T.mFat,S.f,t.f,'f')}</div></div>
   <p class="nuhow">${T.nuHow(t.base,t.tr)} <button class="linkb" data-act="nuWhy">${T.nuWhyB}</button></p></section>
  ${W.length?postCard(W.reduce((a,b)=>b.start>a.start?b:a),fDay,'me'):''}
  <div class="meals">${MEALS.filter(m=>m!=='post'||W.length||E.some(e=>e.m==='post')).map(m=>{const L=E.filter(e=>e.m===m),k=sumMac(L).k;
    return `<section class="meal"><header><b>${T.meal[m]}</b>${m==='post'&&L.some(e=>e.w)?`<em class="syn">${T.synced}</em>`:''}<small><bdi>${Math.round(k)}</bdi> ${T.kcal}</small></header>
    ${L.length?`<ul>${L.map(e=>{const r=FD(e.f),mm=fMac(e.f,e.g);return `<li><button data-act="fEdit" data-id="${esc(e.id)}"><span><b>${esc(fnm(r))}</b><small>${fAmt(e.f,e.g)} · ${T.mP} <bdi>${Math.round(mm.p)}</bdi> · ${T.mC} <bdi>${Math.round(mm.c)}</bdi> · ${T.mF} <bdi>${Math.round(mm.f)}</bdi></small></span><em><bdi>${Math.round(mm.k)}</bdi></em></button></li>`}).join('')}</ul>`:''}
    <button class="madd" data-act="fAdd" data-m="${m}">${T.fAddTo}</button></section>`}).join('')}</div>
  <div class="row nubtns"><button class="pri grow" data-act="fMenu">${T.menuBtn}</button><button class="ghost" data-act="fMine">${T.myFoodBtn}</button></div>
  <p class="note">${T.nuNote}</p>`;
  return h+meLinks()}
const meLinks=()=>`<h3>${T.meMore}</h3><div class="nvgrp melinks">${[['hist',T.hist,T.nvSub.hist],['ach',T.achH||T.stats,T.nvSub.stats],['ms',T.msH||'',''],['ph',T.phH||'','']].filter(x=>x[1]).map(([k,l,s])=>`<button class="nvrow" data-act="navGo" data-go="${k}"><i class="nvic">${nIco(k)}</i><span><b>${l}</b>${s?`<small>${s}</small>`:''}</span><i class="lchev" aria-hidden="true"></i></button>`).join('')}</div>`;
/* profile sheet */
let pfD=null;
function openProf(){pfD={name:'',sex:'m',age:'',h:'',w:pKg()||'',act:1,goal:'keep',diet:'all',...(prof||{})};if(!pfD.w)pfD.w=pKg()||'';pfD.w=wS(pfD.w);pfSheet()}
function pfSheet(){const d=pfD,inp=(id,l,v,u,mode='numeric')=>`<label class="pfi"><span>${l}</span><span class="pfiw"><input id="pf-${id}" data-in="pf" data-f="${id}" inputmode="${mode}" value="${esc(v??'')}" ${id==='name'?'autocomplete="nickname"':''}>${u?`<em>${u}</em>`:''}</span></label>`;
  openM(`<div class="row"><h2 class="grow">${T.pfH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.pfP}</p>
  ${inp('name',T.pfName,d.name,'','text')}
  <span class="fl">${T.pfSex}</span><div class="seg">${['m','f'].map(s=>`<button data-act="pfSet" data-f="sex" data-v="${s}" aria-pressed="${d.sex===s}">${T.sex[s]}</button>`).join('')}</div>
  <div class="pfrow">${inp('age',T.pfAge,d.age,T.yrs)}${inp('h',T.pfH2,d.h,T.cm)}${inp('w',T.pfW,d.w,T.kg,'decimal')}</div>
  <span class="fl">${T.pfAct}</span><div class="cwopts">${T.actL.map((a,i)=>`<button class="cwopt" data-act="pfSet" data-f="act" data-v="${i}" aria-pressed="${d.act===i}"><b>${a[0]}</b><small>${a[1]}</small></button>`).join('')}</div>
  <span class="fl">${T.goalH}</span><div class="cwopts">${['cut','keep','bulk'].map(g=>`<button class="cwopt" data-act="pfSet" data-f="goal" data-v="${g}" aria-pressed="${d.goal===g}"><b>${T.goal3[g]}</b><small>${T.goalP[g]}</small></button>`).join('')}</div>
  <span class="fl">${T.pfDiet}</span><div class="seg">${['all','veg'].map(g=>`<button data-act="pfSet" data-f="diet" data-v="${g}" aria-pressed="${d.diet===g}">${T.diet[g]}</button>`).join('')}</div>
  <p class="note err" id="pfmsg" aria-live="polite"></p><button class="pri" data-act="pfSave">${T.pfSave}</button>`)}
/* food search and amount sheets */
let fCtx={m:'b',q:'',cat:''};
function openFood(m){fCtx={m:MEALS.includes(m)?m:'b',q:'',cat:''};openM(`<div class="row"><h2 class="grow">${T.fAddH(T.meal[fCtx.m])}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="xsin"><i class="xsic" aria-hidden="true"></i><input type="search" id="fq" data-in="fq" placeholder="${T.fPh}" aria-label="${T.fPh}" autocomplete="off" enterkeyhint="search"></div>
  <div id="fres">${fRes()}</div><button class="ghost fmine" data-act="fMine">${T.myFoodBtn}</button>`);setTimeout(()=>$('fq')?.focus(),60)}
function fRes(){const q=fCtx.q,row=r=>{const u=fUnits(r)[0];return `<button class="fdrow" data-act="fPick" data-f="${esc(r[0])}"><span><b>${hl(fnm(r),q)}</b><small>${u?`${T.fU(u.u,1)} · <bdi>${Math.round(r[5]*u.g/100)}</bdi> ${T.kcal}`:`100 ${T.g} · <bdi>${r[5]}</bdi> ${T.kcal}`}</small></span><em>${T.mP} <bdi>${num(r[6],0)}</bdi> · ${T.mC} <bdi>${num(r[7],0)}</bdi> · ${T.mF} <bdi>${num(r[8],0)}</bdi><small>${T.per100}</small></em></button>`};
  if(q.trim()){const R=foodSearch(q),C=foodComplete(q);
    return `${C.length?`<div class="xcomp"><span>${T.xsComp}</span>${C.map(w=>`<button data-act="fWord" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>`:''}${R.length?`<div class="flist">${R.map(row).join('')}</div>`:`<p class="sub">${T.fNone}</p>`}`}
  const rec=[...new Set(Object.keys(food).sort().reverse().flatMap(k=>food[k].map(e=>e.f)))].filter(FD).slice(0,8);
  const cats=[...FOOD_CAT,...(myFood.length?['mine']:[])],cat=fCtx.cat;
  return `<div class="chips fcats">${cats.map(c=>`<button data-act="fCat" data-c="${c}" aria-pressed="${cat===c}">${T.fcat[c]}</button>`).join('')}</div>
  ${cat?`<div class="flist">${(cat==='mine'?myFood:FOOD.filter(r=>r[1]===cat)).map(row).join('')}</div>`:rec.length?`<h3 class="coh3">${T.recent}</h3><div class="flist">${rec.map(id=>row(FD(id))).join('')}</div>`:`<p class="sub">${T.fStart}</p>`}`}
let fAm=null;
function openAmt(f,edit){const r=FD(f);if(!r)return;const e=edit?dayEntries(fDay).find(x=>x.id===edit):null,U=fUnits(r);
  fAm={f,id:edit||null,m:e?.m||fCtx.m,u:e?(U.find(u=>Math.abs(e.g/u.g-Math.round(e.g/u.g*2)/2)<.01)?.u||'g'):(U[0]?.u||'g')};
  const u=U.find(x=>x.u===fAm.u);fAm.q=e?(u?e.g/u.g:e.g):(u?1:100);amtSheet()}
function amtSheet(){const r=FD(fAm.f),U=fUnits(r),u=U.find(x=>x.u===fAm.u),g=u?fAm.q*u.g:fAm.q,m=fMac(fAm.f,g);
  openM(`<div class="row"><h2 class="grow">${esc(fnm(r))}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <p class="sub">${T.per100}: <bdi>${r[5]}</bdi> ${T.kcal} · ${T.mP} <bdi>${num(r[6],1)}</bdi> · ${T.mC} <bdi>${num(r[7],1)}</bdi> · ${T.mF} <bdi>${num(r[8],1)}</bdi> · ${T.mFi} <bdi>${num(r[9],1)}</bdi></p>
  <span class="fl">${T.fHow}</span><div class="seg wrap">${[...U.map(x=>[x.u,`${T.fU(x.u,1)} (${x.g} ${T.g})`]),['g',T.grams]].map(([k,l])=>`<button data-act="amU" data-u="${k}" aria-pressed="${fAm.u===k}">${l}</button>`).join('')}</div>
  <div class="amq"><button class="icon big" data-act="amStep" data-v="-1" aria-label="−">−</button><label class="vh" for="amv">${T.fQty}</label><input id="amv" data-in="amv" inputmode="decimal" value="${num(fAm.q,u?1:0)}"><span>${u?T.fU(u.u,fAm.q):T.g}</span><button class="icon big" data-act="amStep" data-v="1" aria-label="+">+</button></div>
  <div class="chips amquick">${(u?[.5,1,1.5,2,3]:[50,100,150,200,300]).map(v=>`<button data-act="amSet" data-v="${v}" aria-pressed="${fAm.q===v}">${num(v,1)}</button>`).join('')}</div>
  <div class="ammac" id="ammac">${amMac(m,g)}</div>
  <span class="fl">${T.fMeal}</span><div class="seg wrap">${MEALS.map(k=>`<button data-act="amM" data-v="${k}" aria-pressed="${fAm.m===k}">${T.meal[k]}</button>`).join('')}</div>
  <div class="row">${fAm.id?`<button class="ghost danger" data-act="amDel">${T.del}</button>`:''}<button class="pri grow" data-act="amSave">${fAm.id?T.save:T.fAddBtn}</button></div>`)}
const amMac=(m,g)=>`<div><b><bdi>${Math.round(m.k)}</bdi></b><span>${T.kcal}</span></div><div><b><bdi>${num(m.p,1)}</bdi></b><span>${T.mProt}</span></div><div><b><bdi>${num(m.c,1)}</bdi></b><span>${T.mCarb}</span></div><div><b><bdi>${num(m.f,1)}</bdi></b><span>${T.mFat}</span></div><small>${num(g,0)} ${T.g}</small>`;
const amG=()=>{const u=fUnits(FD(fAm.f)).find(x=>x.u===fAm.u);return Math.round((u?fAm.q*u.g:fAm.q)*10)/10};
let fCalM=null;
function openFCal(){const y=fCalM.getFullYear(),m=fCalM.getMonth(),first=lang==='ru'?1:0,lead=(new Date(y,m,1).getDay()-first+7)%7,n=new Date(y,m+1,0).getDate(),
  now=new Date(),todayK=dayKey(now),wk=new Set(hist.map(w=>dayKey(w.start))),canNext=y<now.getFullYear()||(y===now.getFullYear()&&m<now.getMonth());
  const cells=[];for(let i=0;i<lead;i++)cells.push('<span></span>');
  for(let d=1;d<=n;d++){const t=new Date(y,m,d,12).getTime(),k=dayKey(t),fut=t>now.getTime()+DAY/2&&k!==todayK,has=(food[k]||[]).length,kc=has?Math.round(sumMac(dayEntries(k)).k):0;
    cells.push(`<button data-act="fCalPick" data-k="${k}" ${fut?'disabled':''} class="${k===fDay?'sel':''} ${k===todayK?'tdy':''} ${wk.has(k)?'wk':''}" aria-label="${esc(fmtD(t))}${has?` · ${kc} ${T.kcal}`:''}" aria-pressed="${k===fDay}"><b>${d}</b>${has?'<i></i>':''}</button>`)}
  openM(`<div class="row"><h2 class="grow">${T.calH}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  <div class="fcal"><div class="fcalh"><button class="icon" data-act="fCalM" data-v="-1" aria-label="${T.calPrev}">‹</button><b>${esc(new Date(y,m,15).toLocaleDateString(loc(),{month:'long',year:'numeric'}))}</b><button class="icon" data-act="fCalM" data-v="1" aria-label="${T.calNext}" ${canNext?'':'disabled'}>›</button></div>
  <div class="fcalw">${[0,1,2,3,4,5,6].map(i=>`<span>${esc(dayName((i+first)%7).replace(/^יום\s*/,''))}</span>`).join('')}</div>
  <div class="fcalg">${cells.join('')}</div>
  <div class="fcall"><span><i class="lf"></i>${T.calFood}</span><span><i class="lw"></i>${T.calWk}</span></div></div>
  <button class="ghost wide1" data-act="fCalToday">${T.calToday}</button>`)}
function openMenu(){const M=menuGen(fDay);if(!M)return openProf();
  openM(`<div class="row"><h2 class="grow">${T.menuH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.menuP(T.goal3[prof.goal||'keep'],M.t.k)}</p>
  <div class="mtot"><span><b><bdi>${Math.round(M.tot.k)}</bdi></b> ${T.kcal}</span><span>${T.mProt} <b><bdi>${Math.round(M.tot.p)}</bdi></b>${T.g}</span><span>${T.mCarb} <b><bdi>${Math.round(M.tot.c)}</bdi></b>${T.g}</span><span>${T.mFat} <b><bdi>${Math.round(M.tot.f)}</bdi></b>${T.g}</span></div>
  ${M.meals.map(x=>{const s=sumMac(x.items);return `<section class="mmeal"><header><b>${T.meal[x.m]}</b><small><bdi>${Math.round(s.k)}</bdi> ${T.kcal} · ${T.mP} <bdi>${Math.round(s.p)}</bdi>${T.g}</small>${x.m==='post'?'':`<button class="icon swap" data-act="mnShuf" data-m="${x.m}" aria-label="${T.poShuf}"></button>`}</header>
   <ul>${x.items.map(e=>`<li><span>${esc(fnm(FD(e.f)))}</span><em>${fAmt(e.f,e.g)}</em></li>`).join('')}</ul><button class="ghost sm" data-act="mnAdd" data-m="${x.m}">${T.mnAdd}</button></section>`}).join('')}
  <button class="pri" data-act="mnAll">${T.mnAll}</button><p class="note">${T.menuNote}</p>`)}
function openMine(){openM(`<div class="row"><h2 class="grow">${T.myFoodH}</h2><button class="ghost" data-act="close">${T.close}</button></div><p class="sub">${T.myFoodP}</p>
  <label class="pfi"><span>${T.myName}</span><span class="pfiw"><input id="mf-n" autocomplete="off"></span></label>
  <div class="pfrow">${[['k',T.kcal],['p',T.mProt],['c',T.mCarb],['f',T.mFat]].map(([k,l])=>`<label class="pfi"><span>${l}</span><span class="pfiw"><input id="mf-${k}" inputmode="decimal"></span></label>`).join('')}</div>
  <label class="pfi"><span>${T.myUnit}</span><span class="pfiw"><input id="mf-u" inputmode="decimal" placeholder="—"><em>${T.g}</em></span></label>
  <p class="note err" id="mfmsg" aria-live="polite"></p><button class="pri" data-act="mfSave">${T.save}</button>
  ${myFood.length?`<h3>${T.myList}</h3><div class="flist">${myFood.map(r=>`<div class="fdrow"><span><b>${esc(r[2])}</b><small><bdi>${r[5]}</bdi> ${T.kcal} / 100 ${T.g}</small></span><button class="icon" data-act="mfDel" data-id="${esc(r[0])}" aria-label="${T.del}">✕</button></div>`).join('')}</div>`:''}`)}
const addEntries=(d,L,w)=>{food[d]=[...dayEntries(d),...L.map(x=>({id:uid(),f:x.f,g:x.g,m:x.m,t:Date.now(),...(w?{w}:{})}))];saveFood()};
const reMe=()=>{if(tab==='me')renderKeep()};
const ME_ACT={
  profEdit:()=>openProf(),
  pfSet:d=>{pfD[d.f]=d.f==='act'?+d.v:d.v;const y=$('mp').scrollTop;pfSheet();$('mp').scrollTop=y},
  pfSave:()=>{const d=pfD,a=+d.age,h=+String(d.h).replace(',','.'),w=wK(+String(d.w).replace(',','.'));
    if(!(a>=12&&a<=100)||!(h>=120&&h<=230)||!(w>=30&&w<=300)){$('pfmsg').textContent=T.pfBad;return}
    prof={name:String(d.name||'').trim().slice(0,40),sex:d.sex==='f'?'f':'m',age:Math.round(a),h:Math.round(h),w:rKg(w),act:Math.min(3,Math.max(0,+d.act||0)),goal:['cut','keep','bulk'].includes(d.goal)?d.goal:'keep',diet:d.diet==='veg'?'veg':'all'};saveProf();
    if(Math.abs((bw[0]?.kg||0)-prof.w)>.05){const today=bw.find(x=>dayKey(x.t)===dayKey(Date.now()));put('b',{id:today?.id||uid(),t:Date.now(),kg:prof.w}).then(render)}
    closeM();render();toast(T.pfSaved)},
  profGoal:d=>{if(!prof)return;prof.goal=d.v;saveProf();renderKeep();toast(T.goalSet(T.goal3[d.v]))},
  fDay:d=>{const t=keyT(fDay)+(+d.v)*DAY;if(t>Date.now()+DAY/2)return;fDay=dayKey(t);render()},
  fCal:()=>{fCalM=new Date(keyT(fDay));fCalM.setDate(1);openFCal()},
  fCalM:d=>{fCalM.setMonth(fCalM.getMonth()+(+d.v));openFCal()},
  fCalPick:d=>{fDay=d.k;closeM();render()},
  fCalToday:()=>{fDay=dayKey(Date.now());closeM();render()},
  nuWhy:()=>{const t=nTarget();openM(`<div class="row"><h2 class="grow">${T.nuWhyH}</h2><button class="ghost" data-act="close">${T.close}</button></div><ol class="nuwl">${T.nuWhyL(t,prof,pKg()).map(x=>`<li>${x}</li>`).join('')}</ol><p class="note">${T.nuNote}</p>`)},
  fAdd:d=>openFood(d.m),
  fCat:d=>{fCtx.cat=fCtx.cat===d.c?'':d.c;$('fres').innerHTML=fRes()},
  fWord:d=>{const i=$('fq');i.value=i.value.replace(/\S+$/,'')+d.w+' ';fCtx.q=i.value;i.focus();$('fres').innerHTML=fRes()},
  fPick:d=>openAmt(d.f),
  fEdit:d=>{const e=dayEntries(fDay).find(x=>x.id===d.id);if(e){fCtx.m=e.m;openAmt(e.f,e.id)}},
  amU:d=>{const U=fUnits(FD(fAm.f)),g=amG(),u=U.find(x=>x.u===d.u);fAm.u=d.u;fAm.q=u?Math.max(.5,Math.round(g/u.g*2)/2):Math.round(g);amtSheet()},
  amStep:d=>{const u=fAm.u!=='g',s=u?.5:10;fAm.q=Math.max(s,Math.round((fAm.q+(+d.v)*s)/s)*s);amtSheet()},
  amSet:d=>{fAm.q=+d.v;amtSheet()},
  amM:d=>{fAm.m=d.v;amtSheet()},
  amSave:()=>{const g=amG();if(!(g>0&&g<5000))return toast(T.fBad);const L=dayEntries(fDay);
    if(fAm.id){const e=L.find(x=>x.id===fAm.id);if(e){e.g=g;e.m=fAm.m}food[fDay]=L;saveFood()}else addEntries(fDay,[{f:fAm.f,g,m:fAm.m}]);closeM();if(tab!=='me')goTab('me');else render();toast(fAm.id?T.fSaved:T.fAdded(esc(fnm(FD(fAm.f)))))},
  amDel:()=>{const L=dayEntries(fDay),e=L.find(x=>x.id===fAm.id);if(!e)return;food[fDay]=L.filter(x=>x!==e);saveFood();closeM();render();toast(T.fDeleted,()=>{food[fDay]=[...dayEntries(fDay),e];saveFood();render()})},
  poLog:d=>{const w=hist.find(x=>x.id===d.w);if(!w)return;const R=postRec(w,fPostI);addEntries(d.d,R.items.map(x=>({...x,m:'post'})),w.id);fPostI=0;
    if(d.where==='fin'){const c=document.querySelector('.pocard');if(c)c.outerHTML=postCard(w,d.d,'fin')}else render();toast(T.poLogged)},
  poShuf:d=>{fPostI++;const w=hist.find(x=>x.id===d.w);const c=document.querySelector(`.pocard`);if(w&&c)c.outerHTML=postCard(w,d.where==='fin'?dayKey(w.start):fDay,d.where)},
  fMenu:()=>openMenu(),
  mnShuf:d=>{fMenu.off[d.m]++;const y=$('mp').scrollTop;openMenu();$('mp').scrollTop=y},
  mnAdd:d=>{const M=menuGen(fDay),x=M.meals.find(y=>y.m===d.m);if(!x)return;addEntries(fDay,x.items.map(e=>({...e,m:x.m})),x.m==='post'?M.t.W[0]?.id:null);toast(T.mnAdded(T.meal[x.m]));render()},
  mnAll:()=>{const M=menuGen(fDay);M.meals.forEach(x=>addEntries(fDay,x.items.map(e=>({...e,m:x.m})),x.m==='post'?M.t.W[0]?.id:null));closeM();render();toast(T.mnAllDone)},
  fMine:()=>openMine(),
  mfSave:()=>{const v=k=>+String($('mf-'+k).value||'').replace(',','.'),n=$('mf-n').value.trim().slice(0,60),[k,p,c,f]=['k','p','c','f'].map(v),u=v('u');
    if(!n||!(k>=0&&k<=900)||[p,c,f].some(x=>!(x>=0&&x<=100))||p+c+f>100.5){$('mfmsg').textContent=T.myBad;return}
    myFood.push(['u'+uid(),'mine',n,n,n,Math.round(k),p,c,f,0,u>0?`srv:${Math.round(u)}`:'']);saveMy();fIdx=null;toast(T.mySaved);openMine()},
  mfDel:d=>{myFood=myFood.filter(r=>r[0]!==d.id);saveMy();fIdx=null;openMine()}};
const ME_IN={
  libQ:el=>{libQ=el.value;const b=el.parentNode.querySelector('.xsx');if(!!libQ!==!!b){render();const i=$('lq');i?.focus();try{i.setSelectionRange(i.value.length,i.value.length)}catch{}}else $('xsres').innerHTML=libRes()},
  fq:el=>{fCtx.q=el.value;$('fres').innerHTML=fRes()},
  pf:el=>{pfD[el.dataset.f]=el.value},
  amv:el=>{const v=+el.value.replace(',','.');if(v>0){fAm.q=v;const g=amG();$('ammac').innerHTML=amMac(fMac(fAm.f,g),g)}}};

/* ---------- backup: everything, with strict checks on restore ---------- */
const bkMark=()=>{ls.set('gym.lastBk',Date.now());const e=document.querySelector('.bklast');if(e)e.textContent=T.bkLast(fmtD(Date.now()))};
const bkData=()=>JSON.stringify({app:'gym-log',v:2,made:Date.now(),hist:lsBad()&&cur&&nSets(cur)?merge(byStart,hist,[curRec()]):hist,routines,bw,settings:st,program:prog,lang,meas:ms,cardio,stretch:stLog});
const isNum=(x,a,b)=>typeof x==='number'&&isFinite(x)&&x>=a&&x<=b;
function cleanSettings(o){const out={};if(!o||typeof o!=='object')return out;
  if(RESTS.includes(o.rest))out.rest=o.rest;if([20,15,10].includes(o.bar))out.bar=o.bar;
  for(const k of['prog','tSound','tVib','tNotif','tLock'])if(typeof o[k]==='boolean')out[k]=o[k];
  if(Array.isArray(o.range)&&RANGES.some(r=>r.join()===o.range.join()))out.range=o.range.slice();
  for(const k of['dlW','dlOff','dlSnz'])if(isNum(o[k],0,Date.now()+60*DAY))out[k]=o[k];
  if(typeof o.remT==='string'&&/^\d{2}:\d{2}$/.test(o.remT))out.remT=o.remT;
  if(o.restBy&&typeof o.restBy==='object'){out.restBy={};for(const[k,v]of Object.entries(o.restBy).slice(0,200))if(RESTS.includes(v))out.restBy[String(k).slice(0,80)]=v}
  if(o.vid&&typeof o.vid==='object'){out.vid={};for(const[k,v]of Object.entries(o.vid).slice(0,200)){const id=ytId(v);if(id)out.vid[String(k).slice(0,80)]=id}}
  if(o.plan&&typeof o.plan==='object'){out.plan={};for(let d=0;d<7;d++)out.plan[d]=(Array.isArray(o.plan[d])?o.plan[d]:[]).filter(g=>LIB[g]).slice(0,6)}
  return out}
function cleanProg(p){if(!p||typeof p!=='object'||!isNum(p.lvl,0,2)||!isNum(p.goal,0,2)||!T.splitN[p.split]||!Array.isArray(p.days))return null;
  const ex=new Set(ALL_EX()),item=x=>x&&ex.has(x.n)&&RECH[x.k]&&isNum(x.s,1,10)&&/^\d{1,2}(-\d{1,2})?$/.test(String(x.r))&&isNum(x.rest,15,600)?{n:x.n,k:x.k,c:x.c?1:0,s:x.s,r:String(x.r),rest:x.rest}:null;
  const days=p.days.slice(0,7).map(d=>d&&isNum(d.dow,0,6)&&TPL[d.t]&&Array.isArray(d.A)&&Array.isArray(d.B)?{dow:d.dow,t:d.t,A:d.A.slice(0,12).map(item).filter(Boolean),B:d.B.slice(0,12).map(item).filter(Boolean)}:null).filter(d=>d&&d.A.length&&d.B.length);
  return days.length?{lvl:p.lvl,goal:p.goal,split:p.split,days,created:isNum(p.created,0,Date.now()+DAY)?p.created:Date.now()}:null}
function restoreExtra(o){let n=0;{const add=cleanSt(o.stretch).filter(x=>!stLog.some(y=>y.id===x.id));if(add.length){stLog.push(...add);saveSt2();n++}}{const add=cleanCd(o.cardio).filter(x=>!cardio.some(y=>y.id===x.id));if(add.length){cardio.push(...add);saveCd();n++}}if(Array.isArray(o.meas)){const add=o.meas.slice(0,2000).map(x=>{if(!x||!x.id||!isNum(+x.t,0,Date.now()+DAY)||!x.v||typeof x.v!=='object')return null;const v={};for(const k of MSK){const c=+x.v[k];if(isNum(c,MSR[k][0],MSR[k][1]))v[k]=Math.round(c*10)/10}return Object.keys(v).length?{id:String(x.id).slice(0,40),t:+x.t,v}:null}).filter(x=>x&&!ms.some(m=>m.id===x.id));if(add.length){ms.push(...add);saveMs();n++}}const c=cleanSettings(o.settings);if(Object.keys(c).length){Object.assign(st,c);saveSt();n++}
  const pg=cleanProg(o.program);if(pg&&o.program.dl===false)pg.dl=false;if(pg&&(!prog||!(pg.created<(prog.created||0)))){prog=pg;saveProg();n++}
  if(LANGS.some(l=>l.k===o.lang)&&o.lang!==lang){lang=o.lang;ls.set('gym.lang',lang);applyLang()}
  return n}
/* ---------- Phase 4A: backup import. The whole file is checked first; nothing is written unless it passes. ----------
   Formats: v1 {app,v:1,hist,routines} and v2 (adds bw, settings, program, lang, meas, cardio, stretch); no v means v1.
   Workouts are matched by id (saved workouts cannot be edited, so one id has different copies only when a backup was
   made during the workout). For the same id: identical -> already here; the backup copy contains every completed set of
   this device's copy and more -> the fuller copy replaces it (with its notes); same sets -> the backup's notes are taken
   only when they extend this device's notes, else kept; this device's copy contains the backup's -> kept; neither
   contains the other -> kept as on this device and reported, never duplicated. A workout with another id but the same
   start is the same workout when its sets match, otherwise ambiguous and not added. The open workout's recovery copy
   (Phase 2.1) restores as before; finishing replaces it under the same id. */
const BK_MAX=10e6,BK_LIM={hist:20000,routines:2000,bw:20000,meas:5000,cardio:5000,stretch:5000};
let bkBusy=false;
function bkCheck(text){if(typeof text!=='string'||!text.trim())return{err:'bad'};if(text.length>BK_MAX)return{err:'big'};
  let o;try{o=JSON.parse(text)}catch{return{err:'bad'}}
  if(!o||typeof o!=='object'||Array.isArray(o)||o.app!=='gym-log'||!Array.isArray(o.hist))return{err:'bad'};
  if(o.v!=null&&!(o.v===1||o.v===2))return{err:o.v>2?'new':'bad'};
  for(const k of Object.keys(BK_LIM)){if(o[k]==null)continue;if(!Array.isArray(o[k]))return{err:'bad'};if(o[k].length>BK_LIM[k])return{err:'big'}}
  for(const k of['settings','program'])if(o[k]!=null&&(typeof o[k]!=='object'||Array.isArray(o[k])))return{err:'bad'};
  const okW=w=>w&&typeof w==='object'&&!Array.isArray(w)&&(typeof w.id==='string'||typeof w.id==='number')&&String(w.id).trim()&&isNum(+w.start,1,Date.now()+DAY)&&Array.isArray(w.ex)&&w.ex.every(e=>e&&typeof e==='object'&&Array.isArray(e.sets));
  const bad=o.hist.filter(w=>!okW(w)).length;if(bad)return{err:'dmg',n:bad};
  return{o}}
const bkSk=s=>`${+s.w||0}|${+s.r||0}|${+s.f||0}`;
/* does workout b contain everything of workout a (same start; every completed set of a, in order, under the same exercise)? */
function bkCovers(a,b){if(+a.start!==+b.start)return false;let j=0;
  for(const e of a.ex){const sa=doneSets(e).map(bkSk);if(!sa.length)continue;let ok=false;
    while(j<b.ex.length){const f=b.ex[j++];if(f.name!==e.name)continue;let i=0;for(const x of doneSets(f).map(bkSk))if(i<sa.length&&x===sa[i])i++;if(i===sa.length){ok=true;break}}
    if(!ok)return false}
  return true}
/* notes and name of a are empty or the start of b's (a note typed further during the workout) */
const bkNotesIn=(a,b)=>{const pre=(x,y)=>!x||String(y||'').startsWith(x);if(!pre(a.name,b.name))return false;const m={};b.ex.forEach(f=>{if(!(f.name in m))m[f.name]=f.note||''});return a.ex.every(e=>pre(e.note,m[e.name]))};
const bkSame=(a,b)=>JSON.stringify([a.name,a.ex.map(e=>[e.name,e.note,doneSets(e).map(bkSk)])])===JSON.stringify([b.name,b.ex.map(e=>[e.name,e.note,doneSets(e).map(bkSk)])]);
function bkPlan(o){const r={add:[],upd:[],same:0,keep:0,conf:0},inB=new Map();
  for(const w of o.hist.map(cleanW).filter(w=>w.ex.some(e=>e.name&&e.sets.length))){const p=inB.get(w.id);
    if(!p){inB.set(w.id,w);continue}const pw=bkCovers(p,w),wp=bkCovers(w,p);if(pw&&(!wp||bkNotesIn(p,w)))inB.set(w.id,w);else if(!wp)r.conf++}
  const loc=new Map(hist.map(h=>[h.id,h]));
  for(const w of inB.values()){
    const h=loc.get(w.id)||hist.find(x=>+x.start===+w.start&&x.id!==w.id&&bkCovers(x,w)&&bkCovers(w,x));
    if(!h){if(hist.some(x=>+x.start===+w.start)){r.conf++;continue}r.add.push(w);continue}
    const hc=cleanW(h),bIn=bkCovers(hc,w),hIn=bkCovers(w,hc);
    if(bIn&&hIn){if(bkSame(hc,w)||h.id!==w.id)r.same++;else if(bkNotesIn(hc,w))r.upd.push(w);else r.keep++}
    else if(bIn&&h.id===w.id)r.upd.push(w);else if(hIn)r.keep++;else r.conf++}
  return r}
async function bkImport(text){const msg=m=>{if($('bkmsg'))$('bkmsg').textContent=m};const c=bkCheck(text);
  if(c.err){msg(c.err==='big'?T.bkBig:c.err==='new'?T.bkNewer:c.err==='dmg'?T.bkDmg(c.n):T.badBackup);return c}
  const o=c.o,P=bkPlan(o);
  const rs=(o.routines||[]).filter(r=>r&&r.id).map(cleanR).filter(r=>!routines.some(x=>x.id===r.id));
  const bs=(o.bw||[]).filter(x=>x&&x.id&&+x.t&&+x.kg>0&&+x.kg<500).map(x=>({id:String(x.id).slice(0,40),t:+x.t,kg:+x.kg})).filter(x=>!bw.some(b=>b.id===x.id));
  for(const w of[...P.add,...P.upd])await put('w',w);for(const r of rs)await put('r',r);for(const b of bs)await put('b',b);
  const extra=restoreExtra(o);
  msg(T.bkRes({add:P.add.length+rs.length+bs.length,upd:P.upd.length,same:P.same+P.keep,conf:P.conf,set:extra>0}));$('bk').value='';render();return P}
/* persistent storage: ask the browser not to evict our data */
let perState=null;
function perBox(ok=perState,failed=false){return ok?`<p class="per ok">${T.perOk}</p>`:`<p class="per">${T.perNo}</p>${failed?`<p class="note">${T.perFail}</p>`:''}<button class="ghost sm" data-act="persist">${T.perBtn}</button>`}
(async()=>{try{if(!navigator.storage?.persist||inClaude)return;perState=await navigator.storage.persisted();if(!perState){perState=await navigator.storage.persist()}if(mOpen&&$('perbox'))$('perbox').innerHTML=perBox()}catch{}})();

/* ---------- settings ---------- */
const tgl=(k,label,sub,dis)=>`<button class="tgl" role="switch" id="tg-${k}" aria-checked="${!!st[k]&&!dis}" data-act="setT" data-k="${k}" ${dis?'disabled':''}><span><b>${label}</b>${sub?`<small>${sub}</small>`:''}</span><i aria-hidden="true"></i></button>`;
/* ---------- light / dark / follow the phone ---------- */
const TH_ICO={light:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
  dark:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
  auto:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" class="fill"/></svg>'};
let theme=ls.get('gym.theme','auto');
function applyTheme(){const r=document.documentElement;if(theme==='light'||theme==='dark')r.dataset.theme=theme;else if(!inClaude)delete r.dataset.theme;
  const dark=r.dataset.theme==='dark'||(r.dataset.theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name=theme-color]').forEach(m=>m.content=dark?'#0A0A0C':'#F4F4F6')}
applyTheme();matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(theme==='auto'){applyTheme();render()}});
const themeSeg=()=>`<span class="fl">${T.thH}</span><div class="seg thseg">${['light','dark','auto'].map(k=>`<button data-act="setTheme" data-v="${k}" aria-pressed="${theme===k}"><i class="thi">${TH_ICO[k]}</i>${T.th[k]}</button>`).join('')}</div>`;
function openSettings(){openM(`<div class="row"><h2 class="grow">${T.settings}</h2><button class="ghost" data-act="close">${T.close}</button></div>
  ${syCard()}
  ${themeSeg()}
  <span class="fl">${T.language}</span><div class="seg">${LANGS.map(l=>`<button data-act="setLang" data-l="${l.k}" aria-pressed="${lang===l.k}" lang="${l.k}">${l.n}</button>`).join('')}</div>
  <label class="fl" for="sRest">${T.defRest}</label><select id="sRest" data-in="sRest">${RESTS.map(s=>`<option value="${s}" ${s===st.rest?'selected':''}>${clock(s*1e3)}</option>`).join('')}</select>
  <span class="fl">${T.unitL}</span><div class="seg" role="group" aria-label="${T.unitL}">${['kg','lb'].map(u=>`<button data-act="setUnit" data-u="${u}" aria-pressed="${(isLb()?'lb':'kg')===u}">${u==='kg'?TX[lang].kg:'lbs'}</button>`).join('')}</div>
  <label class="fl" for="sBar">${T.bar}</label><select id="sBar" data-in="sBar">${barOpts().map(b=>`<option value="${b}" ${b===barW()?'selected':''}>${barLab(b)}</option>`).join('')}</select>
  <h3>${T.tH}</h3><div class="group">${tgl('tSound',T.tSound)}${tgl('tVib',T.tVib,'',!navigator.vibrate)}${tgl('tNotif',T.tNotif,!('Notification'in window)?T.tNotifNA:Notification.permission==='denied'?T.tNotifNo:T.tNotifP,!('Notification'in window))}${tgl('tLock',T.tLock,T.tLockP,!('mediaSession'in navigator))}</div>
  <h3>${T.progH}</h3><p class="sub">${T.progP}</p>
  <div class="seg"><button data-act="setProg" data-v="1" aria-pressed="${st.prog}">${T.on}</button><button data-act="setProg" data-v="0" aria-pressed="${!st.prog}">${T.off}</button></div>
  <label class="fl" for="sRange">${T.range}</label><select id="sRange" data-in="sRange">${RANGES.map((r,i)=>`<option value="${i}" ${r.join()===st.range.join()?'selected':''}>${r[0]}–${r[1]} ${T.repsW}</option>`).join('')}</select>
  <h3>${T.remH}</h3><p class="sub">${T.remShort}</p><button class="ghost" data-act="reminders">${T.remBtn}</button>
  ${sy.uid?'':`<h3>${T.storage}</h3><p class="sub">${wcol?T.storeCloud:T.storeLocal}</p>${wcol||!navigator.storage?.persist?'':`<div id="perbox">${perBox()}</div>`}
  <h3>${T.backup}</h3><p class="sub">${T.backupP}</p>
  <p class="sub">${T.bkAll}</p><p class="bklast">${(t=>t?T.bkLast(esc(fmtD(t))):T.bkNever)(ls.get('gym.lastBk',0))}</p>
  <div class="row"><button class="ghost" data-act="copyB">${T.copyB}</button><button class="ghost" data-act="bkFile">${T.bkFile}</button><label class="btn ghost" for="bkf">${T.bkOpen}</label><input type="file" id="bkf" accept="application/json,.json,.txt" class="vh"></div>
  <label class="vh" for="bk">${T.pasteB}</label><textarea id="bk" rows="3" placeholder="${T.pasteB}" style="margin-top:10px"></textarea>
  <button class="ghost" data-act="importB" style="margin-top:8px">${T.importB}</button><p id="bkmsg" class="sub" aria-live="polite"></p>`}`)}
const cleanW=w=>({id:String(w.id).slice(0,40),name:String(w.name??'').slice(0,80),start:+w.start,end:+w.end||+w.start,
  ex:(Array.isArray(w.ex)?w.ex:[]).slice(0,60).map(e=>({name:String(e?.name??'').slice(0,80),note:String(e?.note??'').slice(0,500),...(e?.sg?{sg:String(e.sg).slice(0,16)}:{}),
    sets:(Array.isArray(e?.sets)?e.sets:[]).slice(0,60).map(s=>({w:isFinite(+s?.w)&&+s.w>=0&&+s.w<=650&&s?.w!==''&&s?.w!=null?String(+s.w).slice(0,8):'',r:isFinite(+s?.r)&&+s.r>=0&&+s.r<=200&&s?.r!==''&&s?.r!=null?String(Math.round(+s.r)):'',done:!!s?.done,...(s?.wu?{wu:true}:{}),...([1,2,3].includes(+s?.f)?{f:+s.f}:{})}))})),...(w.dl?{dl:true}:{})});
const cleanR=r=>({id:String(r.id).slice(0,40),name:String(r.name??'').slice(0,80),created:+r.created||Date.now(),ex:(Array.isArray(r.ex)?r.ex:[]).slice(0,60).map(n=>String(n).slice(0,80))});

/* ---------- rest timer: in-app pill and full-screen view, lock-screen media controls, background notification ---------- */
let tm=ls.get('gym.timer',null),tInt=null,actx=null,tBigOn=false,tLast=-1;
const TC=2*Math.PI*88;
const vib=p=>{if(st.tVib)try{navigator.vibrate?.(p)}catch{}};
function ac(){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state==='suspended')actx.resume()}catch{}return actx}
function tone(fr,at,len,g=.22){const a=ac();if(!a)return;try{const o=a.createOscillator(),v=a.createGain();o.frequency.value=fr;o.connect(v);v.connect(a.destination);const t=a.currentTime+at;
  v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(g,t+.01);v.gain.exponentialRampToValueAtTime(.001,t+len);o.start(t);o.stop(t+len+.02)}catch{}}
function beep(){if(st.tSound){tone(880,0,.16);tone(880,.2,.16);tone(1318.5,.4,.55)}}
function nextUp(){if(!cur)return'';const nx=nextSet();if(nx){const[i,j]=nx,e=cur.ex[i],s=e.sets[j];const h=ph(e,j),w=first(s.w,h.w),r=first(s.r,h.r);
  return T.tNext(nm(e.name),setLab(e,j),`\u2066${w?nW(w,2)+' × ':''}${r||'–'}\u2069`)}return T.tNextNone}
function tBig(on){tBigOn=on;const el=$('tbig');el.hidden=!on;document.body.classList.toggle('tbigon',on);if(on){$('tnext').textContent=nextUp();$('tfeel').innerHTML=fq&&cur?.ex[fq[0]]?.sets[fq[1]]?.done?feelBtns(fq[0],fq[1],0,'big'):'';tick();$('tbskip').focus({preventScroll:true})}}
function hideT(){$('timer').classList.remove('on','hot');document.body.classList.remove('timing')}
function stopT(keepBig){clearInterval(tInt);tm=null;tLast=-1;ls.set('gym.timer',null);lockStop();hideT();if(!keepBig)tBig(false)}
function tick(){if(!tm)return;const left=tm.end-Date.now();
  if(left<=0){const late=-left>4e3,big=tBigOn&&!document.hidden,viaLock=lockOn();stopT(big);if(!late&&!viaLock)beep();if(!late)vib([180,90,180,90,320]);restDone(late,big);return}
  const sec=Math.ceil(left/1e3),f=Math.min(1,left/(tm.len*1e3)),hot=sec<=3;
  if(sec!==tLast){tLast=sec;const c=clock(left+999);$('tnum').textContent=c;$('tbnum').textContent=c;
    if(hot&&!document.hidden&&!lockOn()){if(st.tSound)tone(1320,0,.07,.12);vib(25)}}
  $('tfill').style.transform=`scaleX(${f})`;$('tprog').style.strokeDashoffset=(TC*(1-f)).toFixed(1);
  $('timer').classList.toggle('hot',hot);$('tbig').classList.toggle('hot',hot)}
function restDone(late,big){
  if(document.hidden){notify();return}
  if(big){const el=$('tbig');el.classList.add('go');$('tbnum').textContent=T.go;$('tprog').style.strokeDashoffset='0';$('tnext').textContent=nextUp();
    setTimeout(()=>{el.classList.remove('go');if(!tm)tBig(false)},1700);return}
  toast(T.restOver)}
function runT(){if(!tm||tm.end<=Date.now()){stopT();return}tm.t0=tm.t0||tm.end-tm.len*1e3;$('timer').classList.add('on');document.body.classList.add('timing');clearInterval(tInt);tInt=setInterval(tick,200);$('tnext').textContent=nextUp();tick()}
function startT(sec){ac();tm={end:Date.now()+sec*1e3,len:sec,t0:Date.now()};ls.set('gym.timer',tm);tLast=-1;runT();lockStart()}
function adjT(ms,len){if(!tm)return;tm.end+=ms;tm.len+=len;if(tm.end<=Date.now()+1e3)tm.end=Date.now()+1e3;ls.set('gym.timer',tm);tLast=-1;tick();if(lockOn())lockStart()}

/* Lock screen: a generated audio track as long as the rest (silent, with the countdown ticks and the end chime baked in) drives the system media controls,
   so the lock screen shows a live progress bar, skip and ±seek, and the chime sounds on time even while the phone is locked. */
let la=null,laUrl='',artUrl='';
const lockOn=()=>!!(la&&!la.paused&&la.src);
function wav(sec){const sr=8000,n=Math.round((sec+.9)*sr),b=new Uint8Array(44+n),v=new DataView(b.buffer),S=(o,x)=>{for(let i=0;i<x.length;i++)b[o+i]=x.charCodeAt(i)};
  S(0,'RIFF');v.setUint32(4,36+n,true);S(8,'WAVE');S(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr,true);v.setUint16(32,1,true);v.setUint16(34,8,true);S(36,'data');v.setUint32(40,n,true);
  b.fill(128,44);
  const put=(at,fr,len,g)=>{const s0=Math.round(at*sr),L=len*sr;if(s0<0)return;for(let i=0;i<L&&s0+i<n;i++){const env=Math.min(1,i/60)*Math.exp(-5*i/L);b[44+s0+i]=128+Math.round(120*g*env*Math.sin(2*Math.PI*fr*i/sr))}};
  if(st.tSound){[3,2,1].forEach(d=>put(sec-d,1320,.07,.35));put(sec,880,.16,.8);put(sec+.2,880,.16,.8);put(sec+.4,1318.5,.45,.8)}
  return URL.createObjectURL(new Blob([b],{type:'audio/wav'}))}
function art(){return artUrl||(artUrl=new URL('icons/icon-512.png',location.href).href)}
function lockMeta(){const ms=navigator.mediaSession;if(!ms||!tm)return;const tot=(tm.end-tm.t0)/1e3;
  try{ms.metadata=new MediaMetadata({title:`${T.rest} · ${clock(tot*1e3)}`,artist:nextUp(),album:'HYPERIONX',artwork:art()?[{src:art(),sizes:'512x512',type:'image/png'}]:[]})}catch{}
  try{ms.playbackState='playing';ms.setPositionState({duration:tot,playbackRate:1,position:Math.min(tot,Math.max(0,(Date.now()-tm.t0)/1e3))})}catch{}}
function lockStart(){if(!st.tLock||!tm||!('mediaSession'in navigator))return;const tot=(tm.end-tm.t0)/1e3;
  la=la||Object.assign(new Audio(),{preload:'auto'});la.setAttribute('playsinline','');const old=laUrl;laUrl=wav(tot);la.src=laUrl;if(old)URL.revokeObjectURL(old);
  la.addEventListener('loadedmetadata',()=>{try{if(tm)la.currentTime=Math.max(0,(Date.now()-tm.t0)/1e3)}catch{}},{once:true});
  la.play().then(lockMeta).catch(()=>{});
  const h={pause:()=>ACT.tSkip(),stop:()=>ACT.tSkip(),nexttrack:()=>ACT.tSkip(),seekforward:()=>ACT.tPlus(),seekbackward:()=>ACT.tMinus(),play:()=>la?.play()};
  for(const k in h)try{navigator.mediaSession.setActionHandler(k,h[k])}catch{}}
function lockStop(){if(la){la.pause();la.removeAttribute('src');try{la.load()}catch{}}if(laUrl){URL.revokeObjectURL(laUrl);laUrl=''}
  try{navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none'}catch{}}

/* Background notification when rest ends while the app is not in front */
async function notify(){if(!st.tNotif||!('Notification'in window)||Notification.permission!=='granted')return;
  const o={body:nextUp(),tag:'tork-rest',renotify:true,icon:'icons/icon-192.png',badge:'icons/icon-192.png',vibrate:st.tVib?[200,100,200]:[],silent:!st.tSound};
  try{const r=await navigator.serviceWorker?.getRegistration?.();if(r){await r.showNotification(T.restOver,o);return}}catch{}try{new Notification(T.restOver,o)}catch{}}
async function unnotify(){try{const r=await navigator.serviceWorker?.getRegistration?.();(await r?.getNotifications?.({tag:'tork-rest'}))?.forEach(n=>n.close())}catch{}}

/* ---------- keep the screen on while training ---------- */
let wl=null;
async function wake(){try{if(cur&&!wl&&navigator.wakeLock&&document.visibilityState==='visible'){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null})}}catch{}}
function unwake(){try{wl?.release()}catch{}wl=null}
document.addEventListener('visibilitychange',()=>{wake();if(tm)tick();if(!document.hidden)unnotify()});

/* ---------- workout actions ---------- */
const FREE='אימון חופשי';
const seed=n=>{const p=prevMap[n];return(p||[0,1,2]).map(()=>({w:'',r:'',done:false}))};
function busy(){if(!cur)return false;tab='now';render();toast(T.inProgress);return true}
function startW(name,names){derive();cur={id:uid(),name,start:Date.now(),ex:names.map(n=>({name:n,note:'',sets:seed(n)}))};saveCur();tab='now';render();scrollTo(0,0);wake()}
function addEx(n){if(!cur)startW(FREE,[]);derive();cur.ex.push({name:n,note:'',sets:seed(n)});saveCur();render();$('ex-'+(cur.ex.length-1))?.scrollIntoView({block:'start'})}
const lastW=e=>first(...e.sets.map(s=>s.w).reverse(),prevMap[e.name]?.[0]?.w);
/* the history record a finish produces from the workout in progress (also used for the recovery backup) */
const curRec=()=>({id:cur.id,name:cur.name,start:cur.start,end:Date.now(),ex:cur.ex.map(e=>({name:e.name,note:e.note||'',sets:doneSets(e).map(s=>({w:s.w,r:s.r,done:true,...(s.f?{f:s.f}:{})}))})).filter(e=>e.sets.length),...(isDeload()?{dl:true}:{})});
async function finishNow(){
  derive();const old=bests;
  const w=curRec();
  const prs=w.ex.map(e=>{const b=old[e.name];if(!b)return null;const top=Math.max(...e.sets.map(s=>+s.w||0)),rm=Math.max(...e.sets.map(s=>e1rm(+s.w||0,+s.r)));
    return top>b.w?{n:e.name,k:T.prW,a:b.w,v:top}:rm>b.rm?{n:e.name,k:T.prRm,a:b.rm,v:rm}:null}).filter(Boolean);
  const f0=lsFail;await put('w',w);
  if(lsFail>f0){finPend=w.id;render();lsWarn();openM(`<h2>${T.lsNoSaveH}</h2><p class="sub">${T.lsNoSaveP}</p><div class="row"><button class="pri" data-act="bkFile">${T.lsBackup}</button><span class="sp"></span><button class="ghost" data-act="close">${T.close}</button></div>`);return}
  finPend=null;cur=null;saveCur();stopT();unwake();tab='now';render();
  const fresh=achState().filter(a=>a.lv&&a.ats[a.lv-1]===w.end).map(a=>[a,a.lv]);
  openM(`<h2>${T.wellDone}</h2><p class="sub">${esc(nm(w.name))} · ${esc(fmtD(w.start))}</p>
  <div class="sumgrid">${heatFig(muscleLoad([w]),'big')}<div><div class="kpis">${kpi(fmtDur(w.end-w.start),T.kDur)}${kpi(nSets(w),T.kSets)}${kpi(nW(vol(w),0),T.kVol+' ('+T.kg+')')}</div>
  ${coAfter(w)}${postCard(w,dayKey(w.start),'fin')}${fresh.length?`<div class="newach">${confetti()}<h3>${T.achNew}</h3><div class="nag">${fresh.map(([a,l],i)=>`<button class="na" data-act="ach" data-k="${a.k}" style="--d:${i*120}ms">${medal(a,l,'pop')}<b>${T.achN[a.k]}</b><span style="color:${TIER[l-1]}">${T.achTiers[l-1]}</span></button>`).join('')}</div></div>`:''}
  ${prs.length?`<h3>${T.newPRs}</h3><ul class="prs">${prs.map(p=>`<li><b>${esc(nm(p.n))}</b><span>${p.k}: <strong>${nW(p.v)} ${T.kg}</strong> (${T.before} ${nW(p.a)})</span></li>`).join('')}</ul>`:''}</div></div>
  <button class="stsug" data-act="stGo" data-r="post">${stIco('post')}<span><b>${T.stSug}</b><small>${T.stSugP(stMin('post'))}</small></span><i class="cdplay" aria-hidden="true"></i></button>
  <div class="row"><button class="ghost" data-act="saveRt" data-id="${esc(w.id)}">${T.saveAsRoutine}</button><span class="sp"></span><button class="pri" data-act="close">${T.close}</button></div>`);
}

const ACT={
  tab:d=>goTab(d.t),
  setLang:(d,el)=>{if(!LANGS.some(l=>l.k===d.l))return;lang=d.l;ls.set('gym.lang',lang);applyLang();if(!mOpen&&el?.id){renderKeep(el.id)}else render();lsWarn();if(mOpen)openSettings()},
  settings:openSettings,
  ...CD_ACT,
  ...ST_ACT,
  ...PH_ACT,
  ...SP_ACT,
  ...SY_ACT,
  ...CW_ACT,
  ...XS_ACT,
  ...ME_ACT,
  setUnit:(d,el)=>{st.unit=d.u==='lb'?'lb':'kg';saveSt();T=uTx(TX[lang]);if(!mOpen){renderKeep(el?.id);return}render();const y=$('mp').scrollTop;openSettings();$('mp').scrollTop=y},
  setTheme:(d,el)=>{theme=['light','dark'].includes(d.v)?d.v:'auto';ls.set('gym.theme',theme);applyTheme();if(!mOpen){renderKeep(el?.id);return}render();const y=$('mp').scrollTop;openSettings();$('mp').scrollTop=y},
  coach:()=>openCoach(),
  achAll:()=>{achAll=!achAll;const y=scrollY;render();scrollTo(0,y)},
  nav:()=>navOn?navClose():navOpen(),navClose:()=>navClose(),navGo:d=>navGo(d.go),
  close:()=>{closeM();render()},
  askY:()=>{const f=askFn;askFn=null;closeM();f?.()},
  undo:()=>{const f=undoFn;undoFn=null;$('toast').classList.remove('on');f?.()},
  rt:d=>{if(!busy()){const r=ROUT[d.i];startW(r.n,r.ex)}},
  ur:d=>{const r=routines.find(x=>x.id===d.id);if(r&&!busy())startW(r.name,r.ex)},
  urDel:d=>{const r=routines.find(x=>x.id===d.id);if(!r)return;del('r',r.id).then(render);toast(T.rtDeleted,()=>put('r',r).then(render))},
  repeat:d=>{const w=hist.find(x=>x.id===d.id);if(w&&!busy())startW(w.name,w.ex.map(e=>e.name))},
  blank:()=>{if(!busy()){startW(FREE,[]);openPicker()}},
  addEx:openPicker,
  libG:(d,el)=>{libG=d.g;renderKeep(el.id)},
  planDay:(d,el)=>{planDay=+d.d;renderKeep(el.id)},
  planTog:(d,el)=>{const a=new Set(st.plan[planDay]||[]);a.has(d.g)?a.delete(d.g):a.add(d.g);st.plan={...st.plan,[planDay]:Object.keys(LIB).filter(g=>a.has(g))};saveSt();renderKeep(el.id)},
  startGroup:d=>{if(LIB[d.g]&&!busy())startW(d.g,LIB[d.g].slice(0,5))},
  startToday:()=>{const tg=(st.plan[new Date().getDay()]||[]).filter(g=>LIB[g]);if(!tg.length||busy())return;const per=tg.length>1?3:5;
    startW(tg.length===1?tg[0]:tg.map(nm).join(' + '),tg.flatMap(g=>LIB[g].slice(0,per)))},
  addLib:d=>{derive();if(!cur){cur={id:uid(),name:libG,start:Date.now(),ex:[]};wake()}
    if(!cur.ex.some(e=>e.name===d.n))cur.ex.push({name:d.n,note:'',sets:seed(d.n)});saveCur();render();if(mOpen&&$('xd-add'))openExInfo(d.n);toast(T.addedTo(nm(d.n)))},
  pick:d=>{closeM();addEx(d.n)},
  pickNew:()=>{const v=$('pq')?.value.trim();if(v){closeM();addEx(REV[v.toLowerCase()]||v)}},
  done:d=>{const e=cur.ex[d.i],s=e.sets[d.j];
    if(s.done){s.done=false;delete s.f;if(fq&&fq[0]==d.i&&fq[1]==d.j)fq=null;saveCur();renderKeep();return}
    const h=ph(e,+d.j);if(s.w==='')s.w=h.w;if(s.r==='')s.r=h.r;
    if(!(+s.r>0)){saveCur();renderKeep(`r-${d.i}-${d.j}`);toast(T.needReps);return}
    if(!(+s.w>=0)||+s.w>650||+s.r>200){saveCur();renderKeep(+s.r>200?`r-${d.i}-${d.j}`:`w-${d.i}-${d.j}`);toast(T.setBad);return}
    s.done=true;fq=s.wu?fq:[+d.i,+d.j];saveCur();renderKeep();if(!gmOn&&!$('cwc'))requestAnimationFrame(()=>$(`ex-${d.i}`)?.querySelector('.frow')?.scrollIntoView({block:'nearest',behavior:'smooth'}));const go=afterSet(+d.i,+d.j);if(!gmOn&&$('cwc'))requestAnimationFrame(cwReveal);return go},
  feel:d=>{const s=cur?.ex[d.i]?.sets[d.j];if(!s)return;s.f=+d.v;fq=null;saveCur();vib(10);if(tBigOn)$('tfeel').innerHTML='';if(gmOn)gymRender();renderKeep()},
  feelOpen:d=>{fq=[+d.i,+d.j];render();$(`ex-${d.i}`)?.querySelector('.frow')?.scrollIntoView({block:'nearest',behavior:'smooth'})},
  dlStart:()=>{st.dlW=weekStart(Date.now());delete st.dlOff;saveSt();render();toast(T.dlStarted)},
  dlLater:()=>{st.dlSnz=Date.now()+7*DAY;saveSt();render();toast(T.dlSnoozed)},
  dlEnd:()=>{const cw=weekStart(Date.now());if(st.dlW===cw)delete st.dlW;else st.dlOff=cw;saveSt();render();toast(T.dlEnded)},
  addSet:d=>{const e=cur.ex[d.i];e.sets.push({w:e.bw&&pKg()?String(pKg()):'',r:'',done:false});saveCur();renderKeep(`w-${d.i}-${e.sets.length-1}`)},
  rmSet:d=>{const i=+d.i,j=+d.j,s=cur.ex[i].sets.splice(j,1)[0];saveCur();render();toast(T.setDeleted,()=>{if(cur?.ex[i]){cur.ex[i].sets.splice(j,0,s);saveCur();render()}})},
  exMenu:d=>{const i=+d.i,e=cur.ex[i];openM(`<h2>${esc(nm(e.name))}</h2>${musTxt(e.name)}
    <label class="fl" for="exNote">${T.note}</label><textarea id="exNote" data-in="exNote" data-i="${i}" rows="2">${esc(e.note||'')}</textarea>
    <label class="fl" for="exRest">${T.restTime}</label><select id="exRest" data-in="exRest" data-i="${i}">${(R=>[...new Set([...RESTS,R])].sort((a,b)=>a-b).map(s=>`<option value="${s}" ${s===R?'selected':''}>${clock(s*1e3)}</option>`).join(''))(e.rest||restFor(e.name))}</select>
    <div class="mlist">${EQ(e.name)!=='bw'?`<button data-act="wu" data-i="${i}">${T.wuBtn}</button>`:''}<button data-act="plates" data-w="${esc(lastW(e))}">${T.plates}</button><button data-act="rm" data-n="${esc(e.name)}">${T.rmH}</button><button data-act="mv" data-i="${i}" data-d="-1" ${i?'':'disabled'}>${T.up}</button><button data-act="mv" data-i="${i}" data-d="1" ${i<cur.ex.length-1?'':'disabled'}>${T.down}</button><button class="danger" data-act="rmEx" data-i="${i}">${T.removeEx}</button></div>
    <button class="pri" data-act="close">${T.doneBtn}</button>`)},
  mv:d=>{const i=+d.i,k=i+ +d.d;if(k<0||k>=cur.ex.length)return;[cur.ex[i],cur.ex[k]]=[cur.ex[k],cur.ex[i]];ssNorm();saveCur();closeM();render();$('ex-'+k)?.scrollIntoView({block:'center'})},
  /* fill the open sets with the body weight from the profile / last weigh-in; tap again to clear */
  bwFill:d=>{const e=cur?.ex[d.i];if(!e)return;const kg=pKg();if(!kg){toast(T.bwNeed);openProf();return}
    e.bw=!e.bw;for(const s of e.sets){if(s.done||s.wu)continue;if(e.bw){if(s.w==='')s.w=String(kg)}else if(Math.abs(+s.w-kg)<.01)s.w=''}
    st.bwEx={...(st.bwEx||{}),[e.name]:e.bw};if(!e.bw)delete st.bwEx[e.name];saveSt();saveCur();renderKeep();vib(8)},
  rmEx:d=>{const i=+d.i,e=cur.ex.splice(i,1)[0];ssNorm();saveCur();closeM();render();toast(T.exDeleted,()=>{if(cur){cur.ex.splice(i,0,e);saveCur();render()}})},
  plates:d=>openPlates(wS(d.w||'')),
  demo:d=>openDemo(d.n),
  demoMode:d=>{demoMode=d.m;openDemo(demoName)},
  vidSave:()=>{const id=ytId($('vidIn')?.value||'');if(!id){$('vidMsg').textContent=T.vidBad;return}st.vid={...st.vid,[demoName]:id};saveSt();demoMode='video';openDemo(demoName)},
  vidDel:()=>{const v={...st.vid};delete v[demoName];st.vid=v;saveSt();demoMode='anim';openDemo(demoName)},
  setProg:(d,el)=>{st.prog=d.v==='1';saveSt();openSettings();$(el.id)?.focus()},
  reminders:openReminders,
  ics:()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([icsText()],{type:'text/calendar;charset=utf-8'}));a.download='workout-reminders.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)},
  bwAdd:()=>{const v=wK(+String($('bwv')?.value||'').replace(',','.'));if(!(v>20&&v<400)){toast(T.bwBad);$('bwv')?.focus();return}
    const today=bw.find(x=>dayKey(x.t)===dayKey(Date.now()));put('b',{id:today?.id||uid(),t:Date.now(),kg:rKg(v)}).then(()=>renderKeep('bwv'));render();toast(T.bwSaved);$('bwv')?.focus({preventScroll:true})},
  bwDel:d=>{const x=bw.find(b=>b.id===d.id);if(!x)return;del('b',x.id).then(render);render();toast(T.bwDeleted,()=>put('b',x).then(render))},
  dPlay:(d,el)=>{demoPaused=!demoPaused;el.textContent=demoPaused?T.play:T.pause;if(!demoPaused){demoT0=performance.now()-demoPhase*demoLen();demoLoop()}else cancelAnimationFrame(demoRaf)},
  dSlow:(d,el)=>{demoSlow=!demoSlow;el.setAttribute('aria-pressed',String(demoSlow));demoT0=performance.now()-demoPhase*demoLen()},
  cancelW:()=>ask(T.qCancel,T.qCancelP,T.yesCancel,()=>{const old=cur;cur=null;saveCur();stopT();unwake();render();toast(T.wCancelled,()=>{if(!cur){cur=old;saveCur();render();wake()}})}),
  finish:()=>{
    const filled=cur.ex.some(e=>e.sets.some(s=>!s.done&&s.r!==''));
    if(!nSets(cur)){
      if(filled)ask(T.qNone,T.qNoneFill,T.saveAnyway,()=>{cur.ex.forEach(e=>e.sets.forEach(s=>{if(+s.r>0)s.done=true}));finishNow()});
      else ask(T.qEmpty,T.qEmptyP,T.discard,()=>{cur=null;saveCur();stopT();unwake();render()});
      return}
    if(filled)ask(T.qUnticked,T.qUntickedP,T.finishBtn,finishNow);else finishNow()},
  saveRt:(d,el)=>{const w=hist.find(x=>x.id===d.id);if(!w)return;
    const names=w.ex.map(e=>e.name),same=routines.find(r=>r.name===w.name&&r.ex.join('|')===names.join('|'));
    if(!same)put('r',{id:uid(),name:w.name,ex:names,created:Date.now()}).then(()=>{if(!mOpen)render()});
    el.disabled=true;el.textContent=T.rtSaved;if(!mOpen)toast(T.rtSaved)},
  delW:d=>{const w=hist.find(x=>x.id===d.id);if(!w)return;del('w',w.id).then(render);toast(T.wDeleted,()=>put('w',w).then(render))},
  tPlus:()=>adjT(30e3,30),
  tMinus:()=>adjT(-15e3,0),
  tSkip:()=>stopT(),
  tBig:()=>tBig(!tBigOn),
  setT:async(d)=>{const k=d.k;if(!['tSound','tVib','tNotif','tLock'].includes(k))return;
    if(k==='tNotif'&&!st.tNotif){if(!('Notification'in window))return;let p=Notification.permission;if(p==='default')try{p=await Notification.requestPermission()}catch{}if(p!=='granted'){openSettings();$('tg-'+k)?.focus();return}}
    st[k]=!st[k];saveSt();if(k==='tLock'&&!st.tLock)lockStop();if(k==='tSound'&&st.tSound)beep();openSettings();$('tg-'+k)?.focus({preventScroll:true})},
  wu:d=>openWU(+d.i),
  rm:d=>openRM(d.n),
  pgNew:d=>openPgNew(d.l),
  pgSet:(d,el)=>{const f=d.f,v=+d.v,x=pgDraft;if(!x)return;
    if(f==='lvl'){x.lvl=v}else if(f==='goal'){x.goal=v}else if(f==='n'){x.n=v;x.dows=DOWS[v].slice();x.ov={};x.ed=null}
    else if(f==='dow'){if(x.dows.includes(v))x.dows=x.dows.filter(w=>w!==v);else if(x.dows.length<x.n)x.dows.push(v);else{x.dows.shift();x.dows.push(v)}if(x.ov)for(const k in x.ov)if(!x.dows.includes(+k))delete x.ov[k]}
    pgSheet();$(el.id)?.focus({preventScroll:true})},
  pgCreate:()=>{const x=pgDraft;if(!x||x.dows.length!==x.n)return;prog=buildProg(x);saveProg();pgOpen=null;ls.set('gym.pgopen',null);
    const plan={};[0,1,2,3,4,5,6].forEach(w=>plan[w]=[]);prog.days.forEach(d=>plan[d.dow]=TGRP[d.t].slice());st.plan=plan;saveSt();closeM();goTab('pg');toast(T.pgCreated)},
  pgDayT:(d,el)=>{const x=pgDraft;if(!x)return;const w=+d.w;x.ed=x.ed===w?null:w;const y=$('mp').scrollTop;pgSheet();$('mp').scrollTop=y;requestAnimationFrame(()=>document.querySelector('.pgtpick')?.scrollIntoView({block:'nearest',behavior:'smooth'}))},
  pgPickT:d=>{const x=pgDraft;if(!x||x.ed==null)return;x.ov=x.ov||{};x.ov[x.ed]=d.t;x.ed=null;const y=$('mp').scrollTop;pgSheet();$('mp').scrollTop=y},
  pgDlT:()=>{if(!pgDraft)return;pgDraft.dl=pgDraft.dl===false;$('pgdl').setAttribute('aria-checked',String(pgDraft.dl!==false))},
  pgDay:d=>openPgDay(+d.i),
  gsHide:()=>{ls.set('gym.gsx',1);render()},
  stSub:d=>{if(!SUBS.includes(d.v))return;stSub=d.v;ls.set('gym.stsub',stSub);render();scrollTo({top:0});requestAnimationFrame(()=>document.querySelector('.jmp.sub [aria-selected=true]')?.scrollIntoView({inline:'center',block:'nearest'}));document.querySelector('.jmp.sub [aria-selected=true]')?.focus({preventScroll:true})},
  jump:d=>{const e=document.querySelector(d.s);if(e)e.scrollIntoView({behavior:'smooth',block:'start'})},
  pgFold:d=>{const i=+d.i,cur_=prog.days.map((_,j)=>j).filter(pgIsOpen);pgOpen=cur_.includes(i)?cur_.filter(j=>j!==i):[...cur_,i];ls.set('gym.pgopen',pgOpen);const y=scrollY;render();scrollTo(0,y);
    requestAnimationFrame(()=>{const b=document.querySelector(`[data-act=pgFold][data-i="${i}"]`);if(b){b.focus({preventScroll:true});if(pgOpen.includes(i)){const r=b.closest('.pgday').getBoundingClientRect();if(r.bottom>innerHeight-80)b.closest('.pgday').scrollIntoView({block:'start',behavior:'smooth'})}}})},
  pgStart:d=>startProgDay(+d.i),
  pgVw:(d,el)=>{pgVw=d.v===pgVar()?null:d.v;renderKeep(el?.id)},
  pgJump:d=>{const i=+d.i;if(!pgIsOpen(i))ACT.pgFold({i:String(i)});requestAnimationFrame(()=>requestAnimationFrame(()=>$(`pgd-${i}`)?.scrollIntoView({block:'start',behavior:'smooth'})))},
  hxMap:()=>$('hxmap')?.scrollIntoView({block:'start',behavior:'smooth'}),
  pgSwap:d=>{const day=prog?.days[+d.i];if(!day)return;const L=day[pgVar()],x=L[+d.k],used=new Set(L.map(y=>y.n));
    const alt=pickFor(x.k,x.c,prog.lvl,used,new Set([x.n]));if(!alt){return}L[+d.k]={...x,n:alt,...dose(x.c&&CMP(alt),prog.lvl,prog.goal)};saveProg();if(d.from!=='tab')openPgDay(+d.i);toast(T.pgSwapped);render()},
  pgDel:()=>ask(T.pgDel,T.pgDelQ,T.pgDel,()=>{prog=null;saveProg();closeM();render();toast(T.pgDeleted)}),
  lvF:(d,el)=>{lvF=+d.v;libFiltRe(el?.id)},
  stPer:(d,el)=>{stPer=[28,84,365].includes(+d.v)?+d.v:84;renderKeep(el?.id)},
  stLift:(d,el)=>{stLift=d.n;renderKeep(el?.id)},
  eqF:(d,el)=>{eqF=EQK.includes(d.v)?d.v:'';libFiltRe(el?.id)},
  libClr:(d,el)=>{lvF=-1;eqF='';libFiltRe(mOpen?'lbf-clr':'lbfb')},
  libFilt:()=>openLibFilt(),
  exInfo:d=>{if(EX[d.n]||MUS[d.n])openExInfo(d.n)},
  xdProg:d=>{progEx=d.n;stSub='str';ls.set('gym.stsub','str');closeM();goTab('stats')},
  random:openRandom,
  rnSet:(d,el)=>{rnD[d.f]=+d.v;openRandom();$(el.id)?.focus({preventScroll:true})},
  rnShuffle:()=>{rnGen();$('rno').innerHTML=rnOut()},
  rnGo:()=>{if(busy())return;derive();const L=rnD.list;if(!L.length)return;
    cur={id:uid(),name:T.rnName+' · '+T.split[rnD.type],start:Date.now(),ex:L.map(x=>{const g=suggest(x.n),e=g?null:estW(x.n,x.r);return{name:x.n,note:'',rest:x.rest,sets:Array.from({length:isDeload()?Math.max(2,Math.ceil(x.s/2)):x.s},()=>({w:g?'':e?String(e.w):'',r:g?'':String(x.r).split('-')[0],done:false}))}})};
    saveCur();closeM();tab='now';render();scrollTo(0,0);wake()},
  ach:d=>openAch(d.k),
  wk:d=>openWk(+d.w),
  wkGo:d=>openWk(wkWs+(+d.d)*7.5*DAY>wkWs?weekStart(wkWs+7.5*DAY):weekStart(wkWs-1)),
  wkShare:()=>wkShare(),
  msNew:()=>openMs(),
  msSave:()=>{const v={};let bad=false;const wr=($('ms-bw')?.value||'').trim().replace(',','.'),wv=wr?wK(+wr):0;if(wr&&!(wv>20&&wv<400)){$('msmsg').textContent=T.bwBad;$('ms-bw').focus();return}for(const k of MSK){const raw=$('ms-'+k).value.trim().replace(',','.');if(!raw)continue;const c=+raw;if(!isNum(c,MSR[k][0],MSR[k][1])){bad=true;$('ms-'+k).focus();break}v[k]=Math.round(c*10)/10}
    if(bad){$('msmsg').textContent=T.msBad;return}if(!Object.keys(v).length&&!wv){$('msmsg').textContent=T.msAtLeast;return}
    if(wv){const today=bw.find(x=>dayKey(x.t)===dayKey(Date.now()));put('b',{id:today?.id||uid(),t:Date.now(),kg:rKg(wv)}).then(render)}
    if(Object.keys(v).length){ms.push({id:uid(),t:Date.now(),v});saveMs()}closeM();render();toast(T.msSaved);requestAnimationFrame(()=>$('msh')?.scrollIntoView({block:'start',behavior:'smooth'}))},
  msDel:d=>{const i=ms.findIndex(x=>x.id===d.id);if(i<0)return;const x=ms.splice(i,1)[0];saveMs();render();toast(T.msDel,()=>{ms.push(x);saveMs();render()})},
  achShare:d=>achShare(d.k),
  ssTog:(d,el)=>{const i=+d.i,a=cur.ex[i],b=cur.ex[i+1];if(!a||!b)return;
    if(a.sg&&a.sg===b.sg){const M=ssMembers(i+1).filter(k=>k>i),id=uid();M.forEach(k=>cur.ex[k].sg=id)}
    else{const id=a.sg||uid(),old=b.sg;a.sg=id;if(old)cur.ex.forEach(e=>{if(e.sg===old)e.sg=id});b.sg=id}
    ssNorm();saveCur();renderKeep(el.id)},
  gm:()=>gmOn?gmClose():gmOpen(),
  /* current-set card: same step rule as gym mode, same done handler as the set table */
  cwStep:d=>{const e=cur?.ex[d.i],s=e?.sets[d.j];if(!s)return;const f=d.f,h=ph(e,+d.j),step=f==='w'?gmStepOf(e.name):1;
    const raw=first(s[f],h[f],'0'),v=+String(f==='w'?wS(raw):raw).replace(',','.')||0,nv=String(Math.max(0,Math.round((v+ +d.d*step)*100)/100));s[f]=f==='w'?wIn(nv):nv;saveCur();
    for(const el of [$('cw-'+f),$(`${f}-${d.i}-${d.j}`)])if(el)el.value=nv;const el=$('cw-'+f);if(el){el.classList.remove('bump');void el.offsetWidth;el.classList.add('bump')}vib(8)},
  cwDone:d=>{const ok=ACT.done({i:+d.i,j:+d.j});if(cur?.ex[d.i]?.sets[d.j]?.done)vib(20);return ok},
  cwEdit:d=>{const el=$(`w-${d.i}-${d.j}`);if(!el)return;el.scrollIntoView({block:'center',behavior:'smooth'});el.focus({preventScroll:true})},
  cwGo:d=>$(`ex-${d.i}`)?.scrollIntoView({block:'start',behavior:'smooth'}),
  gmGo:d=>gmGo(+d.d),
  gmStep:d=>{const[i,j]=seq()[gmK]||[];const e=cur?.ex[i];if(!e)return;const s=e.sets[j],f=d.f,h=ph(e,j),step=f==='w'?gmStepOf(e.name):1;
    const raw=first(s[f],h[f],'0'),v=+String(f==='w'?wS(raw):raw).replace(',','.')||0,nv=String(Math.max(0,Math.round((v+ +d.d*step)*100)/100));s[f]=f==='w'?wIn(nv):nv;saveCur();
    const el=$('gm'+f);if(el){el.value=nv;el.classList.remove('bump');void el.offsetWidth;el.classList.add('bump')}vib(8)},
  gmDone:()=>{const[i,j]=seq()[gmK]||[];const e=cur?.ex[i];if(!e)return;const s=e.sets[j];
    if(s.done){s.done=false;saveCur();render();gymRender();return}
    const ok=ACT.done({i,j});if(!s.done){gymRender();$('gmr')?.focus();return}vib(20);
    const q=seq(),k=q.findIndex(([a,b])=>!cur.ex[a].sets[b].done);gmK=k<0?q.length:k;gymRender();const m=$('gmain');if(m)m.classList.add('in-n');
    if(ok&&tm)tBig(true)},
  gmMore:()=>{const q=seq(),[i]=q.at(-1)||[];const e=cur?.ex[i];if(!e)return;e.sets.push({w:'',r:'',done:false});saveCur();render();const n=seq();gmK=n.findIndex(([a,b])=>a===i&&b===e.sets.length-1);gymRender()},
  gmFinish:()=>{gmClose();ACT.finish()},
  wuAdd:()=>{const e=cur?.ex[wuI];if(!e)return;const W=$('wuw')?.value||'',plan=wuPlan(e.name,W,barW());if(!plan?.length)return;
    e.sets=e.sets.filter(s=>!(s.wu&&!s.done));const j=e.sets.findIndex(s=>!s.wu&&!s.done);if(j>=0&&e.sets[j].w==='')e.sets.forEach(s=>{if(!s.wu&&!s.done&&s.w==='')s.w=wIn(String(+String(W).replace(',','.')))});
    const k=e.sets.filter(s=>s.wu).length;e.sets.splice(k,0,...plan.map(x=>({w:wIn(String(x.w)),r:String(x.r),done:false,wu:true})));
    saveCur();closeM();render();toast(T.wuAdded);$('ex-'+wuI)?.scrollIntoView({block:'start',behavior:'smooth'})},
  mapSide:d=>{mapSide=d.s==='b'?'b':'f';ls.set('gym.mapSide',mapSide);document.querySelectorAll('.bmfl').forEach(x=>x.classList.toggle('bk',mapSide==='b'));
    document.querySelectorAll('.bmsd button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s===mapSide))},
  musTap:d=>musShow(d.r),
  musPick:d=>{const R=Object.keys(BREG).filter(x=>BREG[x].some(q=>q===d.k||(d.k==='ab'&&q==='ob')));if(!R.length)return;
    const on=s=>R.find(x=>document.querySelector(`.bm-${s} path[data-r="${x}"]`));if(!on(mapSide)&&on(mapSide==='f'?'b':'f'))ACT.mapSide({s:mapSide==='f'?'b':'f'});
    musShow(on(mapSide)||R[0],d.k)},
  rmAll:(d,el)=>{rmAll=!rmAll;renderKeep(el?.id)},
  mapMode:(d,el)=>{mapMode=d.m==='week'?'week':'rec';ls.set('gym.map',mapMode);renderKeep(el.id)},
  libGo:d=>{if(LIB[d.g])libG=d.g;ACT.tab({t:'lib'})},
  bkFile:()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bkData()],{type:'application/json'}));a.download=`tork-backup-${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);bkMark();if($('bkmsg'))$('bkmsg').textContent=T.achSaved},
  persist:async()=>{let ok=false;try{ok=await navigator.storage.persist()}catch{}$('perbox').innerHTML=perBox(ok,!ok)},
  lsRetry,
  copyB:()=>{const data=bkData();bkMark();const done=m=>{$('bkmsg').textContent=m};
    try{navigator.clipboard.writeText(data).then(()=>done(T.copied),()=>{$('bk').value=data;$('bk').select();done(T.copyManual)})}catch{$('bk').value=data;$('bk').select();done(T.copyManual)}},
  importB:async()=>{if(bkBusy)return;bkBusy=true;try{await bkImport($('bk').value)}finally{bkBusy=false}}
};
const IN={
  ...PH_IN,
  ...ME_IN,
  wname:el=>{cur.name=el.value;saveCur()},
  set:el=>{const d=el.dataset;let v=el.value.replace(',','.').trim();const c=d.f==='r'?v.replace(/\D/g,''):v.replace(/[^\d.]/g,'').replace(/(\..*)\./g,'$1');if(c!==v){v=c;el.value=c}cur.ex[d.i].sets[d.j][d.f]=d.f==='w'?wIn(v):v;saveCur();
    const tw=el.id.startsWith('cw-')?$(`${d.f}-${d.i}-${d.j}`):$('cw-'+d.f);if(tw&&tw!==el&&tw.dataset.i===d.i&&tw.dataset.j===d.j)tw.value=el.value;wkLive(+d.i,+d.j)},
  exNote:el=>{cur.ex[el.dataset.i].note=el.value.slice(0,500);saveCur()},
  exRest:el=>{const e=cur.ex[el.dataset.i];st.restBy[e.name]=+el.value;saveSt();if(e.rest){e.rest=+el.value;saveCur()}},
  pq:drawPick,
  hq:el=>{hq=el.value;$('hlist').innerHTML=histList()},
  pex:el=>{progEx=el.value;render()},
  plw:el=>{$('plo').innerHTML=platesOut(el.value)},
  wuw:el=>{$('wuo').innerHTML=wuOut(el.value)},
  rmIn:()=>{$('rmo').innerHTML=rmOut()},
  rmex:el=>{rmN=el.value==='-'?'':el.value;const b=rmN&&bestSet(rmN);if(b){$('rmw').value=wS(b.w);$('rmr').value=b.r}$('rmo').innerHTML=rmOut()},
  gmIn:el=>{const[i,j]=seq()[gmK]||[];const s=cur?.ex[i]?.sets[j];if(!s)return;s[el.dataset.f]=el.dataset.f==='w'?wIn(el.value.slice(0,8)):el.value.slice(0,6);saveCur()},
  wub:el=>{setBar(el.value);$('wuo').innerHTML=wuOut($('wuw').value)},
  plb:el=>{setBar(el.value);$('plo').innerHTML=platesOut($('plw').value)},
  sRest:el=>{st.rest=+el.value;saveSt()},
  sBar:el=>{setBar(el.value)},
  sRange:el=>{st.range=RANGES[+el.value]||RANGES[1];saveSt()},
  sRem:el=>{if(/^\d\d:\d\d$/.test(el.value)){st.remT=el.value;saveSt();const g=$('gcal');if(g)g.innerHTML=gcalLinks([0,1,2,3,4,5,6].filter(d=>(st.plan[d]||[]).length))}}
};

/* ---------- wiring ---------- */
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if(el&&!el.disabled&&ACT[el.dataset.act]){ACT[el.dataset.act](el.dataset,el);return}
  if(e.target.id==='m'){closeM();render()}
});
document.addEventListener('input',e=>{const f=IN[e.target.dataset?.in];if(f)f(e.target)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&cam.on){camClose();return}if(e.key==='Escape'&&spot.on){spotClose();return}
  if(e.key==='Escape'&&navOn){navClose();$('hmenu').focus();return}
  if(e.key==='Escape'&&tBigOn){tBig(false);return}
  if(e.key==='Escape'&&gmOn&&!mOpen){gmClose();return}
  if(gmOn&&!mOpen&&!tBigOn&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){gmGo((e.key==='ArrowRight')===(document.dir!=='rtl')?1:-1);return}
  if(e.key==='Escape'&&mOpen){closeM();render();return}
  const t=e.target;
  if(e.key==='Enter'&&t.dataset?.in==='set'){e.preventDefault();const i=t.dataset.i,j=+t.dataset.j;
    const next=t.dataset.f==='w'?$(`r-${i}-${j}`):$(`c-${i}-${j}`);next?.focus()}
  if(e.key==='Enter'&&t.id==='pq'){e.preventDefault();ACT.pickNew()}
  if(e.key==='Enter'&&t.id==='bwv'){e.preventDefault();ACT.bwAdd()}
  if(e.key==='Enter'&&t.id==='vidIn'){e.preventDefault();ACT.vidSave()}
});
addEventListener('scroll',()=>document.documentElement.classList.toggle('scrolled',scrollY>6),{passive:true});
setInterval(()=>{const c=$('wclock');if(c&&cur)c.textContent=clock(Date.now()-cur.start);const g=$('gclk');if(g&&cur&&gmOn)g.textContent=clock(Date.now()-cur.start)},1000);
document.addEventListener('change',e=>{if(e.target.id!=='bkf')return;const f=e.target.files?.[0];if(!f)return;if(f.size>BK_MAX){$('bkmsg').textContent=T.bkBig;e.target.value='';return}
  f.text().then(t=>{e.target.value='';$('bk').value=t;ACT.importB()}).catch(()=>{$('bkmsg').textContent=T.badBackup})});
/* gym mode: swipe between sets */
{const g=$('gym');let x0=null,y0=0;g.addEventListener('pointerdown',e=>{if(e.target.closest('input,button'))return;x0=e.clientX;y0=e.clientY});
 g.addEventListener('pointerup',e=>{if(x0==null)return;const dx=e.clientX-x0,dy=e.clientY-y0;x0=null;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)gmGo((dx<0)===(document.dir!=='rtl')?1:-1)});}

function applyLang(){
  T=uTx(TX[lang]);const r=document.documentElement;r.lang=lang;r.dir=L1().dir;document.title=T.title;
  $('h1').innerHTML='HYPERION<em>X</em>';$('t-now').textContent=T.now;$('t-lib').textContent=T.lib;$('t-pg').textContent=T.tabPg;$('t-me').textContent=T.meTab;$('t-stats').textContent=T.stats;
  $('hset').textContent=T.settings;$('hmenu').setAttribute('aria-label',T.nvMenu);
  $('trest').textContent=T.rest;$('tskip').textContent=T.skip;$('tbl').textContent=T.rest;$('tbskip').textContent=T.skip;$('tcol').textContent=T.tCollapse;$('texp').setAttribute('aria-label',T.tExpand);$('tbig').setAttribute('aria-label',T.tH);$('gym').setAttribute('aria-label',T.gmBtn);$('toastu').textContent=T.undo;
  if(status)status=`<p class="sub">${T.saveFail}</p>`;
}

addEventListener('claude:export',e=>{const c=T.cols;e.detail.setRows('#view',hist.flatMap(w=>w.ex.map(x=>({[c[0]]:fmtD(w.start),[c[1]]:nm(w.name),[c[2]]:nm(x.name),[c[3]]:doneSets(x).map(s=>first(s.w,'0')+'×'+s.r).join(', ')}))))});

/* a finish that saved the workout to history but could not clear the in-progress copy leaves both; if the copy adds no logged set,
   it is the same workout and is closed (only untouched planned sets are dropped, as a normal finish does) */
if(cur&&cur.id){const h=hist.find(x=>x.id===cur.id),sig=ex=>JSON.stringify(ex.map(e=>[e.name,e.sets.filter(s=>s.done).map(s=>[String(s.w),String(s.r)])]).filter(e=>e[1].length));
  if(h&&sig(h.ex)===sig(cur.ex)){cur=null;saveCur()}}
applyLang();
const hot=window.claude?.hot;
hot?.snapshot?.(()=>({tab,libG}));
const boot=d=>{if(d&&TABS.includes(d.tab))tab=d.tab;if(d&&LIB[d.libG])libG=d.libG;render();if(tm)runT();wake()};
hot?.ready?hot.ready(boot):boot(hot?.data);
connect();
/* B1: find out at start whether this browser lets the app save at all (rewrites one existing key with its own value; adds nothing) */
lsProbe();if(lsBad())lsWarn();
}

/* ---------- scroll lock: while a sheet, the menu, gym mode, the big timer or the camera is open, the page behind stays put.
   overscroll-behavior alone does not stop iPhone from scrolling the page when the sheet has nothing to scroll. ---------- */
(()=>{let lockY=0,locked=false,q=0;
  const open=()=>!!(document.querySelector('#m.on,#nav.on')||['gym','tbig'].some(id=>{const e=document.getElementById(id);return e&&!e.hidden})||document.getElementById('cam')||document.getElementById('spot'));
  const sync=()=>{q=0;const want=open();if(want===locked)return;const b=document.body;
    if(want){lockY=scrollY;Object.assign(b.style,{position:'fixed',top:-lockY+'px',left:'0',right:'0',width:'100%'});b.classList.add('locked')}
    else{Object.assign(b.style,{position:'',top:'',left:'',right:'',width:''});b.classList.remove('locked');scrollTo(0,lockY)}
    locked=want};
  new MutationObserver(()=>{if(!q){q=1;queueMicrotask(sync)}}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
  sync()})();
