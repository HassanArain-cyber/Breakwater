import {View} from './view.js';
import {Match,MAX_HP,guns,botInput,clamp} from './rules.js';
const $=s=>document.getElementById(s), hash=new URLSearchParams(location.hash.slice(1));
const appKey=hash.get('app');
const prefs={name:localStorage.getItem('bw.name')||'Player',quality:localStorage.getItem('bw.quality')||'High',sens:Number(localStorage.getItem('bw.sens'))||95,sound:localStorage.getItem('bw.sound')!=='off'};
$('name').value=prefs.name;$('quality').value=prefs.quality;$('sens').value=prefs.sens;$('sound').checked=prefs.sound;
let view;try{view=new View($('world'));view.setQuality(prefs.quality);}catch(e){$('error').textContent='3D graphics could not start. Enable WebGL or update Android System WebView.';throw e;}
view.thirdPerson=localStorage.getItem('bw.camera')==='third';$('camera').selectedIndex=view.thirdPerson?1:0;
$('camera').onchange=e=>{view.thirdPerson=e.target.selectedIndex===1;localStorage.setItem('bw.camera',view.thirdPerson?'third':'first');};
let size=2,choice=0,mode='home',sock=null,match=null,state=null,id=-1,oldLife=0,roundPhase='',listKey='',lastNet=0,lastInput=0,connecting=false,toastTimer,feedTimer,hitTimer,wasClosing=false,panel='home';
let ctl={x:0,z:0,yaw:0,pitch:0,f:false,r:false,j:false,c:false,s:false,ads:false};
let logs=[],keys=new Set(),audio=null,simTime=0,acc=0,screenBusy=false;
function beep(freq,len,volume,wave='sine'){if(!audio||!prefs.sound)return;try{const src=audio.createOscillator(),g=audio.createGain();src.type=wave;src.frequency.setValueAtTime(freq,audio.currentTime);src.frequency.exponentialRampToValueAtTime(Math.max(35,freq*.26),audio.currentTime+len);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+len);src.connect(g);g.connect(audio.destination);src.start();src.stop(audio.currentTime+len);}catch{}}
const sounds=['m4','akm','m24','awm'].map(n=>fetch(n+'.wav').then(r=>r.arrayBuffer()));
let clips=[],preparing=false;
function unlock(){
 try{
  if(!audio)audio=new AudioContext({latencyHint:'interactive'});
  if(audio.state==='suspended')audio.resume().catch(()=>{});
  if(!preparing){preparing=true;sounds.forEach((promise,i)=>promise.then(bytes=>audio.decodeAudioData(bytes.slice(0))).then(buffer=>clips[i]=buffer).catch(()=>{}));}
 }catch{}
}
document.addEventListener('pointerdown',unlock,{passive:true});
document.addEventListener('touchend',unlock,{passive:true});
function gunshot(who){
 const clip=clips[who?.gun];if(!clip||!prefs.sound||!audio)return;
 const me=state?.p.find(p=>p.id===id),own=who.id===id;
 const src=audio.createBufferSource(),volume=audio.createGain();
 src.buffer=clip;src.playbackRate.value=.97+Math.random()*.06;
 volume.gain.value=own?.57:.32/(1+.065*Math.hypot(who.x-(me?.x??0),who.z-(me?.z??0)));
 src.connect(volume);volume.connect(audio.destination);src.onended=()=>{src.disconnect();volume.disconnect();};src.start();
}
let searchVersion=0;
function show(which){if(which!==panel)searchVersion++;for(const k of ['home','join','room','settings'])$(k).hidden=k!==which;panel=which;$('error').textContent='';}
function notice(s){clearTimeout(toastTimer);$('toast').textContent=s;toastTimer=setTimeout(()=>$('toast').textContent='',2600);}
function feed(s){clearTimeout(feedTimer);$('feed').textContent=s;feedTimer=setTimeout(()=>$('feed').textContent='',2800);}
function name(){let n=$('name').value.trim()||'Player';localStorage.setItem('bw.name',n);return n;}
function controlsOff(){keys.clear();Object.assign(ctl,{x:0,z:0,f:false,r:false,j:false});$('stick').firstElementChild.style.transform='';}
function isPlay(){return state?.phase==='play'&&!state.p.every(p=>p.id!==id);}
function modal(){return !$('dialog').hidden||!$('chat').hidden;}
function dialog(title,lines,actions){controlsOff();$('dialogTitle').textContent=title;$('dialogBody').replaceChildren();for(const l of lines){const d=document.createElement('div');d.textContent=l;$('dialogBody').append(d);}
 $('dialogBtns').replaceChildren();for(const [caption,action] of actions){const b=document.createElement('button');b.textContent=caption;b.onclick=()=>{$('dialog').hidden=true;action()};$('dialogBtns').append(b)}$('dialog').hidden=false;}
