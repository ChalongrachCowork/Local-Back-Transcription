import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8126','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    c=b.new_context(viewport={'width':390,'height':700},device_scale_factor=2,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
    c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json={'rate':4.5},headers={'access-control-allow-origin':'*'}))
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.clock.install(time='2026-12-28T15:45:00+08:00');g.goto('http://localhost:8126/');g.clock.run_for(500)
    def sh(t):print(t,'|',' / '.join(g.inner_text(i).replace('\n',' / ') for i in('#lead','#big','#sub','#petT','#sLeft')))
    def add(btn,a):
      g.click(btn);g.click('#curs [data-v=CNY]');g.fill('#amount',str(a));g.click('#save');g.clock.run_for(200);g.wait_for_timeout(100)
    add('#addIn',160);sh('in160')
    add('#addOut',15);sh('-15');g.screenshot(path='/tmp/l1.png')
    add('#addOut',25);sh('-25 (on budget)')
    add('#addOut',45);sh('-45 (over)');g.screenshot(path='/tmp/l2.png')
    g.clock.fast_forward(9*3600*1000);g.clock.run_for(31000);g.wait_for_timeout(100);g.wait_for_timeout(200);sh('after midnight, left open')
    add('#addOut',75);sh('all gone')
    g.clock.fast_forward(2*24*3600*1000);g.clock.run_for(31000);g.wait_for_timeout(100);sh('last day');add('#addIn',50);add('#addOut',5);sh('last day +50-5')
finally: srv.terminate()
