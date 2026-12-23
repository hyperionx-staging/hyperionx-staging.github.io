'use strict';
/* Exercise demos: a jointed figure posed by two keyframes (A = start, B = end) and animated A→B→A.
   Side view faces right (+x). Angles are degrees measured from straight down, positive toward +x
   (90 = pointing right, 180 = up). Screen y grows downward; the floor is at y = 150.
   Hands and feet are usually given as target points; elbows and knees are solved with two-bone IK
   (eb / kb choose which way the joint bends). */
const RIG={t:46,ua:25,fa:23,th:34,sh:32,ft:11,hd:15};
const dirv=a=>{const r=a*Math.PI/180;return[Math.sin(r),Math.cos(r)]};
const addv=(p,v,l=1)=>[p[0]+v[0]*l,p[1]+v[1]*l];
function ik(R,T,l1,l2,bend){
  let dx=T[0]-R[0],dy=T[1]-R[1],d=Math.hypot(dx,dy)||.001;const m=l1+l2-.01;
  if(d>m){dx*=m/d;dy*=m/d;d=m}
  const th=Math.atan2(dy,dx),a=Math.acos(Math.max(-1,Math.min(1,(l1*l1+d*d-l2*l2)/(2*l1*d)))),g=th+bend*a;
  return[[R[0]+l1*Math.cos(g),R[1]+l1*Math.sin(g)],[R[0]+dx,R[1]+dy]];
}
function sidePose(s){
  const H=s.hip;let t=s.t??0;
  if(s.shAt)t=Math.atan2(s.shAt[0]-H[0],-(s.shAt[1]-H[1]))*180/Math.PI;
  const tv=[Math.sin(t*Math.PI/180),-Math.cos(t*Math.PI/180)],S=addv(H,tv,RIG.t),N=addv(S,tv,RIG.hd);
  const arm=(hand,hr,ua,fa,eb,hh,ar)=>{
    if(ar){ua=-t+ar[0];fa=-t+ar[1]}
    if(ua!=null){const E=addv(S,dirv(ua),RIG.ua);return[E,addv(E,dirv(fa),RIG.fa)]}
    const W=hand||(hh?addv(H,hh):addv(S,hr||[1,47]));return ik(S,W,RIG.ua,RIG.fa,eb??1)};
  const leg=(foot,th,sn,kb,ft,kn)=>{let K,A;
    if(kn){K=kn;A=addv(K,dirv(sn??-90),RIG.sh)}
    else if(th!=null){K=addv(H,dirv(th),RIG.th);A=addv(K,dirv(sn),RIG.sh)}
    else[K,A]=ik(H,foot||[H[0]+3,146],RIG.th,RIG.sh,kb??-1);
    return[K,A,addv(A,dirv(ft??90),RIG.ft)]};
  const[E,W]=arm(s.hand,s.hr,s.ua,s.fa,s.eb,s.hh,s.ar);
  const two=s.hand2||s.hr2||s.ua2!=null;
  const[E2,W2]=two?arm(s.hand2,s.hr2,s.ua2,s.fa2,s.eb2??s.eb,null,null):[E,W];
  const[K,A,T]=leg(s.foot,s.th,s.sn,s.kb,s.ft,s.kn);
  const[K2,A2,T2]=(s.foot2||s.th2!=null)?leg(s.foot2,s.th2,s.sn2,s.kb2??s.kb,s.ft2??s.ft,null):[K,A,T];
  return{H,S,N,E,W,K,A,T,E2,W2,K2,A2,T2,two,legs2:!!(s.foot2||s.th2!=null)};
}
/* Front view (also used as a top-down view for lying flyes). h = right hand offset from the right shoulder;
   the left hand mirrors it unless h2 is given. hA puts both hands at one point (clasped). */