function openChat(){controlsOff();$('chat').hidden=false;$('line').focus();}
function sendWire(s){if(sock?.readyState===WebSocket.OPEN)sock.send(s)}
function broadcast(m){if(mode==='host')sendWire('* '+JSON.stringify(m));receive(m);}
function command(m){if(mode==='client')sendWire(JSON.stringify(m));else hostEvent(id,m);}
function hostEvent(who,m){
 if(!match||!m||typeof m!=='object')return;
 const p=match.p.get(who);
 if(m.t==='hello'){if(!p)match.add(who,m.n,m.g);sync();return;}
 if(!p)return;
 if(m.t==='chat'){
  const msg=String(m.text||'').trim().slice(0,120);if(!msg)return;
  if(performance.now()-(p.lastChat??-1000)<320)return;p.lastChat=performance.now();
  const item={t:'chat',n:p.name,text:msg,scope:m.scope==='Team'?'Team':'Room'};
  if(item.scope==='Room')broadcast(item);
  else for(const q of match.p.values())if(q.team===p.team){if(q.id===id)receive(item);else if(mode==='host')sendWire(q.id+' '+JSON.stringify(item));}
 }else{match.command(who,m);if(m.t==='team'||m.t==='gun')sync();}
}
function sync(){if(match)broadcast(match.snapshot());}
function receive(m){
 if(m.t==='state'){
  state=m;const me=m.p.find(p=>p.id===id);if(!me)return;
  if(oldLife!==me.life){oldLife=me.life;ctl.yaw=me.yaw;ctl.pitch=me.pitch;Object.assign(ctl,{f:false,ads:false,j:false,c:false,s:false});}
  const active=isPlay();$('menu').hidden=active;$('shade').hidden=active;$('hud').hidden=!active;
  if(roundPhase!==m.phase){roundPhase=m.phase;if(m.phase==='play'){controlsOff();$('dialog').hidden=true;$('chat').hidden=true;beep(580,.13,.13);}
   if(m.phase==='end'){controlsOff();$('chat').hidden=true;const s=m.score;
    const title=s[0]===s[1]?'Draw':s[me.team]>s[1-me.team]?'Victory':'Defeat';
    const actions=[['Leave room',leaveRoom]];if(match)actions.unshift(['Play again',()=>{match.phase='lobby';sync();}]);else actions.unshift(['Lobby',()=>{}]);
    dialog(title,[`Blue ${s[0]}  ·  ${s[1]} Amber`,...leaderboard()],actions);}
  }
  if(!active){show('room');renderLobby();}
  else{
   $('blue').textContent=m.score[0];$('amber').textContent=m.score[1];$('clock').textContent=Math.floor(m.left/60).toString().padStart(2,'0')+':'+(m.left%60).toString().padStart(2,'0');
   $('hpText').textContent=me.hp+' HP';$('health').style.width=(100*me.hp/MAX_HP)+'%';$('ammo').textContent=me.reloading>0?'…':me.ammo;$('gunName').textContent=guns[me.gun].name;
   $('respawn').textContent=me.hp<=0?'Respawning in '+Math.max(1,Math.ceil(me.respawn)):'';$('scope').classList.toggle('on',!!(me.hp&&ctl.ads&&me.gun>=2));
   for(const [el,key] of [['aim','ads'],['sprint','s'],['crouch','c']])$(el).classList.toggle('sel',ctl[key]);
  }
 }else if(m.t==='shot'){const who=state?.p.find(p=>p.id===m.id);view.shot(who,m.end,m.id===id,m.start,m.impact);gunshot(who);
  if(m.hit&&m.id===id){$('hitmark').textContent=(m.zone==='head'?'HEAD ':'')+m.damage;$('hitmark').classList.toggle('head',m.zone==='head');$('hitmark').style.opacity='1';clearTimeout(hitTimer);hitTimer=setTimeout(()=>$('hitmark').style.opacity='0',330);beep(580,.06,.075);}}
 else if(m.t==='frag'){feed(m.from+'  ›  '+m.to);}
 else if(m.t==='chat'){logs.push(m);if(logs.length>35)logs.shift();const line=document.createElement('div');line.textContent=`[${m.scope}] ${m.n} · ${m.text}`;$('messages').append(line);if($('messages').children.length>35)$('messages').firstChild.remove();$('messages').scrollTop=$('messages').scrollHeight;if($('chat').hidden)notice(m.n+' · '+m.text);}
}
function leaderboard(){return [...(state?.p||[])].sort((a,b)=>b.kills-a.kills).map(p=>`${p.name}  ·  ${p.kills} eliminations / ${p.deaths} outs`);}
function renderLobby(){
 const me=state.p.find(p=>p.id===id),key=JSON.stringify(state.p.map(p=>[p.id,p.team,p.name,p.gun,p.kills]));
 if(key!==listKey){listKey=key;$('roster').replaceChildren();
  for(let t=0;t<2;t++){const el=document.createElement('div');el.className='teamBox';const hdr=document.createElement('strong');hdr.textContent=(t?'Amber':'Blue')+' team';el.append(hdr);for(const p of state.p.filter(p=>p.team===t)){const d=document.createElement('div');d.className='player';d.textContent=p.name+(p.id===id?' · you':'');el.append(d);}$('roster').append(el);}}
 $('roomLabel').textContent=(mode==='practice'?'PRACTICE':'PRIVATE ROOM')+'  /  '+state.size+'v'+state.size;
 $('invite').hidden=mode!=='host';$('loadout').selectedIndex=me.gun;$('start').textContent=mode==='client'?'Waiting for host':state.phase==='end'?'Rematch':'Start match';
 $('start').disabled=mode==='client'||new Set(state.p.map(p=>p.team)).size<2;
 $('team').disabled=state.p.filter(p=>p.team!==me.team).length>=state.size;
}
function setBusy(b){connecting=b;for(const k of ['connect','host','practice','joinTab'])$(k).disabled=b;}
function resetRoom(){match=null;state=null;mode='home';id=-1;oldLife=0;roundPhase='';listKey='';logs=[];$('messages').replaceChildren();$('hud').hidden=true;$('menu').hidden=false;$('shade').hidden=false;$('dialog').hidden=true;$('chat').hidden=true;$('scope').classList.remove('on');controlsOff();setBusy(false);show('home');}
async function leaveRoom(){
 const hosted=mode==='host';wasClosing=true;if(sock){const old=sock;sock=null;old.close();}
 if(hosted&&appKey){try{await fetch('/stop',{method:'POST',headers:{'x-room-key':appKey}});}catch{}}
 resetRoom();wasClosing=false;
}
function confirmLeave(){dialog('Leave room?',[mode==='host'?'Leaving closes the room for everyone.':'You will return to the main screen.'],[['Stay',()=>{}],['Leave',leaveRoom]]);}
async function full(){try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen?.();await screen.orientation?.lock?.('landscape');}catch{}}
function connect(ip,credential,owner){
 const ws=new WebSocket('ws://'+ip+':31984/room');sock=ws;let reason='',admitted=false;
 const timeout=setTimeout(()=>{if(!admitted&&sock===ws){reason='Connection timed out. Connect to the host’s hotspot and retry.';ws.close();}},8500);
 let heartbeat;
 ws.onopen=()=>{ws.send((owner?'HOST ':'JOIN ')+credential);heartbeat=setInterval(()=>{if(ws.readyState===WebSocket.OPEN)ws.send(owner?'* {"t":"ping"}':'{"t":"ping"}');},4500);};
 ws.onmessage=e=>{if(sock!==ws)return;const data=String(e.data);
  if(data.startsWith('! ')){reason=data.slice(2);return;}
  if(data.startsWith('= ')){admitted=true;clearTimeout(timeout);setBusy(false);id=Number(data.slice(2));if(owner){mode='host';match=new Match(size,broadcast);match.add(id,name(),choice);sync();}
   else{mode='client';command({t:'hello',n:name(),g:choice});}return;}
  if(owner){if(data.startsWith('- ')){match?.p.delete(Number(data.slice(2)));sync();return;}
   const split=data.indexOf(' ');if(split>0)try{hostEvent(Number(data.slice(0,split)),JSON.parse(data.slice(split+1)));}catch{}}
  else try{receive(JSON.parse(data))}catch{}
 };
 ws.onclose=()=>{clearInterval(heartbeat);clearTimeout(timeout);if(sock!==ws||wasClosing)return;sock=null;
  if(owner&&appKey)fetch('/stop',{method:'POST',headers:{'x-room-key':appKey}}).catch(()=>{});
  resetRoom();if(!owner)show('join');$('error').textContent=reason||(admitted?'Host disconnected.':'Could not reach the host. Check the hotspot and try again.');};
 ws.onerror=()=>{};
}
$('host').onclick=async()=>{if(connecting)return;if(!appKey){notice('Create rooms from the Android app.');return}name();full();setBusy(true);$('error').textContent='';
 try{const r=await fetch('/host?'+new URLSearchParams({size,name:name(),quick:$('quick').checked?'1':'0'}),{method:'POST',headers:{'x-room-key':appKey}});const body=await r.text();if(!r.ok)throw Error(body);const [code,token,urls]=body.split('\n');
  $('code').textContent=code;$('accessMode').textContent=$('quick').checked?'Nearby quick join is on':'Friends need this code';
  $('browserUrls').textContent=urls ? 'PC browser · '+urls : 'PC browser · Open the host Wi-Fi IP on port 31984';
  const invites=(urls||'').split(' ').filter(Boolean);
  $('copyInvite').hidden=!invites.length;
  $('copyInvite').onclick=async()=>{
   const link=invites.map(url=>url+'#room='+code).join('\n');
   try{await navigator.clipboard.writeText(link);notice('Room invite copied');}
   catch{dialog('Room invite',[link],[['Done',()=>{}]]);}
  };
  connect('127.0.0.1',token,true);
 }catch(e){setBusy(false);$('error').textContent=e.message;}};
