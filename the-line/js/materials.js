// Shared material library. Surfaces are textured by position, not by uv, so any
// geometry works: each face is box-projected from render space (periods divide
// 140 m, so bays and origin shifts stay seamless), joints and grain fade out by
// pixel footprint, and slow variation is keyed to absolute X so no two bays match.
//
//   M.<name>        use on anything that does not move
//   local(M.<name>) the same surface mapped in object space, for vehicles, doors, boats
//   SURF            the GLSL helpers (lnBox, lnGrid, lnMaze, lnTex, lnTilt), for patch() fPars
import * as THREE from 'three';
import { patch } from './core/shared.js';
import { tex } from './core/assets.js';

// Linear mean colour of each albedo map. Shaders use texel / mean as detail, so
// a surface keeps the colour it was given, at any distance.
const set = (name, mean) => ({
  a: { value: tex(`textures/${name}_albedo.webp`, { srgb: true }) }, n: { value: tex(`textures/${name}_normal.webp`) }, mean });
export const T = {
  concrete: set('concrete_light', [.4315, .4103, .3928]), sand: set('desert_sand', [.4568, .3077, .1451]),
  grass: set('grass', [.126, .161, .0347]), gravel: set('gravel_light', [.3018, .2933, .2663]),
  metal: set('metal_brushed', [.2888, .2992, .3154]), timber: set('timber_deck', [.096, .0626, .0378]),
  banded: set('travertine_banded', [.3824, .3242, .2271]), cream: set('travertine_cream', [.7412, .6021, .4138]),
};
export const waterNormal = { value: tex('water/water_normal.webp') };

export const SURF = /* glsl */`
#ifndef LN_SURF
#define LN_SURF
// Box projection: uv in metres on the face's dominant plane, with its screen derivatives.
// Walls: u horizontal, v up. Floors and soffits: u = x, v = z.
void lnBox(vec3 p, out vec2 uv, out vec2 gx, out vec2 gy, out vec3 n){
  vec3 dx=dFdx(p), dy=dFdy(p); n=normalize(cross(dx,dy)+vec3(0.,1e-9,0.)); vec3 a=abs(n);
  if(a.y>max(a.x,a.z)){ uv=p.xz; gx=dx.xz; gy=dy.xz; }
  else if(a.x>a.z){ uv=p.zy; gx=dx.zy; gy=dy.zy; }
  else { uv=p.xy; gx=dx.xy; gy=dy.xy; } }
// Coverage of the lines of a grid with the given cell size and line width, filtered so it never shimmers.
float lnGrid(vec2 uv, vec2 gx, vec2 gy, vec2 cell, float w){
  vec2 f=max(abs(gx)+abs(gy),vec2(1e-5)), d=abs(fract(uv/cell-.5)-.5)*cell, W=max(vec2(w*.5),f*.6);
  vec2 c=smoothstep(W+f*.5,max(W-f*.5,0.),d)*min(vec2(1.),w/(W*2.)); return max(c.x,c.y); }
// Incised orthogonal labyrinth: every cell keeps one of its two edges.
float lnMaze(vec2 uv, vec2 gx, vec2 gy, float cell, float w, float seed){
  vec2 q=uv/cell, i=floor(q), f=fract(q); float px=(length(gx)+length(gy))/cell, s=0., W=max(w/cell*.5,px*.55), k=min(1.,w/cell*.5/W);
  float h0=lnHash(i+seed), hx=lnHash(i+vec2(1,0)+seed), hy=lnHash(i+vec2(0,1)+seed);
  float a=smoothstep(W+px*.5,max(W-px*.5,0.),f.x)*step(h0,.5), b=smoothstep(W+px*.5,max(W-px*.5,0.),f.y)*step(.5,h0);
  float c=smoothstep(W+px*.5,max(W-px*.5,0.),1.-f.x)*step(hx,.5), d=smoothstep(W+px*.5,max(W-px*.5,0.),1.-f.y)*step(.5,hy);
  return max(max(a,b),max(c,d))*k; }
vec3 lnTex(sampler2D t, vec2 uv, vec2 gx, vec2 gy, float period){ return textureGrad(t,uv/period,gx/period,gy/period).rgb; }
// Bend a view-space normal by a tangent-space one given in the box-projected frame.
vec3 lnTilt(vec3 N, vec3 eye, vec2 gx, vec2 gy, vec3 t){
  vec3 q0=dFdx(eye), q1=dFdy(eye), a=cross(q1,N), b=cross(N,q0), T=a*gx.x+b*gy.x, B=a*gx.y+b*gy.y;
  float d=max(dot(T,T),dot(B,B)); return d<=0.?N:normalize((T*t.x+B*t.y)*inversesqrt(d)+N*t.z); }
#endif
`;
const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;
const registry = new Map();

