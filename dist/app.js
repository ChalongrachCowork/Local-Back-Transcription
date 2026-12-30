{
const $=id=>document.getElementById(id);
const CATS={out:['อาหาร','เดินทาง','ค่าห้อง น้ำ ไฟ','ของใช้','การเรียน','สุขภาพ','บันเทิง','อื่นๆ'],in:['เงินเดือน','ทางบ้าน','ทุน','อื่นๆ']};
const M=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DW=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์'];
const MS=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const dShort=d=>+d.slice(8)+' '+MS[+d.slice(5,7)-1];
const p2=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const today=()=>iso(new Date());
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// เงินทุกยอดเก็บเป็นสตางค์/เฟิน (จำนวนเต็ม) กันทศนิยมเพี้ยน
const fmt=(v,s='฿')=>(v<0?'-':'')+s+(Math.abs(v)/100).toLocaleString('en-US',{minimumFractionDigits:v%100?2:0,maximumFractionDigits:2});
const num=s=>{s=String(s).replace(/[,\s]/g,'');return /^(\d+\.?\d*|\.\d+)$/.test(s)?Number(s):NaN};
// วันที่ต้องมีอยู่จริง (กัน 31 ก.พ. จากไฟล์ที่นำเข้า)
const okDate=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
const okRate=v=>v>2&&v<12; // เรตกลางที่เพี้ยนเกินนี้ถือว่าข้อมูลผิด ไม่เอามาใช้
const preview=window.top!==window.self;
const VERSION='1.9'; // ต้องตรงกับเลขใน sw.js
let items=[],rate=null,view=today().slice(0,7),seen=today(),F=null,db=null,undo=null,timer;

// ---------- เก็บข้อมูลในเครื่อง (IndexedDB) ----------
const wrap=r=>new Promise((a,b)=>{r.onsuccess=()=>a(r.result);r.onerror=()=>b(r.error)});
const open=()=>{const r=indexedDB.open('money',1);r.onupgradeneeded=()=>{r.result.createObjectStore('items',{keyPath:'id'});r.result.createObjectStore('meta')};return wrap(r)};
const write=fn=>new Promise((a,b)=>{const t=db.transaction(['items','meta'],'readwrite');fn(t);t.oncomplete=a;t.onerror=t.onabort=()=>b(t.error)});
const warn=t=>{$('warnT').textContent=t;$('warn').hidden=false};
const openDb=async()=>{db=await Promise.race([open(),new Promise((_,b)=>setTimeout(()=>b(Error('timeout')),4000))]);db.onclose=()=>{db=null};db.onversionchange=()=>db.close()};
// iPhone อาจตัดฐานข้อมูลตอนแอปอยู่เบื้องหลัง ถ้าบันทึกไม่ได้ให้ต่อใหม่แล้วลองอีกรอบก่อนยอมแพ้
const store=async(fn,quiet)=>{
  for(let i=0;i<2;i++)try{if(!db||i)await openDb();await write(fn);return true}catch(e){}
  if(!quiet)warn('บันทึกลงเครื่องไม่สำเร็จ รายการนี้ยังไม่ถูกจด ลองปิดแล้วเปิดแอปใหม่');return false;
};
// ทุกการแก้ข้อมูลผ่านตรงนี้: ใส่เวลาที่แก้ (m) ให้แต่ละรายการ และจำรายการที่ลบไว้ (dead) เพื่อให้ซิงก์รู้ว่าอันไหนใหม่กว่า
let dead={},clock=0,queue=Promise.resolve();
const stamp=()=>clock=Math.max(Date.now(),clock+1);
const lock=fn=>{const r=queue.then(fn);queue=r.catch(()=>{});return r};
const commit=({put=[],del=[],rate:rt,cycle:cy})=>lock(async()=>{
  const m=stamp(),P=put.map(x=>({...x,m})),d2={...dead};P.forEach(x=>delete d2[x.id]);del.forEach(id=>d2[id]=m);
  const c2=cy?{...cy,m}:null;
  if(!await store(t=>{const o=t.objectStore('items'),k=t.objectStore('meta');del.forEach(id=>o.delete(id));P.forEach(x=>o.put(x));k.put(d2,'dead');if(rt)k.put(rt,'rate');if(c2)k.put(c2,'cycle')}))return false;
  const gone=new Set([...del,...P.map(x=>x.id)]);items=items.filter(x=>!gone.has(x.id)).concat(P);dead=d2;if(rt)rate=rt;if(c2)cycle=c2;
  syncSoon();return true;
});
// สำเนาชุดที่ 2 ในเครื่อง เผื่อฐานข้อมูลหลักว่างหรือเปิดไม่ได้
let loaded=false;
const copyOut=()=>{if(loaded)try{localStorage.setItem('money-copy',JSON.stringify({items,cycle,sync:sync&&sync.code}))}catch(e){}};
const copyIn=()=>{try{const o=JSON.parse(localStorage.getItem('money-copy'));return{items:o.items.filter(good),cycle:o.cycle,sync:o.sync}}catch(e){return{items:[]}}};

// ---------- คำนวณ ----------
// cycle.pay = วันเงินเข้ารอบหน้า, cycle.anchor = ยอดเงินจริงที่ตั้งไว้ (รายการก่อนหน้านั้นถือว่ารวมอยู่ในยอดแล้ว)
let cycle={pay:null,anchor:null};
const utc=d=>Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8)),gap=(a,b)=>Math.round((utc(b)-utc(a))/864e5);
const month=(d,day,k=1)=>{const y=+d.slice(0,4),m=+d.slice(5,7)-1+k;return iso(new Date(y,m,Math.min(day,new Date(y,m+1,0).getDate())))};
function nextPay(){const t=today();if(!cycle.pay)return month(t,1);let d=cycle.pay.date;while(d<=t)d=month(d,cycle.pay.day);return d}
const counted=x=>{const a=cycle.anchor;return !a||x.date>a.date||(x.date===a.date&&x.at>a.at)};
// เงินที่มี รวมทุกรายการที่ลงวันที่ก่อน end
const balance=end=>items.reduce((t,x)=>x.date<end&&counted(x)?t+(x.type==='in'?x.thb:-x.thb):t,cycle.anchor?cycle.anchor.thb:0);
const calc=()=>{
  const [y,m]=view.split('-').map(Number),n=new Date(y,m,0).getDate(),t=today(),cur=t.slice(0,7);
  const L=items.filter(x=>x.date.startsWith(view)),per=Array(n).fill(0),cat={};let inn=0,out=0,tod=0;
  for(const x of L){if(x.type==='in')inn+=x.thb;else{out+=x.thb;per[+x.date.slice(8)-1]+=x.thb;cat[x.cat]=(cat[x.cat]||0)+x.thb;if(x.date===t)tod+=x.thb}}
  const d=+t.slice(8),state=view===cur?'now':view<cur?'past':'future',end=month(view+'-01',1);
  // เหลือ = ยอดตอนสิ้นเดือนที่ดูอยู่, ยกมา = ส่วนที่ไม่ได้มาจากเดือนนี้
  const known=state!=='future'&&(!cycle.anchor||end>cycle.anchor.date),left=known?balance(end):inn-out,carry=left-inn+out;
  // ส่วนของวันนี้: money = เงินที่มีจนถึงวันเงินเข้า, daily = งบวันนี้, rest = วันนี้ใช้ได้อีก, tmr = พรุ่งนี้จะได้วันละ
  const pay=nextPay(),days=gap(t,pay),money=balance(pay),daily=Math.floor((money+tod)/days),rest=daily-tod,tmr=days>1?Math.floor(money/(days-1)):null;
  return{y,m,n,d,L,per,cat,inn,out,tod,left,carry,state,pay,days,money,daily,rest,tmr,any:!!cycle.anchor||items.some(x=>x.date<pay),pace:tmr===null?daily:Math.min(daily,tmr)};
};

