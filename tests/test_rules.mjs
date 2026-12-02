import assert from 'node:assert/strict';
import {Match,trace,move,guns,botInput} from '../arena/assets/rules.js';
const events=[];const m=new Match(3,e=>events.push(e));for(let i=0;i<6;i++)assert(m.add(i,'Player'+i,i%4));assert.equal(m.add(6,'no room'),false);
assert.deepEqual([...m.p.values()].map(p=>p.team),[0,1,0,1,0,1]);assert(m.start());
const a=m.p.get(0),b=m.p.get(1);Object.assign(a,{x:0,z:8,y:0,yaw:0,pitch:0});Object.assign(b,{x:0,z:-8,y:0});assert.equal(trace(a,[b]).hit,null);
Object.assign(a,{x:19,z:9,y:0,yaw:0,pitch:0,gun:3,ammo:4,cool:0,shield:0});Object.assign(b,{x:19,z:3,y:0,shield:0});
m.command(a.id,{t:'input',life:a.life,yaw:0,pitch:-.08,f:true});m.tick(.025);assert.equal(b.hp,0);assert.equal(m.score[0],1);assert.equal(a.kills,1);assert.equal(a.ammo,3);
for(let i=0;i<110;i++)m.tick(.025);assert.equal(b.hp,100);
m.command(a.id,{t:'input',life:a.life,yaw:0,pitch:0,r:true});for(let i=0;i<114;i++)m.tick(.025);assert.equal(a.ammo,guns[3].mag);
Object.assign(a,{x:0,z:7,y:0});for(let i=0;i<100;i++)move(a,{z:1,yaw:0},.025);assert(a.z>=4.8&&a.z<5);
move(a,{yaw:0,j:true},.025);assert(a.y>0);
const sim=new Match(1);sim.add(0,'human');sim.add(1,'bot');sim.start();for(let i=0;i<2000;i++){const bot=sim.p.get(1);bot.input=botInput(bot,sim.p.get(0),i*.025);bot.idle=0;sim.tick(.025);}assert(sim.p.get(1).shots>0);console.log('6 seats, teams, cover, combat, score, respawn, reload, collision, jumping and bot navigation PASS');

const tap=new Match(1);tap.add(0,'Host');tap.add(1,'Guest');tap.start();
const guest=tap.p.get(1),packet={t:'input',life:guest.life,yaw:0,pitch:0};
tap.command(1,{...packet,f:true});tap.command(1,{...packet,f:false});tap.tick(.025);
assert.equal(guest.shots,1);console.log('Short guest fire tap between host ticks PASS');

assert.deepEqual(guns.map(g=>Math.ceil(100/g.damage)),[6,5,2,1]);

for(const crouch of [false,true]){
 const target={...b,x:0,y:0,z:18,crouch,hp:100},source={...a,x:0,y:0,z:24,crouch:false,yaw:0};
 for(const [zone,h] of [['head',1.65],['body',1.12],['legs',.38]]){
  source.pitch=Math.atan2(h*(crouch?.68:1)-1.59,6);
  assert.equal(trace(source,[target]).zone,zone);
 }
}
console.log('Head, body and leg hits standing and crouched PASS');

for(const [gun,bodyHits,headHits] of [[0,6,4],[1,5,4],[2,2,1],[3,1,1]]){
 for(const [pitch,shots] of [[-.08,bodyHits],[0,headHits]]){
  const match=new Match(1);match.add(0,'Blue',gun);match.add(1,'Amber');match.start();
  const shooter=match.p.get(0),target=match.p.get(1);
  Object.assign(shooter,{x:19,z:9});Object.assign(target,{x:19,z:3,shield:0});
  for(let i=1;i<=shots;i++){
   shooter.cool=0;match.command(0,{t:'input',life:shooter.life,f:true,yaw:0,pitch});match.tick(.025);
   assert.equal(target.hp===0,i===shots,guns[gun].name+' shot '+i);
  }
 }
}
console.log('All eight magazine-to-target hit counts PASS');
