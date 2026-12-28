"""Small mesh and material kit for the harbour plates (Blender as a module, Cycles)."""
import bpy, numpy as np, math, os, random
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work/')
R=random.Random(11)
def srgb(h): h=h.lstrip('#'); return tuple((int(h[i:i+2],16)/255)**2.2 for i in(0,2,4))
class Mesh:
    """collects quads and triangles with a colour, a material and uv in metres"""
    def __init__(s): s.v=[];s.f=[];s.m=[];s.c=[];s.uv=[];s.T=np.eye(4)
    def at(s,x,y,z,rot=0,k=1):
        c,n=math.cos(rot)*k,math.sin(rot)*k; s.T=np.array([[c,-n,0,x],[n,c,0,y],[0,0,k,z],[0,0,0,1.]]); return s
    def face(s,ps,mat,col,uv=None):
        i=len(s.v); T=s.T
        for p in ps: s.v.append((T[0][0]*p[0]+T[0][1]*p[1]+T[0][3],T[1][0]*p[0]+T[1][1]*p[1]+T[1][3],T[2][2]*p[2]+T[2][3]))
        s.f.append(tuple(range(i,i+len(ps))));s.m.append(mat);s.c.append(col)
        if uv is None:
            a=np.subtract(ps[1],ps[0]);n=np.cross(a,np.subtract(ps[-1],ps[0]));ax=np.argmax(np.abs(n))
            uv=[((p[1],p[2]) if ax==0 else (p[0],p[2]) if ax==1 else (p[0],p[1])) for p in ps]
        s.uv.append(uv)
    def box(s,x0,x1,y0,y1,z0,z1,mat,col,bottom=False):
        a=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
        for i in range(4):
            p,q=a[i],a[(i+1)%4]; s.face([(*p,z0),(*q,z0),(*q,z1),(*p,z1)],mat,col)
        s.face([(*p,z1) for p in a],mat,col)
        if bottom: s.face([(*p,z0) for p in a[::-1]],mat,col)
    def lathe(s,prof,seg,mat,col,cx=0,cy=0,a0=0):
        ang=[a0+i*2*math.pi/seg for i in range(seg+1)]
        for (r0,z0),(r1,z1) in zip(prof,prof[1:]):
            for a,b in zip(ang,ang[1:]):
                ca,sa,cb,sb=math.cos(a),math.sin(a),math.cos(b),math.sin(b);rm=max(r0,r1)
                q=[(cx+r0*ca,cy+r0*sa,z0),(cx+r0*cb,cy+r0*sb,z0),(cx+r1*cb,cy+r1*sb,z1),(cx+r1*ca,cy+r1*sa,z1)];L=math.hypot(r1-r0,z1-z0)
                u=[(a*rm,z0),(b*rm,z0),(b*rm,z0+L),(a*rm,z0+L)]
                if r1<1e-4:q,u=q[:3],u[:3]
                elif r0<1e-4:q,u=[q[0],q[2],q[3]],[u[0],u[2],u[3]]
                s.face(q,mat,col,u)
    def rod(s,a,b,r,mat,col,seg=5):
        a,b=np.array(a,float),np.array(b,float);d=b-a;d/=np.linalg.norm(d);u=np.cross(d,[0,0,1] if abs(d[2])<.9 else [1,0,0]);u/=np.linalg.norm(u);w=np.cross(d,u)
        P=[r*(u*math.cos(t)+w*math.sin(t)) for t in np.linspace(0,2*math.pi,seg+1)]
        for p,q in zip(P,P[1:]): s.face([tuple(a+p),tuple(a+q),tuple(b+q),tuple(b+p)],mat,col)
    def obj(s,name,mats,smooth=False,link=True):
        me=bpy.data.meshes.new(name);nv=len(s.v);nl=sum(map(len,s.f))
        me.vertices.add(nv);me.vertices.foreach_set('co',np.array(s.v,np.float32).ravel())
        me.loops.add(nl);me.polygons.add(len(s.f));me.loops.foreach_set('vertex_index',np.arange(nl,dtype=np.int32))
        ln=np.array(list(map(len,s.f)),np.int32);st=np.concatenate([[0],np.cumsum(ln)[:-1]]).astype(np.int32);me.polygons.foreach_set('loop_start',st)
        names=sorted(set(s.m));ix={n:i for i,n in enumerate(names)}
        for n in names: me.materials.append(mats[n])
        me.polygons.foreach_set('material_index',np.array([ix[m] for m in s.m],np.int32))
        me.update(calc_edges=True)
        a=me.color_attributes.new('Col','FLOAT_COLOR','CORNER');c=np.ones((nl,4),np.float32);c[:,:3]=np.repeat(np.array([x[:3] for x in s.c],np.float32),ln,0);a.data.foreach_set('color',c.ravel())
        u=me.uv_layers.new(name='UV');u.data.foreach_set('uv',np.array([q for f in s.uv for q in f],np.float32).ravel())
        if smooth:
            import bmesh
            b=bmesh.new();b.from_mesh(me);bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-3);b.to_mesh(me);b.free();me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool))
        o=bpy.data.objects.new(name,me)
        if link: bpy.context.scene.collection.objects.link(o)
        return o
