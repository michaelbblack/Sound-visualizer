"""Broken rock: bedding, joints and ledges cut into the smooth heightfield. Writes work/hill.npz (the bay's hill, 0.5 m) and work/head.npz (the fortress rock, 0.125 m)."""
import numpy as np, sys, os
from land import fbm, blur, ss, W
def up(H,x,y):
    """bicubic sample of the 0.8 m field"""
    i=np.clip((x+420)/.8,1,1020.99);j=np.clip((y-170)/.8,1,1020.99);a=i.astype(int);b=j.astype(int);u=i-a;v=j-b
    def w(t): return (-.5*t+t*t-.5*t**3,1-2.5*t*t+1.5*t**3,.5*t+2*t*t-1.5*t**3,-.5*t*t+.5*t**3)
    U,V=w(u),w(v);return sum(V[q]*sum(U[p]*H[b+q-1,a+p-1] for p in range(4)) for q in range(4))
def hsh(*k):
    h=np.zeros(np.broadcast(*k).shape,np.int64)
    for q,p in zip(k,(374761393,668265263,1440662683,974711)): h=(h+np.asarray(q,np.int64)*p)&0xffffffff;h=((h^(h>>13))*1274126177)&0xffffffff
    return ((h^(h>>16))&0xffff)/65536
def cells(t,sz,seed,var=.42):
    """irregular intervals along t: index, distance to the nearest border, place inside 0..1, size"""
    q=t/sz;i=np.floor(q).astype(np.int64);e=lambda k:k+var*(hsh(k,seed*0+k*0+seed)*2-1);i=np.where(q<e(i),i-1,i);i=np.where(q>=e(i+1),i+1,i);a,b=e(i),e(i+1);return i,np.minimum(q-a,b-q)*sz,(q-a)/(b-a),(b-a)*sz
def carve(x,y,h,mask,bed,jnt,seed,deep=1.):
    """h stepped into beds, each bed broken by joints. mask: how much. returns z, dx, dy, shade data"""
    dip=.13*x-.10*y+3.2*fbm(x/48,y/48,seed,3)
    wob=fbm(x/9,y/9,seed+3,3)
    # joints: two sets, a little bent, plus rare master joints that become gullies
    a,b=x*.94+y*.34,-x*.34+y*.94;a=a+1.8*fbm(x/22,y/22,seed+5,3);b=b+1.8*fbm(x/22,y/22,seed+7,3)
    mi,md,_,_=cells(a,jnt*4.2,seed+1);gully=np.exp(-(md/(.42*jnt))**2)*(.35+.65*hsh(mi,mi*0+seed))
    ji,jd,_,_=cells(a,jnt,seed+2);ki,kd,_,_=cells(b,jnt*1.3,seed+4)
    blk=hsh(ji,ki,ji*0+seed)
    s=h+dip+(blk-.5)*bed*.75+wob*.8-gully*bed*.9*deep
    li,ld,lf,lt=cells(s,bed,seed+6,.40);hard=hsh(li,li*0+seed+9)
    # inside a bed the slope is a ledge, then a riser
    w=.10+.20*hsh(li,li*0+seed+11);r=ss(.5-w,.5+w,lf+.10*wob);step=(r-lf)*lt
    # thinner beds within the risers
    ti,td,tf,tt=cells(s+.3*wob,bed*.23,seed+8,.38);thin=(ss(.25,.75,tf)-tf)*tt
    z=h+mask*(step*.92+thin*.7+(blk-.5)*bed*.30-gully*bed*.75*deep)
    crack=np.maximum(np.exp(-(jd/(.07*jnt+.05))**2)*.8,np.exp(-(kd/(.07*jnt+.05))**2)*.6)*(hsh(ji,li,ki)>.25)
    out=mask*((hard-.5)*bed*.30+(hsh(ji,li,ki+3)-.5)*bed*.28+(hsh(ji,ti,ki)-.5)*bed*.10-crack*bed*.24-gully*bed*.2)
    ledge=1-np.abs(2*r-1)*0-4*r*(1-r)
    return z,out,dict(li=li,ti=ti,hard=hard,crack=crack,gully=gully,ledge=ledge,blk=hsh(ji,li,ki))
