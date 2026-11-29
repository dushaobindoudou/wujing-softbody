import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { SkinToneId } from '../types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface RealAnatomyAssets {
  geometry: THREE.BufferGeometry;
  skinMaps: Record<SkinToneId, THREE.Texture>;
  dermisField: THREE.Texture;
  skinGrain: THREE.Texture;
  skinPhoto: THREE.Texture;
  studioEnvSoft: THREE.DataTexture;
  studioEnvDiffuse: THREE.DataTexture;
}

/**
 * Downsamples & multi-pass Gaussian blurs the real Poly Haven Studio HDRI into silky,
 * artifact-free equirectangular Softbox Specular & Diffuse Irradiance maps (zero sharp lamp mirror dots!).
 */
function buildConvolvedHDRI(
  srcTex: THREE.DataTexture,
  outW: number,
  outH: number,
  blurPasses: number,
  hdrClamp: number
): THREE.DataTexture {
  const srcW = srcTex.image.width as number;
  const srcH = srcTex.image.height as number;
  const srcData = srcTex.image.data as Float32Array | Uint16Array;
  const isHalf = srcData instanceof Uint16Array;

  const halfToFloat = (h: number): number => {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7c00) >> 10;
    const f = h & 0x03ff;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? 0 : (s ? -1 : 1) * 65504;
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
  };

  let cur = new Float32Array(outW * outH * 4);
  let tmp = new Float32Array(outW * outH * 4);

  // Box-filter downsample from 1024x512 HDRI into outW x outH
  const stepX = srcW / outW;
  const stepY = srcH / outH;
  for (let y = 0; y < outH; y++) {
    const sy0 = Math.floor(y * stepY);
    const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * stepY));
    for (let x = 0; x < outW; x++) {
      const sx0 = Math.floor(x * stepX);
      const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * stepX));
      let r = 0, g = 0, b = 0, n = 0;
      for (let sy = sy0; sy < sy1; sy += 2) {
        for (let sx = sx0; sx < sx1; sx += 2) {
          const si = (sy * srcW + sx) * 4;
          const rv = isHalf ? halfToFloat(srcData[si]) : srcData[si];
          const gv = isHalf ? halfToFloat(srcData[si + 1]) : srcData[si + 1];
          const bv = isHalf ? halfToFloat(srcData[si + 2]) : srcData[si + 2];
          r += Math.min(hdrClamp, Math.max(0, rv));
          g += Math.min(hdrClamp, Math.max(0, gv));
          b += Math.min(hdrClamp, Math.max(0, bv));
          n++;
        }
      }
      const di = (y * outW + x) * 4;
      const inv = 1 / Math.max(1, n);
      cur[di] = r * inv;
      cur[di + 1] = g * inv;
      cur[di + 2] = b * inv;
      cur[di + 3] = 1.0;
    }
  }

  // Separable spherical-wrapping Gaussian blur passes (3-tap binomial iterated -> silky smooth Gaussian!)
  for (let pass = 0; pass < blurPasses; pass++) {
    // Horizontal pass (wraps seamlessly around 360°)
    for (let y = 0; y < outH; y++) {
      const row = y * outW;
      for (let x = 0; x < outW; x++) {
        const xm = (x - 1 + outW) % outW;
        const xp = (x + 1) % outW;
        const i0 = (row + xm) * 4;
        const i1 = (row + x) * 4;
        const i2 = (row + xp) * 4;
        for (let c = 0; c < 3; c++) {
          tmp[i1 + c] = cur[i0 + c] * 0.25 + cur[i1 + c] * 0.5 + cur[i2 + c] * 0.25;
        }
        tmp[i1 + 3] = 1.0;
      }
    }
    // Vertical pass (clamps poles)
    for (let y = 0; y < outH; y++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(outH - 1, y + 1);
      for (let x = 0; x < outW; x++) {
        const i0 = (ym * outW + x) * 4;
        const i1 = (y * outW + x) * 4;
        const i2 = (yp * outW + x) * 4;
        for (let c = 0; c < 3; c++) {
          cur[i1 + c] = tmp[i0 + c] * 0.25 + tmp[i1 + c] * 0.5 + tmp[i2 + c] * 0.25;
        }
        cur[i1 + 3] = 1.0;
      }
    }
  }

  // Encode softly into RGBA UnsignedByteTexture with 2.0 HDR headroom so LinearFilter is 100% GPU universal!
  const bytes = new Uint8Array(outW * outH * 4);
  for (let i = 0; i < outW * outH * 4; i += 4) {
    bytes[i] = Math.min(255, Math.round((cur[i] / 2.2) * 255));
    bytes[i + 1] = Math.min(255, Math.round((cur[i + 1] / 2.2) * 255));
    bytes[i + 2] = Math.min(255, Math.round((cur[i + 2] / 2.2) * 255));
    bytes[i + 3] = 255;
  }

  const outTex = new THREE.DataTexture(bytes, outW, outH, THREE.RGBAFormat, THREE.UnsignedByteType);
  outTex.minFilter = THREE.LinearFilter;
  outTex.magFilter = THREE.LinearFilter;
  outTex.wrapS = THREE.RepeatWrapping;
  outTex.wrapT = THREE.ClampToEdgeWrapping;
  outTex.needsUpdate = true;
  return outTex;
}

