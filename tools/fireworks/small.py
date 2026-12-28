"""Phone-size copies (name-s.webp) of the grey plates. Resized tile by tile, so stacked tiles do not bleed into each other. Run after bake.py."""
import os
from PIL import Image
D=os.path.dirname(os.path.abspath(__file__))+'/../../assets/scenes/'
for f,t,s,q in(('fw-sky',5,.5,82),('fw-far-l',4,.7,82),('fw-town-l',4,.7,86),('fw-left-l',4,.7,82),('fw-right-l',4,.7,82)):
    im=Image.open(D+f+'.webp').convert('L');w,h=im.size;th=h//t;W=round(w*s);H=round(th*s);o=Image.new('L',(W,H*t))
    for i in range(t): o.paste(im.crop((0,i*th,w,(i+1)*th)).resize((W,H),Image.LANCZOS),(0,i*H))
    o.save(D+f+'-s.webp',quality=q,method=6);print(f,o.size)
