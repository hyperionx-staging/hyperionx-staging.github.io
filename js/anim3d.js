'use strict';
/* 3D exercise demos: a rigged human model (models/body.glb, Mixamo "X Bot") posed every frame from the
   movement data in js/anim.js. The pose gives targets (pelvis, torso direction, hands, feet, elbow and knee
   directions); the model's own arms and legs reach them with two-bone IK, so its proportions stay human.
   Working muscles are painted on the skin. Units are metres; the figure faces +X, its right side is +Z. */
const K3=1/92;
let G3=null;

function addScript(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s)})}
function load3(){
  if(load3.p)return load3.p;
  return load3.p=(window.THREE?Promise.resolve():addScript('js/three.min.js'))
    .then(()=>THREE.GLTFLoader?0:addScript('js/three-extras.js'))
    .then(()=>new Promise((ok,no)=>new THREE.GLTFLoader().load('models/body.glb',ok,undefined,no)))
    .then(g=>{load3.gltf=g})
    .catch(e=>{load3.p=null;throw e});
}

/* Per-pattern 3D facts: cam [azimuth°, elevation°], v3 custom build, dep (front arms reach forward), flat (open hands). */
/* gw: hand distance from the midline (m), ew: how far out the elbows point. Behind-the-body cameras for back work. */
const GRIP={bench:{gw:.34,ew:.5},incline:{gw:.32,ew:.48},decline:{gw:.34,ew:.5},pullup:{gw:.42,ew:.62,cam:[-115,8]},pulldown:{gw:.42,ew:.62,cam:[-112,12]},
  row:{gw:.27,ew:.4},deadlift:{gw:.24,ew:.3},rdl:{gw:.24,ew:.3},squat:{gw:.4,ew:.55},hack:{gw:.3},ohp:{gw:.27,ew:.42},mpress:{gw:.3,ew:.5},
  curl:{gw:.2,ew:.22},skull:{gw:.13,ew:.2},crow:{gw:.07,ew:.25},pushdown:{gw:.1,ew:.22},cablecurl:{gw:.17,ew:.22},preacher:{gw:.17,ew:.24},
  facepull:{gw:[.12,.3],ew:.55},pushup:{gw:.3,ew:.45},hipthrust:{gw:.36,ew:.45},dips:{gw:.27,ew:.3},tdips:{gw:.27,ew:.3},legraise:{gw:.36,ew:.5},abwheel:{gw:.18,ew:.25},
  goblet:{gw:.07,ew:.2},ohext:{gw:.06,ew:.14},pullover:{gw:.06,ew:.22}};
const X3={
  goblet:{one:'up',chest:1},pushup:{flat:1},
  crow:{cam:[-28,12],pat:{an:[[150,123]],A:{hip:[64,103],t:24,hand:[119,90],foot:[129,119],kb:-1,ft:15,seated:1},B:{hip:[64,103],t:-4,hand:[84,95],foot:[129,119],kb:-1,ft:15,eb:1,seated:1}}},pullover:{one:'lat'},backext:{flat:1,cam:[-30,12],pat:{A:{hip:[104,96],t:118,ar:[30,150],foot:[54,142],ft:150}}},
  facepull:{cam:[20,10]},hipthrust:{cam:[-25,14]},curl:{pr:.13},cablecurl:{cam:[20,10]},preacher:{pr:.11},pushdown:{cam:[20,10]},ohext:{one:'up'},skull:{pr:.11},
  plank:{flat:1},sideplank:{v3:'side',flat:1},ccrunch:{cam:[20,12]},twist:{v3:'twist',one:'lat'},crunch:{flat:.4,cam:[20,16]},bicycle:{flat:.4,cam:[24,22]},climber:{flat:1},
  crossover:{dep:1,cam:[60,10]},mfly:{dep:1,sit:1,cam:[50,10]},dbfly:{dep:1,v3:'lie',cam:[40,30]},shrug:{cam:[58,8]},uprow:{cam:[58,8],fz:.13},
  lateral:{cam:[60,8]},cablelat:{cam:[60,8]},reardelt:{v3:'bend',cam:[55,14]},dbpress:{cam:[58,8]},arnold:{cam:[58,8]}
};

/* lying or reclining on the back: the 2D patterns lean the torso toward +x, so turn the body face-up */
for(const k of['bench','incline','decline','pullover','skull','crunch','bicycle','hipthrust'])X3[k]={...X3[k],back:1};
const X3N={'מתח בסופינציה':{gw:.15,ew:.22,sup:1.5,cam:[-150,8]}};
const x3of=n=>{const k=DEMO[n][0];return X3N[n]?{...X3[k],...X3N[n]}:X3[k]||{}};
for(const k in GRIP)X3[k]={...GRIP[k],...X3[k],cam:X3[k]?.cam??GRIP[k].cam};
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const sideP=(p,z)=>V((p[0]-100)*K3,(151-p[1])*K3,z);
const frontP=(p,d=0)=>V(d,(151-p[1])*K3,(p[0]-100)*K3);
function ik3(S,W,l1,l2,pole,bias){
  const d=W.clone().sub(S);let L=d.length();const m=l1+l2-.002;if(L>m){d.multiplyScalar(m/L);L=m}
  const dn=d.clone().normalize();
  /* bend direction: the pole's part across the limb, plus a small fixed bias so a nearly straight limb
     keeps a steady bend plane instead of flipping */
  let pn=pole.clone().sub(dn.clone().multiplyScalar(pole.dot(dn)));
  if(bias){const b=bias.clone().sub(dn.clone().multiplyScalar(bias.dot(dn)));pn.add(b.multiplyScalar(.06))}
  if(pn.lengthSq()<1e-8)pn=Math.abs(dn.y)<.9?V(0,1,0).cross(dn):V(1,0,0).cross(dn);pn.normalize();
  const a=Math.acos(Math.max(-1,Math.min(1,(l1*l1+L*L-l2*l2)/(2*l1*L))));
  /* side: across the upper bone, toward the lower bone (defined even when the limb is straight) */
  const side=dn.clone().multiplyScalar(Math.sin(a)).sub(pn.clone().multiplyScalar(Math.cos(a)));
  return[S.clone().add(dn.clone().multiplyScalar(l1*Math.cos(a))).add(pn.multiplyScalar(l1*Math.sin(a))),S.clone().add(d),side];
}

/* The 2D rig has a long torso and short legs; for the 3D model the hips move 9px toward the shoulders and the
   legs grow to match, so shoulders, hands and feet stay where the tuned poses put them. */
