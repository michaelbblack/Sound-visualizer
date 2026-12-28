# Models every building, boat and piece of the waterfront out of quads, in three
# levels of detail, bakes ambient occlusion by ray casting and writes meshes.bin.
# One unit is about 18 m; a storey is 0.2. A tower's y = 0 is its main roof and
# its shaft runs far below, so it can rise out of its podium. Static parts
# (podium, quay, boats) are measured from the ground.
import numpy as np, sys, os, json, math
DRAFT='draft' in sys.argv                                              # without the occlusion, for a quick look
F=.2; BOT=-15.2
A,B,CON,LOU,ROOF,SHOP,MET,LAMP,RED,GLA,DECK,HULL,BRICK,LEAF=range(14); ST=128
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','scenes')

class M:
    def __init__(s,l,seed): s.l=l; s.q=[]; s.r=np.random.default_rng(seed); s.rep=None; s.st=0; s.fl=None; s.ph=0
    def quad(s,p,uv,mat,n=None):
        p=np.array(p,float)
        if n is None:
            n=np.cross(p[1]-p[0],p[3]-p[0]); 
            if np.linalg.norm(n)<1e-9: n=np.cross(p[2]-p[1],p[0]-p[1])
            n=n/max(np.linalg.norm(n),1e-9); n=-n                    # left handed: x right, y up, z away
            n=np.repeat(n[None],4,0)
        fl=[255 if s.fl is None else min(254,max(0,(q[1]-s.fl)*32)) for q in p]
        s.q.append((p,np.array(uv,float),np.array(n,float),mat|s.st,fl,s.rep))
    def wall(s,a,b,y0,y1,mat,a1=None,b1=None,bay=F,n=None,vt=None):
        """a -> b left to right seen from outside; a1, b1 the top corners"""
        a1=a if a1 is None else a1; b1=b if b1 is None else b1
        w=math.dist(a,b); k=max(1,round(w/bay)); u=s.ph; s.ph=(s.ph+k+3)%16
        if w<.09: k=w/bay
        vt=-y1/F if vt is None else vt
        vb=vt+(y1-y0)/F
        s.quad([(a[0],y0,a[1]),(b[0],y0,b[1]),(b1[0],y1,b1[1]),(a1[0],y1,a1[1])],[(u,vb),(u+k,vb),(u+k,vt),(u,vt)],mat,n)
    def flat(s,x0,x1,z0,z1,y,mat=ROOF,down=False):
        q=[(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)]; 
        if down: q=q[::-1]
        s.quad(q,[(p[0]*5+8,p[2]*5+8) for p in q],mat)
    def box(s,x0,x1,y0,y1,z0,z1,mat=CON,top=ROOF,bottom=None,sides='fblr',vt=None):
        if 'f' in sides: s.wall((x0,z0),(x1,z0),y0,y1,mat,vt=vt)
        if 'r' in sides: s.wall((x1,z0),(x1,z1),y0,y1,mat,vt=vt)
        if 'b' in sides: s.wall((x1,z1),(x0,z1),y0,y1,mat,vt=vt)
        if 'l' in sides: s.wall((x0,z1),(x0,z0),y0,y1,mat,vt=vt)
        if top is not None: s.flat(x0,x1,z0,z1,y1,top)
        if bottom is not None: s.flat(x0,x1,z0,z1,y0,bottom,True)
    def ledge(s,x0,x1,z0,z1,y0,y1,o,mat=CON,bottom=True):
        s.box(x0-o,x1+o,y0,y1,z0-o,z1+o,mat,mat,mat if bottom else None)
    def parapet(s,x0,x1,z0,z1,y,h=.06,t=.035,mat=CON):
        """a roof with an upstand round it"""
        s.box(x0,x1,y,y+h,z0,z1,mat,None)
        if s.l<2:
            a,b,c,d=x0+t,x1-t,z0+t,z1-t; Y=y+h
            s.wall((b,c),(a,c),y,Y,mat); s.wall((b,d),(b,c),y,Y,mat); s.wall((a,d),(b,d),y,Y,mat); s.wall((a,c),(a,d),y,Y,mat)
            for q in((x0,x1,z0,c),(x0,x1,d,z1),(x0,a,c,d),(b,x1,c,d)): s.flat(*q,Y,mat)
            s.flat(a,b,c,d,y,ROOF)
        else: s.flat(x0,x1,z0,z1,y+h,ROOF)
    def piers(s,x0,x1,z0,z1,y0,y1,every=2,w=.05,o=.035,mat=CON,sides='fblr',ends=True,up=0.0):
        """vertical ribs on the joints between bays"""
        def run(a,b,L):
            k=max(1,round(L/F)); st=L/k
            js=[j for j in range(0,k+1) if j%every==0 or (ends and j in(0,k))]
            for j in js:
                t=min(max(j*st,w/2),L-w/2); yield t
        def rib(ax,ay,dx,dz,nx,nz):
            a=(ax-dx*w/2+nx*o,ay-dz*w/2+nz*o); b=(ax+dx*w/2+nx*o,ay+dz*w/2+nz*o); ai=(ax-dx*w/2,ay-dz*w/2); bi=(ax+dx*w/2,ay+dz*w/2); Y=y1+up
            s.wall(a,b,y0,Y,mat); s.wall(ai,a,y0,Y,mat); s.wall(b,bi,y0,Y,mat)
            s.quad([(a[0],Y,a[1]),(b[0],Y,b[1]),(bi[0],Y,bi[1]),(ai[0],Y,ai[1])],[(0,0),(.3,0),(.3,.3),(0,.3)],mat)
            if up>0: s.wall(bi,ai,y1,Y,mat)
        if 'f' in sides: [rib(x0+t,z0,1,0,0,-1) for t in run(x0,x1,x1-x0)]
        if 'b' in sides: [rib(x1-t,z1,-1,0,0,1) for t in run(x0,x1,x1-x0)]
        if 'r' in sides: [rib(x1,z0+t,0,1,1,0) for t in run(z0,z1,z1-z0)]
        if 'l' in sides: [rib(x0,z1-t,0,-1,-1,0) for t in run(z0,z1,z1-z0)]
    def floors(s,n): s.rep=(int(n),F)                                  # what follows repeats down the shaft
    def end(s): s.rep=None
    def poly(s,pts,y0,y1,mat,top=ROOF,scale=1.,smooth=False,c=(0,0),bay=F,bottom=None):
        """a prism; pts run left to right seen from outside (the front, then the right ...)"""
        p=np.array(pts,float); c=np.array(c,float); t=c+(p-c)*scale; k=len(p)
        nn=[]
        for i in range(k):
            e=p[(i+1)%k]-p[i]; v=np.array([e[1],0,-e[0]]); nn.append(v/max(np.linalg.norm(v),1e-9))
        vt=-y1/F
        for i in range(k):
            j=(i+1)%k; n=None
            if smooth:
                na=nn[i-1]+nn[i]; nb=nn[i]+nn[j]; na/=np.linalg.norm(na); nb/=np.linalg.norm(nb); n=[na,nb,nb,na]
            if math.dist(t[i],t[j])+math.dist(p[i],p[j])<1e-6: continue
            s.wall(p[i],p[j],y0,y1,mat,t[i],t[j],bay,n)
        for f,yy,q in((top,y1,t),(bottom,y0,p[::-1])):
            if f is None: continue
            for i in range(1,k-1,2):
                a,b,d,e=q[0],q[i],q[i+1],q[min(i+2,k-1)]
                s.quad([(v[0],yy,v[1]) for v in(a,b,d,e)],[(v[0]*5+8,v[1]*5+8) for v in(a,b,d,e)],f)
    def cyl(s,x,z,r,y0,y1,mat=MET,k=10,top=ROOF,r1=None):
        s.poly(circle(x,z,r,k),y0,y1,mat,top,1 if r1 is None else r1/r,True,(x,z))
    def beam(s,a,b,w,mat=MET):
        """a thin square bar between two points"""
        a=np.array(a,float); b=np.array(b,float); d=(b-a)/np.linalg.norm(b-a); h=np.array([0,1,0]) if abs(d[1])<.9 else np.array([1,0,0])
        u=np.cross(d,h); u/=np.linalg.norm(u); v=np.cross(d,u); u*=w/2; v*=w/2; c=[(-1,-1),(1,-1),(1,1),(-1,1)]
        for i in range(4):
            e,f=c[i],c[(i+1)%4]; p=[a+u*e[0]+v*e[1],a+u*f[0]+v*f[1],b+u*f[0]+v*f[1],b+u*e[0]+v*e[1]]
            n=np.cross(p[1]-p[0],p[3]-p[0]); o=(p[0]+p[1])/2-a
            if np.dot(-n,o)<0: p=[p[1],p[0],p[3],p[2]]
            s.quad(p,[(0,0),(.2,0),(.2,1),(0,1)],mat)
    def mast(s,x,z,y0,h,w=.06):
        s.box(x-w/2,x+w/2,y0,y0+h*.35,z-w/2,z+w/2,MET,MET)
        w*=.6; s.box(x-w/2,x+w/2,y0+h*.35,y0+h*.7,z-w/2,z+w/2,MET,MET)
        w*=.6; s.box(x-w/2,x+w/2,y0+h*.7,y0+h,z-w/2,z+w/2,MET,MET)
        if s.l<2:
            for f in(.35,.7): s.box(x-w*2,x+w*2,y0+h*f,y0+h*f+.02,z-w*2,z+w*2,MET,MET,MET)
        s.box(x-.022,x+.022,y0+h,y0+h+.045,z-.022,z+.022,RED,RED)
    def plant(s,x0,x1,z0,z1,y,n=7,big=True,screen=None):
        """lift overrun, chillers, ducts and tanks"""
        r=s.r; W,D=x1-x0,z1-z0; cx,cz=(x0+x1)/2,(z0+z1)/2; seeds=r.random((n,6))
        if big:
            a=.24*W; b=.24*D; ox=(seeds[0,0]-.5)*W*.25; oz=(seeds[0,1]-.5)*D*.2
            s.box(cx+ox-a,cx+ox+a,y,y+.26,cz+oz-b,cz+oz+b,LOU,ROOF)
            if s.l<2: s.box(cx+ox-a*.5,cx+ox+a*.3,y+.26,y+.38,cz+oz-b*.6,cz+oz+b*.4,CON,ROOF)
        if screen and s.l<2:
            t=.012
            for q in((x0,x1,z0,z0+t),(x0,x1,z1-t,z1),(x0,x0+t,z0,z1),(x1-t,x1,z0,z1)): s.box(q[0],q[1],y,y+screen,q[2],q[3],LOU,MET)
        if s.l>1: return
        m=n if s.l==0 else n//3
        for i in range(m):
            a,b,c,d,e,f=seeds[i]; px=x0+.08+(W-.16)*a; pz=z0+.08+(D-.16)*b; w=.03+.06*c; dd=.03+.05*d; h=.04+.09*e
            if big and abs(px-cx-ox)<.24*W+w and abs(pz-cz-oz)<.24*D+dd: pz=z0+.09 if f<.5 else z1-.09
            if f<.25: s.cyl(px,pz,.045,y,y+.09,MET,8)
            else:
                s.box(px-w,px+w,y+.012,y+h,pz-dd,pz+dd,LOU if f<.7 else MET,MET)
                if s.l==0 and f>.5: s.cyl(px,pz,min(w,dd)*.7,y+h,y+h+.02,MET,8)
        if s.l==0:
            a=seeds[1]; s.box(x0+.1,x1-.1,y+.03,y+.055,z0+D*a[0]*.8+.1,z0+D*a[0]*.8+.13,MET,MET)
            for i in range(2): px=x0+.06+(W-.12)*seeds[-1,i]; pz=z0+.06+(D-.12)*seeds[-2,i]; s.box(px-.006,px+.006,y,y+.32+.2*seeds[-1,2+i],pz-.006,pz+.006,MET,MET)
    def bmu(s,x,z,y,d=1):
        """window cleaning crane"""
        if s.l: return
        s.box(x-.05,x+.05,y,y+.1,z-.05,z+.05,MET,MET); s.beam((x,y+.1,z),(x+.3*d,y+.24,z-.06),.02)
    def pod(s,x0,x1,z0,z1,h=.8,up=B,canopy=True,trees=True):
        """the podium: it stands still while the tower moves"""
        s.st=ST; fl=s.fl; s.fl=None
        s.box(x0,x1,0,.4,z0,z1,SHOP,None,vt=0)
        if h>.41:
            s.box(x0,x1,.4,h,z0,z1,up,None,vt=0)
            if s.l<2: s.ledge(x0,x1,z0,z1,.385,.42,.025)
        s.parapet(x0,x1,z0,z1,h,.05)
        if s.l<2: s.ledge(x0,x1,z0,z1,h-.02,h+.01,.02)
        if canopy and s.l<2:
            c=(x0+x1)/2; s.box(c-.3,c+.3,.17,.19,z0-.16,z0,MET,MET,LAMP); 
            if s.l==0: s.box(c-.29,c-.27,0,.17,z0-.15,z0-.13,MET,None); s.box(c+.27,c+.29,0,.17,z0-.15,z0-.13,MET,None)
        if trees and s.l==0:                                          # planters on the terrace
            for i in range(9):
                t=s.r.random(3); px=x0+.1+(x1-x0-.2)*t[0]; pz=z0+.09; w=.05+.03*t[1]
                s.poly(circle(px,pz,w,6),h+.05,h+.12+.05*t[2],LEAF,LEAF,.6,True,(px,pz))
        s.st=0; s.fl=fl
