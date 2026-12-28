"""The mole's wall and deck, in a frame whose -y faces the water: every block worn, chipped and set a little differently; tide line, weed, rust."""
from kit3d import *
from land import fbm, ss, blur
from rock import cells, hsh, rgb
Y0=-5.68;TOP=2.2;RC=1.6
def plan(u,L,inset):
    """along the sea front, round the corner, across the head. u in metres"""
    a=L-RC;q=RC*math.pi/2;x=np.where(u<a,u,np.where(u<a+q,a+RC*np.sin((u-a)/RC),L));y=np.where(u<a,Y0,np.where(u<a+q,Y0+RC-RC*np.cos((u-a)/RC),Y0+RC+u-a-q));t=np.clip((u-a)/RC,0,math.pi/2)
    nx,ny=np.sin(t),-np.cos(t);return x-nx*inset,y-ny*inset,nx,ny
def to(T,x,y,z): return T[0,0]*x+T[0,1]*y+T[0,3],T[1,0]*x+T[1,1]*y+T[1,3],z
def wall(M,T,L):
    du=.024;u=np.arange(-9.5,L+7,du);v=np.concatenate([np.arange(0,TOP,.017),TOP+np.arange(0,1.25,.022)]);U,V=np.meshgrid(u,v)
    wav=.05*fbm(U/2.2,V*0,3,3)+.10*fbm(U/9,V*0,4,2)
    ed=np.array([-.6,.02,.47,.93,1.36,1.74,2.2,9.]);k=np.clip(np.searchsorted(ed,V+wav*(V<TOP),side='right')-1,0,6);k=np.where(V>=TOP,5,k)
    # here and there one tall stone takes the place of two courses
    big2=hsh(np.floor(U/1.6).astype(np.int64),np.zeros_like(k)+300);k=np.where((k==2)&(big2>.72),3,k);k=np.where((k==4)&(big2<.24)&(big2>.0),3,k);edl=np.where((k==3)&(big2>.72),ed[2],ed[k]);edh=np.where((k==3)&(big2<.24),ed[5],ed[k+1])
    lo,hi=edl,edh;sz=np.array([1.9,1.5,1.7,1.35,1.55,1.75,1])[k];q=U/sz+k*.37;i=np.floor(q).astype(np.int64);e=lambda n:n+.36*(hsh(n,k+20)*2-1);i=np.where(q<e(i),i-1,i);i=np.where(q>=e(i+1),i+1,i);a,b=e(i),e(i+1);du_=np.minimum(q-a,b-q)*sz
    su=U/1.6-np.floor(U/1.6);sd=np.minimum(su,1-su)*1.6;nb=lambda s:hsh(np.floor(U/1.6).astype(np.int64)+s,np.zeros_like(k)+300);ch=((nb(1)>.72)!=(big2>.72))&(su>.5)|((nb(-1)>.72)!=(big2>.72))&(su<.5)|((nb(1)<.24)!=(big2<.24))&(su>.5)|((nb(-1)<.24)!=(big2<.24))&(su<.5)
    du_=np.where(ch&(k==3),np.minimum(du_,sd),du_)
    dv=np.where(V<TOP,np.where(k==5,V+wav-lo,np.minimum(V+wav-lo,hi-V-wav)),np.where(k==5,9,9.));r1,r2,r3=hsh(i,k),hsh(i,k+40),hsh(i,k+80)
    n1=fbm(U/.55,V/.55,60,5);n2=fbm(U/.16,V/.16,66,4);big=fbm(U/5,V/3,70,3)
    joint=.006+.020*r2+.02*np.clip(n1,0,1);edge=np.minimum(du_,dv)+.022*n2;rnd=.030+.05*r3
    body=np.clip((edge-joint)/rnd,0,1);body=np.sqrt(np.clip(body*(2-body),0,1))        # rounded arris
    miss=(hsh(i,k+120)>.93)&(k<5)                                                       # a stone washed out
    dep=np.where(edge>joint,0,-.10-.06*n1)
    chip=ss(.10,.32,fbm(U/.42+9,V/.30,81,4)-.55*np.minimum(du_,dv)/.25)*.09            # broken corners
    d=(r1-.5)*.11+((q-a)/(b-a)-.5)*(r2-.5)*.08+(body-1)*.045+dep-chip+.022*n1+.009*n2+.07*big-miss*.28*body
    batter=.32*np.clip(1-V/TOP,0,1)
    wl=V<TOP;ins=np.where(wl,0,V-TOP);z=np.where(wl,V,TOP)
    # coping: every stone sits at its own height, its front edge worn round and broken away
    set_=(r1-.5)*.075;arr=.075+.07*r3;ew=np.where(wl,np.clip(TOP-V,0,9),ins);rd=np.where(ew<arr,arr-np.sqrt(np.clip(arr*arr-(arr-ew)**2,0,None)),0)
    bite=ss(.16,.42,fbm(U/.55+31,U*0,90,4))*(.05+.13*r2)*np.exp(-ew/.13)
    off=np.where(wl,d+batter-np.where(k==5,rd*.8+bite,0),-rd*.2-bite*.5);tz=np.where(wl,np.where(k==5,set_*np.clip((V-1.74)/.4,0,1)-bite*.4,0),set_-rd*.8-bite+.010*n1+.004*n2-.05*(1-np.clip((du_-joint)/.05,0,1)))
    x,y,nx,ny=plan(U,L,ins);x=x+nx*off;y=y+ny*off;Z=z+tz
    # stone
    c=np.stack([rgb(h) for h in('#9a8d79','#877b69','#a3957d','#766c5f','#8f7f68','#6b655b')])[(hsh(i,k+7)*6).astype(int)]*(.62+.62*hsh(i,k+9))[...,None]
    c=c*(1+.40*n1+.25*n2)[...,None]*(.55+.45*np.clip((edge-joint)/.05,0,1))[...,None]*np.where(miss,.35,1)[...,None]
    st=ss(.0,.5,fbm(U/.22,V/3.2,95,4)+.35*fbm(U/2.5,V*0,97,2))*np.where(wl,1,0);c=c*(.88-.36*st)[...,None]     # rain from the drains
    rough=.82-.22*st*0
    tide=V+.16*fbm(U/1.7,V*0,100,4)+.09*n1;lime=np.exp(-((tide-1.12)/.10)**2)*ss(-.15,.25,n1);c=c*(1-.5*lime)[...,None]+rgb('#b3ab98')*(.5*lime)[...,None]
    wet=np.where(wl,ss(1.10,.86,tide),0);w=wet[...,None];c=c*(1-w)+(c*.46+rgb('#2c2e24')*.5)*w
    wd=np.where(wl,ss(.74,.50,tide+.18*fbm(U/.6,V/.9,103,3)),0)[...,None];c=c*(1-wd)+rgb('#3a4826')*(.9+.9*np.clip(n2[...,None]+.3,0,1))*wd
    bar=wet*ss(.98,.80,tide)*ss(.55,.70,tide)*ss(.05,.3,n2);c=c+rgb('#a39c8a')[None,None]*(.40*bar)[...,None]                                   # barnacles
    for ux in(8.7,17.4,26.1,34.8): rs=np.exp(-((U-ux-.05*n1)/.13)**2)*ss(.3,1.7,V)*wl*ss(-.4,.3,n1);c=c*(1-.65*rs)[...,None]+rgb('#6a3a20')*(.65*rs)[...,None]
    rough=rough*(1-wet)+(.17+.16*np.clip(n1+.3,0,1)+.10*wd[...,0])*wet
    pud=(~wl)*ss(.05,.25,fbm(U/1.4,V/.9,107,3))*(ins>.15);c=c*(1-.45*pud)[...,None];rough=rough*(1-pud)+.16*pud
    X,Y,Z=to(T,x,y,Z);grid('mole',X,Y,Z,M['mole'],np.concatenate([np.clip(c,.003,1),rough[...,None]],-1))
