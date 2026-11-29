import * as THREE from 'three';

/**
 * Procedurally baked photorealistic fabric/garment texture atlas.
 *
 * Reuses & extends the textile-tile generators from the local "织物实验室"
 * reference project (fishnet / chantilly lace / tartan twill / brushed wool),
 * plus new garment-specific tiles:
 *   - nylonKnit : micro plain-weave nylon (sheer stockings 8D..80D)
 *   - satin     : 2/1 twill silk charmeuse (wine silk bikini)
 *   - cotton    : 2/2 twill matte combed cotton (cheeky brief)
 *   - modal     : jersey loop knit (athletic boyshort)
 *   - fishnet   : locked-junction diamond mesh with twisted yarn pairs
 *   - lace      : dark chantilly floral lace (thong / stocking cuff)
 *   - laceLight : ivory chantilly lace (white stockings / white lace)
 *
 * All tiles are seamless, RepeatWrapping, mipmapped and anisotropic —
 * the same "fabric space" technique as the reference project, so garments
 * read as real woven textiles instead of shader math.
 */

export interface FabricTextures {
  nylonKnit: THREE.CanvasTexture;
  satin: THREE.CanvasTexture;
  cotton: THREE.CanvasTexture;
  modal: THREE.CanvasTexture;
  fishnet: THREE.CanvasTexture;
  lace: THREE.CanvasTexture;
  laceLight: THREE.CanvasTexture;
}

interface TileCtx {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  size: number;
}

function tile(size: number): TileCtx {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return { canvas, ctx, size };
}

