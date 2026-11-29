import * as THREE from 'three';
import type { SlapEvent, ToolMode } from '../types';

interface PendingBloom {
  uvX: number;
  uvY: number;
  angle: number;
  force: number;
  tool: ToolMode;
  mirrorX: boolean;
  age: number;
  duration: number;
  appliedAmount: number;
}

/**
 * Real-time microvascular erythema & anatomical handprint simulation buffer (256x256).
 * Simulates the real 4-stage skin vascular response to impact:
 *   1. Instant capillary blanching (brief pale flash, ~0.22s)
 *   2. Reactive hyperemia bloom (anatomical 5-finger palm print or paddle stripe rises over ~0.45s)
 *   3. Cumulative thermal blush (broad subsurface crimson glow builds with consecutive hits)
 *   4. Gradual physiological recovery (sharp print softens first, warm flush fades over ~35s)
 */
export class ErythemaBuffer {
  public readonly size = 256;
  private readonly count: number;

  // Channels stored in float arrays for smooth exponential decay without 8-bit quantization stuck-zeros:
  //   sharp: crisp palm/finger/paddle imprint
  //   diffuse: broad subsurface warm blush
  //   blanch: transient pale pressure flash
  private sharp: Float32Array;
  private diffuse: Float32Array;
  private blanch: Float32Array;
  private texBytes: Uint8Array;
  public readonly texture: THREE.DataTexture;

  private pendingBlooms: PendingBloom[] = [];
  public simulatedTemp = 36.5;

  // Offscreen canvas used to rasterize crisp procedural palm / paddle stamps once per slap
  private stampCanvas: HTMLCanvasElement;
  private stampCtx: CanvasRenderingContext2D;
  private readonly stampSize = 96;

