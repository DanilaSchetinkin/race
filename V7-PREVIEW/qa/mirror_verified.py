import os,pathlib,sys,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve();out=pathlib.Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':800,'height':450});errors=[]
 page.add_init_script('''localStorage.setItem("dk.options",JSON.stringify({quality:"low"}));(()=>{let q=[],t;window.requestAnimationFrame=f=>(q.push(f),q.length);window.__step=()=>{t=(t??performance.now())+250;const a=q;q=[];for(const f of a)f(t)}})()''')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(base+'/?practice=s15',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('window.__race&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 page.evaluate('document.getElementById("rain").value="wet";document.getElementById("start-btn").click();__step()')
 page.keyboard.press('1');page.evaluate('__step()')
 r=page.evaluate('({race:__race(),perf:__v7Performance()})')
 assert r['race']['cameraMode']==3 and r['perf']['capture']['granted']=='rear',r
 page.screenshot(path=str(out.parent/'game'/'verified_s15_mirror.jpg'),type='jpeg',quality=93,timeout=240000)
 assert not errors,errors;(out/'mirror-verified.json').write_text(json.dumps({'result':r,'errors':errors},indent=2));print(r['perf'],flush=True);b.close()
