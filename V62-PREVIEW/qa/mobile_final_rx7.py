"""Actual mobile Chromium rendering and trusted CDP touch, no keyboard input."""
import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'game'/'final'
out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v61/runtime/chromium')).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[];results={};failures=[]
UA='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 context=b.new_context(viewport={'width':393,'height':873},screen={'width':393,'height':873},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent=UA)
 page=context.new_page()
 page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('console',console)
 page.on('requestfailed',lambda r:(failures.append(r.url+' '+str(r.failure)),print('REQUEST',r.url,r.failure,flush=True)))
 cdp=context.new_cdp_session(page)
 page.goto('http://127.0.0.1:'+port+'/',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race==="function"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 assert page.evaluate('navigator.maxTouchPoints>0 && matchMedia("(pointer:coarse)").matches')
 assert page.evaluate('document.getElementById("quality").value==="low"'),page.evaluate('document.getElementById("quality").value')
 def status():return page.evaluate('window.__race()')
 def snap(label):
  page.screenshot(path=str(out/(label+'.jpg')),type='jpeg',quality=92,scale='css',timeout=240000)
  data=page.evaluate('''()=>{const c=document.querySelector('#game'),r=c.getBoundingClientRect();return {w:innerWidth,h:innerHeight,dpr:devicePixelRatio,canvas:[c.width,c.height],css:[r.width,r.height],quality:document.querySelector('#quality').value,active:Array.from(document.querySelectorAll('#touch [data-touch].active'),e=>e.dataset.touch),race:window.__race()}}''')
  results[label]=data
  print(label,data['w'],data['h'],data['quality'],data['canvas'],data['active'],data['race']['speed'],flush=True)
  return data
 def tap(selector):
  page.locator(selector).tap(timeout=240000)
 def choose(field,id):
  if status()[field]!=id:
   sel='[data-map='+id+']' if field=='map' else '[data-id='+id+']'
   tap(sel)
   page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def begin(mapid,car,sector=False,manual=False):
  if status()['playing']:tap('[data-touch=garage]')
  choose('map',mapid);choose('car',car)
  if sector:tap('[data-mode=hairpins]')
  if manual:
   tap('[data-page=car-page]');page.locator('#manual').select_option('manual');tap('[data-page=race-page]')
  if mapid=='touge':page.locator('#rain').select_option('wet')
  tap('#start-btn');page.evaluate('window.__stepFrame(250)')
  assert status()['playing'] and 'hidden' not in status()['touch'],status()
 def coordinates(name,id):
  r=page.locator('[data-touch='+name+']').bounding_box();assert r
  x,y=r['x']+r['width']/2,r['y']+r['height']/2
  assert 0<x<page.evaluate('innerWidth') and 0<y<page.evaluate('innerHeight'),(name,r)
  assert page.evaluate(f'document.elementFromPoint({x},{y}).closest("[data-touch]")?.dataset.touch')==name,(name,r)
  return {'x':x,'y':y,'id':id}
 def hold(*names):
  points=[coordinates(name,i+1) for i,name in enumerate(names)]
  cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':points})
  page.evaluate('window.__stepFrame(250)')
  active=page.evaluate("Array.from(document.querySelectorAll('#touch [data-touch].active'),e=>e.dataset.touch)")
  assert all(name in active for name in names),(names,active)
  return points
 def release():
  cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  page.evaluate('window.__stepFrame(250)')
  assert page.evaluate("document.querySelectorAll('#touch [data-touch].active').length===0")
  assert status()['throttle']<1 # smoothing may decay, don't require instant zero
 def rotate(width,height,orientation,angle):
  page.set_viewport_size({'width':width,'height':height})
  cdp.send('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,'deviceScaleFactor':3,'mobile':True,'screenWidth':width,'screenHeight':height,'screenOrientation':{'type':orientation,'angle':angle}})
  page.wait_for_function(f'innerWidth==={width}&&innerHeight==={height}',timeout=240000,polling=200)
  page.evaluate('window.__stepFrame(250)')
 # Final grille shader in the actual Android-emulated Wangan entry.
 rotate(873,393,'landscapePrimary',90)
 begin('wangan','rx7');hold('gas','left');snap('final_rx7_wangan');release()
 assert status()['speed']>0
 assert not errors,errors
 assert not failures,failures
 (pathlib.Path(__file__).parent/'mobile-final-rx7-results.json').write_text(json.dumps({'results':results,'errors':errors,'failedRequests':failures},indent=2,ensure_ascii=False))
 b.close();print('ERRORS',json.dumps(errors),flush=True)
