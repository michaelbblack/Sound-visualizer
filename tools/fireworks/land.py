"""Eroded heightfields for the harbour: work/near.npy (the bay's own hill, 0.8 m cells) and work/far.npy (the massif, 9 m cells)."""
import numpy as np, subprocess, os, sys
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work/')
def vn(x,y,seed):
    xi=np.floor(x).astype(np.int64);yi=np.floor(y).astype(np.int64);u=x-xi;v=y-yi
    def g(i,j):
        h=(i*374761393+j*668265263+seed*974711)&0xffffffff;h=((h^(h>>13))*1274126177)&0xffffffff;a=((h^(h>>16))&0xffff)/65536*2*np.pi
        return np.cos(a),np.sin(a)
    U=u*u*u*(u*(u*6-15)+10);V=v*v*v*(v*(v*6-15)+10);r=0
    for di,dj,w in((0,0,(1-U)*(1-V)),(1,0,U*(1-V)),(0,1,(1-U)*V),(1,1,U*V)):
        a,b=g(xi+di,yi+dj);r=r+w*(a*(u-di)+b*(v-dj))
    return r*1.5
def fbm(x,y,s,o=7,g=.5):
    a=1;r=0
    for i in range(o): r=r+a*vn(x*2**i+i*17.3,y*2**i-i*9.1,s+i);a*=g
    return r
def ridged(x,y,s,o=8):
    a=1;r=0;p=1
    for i in range(o):
        n=1-np.abs(vn(x*2**i+i*5.7,y*2**i+i*3.3,s+i))*1.6;n=np.clip(n,0,1)**2;r=r+a*n*p;p=np.clip(n*1.4,0,1);a*=.5
    return r
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def blur(h,s):
    r=int(s*3)+1;k=np.exp(-np.arange(-r,r+1)**2/(2*s*s));k/=k.sum()
    for ax in(0,1):
        p=[(0,0),(0,0)];p[ax]=(r,r);q=np.pad(h,p,mode='edge');h=sum(w*np.take(q,np.arange(i,i+h.shape[ax]),ax) for i,w in enumerate(k))
    return h
def erode(h,cell,drops,seed):
    (h/cell).astype(np.float32).tofile(W+'a.raw');subprocess.check_call([W+'terrain',W+'a.raw',W+'b.raw',str(len(h)),str(drops),str(seed)])
    b=np.fromfile(W+'b.raw',np.float32).reshape(2,*h.shape);return b[0]*cell,b[1]
if __name__=='__main__':
    # near: x -420..400, y 170..990
    n=1024;x,y=np.meshgrid(-420+np.arange(n)*.8,170+np.arange(n)*.8)
    slope=np.interp(y,[170,232,250,300,420,560,700,990],[-14,-5,3,24,84,128,168,190])
    side=1+.30*ss(40,330,x)-.35*ss(-30,-200,x)
    h=slope*np.where(slope>0,side,1)
    rough=ss(20,170,h);h=h+rough*(42*(ridged(x/260,y/260,5)-.9))+fbm(x/60,y/60,9)*(1.5+7*rough)
    # the headland: a rock spur running towards the camera
    cx=-108+10*fbm(y/70,y*0+3,21,3);d=np.hypot((x-cx)/58,np.maximum(np.abs(y-262)-30,0)/34)
    rock=40*np.exp(-np.maximum(d-.25,0)**2*2.3)+fbm(x/22,y/22,31)*5.5*np.exp(-d*d)
    h=np.where(h>rock,h,rock-6*(rock<6))
    # a low tail of rock out to the lighthouse
    d=np.hypot(np.maximum(np.abs(x+196)-26,0)/15,(y-226)/12);h=np.maximum(h,8.5*np.exp(-d*d*1.4)-3+2.5*fbm(x/9,y/9,41))
    h0=h.copy();h,f=erode(h,.8,420000,3)
    h=blur(h,.8)
    # the town's own ground stays as laid out
    town=ss(-62,-40,x)*(1-ss(130,185,y-60-.0*x))*ss(226,236,y);h=h*(1-town)+h0*town
    np.save(W+'near.npy',h.astype(np.float32));np.save(W+'nearf.npy',f)
    n=1024;x,y=np.meshgrid(-4600+np.arange(n)*9.,1100+np.arange(n)*9.)
    q=x/y
    env=np.interp(y,[1100,1700,2600,4300,6500,10300],[0,90,350,930,1500,1700])
    env=env*(.62+.75*ss(-.05,.75,q)+.42*np.exp(-((q+.55)/.22)**2)-.34*np.exp(-((q+.13)/.10)**2)-.2*ss(-.75,-1,q))
    wx=fbm(x/2600,y/2600,60,4)*700;wy=fbm(x/2600+7,y/2600,64,4)*700
    h=env*(.28+.62*ridged((x+wx)/2900,(y+wy)/2900,70))+env*.05*fbm(x/300,y/300,80)
    h,f=erode(h,9.,600000,5)
    h=blur(h,1.6)*.75+blur(h,5)*.25
    np.save(W+'far.npy',h.astype(np.float32));np.save(W+'farf.npy',f);print(h.max())
