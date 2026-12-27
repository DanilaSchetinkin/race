import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1];mode=sys.argv[2];mobile=mode=='mobile'
out=pathlib.Path(__file__).parent.parent/'game';exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
results={};errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 c=b.new_context(viewport={'width':393,'height':873} if mobile else {'width':1366,'height':768},device_scale_factor=3 if mobile else 1,is_mobile=mobile,has_touch=mobile,user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36' if mobile else None)
 page=c.new_page();cdp=c.new_cdp_session(page)
 page.add_init_script('''(()=>{let q=[], id=0, time;window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id};window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=(time??performance.now())+dt;const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:errors.append(m.type+' '+m.text) if m.type in ('error','warning') else None)
 page.goto(base,wait_until='domcontentloaded',timeout=240000)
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
 if not mobile:
  opt('quality','low')
 choose('map','wangan');choose('car','rx7');step(250);snap('garage')
 click('[data-page=car-page]');snap('car')
 click('[data-page=options-page]');snap('settings')
 click('[data-page=race-page]');click('#start-btn');step(250);snap('race')
 if mobile:
  resize(844,390);snap('landscape_race')
  page.locator('[data-touch=garage]').tap();step(100);assert not status()['playing'];snap('landscape_garage')
  choose('map','touge');choose('car','s15');click('[data-mode=hairpins]');click('[data-page=car-page]');opt('manual','manual');click('[data-page=race-page]')
  resize(320,568);snap('small_garage');click('#start-btn');step(250);snap('small_manual_race')
  resize(568,320);snap('small_landscape_manual')
 else:
  page.keyboard.press('1');step(250);snap('cockpit')
  page.keyboard.press('Escape');step(250);resize(1024,600);snap('small_desktop_garage')
 (out.parent/'qa'/(mode+'-ui.json')).write_text(json.dumps({'results':results,'errors':errors},indent=2,ensure_ascii=False));print('ERRORS',errors,flush=True);b.close()
