"""The old town, its headland fortress, quay and moored boats. usage: town.py <beauty|resp|albedo|depth> width samples"""
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit3d import *
PASS,WID,SPP=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);CROP=[float(v) for v in sys.argv[4].split(',')] if len(sys.argv)>4 else [-1.1,1.1,-.0046,.4254]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
M=materials();NR=np.random.default_rng(4)
H=np.load(W+'near.npy');FL=np.load(W+'nearf.npy')
def g(x,y):
    i=min(max((x+420)/.8,0),1022.9);j=min(max((y-170)/.8,0),1022.9);a,b=int(i),int(j);u,v=i-a,j-b
    return float((H[b,a]*(1-u)+H[b,a+1]*u)*(1-v)+(H[b+1,a]*(1-u)+H[b+1,a+1]*u)*v)
WALL=[srgb(c) for c in('#d9b48a','#d8a57c','#c98f6e','#e6d6b8','#cf9a80','#b98f73','#d4b06c','#c98a72','#cfc1a8','#e8e0cf','#a8604a','#c9b48c','#c7a05a','#b9b2a2','#9b8f7e','#a9ad94','#d9a9a0','#8c7a66','#dcc7a6','#7d7468')]
SHUT=[srgb(c) for c in('#3f5a48','#4c6a66','#5b4636','#6d7f86','#2f4a55','#7a5a42','#55705a','#8a8d84')]
ROOF=[srgb(c) for c in('#a65f3e','#b06a45','#8a4f3a','#b8805c','#93705c','#7c4a3a','#ad7355','#6f5b4e','#94583c')]
WARM=[(1,.56,.20),(1,.62,.27),(1,.50,.15),(1,.70,.38),(1,.58,.22)]
STONE=srgb('#b3a58e')
B=Mesh();nwin=[0,0]
def pane(ps,p=.34,k=1.,home=None):
    """a window pane: dark glass or a lit room"""
    nwin[1]+=1
    if home is not None:
        on,c,s=home
        if on: nwin[0]+=1;s*=k*R.uniform(.7,1.25);B.face(ps,'room',tuple(v*s for v in c),[(0,0),(1,0),(1,1),(0,1)])
        else: B.face(ps,'glass',(.012,.015,.02))
    elif R.random()<p:
        nwin[0]+=1;c=R.choice(WARM) if R.random()<.9 else (.62,.78,1.);s=k*R.choice([.15,.3,.5,.8,1.1,1.5,2.4]);B.face(ps,'room',tuple(v*s for v in c),[(0,0),(1,0),(1,1),(0,1)])
    else: B.face(ps,'glass',(.012,.015,.02))
def facade(o,u,n,W_,Hh,cols,floors,col,shut,ground=None,lit=.34,z0=0,mat='plaster',wm=1.):
    """a wall from o along u (outward normal n) with real openings"""
    o=np.array(o,float);u=np.array(u,float);n=np.array(n,float)
    P=lambda a,z,d=0:tuple((o+u*a+n*d+np.array([0,0,z])).tolist())
    def Q(a0,a1,z0_,z1,d=0,m=mat,c=col): 
        if a1-a0>1e-3 and z1-z0_>1e-3: B.face([P(a0,z0_,d),P(a1,z0_,d),P(a1,z1,d),P(a0,z1,d)],m,c,[(a0,z0_),(a1,z0_),(a1,z1),(a0,z1)])
    Q(0,W_,z0-9,z0)
    fh=(Hh-z0-.7)/floors;cw=W_/cols;skip=R.random()<.3
    Q(0,W_,Hh-.7,Hh)
    for f in range(floors):
        zb=z0+f*fh;home=None
        for k in range(cols):
            a=k*cw;ww=min(1.05,cw*.5)*wm;wh=1.75 if f<floors-1 else 1.35;sill=.85
            if f==0 and ground: ww,wh,sill=min(1.9,cw*.62),2.5,0
            if (skip and R.random()<.2) or cw<1.4: Q(a,a+cw,zb,zb+fh);continue
            wh=min(wh,fh-sill-.35);x0=a+(cw-ww)/2;x1=x0+ww;s0=zb+sill;s1=s0+wh
            Q(a,x0,zb,zb+fh);Q(x1,a+cw,zb,zb+fh);Q(x0,x1,zb,s0);Q(x0,x1,s1,zb+fh)
            d=-.28;tr=tuple(min(1,v*1.18+.03) for v in col)
            for q in([(x0,s0,0),(x0,s0,d),(x0,s1,d),(x0,s1,0)],[(x1,s0,d),(x1,s0,0),(x1,s1,0),(x1,s1,d)],[(x0,s1,0),(x0,s1,d),(x1,s1,d),(x1,s1,0)],[(x0,s0,d),(x0,s0,0),(x1,s0,0),(x1,s0,d)]): B.face([P(*q_) for q_ in q],mat,tr)
            shutd=f>0 and R.random()<.22
            if shutd: B.face([P(x0,s0,-.05),P(x1,s0,-.05),P(x1,s1,-.05),P(x0,s1,-.05)],'paint',shut)
            else:
                g0=ground and f==0
                if home is None or R.random()<.42: home=(R.random()<(.5 if g0 else lit),R.choice(WARM) if R.random()<.95 else (.70,.82,1.),R.choice([.12,.2,.35,.5,.8,1.1,1.7]))   # a flat has two or three windows
                pane([P(x0,s0,d),P(x1,s0,d),P(x1,s1,d),P(x0,s1,d)],0,1.,home)
                xm=(x0+x1)/2
                for a0,a1,b0,b1 in((xm-.04,xm+.04,s0,s1),(x0,x1,s0+wh*.62,s0+wh*.62+.06)): Q(a0,a1,b0,b1,d+.04,'paint',(.55,.5,.42))
                if f>0 or not ground:
                    sw=ww*.5
                    if R.random()<.8:
                        for a0,a1 in((x0-sw-.03,x0-.03),(x1+.03,x1+sw+.03)): 
                            if a0>.05 and a1<W_-.05: B.face([P(a0,s0,.07),P(a1,s0,.07),P(a1,s1,.07),P(a0,s1,.07)],'paint',shut)
            if f>0: # sill
                B.face([P(x0-.12,s0-.12,.16),P(x1+.12,s0-.12,.16),P(x1+.12,s0,.16),P(x0-.12,s0,.16)],mat,tr);B.face([P(x0-.12,s0,.16),P(x1+.12,s0,.16),P(x1+.12,s0,0),P(x0-.12,s0,0)],mat,tr)
            if f>0 and R.random()<.09: # balcony
                b0,b1=x0-.5,x1+.5
                for a0,a1,z_0,z_1,dd in((b0,b1,s0-.95,s0-.8,.95),):
                    B.face([P(a0,z_0,dd),P(a1,z_0,dd),P(a1,z_1,dd),P(a0,z_1,dd)],mat,tr);B.face([P(a0,z_1,dd),P(a1,z_1,dd),P(a1,z_1,0),P(a0,z_1,0)],mat,tr);B.face([P(a0,z_0,0),P(a1,z_0,0),P(a1,z_0,dd),P(a0,z_0,dd)],mat,tr)
                    B.face([P(a0,z_1+.95,dd),P(a1,z_1+.95,dd),P(a1,z_1+1.02,dd),P(a0,z_1+1.02,dd)],'metal',(.03,.03,.03))
                    for t in np.linspace(a0,a1,9): B.face([P(t-.02,z_1,dd),P(t+.02,z_1,dd),P(t+.02,z_1+1,dd),P(t-.02,z_1+1,dd)],'metal',(.03,.03,.03))
