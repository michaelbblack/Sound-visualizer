"""Near things at the frame's edges: yachts to the left, a stone mole with its light to the right. usage: fore.py <l|r> <beauty|resp> height samples"""
import sys,os;SIDE,PASS,HI,SPP=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);sys.argv=['town.py','none','64','1']
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
_keep=(SIDE,PASS,HI,SPP)
import town
from town import *
SIDE,PASS,HI,SPP=_keep
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
B=town.B=Mesh();SM=Mesh()                      # SM: smooth things, their vertices are joined
def yacht(x,y,L,rot,col,lit,sail_col,two=False):
    """a classic wooden yacht: long overhangs, sprung sheer, varnished cabin, gaff furled on the boom"""
    wood=srgb('#7a4524');al=srgb('#a8794a');deck=srgb('#a98d68')
    for m in(B,SM): m.at(x,y,0,rot)
    bm=L*.235;S=36;K=9;fb=L*.075
    def half(t): return bm/2*max(0,math.sin(math.pi*min(1,.16+.84*(1-t))**.92))**.62 if t<.999 else .02
    def sheer(t): return fb*(1.02+.55*t**2.3+.16*(1-t)**2)
    def pt(t,k):     # k 0 at the water .. 1 at the sheer; overhang grows with height at both ends
        z=sheer(t)*k;w=half(t)*(.60+.40*k**.55)*(1 if t<.9 else 1);yy=-L*(.09+.76*t)+(-(t-.5)*2)*(-1)*0
        yy=-L*t*(.80+.20*k)-L*.10*(1-k)*(1-t);tp=(1-(1-k)*max(0,(t-.72)/.28)**1.2*.75);return (w*tp,yy,z)
    for i in range(S):
        a,b=i/S,(i+1)/S
        for j in range(K):
            p,q=j/K,(j+1)/K;c=(.12,.015,.012) if j==0 else col
            for g in(1,-1): f=[pt(a,p),pt(b,p),pt(b,q),pt(a,q)];f=[(g*v[0],v[1],v[2]) for v in f];SM.face(f if g>0 else f[::-1],'hull',c)
        A,Bb=pt(a,1),pt(b,1);B.face([(-A[0],A[1],A[2]-.02),(A[0],A[1],A[2]-.02),(Bb[0],Bb[1],Bb[2]-.02),(-Bb[0],Bb[1],Bb[2]-.02)],'paint',deck)
        for g in(1,-1): # rail cap, cove line
            u,v=(g*A[0],A[1],A[2]+.05),(g*Bb[0],Bb[1],Bb[2]+.05);B.rod(u,v,.05,'hull',wood,5)
            u,v=pt(a,.84),pt(b,.84);B.rod((g*(u[0]+.004),u[1],u[2]),(g*(v[0]+.004),v[1],v[2]),.018,'metal',srgb('#d9b25a'),4)
    tr=[pt(0,j/K) for j in range(K+1)];B.face([(-p[0],p[1]+.01,p[2]) for p in tr[::-1]]+[(p[0],p[1]+.01,p[2]) for p in tr],'hull',wood)
    # cabin trunk with a rounded nose, coach roof, round ports
    def ring(z,inset):
        r=[]
        for t in np.linspace(0,math.pi,13): r.append(((bm*.27-inset)*math.cos(t)*(1 if abs(math.cos(t))<.97 else 1),-L*.60-math.sin(t)*L*.05+inset*.5,z))
        return [((bm*.29-inset),-L*.30,z)]+r+[(-(bm*.29-inset),-L*.30,z)]
    z0=sheer(.4)-.05;z1=z0+.62;r0,r1=ring(z0,0),ring(z1,.06)
    for p,q,a,b in zip(r0,r0[1:],r1,r1[1:]): B.face([p,q,b,a],'hull',wood)
    B.face(r0[:1]+r1[:1]+r1[-1:]+r0[-1:],'hull',wood);r2=ring(z1+.05,-.05);r3=ring(z1+.17,.5)
    for a,b in((r1,r2),(r2,r3)):
        for p,q,c,d in zip(a,a[1:],b,b[1:]): SM.face([p,q,d,c],'paint',srgb('#d8d0bd'))
    B.face(r3,'paint',srgb('#d8d0bd'));B.box(-bm*.12,bm*.12,-L*.52,-L*.44,z1+.1,z1+.34,'hull',wood)
    for g in(-1,1):
        for i in range(5):
            yy=-L*(.335+.055*i);cx=g*(bm*.29-.03-.02*(i/5)*bm);rr=.13;ps=[(cx+g*.012,yy+rr*math.cos(t)*1.5,z0+.36+rr*math.sin(t)) for t in np.linspace(0,6.283,15)[:-1]]
            B.face(ps,'room' if lit else 'glass',(3.2,1.8,.7) if lit else (.01,.012,.015),[(.5,.5+.4*math.sin(t)) for t in np.linspace(0,6.283,15)[:-1]])
            for a,b in zip(ps,ps[1:]+ps[:1]): B.rod(a,b,.022,'metal',srgb('#d9b25a'),4)
    # cockpit coaming, wheel, skylight glow
    for g in(-1,1): B.box(g*bm*.25-.03,g*bm*.25+.03,-L*.30,-L*.12,z0,z0+.32,'hull',wood)
    for i in range(10):
        a=i*.628;B.rod((0,-L*.15,z0+.75),(.42*math.cos(a),-L*.15,z0+.75+.42*math.sin(a)),.018,'hull',wood,4);b=a+.628;B.rod((.38*math.cos(a),-L*.15,z0+.75+.38*math.sin(a)),(.38*math.cos(b),-L*.15,z0+.75+.38*math.sin(b)),.022,'hull',wood,5)
    if lit: q=B.T@np.array([0,-L*.24,z0+1.5,1]);lamp(*q[:3],(1,.6,.28),55,.15)
    masts=[(-L*.585,L*1.18,L*.36)]+([(-L*.17,L*.80,L*.17)] if two else [])
    for my,mh,bl in masts:
        k=mh/18;B.lathe([(.15*k+.02,z0),(.14*k+.02,mh*.6),(.075*k+.01,mh),(0,mh+.02)],10,'hull',al,0,my);B.lathe([(0,mh+.0),(.10,mh+.03),(.08,mh+.12),(0,mh+.15)],8,'hull',(.7,.7,.7),0,my)
        hs=((.60,bm*.30),) if two else ((.46,bm*.36),(.74,bm*.26))
        for f,w in hs: B.rod((-w,my,mh*f),(w,my,mh*f),.035,'hull',al,5)
        for g in(-1,1):
            w=half(-my/L)*.97;z_=sheer(-my/L);prev=(g*w,my+.1,z_)
            for f,sw in hs: n_=(g*sw,my,mh*f);B.rod(prev,n_,.021,'metal',(.35,.35,.35),4);prev=n_
            B.rod(prev,(0,my,mh*.98),.021,'metal',(.35,.35,.35),4);B.rod((g*w,my-.3,z_),(0,my,mh*hs[0][0]),.021,'metal',(.35,.35,.35),4)
            for i in range(7): t=.08+i*.05;a_=np.array([g*w,my+.1,z_]);b_=np.array([g*hs[0][1],my,mh*hs[0][0]]);c_=np.array([g*w,my-.3,z_]);d_=np.array([0,my,mh*hs[0][0]]);B.rod(a_+(b_-a_)*t,c_+(d_-c_)*t,.01,'metal',(.25,.2,.15),3)
        # the boom and a sail furled along it, tied every metre
        bz=z0+1.55;B.rod((0,my,bz),(0,my+bl,bz+.12),.075,'hull',al,7);n=26;pr=[]
        for i in range(n+1):
            t=i/n;r_=(.27*(1-t)**.6+.06)*(1+.16*math.sin(i*2.4)+.10*math.sin(i*5.1))*k*(.78 if i%4==0 else 1);pr.append((t,r_))
        for (t0,a_),(t1,b_) in zip(pr,pr[1:]):
            for h_ in range(10):
                u,v=h_*.6283,(h_+1)*.6283;P=lambda t,r_,w_:(r_*.62*math.cos(w_),my+.15+bl*.93*t,bz+.1+.12*t+r_*(1+math.sin(w_)));SM.face([P(t0,a_,u),P(t0,a_,v),P(t1,b_,v),P(t1,b_,u)],'cloth',sail_col)
        B.rod((0,my+bl*.95,bz+.15),(0,my,mh*.97),.021,'metal',(.35,.35,.35),4)
    my,mh,_=masts[0];bow=pt(1,1);sp=(0,bow[1]-L*.10,bow[2]+.35);B.rod((0,bow[1]+.8,bow[2]+.1),sp,.07,'hull',al,7)
    for a,b,r_ in((sp,(0,my,mh*.97),.023),((0,bow[1]+.1,bow[2]+.1),(0,my,mh*.76),.023),((0,-.1,sheer(0)+.1),(0,masts[-1][0],masts[-1][1]*.97),.021)): B.rod(a,b,r_,'metal',(.35,.35,.35),4)
    a_,b_=np.array((0,bow[1]+.1,bow[2]+.3)),np.array((0,my,mh*.76))   # a jib rolled on its stay
    for i in range(16): t0,t1=.03+i*.05,.08+i*.05;B.rod(a_+(b_-a_)*t0,a_+(b_-a_)*t1,.085*(1-t0*.6)*(1+.12*(i%2)),'cloth',sail_col,7)
    st=[pt(t,1) for t in np.linspace(.03,.97,15)]
    for g in(-1,1):
        for p in st: B.rod((g*p[0]*.95,p[1],p[2]),(g*p[0]*.95,p[1],p[2]+.62),.014,'metal',(.6,.6,.6),4)
        for h_ in(.32,.62):
            for p,q in zip(st,st[1:]): B.rod((g*p[0]*.95,p[1],p[2]+h_),(g*q[0]*.95,q[1],q[2]+h_),.007,'metal',(.6,.6,.6),3)
        for t in(.30,.48,.64): p=pt(t,1);r_=.13;B.lathe([(0,p[2]-1.0),(r_,p[2]-.9),(r_,p[2]-.35),(0,p[2]-.22)],10,'cloth',(.55,.55,.52),g*(p[0]+.13),p[1]);B.rod((g*(p[0]+.1),p[1],p[2]-.25),(g*p[0]*.95,p[1],p[2]+.3),.01,'cloth',(.5,.5,.5),3)