def circle(x,z,r,k,ph=0.):
    # clockwise seen from above with z away: the front goes left to right
    return [(x+r*math.cos(-math.pi/2+ph+i*2*math.pi/k),z+r*math.sin(-math.pi/2+ph+i*2*math.pi/k)) for i in range(k)]
def cham(w,d,c): return [(-w+c,-d),(w-c,-d),(w,-d+c),(w,d-c),(w-c,d),(-w+c,d),(-w,d-c),(-w,-d+c)]

# ---- the types: returns half width, half depth of the lot --------------------
def deco(m):
    w=.92
    m.box(-w,w,BOT,-3.2,-w,w,A); m.fl=-3.2; m.box(-.76,.76,-3.2,-1.6,-.76,.76,A); m.fl=-1.6; m.box(-.6,.6,-1.6,-.6,-.6,.6,A); m.fl=-.6; m.box(-.44,.44,-.6,0,-.44,.44,A); m.fl=0
    e=4 if m.l==0 else 99
    for a,y0,y1 in((w,BOT,-3.2),(.76,-3.2,-1.6),(.6,-1.6,-.6),(.44,-.6,0)):
        m.fl=None if y0==BOT else y0
        if m.l<2: m.piers(-a,a,-a,a,y0,y1,2 if m.l==0 else 4,.055,.045,CON,up=.09)
        m.fl=None
        if m.l<2:
            m.ledge(-a,a,-a,a,y1-.05,y1,.03)
            for sx in(-1,1):
                for sz in(-1,1): m.box(sx*a-.07,sx*a+.07,y1-.3,y1+.13,sz*a-.07,sz*a+.07,CON,CON)
    # crown: stepped lantern and spire
    m.fl=0; m.box(-.34,.34,0,.3,-.34,.34,CON); m.box(-.24,.24,.3,.62,-.24,.24,LAMP if m.l else CON)
    if m.l==0:
        for i in range(-1,2):
            for s_,(x,z,dx,dz) in enumerate(((i*.15,-.245,.05,.006),(i*.15,.245,.05,.006),(-.245,i*.15,.006,.05),(.245,i*.15,.006,.05))): m.box(x-dx,x+dx,.34,.58,z-dz,z+dz,LAMP,LAMP)
        m.piers(-.34,.34,-.34,.34,0,.3,1,.04,.03,CON,up=.06)
    m.box(-.15,.15,.62,.85,-.15,.15,CON); m.poly(circle(0,0,.13,8),.85,1.25,MET,MET,.3,False); m.fl=None; m.mast(0,0,1.25,1.0,.05)
    m.pod(-1.05,1.05,-1.05,1.05,1.0,A); return 1.05,1.05