def grid(name,x,y,z,mat,extra=None,mask=None):
    """a smooth height field; mask drops cells"""
    ny,nx=z.shape;me=bpy.data.meshes.new(name);co=np.stack([x,y,z],-1).reshape(-1,3).astype(np.float32)
    i=(np.arange(ny-1)[:,None]*nx+np.arange(nx-1)[None])
    if mask is not None: i=i[mask[:-1,:-1]]
    i=i.ravel().astype(np.int32);q=np.stack([i,i+1,i+nx+1,i+nx],-1)
    me.vertices.add(len(co));me.vertices.foreach_set('co',co.ravel());me.loops.add(q.size);me.polygons.add(len(q))
    me.loops.foreach_set('vertex_index',q.ravel());me.polygons.foreach_set('loop_start',np.arange(0,q.size,4,dtype=np.int32));me.polygons.foreach_set('use_smooth',np.ones(len(q),bool));me.update(calc_edges=True)
    if extra is not None:
        a=me.color_attributes.new('Col','FLOAT_COLOR','POINT');c=np.ones((len(co),4),np.float32);c[:,:extra.shape[-1]]=extra.reshape(-1,extra.shape[-1]);a.data.foreach_set('color',c.ravel())
    me.materials.append(mat);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);return o
# ---- materials: every colour is the vertex colour, aged with noise
class Mat:
    def __init__(s,name,rough=.85,metal=0,spec=.3):
        s.m=bpy.data.materials.new(name);s.m.use_nodes=True;s.t=s.m.node_tree;s.p=s.t.nodes['Principled BSDF'];s.p.inputs['Roughness'].default_value=rough;s.p.inputs['Metallic'].default_value=metal;s.p.inputs['Specular IOR Level'].default_value=spec
    def n(s,kind,**kw):
        o=s.t.nodes.new('ShaderNode'+kind)
        for k,v in kw.items():
            if hasattr(o,k): setattr(o,k,v)
            else: o.inputs[k.replace('_',' ')].default_value=v
        return o
    def l(s,a,b): s.t.links.new(a,b)
    def col(s): return s.n('Attribute',attribute_name='Col').outputs['Color']
    def math(s,op,a,b=0,c=None):
        o=s.n('Math',operation=op)
        for i,v in enumerate((a,b,c)):
            if v is None: continue
            if isinstance(v,(int,float)): o.inputs[i].default_value=v
            else: s.l(v,o.inputs[i])
        return o.outputs[0]
    def noise(s,scale,detail=6,rough=.55,vec=None,stretch=None):
        o=s.n('TexNoise',Scale=scale,Detail=detail,Roughness=rough)
        if vec is None: vec=s.n('NewGeometry').outputs['Position']
        if stretch: mp=s.n('Mapping');mp.inputs['Scale'].default_value=stretch;s.l(vec,mp.inputs['Vector']);vec=mp.outputs[0]
        s.l(vec,o.inputs['Vector']);return o.outputs['Fac']
    def ramp(s,v,a,b,x=0,y=1):
        o=s.n('MapRange');o.interpolation_type='SMOOTHSTEP';s.l(v,o.inputs[0])
        for i,q in zip((1,2,3,4),(a,b,x,y)): o.inputs[i].default_value=q
        return o.outputs[0]
    def mul(s,c,f):
        o=s.n('VectorMath',operation='SCALE');s.l(c,o.inputs[0]);s.l(f,o.inputs['Scale']);return o.outputs[0]
    def mix(s,f,a,b):
        o=s.n('Mix',data_type='RGBA')
        if isinstance(f,(int,float)): o.inputs[0].default_value=f
        else: s.l(f,o.inputs[0])
        for i,q in((6,a),(7,b)):
            if isinstance(q,tuple): o.inputs[i].default_value=(*q,1)
            else: s.l(q,o.inputs[i])
        return o.outputs[2]
    def base(s,c): s.l(c,s.p.inputs['Base Color'])
    def bump(s,h,dist,strength=1):
        o=s.n('Bump',Distance=dist,Strength=strength);s.l(h,o.inputs['Height']);s.l(o.outputs[0],s.p.inputs['Normal'])
