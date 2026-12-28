"""The massif behind the bay. usage: far.py <beauty|resp|depth> width samples"""
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit3d import *
from land import fbm
PASS,WID,SPP=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
M=materials();h=np.load(W+'far.npy');F=np.load(W+'farf.npy');n=1024
X,Y=np.meshgrid(-4600+np.arange(n)*9.,1100+np.arange(n)*9.);gy,gx=np.gradient(h,9.);sl=np.sqrt(gx**2+gy**2);f=fbm(X/260,Y/260,3);f2=fbm(X/60,Y/60,8,4)
fo=np.clip((1050+f*330-h)/260,0,1)*np.clip((1.25-sl+f2*.4)*2.6,0,1);sn=np.clip((h-1250+f*380-F*1.5)/200,0,1)*np.clip((.95-sl+f2*.35)*3,0,1)
C=np.array(srgb('#8b8379'))*(1+.35*f2[...,None]);fo=fo[...,None];sn=sn[...,None]
C=C*(1-fo)+np.array(srgb('#3a4530'))*(1+.5*f2[...,None])*fo;C=C*(1-sn)+np.array((.62,.66,.74))*sn
m=Mat('massif',.95);c=m.col();m.base(m.mul(c,m.ramp(m.noise(.006,10,.7),.25,.75,.5,1.4)));m.bump(m.noise(.02,12,.75),26)
grid('far',X,Y,h-6,m.m,np.clip(C,0,1));camera(-1.2,1.2,-.004,.436,WID)
for ps in PASS.split(','):       # in this order: depth, beauty, resp
    if ps=='depth': undo=depth();render('far_d',1,0);undo()
    elif ps=='beauty': sun((-.72,-.35,.60),(.45,.6,1),.115,.02);render('far',SPP,2,(.0056,.0066,.0165))
    else: three('far_r',SPP)