def roof(w,d,h,kind,col,pitch=.36,ov=.45,mat='tile'):
    e=h-.05
    def F(ps,L): # slope with thickness; uv across and down
        a=np.array(ps,float);u=a[1]-a[0];lu=np.linalg.norm(u);u/=lu;B.face(ps,mat,col,[(float((p-a[0])@u),float(np.linalg.norm((p-a[0])-((p-a[0])@u)*u))) for p in a])
    x0,x1,y0,y1=-w/2-ov*.3,w/2+ov*.3,-ov,d+ov;rz=h+(d/2+ov)*pitch
    if kind=='gable':
        F([(x0,y0,e),(x1,y0,e),(x1,d/2,rz),(x0,d/2,rz)],0);F([(x1,y1,e),(x0,y1,e),(x0,d/2,rz),(x1,d/2,rz)],0)
        for x in(-w/2,w/2): B.face([(x,0,h-.1),(x,d,h-.1),(x,d/2,rz-.15)] if x>0 else [(x,d,h-.1),(x,0,h-.1),(x,d/2,rz-.15)],'plaster',B.wall)
    elif kind=='front': # gable end to the sea
        x0,x1=-w/2-ov,w/2+ov;rz=h+(w/2+ov)*pitch
        F([(x0,y1,e),(x0,y0,e),(0,y0,rz),(0,y1,rz)],0);F([(x1,y0,e),(x1,y1,e),(0,y1,rz),(0,y0,rz)],0);B.face([(-w/2,0,h-.1),(w/2,0,h-.1),(0,0,rz-.15)],'plaster',B.wall)
    else:
        r=min(w,d)/2;a=max(w/2-d/2,0);x0,x1=-w/2-ov,w/2+ov
        F([(x0,y0,e),(x1,y0,e),(a,d/2,rz),(-a,d/2,rz)],0);F([(x1,y1,e),(x0,y1,e),(-a,d/2,rz),(a,d/2,rz)],0);F([(x1,y0,e),(x1,y1,e),(a,d/2,rz)],0);F([(x0,y1,e),(x0,y0,e),(-a,d/2,rz)],0)
    # fascia and gutter
    if kind!='front': B.face([(x0,y0,e-.16),(x1,y0,e-.16),(x1,y0,e+.02),(x0,y0,e+.02)],'paint',(.10,.07,.05));B.face([(x0,0,e-.16),(x1,0,e-.16),(x1,y0,e-.16),(x0,y0,e-.16)],'paint',(.12,.08,.06))
    return rz
def house(x,y,z,w,d,floors,rot=0,ground=None,lit=.34):
    B.at(x,y,z,rot);col=R.choice(WALL);k=R.uniform(.55,1.12);col=tuple(v*k for v in col);B.wall=col;shut=R.choice(SHUT);fh=R.uniform(2.9,3.4);h=floors*fh+.7+(.6 if ground else 0)
    cols=max(1,round(w/R.uniform(2.2,2.9)));dc=max(1,round(d/3.4));mat='stone' if R.random()<.22 else 'plaster'
    facade((-w/2,0,0),(1,0,0),(0,-1,0),w,h,cols,floors,col,shut,ground,lit,0,mat)
    facade((w/2,0,0),(0,1,0),(1,0,0),d,h,dc,floors,col,shut,None,lit*.7,0,mat);facade((-w/2,d,0),(0,-1,0),(-1,0,0),d,h,dc,floors,col,shut,None,lit*.7,0,mat)
    B.face([(w/2,d,-9),(-w/2,d,-9),(-w/2,d,h),(w/2,d,h)],mat,col)
    q=R.random()
    if q<.10: # roof terrace with parapet and pergola
        B.box(-w/2,w/2,0,d,h-.1,h,mat,col)
        for a in((-w/2,w/2,0,.25),(-w/2,-w/2+.25,0,d),(w/2-.25,w/2,0,d)): B.box(*a,h,h+.95,mat,col)
        for px in(-w*.3,w*.3): B.rod((px,1,h),(px,1,h+2.5),.06,'paint',(.3,.25,.2),4)
        for i in range(7): B.rod((-w*.35+i*w*.7/6,.6,h+2.5),(-w*.35+i*w*.7/6,d*.6,h+2.5),.05,'paint',(.3,.25,.2),4)
        if R.random()<.7: lamp(*(B.T@np.array([0,1.5,h+2.2,1]))[:3],(1,.6,.28),28)
        return
    rz=roof(w,d,h,'gable' if q<.52 else 'hip' if q<.8 or w>10 else 'front',tuple(v*R.uniform(.6,1.1) for v in R.choice(ROOF)),R.uniform(.24,.5))
    for i in range(R.choice([0,1,1,2])):
        cx,cy=R.uniform(-w*.38,w*.38),d*R.uniform(.3,.65);B.box(cx-.4,cx+.4,cy-.3,cy+.3,h,rz+R.uniform(.5,1.2),'plaster',tuple(v*.9 for v in col));t=rz+.9;B.box(cx-.5,cx+.5,cy-.4,cy+.4,t,t+.12,'tile',ROOF[0])
    if R.random()<.3: ax=R.uniform(-w*.3,w*.3);B.rod((ax,d/2,rz-.3),(ax,d/2,rz+2.4),.035,'metal',(.1,.1,.1),3);B.rod((ax-.7,d/2,rz+2),(ax+.7,d/2,rz+2),.03,'metal',(.1,.1,.1),3)
    if R.random()<.12 and floors>2: # dormer
        B.box(-.9,.9,d*.12,d*.42,h,h+1.7,'plaster',col);B.face([(-1.1,d*.10,h+1.7),(1.1,d*.10,h+1.7),(1.1,d*.45,h+2.3),(-1.1,d*.45,h+2.3)],'tile',ROOF[1]);pane([(-.5,d*.115,h+.5),(.5,d*.115,h+.5),(.5,d*.115,h+1.4),(-.5,d*.115,h+1.4)],.5)