function frontPose(s){
  const cx=100,hy=s.hy??80,ts=s.ts??1,Sy=hy-RIG.t*ts+(s.sy??0);
  const SR=[cx+16,Sy],SL=[cx-16,Sy],HR=[cx+8,hy],HL=[cx-8,hy],N=[cx,Sy-14];
  const h=s.h||[2,46],h2=s.h2||h;
  const WR=s.hA?[s.hA[0]+3,s.hA[1]]:[SR[0]+h[0],SR[1]+h[1]],WL=s.hA?[s.hA[0]-3,s.hA[1]]:[SL[0]-h2[0],SL[1]+h2[1]];
  const[ER,wr]=ik(SR,WR,RIG.ua,RIG.fa,-1),[EL,wl]=ik(SL,WL,RIG.ua,RIG.fa,1);
  const f=s.f||[3,66],AR=[HR[0]+f[0],hy+f[1]],AL=[HL[0]-f[0],hy+f[1]];
  const[KR,ar]=ik(HR,AR,RIG.th,RIG.sh,-1),[KL,al]=ik(HL,AL,RIG.th,RIG.sh,1);
  return{SR,SL,HR,HL,N,ER,EL,WR:wr,WL:wl,KR,KL,AR:ar,AL:al,Sy,hy};
}
const lerp=(a,b,p)=>typeof a==='number'&&typeof b==='number'?a+(b-a)*p:Array.isArray(a)&&Array.isArray(b)?a.map((x,i)=>lerp(x,b[i],p)):p<.5?a:b;
const mix=(A,B,p)=>{const o={};for(const k of new Set([...Object.keys(A),...Object.keys(B)]))o[k]=k in A&&k in B?lerp(A[k],B[k],p):(A[k]??B[k]);return o};