  constructor() {
    this.count = this.size * this.size;
    this.sharp = new Float32Array(this.count);
    this.diffuse = new Float32Array(this.count);
    this.blanch = new Float32Array(this.count);
    this.texBytes = new Uint8Array(this.count * 4);

    this.texture = new THREE.DataTexture(
      this.texBytes,
      this.size,
      this.size,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;

    this.stampCanvas = document.createElement('canvas');
    this.stampCanvas.width = this.stampSize;
    this.stampCanvas.height = this.stampSize;
    const ctx = this.stampCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Unable to create 2D stamp context');
    this.stampCtx = ctx;
  }

  public recordSlap(ev: SlapEvent): void {
    const force = THREE.MathUtils.clamp(ev.force, 0.18, 1.8);
    // Keep right-hand / cursor chirality 100% consistent with the visible on-screen tool (no random mirror flip!)
    const mirrorX = false;

    // 1. Immediate brief capillary blanching right at contact
    this.stampIntoField(
      this.blanch,
      ev.uvX,
      ev.uvY,
      ev.angle,
      force * 0.72,
      ev.tool,
      mirrorX,
      1.0
    );

    // 2. Queue realistic delayed hyperemia bloom (peaks ~0.42s after slap!)
    this.pendingBlooms.push({
      uvX: ev.uvX,
      uvY: ev.uvY,
      angle: ev.angle,
      force,
      tool: ev.tool,
      mirrorX,
      age: 0,
      duration: 0.48,
      appliedAmount: 0,
    });

    this.simulatedTemp = Math.min(39.4, this.simulatedTemp + force * 0.32);
  }

  /**
   * Rasterizes an upright stamp in (+X = right, +Y = up) space so rotating by `ev.angle` CCW
   * aligns 1:1 with the visible on-screen Hand / Black Paddle / Black Cane cursor!
   */
  private renderStamp(tool: ToolMode, mirrorX: boolean, blurPx: number): Uint8ClampedArray {
    const S = this.stampSize;
    const ctx = this.stampCtx;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.translate(S * 0.5, S * 0.5);
    if (mirrorX) ctx.scale(-1, 1);

    ctx.filter = `blur(${blurPx}px)`;
    ctx.fillStyle = '#ffffff';

    if (tool === 'cane') {
      // Upright slender black cane / riding crop stripe along +Y (top = popper tip, bottom = shaft)
      // Rotated cleanly by ev.angle (+43° CCW -> top-left to bottom-right `\`) to match cane.png!
      const thick = S * 0.068;
      const len = S * 0.72;
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.roundRect(-thick * 0.5, -len * 0.5, thick, len, thick * 0.5);
      ctx.fill();

      // Slightly broader leather popper-tip imprint at the leading (+Y / top-left) end!
      ctx.globalAlpha = 0.90;
      ctx.beginPath();
      ctx.roundRect(-thick * 0.92, len * 0.24, thick * 1.84, len * 0.28, thick * 0.55);
      ctx.fill();

      // Subtle bright rim emphasis along stripe edges
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.roundRect(-thick * 0.5, -len * 0.5, thick, len, thick * 0.5);
      ctx.stroke();
      ctx.globalAlpha = 1.0;
    } else if (tool === 'paddle') {
      // Upright oblong leather paddle blade mark along +Y (rounded top = blade tip)
      // Rotated cleanly by ev.angle (+40° CCW -> top-left to bottom-right `\`) to match paddle.png!
      const w = S * 0.27;
      const h = S * 0.52;
      const r = S * 0.11;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
      ctx.fill();

      // Subtle rim emphasis (stitched outer rim of leather paddle leaves a slightly crisp perimeter)
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    } else {
      // Anatomical RIGHT-HAND imprint viewed on the target surface (matching dorsal right-hand cursor!):
      //   +Y = fingertips upward, -X (LEFT) = thumb & index finger, +X (RIGHT) = pinky & outer blade!
      // 1. Unified organic palm body so heel, arch, and knuckles blend seamlessly
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.ellipse(0.6, -4.5, 16.2, 13.8, -0.04, 0, Math.PI * 2);
      ctx.fill();

      // Thenar (left thumb-base mound) & hypothenar (right outer-blade heel) pressure pads
      ctx.globalAlpha = 0.44;
      ctx.beginPath();
      ctx.ellipse(-8.2, -9.2, 9.2, 10.6, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(9.2, -10.5, 8.8, 10.2, -0.16, 0, Math.PI * 2);
      ctx.fill();

      // 2. Upper metacarpal knuckle ridge (strongest slap contact zone!)
      ctx.globalAlpha = 0.56;
      ctx.beginPath();
      ctx.ellipse(1.2, 3.6, 16.4, 7.0, -0.05, 0, Math.PI * 2);
      ctx.fill();

      // 3. 4 splayed fingers (LEFT -> RIGHT: index, middle, ring, pinky — matches right hand palm-down!)
      const fingers: Array<{ x: number; y: number; rx: number; ry: number; rot: number; a: number }> = [
        { x: -10.2, y: 18.2, rx: 3.4, ry: 13.4, rot: 0.14, a: 0.92 },
        { x: -1.4, y: 21.0, rx: 3.5, ry: 14.8, rot: 0.02, a: 0.98 },
        { x: 7.6, y: 19.4, rx: 3.3, ry: 14.0, rot: -0.10, a: 0.94 },
        { x: 15.6, y: 14.5, rx: 3.0, ry: 10.8, rot: -0.25, a: 0.84 },
      ];
      for (const f of fingers) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.globalAlpha = f.a * 0.78;
        ctx.beginPath();
        ctx.ellipse(0, 0, f.rx, f.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        // Slightly stronger distal fingertip contact pad
        ctx.globalAlpha = f.a * 0.48;
        ctx.beginPath();
        ctx.ellipse(0, f.ry * 0.38, f.rx * 0.94, f.ry * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Right-hand thumb pad angled outward on the LEFT (-X) side!
      ctx.save();
      ctx.globalAlpha = 0.84;
      ctx.translate(-17.8, -1.8);
      ctx.rotate(0.64);
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.0, 10.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1.0;
    }

    ctx.restore();
    return ctx.getImageData(0, 0, S, S).data;
  }

  private stampIntoField(
    field: Float32Array,
    uvX: number,
    uvY: number,
    angle: number,
    strength: number,
    tool: ToolMode,
    mirrorX: boolean,
    scaleMult: number
  ): void {
    const blur = scaleMult > 1.2 ? 6.8 : tool === 'cane' ? 1.8 : 2.5;
    const pixels = this.renderStamp(tool, mirrorX, blur);
    const S = this.stampSize;
    const N = this.size;

    const cx = uvX * N;
    const cy = uvY * N;
    const radiusPx = Math.round(N * 0.155 * scaleMult * (0.86 + Math.min(0.32, strength * 0.18)));

    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const minX = Math.max(0, Math.floor(cx - radiusPx));
    const maxX = Math.min(N - 1, Math.ceil(cx + radiusPx));
    const minY = Math.max(0, Math.floor(cy - radiusPx));
    const maxY = Math.min(N - 1, Math.ceil(cy + radiusPx));

    const invScale = (S * 0.5) / radiusPx;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        // Inverse-rotate into stamp space
        const rx = (dx * cosA + dy * sinA) * invScale + S * 0.5;
        const ry = (-dx * sinA + dy * cosA) * invScale + S * 0.5;
        if (rx < 0 || rx >= S - 1 || ry < 0 || ry >= S - 1) continue;

        const sx = rx | 0;
        const sy = ry | 0;
        const alpha = pixels[(sy * S + sx) * 4 + 3] / 255;
        if (alpha < 0.01) continue;

        const idx = y * N + x;
        // Soft saturation accumulation so repeated slaps get deeply crimson without harsh clipping
        const cur = field[idx];
        const add = alpha * strength * (1.0 - cur * 0.42);
        field[idx] = Math.min(1.5, cur + add);
      }
    }
  }

  public step(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Process delayed microvascular bloom curves
    for (let i = this.pendingBlooms.length - 1; i >= 0; i--) {
      const b = this.pendingBlooms[i];
      b.age += clampedDt;
      const t = Math.min(1.0, b.age / b.duration);
      // Smooth ease-out rise starting slightly after initial blanching (~0.06s)
      const curve = t < 0.12 ? 0 : Math.pow((t - 0.12) / 0.88, 0.72);
      const delta = curve - b.appliedAmount;
      if (delta > 0.005) {
        b.appliedAmount = curve;
        // Crisp palm/paddle imprint
        this.stampIntoField(
          this.sharp,
          b.uvX,
          b.uvY,
          b.angle,
          b.force * 0.82 * delta,
          b.tool,
          b.mirrorX,
          1.0
        );
        // Broader deep dermal capillary aura spreading naturally around impact
        this.stampIntoField(
          this.diffuse,
          b.uvX,
          b.uvY,
          b.angle,
          b.force * 0.68 * delta,
          b.tool,
          b.mirrorX,
          1.68
        );
      }
      if (t >= 1.0) {
        this.pendingBlooms.splice(i, 1);
      }
    }

    // Physiological exponential recovery
    const sharpDecay = Math.exp(-clampedDt / 16.0);   // sharp finger outline softens over ~16s
    const diffuseDecay = Math.exp(-clampedDt / 34.0); // warm rosy flush lingers ~34s
    const blanchDecay = Math.exp(-clampedDt / 0.16);  // pale flash fades in ~0.16s

    let dirty = false;
    let totalHeat = 0;

    for (let i = 0; i < this.count; i++) {
      let s = this.sharp[i];
      let d = this.diffuse[i];
      let bl = this.blanch[i];

      if (s > 0.001 || d > 0.001 || bl > 0.001) {
        dirty = true;
        // Sharp print slightly bleeds into diffuse blush as it softens
        d = Math.min(1.5, d + s * (1.0 - sharpDecay) * 0.28);
        s *= sharpDecay;
        d *= diffuseDecay;
        bl *= blanchDecay;

        if (s < 0.001) s = 0;
        if (d < 0.001) d = 0;
        if (bl < 0.001) bl = 0;

        this.sharp[i] = s;
        this.diffuse[i] = d;
        this.blanch[i] = bl;
        totalHeat += d + s * 0.5;
      }

      const o = i * 4;
      this.texBytes[o] = Math.min(255, Math.round(s * 170));
      this.texBytes[o + 1] = Math.min(255, Math.round(d * 170));
      this.texBytes[o + 2] = Math.min(255, Math.round(bl * 255));
      this.texBytes[o + 3] = 255;
    }

    const targetTemp = 36.5 + Math.min(2.9, (totalHeat / this.count) * 48.0);
    this.simulatedTemp += (targetTemp - this.simulatedTemp) * Math.min(1, clampedDt * 1.4);

    if (dirty || this.pendingBlooms.length > 0) {
      this.texture.needsUpdate = true;
    }
  }

  public coolDown(): void {
    this.sharp.fill(0);
    this.diffuse.fill(0);
    this.blanch.fill(0);
    this.texBytes.fill(0);
    for (let i = 3; i < this.texBytes.length; i += 4) this.texBytes[i] = 255;
    this.pendingBlooms.length = 0;
    this.simulatedTemp = 36.5;
    this.texture.needsUpdate = true;
  }
}