def deck(M,T,L):
    """worn paving behind the coping, puddles in the low places"""
    s=.05;x,y=np.meshgrid(np.arange(-9,L-1.1,s),np.arange(-4.95,6,s));i,dx,_,_=cells(x+.0*y,1.05,130,.36);j=np.floor((y+hsh(i,i*0+5)*.8)/.72).astype(np.int64);fy=((y+hsh(i,i*0+5)*.8)/.72-j);dy=np.minimum(fy,1-fy)*.72
    e=np.minimum(dx,dy);n1=fbm(x/.6,y/.6,131,4);n2=fbm(x/.17,y/.17,135,3);low=fbm(x/3.4,y/2.4,137,3);r=hsh(i,j);jn=np.clip((e-.012-.012*n1)/.05,0,1)
    z=TOP-.045+(r-.5)*.035+.012*n1+.004*n2-.04*(1-jn)+.03*low;c=(rgb('#8c806d')*(.6+.65*hsh(i,j+9))[...,None]*(1+.35*n1+.2*n2)[...,None])*(.45+.55*jn)[...,None]
    pud=ss(.02,.22,-low+.12*n1);z=np.where(pud>.6,z*.3+(TOP-.052)*.7,z);c=c*(1-.50*pud)[...,None];rough=.80*(1-pud)+.07*pud
    X,Y,Z=to(T,x,y,z);grid('deck',X,Y,Z,M['mole'],np.concatenate([np.clip(c,.003,1),rough[...,None]],-1))
