import os,sys,pathlib,json,time
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
out=pathlib.Path(__file__).parent
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
results={};errors=[];failed=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':800,'height':450},device_scale_factor=1)
 page.add_init_script('''(()=>{let q=[], id=0, time;window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=(time??performance.now())+dt;const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 page.on('console',lambda m:(errors.append(m.type+' '+m.text),print(m.type,m.text[:1200],flush=True)) if m.type in ('error','warning') else None)
 page.on('requestfailed',lambda r:failed.append(r.url+' '+str(r.failure)))
 page.goto(base+'/?perf=1&bloomQA=1',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('window.__v7Performance&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def status():return page.evaluate('window.__race()')
 def click(sel):page.evaluate('s=>document.querySelector(s).click()',sel)
 def opt(id,value):page.evaluate('([id,v])=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event("change",{bubbles:true}))}',[id,value])
 def choose(field,id):
  if status()[field]!=id:
   click('[data-map='+id+']' if field=='map' else '[data-id='+id+']')
   page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def frame(dt=16.667):
  return page.evaluate('dt=>{__stepFrame(dt);const p=__v7Performance();return {...p,geometryCount:p.geometry,textureCount:p.textures,planar:__roadReflection(),race:__race()}}',dt)
 def measure(label,dt=16.667):
  r=frame(dt);results[label]=r
  print(label, 'quality',r['quality'], 'draw',r['draw'], 'mem',r['geometryCount'],r['textureCount'],'capture',r['capture'],'planar',r['planar']['captures'],flush=True)
  (out/'wangan-verified-results.json').write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
  return r
 # On the stationary default garage, the full world is being rendered.
 measure('parking_garage_high',250)
 # Run Wangan high, medium, low with same car and stationary pose.
 choose('map','wangan');choose('car','rx7');opt('wangan-surface','wet')
 page.wait_for_timeout(300);click('#start-btn');frame(250)
 # High/Low exact audit dimensions, then visual proof at 960x540.
 measure('wangan_high_between_captures')
 measure('wangan_high_capture',250)
 opt('quality','low');frame(250);measure('wangan_low_between_captures');measure('wangan_low_capture',550)
 opt('quality','high');frame(250)
 page.set_viewport_size({'width':960,'height':540});page.wait_for_timeout(200)
 page.keyboard.press('Escape');click('#start-btn');frame(250)
 import base64
 outgame=out.parent/'game'
 img=page.evaluate("window.__nightQA.capture({useGrade:true})")
 (outgame/'verified_high_wangan.png').write_bytes(base64.b64decode(img.split(',',1)[1]))
 # First cockpit frame must have real central mirror, then rotate budget.
 page.keyboard.press('1');r=measure('first_cockpit_frame',250)
 assert r['capture']['granted']=='rear',r['capture']
 for i in range(5):measure('cockpit_budget_'+str(i),100)
 img=page.evaluate("window.__nightQA.capture({useGrade:true})")
 (outgame/'verified_cockpit.png').write_bytes(base64.b64decode(img.split(',',1)[1]))
 (out/'wangan-verified-results.json').write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
 print('ERRORS',errors,'FAILED',failed,flush=True);b.close()
