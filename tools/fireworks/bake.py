"""Turns the raw renders in work/ into the plates in assets/scenes/: tone curve, haze by distance, glow round the lamps, bled edges."""
import numpy as np, os, sys
from PIL import Image
from land import fbm, blur
D=os.path.dirname(os.path.abspath(__file__));W=D+'/work/';A=D+'/../../assets/scenes/'
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def load(n): return np.load(W+n+'.npy').astype(np.float32)
def size(a,w,h):
    if a.ndim==2: return np.asarray(Image.fromarray(a.astype(np.float32),mode='F').resize((w,h),Image.LANCZOS))
    return np.stack([size(a[...,i],w,h) for i in range(a.shape[-1])],-1)
def gblur(a,s):
    """wide gaussian on a reduced copy"""
    k=max(1,int(s/3));h,w=a.shape[:2];b=np.maximum(size(a,max(8,w//k),max(8,h//k)),0);b=np.stack([blur(b[...,i],s/k) for i in range(b.shape[-1])],-1);return np.maximum(size(b,w,h),0)
def enc(c): return np.clip(np.maximum(c,0)/8,0,1)**(1/3)
def save(n,a,q,lossy_a=None): 
    Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(A+n+'.webp',quality=q,method=6);print(n,a.shape,os.path.getsize(A+n+'.webp')//1024,'KB')
def bleed(c,a):
    """colour continues past the outline, so that filtering finds no dark fringe"""
    p=c*a[...,None];o=c.copy();w=np.clip(a,0,1)
    out=np.where(a[...,None]>.98,c,0);
    for s in(1.5,5,20):
        n=gblur(p,s);d=gblur(w[...,None],s);f=n/np.maximum(d,1e-3);out=np.where((a[...,None]>.02),np.where(a[...,None]>.02,c,out),np.where((d>.03)&(out==0),f,out))
    return out
def stack(*t): return np.vstack(t)
def layer(name,src,w,h,qc,ql,lw=None,haze=None,glow=(),grade=None):
    c=load(src);a=np.clip(c[...,3],0,1);rgb=c[...,:3]/np.maximum(a,.02)[...,None];r=load(src+'_r');
    if r.shape!=c.shape: r=size(r,c.shape[1],c.shape[0])
    a=np.clip(c[...,3],0,1);rgb=c[...,:3]/np.maximum(a,.02)[...,None];rr=np.clip(r[...,:3]/np.maximum(np.clip(r[...,3],0,1),.02)[...,None],0,2)
    if grade: rgb=grade(rgb)
    if name=='right': rgb=rgb*(1+1.4*np.exp(-rgb.max(-1,keepdims=True)*40));rr=rr**.85;rr=np.stack([rr[...,0],rr[...,1]+.32*rr[...,0],rr[...,2]+.08*rr[...,0]],-1)   # open up the shadows of the wall; shells over the middle graze it too
    if haze is not None:
        d=load(src+'_d');dz=d[...,0]/np.maximum(d[...,3],.02)*1000
        if dz.shape!=a.shape: dz=size(dz,a.shape[1],a.shape[0])
        hz,hc,hr=haze(dz,a);rgb=rgb*(1-hz)[...,None]+np.array(hc)*hz[...,None];rr=rr*(1-hz)[...,None]+hr*hz[...,None]
    pm=rgb*a[...,None]
    for s,k in glow: rgb=rgb+gblur(np.maximum(pm-.35,0),s*a.shape[1]/2600)*k
    rgb=bleed(rgb,a);rr=bleed(rr,a)
    save('fw-'+name,enc(size(rgb,w,h)),qc)
    lw=lw or w;lh=round(h*lw/w);rs=np.sqrt(np.clip(size(rr,lw,lh),0,1));save('fw-'+name+'-l',stack(rs[...,0],rs[...,1],rs[...,2],np.clip(size(a,lw,lh),0,1)),ql)
def sky():
    w,h=2048,683;a=np.fromfile(W+'sky.raw',np.float32).reshape(5,h,w);print('sky max',a.max((1,2)))
    # night cloud: soft at the rim, dim where the moon falls full on it
    soft=lambda q,s,k:q*(1-k)+gblur(q[...,None],s)[...,0]*k
    x=np.linspace(-1.2,1.2,w)[None];y=np.linspace(.8,0,h)[:,None]
    a[0]=soft(np.clip(a[0],0,1),9,.65)**1.15;a[1]=soft(a[1],7,.7);a[1]=.46*a[1]/(1+1.0*a[1])*(1-.40*ss(-.35,-.95,x)*ss(.12,.4,y))
    for i in(2,3,4): a[i]=soft(a[i],5,.55)
    t=[np.clip(a[0],0,1)]+[np.sqrt(np.clip(blur(a[i],.7),0,1)) for i in(2,3,4)]+[np.sqrt(np.clip(blur(a[1],.6)*1.0,0,1))]
    save('fw-sky',stack(*t),82)
def far():
    c=load('far');h,w=c.shape[:2];y=np.linspace(.436,-.004,h)[:,None]*np.ones(w)
    n=fbm(np.linspace(0,14,w)[None]*np.ones((h,1)),y*55,3,5)
    def hz(d,a): 
        low=np.exp(-np.maximum(y-.01,0)*15);k=1-np.exp(-d/6500*(.42+1.5*low*(1+.9*n)));return np.clip(k,0,.92),(.020,.021,.044),.10
    layer('far','far',2048,round(2048*h/w),92,82,2048,hz)
def town():
    c=load('town');h,w=c.shape[:2]
    def hz(d,a): return np.clip(1-np.exp(-np.maximum(d-215,0)/2300),0,.4),(.017,.017,.032),.07
    layer('town','town',4096,round(4096*h/w),int(os.environ.get('QT',96)),int(os.environ.get('QL',88)),3072,hz,((3,.26),(11,.13),(40,.06)),lambda c:c*1.5)
    a=load('town_a');m=a[...,3:];r=a[...,:3]/np.maximum(m,.02);l=r@np.array([.21,.72,.07],np.float32);r=size(bleed(np.clip(1+.82*(r/np.maximum(l,.004)[...,None]-1),0,2),a[...,3]),1024,round(1024*h/w));save('fw-town-a',np.clip(r/2,0,1),70)
def fore(s,n):
    c=load('fore_'+s);h,w=c.shape[:2];layer(n,'fore_'+s,w,h,92,82,None,None,((3,.25),(14,.16)),lambda c:c*1.7)
if __name__=='__main__':
    for f in sys.argv[1:]: {'sky':sky,'far':far,'town':town,'left':lambda:fore('l','left'),'right':lambda:fore('r','right')}[f]()
