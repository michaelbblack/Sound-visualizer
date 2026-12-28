# Facade textures. Every file is a greyscale atlas of 2 x 2
# quadrants; the scene packs them into RGBA on the GPU.
#   mat_N : albedo, open-sky light, light from below, glass     16 bays x 16 floors
#   lit_N : what glows once 15 / 35 / 65 / 100 % of rooms are lit  32 x 32 (stored as sqrt)
import numpy as np, sys, os
from PIL import Image
def gaussian_filter(a,s,mode='wrap'):
    fy=np.fft.fftfreq(a.shape[0])[:,None]; fx=np.fft.rfftfreq(a.shape[1])[None]
    return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*(np.pi*s)**2*(fx*fx+fy*fy)),a.shape)
def map_coordinates(a,yx,order=1,mode='wrap'):
    y,x=yx; n=a.shape[0]; iy=np.floor(y).astype(int); ix=np.floor(x).astype(int); fy=y-iy; fx=x-ix
    g=lambda j,i:a[(iy+j)%n,(ix+i)%n]
    return (g(0,0)*(1-fx)+g(0,1)*fx)*(1-fy)+(g(1,0)*(1-fx)+g(1,1)*fx)*fy
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','scenes')
S=64                                   # pixels per bay while drawing
rng=np.random.default_rng(5)

