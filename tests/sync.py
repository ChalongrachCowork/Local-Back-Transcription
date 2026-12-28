# เปิดเซิร์ฟเวอร์จำลองก่อน: npx wrangler dev --port 8787
import json,re,urllib.request
from playwright.sync_api import sync_playwright
U='http://127.0.0.1:8787/'
def wt(g,i):
    for _ in range(100):
        g.wait_for_timeout(100)
        if 'กำลัง' not in g.evaluate('i=>document.getElementById(i).textContent',i):return
    print('TIMEOUT',i)
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome')
    def dev(name,**k):
        c=b.new_context(viewport={'width':390,'height':844},timezone_id='Asia/Shanghai',reduced_motion='reduce',**k)
        c.route('**/api.frankfurter.dev/**',lambda r:r.fulfill(json=[] if '/rates' in r.request.url else {'rate':5},headers={'access-control-allow-origin':'*'}));c.route('**/open.er-api.com/**',lambda r:r.abort())
        g=c.new_page();g.on('pageerror',lambda e:print('ERR',name,e));g.on('console',lambda m:print('CSP',m.text) if 'Content Security' in m.text else 0);g.goto(U);g.wait_for_timeout(900);return c,g
    def add(g,btn,a,note='',cat=None):
        g.click(btn);g.click('#curs [data-v=THB]');g.fill('#amount',str(a));g.fill('#note',note);
        if cat:g.click(f'#chips >> text="{cat}"')
        g.click('#save');g.wait_for_timeout(150)
    def go(g):
        g.evaluate("document.getElementById('syGo').click()");wt(g,'syS');g.wait_for_timeout(120);return g.inner_text('#syS') or g.evaluate("document.getElementById('syS').textContent")
    L=lambda g:sorted(g.eval_on_selector_all('.it','e=>e.map(x=>x.innerText.replace(/\\n+/g," "))'))
    st=lambda g:(L(g),g.inner_text('#sLeft'),g.evaluate("document.getElementById('openPay').textContent"))
    c1,A=dev('A');c2,B=dev('B')
    wire=[];c1.on('request',lambda r:wire.append(r) if '/sync/' in r.url else 0)
    add(A,'#addIn',1000);add(B,'#addOut',50,'จากเครื่อง B')
    A.click('.tabs [data-p="2"]');A.wait_for_timeout(500);A.click('#syNew');A.wait_for_selector('#syCode',state='visible',timeout=9000);code=A.inner_text('#syC');print('code shape',bool(re.fullmatch('([2-9A-HJ-NP-Z]{4}-){5}[2-9A-HJ-NP-Z]{4}',code)),A.inner_text('#syS'))
    B.click('.tabs [data-p="2"]');B.wait_for_timeout(500);B.click('#syJoin');B.fill('#syIn','ABC');B.click('#syF .main');print('short code:',B.inner_text('#syE'))
    B.fill('#syIn','2222-2222-2222-2222-2222-2222');B.click('#syF .main');wt(B,'syE');print('wrong code:',B.inner_text('#syE'))
    B.fill('#syIn',code.lower());B.click('#syF .main');B.wait_for_selector('#syOn',state='visible',timeout=9000)
    go(A);print('1 both merged',st(A)==st(B),st(A))
    for g in(A,B):g.click('.tabs [data-p="0"]');g.wait_for_timeout(400)
    add(A,'#addOut',30,'กาแฟ');A.wait_for_timeout(2600);go(B);print('2 auto upload, B sees',st(A)==st(B),len(L(B)))
    # edit on B, delete on A
    B.click('.it:has-text("กาแฟ")');B.fill('#amount','35');B.click('#save');B.wait_for_timeout(150);A.click('.it:has-text("จากเครื่อง B")') if A.locator('.it:has-text("จากเครื่อง B")').count() else A.click('.it:has-text("-฿50")');A.click('#del');A.wait_for_timeout(150);go(A);go(B);go(A);print('3 edit+delete',st(A)==st(B),st(A))
    # both offline edits then conflict on same item
    c1.set_offline(True);c2.set_offline(True);add(A,'#addOut',11);add(B,'#addOut',22);A.click('.it:has-text("-฿35")');A.fill('#amount','40');A.click('#save');A.wait_for_timeout(300);B.click('.it:has-text("-฿35")');B.fill('#amount','45');B.click('#save');B.wait_for_timeout(200)
    print('4 offline msg:',go(A));c1.set_offline(False);c2.set_offline(False);A.wait_for_timeout(300)
    A.evaluate("document.getElementById('syGo').click()");B.evaluate("document.getElementById('syGo').click()");A.wait_for_timeout(2500);go(A);go(B);go(A);print('  after reconnect, same time',st(A)==st(B),st(A))
    # payday/anchor
    A.click('#openPay');A.fill('#haveT','2000');A.click('#payF .main');A.wait_for_timeout(200);go(A);go(B);print('5 real balance synced',st(A)==st(B),st(B)[1])
    # delete then undo
    A.click('.it:has-text("-฿11")');A.click('#del');A.wait_for_timeout(200);go(A);go(B);n=len(L(B));A.click('#undo');A.wait_for_timeout(200);go(A);go(B);print('6 delete->undo',n,len(L(B)),st(A)==st(B))
    # phone wiped of local db: comes back
    B.evaluate("new Promise(r=>{localStorage.removeItem('money-copy');const q=indexedDB.open('money');q.onsuccess=()=>{const t=q.result.transaction(['items'],'readwrite');t.objectStore('items').clear();t.oncomplete=r}})");B.reload();B.wait_for_timeout(2500);print('7 B lost its items, reopened ->',len(L(B)),st(A)==st(B))
    # reset on B only
    B.click('#openSet');B.click('#wipe');print('  reset text:',B.inner_text('#wipeT')[-60:]);B.click('#wipeYes');B.wait_for_timeout(2500);go(A);print('8 reset B only: B',len(L(B)),'A',len(L(A)))
    # what the server sees
    r=[x for x in wire if x.method=='PUT'][-1];body=r.post_data_buffer;print('9 upload bytes',len(body),'readable:',any(t.encode() in body for t in('กาแฟ','items','thb')),'code sent:',code.replace('-','') in str(r.headers)+r.url)
    # raw attacks
    def raw(m,path,h={},d=None):
        try:
            q=urllib.request.Request(U+path,data=d,method=m,headers=h);x=urllib.request.build_opener(urllib.request.ProxyHandler({})).open(q);return x.status
        except urllib.error.HTTPError as e:return e.code
    room=r.url.split('/sync/')[1];ok='Bearer '+'a'*64
    print('10 no key',raw('GET','sync/'+room),'| wrong key read',raw('GET','sync/'+room,{'authorization':ok}),'| wrong key delete',raw('DELETE','sync/'+room,{'authorization':ok}),'| other site',raw('GET','sync/'+room,{'authorization':ok,'sec-fetch-site':'cross-site'}),'| 2MB',raw('PUT','sync/'+room,{'authorization':ok,'x-rev':'0'},b'x'*2_000_000),'| new rooms',[raw('PUT','sync/'+c*32,{'authorization':ok,'x-rev':'0'},b'x') for c in'bcd'])
    for c in'bc':raw('DELETE','sync/'+c*32,{'authorization':ok})
    A.click('.tabs [data-p="2"]');A.wait_for_timeout(400);A.screenshot(path='/tmp/sy1.png');A.click('#syStop');A.click('#syAll');A.wait_for_selector('#syOff',state='visible',timeout=8000);print('11 deleted on server ->',raw('GET','sync/'+room,{'authorization':dict(r.headers)['authorization']}),'A keeps',A.evaluate("document.querySelectorAll('.it').length"))