def slab(m):
    w,d=1.35,.55
    m.box(-w,w,BOT,-.4,-d,d,A,None); m.box(-w+.02,w-.02,-.4,0,-d+.02,d-.02,LOU,None); m.parapet(-w,w,-d,d,0,.07,mat=MET)
    m.box(-w-.02,w+.02,-4.4,-4.0,-d+.03,d-.03,LOU,None)
    if m.l<2:
        # solid ends, and the service core standing proud of the back
        m.box(-w-.05,-w,BOT,.07,-d-.03,d+.03,CON,CON); m.box(w,w+.05,BOT,.07,-d-.03,d+.03,CON,CON)
        for y in(-.4,-4.0,-4.4): m.ledge(-w,w,-d,d,y-.02,y+.02,.03,MET)
        if m.l==0: m.piers(-w,w,-d,d,BOT,0,2,.022,.03,MET,'fb')
    m.box(-.45,.45,BOT,.3,d,d+.2,CON)
    m.plant(-w+.1,w-.1,-d+.08,d-.08,0,9,True,.2); m.bmu(-.9,-.3,0,-1)
    m.pod(-1.55,1.55,-.85,.85,.6); return 1.6,.85
def taper(m):
    w=.95; c=.22; p=cham(w,w,c)
    for y0,y1,s0,s1 in((BOT,-6,1,1),(-6,-3,1,.93),(-3,0,.93,.78)):
        q=(np.array(p)*s0).tolist(); m.poly(q,y0,y1,A,None,s1/s0)
        if m.l<2 and y1<0: m.poly((np.array(p)*s1*1.015).tolist(),y1-.1,y1,LOU,MET)
        if m.l==0:                                                    # fins on the chamfers
            for x,z in p: m.beam((x*s0*1.01,y0,z*s0*1.01),(x*s1*1.01,y1,z*s1*1.01),.035,MET)
    q=(np.array(p)*.78); m.fl=0
    # glass crown: open blades above the roof
    m.poly(q.tolist(),0,.6,A,None,.9)
    m.poly((q*.62).tolist(),0,1.0,LAMP if m.l==2 else LOU,ROOF,.7)
    if m.l<2:
        for i in range(8):
            a=q[i]; b=q[(i+1)%8]; k=5 if m.l==0 else 2
            for j in range(k):
                t=(j+.5)/k; x,z=a+(b-a)*t; m.beam((x,.0,z),(x*.86,.95,z*.86),.022,MET)
        m.poly((q*.9).tolist(),.58,.62,MET,None,.995)
    m.fl=None; m.mast(0,0,1.0,1.7,.07)
    m.pod(-1.15,1.15,-1.1,1.1,.6); return 1.15,1.1
def resi(m):
    w,d=1.1,.72; n=70
    m.box(-w,w,BOT,0,-d,d,A,None); m.parapet(-w,w,-d,d,0,.06)
    if m.l<2:
        m.floors(n if m.l==0 else 40)
        for x in(-.7,.7) if m.l==0 else ():
            m.box(x-.3,x+.3,-.21,-.185,-d-.13,-d,CON,CON,CON,'flr'); m.box(x-.3,x+.3,-.185,-.10,-d-.13,-d-.122,GLA,GLA,None,'fb')
            m.box(x-.3,x+.3,-.21,-.185,d,d+.13,CON,CON,CON,'blr'); m.box(x-.3,x+.3,-.185,-.10,d+.122,d+.13,GLA,GLA,None,'fb')
        for s_ in(-1,1) if m.l==0 else ():
            X=s_*w; a,b=sorted((X,X+s_*.13)); m.box(a,b,-.21,-.185,-.4,.4,CON,CON,CON); a,b=sorted((X+s_*.122,X+s_*.13)); m.box(a,b,-.185,-.10,-.4,.4,GLA,GLA)
        m.end()
        for x in(-w,-.02,w-.07): m.box(x,x+.07,BOT,.14,-d-.14,-d,CON,CON); m.box(x,x+.07,BOT,.14,d,d+.14,CON,CON)
    m.fl=0; m.box(-.5,.5,0,.4,-.35,.35,B,ROOF); m.fl=None
    if m.l<2: m.ledge(-.5,.5,-.35,.35,.4,.44,.07); m.box(-.3,.1,.44,.62,-.2,.2,LOU,ROOF)
    m.plant(-w+.1,w-.1,-d+.08,d-.08,0,5,False)
    m.pod(-1.35,1.35,-.95,.95,.4); return 1.35,.95