def rgb(h): return np.array([(int(h[i:i+2],16)/255)**2.2 for i in(1,3,5)])
def tint(x,y,z,h,d,mask,sl,seed,veg):
    """colour of the rock, soil on the ledges, wet and weed at the water"""
    n1=fbm(x/3.1,y/3.1+z/2.3,seed+21,4);n2=fbm(x/17,y/17,seed+23,3);st=fbm(x/.9,z/14+y/30,seed+25,4)
    a=hsh(d['li'],d['li']*0+seed+31)[...,None];b=hsh(d['ti'],d['li'],d['li']*0+7)[...,None]
    C=rgb('#9c8c76')*(1-a)+rgb('#7a7064')*a;C=np.where(a>.8,rgb('#a98660'),C);C=C*(.62+.6*b)*(1+.30*(d['blk'][...,None]-.5))
    C=C*(1+.55*n1[...,None])*(1-.45*ss(.05,.55,st)[...,None])
    li=ss(.12,.5,fbm(x/1.3+z,y/1.3,seed+27,4))[...,None];C=C*(1-.35*li)+rgb('#6f7355')*.35*li     # lichen
    C=C*1.45;C=C*(1-.78*np.maximum(d['crack'],.55*d['gully'])[...,None])
    soil=rgb('#5a4f38')*(1+.6*n1[...,None]);gr=rgb('#4c5230')*(1+.6*n1[...,None]);g=np.clip(.45+n2+.6*n1,0,1)[...,None];S=soil*(1-g)+gr*g
    k=np.clip(1-mask*1.0+mask*veg,0,1)[...,None];C=C*(1-k)+S*k
    wet=ss(3.0,1.5,z+.9*n1)[...,None];C=C*(1-wet)+rgb('#2b2822')*(.9+.6*b)*wet;w2=ss(1.5,.7,z+.5*n1)[...,None];C=C*(1-w2)+rgb('#1c2414')*w2
    return np.clip(C,.004,1)
def finish(x,y,z,out,nx,ny): return x+nx*out,y+ny*out,z
if __name__=='__main__':
    H=np.load(W+'near.npy').astype(np.float64);Hs=blur(H,2.2)
    P=np.array([(-139,250),(-118,238),(-92,236),(-72,247),(-74,274),(-128,280)],float);c=P.mean(0)
    def inside(x,y,grow):
        """signed distance to the fortress plan, positive outside"""
        d=np.full(x.shape,-1e9)
        for p,q in zip(P,np.roll(P,-1,0)): e=q-p;n=np.array([e[1],-e[0]])/np.hypot(*e);d=np.maximum(d,(x-p[0])*n[0]+(y-p[1])*n[1])
        return d-grow
    def run(name,x0,x1,y0,y1,s,bed,jnt,seed,head):
        x,y=np.meshgrid(np.arange(x0,x1,s),np.arange(y0,y1,s));h=up(H,x,y);hs=up(Hs,x,y);gy,gx=np.gradient(hs,s);sl=np.hypot(gx,gy);nx,ny=-gx/(sl+.15),-gy/(sl+.15)
        f=fbm(x/38,y/38,seed+40,4)
        if head:
            dd=inside(x,y,1.5);m=ss(0,5,dd)*ss(-187,-172,x)*ss(-44,-60,x)*ss(292,280,y)*ss(-3,1.,h)
            # buttresses and bays, a steeper upper cliff over an apron
            h=h+m*(3.6*fbm(x/19,y/33,77,3)*ss(3,14,h)+ (np.interp(h,[-3,0,5,11,17,24,34,42],[-3,0,3.4,7.5,16.5,26,35.5,42])-h)*.9)
            slm=np.hypot(*np.gradient(h,s));mask=m*np.clip(ss(.28,.62,blur(slm,6))+.35+.5*ss(9,3,h),0,1)
        else:
            twn=ss(-66,-56,x)*ss(222,208,x)*ss(345,325,y);mask=(1-twn)*ss(.62,1.02,sl+.35*f)*ss(4,9,h);mask=np.maximum(mask,.85*ss(-3,0,h)*ss(8,3,h)*(x<-60))
            tail=np.exp(-((x+196)/45)**2-((y-226)/16)**2);mask=np.maximum(mask,tail*ss(-3,0,h));m=mask
            mask=mask*ss(0,10,np.maximum(inside(x,y,0),0)+(x>-60)*99)
        z,out,d=carve(x,y,h,mask,bed,jnt,seed);z=z+mask*.35*fbm(x/1.7,y/1.7,seed+50,4)*bed/3
        z=np.where(h<-2,h,z);gz=np.hypot(*np.gradient(z,s))
        veg=np.clip(ss(1.1,.35,gz)*.75*ss(.0,.35,f+.32),0,1)
        C=tint(x,y,z,h,d,mask,sl,seed,veg);X,Y,Z=finish(x,y,z,out,nx,ny)
        np.savez(W+name+'.npz',X=X.astype(np.float32),Y=Y.astype(np.float32),Z=Z.astype(np.float32),C=C.astype(np.float32),m=mask.astype(np.float32),gz=gz.astype(np.float32),gully=d['gully'].astype(np.float32),o=np.array([x0,y0,s]));print(name,x.shape,flush=True)
    run('head',-190,-38,198,296,.125,3.4,3.1,5,True)
    run('hill',-420,398,170,985,.5,6.5,5.5,15,False)
