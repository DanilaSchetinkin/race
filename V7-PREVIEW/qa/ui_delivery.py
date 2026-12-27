import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1];mode='small';mobile=True
out=pathlib.Path(__file__).parent.parent/'game';exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
results={};errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 c=b.new_context(viewport={'width':320,'height':568},device_scale_factor=3 if mobile else 1,is_mobile=mobile,has_touch=mobile,user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36' if mobile else None)
 page=c.new_page();cdp=c.new_cdp_session(page)
 page.add_init_script('''(()=>{let q=[], id=0, time;window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id};window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=(time??performance.now())+dt;const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:errors.append(m.type+' '+m.text) if m.type in ('error','warning') else None)
 page.goto(base+'/?practice=s15',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race==="function"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def status():return page.evaluate('__race()')
 def step(dt=100):page.evaluate('dt=>__stepFrame(dt)',dt)
 def click(sel):page.evaluate('s=>document.querySelector(s).click()',sel)
 def opt(id,v):page.evaluate('([id,v])=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event("change",{bubbles:true}));e.dispatchEvent(new Event("input",{bubbles:true}))}',[id,v])
 def choose(field,id):
  if status()[field]!=id:
   click('[data-map='+id+']' if field=='map' else '[data-id='+id+']')
   page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def resize(w,h):
  page.set_viewport_size({'width':w,'height':h})
  if mobile:cdp.send('Emulation.setDeviceMetricsOverride',{'width':w,'height':h,'deviceScaleFactor':3,'mobile':True,'screenWidth':w,'screenHeight':h,'screenOrientation':{'type':'landscapePrimary' if w>h else 'portraitPrimary','angle':90 if w>h else 0}})
  page.wait_for_function(f'innerWidth==={w}&&innerHeight==={h}',timeout=240000);page.wait_for_timeout(200)
  step(250)
 def snap(label):
  page.screenshot(path=str(out/(mode+'_'+label+'.jpg')),type='jpeg',quality=93,scale='css',timeout=240000)
  data=page.evaluate('''()=>{const rect=(e)=>{if(!e||!e.checkVisibility())return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};const buttons=[...document.querySelectorAll('#touch button')].map(e=>({name:e.dataset.touch,rect:rect(e)})).filter(e=>e.rect);const huds=[...document.querySelectorAll('#hud .hud-top>.panel,#radar,#race-info,#drift-meter')].map(e=>({name:e.id||e.className,rect:rect(e)})).filter(e=>e.rect);const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));let overlaps=[];for(const a of buttons)for(const b of huds){let area=overlap(a.rect,b.rect);if(area>1)overlaps.push({a:a.name,b:b.name,area:Math.round(area)});}const pit=document.querySelector('.pit-scroll');return {viewport:[innerWidth,innerHeight],canvas:[document.querySelector('#game').width,document.querySelector('#game').height],start:rect(document.querySelector('#start-btn')),garage:rect(document.querySelector('.garage-card')),scroll:{client:pit.clientHeight,scroll:pit.scrollHeight},buttons,huds,overlaps,quality:document.getElementById('quality').value,info:__race()}}''')
  results[label]=data;print(mode,label,'viewport',data['viewport'],'scroll',data['scroll'],'overlap',data['overlaps'],flush=True)
 # Legitimate menu flow, real touch on each visible control.
 step(250);snap('garage')
 assert not status()['playing'] and status()['map']=='touge'
 page.locator('[data-page=car-page]').tap();opt('manual','manual')
 page.locator('[data-page=race-page]').tap()
 assert status()['mode']=='hairpins'
 page.locator('#start-btn').tap();step(250);snap('portrait')
 assert status()['playing']
 resize(568,320);snap('landscape')
 pairs=page.evaluate("""()=>{const btns=[...document.querySelectorAll('#touch button:not([hidden])')];let overlaps=[];for(let i=0;i<btns.length;i++)for(let j=i+1;j<btns.length;j++){let a=btns[i].getBoundingClientRect(),b=btns[j].getBoundingClientRect(),area=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));if(area>0)overlaps.push({a:btns[i].dataset.touch,b:btns[j].dataset.touch,area:Math.round(area)});}return overlaps}""")
 results['button_overlaps']=pairs;print('button overlaps',pairs,flush=True);assert not pairs and not results['landscape']['overlaps'],(pairs,results['landscape']['overlaps'])
 # Pause from real touch: preserve car pose across skipped simulation frames.
 page.locator('#pause-btn').tap();assert page.locator('#pause-menu').is_visible()
 before=status();step(250);step(250);after=status()
 assert all(before[k]==after[k] for k in ('x','y','z','yaw','speed','score','rpm'))
 snap('pause');page.locator('#pause-resume').tap();assert not page.locator('#pause-menu').is_visible()
 page.locator('[data-touch=gas]').tap();step(100)
 (out.parent/'qa'/(mode+'-ui.json')).write_text(json.dumps({'results':results,'errors':errors},indent=2,ensure_ascii=False));print('ERRORS',errors,flush=True);b.close()
