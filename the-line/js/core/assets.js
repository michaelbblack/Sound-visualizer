// Texture and model loading. Everything resolves relative to the-line/assets/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const base = new URL('../../assets/', import.meta.url).href, tl = new THREE.TextureLoader(), gl = new GLTFLoader(), pending = new Set();
// Pictures inside a .glb are read through <img>: where the page's host forbids fetching blob: addresses, the default loader gets nothing.
gl.register(p => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'line-img' }; });
const track = p => { pending.add(p); const f = () => pending.delete(p); p.then(f, f); return p; };
const textures = new Map(), models = new Map();
/** Returns a texture at once; the image arrives later. The same file is shared by every caller, so never change the result. */
export function tex(path, { srgb = false, repeat = true, aniso = 8 } = {}) {
  const key = path + '|' + srgb + '|' + repeat, had = textures.get(key); if (had) { had.anisotropy = Math.max(had.anisotropy, aniso); return had; }
  let done; track(new Promise(r => { done = r; }));
  const t = tl.load(base + path, done, undefined, e => { console.error('texture', path); done(); });
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; textures.set(key, t); return t;
}
export const glb = path => { if (!models.has(path)) models.set(path, track(gl.loadAsync(base + path))); return models.get(path); };
export const idle = async () => { while (pending.size) await Promise.all([...pending].map(p => p.catch(() => {}))); };