def materials():
    M={}
    m=Mat('plaster');c=m.col();big=m.noise(.45,5);st=m.noise(1.1,5,.6,stretch=(1,1,.16));f=m.math('MULTIPLY',m.ramp(big,.3,.75,.62,1.12),m.ramp(st,.35,.7,.66,1.06));c2=m.mul(c,f)
    m.base(m.mix(m.ramp(m.noise(.9,8,.7),.60,.68,0,.75),c2,srgb('#8d7f6d')));m.bump(m.noise(7,6),.05);M['plaster']=m.m
    m=Mat('stone');uv=m.n('UVMap',uv_map='UV').outputs[0];b=m.n('TexBrick');m.l(uv,b.inputs['Vector']);b.inputs['Scale'].default_value=1;b.inputs['Brick Width'].default_value=.95;b.inputs['Row Height'].default_value=.45;b.inputs['Mortar Size'].default_value=.028;b.inputs['Color1'].default_value=(1.1,1.1,1.1,1);b.inputs['Color2'].default_value=(.62,.62,.62,1);b.inputs['Mortar'].default_value=(.3,.3,.3,1)
    v=m.n('VectorMath',operation='MULTIPLY');m.l(m.col(),v.inputs[0]);m.l(b.outputs['Color'],v.inputs[1]);m.base(m.mul(v.outputs[0],m.math('MULTIPLY',m.ramp(m.noise(.35,6),.3,.7,.6,1.15),m.ramp(m.noise(1.3,5,.6,stretch=(1,1,.14)),.35,.7,.65,1.05))));m.bump(m.math('ADD',b.outputs['Fac'],m.math('MULTIPLY',m.noise(4,6),-.6)),-.10);M['stone']=m.m
    m=Mat('tile',.8);uv=m.n('UVMap',uv_map='UV').outputs[0];x=m.n('SeparateXYZ');m.l(uv,x.inputs[0]);w=m.math('ABSOLUTE',m.math('SINE',m.math('MULTIPLY',x.outputs[0],math.pi/.42)));r=m.math('FRACT',m.math('DIVIDE',x.outputs[1],.62))
    cell=m.n('TexWhiteNoise',noise_dimensions='2D');fl=m.n('CombineXYZ');m.l(m.math('FLOOR',m.math('DIVIDE',x.outputs[0],.42)),fl.inputs[0]);m.l(m.math('FLOOR',m.math('DIVIDE',x.outputs[1],.62)),fl.inputs[1]);m.l(fl.outputs[0],cell.inputs['Vector'])
    f=m.math('MULTIPLY',m.math('MULTIPLY_ADD',w,.75,.35),m.math('MULTIPLY_ADD',cell.outputs[0],.75,.55));c=m.mul(m.col(),f);m.base(m.mix(m.ramp(m.noise(.8,8,.7),.5,.72,0,.7),c,srgb('#57503f')));m.bump(m.math('ADD',w,m.math('MULTIPLY',r,-.5)),.12);M['tile']=m.m
    m=Mat('paint',.5);m.base(m.mul(m.col(),m.ramp(m.noise(1.6,5),.3,.7,.75,1.1)));M['paint']=m.m
    m=Mat('metal',.35,.8);m.base(m.col());M['metal']=m.m
    m=Mat('hull',.18,0,.6);m.base(m.col());M['hull']=m.m
    m=Mat('cloth',.95);m.base(m.mul(m.col(),m.ramp(m.noise(1.2,5),.3,.7,.7,1.1)));M['cloth']=m.m
    m=Mat('glass',.12,0,.8);m.base(m.col());M['glass']=m.m
    m=Mat('weed',.45);m.base(m.col());M['weed']=m.m
    m=Mat('leaf',.7);oi=m.n('ObjectInfo');m.base(m.mul(m.col(),m.math('MULTIPLY_ADD',oi.outputs['Random'],.7,.6)));m.p.inputs['Subsurface Weight'].default_value=0;M['leaf']=m.m
    m=Mat('rock',.95);m.base(m.mul(m.col(),m.ramp(m.noise(.18,9,.68),.25,.75,.45,1.35)));m.bump(m.noise(.5,10,.72),1.1);M['rock']=m.m
    # broken rock: the colour comes with the mesh; grain, fine cracks and a relief of small faces come from here
    m=Mat('crag',.93);c=m.col();n1=m.noise(1.3,10,.70);cr=m.n('TexVoronoi',feature='DISTANCE_TO_EDGE',Scale=.36);ps=m.n('NewGeometry').outputs['Position'];ds=m.n('VectorMath',operation='ADD');mp=m.n('Mapping');mp.inputs['Scale'].default_value=(1,1,2.1);nv=m.n('TexNoise',Scale=.8,Detail=5);m.l(ps,nv.inputs['Vector']);m.l(ps,ds.inputs[0]);m.l(nv.outputs['Color'],ds.inputs[1]);m.l(ds.outputs[0],mp.inputs['Vector']);m.l(mp.outputs[0],cr.inputs['Vector'])
    k=m.ramp(cr.outputs['Distance'],.0,.055,.0,1.);fc=m.n('TexVoronoi',feature='F1',Scale=1.5);m.l(mp.outputs[0],fc.inputs['Vector'])
    m.base(m.mul(c,m.math('MULTIPLY',m.ramp(n1,.28,.72,.50,1.45),m.math('MULTIPLY_ADD',k,.32,.68))));m.bump(m.math('ADD',m.math('ADD',m.math('MULTIPLY',n1,.55),m.math('MULTIPLY',k,.09)),m.math('MULTIPLY',fc.outputs['Distance'],-.35)),.9);M['crag']=m.m
    # worn quay stone: roughness rides in the colour's alpha, so wet stone shines
    m=Mat('mole',.8,0,.55);at=m.n('Attribute',attribute_name='Col');g=m.noise(9,10,.72);pit=m.n('TexVoronoi',feature='F1',Scale=13);ps=m.n('NewGeometry').outputs['Position'];m.l(ps,pit.inputs['Vector']);pt=m.ramp(pit.outputs['Distance'],.10,.34)
    m.base(m.mul(at.outputs['Color'],m.math('MULTIPLY',m.ramp(g,.28,.72,.60,1.38),m.math('MULTIPLY_ADD',pt,.30,.72))));m.l(m.math('MULTIPLY',at.outputs['Alpha'],m.ramp(m.noise(3,6),.3,.7,.75,1.2)),m.p.inputs['Roughness']);m.bump(m.math('ADD',g,m.math('MULTIPLY',pt,.35)),.030);M['mole']=m.m
    m=Mat('net',.95);w=m.n('TexVoronoi',feature='DISTANCE_TO_EDGE',Scale=17);ps=m.n('NewGeometry').outputs['Position'];m.l(ps,w.inputs['Vector']);t=m.ramp(w.outputs['Distance'],.02,.12,1.5,.30);m.base(m.mul(m.col(),t));m.bump(t,.02);M['net']=m.m
    # old limewash: flaked down to the masonry, rain and rust running down it
    m=Mat('lime',.92);uv=m.n('UVMap',uv_map='UV').outputs[0];b=m.n('TexBrick');m.l(uv,b.inputs['Vector']);b.inputs['Scale'].default_value=1;b.inputs['Brick Width'].default_value=.8;b.inputs['Row Height'].default_value=.38;b.inputs['Mortar Size'].default_value=.03;b.inputs['Color1'].default_value=(*srgb('#8b7f6c'),1);b.inputs['Color2'].default_value=(*srgb('#5f564a'),1);b.inputs['Mortar'].default_value=(*srgb('#3c362e'),1)
    st=m.noise(1.5,6,.62,stretch=(1,1,.07));bl=m.noise(.55,8,.72);w=m.mul(m.col(),m.math('MULTIPLY',m.ramp(st,.36,.66,1.05,.42),m.ramp(m.noise(.35,5),.3,.7,.65,1.1)));fl=m.ramp(bl,.54,.58)
    w=m.mix(m.ramp(m.noise(1.1,5,.6,stretch=(1,1,.05)),.60,.74,0,.6),w,srgb('#6e4326'));m.base(m.mix(fl,w,b.outputs['Color']));m.bump(m.math('ADD',m.math('MULTIPLY',b.outputs['Fac'],-.5),m.math('MULTIPLY',fl,-.4)),.10);M['lime']=m.m
    m=Mat('glow');m.base(m.col());m.l(m.col(),m.p.inputs['Emission Color']);m.p.inputs['Emission Strength'].default_value=1;M['glow']=m.m   # colour carries the strength
    # a lit room: brighter towards the lamp, a curtain here and there
    m=Mat('room');uv=m.n('UVMap',uv_map='UV').outputs[0];x=m.n('SeparateXYZ');m.l(uv,x.inputs[0]);g=m.ramp(x.outputs[1],0,1,.45,1.35);k=m.ramp(m.noise(1.7,3),.35,.65,.35,1.4);m.l(m.mul(m.col(),m.math('MULTIPLY',g,k)),m.p.inputs['Emission Color']);m.p.inputs['Emission Strength'].default_value=1;m.p.inputs['Base Color'].default_value=(.02,.02,.02,1);M['room']=m.m
    return M