/* Props drawn behind the figure, in the 0..200 × -24..158 box. */
const PR={
  flat:'<rect x="58" y="109" width="82" height="7" rx="2"/><rect x="64" y="116" width="5" height="34"/><rect x="129" y="116" width="5" height="34"/>',
  incline:'<path d="M66 114 L114 80" stroke-width="8" stroke-linecap="round"/><rect x="56" y="112" width="40" height="6" rx="2"/><rect x="70" y="118" width="5" height="32"/>',
  decline:'<path d="M72 96 L134 122" stroke-width="8" stroke-linecap="round"/><rect x="96" y="112" width="5" height="38"/><circle cx="58" cy="114" r="5"/>',
  seat:'<rect x="62" y="115" width="44" height="6" rx="2"/><rect x="80" y="121" width="5" height="29"/>',
  seatBack:'<rect x="62" y="115" width="44" height="6" rx="2"/><rect x="80" y="121" width="5" height="29"/><path d="M66 116 L58 66" stroke-width="7" stroke-linecap="round"/>',
  lowSeat:'<rect x="52" y="133" width="40" height="6" rx="2"/><rect x="124" y="118" width="6" height="32" rx="2"/>',
  bars:'<path d="M98 52 L136 52" stroke-width="5" stroke-linecap="round"/><rect x="128" y="52" width="5" height="98"/>',
  pullbar:'<path d="M60 -12 L150 -12" stroke-width="5" stroke-linecap="round"/><rect x="146" y="-12" width="5" height="162"/>',
  dbBench:'<rect x="98" y="112" width="62" height="7" rx="2"/><rect x="104" y="119" width="5" height="31"/><rect x="150" y="119" width="5" height="31"/>',
  hipBench:'<rect x="126" y="108" width="46" height="7" rx="2"/><rect x="160" y="115" width="5" height="35"/>',
  backext:'<path d="M90 112 L60 142" stroke-width="7" stroke-linecap="round"/><circle cx="104" cy="104" r="7"/><rect x="48" y="142" width="22" height="5" rx="2"/>',
  legpress:'<path d="M30 92 L62 126" stroke-width="7" stroke-linecap="round"/><rect x="58" y="124" width="34" height="6" rx="2"/><rect x="70" y="130" width="5" height="20"/>',
  legcurl:'<rect x="40" y="112" width="104" height="7" rx="2"/><rect x="50" y="119" width="5" height="31"/><rect x="132" y="119" width="5" height="31"/>',
  preacher:'<rect x="62" y="115" width="40" height="6" rx="2"/><rect x="78" y="121" width="5" height="29"/><path d="M104 64 L124 90" stroke-width="7" stroke-linecap="round"/><rect x="118" y="90" width="5" height="60"/>',
  bulg:'<rect x="28" y="117" width="44" height="6" rx="2"/><rect x="34" y="123" width="5" height="27"/><rect x="62" y="123" width="5" height="27"/>',
  topBench:'<rect x="86" y="14" width="28" height="140" rx="6" opacity=".55"/>',
  stack:'<rect x="176" y="-22" width="10" height="172" rx="2" opacity=".6"/>',
  stackL:'<rect x="14" y="-22" width="10" height="172" rx="2" opacity=".6"/><rect x="176" y="-22" width="10" height="172" rx="2" opacity=".6"/>'
};
const stand={hip:[95,80],t:0,foot:[98,146]};
/* Patterns: v view, pr props, eq equipment, an cable anchor(s), A/B keyframes, d duration in ms. */
const PAT={
  squat:{eq:'bar',A:{hip:[95,79],t:4,foot:[100,146],hr:[-3,3],eb:1},B:{hip:[76,110],t:40,foot:[100,146],hr:[-3,3],eb:1}},
  goblet:{eq:'db',A:{hip:[95,79],t:2,foot:[100,146],hr:[13,14],eb:-1},B:{hip:[78,112],t:24,foot:[100,146],hr:[13,14],eb:-1}},
  hack:{pr:'<path d="M58 140 L104 20" stroke-width="8" stroke-linecap="round"/>',eq:'',A:{hip:[86,84],t:22,foot:[106,146],hr:[6,6],eb:-1},B:{hip:[70,112],t:22,foot:[106,146],hr:[6,6],eb:-1}},
  deadlift:{eq:'bar',A:{hip:[80,103],t:58,hand:[106,136],foot:[100,146]},B:{hip:[95,80],t:0,hand:[98,82],foot:[100,146]}},
  rdl:{eq:'bar',A:{hip:[95,80],t:0,hand:[98,82],foot:[100,146]},B:{hip:[84,82],t:72,hand:[128,114],foot:[100,146]}},
  row:{eq:'bar',A:{hip:[84,82],t:72,hand:[128,115],foot:[100,146]},B:{hip:[84,82],t:70,hand:[110,94],foot:[100,146],eb:-1}},
  dbrow:{pr:PR.dbBench,eq:'db',A:{hip:[80,84],t:86,hand:[124,126],hand2:[128,112],foot:[72,146],foot2:[92,146],eb:-1},B:{hip:[80,84],t:86,hand:[106,92],hand2:[128,112],foot:[72,146],foot2:[92,146],eb:-1}},
  bench:{pr:PR.flat,eq:'bar',A:{hip:[78,103],t:90,hand:[125,56],foot:[50,146],kb:1,eb:1},B:{hip:[78,103],t:90,hand:[123,92],foot:[50,146],kb:1,eb:1}},
  incline:{pr:PR.incline,eq:'bar',A:{hip:[78,106],t:55,hand:[120,32],foot:[48,146],kb:1,eb:1},B:{hip:[78,106],t:55,hand:[118,70],foot:[48,146],kb:1,eb:1}},
  decline:{pr:PR.decline,eq:'bar',A:{hip:[80,96],t:115,hand:[124,68],foot:[56,112],kb:1,eb:1},B:{hip:[80,96],t:115,hand:[123,104],foot:[56,112],kb:1,eb:1}},
  mpress:{pr:PR.seatBack+'<rect x="128" y="40" width="6" height="110" rx="2" opacity=".6"/>',eq:'handle',A:{hip:[76,112],t:-10,hand:[98,64],th:90,sn:2,eb:1},B:{hip:[76,112],t:-10,hand:[118,62],th:90,sn:2,eb:1}},
  crossover:{v:'front',pr:PR.stackL,eq:'cable',an:[[181,-20],[19,-20]],A:{h:[38,-8]},B:{h:[-12,40]}},
  mfly:{v:'front',pr:'<rect x="76" y="20" width="48" height="70" rx="6" opacity=".45"/>',eq:'handle',A:{h:[44,2]},B:{h:[-11,2]}},
  dbfly:{v:'front',pr:PR.topBench,eq:'db',A:{h:[44,6]},B:{h:[-11,-2]}},
  dips:{pr:PR.bars,A:{hip:[90,46],t:20,hand:[112,51],th:-12,sn:-75,ft:-10,eb:-1},B:{hip:[90,68],t:24,hand:[112,51],th:-12,sn:-75,ft:-10,eb:-1}},
  tdips:{pr:PR.bars,A:{hip:[100,49],t:4,hand:[110,51],th:-12,sn:-75,ft:-10,eb:-1},B:{hip:[100,70],t:6,hand:[110,51],th:-12,sn:-75,ft:-10,eb:-1}},
  pushup:{A:{hip:[92,118],t:62,hand:[130,146],foot:[26,140],ft:125,eb:-1},B:{hip:[90,132],t:76,hand:[132,146],foot:[26,140],ft:125,eb:-1}},
  pullup:{pr:PR.pullbar,A:{hip:[96,84],t:-4,hand:[100,-10],th:-10,sn:-60,ft:30,eb:-1},B:{hip:[97,53],t:-2,hand:[100,-10],th:-10,sn:-60,ft:30,eb:-1}},
  pulldown:{pr:PR.seat+'<rect x="114" y="100" width="18" height="7" rx="3"/>',eq:'cable',an:[[100,-22]],A:{hip:[88,112],t:-4,hand:[93,20],th:90,sn:0},B:{hip:[88,112],t:-14,hand:[95,68],th:90,sn:0}},
  crow:{pr:PR.lowSeat,eq:'cable',an:[[184,132]],A:{hip:[70,128],t:24,hand:[136,90],foot:[122,138],kb:1,ft:170},B:{hip:[70,128],t:-6,hand:[96,108],foot:[122,138],kb:1,ft:170,eb:1}},
  pullover:{pr:PR.flat,eq:'db',A:{hip:[78,103],t:90,hand:[168,114],foot:[50,146],kb:1,eb:-1},B:{hip:[78,103],t:90,hand:[124,58],foot:[50,146],kb:1,eb:-1}},
  shrug:{v:'front',eq:'db',A:{sy:0,h:[4,46]},B:{sy:-8,h:[4,46]}},
  backext:{pr:PR.backext,A:{hip:[104,96],t:135,ar:[30,150],foot:[54,142],ft:150},B:{hip:[104,96],t:46,ar:[30,150],foot:[54,142],ft:150}},
  calf:{eq:'db',A:{hip:[95,80],foot:[97,146],ft:90,hr:[1,47]},B:{hip:[95,71],foot:[96,139],ft:125,hr:[1,47]}},
  hipthrust:{pr:PR.hipBench,eq:'hipbar',A:{hip:[100,134],shAt:[134,104],foot:[70,146],kb:1,hh:[6,-8]},B:{hip:[96,104],shAt:[138,100],foot:[70,146],kb:1,hh:[6,-8]}},
  legext:{pr:PR.seatBack,eq:'pad',A:{hip:[84,112],t:-6,th:90,sn:4,ft:90,hand:[92,120]},B:{hip:[84,112],t:-6,th:90,sn:86,ft:170,hand:[92,120]}},
  legcurl:{pr:PR.legcurl,eq:'pad',A:{hip:[96,106],t:90,th:-90,sn:-90,ft:0,hand:[146,118],eb:1},B:{hip:[96,106],t:90,th:-90,sn:-196,ft:-110,hand:[146,118],eb:1}},
  legpress:{pr:PR.legpress,eq:'sled',A:{hip:[72,120],t:-48,foot:[132,80],kb:1,ft:150,hand:[84,126]},B:{hip:[72,120],t:-48,foot:[104,98],kb:1,ft:150,hand:[84,126]}},
  lunge:{eq:'db',A:{hip:[98,84],foot:[124,146],foot2:[66,140],ft2:125,hr:[1,47]},B:{hip:[95,112],foot:[124,146],foot2:[66,140],ft2:125,hr:[1,47]}},
  bulgarian:{pr:PR.bulg,eq:'db',A:{hip:[100,86],foot:[124,146],foot2:[58,113],ft2:-80,hr:[1,47]},B:{hip:[96,110],foot:[124,146],foot2:[58,113],ft2:-80,hr:[1,47]}},
  ohp:{eq:'bar',A:{...stand,hand:[105,36],eb:-1},B:{...stand,hand:[98,-12],eb:-1}},
  frontraise:{eq:'db',A:{...stand,hand:[98,82]},B:{...stand,hand:[142,36]}},
  facepull:{pr:PR.stack,eq:'cable',an:[[180,18]],A:{...stand,hand:[142,24],eb:1},B:{...stand,hand:[114,14],eb:1}},
  curl:{eq:'bar',A:{...stand,hand:[99,82],eb:1},B:{...stand,hand:[108,42],eb:1}},
  cablecurl:{pr:PR.stack,eq:'cable',an:[[178,146]],A:{...stand,hand:[100,82],eb:1},B:{...stand,hand:[108,42],eb:1}},
  preacher:{pr:PR.preacher,eq:'bar',A:{hip:[84,112],t:8,ua:40,fa:52,th:90,sn:0},B:{hip:[84,112],t:8,ua:40,fa:165,th:90,sn:0}},
  pushdown:{pr:PR.stack,eq:'cable',an:[[114,-22]],A:{...stand,hand:[118,60],eb:1},B:{...stand,hand:[101,82],eb:1}},
  ohext:{eq:'db',A:{...stand,ua:172,fa:-15},B:{...stand,ua:172,fa:176}},
  skull:{pr:PR.flat,eq:'bar',A:{hip:[78,103],t:90,ua:166,fa:104,foot:[50,146],kb:1},B:{hip:[78,103],t:90,ua:166,fa:178,foot:[50,146],kb:1}},
  wrist:{pr:PR.seat,eq:'db',A:{hip:[84,112],t:22,ua:20,fa:86,th:90,sn:0},B:{hip:[84,112],t:22,ua:20,fa:100,th:90,sn:0}},
  plank:{d:3200,A:{hip:[88,134],t:75,ua:0,fa:90,foot:[24,142],ft:130},B:{hip:[88,131],t:75,ua:0,fa:90,foot:[24,142],ft:130}},
  sideplank:{d:3000,A:{hip:[88,140],t:76,ua:0,fa:90,foot:[24,142],ft:130},B:{hip:[88,128],t:73,ua:0,fa:90,foot:[24,142],ft:130}},
  legraise:{pr:PR.pullbar,A:{hip:[96,84],t:-2,hand:[100,-10],th:0,sn:0,ft:60},B:{hip:[94,84],t:-8,hand:[100,-10],th:92,sn:92,ft:150}},
  ccrunch:{pr:PR.stack,eq:'cable',an:[[106,-22]],A:{hip:[92,114],t:10,hr:[9,-3],kn:[92,147],sn:-90,ft:-170,eb:-1},B:{hip:[90,114],t:78,hr:[8,5],kn:[92,147],sn:-90,ft:-170,eb:-1}},
  twist:{v:'front',eq:'db',d:2000,A:{hy:136,ts:.85,hA:[70,112],f:[22,-4]},B:{hy:136,ts:.85,hA:[130,112],f:[22,-4]}},
  abwheel:{eq:'wheel',A:{hip:[82,114],t:61,hand:[124,140],kn:[80,147],sn:-90,ft:-170},B:{hip:[92,128],t:84,hand:[178,140],kn:[80,147],sn:-90,ft:-170}},
  crunch:{A:{hip:[84,140],t:90,hr:[10,-7],foot:[60,146],kb:1,eb:-1},B:{hip:[84,140],t:62,hr:[10,-7],foot:[60,146],kb:1,eb:-1}},
  bicycle:{d:1800,A:{hip:[84,140],t:66,hr:[10,-7],foot:[38,120],foot2:[70,112],kb:1,eb:-1},B:{hip:[84,140],t:66,hr:[10,-7],foot:[70,112],foot2:[38,120],kb:1,eb:-1}},
  climber:{d:1200,A:{hip:[92,118],t:62,hand:[130,146],foot:[26,140],foot2:[98,140],ft:125,eb:-1},B:{hip:[92,118],t:62,hand:[130,146],foot:[98,140],foot2:[26,140],ft:125,eb:-1}},
  uprow:{v:'front',eq:'fbar',A:{h:[-9,46]},B:{h:[-7,8]}},
  lateral:{v:'front',eq:'db',A:{h:[4,46]},B:{h:[44,2]}},
  cablelat:{v:'front',pr:'<rect x="14" y="-22" width="10" height="172" rx="2" opacity=".6"/>',eq:'cable',an:[[19,146]],one:1,A:{h:[4,46],h2:[4,46]},B:{h:[44,2],h2:[4,46]}},
  reardelt:{v:'front',eq:'db',A:{hy:86,ts:.5,h:[2,40]},B:{hy:86,ts:.5,h:[44,4]}},
  dbpress:{v:'front',eq:'db',A:{h:[20,-4]},B:{h:[6,-46]}},
  arnold:{v:'front',eq:'db',A:{h:[0,-6]},B:{h:[6,-46]}}
};
/* Exercise → [pattern, equipment override]. */
const DEMO={
  'לחיצת חזה במוט':['bench'],'לחיצת חזה בשיפוע עליון':['incline'],'פרפר במשקולות':['dbfly'],'מקבילים':['dips'],'קרוסאובר':['crossover'],'לחיצת חזה במשקולות':['bench','db'],
  'לחיצת חזה במכונה':['mpress'],'לחיצת חזה בשיפוע שלילי':['decline'],'פרפר במכונה':['mfly'],'שכיבות סמיכה':['pushup'],
  'מתח':['pullup'],'חתירה במוט':['row'],'פולי עליון':['pulldown'],'חתירה בכבל':['crow'],'דדליפט':['deadlift'],'חתירה במשקולת':['dbrow'],'חתירת T':['row'],
  'מתח בסופינציה':['pullup'],'פולאובר':['pullover'],'שראגס':['shrug'],'היפר אקסטנשן':['backext'],
  'סקוואט':['squat'],'דדליפט רומני':['rdl'],'לחיצת רגליים':['legpress'],'סקוואט בולגרי':['bulgarian'],'כפיפת ברכיים':['legcurl'],'היפ תראסט':['hipthrust'],
  'פשיטת ברכיים':['legext'],'מכרעים':['lunge'],'גובלט סקוואט':['goblet'],'האק סקוואט':['hack'],'תאומים':['calf'],
  'לחיצת כתפיים במוט':['ohp'],'הרחקה לצדדים':['lateral'],'פייס פול':['facepull'],'לחיצת ארנולד':['arnold'],'הרחקה אחורית':['reardelt'],'לחיצת כתפיים במשקולות':['dbpress'],
  'הרחקה לצדדים בכבל':['cablelat'],'הרמה קדמית':['frontraise'],'חתירה אנכית':['uprow'],
  'כפיפת מרפקים במוט':['curl'],'פשיטת מרפקים בכבל':['pushdown'],'פטישים':['curl','db'],'פשיטה מעל הראש':['ohext'],'כפיפה בספסל סקוט':['preacher'],'לחיצה צרפתית':['skull'],
  'כפיפת מרפקים במשקולות':['curl','db'],'לחיצת חזה צרה':['bench'],'כפיפה בכבל':['cablecurl'],'מקבילים לטרייספס':['tdips'],'כפיפת שורש כף יד':['wrist'],
  'פלאנק':['plank'],'הרמות רגליים בתלייה':['legraise'],'כפיפות בטן בכבל':['ccrunch'],'טוויסט רוסי':['twist'],'גלגל בטן':['abwheel'],'פלאנק צידי':['sideplank'],
  'כפיפות בטן':['crunch'],'אופניים':['bicycle'],'מטפס הרים':['climber']
};

