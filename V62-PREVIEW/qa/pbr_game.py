"""Actual built game and studio with real WebGL, not composited renders."""
import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'game';out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[];results={};loaded=set()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':1120,'height':660},device_scale_factor=1,accept_downloads=True)
 page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:3500],flush=True)
 page.on('console',console)
 page.on('response',lambda r:loaded.add(r.url.split('/')[-1]) if r.status==200 and '/pbr-v62/' in r.url else None)
 page.goto(base+'/',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race==="function"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def choose(id,selector,field):
  if page.evaluate('window.__race().'+field)!=id:page.evaluate(f'document.querySelector("{selector}={id}]").click()')
  page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def begin(m,c,wet):
  if page.evaluate('window.__race().playing'):page.keyboard.press('Escape')
  choose(m,'[data-map','map');choose(c,'[data-id','car')
  page.evaluate(f'''()=>{{for (const [id,val] of [['quality','high'],['rain','{'wet' if wet else 'dry'}']]){{const el=document.getElementById(id);el.value=val;el.dispatchEvent(new Event('change',{{bubbles:true}}));}} document.getElementById('start-btn').click();}}''')
  page.wait_for_timeout(800);page.evaluate('window.__stepFrame(250)')
  assert page.evaluate('window.__race().playing')
 def snap(label):
  page.evaluate('window.__stepFrame(150)')
  page.screenshot(path=str(out/(label+'.jpg')),type='jpeg',quality=95,timeout=240000)
  results[label]=page.evaluate('window.__race()')
  print(label,results[label]['car'],results[label]['map'],results[label]['speed'],flush=True)
 for m,c,wet in [('parking','rx7',False),('wangan','rx7',False),('touge','rx7',False),('touge','s15',True)]:
  begin(m,c,wet)
  snap(m+'_'+c+('_wet' if wet else '_dry'))
  page.keyboard.down('w')
  for _ in range(5):page.evaluate('window.__stepFrame(250)')
  page.keyboard.up('w')
  snap(m+'_'+c+'_drive'+('_wet' if wet else '_dry'))
  assert page.evaluate('window.__race().speed>0')
  page.keyboard.press('1');snap(m+'_'+c+'_cockpit'+('_wet' if wet else '_dry'))
 assert {'road-wear.png','clearcoat-micro.png'}<=loaded,loaded
 print('loaded packed maps',loaded,flush=True)
 # Separate normal studio page (no fixed RAF) for all 4 cars.
 page.close();page=b.new_page(viewport={'width':1280,'height':720},device_scale_factor=1,accept_downloads=True)
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)));page.on('console',console)
 for car in ('rx7','kaze','aoyama','s15'):
  page.goto(base+'/studio.html?car='+car,wait_until='domcontentloaded',timeout=240000)
  page.wait_for_function('document.body.dataset.ready==="1"',timeout=240000,polling=200)
  page.wait_for_timeout(600)
  for angle in ('front','rear','headlamp','wheel') if car=='rx7' else ('front','rear'):
   page.locator('#'+angle).click(timeout=240000)
   page.wait_for_timeout(250)
   with page.expect_download(timeout=240000) as download_info:page.locator('#save-shot').click(timeout=240000)
   download_info.value.save_as(out/(car+'_'+angle+'.png'))
   print('studio',car,angle,flush=True)
 (out.parent/'qa/pbr-game-results.json').write_text(json.dumps({'results':results,'errors':errors,'loaded':sorted(loaded)},indent=2,ensure_ascii=False))
 b.close();print('ERRORS',json.dumps(errors),flush=True);assert not errors,errors
