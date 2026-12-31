// Mangrove and acacia thickets beyond the canal banks: one low canopy surface, broken into
// groves with clearings between them. The crowns are drawn by the shader.
import * as THREE from 'three';
import { patch } from '../core/shared.js';
import { hash } from '../core/rng.js';
import { BASIN, PORTAL_HAZE } from './marina-water.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const h1 = (i, j) => (hash(i, j, 515) & 0xffff) / 65535;
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j), a = h1(i, j), b = h1(i + 1, j), c = h1(i, j + 1), d = h1(i + 1, j + 1); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };

export const groveMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), 'marina-grove', {
  vPars: 'varying float vD;', vertex: 'vD=uv.x;',
  fPars: /* glsl */`varying float vD; vec3 gvN; float gvC;
    // nearest crown: xy offset from its middle in radii, z a random number
    vec3 crown(vec2 p){ vec2 c=floor(p), f=p-c; vec3 r=vec3(9.); float m=9.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j), id=c+g; float a=lnHash(id), b=lnHash(id+37.); vec2 o=g+.25+.5*vec2(a,b)-f; float k=dot(o,o)/(.35+.75*b); if(k<m){ m=k; r=vec3(-o,fract(a*7.+b*3.)); } } return r; }
    ${PORTAL_HAZE}`,
  color: /* glsl */`{ vec2 A=vWP.xz+vec2(uOriginX,0.); float fp=max(length(dFdx(A)),length(dFdy(A)));
    vec3 c1=crown(A/7.5), c2=crown(A/2.6+c1.z*9.); float r1=dot(c1.xy,c1.xy), r2=dot(c2.xy,c2.xy), fine=smoothstep(3.,.5,fp);
    // open thicket at the edges: single bushes on bare ground
    if(vD<.42 && r1*1.9>vD*2.4+.12*c1.z) discard;
    gvN=vec3(c1.x,0.,c1.y)*1.5+vec3(c2.x,0.,c2.y)*1.1*fine; gvC=smoothstep(.62,.05,r1)*mix(1.,smoothstep(.7,.05,r2),.55*fine);
    float big=lnNoise(A/46.), leaf=lnNoise(A*3.1); vec3 g=mix(vec3(.040,.062,.022),vec3(.088,.108,.036),c1.z); g=mix(g,vec3(.13,.115,.045),smoothstep(.55,.9,big)*.55);
    diffuseColor.rgb=g*(.30+1.05*gvC)*mix(1.,.65+.7*leaf,smoothstep(.6,.1,fp)); }`,
  normal: 'normal=normalize(normal+(viewMatrix*vec4(gvN,0.)).xyz);',
});

/** Returns meshes in absolute X. Density falls to nothing over the last 60 m and more towards the open desert. */
export function thickets(xWest) {
  const out = [], C = 9;
  for (const s of [-1, 1]) for (const [xa, xb, za, zb] of [[xWest + 30, -1700, 82, 640], [-1700, BASIN.x0 - 20, 82, 640], [BASIN.x0 - 20, -84, BASIN.z + 18, 640]]) {
    const nx = Math.ceil((xb - xa) / C), nz = Math.ceil((zb - za) / C), P = [], U = [], I = [], D = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const X = xa + (xb - xa) * i / nx, z = za + (zb - za) * j / nz, q = s * 700, n = noise(X / 150, (z + q) / 62) * .62 + noise(X / 44 + 9, (z + q) / 30) * .38;
      const edge = Math.min(ss(xa, xa + 60, X), ss(xb, xb - 60, X) + (xb > -1000 ? 0 : 1), ss(zb, zb - 230, z)), d = ss(.30, .62, n + .13 * (1 - ss(82, 260, z)) - .34 * (1 - edge)) * (j && i && i < nx && j < nz ? 1 : .15);
      P.push(X, -.75 + Math.sqrt(d) * (3.6 + 4.6 * noise(X / 17, (z + q) / 17)), s * z); U.push(d, 0); D.push(d);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; if (Math.max(D[a], D[b], D[c], D[e]) < .05) continue; s > 0 ? I.push(a, c, b, b, c, e) : I.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); out.push({ geometry: g, material: groveMat, cast: false });
  }
  return out;
}