/* ---------- drawing ---------- */
const P2=p=>p[0].toFixed(1)+' '+p[1].toFixed(1);
const seg=(a,b,w,c)=>`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const dot=(p,r,c)=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}" fill="${c}"/>`;
function hlParts(name){const m=(MUS[name]||[[],[]])[0],has=k=>m.some(x=>k.includes(x));
  return{torso:has(['ch','ab','lt','ub','lb']),sh:has(['fd','sd']),ua:has(['bi','tr']),fa:has(['fa']),th:has(['qd','hm']),hip:has(['gl']),shin:has(['cf'])}}
function eqAt(kind,p,front){
  if(kind==='bar')return front?'':`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="13" fill="var(--eq)"/><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="var(--bg)"/>`;
  if(kind==='db')return `<rect x="${(p[0]-8).toFixed(1)}" y="${(p[1]-2.5).toFixed(1)}" width="16" height="5" rx="2" fill="var(--eq)"/>${dot([p[0]-7,p[1]],4.5,'var(--eq)')}${dot([p[0]+7,p[1]],4.5,'var(--eq)')}`;
  if(kind==='handle'||kind==='cable')return dot(p,3.5,'var(--eq)');
  if(kind==='wheel')return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="8" fill="none" stroke="var(--eq)" stroke-width="3.5"/>`;
  return '';
}
function drawSide(j,pat,eq,hl){
  const C='var(--mus)',F='var(--sil)',R='var(--hi)',R2='var(--hi2)',c=(on,far)=>on?(far?R2:R):(far?F:C);
  let s='';
  if(eq==='cable')for(const a of pat.an)s+=seg(a,j.W,1.6,'var(--eq)')+dot(a,4,'var(--eq)');
  /* far limbs */
  if(j.legs2){s+=seg(j.H,j.K2,14,c(hl.th,1))+seg(j.K2,j.A2,11,c(hl.shin,1))+seg(j.A2,j.T2,6,F)}
  if(j.two){s+=seg(j.S,j.E2,10,c(hl.ua,1))+seg(j.E2,j.W2,8,c(hl.fa,1))}
  /* torso + head */
  s+=seg(j.H,j.S,22,c(hl.torso))+dot(j.H,11,c(hl.hip))+seg(j.S,j.N,6,C)+dot(j.N,9.5,C);
  /* near leg, near arm */
  s+=seg(j.H,j.K,15,c(hl.th))+seg(j.K,j.A,12,c(hl.shin))+seg(j.A,j.T,7,C);
  if(eq==='sled'){const v=[j.A[0]-j.H[0],j.A[1]-j.H[1]],l=Math.hypot(...v)||1,n=[-v[1]/l,v[0]/l];s+=seg(addv(j.A,n,22),addv(j.A,n,-22),7,'var(--eq)')}
  if(eq==='pad')s+=dot(addv(j.A,[0,0]),6,'var(--eq)');
  if(eq==='hipbar')s+=`<circle cx="${(j.H[0]+2).toFixed(1)}" cy="${(j.H[1]-13).toFixed(1)}" r="13" fill="var(--eq)"/>`;
  s+=dot(j.S,7.5,c(hl.sh))+seg(j.S,j.E,11,c(hl.ua))+seg(j.E,j.W,9,c(hl.fa))+dot(j.W,4.5,C);
  s+=eqAt(eq,j.W,false);
  return s;
}
function drawFront(j,pat,eq,hl){
  const C='var(--mus)',R='var(--hi)',c=on=>on?R:C;let s='';
  if(eq==='cable'){const an=pat.an;s+=seg(an[0],j.WR,1.6,'var(--eq)')+dot(an[0],4,'var(--eq)');if(!pat.one&&an[1])s+=seg(an[1],j.WL,1.6,'var(--eq)')+dot(an[1],4,'var(--eq)')}
  s+=seg(j.HR,j.KR,15,c(hl.th))+seg(j.KR,j.AR,12,c(hl.shin))+seg(j.HL,j.KL,15,c(hl.th))+seg(j.KL,j.AL,12,c(hl.shin));
  s+=`<path d="M${P2(j.SL)} L${P2(j.SR)} L${P2([j.HR[0]+3,j.hy])} L${P2([j.HL[0]-3,j.hy])} Z" fill="${c(hl.torso)}" stroke="${c(hl.torso)}" stroke-width="12" stroke-linejoin="round"/>`;
  s+=seg([100,j.Sy],j.N,6,C)+dot(j.N,9.5,C);
  for(const[S,E,W]of[[j.SR,j.ER,j.WR],[j.SL,j.EL,j.WL]])s+=dot(S,7.5,c(hl.sh))+seg(S,E,11,c(hl.ua))+seg(E,W,9,c(hl.fa))+dot(W,4.5,C);
  if(eq==='fbar')s+=seg([j.WL[0]-18,j.WL[1]],[j.WR[0]+18,j.WR[1]],4,'var(--eq)');
  else if(eq)s+=eqAt(eq==='cable'?'handle':eq,j.WR,true)+(eq==='cable'&&pat.one?'':eqAt(eq==='cable'?'handle':eq,j.WL,true));
  return s;
}
/* Frame of an exercise demo at phase p (0 = start, 1 = end). */
function demoFrame(name,p){
  const d=DEMO[name];if(!d)return'';const pat=PAT[d[0]],eq=d[1]??pat.eq??'',hl=hlParts(name),s=mix(pat.A,pat.B,p);
  const body=pat.v==='front'?drawFront(frontPose(s),pat,eq,hl):drawSide(sidePose(s),pat,eq,hl);
  return `<g fill="var(--pr)" stroke="var(--pr)" stroke-width="0">${pat.pr||''}</g><line x1="0" y1="151" x2="200" y2="151" stroke="var(--line)" stroke-width="2"/>${body}`;
}
const demoDur=name=>PAT[DEMO[name]?.[0]]?.d||2600;
