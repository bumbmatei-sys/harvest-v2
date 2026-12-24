const fs=require('fs');const t=fs.readFileSync(process.argv[2],'utf8');let s=t.slice(t.indexOf('CALM_COVERS'));s=s.slice(s.indexOf('{'));let d=0,i=0;for(;i<s.length;i++){if(s[i]=='{')d++;if(s[i]=='}'&&--d==0)break}
const C=eval('('+s.slice(0,i+1)+')');const land=[...fs.readFileSync(process.argv[3],'utf8').matchAll(/"(M0 [^"]+)"/g)].map(m=>m[1]);const op=[.75,.85,1,1];
const cover=(k,par)=>{const v=C[k];return `<svg viewBox="0 0 400 240" preserveAspectRatio="${par} slice" style="display:block;width:100%;height:100%"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${[0,.45,.72].map((o,a)=>`<stop offset="${o}" stop-color="${v.sky[a]}"/>`).join('')}</linearGradient><radialGradient id="l" cx=".68" cy=".56" r=".42"><stop offset="0" stop-color="${v.light}" stop-opacity=".95"/><stop offset="1" stop-color="${v.light}" stop-opacity="0"/></radialGradient>${v.land.map(([r,f],a)=>`<linearGradient id="g${a}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${r}"/><stop offset="1" stop-color="${f}"/></linearGradient>`).join('')}</defs><rect width="400" height="240" fill="url(#s)"/><rect width="400" height="240" fill="url(#l)"/>${land.map((p,a)=>`<path d="${p}" fill="url(#g${a})" opacity="${op[a]}"/>`).join('')}</svg>`};
const bar=(x,y,w,h,f,r=h/2)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
const art=(kind,dark)=>{
 const card=dark?'#26272b':'#fff',soft=dark?'#3a3b41':'#e9ecef',mid=dark?'#55575f':'#cfd5da',ink=dark?'#d9dbe0':'#39424b';
 const f=`<filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#10202c" flood-opacity=".22"/></filter>`;
 if(kind=='thanks')return `<svg width="250" height="236" viewBox="0 0 250 236" style="overflow:visible"><defs>${f}</defs>
 <g transform="rotate(-8 80 120)" filter="url(#sh)" opacity=".92"><rect x="26" y="34" width="140" height="170" rx="20" fill="${dark?'#1f2023':'#f4f6f7'}"/>${bar(44,56,58,8,soft)}${bar(44,76,104,24,soft,8)}${bar(44,110,104,24,soft,8)}</g>
 <g transform="rotate(4 140 118)" filter="url(#sh)"><rect x="62" y="16" width="152" height="188" rx="22" fill="${card}"/>
 <circle cx="88" cy="44" r="11" fill="#33637a"/>${bar(107,36,62,7,ink)}${bar(107,49,40,6,mid)}
 ${bar(78,70,120,28,soft,9)}${bar(88,81,54,6,mid)}
 ${bar(78,106,120,28,soft,9)}${bar(88,117,74,6,mid)}
 <rect x="78" y="146" width="15" height="15" rx="5" fill="#33637a"/><path d="M82 153.6l2.8 2.8 4.8-5.2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${bar(101,150,66,7,mid)}
 <rect x="78" y="172" width="15" height="15" rx="5" fill="${soft}"/>${bar(101,176,48,7,soft)}</g>
 <g filter="url(#sh)"><circle cx="205" cy="186" r="31" fill="${dark?'#1b1c1f':'#fff'}"/><circle cx="205" cy="186" r="25" fill="#2f8f63"/><path d="M194.500 186.800l7.200 7.200 14-15" fill="none" stroke="#fff" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
 return `<svg width="250" height="236" viewBox="0 0 250 236" style="overflow:visible"><defs>${f}</defs>
 <rect x="62" y="16" width="140" height="180" rx="22" fill="#ffffff" fill-opacity="${dark?.1:.24}" stroke="#fff" stroke-opacity="${dark?.4:.85}" stroke-width="2" stroke-dasharray="7 8" stroke-linecap="round" transform="rotate(5 130 106)"/>
 <g transform="rotate(-6 110 120)" filter="url(#sh)"><rect x="38" y="30" width="148" height="178" rx="22" fill="${card}"/>
 <circle cx="64" cy="58" r="11" fill="${soft}"/>${bar(83,50,60,7,mid)}${bar(83,63,38,6,soft)}
 ${bar(54,84,116,28,soft,9)}${bar(54,120,116,28,soft,9)}${bar(54,160,74,7,soft)}${bar(54,176,50,7,soft)}</g>
 <g filter="url(#sh)"><circle cx="196" cy="182" r="31" fill="${dark?'#1b1c1f':'#fff'}"/><circle cx="196" cy="182" r="25" fill="#5d7189"/>
 <g transform="translate(182 168) scale(1.17)" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="m18.840 12.250 1.720-1.710a5 5 0 0 0-7.070-7.070l-1.720 1.710"/><path d="m5.170 11.750-1.710 1.710a5 5 0 0 0 7.070 7.070l1.710-1.710"/><path d="M8 2v3M2 8h3M16 19v3M19 16h3"/></g></g></svg>`};
const page=(kind,w,dark)=>{const P=w<600,th=kind=='thanks';
 const c=dark?{bg:'#0f1011',sheet:'#0f1011',card:'#1c1d20',ink:'#f2f3f5',sub:'#a4a8b0',line:'#2b2c30',btn:'#f0f0f3',bi:'#171719',q:'#26272b'}:{bg:'#eef0f1',sheet:'#f8f9f9',card:'#fff',ink:'#171719',sub:'#5f666d',line:'#e8eaec',btn:'#171719',bi:'#fff',q:'#eceef0'};
 const ch=P?(th?330:360):440, body=th?`
 <h1>Thank you, Ana</h1><p>Grace Community Church<br>has your answers.</p>
 <div class="min"><span class="logo">GC</span><span class="mt"><b>Grace Community Church</b><small>Church in Austin</small></span></div>
 <button class="b1">Visit our page</button><button class="b2">Fill in again</button>`:`
 <h1>This form isn’t open</h1><p>Ask the person who shared it<br>for a new link.</p>
 <button class="b1">Try again</button>`;
 return `<!doctype html><meta charset="utf8"><style>*{box-sizing:border-box;margin:0}body{width:${w}px;height:${P?844:900}px;background:${P?c.sheet:c.bg};font-family:Inter,system-ui;color:${c.ink};position:relative;overflow:hidden;-webkit-font-smoothing:antialiased}
 .cv{position:absolute;inset:0 0 auto;height:${ch}px;${dark?'filter:brightness(.62) saturate(.9)':''}}
 .sh{position:absolute;${P?`top:${ch-34}px;left:0;right:0;bottom:0;border-radius:34px 34px 0 0;background:${c.sheet};padding:${th?96:92}px 24px 0`:`top:${ch-110}px;left:50%;width:520px;transform:translateX(-50%);border-radius:34px;background:${c.card};padding:132px 48px 44px;box-shadow:0 12px 40px rgba(16,32,44,${dark?.5:.12})`};text-align:center}
 .art{position:absolute;left:50%;top:${P?ch-34-(th?170:172):ch-110-136}px;transform:translateX(-50%);z-index:2}
 h1{font-size:${P?30:32}px;letter-spacing:-.025em;font-weight:700;line-height:1.15}p{margin-top:10px;font-size:17px;line-height:1.45;color:${c.sub}}
 .min{display:flex;align-items:center;gap:14px;text-align:left;margin-top:26px;padding:14px 16px;border-radius:22px;background:${P?c.card:c.q};${P&&!dark?'box-shadow:0 2px 14px rgba(16,32,44,.08)':''}}.logo{width:48px;height:48px;border-radius:50%;background:#1d455a;color:#fff;display:grid;place-items:center;font-weight:600;font-size:16px}.mt{display:grid;gap:2px}.mt b{font-size:16px;font-weight:600}.mt small{font-size:14px;color:${c.sub}}
 button{display:block;width:100%;height:52px;border:0;border-radius:26px;font:600 16px Inter,system-ui}.b1{margin-top:${th?16:30}px;background:${c.btn};color:${c.bi}}.b2{margin-top:10px;background:${P?c.q:'transparent'};color:${c.ink};${P?'':'height:44px'}}
 .ft{position:absolute;bottom:${P?26:28}px;left:0;right:0;text-align:center;font-size:13px;color:${c.sub}}</style><div class="cv">${cover(th?'sea':'dusk',P?'xMidYMin':'xMidYMid')}</div><div class="art">${art(kind,dark)}</div><div class="sh">${body}</div><div class="ft">Made with Harvest</div>`};
(async()=>{const{chromium}=require('playwright');const b=await chromium.launch();for(const k of['thanks','closed'])for(const w of[390,1440])for(const x of[0,1]){const p=await b.newPage({viewport:{width:w,height:w<600?844:900},deviceScaleFactor:2});await p.setContent(page(k,w,!!x));await p.waitForTimeout(150);await p.screenshot({path:`${k}-${w}-${x?'dark':'light'}.png`});await p.close()}await b.close()})()