# ---- plants: tufts of leaf cards
def tree(kind,mats,seed):
    r=np.random.default_rng(seed);m=Mesh();n={'cypress':6500,'pine':9000}.get(kind,0)
    if kind=='palm':
        m.rod((0,0,0),(.4,0,7),.2,'paint',srgb('#6b5a45'),7)
        for i in range(26):
            a=r.uniform(0,6.28);el=r.uniform(-.5,1.1);p=np.array([.4,0,7.]);d=np.array([math.cos(a)*math.cos(el),math.sin(a)*math.cos(el),math.sin(el)]);side=np.array([-math.sin(a),math.cos(a),0])
            for k in range(7):
                q=p+d*.5;w0,w1=.34*math.sin((k+.4)/7*3),.34*math.sin((k+1.4)/7.6*3);dr=np.array([0,0,-.16*abs(w0)*3])
                for sg in(-1,1): m.face([tuple(p),tuple(p+side*w0*sg*1.5+dr),tuple(q+side*w1*sg*1.5+dr),tuple(q)],'leaf',(.05,.085,.03))
                p=q;d=d+np.array([0,0,-.17]);d/=np.linalg.norm(d)
        return m.obj(kind,mats,link=False)
    if kind.startswith('scrub'):
        # several lobes of uneven height leaning on each other, leaves small enough to dissolve
        q=int(kind[-1]);L=[2,4,6,3,5][q];lob=[(r.normal()*[.3,.8,1.2,.5,1.0][q],r.normal()*.5,r.uniform(.35,.9),r.uniform(.4,1.25)*[1.3,.8,.5,1.6,.9][q]) for _ in range(L)];dry=r.uniform(.0,.8)
        for i in range(2600):
            x,y,w,h=lob[r.integers(L)];d=r.normal(size=3);d/=np.linalg.norm(d);k=1+.35*math.sin(7*d[0]+q)*math.sin(5*d[1]+3*d[2]);rad=r.random()**.33*k;p=np.array([x+d[0]*w*rad,y+d[1]*w*rad,abs(d[2])*h*rad]);s=.075
            a,b2=r.normal(size=3)*s,r.normal(size=3)*s;g=(.40+.75*r.random())*(.55+.45*min(1,rad));e=dry*(r.random()<.35+.3*dry);c=(g*(.060*(1-e)+.135*e),g*(.070*(1-e)+.105*e),g*(.030*(1-e)+.048*e));m.face([tuple(p-a),tuple(p+b2),tuple(p+a),tuple(p-b2)],'leaf',c)
        for i in range(26): t=r.uniform(0,6.28);h=r.uniform(.5,1.3);m.rod((0,0,-.1),(math.cos(t)*.8,math.sin(t)*.5,h),.012,'paint',(.10,.08,.06),3)
        return m.obj(kind,mats,link=False)
    clumps=r.normal(size=(26,3));clumps/=np.linalg.norm(clumps,axis=1)[:,None]
    for i in range(n):
        d=r.normal(size=3);d/=np.linalg.norm(d);q=clumps[np.argmax(clumps@d)];b=.72+.5*max(0,(q@d-.8)/.2)*.9;rad=(r.random()**.25)*b
        if kind=='cypress': h=r.random()**1.1;w=1.05*(h+.03)**.35*(1-h)**.75*(1.35);p=np.array([d[0]*w*rad,d[1]*w*rad,.6+h*10+d[2]*.3]);s=.105
        elif kind=='pine': p=np.array([d[0]*4.2,d[1]*4.2,abs(d[2])*2.1-.2*d[2]])*rad+[0,0,7.3];s=.155
        else: p=np.array([d[0]*1.5,d[1]*1.5,abs(d[2])*1.3])*rad;s=.2
        a,b2=r.normal(size=3)*s,r.normal(size=3)*s;g=.55+.75*r.random();c=(.032*g,.052*g,.022*g) if kind!='bush' else (.055*g,.065*g,.03*g)
        m.face([tuple(p-a-b2),tuple(p+a-b2),tuple(p+a+b2),tuple(p-a+b2)],'leaf',c)
    if kind=='pine':
        m.rod((0,0,-1),(.3,0,4.5),.24,'paint',srgb('#5e4636'))
        for i in range(6): a=i*1.05;m.rod((.3,0,4.3),(2.4*math.cos(a),2.4*math.sin(a),7.4),.1,'paint',srgb('#5e4636'),4)
    if kind=='cypress': m.rod((0,0,-1),(0,0,2),.14,'paint',srgb('#5e4636'))
    return m.obj(kind,mats,link=False)