function toTexture(t: TileCtx, maxAniso: number, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(t.canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function stroke(ctx: CanvasRenderingContext2D, path: Path2D, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(path);
}

/** --- filament_local: locked-junction fishnet mesh (twisted yarn pairs) --- */
function bakeFishnet(maxAniso: number): THREE.CanvasTexture {
  const { ctx } = tile(256);
  const size = 256;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);

  const net = (step: number, width: number, coarse: boolean) => {
    for (const slope of [-1, 1]) {
      const lines = new Path2D();
      for (let k = -size * 2; k <= size * 2; k += step) {
        lines.moveTo(k, 0);
        lines.lineTo(k + slope * size, size);
      }
      stroke(ctx, lines, coarse ? '#b6b6b6' : '#6b6b6b', width);
      stroke(ctx, lines, coarse ? '#ffffff' : '#a1a1a1', width * 0.45);
    }
  };
  net(256, 18, true);
  // Locked junctions + twisted pairs keep each opening legible at high zoom.
  for (const [x, y] of [
    [0, 0],
    [256, 0],
    [128, 128],
    [0, 256],
    [256, 256],
  ]) {
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.ellipse(x, y, 10, 16, -0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso);
}

/** --- Dense French Chantilly floral lace (fine bobbinet tulle + baroque rose filigree) --- */
function bakeLace(maxAniso: number, _light: boolean): THREE.CanvasTexture {
  // Always bake coverage/embroidery height mask in unified bright-on-black space:
  //   0.00 = open skin hole
  //   0.34 = delicate fine bobbinet tulle net
  //   0.72..1.00 = raised embroidered floral filigree & scalloped vines
  const size = 512;
  const { ctx } = tile(size);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // 1. Fine French bobbinet tulle micro-mesh (dense crisp net so sheer areas look like real lace tulle!)
  const net = (step: number, width: number) => {
    for (const slope of [-1, 1]) {
      const lines = new Path2D();
      for (let k = -size * 2; k <= size * 2; k += step) {
        lines.moveTo(k, 0);
        lines.lineTo(k + slope * size, size);
      }
      stroke(ctx, lines, '#545454', width);
      stroke(ctx, lines, '#8a8a8a', width * 0.42);
    }
  };
  net(16, 1.45);
  // Subtle micro-picot dots at alternating tulle intersections
  ctx.fillStyle = '#7e7e7e';
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const leaf = (x: number, y: number, rotation: number, scale: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    const p = new Path2D('M0 0 C-19 -8 -21 -31 -7 -62 C11 -43 17 -17 0 0Z');
    ctx.fillStyle = '#9e9e9e';
    ctx.fill(p);
    stroke(ctx, p, '#f2f2f2', 3.4);
    stroke(ctx, new Path2D('M0 -2 Q0 -32 -7 -58'), '#ffffff', 2.2);
    for (let i = 1; i <= 5; i++) {
      const yv = -8 * i;
      const w = Math.sin((Math.PI * (i + 0.25)) / 7) * 9.5;
      stroke(
        ctx,
        new Path2D(`M${(-w - 1).toFixed(1)} ${(yv - 7).toFixed(1)} L-1 ${yv} L${(w - 1).toFixed(1)} ${(yv - 7).toFixed(1)}`),
        '#dddddd',
        1.6
      );
    }
    ctx.restore();
  };

  const blossom = (x: number, y: number, scale: number, turn: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(scale, scale);
    for (let i = 0; i < 6; i++) {
      ctx.rotate((2 * Math.PI) / 6);
      const p = new Path2D('M-3 -7 C-16 -13 -22 -26 -13 -36 C-7 -41 -2 -40 0 -36 C6 -42 16 -39 18 -30 C19 -20 9 -12 3 -7Z');
      ctx.fillStyle = '#929292';
      ctx.fill(p);
      stroke(ctx, p, '#fafafa', 3.6);
      stroke(ctx, new Path2D('M0 -13 L0 -31'), '#e6e6e6', 1.7);
    }
    // Delicate open eyelet flower center with raised embroidered ring!
    ctx.fillStyle = '#181818';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.restore();
  };

  const medallion = (x: number, y: number, r: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = '#f0f0f0';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (r + 4.5), Math.sin(a) * (r + 4.5), 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Dense seamless tiled baroque Chantilly floral filigree
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      ctx.save();
      ctx.translate(col * size, row * size);
      for (let strand = 0; strand < 2; strand++) {
        ctx.save();
        ctx.translate(strand * 256, strand * 256);
        // Primary S-scroll lace vine
        const vine = new Path2D('M96 0 C28 76 42 154 118 228 S176 426 96 512');
        stroke(ctx, vine, '#bcbcbc', 5.2);
        stroke(ctx, vine, '#fafafa', 2.4);
        // Secondary interlocking counter-scroll vine
        const vine2 = new Path2D('M224 0 C272 88 238 178 168 256 S186 430 224 512');
        stroke(ctx, vine2, '#a8a8a8', 3.8);
        stroke(ctx, vine2, '#efefef', 1.8);

        const branch = new Path2D('M68 122 Q106 100 134 78 M128 242 Q90 232 72 204 M144 390 Q180 374 202 342');
        stroke(ctx, branch, '#dcdcdc', 3.6);

        leaf(72, 134, -0.82, 0.84);
        leaf(114, 98, 0.78, 0.90);
        leaf(132, 248, 0.90, 0.82);
        leaf(144, 386, -0.78, 0.88);
        leaf(186, 366, 0.54, 0.72);
        leaf(212, 170, -0.58, 0.74);
        leaf(44, 310, 0.65, 0.72);

        blossom(138, 76, strand ? 0.84 : 0.96, 0.34);
        blossom(72, 206, 0.68, -0.14);
        blossom(204, 342, 0.74, 0.62);
        blossom(230, 146, 0.64, 0.18);

        medallion(46, 444, 14);
        medallion(208, 256, 12);
        ctx.restore();
      }
      ctx.restore();
    }
  }
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso, false);
}

