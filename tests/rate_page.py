import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time,datetime
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8127','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
def rows(last):
    d0=datetime.date(2026,12,28);o=[]
    for n in range(100,-1,-1):
        d=d0-datetime.timedelta(n)
        if d.weekday()<5:o.append({'date':str(d),'base':'CNY','quote':'THB','rate':4.8+(.01 if n%2 else 0)})
    o[-1]['rate']=last;return o
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    for last in(4.9,4.7,4.81,None):
      c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce',has_touch=True)
      def h(r):
        if last is None:return r.abort()
        r.fulfill(json=rows(last) if '/rates' in r.request.url else {'rate':last},headers={'access-control-allow-origin':'*'})
      c.route('**/api.frankfurter.dev/**',h);c.route('**/open.er-api.com/**',lambda r:r.abort())
      g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.clock.set_fixed_time('2026-12-28T15:45:00+08:00');g.goto('http://localhost:8127/');g.wait_for_timeout(500)
      g.click('.tabs [data-p="2"]');g.wait_for_timeout(300)
      print(last,[g.inner_text(i) for i in('#fxH','#fxR','#fxC')],g.inner_text('#fxVt') if g.is_visible('#fxV') else 'no verdict / retry '+str(g.is_visible('#fxT')),'|',g.inner_text('#fxVs') if g.is_visible('#fxV') else '', g.get_attribute('.tabs [data-p="2"]','aria-current'),g.evaluate('[document.documentElement.scrollWidth,document.querySelector("#pg1").scrollWidth]'))
      if last==4.9:
        bb=g.locator('#fxL').bounding_box();g.mouse.click(bb['x']+100,bb['y']+80);print('tap:',g.inner_text('#fxP'));g.click('#rng [data-v="7"]');print('7d rows',g.locator('.fr').count()-1);g.click('#rng [data-v="90"]');print('90d',g.locator('.fr').count()-1)
    # demo inside iframe
    c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
    g=c.new_page();g.route('**/frame',lambda r:r.fulfill(content_type='text/html',body='<body style="margin:0"><iframe src="/" style="border:0;width:390px;height:780px"></iframe>'));g.goto('http://localhost:8127/frame');f=g.frames[1];g.wait_for_timeout(500)
    g.screenshot(path='/tmp/p0.png');f.click('.tabs [data-p="2"]');g.wait_for_timeout(300);g.screenshot(path='/tmp/p1.png')
    f.evaluate('document.querySelector("#pg1").scrollTop=430');g.wait_for_timeout(100);g.screenshot(path='/tmp/p2.png')
finally: srv.terminate()
from PIL import Image
o=Image.new('RGB',(1170*3//2,780*3//2))
for i in range(3):o.paste(Image.open(f'/tmp/p{i}.png').convert('RGB').resize((585,1170)),(585*i,0))
o.save('/tmp/p.png')