def boulder(mats,seed):
    """the hull of a few points: a block with flat broken faces"""
    import bmesh
    r=np.random.default_rng(seed+50);b=bmesh.new()
    for p in r.uniform(-1,1,size=(16,3))*[.62,.5,.42]: b.verts.new(p)
    q=bmesh.ops.convex_hull(b,input=b.verts);bmesh.ops.delete(b,geom=list({v for v in q['geom_interior'] if isinstance(v,bmesh.types.BMVert)}),context='VERTS');me=bpy.data.meshes.new('stone');b.to_mesh(me);b.free()
    a=me.color_attributes.new('Col','FLOAT_COLOR','CORNER');c=np.ones((len(me.loops),4),np.float32);c[:,:3]=np.array(srgb('#81776a'))*r.uniform(.6,1.15);a.data.foreach_set('color',c.ravel());me.materials.append(mats['crag']);return bpy.data.objects.new('stone',me)
def inst(o,x,y,z,k=1,rot=None):
    q=bpy.data.objects.new(o.name,o.data);q.location=(x,y,z);q.scale=(k,k,k*R.uniform(.9,1.15));q.rotation_euler=(0,0,R.uniform(0,6.28) if rot is None else rot);bpy.context.scene.collection.objects.link(q);return q
def lamp(x,y,z,col,watts,size=.15,spot=None):
    l=bpy.data.lights.new('l','SPOT' if spot else 'POINT');l.color=col;l.energy=watts;l.shadow_soft_size=size;o=bpy.data.objects.new('lamp',l);o.location=(x,y,z)
    if spot:
        from mathutils import Vector
        l.spot_size=spot[3];l.spot_blend=.8;o.rotation_euler=(Vector(spot[:3])-Vector((x,y,z))).to_track_quat('-Z','Y').to_euler()
    bpy.context.scene.collection.objects.link(o);return o