def weed(B,L):
    """weed hanging at the tide mark, mooring rings, an iron ladder, a worn rope fender"""
    tuft=fbm(np.arange(0,80,.05),np.zeros(1600),150,4)
    for _ in range(26000):
        u=R.uniform(-9,L-1.7);d=tuft[int((u+9)/.05)%1600]
        if d<R.uniform(-.35,.45): continue
        z=R.uniform(.03,.58)+.12*d;n=R.randint(1,3);ln=R.uniform(.03,.075);w=R.uniform(.006,.022);y=Y0-.36*(1-z/TOP)-R.uniform(-.02,.045);p=(u,y,z);g=R.uniform(1.,3.);c=tuple(v*g for v in R.choice([(.020,.030,.010),(.030,.036,.012),(.034,.026,.010)]))
        for k in range(n):
            q=(p[0]+R.gauss(0,.02),p[1]-.004,max(.004,p[2]-ln));B.face([(p[0]-w,p[1],p[2]),(p[0]+w,p[1],p[2]),(q[0]+w*.8,q[1],q[2]),(q[0]-w*.8,q[1],q[2])],'weed',c);p=q
    ir=srgb('#4a2f22')
    for u in(8.7,17.4,26.1,34.8):
        P=[(u+.16*math.sin(t),Y0-.16-.03*math.cos(t),1.52-.17*(1-math.cos(t))) for t in np.linspace(0,6.283,17)]
        for a,b in zip(P,P[1:]): B.rod(a,b,.022,'metal',ir,6)
        B.box(u-.07,u+.07,Y0-.2,Y0,1.46,1.6,'metal',ir)
    for s in(-.2,.2): B.rod((21.6+s,Y0-.42,-.2),(21.6+s,Y0-.20,2.15),.024,'metal',ir,6);B.rod((21.6+s,Y0-.20,2.15),(21.6+s,Y0+.35,2.5),.024,'metal',ir,6);B.rod((21.6+s,Y0+.35,2.5),(21.6+s,Y0+.5,2.15),.024,'metal',ir,6)
    for i in range(8): z=.05+i*.29;B.rod((21.4,Y0-.42+.094*z,z),(21.8,Y0-.42+.094*z,z),.017,'metal',ir,5)
    for u,z0 in((12.4,1.05),(13.1,.95),(30.4,1.0)):       # old tyres on ropes
        for a in np.linspace(0,6.283,27)[:-1]:
            b=a+.2417
            for h in range(8):
                f=lambda t,q:(u+(.34+.12*math.cos(q))*math.cos(t),Y0-.28-.11*math.sin(q)-.10*(1-z0/TOP),z0+(.34+.12*math.cos(q))*math.sin(t));q0,q1=h*.7854,(h+1)*.7854;B.face([f(a,q0),f(b,q0),f(b,q1),f(a,q1)],'cloth',(.014,.014,.015))
        for s in(-.05,.05): B.rod((u+s,Y0-.27,z0+.42),(u+s*3,Y0-.10,TOP-.02),.016,'cloth',srgb('#7a6a4c'),5);B.rod((u+s*3,Y0-.10,TOP),(u+s*3,Y0+.7,TOP+.05),.016,'cloth',srgb('#7a6a4c'),5)
