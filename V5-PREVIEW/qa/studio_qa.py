import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent.parent/'studio'
out.mkdir(exist_ok=True)
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v5/runtime/chromium')).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent));errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':1024,'height':650},device_scale_factor=1,accept_downloads=True)
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGE',e,flush=True)))
 def console(m):
  if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
 page.on('console',console)
 page.goto('http://127.0.0.1:'+port+'/studio.html?car=rx7',wait_until='domcontentloaded',timeout=240000)
 page.wait_for_function('document.body.dataset.ready==="1"',timeout=240000,polling=200)
 assert page.evaluate("Array.from(document.querySelectorAll('#car option'),e=>e.value)")==['aoyama','rx7','kaze','s15']
 for id in ('front','wheel','console'):
  page.locator('#'+id).click(timeout=240000)
  page.screenshot(path=str(out/('rx7_'+id+'.jpg')),type='jpeg',quality=92,timeout=240000)
  print(id,flush=True)
 page.locator('#light').click(timeout=240000);page.locator('#rear').click(timeout=240000)
 page.screenshot(path=str(out/'rx7_night_rear.jpg'),type='jpeg',quality=92,timeout=240000)
 with page.expect_download(timeout=240000) as download_info:
  page.locator('#save-shot').click(timeout=240000)
 download=download_info.value;assert download.suggested_filename=='DriftKing-V5-rx7-rear.png'
 download.save_as(out/'rx7_night_render.png')
 print('download',download.suggested_filename,flush=True)
 b.close()
 print('ERRORS',json.dumps(errors),flush=True);assert not errors,errors