// ---------- มาสคอต: เกณฑ์เป็นหยวนต่อวัน แก้ตัวเลขได้ที่ LEVEL ----------
const LEVEL=[[40,'rich'],[30,'chill'],[20,'worn'],[-Infinity,'broke']];
const MOOD={rich:'รวยๆ ยิ้มเลย',chill:'สบายๆ',worn:'เริ่มซึมแล้ว',broke:'ไร้บ้านแล้ว'};
const moodOf=y=>LEVEL.find(l=>y>=l[0])[1];
let SK='#ffd3ad';const DK='#2a1748';
const line=(d,c,w,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const fill=(d,c)=>`<path d="${d}" fill="${c}"/>`,dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const cap=(a,b)=>fill('M44 55C43 13 117 13 116 55Z',a)+fill('M80 23C100 24 116 34 116 55H98C98 40 92 28 80 23Z',b)+fill('M76 56Q104 42 139 50Q146 53 139 57Q108 60 76 56Z',b)+dot(80,23,4,b);
const legs=(c,shoe)=>line('M70 146L68 177',c,16)+line('M91 146L93 177',c,16)+fill(SHOE,shoe),SHOE='M54 188Q54 176 68 177H77V188ZM84 188V177H93Q107 176 107 188Z';
// ----- หน้า: ตา + ปาก -----
const EYE={
  dots:dot(68,70,4.5,DK)+dot(95,70,4.5,DK)+dot(69.5,68.5,1.5,'#fff')+dot(96.5,68.5,1.5,'#fff'),
  side:dot(71,70,4.5,DK)+dot(98,70,4.5,DK)+dot(72.5,68.5,1.5,'#fff')+dot(99.5,68.5,1.5,'#fff'),
  down:dot(68,73,4.5,DK)+dot(95,73,4.5,DK),
  up:dot(70,66,4.5,DK)+dot(97,66,4.5,DK)+dot(71.5,64.5,1.5,'#fff')+dot(98.5,64.5,1.5,'#fff'),
  happy:line('M62 71Q68 63 74 71M89 71Q95 63 101 71',DK,4),
  yum:line('M62 69Q68 75 74 69M89 69Q95 75 101 69',DK,4),
  wide:dot(68,69,9,'#fff')+dot(95,69,9,'#fff')+dot(68,69,3.5,DK)+dot(95,69,3.5,DK),
  half:fill('M62 69H75Q74 77 68 77Q63 77 62 69ZM88 69H101Q100 77 95 77Q89 77 88 69Z',DK)
};
const MOUTH={
  grin:fill('M68 79Q81 84 95 79Q92 95 81 95Q70 95 68 79Z',DK)+fill('M75 91Q81 86 88 91Q85 95 81 95Q78 95 75 91Z','#ff8a80'),
  smile:line('M70 81Q81 91 93 81',DK,4),flat:line('M74 85H89',DK,4),frown:line('M72 88Q81 81 91 88',DK,4),
  wobble:line('M71 89Q76 83 81 87Q86 91 92 86',DK,4),oh:`<ellipse cx="81" cy="87" rx="6" ry="8" fill="${DK}"/>`,
  tiny:dot(86,85,3.5,DK),chew:dot(63,84,8,'#ffb79a')+dot(99,84,8,'#ffb79a')+line('M76 86Q81 82 86 86',DK,4)
};
const WORRY=line('M61 63L73 59M102 63L90 59',DK,3.5),TEAR=fill('M66 79Q71 89 66 92Q61 89 66 79Z','#7cc4f7'),TEAR2=TEAR+fill('M98 79Q103 89 98 92Q93 89 98 79Z','#7cc4f7');
// ----- ตัวมาสคอต: สีผิว/ขน, back = หูและหางหลังหัว, muzzle = จมูกและหนวด ใช้ชุดกับท่าร่วมกันทุกตัว -----
const MASCOT={
cap:{name:'น้องแก๊ป',skin:'#ffd3ad',back:()=>dot(44,68,7,'#f4b98d'),muzzle:''},
cat:{name:'แมวส้ม',skin:'#f7a552',tail:'#e88a35',back:()=>fill('M43 52L36 8L72 24ZM117 52L124 8L88 24Z','#f7a552')+fill('M46 40L42 17L60 25ZM114 40L118 17L100 25Z','#ffc9c2'),
  muzzle:'<ellipse cx="81" cy="85" rx="18" ry="12" fill="#ffe9d2"/>'+line('M42 76L54 79M42 86L54 85M120 76L108 79M120 86L108 85','#a8571a',2)+fill('M77 74H85L81 79Z','#d9534f')},
bear:{name:'หมีน้ำตาล',skin:'#b98058',tail:'',back:()=>dot(50,24,14,'#b98058')+dot(110,24,14,'#b98058')+dot(50,24,7,'#e6bd9a')+dot(110,24,7,'#e6bd9a'),
  muzzle:'<ellipse cx="81" cy="85" rx="19" ry="13" fill="#ecd0b3"/><ellipse cx="81" cy="76" rx="5.5" ry="4" fill="#2a1748"/>'},
bunny:{name:'กระต่ายขาว',skin:'#f6f1fb',tail:'',back:()=>line('M62 34Q50 8 54 -7',"#f6f1fb",17)+line('M98 34Q110 8 106 -7','#f6f1fb',17)+line('M60 22Q54 4 55 -3','#ffc4cf',7)+line('M100 22Q106 4 105 -3','#ffc4cf',7),
  muzzle:fill('M77 74H85L81 78Z','#ff8fa3')},
// ตัวที่เป็นรูปภาพ: ไฟล์ชื่อ img-ชุด.webp, box = [x,y,กว้าง,สูง] ของแต่ละชุด
// pics = ท่าที่มีรูปจริง ไฟล์ชื่อ img-ชุด-ท่า.webp ท่าที่ไม่มีรูปใช้รูปยืนกับของประกอบแทน
dog:{name:'เฟรนช์บูลด็อก',img:'dog',pics:{rich:{eat:[19.9,10.0,122.1,180.6],pay:[21.6,10.8,172.9,179.7],joy:[-11.4,12.6,178.0,178.0],shop:[11.0,9.1,129.9,181.5],travel:[-0.5,5.7,137.6,184.9],home:[21.6,10.0,117.8,180.6],study:[21.6,10.8,117.8,179.7],care:[-7.4,5.7,147.9,184.9],shock:[21.3,4.8,160.8,185.8],sad:[22.8,4.8,119.5,185.8],fun:[-9.2,8.3,189.2,182.3]}},box:{rich:[28.4,12.0,103.2,178.0],chill:[30.9,12.3,98.3,177.7],worn:[30.9,12.3,98.3,177.7],broke:[17.6,27.4,124.8,162.6]}},
kitty:{name:'แมวสะพายเป้',img:'kitty',pics:{rich:{pay:[4.8,28.7,189.0,162.0],joy:[-15.3,31.4,182.7,159.3],eat:[2.1,28.7,154.8,162.0],travel:[-8.8,25.1,158.4,165.6],shop:[6.3,30.5,145.8,160.2],home:[6.9,36.8,145.8,153.9],study:[8.7,35.9,142.2,154.8],fun:[-21.5,39.0,214.0,152.0],care:[-19.7,42.0,178.0,149.0],shock:[0.8,42.0,190.0,149.0],sad:[2.3,44.0,155.0,147.0]}},box:{rich:[13.8,12.0,132.3,178.0],chill:[14.6,12.0,130.7,178.0],worn:[16.5,12.0,127.0,178.0],broke:[6.9,34.4,146.2,155.6]}}
};
// ----- ชุด: ตัว หมวก และของเฉพาะชุด ไม่มีแขนกับหน้า -----
// arm: สีแขนเสื้อ, long: แขนยาวหรือสั้น, L/R: แขนท่าปกติ
const OUTFIT={
rich:{arm:'#fff3d6',long:1,
  body:()=>legs('#fff3d6','#ffcf4a')+fill('M57 101Q80 92 104 101L107 152H54Z','#fff3d6')+fill('M71 97L80 120L90 97Z','#ff8a80')+fill('M80 105L69 99V111ZM80 105L91 99V111Z',DK)+dot(80,130,2.5,'#d9a520')+dot(80,141,2.5,'#d9a520'),
  cap:()=>cap('#ffcf4a','#eaa91e'),
  front:()=>'<g fill="#ffcf4a" stroke="#d9971a" stroke-width="2"><ellipse cx="24" cy="184" rx="15" ry="5"/><ellipse cx="24" cy="177" rx="15" ry="5"/><ellipse cx="24" cy="170" rx="15" ry="5"/><ellipse cx="136" cy="184" rx="15" ry="5"/></g>',
  L:['M60 108Q38 118 42 138',42,142],R:['M101 108Q124 112 126 92',126,88],eye:'happy',mouth:'grin',
  prop:()=>`<g transform="rotate(12 128 76)">${fill('M112 66H146V84H112Z','#7fd6a4')+fill('M116 60H150V78H116Z','#b5efca')+dot(133,69,5,'#4aa874')}</g>`+fill('M22 42l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM146 118l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z','#fff')},
chill:{arm:'#ff8a80',
  body:()=>line('M70 146V174M91 146V174',SK,12)+line('M70 146V156M91 146V156','#6bb8f2',19)+fill(SHOE,'#fff')+fill('M57 101Q80 92 104 101L105 150H56Z','#ff8a80')+fill('M56 122H105V132H56Z','#fff'),
  cap:()=>cap('#6bb8f2','#3e8fd0'),front:()=>'',L:['M60 110Q38 124 48 142',48,142],R:['M101 110Q124 112 128 90',129,86],eye:'dots',mouth:'smile'},
worn:{arm:'#a9b8a0',
  body:()=>line('M70 146V176','#8b93a8',16)+line('M91 146V166','#8b93a8',16)+line('M91 166V176',SK,11)+fill(SHOE,'#b9a48a')+fill('M57 101Q80 92 104 101L106 148L99 155L92 146L85 156L77 147L70 155L63 147L55 153Z','#a9b8a0')+fill('M63 118L74 114L76 125L66 128Z',SK)+fill('M88 128H101V141H88Z','#d98f5c')+line('M86 132H90M99 137H103M92 126V130M97 139V143',DK,2),
  cap:()=>cap('#8a93b0','#69728f')+fill('M58 34H70V45H58Z','#d98f5c')+line('M56 37H60M68 42H72',DK,2),
  front:()=>'',L:['M59 110Q46 126 50 148',50,148],R:['M102 110Q115 126 111 148',111,148],eye:'dots',mouth:'frown',face:WORRY+fill('M106 84Q111 92 106 95Q101 92 106 84Z','#7cc4f7')},
broke:{arm:'#7f8a6d',long:1,
  body:()=>fill('M26 138L14 122L60 128V142ZM134 138L148 124L100 128V142Z','#a8743f')+fill('M26 136H134V150H26Z','#7d532a')+fill('M50 152Q46 104 80 100Q114 104 112 152Z','#7f8a6d')+fill('M80 100Q92 116 84 152H112Q114 104 80 100Z','#69745a')+line('M58 122L66 120M62 134L72 132M96 118L104 121','#c5cdb4',3),
  cap:()=>cap('#857a86','#665c69')+fill('M96 25L104 36L93 38Z',SK)+fill('M118 53L124 49L127 57L121 60Z','#43287a'),
  front:()=>fill('M26 140H134L128 188H32Z','#c98f55')+fill('M76 140H88L87 158H77Z','#e6c594')+line('M42 174H58M42 180H52','#95652f',3)+fill('M112 172H150Q148 188 138 188H124Q114 188 112 172Z','#e9e3f2')+'<ellipse cx="131" cy="172" rx="19" ry="4" fill="#a99cbd"/><ellipse cx="128" cy="172" rx="6" ry="2" fill="#ffcf4a"/>',
  L:null,R:null,eye:'half',mouth:'wobble',face:line('M60 62L74 58M103 62L89 58',DK,3.5)+TEAR,always:line('M68 95V97M75 97V99M82 98V100M89 97V99M95 94V96','#a5775a',2.5)}
};
// ----- ท่าทาง: ใช้ได้กับทุกชุด (hands: วาดแขนไว้หน้าตัวน้อง) -----
const wallet=open=>open?fill('M54 112H106V136Q106 140 102 140H58Q54 140 54 136Z','#8a4f2a')+fill('M58 116H102V126H58Z','#3d2212')+line('M80 126V140','#6b3a1c',2)+line('M102 108Q112 112 122 104','#fff',1.5,'stroke-dasharray="2 5"')+fill('M130 98L120 91V105Z','#e9e3f2')+fill('M130 98L140 91V105Z','#fff')+line('M130 94V102',DK,3):fill('M58 110H102Q106 110 106 114V136Q106 140 102 140H58Q54 140 54 136V114Q54 110 58 110Z','#a9622f')+fill('M88 119H108V131H88Z','#8a4f2a')+dot(95,125,3,'#ffcf4a');
const POSE={
joy:{L:['M60 108Q30 102 24 66',23,61],R:['M101 108Q138 100 146 34',147,29],eye:'happy',mouth:'grin'},
eat:{hands:1,L:['M60 110Q38 130 58 128',61,126],R:['M101 110Q126 124 106 108',104,105],eye:'yum',mouth:'chew',prop:()=>line('M104 105L84 88M108 108L87 91','#e6c594',3)+fill('M56 112H104Q102 134 88 136H72Q58 134 56 112Z','#fff')+fill('M57 118H103L102 123H58Z','#ff8a80')+'<ellipse cx="80" cy="112" rx="24" ry="5" fill="#ffdf9b"/>'+line('M66 111q5-4 9 0t9 0 9 0','#e0a848',2.5)},
pay:{L:['M60 110Q42 124 48 142',48,142],R:['M101 110Q122 124 138 112',139,111],eye:'side',mouth:'flat',prop:()=>`<g transform="rotate(-10 150 104)">${fill('M134 96H166V113H134Z','#b5efca')+dot(150,104.5,4.5,'#4aa874')}</g>`},
shop:{hands:1,L:['M60 110Q36 122 44 134',46,136],R:['M101 110Q118 126 130 110',131,107],eye:'happy',mouth:'smile',prop:()=>line('M122 122Q122 108 131 108Q140 108 140 122','#fff',3)+fill('M113 120H149L152 154H110Z','#ff8a80')+fill('M113 120H149L150 128H112Z','#e86f66')+dot(131,140,6,'#fff')},
travel:{hands:1,L:['M60 110Q34 116 29 132',28,134],R:['M101 110Q126 112 146 96',149,93],eye:'side',mouth:'smile',prop:()=>line('M20 150V134H36V150','#fff',3)+'<rect x="8" y="148" width="40" height="38" rx="6" fill="#6bb8f2"/>'+line('M18 148V186M38 148V186','#3e8fd0',4)+dot(16,188,3,DK)+dot(40,188,3,DK)},
home:{hands:1,L:['M60 110Q40 128 32 118',32,117],R:['M101 110Q124 114 130 94',131,91],eye:'happy',mouth:'smile',prop:()=>fill('M12 96L32 78L52 96Z','#ff8a80')+fill('M17 95H47V116H17Z','#fff')+fill('M28 103H37V116H28Z','#6b4fa3')+`<circle cx="136" cy="74" r="7" fill="none" stroke="#ffcf4a" stroke-width="5"/>`+line('M134 82L130 98M131 95L137 97','#ffcf4a',4)},
study:{hands:1,L:['M60 110Q38 128 54 128',55,127],R:['M101 110Q124 128 107 128',106,127],eye:'down',mouth:'smile',face:'<g fill="#fff" fill-opacity=".35" stroke="#2a1748" stroke-width="3"><circle cx="68" cy="71" r="10"/><circle cx="95" cy="71" r="10"/></g>'+line('M78 70H85',DK,3),prop:()=>fill('M52 108Q68 102 80 109Q93 102 109 108V136Q93 130 80 137Q68 130 52 136Z','#3e8fd0')+fill('M56 107Q69 101 80 108V132Q69 126 56 131ZM105 107Q92 101 80 108V132Q92 126 105 131Z','#fff')+line('M62 112L74 113M62 119L74 120M87 113L99 112M87 120L99 119','#b89ce8',2)},
care:{hands:1,L:['M60 110Q42 124 48 142',48,142],R:['M101 110Q120 134 94 126',91,125],eye:'yum',mouth:'smile',face:`<g transform="rotate(-20 104 82)"><rect x="95" y="78" width="18" height="8" rx="4" fill="#fff"/>${dot(104,82,2,'#ff8a80')}</g>`,prop:()=>line('M76 112C70 100 54 106 62 120L76 132L90 120C98 106 82 100 76 112Z','#fff',6)+fill('M76 112C70 100 54 106 62 120L76 132L90 120C98 106 82 100 76 112Z','#ff5f57')},
fun:{L:['M60 108Q30 102 24 66',23,61],R:['M101 110Q126 124 122 138',122,140],eye:'happy',mouth:'grin',top:()=>line('M42 66C40 4 120 4 118 66',DK,5)+'<rect x="34" y="56" width="14" height="24" rx="7" fill="#ff8a80"/><rect x="112" y="56" width="14" height="24" rx="7" fill="#ff8a80"/>',prop:()=>line('M140 34V16L152 12V30','#fff',3)+dot(136,35,4.5,'#fff')+dot(148,31,4.5,'#fff')+line('M12 36V22','#b89ce8',3)+dot(8,37,4,'#b89ce8')},
shock:{hands:1,L:['M60 112Q28 112 43 86',45,85],R:['M101 112Q134 112 118 86',116,85],eye:'wide',mouth:'oh'},
sad:{hands:1,L:['M60 110Q38 130 54 130',55,129],R:['M101 110Q124 130 107 130',106,129],eye:'down',mouth:'wobble',face:WORRY+TEAR2,prop:()=>wallet(true)},
hug:{hands:1,L:['M60 110Q36 132 66 130',69,129],R:['M101 110Q126 126 94 118',91,117],eye:'side',mouth:'flat',face:WORRY,prop:()=>wallet(false)},
write:{hands:1,L:['M60 110Q38 132 56 130',58,130],R:['M101 110Q124 128 103 120',101,119],eye:'down',mouth:'smile',prop:()=>'<rect x="58" y="104" width="32" height="34" rx="3" fill="#fff" transform="rotate(-5 74 121)"/>'+line('M64 113L80 112M64 120L82 119M65 127L76 126','#b89ce8',2.5)+line('M106 108L88 126','#ffcf4a',5)+line('M87 127L86 128',DK,3)},
shrug:{L:['M60 110Q42 134 24 112',22,109],R:['M101 110Q120 134 138 112',140,109],eye:'up',mouth:'tiny'},
think:{hands:1,L:['M60 110Q42 124 48 142',48,142],R:['M101 112Q130 122 98 104',95,102],eye:'up',mouth:'flat',prop:()=>line('M136 24Q136 12 146 12Q156 13 154 22Q152 28 146 30V35','#ffdf6b',5)+dot(146,44,3.5,'#ffdf6b')}
};
const PROP_AT={travel:'translate(-8 0)',home:'translate(0 34)',fun:'',think:'translate(4 -8)',pay:'translate(-10 26)',shop:'translate(4 22)'};
const POSE_NAME={joy:'ดีใจ',eat:'กินข้าว',pay:'จ่ายเงิน',shop:'ถือถุง',travel:'ลากกระเป๋า',home:'ถือกุญแจบ้าน',study:'อ่านหนังสือ',care:'กอดหัวใจ',fun:'ฟังเพลง',shock:'ตกใจ',sad:'เปิดกระเป๋าว่าง',hug:'กอดกระเป๋าตัง',write:'จดบันทึก',shrug:'ยักไหล่',think:'คิด'};
// แขน: ผิวก่อน แล้วทับด้วยแขนเสื้อ (เสื้อแขนสั้นทับแค่ช่วงไหล่)
const arm=(o,a)=>a?line(a[0],SK,12)+(o.long?line(a[0],o.arm,13):line(a[0],o.arm,17,'pathLength="100" stroke-dasharray="24 200"'))+dot(a[1],a[2],7,SK):'';
function pet(k,ps,mk=prefs.mascot){
  const M0=MASCOT[mk];
  if(M0.img){
    // รูปนิ่ง: เปลี่ยนมือกับหน้าไม่ได้ เลยวางของประกอบของท่านั้นไว้หน้าตัวแทน
    const pic=M0.pics?.[k]?.[ps],[x,y,w,h]=pic||M0.box[k],pr=!pic&&POSE[ps]?.prop;
    return `<svg viewBox="0 0 160 194" role="img" aria-label="มาสคอต ${MOOD[k]} ${POSE_NAME[ps]||''}"><ellipse cx="80" cy="188" rx="62" ry="5" fill="#2a1748" opacity=".5"/><g class="bob"><image href="${M0.img}-${k}${pic?'-'+ps:''}.webp" x="${x}" y="${y}" width="${w}" height="${h}"/>${pr?`<g transform="${PROP_AT[ps]||'translate(0 18)'}">${pr()}</g>`:''}</g></svg>`;
  }
  SK=M0.skin;
  const o=OUTFIT[k],q=POSE[ps]||o,arms=arm(o,q.L)+arm(o,q.R),prop=q.prop?q.prop():'';
  const head=M0.back()+dot(80,64,36,SK)+'<g fill="#ff9d8a" opacity=".7"><ellipse cx="58" cy="79" rx="6" ry="4"/><ellipse cx="104" cy="79" rx="6" ry="4"/></g>'+M0.muzzle+'<g class="eye">'+EYE[q.eye]+'</g>'+MOUTH[q.mouth]+(o.always||'')+(q.face||'')+o.cap()+(q.top?q.top():'');
  // ชุดคนรวยถือแบงก์: มืออยู่หน้าแบงก์, ท่า hands: ของอยู่หน้าตัว แล้วแขนทับ
  return `<svg viewBox="0 0 160 194" role="img" aria-label="มาสคอต ${MOOD[k]} ${POSE_NAME[ps]||''}"><ellipse cx="80" cy="188" rx="62" ry="5" fill="#2a1748" opacity=".5"/><g class="bob">${M0.tail&&k!=='broke'?line('M98 146Q134 158 132 126',M0.tail,9):''}${o.body()}${q.hands?'':prop+arms}${head}${o.front()}${q.hands?prop+arms:''}</g></svg>`;
}
// ---------- โปรไฟล์: ธีมและมาสคอต ----------
let prefs={theme:'auto',mascot:'cap'};
try{const o=JSON.parse(localStorage.getItem('prefs'));if(['auto','light','dark'].includes(o.theme))prefs.theme=o.theme;if(Object.hasOwn(MASCOT,o.mascot))prefs.mascot=o.mascot}catch(e){}
const root=document.documentElement,theme0=root.dataset.theme,phone=navigator.maxTouchPoints>0&&'standalone' in navigator,standalone=navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
function drawPrefs(){
  if(prefs.theme!=='auto')root.dataset.theme=prefs.theme;else if(theme0)root.dataset.theme=theme0;else delete root.dataset.theme;
  document.querySelectorAll('#theme button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===prefs.theme));
  $('masc').innerHTML=Object.keys(MASCOT).map(k=>`<button data-v="${k}" aria-pressed="${k===prefs.mascot}">${pet('chill','',k)}${MASCOT[k].name}</button>`).join('');
  $('infV').textContent=VERSION;$('upd').hidden=preview;
  $('infW').textContent=preview?'หน้าเดโม':standalone?'ไอคอนบนหน้าโฮม':'เบราว์เซอร์';
  $('infT').textContent=standalone?'ถูกที่แล้ว จดจากไอคอนนี้ที่เดียว และสำรองข้อมูลเดือนละครั้ง':'ข้อมูลของเบราว์เซอร์ เดโม และไอคอนบนหน้าโฮมแยกกันคนละชุด เลือกจดที่เดียว แนะนำให้ใช้ไอคอน';
}
const setPref=(k,v)=>{prefs[k]=v;try{localStorage.setItem('prefs',JSON.stringify(prefs))}catch(e){}drawPrefs()};
$('theme').onclick=e=>{const b=e.target.closest('button');if(b)setPref('theme',b.dataset.v)};
$('masc').onclick=e=>{const b=e.target.closest('button');if(b){setPref('mascot',b.dataset.v);drawBody();drawSum();$('masc').querySelector(`[data-v=${b.dataset.v}]`)?.focus()}};

let shown='',pose='idle';
const warm=new Map();
const drawBody=()=>{
  $('pet').innerHTML=pet(shown,pose);
  const m=MASCOT[prefs.mascot];for(const q in m.pics?.[shown]||{}){const f=`${m.img}-${shown}-${q}.webp`;if(!warm.has(f)){const i=new Image;i.src=f;warm.set(f,i)}}
};
function drawPet(c){
  // ยังไม่จดอะไร หรือยังไม่มีเรตหยวน = ท่าสบายๆ รอไว้ก่อน
  let k='chill',t='รอจดเงินอยู่นะ';
  if(c.state==='future')t='ยังไม่ถึงเดือนนี้';
  else if(c.state==='past'){if(c.L.length)c.left<0?(k='broke',t=MOOD[k]):t='เดือนนั้นรอดมาได้'}
  else if(c.any){
    if(c.money<=0)k='broke',t=MOOD[k];
    else if(!rate)t='ใส่เรตหยวนก่อนนะ';
    else k=moodOf(Math.round(c.pace/rate.v/100)),t=MOOD[k];
  }
  if(k!==shown){shown=k;pose='idle';drawBody()}
  $('petT').textContent=t;
}

function draw(){
  copyOut();$('infN').textContent=items.length+' รายการ';
  const c=calc();
  $('mon').textContent=M[c.m-1]+(c.y===new Date().getFullYear()?'':' '+c.y);
  const yuan=v=>rate&&v>0?' (ราว '+fmt(Math.round(v/rate.v/100)*100,'¥')+')':'';
  const B=x=>fmt(Math.floor(x/100)*100),head=(l,g,u)=>{$('lead').textContent=l;$('big').textContent=g;$('sub').textContent=u};
  if(c.state==='past')head('สิ้นเดือนนั้นเหลือ',fmt(c.left),'ใช้เฉลี่ยวันละ '+fmt(Math.round(c.out/c.n)));
  else if(c.state==='future')head('จดล่วงหน้าไว้',fmt(c.left),'เงินเข้าลบเงินออกของเดือนนี้');
  else if(!c.any)head('วันนี้ใช้ได้อีก','฿0','จดเงินเข้า หรือใส่เงินที่มีอยู่ แล้วแอปจะหารให้');
  else if(c.money<=0)head('เงินที่มี',c.money<0?'ติดลบ '+fmt(-c.money):'หมดแล้ว','อีก '+c.days+(cycle.pay?' วันกว่าเงินจะเข้า':' วันกว่าจะหมดเดือน'));
  else head((c.rest<0?'งบวันนี้':'วันนี้ใช้ได้อีก')+yuan(c.rest),c.rest<0?'เกิน '+fmt(-c.rest):B(c.rest),`งบวันละ ${B(c.daily)} ใช้ไป ${fmt(c.tod)}\n`+(c.tmr===null?(cycle.pay?'พรุ่งนี้เงินเข้าแล้ว':'วันนี้วันสุดท้ายของเดือน'):'พรุ่งนี้จะได้วันละ '+B(c.tmr)));
  $('openPay').hidden=c.state!=='now';
  const isPay=cycle.pay&&month(c.pay,cycle.pay.day,-1)===today()&&!c.L.some(x=>x.type==='in'&&x.date===today());
  $('openPay').textContent=!cycle.pay?'ตั้งวันเงินเข้า (ตอนนี้คิดถึงสิ้นเดือน)':isPay?'วันนี้วันเงินเข้า อย่าลืมจด':`เงินเข้า ${dShort(c.pay)} อีก ${c.days} วัน`;
  $('carry').hidden=!c.carry||c.state==='future';$('carry').textContent='เหลือ รวมยอดยกมา '+fmt(c.carry)+' แล้ว';
  $('big').style.fontSize=Math.min(64,Math.max(20,$('big').clientWidth/($('big').textContent.length*.62)))+'px';
  drawPet(c);drawSum();
  const mx=Math.max(...c.per,1);
  $('days').innerHTML=c.per.map((v,i)=>`<i class="${c.state==='now'&&i+1===c.d?'now':c.state==='future'||(c.state==='now'&&i+1>c.d)?'next':''}" style="height:${v/mx*100}%"></i>`).join('');
  $('days').setAttribute('aria-label','รายจ่ายแต่ละวัน สูงสุด '+fmt(Math.max(...c.per)));
  $('last').textContent=c.n;
  $('sIn').textContent=fmt(c.inn);$('sOut').textContent=fmt(c.out);$('sLeft').textContent=fmt(c.left);
  const cs=Object.entries(c.cat).sort((a,b)=>b[1]-a[1]);
  $('cats').hidden=!cs.length;
  $('cats').innerHTML='<h2>จ่ายไปกับอะไร</h2>'+cs.map(([k,v])=>`<div class="cat"><span>${esc(k)}</span><b>${fmt(v)}</b><div><i style="width:${v/cs[0][1]*100}%"></i></div></div>`).join('');
  const by={};for(const x of c.L)(by[x.date]??=[]).push(x);
  $('list').innerHTML=Object.keys(by).sort().reverse().map(d=>{const o=by[d].reduce((s,x)=>s+(x.type==='out'?x.thb:0),0),D=new Date(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8));
    return `<div class="dh"><span>${d===today()?'วันนี้':DW[D.getDay()]+' '+D.getDate()}</span><span>${o?'จ่าย '+fmt(o):''}</span></div>`+by[d].sort((a,b)=>b.at-a.at).map(x=>`<button class="it" data-id="${esc(x.id)}"><b>${esc(x.cat==='อื่นๆ'&&x.note?x.note:x.cat)}</b><b class="a ${x.type}">${x.type==='in'?'+':'-'}${fmt(x.thb)}</b><small>${esc(x.cat==='อื่นๆ'&&x.note?'อื่นๆ':x.note)}</small><small class="a">${x.cur==='CNY'?fmt(x.amt,'¥')+' × '+x.rate:''}</small></button>`).join('')}).join('')||'<p class="empty">เดือนนี้ยังไม่มีรายการ</p>';
  $('rateT').innerHTML=rate?`1 หยวน = ${rate.v} บาท (${rate.date===today()?'วันนี้':esc(rate.date)}${rate.src==='er'?', <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a>':rate.src==='me'?', กรอกเอง':''})`:'ยังไม่มีเรตหยวน กรอกได้ตอนจดรายการแรก';
}

// ---------- เรตแลกเปลี่ยน: ดึงวันละครั้ง ถ้าไม่ได้ใช้ค่าล่าสุดที่เคยมี ----------
async function getRate(){
  if(preview||rate?.date===today())return; // เรตที่กรอกเองวันนี้ให้อยู่จนหมดวัน
  const g=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(8000),credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw 0;return r.json()};
  for(const [src,u,pick] of [['fr','https://api.frankfurter.dev/v2/rate/cny/thb',j=>j.rate],['er','https://open.er-api.com/v6/latest/CNY',j=>j.rates.THB]])try{
    const v=+Number(pick(await g(u))).toFixed(4);if(!okRate(v))throw 0;
    const had=rate;rate={v,src,date:today()};store(t=>t.objectStore('meta').put(rate,'rate'),true);const was=shown;draw();if(!had||was!==shown)idle();
    if(F&&!F.id&&!F.touched&&$('dlg').open){$('rate').value=v;conv()}
    return;
  }catch(e){}
}

