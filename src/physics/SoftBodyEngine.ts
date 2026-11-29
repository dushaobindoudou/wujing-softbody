import * as THREE from 'three';
import type { PhysicsParams, SlapEvent } from '../types';

/**
 * Dual-layer real-time viscoelastic soft-body physics engine:
 *  Layer 1: Coupled bilateral 3D harmonic oscillators (left & right hemispheres) with
 *           volume-preserving Poisson bulge and cross-cleft momentum transfer.
 *  Layer 2: 72x72 2D damped elastic surface wave PDE + lateral shear wave field,
 *           uploaded every frame as a Float32 RGBA DataTexture for GPU vertex deformation,
 *           pixel-sharp normal perturbation, and live stress-strain heatmap rendering.
 */
export class SoftBodyEngine {
  public readonly gridSize = 72;
  private readonly cellCount: number;

  // 2D Surface Wave PDE fields (normal displacement h, velocity vh)
  private h: Float32Array;
  private vh: Float32Array;
  // Lateral shear displacement & velocity (skin drag along swipe direction)
  private sx: Float32Array;
  private vsx: Float32Array;
  private sy: Float32Array;
  private vsy: Float32Array;
  // Local strain / energy envelope for vivid stress heatmap
  private stress: Float32Array;

  // Packed RGBA Float32 DataTexture:
  //   R = normal wave displacement h
  //   G = lateral shear X
  //   B = lateral shear Y
  //   A = elastic strain / kinetic stress intensity [0..1+]
  private texData: Float32Array;
  public readonly waveTexture: THREE.DataTexture;

  // Layer 1: Coupled bilateral bulk oscillators (left & right cheeks)
  public readonly leftDisp = new THREE.Vector3();
  public readonly leftVel = new THREE.Vector3();
  public readonly rightDisp = new THREE.Vector3();
  public readonly rightVel = new THREE.Vector3();

  // Telemetry readouts
  public peakGForce = 0;
  public currentEnergy = 0;

  constructor() {
    this.cellCount = this.gridSize * this.gridSize;
    this.h = new Float32Array(this.cellCount);
    this.vh = new Float32Array(this.cellCount);
    this.sx = new Float32Array(this.cellCount);
    this.vsx = new Float32Array(this.cellCount);
    this.sy = new Float32Array(this.cellCount);
    this.vsy = new Float32Array(this.cellCount);
    this.stress = new Float32Array(this.cellCount);

    this.texData = new Float32Array(this.cellCount * 4);
    // Use NearestFilter + manual bilinear interpolation in GLSL so FloatType works on 100% of WebGL2 GPUs
    this.waveTexture = new THREE.DataTexture(
      this.texData,
      this.gridSize,
      this.gridSize,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.waveTexture.minFilter = THREE.NearestFilter;
    this.waveTexture.magFilter = THREE.NearestFilter;
    this.waveTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.waveTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.waveTexture.needsUpdate = true;
  }

  /** Inject an instantaneous slap impulse (indent + elastic shockwave + bilateral momentum) */
  public applySlap(ev: SlapEvent, params: PhysicsParams): void {
    const f = Math.min(1.85, Math.max(0.15, ev.force));
    const toolBoost = ev.tool === 'paddle' ? 1.28 : ev.tool === 'cane' ? 1.18 : 1.0;
    const effectiveForce = f * toolBoost;

    // 1. Bilateral bulk impulse (compression into -Z + tangential swipe follow-through)
    const rightRatio = THREE.MathUtils.smoothstep(ev.uvX, 0.34, 0.66);
    const leftRatio = 1.0 - rightRatio;

    const bulkScale = ev.tool === 'cane' ? 0.82 : 1.0;
    const impZ = -1.65 * effectiveForce * bulkScale;
    const impX = ev.dirX * 1.25 * effectiveForce * bulkScale;
    const impY = ev.dirY * 0.92 * effectiveForce * bulkScale;

    // Primary side receives strong impulse, opposite side gets sympathetic kick
    const lFactor = Math.max(0.14, leftRatio);
    const rFactor = Math.max(0.14, rightRatio);

    this.leftVel.x += impX * lFactor;
    this.leftVel.y += impY * lFactor;
    this.leftVel.z += impZ * lFactor;

    this.rightVel.x += impX * rFactor;
    this.rightVel.y += impY * rFactor;
    this.rightVel.z += impZ * rFactor;

    // 2. Inject crisp indentation & radial shockwave into the 72x72 surface wave grid
    const N = this.gridSize;
    const cx = ev.uvX * (N - 1);
    const cy = ev.uvY * (N - 1);

    const cosA = Math.cos(-ev.angle);
    const sinA = Math.sin(-ev.angle);

    // Palm: wide elliptical; Paddle: sleek oblong; Cane: razor-narrow elongated linear snap!
    const rx = ev.tool === 'cane' ? 2.5 : ev.tool === 'paddle' ? 5.2 : 6.4;
    const ry = ev.tool === 'cane' ? 13.5 : ev.tool === 'paddle' ? 9.5 : 7.8;
    const radiusCells = Math.ceil(Math.max(rx, ry) * 2.4);

    const minX = Math.max(1, Math.floor(cx - radiusCells));
    const maxX = Math.min(N - 2, Math.ceil(cx + radiusCells));
    const minY = Math.max(1, Math.floor(cy - radiusCells));
    const maxY = Math.min(N - 2, Math.ceil(cy + radiusCells));

    const caneCrisp = ev.tool === 'cane' ? 1.22 : 1.0;
    const waveImpulse = (-4.75 * caneCrisp * effectiveForce) / Math.sqrt(params.stiffness);
    const shearScale = 2.85 * effectiveForce;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        // Rotate into hand/paddle/cane local frame
        const lx = dx * cosA - dy * sinA;
        const ly = dx * sinA + dy * cosA;
        const r2 = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
        if (r2 > 5.0) continue;

        const idx = y * N + x;
        // Mexican-hat-like volume-preserving profile: sharp inward dent at center, slight outward bulge at rim!
        const gCore = Math.exp(-r2 * 1.25);
        const gRim = Math.exp(-Math.pow(Math.sqrt(r2) - 1.15, 2) * 3.2) * 0.28;

        this.vh[idx] += waveImpulse * (gCore - gRim);
        this.vsx[idx] += ev.dirX * shearScale * gCore;
        this.vsy[idx] += ev.dirY * shearScale * gCore;
        this.stress[idx] = Math.min(2.2, this.stress[idx] + effectiveForce * 1.25 * gCore);
      }
    }