def save(name,qs,q):
    a=np.vstack([np.hstack(qs[:2]),np.hstack(qs[2:])])
    im=Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8))
    p=f'{OUT}/{name}.webp'; im.save(p,quality=q,method=6); print(name,im.size,os.path.getsize(p)//1024,'KB')
def shrink(a,k=2):
    if min(a.shape)==1: a=np.broadcast_to(a,(max(a.shape),)*2)
    h,w=a.shape; return a.reshape(h//k,k,w//k,k).mean((1,3))
def noise(n,beta,seed,ax=1,ay=1):
    r=np.random.default_rng(seed); f=np.fft.rfft2(r.standard_normal((n,n)))
    ky=np.fft.fftfreq(n)[:,None]*n*ay; kx=np.fft.rfftfreq(n)[None]*n*ax; k=np.hypot(kx,ky); k[0,0]=1
    f*=k**(-beta); f[0,0]=0; a=np.fft.irfft2(f,(n,n)); return a/a.std()

# ---- facade layouts: a period of bays; rectangles are x0,x1,y0,y1 in cells, y down
# each returns height (+ out), glass mask, albedo, list of (window rects per bay, unit size)
class F:
    def __init__(s,per): s.per=per; s.w=[];s.p=[]
def layout(style):
    # wins: (x0,x1,y0,y1) in a cell ; relief: (x0,x1,y0,y1,height,albedo)
    L=dict(per=1,base=(0.0,.5),wins=[[]],rel=[],depth=-.5,mull=[],kind='office',grime=.16)
    if style==0:   # curtain wall
        L.update(wins=[[(.025,.975,.03,.74)]],base=(0,.20),depth=-.10,rel=[(0,.022,0,1,.10,.55),(.978,1,0,1,.10,.55),(0,1,.76,.775,.05,.40)],mull=[('v',.5,.016),('h',.20,.012)],grime=.05)
    if style==1:   # ribbon windows
        L.update(wins=[[(0,1,.10,.60)]],base=(0,.62),depth=-.30,rel=[(0,1,.63,.655,.10,.70),(0,1,.055,.075,.12,.66)],mull=[('v',0,.022),('v',.333,.016),('v',.667,.016)],grime=.18)
    if style==2:   # stone piers, recessed spandrels
        L.update(per=2,wins=[[(.26,.60,.12,.72)],[(.02,.0,.0,.0),(.40,.74,.12,.72)]],base=(-.35,.36),depth=-.8,rel=[(-.17,.17,0,1,.45,.66),(.74+.12,1.14,0,1,.12,.60)],mull=[('w',.5,.035),('hw',.45,.035)],grime=.22)
        L['wins']=[[(.24,.62,.12,.74)],[(.38,.76,.12,.74)]]
        L['relp']=[[(0,.17,0,1,.45,.66),(.70,1,0,1,.12,.58)],[(.0,.30,0,1,.12,.58),(.83,1,0,1,.45,.66)]]
        L['rel']=[]
    if style==3:   # brick, sash windows
        L.update(wins=[[(.27,.73,.20,.76)]],base=(0,.34),depth=-.45,rel=[(.22,.78,.765,.81,.16,.70),(.23,.77,.13,.195,.05,.62)],mull=[('hw',.5,.05),('w',.5,.025)],kind='home',grime=.28,brick=1)
    if style==4:   # flats: slab edges, set back glazing, party walls
        L.update(per=2,wins=[[(.08,1,.16,.90)],[(0,.62,.16,.90)]],base=(-.1,.60),depth=-.9,kind='home',grime=.2,
          mull=[('v',0,.02),('v',.5,.03)])
        L['relp']=[[(0,.07,0,1,.40,.68),(0,1,0,.13,.40,.74),(0,1,.62,.645,.34,.32)],[(.93,1,0,1,.40,.68),(0,1,0,.13,.40,.74),(0,.64,.62,.645,.34,.32)]]
    if style==5:   # close vertical fins
        L.update(wins=[[(.04,.46,.02,.80),(.54,.96,.02,.80)]],base=(0,.24),depth=-.25,rel=[(-.03,.03,0,1,.55,.62),(.97,1.03,0,1,.55,.62),(.47,.53,0,1,.55,.62)],grime=.06)
    if style==6:   # hotel: pairs of tall windows in smooth stone
        L.update(per=2,wins=[[(.42,.88,.16,.84)],[(.12,.58,.16,.84)]],base=(0,.52),depth=-.5,rel=[(0,1,.965,1,-.06,.40)],mull=[('w',.5,.03)],kind='home',grime=.18)
    if style==7:   # deep precast frames
        L.update(wins=[[(.15,.85,.17,.85)]],base=(.2,.74),depth=-.9,rel=[(0,.018,0,1,.05,.4),(0,1,0,.018,.05,.4)],mull=[('w',.5,.03)],grime=.16)
    return L
def draw(style,N):
    L=layout(style); n=N*S; H=np.full((n,n),L['base'][0]); A=np.full((n,n),float(L['base'][1])); G=np.zeros((n,n)); M=np.zeros((n,n))
    y=(np.arange(n)+.5)/S; fy=y%1; cx=np.floor(y).astype(int); fx=fy
    X=fx[None,:]; Y=fy[:,None]; per=L['per']; colp=cx%per
    def band(v,a,b): return np.clip((np.minimum(v-a,b-v))*S+.5,0,1)
    for p in range(per):
        c=(colp==p)[None,:]
        for (x0,x1,y0,y1) in L['wins'][p]:
            if x1<=x0: continue
            m=band(X,x0,x1)*band(Y,y0,y1)*c
            if x0<=0 or x1>=1:                                 # runs across the joint
                bx=np.ones_like(X); 
                if x0>0: bx=np.clip((X-x0)*S+.5,0,1)
                if x1<1: bx=np.clip((x1-X)*S+.5,0,1)
                m=bx*band(Y,y0,y1)*c
            mu=np.zeros_like(m)
            for k in L['mull']:
                if k[0]=='v': d=np.minimum(abs(X-k[1]),1-abs(X-k[1])); mu=np.maximum(mu,np.clip((k[2]-d)*S+.5,0,1)*np.ones_like(m))
                if k[0]=='h': mu=np.maximum(mu,np.clip((k[2]-abs(Y-k[1]))*S+.5,0,1)*np.ones_like(m))
                if k[0]=='w': mu=np.maximum(mu,np.clip((k[2]*.5-abs(X-(x0+(x1-x0)*k[1])))*S+.5,0,1)*np.ones_like(m))
                if k[0]=='hw': mu=np.maximum(mu,np.clip((k[2]*.5-abs(Y-(y0+(y1-y0)*k[1])))*S+.5,0,1)*np.ones_like(m))
            g=m*(1-mu)
            H=H*(1-m)+m*(L['depth']+mu*.1); A=A*(1-m)+m*(.30*mu+.06*(1-mu)); G=np.maximum(G,g)
        for (x0,x1,y0,y1,h,al) in L.get('relp',[L['rel']]*per)[p]:
            m=(np.clip((X-x0)*S+.5,0,1) if x0>0 else 1)*(np.clip((x1-X)*S+.5,0,1) if x1<1 else 1)*(np.clip((Y-y0)*S+.5,0,1) if y0>0 else 1)*(np.clip((y1-Y)*S+.5,0,1) if y1<1 else 1)*c
            H=H*(1-m)+m*h; A=A*(1-m)+m*al; G=G*(1-m)
    return L,H,A,G
def material(i,L,H,A,G,N=16):
    n=N*S
    hs=H*S*.22                                             # height in pixels
    pad=lambda a,s:gaussian_filter(a,s,mode='wrap')
    ao=1.0
    for s,k in((3,.10),(8,.07),(18,.035)): ao=ao*np.exp(-np.maximum(pad(hs,s)-hs,0)*k)
    gy=(np.roll(hs,-1,0)-np.roll(hs,1,0))/2                # y runs down: h grows downward = faces up
    gy=pad(gy,.8)
    # a recess is shadowed from the sky by its lintel, and catches street light on it
    def march(sg):
        occ=np.zeros_like(hs)
        for d in(2,4,7,11,16): occ=np.maximum(occ,np.clip((np.roll(hs,sg*d,0)-hs)/(d*1.0),0,1))
        return 1-occ*.75
    top=ao*march(1)*np.clip(1+gy*.55,.25,2.2); low=ao*march(-1)*np.clip(1-gy*.55,.25,2.2)
    g=noise(n,1.1,100+i,1,1)*.5+noise(n,1.3,200+i,5,.35)*.7     # patches and vertical streaks
    A=A*(1+L['grime']*g*.55)
    pan=np.random.default_rng(i).normal(0,1,(N,N)).repeat(S,0).repeat(S,1); A=A*(1+.05*pan*(1-G))
    if L.get('brick'):
        r=np.random.default_rng(9).normal(0,1,(n//4,n//8)).repeat(4,0).repeat(8,1); A=A*(1+.14*r*(1-G))
    save(f'mat_{i}',[shrink(np.clip(A,0,1)),shrink(top/2),shrink(low/2),shrink(G)],82)
def lit(i,L,G,N=32):
    r=np.random.default_rng(40+i); n=N*S; home=L['kind']=='home'
    fy=((np.arange(n)+.5)/S)%1; Y=fy[:,None]; X=fy[None,:]
    # zones of light: open offices fill runs of bays, flats a room or two
    rank=np.zeros((N,N)); br=np.zeros((N,N)); typ=np.zeros((N,N),int)
    for f in range(N):
        fl=r.random(); c=int(r.integers(0,4)) if home else 0
        c0=0 if home else int(r.integers(0,8)); c=0
        while c<N:
            w=int(r.integers(1,3)) if home else int(r.choice([2,3,4,6,8,12,16,20]))
            rk=r.random(); z=np.arange(c,min(N,c+w)); z=(z+c0)%N
            rank[f,z]=rk if home else .55*rk+.45*fl
            br[f,z]=np.clip(np.exp(r.normal(-.35,.62)),.1,2.2) if home else np.clip(np.exp(r.normal(-.45,.35)),.2,1.6)
            typ[f,z]=int(r.integers(0,4)); c+=w
    order=np.argsort(np.argsort(rank.ravel())).reshape(N,N)/(N*N)
    if not home: br*=np.exp(r.normal(0,.13,(N,N)))
    up=lambda a:a.repeat(S,0).repeat(S,1)
    BR=up(br); T=up(typ); r1=up(r.random((N,N))); r2=up(r.random((N,N)))
    if home:
        # lamp glow, curtains at the sides, sometimes a blind drawn down
        room=.55+.55*np.exp(-(((X-(.25+.5*r1))/.28)**2+((Y-.42)/.22)**2))+.25*(1-Y)
        fur=np.clip((Y-(.66+.14*r2))*S*.5,0,1); room*=1-.55*fur
        cu=.10+.16*r1; edge=np.minimum(X-.2,.8-X); drape=np.clip((cu-edge)*S*.4,0,1)*(T>0)
        fold=.62+.16*np.cos(X*2*np.pi*(11+0*r1))
        room=room*(1-drape)+fold*drape*.8
        bl=np.clip((.20+.55*r2-Y)*S*.4,0,1)*(T==2); room=room*(1-bl)+(.68-.1*np.cos(Y*2*np.pi*14))*bl
        shut=(T==3)*(r1>.4); room=np.where(shut,.42*fold+.1,room)
    else:
        # ceiling lights in rows seen from below, a dim back wall, desks
        ceil=np.exp(-((Y-.17)/.045)**2)*(.55+.45*(np.cos(X*2*np.pi*2)>-.2))+.6*np.exp(-((Y-.29)/.028)**2)*(np.cos(X*2*np.pi*3+1)>-.1)
        room=.50+.28*(1-Y)+.85*ceil
        desk=np.clip((Y-(.60+.10*r1))*S*.5,0,1); room*=1-.45*desk
        col=np.clip((.05-abs(X-r2))*S,0,1)*(r1>.72); room*=1-.6*col
        bl=np.clip((.12+.5*r2-Y)*S*.4,0,1)*(r1<.30); room=room*(1-bl)+(.42-.08*np.cos(Y*2*np.pi*12))*bl
    E=np.clip(room*BR*.42,0,1)*G
    q=[]
    for a,b in((0,.15),(.15,.35),(.35,.65),(.65,1.01)): q.append(np.sqrt(shrink(E*up((order>=a)&(order<b)))))
    save(f'lit_{i}',q,84)
def facades():
    for i in range(8):
        L,H,A,G=draw(i,16); material(i,L,H,A,G)
        L,H,A,G=draw(i,32); lit(i,L,G)
def plains():
    n=1024; y=(np.arange(n)+.5)/S; f=y%1; X=f[None,:]; Y=f[:,None]; o=np.ones((n,n))
    # 8 stone / concrete panels
    g=noise(n,1.2,1)*.5+noise(n,1.2,2,6,.3)*.7
    j=np.minimum(np.minimum(Y,1-Y),np.minimum(X,1-X)); seam=1-np.clip((j-.012)*S,0,1)
    A=.52*(1+.10*g)*(1-.45*seam); save('mat_8',[shrink(A),shrink(o*.5*(1-.4*seam)),shrink(o*.5*(1-.4*seam)),shrink(o*0)],82)
    # 9 louvres
    l=.5+.5*np.cos(Y*2*np.pi*6); fr=np.clip((.05-np.minimum(X,1-X))*S,0,1)
    A=.34*(1+.08*g)*(.35+.65*l)*(1-fr)+.45*fr; save('mat_9',[shrink(A),shrink(.25+.35*l),shrink(.55-.35*l),shrink(o*0)],82)
    # 10 roof: gravel, membranes, stains
    g2=noise(n,.35,3); pan=np.random.default_rng(3).normal(0,1,(8,8)).repeat(128,0).repeat(128,1)
    A=.30*(1+.18*g2+.22*noise(n,1.3,4)+.12*pan); save('mat_10',[shrink(np.clip(A,0,1)),shrink(o*.5),shrink(o*.5),shrink(o*0)],78)
    # 11 shop fronts, two floors tall glazing with fascia
    yy=(y%2)/2; Y2=yy[:,None]; x2=((y%2)/2)[None,:]
    gl=np.clip((Y2-.30)*S,0,1)*np.clip((.95-Y2)*S,0,1)*np.clip((np.minimum(x2,1-x2)-.05)*S,0,1)
    mu=np.maximum(np.clip((.012-abs(x2-.5))*2*S,0,1),np.clip((.010-abs(Y2-.46))*2*S,0,1)); gl=gl*(1-mu)
    A=.46*(1-gl)*(1+.1*g)+.05*gl; A=np.where(Y2<.24,A*.7,A)
    save('mat_11',[shrink(A),shrink(.5*(1-.5*gl)),shrink(.5*o),shrink(gl)],82)
    n=2048; y=(np.arange(n)+.5)/S; Y2=((y%2)/2)[:,None]; x2=((y%2)/2)[None,:]; r=np.random.default_rng(77)
    gl=np.tile(gl,(2,2)); up=lambda a:np.kron(a,np.ones((128,128)))
    b=up(np.clip(np.exp(r.normal(-.35,.55,(16,16))),.12,1.6)); a1=up(r.random((16,16))); a2=up(r.random((16,16))); k=r.random((16,16))
    room=.7+.5*np.exp(-((Y2-.36)/.05)**2)+.35*np.cos(x2*2*np.pi*(5))*np.exp(-((Y2-.36)/.04)**2)
    dx=np.random.default_rng(78).random((16,96)); sh=np.repeat(np.repeat(dx,128,0),2048//96+1,1)[:,:2048]; st=np.clip((Y2-(.62+.30*sh))*S,0,1); room=room*(1-.60*st)
    E=np.clip(room*b*.55,0,1)*gl
    save('lit_11',[np.sqrt(shrink(E*up((k>=a)&(k<c)))) for a,c in((0,.55),(.55,.75),(.75,.9),(.9,1.1))],84)
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True); [globals()[f]() for f in (sys.argv[1:] or ['facades','plains'])]
