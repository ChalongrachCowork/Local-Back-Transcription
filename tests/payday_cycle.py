import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8128','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
    c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json=[] if '/rates' in r.request.url else {'rate':5},headers={'access-control-allow-origin':'*'}))
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.clock.install(time='2026-12-28T15:45:00+08:00');g.goto('http://localhost:8128/');g.clock.run_for(500)
    def sh(t):print(t,'|',' / '.join(g.inner_text(i).replace('\n',' / ') for i in('#lead','#big','#sub','#openPay','#petT','#sIn','#sOut','#sLeft')if g.is_visible(i)),'|',g.inner_text('#carry') if g.is_visible('#carry') else '-')
    def add(btn,a,d=None):
      g.click(btn);g.click('#curs [data-v=THB]');g.fill('#amount',str(a))
      if d:g.fill('#date',d)
      g.click('#save');g.clock.run_for(200);g.wait_for_timeout(80)
    def pay(d=None,t='',y=''):
      g.click('#openPay')
      if d is not None:g.fill('#payDt',d)
      g.fill('#haveT',t);g.fill('#haveC',y);g.click('#payF .main');g.clock.run_for(100);g.wait_for_timeout(80)
    sh('fresh');add('#addIn',1400);sh('1400, end of month');pay('2027-01-11');sh('payday Jan 11 -> 1400/14=100')
    add('#addOut',100);sh('on budget')
    g.clock.fast_forward(4*24*3600*1000);g.clock.run_for(31000);g.wait_for_timeout(100);sh('Jan 1: carry 1300, 10d ->130')
    g.click('#prev');sh('December');g.click('#next')
    pay(None,'500','100');sh('actual 500+¥100*5=1000 ->100/d')
    add('#addOut',300,'2026-12-20');g.click('#next');sh('old expense ignored')
    add('#addOut',40);sh('-40');add('#addOut',160,'2027-01-05');sh('planned 160 before payday -> (1000-160)/10=84')
    g.screenshot(path='/tmp/c1.png');g.click('#openPay');g.wait_for_timeout(100);g.screenshot(path='/tmp/c2.png')
    g.fill('#payDt','2026-12-01');g.click('#payF .main');print('bad:',g.inner_text('#payE'));g.click('#closeP')
    dump=g.evaluate("new Promise(r=>{const q=indexedDB.open('money');q.onsuccess=()=>{const t=q.result.transaction(['items','meta']);const a=t.objectStore('items').getAll(),m=t.objectStore('meta').get('cycle');t.oncomplete=()=>r(JSON.stringify({items:a.result,cycle:m.result}))}})")
    g.clock.fast_forward(9*24*3600*1000);g.clock.run_for(31000);g.wait_for_timeout(100);sh('Jan 10');g.clock.fast_forward(24*3600*1000);g.clock.run_for(31000);g.wait_for_timeout(100);sh('Jan 11 payday');add('#addIn',3100);sh('got paid')
    g.reload();g.clock.run_for(500);sh('reload')
    c2=b.new_context(timezone_id='Asia/Shanghai',service_workers='block');h=c2.new_page();h.on('pageerror',lambda e:print('ERR',e));h.clock.install(time='2027-01-01T16:00:00+08:00');h.goto('http://localhost:8128/');h.clock.run_for(300);h.click('#openSet');h.fill('#impT',dump);h.click('#imp');h.wait_for_timeout(200);print('restore',h.inner_text('#setM'),h.inner_text('#big'),h.inner_text('#openPay'))
finally: srv.terminate()
from PIL import Image
o=Image.new('RGB',(1560,1560));[o.paste(Image.open(f'/tmp/c{i+1}.png').convert('RGB'),(780*i,0)) for i in(0,1)];o.resize((1170,1170)).save('/tmp/c.png')