def brick(m,w=1.0,d=.85):
    m.box(-w,w,BOT,0,-d,d,A,None); m.parapet(-w,w,-d,d,0,.09)
    if m.l<2:
        m.ledge(-w,w,-d,d,-.05,.02,.06); m.ledge(-w,w,-d,d,-.11,-.05,.035); m.ledge(-w,w,-d,d,-.83,-.79,.03); 
        if m.l==0:
            for i in range(int(w*2/.1)): x=-w+.05+i*.1; m.box(x-.014,x+.014,-.13,-.05,-d-.06,-d-.03,CON,None,CON,'flr')
            m.piers(-w,w,-d,d,BOT,-.8,5,.09,.02,B)
    m.fl=0; m.box(-.3,.25,0,.3,0,.5,B,ROOF); m.fl=None; m.box(.45,.75,0,.18,-.1,.3,B,ROOF)
    if m.l<2:                                                        # water tank on legs
        x,z=-.55,-.25
        for a in(-1,1):
            for b in(-1,1): m.box(x+a*.1-.012,x+a*.1+.012,0,.26,z+b*.1-.012,z+b*.1+.012,MET,None)
        m.cyl(x,z,.165,.26,.56,DECK,12,None); m.cyl(x,z,.18,.56,.68,DECK,12,DECK,.02)
    m.plant(-w+.1,w-.1,-d+.1,d-.1,0,8,False)
    m.st=ST; m.box(-w-.012,w+.012,0,.4,-d-.012,d+.012,SHOP,CON,vt=0); 
    if m.l<2: m.ledge(-w,w,-d,d,.38,.43,.05)
    m.st=0; return w+.03,d+.05
def loft(m): return brick(m,1.35,.8)
def cylinder(m):
    k=28 if m.l==0 else 18 if m.l==1 else 10; r=.92; c=circle(0,0,r,k); bay=2*math.pi*r/28
    m.poly(c,BOT,0,A,None,1,True,bay=bay); m.poly(circle(0,0,r+.02,k),-.6,-.2,LOU,None,1,True)
    if m.l<2:
        m.floors(70 if m.l==0 else 0)
        if m.l==0: m.poly(circle(0,0,r+.045,k),-.215,-.185,CON,CON,1,True,bottom=CON)
        m.end()
    m.fl=0; m.poly(circle(0,0,r,k),0,.12,CON,ROOF,1,True); m.poly(circle(0,0,.66,k),.12,.62,A,ROOF,1,True)
    if m.l<2:
        m.poly(circle(0,0,.98,k),.62,.70,CON,CON,1,True,bottom=LAMP)
        for i in range(14 if m.l==0 else 7): a=i*2*math.pi/(14 if m.l==0 else 7); x,z=.9*math.cos(a),.9*math.sin(a); m.box(x-.02,x+.02,.12,.62,z-.02,z+.02,CON,None)
    m.fl=.7; m.cyl(0,0,.4,.7,.95,LOU,12); m.fl=None; m.mast(.1,0,.95,.9,.05)
    m.pod(-1.15,1.15,-1.1,1.1,.4); return 1.15,1.1
def twin(m):
    d=.72
    for x0,x1,t in((-1.3,-.2,0),(.2,1.3,-1.6)):
        m.box(x0,x1,BOT,t-.4,-d,d,A,None); m.box(x0+.03,x1-.03,t-.4,t,-d+.03,d-.03,LOU,None); m.parapet(x0,x1,-d,d,t,.08)
        if m.l<2:
            m.ledge(x0,x1,-d,d,t-.44,t-.38,.03); m.piers(x0,x1,-d,d,BOT,t,3 if m.l==0 else 99,.07,.05,CON)
        m.plant(x0+.06,x1-.06,-d+.06,d-.06,t,6,True)
        m.box(x0,x1,-6.4,-6.0,-d-.015,d+.015,LOU,None)
    m.box(-.2,.2,BOT,.45,-d+.3,d-.3,CON); m.fl=.45; m.box(-.12,.12,.45,.7,-.2,.2,LOU); m.fl=None; m.mast(0,0,.7,1.3,.06)
    if m.l<2:
        for y in(-3.2,-8): m.box(-.2,.2,y,y+.4,-d+.12,-d+.3,A)
    m.pod(-1.5,1.5,-.95,.95,.8); return 1.5,.95
def hotel(m):
    d=.7; xs=[-1.3,-.65,0,.65,1.3]; hs=[-3.6,-1.8,0,-.8]
    for i in range(4):
        x0,x1,t=xs[i],xs[i+1],hs[i]; dd=d-(i%2)*.06; m.box(x0,x1,BOT,t,-dd,dd,A,None); m.parapet(x0,x1,-dd,dd,t,.08)
        if m.l<2:
            m.ledge(x0,x1,-dd,dd,t-.04,t,.025)
            m.fl=t; m.box(x0+.15,x1-.15,t,t+.2,-.2,.3,B); m.fl=None
            if m.l==0: m.plant(x0+.04,x1-.04,-dd+.04,dd-.04,t,4,False)
    if m.l==0:
        for x in xs[1:4]: m.box(x-.03,x+.03,BOT,hs[xs.index(x)-1]+.1,-d-.04,-d+.04,CON,CON)
    m.fl=0; m.box(.05,.6,0,.5,-.45,.45,CON,ROOF); 
    if m.l<2: m.ledge(.05,.6,-.45,.45,.46,.5,.05,LAMP)
    m.fl=None; m.mast(.33,0,.5,.6,.04)
    m.pod(-1.5,1.5,-.95,.95,.6,A); return 1.5,.95