/** --- filament_local: symmetrical tartan sett with 2/2 twill weave --- */
function bakeTartan(maxAniso: number, colors: Array<[number, number, number]>): THREE.CanvasTexture {
  const size = 256;
  const { ctx } = tile(size);
  const pixels = ctx.createImageData(size, size);
  const half: Array<[number, number]> = [
    [31, 0],
    [10, 1],
    [4, 0],
    [3, 3],
    [5, 1],
    [2, 2],
    [6, 1],
    [9, 0],
    [50, 2],
    [3, 3],
    [5, 2],
  ];
  const warp = half.flatMap(([count, dye]) => Array(count).fill(colors[dye]));
  const sett = warp.concat(warp.slice().reverse());

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const over = ((x + y) & 7) < 4 ? 0.71 : 0.29;
      const a = sett[x];
      const b = sett[y];
      const i = 4 * (y * size + x);
      const nap = ((x & 1) - (y & 1)) * 0.9;
      for (let c = 0; c < 3; c++) pixels.data[i + c] = a[c] * over + b[c] * (1 - over) + nap;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso);
}

/** --- filament_local: brushed wool (yarn tone + pile height + raised fibre tips) --- */
function bakeBrushedWool(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const { ctx } = tile(size);
  const ground = ctx.createImageData(size, size);
  const tau = Math.PI * 2;
  let seed = 13259;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const i = (y * size + x) * 4;
      const warp = 64 * u + 0.13 * Math.sin(tau * (4 * v + 2 * u));
      const weft = 64 * v + 0.15 * Math.sin(tau * (3 * u - v));
      const over = (Math.floor(warp) + Math.floor(weft)) & 3 ? false : true;
      const crown = -Math.cos(tau * (over ? warp : weft));
      const mottle = Math.sin(tau * (3 * u - 2 * v) + Math.sin(tau * 4 * v));
      ground.data[i] = 105 + 12 * crown + 6 * mottle + 13 * random();
      ground.data[i + 1] = 93 + 21 * crown;
      ground.data[i + 3] = 255;
    }
  }
  ctx.putImageData(ground, 0, 0);
  ctx.lineCap = 'round';
  for (let n = 0; n < 17500; n++) {
    const x = random() * size;
    const y = random() * size;
    const swirl = 0.45 * Math.sin((tau * (2 * x + y)) / size) + 0.35 * Math.sin((tau * (x - 3 * y)) / size);
    const angle = -1.12 + swirl + (random() - 0.5) * 2.4;
    const proud = n >= 16250;
    const length = 2 + random() ** 2 * (proud ? 20 : 12);
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const bend = (random() - 0.5) * 0.7;
    const value = Math.round(49 + 158 * random());
    const height = Math.round(112 + 117 * random());
    ctx.strokeStyle =
      'rgb(' + value + ',' + height + ',' + (proud ? Math.round(145 + 110 * random()) : 0) + ')';
    ctx.lineWidth = 0.55 + random() * (proud ? 1.05 : 1.4);
    const xs = [0];
    const ys = [0];
    const margin = length + 2;
    if (x < margin) xs.push(size);
    else if (x > size - margin) xs.push(-size);
    if (y < margin) ys.push(size);
    else if (y > size - margin) ys.push(-size);
    ctx.beginPath();
    for (const ox of xs) {
      for (const oy of ys) {
        const a = x + ox;
        const b = y + oy;
        ctx.moveTo(a, b);
        ctx.quadraticCurveTo(a + dx * 0.55 - dy * bend, b + dy * 0.55 + dx * bend, a + dx, b + dy);
      }
    }
    ctx.stroke();
  }
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso);
}

