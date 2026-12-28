# app/ (ต้นฉบับ) -> dist/ (ตัวขึ้นโฮสต์): แยกสคริปต์ออก แล้วใส่กฎ CSP
import re,shutil,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
shutil.rmtree('dist',ignore_errors=True);shutil.copytree('app','dist')
s=open('app/index.html').read();v=re.search(r"VERSION='([\d.]+)'",s)[1];assert "money-"+v+"'" in open('app/sw.js').read(),'เลขเวอร์ชันใน index.html กับ sw.js ไม่ตรงกัน';m=re.findall(r'<script>\n(.*?)</script>',s,re.S);assert len(m)==1
open('dist/app.js','w').write(m[0])
s=s.replace('<script>\n'+m[0]+'</script>','<script src="app.js"></script>');assert not re.search(r'\son\w+="',s)
csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; connect-src 'self' https://api.frankfurter.dev https://open.er-api.com; base-uri 'none'; form-action 'none'"
s=s.replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+csp+'">\n<meta name="referrer" content="no-referrer">',1)
s=re.sub(r'<meta name="claude:search".*?>\n','',s)
open('dist/index.html','w').write(s)
open('dist/_headers','w').write("/*\n  Content-Security-Policy: "+csp+"; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Strict-Transport-Security: max-age=31536000\n")
shutil.make_archive('money-app','zip','dist')
