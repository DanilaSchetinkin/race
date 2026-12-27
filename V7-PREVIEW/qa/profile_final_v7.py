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
  (out/'profile-final-results.json').write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
  return r
 # On the stationary default garage, the full world is being rendered.
 measure('parking_garage_high',250)
 # Run Wangan high, medium, low with same car and stationary pose.
 choose('map','wangan');choose('car','rx7');opt('wangan-surface','wet')
 page.wait_for_timeout(300);click('#start-btn');frame(250)
 for quality in ('high','medium','low'):
  if quality!='high':
   opt('quality',quality);frame(250)
  measure('wangan_'+quality+'_between_captures')
  measure('wangan_'+quality+'_capture',550)

 # Return to high, real cockpit. Auxiliary mirror cameras add geometry.
 opt('quality','high');page.keyboard.press('1');frame(250)
 measure('wangan_high_cockpit_between_captures')
 measure('wangan_high_cockpit_capture',250)
 for i in range(5):measure('cockpit_budget_'+str(i),100)

 page.keyboard.press('Escape');choose('car','s15');choose('map','touge');opt('rain','wet');click('#start-btn');frame(250)
 for quality in ('high','low'):
  opt('quality',quality);frame(250)
  measure('touge_'+quality+'_between_captures')
  measure('touge_'+quality+'_capture',550)

 page.keyboard.press('Escape');choose('map','parking');click('#start-btn')
 for quality in ('high','low'):
  opt('quality',quality);frame(250)
  measure('parking_'+quality)

 # Remain in the low-quality garage, switch car repeatedly while seeing each
 # model. Compare actual GPU allocation counters, not JS heap estimate.
 page.keyboard.press('Escape')
 for i,car in enumerate(tuple(['s15','rx7','kaze']*7+['s15'])):
  choose('car',car);measure(f'car_switch_{i}_{car}',100)
 plateau=[results[k] for k in results if k.startswith('car_switch_') and k.endswith('_s15')]
 assert len(plateau)>=7
 assert max(x['geometryCount'] for x in plateau[1:])-min(x['geometryCount'] for x in plateau[1:])<=3,[(x['geometryCount'],x['textureCount']) for x in plateau]
 (out/'profile-final-results.json').write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
 print('ERRORS',errors,'FAILED',failed,flush=True);b.close()
