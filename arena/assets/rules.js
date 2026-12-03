export const MAX_HP=120;
export const guns=[
 {name:'M4',type:'Carbine',mag:30,gap:.125,damage:18,headDamage:30,reload:1.65,zoom:47},
 {name:'AKM',type:'Assault rifle',mag:24,gap:.16,damage:20,headDamage:30,reload:1.95,zoom:46},
 {name:'M24',type:'Bolt action',mag:6,gap:.84,damage:75,headDamage:120,reload:2.05,zoom:26},
 {name:'AWM',type:'Precision rifle',mag:4,gap:1.25,damage:120,headDamage:120,reload:2.65,zoom:20}
];
// Collision and rendering share the same dock plan. Dimensions are game units.
export const blocks=[];
function block(x,z,w,d,h,kind,tone=0){blocks.push({x,z,w,d,h,kind,tone})}
block(-12,-13,5,11,3,'container',0);block(12,13,5,11,3,'container',1);
block(-12,13,5,10,3,'container',1);block(12,-13,5,10,3,'container',0);
block(0,0,4.8,9,3.35,'container',2);
block(-5,-20,3.6,2.4,1.45,'crate');block(5,20,3.6,2.4,1.45,'crate');
block(-4.5,10,3.8,1.15,1.25,'barrier');block(4.5,-10,3.8,1.15,1.25,'barrier');
block(-17,0,3.1,4,1.65,'crate');block(17,0,3.1,4,1.65,'crate');
block(-8,2.5,2.4,2.4,2.2,'crate');block(8,-2.5,2.4,2.4,2.2,'crate');
block(3.9,-22,4.6,1,1.35,'barrier');block(-3.9,22,4.6,1,1.35,'barrier');
block(-21.4,0,1,58,3.7,'wall');block(21.4,0,1,58,3.7,'wall');
block(0,-28.5,43,1,3.7,'wall');block(0,28.5,43,1,3.7,'wall');
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export const eye=p=>p.y+(p.crouch?1.07:1.59);
export function move(p,u,dt){
 let mx=clamp(Number(u.x)||0,-1,1), mz=clamp(Number(u.z)||0,-1,1);
 let yaw=Number(u.yaw)||0;p.yaw=yaw;p.pitch=clamp(Number(u.pitch)||0,-1.25,1.25);
 p.crouch=!!u.c;p.sprint=!!u.s&&!p.crouch&&!u.ads;
 const speed=p.crouch?2.1:p.sprint?6.0:u.ads?2.65:4.25,len=Math.max(1,Math.hypot(mx,mz));
 const blend=1-Math.exp(-dt*(mx||mz?21:28));
 const tx=(Math.cos(yaw)*mx-Math.sin(yaw)*mz)*speed/len,tz=(-Math.sin(yaw)*mx-Math.cos(yaw)*mz)*speed/len;
 p.vx=(p.vx||0)+(tx-(p.vx||0))*blend;p.vz=(p.vz||0)+(tz-(p.vz||0))*blend;
 const dx=p.vx*dt,dz=p.vz*dt;
 const within=(b,x,z)=>Math.abs(x-b.x)<b.w/2+.34&&Math.abs(z-b.z)<b.d/2+.34;
 const clear=(x,z)=>blocks.every(b=>b.h<=p.y+.035||!within(b,x,z));
 if(clear(p.x+dx,p.z))p.x=clamp(p.x+dx,-20.5,20.5);
 if(clear(p.x,p.z+dz))p.z=clamp(p.z+dz,-27.55,27.55);
 let floor=0;for(const b of blocks)if(b.h<=p.y+.04&&within(b,p.x,p.z))floor=Math.max(floor,b.h);
 if(u.j&&p.y<=floor+.003&&p.vy<=0&&!p.jheld)p.vy=6.65;
 p.jheld=!!u.j;p.vy-=16*dt;p.y+=p.vy*dt;
 if(p.y<floor){p.y=floor;p.vy=0;}p.moving=Math.hypot(mx,mz)>.07;
}
function rayBox(o,d,min,max){
 let near=0,far=150;
 for(let i=0;i<3;i++){
  if(Math.abs(d[i])<.00001){if(o[i]<min[i]||o[i]>max[i])return Infinity;continue}
  let a=(min[i]-o[i])/d[i],b=(max[i]-o[i])/d[i];if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);if(near>far)return Infinity;
 }return near;
}
export function trace(p,players){
 const cp=Math.cos(p.pitch),d=[-Math.sin(p.yaw)*cp,Math.sin(p.pitch),-Math.cos(p.yaw)*cp],o=[p.x,eye(p),p.z];let dist=d[1]<0?Math.min(85,-o[1]/d[1]):85,hit=null,zone=null;
 for(const b of blocks)dist=Math.min(dist,rayBox(o,d,[b.x-b.w/2,0,b.z-b.d/2],[b.x+b.w/2,b.h,b.z+b.d/2]));
 for(const q of players){if(q===p||q.hp<=0||q.team===p.team)continue;
  const scale=q.crouch?.68:1;
  for(const [part,r,lo,hi] of [['head',.165,1.49,1.83],['body',.34,.72,1.49],['legs',.23,.03,.72]]){
   const t=rayBox(o,d,[q.x-r,q.y+lo*scale,q.z-r],[q.x+r,q.y+hi*scale,q.z+r]);
   if(t<dist){hit=q;zone=part;dist=t;}
  }
 }return {hit,zone,impact:dist<85,end:o.map((n,i)=>+(n+d[i]*dist).toFixed(2))};
}
const safeName=s=>String(s||'Player').replace(/[\x00-\x1f<>]/g,'').trim().slice(0,16)||'Player';
export class Match{
 constructor(size,notify=()=>{}){this.size=size;this.notify=notify;this.p=new Map();this.score=[0,0];this.phase='lobby';this.left=300;this.lastSecond=0;}
 add(id,name,gun=0){
  if(this.p.has(id)||this.p.size>=this.size*2)return false;
  const n=[0,0];for(const p of this.p.values())n[p.team]++;
  const p={id,name:safeName(name),team:n[0]<=n[1]?0:1,gun:clamp(Math.floor(gun)||0,0,3),kills:0,deaths:0,input:{},shots:0,seq:0};
  this.p.set(id,p);this.spawn(p);return true;
 }
 spawn(p){const slots=[...this.p.values()].filter(q=>q.team===p.team),i=(Math.max(0,slots.indexOf(p))+p.deaths)%3,sign=p.team===0?1:-1;
  Object.assign(p,{x:[0,-8,8][i]*sign,z:25.3*sign,y:0,vy:0,vx:0,vz:0,yaw:p.team?Math.PI:0,pitch:0,crouch:false,moving:false,sprint:false,hp:MAX_HP,ammo:guns[p.gun].mag,cool:0,fireBuffer:0,jumpTap:false,reloadTap:false,reloading:0,respawn:0,shield:1.25,jheld:false,input:{},life:(p.life||0)+1});
 }
 start(){if(this.p.size<2||new Set([...this.p.values()].map(p=>p.team)).size<2)return false;
  this.score=[0,0];this.left=300;this.phase='play';for(const p of this.p.values()){p.kills=0;p.deaths=0;this.spawn(p)}return true;}
 command(id,m){const p=this.p.get(id);if(!p||!m)return;
  if(m.t==='team'&&this.phase!=='play'){if([...this.p.values()].filter(q=>q.team!==p.team).length<this.size){p.team=1-p.team;this.spawn(p)}}
  if(m.t==='gun'&&this.phase!=='play'){p.gun=clamp(Math.floor(m.g)||0,0,3);p.ammo=guns[p.gun].mag;}
  if(m.t==='input'&&p.hp>0&&m.life===p.life&&this.phase==='play'){
   // A press and release can arrive between host simulation ticks.
   if(m.f&&!p.input.f)p.fireBuffer=.18;
   if(m.j&&!p.input.j)p.jumpTap=true;
   if(m.r&&!p.input.r)p.reloadTap=true;
   p.input=m;p.idle=0;
  }
 }
 tick(dt){if(this.phase!=='play')return;
  this.left=Math.max(0,this.left-dt);
  for(const p of this.p.values()){
   if(p.hp<=0){p.respawn-=dt;if(p.respawn<=0)this.spawn(p);continue}
   p.idle=(p.idle||0)+dt;let u=p.idle<.6?p.input:{yaw:p.yaw,pitch:p.pitch};
   if(p.jumpTap||p.reloadTap){u={...u,j:u.j||p.jumpTap,r:u.r||p.reloadTap};p.jumpTap=p.reloadTap=false;}
   p.fireBuffer=Math.max(0,p.fireBuffer-dt);
   move(p,u,dt);p.shield=Math.max(0,p.shield-dt);p.cool=Math.max(0,p.cool-dt);
   const g=guns[p.gun];
   if(p.reloading>0){p.reloading=Math.max(0,p.reloading-dt);if(!p.reloading)p.ammo=g.mag;}
   else if((u.r||p.ammo<=0)&&p.ammo<g.mag){p.reloading=g.reload;}
   else if((u.f||p.fireBuffer>0)&&p.cool<=0&&p.ammo>0){
    p.fireBuffer=0;p.cool=g.gap;p.ammo--;p.shots++;p.shield=0;
    const {hit,end,zone,impact}=trace(p,this.p.values());const damage=hit&&!hit.shield?(zone==='head'?g.headDamage:Math.round(g.damage*(zone==='legs'?.65:1))):0;this.notify({t:'shot',id:p.id,end,start:[p.x,eye(p),p.z],impact,zone,damage,hit:damage>0});
    if(hit&&!hit.shield){hit.hp=Math.max(0,hit.hp-damage);if(!hit.hp){hit.deaths++;hit.respawn=2.5;hit.moving=false;p.kills++;this.score[p.team]++;
     this.notify({t:'frag',from:p.name,to:hit.name});}}
   }
   if(Math.max(...this.score)>=20)break;
  }
  if(this.left<=0||Math.max(...this.score)>=20)this.phase='end';
 }
 snapshot(){return {t:'state',phase:this.phase,size:this.size,left:Math.ceil(this.left),score:this.score,p:[...this.p.values()].map(p=>{
  const r={};for(const k of ['id','name','team','gun','kills','deaths','hp','ammo','life','crouch','moving','sprint','shots'])r[k]=p[k];
  for(const k of ['x','y','z','yaw','pitch','respawn','reloading','shield'])r[k]=Math.round(p[k]*1000)/1000;return r;})};}
}
// Route practice opponents through open cells of the same collision map.
const cell=2,grid=new Map(),gid=(x,z)=>x+','+z;
for(let x=-10;x<=10;x++)for(let z=-13;z<=13;z++)if(!blocks.some(b=>Math.abs(x*cell-b.x)<b.w/2+.5&&Math.abs(z*cell-b.z)<b.d/2+.5))grid.set(gid(x,z),[x,z]);
function closest(p){let best=null,n=Infinity;for(const [key,[x,z]] of grid){let d=(p.x-x*cell)**2+(p.z-z*cell)**2;if(d<n){n=d;best=key}}return best}
function route(p,q){const from=closest(p),to=closest(q),queue=[from],via=new Map([[from,null]]);
 for(let i=0;i<queue.length&&!via.has(to);i++){let [x,z]=grid.get(queue[i]);for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const k=gid(x+a,z+b);if(grid.has(k)&&!via.has(k)){via.set(k,queue[i]);queue.push(k)}}}
 let step=to;if(!via.has(to))return null;while(via.get(step)&&via.get(step)!==from)step=via.get(step);return grid.get(step).map(v=>v*cell);
}
export function botInput(p,q,time,easy=false){if(!q||q.hp<=0)return {yaw:p.yaw,pitch:0};
 const dx=q.x-p.x,dz=q.z-p.z,yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(eye(q)-.16-eye(p),Math.hypot(dx,dz));
 const canSee=trace({...p,yaw,pitch},[q]).hit;
 if(!canSee||q.life!==p.seenLife){p.seenSince=time;p.seenLife=q.life;}
 if(easy&&canSee){
  p.seenSince??=time;
  const elapsed=time-p.seenSince;
  return {x:Math.sin(time)*.25,z:Math.hypot(dx,dz)>20?.45:0,yaw:yaw+.095*Math.sin(time*2),pitch:pitch-.035,f:elapsed>1.4&&elapsed%2.6<.32};
 }
 if(canSee)return {x:Math.sin(time*1.7)*.55,z:Math.hypot(dx,dz)>16?.8:0,yaw:yaw+Math.sin(time*2.2)*.035,pitch,f:Math.sin(time*2.7)>.20};
 if(!p.nav||time>p.nextNav||Math.hypot(p.x-p.nav[0],p.z-p.nav[1])<.5){p.nav=route(p,q);p.nextNav=time+.65}
 return {yaw:p.nav?Math.atan2(p.x-p.nav[0],p.z-p.nav[1]):yaw,pitch:0,z:1};
}
