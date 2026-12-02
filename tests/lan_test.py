import subprocess,atexit,sys,os,urllib.request,urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,urllib.request
from zipfile import ZipFile
root=Path(__file__).resolve().parents[1]
os.chdir(root)
tmp=tempfile.TemporaryDirectory()
atexit.register(tmp.cleanup)
out=Path(tmp.name);jars=[]
for artifact in ('nanohttpd','nanohttpd-websocket'):
 jar=out/(artifact+'.jar')
 urllib.request.urlretrieve(f'https://repo.maven.apache.org/maven2/org/nanohttpd/{artifact}/2.3.1/{artifact}-2.3.1.jar',jar)
 jars.append(str(jar))
cp=os.pathsep.join([str(out)]+jars)
sources=[str(root/'arena/java/net/breakwater/arena'/f) for f in ('Hub.java','Discovery.java')]
subprocess.run(['java','com.sun.tools.javac.Main','-cp',cp,'-d',str(out),*sources,'tests/Probe.java'],check=True)
server=subprocess.Popen(['java','-cp',cp,'net.breakwater.arena.Probe'],stdout=subprocess.PIPE,text=True)
atexit.register(server.terminate)
url=server.stdout.readline().strip()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('BREAKWATER_CHROME'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 def new_page():
  page=browser.new_page(viewport={'width':720,'height':360});page.add_init_script("localStorage.setItem('bw.quality','Low')");page.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True));page.set_default_timeout(25000);return page
 host=new_page();host.goto(url);host.locator('#name').fill('Host');host.locator('[data-size="3"]').click();host.locator('#host').click()
 host.locator('#code').wait_for();pin=host.locator('#code').inner_text();assert len(pin)==6
 second=subprocess.Popen(['java','-cp',cp,'net.breakwater.arena.Probe'],stdout=subprocess.PIPE,text=True)
 atexit.register(second.terminate)
 guest=new_page();guest.goto(second.stdout.readline().strip());guest.locator('#name').fill('Guest');guest.locator('#joinTab').click()
 guest.locator('.nearRoom',has_text='Host').click();guest.locator('.player',has_text='Guest').wait_for()
 print('Separate app found host and quick joined over UDP',flush=True)
 guest.locator('#leave').click();guest.locator('#dialogBtns button',has_text='Leave').click()
 guest.locator('#joinTab').click();guest.locator('#pin').fill('000000');guest.locator('#connect').click()
 guest.locator('#error',has_text='Room not found').wait_for()
 guest.locator('#pin').fill(pin);guest.locator('#connect').click();guest.locator('.player',has_text='Guest').wait_for()
 print('Wrong code rejected and six-digit code admitted without typing IP',flush=True)
 guest.locator('#lobbyChat').click();guest.locator('#line').fill('Harbor ready');guest.locator('#chatForm button').click();host.wait_for_function("document.querySelector('#messages').textContent.includes('Harbor ready')")
 guest.locator('#closeChat').click()
 result=host.evaluate('''async(pin)=>{
 const sockets=[],open=(credential,name)=>new Promise(resolve=>{let w=new WebSocket('ws://127.0.0.1:31984/room');w.onopen=()=>w.send('JOIN '+credential);w.onmessage=e=>{if(e.data.startsWith('= ')){w.send(JSON.stringify({t:'hello',n:name,g:1}));sockets.push(w);resolve('joined')}else if(e.data.startsWith('! '))resolve(e.data.slice(2));};});
 let bad=await open('000000','bad'),joined=[];for(let i=0;i<4;i++)joined.push(await open(pin,'Friend '+(i+1)));let full=await open(pin,'overflow');window.peers=sockets;return {bad,joined,full};
 }''',pin)
 print(result,flush=True);assert result['bad']=='Incorrect room code' and result['joined']==['joined']*4 and result['full']=='Room is full'
 host.wait_for_function("document.querySelectorAll('#roster .player').length===6")
 host.locator('#start').click();guest.locator('#hud').wait_for(state='visible')
 guest.locator('#fire').click();guest.wait_for_function("Number(document.querySelector('#ammo').textContent)<30")
 host.locator('#board').click();assert 'Guest' in host.locator('#dialogBody').text_content();assert 'Friend 4' in host.locator('#dialogBody').text_content();host.locator('#dialogBtns button').first.click()
 print('Six-player match start, synchronized guest shot, roster and chat PASS',flush=True)
 host.locator('#pause').click();host.locator('#dialogBtns button',has_text='Leave room').click();host.locator('#dialogBtns button',has_text='Leave').click();guest.wait_for_function("document.querySelector('#error').textContent.includes('Host')")
 print('Host teardown PASS',flush=True)
 host.locator('#quick').uncheck();host.locator('#host').click();host.locator('#code').wait_for();locked=host.locator('#code').inner_text()
 guest.locator('#refresh').click();guest.locator('#near',has_text='No open rooms').wait_for()
 guest.locator('#pin').fill(locked);guest.locator('#connect').click();guest.locator('.player',has_text='Guest').wait_for()
 pc=new_page();pc.goto('http://127.0.0.1:31984/#room='+locked)
 pc.locator('#name').fill('Desktop');pc.get_by_role('button',name='Join invited room').click()
 host.locator('.player',has_text='Desktop').wait_for()
 host.locator('#start').click();pc.locator('#hud').wait_for()
 pc.locator('#aimZone').click(position={'x':300,'y':150})
 pc.wait_for_function("document.pointerLockElement?.id==='aimZone'")
 pc.mouse.down(button='right');pc.wait_for_function("document.querySelector('#aim').classList.contains('sel')")
 pc.mouse.down();pc.wait_for_function("Number(document.querySelector('#ammo').textContent)<30")
 pc.mouse.up();pc.mouse.up(button='right');pc.wait_for_function("!document.querySelector('#aim').classList.contains('sel')")
 print('Browser invite, mouse capture, aim, fire and release PASS',flush=True)
 browser.close()
