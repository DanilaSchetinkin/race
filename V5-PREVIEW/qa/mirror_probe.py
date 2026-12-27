import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v5/runtime/chromium')).resolve()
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
 for car in ('kaze','s15'):
  if page.evaluate('window.__race().playing'):page.keyboard.press('Escape')
  if page.evaluate('window.__race().car')!=car:page.evaluate(f'document.querySelector("[data-id={car}]").click()')
  page.wait_for_function(f'window.__race().car==="{car}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
  page.evaluate('''() => {let e=document.getElementById('quality');e.value='medium';e.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('start-btn').click();}''')
  page.evaluate('window.__stepFrame(250)');page.keyboard.press('1');page.evaluate('window.__stepFrame(250)')
  page.screenshot(path=str(out/(car+'_live_mirror.jpg')),type='jpeg',quality=95,timeout=240000)
  results[car]=page.evaluate('window.__race()')
  print(car,'cockpit',flush=True)
  page.keyboard.down('w');page.evaluate('window.__stepFrame(250)');page.keyboard.up('w')
  page.screenshot(path=str(out/(car+'_live_mirror_drive.jpg')),type='jpeg',quality=95,timeout=240000)
  print(car,'drive',page.evaluate('window.__race().speed'),flush=True)
 b.close()
 print('ERRORS',json.dumps(errors),flush=True);assert not errors,errors
