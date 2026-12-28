# Four night trees drawn leaf by leaf with a depth buffer: light of the sky, light
# of the street lamps, coverage. Light is dimmed by the leaves it has to pass,
# counted in a voxel grid. Written as a 2 x 2 atlas like the other textures.
import numpy as np, os, math
from PIL import Image
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','scenes'); N=1024
def through(D,p,dirs,far):
    """share of light that reaches the points p from each direction"""
    n=D.shape[0]; s=np.zeros(len(p))
    for d,w in dirs:
        a=np.zeros(len(p))
        for t in np.linspace(.03,far,12):
            q=((p+d*t)*np.array([1,1,1])+np.array([.5,.5,0]))*n; i=q.astype(int); ok=np.all((i>=0)&(i<n),1); a[ok]+=D[tuple(i[ok].T)]
        s+=w*np.exp(-a*far/12*18)
    return s
def tree(seed,W,H0,levels=5):
    r=np.random.default_rng(seed); seg=[]; tips=[]
    def grow(p,d,L,ra,n):
        q=p+d*L; seg.append((p,q,ra,ra*.72))
        if n<=2: tips.append((q,n))
        if n==0: return
        for _ in range(int(r.integers(2,5))):
            e=d+r.normal(0,.60,3)*np.array([W*1.7,W*1.7,.55]); e[2]+=.12; e/=np.linalg.norm(e); grow(q,e,L*r.uniform(.60,.86),ra*.62,n-1)
    grow(np.zeros(3),np.array([r.normal(0,.05),0,1.])/1.,H0,.0095,levels)
    u=r.normal(size=(70,3)); u/=np.linalg.norm(u,axis=1)[:,None]; u*=r.uniform(.35,1,(70,1)); T=np.array([t for t,_ in tips]); z0=np.median(T[:,2])
    T=np.vstack([T,T,np.repeat(np.array([T[:,0].mean()*.5,0,z0+.02])+u*np.array([W*.42,W*.42,.27]),max(1,len(T)//45),0)]); T=T[T[:,2]>H0*.9]; top=np.percentile(T[:,2],99)+.03; wd=np.percentile(np.abs(T[:,0]),99)+.03; k=min(.95/top,.47/wd); T*=k; seg=[(a*k,b*k,u*k,v*k) for a,b,u,v in seg]
    n=60000; c=T[r.integers(0,len(T),n)]+r.normal(0,.026,(n,3))*np.array([1,1,.75]); c=c[c[:,2]>.12]; n=len(c)
    g=48; D=np.zeros((g,g,g)); i=np.clip(((c+np.array([.5,.5,0]))*g).astype(int),0,g-1); np.add.at(D,tuple(i.T),1); D/=max(np.percentile(D[D>0],90),1)
    up=[(np.array(d)/np.linalg.norm(d),w) for d,w in(((0,0,1),.4),((.8,-.3,.7),.2),((-.8,-.3,.7),.2),((0,-1,.4),.2))]
    sky=through(D,c,up,.5)
    lamp=np.zeros(n)
    for L in(np.array([-.42,-.50,.36]),np.array([.55,-.42,.30])):
        d=L-c; l=np.linalg.norm(d,axis=1); dd=d/l[:,None]; a=np.zeros(n)
        for t in np.linspace(.02,.4,10):
            j=((c+dd*t+np.array([.5,.5,0]))*g).astype(int); ok=np.all((j>=0)&(j<g),1); a[ok]+=D[tuple(j[ok].T)]
        lamp+=np.exp(-a*.04*20)*.10/(l*l+.03)
    v=r.uniform(.55,1.25,n)*r.choice([1,1,1,1.5],n)
    S=np.zeros((N,N)); G=np.zeros((N,N)); A=np.zeros((N,N)); Z=np.full((N,N),9.)
    yy,xx=np.mgrid[0:N,0:N]
    for a,b,u,w in seg:                                                # limbs
        m=max(2,int(np.linalg.norm(b-a)*N/2))
        for t in np.linspace(0,1,m):
            p=a+(b-a)*t; q=max(.9,(u+(w-u)*t)*N); x=(p[0]+.5)*N; y=(1-p[2])*N-2; R=int(q)+1
            x0,x1,y0,y1=max(0,int(x)-R),min(N,int(x)+R+1),max(0,int(y)-R),min(N,int(y)+R+1)
            if x1<=x0 or y1<=y0: continue
            h=(xx[y0:y1,x0:x1]-x)/q; m_=(abs(h)<1)&(p[1]<Z[y0:y1,x0:x1]); hh=np.sqrt(1-np.minimum(h*h,1))
            Z[y0:y1,x0:x1][m_]=p[1]; A[y0:y1,x0:x1][m_]=1; S[y0:y1,x0:x1][m_]=(.12+.1*hh)[m_]; G[y0:y1,x0:x1][m_]=((.20+.4*hh)*np.exp(-(p[2]-.2)**2*6))[m_]
    for i in np.argsort(-c[:,1]):                                      # leaves, far ones first
        x=(c[i,0]+.5)*N; y=(1-c[i,2])*N; q=2.4+1.6*v[i]; R=5; x0,y0=int(x)-R,int(y)-R
        if x0<0 or y0<0 or x0+11>N or y0+11>N: continue
        a=i*2.399; ca,sa=math.cos(a),math.sin(a); X=xx[y0:y0+11,x0:x0+11]-x; Y=yy[y0:y0+11,x0:x0+11]-y
        m=((X*ca+Y*sa)/q)**2+((Y*ca-X*sa)/(q*.6))**2<1; m&=c[i,1]<Z[y0:y0+11,x0:x0+11]
        A[y0:y0+11,x0:x0+11][m]=1; S[y0:y0+11,x0:x0+11][m]=sky[i]*v[i]; G[y0:y0+11,x0:x0+11][m]=lamp[i]*v[i]
    f=lambda a:a.reshape(256,4,256,4).mean((1,3))
    return f(S),f(G),f(A)
t=[tree(s,w,h) for s,w,h in((5,.8,.24),(6,.5,.18),(12,.9,.2),(8,.65,.30))]
g=lambda q:np.vstack([np.hstack(q[:2]),np.hstack(q[2:])]); S,L,A=(g([x[i] for x in t]) for i in range(3))
S=S/np.percentile(S[A>.6],96)*.85; L=L/np.percentile(L[A>.6],96)*.85
im=Image.fromarray((np.clip(g([S,L,A,A*0]),0,1)*255).astype(np.uint8)); im.save(f'{OUT}/trees.webp',quality=86,method=6); print(im.size,os.path.getsize(f'{OUT}/trees.webp'))
