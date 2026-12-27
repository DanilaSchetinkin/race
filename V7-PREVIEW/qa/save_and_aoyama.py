import os,pathlib,sys,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve();out=pathlib.Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':800,'height':450});errors=[]
 page.add_init_script('''localStorage.setItem("dk.career","{}");localStorage.setItem("dk.options",JSON.stringify({quality:"low"}));(()=>{let q=[],t;window.requestAnimationFrame=f=>(q.push(f),q.length);window.__step=()=>{t=(t??performance.now())+250;const a=q;q=[];for(const f of a)f(t)}})()''')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(base,wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('window.__race&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 assert page.locator('#wallet').inner_text()=='1200 кр.'
 page.evaluate('document.querySelector("[data-id=aoyama]").click()')
 page.wait_for_function('window.__race().car==="aoyama"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 page.evaluate('document.getElementById("start-btn").click();__step()')
 assert page.evaluate('__race().playing')
 page.screenshot(path=str(out.parent/'game'/'verified_aoyama.jpg'),type='jpeg',quality=93,timeout=240000)
 result={'errors':errors,'raceReady':True,'aoyamaPlaying':page.evaluate('__race().playing'),'car':page.evaluate('__race().car')}
 assert not errors,errors
 (out/'save-aoyama.json').write_text(json.dumps(result,indent=2));print(result,flush=True);b.close()