def octa(m):
    w=.88; p=cham(w,w,.36)
    m.poly(p,BOT,-.8,A,None); m.poly((np.array(p)*.97).tolist(),-.8,-.4,LOU,None); m.poly(p,-.4,0,A,None)
    m.fl=0; m.poly((np.array(p)*.82).tolist(),0,.6,A,ROOF); m.fl=.6; m.poly((np.array(p)*.6).tolist(),.6,1.1,A if m.l else CON,ROOF); m.fl=None
    if m.l<2:
        for y,s in((0,1.03),(-.4,1.03),(-.8,1.03),(.6,.86),(1.1,.65)): m.poly((np.array(p)*s).tolist(),y-.03,y+.02,CON,CON,1,bottom=CON)
        if m.l==0:
            for a,s0,y0,y1 in((p,1.0,BOT,0),(p,.82,0,.6)):
                for x,z in a: m.beam((x*s0,y0,z*s0),(x*s0,y1+.08,z*s0),.05,CON)
            m.fl=.6
            for i in range(8):
                a=np.array(p[i])*.61; b=np.array(p[(i+1)%8])*.61
                for t in(.33,.67): q=a+(b-a)*t; m.beam((*[q[0],.64][:2],q[1]),(q[0],1.02,q[1]),.03,LAMP)
            m.fl=None
    m.poly((np.array(p)*.45).tolist(),1.12,1.55,MET,MET,.12); m.mast(0,0,1.5,.8,.04)
    m.pod(-1.08,1.08,-1.08,1.08,.8); return 1.08,1.08
def braced(m):
    w,d=1.0,.8; t=.72                                                 # X bracing over a dark tapered box
    def at(y): f=1-(1-t)*max(0,(y+9)/9); return w*f,d*f
    ys=[BOT,-9,-6,-3,0]
    for y0,y1 in zip(ys,ys[1:]):
        (a,b),(c,e)=at(y0),at(y1); m.poly([(-a,-b),(a,-b),(a,b),(-a,b)],y0,y1,A,None,c/a)
        if m.l<2:
            o=1.02; k=.05
            for y,(p,q) in((y1,(c,e)),): m.box(-p*o,p*o,y-.05,y+.01,-q*o,q*o,MET,MET,MET)
            P=lambda x,y:((x*at(y)[0]*o,y,-at(y)[1]*o),(-x*at(y)[0]*o,y,at(y)[1]*o),(at(y)[0]*o,y,x*at(y)[1]*o),(-at(y)[0]*o,y,-x*at(y)[1]*o))
            yy=[y0,y1] if y0>BOT else [-15,-12,-9]
            for u0,u1 in zip(yy,yy[1:]):
                for i in range(4):
                    m.beam(P(-1,u0)[i],P(1,u1)[i],k); m.beam(P(1,u0)[i],P(-1,u1)[i],k); m.beam(P(-1,u0)[i],P(-1,u1)[i],k*1.3)
                    if u0<=-12: m.box(-w*o,w*o,u1-.05,u1+.01,-d*o,d*o,MET,MET,MET)
    a,b=at(0); m.box(-a+.05,a-.05,0,.4,-b+.05,b-.05,LOU); m.parapet(-a,a,-b,b,.4,.05,mat=MET); m.plant(-a+.05,a-.05,-b+.05,b-.05,.4,5,False)
    m.mast(-.3,0,.4,2.0,.07); m.mast(.3,0,.4,1.6,.07)
    m.pod(-1.2,1.2,-1.0,1.0,.4); return 1.2,1.0
def copper(m):
    w,d=.95,.85
    m.box(-w,w,BOT,-1.0,-d,d,A); m.fl=-1.0; m.box(-.8,.8,-1.0,0,-.7,.7,A,None); m.fl=None
    if m.l<2:
        m.ledge(-w,w,-d,d,-1.06,-.98,.05); m.ledge(-.8,.8,-.7,.7,-.04,.04,.06); m.ledge(-w,w,-d,d,-1.9,-1.85,.03)
        m.piers(-w,w,-d,d,BOT,-1.06,3 if m.l==0 else 5,.07,.04,CON)
        m.fl=-1; m.piers(-.8,.8,-.7,.7,-1,-.04,2,.06,.05,CON); m.fl=None
    # steep copper roof with dormers
    m.fl=0; m.poly([(-.84,-.74),(.84,-.74),(.84,.74),(-.84,.74)],0,1.15,BRICK,None,.3); m.fl=1.15; m.box(-.27,.27,1.12,1.4,-.24,.24,CON); m.poly([(-.3,-.27),(.3,-.27),(.3,.27),(-.3,.27)],1.4,1.8,BRICK,None,.02); m.fl=0
    if m.l==0:
        for i in(-1,0,1):
            x=i*.42
            for s_ in(-1,1): m.box(x-.07,x+.07,.05,.28,min(s_*.76,s_*.5),max(s_*.76,s_*.5),LAMP if i==0 else CON,BRICK)
            z=i*.38
            for s_ in(-1,1): m.box(min(s_*.86,s_*.6),max(s_*.86,s_*.6),.05,.28,z-.07,z+.07,LAMP if i==0 else CON,BRICK)
        for a in(-1,1):
            for b in(-1,1): m.box(a*.8-.06,a*.8+.06,0,.3,b*.7-.06,b*.7+.06,CON,None); m.poly([(a*.8-.06,b*.7-.06),(a*.8+.06,b*.7-.06),(a*.8+.06,b*.7+.06),(a*.8-.06,b*.7+.06)],.3,.5,BRICK,None,.05,c=(a*.8,b*.7))
    m.fl=None; m.mast(0,0,1.78,.5,.03)
    m.pod(-1.1,1.1,-1.0,1.0,1.2,A); return 1.1,1.0
def modern(m):
    w,d=1.2,.62
    m.box(-w,w,BOT,-.4,-d,d,A,None); m.box(-w+.06,w-.06,-.4,0,-d+.06,d-.06,LOU,None); m.box(-w,w,0,.05,-d,d,CON,ROOF,CON)
    if m.l<2:
        m.piers(-w,w,-d,d,BOT,.05,4 if m.l==0 else 6,.08,.07,CON,'fb')
        for x in(-w,w-.18): m.box(x,x+.18,BOT,.05,-d-.02,d+.02,CON,ROOF)
        m.box(-w+.03,w-.03,-5.2,-4.8,-d-.02,d+.02,LOU,None)
    m.plant(-w+.1,w-.1,-d+.08,d-.08,.05,8,True); m.cyl(.8,0,.16,.05,.22,MET,12)
    m.pod(-1.4,1.4,-.85,.85,.4); return 1.4,.85
def prewar(m):
    # an H-shaped apartment house stepping back at the top
    for x0,x1 in((-1.25,-.3),(.3,1.25)):
        m.box(x0,x1,BOT,-.8,-.85,.85,A); m.fl=-.8; m.box(x0+.12,x1-.12,-.8,-.2,-.68,.68,A); m.fl=None
        if m.l<2: m.ledge(x0,x1,-.85,.85,-.85,-.79,.04); m.ledge(x0,x1,-.85,.85,-1.62,-1.58,.025); m.parapet(x0+.12,x1-.12,-.68,.68,-.2,.06); m.plant(x0+.16,x1-.16,-.6,.6,-.2,4,False)
        else: m.flat(x0+.12,x1-.12,-.68,.68,-.2)
    m.box(-.3,.3,BOT,0,-.35,.35,A); m.fl=0; m.box(-.2,.2,0,.5,-.2,.2,B); m.poly([(-.24,-.24),(.24,-.24),(.24,.24),(-.24,.24)],.5,.85,BRICK,None,.1); m.fl=None
    if m.l==0:
        for x in(-.85,.85): m.cyl(x,.35,.13,-.2,.1,DECK,10,None); m.cyl(x,.35,.145,.1,.2,DECK,10,DECK,.02)
    m.st=ST; m.box(-1.27,-.28,0,.4,-.87,.87,SHOP,CON,vt=0); m.box(.28,1.27,0,.4,-.87,.87,SHOP,CON,vt=0); m.box(-.3,.3,0,.3,-.5,.4,SHOP,ROOF,vt=0); m.st=0
    return 1.3,.9
