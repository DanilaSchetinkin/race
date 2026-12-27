"""Simulate WebGL2 without float render targets, old AbortSignal and iOS audio prefix."""
import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'game'
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v61/runtime/chromium')).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[];warnings=[];results={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 context=b.new_context(viewport={'width':844,'height':390},screen={'width':844,'height':390},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1')
 page=context.new_page()
 page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length};
  const gl=WebGL2RenderingContext.prototype,ext=gl.getExtension;
  gl.getExtension=function(name){return String(name).toLowerCase()==='ext_color_buffer_float'?null:ext.call(this,name)};
  const list=gl.getSupportedExtensions;gl.getSupportedExtensions=function(){return (list.call(this)||[]).filter(s=>s.toLowerCase()!=='ext_color_buffer_float')};
  Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true});
  if(window.AudioContext){window.webkitAudioContext=window.AudioContext;Object.defineProperty(window,'AudioContext',{value:undefined,configurable:true});}
 })()''')
 page.on('pageerror',lambda e: (errors.append('PAGE '+str(e)),print('PAGE',e,flush=True)))
 def onconsole(m):
  if m.type in ('error','warning'):warnings.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('console',onconsole)
 page.goto('http://127.0.0.1:'+port+'/',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('typeof window.__race==="function"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=200)
 assert page.evaluate('document.getElementById("quality").value==="low"')
 page.locator('#start-btn').tap(timeout=240000)
 page.evaluate('window.__stepFrame(250)')
 assert page.evaluate('window.__race().playing')
 page.screenshot(path=str(out/'iphone_ldr_fallback.jpg'),type='jpeg',quality=92,scale='css',timeout=240000)
 results['fallback']=page.evaluate('''()=>{const c=document.querySelector('#game'),gl=c.getContext('webgl2');return {webgl2:!!gl,hdr:!!gl.getExtension('EXT_color_buffer_float'),size:[c.width,c.height],race:window.__race(),glError:gl.getError(),timeout:typeof AbortSignal.timeout,webkitAudio:typeof window.webkitAudioContext}}''')
 assert results['fallback']['webgl2'] and not results['fallback']['hdr'] and not results['fallback']['glError'],results['fallback']
 print('LDR_FALLBACK_OK',results['fallback']['size'],flush=True)
 cdp=context.new_cdp_session(page)
 r=page.locator('[data-touch=gas]').bounding_box()
 cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':r['x']+r['width']/2,'y':r['y']+r['height']/2,'id':1}]})
 page.evaluate('window.__stepFrame(250)')
 assert page.evaluate('window.__race().speed>0')
 # Intentionally simulate a WebGL context reset, while gas was held.
 supported=page.evaluate('''()=>{window.__loseTest=document.querySelector('#game').getContext('webgl2').getExtension('WEBGL_lose_context');if(!window.__loseTest)return false;window.__loseTest.loseContext();return true}''')
 if supported:
  page.wait_for_function('document.querySelector(".context-notice")&&!document.querySelector(".context-notice").hidden',timeout=30000,polling=100)
  assert page.evaluate("document.querySelectorAll('#touch .active').length===0")
  cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  page.wait_for_timeout(1000)
  page.evaluate('window.__loseTest.restoreContext()')
  page.wait_for_function('document.querySelector(".context-notice").hidden',timeout=30000,polling=100)
  page.evaluate('window.__stepFrame(250)')
  page.screenshot(path=str(out/'iphone_after_context_restore.jpg'),type='jpeg',quality=92,scale='css',timeout=240000)
  results['restore']=page.evaluate('''()=>({race:window.__race(),glError:document.querySelector('#game').getContext('webgl2').getError(),active:document.querySelectorAll('#touch .active').length})''')
  assert results['restore']['race']['playing'] and results['restore']['active']==0 and results['restore']['glError']==0,results['restore']
  print('CONTEXT_RESTORE_OK',flush=True)
 else: print('CONTEXT_RESET_TEST_UNAVAILABLE',flush=True)
 (out.parent/'qa/mobile-fallback-results.json').write_text(json.dumps({'results':results,'errors':errors,'console':warnings},indent=2))
 b.close();print('PAGE_ERRORS',json.dumps(errors),flush=True);assert not errors,errors