def arches(x0,x1,y,z0,z1,n,rise,depth,col,mat='stone',lit=None,back=True,pier=.24):
    """an arcade facing the sea, in the current frame"""
    cw=(x1-x0)/n;S=10
    for i in range(n):
        a,b=x0+i*cw,x0+(i+1)*cw;p=cw*pier/2;l,r=a+p,b-p;rad=(r-l)/2;c=(l+r)/2;spr=z0+rise-rad
        B.face([(a,y,z0),(l,y,z0),(l,y,z1),(a,y,z1)],mat,col);B.face([(r,y,z0),(b,y,z0),(b,y,z1),(r,y,z1)],mat,col)
        pt=[(c-rad*math.cos(t),spr+rad*math.sin(t)) for t in np.linspace(0,math.pi,S+1)]
        for (xa,za),(xb,zb) in zip(pt,pt[1:]):
            B.face([(xa,y,za),(xb,y,zb),(xb,y,z1),(xa,y,z1)],mat,col);B.face([(xa,y,za),(xa,y+depth,za),(xb,y+depth,zb),(xb,y,zb)],mat,col)
        B.face([(l,y,z0),(l,y+depth,z0),(l,y+depth,spr),(l,y,spr)],mat,col);B.face([(r,y+depth,z0),(r,y,z0),(r,y,spr),(r,y+depth,spr)],mat,col)
        if back: B.face([(a,y+depth,z0),(b,y+depth,z0),(b,y+depth,z1),(a,y+depth,z1)],mat,tuple(v*.8 for v in col))
        if lit: q=B.T@np.array([c,y+depth*.55,spr+rad*.55,1]);lamp(*q[:3],(1,.58,.24),lit,.12)
def crown(x0,x1,y0,y1,z,col,mat='stone',s=1.):
    for (a,b,c,d) in((x0,x1,y0,y0),(x0,x1,y1,y1),(x0,x0,y0,y1),(x1,x1,y0,y1)):
        L=max(b-a,d-c);n=max(2,int(L/(2.1*s)))
        for i in range(n+1):
            t=i/n;px,py=a+(b-a)*t,c+(d-c)*t;B.box(px-.55*s,px+.55*s,py-.4*s,py+.4*s,z,z+1.3*s,mat,col)
def cornice(x0,x1,y0,y1,z,o,h,col,mat='stone'):
    B.box(x0-o,x1+o,y0-o,y1+o,z,z+h,mat,col,True);B.box(x0-o*.5,x1+o*.5,y0-o*.5,y1+o*.5,z-h*.8,z,mat,col,True)
# ---- ground: the broken rock of rock.py, the fortress rock on a finer mesh
n=1024;yy=170+np.arange(n)*.8;xx=-420+np.arange(n)*.8;X,Y=np.meshgrid(xx,yy);gy,gx=np.gradient(H,.8);sl=np.sqrt(gx**2+gy**2)
from land import fbm
f1=fbm(X/14,Y/14,90);f2=fbm(X/70,Y/70,95)
HL,HD=(dict(np.load(W+k+'.npz')) for k in('hill','head'))
def at(D,k,x,y):
    x0,y0,q=D['o'];i,j=int(round((x-x0)/q)),int(round((y-y0)/q));a=D[k];return float(a[min(max(j,0),a.shape[0]-1),min(max(i,0),a.shape[1]-1)])
def spot(x,y):
    """the finest ground here: field, x, y, z"""
    D=HD if -186<x<-42 and 200<y<290 else HL;return D,at(D,'X',x,y),at(D,'Y',x,y),at(D,'Z',x,y)