const SHIFT=9,RIG3={t:RIG.t-SHIFT,th:38.5,sh:36.5};
function withRig3(f){const keep={t:RIG.t,th:RIG.th,sh:RIG.sh};Object.assign(RIG,RIG3);try{return f()}finally{Object.assign(RIG,keep)}}
function shiftHip(s){
  if(!s.hip||s.th>45||s.seated)return s; /* seated: the hips stay on the seat */
  const H=s.hip;let t=s.t??0;
  if(s.shAt)t=Math.atan2(s.shAt[0]-H[0],-(s.shAt[1]-H[1]))*180/Math.PI;
  const r=t*Math.PI/180;return{...s,hip:[H[0]+Math.sin(r)*SHIFT,H[1]-Math.cos(r)*SHIFT]};
}

/* Targets of exercise n at phase ph (0..1). */
function pose3(n,ph){
  const d=DEMO[n],pk=d[0],x=x3of(n),pat=x.pat?{...PAT[pk],...x.pat}:PAT[pk],s=mix(pat.A,pat.B,ph),o={x,pk};
  if(x.v3==='twist'){
    const L=((s.hA?.[0]??100)-100)*K3,a=L*2.4,up=V(-.62,.78,0).normalize();
    o.pel=V(0,.13,0);o.neckB=o.pel.clone().add(up.clone().multiplyScalar(.42));
    const lat=V(0,0,1).applyAxisAngle(up,a),fwd=up.clone().cross(lat);o.lat=lat;
    const hand=o.neckB.clone().add(fwd.clone().multiplyScalar(.34)).add(up.clone().multiplyScalar(-.16));
    o.wrR=hand.clone().add(lat.clone().multiplyScalar(.035));o.wrL=hand.clone().add(lat.clone().multiplyScalar(-.035));
    o.elR=o.neckB.clone().add(lat.clone().multiplyScalar(.4)).add(up.clone().multiplyScalar(-.3));o.elL=o.neckB.clone().add(lat.clone().multiplyScalar(-.4)).add(up.clone().multiplyScalar(-.3));
    for(const[k,z]of[['R',1],['L',-1]]){o['kn'+k]=V(.36,.5,.13*z);o['an'+k]=V(.66,.3,.1*z);o['to'+k]=V(.76,.33,.11*z)}
    return o;
  }
  if(x.v3==='side'){
    const j=withRig3(()=>sidePose(shiftHip(s))),H=sideP(j.H,0),S=sideP(j.S,0),u=S.clone().sub(H).normalize(),perp=V(-u.y,u.x,0);if(perp.y<0)perp.negate();
    const lift=V(0,.12,0),P=(p,k)=>sideP(p,0).add(perp.clone().multiplyScalar(k)).add(lift);
    o.pel=H.clone().add(lift);o.neckB=S.clone().add(lift);o.lat=perp;
    const shL=P(j.S,-.16),fwd=u.clone().cross(perp);
    o.elL=V(shL.x+.02,.06,0);o.wrL=o.elL.clone().add(V(.02,0,.24));
    o.wrR=P(j.H,.14).add(fwd.clone().multiplyScalar(.04));o.elR=P(j.S,.3).add(fwd.clone().multiplyScalar(-.15));
    for(const[k,z]of[['R',1],['L',-1]]){o['kn'+k]=P(j.K,.09*z);o['an'+k]=P(j.A,.09*z);o['to'+k]=P(j.T,.09*z)}
    return o;
  }
  if(x.v3==='bend'){
    o.pel=V(0,.86,0);o.neckB=V(.36,1.08,0);const h=s.h||[2,46];
    for(const[k,z]of[['R',1],['L',-1]]){const S=V(.36,1.06,.15*z);o['wr'+k]=S.clone().add(V(.03,-h[1]*K3,h[0]*K3*z));o['el'+k]=S.clone().add(V(-.12,-.05,.3*z));
      o['kn'+k]=V(.12,.48,.1*z);o['an'+k]=V(.02,.08,.1*z);o['to'+k]=V(.14,.03,.11*z)}
    return o;
  }
  if(pat.v!=='front'){
    /* hands sit x.gw from the midline (grip width, may change A->B); elbows point out by x.ew */
    const gw=Array.isArray(x.gw)?x.gw[0]+(x.gw[1]-x.gw[0])*ph:x.gw,zh=gw??.2,ze=x.ew??Math.max(.27,zh+.1),zl=.1;
    const j=withRig3(()=>sidePose(shiftHip(s)));
    o.two=j.two;o.pel=sideP(j.H,0);o.neckB=sideP(j.S,0);
    o.elR=sideP(j.E,ze);o.wrR=sideP(j.W,zh);o.elL=sideP(j.E2,-ze);o.wrL=sideP(j.W2,-zh);
    o.knR=sideP(j.K,zl);o.anR=sideP(j.A,zl);o.toR=sideP(j.T,zl);
    o.knL=sideP(j.K2,-zl);o.anL=sideP(j.A2,-zl);o.toL=sideP(j.T2,-zl);
    if(pat.an)o.an=pat.an.map(a=>sideP(a,0));
    if(x.chest){/* one weight held at the chest: hands under the chin, elbows down in front of the ribs */
      const u=o.neckB.clone().sub(o.pel).normalize(),f=V(u.y,-u.x,0);
      for(const[k,z]of[['R',1],['L',-1]]){o['wr'+k]=o.neckB.clone().add(f.clone().multiplyScalar(.2)).add(u.clone().multiplyScalar(-.1)).add(V(0,0,.045*z));
        o['el'+k]=o.neckB.clone().add(f.clone().multiplyScalar(.13)).add(u.clone().multiplyScalar(-.34)).add(V(0,0,.14*z))}}
    if(x.back)for(const k in o)if(o[k]?.isVector3)o[k].z=-o[k].z;
    return o;
  }
  const s3={...s,hy:(s.hy??80)-SHIFT,f:[(s.f||[3,66])[0],(s.f||[3,66])[1]+SHIFT]};
  const j=withRig3(()=>frontPose(s3));
  o.pel=frontP(j.HR).add(frontP(j.HL)).multiplyScalar(.5);o.neckB=frontP([100,j.Sy]);
  for(const[k,z,S2,E2,W2]of[['R',1,j.SR,j.ER,j.WR],['L',-1,j.SL,j.EL,j.WL]]){
    const S=frontP(S2),W=frontP(W2);
    if(x.dep){const dd=W.distanceTo(S),R=.5,D=Math.sqrt(Math.max(0,R*R-dd*dd));W.x+=D;o['el'+k]=S.clone().add(V(-.15,-.2,.3*z))}
    else o['el'+k]=frontP(E2).add(V(-.02,0,0));
    if(x.fz)W.x+=x.fz,o['el'+k].x+=x.fz*.3;
    o['wr'+k]=W;
  }
  o.knR=frontP(j.KR,.02);o.anR=frontP(j.AR);o.toR=o.anR.clone().add(V(.11,-.02,.01));
  o.knL=frontP(j.KL,.02);o.anL=frontP(j.AL);o.toL=o.anL.clone().add(V(.11,-.02,-.01));
  if(pat.an)o.an=pat.an.map(a=>frontP(a,-.12));
  if(x.sit){const dy=o.pel.y-.6;for(const k in o)if(o[k]?.isVector3)o[k].y-=dy;
    for(const[k,z]of[['R',1],['L',-1]]){o['kn'+k]=V(.44,.56,.15*z);o['an'+k]=V(.46,.09,.17*z);o['to'+k]=V(.57,.04,.18*z)}}
  if(x.v3==='lie'){const yh=o.pel.y,top=.55;
    for(const k in o)if(o[k]?.isVector3)o[k].set(o[k].y-yh,top+o[k].x,-o[k].z);
    for(const k of['R','L']){const z=k==='R'?-1:1;o['kn'+k].set(-.45,.62,.12*z);o['an'+k].set(-.62,.08,.16*z);o['to'+k].set(-.5,.03,.17*z)}
  }
  return o;
}

