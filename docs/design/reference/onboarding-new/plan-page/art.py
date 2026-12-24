import math,random
W,H=600,300
def mix(a,b,t):
    a=[int(a[i:i+2],16) for i in(1,3,5)];b=[int(b[i:i+2],16) for i in(1,3,5)]
    return '#'+''.join('%02x'%round(x+(y-x)*t) for x,y in zip(a,b))
class S:
    def __init__(s,uid,seed): s.u=uid;s.d='';s.o='';s.n=0;s.r=random.Random(seed)
    def lg(s,stops,x1=0,y1=0,x2=0,y2=1,units=''):
        s.n+=1;i=f'{s.u}{s.n}'
        s.d+=f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}"{units}>'+''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o,c,a in stops)+'</linearGradient>';return f'url(#{i})'
    def rg(s,stops):
        s.n+=1;i=f'{s.u}{s.n}';s.d+=f'<radialGradient id="{i}">'+''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o,c,a in stops)+'</radialGradient>';return f'url(#{i})'
    def blur(s,v):
        i=f'{s.u}b{str(v).replace(".","_")}'
        if f'id="{i}"' not in s.d: s.d+=f'<filter id="{i}" x="-60%" y="-400%" width="220%" height="900%"><feGaussianBlur stdDeviation="{v}"/></filter>'
        return f'filter="url(#{i})"'
def ridge(s,y,amp,f,ph,fill,extra=''):
    p=[(x,y+amp*(math.sin(x/W*f+ph)*.6+math.sin(x/W*f*2.3+ph*1.7)*.28+math.sin(x/W*f*5.1+ph*.6)*.08)) for x in range(0,W+1,12)]
    s.o+=f'<path d="M0 {H}L'+'L'.join(f'{a} {b:.1f}' for a,b in p)+f'L{W} {H}Z" fill="{fill}" {extra}/>'
    return lambda x:y+amp*(math.sin(x/W*f+ph)*.6+math.sin(x/W*f*2.3+ph*1.7)*.28+math.sin(x/W*f*5.1+ph*.6)*.08)
def bez(p0,p1,p2,t): return tuple((1-t)**2*a+2*(1-t)*t*b+t*t*c for a,b,c in zip(p0,p1,p2))
def tang(p0,p1,p2,t):
    dx,dy=[2*(1-t)*(b-a)+2*t*(c-b) for a,b,c in zip(p0,p1,p2)];l=math.hypot(dx,dy) or 1;return dx/l,dy/l
def blade(s,p0,p1,p2,w,fill,rib=None,peak=.35,extra='',wm=0):
    L=[];R=[];N=18
    for i in range(N+1):
        t=i/N; x,y=bez(p0,p1,p2,t); dx,dy=tang(p0,p1,p2,t)
        k=(t/peak if t<peak else (1-t)/(1-peak)); k=math.sin(max(k,0)*math.pi/2); ww=max(w*k,wm*(1-t))
        L.append((x-dy*ww,y+dx*ww));R.append((x+dy*ww,y-dx*ww))
    pts=L+R[::-1]
    s.o+='<path d="M'+'L'.join(f'{a:.1f} {b:.1f}' for a,b in pts)+f'Z" fill="{fill}" {extra}/>'
    if rib: s.o+=f'<path d="M{p0[0]:.1f} {p0[1]:.1f}Q{p1[0]:.1f} {p1[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}" fill="none" stroke="{rib}" stroke-width="{max(w*.09,.6):.2f}" stroke-linecap="round" opacity=".7"/>'