Z=HL['Z'].copy();hx,hy=HL['X'],HL['Y'];Z[(hx>-187)&(hx<-41)&(hy>201)&(hy<293)]-=9
C=HL['C'];twn=((hx>-60)&(hx<215)&(hy<330))[...,None];C=np.where(twn,np.array(srgb('#6f665a')),C)
grid('ground',hx,hy,np.maximum(Z,-1.5),M['crag'],C);grid('head',HD['X'],HD['Y'],np.maximum(HD['Z'],-1.5),M['crag'],HD['C'])
# ---- quay
QX0,QX1=-52,330;B.at(0,0,0);B.box(QX0,QX1,221,238,-2,1.5,'stone',tuple(v*.8 for v in STONE));B.box(QX0,QX1,220.6,221.6,1.5,1.72,'stone',tuple(v*1.1 for v in STONE))
# ---- the town, row over row
occ=[]
CAMP=(27,252);CHU=(41,254)
LANES=((-9,226,352,.10),(110,226,368,-.10),(196,226,330,-.22))      # stepped lanes: x at the quay, from, to, lean
lane=lambda k,y:LANES[k][0]+(y-238)*LANES[k][3]+4.5*math.sin((y-238)/21+k*2)*min(1,(y-238)/20) if y>238 else LANES[k][0]
def reserved(x,w,y): return any(a<x+w/2 and x-w/2<b and c<y<d for a,b,c,d in((17,57,238,282),(60,103,225,250),(118,146,296,330)))
row=0;y=239.
while y<430:
    u=(y-239)/190;xL=-48+u*26+R.uniform(-4,4)+(18 if y>300 else 0);xR=300-u*150+R.uniform(-8,8);x=xL
    while x<xR:
        q=R.random();w=R.uniform(3.8,5.4) if q<.22 else R.uniform(5.4,8.5) if q<.74 else R.uniform(8.5,12.5) if q<.94 else R.uniform(14,20)
        for k,(_,y0,y1,_s) in enumerate(LANES):
            if y0<y+4<y1:
                lx=lane(k,y+5)
                if x<lx+2.1 and x+w>lx-2.1:
                    if lx-2.1-x>3.4: w=lx-2.1-x
                    else: x=lx+2.1
        cx=x+w/2;x+=w+.02
        if row>0 and R.random()<.12+.25*u: x+=R.uniform(1.2,6.5)      # a yard, a garden, the dark between
        yj=y+(0 if row==0 else R.uniform(-3.4,3.4)+7*fbm(np.array([cx/45.]),np.array([y/45.]),33,2)[0])
        dens=1-.75*max(0,(cx-150)/150)*min(1,u*3+.25)-max(0,u-.45)*1.25
        if reserved(cx,w,yj) or R.random()>dens or (row>0 and R.random()<.05): continue
        fl=R.choice([3,4,4,5,5,6]) if row==0 else R.choice([2,3,3,4,4,5,6]) if u<.35 else R.choice([1,2,2,3,3,4])
        if w>13: fl=min(fl,3)
        if w<5.4 and R.random()<.3: fl+=2
        # households sleep and wake by the quarter
        awake=float(np.clip(.5+1.5*fbm(np.array([cx/30.]),np.array([y/26.]),51,3)[0],0,1));lit=(.62*awake**1.5+.04)*(1-.35*u)*R.choice([.25,.7,1,1,1.3])
        if R.random()<.18: lit=0
        house(cx,yj,min(g(cx,yj),g(cx,yj+6))-.4 if row else 1.5,w,R.uniform(7,12.5),fl,0 if row==0 else R.uniform(-.16,.16)+R.choice([0,0,0,.3,-.3,.5]),row==0,lit)
        if R.random()<.20+.50*awake: lamp(cx+w/2,yj-1.2,g(cx+w/2,yj-1.2)+R.uniform(3.0,4.8),R.choice([(1,.52,.18),(1,.56,.22),(1,.66,.34),(1,.80,.58)]),R.choice([60,120,200,330,480])*(1-.35*u),.12)
        occ.append((cx,yj,w))
    y+=R.uniform(11.,14.5)*(1.12 if row==0 else 1);row+=1
for k,(_,y0,y1,_s) in enumerate(LANES):       # the steps, their side walls, a lamp on a bracket here and there
    y=y0+12.;z=1.5
    while y<y1:
        x=lane(k,y);z=max(z,g(x,y)+.15);B.at(x,y,z);B.box(-2,2,0,1.25,-3,0,'stone',srgb('#a3957f'));B.box(-2.25,-1.95,0,1.25,-3,.8,'stone',srgb('#8a7c68'));B.box(1.95,2.25,0,1.25,-3,.8,'stone',srgb('#8a7c68'))
        if int((y-y0)/1.2)%9==4: lamp(x+(1.5 if int(y)%2 else -1.5),y-.4,z+3.6,(1,.56,.22),R.choice([190,260,340]),.1)
        y+=1.2
print('houses',len(occ),'lit',nwin)
# scattered villas over the olive terraces and out along the shore
for i in range(64):
    x,y=R.uniform(-200,330),R.uniform(330,560);z=g(x,y)
    if x<-60 and y<360: continue
    house(x,y,min(z,spot(x,y)[3])-.5,R.uniform(7,12),R.uniform(7,10),R.choice([1,2,2]),R.uniform(-.4,.4),None,R.choice([0,.3,.6,.8]))
    if R.random()<.8: lamp(x+R.uniform(-5,5),y-3,z+4,(1,.6,.28),R.uniform(120,420),.12)
# a road winding up the hill
for i in range(74):
    t=i/73;x=[lambda t:215-250*t,][0](t);y=360+95*t+22*math.sin(t*9);x+=26*math.sin(t*6.5);lamp(x,y,g(x,y)+4.6,(1,.57,.23),190,.1)
# ---- the merchants' loggia on the quay
B.at(81,230.5,1.5);col=tuple(v*1.12 for v in STONE);B.wall=col
arches(-20,20,0,0,6.4,9,5.2,5.2,col,lit=195);cornice(-20,20,0,14,6.4,.35,.35,col);arches(-20,20,1.0,6.8,12.4,18,4.6,2.6,col,lit=None);facade((-20,3.4,0),(1,0,0),(0,-1,0),40,12.4,18,1,col,SHUT[0],None,.75,6.8,'stone')
for i in range(10): q=B.T@np.array([-18+i*4,2.6,11,1]);lamp(*q[:3],(1,.6,.27),72,.1)
B.box(-20,20,1,14,12.4,16.6,'stone',col);cornice(-20,20,1,14,16.6,.6,.5,col)
for i in range(9): 
    a=-18+i*4.5;pane([(a-.55,.96,13.4),(a+.55,.96,13.4),(a+.55,.96,15.4),(a-.55,.96,15.4)],.5)
