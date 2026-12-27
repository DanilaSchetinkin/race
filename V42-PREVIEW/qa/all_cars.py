import os,sys,pathlib,json
from playwright.sync_api import sync_playwright
port=sys.argv[1]
out=pathlib.Path(__file__).parent
exe=pathlib.Path(os.environ.get('CHROMIUM_PATH','../../visual_browser_v42/runtime/chromium')).resolve()
env=dict(os.environ,LD_LIBRARY_PATH=str(exe.parent))
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(exe),env=env,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-gpu-sandbox'])
    page=browser.new_page(viewport={'width':1024,'height':576},device_scale_factor=1)
    page.add_init_script('''(()=>{let q=[], id=0, time=0; window.requestAnimationFrame=(fn)=>{q.push([++id,fn]);return id}; window.cancelAnimationFrame=(i)=>q=q.filter(x=>x[0]!==i);window.__stepFrame=(dt=16.667)=>{time=Math.max(time+dt,performance.now());const a=q;q=[];for(const [,f]of a)f(time);return a.length}})()''')
    page.on('pageerror',lambda e: (errors.append('PAGE '+str(e)),print('PAGE',e,flush=True)))
    def error(m):
        if m.type in ('error','warning'):errors.append(m.type+' '+m.text);print(m.type,m.text[:2000],flush=True)
    page.on('console',error)
    page.goto('http://127.0.0.1:'+port+'/',wait_until='domcontentloaded',timeout=240000)
    page.wait_for_function('typeof window.__race==="function"',timeout=240000,polling=250)
    cars=page.evaluate("Array.from(document.querySelectorAll('#car-list [data-id]'), e=>e.dataset.id)")
    assert cars==['aoyama','rx7','kaze','s15'],cars
    results={}
    for car in ('kaze','aoyama','rx7','s15'):
        if page.evaluate('window.__race().playing'):page.keyboard.press('Escape')
        page.wait_for_function('!document.getElementById("start-btn").disabled',timeout=240000,polling=250)
        if page.evaluate('window.__race().car')!=car:
            page.evaluate(f'document.querySelector("[data-id={car}]").click()')
            page.wait_for_function(f'window.__race().car==="{car}"&&!document.getElementById("start-btn").disabled',timeout=240000,polling=250)
        page.evaluate('''() => {for (const [id,val] of [['quality','medium'],['rain','dry']]){const e=document.getElementById(id);e.value=val;e.dispatchEvent(new Event('change',{bubbles:true}));} document.getElementById('start-btn').click();}''')
        page.evaluate('window.__stepFrame()')
        page.keyboard.press('1');page.evaluate('window.__stepFrame()')
        assert page.evaluate('window.__race().playing && window.__race().cameraMode===3')
        print('CAR',car,'neutral',flush=True)
        page.screenshot(path=str(out/f'{car}_neutral.jpg'),type='jpeg',quality=95,timeout=240000)
        results[car]={'neutral':page.evaluate('window.__race()')}
        page.keyboard.down('w');page.keyboard.down('a')
        for _ in range(4):page.evaluate('window.__stepFrame(250)')
        page.keyboard.up('a')
        page.screenshot(path=str(out/f'{car}_left.jpg'),type='jpeg',quality=95,timeout=240000)
        results[car]['left']=page.evaluate('window.__race()')
        page.keyboard.down('d')
        for _ in range(4):page.evaluate('window.__stepFrame(250)')
        page.keyboard.up('d');page.keyboard.up('w')
        page.screenshot(path=str(out/f'{car}_right.jpg'),type='jpeg',quality=95,timeout=240000)
        results[car]['right']=page.evaluate('window.__race()')
        print('CAR',car,'left/right speed',results[car]['left']['speed'],results[car]['right']['speed'],'errors',len(errors),flush=True)
    (out/'hands-qa.json').write_text(json.dumps({'results':results,'errors':errors},indent=2,ensure_ascii=False))
    browser.close()
    print('FINISHED',len(results),'errors',errors,flush=True)
    assert not errors,errors
