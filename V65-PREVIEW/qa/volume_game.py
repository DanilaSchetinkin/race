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
  r={'race':status(),'reflection':stats(),'bloom':page.evaluate('window.__nightBloom()'),'volume':page.evaluate('window.__nightVolume()'),'canvas':page.evaluate('[document.getElementById("game").width,document.getElementById("game").height]')}
  results[label]=r
  print(label,r['race']['map'],r['race']['speed'],r['reflection'],r['volume'],flush=True);assert r['volume']['active']>0 and r['volume']['passes']==3
  if capture:
   img=page.evaluate('window.__roadReflectionImage()')
   assert img and img.startswith('data:image/png;base64,')
   (out/(mode+'_'+label+'_target.png')).write_bytes(base64.b64decode(img.split(',',1)[1]))
  return r
 if not mobile:option('quality','high' if mode=='high' else 'medium' if not nohdr else 'low')
 assert page.evaluate('document.getElementById("quality").value')==('low' if mobile or nohdr else 'high' if mode=='high' else 'medium')
 choose('map','wangan');choose('car','rx7')
 assert page.evaluate('!document.getElementById("wangan-weather").hidden')
 if mode=='dry':option('wangan-surface','dry')
 # Let original scan textures resolve before the first controlled rendered frame.
 page.wait_for_timeout(500);tap('#start-btn');step(250)
 assert status()['playing']
 if mode=='dry':
  r=snap('dry');assert r['reflection']['captures']==0 and r['reflection']['active']==0
 else:
  r=snap('wet',True)
  assert r['volume']['sourceCount']==42 and r['volume']['active']>0
  assert r['bloom']['enabled']==(not nohdr)
  if mobile:assert r['bloom']['passes']==4 and max(r['bloom']['width'],r['bloom']['height'])<=192
  elif not nohdr:assert r['bloom']['passes']==6
  assert r['reflection']['captures']>=1 and r['reflection']['active']>0 and r['reflection']['wetness']>.8
  assert r['race']['wet']==False  # visual only: physics untouched
  if mobile:
   assert r['reflection']['width']<=192 and r['reflection']['height']<=192
   assert r['canvas'][0]*r['canvas'][1]<=450000
   assert max(r['volume']['width'],r['volume']['height'])<=256 and r['volume']['shadowSamples']==0
   points=[]
   for i,name in enumerate(('gas','left')):
    box=page.locator('[data-touch='+name+']').bounding_box();points.append({'x':box['x']+box['width']/2,'y':box['y']+box['height']/2,'id':i+1})
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':points});step(250)
   assert status()['speed']>0;snap('multitouch')
   b2=page.locator('[data-touch=handbrake]').bounding_box();points.append({'x':b2['x']+b2['width']/2,'y':b2['y']+b2['height']/2,'id':3});cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':points});step(250);assert status()['rearLocked']
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});step(250)
   assert page.evaluate('document.querySelectorAll("#touch .active").length===0')
   # Portrait rotation maintains budget; target resized by aspect.
   page.set_viewport_size({'width':393,'height':873})
   cdp.send('Emulation.setDeviceMetricsOverride',{'width':393,'height':873,'deviceScaleFactor':3,'mobile':True,'screenWidth':393,'screenHeight':873,'screenOrientation':{'type':'portraitPrimary','angle':0}})
   page.wait_for_function('innerWidth===393&&innerHeight===873',timeout=240000,polling=100);page.wait_for_timeout(200)
   for _ in range(4):
    step(250)
    if stats()['height']>stats()['width']:break
   rr=snap('portrait',True)
   assert rr['reflection']['height']<=192 and rr['reflection']['height']>rr['reflection']['width']
   assert rr['volume']['height']==256 and rr['volume']['height']>rr['volume']['width']
  elif mode=='high':
   def capture(label,options):
    img=page.evaluate("opts=>window.__nightQA.capture(opts)",options)
    assert img.startswith('data:image/png;base64,')
    (out/(mode+'_'+label+'.png')).write_bytes(base64.b64decode(img.split(',',1)[1]))
    print(label,flush=True)
   capture('volume_on',{'useVolume':True})
   capture('volume_off',{'useVolume':False})
   lamps=page.evaluate('window.__nightQA.lamps()')
   cx,cy,cz=status()['cam']
   print('cam',cx,cy,cz, 'lamps',lamps,flush=True)
   results['lamps']=lamps
   # View one actual nearby roadside fixture, framed along the street.
   lamp=min((l for l in lamps if l['origin'][2]>cz+10),key=lambda l:(l['origin'][0]-cx)**2+(l['origin'][2]-cz)**2)
   x,y,z=lamp['origin'];ax,ay,az=lamp['aim']
   # Look at the middle of the light volume, from a road-level viewpoint
   # offset along the street. Scene remains the real Wangan game.
   dx,dz=cx-x,cz-z
   dist=max(1,(dx*dx+dz*dz)**.5)
   eye=[x+dx*18/dist,ay+2.1,z+dz*18/dist]
   target=[ax,(y+ay)*.5,az]
   capture('lamp_on',{'eye':eye,'target':target,'useVolume':True})
   capture('lamp_off',{'eye':eye,'target':target,'useVolume':False})
  elif not nohdr and mode!='high':
   page.keyboard.down('w');step(250);page.keyboard.up('w');snap('drive',True)
   assert status()['speed']>0
   # Switch to Touge wet, verify different grade and capture. No changes to
   # user rain handling, career records or the existing driving input.
   page.keyboard.press('Escape');choose('map','touge');choose('car','s15');option('rain','wet')
   tap('#start-btn');step(250);step(250);rr=snap('touge_wet',True)
   assert rr['race']['wet'] and rr['reflection']['active']>0 and rr['reflection']['captures']>=2
 (out.parent/'qa'/(mode+'-results.json')).write_text(json.dumps({'results':results,'errors':errors,'failed':failed},indent=2,ensure_ascii=False))
 b.close();print('ERRORS',json.dumps(errors),flush=True)
 assert not [e for e in errors if 'GPU stall due to ReadPixels' not in e and not(nohdr and 'EXT_color_buffer_float' in e)],errors
 assert not failed,failed