async function discover(code=''){
 if(!appKey){
  if(code){setBusy(true);connect(location.hostname,code,false);}
  else $('near').textContent='Enter the code shown on the host phone.';
  return;
 }
 const request=++searchVersion, byCode=code.length>0;
 $('error').textContent='';$('near').textContent='Looking for rooms…';
 if(byCode)setBusy(true);
 try{
  const res=await fetch('/discover?'+new URLSearchParams({code}),{method:'POST',headers:{'x-room-key':appKey}});
  const body=await res.text();
  if(request!==searchVersion||panel!=='join')return;
  if(!res.ok)throw Error(body);
  const rooms=body.trim()?body.trim().split('\n').map(line=>line.split(' ')):[];
  if(byCode){
   if(!rooms.length)throw Error('Room not found. Check the code and connect to the same hotspot.');
   connect(rooms[0][0],code,false);return;
  }
  $('near').replaceChildren();
  for(const [ip,capacity,count,encoded,ticket] of rooms){
   if(ticket==='-')continue;
   const hostName=new TextDecoder().decode(Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
   const button=document.createElement('button');button.className='nearRoom';
   button.textContent=hostName+'  ·  '+count+'/'+capacity+(count===capacity?'  ·  Full':'  ·  Join');
   button.disabled=count===capacity;
   button.onclick=()=>{if(connecting)return;searchVersion++;setBusy(true);full();connect(ip,ticket,false);};
   $('near').append(button);
  }
  if(!$('near').childElementCount)$('near').textContent='No open rooms nearby. Try a code or refresh.';
 }catch(e){
  if(request!==searchVersion||panel!=='join')return;
  $('near').textContent='Connect both phones to the same hotspot or Wi-Fi.';
  $('error').textContent=e.message;setBusy(false);
 }
}
$('joinTab').onclick=()=>{name();show('join');discover();};
$('refresh').onclick=()=>{if(!connecting)discover();};
$('connect').onclick=()=>{
 if(connecting)return;
 const code=$('pin').value.trim();
 if(!/^\d{6}$/.test(code)){$('error').textContent='Enter the six-digit room code.';return;}
 name();full();discover(code);
};
$('practice').onclick=()=>{if(connecting)return;full();mode='practice';id=0;match=new Match(1,broadcast);match.add(0,name(),choice);match.add(1,'Dockhand',1);sync();};
$('start').onclick=()=>{if(match?.start())sync();};
$('sizes').onclick=e=>{const b=e.target.closest('[data-size]');if(!b)return;size=+b.dataset.size;for(const k of $('sizes').children)k.classList.toggle('sel',k===b);};
$('team').onclick=()=>command({t:'team'});$('loadout').onchange=e=>{choice=e.target.selectedIndex;command({t:'gun',g:choice});};
$('leave').onclick=confirmLeave;$('backhome').onclick=()=>{if(sock&&connecting){const pending=sock;sock=null;pending.close();}setBusy(false);show('home');};
$('settingsOpen').onclick=()=>show('settings');$('settingsDone').onclick=()=>show('home');
$('quality').onchange=e=>{prefs.quality=e.target.value;view.setQuality(prefs.quality);localStorage.setItem('bw.quality',prefs.quality);};
$('sens').oninput=e=>{prefs.sens=+e.target.value;localStorage.setItem('bw.sens',prefs.sens);};
$('sound').onchange=e=>{prefs.sound=e.target.checked;localStorage.setItem('bw.sound',prefs.sound?'on':'off');};
$('board').onclick=()=>dialog('Scoreboard',leaderboard(),[['Return',()=>{}]]);$('pause').onclick=()=>dialog('Match menu',['Room stays live while this menu is open.'],[['Resume',()=>{}],['Leave room',confirmLeave]]);
$('talk').onclick=$('lobbyChat').onclick=openChat;$('closeChat').onclick=()=>{$('chat').hidden=true;$('line').blur();};
$('chatForm').onsubmit=e=>{e.preventDefault();const msg=$('line').value.trim();if(msg)command({t:'chat',scope:$('audience').value,text:msg});$('line').value='';};
window.backAction=()=>{if(!$('editor').hidden)$('layoutDone').click();else if(!$('chat').hidden)$('closeChat').click();else if(!$('dialog').hidden)$('dialog').hidden=true;else if(isPlay())$('pause').click();else if(state)confirmLeave();else if(panel!=='home')show('home');else notice('Use Home or Recents to exit');};
let stickId=null,lookId=null,lx=0,ly=0,stickX=0,stickZ=0,jumpUntil=0,reloadUntil=0,firePending=false,jumpPending=false,reloadPending=false;
function stickMove(e){const r=$('stick').getBoundingClientRect(),rad=r.width*.38;
 let x=(e.clientX-r.left-r.width/2)/rad,y=(e.clientY-r.top-r.height/2)/rad,l=Math.max(1,Math.hypot(x,y));
 stickX=x/l;stickZ=-y/l;$('stick').firstElementChild.style.transform='translate('+stickX*rad*.74+'px,'+(-stickZ)*rad*.74+'px)';}
$('stick').onpointerdown=e=>{if(stickId!==null)return;stickId=e.pointerId;if(!e.touch)$('stick').setPointerCapture(stickId);stickMove(e)};
$('stick').onpointermove=e=>{if(e.pointerId===stickId)stickMove(e)};
function endStick(e){if(e.pointerId===stickId){stickId=null;stickX=stickZ=0;$('stick').firstElementChild.style.transform='';}}
$('stick').onpointerup=$('stick').onpointercancel=endStick;
function rotate(dx,dy){const f=.0024*prefs.sens/95*(ctl.ads?.48:1);ctl.yaw-=dx*f;ctl.pitch=clamp(ctl.pitch-dy*f,-1.25,1.25);}
$('aimZone').onpointerdown=e=>{if(lookId!==null)return;lookId=e.pointerId;lx=e.clientX;ly=e.clientY;if(!e.touch)$('aimZone').setPointerCapture(lookId);};
$('aimZone').onpointermove=e=>{if(e.pointerId!==lookId)return;rotate(e.clientX-lx,e.clientY-ly);lx=e.clientX;ly=e.clientY;};
$('aimZone').onpointerup=$('aimZone').onpointercancel=e=>{if(e.pointerId===lookId)lookId=null;};
for(const [el,k] of [['fire','f'],['jump','j'],['reload','r']]){
 const b=$(el);let fx,fy;
 b.onpointerdown=e=>{if(!e.touch)b.setPointerCapture(e.pointerId);ctl[k]=true;fx=e.clientX;fy=e.clientY;const t=performance.now()+90;if(k==='f'){firePending=true;b.classList.add('pressed');}if(k==='j'){jumpUntil=t;jumpPending=true;}if(k==='r'){reloadUntil=t;reloadPending=true;}if(mode==='client'&&isPlay()){command(readInput(performance.now(),0));lastInput=performance.now();}};
 if(k==='f')b.onpointermove=e=>{if(!ctl.f)return;rotate(e.clientX-fx,e.clientY-fy);fx=e.clientX;fy=e.clientY;};
 b.onpointerup=b.onpointercancel=()=>{ctl[k]=false;b.classList.remove('pressed');if(k==='f'&&mode==='client'&&isPlay()){firePending=false;command(readInput(performance.now(),0));}};
}
for(const [el,k] of [['aim','ads'],['sprint','s'],['crouch','c']])$(el).onpointerdown=()=>{ctl[k]=!ctl[k];if(k==='c'&&ctl.c)ctl.s=false;if(k==='s'&&ctl.s)ctl.c=false;$(el).classList.toggle('sel',ctl[k]);};
// Android dispatches every contact through changedTouches, including secondary fingers.
let eyeX=0,eyeY=0,eyeDown=false;
$('eye').onpointerdown=e=>{eyeDown=true;eyeX=e.clientX;eyeY=e.clientY;if(!e.touch)$('eye').setPointerCapture(e.pointerId);};
$('eye').onpointermove=e=>{if(!eyeDown)return;
 ctl.pan=clamp((ctl.pan||0)-(e.clientX-eyeX)*.012,-Math.PI,Math.PI);
 ctl.tilt=clamp((ctl.tilt||0)-(e.clientY-eyeY)*.008,-.8,.8);eyeX=e.clientX;eyeY=e.clientY;};
$('eye').onpointerup=$('eye').onpointercancel=()=>{eyeDown=false;};
const fingers=new Map();
const touchControls=new Set(['eye','stick','aimZone','fire','jump','reload','aim','sprint','crouch']);
const hud=$('hud');
for(const type of ['touchstart','touchmove','touchend','touchcancel']){
 hud.addEventListener(type,e=>{
  let used=false;
  for(const t of e.changedTouches){
   let target=fingers.get(t.identifier);
   if(type==='touchstart'){
    target=t.target.closest('#stick,#aimZone,.ctrl');
    if(!target||!touchControls.has(target.id)||[...fingers.values()].includes(target))continue;
    fingers.set(t.identifier,target);
   }
   if(!target)continue;used=true;
   const pointer={pointerId:t.identifier,clientX:t.clientX,clientY:t.clientY,touch:true};
   if(type==='touchstart')target.onpointerdown?.(pointer);
   else if(type==='touchmove')target.onpointermove?.(pointer);
   else{target.onpointerup?.(pointer);fingers.delete(t.identifier);}
  }
  if(used&&e.cancelable)e.preventDefault();
 },{passive:false});
}
for(const id of touchControls){
 const el=$(id);
 for(const k of ['onpointerdown','onpointermove','onpointerup','onpointercancel']){
  const original=el[k];if(original)el[k]=e=>{if(e?.pointerType!=='touch')original(e);};
 }
}
hud.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;if(e.code==='Escape'){window.backAction();return;}if(!isPlay()||modal())return;
 keys.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();
 if(!e.repeat){if(e.code==='KeyT')openChat();if(e.code==='KeyC')$('crouch').onpointerdown();if(e.code==='KeyQ')$('aim').onpointerdown();if(e.code==='Tab')$('board').click();}
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{controlsOff();eyeDown=false;fingers.clear();stickX=stickZ=0;lookId=stickId=null;});
function readInput(now,dt){const p=state?.p.find(q=>q.id===id);if(!p)return null;
 if(modal())return {t:'input',life:p.life,yaw:ctl.yaw,pitch:ctl.pitch};
 if(keys.has('ArrowLeft'))ctl.yaw+=dt*1.9;if(keys.has('ArrowRight'))ctl.yaw-=dt*1.9;
 if(keys.has('ArrowUp'))ctl.pitch=clamp(ctl.pitch+dt*1.6,-1.25,1.25);if(keys.has('ArrowDown'))ctl.pitch=clamp(ctl.pitch-dt*1.6,-1.25,1.25);
 return {t:'input',life:p.life,x:clamp(stickX+Number(keys.has('KeyD'))-Number(keys.has('KeyA')),-1,1),z:clamp(stickZ+Number(keys.has('KeyW'))-Number(keys.has('KeyS')),-1,1),yaw:ctl.yaw,pitch:ctl.pitch,c:ctl.c,s:ctl.s||keys.has('ShiftLeft'),ads:ctl.ads,f:firePending||ctl.f||keys.has('KeyF'),j:jumpPending||ctl.j||now<jumpUntil||keys.has('Space'),r:reloadPending||ctl.r||now<reloadUntil||keys.has('KeyR')};}
