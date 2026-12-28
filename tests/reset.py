import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8132','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');c=b.new_context(viewport={'width':390,'height':780},service_workers='block',timezone_id='Asia/Shanghai')
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.route('https://**',lambda r:r.abort());g.goto('http://localhost:8132/');g.wait_for_timeout(400)
    for a in('100','50'):
      g.click('#addIn');g.click('#curs [data-v=THB]');g.fill('#amount',a);g.click('#save');g.wait_for_timeout(150)
    g.click('#openPay');g.fill('#haveT','999');g.click('#payF .main');g.wait_for_timeout(100)
    g.click('.it >> nth=0');g.click('#del');g.wait_for_timeout(100)
    g.click('#openSet');g.click('#wipe');print(g.inner_text('#wipeT'));g.click('#wipeNo');g.wait_for_timeout(50);print('cancel keeps',g.locator('.it').count())
    g.click('#wipe');g.screenshot(path='/tmp/w.png');g.click('#wipeYes');g.wait_for_timeout(300)
    f=lambda:(g.locator('.it').count(),g.inner_text('#big'),g.inner_text('#sLeft'),g.inner_text('#openPay'),g.is_visible('#toast'),g.inner_text('#say'))
    print('after',f());g.reload();g.wait_for_timeout(400);print('reload',f())
finally: srv.terminate()