/* ---------- model setup ---------- */
const FINGERS=['Index','Middle','Ring','Pinky'];
/* Muscle region of a skin vertex in the rest pose, from its dominant bone, position and normal.
   L holds landmarks of the rest skeleton: H hips height, A shoulder-joint height, K knee height, arm[] shoulder joints. */
function regionOf(bone,p,n,L){
  const ax=Math.abs(p.x),side=p.x>0?1:-1,inward=-side*n.x,y=p.y,H=L.H,A=L.A;
  if(/Foot|Toe|Head/.test(bone))return'';
  if(/Arm$/.test(bone)&&!/Fore/.test(bone)){const d=p.distanceTo(L.arm[side>0?0:1]);if(d<.1)return n.z>.35?'fd':'sd';return n.z>-.1?'bi':'tr'}
  if(/Shoulder$/.test(bone)){if(n.y>.5||n.z<-.2)return'ub';return n.z>.35&&ax<.17?'ch':ax>.15?'sd':'ub'}
  if(/ForeArm|Hand/.test(bone))return'fa';
  if(/UpLeg$/.test(bone)){if(y>H-.17&&n.z<-.2)return'gl';if(inward>.5&&y>L.K+.2)return'ad';return n.z<-.25?'hm':'qd'}
  if(/Leg$/.test(bone))return n.z<-.1&&y>L.K-.32?'cf':'';
  if(/Neck/.test(bone))return n.z<-.2&&y<L.N+.06?'ub':'';
  if(y>A-.21){if(n.z>.25&&ax<.18&&y<A+.05)return'ch';if(n.z<-.1&&(ax<.13||y>A-.06))return'ub';if(ax>.1&&n.z<.25)return'lt';return n.z>0?'ch':'ub'}
  if(y>=H-.05){if(n.z>.2&&ax<.12)return'ab';if(n.z>-.15)return'ob';if(y<H+.12)return ax<.11?'lb':'';if(ax<.09)return y>H+.17?'lt':'lb';return'lt'}
  return n.z<-.1?'gl':'';
}
function setup3(){
  const T3=THREE,g=load3.gltf,root=new T3.Group(),scene=g.scene;root.add(scene);scene.updateMatrixWorld(true);
  const B={};scene.traverse(o=>{if(o.isBone)B[o.name.replace(/^mixamorig:?/,'')]=o});
  const wp=k=>B[k].getWorldPosition(V(0,0,0));
  const legLen=wp('RightUpLeg').distanceTo(wp('RightLeg'))+wp('RightLeg').distanceTo(wp('RightFoot'));
  const kM=(RIG3.th+RIG3.sh)*K3/legLen;
  const hipC=wp('RightUpLeg').add(wp('LeftUpLeg')).multiplyScalar(.5),shC=wp('RightArm').add(wp('LeftArm')).multiplyScalar(.5);
  const upM=shC.clone().sub(hipC).normalize(),rightM=V(-1,0,0),fwdM=upM.clone().cross(rightM).normalize();rightM.copy(fwdM.clone().cross(upM)).normalize();
  const MmT=new T3.Matrix4().makeBasis(rightM,upM,fwdM).transpose();
  const rest={};for(const k in B)rest[k]=B[k].quaternion.clone();
  const len=(a,b)=>wp(a).distanceTo(wp(b))*kM;
  const L={ua:len('RightArm','RightForeArm'),fa:len('RightForeArm','RightHand'),th:len('RightUpLeg','RightLeg'),sh:len('RightLeg','RightFoot')};
  const footRest=wp('RightToeBase').sub(wp('RightFoot'));
  /* finger curl axes: the model-space Z axis seen from each finger bone's parent */
  const LM={H:wp('Hips').y,A:wp('LeftArm').y,K:wp('LeftLeg').y,N:wp('Neck').y,arm:[wp('LeftArm'),wp('RightArm')]};
  const curl=[],thumbs=[];
  /* finger curl: each joint turns about the axis that swings its finger toward the palm */
  for(const s of['Right','Left']){
    const hand=wp(s+'Hand'),d=wp(s+'HandMiddle1').sub(hand).normalize(),acr=wp(s+'HandIndex1').sub(wp(s+'HandPinky1'));
    const palm=d.clone().cross(acr).normalize();if(palm.x*Math.sign(hand.x)>0)palm.negate();
    const toLocal=(b,ax)=>ax.clone().applyQuaternion(b.parent.getWorldQuaternion(new T3.Quaternion()).invert()).normalize();
    for(const f of FINGERS)for(const i of[1,2,3]){const b=B[s+'Hand'+f+i],c=B[s+'Hand'+f+(i+1)];if(!b||!c)continue;
      const fd=wp(s+'Hand'+f+(i+1)).sub(wp(s+'Hand'+f+i)).normalize();curl.push({b,q0:b.quaternion.clone(),axis:toLocal(b,fd.clone().cross(palm)),sg:1,i})}
    for(const i of[1,2,3]){const b=B[s+'HandThumb'+i];if(!b)continue;const td=wp(s+'HandThumb'+(i+1)).sub(wp(s+'HandThumb'+i)).normalize();
      const goal=wp(s+'HandIndex2').add(wp(s+'HandMiddle2')).multiplyScalar(.5).sub(wp(s+'HandThumb'+i)).normalize();
      thumbs.push({b,q0:b.quaternion.clone(),axis:toLocal(b,td.clone().cross(goal)),sg:1,i})}
  }
  /* skin: muscle region of every vertex, computed once in the bind pose */
  const meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)});
  const surf=meshes.find(m=>/Surface/.test(m.name))||meshes[meshes.length-1],joints=meshes.find(m=>m!==surf);
  const skins=meshes.map(m=>{const ga=m.geometry,pos=ga.attributes.position,nor=ga.attributes.normal,si=ga.attributes.skinIndex,sw=ga.attributes.skinWeight,reg=new Array(pos.count),shorts=new Uint8Array(pos.count);
  const v=V(0,0,0),nv=V(0,0,0),sk=m.skeleton,bm=sk.bones.map((bn,j)=>new T3.Matrix4().multiplyMatrices(bn.matrixWorld,sk.boneInverses[j]));
  const pre=new T3.Matrix4().multiplyMatrices(m.matrixWorld,m.bindMatrixInverse),acc=new T3.Matrix4(),tmp=new T3.Matrix4();
  for(let i=0;i<pos.count;i++){
    const W=[sw.getX(i),sw.getY(i),sw.getZ(i),sw.getW(i)],J=[si.getX(i),si.getY(i),si.getZ(i),si.getW(i)];let bi=J[0],bw=-1,tw=0;
    acc.elements.fill(0);for(let c=0;c<4;c++){if(W[c]>bw){bw=W[c];bi=J[c]}if(W[c]>0){tw+=W[c];const e=bm[J[c]].elements;for(let q=0;q<16;q++)acc.elements[q]+=e[q]*W[c]}}
    if(tw>0)for(let q=0;q<16;q++)acc.elements[q]/=tw;
    tmp.multiplyMatrices(pre,acc).multiply(m.bindMatrix);
    v.fromBufferAttribute(pos,i).applyMatrix4(tmp);nv.fromBufferAttribute(nor,i).transformDirection(tmp);
    const bn=sk.bones[bi].name.replace(/^mixamorig:?/,'');reg[i]=regionOf(bn,v,nv,LM);
    shorts[i]=!/Arm|Hand/.test(bn)&&v.y<LM.H+.07&&v.y>LM.H-.3+(LM.H-v.y>.2?0:0)?1:0;
  }
  ga.setAttribute('color',new T3.BufferAttribute(new Float32Array(pos.count*3),3));
  /* vertex neighbours, for soft edges between colour zones */
  const ix=ga.index.array,nb=Array.from({length:pos.count},()=>new Set());
  for(let k=0;k<ix.length;k+=3){const a=ix[k],b2=ix[k+1],c2=ix[k+2];nb[a].add(b2).add(c2);nb[b2].add(a).add(c2);nb[c2].add(a).add(b2)}
  return{m,reg,shorts,nb:nb.map(x=>Uint32Array.from(x)),base:m===surf?'skin':'joint'}});
  surf.material=new T3.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.6,metalness:0,clearcoat:.08,clearcoatRoughness:.6,envMapIntensity:.5});
  if(joints)joints.material=new T3.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.4,metalness:.25,envMapIntensity:.7});
  for(const m of meshes){m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false}
  root.scale.setScalar(kM);root.updateMatrixWorld(true);
  return{root,B,rest,kM,hipC,MmT,L,footRest,curl,thumbs,skins};
}

