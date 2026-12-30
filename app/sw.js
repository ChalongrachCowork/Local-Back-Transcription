// แก้ไฟล์แอปเมื่อไหร่ ให้เปลี่ยนเลขเวอร์ชันนี้ มือถือจะได้โหลดของใหม่
const V='money-1.9';
const FILES=['./','index.html','app.js','manifest.webmanifest','anuphan-latin-wght-normal.woff2','anuphan-thai-wght-normal.woff2','icon-180.png','icon-192.png','icon-512.png'];
const PICS=["dog-broke.webp","dog-chill.webp","dog-rich-care.webp","dog-rich-eat.webp","dog-rich-fun.webp","dog-rich-home.webp","dog-rich-joy.webp","dog-rich-pay.webp","dog-rich-sad.webp","dog-rich-shock.webp","dog-rich-shop.webp","dog-rich-study.webp","dog-rich-travel.webp","dog-rich.webp","dog-worn.webp","kitty-broke.webp","kitty-chill.webp","kitty-rich-care.webp","kitty-rich-eat.webp","kitty-rich-fun.webp","kitty-rich-home.webp","kitty-rich-joy.webp","kitty-rich-pay.webp","kitty-rich-sad.webp","kitty-rich-shock.webp","kitty-rich-shop.webp","kitty-rich-study.webp","kitty-rich-travel.webp","kitty-rich.webp","kitty-worn.webp"];
const get=f=>new Request(f,{cache:'reload'});
// ลงเฉพาะตัวแอปก่อน จะได้อัปเดตเร็วแม้เน็ตช้า ส่วนรูปค่อยโหลดตามหลัง
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(async c=>{await c.addAll(FILES.map(get))}).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('money-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()).then(()=>{pics()})));
const pics=()=>caches.open(V).then(c=>Promise.allSettled(PICS.map(async f=>{if(!await c.match(f))await c.add(get(f))})));
self.addEventListener('message',e=>{if(e.data==='pics')e.waitUntil(pics())});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin||new URL(e.request.url).pathname.startsWith('/sync/'))return; // เรตเงินกับซิงก์ไม่ผ่านแคช
  e.respondWith(caches.open(V).then(async c=>{
    const hit=await c.match(e.request,{ignoreSearch:true});if(hit)return hit;
    const r=await fetch(e.request);if(r.ok&&e.request.url.endsWith('.webp'))c.put(e.request,r.clone());return r;
  }));
});
