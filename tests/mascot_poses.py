import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8133','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');ims=[]
    for inc in(200,140,100,60): # ¥/วัน 50,35,25,15 (เหลือ 4 วัน)
      c=b.new_context(viewport={'width':390,'height':560},device_scale_factor=1,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
      c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json=[] if '/rates' in r.request.url else {'rate':5},headers={'access-control-allow-origin':'*'}))
      g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.clock.install(time='2026-12-28T15:45:00+08:00');g.goto('http://localhost:8133/');g.clock.run_for(500)
      lab=lambda:g.get_attribute('#pet svg','aria-label')
      def add(btn,a,cat=None):
        g.click(btn);g.click('#curs [data-v=CNY]');g.fill('#amount',str(a))
        if cat:g.click(f'#chips >> text="{cat}"')
        g.click('#save');g.clock.run_for(150);g.wait_for_timeout(60);return lab()+' :: '+g.inner_text('#say')
      print(inc,add('#addIn',inc))
      for cat in('อาหาร','เดินทาง','ค่าห้อง น้ำ ไฟ','ของใช้','การเรียน','สุขภาพ','บันเทิง','อื่นๆ'):
        r=add('#addOut',1,cat);print('  ',cat,'->',r) if inc in(200,60) else 0
        if cat==('อาหาร','การเรียน','ของใช้','สุขภาพ')[(200,140,100,60).index(inc)]:f=f'/tmp/q{inc}.png';g.screenshot(path=f);ims.append(f)
      g.clock.run_for(10500);print('  after 10s ->',lab(),'::',g.inner_text('#say'))
      print('  over ->',add('#addOut',inc/4+2,'ของใช้'))
    o=Image.new('RGB',(1560,560));[o.paste(Image.open(f).convert('RGB'),(390*i,0)) for i,f in enumerate(ims)];o.save('/tmp/q.png')
finally: srv.terminate()