/* ---------- scene ---------- */
function make3(){
  _q=new THREE.Quaternion();_q2=new THREE.Quaternion();if(THREE.ColorManagement)THREE.ColorManagement.legacyMode=false;
  const T3=THREE,ren=new T3.WebGLRenderer({antialias:true,alpha:true});
  ren.setPixelRatio(Math.min(2,devicePixelRatio||1));ren.shadowMap.enabled=true;ren.shadowMap.type=T3.PCFSoftShadowMap;
  ren.outputEncoding=T3.sRGBEncoding;ren.toneMapping=T3.ACESFilmicToneMapping;ren.toneMappingExposure=.95;
  const sc=new T3.Scene(),cam=new T3.PerspectiveCamera(28,1,.05,40);
  if(T3.RoomEnvironment){const pm=new T3.PMREMGenerator(ren);sc.environment=pm.fromScene(new T3.RoomEnvironment(),.04).texture;pm.dispose()}
  sc.add(new T3.HemisphereLight(0xffffff,0x6b665f,.2));
  const key=new T3.DirectionalLight(0xffffff,1.9);key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-2.2,right:2.2,top:2.4,bottom:-1.2,near:.5,far:12});key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.0004;key.shadow.radius=4;sc.add(key,key.target);
  const rim=new T3.DirectionalLight(0xdfe8ff,1.2);rim.position.set(-3,2.6,-2.5);sc.add(rim);
  const fc=document.createElement('canvas');fc.width=fc.height=256;const fx=fc.getContext('2d'),gr=fx.createRadialGradient(128,128,0,128,128,128);
  gr.addColorStop(0,'#fff');gr.addColorStop(.55,'#fff');gr.addColorStop(1,'#000');fx.fillStyle=gr;fx.fillRect(0,0,256,256);
  const floorMat=new T3.MeshStandardMaterial({color:0xe2e0dc,roughness:.95,metalness:0,envMapIntensity:.3,transparent:true,alphaMap:new T3.CanvasTexture(fc),depthWrite:false});
  const floor=new T3.Mesh(new T3.CircleGeometry(1.9,72),floorMat);floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;sc.add(floor);
  const M=(c,r,m)=>new T3.MeshStandardMaterial({color:c,roughness:r,metalness:m});
  const mat={red:new T3.Color(0xd0142f),pink:new T3.Color(0xee8290),skin:new T3.Color(0xd2c4b8),joint:new T3.Color(0x454b57),shorts:new T3.Color(0x141518),shortsHi:new T3.Color(0x5a0f1a),
    chrome:M(0xd7dbe0,.18,1),knurl:M(0x8c9096,.45,1),plate:M(0x2a2c30,.55,.2),plateRed:M(0xff6b1a,.5,.05),
    rubber:M(0x2b2d31,.7,0),pad:M(0x26272c,.62,.05),frame:M(0x9ba2ac,.3,.85),cable:M(0x15161a,.5,.2)};
  const figure=setup3();sc.add(figure.root);
  const eq=new T3.Group(),props=new T3.Group();sc.add(eq,props);
  return G3={T3,ren,sc,cam,key,floorMat,mat,figure,eq,props,az:35,el:12,box:null,n:'',E:{},ro:null,lastP:.5};
}

