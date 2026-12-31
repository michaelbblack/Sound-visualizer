// Texture and model loading. Everything resolves relative to the-line/assets/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const base = new URL('../../assets/', import.meta.url).href, tl = new THREE.TextureLoader(), gl = new GLTFLoader(), pending = new Set();
const track = p => { pending.add(p); const f = () => pending.delete(p); p.then(f, f); return p; };
/** Returns a texture at once; the image arrives later. */
export function tex(path, { srgb = false, repeat = true, aniso = 8 } = {}) {
  let done; track(new Promise(r => { done = r; }));
  const t = tl.load(base + path, done, undefined, e => { console.error('texture', path); done(); });
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}
export const glb = path => track(gl.loadAsync(base + path));
export const idle = async () => { while (pending.size) await Promise.all([...pending].map(p => p.catch(() => {}))); };