/**
 * Loads the real CC0 MakeHuman female anatomical GLB (with Catmull-Clark Level-2 topology
 * and 4 real female buttock morph targets: heart, round, square, athletic), the 3 real
 * 2048x2048 photographed female skin diffuse maps, and the real Poly Haven CC0 Studio HDRI.
 */
export async function loadRealAnatomyAssets(): Promise<RealAnatomyAssets> {
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const rgbeLoader = new RGBELoader();

  const loadTex = (url: string, repeat = false): Promise<THREE.Texture> =>
    new Promise((resolve, reject) => {
      texLoader.load(
        url,
        (tex) => {
          // glTF UVs use top-left origin -> flipY must be false!
          tex.flipY = false;
          tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = 8;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject
      );
    });

  const [gltf, skinAsian, skinCaucasian, skinBlack, studioHdri, dermisField, skinGrain, skinPhoto] =
    await Promise.all([
      gltfLoader.loadAsync('./models/female_anatomy.glb'),
      loadTex('./textures/skin_asian.jpg'),
      loadTex('./textures/skin_caucasian.jpg'),
      loadTex('./textures/skin_black.jpg'),
      rgbeLoader.loadAsync('./env/studio_small_09_1k.hdr'),
      loadTex('./textures/dermis_field.jpg', true),
      loadTex('./textures/skin_grain.png', true),
      loadTex('./textures/skin_photo.png', true),
    ]);

  // Pre-convolve the real Poly Haven Studio HDRI into silky Softbox Specular & Diffuse Irradiance maps
  const studioEnvSoft = buildConvolvedHDRI(studioHdri, 128, 64, 14, 3.2);
  const studioEnvDiffuse = buildConvolvedHDRI(studioHdri, 64, 32, 32, 2.4);
  studioHdri.dispose();

  let sourceMesh: THREE.Mesh | null = null;
  gltf.scene.traverse((obj) => {
    if (!sourceMesh && obj instanceof THREE.Mesh) {
      sourceMesh = obj;
    }
  });
  if (!sourceMesh) {
    throw new Error('female_anatomy.glb did not contain a mesh');
  }

  const geometry = (sourceMesh as THREE.Mesh).geometry.clone();
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const count = posAttr.count;

  // Build custom physics attributes:
  //   aSimUv: posterior projection UV for 72x72 elastic wave PDE & 256x256 erythema handprints
  //   aSoftness: (x: compliance, y: left cheek weight, z: right cheek weight, w: posterior mask)
  const simUvArr = new Float32Array(count * 2);
  const softnessArr = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);

    const simU = clamp(0.5 + x / 2.04, 0.01, 0.99);
    const simV = clamp((y + 1.25) / 2.30, 0.01, 0.99);
    simUvArr[i * 2] = simU;
    simUvArr[i * 2 + 1] = simV;

    // Anchor smoothly near top/bottom off-screen boundaries so waves never tear boundaries
    const rimAnchor = smoothstep(1.55, 0.88, y) * smoothstep(-2.05, -1.25, y);
    const postWeight = smoothstep(-0.18, 0.22, z);

    // Real female gluteal domes centered around (x = +-0.42, y = -0.02)
    const leftDist = Math.hypot((x + 0.42) / 0.56, (y + 0.02) / 0.56);
    const rightDist = Math.hypot((x - 0.42) / 0.56, (y + 0.02) / 0.56);
    const leftCheek = Math.exp(-leftDist * leftDist * 1.12) * postWeight * rimAnchor;
    const rightCheek = Math.exp(-rightDist * rightDist * 1.12) * postWeight * rimAnchor;

    // Upper posterior thigh compliance so shockwaves ripple gracefully into hamstrings!
    const thighSoft =
      smoothstep(-1.15, -0.32, y) *
      smoothstep(0.52, 0.02, y) *
      postWeight *
      rimAnchor *
      0.52;

    const totalSoft = clamp(Math.max(leftCheek + rightCheek, thighSoft), 0, 1);

    softnessArr[i * 4] = totalSoft;
    softnessArr[i * 4 + 1] = leftCheek;
    softnessArr[i * 4 + 2] = rightCheek;
    softnessArr[i * 4 + 3] = postWeight;
  }

  geometry.setAttribute('aSimUv', new THREE.BufferAttribute(simUvArr, 2));
  geometry.setAttribute('aSoftness', new THREE.BufferAttribute(softnessArr, 4));

  // Extract the 3 GLB morph targets ('round', 'square', 'athletic') as explicit vertex delta attributes
  // so our custom GPU soft-body shader smoothly blends between all 4 real female buttock shapes!
  const dict = (sourceMesh as THREE.Mesh).morphTargetDictionary ?? {};
  const morphPositions = geometry.morphAttributes.position as THREE.BufferAttribute[] | undefined;

  const extractDeltaAttr = (name: string): THREE.BufferAttribute => {
    const out = new Float32Array(count * 3);
    const idx = dict[name];
    if (morphPositions && idx !== undefined && morphPositions[idx]) {
      const mAttr = morphPositions[idx];
      // GLTFLoader stores morph target positions as absolute positions when morphTargetsRelative is false,
      // or deltas when morphTargetsRelative is true! Handle both cleanly:
      const isRel = geometry.morphTargetsRelative;
      for (let i = 0; i < count; i++) {
        out[i * 3] = isRel ? mAttr.getX(i) : mAttr.getX(i) - posAttr.getX(i);
        out[i * 3 + 1] = isRel ? mAttr.getY(i) : mAttr.getY(i) - posAttr.getY(i);
        out[i * 3 + 2] = isRel ? mAttr.getZ(i) : mAttr.getZ(i) - posAttr.getZ(i);
      }
    }
    return new THREE.BufferAttribute(out, 3);
  };

  geometry.setAttribute('aMorphRound', extractDeltaAttr('round'));
  geometry.setAttribute('aMorphSquare', extractDeltaAttr('square'));
  geometry.setAttribute('aMorphAthletic', extractDeltaAttr('athletic'));
  geometry.computeBoundingSphere();

  return {
    geometry,
    skinMaps: {
      asian: skinAsian,
      caucasian: skinCaucasian,
      black: skinBlack,
    },
    dermisField,
    skinGrain,
    skinPhoto,
    studioEnvSoft,
    studioEnvDiffuse,
  };
}