/**
 * A textured surface. o: { color, roughness, metalness, ... } for MeshStandardMaterial;
 * s: { map, period, amt (albedo detail), bump, code (GLSL) }. In code: col, rg, mt may be edited;
 * tn (tangent normal) too; available: uv, gx, gy, wn (face normal), P (position), W (absolute position),
 * far (0 near .. 1 where detail is gone), foot (metres per pixel), macro (slow noise 0..1), vert (1 on walls).
 */
export function surface(key, o, s = {}) {
  const make = local => {
    const m = new THREE.MeshStandardMaterial(o); m.shadowSide = THREE.DoubleSide; m.name = key + (local ? ':local' : '');
    return patch(m, 'surf:' + key + (local ? ':local' : ''), {
      uniforms: s.map ? { tA: s.map.a, tN: s.map.n, ...s.uniforms } : { ...s.uniforms },
      vPars: local ? 'varying vec3 vLP;' : '', vertex: local ? 'vLP=transformed;' : '',
      fPars: (local ? 'varying vec3 vLP;\n' : '') + (s.map ? 'uniform sampler2D tA,tN;\n' : '') + SURF + (s.pars || ''),
      color: /* glsl */`
        vec2 uv,gx,gy; vec3 wn, P=${local ? 'vLP' : 'vWP'}, W=P+vec3(${local ? '0.' : 'uOriginX'},0.,0.); lnBox(P,uv,gx,gy,wn);
        float foot=length(gx)+length(gy), far=smoothstep(.04,.5,foot), vert=1.-smoothstep(.5,.8,abs(wn.y));
        float along=vert>.5?(abs(wn.x)>abs(wn.z)?W.z:W.x):W.x;
        float macro=.65*lnNoise(vec2(along,vert>.5?W.y:W.z)*.043)+.35*lnNoise(vec2(along,vert>.5?W.y:W.z)*.31+7.);
        float rg=roughness, mt=metalness; vec3 col=diffuseColor.rgb, tn=vec3(0.,0.,1.);
        ${s.map ? `{ float P0=${(s.period || 5).toFixed(3)}; vec3 r=lnTex(tA,uv,gx,gy,P0)/${v3(s.map.mean)};
          col*=mix(vec3(1.),r,${(s.amt ?? 1).toFixed(3)}*(1.-.75*far));
          ${s.bump === 0 ? '' : `if(far<.99){ tn=lnTex(tN,uv,gx,gy,P0)*2.-1.; tn.xy*=${(s.bump ?? 1).toFixed(3)}*(1.-far); tn=normalize(tn); }`} }` : ''}
        ${s.code || ''}
        diffuseColor.rgb=max(col,0.);`,
      rough: 'roughnessFactor=clamp(rg,.03,1.); metalnessFactor=mt;',
      normal: s.map && s.bump !== 0 || s.tilt ? 'normal=lnTilt(normal,-vViewPosition,gx,gy,normalize(tn));' : '',
      emissive: s.emissive, final: s.final,
    });
  };
  const m = make(false); registry.set(m, { make, twin: null }); return m;
}
/** The same material mapped in object space: use it on anything that moves or rotates. */
export function local(m) { const r = registry.get(m); if (!r) return m; return r.twin ??= r.make(true); }

// Rain and dust marks: thin vertical runs on walls, blotches on floors
const STAIN = amt => `{ float run=lnNoise(vec2(along*2.3,W.y*.045))*lnNoise(vec2(along*.37+3.,W.y*.02)); run=smoothstep(.18,.62,run)*vert;
  col*=1.-${amt.toFixed(2)}*(run*.8+(macro-.5)*.9); rg+=.06*(macro-.5); }`;