// ---------- หน้าสรุป: เค้กรายจ่ายรายวัน / รายเดือน ----------
const HUE={'อาหาร':'#ffb35c','เดินทาง':'#6bb8f2','ค่าห้อง น้ำ ไฟ':'#ff8a80','ของใช้':'#ffdf6b','การเรียน':'#7fd6a4','สุขภาพ':'#ff9ecb','บันเทิง':'#b89ce8','อื่นๆ':'#d8cbb8'};
const SHORT={'ค่าห้อง น้ำ ไฟ':'ค่าห้อง'};
const S={d:{at:today(),sel:null},m:{at:today().slice(0,7),sel:null}};
// ปัดเป็น % เต็มให้รวมได้ 100 พอดี: ปัดลงก่อน แล้วแจกส่วนที่ขาดให้ตัวที่เศษเยอะสุด
function percents(v){const t=v.reduce((a,b)=>a+b,0),r=v.map(x=>x/t*100),o=r.map(Math.floor);let left=100-o.reduce((a,b)=>a+b,0);r.map((x,i)=>[x-o[i],i]).sort((a,b)=>b[0]-a[0]).slice(0,left).forEach(x=>o[x[1]]++);return o}
const pcOf=n=>n<1?'<1%':n+'%';
function cake(g){
  const C=180,Y=140,r=74,pt=(a,q)=>[C+Math.sin(a)*q,Y-Math.cos(a)*q],f=n=>n.toFixed(1),ring=Array.from({length:26},(_,i)=>{const [x,y]=pt(i/26*Math.PI*2,77);return dot(f(x),f(y),9.5,'#fff6e6')}).join('');
  const plate='<ellipse cx="180" cy="152" rx="98" ry="94" fill="#2a1748" opacity=".45"/>'+dot(C,Y,96,'#e9e0f7')+dot(C,Y,90,'#fff');
  if(!g.length)return plate+`<circle cx="180" cy="140" r="66" fill="none" stroke="#e9e0f7" stroke-width="3"/>`+dot(168,150,3,'#e6bd9a')+dot(190,158,2.5,'#e6bd9a')+dot(196,138,2,'#e6bd9a');
  let a=0;const T=g.reduce((t,x)=>t+x.v,0);
  g.forEach(x=>{x.a0=a;a+=x.v/T*Math.PI*2;x.a1=a;x.mid=(x.a0+x.a1)/2});
  const slices=g.map(x=>{const [x0,y0]=pt(x.a0,r),[x1,y1]=pt(x.a1,r),big=x.a1-x.a0>Math.PI?1:0,[mx,my]=pt(x.mid,x.on&&g.length>1?11:0);
    const d=g.length===1?`M${C} ${Y-r}A${r} ${r} 0 1 1 ${C-.01} ${Y-r}Z`:`M${C} ${Y}L${f(x0)} ${f(y0)}A${r} ${r} 0 ${big} 1 ${f(x1)} ${f(y1)}Z`;
    return `<path class="sl" data-k="${x.k}" d="${d}" fill="${HUE[x.k]}" stroke="#fff6e6" stroke-width="3" stroke-linejoin="round" style="transform:translate(${f(mx-C)}px,${f(my-Y)}px)"/>`}).join('');
  // ป้ายชี้: แยกซ้ายขวา แล้วดันกันไม่ให้ทับ
  // ชิ้นเล็กกว่า 5% ตั้งแต่ 2 ชิ้นขึ้นไป รวมเป็นป้ายเดียว รายละเอียดอยู่ในรายการด้านล่าง
  const tiny=g.filter(x=>x.p<5),lab=tiny.length>1?[...g.filter(x=>x.p>=5),{k:`อีก ${tiny.length} หมวด`,p:tiny.reduce((t,x)=>t+x.p,0),mid:(tiny[0].a0+tiny.at(-1).a1)/2}]:g;
  let tags='';
  for(const side of [1,-1]){
    const L=lab.filter(x=>(Math.sin(x.mid)>=0?1:-1)===side).map(x=>({x,y:pt(x.mid,104)[1]})).sort((p,q)=>p.y-q.y),gap=Math.min(40,250/Math.max(L.length,1));
    L.forEach((o,i)=>{o.y=Math.max(o.y,i?L[i-1].y+gap:20)});
    for(let i=L.length-1,m=262;i>=0;i--){L[i].y=Math.min(L[i].y,m);m=L[i].y-gap}
    L.forEach(({x,y})=>{const [ax,ay]=pt(x.mid,r-8),bx=C+side*108,tx=C+side*114;
      tags+=line(`M${f(ax)} ${f(ay)}L${f(bx)} ${f(y)}`,'#fff',1.6)+dot(f(ax),f(ay),3.5,'#fff')+`<text x="${tx}" y="${f(y-1)}" text-anchor="${side>0?'start':'end'}"><tspan class="pct">${pcOf(x.p)}</tspan><tspan x="${tx}" dy="16">${SHORT[x.k]||x.k}</tspan></text>`});
  }
  return plate+ring+slices+tags;
}
const SAY={'อาหาร':'กินเก่งนะเรา','เดินทาง':'ออกไปเที่ยวบ่อยนะ','ค่าห้อง น้ำ ไฟ':'ที่ซุกหัวนอน จำเป็นๆ','ของใช้':'ถุงเต็มมือเลย','การเรียน':'ลงทุนกับสมอง คุ้ม','สุขภาพ':'ดูแลตัวเองดีมาก','บันเทิง':'ความสุขก็สำคัญนะ','อื่นๆ':'ไปลองดูว่ามีอะไรบ้าง'};
function drawSum(){
  const old=$('swipe').contains(document.activeElement)?[document.activeElement.closest('.sp').id,document.activeElement.dataset]:null;
  for(const w of ['d','m']){
    const st=S[w],L=items.filter(x=>x.type==='out'&&(w==='d'?x.date===st.at:x.date.startsWith(st.at))),by={};
    for(const x of L)(by[x.cat]??={k:x.cat,v:0,L:[]}).v+=x.thb,by[x.cat].L.push(x);
    const g=Object.values(by).filter(x=>x.v>0).sort((a,b)=>b.v-a.v||(a.k<b.k?-1:1)),T=g.reduce((t,x)=>t+x.v,0);
    percents(g.map(x=>x.v)).forEach((n,i)=>g[i].p=n);
    if(!g.some(x=>x.k===st.sel))st.sel=null;
    const top=g.find(x=>x.k===st.sel)||g[0];g.forEach(x=>x.on=x.k===st.sel);
    const t=today(),now=w==='d'?st.at===t:st.at===t.slice(0,7),yr=+st.at.slice(0,4)===+t.slice(0,4)?'':' '+st.at.slice(0,4);
    const name=w==='d'?(now?'วันนี้':dShort(st.at)+yr):M[+st.at.slice(5,7)-1]+yr,nw=w==='d'?'วัน':'เดือน';
    const say=!top?(now?`${w==='d'?'วันนี้':'เดือนนี้'}ยังไม่ได้จ่ายเลย จานยังสะอาดอยู่`:`${nw}นั้นไม่ได้จ่ายอะไรเลย`):st.sel?`${top.k} ${fmt(top.v)} จาก ${top.L.length} รายการ ${SAY[top.k]}`:g.length===1?`จ่ายแค่${top.k}อย่างเดียว ${SAY[top.k]}`:`หมดไปกับ${top.k}เยอะสุด ${pcOf(top.p)} ${SAY[top.k]}`;
    $('sp'+w).innerHTML=`<div class="top2"><div class="w"><div class="nav"><button data-go="-1" aria-label="${nw}ก่อนหน้า">‹</button><b>${name}<br><span style="font-size:15px;font-weight:500;color:#ddd0f7">จ่ายไป ${fmt(T)}</span></b><button data-go="1" aria-label="${nw}ถัดไป">›</button></div>
<svg class="cake" viewBox="0 0 360 276" role="img" aria-label="${esc(g.length?'สัดส่วนรายจ่าย '+g.map(x=>x.k+' '+pcOf(x.p)).join(' '):'ยังไม่มีรายจ่าย')}">${cake(g)}</svg>
<div class="tell">${pet(shown||'chill',top?KEYPOSE[top.k]:'idle')}<p role="status">${esc(say)}</p></div></div></div>
<div class="w" style="padding-top:14px">${g.map(x=>`<button class="sr" data-k="${x.k}" aria-pressed="${x.on}"><i style="background:${HUE[x.k]}"></i><b>${x.k}</b><span class="n">${fmt(x.v)}</span><span class="p">${pcOf(x.p)}</span>${x.on?`<small>${x.L.slice().sort((a,b)=>b.thb-a.thb).slice(0,5).map(i=>esc((i.note||(w==='m'?dShort(i.date):'ไม่มีโน้ต'))+' '+fmt(i.thb))).join('<br>')}${x.L.length>5?'<br>และอีก '+(x.L.length-5)+' รายการ':''}</small>`:''}</button>`).join('')}</div>`;
  }
  if(old){const q=old[1].k?`.sr[data-k="${old[1].k}"]`:old[1].go?`[data-go="${old[1].go}"]`:'';if(q)$(old[0]).querySelector(q)?.focus({preventScroll:true})}
}
const swipe=$('swipe'),segMark=()=>{const k=Math.round(swipe.scrollLeft/swipe.clientWidth)?'m':'d';$('sseg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===k))};
swipe.addEventListener('scroll',segMark,{passive:true});segMark();
$('sseg').onclick=e=>{const b=e.target.closest('button');if(b)swipe.scrollTo({left:b.dataset.v==='m'?swipe.clientWidth:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
swipe.onclick=e=>{
  const w=e.target.closest('.sp')?.id.slice(2),go=e.target.closest('[data-go]'),k=e.target.closest('[data-k]');if(!w)return;
  if(go){const n=+go.dataset.go,a=S[w].at;S[w].sel=null;S[w].at=w==='d'?iso(new Date(+a.slice(0,4),+a.slice(5,7)-1,+a.slice(8)+n)):month(a+'-01',1,n).slice(0,7)}
  else if(k)S[w].sel=S[w].sel===k.dataset.k?null:k.dataset.k;else return;
  drawSum();
};

// ---------- หน้าเรต: เรตย้อนหลัง ----------
const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return iso(d)};
const pc=x=>(x>0?'+':x<0?'-':'')+Math.abs(x).toFixed(2)+'%',dir=x=>Math.abs(x)<.005?'':x>0?'up':'dn';
let hist=null,tried=0,range=30,sel=null,fxBusy=false;
// ตัวอย่างสำหรับหน้าเดโม ซึ่งต่อเว็บนอกไม่ได้
const sample=()=>{const o=[];for(let n=99;n>=0;n--){const w=new Date();w.setDate(w.getDate()-n);if(w.getDay()%6)o.push([iso(w),+(5.068+.07*Math.sin(n/11)+.02*Math.sin(n*1.7)+.012*Math.cos(n*3.1)).toFixed(4)])}return{at:Date.now(),rows:o}};
async function getHist(force){
  if(preview){hist=sample();return drawFx()}
  if(fxBusy||!force&&(Date.now()-tried<6e5||hist&&Date.now()-hist.at<6*36e5))return;
  fxBusy=true;tried=Date.now();drawFx();
  try{
    const r=await fetch('https://api.frankfurter.dev/v2/rates?base=cny&quotes=thb&from='+ago(100),{signal:AbortSignal.timeout(12000),credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw 0;
    const m=new Map((await r.json()).filter(x=>x.quote==='THB'&&okDate(x.date)&&okRate(+x.rate)).map(x=>[x.date,+x.rate]));
    if(m.size<2)throw 0;
    hist={at:Date.now(),rows:[...m].sort((a,b)=>a[0]<b[0]?-1:1)};store(t=>t.objectStore('meta').put(hist,'hist'),true);
  }catch(e){}
  fxBusy=false;drawFx();
}
function drawFx(){
  const ok=hist?.rows.length>1;$('fxBox').hidden=$('fxM').hidden=!ok;$('fxT').hidden=ok||fxBusy;
  if(!ok){$('fxH').textContent='บาทแลกหยวน';$('fxR').textContent=fxBusy?'กำลังดึงเรต':'ดึงเรตไม่ได้';$('fxR').style.fontSize='34px';$('fxC').textContent=fxBusy?'':'เน็ตหลุด หรือเน็ตที่ใช้อยู่เข้าเว็บเรตไม่ได้';$('fxC').className='fxd';$('fxV').hidden=true;return}
  // แต่ละวัน: [วันที่, 1 หยวนต้องใช้กี่บาท, ขึ้นลงกี่ %] ค่าขึ้น = จ่ายบาทมากขึ้น = แลกแพง
  const all=hist.rows.map((x,i,a)=>i?[x[0],x[1],(x[1]/a[i-1][1]-1)*100]:null).filter(Boolean),z=all.at(-1);
  $('fxH').textContent=(preview?'ตัวอย่าง ไม่ใช่เรตจริง · ':'')+'1 หยวน ต้องใช้'+(preview?'':' ('+dShort(z[0])+')');
  $('fxR').textContent='฿'+z[1].toFixed(4);$('fxR').style.fontSize='56px';
  $('fxC').textContent=(dir(z[2])==='up'?'▲ ขึ้น ':dir(z[2])==='dn'?'▼ ลง ':'เท่าเดิม ')+pc(z[2])+' จากวันก่อน';$('fxC').className='fxd '+dir(z[2]);
  const m30=all.filter(x=>x[0]>=ago(30)),avg=m30.reduce((t,x)=>t+x[1],0)/m30.length,df=(z[1]/avg-1)*100;
  $('fxV').hidden=m30.length<5;
  if(m30.length>=5){
    // เกณฑ์: ต่างจากค่าเฉลี่ย 30 วันเกิน 0.5% ถึงนับว่าถูกหรือแพง
    $('fxVt').textContent=df<=-.5?'ช่วงนี้แลกถูก':df>=.5?'ช่วงนี้แลกแพง':'ช่วงนี้ราคากลางๆ';
    const b=Math.round(Math.abs(z[1]-avg)*1000);
    $('fxVs').textContent=`${df<0?'ถูก':'แพง'}กว่าค่าเฉลี่ย 30 วัน ${Math.abs(df).toFixed(2)}% แลก ¥1,000 ${df<0?'จ่ายน้อยลง':'จ่ายเพิ่ม'}ราว ฿${b.toLocaleString('en-US')}`;
  }
  press($('rng'),String(range));
  const L=all.filter(x=>x[0]>=ago(range)),n=L.length;
  if(n<2){$('fxP').textContent='ช่วงนี้ยังมีข้อมูลไม่พอ';$('fxL').innerHTML=$('fxB').innerHTML='';$('fxT2').innerHTML='';return}
  const Wd=$('fxL').clientWidth||350,x=i=>8+i*(Wd-16)/(n-1),v=L.map(r=>r[1]).concat(m30.length>=5?avg:[]),lo=Math.min(...v),hi=Math.max(...v),y=r=>160-(r-lo)/(hi-lo||1)*128;
  if(!L.some(r=>r[0]===sel))sel=z[0];const si=L.findIndex(r=>r[0]===sel),S=L[si];
  const ay=y(avg),tag=(t,yy)=>`<text x="8" y="${yy}" fill="#ddd0f7">${t}</text>`;
  $('fxL').setAttribute('viewBox',`0 0 ${Wd} 190`);
  $('fxL').innerHTML=tag('฿'+hi.toFixed(4)+' แพงสุดของช่วงนี้',18)+`<path d="M${L.map((r,i)=>x(i).toFixed(1)+' '+y(r[1]).toFixed(1)).join('L')}L${x(n-1)} 172L${x(0)} 172Z" fill="#6b4fa3" opacity=".45"/>`+(m30.length>=5?`<path d="M8 ${ay}H${Wd-8}" stroke="#ffdf6b" stroke-width="1.5" stroke-dasharray="5 5"/>`:'')+`<path d="M${L.map((r,i)=>x(i).toFixed(1)+' '+y(r[1]).toFixed(1)).join('L')}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><path d="M${x(si)} 28V172" stroke="#ff8a80" stroke-width="1.5"/><circle cx="${x(si)}" cy="${y(S[1])}" r="6" fill="#ff8a80" stroke="#fff" stroke-width="2"/>`+tag('฿'+lo.toFixed(4)+' ถูกสุด',187)+(m30.length>=5?`<text x="${Wd-8}" y="187" text-anchor="end" fill="#ffdf6b">เส้นประ = เฉลี่ย 30 วัน</text>`:'');
  $('fxP').textContent=`${dShort(S[0])}  ฿${S[1].toFixed(4)}  ${pc(S[2])}  (แตะดูวันอื่น)`;
  const mp=Math.max(...L.map(r=>Math.abs(r[2])),.01),bw=Math.max(2,Math.min(26,(Wd-16)/n-2)),bx=i=>8+(i+.5)*(Wd-16)/n;
  $('fxB').setAttribute('viewBox',`0 0 ${Wd} 120`);
  $('fxB').innerHTML=`<path d="M8 60H${Wd-8}" stroke="var(--line)"/>`+L.map((r,i)=>{const h=Math.max(1,Math.abs(r[2])/mp*42);return`<rect x="${bx(i)-bw/2}" y="${r[2]>=0?60-h:60}" width="${bw}" height="${h}" rx="1.5" fill="var(--${dir(r[2])==='up'?'in':dir(r[2])==='dn'?'out':'line'})"${r[0]===S[0]?' stroke="var(--ink)" stroke-width="1.5"':''}/>`}).join('')+`<text x="8" y="13" fill="var(--mute)">+${mp.toFixed(2)}%</text><text x="8" y="117" fill="var(--mute)">-${mp.toFixed(2)}%</text>`;
  $('fxT2').innerHTML='<div class="fr h"><span>วันที่</span><span>1 หยวน</span><span>ขึ้นลง</span></div>'+L.slice().reverse().map(r=>`<div class="fr"><span>${dShort(r[0])}</span><span>฿${r[1].toFixed(4)}</span><b class="${dir(r[2])}">${pc(r[2])}</b></div>`).join('');
  const tap=mid=>e=>{const b=e.currentTarget.getBoundingClientRect(),q=(e.clientX-b.left-8)/(Wd-16),i=mid?Math.floor(q*n):Math.round(q*(n-1));sel=L[Math.max(0,Math.min(n-1,i))][0];drawFx()};
  $('fxL').onclick=tap(false);$('fxB').onclick=tap(true);
}
$('rng').onclick=e=>{const b=e.target.closest('button');if(b){range=+b.dataset.v;sel=null;drawFx()}};
$('fxT').onclick=()=>getHist(true);
const pg=$('pager'),tabs=document.querySelector('.tabs');
tabs.onclick=e=>{const b=e.target.closest('button');if(b)pg.scrollTo({left:b.dataset.p*pg.clientWidth,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
pg.addEventListener('scroll',()=>{const k=Math.round(pg.scrollLeft/pg.clientWidth);tabs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-current',i===k))},{passive:true});

// ---------- ฟอร์ม ----------
const press=(box,v)=>box.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));
function conv(){const a=num($('amount').value),r=num($('rate').value);$('conv').textContent=a>0&&r>0?fmt(Math.round(Math.round(a*100)*r)):'฿0'}
function form(){
  $('fT').textContent=F.id?'แก้รายการ':F.type==='in'?'จดเงินเข้า':'จดเงินออก';
  press($('types'),F.type);press($('curs'),F.cur);
  $('sym').textContent=F.cur==='CNY'?'¥':'฿';$('rateBox').hidden=F.cur!=='CNY';
  if(!CATS[F.type].includes(F.cat))F.cat=CATS[F.type][0];
  $('chips').innerHTML=CATS[F.type].map(k=>`<button type="button" data-v="${k}">${k}</button>`).join('');press($('chips'),F.cat);
  $('noteL').textContent=F.cat==='อื่นๆ'?'อื่นๆ คืออะไร':'โน้ต (ไม่ใส่ก็ได้)';
  $('del').hidden=!F.id;conv();
}
function openForm(x,type){
  let cur='CNY';try{cur=localStorage.cur||cur}catch(e){}
  F=x?{...x}:{type,cur,cat:CATS[type][0]};
  $('amount').value=x?x.amt/100:'';$('rate').value=x&&x.cur==='CNY'?x.rate:rate?rate.v:'';$('note').value=x?x.note:'';
  $('date').value=x?x.date:view===today().slice(0,7)?today():view+'-01';$('err').hidden=true;
  form();$('dlg').showModal();if(!x)$('amount').focus();
}
const pick=(box,key)=>$(box).addEventListener('click',e=>{const b=e.target.closest('button');if(b){F[key]=b.dataset.v;form()}});
pick('types','type');pick('curs','cur');pick('chips','cat');
$('amount').oninput=conv;$('rate').oninput=()=>{F.touched=1;conv()};
$('close').onclick=()=>$('dlg').close();
$('addOut').onclick=()=>openForm(null,'out');$('addIn').onclick=()=>openForm(null,'in');
$('list').onclick=e=>{const b=e.target.closest('.it');if(b)openForm(items.find(x=>x.id===b.dataset.id))};
// ---------- น้องพูด + ท่าทาง ----------
// เพิ่มบทพูดได้เลย {a}=ยอดที่จด {r}=วันนี้ใช้ได้อีก {o}=เกินงบวันนี้เท่าไร {t}=พรุ่งนี้ได้วันละ {n}=อีกกี่วันเงินเข้า
const LINES={
  wait:['จดเงินเข้าก่อนสิ เราจะได้รู้ว่ารวยหรือจน','ยังไม่มีเงินให้นับเลย เริ่มจดกันเถอะ'],
  norate:['ใส่เรตหยวนให้หน่อย เราจะได้รู้ว่าต้องแต่งตัวยังไง'],
  rich:['วันนี้ใช้ได้อีก {r} เลี้ยงชานมเราแก้วนึงสิ','มี {r} ในมือ รู้สึกหล่อขึ้นมาเลย','รวยขนาดนี้ เก็บไว้บ้างก็เท่ดีนะ','ชุดนี้แพงนะ อย่าทำให้เราต้องถอดคืน'],
  chill:['วันนี้มี {r} สบายๆ ไม่ต้องรีบ','กินข้าวได้ ชานมก็พอไหว','{r} กำลังดี ไม่จนไม่รวย','ใช้ตามนี้ไปเรื่อยๆ รอดถึงเงินเข้าแน่นอน'],
  worn:['เหลือ {r} เอง วันนี้กินโรงอาหารกันนะ','เสื้อเราเริ่มขาดแล้ว นายเห็นใช่มั้ย','ชานมพักก่อน น้ำเปล่าก็อร่อย','อีก {n} วันเงินเข้า กัดฟันไว้'],
  broke:['{r} สำหรับวันนี้ แบ่งมาม่ากันคนละครึ่งนะ','กล่องนี้กว้างอยู่ มานอนด้วยกันได้','อีก {n} วันเงินเข้า เราเชื่อในตัวนาย','ใครผ่านมา หยอดชามให้หน่อย'],
  empty:['เงินหมดแล้ว... อีก {n} วันกว่าจะเข้า','ในชามมีแต่ลม นายช่วยเช็กยอดจริงให้หน่อย'],
  done:['วันนี้ใช้ครบงบพอดีเป๊ะ เก่งมาก พอแค่นี้นะ','หมดโควตาวันนี้แล้ว ที่เหลือไว้พรุ่งนี้ {t}'],
  overIdle:['วันนี้เกินไป {o} แล้ว ปิดกระเป๋าก่อนมั้ย','พรุ่งนี้เหลือวันละ {t} นะ เราจดไว้แล้ว'],
  past:['เดือนเก่าแล้ว ดูไว้เป็นบทเรียน','ผ่านมาได้ก็เก่งแล้ว'],
  future:['ยังไม่ถึงเดือนนี้เลย ใจร้อนจัง'],
  in:['เงินเข้า {a} เย้! รักนายที่สุด','{a} มาแล้ว วันนี้ใช้ได้อีก {r}','กลิ่นเงินใหม่ {a} หอมมาก'],
  over:['จ่ายไป {a} เกินงบวันนี้ {o} แล้วนะ!','เดี๋ยวๆ {a} เลยเหรอ พรุ่งนี้เหลือวันละ {t} นะ','กระเป๋าร้องไห้แล้ว เกินมา {o}'],
  big:['{a}! ก้อนใหญ่เลยนะ วันนี้เหลือ {r}','หายไป {a} ในทีเดียว เราใจหายเลย'],
  up:['ได้ชุดใหม่แล้ว! วันนี้ใช้ได้อีก {r}','ชีวิตดีขึ้นแล้ว ขอบใจนะ'],
  down:['อ้าว เสื้อผ้าเราแย่ลงอีกแล้ว พรุ่งนี้เหลือวันละ {t}','{a} นี้ทำเราตกระดับเลยนะ'],
  back:['จดย้อนหลังให้แล้ว ความจำดีนี่'],
  plan:['จดล่วงหน้าแล้ว เดี๋ยวเรากันเงินไว้ให้'],
  edit:['แก้ให้แล้ว วันนี้ใช้ได้อีก {r}'],
  del:['ลบแล้ว เราไม่เห็นอะไรทั้งนั้น','หายไปแล้ว เหมือนไม่เคยจ่าย'],
  bill:['โอ้โห จดให้ {c} รายการรวด วันนี้ใช้ได้อีก {r}'],
  cycle:['รับทราบ เราหารเงินให้พออีก {n} วันแล้ว'],
  'อาหาร':['อร่อยมั้ย แบ่งเราคำนึงสิ','{a} อิ่มแล้วใช่มั้ย เหลือ {r}','กินอิ่มแล้วค่อยคิดเรื่องอื่น'],
  'เดินทาง':['เดินทางปลอดภัยนะ จดให้แล้ว {a}','ไปไหนมา ไม่ชวนกันเลย'],
  'ค่าห้อง น้ำ ไฟ':['ค่าที่ซุกหัวนอน จำเป็นๆ {a}','จ่ายแล้วสบายใจ มีไฟใช้ต่อ'],
  'ของใช้':['ของมันต้องมี... ใช่มั้ย {a}','ใช้ให้คุ้มนะ เหลือ {r}'],
  'การเรียน':['ลงทุนกับสมอง เราไม่ว่า','{a} นี้ขอเกรดคืนด้วยนะ'],
  'สุขภาพ':['ดูแลตัวเองด้วยนะ เรื่องนี้ไม่ต้องประหยัด','พักเยอะๆ นะ เงินหาใหม่ได้'],
  'บันเทิง':['สนุกมั้ย เหลือ {r} นะ','พักบ้างก็ดี {a} ถือว่าซื้อความสุข'],
  'อื่นๆ':['จดแล้ว {a} เหลือ {r}','อื่นๆ นี่คืออะไรนะ เราไม่ถามก็ได้']
};
const EMO={
  love:'<path d="M132 24C126 12 110 18 118 32L132 44L146 32C154 18 138 12 132 24Z" fill="#ff8a80"/>',
  shock:'<path d="M126 8H140L137 32H129Z" fill="#ffdf6b"/><circle cx="133" cy="40" r="4.5" fill="#ffdf6b"/>',
  sweat:'<path d="M128 14Q140 32 128 38Q116 32 128 14Z" fill="#9ad7ff"/>',
  spark:'<path d="M130 6l5 13 13 5-13 5-5 13-5-13-13-5 13-5Z" fill="#fff"/>',
  gloom:'<path d="M112 14V30M122 10V32M132 14V30" stroke="#b89ce8" stroke-width="4" stroke-linecap="round"/>'
};
// คำพูดแบบไหน ใช้ท่าไหน (ไม่มีในนี้ = ท่าปกติของชุด)
const KEYPOSE={norate:'think',empty:'sad',done:'joy',overIdle:'hug',past:'write',future:'think',in:'joy',over:'shock',big:'shock',up:'joy',down:'sad',back:'write',plan:'write',edit:'write',del:'shrug',bill:'write',cycle:'write','อาหาร':'eat','เดินทาง':'travel','ค่าห้อง น้ำ ไฟ':'home','ของใช้':'shop','การเรียน':'study','สุขภาพ':'care','บันเทิง':'fun','อื่นๆ':'pay'};
let lastLine='',calm;
function say(key,anim,emo,x={}){
  const c=calc(),f=v=>fmt(Math.floor(Math.max(v,0)/100)*100),v={a:x.a||'',c:x.c||'',r:f(c.rest),o:fmt(Math.max(-c.rest,0)),t:f(c.tmr??c.daily),n:c.days};
  let L=LINES[key];if(L.length>1)L=L.filter(t=>t!==lastLine);
  const t=lastLine=L[Math.floor(Math.random()*L.length)],b=$('say'),p=$('pet');
  b.textContent=t.replace(/\{(\w)\}/g,(_,k)=>v[k]);
  b.classList.remove('pop');p.className='';void p.offsetWidth; // เริ่มท่าใหม่ได้แม้ท่าเดิมยังไม่จบ
  b.classList.add('pop');p.className='a-'+anim;
  pose=KEYPOSE[key]||'idle';drawBody();
  // ท่าจากการจดค้างไว้ 10 วินาที แล้วกลับมาท่าปกติพร้อมบอกเงินของวันนี้
  clearTimeout(calm);if(x.a||x.c||key==='del'||key==='cycle')calm=setTimeout(()=>idle(),10000);
  if(emo&&!MASCOT[prefs.mascot].pics?.[shown]?.[pose]){const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','emo');g.innerHTML=EMO[emo];p.querySelector('svg')?.append(g)}
}
function coins(dir,cur){
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  $('coins').innerHTML=Array.from({length:dir==='in'?8:4},(_,i)=>`<i class="${dir}" style="--x:${Math.round((i%2?1:-1)*(12+Math.random()*48))}px;animation-delay:${i*90}ms">${cur==='CNY'?'¥':'฿'}</i>`).join('');
}
// พูดตามเงินที่เหลือตอนนี้: ตอนเปิดแอป แตะตัวน้อง หรือเปลี่ยนเดือน
function idle(anim='hop'){
  const c=calc();
  if(c.state!=='now')return say(c.state,anim);
  if(!c.any)return say('wait',anim);
  if(c.money<=0)return say('empty','droop','gloom');
  if(c.rest<0)return say('overIdle','gulp','sweat');
  if(c.tod&&c.rest<100)return say('done',anim,'spark');
  if(!rate)return say('norate',anim);
  say(shown,shown==='broke'?'droop':anim,{rich:'spark',worn:'sweat',broke:'gloom'}[shown]);
}
const RANK=['broke','worn','chill','rich'];
function react(x,was,isNew){
  pg.scrollTo({left:0});$('pg0').scrollTo({top:0});
  const c=calc(),a={a:fmt(x.amt,x.cur==='CNY'?'¥':'฿')},t=today(),d=c.state==='now'&&rate?RANK.indexOf(shown)-RANK.indexOf(was):0;
  if(!isNew)return say(c.state==='now'&&c.rest>=0?'edit':'back','hop',null,a);
  coins(x.type,x.cur);
  if(x.date>t)return say('plan','hop','spark',a);
  if(x.type==='in')return x.date<t&&c.state!=='now'?say('back','jump','love',a):c.money<=0?say('empty','hop','gloom',a):d>0?say('up','spin','love',a):say('in','jump','love',a);
  if(x.cat==='สุขภาพ')return say(x.cat,'hop','love',a); // เรื่องสุขภาพไม่บ่นเรื่องเงิน
  if(x.date<t)return say('back','hop',null,a);
  if(c.money<=0)return say('empty','droop','gloom',a);
  if(c.rest<0)return say('over','shake','shock',a);
  if(d<0)return say('down','droop','gloom',a);
  if(x.thb>c.daily*.6)return say('big','gulp','sweat',a);
  say(x.cat,x.cat==='อาหาร'?'munch':'hop',x.cat==='บันเทิง'||x.cat==='การเรียน'?'spark':null,a);
}
$('pet').onclick=()=>idle();

let saving=false; // กันกดบันทึกรัวแล้วได้รายการซ้ำ
$('form').onsubmit=async e=>{
  e.preventDefault();if(saving)return;
  const a=num($('amount').value),r=F.cur==='CNY'?num($('rate').value):1,date=$('date').value,amt=Math.round(a*100);
  const bad=!(amt>0&&a<1e9)?'ใส่จำนวนเงินเป็นตัวเลขมากกว่า 0':!(r>0&&r<1000)?'ใส่เรตก่อน ว่า 1 หยวนเท่ากับกี่บาท':!okDate(date)?'เลือกวันที่ก่อน':'';
  $('err').textContent=bad;$('err').hidden=!bad;if(bad)return;
  const x={id:F.id||Date.now().toString(36)+Math.random().toString(36).slice(2,7),at:F.at||Date.now(),type:F.type,cur:F.cur,amt,rate:r,thb:Math.round(amt*r),cat:F.cat,note:$('note').value.trim(),date};
  const nr=x.cur==='CNY'&&!F.id&&(!rate||rate.v!==r)?{v:r,src:'me',date:today()}:null;
  saving=true;const done=await commit({put:[x],rate:nr});saving=false;if(!done)return;
  try{localStorage.cur=x.cur}catch(e){}
  view=date.slice(0,7);$('dlg').close();const was=shown,isNew=!F.id;if(x.type==='out'){S.d={at:date,sel:null};S.m={at:date.slice(0,7),sel:null}}draw();react(x,was,isNew);
};
$('del').onclick=async()=>{const x=items.find(i=>i.id===F.id);if(!x||!await commit({del:[x.id]}))return;
  $('dlg').close();draw();say('del','hop');toast('ลบแล้ว',()=>commit({put:[x]}))};
const toast=(t,fn)=>{undo=fn;$('toastT').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,8000)};
$('undo').onclick=async()=>{await undo?.();$('toast').hidden=true;draw();idle()};
const step=k=>{const [y,m]=view.split('-').map(Number);view=iso(new Date(y,m-1+k,1)).slice(0,7);draw();idle()};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);

// ---------- รอบเงิน ----------
const saveCycle=async c=>{if(!await commit({cycle:c}))return false;draw();calc().any&&calc().money>0&&calc().state==='now'?say('cycle','hop','spark'):idle();return true};
$('openPay').onclick=()=>{
  const a=cycle.anchor;$('payDt').value=cycle.pay?nextPay():'';$('payDt').min=month(today(),+today().slice(8),0);$('haveT').value=$('haveC').value='';$('payE').hidden=true;$('payX').hidden=!a;
  $('haveN').textContent='แอปคิดว่ามี '+fmt(balance(iso(new Date(Date.now()+864e5))))+(a?' (ตั้งยอดไว้เมื่อ '+dShort(a.date)+')':' จากรายการที่จดไว้')+' ถ้าตรงแล้วเว้นว่างได้ ถ้าใส่ แอปจะเริ่มนับใหม่จากยอดนี้';
  $('payD').showModal();
};
$('closeP').onclick=()=>$('payD').close();
$('payF').onsubmit=async e=>{
  e.preventDefault();
  const d=$('payDt').value,T=$('haveT').value.trim(),C=$('haveC').value.trim(),a=T?num(T):0,c=C?num(C):0;
  const bad=d&&!(/^\d{4}-\d\d-\d\d$/.test(d)&&d>today()&&gap(today(),d)<=366)?'เลือกวันหลังจากวันนี้ ไม่เกิน 1 ปี':!(a>=0&&c>=0&&a<1e9&&c<1e9)?'ใส่จำนวนเงินเป็นตัวเลข':C&&c>0&&!rate?'ยังไม่มีเรตหยวน ใส่เป็นบาทไปก่อน':'';
  $('payE').textContent=bad;$('payE').hidden=!bad;if(bad)return;
  const pay=!d?null:cycle.pay&&d===nextPay()?cycle.pay:{date:d,day:+d.slice(8)};
  const anchor=T||C?{date:today(),at:Date.now(),thb:Math.round(a*100)+Math.round(Math.round(c*100)*(rate?rate.v:0))}:cycle.anchor;
  if(await saveCycle({pay,anchor}))$('payD').close();
};
$('payX').onclick=async()=>{if(await saveCycle({pay:cycle.pay,anchor:null}))$('payD').close()};

// ---------- สำรอง / กู้คืน ----------
const dump=()=>JSON.stringify({app:'money',v:1,items,cycle});
const MAXF=1e7,ITER=600000;
const b64=u=>{let t='';for(const x of new Uint8Array(u))t+=String.fromCharCode(x);return btoa(t)},un64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
// รหัส -> กุญแจ (PBKDF2) -> ล็อกข้อมูล (AES-GCM) ใช้ของที่มีในเบราว์เซอร์ ไม่เขียนวิธีเข้ารหัสเอง
const keyOf=async(pw,salt,n)=>crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:n},await crypto.subtle.importKey('raw',new TextEncoder().encode(pw.normalize('NFC')),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
async function pack(pw){
  if(!pw)return dump();
  const s=crypto.getRandomValues(new Uint8Array(16)),i=crypto.getRandomValues(new Uint8Array(12));
  const d=await crypto.subtle.encrypt({name:'AES-GCM',iv:i},await keyOf(pw,s,ITER),new TextEncoder().encode(dump()));
  return JSON.stringify({app:'money',v:2,enc:{n:ITER,s:b64(s),i:b64(i),d:b64(d)}});
}
async function unpack(text,pw){
  const e=JSON.parse(text)?.enc;if(!e)return text;
  if(!pw)throw Error('ข้อมูลนี้ล็อกรหัสไว้ ใส่รหัสในช่องด้านบนก่อน');
  if(!(e.n>=1e5&&e.n<=2e6))throw 0;
  const k=await keyOf(pw,un64(e.s),e.n);
  try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(e.i)},k,un64(e.d)))}catch(x){throw Error('รหัสไม่ถูก หรือไฟล์เสีย')}
}
const pass=()=>{const p=$('bkP').value;if(p&&p.length<8){$('setM').textContent='รหัสต้องยาวอย่างน้อย 8 ตัว';$('bkP').focus();return null}return p};
const locked=p=>p?' ล็อกรหัสแล้ว':' ไม่ได้ล็อกรหัส เก็บให้ดี';
$('openSet').onclick=()=>{$('setM').textContent='';$('setD').showModal()};$('closeS').onclick=()=>$('setD').close();
const askWipe=on=>{$('wipeQ').hidden=!on;$('wipe').hidden=on};
$('wipe').onclick=()=>{$('wipeT').textContent=`จะลบ ${items.length} รายการ วันเงินเข้า และยอดเงินที่ตั้งไว้ ลบแล้วเอากลับมาไม่ได้ ถ้าไม่มีไฟล์สำรอง${sync?' เครื่องนี้จะเลิกซิงก์ด้วย ส่วนข้อมูลในอีกเครื่องและบนเซิร์ฟเวอร์ยังอยู่':''}`;askWipe(true);$('wipeQ').scrollIntoView({block:'end'})};
$('wipeNo').onclick=()=>askWipe(false);
$('wipeYes').onclick=async()=>{
  if(!await lock(async()=>{if(!await store(t=>{t.objectStore('items').clear();t.objectStore('meta').clear()}))return false;items=[];dead={};sync=null;return true}))return;
  drawSync();rate=null;cycle={pay:null,anchor:null};W=null;copyOut();undo=null;$('toast').hidden=true;tried=0;if(!preview)hist=null;
  try{localStorage.removeItem('cur')}catch(e){}
  view=today().slice(0,7);$('setD').close();draw();drawFx();pg.scrollTo({left:0});$('pg0').scrollTo({top:0});idle();getRate();getHist();
};
$('setD').addEventListener('close',()=>{askWipe(false);$('bkP').value=$('impT').value=''});
$('file').hidden=preview;
$('file').onclick=async()=>{
  const p=pass();if(p===null)return;$('setM').textContent='กำลังเตรียมไฟล์...';
  let f;try{f=new File([await pack(p)],'money-'+today()+'.json',{type:'application/json'})}catch(e){$('setM').textContent='ล็อกรหัสไม่สำเร็จ ยังไม่ได้สร้างไฟล์';return}
  $('setM').textContent='ไฟล์พร้อมแล้ว'+locked(p);
  if(navigator.maxTouchPoints>0&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)};
$('copy').onclick=async()=>{
  const p=pass();if(p===null)return;const t=pack(p);$('setM').textContent='กำลังเตรียม...';
  try{
    // iPhone ต้องเริ่มคัดลอกทันทีที่แตะ เลยส่งเป็นงานที่ยังไม่เสร็จให้ก่อน
    if(window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/plain':t.then(x=>new Blob([x],{type:'text/plain'}))})]);else await navigator.clipboard.writeText(await t);
    $('setM').textContent='คัดลอกแล้ว '+items.length+' รายการ'+locked(p);
  }catch(e){try{$('impT').value=await t;$('impT').select();$('setM').textContent='คัดลอกอัตโนมัติไม่ได้ กดคัดลอกจากช่องด้านบนแทน'}catch(x){$('setM').textContent='ล็อกรหัสไม่สำเร็จ ยังไม่ได้คัดลอก'}}};
// ไฟล์จากข้างนอกเชื่อไม่ได้ ตรวจทุกช่องและหยิบเฉพาะช่องที่รู้จัก
const good=x=>x&&typeof x.id==='string'&&x.id.length<200&&Object.hasOwn(CATS,x.type)&&CATS[x.type].includes(x.cat)&&['CNY','THB'].includes(x.cur)&&Number.isSafeInteger(x.amt)&&Number.isSafeInteger(x.thb)&&x.amt>0&&x.amt<1e11&&x.thb>=0&&x.thb<1e14&&typeof x.rate==='number'&&x.rate>0&&x.rate<1000&&typeof x.note==='string'&&okDate(x.date)&&Number.isFinite(x.at);
async function restore(s){
  $('setM').textContent='กำลังอ่าน...';
  let L,cy;try{const o=JSON.parse(await unpack(s,$('bkP').value));L=o.items;cy=o.cycle;if(!Array.isArray(L))throw 0}catch(e){$('setM').textContent=/[\u0E00-\u0E7F]/.test(e?.message)?e.message:'อ่านข้อมูลไม่ได้ ใช้ไฟล์หรือข้อความที่สำรองจากแอปนี้';return}
  const ok=L.filter(good).map(x=>({id:x.id,at:x.at,type:x.type,cur:x.cur,amt:x.amt,rate:x.rate,thb:x.thb,cat:x.cat,note:x.note.slice(0,80),date:x.date}));
  const ids=new Set(items.map(x=>x.id)),add=ok.filter(x=>!ids.has(x.id)&&ids.add(x.id));
  if(add.length&&!await commit({put:add}))return;
  const P=cy?.pay,A=cy?.anchor,okP=P&&okDate(P.date)&&Number.isInteger(P.day)&&P.day>=1&&P.day<=31,okA=A&&okDate(A.date)&&Number.isFinite(A.at)&&Number.isSafeInteger(A.thb);
  if(!cycle.pay&&!cycle.anchor&&(okP||okA))await saveCycle({pay:okP?{date:P.date,day:P.day}:null,anchor:okA?{date:A.date,at:A.at,thb:A.thb}:null});
  draw();idle();$('setM').textContent=`กู้คืน ${add.length} รายการ`+(ok.length-add.length?` มีอยู่แล้ว ${ok.length-add.length}`:'')+(L.length-ok.length?` อ่านไม่ได้ ${L.length-ok.length}`:'');
}
$('imp').onclick=()=>restore($('impT').value);
$('impF').onchange=async e=>{const f=e.target.files[0];if(f&&f.size>MAXF)$('setM').textContent='ไฟล์ใหญ่เกิน 10 MB';else if(f)await restore(await f.text());e.target.value=''};

// ---------- นำเข้าบิล WeChat ----------
// .xlsx คือ zip ที่ข้างในเป็น XML เลยแตกเองด้วยของที่เบราว์เซอร์มี ไม่ต้องพึ่งไลบรารี
async function unzip(buf){
  const v=new DataView(buf),u=new Uint8Array(buf),td=new TextDecoder(),out={};let e=buf.byteLength-22;
  while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error('อ่านไฟล์นี้ไม่ได้ ไฟล์อาจโหลดมาไม่ครบ');
  for(let n=v.getUint16(e+10,true),p=v.getUint32(e+16,true);n--;){
    const flag=v.getUint16(p+8,true),how=v.getUint16(p+10,true),size=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),at=v.getUint32(p+42,true),name=td.decode(u.subarray(p+46,p+46+nl));
    p+=46+nl+v.getUint16(p+30,true)+v.getUint16(p+32,true);
    if(flag&1)throw Error('ไฟล์นี้ยังล็อกรหัสอยู่ แตก zip ในแอป Files ก่อน แล้วเลือกไฟล์ข้างในแทน');
    const b=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true),raw=u.subarray(b,b+size);
    out[name]=()=>how?new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer():Promise.resolve(raw.slice().buffer);
  }
  return out;
}
async function readRows(buf,deep=0){
  const u=new Uint8Array(buf);
  if(u[0]===80&&u[1]===75){
    const z=await unzip(buf),xml=async n=>new DOMParser().parseFromString(new TextDecoder().decode(await z[n]()),'text/xml'),names=Object.keys(z);
    const sheet=names.filter(n=>/^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
    if(!sheet){const f=names.find(n=>/\.(xlsx|csv)$/i.test(n)&&!n.startsWith('__MACOSX'));if(f&&!deep)return readRows(await z[f](),1);throw Error('ในไฟล์นี้ไม่มีบิลอยู่')}
    const T=(el,t)=>[...el.getElementsByTagNameNS('*',t)],txt=el=>T(el,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
    const ss=z['xl/sharedStrings.xml']?T(await xml('xl/sharedStrings.xml'),'si').map(txt):[];
    return T(await xml(sheet),'row').map(r=>{const o=[];T(r,'c').forEach((c,i)=>{const L=(c.getAttribute('r')||'').replace(/\d/g,''),k=L?[...L].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1:i,t=c.getAttribute('t'),val=T(c,'v')[0]?.textContent??'';o[k]=t==='s'?ss[+val]:t==='inlineStr'?txt(c):val});return Array.from(o,x=>x??'')});
  }
  let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){t=new TextDecoder('gb18030').decode(buf)}
  const rows=[[]];let c='',q=false;
  for(let i=0;i<t.length;i++){const x=t[i];if(q){if(x==='"'){if(t[i+1]==='"'){c+=x;i++}else q=false}else c+=x}else if(x==='"')q=true;else if(x===','){rows.at(-1).push(c);c=''}else if(x==='\n'){rows.at(-1).push(c);c='';rows.push([])}else if(x!=='\r')c+=x}
  rows.at(-1).push(c);return rows;
}
// เดาหมวดจากชื่อร้าน ไล่จากบนลงล่าง เจออันไหนก่อนใช้อันนั้น เพิ่มคำเองได้
const GUESS={out:[['เดินทาง',/滴滴|出行|地铁|公交|铁路|12306|打车|单车|骑行|哈啰|航空|机票|加油|高铁|火车/],['อาหาร',/食堂|餐|饭|食品|小吃|美食|外卖|美团|饿了么|奶茶|茶饮|咖啡|火锅|烧烤|烤肉|麻辣|饺子|面馆|拉面|米线|水果|蛋糕|面包|瑞幸|蜜雪|肯德基|麦当劳|饮料/],['ค่าห้อง น้ำ ไฟ',/房租|租金|物业|电费|水费|燃气|供暖|宽带/],['สุขภาพ',/医院|药房|药店|大药|诊所|体检/],['บันเทิง',/电影|影院|影城|KTV|游戏|音乐|视频|会员|酒吧|网吧/i],['การเรียน',/学费|大学|学院|书店|图书|教育|培训|打印|文具|考试/],['ของใช้',/超市|便利|淘宝|京东|拼多多|天猫|商场|百货|商店|名创|罗森|日用/]],in:[['เงินเดือน',/工资|薪/],['ทุน',/奖学金|助学/]]};
function parseBill(rows){
  const tr=x=>String(x??'').replace(/^[\s`]+|\s+$/g,''),h=rows.findIndex(r=>r.some(x=>tr(x)==='交易时间')&&r.some(x=>tr(x).startsWith('金额')));
  if(h<0)throw Error('หาหัวตารางของบิล WeChat ไม่เจอ ต้องเป็นไฟล์แบบ 用于个人对账');
  const H=rows[h].map(tr),ix=k=>H.findIndex(x=>x.startsWith(k)),I={time:ix('交易时间'),kind:ix('交易类型'),who:ix('交易对方'),what:ix('商品'),io:ix('收/支'),amt:ix('金额'),st:ix('当前状态'),no:ix('交易单号')};
  if(I.io<0)throw Error('บิลนี้ไม่มีช่อง 收/支 เลยแยกเงินเข้าออกไม่ได้');
  const L=[];let skip=0,bad=0;
  for(const r of rows.slice(h+1)){
    const g=k=>I[k]<0?'':tr(r[I[k]]),time=g('time');if(!time)continue;
    const io=g('io'),type=io==='支出'?'out':io==='收入'?'in':'',a=num(g('amt').replace(/[¥￥]/g,''));
    let date='',m=/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(time);
    if(m)date=m[1]+'-'+p2(m[2])+'-'+p2(m[3]);else if(+time>30000&&+time<80000)date=new Date(Date.UTC(1899,11,30)+Math.floor(+time)*864e5).toISOString().slice(0,10);
    const at=m?Date.parse(date+'T'+(/(\d\d:\d\d:\d\d)/.exec(time)?.[1]||'12:00:00')+'+08:00'):date?Math.round((+time-25569)*864e5-288e5):NaN;
    if(!type){skip++;continue}
    if(!okDate(date)||!(a>0&&a<1e9)){bad++;continue}
    const st=g('st'),full=type==='out'&&/全额退款|已退还/.test(st),part=/已退款\s*[(（]?\s*[¥￥]?\s*([\d.,]+)/.exec(st);
    if(/失败|已关闭/.test(st)){skip++;continue}
    const cl=x=>x==='/'?'':x,who=cl(g('who')),what=cl(g('what')),amt=full?0:Math.round(a*100)-(type==='out'&&part?Math.round(num(part[1])*100):0);
    const text=who+' '+what+' '+g('kind');
    L.push({at:at||Date.now(),id:'wx-'+(g('no')||[time,a,who].join('|')),type,date,amt:Math.max(amt,0),who,back:type==='out'&&(full||!!part),refund:type==='in'&&/退款/.test(g('kind')),cat:GUESS[type].find(x=>x[1].test(text))?.[0]||'อื่นๆ',note:[...new Set([who,what].filter(Boolean))].join(' · ').slice(0,80)||g('kind')});
  }
  // แถวคืนเงินที่หักจากรายการเดิมไปแล้ว ไม่นับเป็นรายรับซ้ำ
  const backs=new Set(L.filter(x=>x.back).map(x=>x.who));
  return{L:L.filter(x=>!(x.refund&&backs.has(x.who)&&++skip)),skip,bad};
}
let W=null;
function wxCount(){const n=W.add.filter(x=>x.on).length+W.fix.length;$('wxGo').textContent=n?`นำเข้า ${W.add.filter(x=>x.on).length} รายการ`+(W.fix.length?` และปรับยอดคืนเงิน ${W.fix.length}`:''):'ยังไม่ได้เลือกรายการ';$('wxGo').disabled=!n;$('wxGo').style.opacity=n?1:.5}
async function readBill(f){
  $('wxP').hidden=true;W=null;$('wxM').textContent='กำลังอ่าน...';
  try{
    const {L,skip,bad}=parseBill(await readRows(await f.arrayBuffer())),have=new Map(items.map(x=>[x.id,x])),seenId=new Set;
    const add=[],fix=[];let old=0;
    for(const x of L){
      const e=have.get(x.id);if(seenId.has(x.id))continue;seenId.add(x.id);
      if(e){if(x.back&&x.amt<e.amt)fix.push([e,x.amt]);else old++}
      else if(x.amt>0){x.dup=items.some(i=>!i.id.startsWith('wx-')&&i.type===x.type&&i.date===x.date&&i.cur==='CNY'&&i.amt===x.amt);x.on=!x.dup;add.push(x)}
    }
    add.sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0);W={add,fix};
    $('wxM').textContent=(add.length?`เจอรายการใหม่ ${add.length}`:'ไม่มีรายการใหม่')+(old?` · เคยนำเข้าแล้ว ${old}`:'')+(skip?` · ข้าม ${skip} (ย้ายเงินตัวเอง คืนเงิน หรือจ่ายไม่สำเร็จ)`:'')+(bad?` · อ่านไม่ได้ ${bad}`:'');
    if(!add.length&&!fix.length)return;
    $('wxR').value=rate?rate.v:'';
    $('wxL').innerHTML=add.map((x,i)=>`<div class="wx${x.on?'':' off'}" data-i="${i}"><input type="checkbox" id="wx${i}" ${x.on?'checked':''}><label for="wx${i}">${esc(x.note)}</label><b class="${x.type}">${x.type==='in'?'+':'-'}${fmt(x.amt,'¥')}</b><small>${esc(x.date)}${x.dup?' · อาจซ้ำกับที่จดเอง':''}${x.back?' · หักเงินคืนแล้ว':''}</small><select id="wc${i}" aria-label="หมวด">${CATS[x.type].map(k=>`<option${k===x.cat?' selected':''}>${k}</option>`).join('')}</select></div>`).join('');
    $('wxP').hidden=false;wxCount();
  }catch(e){$('wxM').textContent=/[\u0E00-\u0E7F]/.test(e.message)?e.message:'อ่านไฟล์นี้ไม่ได้ ลองไฟล์ .csv หรือ .xlsx ที่แตกจาก zip แล้ว'}
}
$('openWx').onclick=()=>{$('wxP').hidden=true;$('wxM').textContent='ไฟล์ถูกอ่านในเครื่องนี้เท่านั้น ไม่ได้ส่งไปไหน';$('wxD').showModal()};$('closeW').onclick=()=>$('wxD').close();
$('wxF').onchange=async e=>{const f=e.target.files[0];if(f&&f.size>MAXF)$('wxM').textContent='ไฟล์ใหญ่เกิน 10 MB ไม่น่าใช่บิล';else if(f)await readBill(f);e.target.value=''};
$('wxL').onchange=e=>{const d=e.target.closest('.wx'),x=W.add[d.dataset.i];if(e.target.type==='checkbox'){x.on=e.target.checked;d.classList.toggle('off',!x.on);wxCount()}else x.cat=e.target.value};
$('wxGo').onclick=async()=>{
  const r=num($('wxR').value);if(!(r>0&&r<1000)){$('wxR').focus();$('wxM').textContent='ใส่เรตก่อน ว่า 1 หยวนเท่ากับกี่บาท';$('wxM').scrollIntoView({block:'center'});return}
  const pick=W.add.filter(x=>x.on),neu=pick.map(x=>({id:x.id,at:x.at,type:x.type,cur:'CNY',amt:x.amt,rate:r,thb:Math.round(x.amt*r),cat:x.cat,note:x.note,date:x.date}));
  const before=W.fix.map(f=>f[0]),after=W.fix.filter(f=>f[1]>0).map(([e,a])=>({...e,amt:a,thb:Math.round(a*e.rate)})),nr=neu.length&&(!rate||rate.v!==r)?{v:r,src:'me',date:today()}:null;
  $('wxGo').disabled=true;
  const kept=new Set(after.map(x=>x.id));
  if(!await commit({put:[...neu,...after],del:before.filter(x=>!kept.has(x.id)).map(x=>x.id),rate:nr})){$('wxGo').disabled=false;return}
  if(neu[0])view=neu[0].date.slice(0,7);
  $('wxD').close();draw();
  pg.scrollTo({left:0});$('pg0').scrollTo({top:0});const cb=calc();if(neu.length&&cb.state==='now'&&cb.money>0&&cb.rest>=0){coins('out','CNY');say('bill','gulp','sweat',{c:neu.length})}else idle();
  toast(`นำเข้าแล้ว ${neu.length} รายการ`,()=>commit({put:before,del:neu.map(x=>x.id)}));
};

// ---------- ซิงก์หลายเครื่อง ----------
// รหัสซิงก์สุ่ม 120 บิต แตกเป็น 3 อย่าง: ชื่อห้อง, กุญแจเข้าห้อง, กุญแจล็อกข้อมูล เซิร์ฟเวอร์ได้แค่ 2 อย่างแรก
let sync=null,syncAt=0,syncing=null,syncMsg='',syncT;
const AZ='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',HX=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(24))].map(x=>AZ[x&31]).join('');
const tidy=t=>t.toUpperCase().replace(/[\s-]/g,''),showCode=c=>c.match(/.{4}/g).join('-');
const okCode=c=>typeof c==='string'&&c.length===24&&[...c].every(x=>AZ.includes(x));
let keyMemo=null;
async function keys(code){
  if(keyMemo?.code===code)return keyMemo;
  const te=new TextEncoder(),k=await crypto.subtle.importKey('raw',te.encode(code),'HKDF',false,['deriveBits','deriveKey']),h=i=>({name:'HKDF',hash:'SHA-256',salt:te.encode('money-sync-1'),info:te.encode(i)});
  return keyMemo={code,room:HX(await crypto.subtle.deriveBits(h('room'),k,128)),auth:HX(await crypto.subtle.deriveBits(h('auth'),k,256)),key:await crypto.subtle.deriveKey(h('data'),k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])};
}
const pipe=(u,s)=>new Response(new Blob([u]).stream().pipeThrough(s)).arrayBuffer();
async function seal(o,k){const iv=crypto.getRandomValues(new Uint8Array(12)),z=await pipe(new TextEncoder().encode(JSON.stringify(o)),new CompressionStream('gzip')),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,z)),r=new Uint8Array(12+c.length);r.set(iv);r.set(c,12);return r}
async function unseal(b,k){const u=new Uint8Array(b);return JSON.parse(new TextDecoder().decode(await pipe(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.subarray(0,12)},k,u.subarray(12)),new DecompressionStream('gzip'))))}
const fail=t=>Object.assign(Error(t),{say:1});
async function call(K,method,rev,body){
  let r;try{r=await fetch('/sync/'+K.room,{method,body,cache:'no-store',signal:AbortSignal.timeout(20000),headers:{authorization:'Bearer '+K.auth,...(method==='PUT'?{'x-rev':String(rev)}:{})}})}catch(e){throw fail('ต่อเซิร์ฟเวอร์ไม่ได้ ถ้าอยู่จีนลองเปิด VPN')}
  if(r.headers.get('x-sync')!=='1')throw fail('โฮสต์นี้ยังไม่ได้เปิดระบบซิงก์');
  if(r.status===507)throw fail('สร้างห้องซิงก์ครบจำนวนแล้ว ต้องลบห้องเก่าก่อน');
  if(r.status===413)throw fail('ข้อมูลใหญ่เกินที่ซิงก์ได้');
  if(![200,204,404,409].includes(r.status))throw fail('เซิร์ฟเวอร์ตอบผิดพลาด ('+r.status+')');
  return r;
}
const okM=m=>Number.isSafeInteger(m)&&m>0&&m<Date.now()+864e5;
const okCycle=c=>c&&(!c.pay||okDate(c.pay.date)&&Number.isInteger(c.pay.day)&&c.pay.day>=1&&c.pay.day<=31)&&(!c.anchor||okDate(c.anchor.date)&&Number.isFinite(c.anchor.at)&&Number.isSafeInteger(c.anchor.thb));
// รวมของอีกเครื่องเข้ามา: แต่ละรายการใช้อันที่แก้ล่าสุด บอกกลับว่าเครื่องนี้มีอะไรที่ฝั่งโน้นยังไม่มีไหม
const canon=x=>JSON.stringify([x.at,x.type,x.cur,x.amt,x.rate,x.thb,x.cat,x.note,x.date]);
const mergeIn=(R,alive)=>lock(async()=>{
  if(!alive())throw fail('เลิกซิงก์แล้ว'); // กดรีเซ็ตหรือเลิกซิงก์ระหว่างทาง ห้ามเขียนของเก่ากลับ
  const mine=new Map(items.map(x=>[x.id,x])),theirs=new Map((Array.isArray(R.items)?R.items:[]).filter(good).map(x=>[x.id,{id:x.id,at:x.at,type:x.type,cur:x.cur,amt:x.amt,rate:x.rate,thb:x.thb,cat:x.cat,note:x.note.slice(0,80),date:x.date,m:okM(x.m)?x.m:0}]));
  const rd=Object.fromEntries(Object.entries(R.dead||{}).filter(e=>okM(e[1]))),put=[],del=[],d2={...dead};let push=false;
  const at=(map,d,id)=>map.has(id)?[map.get(id).m||0,canon(map.get(id))]:Object.hasOwn(d,id)?[d[id],'']:[-1,''];
  for(const id of new Set([...mine.keys(),...theirs.keys(),...Object.keys(dead),...Object.keys(rd)])){
    const a=at(mine,dead,id),b=at(theirs,rd,id);
    if(a[0]===b[0]&&a[1]===b[1])continue;
    if(b[0]>a[0]||b[0]===a[0]&&b[1]>a[1]){if(theirs.has(id)){put.push(theirs.get(id));delete d2[id]}else{d2[id]=rd[id];if(mine.has(id))del.push(id)}}else push=true;
  }
  let c2=null;const cm=cycle.m||0,rc=okCycle(R.cycle)&&R.cycle,rm=rc&&okM(rc.m)?rc.m:0;
  if(rm>cm)c2={pay:rc.pay?{date:rc.pay.date,day:rc.pay.day}:null,anchor:rc.anchor?{date:rc.anchor.date,at:rc.anchor.at,thb:rc.anchor.thb}:null,m:rm};else if(cm>rm)push=true;
  const news=put.length+del.length+(c2?1:0);
  if(news||Object.keys(d2).length!==Object.keys(dead).length){
    if(!await store(t=>{const o=t.objectStore('items'),k=t.objectStore('meta');del.forEach(id=>o.delete(id));put.forEach(x=>o.put(x));k.put(d2,'dead');if(c2)k.put(c2,'cycle')}))throw fail('เขียนลงเครื่องไม่สำเร็จ');
    const gone=new Set([...del,...put.map(x=>x.id)]);items=items.filter(x=>!gone.has(x.id)).concat(put);dead=d2;if(c2)cycle=c2;clock=Math.max(clock,...put.map(x=>x.m),...Object.values(d2),c2?c2.m:0);
  }
  return{push,news};
});
async function syncOnce(code,mode){
  const K=await keys(code),alive=()=>mode||sync?.code===code;
  for(let i=0;i<5;i++){
    const r=await call(K,'GET');let rev=0,push=true,news=0;
    if(r.status===404){if(mode==='join')throw fail('ไม่เจอรหัสนี้ เช็กตัวสะกดอีกที');if(mode!=='new')throw fail('ข้อมูลบนเซิร์ฟเวอร์ถูกลบแล้ว กดเลิกซิงก์แล้วสร้างรหัสใหม่')}
    else{rev=+r.headers.get('x-rev');let o;try{o=await unseal(await r.arrayBuffer(),K.key)}catch(e){throw fail('เปิดข้อมูลบนเซิร์ฟเวอร์ไม่ได้')}({push,news}=await mergeIn(o,alive))}
    if(news){draw();if($('dlg').open===false)idle()}
    if(!push)return;if(!alive())throw fail('เลิกซิงก์แล้ว');
    const w=await call(K,'PUT',rev,await seal({v:1,items,dead,cycle},K.key));
    if(w.status===200)return; // 409 = อีกเครื่องเพิ่งเขียน ไปอ่านใหม่แล้วรวมอีกรอบ
  }
  throw fail('อีกเครื่องกำลังเขียนอยู่ เดี๋ยวลองใหม่');
}
// ซิงก์ทีละรอบ ถ้ามีคนเรียกซ้ำระหว่างทำอยู่ ให้ทำต่ออีกรอบ
let again=false;
function syncNow(){
  if(!sync||preview||!loaded)return Promise.resolve();
  if(syncing){again=true;return syncing}
  clearTimeout(syncT);syncAt=Date.now();const code=sync.code;syncMsg='กำลังซิงก์...';drawSync();
  return syncing=(async()=>{
    try{await syncOnce(code);if(sync?.code===code){sync={...sync,ok:Date.now()};await store(t=>t.objectStore('meta').put(sync,'sync'),true)}syncMsg=''}
    catch(e){syncMsg=e.say?e.message:'ซิงก์ไม่สำเร็จ เดี๋ยวลองใหม่'}
    syncing=null;drawSync();if(again){again=false;syncSoon()}
  })();
}
function syncSoon(){if(sync&&!preview){clearTimeout(syncT);syncT=setTimeout(syncNow,1500)}}
function drawSync(){
  $('sySec').hidden=preview;$('syOff').hidden=!!sync;$('syOn').hidden=!sync;
  if(sync){const t=sync.ok?new Date(sync.ok):null;$('syS').textContent=syncMsg||(t?'ตรงกันแล้ว '+(iso(t)===today()?'':dShort(iso(t))+' ')+p2(t.getHours())+':'+p2(t.getMinutes()):'ยังไม่เคยซิงก์');$('syC').textContent=showCode(sync.code)}
  else $('syCode').hidden=$('syAsk').hidden=true;
}
async function begin(code,mode){
  $('syE').textContent='กำลังเชื่อม...';$('syNew').disabled=true;
  try{await syncOnce(code,mode);sync={code,ok:Date.now()};syncMsg='';syncAt=Date.now();await store(t=>t.objectStore('meta').put(sync,'sync'));copyOut();$('syE').textContent='';$('syIn').value='';$('syF').hidden=true;$('syCode').hidden=mode!=='new'}
  catch(e){$('syE').textContent=e.say?e.message:'เชื่อมไม่สำเร็จ ลองใหม่อีกครั้ง'}
  $('syNew').disabled=false;drawSync();
}
$('syNew').onclick=()=>begin(newCode(),'new');
$('syJoin').onclick=()=>{$('syF').hidden=!$('syF').hidden;if(!$('syF').hidden)$('syIn').focus()};
$('syF').onsubmit=e=>{e.preventDefault();const c=tidy($('syIn').value);if(!okCode(c)){$('syE').textContent='รหัสต้องมี 24 ตัว และไม่มีเลข 0 กับ 1 หรือตัว O กับ I';return}begin(c,'join')};
$('syGo').onclick=()=>syncNow();
$('syShow').onclick=()=>$('syCode').hidden=!$('syCode').hidden;
$('syStop').onclick=()=>$('syAsk').hidden=!$('syAsk').hidden;
const leave=async()=>{clearTimeout(syncT);sync=null;syncMsg='';await store(t=>t.objectStore('meta').delete('sync'));copyOut();drawSync()};
$('syOne').onclick=leave;
$('syAll').onclick=async()=>{$('syE').textContent='กำลังลบ...';try{await syncing;await call(await keys(sync.code),'DELETE');await leave();$('syE').textContent=''}catch(e){$('syE').textContent=e.say?e.message:'ลบไม่สำเร็จ ยังซิงก์อยู่เหมือนเดิม'}};
addEventListener('online',()=>syncNow());

// ข้ามเที่ยงคืนตอนเปิดแอปค้าง
addEventListener('resize',()=>{draw();drawFx()});
const tick=()=>{if(!document.hidden&&seen!==today()){if(view===seen.slice(0,7))view=today().slice(0,7);if(S.d.at===seen)S.d.at=today();if(S.m.at===seen.slice(0,7))S.m.at=today().slice(0,7);seen=today();draw();idle();getRate()}if(!document.hidden){getHist();if(Date.now()-syncAt>55e3)syncNow()}};
document.addEventListener('visibilitychange',tick);setInterval(tick,30000);
const hot=window.claude?.hot;
hot?.snapshot?.(()=>({view,F:$('dlg').open?F:null,v:['amount','rate','note','date'].map(i=>$(i).value)}));
async function start(d){
  drawPrefs();
  for(let i=0;i<3&&!loaded;i++)try{
    await openDb();const t=db.transaction(['items','meta']),m=t.objectStore('meta'),r=await Promise.all([wrap(t.objectStore('items').getAll()),wrap(m.get('rate')),wrap(m.get('hist')),wrap(m.get('cycle')),wrap(m.get('dead')),wrap(m.get('sync'))]);
    items=r[0];rate=r[1]||null;hist=r[2]||null;cycle=r[3]||cycle;dead=r[4]||{};sync=r[5]||null;clock=Math.max(0,cycle.m||0,...items.map(x=>x.m||0),...Object.values(dead));loaded=true;navigator.storage?.persist?.().catch(()=>{});
  }catch(e){db=null;await new Promise(r=>setTimeout(r,300))}
  const spare=copyIn();
  if(!items.length&&spare.items.length){
    // ฐานข้อมูลหลักว่างแต่สำเนายังอยู่
    items=spare.items;if(!cycle.pay&&!cycle.anchor&&spare.cycle)cycle=spare.cycle;if(!sync&&typeof spare.sync==='string')sync={code:spare.sync};
    if(loaded&&await store(t=>{const k=t.objectStore('meta');items.forEach(x=>t.objectStore('items').put(x));k.put(cycle,'cycle');if(sync)k.put(sync,'sync')}))warn('ข้อมูลหลักหายไป แอปกู้คืนจากสำเนาในเครื่องให้แล้ว '+items.length+' รายการ');
  }
  if(!loaded)warn(items.length?'เปิดฐานข้อมูลไม่ได้ กำลังแสดงจากสำเนา ปิดแล้วเปิดแอปใหม่ก่อนจดเพิ่ม':'เบราว์เซอร์นี้ไม่ให้เก็บข้อมูล จดแล้วจะบันทึกไม่ได้ (โหมดส่วนตัวหรือเปล่า?)');
  else if(phone&&!standalone&&!preview&&$('warn').hidden)warn('เปิดจากเบราว์เซอร์อยู่ ข้อมูลแยกกับไอคอนบนหน้าโฮม ให้จดจากไอคอนที่เดียว');
  if(preview&&db)warn('หน้านี้ไว้ลองเล่น ข้อมูลอาจหายได้ และต้องกรอกเรตเอง ตัวจริงต้องเอาไฟล์ไปวางบนโฮสต์');
  if(d?.view)view=d.view;draw();idle();
  if(d?.F){openForm(null,d.F.type);F=d.F;['amount','rate','note','date'].forEach((i,k)=>$(i).value=d.v[k]);form()}
  drawFx();getRate();getHist();drawSync();syncNow();
}
if(hot?.ready)hot.ready(start);else start(hot?.data);
// ---------- อัปเดตแอป ----------
// iPhone ปลุกแอปเดิมขึ้นมาโดยไม่โหลดหน้าใหม่ เลยต้องเช็กเองทุกครั้งที่กลับเข้าแอป
if(!preview&&'serviceWorker' in navigator){
  const sw=navigator.serviceWorker,had=!!sw.controller;let reg=null,last=0,ready=false;
  const busy=()=>!!document.querySelector('dialog[open]');
  const swap=()=>{if(ready&&!busy())location.reload()};
  sw.addEventListener('controllerchange',()=>{if(had&&!ready){ready=true;swap()}}); // ตัวใหม่พร้อม: เปิดใหม่ให้เอง ถ้ากำลังกรอกอยู่ให้รอปิดฟอร์มก่อน
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>setTimeout(swap,1500)));
  const check=async force=>{if(!reg||!force&&Date.now()-last<6e4)return;last=Date.now();return reg.update()};
  sw.register('sw.js',{updateViaCache:'none'}).then(r=>{reg=r;last=Date.now()}).catch(()=>{});
  sw.ready.then(r=>r.active.postMessage('pics')); // เติมรูปที่ยังโหลดไม่ครบ
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){swap();check().catch(()=>{})}});
  $('upd').onclick=async()=>{
    $('updM').textContent='กำลังเช็ก...';
    try{
      reg??=await sw.register('sw.js',{updateViaCache:'none'});await check(true);
      $('updM').textContent=reg.installing||reg.waiting||ready?'เจอเวอร์ชันใหม่ กำลังโหลด เดี๋ยวแอปเปิดใหม่ให้เอง':'ใช้เวอร์ชันล่าสุดอยู่แล้ว';
    }catch(e){$('updM').textContent='เช็กไม่ได้ เน็ตที่ใช้อยู่เข้าลิงก์ของแอปไม่ได้ ลองเปิด VPN แล้วกดใหม่'}
  };
}
}