def stacked(m):
    b=[(-1.0,.8,BOT,-8.4,-.8,.7),(-.8,1.05,-8.2,-5.0,-.7,.85),(-1.05,.75,-4.8,-2.2,-.85,.65),(-.75,.95,-2.0,0,-.65,.8)]
    for i,(x0,x1,y0,y1,z0,z1) in enumerate(b):
        m.box(x0,x1,y0,y1,z0,z1,A,None if i==3 else ROOF,MET)
        if m.l<2:
            m.box(x0-.02,x1+.02,y1-.03,y1+.05,z0-.02,z1+.02,CON,ROOF,CON)
            if m.l==0: m.piers(x0,x1,z0,z1,y0,y1,1,.025,.04,MET)
        if i<3: m.box(-.65,.65,y1,y1+.2,-.55,.55,LAMP if m.l<2 else CON,None)
    m.parapet(-.75,.95,-.65,.8,0,.06); m.plant(-.65,.85,-.55,.7,0,8,True)
    m.pod(-1.2,1.2,-1.0,1.0,.4); return 1.2,1.0
def sail(m):
    k=12 if m.l==0 else 7 if m.l==1 else 4; w,d=1.2,.75
    f=[(-w+2*w*i/k,-d+.42*((i/k*2-1)**2)) for i in range(k+1)]
    p=f+[(w,.5),(-w,.5)]; K=len(p); m.poly(p,BOT,0,A,None,1,False)
    top=lambda x:.35+.95*((x+w)/(2*w))**1.5                            # the curved front sweeps up past the roof
    for i in range(k):
        a,b=f[i],f[i+1]; m.fl=0
        for q in([(a[0],0,a[1]),(b[0],0,b[1]),(b[0],top(b[0]),b[1]),(a[0],top(a[0]),a[1])],):
            m.quad(q,[(i*2,0),(i*2+2,0),(i*2+2,-top(b[0])*5),(i*2,-top(a[0])*5)],A); m.quad([q[1],q[0],q[3],q[2]],[(0,0),(1,0),(1,1),(0,1)],MET)
        if m.l<2: m.beam((a[0],top(a[0]),a[1]),(b[0],top(b[0]),b[1]),.04,CON); m.beam((a[0],BOT,a[1]-.01),(a[0],top(a[0]),a[1]-.01),.025,MET)
    m.fl=None; m.flat(-w,w,-d,.5,0); m.box(-w,w,0,.1,.46,.5,CON,CON); m.plant(-w+.2,w-.1,-.2,.42,0,6,True)
    if m.l<2: m.box(-w-.05,-w,BOT,.4,-.36,.54,CON,CON); m.box(w,w+.05,BOT,1.3,-.36,.54,CON,CON)
    m.pod(-1.4,1.4,-.9,.8,.6); return 1.4,.9
def needle(m):
    w=.52
    ys=[BOT]+[-12.8+i*2.4 for i in range(6)]
    for y0,y1 in zip(ys,ys[1:]+[None]):
        if y1 is None: break
        m.box(-w,w,y0,y1-.4,-w,w,A,ROOF); m.box(-w*.62,w*.62,y1-.4,y1,-w*.62,w*.62,CON,None)
        if m.l<2:
            m.box(-w,w,y1-.02,y1,-w,w,CON,CON,LAMP)
            for a in(-1,1):
                for b in(-1,1): X,Z=a*(w-.05),b*(w-.05); m.box(X-.05,X+.05,y1-.4,y1,Z-.05,Z+.05,CON,None)
    y=ys[-1]; m.box(-w,w,y,0,-w,w,A,None); m.parapet(-w,w,-w,w,0,.05)
    m.fl=0; m.box(-.36,.36,0,.5,-.36,.36,CON)
    if m.l<2:
        for i in range(-2,3): 
            for z in(-w+.02,w-.02): m.box(i*.24-.02,i*.24+.02,.05,.7,z-.02,z+.02,CON,CON)
            for x in(-w+.02,w-.02): m.box(x-.02,x+.02,.05,.7,i*.24-.02,i*.24+.02,CON,CON)
        m.box(-w,w,.68,.73,-w,-w+.04,CON,CON,CON); m.box(-w,w,.68,.73,w-.04,w,CON,CON,CON); m.box(-w,-w+.04,.68,.73,-w,w,CON,CON,CON); m.box(w-.04,w,.68,.73,-w,w,CON,CON,CON)
    m.fl=None; m.mast(0,0,.5,.8,.04)
    m.pod(-.85,.85,-.85,.85,.8); return .85,.85
def precast(m):
    w,d,c=.98,.86,.18; k=4 if m.l==0 else 2 if m.l==1 else 1; p=[]
    for sx,sz,a0 in((1,-1,-90),(1,1,0),(-1,1,90),(-1,-1,180)):
        for i in range(k+1): a=math.radians(a0+90*i/k); p.append((sx*(w-c)+c*math.cos(a),sz*(d-c)+c*math.sin(a)))
    m.poly(p,BOT,-.0,A,None,1,m.l<2); q=np.array(p)
    if m.l<2:
        m.poly((q*1.03).tolist(),-.02,.2,CON,ROOF,1,True,bottom=CON); m.poly((q*1.03).tolist(),-3.46,-3.4,CON,CON,1,True,bottom=CON); m.poly((q*1.03).tolist(),-7.06,-7.0,CON,CON,1,True,bottom=CON)
        if m.l==0:
            m.floors(70); m.poly((q*1.035).tolist(),-.222,-.17,CON,CON,1,True,bottom=CON); m.end()
    m.fl=.2; m.poly((q*.72).tolist(),.2,.7,LOU,ROOF,1,m.l<2); m.fl=None; m.plant(-.5,.5,-.45,.45,.7,4,False)
    m.pod(-1.15,1.15,-1.05,1.05,.6); return 1.15,1.05
