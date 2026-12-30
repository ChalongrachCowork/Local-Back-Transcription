import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time
from playwright.sync_api import sync_playwright
from PIL import Image
srv=subprocess.Popen(['python3','-m','http.server','8150','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome');c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',timezone_id='Asia/Shanghai',reduced_motion='reduce',has_touch=True)
    c.route('https://**',lambda r:r.fulfill(json=[] if '/rates' in r.request.url else {'rate':5},headers={'access-control-allow-origin':'*'}))
    g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.on('console',lambda m:print('CSP',m.text) if 'Content Security' in m.text else 0);g.clock.set_fixed_time('2026-12-30T16:40:00+08:00');g.goto('http://localhost:8150/');g.wait_for_timeout(500)
    g.evaluate("localStorage.setItem('prefs',JSON.stringify({theme:'light',mascot:'kitty'}))");g.reload();g.wait_for_timeout(500)
    shot=lambda n:(g.wait_for_timeout(350),g.screenshot(path=f'/tmp/u{n}.png'))
    go=lambda i:(g.click(f'.tabs [data-p="{i}"]'),g.wait_for_timeout(300))
    go(1);shot(0);print('empty:',g.inner_text('#spd .tell p'));go(0)
    def add(btn,a,cat,d='2026-12-30',note=''):
        g.click(btn);g.click('#curs [data-v=THB]');g.fill('#amount',str(a));g.click(f'#chips >> text="{cat}"');g.fill('#date',d);g.fill('#note',note);g.click('#save');g.wait_for_timeout(80)
    add('#addIn',9000,'ทางบ้าน')
    for a,k,d,n in((50,'อาหาร','2026-12-30','ข้าวกลางวัน'),(30,'ของใช้','2026-12-30','สบู่'),(20,'เดินทาง','2026-12-30','รถเมล์')):add('#addOut',a,k,d,n)
    go(1);print('50/30/20:',g.locator('#spd .sr .p').all_inner_texts());shot(1)
    g.locator('#spd .sr').nth(0).click();print('pick:',g.inner_text('#spd .tell p'),'|',g.inner_text('#spd .sr small'));shot(2)
    go(0)
    for a,k in((1500,'ค่าห้อง น้ำ ไฟ'),(620,'อาหาร'),(333,'การเรียน'),(333,'บันเทิง'),(90,'สุขภาพ'),(3,'อื่นๆ')):add('#addOut',a,k,'2026-12-15')
    go(1);print('day shown after old entry:',g.inner_text('#spd .nav b').split('\n')[0]);g.click('#sseg [data-v=m]');g.wait_for_timeout(300)
    P=g.locator('#spm .sr .p').all_inner_texts();print('month:',P,'sum',sum(int(x.strip('%')) for x in P if '<' not in x));print('seg',g.get_attribute('#sseg [data-v=m]','aria-pressed'),'sideways',g.evaluate("[document.documentElement.scrollWidth,document.getElementById('pgS').scrollWidth]"));shot(3)
    bb=lambda:g.evaluate("(()=>{const T=[...document.querySelectorAll('#spm .cake text')].map(t=>t.getBoundingClientRect());let n=0;T.forEach((a,i)=>T.slice(i+1).forEach(b=>{if(a.left<b.right&&b.left<a.right&&a.top<b.bottom-2&&b.top<a.bottom-2)n++}));return [T.length,n,Math.min(...T.map(t=>t.left)).toFixed(0),Math.max(...T.map(t=>t.right)).toFixed(0)]})()")
    print('labels, overlaps, left, right:',bb());g.set_viewport_size({'width':360,'height':740});g.wait_for_timeout(200);print('at 360:',bb(),g.evaluate("document.querySelector('.tabs').scrollWidth<=document.querySelector('.tabs').clientWidth"));g.set_viewport_size({'width':390,'height':844})
    g.evaluate("localStorage.setItem('prefs',JSON.stringify({theme:'dark',mascot:'cap'}))");g.reload();g.wait_for_timeout(400);go(1);g.locator('#spd [data-go="-1"]').click();print('prev day:',g.inner_text('#spd .nav b').split('\n')[0],g.inner_text('#spd .tell p'));g.click('#sseg [data-v=m]');g.wait_for_timeout(300);g.locator('#spm .sl').nth(1).click();shot(4)
    o=Image.new('RGB',(390*5,844));[o.paste(Image.open(f'/tmp/u{i}.png').convert('RGB').resize((390,844)),(390*i,0)) for i in range(5)];o.save('/tmp/u.png')
finally: srv.terminate()
