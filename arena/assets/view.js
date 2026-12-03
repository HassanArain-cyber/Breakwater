import * as T from './vendor/three.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {clone} from './vendor/SkeletonUtils.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {blocks,guns,clamp,trace} from './rules.js';
const v=(x,y,z)=>new T.Vector3(x,y,z),color=c=>new T.Color(c);
const mat=(c,extra={})=>new T.MeshStandardMaterial({color:c,roughness:.78,...extra});
const mix=(a,b,t)=>a+(b-a)*t;
let seed=73411;const rng=()=>((seed=seed*16807%2147483647)-1)/2147483646;
export class View{
 constructor(canvas){
  this.r=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  this.r.shadowMap.enabled=true;this.r.shadowMap.type=T.PCFSoftShadowMap;this.r.shadowMap.autoUpdate=false;this.lastShadow=-1;
  this.r.outputColorSpace=T.SRGBColorSpace;this.r.toneMapping=T.ACESFilmicToneMapping;this.r.toneMappingExposure=1.10;
  this.scene=new T.Scene();this.scene.background=color(0xa7bac0);this.scene.fog=new T.FogExp2(0xafc5ce,.008);
  this.cam=new T.PerspectiveCamera(68,1,.045,300);this.scene.add(this.cam);
  this.scene.add(new T.HemisphereLight(0xc9e3ff,0x66736e,1.68));
  this.sun=new T.DirectionalLight(0xffdcab,2.85);this.sun.position.set(-38,34,22);this.sun.castShadow=true;this.sun.shadow.mapSize.set(1024,1024);Object.assign(this.sun.shadow.camera,{left:-39,right:39,top:42,bottom:-42,far:130});this.sun.shadow.bias=-.0005;this.sun.shadow.normalBias=.027;this.scene.add(this.sun);
  this.actors=new Map();this.fx=[];this.nextTracer=0;
  const streak=new T.BoxGeometry(.042,.042,1),spark=new T.IcosahedronGeometry(.14,0);
  for(let i=0;i<16;i++){
   const material=new T.MeshBasicMaterial({color:0xffda82,toneMapped:false});
   const line=new T.Mesh(streak,material),impact=new T.Mesh(spark,material);
   line.visible=impact.visible=false;this.scene.add(line,impact);
   this.fx.push({line,impact,from:v(),to:v(),age:1});
  }
  this.actorTarget=v();this.cameraTarget=v();this.activeActors=new Set();
  this.kick=0;this.gait=0;this.aim=0;this.t=0;this.quality='High';this.renderScale=1;
  this.world();this.weapon=new T.Group();this.cam.add(this.weapon);this.makeWeapon(0);
  this.lobbyModel=new T.Group();this.scene.add(this.lobbyModel);this.makeModel(this.lobbyModel).then(a=>this.hero=a);
  this.resize();window.addEventListener('resize',()=>this.resize());
 }
 resize(){this.r.setPixelRatio(Math.min(devicePixelRatio,this.quality==='High'?1.8:this.quality==='Low'?.8:1.18)*this.renderScale);
  this.r.setSize(innerWidth,innerHeight,false);this.cam.aspect=innerWidth/innerHeight;this.cam.updateProjectionMatrix();}
 setQuality(q){this.renderScale=1;this.quality=q;this.r.shadowMap.enabled=q!=='Low';this.resize();}
 tex(file,rx=1,rz=1){const t=new T.TextureLoader().load(file);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rx,rz);t.anisotropy=Math.min(this.r.capabilities.getMaxAnisotropy(),4);return t;}
 world(){
  const scene=this.scene,batches=new Map();
  const add=(geo,m,x,y,z,rx=0,ry=0,rz=0)=>{
   geo.applyMatrix4(new T.Matrix4().compose(v(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),v(1,1,1)));
   const g=geo.index?geo.toNonIndexed():geo;if(g!==geo)geo.dispose();if(!batches.has(m))batches.set(m,[]);batches.get(m).push(g);};
  const box=(x,y,z,w,h,d,m,rx=0,ry=0,rz=0)=>add(new T.BoxGeometry(w,h,d),m,x,y,z,rx,ry,rz);
  const cyl=(x,y,z,rt,rb,h,m,segments=12,rx=0,rz=0)=>add(new T.CylinderGeometry(rt,rb,h,segments),m,x,y,z,rx,0,rz);
  const beam=(a,b,width,m)=>{const d=b.clone().sub(a),g=new T.BoxGeometry(width,d.length(),width);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),d.normalize()));const mid=b.clone().add(a).multiplyScalar(.5);add(g,m,mid.x,mid.y,mid.z);};
  const concrete=mat(0xbdb9a9,{map:this.tex('concrete.jpg',2,1)}),ground=mat(0xb8c1c4,{map:this.tex('asphalt.jpg',18,22)}),iron=mat(0x38484c,{metalness:.45}),rust=mat(0x9b6940,{metalness:.32}),yellow=mat(0xcfab59),rubber=mat(0x252c2a),wood=mat(0xa68b69,{map:this.tex('wood.jpg')}),cast=mat(0x737773),gravel=mat(0x8d947e,{map:this.tex('ground.jpg',32,32)}),darkWood=mat(0x564b3e),glass=mat(0x63828a,{metalness:.42,roughness:.3});
  const coated=this.tex('steel.jpg');
  const paints=[0x367e85,0xad5838,0x607988].map(c=>mat(c,{map:coated,roughness:.76,metalness:.18}));
  concrete.bumpMap=concrete.map;concrete.bumpScale=.075;ground.bumpMap=ground.map;ground.bumpScale=.052;wood.bumpMap=wood.map;wood.bumpScale=.035;
  const ribs=[0x53969a,0xbf7250,0x7893a1].map(c=>mat(c,{roughness:.72,metalness:.20}));
  const sky=new T.TextureLoader().load('sky.jpg',t=>{t.mapping=T.EquirectangularReflectionMapping;t.colorSpace=T.SRGBColorSpace;scene.background=t;scene.environment=t;});
  box(0,-.13,0,46,.25,60,ground);box(0,-.6,0,300,.4,300,gravel);
  // One baked overlay adds contact shading and worn bay paint without per-frame lights.
  const sheet=document.createElement('canvas');sheet.width=768;sheet.height=1024;
  const ink=sheet.getContext('2d');ink.scale(768/46,1024/60);ink.translate(23,30);
  ink.fillStyle='rgba(17,30,39,.055)';
  for(const b of blocks)for(let ring=5;ring>=1;ring--){
   const pad=ring*.135;ink.fillRect(b.x-b.w/2-pad,b.z-b.d/2-pad,b.w+2*pad,b.d+2*pad);
  }
  for(const side of [-1,1]){
   ink.save();ink.translate(side*11,side*21);ink.rotate(side<0?Math.PI:0);
   ink.strokeStyle='rgba(236,192,99,.68)';ink.lineWidth=.09;ink.strokeRect(-3,-1.05,6,2.1);
   ink.fillStyle='rgba(233,225,192,.78)';ink.font='bold 1.35px sans-serif';ink.textAlign='center';ink.fillText(side<0?'B 02':'A 01',0,.45);ink.restore();
  }
  const overlayMap=new T.CanvasTexture(sheet);overlayMap.colorSpace=T.SRGBColorSpace;overlayMap.anisotropy=4;
  const overlay=new T.Mesh(new T.PlaneGeometry(46,60),new T.MeshBasicMaterial({map:overlayMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  overlay.rotation.x=-Math.PI/2;overlay.position.y=.003;scene.add(overlay);
  for(const b of blocks){const {x,z,w,d,h,kind,tone}=b;
   if(kind==='container'){
    box(x,h/2,z,w,h,d,paints[tone]);for(let i=-d/2+.23;i<d/2;i+=.4)for(const s of [-1,1])box(x+s*(w/2+.018),h/2,z+i,.065,h-.32,.12,ribs[tone]);
    for(const s of [-1,1]){box(x,h-.09,z+s*d/2,w+.09,.16,.1,ribs[tone]);box(x,.13,z+s*d/2,w+.09,.16,.1,iron);
     for(const j of [-1,1]){box(x+j*w*.246,h*.51,z+s*(d/2+.04),w*.47,h*.84,.07,paints[tone]);box(x+j*w*.293,h*.5,z+s*(d/2+.11),.045,h*.8,.05,iron);box(x+j*w*.293,h*.45,z+s*(d/2+.14),.24,.055,.04,ribs[tone]);
      for(const yy of [.27,h*.5,h-.29])box(x+j*w*.46,yy,z+s*(d/2+.11),.19,.06,.06,iron);}}
    for(const s of [-1,1])for(const sy of [.1,h-.1])box(x+s*w*.5,sy,z,.105,.16,d,ribs[tone]);
    for(let j=-w/2+.2;j<w/2;j+=.39)box(x+j,h+.012,z,.075,.04,d-.2,ribs[tone]);
   }else if(kind==='crate'){
    box(x,h/2,z,w,h,d,wood);for(const s of [-1,1]){for(const yy of [.15,h-.15]){
      box(x,yy,z+s*d/2,w,.17,.11,darkWood);box(x+s*w/2,yy,z,.11,.17,d,darkWood);}
     for(const side of [-1,1])box(x+side*(w*.5-.11),h/2,z+s*d/2,.16,h,.14,wood);
     beam(v(x-w*.43,.18,z+s*(d/2+.075)),v(x+w*.43,h-.18,z+s*(d/2+.075)),.13,wood);}
   }else if(kind==='barrier'){box(x,h*.5,z,w,h,d,concrete);box(x,.15,z,w+.13,.3,d+.22,cast);
    for(let j=-w/2+.26;j<w/2-.1;j+=.49)box(x+j,h*.78,z+d*.504,.16,.26,.014,yellow,0,0,-.45);
   }else{box(x,h/2,z,w,h,d,concrete);box(x,h+.07,z,w+.18,.14,d+.18,cast);
    const long=w>d;for(let j=-(long?w:d)/2+.3;j<(long?w:d)/2;j+=4.5)box(x+(long?j:0),h/2,z+(long?0:j),long?.22:w+.2,h+.12,long?d+.2:.22,cast);}
  }
  // Dock markings, loading tracks, drainage grates.
  for(const x of [-17.8,17.8])for(let z=-25;z<=25;z+=4)box(x,.016,z,.1,.018,2.5,yellow);
  for(const x of [-3.05,-2.91])box(x,.012,0,.05,.025,55,iron);
  for(const z of [-19,0,19])for(let i=0;i<15;i++)box(-16+i*.18,.013,z,.09,.024,.65,rubber);
  // Gantry cranes and their upper trusses.
  for(const z of [-24,22]){
   for(const x of [-19.4,19.4]){
    box(x,3.8,z,.46,7.6,.52,rust);box(x,.18,z,1.1,.36,1.1,concrete);
    for(const s of [-1,1])beam(v(x,2.8,z),v(x+s*.04,7.6,z+s*2.05),.19,rust);
   }
   for(const y of [7.6,9.1])for(const dz of [-.78,.78])box(0,y,z+dz,39.5,.2,.18,rust);
   for(let x=-19.4;x<19.2;x+=2.6)for(const dz of [-.78,.78])beam(v(x,7.65,z+dz),v(x+2.6,9.05,z+dz),.14,rust);
   for(let x=-18;x<20;x+=3.9)box(x,9.1,z,.14,.12,1.75,rust);
   box(-8,7.4,z,2,.45,1.8,iron);cyl(-8,5.9,z,.022,.022,2.8,iron);box(-8,4.45,z,.35,.2,.25,yellow);
  }
  // Warehouses, service sheds and rooftop vents outside the playable walls.
  const brick=mat(0xaba497,{map:this.tex('stone.jpg',5,2)}),roof=mat(0x737f80);
  for(const s of [-1,1])for(let i=0;i<3;i++){const x=s*(30+i%2*3),z=-31+i*29,h=5.8+i%2*2.4;
   box(x,h/2,z,13,h,20,brick);box(x,h+.18,z,14,.38,21,roof);
   for(let j=-7;j<=7;j+=2.7){box(x-s*6.52,h*.75,z+j,.08,.95,1.85,glass);box(x-s*6.59,h*.75,z+j,.1,.99,.09,iron);}
   cyl(x+2,h+1,z-3,.65,.65,2,cast);cyl(x+2,h+2,z-3,.82,.82,.15,iron);
  }
  for(let i=0;i<4;i++){let x=-29+i*11,z=-42-i%2*4;cyl(x,4.2,z,3,3,8.4,cast,28);cyl(x,8.45,z,.4,3,1.2,roof,28);for(const y of [.4,3,6])cyl(x,y,z,3.045,3.045,.11,iron,28);}
  // Distant hills fade into a photographic sky.
  const terrain=new T.PlaneGeometry(280,280,64,64);terrain.rotateX(-Math.PI/2);
  const pos=terrain.attributes.position,cols=[];
  for(let i=0;i<pos.count;i++){let x=pos.getX(i),z=pos.getZ(i),r=Math.hypot(x,z),ridge=Math.max(0,1-Math.abs(r-100)/52);
   let a=Math.atan2(z,x),y=-5+ridge*(13+6*Math.sin(6*a)+5*Math.cos(11*a)+3*Math.sin(x*.18)+rng()*2.1);pos.setY(i,y);let c=color(0x75847a).lerp(color(0xabb6ac),clamp(y/26,0,.95));cols.push(c.r,c.g,c.b);}
  terrain.setAttribute('color',new T.Float32BufferAttribute(cols,3));terrain.computeVertexNormals();scene.add(new T.Mesh(terrain,mat(0xffffff,{vertexColors:true})));
  // Silhouetted spruce clusters behind the outer perimeter.
  const tree=mat(0x394c43),trunk=mat(0x605b4b);for(let i=0;i<108;i++){let a=rng()*Math.PI*2,rad=48+rng()*38,x=Math.sin(a)*rad,z=Math.cos(a)*rad,h=3+rng()*5;
   cyl(x,h*.27,z,.14,.21,h*.54,trunk,6);for(let k=0;k<3;k++)cyl(x,h*(.41+k*.20),z,.055,h*(.22-k*.042),h*.52,tree,9);}
  for(const [m,geos] of batches){const merged=mergeGeometries(geos);const mesh=new T.Mesh(merged,m);mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);for(const g of geos)g.dispose();}
  const sign=(x,y,z,ang,label,small,w)=>{
   const c=document.createElement('canvas');c.width=768;c.height=192;const ctx=c.getContext('2d');ctx.fillStyle='#24393b';ctx.fillRect(0,0,768,192);ctx.strokeStyle='#acb4a0';ctx.lineWidth=7;ctx.strokeRect(10,10,748,172);ctx.fillStyle='#d8ac60';ctx.font='bold 33px sans-serif';ctx.fillText(small,38,59);ctx.fillStyle='#ecede2';ctx.font='900 86px sans-serif';ctx.fillText(label,34,148);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(w,w/4),mat(0xffffff,{map:t}));m.position.set(x,y,z);m.rotation.y=ang;scene.add(m);};
  sign(0,2.35,-27.98,0,'DRY DOCK','BREAKWATER   /   PORT AUTHORITY',9);sign(0,2.35,27.98,Math.PI,'QUAY  04','BREAKWATER   /   SOUTH GATE',9);
  const stencil=(b,s)=>{
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d');c.fillStyle='#e1dac1';c.font='bold 41px monospace';c.fillText('BKWU  '+(100824+Math.abs(b.x*17+b.z*12)),12,62);c.font='bold 32px monospace';c.fillText('45 G1',13,102);c.fillRect(14,117,223,3);c.font='22px monospace';c.fillText('PORT OF BREAKWATER',13,154);
   c.fillStyle='#c8a45b';c.fillRect(13,178,47,47);c.fillStyle='#403927';c.font='bold 29px sans-serif';c.fillText('H',26,211);
   const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;const mesh=new T.Mesh(new T.PlaneGeometry(1.55,.77),new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,opacity:.86}));mesh.position.set(b.x-.85,b.h*.68,b.z+s*(b.d/2+.16));if(s<0)mesh.rotation.y=Math.PI;scene.add(mesh);
  };for(const b of blocks)if(b.kind==='container')for(const s of [-1,1])stencil(b,s);
  sign(-9.47,2.15,-13,Math.PI/2,'B W — 04','MARINE FREIGHT',3.5);sign(9.47,2.15,13,-Math.PI/2,'B W — 09','MARINE FREIGHT',3.5);
 }
 async makeModel(parent){
  if(!this.asset)this.asset=new GLTFLoader().loadAsync('operator.glb');
  const gltf=await this.asset,model=clone(gltf.scene);parent.add(model);
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  // The source rig is authored in metres and stands 1.83 units tall.
  model.updateMatrixWorld(true);
  const mixer=new T.AnimationMixer(model),acts={};for(const c of gltf.animations)if(c.name!=='TPose'){acts[c.name]=mixer.clipAction(c);acts[c.name].play();acts[c.name].setEffectiveWeight(c.name==='Idle'?1:0);}
  const rifle=new T.Group();parent.add(rifle);rifle.position.set(.12,1.28,-.12);
  const dark=mat(0x344146,{metalness:.5}),grip=mat(0x505a50,{metalness:.3});
  for(const [x,y,z,w,h,d,m] of [[0,0,0,.084,.09,.34,grip],[0,-.067,.006,.054,.13,.064,dark],[0,-.077,-.106,.056,.15,.085,dark],[0,0,.23,.085,.083,.17,grip],[0,.008,-.25,.061,.056,.23,grip],[0,.012,-.44,.03,.03,.2,dark],[0,.065,-.02,.044,.041,.085,dark]]){
   const part=new T.Mesh(new T.BoxGeometry(w,h,d),m);part.position.set(x,y,z);rifle.add(part);
  }
  const arms=['Right','Left'].map(side=>['Arm','ForeArm','Hand'].map(b=>model.getObjectByName('mixamorig'+side+b)));
  const aimBone=(bone,child,target)=>{
   const start=bone.getWorldPosition(v(0,0,0)),from=child.getWorldPosition(v(0,0,0)).sub(start).normalize(),to=target.clone().sub(start).normalize();
   const world=bone.getWorldQuaternion(new T.Quaternion()),par=bone.parent.getWorldQuaternion(new T.Quaternion());
   bone.quaternion.copy(par.invert().multiply(new T.Quaternion().setFromUnitVectors(from,to)).multiply(world));bone.updateMatrixWorld(true);
  };
  function pose(pitch=0,kick=0){
   const bob=Math.sin(mixer.time*5)*.009;rifle.position.set(.12,1.27+bob,-.13+kick*.045);rifle.rotation.x=pitch*.75+kick*.1;rifle.updateWorldMatrix(true,true);
   for(let i=0;i<2;i++){
    const [upper,lower,hand]=arms[i];if(!hand)continue;
    const shoulder=upper.getWorldPosition(v(0,0,0)),elbow=lower.getWorldPosition(v(0,0,0)),wrist=hand.getWorldPosition(v(0,0,0));
    const target=rifle.localToWorld(i?v(-.05,-.035,-.23):v(.025,-.055,.065));
    const l1=shoulder.distanceTo(elbow),l2=elbow.distanceTo(wrist),dir=target.clone().sub(shoulder).normalize(),len=clamp(target.distanceTo(shoulder),Math.abs(l1-l2)+.001,l1+l2-.001);
    const bend=parent.localToWorld(v(i?-.43:.42,1.02,.035)).sub(shoulder);bend.addScaledVector(dir,-bend.dot(dir)).normalize();
    const along=(l1*l1-l2*l2+len*len)/(2*len),height=Math.sqrt(Math.max(0,l1*l1-along*along));
    aimBone(upper,lower,shoulder.clone().addScaledVector(dir,along).addScaledVector(bend,height));aimBone(lower,hand,target);
   }
  }
  return {mixer,acts,model,pose};
 }
 actor(p){
  const root=new T.Group();this.scene.add(root);root.position.set(p.x,p.y,p.z);
  const tag=new T.Mesh(new T.OctahedronGeometry(.116),new T.MeshBasicMaterial({color:p.team?0xf0956d:0x84d8db}));tag.position.y=2.07;root.add(tag);
  const record={root,tag,life:p.life,body:null,run:0,walk:0};this.makeModel(root).then(a=>record.body=a);
  this.actors.set(p.id,record);return record;
 }
 makeWeapon(index){
  this.windex=index;this.weapon.clear();const g=new T.Group();this.weapon.add(g);
  const body=mat(index===1?0x685745:index===2?0x70745b:0x526365,{metalness:.55}),metal=mat(0x313d41,{metalness:.65,roughness:.43}),edge=mat(0x7b8481,{metalness:.63}),rubber=mat(0x273033),glove=mat(0x4d5045),cloth=mat(0x6c735f),lens=mat(0x47767c,{metalness:.6,roughness:.2});
  const mesh=(geo,m,x,y,z,rx=0,ry=0,rz=0)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);g.add(o);return o;};
  const box=(x,y,z,w,h,d,m,rx=0)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z,rx);
  const tube=(x,y,z,r,len,m)=>mesh(new T.CylinderGeometry(r,r,len,16),m,x,y,z,Math.PI/2);
  let long=index>=2;
  box(0,0,-.25,.096,.105,.36,body);box(0,-.055,-.22,.084,.035,.25,metal);
  box(0,.01,-.04,.116,.096,.21,rubber,-.08);box(0,-.039,.045,.126,.149,.04,metal);
  box(0,-.096,-.19,.069,.15,.081,rubber,-.29);
  this.mag=box(0,-.10,-.35,.065,long?.11:.165,.105,index===1?body:metal,.15);this.magBase=this.mag.position.y;
  box(0,.013,-.46,.08,.083,.22,body);tube(0,.016,long?-.68:-.62,.022,long?.43:.28,metal);
  tube(0,.016,long?-.895:-.768,.029,.067,rubber);tube(0,.016,long?-.93:-.805,.018,.012,edge);
  box(0,.062,-.33,.039,.014,.35,metal);for(let i=0;i<13;i++)box(0,.071,-.49+i*.026,.048,.009,.012,edge);
  for(const side of [-1,1])for(let i=0;i<7;i++)box(side*.044,.008,-.54+i*.024,.009,.037,.013,rubber);
  if(long){box(0,.096,-.25,.06,.046,.13,metal);tube(0,.14,-.27,.049,.225,metal);tube(0,.14,-.385,.06,.057,body);tube(0,.14,-.147,.054,.04,body);tube(0,.14,-.124,.043,.012,lens);}
  else{box(0,.093,-.27,.052,.055,.039,metal);box(0,.122,-.27,.072,.012,.042,edge);for(const s of [-1,1])box(s*.033,.143,-.27,.009,.048,.039,metal);box(0,.168,-.27,.069,.009,.036,metal);}
  for(const [x,y,z,sx,sy,sz,m] of [[.081,-.134,-.13,.078,.095,.15,glove],[-.06,-.085,-.44,.08,.064,.132,glove],[.145,-.21,-.035,.10,.095,.23,cloth],[-.16,-.165,-.31,.09,.09,.235,cloth]]){
   const hand=mesh(new T.SphereGeometry(1,12,9),m,x,y,z);hand.scale.set(sx,sy,sz);hand.rotation.y=x>0?.32:-.55;
  }
  this.flash=mesh(new T.ConeGeometry(.065,.19,7),new T.MeshBasicMaterial({color:0xffcf80,transparent:true,opacity:.88,depthWrite:false}),0,.016,long?-1.0:-.88,-Math.PI/2);this.flash.visible=false;
 }
 shot(p,end,own,start,impact){if(!p)return;if(own){this.kick=1;this.flash.rotation.y=Math.random()*6;}
  const fx=this.fx[this.nextTracer];this.nextTracer=(this.nextTracer+1)%this.fx.length;
  fx.from.fromArray(start||[p.x,p.y+1.45,p.z]);fx.to.fromArray(end);
  if(own&&!this.thirdPerson){this.flash.getWorldPosition(fx.from);}
  fx.distance=fx.from.distanceTo(fx.to);fx.travel=clamp(fx.distance/200,.05,.24);
  fx.line.position.copy(fx.from);fx.line.lookAt(fx.to);fx.line.material.color.setHex(own?0xffdf89:0xff9558);
  fx.impact.position.copy(fx.to).lerp(fx.from,.004);fx.impact.visible=false;fx.hasImpact=impact;fx.age=0;
 }
 frame(dt,state,id,look,active){
  this.t+=dt;this.kick=Math.max(0,this.kick-dt*9.5);
  for(const fx of this.fx){if(fx.age>.5)continue;fx.age+=dt;
   const head=Math.min(1,fx.age/fx.travel),tail=clamp((fx.age-.045)/fx.travel,0,1);
   fx.line.visible=active&&head>tail;
   if(fx.line.visible){fx.line.position.lerpVectors(fx.from,fx.to,(head+tail)/2);fx.line.scale.z=Math.max(.06,(head-tail)*fx.distance);}
   fx.impact.visible=!!(active&&fx.hasImpact&&head===1&&fx.age<fx.travel+.14);
  }
  this.weapon.visible=false;this.lobbyModel.visible=!active;
  const me=state?.p.find(p=>p.id===id),factor=1-Math.exp(-dt*17);
  const keep=this.activeActors;keep.clear();for(const p of state?.p||[]){if((p.id===id&&(!this.thirdPerson||look.ads))||!active)continue;keep.add(p.id);const a=this.actors.get(p.id)||this.actor(p);
   a.root.visible=p.hp>0;const target=this.actorTarget.set(p.x,p.y,p.z);if(a.life!==p.life||a.root.position.distanceToSquared(target)>12){a.root.position.copy(target);a.life=p.life;}else a.root.position.lerp(target,factor);
   a.root.rotation.y+=Math.atan2(Math.sin(p.yaw-a.root.rotation.y),Math.cos(p.yaw-a.root.rotation.y))*factor;
   a.root.scale.y=mix(a.root.scale.y,p.crouch?.68:1,factor);a.tag.material.color.setHex(p.team?0xf19d78:0x74dcdd);
   if(a.body&&a.root.visible){a.run=mix(a.run,p.moving&&p.sprint?1:0,factor);a.walk=mix(a.walk,p.moving&&!p.sprint?1:0,factor);a.body.acts.Run.setEffectiveWeight(a.run);a.body.acts.Walk.setEffectiveWeight(a.walk);a.body.acts.Idle.setEffectiveWeight(Math.max(0,1-a.run-a.walk));a.body.mixer.update(dt);a.body.pose(p.pitch,p.id===id?this.kick:0);}
  }
  for(const [k,a] of this.actors)if(!keep.has(k)){a.root.visible=false;if(!state?.p.some(p=>p.id===k)){this.scene.remove(a.root);this.actors.delete(k);}}
  if(active&&me){
   const next=this.cameraTarget.set(me.x,me.y+(look.c?1.07:1.59),me.z);
   if(this.lastLife!==me.life||!this.wasActive){this.cam.position.copy(next);this.lastLife=me.life;}
   else this.cam.position.lerp(next,1-Math.exp(-dt*24));
   const walking=me.moving&&me.hp>0;this.gait+=walking?dt*(me.sprint?11:7.5):0;
   this.aim=mix(this.aim,look.ads?1:0,factor);this.cam.position.y+=walking?Math.sin(this.gait*2)*.005:0;
   this.cam.rotation.order='YXZ';this.cam.rotation.set(look.pitch+this.kick*.023,look.yaw,0,'YXZ');
   this.cam.fov=mix(this.cam.fov,look.ads?guns[me.gun].zoom:me.sprint?73:68,factor);
   if(this.windex!==me.gun)this.makeWeapon(me.gun);
   this.weapon.visible=me.hp>0&&!(look.ads&&me.gun>=2)&&(!this.thirdPerson||look.ads);
   if(this.thirdPerson&&!look.ads){
    const origin=v(me.x,me.y+(look.c?1.07:1.59),me.z),back=v(.55,.48,2.65).applyAxisAngle(v(0,1,0),look.yaw);
    let fraction=0;for(let i=1;i<=12;i++){const test=origin.clone().addScaledVector(back,i/12);if(blocks.some(b=>test.y<b.h+.14&&Math.abs(test.x-b.x)<b.w/2+.15&&Math.abs(test.z-b.z)<b.d/2+.15))break;fraction=i/12;}
    this.cam.position.copy(origin).addScaledVector(back,fraction);const end=trace({...me,yaw:look.yaw,pitch:look.pitch},state.p.filter(q=>q.id!==id)).end;
    this.cam.lookAt(v(...end));this.cam.fov=67;
   }
   const pan=look.pan||0,tilt=look.tilt||0;
   this.cam.rotation.y+=pan;this.cam.rotation.x=clamp(this.cam.rotation.x+tilt,-1.48,1.48);
   if(Math.abs(pan)+Math.abs(tilt)>.05)this.weapon.visible=false;
   const reload=me.reloading>0?Math.sin(Math.PI*(1-me.reloading/guns[me.gun].reload)):0;
   this.weapon.position.set(mix(.235,0,this.aim)+(walking?Math.sin(this.gait)*.012:0),mix(-.229,-.156,this.aim)-reload*.105+(walking?Math.sin(this.gait*2)*.008:Math.sin(this.t*1.8)*.004),mix(-.13,-.105,this.aim)+this.kick*.065);
   this.weapon.rotation.set(this.kick*.082-reload*.25,.02*(1-this.aim)+reload*.43,-.03*(1-this.aim)-reload*.8);
   this.mag.position.y=this.magBase-reload*.085;this.flash.visible=this.kick>.39;
  }else{
   this.lobbyModel.position.set(.65,0,23.1);this.lobbyModel.rotation.y=3.43;this.hero?.mixer.update(dt);this.hero?.pose(-.14);
   this.cam.fov=48;this.cam.position.set(2.15+Math.sin(this.t*.1)*.16,1.34,25.85);this.cam.lookAt(1.16,1.15,22.4);
  }
  if(this.r.shadowMap.enabled&&this.t-this.lastShadow>(this.quality==='High'?.13:.23)){this.r.shadowMap.needsUpdate=true;this.lastShadow=this.t;}
  this.wasActive=active;if(this.lastFov!==this.cam.fov){this.cam.updateProjectionMatrix();this.lastFov=this.cam.fov;}this.r.render(this.scene,this.cam);
 }
}