/** --- NEW: micro plain-weave nylon for sheer stockings --- */
function bakeNylonKnit(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const { ctx } = tile(size);
  const img = ctx.createImageData(size, size);

  // Deterministic pseudo-random for yarn unevenness
  let seed = 4242;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 4294967296;
  };

  // Precompute warp yarn rows (horizontal) with slight per-yarn wobble
  const warpRows: Array<{ y0: number; amp: number; phase: number; dark: number; thick: number }> = [];
  const warpCount = 24;
  for (let i = 0; i < warpCount; i++) {
    warpRows.push({
      y0: ((i + 0.5) / warpCount) * size,
      amp: 0.6 + rand() * 1.2,
      phase: rand() * Math.PI * 2,
      dark: 0.75 + rand() * 0.35,
      thick: 0.72 + rand() * 0.5,
    });
  }
  const weftCount = 24;
  const weftCols: Array<{ x0: number; amp: number; phase: number; dark: number; thick: number }> = [];
  for (let i = 0; i < weftCount; i++) {
    weftCols.push({
      x0: ((i + 0.5) / weftCount) * size,
      amp: 0.6 + rand() * 1.2,
      phase: rand() * Math.PI * 2,
      dark: 0.75 + rand() * 0.35,
      thick: 0.72 + rand() * 0.5,
    });
  }

  // Plain weave: warp over weft alternately per crossing; yarn = soft capsule with
  // cylindrical shading (bright centre stripe + dark edges) for 3D thread feel.
  const half = 5.0; // half yarn width in px

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Find nearest warp & weft yarns
      let bestW = warpRows[0];
      let bestC = weftCols[0];
      let dwMin = Infinity;
      let dcMin = Infinity;
      for (const w of warpRows) {
        const cy = w.y0 + w.amp * Math.sin((x / size) * Math.PI * 2 * 3 + w.phase);
        const d = Math.abs(y - cy);
        if (d < dwMin) {
          dwMin = d;
          bestW = w;
        }
      }
      for (const c of weftCols) {
        const cx = c.x0 + c.amp * Math.sin((y / size) * Math.PI * 2 * 3 + c.phase);
        const d = Math.abs(x - cx);
        if (d < dcMin) {
          dcMin = d;
          bestC = c;
        }
      }

      // Which yarn is on top? Plain weave: alternate by cell index parity
      const wCell = Math.floor(bestW.y0 / (size / warpCount));
      const cCell = Math.floor(bestC.x0 / (size / weftCount));
      const warpOnTop = (wCell + cCell) % 2 === 0;

      const dist = warpOnTop ? dwMin : dcMin;
      const yarn = warpOnTop ? bestW : bestC;
      const r = half * yarn.thick;

      // Cylindrical shading: bright core, dark limbs, slight sheen asymmetry
      const t = Math.max(0, 1 - dist / r);
      if (t <= 0) {
        // Gap between yarns -> dark background (skin shows through sheer nylon)
        const i = (y * size + x) * 4;
        img.data[i] = 24;
        img.data[i + 1] = 23;
        img.data[i + 2] = 27;
        img.data[i + 3] = 255;
        continue;
      }
      const core = Math.pow(t, 1.6);
      const sheen = Math.pow(t, 4.0);
      const base = 92 * yarn.dark;
      const rVal = base + core * 118 + sheen * 130;
      const gVal = base * 0.97 + core * 112 + sheen * 122;
      const bVal = base * 1.05 + core * 122 + sheen * 138;
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, rVal);
      img.data[i + 1] = Math.min(255, gVal);
      img.data[i + 2] = Math.min(255, bVal);
      img.data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso);
}

/** --- NEW: 2/1 twill silk charmeuse (long floats = smooth satin lustre) --- */
function bakeSatin(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const { ctx } = tile(size);
  const img = ctx.createImageData(size, size);
  let seed = 777;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const threadCount = 16;
  const threads: Array<{ base: number; drift: number; phase: number; dark: number }> = [];
  for (let i = 0; i < threadCount; i++) {
    threads.push({
      base: ((i + 0.5) / threadCount) * size,
      drift: 0.5 + rand() * 1.0,
      phase: rand() * Math.PI * 2,
      dark: 0.6 + rand() * 0.5,
    });
  }

  // 2/1 twill: warp floats over 2 wefts, under 1 — creates the diagonal satin step.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bestT = threads[0];
      let dMin = Infinity;
      for (const t of threads) {
        const cy = t.base + t.drift * Math.sin((x / size) * Math.PI * 2 * 2 + t.phase);
        const d = Math.abs(y - cy);
        if (d < dMin) {
          dMin = d;
          bestT = t;
        }
      }
      const cell = Math.floor(bestT.base / (size / threadCount));
      // 2/1 twill float pattern
      const float = (cell + Math.floor(x / (size / threadCount))) % 3 !== 0;
      const dist = dMin;
      const r = 8.0 * bestT.dark;
      const t = Math.max(0, 1 - dist / r);
      const i = (y * size + x) * 4;

      if (float) {
        // Long smooth float: bright silk surface with broad specular band
        const lum = 150 + Math.pow(t, 1.2) * 90 + Math.pow(t, 5) * 60;
        img.data[i] = Math.min(255, lum * 0.92);
        img.data[i + 1] = Math.min(255, lum * 0.9);
        img.data[i + 2] = Math.min(255, lum * 1.02);
      } else {
        // Hidden weft shadow line (the twill step)
        const lum = 42 + t * 26;
        img.data[i] = lum * 0.9;
        img.data[i + 1] = lum * 0.88;
        img.data[i + 2] = lum;
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso);
}

