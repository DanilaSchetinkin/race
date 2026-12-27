"""Actual built game. Trusted touch and keyboard, actual reflection readback."""
import os,sys,pathlib,json,base64
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
mode=sys.argv[2];mobile=mode=='mobile';nohdr=mode=='fallback'
out=pathlib.Path(__file__).parent.parent/'game';out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[];results={};failed=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 context=b.new_context(viewport={'width':873,'height':393} if mobile else {'width':960,'height':540},device_scale_factor=3 if mobile else 1,is_mobile=mobile,has_touch=mobile,user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36' if mobile else None)
 page=context.new_page()
 page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
 if nohdr:page.add_init_script('''(()=>{const x=WebGL2RenderingContext.prototype.getExtension;WebGL2RenderingContext.prototype.getExtension=function(n){return n==='EXT_color_buffer_float'?null:x.call(this,n)}})()''')
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:4000],flush=True)
 page.on('console',console)
 page.on('requestfailed',lambda r:(failed.append(r.url+' '+str(r.failure)),print('FAILED',r.url,r.failure,flush=True)))
 cdp=context.new_cdp_session(page)
 page.goto(base+'/?reflectQA=1&bloomQA=1',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__roadReflection==="function"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def status():return page.evaluate('window.__race()')
 def stats():return page.evaluate('window.__roadReflection()')
 def step(dt=250):page.evaluate(f'window.__stepFrame({dt})')
 def tap(sel):page.locator(sel).tap(timeout=240000) if mobile else page.evaluate(f'document.querySelector({json.dumps(sel)}).click()')
 def choose(field,id):
  if status()[field]!=id:
   tap('[data-map='+id+']' if field=='map' else '[data-id='+id+']')
   page.wait_for_function(f'window.__race().{field}==="{id}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 def option(id,value):page.evaluate(f'''()=>{{const el=document.getElementById({json.dumps(id)});el.value={json.dumps(value)};el.dispatchEvent(new Event('change',{{bubbles:true}}));}}''')
 def snap(label,capture=False):
  page.screenshot(path=str(out/(mode+'_'+label+'.jpg')),type='jpeg',quality=95,scale='css',timeout=240000)
  r={'race':status(),'reflection':stats(),'bloom':page.evaluate('window.__nightBloom()'),'volume':page.evaluate('window.__nightVolume()'),'grade':page.evaluate('window.__nightGrade()'),'canvas':page.evaluate('[document.getElementById("game").width,document.getElementById("game").height]')}
  results[label]=r
  print(label,r['race']['map'],r['race']['speed'],r['reflection'],r['volume'],flush=True);assert r['volume']['active']>0 and r['volume']['passes']==3;assert r['grade']['map']==r['race']['map'] and r['grade']['additionalPasses']==0 and r['grade']['strength']==1
  if capture:
   img=page.evaluate('window.__roadReflectionImage()')
   assert img and img.startswith('data:image/png;base64,')
   (out/(mode+'_'+label+'_target.png')).write_bytes(base64.b64decode(img.split(',',1)[1]))
  return r
 if not mobile:option('quality','high' if mode=='high' else 'medium' if not nohdr else 'low')
 assert page.evaluate('document.getElementById("quality").value')==('low' if mobile or nohdr else 'high' if mode=='high' else 'medium')
 # Real parking and Touge entry points, no scene substitution.
 choose('map','parking');choose('car','s15');tap('#start-btn');step(250)
 r=snap('parking',False);assert r['bloom']['enabled'] and r['reflection']['captures']==0
 page.keyboard.press('Escape');choose('map','touge');option('rain','wet');tap('#start-btn');step(250);step(250)
 r=snap('touge_wet',True);assert r['bloom']['enabled'] and r['reflection']['active']>0 and r['race']['wet']
 # Real cockpit view, preserving the dashboard, steering and live mirror.
 page.keyboard.press('1');step(250)
 assert status()['cameraMode']==3
 r=snap('cockpit',False)
 assert r['race']['wet'] and r['grade']['map']=='touge'
 (out.parent/'qa'/(mode+'-results.json')).write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
 b.close();print('ERRORS',json.dumps(errors),flush=True);assert not [e for e in errors if 'GPU stall due to ReadPixels' not in e],errors;assert not failed,failed
