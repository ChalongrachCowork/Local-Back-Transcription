import pathlib
DIST=str(pathlib.Path(__file__).resolve().parent.parent/'dist')
import subprocess,time,openpyxl,datetime,zipfile,io
from playwright.sync_api import sync_playwright
H=['交易时间','交易类型','交易对方','商品','收/支','金额(元)','支付方式','当前状态','交易单号','商户单号','备注']
def row(t,k,w,g,io_,a,st,n):return [t,k,w,g,io_,a,'零钱',st,n,'m'+n,'/']
base=[row('2026-12-27 12:01:02','商户消费','学校食堂','午餐, "套餐"','支出','¥18.50','支付成功','1001'),
 row('2026-12-26 08:00:00','商户消费','滴滴出行','快车','支出','¥1,020.00','支付成功','1002'),
 row('2026-12-25 08:00:00','转账','小王','转账备注:微信转账','收入','¥500.00','已存入零钱','1003'),
 row('2026-12-24 08:00:00','零钱提现','招商银行','/','/','¥300.00','提现已到账','1004'),
 row('2026-12-23 08:00:00','商户消费','京东','耳机','支出','¥99.00','已全额退款','1005'),
 row('2026-12-23 18:00:00','京东-退款','京东','耳机','收入','¥99.00','已全额退款','1006'),
 row('2026-12-22 08:00:00','商户消费','某超市','<b>日用</b>','支出','¥50.00','已退款(￥10.00)','1007'),
 row('2026-12-22 09:00:00','某超市-退款','某超市','日用','收入','¥10.00','已退款(￥10.00)','1008'),
 row('2026-12-21 09:00:00','商户消费','张三小店','/','支出','¥7.00','支付成功','1009')]
pre=[['微信支付账单明细'],['微信昵称：[x]']]+[['']]*13+[['----------------------微信支付账单明细列表--------------------']]
def xl(rows,f,dt=False):
    wb=openpyxl.Workbook();w=wb.active
    for r in pre+[H]:w.append(r+['']*(11-len(r)))
    for r in rows:
        r=list(r)
        if dt:r[0]=datetime.datetime.fromisoformat(r[0]);r[5]=float(r[5].replace('¥','').replace(',',''))
        w.append(r)
    wb.save(f)
def cs(rows,f,enc):
    q=lambda x:'"'+x.replace('"','""')+'"'
    open(f,'wb').write('\r\n'.join(','.join(q(c)+('\t' if 0 else '') for c in r) for r in pre+[H]+rows).replace('¥','￥' if enc=='gbk' else '¥').encode(enc))
xl(base,'/tmp/a.xlsx');xl(base,'/tmp/b.xlsx',True);cs(base,'/tmp/c.csv','utf-8-sig');cs(base,'/tmp/d.csv','gbk')
later=[list(r) for r in base];later[1][7]='已全额退款';xl(later,'/tmp/e.xlsx')
subprocess.run('cd /tmp && rm -f enc.zip plain.zip && zip -qP 123456 enc.zip a.xlsx && zip -q plain.zip a.xlsx',shell=True)
open('/tmp/junk.csv','w').write('a,b\n1,2')
srv=subprocess.Popen(['python3','-m','http.server','8125','-d',DIST],stderr=subprocess.DEVNULL,stdout=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    def page():
      c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,timezone_id='Asia/Shanghai',service_workers='block',reduced_motion='reduce')
      c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json={'rate':4.5},headers={'access-control-allow-origin':'*'}))
      g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.clock.set_fixed_time('2026-12-28T15:45:00+08:00');g.goto('http://localhost:8125/');g.wait_for_timeout(300);return g
    def load(g,f):
      if not g.locator('#wxD').evaluate('d=>d.open'):g.click('#openWx')
      g.set_input_files('#wxF',f);g.wait_for_timeout(300)
    S=lambda g:[g.inner_text(i) for i in('#sIn','#sOut','#sLeft')]
    # expect in 500*4.5=2250; out (18.5+1020+40+7)*4.5=4884.75
    for f in('a.xlsx','b.xlsx','c.csv','d.csv','plain.zip'):
      g=page();load(g,'/tmp/'+f);m=g.inner_text('#wxM');cats=g.eval_on_selector_all('.wx select','e=>e.map(x=>x.value)')
      if f=='a.xlsx':g.screenshot(path='/tmp/wx1.png');print(cats,g.inner_html('#wxL').count('<b>日用'))
      g.click('#wxGo');g.wait_for_timeout(150);print(f,m,S(g))
    g=page();load(g,'/tmp/enc.zip');print(g.inner_text('#wxM'));load(g,'/tmp/junk.csv');print(g.inner_text('#wxM'));g.click('#closeW')
    g.click('#addOut');g.click('#curs [data-v=CNY]');g.fill('#amount','18.5');g.fill('#date','2026-12-27');g.click('#save')
    load(g,'/tmp/a.xlsx');print('manual dup ticked?',g.is_checked('#wx0'),g.inner_text('.wx >> nth=0').split('\n')[2:3]);g.click('#wxGo');g.wait_for_timeout(150);print('sum',S(g))
    g.click('#undo');g.wait_for_timeout(150);print('undo',S(g))
    load(g,'/tmp/a.xlsx');g.click('#wxGo');g.wait_for_timeout(150);load(g,'/tmp/a.xlsx');print('again:',g.inner_text('#wxM'))
    load(g,'/tmp/e.xlsx');print('refund later:',g.inner_text('#wxGo'));g.uncheck('#wx0') if g.locator('#wx0').count() and g.is_checked('#wx0') else 0;g.click('#wxGo');g.wait_for_timeout(150);print(S(g),'expect out 294.75');g.reload();g.wait_for_timeout(300);print('reload',S(g),g.evaluate('document.documentElement.scrollWidth'))
finally: srv.terminate()
