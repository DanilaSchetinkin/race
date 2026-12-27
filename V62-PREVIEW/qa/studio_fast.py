import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:'+sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'studio';out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':1120,'height':650},device_scale_factor=1,accept_downloads=True)
 page.on('pageerror',lambda e:errors.append(str(e)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('console',console)
 for car in ('rx7','kaze','aoyama','s15'):
  page.goto(base+'/studio.html?car='+car,wait_until='domcontentloaded',timeout=240000)
  page.wait_for_function('document.body.dataset.ready==="1"',timeout=240000,polling=200)
  page.wait_for_timeout(300)
  for angle in ('front','rear','headlamp','wheel') if car=='rx7' else ('front',):
   page.locator('#'+angle).click(timeout=240000)
   with page.expect_download(timeout=240000) as download_info:page.locator('#save-shot').click(timeout=240000)
   download_info.value.save_as(out/(car+'_'+angle+'.png'))
   print(car,angle,flush=True)
 b.close()
 print('ERRORS',json.dumps(errors),flush=True);assert not errors,errors
