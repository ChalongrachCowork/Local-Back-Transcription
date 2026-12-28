import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8142','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
U='http://localhost:8142/'
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',timezone_id='Asia/Shanghai',reduced_motion='reduce')
    c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json=[] if '/rates' in r.request.url else {'rate':5},headers={'access-control-allow-origin':'*'}))
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.on('console',lambda m:print('CSP',m.text) if 'Content Security' in m.text else 0);g.goto(U);g.wait_for_timeout(500)
    def add(a):g.click('#addIn');g.click('#curs [data-v=CNY]');g.fill('#amount',a);g.click('#save');g.wait_for_timeout(200)
    add('500')
    g.click('.tabs [data-p="2"]');g.wait_for_timeout(300);g.screenshot(path='/tmp/v0.png')
    g.click('#masc [data-v=cat]');g.click('#theme [data-v=dark]');g.wait_for_timeout(100);g.screenshot(path='/tmp/v1.png')
    print(g.inner_text('#infN'),g.inner_text('#infW'),'| bg',g.evaluate("getComputedStyle(document.body).backgroundColor"),'scroll',g.evaluate('document.documentElement.scrollWidth'))
    g.reload();g.wait_for_timeout(500);print('kept:',g.evaluate("[document.documentElement.dataset.theme,localStorage.prefs]"));g.screenshot(path='/tmp/v2.png')
    items=lambda:(g.locator('.it').count(),g.inner_text('#sIn'),g.inner_text('#warnT') if g.is_visible('#warn') else '-')
    # 1) main db wiped, copy survives
    g.evaluate("new Promise(r=>{const q=indexedDB.open('money');q.onsuccess=()=>{const t=q.result.transaction(['items','meta'],'readwrite');t.objectStore('items').clear();t.objectStore('meta').clear();t.oncomplete=r}})");g.reload();g.wait_for_timeout(500);print('main db emptied ->',items());g.reload();g.wait_for_timeout(500);print('next open ->',items())
    # 2) db connection dies in background, then save
    g.add_init_script("{const o=indexedDB.open.bind(indexedDB);indexedDB.open=(...a)=>{const r=o(...a);r.addEventListener('success',()=>window.__db=r.result);return r}}");g.reload();g.wait_for_timeout(500);g.evaluate("window.__db.close()");add('100');print('connection dropped, then save ->',items());g.reload();g.wait_for_timeout(500);print('reload ->',items())
    # 3) db cannot open at all
    h=c.new_page();h.add_init_script("indexedDB.open=()=>{throw Error('x')}");h.goto(U);h.wait_for_timeout(1800);print('db broken ->',h.locator('.it').count(),h.inner_text('#warnT'));h.close();g.reload();g.wait_for_timeout(500);print('after broken session data intact ->',items())
    # 4) reset stays reset
    g.click('#openSet');g.click('#wipe');g.click('#wipeYes');g.wait_for_timeout(300);g.reload();g.wait_for_timeout(500);print('reset then reopen ->',items())
    o=Image.new('RGB',(1170,844));[o.paste(Image.open(f'/tmp/v{i}.png').convert('RGB').resize((390,844)),(390*i,0)) for i in range(3)];o.save('/tmp/v.png')
finally: srv.terminate()
