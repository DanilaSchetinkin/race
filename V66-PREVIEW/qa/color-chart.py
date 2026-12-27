import os,sys,pathlib,base64,json
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
exe=pathlib.Path(os.environ['CHROMIUM_PATH']).resolve()
out=pathlib.Path(__file__).parent.parent/'game'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=str(exe),env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent)),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
 page=b.new_page(viewport={'width':704,'height':100});errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 page.goto('http://127.0.0.1:'+sys.argv[1]+'/V66-PREVIEW/qa/color-chart.html');page.wait_for_function('window.ready===true',timeout=120000)
 report={}
 for m,s in [('wangan',0),('wangan',1),('touge',1),('parking',1)]:
  tag=m+'_'+str(s)
  data=page.evaluate('([map,s])=>capture(map,s)',[m,s])
  f=out/('chart_'+tag+'.png');f.write_bytes(base64.b64decode(data['image'].split(',',1)[1]))
  img=np.asarray(Image.open(f).convert('RGB')).astype(float)
  observed=np.array([img[50,32+i*64] for i in range(11)])
  expected=np.asarray(data['expected'])*255
  max_error=float(np.abs(observed-expected).max());assert max_error<1.6,(tag,max_error)
  report[tag]={'max_error':max_error,'observed':observed.tolist(),'expected':expected.tolist()}
 report['errors']=errors;assert not errors,errors
 (out.parent/'qa'/'color-chart.json').write_text(json.dumps(report,indent=2));print({k:v.get('max_error') if isinstance(v,dict) else v for k,v in report.items()})
 b.close()