/** --- Authentic 2x1 fine ribbed combed cotton jersey with organic heather slub grain --- */
function bakeCotton(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const { ctx } = tile(size);
  const img = ctx.createImageData(size, size);
  let seed = 91;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Smooth per-column rib irregularity + per-row knit course variation
  const ribWobble = new Float32Array(size);
  const courseSlub = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    ribWobble[i] = (rand() - 0.5) * 8.0;
    courseSlub[i] = (rand() - 0.5) * 14.0;
  }

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    const course = Math.sin(v * 48) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      // 2x1 vertical knit wales (16 distinct ribs per tile)
      const ribPhase = u * 16 + Math.sin(v * 3 + u * 2) * 0.08;
      const rib = Math.pow(Math.cos(ribPhase) * 0.5 + 0.5, 0.72);
      // V-loop jersey stitch inside each wale
      const loopV = Math.cos(ribPhase * 2.0 + Math.abs(((y % 10) / 10) - 0.5) * 2.2) * 0.5 + 0.5;
      // Organic cotton heather fiber grain
      const fuzz = (rand() - 0.5) * 24.0;
      const slub = Math.sin(u * 3 + v * 5) * 6.0 + courseSlub[y] * 0.45 + ribWobble[x] * 0.4;

      const lum = Math.max(25, Math.min(248, 86 + rib * 82 + loopV * 24 + course * 16 + slub + fuzz));
      const i = (y * size + x) * 4;
      img.data[i] = lum;
      img.data[i + 1] = lum * 0.99;
      img.data[i + 2] = lum * 0.98;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso, false);
}

/** --- Athletic modal interlock heather knit (soft peach-skin micro-marl + fine knit columns) --- */
function bakeModal(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const { ctx } = tile(size);
  const img = ctx.createImageData(size, size);
  let seed = 2024;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const col = Math.cos(u * 28) * 0.5 + 0.5;
      const row = Math.cos(v * 36 + (x & 1) * 1.1) * 0.5 + 0.5;
      // Organic heather marl streaks (horizontal cotton-modal yarn blend)
      const marl =
        Math.sin(u * 4 + Math.sin(v * 6) * 1.4) * 14.0 +
        Math.cos(v * 14 + u * 2) * 10.0;
      const speckle = (rand() - 0.5) * 28.0;
      const lum = Math.max(32, Math.min(244, 112 + col * 36 + row * 24 + marl + speckle));
      const i = (y * size + x) * 4;
      img.data[i] = lum;
      img.data[i + 1] = lum;
      img.data[i + 2] = lum * 1.02;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture({ canvas: ctx.canvas, ctx, size }, maxAniso, false);
}

export function createFabricTextures(): FabricTextures {
  const maxAniso = Math.min(8, 8);
  return {
    nylonKnit: bakeNylonKnit(maxAniso),
    satin: bakeSatin(maxAniso),
    cotton: bakeCotton(maxAniso),
    modal: bakeModal(maxAniso),
    fishnet: bakeFishnet(maxAniso),
    lace: bakeLace(maxAniso, false),
    laceLight: bakeLace(maxAniso, true),
  };
}
