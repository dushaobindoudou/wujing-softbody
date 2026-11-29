import * as THREE from 'three';

/**
 * Procedurally bakes physically-based biological skin & garment lookup textures at startup:
 *  1. Pre-Integrated Skin Subsurface Scattering LUT (256x64) integrating the 6-Gaussian
 *     Jensen/d'Eon human dermis RGB diffusion profile across (NdotL, Curvature).
 *  2. High-res seamless 512x512 Skin Microstructure Map (Voronoi dermal pores + Langer
 *     skin micro-lines -> Tangent Normal XY, Pore Cavity AO, Micro-Roughness variation).
 *  3. Seamless 512x512 Biological Dermal Tonal Variation Map (low-freq melanin variation,
 *     capillary hemoglobin warmth, natural delicate freckles/beauty spots).
 */

export interface SkinPBRTextures {
  sssLut: THREE.DataTexture;
  microMap: THREE.DataTexture;
  dermalMap: THREE.DataTexture;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 6-Gaussian Sum-of-Gaussians human skin diffusion profile (d'Eon & Luebke, GPU Gems 3)
 * Each entry: [variance, weightR, weightG, weightB]
 */
const SKIN_GAUSSIANS: ReadonlyArray<[number, number, number, number]> = [
  [0.0064, 0.233, 0.455, 0.649],
  [0.0484, 0.100, 0.336, 0.344],
  [0.1870, 0.118, 0.198, 0.000],
  [0.5670, 0.113, 0.007, 0.007],
  [1.9900, 0.358, 0.004, 0.000],
  [7.4100, 0.078, 0.000, 0.000],
];

function evalSkinDiffusion(r: number): [number, number, number] {
  let rr = 0;
  let gg = 0;
  let bb = 0;
  const r2 = r * r;
  for (let i = 0; i < SKIN_GAUSSIANS.length; i++) {
    const [v, wr, wg, wb] = SKIN_GAUSSIANS[i];
    const g = Math.exp(-r2 / (2.0 * v)) / (2.0 * Math.PI * v);
    rr += wr * g;
    gg += wg * g;
    bb += wb * g;
  }
  return [rr, gg, bb];
}

/** Eric Penner (GPU Pro 2) Pre-Integrated Ring Subsurface Scattering LUT */
function bakePreIntegratedSSSLUT(): THREE.DataTexture {
  const W = 256;
  const H = 64;
  const data = new Uint8Array(W * H * 4);

  const steps = 64;
  const dTheta = (Math.PI * 2) / steps;

  for (let y = 0; y < H; y++) {
    // Curvature = 1/radius, from almost flat (0.04) to tightly curved (1.8)
    const curvature = 0.04 + (y / (H - 1)) * 1.76;
    const radius = 1.0 / curvature;

    for (let x = 0; x < W; x++) {
      // NdotL in [-1, 1]
      const ndotl = (x / (W - 1)) * 2.0 - 1.0;
      const theta0 = Math.acos(clamp(ndotl, -1, 1));

      let numR = 0,
        numG = 0,
        numB = 0;
      let denR = 0,
        denG = 0,
        denB = 0;

      for (let s = 0; s < steps; s++) {
        const delta = -Math.PI + (s + 0.5) * dTheta;
        const dist = 2.0 * radius * Math.abs(Math.sin(delta * 0.5));
        const [dr, dg, db] = evalSkinDiffusion(dist);
        const lit = Math.max(0.0, Math.cos(theta0 + delta));

        numR += lit * dr;
        numG += lit * dg;
        numB += lit * db;
        denR += dr;
        denG += dg;
        denB += db;
      }

      const r = clamp(numR / (denR + 1e-6), 0, 1);
      const g = clamp(numG / (denG + 1e-6), 0, 1);
      const b = clamp(numB / (denB + 1e-6), 0, 1);

      const idx = (y * W + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Fast deterministic tileable hash */
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let n = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

/** Tileable smooth value noise */
function tileValueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Tileable Voronoi cellular distance (F1 and F2-F1 for authentic skin micro-mesh ridges & pores!) */
function tileWorley(u: number, v: number, freq: number, seed: number): [number, number] {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  let f1 = 10.0;
  let f2 = 10.0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const rx = dx + hash2(ix + dx, iy + dy, freq, seed) - fx;
      const ry = dy + hash2(ix + dx, iy + dy, freq, seed + 17) - fy;
      const d = Math.hypot(rx, ry);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return [f1, f2 - f1];
}

/**
 * Bakes a 512x512 seamless human skin micro-detail PBR texture:
 *   R = micro-normal X (encoded 0..255 around 128)
 *   G = micro-normal Y (encoded 0..255 around 128)
 *   B = micro-pore cavity AO (higher = open ridge, lower = pore depth)
 *   A = micro-roughness variation (organic sebum/lipid patchiness)
 *
 * Now includes a vellus hair field: fine directionless peach-fuzz striations
 * with sparse follicle bumps, so rim lighting reads as real living skin.
 */
function bakeSkinMicroMap(): THREE.DataTexture {
  const S = 512;
  const height = new Float32Array(S * S);
  const rough = new Float32Array(S * S);
  const hairDx = new Float32Array(S * S);
  const hairDy = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;

      // 1. Skin micro-sulci (Voronoi polygonal epidermal islands — cristae cutis!)
      const [f1Cell, edgeCell] = tileWorley(u, v, 36, 11);
      // Flat topped micro-plateaus with crisp thin grooves between them
      const cristae = clamp(edgeCell * 3.8, 0, 1);

      // 2. Fine hair-follicle / sebaceous pores (tiny dimples at lower density)
      const [f1Pore] = tileWorley(u, v, 24, 73);
      const poreDimple = Math.exp(-Math.pow(f1Pore / 0.16, 2)) * 0.55;

      // 3. Ultra-fine secondary micro-grain
      const micro = tileValueNoise(u, v, 96, 31) * 0.18 + tileValueNoise(u, v, 48, 53) * 0.22;

      // 4. Subtle Langer skin tension micro-striation (slightly horizontal)
      const langer = Math.sin((v * 44.0 + tileValueNoise(u, v, 12, 91) * 1.4) * Math.PI * 2) * 0.06;

      // 5. Vellus peach-fuzz field: curled striations + sparse follicle bumps
      const idx = y * S + x;
      const [f1Hair] = tileWorley(u, v, 52, 401);
      const follicle = Math.exp(-Math.pow(f1Hair / 0.14, 2)) * 0.32;
      const curlA = tileValueNoise(u, v, 7, 431) * Math.PI * 2;
      const curlB = tileValueNoise(u, v, 11, 457) * 3.0;
      const hairAmp = 0.05 + 0.03 * Math.sin(v * 90.0 + curlA);
      const hairWave = Math.sin(u * 130.0 + Math.sin(v * 55.0 + curlB) * 2.4 + curlA * 1.7);
      // Gentle downward slant like real vellus hair
      const hairH = hairAmp * hairWave * (0.55 + 0.45 * Math.sin(v * 31.0 + u * 13.0));
      // Direction derivatives for normal map
      hairDx[idx] = hairAmp * Math.cos(u * 130.0 + Math.sin(v * 55.0 + curlB) * 2.4) * 130.0 * 0.5;
      hairDy[idx] = hairAmp * Math.cos(v * 90.0 + curlA) * 90.0 * 0.4;

      height[idx] = cristae * 0.55 - poreDimple + micro + langer + hairH + follicle * 0.3;
      rough[idx] = clamp(
        0.5 +
          (tileValueNoise(u, v, 10, 101) - 0.5) * 0.34 +
          (tileValueNoise(u, v, 28, 131) - 0.5) * 0.18 +
          poreDimple * 0.28 +
          follicle * 0.12,
        0,
        1
      );
    }
  }

  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const yUp = (y + 1) % S;
    const yDn = (y - 1 + S) % S;
    for (let x = 0; x < S; x++) {
      const xRt = (x + 1) % S;
      const xLt = (x - 1 + S) % S;

      const idx = y * S + x;
      const dhdx = (height[y * S + xRt] - height[y * S + xLt]) * 2.2 + hairDx[idx] * 0.4;
      const dhdy = (height[yUp * S + x] - height[yDn * S + x]) * 2.2 + hairDy[idx] * 0.4;

      const nx = clamp(-dhdx * 0.5 + 0.5, 0, 1);
      const ny = clamp(-dhdy * 0.5 + 0.5, 0, 1);
      const cavity = clamp(0.68 + height[idx] * 0.42, 0.25, 1.0);

      const o = idx * 4;
      data[o] = Math.round(nx * 255);
      data[o + 1] = Math.round(ny * 255);
      data[o + 2] = Math.round(cavity * 255);
      data[o + 3] = Math.round(rough[idx] * 255);
    }
  }

  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bakes a 512x512 seamless biological dermal tonal map:
 *   R = low-freq melanin tonal drift (breaks up synthetic flat CG shading)
 *   G = subcutaneous hemoglobin / blood-flow warmth mottling
 *   B = delicate sparse natural freckles / micro-nevi
 *   A = subtle organic fine-texture mask
 */
function bakeDermalVariationMap(): THREE.DataTexture {
  const S = 512;
  const data = new Uint8Array(S * S * 4);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;

      // Multi-octave organic melanin variation
      const mel =
        tileValueNoise(u, v, 4, 211) * 0.50 +
        tileValueNoise(u, v, 9, 223) * 0.30 +
        tileValueNoise(u, v, 20, 239) * 0.20;

      // Subcutaneous capillary warmth mottling
      const hemo =
        tileValueNoise(u, v, 6, 251) * 0.45 +
        tileValueNoise(u, v, 15, 263) * 0.35 +
        tileValueNoise(u, v, 32, 277) * 0.20;

      // Very sparse, ultra-subtle natural freckles / tiny beauty dots
      const [f1] = tileWorley(u, v, 18, 311);
      const cellGate = tileValueNoise(u, v, 18, 331);
      const freckle = cellGate > 0.78 ? Math.exp(-Math.pow(f1 / 0.085, 2)) : 0;

      const idx = (y * S + x) * 4;
      data[idx] = Math.round(clamp(mel, 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(hemo, 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(freckle, 0, 1) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createSkinPBRTextures(): SkinPBRTextures {
  return {
    sssLut: bakePreIntegratedSSSLUT(),
    microMap: bakeSkinMicroMap(),
    dermalMap: bakeDermalVariationMap(),
  };
}
