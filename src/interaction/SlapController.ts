import * as THREE from 'three';
import type { SlapEvent, ToolMode } from '../types';

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

interface ImpactRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  duration: number;
  color: string;
  label: string;
}

export interface SlapControllerCallbacks {
  getTargetMesh: () => THREE.Mesh;
  getTool: () => ToolMode;
  onSlap: (ev: SlapEvent) => void;
  onHover?: (uvX: number, uvY: number, active: boolean) => void;
  onOrbitDelta: (dx: number, dy: number) => void;
  onZoomDelta: (delta: number) => void;
}

const CURSOR_CONFIG: Record<
  ToolMode,
  { src: string; className: string; anchorX: number; anchorY: number; strikeRot: number; baseAngleRad: number }
> = {
  palm: {
    src: '/cursors/hand.png',
    className: 'tool-palm',
    anchorX: -0.44,
    anchorY: -0.40,
    strikeRot: -18,
    baseAngleRad: 0.66, // +38° CCW -> matches exact diagonal angle of dorsal right-hand cursor
  },
  paddle: {
    src: '/cursors/paddle.png',
    className: 'tool-paddle',
    anchorX: -0.32,
    anchorY: -0.30,
    strikeRot: -24,
    baseAngleRad: 0.72, // +41° CCW -> blade diagonal `\` matching paddle.png
  },
  cane: {
    src: '/cursors/cane.png',
    className: 'tool-cane',
    anchorX: -0.24,
    anchorY: -0.24,
    strikeRot: -28,
    baseAngleRad: 0.78, // +45° CCW -> shaft diagonal `\` matching cane.png
  },
};

/**
 * Handles tactile swipe-to-slap velocity tracking, tap-to-slap for Palm / Black Leather Paddle / Black Cane,
 * photorealistic custom mouse-following cursor with velocity tilt & strike animation,
 * constrained left/right camera orbit (via right-drag OR left-drag on background),
 * mobile touch haptics, and sleek 2D FX swipe arc / subtle shockwave ring.
 */
export class SlapController {
  private readonly glCanvas: HTMLCanvasElement;
  private readonly fxCanvas: HTMLCanvasElement;
  private readonly fxCtx: CanvasRenderingContext2D;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cb: SlapControllerCallbacks;

  private readonly cursorEl: HTMLDivElement | null;
  private readonly cursorImg: HTMLImageElement | null;
  private cursorVisible = false;
  private cursorX = window.innerWidth * 0.56;
  private cursorY = window.innerHeight * 0.46;
  private cursorSmoothX = window.innerWidth * 0.56;
  private cursorSmoothY = window.innerHeight * 0.46;
  private cursorTilt = 0;
  private strikeAnim = 0;
  private activeTool: ToolMode = 'palm';

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  private isPointerDown = false;
  private isOrbiting = false;
  private pointerId = -1;
  private downX = 0;
  private downY = 0;
  private downTime = 0;
  private lastX = 0;
  private lastY = 0;
  private lastTime = 0;
  private lastSlapTime = 0;
  private swipeTriggered = false;
  private velX = 0;
  private velY = 0;

  private trail: TrailPoint[] = [];
  private rings: ImpactRing[] = [];

  constructor(
    glCanvas: HTMLCanvasElement,
    fxCanvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    cb: SlapControllerCallbacks
  ) {
    this.glCanvas = glCanvas;
    this.fxCanvas = fxCanvas;
    const ctx = fxCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D FX overlay canvas');
    this.fxCtx = ctx;
    this.camera = camera;
    this.cb = cb;

    this.cursorEl = document.getElementById('tool-cursor') as HTMLDivElement | null;
    this.cursorImg = document.getElementById('tool-cursor-img') as HTMLImageElement | null;

    // Preload all 3 studio cursor assets so switching tools is instantaneous
    Object.values(CURSOR_CONFIG).forEach((cfg) => {
      const preload = new Image();
      preload.src = cfg.src;
    });

    this.setTool(cb.getTool());
    this.resizeFx();
    this.bindEvents();
  }

  public setTool(tool: ToolMode): void {
    this.activeTool = tool;
    if (!this.cursorEl || !this.cursorImg) return;
    const cfg = CURSOR_CONFIG[tool];
    this.cursorEl.classList.remove('tool-palm', 'tool-paddle', 'tool-cane');
    this.cursorEl.classList.add(cfg.className);
    if (!this.cursorImg.src.endsWith(cfg.src)) {
      this.cursorImg.src = cfg.src;
    }
  }

  public setPreviewCursor(x: number, y: number, visible = true): void {
    this.cursorX = x;
    this.cursorY = y;
    this.cursorSmoothX = x;
    this.cursorSmoothY = y;
    this.cursorVisible = visible;
    this.cursorEl?.classList.toggle('hidden', !visible);
    this.updateCursorTransform(0.016);
  }

  public triggerStrikeAnim(): void {
    this.strikeAnim = 1.0;
  }