def camera(x0,x1,y0,y1,w,height=1.):
    s=bpy.context.scene
    if s.camera: bpy.data.objects.remove(s.camera)
    c=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',c);s.collection.objects.link(o);s.camera=o
    o.location=(0,0,height);o.rotation_euler=(math.pi/2,0,0);c.sensor_fit='HORIZONTAL';c.sensor_width=36;c.lens=36/(x1-x0);c.shift_x=(x0+x1)/2/(x1-x0);c.shift_y=(y0+y1)/2/(x1-x0);c.clip_end=2e4;c.clip_start=.5
    s.render.resolution_x=int(w);s.render.resolution_y=int(round(w*(y1-y0)/(x1-x0)));s.render.resolution_percentage=100
def sun(d,col,strength,ang):
    from mathutils import Vector
    l=bpy.data.lights.new('sun','SUN');l.color=col;l.energy=strength;l.angle=ang;o=bpy.data.objects.new('sun',l);o.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler();bpy.context.scene.collection.objects.link(o)
def grey():
    """for the light response: colours become their luminance, lamps go out"""
    for m in bpy.data.materials:
        t=m.node_tree;p=t.nodes.get('Principled BSDF')
        if not p: continue
        p.inputs['Emission Strength'].default_value=0;b=p.inputs['Base Color']
        if b.links:
            f=b.links[0].from_socket;n=t.nodes.new('ShaderNodeRGBToBW');t.links.new(f,n.inputs[0]);t.links.new(n.outputs[0],b)
        else: v=b.default_value;q=.21*v[0]+.72*v[1]+.07*v[2];b.default_value=(q,q,q,1)
    for o in list(bpy.data.objects):
        if o.type=='LIGHT': bpy.data.objects.remove(o)