function paint3(n){
  const{figure:{skins},mat}=G3,[p,s]=MUS[n]||[[],[]],c=new THREE.Color();
  const soft=(v,nb,it)=>{for(let k=0;k<it;k++){const o=new Float32Array(v.length);for(let i=0;i<v.length;i++){let t=v[i];const q=nb[i];for(let j=0;j<q.length;j++)t+=v[q[j]];o[i]=t/(q.length+1)}v=o}return v};
  for(const{m,reg,shorts,nb,base}of skins){const col=m.geometry.attributes.color,b=mat[base],n2=reg.length;
    let R=new Float32Array(n2),S=new Float32Array(n2),D=new Float32Array(n2);
    for(let i=0;i<n2;i++){const r=reg[i];R[i]=r&&p.includes(r)?1:0;S[i]=r&&s.includes(r)?1:0;D[i]=shorts[i]}
    R=soft(R,nb,3);S=soft(S,nb,3);D=soft(D,nb,2).map(v=>Math.min(1,Math.max(0,(v-.3)/.4)));
    const c2=new THREE.Color();
    for(let i=0;i<n2;i++){const r=Math.min(1,R[i]*1.5)*.9,q=Math.min(1,S[i]*1.4)*.85;
      c.copy(b).lerp(mat.pink,q).lerp(mat.red,r);c2.copy(mat.shorts).lerp(mat.shortsHi,Math.max(r,q*.5));c.lerp(c2,D[i]);col.setXYZ(i,c.r,c.g,c.b)}
    col.needsUpdate=true}
}
function theme3(){
  const t=document.documentElement.dataset.theme,dark=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
  G3.floorMat.color.set(dark?0x1c1d21:0xe2e0dc);G3.mat.plate.color.set(dark?0x4a4d54:0x2a2c30);G3.mat.pad.color.set(dark?0x222327:0x26272c);G3.mat.cable.color.set(dark?0xb8bcc4:0x15161a);G3.mat.rubber.color.set(dark?0x4c4f56:0x2b2d31);
}

/* ---------- equipment ---------- */
function plateGeo(r,w){const p=[[.026,-w/2],[r*.3,-w/2],[r*.34,-w*.28],[r*.86,-w*.28],[r*.9,-w/2],[r,-w/2],[r,w/2],[r*.9,w/2],[r*.86,w*.28],[r*.34,w*.28],[r*.3,w/2],[.026,w/2]].map(([a,b])=>new THREE.Vector2(a,b));
  const g=new THREE.LatheGeometry(p,48);g.rotateX(Math.PI/2);return g}
function bar3(len,pr){const{T3,mat}=G3,g=new T3.Group(),cyl=(r,l,m,z=0)=>{const c=new T3.Mesh(new T3.CylinderGeometry(r,r,l,20),m);c.rotation.x=Math.PI/2;c.position.z=z;c.castShadow=true;g.add(c);return c};
  cyl(.014,len*.62,mat.knurl);
  if(pr){for(const z of[-1,1]){cyl(.025,len*.2,mat.chrome,z*len*.4);cyl(.036,.03,mat.chrome,z*len*.3);
    const p1=new T3.Mesh(plateGeo(pr,.055),pr>.15?mat.plateRed:mat.plate);p1.position.z=z*(len*.3+.045);p1.castShadow=true;g.add(p1);
    const p2=new T3.Mesh(plateGeo(pr*.78,.045),mat.plate);p2.position.z=z*(len*.3+.098);p2.castShadow=true;g.add(p2)}}
  else for(const z of[-1,1])cyl(.018,len*.19,mat.chrome,z*len*.4);
  return g}
function db3(){const{T3,mat}=G3,g=new T3.Group(),h=new T3.Mesh(new T3.CylinderGeometry(.015,.015,.15,16),mat.knurl);h.rotation.x=Math.PI/2;g.add(h);
  for(const z of[-1,1]){const p=new T3.Mesh(new T3.CylinderGeometry(.062,.062,.075,6),mat.rubber);p.rotation.x=Math.PI/2;p.position.z=z*.11;p.castShadow=true;g.add(p);
    const cap=new T3.Mesh(new T3.CylinderGeometry(.03,.03,.078,16),mat.chrome);cap.rotation.x=Math.PI/2;cap.position.z=z*.11;g.add(cap)}return g}
function build3eq(n){
  const{T3,eq,mat}=G3;eq.clear();const d=DEMO[n],pat=PAT[d[0]],x=x3of(n),kind=d[1]??pat.eq??'',E={kind,x};
  const add=o=>{eq.add(o);return o};
  if(kind==='bar')E.bar=add(bar3(1.7,x.pr??.225));
  if(kind==='fbar')E.bar=add(bar3(1,0));
  if(kind==='hipbar')E.bar=add(bar3(1.7,.225));
  if(kind==='db'){E.dbR=add(db3());if(!x.one)E.dbL=add(db3())}
  if(kind==='wheel'){E.wheel=add(new T3.Mesh(new T3.TorusGeometry(.085,.03,16,40),mat.rubber));E.axle=add(bar3(.32,0))}
  if(kind==='sled'){E.sled=add(new T3.Mesh(new T3.BoxGeometry(.04,.5,.62),mat.frame));E.sled.castShadow=true}
  if(kind==='pad'){E.pad=add(new T3.Mesh(new T3.CylinderGeometry(.055,.055,.38,24),mat.pad));E.pad.castShadow=true}
  if(kind==='cable'||kind==='handle'){
    const single=pat.v!=='front';E.single=single;
    if(single&&kind==='cable')E.grip=add(bar3(1,0));
    if(!single)E.h=[add(new T3.Mesh(new T3.SphereGeometry(.03,16,12),mat.chrome)),add(new T3.Mesh(new T3.SphereGeometry(.03,16,12),mat.chrome))];
    E.cab=(pat.an||[]).map(()=>{const g=new T3.CylinderGeometry(.006,.006,1,8);g.translate(0,.5,0);return add(new T3.Mesh(g,mat.cable))});
    if(pat.one)E.cab=E.cab.slice(0,1);
  }
  G3.E=E;
}
function orient(g,dir){g.quaternion.setFromUnitVectors(V(0,0,1),dir.clone().normalize())}
function seg3(m,a,b){const d=b.clone().sub(a),l=d.length()||1e-4;m.position.copy(a);m.quaternion.setFromUnitVectors(V(0,1,0),d.divideScalar(l));m.scale.set(1,l,1)}
function place3eq(o,h){
  const E=G3.E,mid=h.gR.clone().add(h.gL).multiplyScalar(.5),across=h.gR.clone().sub(h.gL);
  if(E.bar){if(E.kind==='hipbar'){E.bar.position.copy(h.hipC).add(o.upB.clone().multiplyScalar(-.02)).add(V(0,.15,0));orient(E.bar,o.latB)}
    else{E.bar.position.copy(mid);orient(E.bar,across.lengthSq()>1e-4?across:o.latB)}}
  if(E.dbR){if(E.x.one){E.dbR.position.copy(mid);orient(E.dbR,E.x.one==='up'?o.upB:o.latB)}
    else{E.dbR.position.copy(h.gR);orient(E.dbR,h.kR);if(E.dbL){E.dbL.visible=!o.two;E.dbL.position.copy(h.gL);orient(E.dbL,h.kL)}}}
  if(E.wheel){const c=mid.clone();c.y=Math.max(c.y,.115);E.wheel.position.copy(c);orient(E.wheel,o.latB);E.axle.position.copy(c);orient(E.axle,o.latB)}
  if(E.sled){const dir=sideP([166,71],0).sub(sideP([104,112],0)).normalize();E.sled.position.copy(h.soles).add(dir.clone().multiplyScalar(.04));E.sled.quaternion.setFromUnitVectors(V(1,0,0),dir)}
  if(E.pad){E.pad.position.copy(h.ankles);E.pad.quaternion.setFromUnitVectors(V(0,1,0),o.latB)}
  if(E.h){E.h[0].position.copy(h.gR);E.h[1].position.copy(h.gL)}
  if(E.cab){const tg=E.single?[mid]:[h.gR,h.gL];E.cab.forEach((c,i)=>{const a=o.an?.[i];if(a)seg3(c,a,tg[Math.min(i,tg.length-1)])});
    if(E.grip){E.grip.position.copy(mid);const l=across.length();E.grip.scale.set(1,1,Math.max(.16,l+.1));orient(E.grip,l>1e-3?across:o.latB)}}
}

