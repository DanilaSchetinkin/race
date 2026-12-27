import sys,json,pathlib,os
from playwright.sync_api import sync_playwright
port,mapid,car,quality,label=sys.argv[1:6];mode=sys.argv[6] if len(sys.argv)>6 else 'smoke';out=pathlib.Path(__file__).parent
errors=[];path=str(pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v61/runtime/chromium')).resolve());env=dict(os.environ,LD_LIBRARY_PATH=os.path.dirname(path))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=path,env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':1024,'height':576},device_scale_factor=1)
 page.add_init_script("""(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);
 let stats={calls:0,triangles:0,instances:0};
 for(const [name,countIndex,instIndex] of [['drawArrays',2,-1],['drawElements',1,-1],['drawArraysInstanced',2,3],['drawElementsInstanced',1,4]]){
  const proto=WebGL2RenderingContext.prototype,original=proto[name];
  proto[name]=function(...args){const n=args[countIndex],inst=instIndex<0?1:args[instIndex],tri=args[0]===4?n/3:args[0]===5||args[0]===6?Math.max(0,n-2):0;stats.calls++;stats.triangles+=tri*inst;stats.instances+=inst;return original.apply(this,args)};
 }
 window.__glFrame=()=>({...stats});window.__stepFrame=(dt=16.667)=>{stats={calls:0,triangles:0,instances:0};time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()""")
 def error(m):
  if m.type in ('error','warning'): errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('pageerror',lambda e: (errors.append('PAGE '+str(e)),print('PAGE',e,flush=True)))
 page.on('console',error)
 page.on('requestfailed',lambda r:print('FAILED REQUEST',r.url,r.failure,flush=True))
 page.goto('http://127.0.0.1:'+port+('/?practice=s15&perf=1' if mapid=='touge' else '/?perf=1'),wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race === "function"',timeout=240000,polling=250)
 assert page.evaluate('document.querySelector("#quality").value==="high"')
 ids=page.evaluate("Array.from(document.querySelectorAll('#car-list [data-id]'), e=>e.dataset.id)")
 assert ids==['aoyama','rx7','kaze','s15'],ids
 print('active roster',ids,flush=True)
 page.wait_for_function('!document.getElementById("start-btn").disabled',timeout=240000,polling=250)
 page.evaluate(f"if(window.__race().map!=={json.dumps(mapid)})document.querySelector('[data-map={mapid}]').click();")
 if page.evaluate('window.__race().car')!=car:
  page.evaluate(f"document.querySelector('[data-id={car}]').click();")
  page.wait_for_function(f'window.__race().car==={json.dumps(car)} && !document.getElementById("start-btn").disabled',timeout=240000,polling=250)
 page.evaluate(f"for (const [id,val] of [['quality',{json.dumps(quality)}],['rain',{json.dumps('wet' if mapid=='touge' else 'dry')}]]) {{const el=document.getElementById(id);el.value=val;el.dispatchEvent(new Event('change',{{bubbles:true}}));}} document.getElementById('start-btn').click();")
 assert page.evaluate('window.__race().touch.includes("hidden")')
 print('started',page.evaluate('window.__race().playing'),flush=True)
 page.evaluate('window.__stepFrame()');page.wait_for_timeout(300)
 metrics={}
 def snap(name):
  page.screenshot(path=str(out/(label+'_'+name+'.jpg')),type='jpeg',quality=95,timeout=240000)
  print(name,page.evaluate('window.__race()'),flush=True)
  metrics[name]=page.evaluate('window.__glFrame()')
 snap('spawn')
 if mode=='compare':
  page.keyboard.down('w')
  for i in range(10):page.evaluate('window.__stepFrame(250)')
  page.keyboard.up('w');snap('entry')
  page.keyboard.down('w');page.keyboard.down('a');page.keyboard.down('Space')
  for i in range(3):page.evaluate('window.__stepFrame(250)')
  page.keyboard.up('Space');page.keyboard.up('a');page.keyboard.up('w');snap('turn')
 elif mode!='perfonly':
  page.keyboard.press('1');page.evaluate('window.__stepFrame()');snap('cockpit')
  page.keyboard.down('a');page.evaluate('window.__stepFrame(250)');page.keyboard.up('a');snap('steer')
  page.keyboard.press('1');page.keyboard.down('w')
  for i in range(3):page.evaluate('window.__stepFrame(250)')
  page.keyboard.up('w');snap('drive')
 (out/(label+'_drawmetrics.json')).write_text(json.dumps(metrics,indent=2));
 perf=page.evaluate('typeof window.__dkPerf==="function"?window.__dkPerf():null');
 if perf:(out/(label+'_perfpanel.json')).write_text(json.dumps(perf,indent=2))
 print('errors',json.dumps(errors,ensure_ascii=False),flush=True);b.close();assert not errors,errors