def wedge(m):
    w,d=1.05,.75; t=1.3
    m.box(-w,w,BOT,0,-d,d,A,None)
    m.fl=0
    m.quad([(-w,0,-d),(w,0,-d),(w,t,-d),(-w,.15,-d)],[(0,0),(10,0),(10,-t*5),(0,-.75)],A); m.quad([(w,0,d),(-w,0,d),(-w,.15,d),(w,t,d)],[(0,0),(10,0),(10,-.75),(0,-t*5)],A)
    m.wall((w,-d),(w,d),0,t,A); m.wall((-w,d),(-w,-d),0,.15,A); m.fl=None
    m.quad([(-w,.15,-d),(w,t,-d),(w,t,d),(-w,.15,d)],[(0,7),(11,7),(11,0),(0,0)],A if m.l<2 else ROOF)
    if m.l<2:
        for z in(-d,d): m.beam((-w,.15,z),(w,t,z),.04,CON); 
        for x in(-w,w):
            for z in(-d,d): m.beam((x,BOT,z),(x,.15 if x<0 else t,z),.05,MET)
        m.beam((w,t,-d),(w,t,d),.04,CON)
        if m.l==0: m.piers(-w,w,-d,d,BOT,0,2,.02,.035,MET)
    m.box(-w-.01,w+.01,-5.0,-4.6,-d-.01,d+.01,LOU,None); m.mast(w-.12,0,t-.1,.8,.04)
    m.pod(-1.25,1.25,-.95,.95,.6); return 1.25,.95

# ---- the waterfront ------------------------------------------------------------
def quay(m):                                                          # 6 units long; z = 0 is the water's edge, y from the water
    m.st=ST; L=3.0; G=.16
    m.box(-L,L,-.3,G-.03,0,.4,CON,CON,None,'f',vt=0); m.box(-L,L,G-.03,G+.012,-.035,.05,CON,CON,CON)
    if m.l<2:
        for i in range(12): x=-L+.25+i*.5; m.box(x-.03,x+.03,-.05,G-.04,-.03,0,MET,MET); m.box(x+.19,x+.21,G+.012,G+.05,.0,.02,MET,MET)
        for i in range(40): x=-L+.075+i*.15; m.box(x-.004,x+.004,G,G+.066,.05,.058,MET,None)
        for h in(.066,.035): m.box(-L,L,G+h-.004,G+h+.004,.05,.058,MET,MET)
    m.st=0; return L,.2
def pier(m):                                                          # runs out from z = 0 to z = -3.2
    m.st=ST; h=.12; L=3.2; w=.17
    m.box(-w,w,h-.03,h,-L,0,DECK,DECK,DECK); m.box(-.55,.55,h-.03,h,-L-.3,-L,DECK,DECK,DECK)
    for i in range(9):
        z=-L*(i+.5)/9
        for x in(-w+.02,w-.02): m.cyl(x,z,.018,-.2,h+.02,DECK,5)
    for x in(-.5,0,.5): m.cyl(x,-L-.27,.02,-.2,h+.05,DECK,5)
    if m.l==0:
        for x in(-w,w):
            m.box(x-.004,x+.004,h+.06,h+.068,-L,0,MET,MET)
            for i in range(22): z=-L*(i+.5)/22; m.box(x-.004,x+.004,h,h+.062,z-.004,z+.004,MET,None)
        for i in range(4):                                            # finger pontoons
            z=-.6-i*.68; m.box(w,w+.55,.02,.05,z-.03,z+.03,DECK,DECK); m.box(-w-.55,-w,.02,.05,z-.03,z+.03,DECK,DECK)
    # a small pavilion at the head
    m.box(-.3,.3,h,h+.17,-L-.22,-L-.05,SHOP,None,vt=.2); m.box(-.36,.36,h+.17,h+.19,-L-.27,-L,MET,MET,LAMP)
    m.st=0; return .6,3.5
def hull(m,L,w,h,mat=HULL,bow=.35,y=0):
    s=[(-L,.72),(-L*.4,1),(L*.3,.95),(L*.68,.62),(L,.03)]
    for (x0,a),(x1,b) in zip(s,s[1:]):
        u=lambda x:h*(1+bow*max(0,x/L)**2)
        for z in(-1,1):
            q=[(x0,y-.05,z*w*a*.75),(x1,y-.05,z*w*b*.6),(x1,y+u(x1),z*w*b),(x0,y+u(x0),z*w*a)]
            if z>0: q=[q[1],q[0],q[3],q[2]]
            m.quad(q,[(0,1),(1,1),(1,0),(0,0)],mat)
        m.quad([(x0,y+u(x0)*.93,-w*a),(x1,y+u(x1)*.93,-w*b),(x1,y+u(x1)*.93,w*b),(x0,y+u(x0)*.93,w*a)],[(0,0),(1,0),(1,1),(0,1)],DECK)
    m.quad([(-L,y-.05,w*.55),(-L,y-.05,-w*.55),(-L,y+h,-w*.72),(-L,y+h,w*.72)],[(0,0),(1,0),(1,1),(0,1)],mat)
def yacht(m):
    m.st=ST; hull(m,.5,.115,.075); m.poly([(-.32,-.085),(.12,-.085),(.24,-.03),(.24,.03),(.12,.085),(-.32,.085)],.07,.125,LAMP,None,.94); m.poly([(-.35,-.09),(.13,-.09),(.26,-.03),(.26,.03),(.13,.09),(-.35,.09)],.122,.135,HULL,HULL,1,bottom=HULL)
    m.box(-.2,.05,.135,.175,-.06,.06,GLA,HULL); m.box(-.08,-.06,.175,.26,-.008,.008,HULL,HULL); m.box(-.08,-.065,.26,.272,-.007,.007,LAMP,LAMP)
    m.st=0; return .5,.12
def sailboat(m):
    m.st=ST; hull(m,.34,.075,.05); m.box(-.12,.12,.045,.078,-.04,.04,HULL,HULL); m.box(.03,.042,.05,.85,-.006,.006,HULL,HULL); m.beam((.03,.14,0),(-.27,.13,0),.018,HULL)
    m.beam((.036,.85,0),(.33,.07,0),.004,MET); m.beam((.036,.85,0),(-.33,.06,0),.004,MET); m.box(.028,.044,.85,.862,-.008,.008,LAMP,LAMP); m.st=0; return .34,.08
def ferry(m):
    m.st=ST; hull(m,1.1,.24,.13,MET,.2); m.box(-.95,.62,.12,.27,-.21,.21,SHOP,None,vt=.3); m.box(-1.0,.72,.27,.285,-.225,.225,HULL,HULL,HULL); m.box(-.75,.45,.285,.41,-.18,.18,SHOP,None,vt=.3); m.box(-.8,.5,.41,.425,-.195,.195,HULL,HULL,HULL)
    m.box(.12,.38,.425,.52,-.12,.12,GLA,HULL); m.cyl(-.35,0,.06,.425,.6,MET,10); m.box(.2,.22,.52,.75,-.01,.01,HULL,HULL); m.box(.2,.22,.75,.765,-.01,.01,LAMP,LAMP)
    for i in range(9): x=-.95+i*.19; [m.box(x-.004,x+.004,.285,.33,z-.004,z+.004,HULL,None) for z in(-.22,.22)]
    m.st=0; return 1.1,.25
