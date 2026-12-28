import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8130','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');c=b.new_context(service_workers='block');hit=[]
    c.route('**/evil.example/**',lambda r:(hit.append(r.request.url),r.fulfill(body='x',headers={'access-control-allow-origin':'*'})))
    g=c.new_page();log=[];g.on('console',lambda m:log.append(m.text));g.goto('http://localhost:8130/')
    v=g.evaluate("""async()=>{const v=[];document.addEventListener('securitypolicyviolation',e=>v.push(e.violatedDirective+' '+e.blockedURI));
      new Image().src='https://evil.example/x.png';fetch('https://evil.example/').catch(()=>{});await new Promise(r=>setTimeout(r,500));return v}""")
    print('violations:',v,'reached server:',hit)
    g.click('#openSet');g.fill('#bkP','abcdefgh1');g.click('#closeS');g.wait_for_timeout(100);print('pw cleared:',g.input_value('#bkP')=='')
    # service worker: old version upgrade + offline with app.js
    c=b.new_context();g=c.new_page();er=[];g.on('pageerror',lambda e:er.append(str(e)));g.goto('http://localhost:8130/');g.wait_for_timeout(1200);srv.terminate();time.sleep(.3);c.set_offline(True);g.reload();g.wait_for_timeout(400);print('offline:',g.inner_text('#big'),er)
finally: srv.terminate()