  public resizeFx(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fxCanvas.width = Math.floor(window.innerWidth * dpr);
    this.fxCanvas.height = Math.floor(window.innerHeight * dpr);
    this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private raycastScreen(clientX: number, clientY: number): THREE.Intersection | null {
    const rect = this.glCanvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.cb.getTargetMesh(), false);
    return hits.length > 0 ? hits[0] : null;
  }

  /** Convert a 3D hit point on the real MakeHuman GLB mesh into simulation/erythema UV space */
  private hitToSimUv(hit: THREE.Intersection): { uvX: number; uvY: number } {
    const localPt = this.cb.getTargetMesh().worldToLocal(hit.point.clone());
    return {
      uvX: THREE.MathUtils.clamp(0.5 + localPt.x / 2.04, 0.01, 0.99),
      uvY: THREE.MathUtils.clamp((localPt.y + 1.25) / 2.30, 0.01, 0.99),
    };
  }

  private emitSlap(
    hit: THREE.Intersection,
    screenX: number,
    screenY: number,
    force: number,
    dirX: number,
    dirY: number
  ): void {
    const tool = this.cb.getTool();
    const { uvX, uvY } = this.hitToSimUv(hit);

    const len = Math.hypot(dirX, dirY);
    const ndx = len > 1e-3 ? dirX / len : (uvX < 0.5 ? 0.65 : -0.65);
    const ndy = len > 1e-3 ? dirY / len : -0.22;

    // Match the EXACT on-screen orientation of the visible Hand / Paddle / Cane cursor (+ live wrist tilt!)
    // CSS positive rotate() is CW while ErythemaBuffer positive angle is CCW -> subtract cursorTilt in radians!
    const cfg = CURSOR_CONFIG[tool];
    const angle = cfg.baseAngleRad - (this.cursorTilt * Math.PI) / 180;
    const side: 'left' | 'right' | 'center' =
      uvX < 0.44 ? 'left' : uvX > 0.56 ? 'right' : 'center';

    const ev: SlapEvent = {
      uvX,
      uvY,
      force,
      dirX: ndx,
      dirY: -ndy,
      angle,
      tool,
      side,
      screenX,
      screenY,
    };

    this.cb.onSlap(ev);
    this.spawnImpactVisuals(screenX, screenY, force);
    this.triggerStrikeAnim();

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(Math.round(14 + force * 24));
      } catch {
        // Ignore browser vibration restrictions
      }
    }
  }

  public spawnImpactVisuals(x: number, y: number, force: number): void {
    const color = force > 1.05 ? 'rgba(255, 96, 134, 0.78)' : 'rgba(255, 168, 188, 0.65)';
    const gVal = (force * 6.8).toFixed(1);

    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: 36 + force * 38,
      age: 0,
      duration: 0.30,
      color,
      label: force > 0.6 ? `${gVal}G` : '',
    });
  }

  private bindEvents(): void {
    const el = this.glCanvas;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerenter', (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      this.cursorX = e.clientX;
      this.cursorY = e.clientY;
      this.cursorSmoothX = e.clientX;
      this.cursorSmoothY = e.clientY;
      this.cursorVisible = true;
      this.cursorEl?.classList.remove('hidden');
    });

    el.addEventListener('pointerleave', () => {
      if (this.isPointerDown) return;
      this.cursorVisible = false;
      this.cursorEl?.classList.add('hidden');
      this.cb.onHover?.(0.5, 0.5, false);
    });

    el.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        this.cursorVisible = false;
        this.cursorEl?.classList.add('hidden');
      } else {
        this.cursorX = e.clientX;
        this.cursorY = e.clientY;
        this.cursorVisible = true;
        this.cursorEl?.classList.remove('hidden');
      }

      el.setPointerCapture(e.pointerId);
      this.pointerId = e.pointerId;
      this.isPointerDown = true;
      this.downX = e.clientX;
      this.downY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.downTime = performance.now();
      this.lastTime = this.downTime;
      this.swipeTriggered = false;
      this.velX = 0;
      this.velY = 0;

      // Right mouse button or Shift+Drag orbits left/right smoothly
      if (e.button === 2 || e.shiftKey) {
        this.isOrbiting = true;
        return;
      }

      const hit = this.raycastScreen(e.clientX, e.clientY);
      // Left-drag starting on empty studio background smoothly rotates camera left/right
      if (!hit) {
        this.isOrbiting = true;
        return;
      }

      this.isOrbiting = false;
    });

    el.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerType !== 'touch') {
        const dxHover = e.clientX - this.cursorX;
        this.cursorX = e.clientX;
        this.cursorY = e.clientY;
        if (!this.cursorVisible) {
          this.cursorVisible = true;
          this.cursorEl?.classList.remove('hidden');
        }
        // Subtle velocity-reactive wrist tilt as you swing the hand / paddle / cane
        const targetTilt = THREE.MathUtils.clamp(dxHover * 0.65, -18, 18);
        this.cursorTilt = this.cursorTilt * 0.72 + targetTilt * 0.28;
      }

      if (!this.isPointerDown) {
        if (this.cb.onHover) {
          const hoverHit = this.raycastScreen(e.clientX, e.clientY);
          if (hoverHit) {
            const { uvX, uvY } = this.hitToSimUv(hoverHit);
            this.cb.onHover(uvX, uvY, true);
          } else {
            this.cb.onHover(0.5, 0.5, false);
          }
        }
        return;
      }
      if (e.pointerId !== this.pointerId) return;

      const now = performance.now();
      const dt = Math.max(4, now - this.lastTime) / 1000;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;

      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.lastTime = now;

      if (this.isOrbiting) {
        this.cb.onOrbitDelta(dx, dy);
        return;
      }

      const instVx = dx / dt;
      const instVy = dy / dt;
      this.velX = this.velX * 0.45 + instVx * 0.55;
      this.velY = this.velY * 0.45 + instVy * 0.55;
      const speed = Math.hypot(this.velX, this.velY);

      const hit = this.raycastScreen(e.clientX, e.clientY);

      if (speed > 260) {
        this.trail.push({ x: e.clientX, y: e.clientY, age: 0 });
      }

      const cooldownMs = 135;
      if (hit && speed > 480 && now - this.lastSlapTime > cooldownMs) {
        const force = THREE.MathUtils.clamp(0.45 + (speed - 480) / 1700, 0.48, 1.65);
        this.emitSlap(hit, e.clientX, e.clientY, force, this.velX, this.velY);
        this.lastSlapTime = now;
        this.swipeTriggered = true;
      }
    });

    const handleUp = (e: PointerEvent) => {
      if (!this.isPointerDown || e.pointerId !== this.pointerId) return;
      this.isPointerDown = false;

      if (this.isOrbiting) {
        this.isOrbiting = false;
        return;
      }

      const elapsed = performance.now() - this.downTime;
      const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      const tool = this.cb.getTool();

      if (!this.swipeTriggered && elapsed < 260 && dist < 24) {
        const hit = this.raycastScreen(e.clientX, e.clientY);
        if (hit) {
          const tapForce = tool === 'paddle' ? 0.98 : tool === 'cane' ? 0.92 : 0.80;
          this.emitSlap(hit, e.clientX, e.clientY, tapForce, 0, 0);
          this.lastSlapTime = performance.now();
        }
      }
    };

    el.addEventListener('pointerup', handleUp);
    el.addEventListener('pointercancel', handleUp);

    el.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        this.cb.onZoomDelta(e.deltaY * 0.0018);
      },
      { passive: false }
    );
  }

  private updateCursorTransform(dt: number): void {
    if (!this.cursorEl || !this.cursorVisible) return;
    const cfg = CURSOR_CONFIG[this.activeTool];

    const follow = 1 - Math.exp(-dt * 34);
    this.cursorSmoothX += (this.cursorX - this.cursorSmoothX) * follow;
    this.cursorSmoothY += (this.cursorY - this.cursorSmoothY) * follow;
    this.cursorTilt *= Math.exp(-dt * 11);

    if (this.strikeAnim > 0.001) {
      this.strikeAnim = Math.max(0, this.strikeAnim - dt * 6.5);
    }
    // Crisp strike snap curve: fast inward slap + elastic rebound
    const strikePulse = Math.sin(this.strikeAnim * Math.PI);
    const rot = this.cursorTilt + cfg.strikeRot * strikePulse;
    const scale = 1.0 - 0.15 * strikePulse;

    const axPct = (cfg.anchorX * 100).toFixed(1);
    const ayPct = (cfg.anchorY * 100).toFixed(1);
    this.cursorEl.style.transform = `translate3d(${this.cursorSmoothX.toFixed(1)}px, ${this.cursorSmoothY.toFixed(1)}px, 0) translate(${axPct}%, ${ayPct}%) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    this.cursorEl.style.filter = `drop-shadow(0 ${(14 - 10 * strikePulse).toFixed(1)}px ${(20 - 12 * strikePulse).toFixed(1)}px rgba(0, 0, 0, ${(0.42 + 0.16 * strikePulse).toFixed(2)}))`;
  }

  public renderFx(dt: number): void {
    this.updateCursorTransform(dt);

    const ctx = this.fxCtx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // 1. Sleek swipe arc trail
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age > 0.15) this.trail.splice(i, 1);
    }
    if (this.trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < this.trail.length; i++) {
        const p0 = this.trail[i - 1];
        const p1 = this.trail[i];
        const alpha = Math.max(0, 1 - p1.age / 0.15) * 0.40;
        const width = Math.max(1.5, (1 - p1.age / 0.15) * 8.5);
        ctx.strokeStyle = `rgba(255, 185, 200, ${alpha.toFixed(3)})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Subtle impact shockwave ring + G-force readout
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.duration) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      const rad = r.radius + (r.maxRadius - r.radius) * ease;
      const alpha = (1 - t) * 0.65;

      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(1, 2.2 * (1 - t));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      if (r.label) {
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.font = '600 11px "Inter", -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.label, r.x, r.y - rad * 0.25 - 6);
      }
      ctx.restore();
    }
  }
}