const botLevel=$('botLevel');
botLevel.value=localStorage.getItem('bw.bot')==='normal'?'normal':'easy';
botLevel.onchange=()=>localStorage.setItem('bw.bot',botLevel.value);
const sensor=window.ArenaGyro;
const gyro=$('gyro'),gain=$('gain');
gyro.value=localStorage.getItem('bw.gyro')||'off';
gain.value=localStorage.getItem('bw.gain')||100;
function saveGyro(){localStorage.setItem('bw.gyro',gyro.value);localStorage.setItem('bw.gain',gain.value);$('gainOut').textContent=gain.value+'%';}
gyro.disabled=!sensor?.available();if(gyro.disabled){gyro.value='off';gyro.options[0].text='Sensor unavailable';}
gyro.onchange=gain.oninput=saveGyro;saveGyro();
const direction=$('direction'),rate=$('rate');
direction.value=localStorage.getItem('bw.direction')||'reverse';
direction.onchange=()=>localStorage.setItem('bw.direction',direction.value);
rate.value=localStorage.getItem('bw.rate')==='60'?'60':'90';
let nextDraw=0,lastDraw=0,sampleStart=0,frames=0;
function applyRate(){localStorage.setItem('bw.rate',rate.value);window.ArenaDisplay?.target(+rate.value);nextDraw=0;sampleStart=0;frames=0;}
rate.onchange=applyRate;applyRate();
document.addEventListener('visibilitychange',()=>{lastDraw=nextDraw=sampleStart=frames=0;});
let tracking=false;
function gyroFrame(){
 const enabled=!!sensor&&!gyro.disabled&&isPlay()&&!modal()&&(gyro.value==='always'||(gyro.value==='ads'&&ctl.ads));
 if(enabled!==tracking){tracking=enabled;sensor?.enable(enabled);}
 if(!enabled)return;
 const [yaw,pitch]=sensor.consume().split(',').map(Number),scale=Number(gain.value)/100*(direction.value==='reverse'?-1:1);
 if(Number.isFinite(yaw)&&Number.isFinite(pitch)){ctl.yaw+=yaw*scale;ctl.pitch=clamp(ctl.pitch+pitch*scale,-1.25,1.25);}
}
let previous=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min(.10,(now-previous)/1000);previous=now;simTime+=dt;
 if(!eyeDown){const decay=Math.exp(-dt*17);ctl.pan=(ctl.pan||0)*decay;ctl.tilt=(ctl.tilt||0)*decay;}gyroFrame();
 if(isPlay()){
  const input=readInput(now,dt);if(input&&(match||now-lastInput>=25)){command(input);lastInput=now;if(!match)firePending=jumpPending=reloadPending=false;}
  if(match){acc+=dt;while(acc>=1/40){if(mode==='practice'){
    const bot=match.p.get(1),human=match.p.get(0);if(bot&&human){bot.input=botInput(bot,human,simTime,botLevel.value==='easy');bot.idle=0;}}
   match.tick(1/40);firePending=jumpPending=reloadPending=false;acc-=1/40;
   }if(now-lastNet>=50||match.phase!==state.phase){sync();lastNet=now;}}
 }
 const active=!!isPlay(),interval=1000/(active?+rate.value:30);
 if(now+.6<nextDraw)return;
 if(nextDraw===0||now-nextDraw>interval)nextDraw=now;
 nextDraw+=interval;
 if(view.resizePending){view.resize();view.resizePending=false;}
 view.frame(lastDraw?Math.min(.1,(now-lastDraw)/1000):dt,state,id,ctl,active);lastDraw=now;
 if(!active){sampleStart=frames=0;return;}
 if(!sampleStart){sampleStart=now;frames=0;return;}
 frames++;
 if(now-sampleStart>=1500){
  const measured=frames*1000/(now-sampleStart);$('fpsRead').textContent=Math.round(measured)+' FPS';
  const scale=view.renderScale;
  if(measured<+rate.value*.85)view.renderScale=Math.max(.65,scale-.08);
  else if(measured>+rate.value*.97)view.renderScale=Math.min(1,scale+.025);
  if(scale!==view.renderScale)view.resizePending=true;
  sampleStart=now;frames=0;
 }
}
requestAnimationFrame(frame);