for i in range(20): B.box(-20+i*2.05,-19.2+i*2.05,.6,1.2,17.1,18.3,'stone',col)
B.at(81,232,1.5);roof(38,12,17.3,'hip',ROOF[0],.3,.1)
# ---- church and campanile
cz=g(CHU[0],CHU[1]);col=tuple(v*1.2 for v in srgb('#c9b79a'));B.at(CHU[0]+1,CHU[1],cz-1);B.wall=col
B.box(-7,7,0,30,-8,15,'stone',col);roof(14,30,15,'front',ROOF[1],.8,.35)
for s in(-1,1): B.box(s*11-4,s*11+4,3,28,-8,8.6,'stone',col);B.face([(s*7,2.7,12.2),(s*15.4,2.7,8.4),(s*15.4,28,8.4),(s*7,28,12.2)] if s>0 else [(s*15.4,2.7,8.4),(s*7,2.7,12.2),(s*7,28,12.2),(s*15.4,28,8.4)],'tile',ROOF[2])
cornice(-7,7,0,1,14.6,.3,.4,col);cornice(-7,7,0,1,8.6,.25,.3,col)
for a in(-6.3,-2.7,2.7,6.3): B.box(a-.35,a+.35,-.35,.1,0,14.6,'stone',col)
arches(-2.2,2.2,-.05,0,5.6,1,5,.9,col,pier=.2);B.lathe([(1.9,0),(1.9,.3),(1.55,.3)],24,'stone',col,0,0)  # portal; the rose follows
ros=[(1.75*math.cos(t),-.1,11+1.75*math.sin(t)) for t in np.linspace(0,2*math.pi,25)[:-1]];B.face(ros,'room',(1.6,.85,.35),[(.5+.4*math.cos(t),.5+.4*math.sin(t)) for t in np.linspace(0,2*math.pi,25)[:-1]])
for t in np.linspace(0,math.pi,7)[:-1]: B.rod((1.75*math.cos(t),-.16,11+1.75*math.sin(t)),(-1.75*math.cos(t),-.16,11-1.75*math.sin(t)),.09,'stone',col,4)
B.at(CAMP[0],CAMP[1],g(*CAMP)-1);T=3.9;col=tuple(v*1.05 for v in srgb('#cbb795'))
B.box(-T,T,-T,T,-8,31,'stone',col)
for z in(10,20.5): cornice(-T,T,-T,T,z,.28,.4,col)
for s in(-1,1): B.box(s*(T-.7)-.7,s*(T-.7)+.7,-T-.22,-T+.1,-8,30,'stone',col)
for z in(5,14.5,25): B.box(-.35,.35,-T-.04,-T,z,z+2.2,'glass',(.01,.01,.012))
cornice(-T,T,-T,T,30.6,.7,.6,col);arches(-T,T,-T,31.2,38.6,3,6.2,.9,col,back=False);B.box(-T,-T+.9,-T+.9,T,31.2,38.6,'stone',col);B.box(T-.9,T,-T+.9,T,31.2,38.6,'stone',col);B.box(-T,T,T-.6,T,31.2,38.6,'stone',tuple(v*.7 for v in col))
B.lathe([(0,35.6),(.5,35.5),(.7,34.6),(1.05,33.6),(1.1,33.4)],14,'metal',srgb('#a07a3c'))
cornice(-T,T,-T,T,38.6,.8,.6,col);B.box(-T+.8,T-.8,-T+.8,T-.8,39.2,41.6,'stone',col);cornice(-T+.8,T-.8,-T+.8,T-.8,41.6,.3,.35,col)
B.lathe([(4.35,41.9),(0,53.5)],4,'tile',srgb('#8a5a48'),a0=math.pi/4);B.rod((0,0,53),(0,0,56.4),.09,'metal',srgb('#c9a050'));B.rod((-.8,0,55.3),(.8,0,55.3),.08,'metal',srgb('#c9a050'))
bx,by,bz=CAMP[0],CAMP[1],g(*CAMP)-1
lamp(bx,by-.5,bz+32.2,(1,.62,.28),900,.4)
for dx in(-9,9): lamp(bx+dx,by-15,bz+9,(1,.66,.34),9000,.3,(bx,by,bz+27,.62))
lamp(CHU[0]-3,CHU[1]-14,cz+7,(1,.64,.32),2600,.3,(CHU[0]+1,CHU[1],cz+11,1.1))
# a domed church higher up
dx,dy=132,312;dz=g(dx,dy);col=srgb('#d2c2a4');B.at(dx,dy,dz-2);B.wall=col;B.box(-9,9,0,22,-9,14,'stone',col);cornice(-9,9,0,22,14,.4,.5,col);B.face([(-6,-.02,14.5),(6,-.02,14.5),(0,-.02,18)],'stone',col)
for k in(-6,-2,2,6): B.box(k-.4,k+.4,-.4,.1,0,14,'stone',col)
B.lathe([(6.4,14),(6.4,20)],20,'stone',col,0,11);B.lathe([(6.9,20),(6.9,20.5),(6.4,20.5)],20,'stone',col,0,11)
B.lathe([(6.5*math.cos(t),20.5+7.4*math.sin(t)) for t in np.linspace(0,1.4,9)],24,'tile',srgb('#7f8d80'),0,11);B.lathe([(1.2,27.6),(1.2,30.6),(1.5,30.7),(0,33)],10,'stone',col,0,11)
for i in range(10): a=i*.628;B.box(6.2*math.cos(a)-.5,6.2*math.cos(a)+.5,11+6.45*math.sin(a)-.15,11+6.45*math.sin(a)+.15,15.6,18.6,'room',(1.1,.6,.25))
for s in(-10,10): lamp(dx+s,dy-14,dz+5,(1,.68,.38),5200,.3,(dx,dy+6,dz+16,.95))
# ---- the fortress
def tower(x,y,r,h,col,seg=20,batter=1.18,hood=False):
    z=min(g(x,y),g(x,y-r));B.at(x,y,z);B.lathe([(r*batter*1.05,-9),(r*batter,0),(r,h*.45),(r,h-1.6),(r+.55,h-.9),(r+.55,h)],seg,'stone',col)
    B.lathe([(r+.55,h),(0,h+.01)],seg,'stone',col)
    k=max(8,int(2*math.pi*r/2.3))
    if hood: B.lathe([(r+.9,h),(0,h+r*1.25)],seg,'tile',ROOF[2])
    else:
        for i in range(k): a=i*2*math.pi/k;B.box((r+.1)*math.cos(a)-.6,(r+.1)*math.cos(a)+.6,(r+.1)*math.sin(a)-.6,(r+.1)*math.sin(a)+.6,h,h+1.5,'stone',col)
    for i in range(3): a=-1.57+R.uniform(-.8,.8);B.box(r*math.cos(a)-.18,r*math.cos(a)+.18,r*math.sin(a)-.2,r*math.sin(a)+.2,h*.55,h*.55+1.6,'glass',(.01,.01,.01))
    return z
def curtain(a,b,h,col,th=2.2):
    ax,ay=a;bx_,by_=b;L=math.hypot(bx_-ax,by_-ay);n=max(1,int(L/5));top=max(g(ax,ay),g(bx_,by_),g((ax+bx_)/2,(ay+by_)/2))+h
    B.at(ax,ay,0,math.atan2(by_-ay,bx_-ax));zb=min(g(ax,ay),g(bx_,by_))-12
    B.face([(0,-.9,zb),(L,-.9,zb),(L,0,top),(0,0,top)],'stone',col);B.box(0,L,0,th,zb,top,'stone',col)
    for i in range(int(L/2.3)+1): B.box(i*2.3-.6,i*2.3+.6,0,.6,top,top+1.4,'stone',col)
    return top