// Rectangular panels: a joint, a small tone shift and (for smooth ones) a slight tilt per panel
const PANEL = (w, h, joint, tone, tilt = 0) => `{ vec2 cell=vec2(${w.toFixed(3)},${h.toFixed(3)}); vec2 id=floor(vec2(along,uv.y)/cell); float h1=lnHash(id), h2=lnHash(id+41.);
  col*=1.+${tone.toFixed(3)}*(h1-.5)*2.; rg+=(h2-.5)*.08; ${tilt ? `tn.xy+=(vec2(h1,h2)-.5)*${tilt.toFixed(4)};` : ''}
  float j=lnGrid(uv,gx,gy,cell,${joint.toFixed(3)}); col*=1.-.62*j; rg=mix(rg,.9,j); mt*=1.-.6*j; }`;

const glass = (key, o, a0, a1) => patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }), key, {
  normal: `float gf=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),5.); diffuseColor.a=mix(${a0},${a1},gf);` });

// Names below are a contract: improve how they look, never rename or remove.
export const M = {
  // cores, deck structure: board-marked formwork with tie holes
  concrete: surface('concrete', { color: 0xb9b2a6, roughness: .86 }, { map: T.concrete, period: 5, amt: 1.15, bump: .8, code: STAIN(.24) + PANEL(3.5, 2.5, .014, .035) + /* glsl */`
    if(far<.98){ vec2 q=abs(fract(uv/vec2(3.5,2.5))-.5)*vec2(3.5,2.5)-vec2(1.05,.72); float d=length(q); col*=1.-.5*smoothstep(.022+foot,.012,d)*(1.-far)*vert; }` }),
  // warm masses, fascias: pigmented precast, faintly ribbed
  sandConcrete: surface('sandConcrete', { color: 0xc9b08e, roughness: .8 }, { map: T.concrete, period: 7, amt: 1.1, bump: .7, code: STAIN(.18) + PANEL(2.8, 5, .016, .05) + /* glsl */`
    col*=mix(vec3(1.),vec3(1.05,1.,.93),macro);` }),
  // white glass-reinforced concrete facades
  whitePanel: surface('whitePanel', { color: 0xe6e2da, roughness: .52 }, { map: T.concrete, period: 5, amt: .45, bump: .1, code: STAIN(.09) + PANEL(3.5, 4, .018, .035, .008) }),
  // boulevards: long stone flags in running bond, each with its own tone and cut
  paving: surface('paving', { color: 0xcfc3b0, roughness: .62 }, { map: T.gravel, period: 2.8, amt: .22, bump: .22, uniforms: { tC: T.banded.a }, pars: 'uniform sampler2D tC;', code: /* glsl */`
    { float rowH=.5, row=floor(uv.y/rowH), sh=lnHash(vec2(mod(row,280.),3.)); float len=sh<.4?1.:sh<.75?.7:1.4;
      float uu=uv.x+floor(sh*13.)*.1; vec2 cell=vec2(len,rowH), id=vec2(floor((uu+${'uOriginX'})/len),row); float h1=lnHash(id), h2=lnHash(id+19.);
      vec3 st=lnTex(tC,uv.yx+vec2(h1,h2)*5.,gx.yx,gy.yx,4.)/${v3(T.banded.mean)};
      col*=mix(vec3(1.),st,.38*(1.-.6*far))*(1.+(h1-.5)*.24*(1.-.5*far)); col=mix(col,col*vec3(1.04,.97,.88),h2);
      rg+=(h2-.5)*.2-.06*macro;
      float j=lnGrid(vec2(uu,uv.y),gx,gy,cell,.011); col*=1.-.55*j; rg=mix(rg,.95,j);
      vec2 e=(fract(vec2(uu,uv.y)/cell)-.5)*2.; vec2 b=smoothstep(1.-.03/cell,vec2(1.),abs(e))*sign(e); tn.xy+=b*.35*(1.-smoothstep(.002,.02,foot));
      tn.xy+=(vec2(h1,h2)-.5)*.012; col*=.93+.14*macro; }` }),
  // soffits, decking, benches
  timber: surface('timber', { color: 0xad8560, roughness: .58 }, { map: T.timber, period: 2.5, amt: .8, bump: .9, code: /* glsl */`
    { float pl=floor(uv.y/.1471), h=lnHash(vec2(pl,floor(along/3.5+lnHash(vec2(pl,9.))))); col*=(.84+.32*h)*mix(vec3(1.),vec3(1.06,.97,.86),macro); rg+=(h-.5)*.14; }` }),
  // weathered copper-brown panels
  bronze: surface('bronze', { color: 0x90694a, roughness: .4, metalness: .85 }, { map: T.metal, period: 1.4, amt: .9, bump: .5, code: /* glsl */`
    { float p=lnFbm(vec2(along*.55,(vert>.5?W.y:W.z)*.32)); float o=smoothstep(.38,.68,p); col=mix(col,vec3(.115,.062,.036),o*.62); col=mix(col,vec3(.16,.21,.18),smoothstep(.66,.8,p)*.25);
      rg+=.22*o; mt-=.35*o; }` + PANEL(1.4, 2.8, .012, .09, .02) }),
  metalDark: surface('metalDark', { color: 0x3a3b3d, roughness: .42, metalness: .8 }, { map: T.metal, period: 1, amt: 1, bump: .5, code: 'col*=.9+.2*macro; rg+=.1*(macro-.5);' }),
  metalLight: surface('metalLight', { color: 0xb4b9be, roughness: .32, metalness: .95 }, { map: T.metal, period: 1, amt: 1.1, bump: .4, code: 'col*=.94+.12*macro; rg+=.1*(macro-.5);' }),
  soil: surface('soil', { color: 0x4a3a2a, roughness: 1 }, { map: T.gravel, period: 2, amt: 1, bump: 1.2, code: 'col*=.75+.5*macro;' }),
  lawn: surface('lawn', { color: 0x5b6b3f, roughness: .95 }, { map: T.grass, period: 2.8, amt: .95, bump: 1, code: /* glsl */`
    { float wear=lnFbm(W.xz*.21+3.), tuft=lnNoise(W.xz*1.7+11.); col*=mix(vec3(.62,.76,.62),vec3(1.24,1.13,.95),smoothstep(.2,.75,.55*macro+.45*wear))*(.84+.32*tuft*(1.-.7*far)); }` }),
  glassRail: glass('glassRail', { color: 0xbfd4d2, roughness: .05 }, .08, .85),
  glassClear: glass('glassClear', { color: 0x9fb8ba, roughness: .04 }, .14, .92),       // cabins, shopfronts
  // light fittings, on whenever it is dark there
  lamp: patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), 'lamp', { emissive: 'totalEmissiveRadiance = vec3(1.,.70,.40)*(.12+lnArt(vWP)*7.);' }),
  // stream, pools, harbour (flat, y-up)
  water: patch(new THREE.MeshStandardMaterial({ color: 0x0b3b44, roughness: .05, metalness: 0 }), 'water', {
    uniforms: { tW: waterNormal, tBed: T.gravel.a }, fPars: 'uniform sampler2D tW,tBed; vec2 wS;\n#define WN(u) (texture2D(tW,u).xy*2.-1.)',
    color: /* glsl */`
      { vec2 q=vWP.xz; float D=distance(cameraPosition,vWP), k=1./(1.+D*.012); vec3 V=normalize(cameraPosition-vWP);
        wS=WN(q/14.+uTime*vec2(.011,.004))*.55+WN(q.yx/7.-uTime*vec2(.006,.013))*.5+WN(q/2.8+uTime*vec2(.031,-.017))*.45*k+WN(q.yx/1.+uTime*vec2(-.05,.03))*.25*k*k;
        wS*=.10*mix(1.,.45,smoothstep(20.,300.,D))*(.6+.8*lnNoise((q+vec2(uOriginX,0.))*.05-uTime*.05));
        // clear at your feet, deep blue-green further out: the path through the water lengthens at a slant
        float path=1.1/max(V.y,.08); vec2 rf=-V.xz/max(V.y,.2)*.35+wS*2.; vec3 bed=texture2D(tBed,(q+rf)/2.).rgb*vec3(.8,.85,.75);
        vec3 tr=exp(-path*vec3(1.25,.42,.36)); diffuseColor.rgb=mix(vec3(.010,.062,.070),bed,tr); }`,
    rough: 'roughnessFactor=.045+.10*smoothstep(10.,400.,distance(cameraPosition,vWP));',
    normal: 'normal=normalize((viewMatrix*vec4(normalize(vec3(-wS.x,1.,-wS.y)),0.)).xyz)*(gl_FrontFacing?1.:-1.);' }),

  // Further surfaces from the reference renderings. All optional.
  /** pale, slightly blued steel cuboids with incised labyrinth joints */
  steel: surface('steel', { color: 0xaeb9c4, roughness: .36, metalness: .72 }, { map: T.metal, period: 1.4, amt: .8, bump: .35, code: /* glsl */`
    { vec2 pc=vec2(5.6,7.), id=floor(vec2(along,uv.y)/pc); float h=lnHash(id), h2=lnHash(id+5.); col*=(.82+.3*h)*mix(vec3(1.),vec3(.86,.95,1.08),h2*.7);
      float c=h2<.33?.7:h2<.62?1.4:.35; float g=h<.8?lnMaze(uv,gx,gy,c,.035,floor(h*40.)):0.; g=max(g,lnGrid(uv,gx,gy,pc,.05));
      col*=1.-.72*g; rg=mix(rg+.16*(h-.5)+.08*(macro-.5),.8,g); mt*=1.-.7*g; tn.xy+=(vec2(h,h2)-.5)*.02; }` }),
  /** big rust-brown sheets, stained */
  copper: surface('copper', { color: 0x805c45, roughness: .5, metalness: .6 }, { map: T.metal, period: 2, amt: .7, bump: .4, code: /* glsl */`
    { float p=lnFbm(vec2(along*.35,(vert>.5?W.y:W.z)*.16)); col=mix(col,vec3(.09,.052,.034),smoothstep(.4,.7,p)*.7); col*=1.+.5*smoothstep(.5,.2,p); rg+=.25*p; mt-=.3*p; }` + PANEL(3.5, 5, .02, .1, .02) }),
  /** terracotta-warm timber soffits, slatted */
  soffit: surface('soffit', { color: 0x9a6b4a, roughness: .6 }, { map: T.timber, period: 2.5, amt: .55, bump: .6, code: /* glsl */`
    { float s=abs(fract(uv.y/.2)-.5)*.2, f=abs(gx.y)+abs(gy.y)+1e-4; float gap=smoothstep(.018+f,.018-f*.5,s)*min(1.,.036/max(f,.036)); col*=1.-.75*gap; col*=.85+.3*macro; }` }),
  /** banded travertine slabs */
  stone: surface('stone', { color: 0xd2c4a8, roughness: .5 }, { map: T.cream, period: 5, amt: .9, bump: 0, code: STAIN(.14) + PANEL(1.4, .7, .008, .07) }),
  /** dark bronze-tinted glass skin with fine mullions */
  glassDark: surface('glassDark', { color: 0x17130f, roughness: .07, metalness: .35 }, { tilt: true, code: /* glsl */`
    { vec2 pc=vec2(1.4,3.5), id=floor(vec2(along,uv.y)/pc); float h=lnHash(id); tn.xy+=(vec2(h,lnHash(id+3.))-.5)*.014; float g=lnGrid(uv,gx,gy,pc,.05);
      col=mix(col*(.7+.6*h),vec3(.10,.075,.05),g); rg=mix(rg,.45,g); mt=mix(mt,.8,g); }` }),
  gravel: surface('gravel', { color: 0xb3a68f, roughness: .95 }, { map: T.gravel, period: 2, amt: 1, bump: 1.1, code: 'col*=.85+.3*macro;' }),
  sand: surface('sand', { color: 0xc4a37a, roughness: .95 }, { map: T.sand, period: 3.5, amt: .9, bump: 1, code: 'col*=.85+.3*macro;' }),
};