def ear(s,x,base,h,lean,sc,pal,n=9,side=1,awn=1,leaves=2,op=1):
    dk,md,lt,hi,st=pal; r=s.r
    p0=(x,base);p1=(x+lean*.05,base-h*.6);p2=(x+lean,base-h)
    if op<1: s.o+=f'<g opacity="{op}">'
    blade(s,p0,p1,p2,0,s.stem(st),None,wm=2.6*sc); s.o+=f'<path d="M{x} {base}Q{p1[0]:.1f} {p1[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}" fill="none" stroke="{st}" stroke-width="{2.3*sc:.2f}"/><path d="M{x+side*.6*sc:.1f} {base}Q{p1[0]+side*.6*sc:.1f} {p1[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}" fill="none" stroke="{hi}" stroke-width="{.6*sc:.2f}" opacity=".6"/>'
    for i in range(leaves):
        t=.2+.2*i; a,b=bez(p0,p1,p2,t); d=(-1)**i*(1 if lean>0 else -1); q=h*(.34-.05*i)
        blade(s,(a,b),(a+d*q*.35,b-q*.75),(a+d*q*.98,b-q*.32+r.uniform(-6,8)),3.9*sc,s.leaf(st,lt),mix(lt,'#ffffff',.25),.3)
    step=6.6*sc; el=n*step
    gl=s.grain(dk,md,lt)
    items=[]
    for i in range(n):
        t=1-(n-1-i)*step/h; a,b=bez(p0,p1,p2,t); dx,dy=tang(p0,p1,p2,t); ang=math.degrees(math.atan2(dx,-dy)); k=.72+.28*math.sin(math.pi*min(1,(i+1.5)/(n+1.5))) if i<n-1 else .8
        items.append((a,b,ang,k,i))
    am=items[n//2][2]
    if awn:
        for a,b,ang,k,i in items:
            for sg in(-1,1):
                an=math.radians(am+sg*(25-i*1.9)); l=(30+i*1.5)*sc; bx=a+math.sin(an)*8*sc; by=b-math.cos(an)*8*sc
                ex=bx+math.sin(an-sg*.05)*l; ey=by-math.cos(an-sg*.05)*l
                s.o+=f'<path d="M{bx:.1f} {by:.1f}Q{(bx+ex)/2+sg*1.6*sc:.1f} {(by+ey)/2:.1f} {ex:.1f} {ey:.1f}" fill="none" stroke="{hi if sg==side else lt}" stroke-width="{.75*sc:.2f}" stroke-linecap="round" opacity=".8"/>'
    def gr(a,b,an,L,w,f):
        s.o+=f'<g transform="translate({a:.1f} {b:.1f}) rotate({an:.1f})"><path d="M0 1C{w} {-L*.15:.1f} {w*1.02:.2f} {-L*.68:.1f} 0 {-L}C{-w*1.02:.2f} {-L*.68:.1f} {-w} {-L*.15:.1f} 0 1Z" fill="{f}"/><path d="M{side*w*.28:.2f} {-L*.16:.1f}Q{side*w*.62:.2f} {-L*.5:.1f} {side*w*.1:.2f} {-L*.86:.1f}" fill="none" stroke="{hi}" stroke-width="{.7*sc:.2f}" stroke-linecap="round" opacity=".75"/></g>'
    for a,b,ang,k,i in items:
        L=14.5*sc*k;w=4.1*sc*k
        gr(a,b,ang-side*31,L,w,gl[0]); gr(a,b,ang+side*31,L,w,gl[1]); gr(a,b+1.5*sc,ang+side*4,L*.96,w*.92,gl[2])
    a,b,ang,k,i=items[-1]; gr(a,b-3*sc,ang,13*sc,3.6*sc,gl[1])
    if op<1: s.o+='</g>'
def _stem(s,c): return c
S.stem=_stem
def _leaf(s,c,l):
    k='L'+c+l
    if k not in s.__dict__: s.__dict__[k]=s.lg([(0,mix(c,'#1d2b20',.12),1),(.55,mix(c,l,.45),1),(1,l,1)],0,1,1,0)
    return s.__dict__[k]
S.leaf=_leaf
def _grain(s,d,m,l):
    k='G'+d+m
    if k not in s.__dict__: s.__dict__[k]=(s.lg([(0,m,1),(1,d,1)]),s.lg([(0,l,1),(1,m,1)]),s.lg([(0,l,1),(.6,mix(m,l,.35),1),(1,d,1)]))
    return s.__dict__[k]
S.grain=_grain
def base(s,sky,sun,sx,sy,hills):
    s.o+=f'<rect width="{W}" height="{H}" fill="{s.lg([(0,sky[0],1),(.45,sky[1],1),(.78,sky[2],1)])}"/>'
    s.o+=f'<circle cx="{sx}" cy="{sy}" r="250" fill="{s.rg([(0,sun,.95),(.18,sun,.7),(.5,sun,.24),(1,sun,0)])}"/><circle cx="{sx}" cy="{sy}" r="21" fill="#fffdf4" {s.blur(2.2)}/>'
    r=s.r
    for i in range(6): s.o+=f'<ellipse cx="{r.uniform(0,W):.0f}" cy="{r.uniform(24,92):.0f}" rx="{r.uniform(60,130):.0f}" ry="{r.uniform(2.5,6):.1f}" fill="#fff" opacity="{r.uniform(.14,.34):.2f}" {s.blur(5)}/>'
    fs=[]
    for i,(y,a,f,ph,c1,c2) in enumerate(hills):
        fs.append(ridge(s,y,a,f,ph,s.lg([(0,c1,1),(1,c2,1)],0,y-a,0,y+75,' gradientUnits="userSpaceOnUse"')))
        if i<len(hills)-1: s.o+=f'<rect x="0" y="{y+16}" width="{W}" height="46" fill="{s.lg([(0,sky[2],0),(.6,sky[2],.42),(1,sky[2],0)])}" {s.blur(4)}/>'
    s.o+=f'<ellipse cx="{sx}" cy="{hills[-1][0]-14}" rx="230" ry="26" fill="{sun}" opacity=".28" {s.blur(18)}/>'
    return fs
def grass(s,f,c1,c2,n,h,op=1,b=None):
    r=s.r; s.o+=f'<g opacity="{op}" {s.blur(b) if b else ""}>'
    for _ in range(n):
        x=r.uniform(-10,W+10); hh=r.uniform(.5,1)*h; y=f(min(max(x,0),W))+r.uniform(1,5); l=r.uniform(-.45,.45)*hh
        blade(s,(x,y),(x+l*.1,y-hh*.6),(x+l,y-hh),1.5*h/26,r.choice([c1,c2,mix(c1,c2,.5)]),None,.2,wm=1.3*h/26)
    s.o+='</g>'
def furrows(s,vx,y0,c,op):
    for i in range(-9,10):
        x=vx+i*92; s.o+=f'<path d="M{vx+i*17} {y0}Q{vx+i*34} {y0+34} {x} {H+12}" fill="none" stroke="{c}" stroke-width="{3.2}" opacity="{op}" {s.blur(1.2)}/>'
def soil(s,f,c1,c2,n):
    r=s.r
    for _ in range(n):
        x=r.uniform(0,W);y=f(x)+abs(r.gauss(0,1))*26+3; z=.5+(y-f(x))/40
        s.o+=f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{r.uniform(1.4,4)*z:.1f}" ry="{r.uniform(.7,1.6)*z:.1f}" fill="{r.choice([c1,c2])}" opacity="{r.uniform(.25,.6):.2f}"/>'
def tuft(s,x,y,c1,c2,k):
    for i in range(9):
        d=(i-4)*4.2*k; h=(26-abs(i-4)*2.6)*k*s.r.uniform(.8,1.1)
        blade(s,(x+d*.35,y),(x+d*.6,y-h*.7),(x+d*1.5,y-h),1.7*k,mix(c1,c2,s.r.random()),None,.2,wm=1.5*k)
def motes(s,n,c):
    r=s.r
    for _ in range(n): s.o+=f'<circle cx="{r.uniform(20,W-20):.0f}" cy="{r.uniform(60,220):.0f}" r="{r.uniform(.8,2.2):.1f}" fill="{c}" opacity="{r.uniform(.3,.8):.2f}"/>'
def free(u):
    s=S(u,3); f=base(s,('#6f9db3','#b9d0d0','#f6e6cd'),'#fff1cf',420,150,[(168,16,7,.4,'#a9c4c6','#c8d8d2'),(192,15,6,2.2,'#86adaa','#a9c8bf'),(216,12,5,4.1,'#5f9189','#84aea2'),(246,9,4,1.1,'#5a4a3d','#33291f')])
    g=f[-1]; s.o+=f'<path d="M0 {g(0)-1:.0f}'+''.join(f'L{x} {g(x)-.5:.1f}' for x in range(0,W+1,12))+f'" fill="none" stroke="#f7ddb0" stroke-width="2" opacity=".55" {s.blur(1)}/>'
    soil(s,g,'#7d6853','#241b14',240); grass(s,g,'#4d8467','#7fae83',46,17,.85)
    x=300;y=g(300)+4
    s.o+=f'<ellipse cx="{x-26}" cy="{y+8}" rx="64" ry="7" fill="#1d150f" opacity=".45" {s.blur(5)}/>'
    s.o+=f'<path d="M{x-50} {y+9}Q{x-20} {y-11} {x+3} {y-9}T{x+56} {y+10}Z" fill="{s.lg([(0,"#8a705a",1),(.7,"#5a483a",1),(1,"#54443699"[:7],0)])}" {s.blur(.8)}/>'
    blade(s,(x,y-6),(x-5,y-48),(x+2,y-88),0,s.lg([(0,'#9ad08f',1),(1,'#3f7f56',1)]),None,wm=4.4)
    s.o+=f'<path d="M{x} {y-6}Q{x-5} {y-48} {x+2} {y-86}" fill="none" stroke="{s.lg([(0,"#b7e0a0",1),(1,"#4c8b5d",1)],0,0,.001,1)}" stroke-width="5.4" stroke-linecap="round"/><path d="M{x+1.6} {y-8}Q{x-3} {y-48} {x+3.4} {y-84}" fill="none" stroke="#e4f5c4" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>'
    def big(p0,p1,p2,w,g1,rib,d):
        blade(s,p0,p1,p2,w,g1,rib,.46)
        for t in [.2,.32,.44,.56,.68,.8]:
            a,b=bez(p0,p1,p2,t);dx,dy=tang(p0,p1,p2,t);k=w*math.sin(min(t/.46,(1-t)/.54)*math.pi/2)*.82
            for sg in(-1,1): s.o+=f'<path d="M{a:.1f} {b:.1f}Q{a+dx*k*.5-sg*dy*k*.45:.1f} {b+dy*k*.5+sg*dx*k*.45:.1f} {a+dx*k*.95-sg*dy*k*.88:.1f} {b+dy*k*.95+sg*dx*k*.88:.1f}" fill="none" stroke="{rib}" stroke-width=".9" opacity=".42"/>'
    big((x+1,y-80),(x-38,y-118),(x-98,y-106),19,s.lg([(0,'#5fa673',1),(.5,'#3f8a60',1),(1,'#2a6a4c',1)],1,0,0,1),'#a9d9a4',-1)
    big((x+2,y-82),(x+40,y-138),(x+112,y-138),22,s.lg([(0,'#4f9a67',1),(.55,'#84c07c',1),(1,'#cfe79a',1)],0,1,1,0),'#eef8c8',1)
    big((x+2,y-86),(x-6,y-112),(x+13,y-134),7.5,s.lg([(0,'#d9efa2',1),(1,'#6fb372',1)]),'#f3fbd0',1)
    for a,b,q in [(x+72,y-128,4.2),(x-60,y-104,3.4),(x+38,y-112,2.6)]:
        s.o+=f'<circle cx="{a}" cy="{b}" r="{q}" fill="#eafaf2" opacity=".55"/><circle cx="{a}" cy="{b}" r="{q}" fill="none" stroke="#2f6f52" stroke-width=".6" opacity=".5"/><circle cx="{a+q*.3}" cy="{b-q*.35}" r="{q*.32:.1f}" fill="#fff"/>'
    motes(s,16,'#fff6d8'); return s
def starter(u):
    s=S(u,8); f=base(s,('#5f98a0','#abcdbd','#f4ecc6'),'#fff5cc',176,146,[(166,15,7,1.4,'#a6c8b6','#cbdcc0'),(190,14,6,3.0,'#83b196','#abccab'),(214,11,5,.6,'#5d9473','#86b288'),(250,8,4,2.4,'#3d7050','#1f4632')])
    P=('#5f8f4c','#8ab861','#bfd987','#f0f7c0','#4a8a55'); g=f[-1]
    for x,h,l,c in [(60,70,8,.5),(110,62,-7,.45),(455,74,9,.52),(505,60,-6,.44),(555,68,7,.48)]:
        s.o+=f'<g {s.blur(1.1)}>'; ear(s,x,g(x)+6,h,l,c,P,7,-1,1,1,.75); s.o+='</g>'
    grass(s,g,'#3f7d52','#79ae68',90,24,.95)
    ear(s,246,g(246)+14,120,-20,1.05,P,8,-1,1,2); ear(s,330,g(330)+14,172,22,1.3,P,10,-1,1,3)
    tuft(s,246,g(246)+17,'#3f7d52','#8abf70',1.05); tuft(s,330,g(330)+17,'#3f7d52','#8abf70',1.25)
    grass(s,lambda x:H+6,'#1f4a34','#2f6a45',46,44,.9,1.4); motes(s,16,'#fff9d6'); return s
GOLD=('#a96a22','#dc9d3c','#f6cb6c','#fff0bd','#a5762f')
def pro(u):
    s=S(u,5); f=base(s,('#6c86b4','#c3bfca','#fbdcae'),'#fff0c4',424,142,[(166,15,7,.9,'#b3b0b8','#dac8b6'),(190,14,6,2.7,'#cda77e','#e2c199'),(214,11,5,4.6,'#c08f52','#d9ad6d'),(250,8,4,.4,'#9a6630','#5f3a17')]); g=f[-1]
    for x in range(-6,W+10,24):
        s.o+=f'<g {s.blur(1.2)}>'; ear(s,x+s.r.uniform(-6,6),g(min(max(x,0),W))+8,s.r.uniform(56,78),s.r.uniform(-8,10),.46,GOLD,7,1,0,0,.72); s.o+='</g>'
    grass(s,g,'#a87334','#d7a350',70,22,.9)
    ear(s,216,g(216)+18,152,-34,1.22,GOLD,10,1,1,2); ear(s,388,g(388)+18,160,36,1.26,GOLD,10,1,1,2); ear(s,300,g(300)+18,184,7,1.4,GOLD,11,1,1,3)
    for q in(216,300,388): tuft(s,q,g(q)+20,'#8a5a25','#d3993f',1.2)
    grass(s,lambda x:H+6,'#6b431b','#94622a',40,40,.9,1.5); motes(s,20,'#fff3cc'); return s
def mx(u):
    s=S(u,11); f=base(s,('#5f5c94','#c48f9d','#fbc78c'),'#ffe3ae',196,138,[(160,15,7,2.1,'#8f7f9f','#caa39f'),(178,13,6,.3,'#b0816f','#d8a57c'),(194,9,5,3.3,'#c08748','#dda75c'),(206,6,4,1.2,'#b97b37','#7a4a1d')]); g=f[-1]; r=s.r
    G2=('#96581d','#c98832','#eab658','#ffe5a6','#8c5f28')
    for x in range(-8,W+12,9): ear(s,x+r.uniform(-3,3),216,r.uniform(20,30),r.uniform(1,6),.24,G2,5,-1,0,0,.8)
    s.o+=f'<rect y="176" width="{W}" height="42" fill="{s.lg([(0,"#ffd9a0",0),(.5,"#ffd9a0",.45),(1,"#ffd9a0",0)])}" {s.blur(4)}/>'
    for x in range(-10,W+16,17): ear(s,x+r.uniform(-5,5),244,r.uniform(42,58),r.uniform(3,11),.44,G2,7,-1,1,0)
    for x in range(-6,W+20,32): ear(s,x+r.uniform(-8,8),282,r.uniform(84,108),r.uniform(8,20),.78,GOLD,9,-1,1,1)
    for x in range(20,W+40,84): ear(s,x+r.uniform(-14,14),336,r.uniform(150,186),r.uniform(16,34),1.3,GOLD,10,-1,1,1)
    s.o+=f'<rect y="236" width="{W}" height="64" fill="{s.lg([(0,"#6a3b14",0),(1,"#5a3010",.55)])}"/>'
    motes(s,26,'#fff0c8'); return s
def svg(k,u):
    s={'free':free,'starter':starter,'pro':pro,'max':mx}[k](u)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice"><defs>{s.d}</defs>{s.o}</svg>'
if __name__=='__main__':
    for k in('free','starter','pro','max'): open(k+'.svg','w').write(svg(k,k[0]+'x'))
    open('d-l.html','w').write('<body style="margin:20px;background:#eee;display:grid;grid-template-columns:1fr 1fr;gap:20px">'+''.join(f'<img src="{k}.svg" style="width:100%;border-radius:24px">' for k in('free','starter','pro','max')))