FC=tuple(v*1.0 for v in srgb('#b8a284'));P=[(-139,250),(-118,238),(-92,236),(-72,247),(-74,274),(-128,280)]
for p,q in zip(P,P[1:]+P[:1]): curtain(p,q,7.5,FC)
for i,(x,y) in enumerate(P): tower(x,y,[4.6,5.2,5.2,4.4,4,4][i],[13,12.5,14,12,13,13][i],FC)
kx,ky=-104,258;kz=g(kx,ky);B.at(kx,ky,kz-1,.12);B.wall=FC;B.box(-7.5,7.5,-6,6,-8,23,'stone',FC);cornice(-7.5,7.5,-6,6,22.4,.7,.6,FC);crown(-7.8,7.8,-6.3,6.3,23,FC)
B.box(-3,2.6,-2.6,3,23,31,'stone',FC);crown(-3.2,2.8,-2.8,3.2,31,FC,s=.8);B.rod((0,0,31),(0,0,39),.09,'metal',(.3,.3,.3))
for i in range(3):
    for j in range(2): pane([(-5+i*4.6,-6.05,8+j*6.5),(-3.9+i*4.6,-6.05,8+j*6.5),(-3.9+i*4.6,-6.05,10+j*6.5),(-5+i*4.6,-6.05,10+j*6.5)],.5)
B.at(-122,262,g(-122,262)-1,-.1);B.wall=FC;facade((-8,0,0),(1,0,0),(0,-1,0),16,11,5,3,FC,SHUT[2],None,.45,0,'stone');B.box(-8,8,.02,9,-5,11,'stone',FC);roof(16,9,11,'hip',ROOF[3])
B.at(-85,260,g(-85,260)-1,.1);facade((-7,0,0),(1,0,0),(0,-1,0),14,9.5,4,2,FC,SHUT[2],None,.45,0,'stone');B.box(-7,7,.02,9,-5,9.5,'stone',FC);roof(14,9,9.5,'gable',ROOF[4])
for x,y,z,tx,ty,tz,e in((-134,206,30,-128,244,42,42000),(-104,200,30,-104,238,44,52000),(-70,206,28,-80,244,44,38000),(-160,222,30,-139,250,44,16000),(-52,232,34,-72,250,42,14000)):
    lamp(x,y,z,(1,.60,.27),e,.4,(tx,ty,tz,.62))
for s in(-9,9): lamp(kx+s,ky-13,kz+7,(1,.64,.32),9000,.3,(kx,ky,kz+20,.9))
# steps and lamps down from the fortress to the town
for i in range(9): t=i/8;x,y=-74+t*32,238-t*2+6*math.sin(t*3);lamp(x,y,max(g(x,y),1)+3.6,(1,.57,.22),240,.1)
# ---- the lighthouse on the rocks
lx,ly=-203,226;lz=max(g(lx,ly),3)-1;B.at(lx,ly,lz);col=srgb('#bdb3a1')
B.lathe([(3.9,-7),(3.8,.5),(3.6,.9),(2.95,.95)],28,'stone',srgb('#7d7364'));B.lathe([(2.95,.9),(2.62,5),(2.3,10),(1.98,15.4),(2.1,15.7),(2.55,16.1),(3.0,16.4),(3.0,16.75),(0,16.76)],32,'lime',col)
B.lathe([(2.50,7.0),(2.335,9.8)],32,'lime',srgb('#8f4a3a'))      # what is left of a red band
B.lathe([(1.35,16.8),(1.35,17.5)],20,'lime',col);B.lathe([(.45,17.5),(.55,18.0),(.55,19.0),(.45,19.5)],16,'glow',(13,9.5,5.6))
for i in range(12): a=i*.5236;B.rod((1.25*math.cos(a),1.25*math.sin(a),17.4),(1.25*math.cos(a),1.25*math.sin(a),19.65),.055,'metal',(.04,.04,.04),4)
B.lathe([(1.27,18.5),(1.27,18.6)],20,'metal',(.04,.04,.04));B.lathe([(1.6,19.6),(1.55,19.8),(.9,20.6),(.25,21.0),(.22,21.3),(0,21.5)],20,'metal',srgb('#4a3a30'));B.rod((0,0,21.4),(0,0,23),.03,'metal',(.1,.1,.1),3)
for i in range(18): a=i*.349;B.rod((2.9*math.cos(a),2.9*math.sin(a),16.8),(2.9*math.cos(a),2.9*math.sin(a),17.9),.03,'metal',(.06,.06,.06),3)
for h_ in(17.35,17.9): B.lathe([(2.93,h_),(2.93,h_+.06)],24,'metal',(.06,.06,.06))
for z_ in(4.2,8.2,12.4): r_=2.95-.063*z_;B.box(-.38,.38,-r_-.10,-r_+.4,z_,z_+1.25,'glass',(.01,.01,.012));B.box(-.55,.55,-r_-.16,-r_+.3,z_-.16,z_,'stone',srgb('#8a7f6e'))
house(lx+9,ly+1,lz,8,6,1,0,None,.8);B.at(lx+9,ly+1,lz);B.box(-9,8,-3.2,-2.9,-3,1.0,'stone',srgb('#7d7364'))
lamp(lx+4,ly-6,lz+3,(1,.62,.3),620,.2,(lx,ly,lz+9,1.1));lamp(lx,ly-3.8,lz+18.6,(1,.8,.5),240,.3)
# ---- life on the quay: lamps, cafe parasols, crates
for i in range(24):
    x=-47+i*15.6;B.at(x,223.2,1.5);B.lathe([(.28,0),(.2,.4),(.09,.6),(.07,4.6),(.05,4.7)],8,'metal',(.02,.02,.02))
    for s in(-.55,.55): B.rod((0,0,4.4),(s,0,4.6),.04,'metal',(.02,.02,.02),4);B.lathe([(0,4.05),(.2,4.15),(.24,4.5),(0,4.75)],8,'glow',(9.5,5.2,2.0),s,0)
    lamp(x,222.6,5.7,(1,.57,.23),300*R.uniform(.75,1.15),.2)
for i in range(46):
    x=R.uniform(-44,58) if i<30 else R.uniform(106,250);y=R.uniform(226,234);c=R.choice([srgb('#e8dcc0'),srgb('#d9c7a0'),srgb('#a23b2a'),srgb('#e6e0d2')]);B.at(x,y,1.5);B.rod((0,0,0),(0,0,2.7),.04,'metal',(.3,.2,.1),4);B.lathe([(1.7,2.25),(0,2.95)],8,'cloth',c)
    if R.random()<.7: lamp(x,y,3.4,(1,.62,.28),44,.1)
    for k in range(3): a=R.uniform(-1.5,1.5);B.box(a-.3,a+.3,-.8,-.2,0,.75,'paint',(.12,.07,.04))