/* ---------- props (benches, bars, machines) in drawing coordinates ---------- */
function rbox(w,h,d,r){
  r=Math.max(.001,Math.min(r,w/2-.001,h/2-.001,d/2-.001));const sh=new THREE.Shape(),x=w/2-r,y=h/2-r;
  sh.moveTo(-x,-y);sh.lineTo(x,-y);sh.lineTo(x,y);sh.lineTo(-x,y);sh.lineTo(-x,-y);
  const g=new THREE.ExtrudeGeometry(sh,{depth:Math.max(.001,d-2*r),bevelEnabled:true,bevelThickness:r,bevelSize:r,bevelSegments:3,curveSegments:4});
  g.translate(0,0,-(d-2*r)/2);g.computeVertexNormals();return g;
}
function build3props(pk){
  const{T3,props,mat}=G3;props.clear();const pat=PAT[pk],front=pat.v==='front';
  const P=(x,y,z=0)=>front?frontP([x,y],z):sideP([x,y],z);
  const add=(g,m)=>{const o=new T3.Mesh(g,m);o.castShadow=o.receiveShadow=true;props.add(o);return o};
  /* a rounded block along the drawing segment (x1,y1)-(x2,y2): th thick (px), zd deep (m), centred at depth zc */
  const seg=(x1,y1,x2,y2,th,zd,m,zc=0,r=.02)=>{const a=P(x1,y1,zc),b=P(x2,y2,zc),d=b.clone().sub(a),l=d.length()+th*K3*.1;
    const o=add(rbox(th*K3,l,zd,r),m);o.position.copy(a.add(b).multiplyScalar(.5));o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());if(front)o.rotateY(Math.PI/2);return o};
  const pad=(x1,y1,x2,y2,th=8,zd=.3,zc=0)=>seg(x1,y1,x2,y2,th,zd,mat.pad,zc,.025);
  const tube=(x1,y1,x2,y2,zc=0,s=.05)=>seg(x1,y1,x2,y2,s/K3,s,mat.frame,zc,.008);
  const tubeZ=(x,y,len,zc=0,s=.05)=>{const o=add(rbox(s,s,len,.008),mat.frame);o.position.copy(P(x,y,zc));if(front)o.rotateY(Math.PI/2);return o};
  const foot=(x,len=.5)=>tubeZ(x,148,len,0,.05);
  const rod=(x,y,r,len,m=mat.chrome,zc=0)=>{const o=add(new T3.CylinderGeometry(r,r,len,24),m);o.position.copy(P(x,y,zc));o.rotation.x=Math.PI/2;return o};
  const wheel=(x,y,zc=0,r=.045)=>{const o=rod(x,y,r,.03,mat.chrome,zc);return o};
  /* flat bench: pad, two T-legs with floor feet, spine */
  const bench=(x1,x2,top=109)=>{pad(x1,top+4,x2,top+4,8,.3);const l1=x1+9,l2=x2-9;tube(l1,top+9,l1,148);tube(l2,top+9,l2,148);foot(l1);foot(l2);tube(l1,top+11,l2,top+11,0,.045)};
  /* weight-stack tower: uprights, guide rods, plates, top beam with pulley */
  const stack=(x,top=-22,zc=0)=>{
    for(const z of[-.17,.17]){tube(x,top,x,149,zc+z,.06)}
    tube(x-9,top,x+9,top,zc,.07);tubeZ(x,top,.42,zc,.07);tubeZ(x,149,.5,zc,.07);
    for(const z of[-.06,.06])rod(x,(top+150)/2,.008,1,mat.chrome,zc+z).rotation.set(0,0,0),props.children.at(-1).scale.set(1,(150-top)*K3,1);
    for(let i=0;i<11;i++){const o=add(rbox(.14,.024,.26,.004),i===0?mat.plateRed:mat.plate);o.position.copy(P(x,146-i*3.1,zc))}
    wheel(x+5,top+5,zc)};
  const seat=(x=62,y=115,back=false)=>{pad(x,y+3,x+44,y+3,7,.36);tube(x+22,y+7,x+22,148);foot(x+22,.55);if(back){pad(x+4,y,x-4,y-50,7,.34)}};
  const P3={
    bench:()=>bench(54,144),skull:()=>bench(54,144),pullover:()=>bench(54,144),
    incline:()=>{pad(66,114,114,80,9,.3);pad(56,115,96,115,7,.3);tube(76,119,76,148);foot(76);tube(108,88,120,148);foot(120);tube(76,140,120,140,0,.045)},
    decline:()=>{pad(72,96,134,122,9,.3);tube(98,114,98,148);foot(98);tube(130,124,130,148);foot(130);rod(60,112,5*K3,.36,mat.pad);tube(60,112,78,104,0,.04)},
    mpress:()=>{seat(62,115,true);for(const z of[-.36,.36])tube(130,40,130,148,z,.06);tubeZ(130,40,.78,0,.06);tubeZ(130,148,.78,0,.06)},
    pulldown:()=>{seat(62,115);pad(110,102,132,102,7,.3);tube(121,106,121,140,0,.045);tube(84,140,150,140,0,.05);stack(150,-30);tube(96,-30,150,-30,0,.06);wheel(97,-26)},
    wrist:()=>seat(62,115),legext:()=>{seat(62,115,true);rod(122,128,.05,.36,mat.pad);tube(108,118,122,128,0,.04)},
    crow:()=>{pad(18,108,104,108,8,.3);tube(30,113,30,148);tube(94,113,94,148);foot(30);foot(94);tube(30,146,192,146,0,.06);
      seg(130,104,136,136,5,.34,mat.frame,0,.01);tube(133,136,133,147,0,.05);wheel(150,123);stack(192,-14)},
    dips:()=>{for(const z of[-.27,.27]){rod(117,52,.02,38*K3,mat.chrome,z).rotation.set(0,0,Math.PI/2);tube(132,52,132,149,z,.055)}tubeZ(132,100,.6,0,.05);tubeZ(132,149,.7,0,.06)},
    tdips:()=>P3.dips(),
    pullup:()=>{rod(100,-12,.016,1.3);for(const z of[-.6,.6]){tube(146,-12,146,149,z,.07);tube(100,-12,148,-12,z,.06)}tubeZ(146,149,1.3,0,.07)},
    legraise:()=>P3.pullup(),
    dbrow:()=>bench(98,160,112),
    hipthrust:()=>{pad(126,112,172,112,8,.42);tube(150,116,150,148);foot(150,.5)},
    backext:()=>{seg(92,114,56,146,6,.34,mat.frame,0,.01);pad(102,102,84,118,10,.4);tube(90,116,90,148,0,.05);foot(90,.5);rod(66,134,6*K3,.3,mat.pad);seg(48,144,72,144,4,.36,mat.frame,0,.01)},
    legpress:()=>{pad(30,92,62,126,8,.42);pad(58,127,92,127,7,.42);tube(72,131,72,148);foot(72,.6);for(const z of[-.3,.3]){tube(104,112,166,71,z,.06);tube(112,108,112,148,z,.05);tube(164,74,164,148,z,.06)}tubeZ(112,148,.7,0,.06);tubeZ(164,148,.7,0,.06);tubeZ(166,71,.66,0,.06)},
    legcurl:()=>{pad(40,116,144,116,8,.32);tube(50,120,50,148);tube(134,120,134,148);foot(50);foot(134)},
    preacher:()=>{seat(62,115);pad(104,64,124,90,8,.42);tube(120,92,120,148);foot(120,.5)},
    bulgarian:()=>bench(28,72,117),
    hack:()=>{pad(58,140,104,20,9,.44);for(const z of[-.3,.3])tube(108,20,62,148,z,.05);seg(70,150,128,150,3,.6,mat.frame,0,.008)},
    facepull:()=>stack(181),cablecurl:()=>stack(181),
    pushdown:()=>{stack(150,-30);tube(110,-30,150,-30,0,.06);wheel(114,-25)},ccrunch:()=>{stack(150,-30);tube(102,-30,150,-30,0,.06);wheel(106,-25)},
    crossover:()=>{for(const x of[19,181]){const t=stack(x,-22,-.12)}},
    cablelat:()=>stack(19,-22,-.12),
    mfly:()=>{const B=(w,h,d,m,x,y,z=0,r=.01)=>{const o=add(rbox(w,h,d,r),m);o.position.set(x,y,z);return o};
      B(.44,.08,.42,mat.pad,.12,.46,0,.03);B(.09,.72,.42,mat.pad,-.17,.92,0,.03);B(.05,.42,.05,mat.frame,.1,.21);B(.6,.05,.05,mat.frame,0,.025);B(.05,.05,.6,mat.frame,.1,.025);
      B(.06,1.66,.06,mat.frame,-.27,.83);B(.06,.06,.5,mat.frame,-.27,.025);B(.06,.06,1.3,mat.frame,-.27,1.66);for(const z of[-.62,.62])B(.06,.32,.06,mat.frame,-.27,1.5,z)},
    dbfly:()=>{const o=add(rbox(1.25,.08,.3,.025),mat.pad);o.position.set(.05,.41,0);for(const x of[-.45,.55]){const l=add(rbox(.05,.37,.05,.008),mat.frame);l.position.set(x,.185,0);const f=add(rbox(.05,.05,.5,.008),mat.frame);f.position.set(x,.025,0)}}
  };
  P3[pk]?.();
}