    this.peakGForce = Math.max(this.peakGForce * 0.65, effectiveForce * 6.8);
  }

  public step(dt: number, params: PhysicsParams): void {
    const clampedDt = Math.min(dt, 0.033);
    const substeps = 3;
    const hDt = clampedDt / substeps;

    // --- Layer 1: Coupled Bilateral Harmonic Oscillators ---
    // Natural angular frequency ~ 17 - 25 rad/s feels authentically flesh-like (not slow gelatin)
    const omega = 19.5 * Math.sqrt(params.stiffness);
    const kSpring = omega * omega;
    const cDamp = 2.0 * params.damping * omega;
    const kCouple = kSpring * 0.24; // Cross-cleft bilateral coupling!

    for (let s = 0; s < substeps; s++) {
      // Acceleration for Left cheek
      const lax =
        -kSpring * this.leftDisp.x -
        cDamp * this.leftVel.x +
        kCouple * (this.rightDisp.x - this.leftDisp.x);
      const lay =
        -kSpring * this.leftDisp.y -
        cDamp * this.leftVel.y +
        kCouple * (this.rightDisp.y - this.leftDisp.y);
      const laz =
        -kSpring * 1.15 * this.leftDisp.z -
        cDamp * this.leftVel.z +
        kCouple * 0.65 * (this.rightDisp.z - this.leftDisp.z);

      // Acceleration for Right cheek
      const rax =
        -kSpring * this.rightDisp.x -
        cDamp * this.rightVel.x +
        kCouple * (this.leftDisp.x - this.rightDisp.x);
      const ray =
        -kSpring * this.rightDisp.y -
        cDamp * this.rightVel.y +
        kCouple * (this.leftDisp.y - this.rightDisp.y);
      const raz =
        -kSpring * 1.15 * this.rightDisp.z -
        cDamp * this.rightVel.z +
        kCouple * 0.65 * (this.leftDisp.z - this.rightDisp.z);

      this.leftVel.x += lax * hDt;
      this.leftVel.y += lay * hDt;
      this.leftVel.z += laz * hDt;
      this.leftDisp.x = THREE.MathUtils.clamp(this.leftDisp.x + this.leftVel.x * hDt, -0.22, 0.22);
      this.leftDisp.y = THREE.MathUtils.clamp(this.leftDisp.y + this.leftVel.y * hDt, -0.20, 0.20);
      this.leftDisp.z = THREE.MathUtils.clamp(this.leftDisp.z + this.leftVel.z * hDt, -0.24, 0.20);

      this.rightVel.x += rax * hDt;
      this.rightVel.y += ray * hDt;
      this.rightVel.z += raz * hDt;
      this.rightDisp.x = THREE.MathUtils.clamp(this.rightDisp.x + this.rightVel.x * hDt, -0.22, 0.22);
      this.rightDisp.y = THREE.MathUtils.clamp(this.rightDisp.y + this.rightVel.y * hDt, -0.20, 0.20);
      this.rightDisp.z = THREE.MathUtils.clamp(this.rightDisp.z + this.rightVel.z * hDt, -0.24, 0.20);
    }

    // --- Layer 2: 2D Damped Elastic Surface Wave PDE ---
    const N = this.gridSize;
    // Stability condition: c2 * hDt^2 < 0.25 -> keep c2 safely bounded
    const c2 = 185.0 * params.waveSpeed * params.waveSpeed;
    const kRestore = 235.0 * params.stiffness;
    const dampWave = 3.7 + params.damping * 15.8;
    const c2Shear = 85.0 * params.waveSpeed * params.waveSpeed;
    const kRestoreShear = 290.0 * params.stiffness;
    const dampShear = 6.2 + params.damping * 20.0;

    let energySum = 0;

    for (let s = 0; s < substeps; s++) {
      for (let y = 1; y < N - 1; y++) {
        const row = y * N;
        for (let x = 1; x < N - 1; x++) {
          const idx = row + x;

          // 5-point Laplacian for normal wave
          const hc = this.h[idx];
          const lapH =
            this.h[idx - 1] + this.h[idx + 1] + this.h[idx - N] + this.h[idx + N] - 4.0 * hc;

          const accH = c2 * lapH - kRestore * hc - dampWave * this.vh[idx];
          this.vh[idx] += accH * hDt;

          // Lateral shear wave
          const sxc = this.sx[idx];
          const lapSx =
            this.sx[idx - 1] + this.sx[idx + 1] + this.sx[idx - N] + this.sx[idx + N] - 4.0 * sxc;
          this.vsx[idx] += (c2Shear * lapSx - kRestoreShear * sxc - dampShear * this.vsx[idx]) * hDt;

          const syc = this.sy[idx];
          const lapSy =
            this.sy[idx - 1] + this.sy[idx + 1] + this.sy[idx - N] + this.sy[idx + N] - 4.0 * syc;
          this.vsy[idx] += (c2Shear * lapSy - kRestoreShear * syc - dampShear * this.vsy[idx]) * hDt;
        }
      }

      // Integrate positions & enforce absorbing soft boundary
      for (let y = 1; y < N - 1; y++) {
        const row = y * N;
        for (let x = 1; x < N - 1; x++) {
          const idx = row + x;
          this.h[idx] = THREE.MathUtils.clamp(this.h[idx] + this.vh[idx] * hDt, -0.35, 0.35);
          this.sx[idx] = THREE.MathUtils.clamp(this.sx[idx] + this.vsx[idx] * hDt, -0.25, 0.25);
          this.sy[idx] = THREE.MathUtils.clamp(this.sy[idx] + this.vsy[idx] * hDt, -0.25, 0.25);
        }
      }
    }

    // Pack RGBA float DataTexture & compute live stress energy
    const stressDecay = Math.exp(-clampedDt * 3.4);
    for (let i = 0; i < this.cellCount; i++) {
      const hv = this.h[i];
      const vhv = this.vh[i];
      const sxv = this.sx[i];
      const syv = this.sy[i];

      // Combine wave amplitude, kinetic velocity, and decayed impact stress for scientific heatmap
      const liveStrain = Math.abs(hv) * 6.5 + Math.abs(vhv) * 0.38 + Math.hypot(sxv, syv) * 3.2;
      this.stress[i] = Math.max(this.stress[i] * stressDecay, liveStrain);

      const o = i * 4;
      this.texData[o] = hv;
      this.texData[o + 1] = sxv;
      this.texData[o + 2] = syv;
      this.texData[o + 3] = Math.min(2.0, this.stress[i]);

      energySum += hv * hv + vhv * vhv * 0.015;
    }

    const bulkEnergy =
      this.leftVel.lengthSq() +
      this.rightVel.lengthSq() +
      (this.leftDisp.lengthSq() + this.rightDisp.lengthSq()) * 40.0;

    this.currentEnergy = THREE.MathUtils.clamp(
      (Math.sqrt(energySum * 0.8 + bulkEnergy * 2.5) / 3.8) * 100,
      0,
      100
    );
    this.peakGForce = Math.max(0, this.peakGForce * Math.exp(-clampedDt * 0.85));

    this.waveTexture.needsUpdate = true;
  }

  public reset(): void {
    this.h.fill(0);
    this.vh.fill(0);
    this.sx.fill(0);
    this.vsx.fill(0);
    this.sy.fill(0);
    this.vsy.fill(0);
    this.stress.fill(0);
    this.texData.fill(0);
    this.leftDisp.set(0, 0, 0);
    this.leftVel.set(0, 0, 0);
    this.rightDisp.set(0, 0, 0);
    this.rightVel.set(0, 0, 0);
    this.peakGForce = 0;
    this.currentEnergy = 0;
    this.waveTexture.needsUpdate = true;
  }
}