for i in range(34): x=R.uniform(-50,300);B.at(x,221.9,1.5);k=R.uniform(.35,.8);B.box(-k,k,-.3,.5,0,k*1.1,'paint',R.choice([(.2,.13,.07),(.05,.1,.16),(.25,.22,.18)]))
# ---- boats, stern to the quay
def hull(L,bm,fb,col,deck,mat='hull',dr=.5):
    """lofted hull, bow towards the camera (-y)"""
    S=12;K=[(0,-dr),(.62,-dr*.55),(.9,.12*fb),(1,fb)];rows=[]
    for i in range(S+1):
        t=i/S;w=bm/2*(1-max(0,(t-.42)/.58)**2.1)*(.86+.14*min(1,t*4));sh=1+.32*t*t;rows.append([(k*w,-t*L-(z/fb*.05*L*t**3 if z>0 else 0),max(0,z*sh)) for k,z in K])   # cut at the waterline
    for a,b in zip(rows,rows[1:]):
        for i in range(len(K)-1):
            for s in(1,-1):
                q=[a[i],b[i],b[i+1],a[i+1]];q=[(s*p[0],p[1],p[2]) for p in q];B.face(q if s<0 else q[::-1],mat,col if K[i+1][1]>.13*fb else (.10,.02,.015))
        B.face([(-a[-1][0],a[-1][1],a[-1][2]-.05),(-b[-1][0],b[-1][1],b[-1][2]-.05),(b[-1][0],b[-1][1],b[-1][2]-.05),(a[-1][0],a[-1][1],a[-1][2]-.05)],'paint',deck)
    a=rows[0];B.face([(-p[0],p[1],p[2]) for p in a[::-1]]+[p for p in a],mat,col)
def sail(x,y,L,rot=0,lit=False,k=1.):
    B.at(x,y,0,rot,k);c=R.choice([srgb('#e9e9e6'),srgb('#e9e9e6'),srgb('#dfe3e6'),srgb('#1f2f48'),srgb('#5a1f1c'),srgb('#efe8d8')]);bm=L*.31;fb=L*.095;hull(L,bm,fb,c,srgb('#9a7a55'))
    B.box(-bm*.24,bm*.24,-L*.62,-L*.22,fb,fb+.55,'hull',srgb('#e6e4de'))
    for s in(-1,1): 
        for j in range(3): yy_=-L*(.30+.10*j);q=[(s*(bm*.24+.02),yy_,fb+.18),(s*(bm*.24+.02),yy_-L*.06,fb+.18),(s*(bm*.24+.02),yy_-L*.06,fb+.42),(s*(bm*.24+.02),yy_,fb+.42)];B.face(q,'room' if lit else 'glass',(2.4,1.4,.6) if lit else (.01,.012,.015),[(0,0),(1,0),(1,1),(0,1)])
    if lit: B.box(-bm*.16,bm*.16,-L*.625,-L*.62,fb+.12,fb+.45,'room',(2.4,1.4,.6))
    mh=L*1.32;my=-L*.56;al=(.62,.62,.6);B.rod((0,my,fb),(0,my,mh),.085*max(1,L/12),'paint',al,6)
    for f in(.45,.72): 
        B.rod((-bm*.32,my,mh*f),(bm*.32,my,mh*f),.04,'paint',al,4)
    for s in(-1,1): B.rod((s*bm*.47,my+.2,fb),(s*bm*.32,my,mh*.45),.018,'metal',(.4,.4,.4),3);B.rod((s*bm*.32,my,mh*.45),(0,my,mh*.97),.018,'metal',(.4,.4,.4),3)
    B.rod((0,-L*1.03,fb*1.3),(0,my,mh*.97),.05,'cloth',srgb('#d8d2c4'),4);B.rod((0,-.2,fb*1.1),(0,my,mh),.018,'metal',(.4,.4,.4),3)
    B.rod((0,my,fb+1.2),(0,-L*.12,fb+1.3),.17,'cloth',R.choice([srgb('#2b3f5c'),srgb('#d8d2c4'),srgb('#7a2a22')]),6)
    for s in(-1,1):
        for j in range(6): t=.05+j*.17;w=bm/2*(1-max(0,(t-.42)/.58)**2.1)*.96;B.rod((s*w,-t*L,fb),(s*w,-t*L,fb+.65+.3*t*t),.022,'metal',(.5,.5,.5),3)
def motor(x,y,L,rot=0,lit=False,k=1.):
    B.at(x,y,0,rot,k);bm=L*.29;fb=L*.12;hull(L,bm,fb,srgb('#ebebe8'),srgb('#a88a62'));w=srgb('#e8e8e4')
    B.box(-bm*.36,bm*.36,-L*.62,-L*.12,fb,fb+L*.075,'hull',w);B.box(-bm*.30,bm*.30,-L*.50,-L*.16,fb+L*.085,fb+L*.15,'hull',w);B.box(-bm*.38,bm*.38,-L*.52,-L*.08,fb+L*.15,fb+L*.158,'hull',w)
    e=(2.6,1.55,.7) if lit else (.01,.012,.016);m='room' if lit else 'glass'
    for h0,h1,ww,yf,yb in((fb+L*.022,fb+L*.058,.36,-.62,-.14),(fb+L*.10,fb+L*.136,.30,-.50,-.18)):
        B.box(-bm*ww*.9,bm*ww*.9,L*yf-.02,L*yf+.02,h0,h1,m,e)
        for s in(-1,1): B.box(s*bm*ww-.02,s*bm*ww+.02,L*(yf+.02),L*yb,h0,h1,m,e)
    B.rod((0,-L*.3,fb+L*.158),(0,-L*.27,fb+L*.27),.06,'paint',w,4)
def skiff(x,y,rot,k=1):
    B.at(x,y,0,rot,k);c=R.choice([srgb('#3a6d8c'),srgb('#b8442f'),srgb('#e4dcc6'),srgb('#2f6b57'),srgb('#d6a43c')]);hull(5.5,1.9,.62,c,srgb('#7a5f42'));B.box(-.8,.8,-3.1,-2.8,.4,.6,'paint',srgb('#8a6a48'))
    if R.random()<.35: B.box(-.55,.55,-2.6,-1.3,.6,1.9,'paint',srgb('#e6e0d0'));B.box(-.7,.7,-2.8,-1.1,1.9,2.0,'paint',c)
