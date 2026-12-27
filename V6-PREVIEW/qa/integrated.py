"""Actual release entry point, fixed game clock and key events (no scene edits)."""
import json,os,pathlib,sys
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'game'
out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v6/runtime/chromium')).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[];results={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':1024,'height':576},device_scale_factor=1)
 page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('console',console)
 page.goto('http://127.0.0.1:'+port+'/',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race==="function"',timeout=240000,polling=200)
 assert page.evaluate("Array.from(document.querySelectorAll('#car-list [data-id]'), e=>e.dataset.id)")==['aoyama','rx7','kaze','s15']
 def choose(id,selector,field):
  if page.evaluate('window.__race().'+field)!=id:
   page.evaluate(f'document.querySelector("{selector}={id}]").click()')
  page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def snap(label):
  page.screenshot(path=str(out/(label+'.jpg')),type='jpeg',quality=95,timeout=240000)
  results[label]=page.evaluate('window.__race()')
  print(label,results[label]['car'],results[label]['map'],results[label]['speed'],results[label]['cameraMode'],flush=True)
 def begin(m,c,quality,wet,manual=False):
  if page.evaluate('window.__race().playing'):page.keyboard.press('Escape')
  choose(m,'[data-map','map');choose(c,'[data-id','car')
  page.evaluate(f'''()=>{{for (const [id,val] of [['quality','{quality}'],['rain','{'wet' if wet else 'dry'}']]){{const el=document.getElementById(id);el.value=val;el.dispatchEvent(new Event('change',{{bubbles:true}}));}} const trans=document.getElementById('manual');trans.value='{'manual' if manual else 'auto'}';trans.dispatchEvent(new Event('input',{{bubbles:true}}));document.getElementById('start-btn').click();}}''')
  page.evaluate('window.__stepFrame(250)')
  assert page.evaluate('window.__race().playing')
 for car in ('kaze','aoyama','rx7','s15'):
  begin('parking',car,'medium',False,manual=(car=='s15'))
  page.keyboard.press('1');page.evaluate('window.__stepFrame(250)')
  assert page.evaluate('window.__race().cameraMode===3')
  snap(car+'_parking_cockpit')
  page.keyboard.down('w');page.keyboard.down('a');page.evaluate('window.__stepFrame(250)');page.keyboard.up('a');page.keyboard.up('w')
  assert page.evaluate('window.__race().speed>0')
  if car=='s15':
   page.keyboard.press('e');page.evaluate('window.__stepFrame(250)')
   assert page.evaluate('window.__race().gear===2')
   snap('s15_manual_shift')
   page.keyboard.down('Space')
   for _ in range(3):page.evaluate('window.__stepFrame(130)')
   assert page.evaluate('window.__race().rearLocked')
   snap('s15_handbrake');page.keyboard.up('Space')
 begin('wangan','rx7','medium',False)
 page.keyboard.down('w');page.evaluate('window.__stepFrame(250)');page.keyboard.up('w')
 snap('rx7_wangan_drive')
 begin('touge','s15','medium',True)
 page.keyboard.press('1');page.evaluate('window.__stepFrame(250)');snap('s15_touge_wet_cockpit')
 begin('parking','kaze','low',False)
 snap('parking_return_low')
 assert page.evaluate('window.__race().wet===false&&window.__race().speed===0')
 (out.parent/'qa/integrated.json').write_text(json.dumps({'results':results,'errors':errors},indent=2,ensure_ascii=False))
 b.close();print('ERRORS',json.dumps(errors),flush=True);assert not errors,errors