if(!appKey){
 for(const el of [$('sizes'),$('sizes').previousElementSibling,$('quick').parentElement,$('host'),$('refresh'),$('refresh').parentElement])el.hidden=true;
 $('joinTab').classList.add('primary');
 const inviteCode=hash.get('room');
 if(/^\d{6}$/.test(inviteCode||'')){
  $('pin').value=inviteCode;
  $('joinTab').textContent='Join invited room';
  $('joinTab').onclick=()=>{name();show('join');$('connect').click();};
 }
 if(matchMedia('(pointer:fine)').matches){
  document.body.classList.add('desktop');
  document.querySelector('.help').textContent='WASD move · Mouse look · Left click fire · Hold right click to aim · R reload · Space jump · Shift sprint · T chat';
  const zone=$('aimZone');
  let mouseAiming=false;
  function releaseAim(){
   if(mouseAiming){mouseAiming=false;ctl.ads=false;$('aim').classList.remove('sel');}
  }
  zone.addEventListener('mousedown',e=>{
   if(e.button===2&&document.pointerLockElement===zone&&isPlay()&&!modal()){
    mouseAiming=true;ctl.ads=true;$('aim').classList.add('sel');return;
   }
   if(e.button!==0||!isPlay()||modal())return;
   if(document.pointerLockElement!==zone){zone.requestPointerLock?.()?.catch?.(()=>{});return;}
   ctl.f=true;firePending=true;
  });
  document.addEventListener('mousemove',e=>{if(document.pointerLockElement===zone&&!modal())rotate(e.movementX,e.movementY);});
  window.addEventListener('mouseup',e=>{if(e.button===0)ctl.f=false;if(e.button===2)releaseAim();});
  window.addEventListener('blur',releaseAim);
  document.addEventListener('pointerlockchange',()=>{releaseAim();ctl.f=false;lookId=null;});
  zone.onpointermove=null;zone.onpointerdown=null;
  new MutationObserver(()=>{if((modal()||!isPlay())&&document.pointerLockElement)document.exitPointerLock();}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden']});
 }
}

const editable=[...hud.querySelectorAll('.ctrl,#stick')];
let layout={};
try{layout=JSON.parse(localStorage.getItem('bw.hud')||'{}')||{};}catch{}
let selected=$('fire'),drag=null;
function paintControl(button){
 const item=layout[button.id]||{};
 Object.assign(button.style,{left:'',right:'',top:'',bottom:'',translate:'',scale:''});
 if(Number.isFinite(item.x)&&Number.isFinite(item.y)){
  const size=clamp(item.size||100,70,145)/100;
  const padX=button.offsetWidth*size/2,padY=button.offsetHeight*size/2;
  Object.assign(button.style,{left:'clamp('+padX+'px,'+item.x+'%,calc(100% - '+padX+'px))',top:'clamp('+padY+'px,'+item.y+'%,calc(100% - '+padY+'px))',right:'auto',bottom:'auto',translate:'-50% -50%'});
 }
 button.style.scale=String(clamp(item.size||100,70,145)/100);
}
function selectControl(button){
 selected.classList.remove('editing');selected=button;selected.classList.add('editing');
 $('iconSize').value=layout[button.id]?.size||100;
}
function editPointer(e){
 if($('editor').hidden)return;
 const button=e.target.closest('.ctrl,#stick');if(!button)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.type==='pointerdown'){
  selectControl(button);const r=button.getBoundingClientRect();
  drag={id:e.pointerId,dx:r.left+r.width/2-e.clientX,dy:r.top+r.height/2-e.clientY};
  button.setPointerCapture(e.pointerId);
 }else if(drag?.id===e.pointerId){
  if(e.type==='pointermove'){
   const item=layout[button.id]??={};item.x=clamp(100*(e.clientX+drag.dx)/innerWidth,0,100);
   item.y=clamp(100*(e.clientY+drag.dy)/innerHeight,0,100);paintControl(button);
  }else drag=null;
 }
}
for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])hud.addEventListener(type,editPointer,true);
for(const type of ['touchstart','touchmove','touchend','touchcancel'])hud.addEventListener(type,e=>{if(!$('editor').hidden)e.stopImmediatePropagation();},true);
$('layoutOpen').onclick=()=>{document.body.classList.add('layoutMode');$('editor').hidden=false;editable.forEach(paintControl);selectControl(selected);};
$('layoutDone').onclick=()=>{localStorage.setItem('bw.hud',JSON.stringify(layout));$('editor').hidden=true;document.body.classList.remove('layoutMode');selected.classList.remove('editing');};
$('layoutReset').onclick=()=>{layout={};editable.forEach(paintControl);selectControl(selected);};
$('iconSize').oninput=()=>{(layout[selected.id]??={}).size=+$('iconSize').value;paintControl(selected);};
editable.forEach(paintControl);
window.addEventListener('resize',()=>editable.forEach(paintControl));