def _swap(f):
    """every material shows f instead of itself; returns the way back"""
    old=[]
    for m in bpy.data.materials:
        t=m.node_tree
        if not t or not t.nodes.get('Principled BSDF'): continue
        i=t.nodes['Material Output'].inputs[0];old.append((t,i.links[0].from_socket));e=t.nodes.new('ShaderNodeEmission');f(t,e);t.links.new(e.outputs[0],i)
    def undo():
        for t,s in old: t.links.new(s,t.nodes['Material Output'].inputs[0])
    return undo
def flat():
    """for the albedo: every surface shows its own colour"""
    def f(t,e):
        b=t.nodes['Principled BSDF'].inputs['Base Color']
        if b.links: t.links.new(b.links[0].from_socket,e.inputs[0])
        else: e.inputs[0].default_value=b.default_value
    return _swap(f)
def depth():
    """distance in kilometres"""
    def f(t,e):
        d=t.nodes.new('ShaderNodeCameraData');k=t.nodes.new('ShaderNodeMath');k.operation='DIVIDE';k.inputs[1].default_value=1000;t.links.new(d.outputs['View Z Depth'],k.inputs[0]);t.links.new(k.outputs[0],e.inputs[0])
    return _swap(f)
def render(name,samples,bounces=3,world=(0,0,0),clamp=6):
    import time
    s=bpy.context.scene;s.render.engine='CYCLES';c=s.cycles;c.samples=samples;c.use_denoising=bounces>0;c.denoiser='OPENIMAGEDENOISE';c.max_bounces=bounces;c.diffuse_bounces=bounces;c.glossy_bounces=2;c.sample_clamp_indirect=clamp;c.sample_clamp_direct=0;c.use_adaptive_sampling=True;c.adaptive_threshold=.02;c.use_light_tree=True
    s.render.film_transparent=True;w=s.world or bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(*world,1)
    s.render.threads_mode='FIXED';s.render.threads=4;s.view_settings.view_transform='Raw';s.render.image_settings.file_format='OPEN_EXR';s.render.image_settings.color_mode='RGBA';s.render.image_settings.color_depth='32';s.render.filepath=W+name+'.exr'
    t=time.time();bpy.ops.render.render(write_still=True);im=bpy.data.images.load(W+name+'.exr');im.colorspace_settings.name='Non-Color';a=np.empty(len(im.pixels),np.float32);im.pixels.foreach_get(a)
    a=a.reshape(im.size[1],im.size[0],4)[::-1];np.save(W+name+'.npy',a.astype(np.float16));os.remove(W+name+'.exr');bpy.data.images.remove(im);print(name,a.shape,'%.0fs'%(time.time()-t),flush=True)
def three(name,samples):
    """light from the left, the front and the right, one per colour channel"""
    grey();sun((-.80,-.45,.40),(1,0,0),math.pi,.14);sun((0,-.72,.69),(0,1,0),math.pi,.14);sun((.80,-.45,.40),(0,0,1),math.pi,.14)
    render(name,samples,2)