if SIDE=='l':
    # hulls lie along the line from (x -.95, 40 m) to (-.45, 62 m)
    yacht(-33.2,44,16,2.55,srgb('#e9e4d6'),True,srgb('#d8ccb0'))
    yacht(-34.5,61,18,2.75,srgb('#1b2c45'),True,srgb('#dcd3bd'),True)
    box=(-.93,-.33,-.12,.44)
else:
    a,b=np.array([24.,22.]),np.array([36.,78.]);L=np.linalg.norm(b-a);rot=math.atan2(b[1]-a[1],b[0]-a[0])
    z=2.2;B.at(a[0]-1,a[1],0,rot)
    from mole import wall,deck,weed
    T=B.T;B.T=T@np.diag([1,-1,1,1.]);wall(M,B.T,L);deck(M,B.T,L);weed(B,L);B.T=T
    # the light on its head: a slim iron tower, four legs and braces on a block of old concrete
    ox=L-1.6;k=srgb('#8d8474');B.lathe([(1.15,z-.1),(1.12,z+.55),(1.04,z+.62),(0,z+.63)],8,'lime',k,ox,0,.39);ir=srgb('#6e6a60');ru=srgb('#5a3522');zb=z+.62;hh=5.1
    lg=lambda i,t:(ox+(.62-.40*t)*(1 if i in(0,3) else -1),(.62-.40*t)*(1 if i<2 else -1),zb+hh*t)
    for i in range(4): B.rod(lg(i,0),lg(i,1),.045,'paint',ir,6);B.box(lg(i,0)[0]-.12,lg(i,0)[0]+.12,lg(i,0)[1]-.12,lg(i,0)[1]+.12,zb,zb+.05,'metal',ru)
    lv=[0,.24,.45,.64,.82,1]
    for t0,t1 in zip(lv,lv[1:]):
        for i in range(4): j=(i+1)%4;B.rod(lg(i,t1),lg(j,t1),.022,'paint',ir,4);B.rod(lg(i,t0),lg(j,t1),.013,'metal',ru,4);B.rod(lg(j,t0),lg(i,t1),.013,'metal',ru,4)
    for i in range(17): t=.02+i*.06;q=lg(2,t);B.rod((q[0]+.05,q[1]-.05,q[2]),(q[0]+.40,q[1]-.05,q[2]),.011,'metal',ru,4)
    zt=zb+hh;B.lathe([(0,zt),(.55,zt),(.55,zt+.05),(0,zt+.06)],14,'metal',(.05,.045,.04),ox,0)
    for i in range(10): t=i*.628;B.rod((ox+.53*math.cos(t),.53*math.sin(t),zt),(ox+.53*math.cos(t),.53*math.sin(t),zt+.7),.011,'metal',(.05,.045,.04),3)
    for h_ in(.36,.7): B.lathe([(.535,zt+h_),(.535,zt+h_+.02)],16,'metal',(.05,.045,.04),ox,0)
    B.lathe([(.17,zt+.05),(.17,zt+.35)],12,'metal',(.05,.05,.045),ox,0);B.lathe([(.12,zt+.35),(.15,zt+.42),(.15,zt+.66),(.10,zt+.74)],14,'glow',(3.4,.30,.08),ox,0);B.lathe([(.20,zt+.74),(.17,zt+.80),(0,zt+.95)],14,'metal',(.05,.045,.04),ox,0)
    for i in range(6):  # bollards and lamps along the edge
        x=1+i*8.7;SM.T=B.T;SM.lathe([(.22,z-.02),(.16,z+.3),(.27,z+.42),(.27,z+.52),(0,z+.6)],28,'metal',(.03,.03,.035),x,4.9)
    for x in(3,12,28,44): q=B.T@np.array([x,8.2,z+.4,1]);lamp(*q[:3],(1,.58,.24),{3:60,12:16,28:52,44:12}[x],.3)
    for x in(12,28,44):
        B.lathe([(.2,z),(.14,z+.4),(.06,z+.6),(.05,z+4.2)],8,'metal',(.02,.02,.02),x,-.5);B.lathe([(0,z+4.02),(.10,z+4.05),(.13,z+4.2),(.13,z+4.3),(0,z+4.38)],14,'glow',(15,8.6,3.5),x,-.5);B.lathe([(.26,z+4.46),(.12,z+4.62),(.03,z+4.74),(0,z+4.86)],14,'metal',(.02,.02,.02),x,-.5);[B.rod((x+.1*math.cos(t),-.5+.1*math.sin(t),z+3.95),(x+.22*math.cos(t),-.5+.22*math.sin(t),z+4.46),.012,'metal',(.02,.02,.02),4) for t in(.4,1.97,3.54,5.11)];q=B.T@np.array([x,-.62,z+4.0,1]);lamp(*q[:3],(1,.58,.24),260,.2)
    def barrel(x,y,c):
        n=22;pr=[(.27,0),(.315,.14),(.335,.32),(.34,.44),(.335,.56),(.315,.74),(.27,.88)]
        for i in range(n):   # staves, each its own shade
            c_=tuple(v*R.uniform(.55,1.15) for v in c);a0,a1=i*2*math.pi/n+.012,(i+1)*2*math.pi/n-.012
            for (r0,z0),(r1,z1) in zip(pr,pr[1:]): B.face([(x+r0*math.cos(a0),y+r0*math.sin(a0),z+z0),(x+r0*math.cos(a1),y+r0*math.sin(a1),z+z0),(x+r1*math.cos(a1),y+r1*math.sin(a1),z+z1),(x+r1*math.cos(a0),y+r1*math.sin(a0),z+z1)],'paint',c_)
        for h,r_ in((.10,.312),(.27,.337),(.61,.337),(.78,.312)): B.lathe([(r_,z+h),(r_+.006,z+h),(r_+.006,z+h+.045),(r_,z+h+.045)],n,'metal',srgb('#4a342a'),x,y)
        B.lathe([(.30,z),(.30,z+.4),(.25,z+.84),(0,z+.84)],n,'paint',tuple(v*.4 for v in c),x,y)
    def coil(x,y,k=1.):
        for h in range(4):
            for q in range(26): a0,a1=q*.2417,(q+1)*.2417;r_=(.36+.03*math.sin(h*2+q*.7))*k;B.rod((x+r_*math.cos(a0),y+r_*math.sin(a0),z+.05+h*.085),(x+r_*math.cos(a1),y+r_*math.sin(a1),z+.05+h*.085),.045,'cloth',srgb('#54452f'),6)
    def pot(x,y,h0,r_):
        """a fishing crate, slatted"""
        c=srgb(R.choice(['#6b5a44','#55483a','#3f5560','#7a6a50']));ca,sa=math.cos(r_),math.sin(r_);Q=lambda u,v,w:(x+ca*u-sa*v,y+sa*u+ca*v,z+h0+w)
        def bx(u0,u1,v0,v1,w0,w1,c):
            p=[Q(u0,v0,w0),Q(u1,v0,w0),Q(u1,v1,w0),Q(u0,v1,w0)];q=[Q(u0,v0,w1),Q(u1,v0,w1),Q(u1,v1,w1),Q(u0,v1,w1)]
            for i in range(4): j=(i+1)%4;B.face([p[i],p[j],q[j],q[i]],'paint',c)
            B.face(q,'paint',c)
        for k in range(3):
            for v in(-.27,.25): bx(-.4,.4,v,v+.02,.03+k*.12,.12+k*.12,tuple(t*R.uniform(.7,1.1) for t in c))
            for u in(-.4,.38): bx(u,u+.02,-.25,.25,.03+k*.12,.12+k*.12,tuple(t*R.uniform(.7,1.1) for t in c))
        bx(-.385,.385,-.255,.24,.0,.33,tuple(t*.22 for t in c))
    for x,y,c in((5.6,-1.4,'#6b4a30'),(6.3,-1.0,'#59432f'),(5.9,-.5,'#4d3b2b'),(33.2,-3.4,'#5a4132'),(34.0,-3.1,'#6b4a30')): barrel(x,y,srgb(c))
    for x,y in((9.4,3.6),(20.1,3.4),(40,.6)): coil(x,y)
    for x,y,h0 in((17.8,-1.6,0),(18.7,-1.5,0),(18.2,-1.5,.38),(19.6,-1.2,0),(30.2,-2.6,0),(30.3,-2.6,.38),(31.1,-2.4,0)): pot(x,y,h0,R.uniform(-.25,.25)+1.57)
    # nets: a slumped heap, folds of dark mesh, loose strands, a line of cork floats
    from land import fbm
    for q,(x,y,r_,cc) in enumerate(((14,-3.2,1.35,'#31453f'),(26.8,.2,1.5,'#3a4a3c'),(46,-3.4,1.3,'#4a3a30'))):
        n=70;hh=np.zeros((n+1,n+1));U,V=np.meshgrid(np.linspace(-1,1,n+1),np.linspace(-1,1,n+1));d=np.hypot(U,V)+.16*fbm(U*1.5+q*9,V*1.5,140,3);f=fbm(U*2.4+q*5,V*2.4,141,5);F=np.abs(fbm(U*3.2+f,V*3.2+q*3,142,4))
        hh=.62*np.clip(1-d**2,0,1)**.8*(.75+.6*f+.55*F)
        for j in range(n):
            for i in range(n):
                if max(hh[j,i],hh[j+1,i+1],hh[j+1,i],hh[j,i+1])<=.004: continue
                g_=.45+1.1*F[j,i];SM.at(0,0,0);P_=lambda a_,b_:(B.T@np.array([x+U[b_,a_]*r_*1.35,y+V[b_,a_]*r_,z+hh[b_,a_]-.01,1]))[:3];SM.face([tuple(P_(i,j)),tuple(P_(i+1,j)),tuple(P_(i+1,j+1)),tuple(P_(i,j+1))],'net',tuple(v*g_ for v in srgb(cc)))
        hf=lambda u,v:hh[min(max(int((v+1)/2*n),0),n),min(max(int((u+1)/2*n),0),n)]
        for i in range(420):
            u,v,t=R.uniform(-.9,.9),R.uniform(-.9,.9),R.uniform(0,6.28);pv=None
            for k in range(5):
                h=hf(u,v)
                if h<=0: break
                p_=(x+u*r_*1.35,y+v*r_,z+h+.012+.02*(k%2))
                if pv: B.rod(pv,p_,.006,'cloth',tuple(w*R.uniform(.8,1.8) for w in srgb(cc)),3)
                pv=p_;u+=.07*math.cos(t);v+=.07*math.sin(t);t+=R.gauss(0,.8)
        u,v,t=-.7,-.2,.3
        for i in range(17):
            h=hf(u,v);B.lathe([(0,0),(.05,.02),(.06,.07),(.05,.12),(0,.14)],8,'cloth',srgb(R.choice(['#a5834f','#b0623a','#8a6f48'])),0,0) if 0 else B.rod((x+u*r_*1.35-.05,y+v*r_,z+h+.05),(x+u*r_*1.35+.05,y+v*r_+.03,z+h+.05),.05,'cloth',srgb(R.choice(['#a5834f','#9a5a38','#8a6f48'])),8);u+=.10;v+=.09*math.sin(t);t+=.7
    q=B.T@np.array([ox-.4,-.8,z+6.0,1]);lamp(*q[:3],(1,.16,.05),34,.15)
    T=B.T
    yacht(27.5,55,10.5,2.0,srgb('#33433a'),False,srgb('#9a4a34'));B.rod((.9,0,1),(3,0,2.4),.03,'cloth',(.4,.36,.3),4)
    town.skiff(23.4,41,1.7);town.skiff(20.8,33,1.2)
    box=(.28,.93,-.21,.20)
B.obj('fore',M);SM.obj('smooth',M,smooth=True);w=int(HI*(box[1]-box[0])/(box[3]-box[2]));camera(*box,w,3.)
for ps in PASS.split(','):       # beauty first
    if ps=='beauty': sun((-.62,-.55,.62),(.42,.58,1),.085,.03);render('fore_'+SIDE,SPP,3,(.0056,.0066,.0165))
    else: three('fore_'+SIDE+'_r',SPP)