def lamp(m):                                                          # a promenade lamp
    m.st=ST; m.box(-.006,.006,0,.28,-.006,.006,MET,None); m.box(-.012,.012,.28,.31,-.012,.012,LAMP,MET); m.st=0; return .02,.02
def mastarm(m):                                                       # a double road lamp
    m.st=ST; m.box(-.009,.009,0,.5,-.009,.009,MET,None); m.box(-.006,.006,.495,.508,-.17,.17,MET,MET); m.box(-.012,.012,.488,.495,-.17,-.11,MET,None,LAMP); m.box(-.012,.012,.488,.495,.11,.17,MET,None,LAMP); m.st=0; return .02,.17
def car(m):
    m.st=ST; w=.048; m.box(-.125,.125,.018,.05,-w,w,MET,MET); m.poly([(-.085,-w*.9),(.055,-w*.9),(.055,w*.9),(-.085,w*.9)],.05,.083,GLA,MET,.8); m.st=0; return .12,.05
TYPES=[deco,slab,taper,resi,brick,loft,cylinder,twin,hotel,octa,braced,copper,modern,prewar,stacked,sail,needle,precast,wedge,quay,pier,yacht,sailboat,ferry,lamp,mastarm,car]

def bake(m,rays,far=1.4):
    """ambient occlusion per corner, by casting rays at every triangle. Repeated
    storeys count as solid too: a sample on one looks at eight of them each way."""
    if DRAFT: return [[.9]*4 for _ in m.q]
    T=[]
    for p,uv,n,mat,fl,rep in m.q:
        if mat&127 in(GLA,LAMP): continue
        for k in(range(min(rep[0],17)) if rep else(0,)):
            q=p-np.array([0,k*rep[1],0]) if rep else p; T+=[(q[0],q[1],q[2]),(q[0],q[2],q[3])]
    T=np.array(T,np.float32); T0=T[:,0]; E1=T[:,1]-T0; E2=T[:,2]-T0; lo=T.min(1); hi=T.max(1)
    i=np.arange(rays)+.5; ph=math.pi*(1+5**.5)*i; ct=np.sqrt(1-i/rays); st=np.sqrt(i/rays); local=np.stack([st*np.cos(ph),st*np.sin(ph),ct],1)
    cache={}; out=[]
    def cast(o,D):
        s=np.all((lo<=o+far)&(hi>=o-far),1); t0,e1,e2=T0[s],E1[s],E2[s]
        if not len(t0): return np.full(len(D),far)
        pv=np.cross(D[:,None],e2[None]); det=(e1[None]*pv).sum(-1); inv=1/np.where(abs(det)<1e-9,1e9,det); tv=(o-t0)[None]
        u=(tv*pv).sum(-1)*inv; qv=np.cross(tv,e1[None]); v=(D[:,None]*qv).sum(-1)*inv; t=(e2[None]*qv).sum(-1)*inv
        ok=(u>=-1e-5)&(v>=-1e-5)&(u+v<=1.00001)&(t>1e-4); return np.minimum(np.where(ok,t,far).min(1),far)
    for p,uv,n,mat,fl,rep in m.q:
        c=p.mean(0); a=[]; dy=(rep[1]*8 if rep else 0)
        for k in range(4):
            e=c-p[k]; L=np.linalg.norm(e); q=p[k]+e*min(.3,.03/max(L,1e-6)); H_=abs(p[3][1]-p[0][1]); q[1]+=np.sign(e[1])*(min(.25*H_,.12) if H_>.25 else 0); w=p[k^1]-p[k]; W=np.linalg.norm(w); wide=W>.5 and abs(n[k][1])<.5; nn=n[k]; key=(*np.round(q,3),*np.round(nn,1),dy)
            if key not in cache:
                h=np.array([0,1,0.]) if abs(nn[1])<.9 else np.array([1.,0,0]); u=np.cross(nn,h); u/=np.linalg.norm(u); v=np.cross(nn,u)
                d=local[:,:1]*u+local[:,1:2]*v+local[:,2:]*nn; o=q+nn*.006; o[1]-=dy
                vals=[]                                                 # a wide wall is measured between its ribs
                for f in(.09,.18,.27,.36,.45) if wide else(0,):
                    t=cast((o+w*f).astype(np.float32),d.astype(np.float32)); vals.append(float(np.where(t>=far,1,(t/far)**.7*.9).mean()))
                vals=sorted(vals); cache[key]=float(np.mean(vals[len(vals)//2:]))
            a.append(cache[key])
        out.append(a)
    return out
def main():
    head=[]; blob=[]; at=0; tot=0
    for ti,f in enumerate(TYPES):
        ent=dict(name=f.__name__,lods=[]); prop=ti>=19
        for l in(0,1) if prop else (0,1,2):
            m=M(l,ti*10+3); ent['hw'],ent['hd']=f(m); ao=bake(m,40 if l<2 else 24); ch=[]
            runs=[]                                                   # neighbouring quads with one repeat count
            for i,q in enumerate(m.q):
                if not runs or runs[-1][0]!=q[5]: runs.append([q[5],[]])
                runs[-1][1].append(i)
            ex=0
            for rep,ids in runs:
                ch.append([at,len(ids)*4,*(rep or (1,0))]); ex+=len(ids)*(rep[0] if rep else 1)
                for i in ids:
                    p,uv,n,mat,fl,_=m.q[i]; r=np.zeros(4,dtype=[('p','<i2',3),('uv','<i2',2),('n','i1',3),('ao','u1'),('m','u1'),('f','u1')])
                    r['p']=np.round(np.clip(p,-31.9,31.9)*1024); r['uv']=np.round(uv*256); r['n']=np.round(n*127); r['ao']=np.round(np.array(ao[i])*255); r['m']=mat; r['f']=fl; blob.append(r.tobytes()); at+=4
            ent['lods'].append(ch); print(f.__name__,l,'quads',len(m.q),'expanded',ex,flush=True)
        ent['top']=float(max(q[0][:,1].max() for q in m.q)); head.append(ent)
    j=json.dumps(head,separators=(',',':')).encode(); j+=b' '*(-len(j)%16+0)
    with open(f'{OUT}/meshes.bin','wb') as o: o.write(np.uint32([len(j),at,0,0]).tobytes()); o.write(j); o.write(b''.join(blob))
    print('vertices',at,os.path.getsize(f'{OUT}/meshes.bin')//1024,'KB')
if __name__=='__main__': main()
