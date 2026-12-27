import os,sys,pathlib,base64,json
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
out=pathlib.Path(__file__).parent.parent/'game'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':480,'height':270}); errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 page.goto('http://127.0.0.1:'+sys.argv[1]+'/V65-PREVIEW/qa/occlusion.html')
 page.wait_for_function('window.ready===true',timeout=120000)
 def save(name,block,enabled):
  url=page.evaluate('([block,enabled])=>capture(block,enabled)',[block,enabled])
  file=out/(name+'.png');file.write_bytes(base64.b64decode(url.split(',',1)[1]));return np.asarray(Image.open(file).convert('RGB')).astype(float)
 clear_on=save('test_clear_on',False,True);clear_off=save('test_clear_off',False,False)
 block_on=save('test_block_on',True,True);block_off=save('test_block_off',True,False)
 clear_delta=(clear_on-clear_off).mean(axis=2);block_delta=(block_on-block_off).mean(axis=2)
 center=np.s_[115:155,225:255]
 result={'beam_center_delta':float(clear_delta[center].mean()),'occluded_center_delta':float(block_delta[center].mean()),'clear_peak':float(clear_delta.max()),'errors':errors}
 print(result);(out.parent/'qa'/'occlusion.json').write_text(json.dumps(result,indent=2))
 assert result['beam_center_delta']>5 and abs(result['occluded_center_delta'])<1.5 and not errors
 b.close()
