import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8144','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');c=b.new_context(viewport={'width':390,'height':560},device_scale_factor=2,timezone_id='Asia/Shanghai',reduced_motion='reduce')
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.on('console',lambda m:print('CSP',m.text) if 'Content Security' in m.text else 0);g.goto('http://localhost:8144/');g.wait_for_timeout(2500)
    print('cached',g.evaluate("caches.open('money-1.8').then(c=>c.keys()).then(k=>k.length)"));srv.terminate();time.sleep(.3);c.set_offline(True)
    ims=[]
    for mk in('dog','kitty'):
      g.evaluate(f"localStorage.setItem('prefs',JSON.stringify({{theme:'auto',mascot:'{mk}'}}))");g.reload();g.wait_for_timeout(500)
      def add(btn,a,cat=None):
        g.click(btn);g.click('#curs [data-v=CNY]');g.fill('#amount',str(a));g.fill('#rate','5')
        if cat:g.click(f'#chips >> text="{cat}"')
        g.click('#save');g.wait_for_timeout(250);return g.evaluate("(async()=>{const i=document.querySelector('#pet image').href.baseVal,x=new Image;x.src=i;await x.decode();return i+' '+x.naturalWidth+' emo'+document.querySelectorAll('.emo').length})()")
      r=[add('#addIn',900)]+[add('#addOut',1,k) for k in('อาหาร','เดินทาง','ค่าห้อง น้ำ ไฟ','ของใช้','การเรียน','สุขภาพ','บันเทิง','อื่นๆ')];f=f'/tmp/k{mk}.png'
      g.click('#addOut') ;g.click('#close');add('#addOut',1,'อาหาร');g.screenshot(path=f);ims.append(f);r.append(add('#addOut',400,'ของใช้'));f=f'/tmp/k{mk}2.png';g.screenshot(path=f);ims.append(f);print(mk,r)
      g.evaluate("new Promise(r=>{const q=indexedDB.open('money');q.onsuccess=()=>{const t=q.result.transaction(['items'],'readwrite');t.objectStore('items').clear();t.oncomplete=()=>{localStorage.removeItem('money-copy');r()}}})")
    o=Image.new('RGB',(1560,560));[o.paste(Image.open(f).convert('RGB').resize((390,560)),(390*i,0)) for i,f in enumerate(ims)];o.save('/tmp/k.png')
finally: srv.terminate()