/* ---------- posing the model ---------- */
let _q=null,_q2=null;
function setWorldQ(b,qw){b.parent.getWorldQuaternion(_q);b.quaternion.copy(_q.invert().multiply(qw));b.updateMatrixWorld(true)}
function bwp(b){return b.getWorldPosition(V(0,0,0))}
function perpTo(v,a){return v.clone().sub(a.clone().multiplyScalar(v.dot(a)))}
/* Rotate bone b so that (direction to child, a side vector) match (direction to target, desired side). */
function aimFrame(b,child,target,side0,side1){
  const p=bwp(b),a0=bwp(child).sub(p).normalize(),a1=target.clone().sub(p).normalize();
  const b0=perpTo(side0,a0),b1=perpTo(side1,a1);
  if(b0.lengthSq()<1e-6||b1.lengthSq()<1e-6)_q2.setFromUnitVectors(a0,a1);
  else{b0.normalize();b1.normalize();
    const m0=new THREE.Matrix4().makeBasis(a0,b0,a0.clone().cross(b0)),m1=new THREE.Matrix4().makeBasis(a1,b1,a1.clone().cross(b1));
    _q2.setFromRotationMatrix(m1.multiply(m0.transpose()))}
  setWorldQ(b,_q2.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())));
}
function aimSwing(b,child,target){const p=bwp(b),a0=bwp(child).sub(p).normalize(),a1=target.clone().sub(p).normalize();
  setWorldQ(b,new THREE.Quaternion().setFromUnitVectors(a0,a1).multiply(b.getWorldQuaternion(new THREE.Quaternion())))}