x=-40
if __name__=='__main__':
    while x<300:
        q=R.random();gap=R.uniform(.6,2.4)
        if q<.60: L=R.uniform(9.5,17);sail(x+L*.16,220.4,L,R.uniform(-.05,.05),R.random()<.3);x+=L*.31+gap
        elif q<.72: L=R.uniform(11,19);motor(x+L*.15,220.4,L,R.uniform(-.04,.04),R.random()<.6);x+=L*.29+gap
        elif q<.92: skiff(x+1,220,R.uniform(-.2,.2));x+=2.4+gap*.5
        else: x+=6
    for i in range(9): skiff(R.uniform(-60,60),R.uniform(196,208),R.uniform(0,6.28))
    B.obj('town',M)
    # ---- planting
    P={k:tree(k,M,i) for i,k in enumerate(('cypress','pine','palm','scrub0','scrub1','scrub2','scrub3','scrub4'))};P.update({'stone%d'%i:boulder(M,i) for i in range(6)})
    for x in(-34,-20,2,14,112,128,144,160): inst(P['palm'],x+R.uniform(-1,1),225.5,1.5,R.uniform(.9,1.25))
    free=lambda x,y,m=5:all(abs(x-a)>w/2+m*.4 or not(-m*.5<y-b<11) for a,b,w in occ) and all(not(y0<y<y1) or abs(x-lane(k,y))>2.5+m*.2 for k,(_,y0,y1,_s) in enumerate(LANES))
    c=0
    while c<470:
        x=R.gauss(60,150);y=R.uniform(250,560) if c>110 else R.uniform(240,330)
        if not(-300<x<380) or not free(x,y) or reserved(x,3,y) or (-142<x<-68 and y<285): continue
        D,X_,Y_,z=spot(x,y)
        if z<2 or at(D,'gz',x,y)>1.3: continue
        k=R.random();inst(P['cypress' if k<.45 else 'pine'],X_,Y_,z-.3,R.uniform(.5,1.3) if k<.45 else R.uniform(.5,1.2));c+=1
    # scrub: it needs soil, so it follows ledges, gullies and the foot of the rock, in thickets of all sizes
    sc=[P['scrub%d'%i] for i in range(5)];th=lambda x,y,q,k:float(fbm(np.array([x/q]),np.array([y/q]),k,3)[0])
    def scrub(x,y,k):
        if x<-42 and y<290:       # the nearest ledge
            q=[(x+R.uniform(-1.3,1.3),y+R.uniform(-1.3,1.3)) for _ in range(5)];x,y=min(q,key=lambda e:at(spot(*e)[0],'gz',*e))
        D,X_,Y_,z=spot(x,y)
        if z<3.2 or not free(x,y,1.5) or reserved(x,2,y) or (-138<x<-73 and 242<y<279): return False
        gz=at(D,'gz',x,y)
        if gz>(2.2 if x<-42 else 1.25) or (gz>.9 and R.random()<.5): return False
        inst(R.choice(sc),X_,Y_,z-.12*k,k);return True
    c=t=0
    while c<46000 and t<200000:
        t+=1;head=R.random()<.30
        x,y=(R.uniform(-190,-42),R.uniform(212,290)) if head else (R.uniform(-420,395),200+560*R.random()**1.3)
        D,_x,_y,z=spot(x,y);v=th(x,y,30,61)*.9+th(x,y,8,63)*.75+(.45*math.exp(-max(z-5,0)/8)-.10+.5*at(D,'gully',x,y) if head else .30)
        if v<R.uniform(-.06,.16): continue
        k=min(2.6,R.lognormvariate(-.42,.55))*(.62 if head else 1.15)*(1+max(0,(y-350)/300))*(.7+min(1,max(0,v))*.9)
        if scrub(x,y,k):
            c+=1
            for j in range(R.choice([0,1,2,4])): r_=k*1.3;c+=scrub(x+R.gauss(0,r_),y+R.gauss(0,r_),k*R.uniform(.25,.8))
    print('scrub',c,t,flush=True)
    # scree: angular, many small and few large, below the faces and along the water
    st=[P['stone%d'%i] for i in range(6)];c=t=0
    while c<17000 and t<200000:
        t+=1;q=R.random()
        if q<.55: x,y=R.uniform(-186,-44),203+45*R.random()**1.6
        elif q<.72: x,y=R.gauss(-198,20),R.uniform(206,238)
        else: x,y=R.uniform(-420,395),R.uniform(210,620)
        D,X_,Y_,z=spot(x,y)
        if z<-.3 or not free(x,y,1) or reserved(x,2,y) or (x>-56 and y<332): continue
        gz=at(D,'gz',x,y);shore=z<2.6
        if gz>1.1 or (not shore and (th(x,y,11,71)<-.05 or z>24)): continue
        k=min(3.2 if shore else 1.8,.22*(1-R.random())**-.62)*(1 if q<.72 else 1.6);inst(st[R.randrange(6)+0],X_,Y_,z+.1*k,k);c+=1
    print('stones',c,t,flush=True)
    camera(*CROP,WID)
    for ps in PASS.split(','):   # in this order: albedo, depth, beauty, resp
        if ps=='albedo': undo=flat();camera(*CROP,1200);render('town_a',4,0);undo()
        elif ps=='depth': undo=depth();camera(*CROP,1200);render('town_d',4,0);undo()
        elif ps=='patch':   # one corner again, on the same pixels: columns, rows of the 3584 wide plate
            i0,i1,j0,j1=1960,2160,516,640;k=2.2/3584;q=(-1.1+i0*k,-1.1+i1*k,.4254-j1*k,.4254-j0*k)
            camera(*q,i1-i0);sun((-.62,-.55,.62),(.42,.58,1),.085,.03);render('town_p',64,3,(.0056,.0066,.0165));three('town_p_r',48)
        elif ps=='beauty': camera(*CROP,WID);sun((-.62,-.55,.62),(.42,.58,1),.085,.03);render('town',SPP,3,(.0056,.0066,.0165))
        elif ps=='resp': camera(*CROP,int(WID*.86));three('town_r',int(SPP*.8))