function apply3(o){
  const F=G3.figure,{B,root,kM}=F;
  for(const k in F.rest)if(!/Hand(Index|Middle|Ring|Pinky|Thumb)/.test(k))B[k].quaternion.copy(F.rest[k]);
  /* torso frame */
  const up=o.neckB.clone().sub(o.pel).normalize();
  let lat=o.lat?o.lat.clone():V(0,0,1);
  if(o.x.v3==='lie'||o.x.back)lat=V(0,0,-1);
  else if(PAT[o.pk]?.v==='front'&&!o.x.v3){lat=perpTo(o.wrR.clone().sub(o.wrL),up);if(lat.lengthSq()<1e-4||lat.z<.2)lat=V(0,0,1)}
  lat=perpTo(lat,up).normalize();const fwd=up.clone().cross(lat).normalize();
  root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(lat,up,fwd).multiply(F.MmT));
  root.position.copy(o.pel).sub(F.hipC.clone().multiplyScalar(kM).applyQuaternion(root.quaternion));
  root.updateMatrixWorld(true);
  const toW=v=>v.clone().applyQuaternion(root.quaternion);
  o.latB=lat;o.upB=up;o.fwdB=fwd;
  /* arms (model right = pose R): elbow bends toward the front of the upper arm */
  for(const[s,k]of[['Right','R'],['Left','L']]){
    const S=bwp(B[s+'Arm']),W=o['wr'+k];
    /* elbows rest pointing back, a little out and down */
    const zs=k==='R'?1:-1,eb=o.fwdB.clone().multiplyScalar(-1).add(o.latB.clone().multiplyScalar(.5*zs)).add(o.upB.clone().multiplyScalar(-.3));
    const[E,W2,sd]=ik3(S,W,F.L.ua,F.L.fa,o['el'+k].clone().sub(S),eb);
    aimFrame(B[s+'Arm'],B[s+'ForeArm'],E,toW(V(0,0,1)),sd);
    aimSwing(B[s+'ForeArm'],B[s+'Hand'],W2);
    if(o.x.sup){const ax=W2.clone().sub(E).normalize();setWorldQ(B[s+'ForeArm'],new THREE.Quaternion().setFromAxisAngle(ax,o.x.sup*(k==='R'?1:-1)).multiply(B[s+'ForeArm'].getWorldQuaternion(new THREE.Quaternion())))}
  }
  /* legs: knee bends toward the back of the thigh */
  for(const[s,k]of[['Right','R'],['Left','L']]){
    const H=bwp(B[s+'UpLeg']),A=o['an'+k].clone();A.y=Math.max(A.y,.075);
    const[K,A2,sd]=ik3(H,A,F.L.th,F.L.sh,o['kn'+k].clone().sub(H),o.fwdB);
    aimFrame(B[s+'UpLeg'],B[s+'Leg'],K,toW(V(0,0,-1)),sd);
    aimSwing(B[s+'Leg'],B[s+'Foot'],A2);
    const fd=o['to'+k].clone().sub(o['an'+k]).normalize(),want=V(F.footRest.z,F.footRest.y,0).normalize().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(1,0,0),fd));
    aimSwing(B[s+'Foot'],B[s+'ToeBase'],bwp(B[s+'Foot']).add(want));
  }
  const grip=s=>bwp(B[s+'HandMiddle1']).add(bwp(B[s+'HandMiddle3'])).add(bwp(B[s+'HandIndex2'])).multiplyScalar(1/3),kn=s=>bwp(B[s+'HandIndex1']).sub(bwp(B[s+'HandPinky1'])).normalize();
  place3eq(o,{gR:grip('Right'),gL:grip('Left'),kR:kn('Right'),kL:kn('Left'),hipC:bwp(B.RightUpLeg).add(bwp(B.LeftUpLeg)).multiplyScalar(.5),
    ankles:bwp(B.RightFoot).add(bwp(B.LeftFoot)).multiplyScalar(.5),soles:bwp(B.RightToeBase).add(bwp(B.LeftToeBase)).multiplyScalar(.5)});
}
function fingers3(n){
  const F=G3.figure,x=x3of(n),c=x.flat!=null?(x.flat===1?.08:.45):1;
  for(const f of F.curl)f.b.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(f.axis,c*(f.i===1?1.05:f.i===2?1.2:.8)*f.sg).multiply(f.q0));
  for(const t of F.thumbs)t.b.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(t.axis,c*(t.i===1?.35:.6)).multiply(t.q0));
}

/* Frame the camera on the whole movement. */
function frame3(n){
  const pts=[],B=G3.figure.B;
  for(const ph of[0,.5,1]){apply3(pose3(n,ph));
    for(const k of['Head','RightHand','LeftHand','RightToeBase','LeftToeBase','Hips','RightLeg','LeftLeg','RightForeArm','LeftForeArm'])pts.push(bwp(B[k]));
    pts.push(bwp(B.Head).add(V(0,.13,0)));G3.eq.children.forEach(c=>pts.push(c.position.clone()))}
  const b=new THREE.Box3().setFromPoints(pts);b.min.y=Math.min(b.min.y,0);b.expandByScalar(.1);
  const c=b.getCenter(V(0,0,0)),r=b.getSize(V(0,0,0)).length()/2;G3.box={c,r};
  const cm=x3of(n).cam||[35,12];G3.az=cm[0];G3.el=cm[1];
  G3.key.target.position.copy(c);G3.key.position.copy(c).add(V(2.5,4.2,3));
}
function cam3(){
  const{cam,box,ren}=G3,w=ren.domElement.clientWidth||320,h=ren.domElement.clientHeight||300,asp=w/h;
  const a=G3.az*Math.PI/180,e=G3.el*Math.PI/180,fov=cam.fov*Math.PI/360,dist=box.r/Math.sin(Math.min(fov,Math.atan(Math.tan(fov)*asp)))*.96;
  cam.aspect=asp;cam.updateProjectionMatrix();
  cam.position.set(box.c.x+dist*Math.cos(e)*Math.sin(a),box.c.y+dist*Math.sin(e),box.c.z+dist*Math.cos(e)*Math.cos(a));cam.lookAt(box.c);
}
function size3(){const{ren}=G3,el=ren.domElement.parentElement;if(!el)return;const w=el.clientWidth,h=Math.round(w*.86);ren.setSize(w,h,false);ren.domElement.style.width=w+'px';ren.domElement.style.height=h+'px';cam3();draw3(G3.lastP)}

/* Mount into a container; returns false if WebGL or the model is not available. */
function mount3(box,n){
  try{if(!G3)make3()}catch(e){return false}
  const{ren}=G3;box.querySelector('svg')?.remove();box.append(ren.domElement);
  G3.n=n;theme3();paint3(n);build3eq(n);build3props(DEMO[n][0]);fingers3(n);frame3(n);
  G3.ro?.disconnect();G3.ro=new ResizeObserver(size3);G3.ro.observe(box);size3();
  let drag=null;const c=ren.domElement;c.style.touchAction='none';
  c.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,az:G3.az,el:G3.el};c.setPointerCapture(e.pointerId)};
  c.onpointermove=e=>{if(!drag)return;G3.az=drag.az-(e.clientX-drag.x)*.45;G3.el=Math.max(-5,Math.min(70,drag.el+(e.clientY-drag.y)*.3));cam3();draw3(G3.lastP)};
  c.onpointerup=c.onpointercancel=()=>{drag=null};
  return true;
}
function draw3(p){if(!G3||!G3.ren.domElement.isConnected)return false;G3.lastP=p;apply3(pose3(G3.n,p));G3.ren.render(G3.sc,G3.cam);return true}
