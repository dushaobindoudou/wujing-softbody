import * as THREE from 'three';
import './style.css';

import { SlapAudioEngine } from './audio/SlapAudioEngine';
import { loadRealAnatomyAssets } from './geometry/loadRealAnatomy';
import { SlapController } from './interaction/SlapController';
import { ErythemaBuffer } from './physics/ErythemaBuffer';
import { SoftBodyEngine } from './physics/SoftBodyEngine';
import { createSoftBodyMaterial } from './shaders/softBodyMaterial';
import { createSkinPBRTextures } from './textures/skinTextures';
import { createFabricTextures } from './textures/fabricTextures';
import {
  GLUTE_SHAPES,
  PANTY_SHADER_IDS,
  SKIN_TONES,
  STOCKING_SHADER_IDS,
  type GluteShapeId,
  type PantyStyleId,
  type PhysicsParams,
  type RenderMode,
  type SkinToneId,
  type SlapEvent,
  type StockingStyleId,
  type ToolMode,
} from './types';
import { HudController, type StudioThemeId } from './ui/HudController';

// Strictly constrained studio rear-arc camera bounds:
//   - Azimuth theta: [-0.86, +0.86] rad (~±49° rear 3/4 arc) — NEVER flips to front!
//   - Polar phi: [1.46, 1.60] rad — frames waist -> hips -> glutes -> thigh-high stockings, NEVER shows top/bottom cutoffs!
const THETA_MIN = -0.86;
const THETA_MAX = 0.86;
const PHI_MIN = 1.46;
const PHI_MAX = 1.60;
const RADIUS_MIN = 3.05;
const RADIUS_MAX = 3.68;

const SHAPE_MORPH_TARGETS: Record<GluteShapeId, THREE.Vector3> = {
  heart: new THREE.Vector3(0, 0, 0),
  round: new THREE.Vector3(1, 0, 0),
  square: new THREE.Vector3(0, 1, 0),
  athletic: new THREE.Vector3(0, 0, 1),
};

async function bootstrap(): Promise<void> {
  const glCanvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
  const fxCanvas = document.getElementById('fx-canvas') as HTMLCanvasElement;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  // 30° FOV = 85mm studio portrait lens (zero wide-angle distortion!)
  const camera = new THREE.PerspectiveCamera(
    30,
    window.innerWidth / window.innerHeight,
    0.1,
    30
  );

  // Load real CC0 MakeHuman female GLB + 3 real 2048px female skin photographs + Poly Haven CC0 Studio HDRI
  const [skinTextures, fabricTextures, realAssets] = await Promise.all([
    Promise.resolve(createSkinPBRTextures()),
    Promise.resolve(createFabricTextures()),
    loadRealAnatomyAssets(),
  ]);

  const softBody = new SoftBodyEngine();
  const erythema = new ErythemaBuffer();
  const audio = new SlapAudioEngine();

  let currentSkin: SkinToneId = 'asian';
  let currentShape: GluteShapeId = 'heart';
  let currentPanty: PantyStyleId = 'thong';
  let currentStocking: StockingStyleId = 'thigh_black';
  let currentRenderMode: RenderMode = 'studio';
  let currentTool: ToolMode = 'palm';

  let demoEnabled = false;
  let demoTimer = 0;
  let demoSide = 0;
  let comboCount = 0;
  let lastComboTime = 0;
  let cameraPunch = 0;

  const params: PhysicsParams = {
    stiffness: GLUTE_SHAPES.heart.defaultStiffness,
    damping: GLUTE_SHAPES.heart.defaultDamping,
    waveSpeed: 1.0,
    denier: 20,
    gloss: SKIN_TONES.asian.defaultGloss,
    erythemaGain: SKIN_TONES.asian.defaultErythema,
  };

  const shaderMaterial = createSoftBodyMaterial(
    softBody.waveTexture,
    erythema.texture,
    skinTextures,
    fabricTextures,
    realAssets.skinMaps[currentSkin],
    realAssets.dermisField,
    realAssets.skinGrain,
    realAssets.skinPhoto,
    realAssets.studioEnvSoft,
    softBody.gridSize
  );

  const bodyMesh = new THREE.Mesh(realAssets.geometry, shaderMaterial);
  scene.add(bodyMesh);

  // Smooth real-time morph weights between the 4 real MakeHuman female buttock shapes
  const morphCurrent = new THREE.Vector3(0, 0, 0);
  const morphTarget = new THREE.Vector3(0, 0, 0);

  const camTarget = { theta: 0.28, phi: 1.53, radius: 3.36, lookY: -0.18 };
  const camCurrent = { ...camTarget };

  const syncUniforms = () => {
    shaderMaterial.uniforms.uSkinTone.value = SKIN_TONES[currentSkin].shaderId;
    shaderMaterial.uniforms.uSkinMap.value = realAssets.skinMaps[currentSkin];
    shaderMaterial.uniforms.uPantyStyle.value = PANTY_SHADER_IDS[currentPanty];
    shaderMaterial.uniforms.uStockingStyle.value = STOCKING_SHADER_IDS[currentStocking];
    shaderMaterial.uniforms.uDenier.value = params.denier;
    shaderMaterial.uniforms.uGloss.value = params.gloss;
    shaderMaterial.uniforms.uErythemaGain.value = params.erythemaGain;

    const rMap: Record<RenderMode, number> = { studio: 0, wireframe: 1, heatmap: 2 };
    shaderMaterial.uniforms.uRenderMode.value = rMap[currentRenderMode];
  };

  const handleSlap = (ev: SlapEvent) => {
    softBody.applySlap(ev, params);
    erythema.recordSlap(ev);
    audio.playSlap(ev, currentPanty, currentStocking);

    const now = performance.now();
    comboCount = now - lastComboTime < 2300 ? comboCount + 1 : 1;
    lastComboTime = now;

    if (ev.force > 0.72) {
      cameraPunch = Math.min(0.055, cameraPunch + (ev.force - 0.55) * 0.026);
    }
  };

  const controller = new SlapController(glCanvas, fxCanvas, camera, {
    getTargetMesh: () => bodyMesh,
    getTool: () => currentTool,
    onSlap: handleSlap,
    onHover: (uvX, uvY, active) => {
      shaderMaterial.uniforms.uHoverUv.value.set(uvX, uvY);
      shaderMaterial.uniforms.uHoverActive.value = active ? 1.0 : 0.0;
    },
    onOrbitDelta: (dx, dy) => {
      camTarget.theta = THREE.MathUtils.clamp(camTarget.theta - dx * 0.0068, THETA_MIN, THETA_MAX);
      camTarget.phi = THREE.MathUtils.clamp(camTarget.phi - dy * 0.0025, PHI_MIN, PHI_MAX);
      handRecover = 0;
      hud.syncAngleSlider(camTarget.theta);
    },
    onZoomDelta: (delta) => {
      camTarget.radius = THREE.MathUtils.clamp(camTarget.radius + delta, RADIUS_MIN, RADIUS_MAX);
      handRecover = 0;
    },
  });

  const hud = new HudController(params, {
    onSkinToneChange: (skin) => {
      currentSkin = skin;
      params.gloss = SKIN_TONES[skin].defaultGloss;
      params.erythemaGain = SKIN_TONES[skin].defaultErythema;
      hud.syncSliders(params);
      syncUniforms();
    },
    onGluteShapeChange: (shape) => {
      currentShape = shape;
      morphTarget.copy(SHAPE_MORPH_TARGETS[shape]);
      params.stiffness = GLUTE_SHAPES[shape].defaultStiffness;
      params.damping = GLUTE_SHAPES[shape].defaultDamping;
      hud.syncSliders(params);
      syncUniforms();
    },
    onPantyChange: (panty) => {
      currentPanty = panty;
      syncUniforms();
    },
    onStockingChange: (stocking) => {
      currentStocking = stocking;
      if (stocking === 'thigh_black' || stocking === 'pantyhose_black') {
        params.denier = 20;
      } else if (stocking === 'thigh_white' || stocking === 'pantyhose_white') {
        params.denier = 24;
      }
      hud.syncSliders(params);
      syncUniforms();
    },
    onRenderModeChange: (mode) => {
      currentRenderMode = mode;
      syncUniforms();
    },
    onThemeChange: (theme: StudioThemeId) => {
      const fills: Record<StudioThemeId, number> = {
        suite: 0x5c4a3e,
        ivory: 0xb5aaa0,
        velvet: 0x4a1e26,
      };
      shaderMaterial.uniforms.uStudioFill.value.setHex(fills[theme]);
    },
    onToolChange: (tool) => {
      currentTool = tool;
      controller.setTool(tool);
    },
    onAngleChange: (theta) => {
      camTarget.theta = THREE.MathUtils.clamp(theta, THETA_MIN, THETA_MAX);
    },
    onSoundToggle: (enabled) => {
      audio.enabled = enabled;
    },
    onDemoToggle: (enabled) => {
      demoEnabled = enabled;
      demoTimer = 0.08;
    },
    onCoolDown: () => {
      erythema.coolDown();
      comboCount = 0;
    },
    onParamsChange: (next) => {
      Object.assign(params, next);
      syncUniforms();
    },
  });

  syncUniforms();

  // Pre-warm audio context & decode Foley/vocal bank on very first interaction so the 1st slap plays immediately!
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true, capture: true });
  // Preload photographic bokeh backdrops for seamless switching
  ['/bg/bg_suite.jpg', '/bg/bg_ivory.jpg', '/bg/bg_velvet.jpg'].forEach((src) => {
    const img = new Image();
    img.src = src;
  });

  const triggerSyntheticSlap = (uvX: number, uvY: number, force: number, dirX: number) => {
    const worldX = (uvX - 0.5) * 1.65;
    const worldY = -1.25 + uvY * 2.30;
    const worldZ = 0.52;
    const proj = new THREE.Vector3(worldX, worldY, worldZ).project(camera);
    const screenX = (proj.x * 0.5 + 0.5) * window.innerWidth;
    const screenY = (-proj.y * 0.5 + 0.5) * window.innerHeight;

    const toolAngles: Record<ToolMode, number> = {
      palm: 0.66,
      paddle: 0.72,
      cane: 0.78,
    };

    const ev: SlapEvent = {
      uvX,
      uvY,
      force,
      dirX,
      dirY: -0.18,
      angle: toolAngles[currentTool],
      tool: currentTool,
      side: uvX < 0.5 ? 'left' : 'right',
      screenX,
      screenY,
    };
    handleSlap(ev);
    controller.spawnImpactVisuals(screenX, screenY, force);
    controller.triggerStrikeAnim();
  };

  (window as unknown as Record<string, unknown>).__ELASTICA__ = {
    triggerSlap: triggerSyntheticSlap,
    setSkin: (s: SkinToneId) => document.querySelector<HTMLButtonElement>(`[data-skin="${s}"]`)?.click(),
    setShape: (sh: GluteShapeId) => {
      document.querySelector<HTMLButtonElement>(`[data-shape="${sh}"]`)?.click();
      morphCurrent.copy(SHAPE_MORPH_TARGETS[sh]);
    },
    setPanty: (p: PantyStyleId) => document.querySelector<HTMLButtonElement>(`[data-panty="${p}"]`)?.click(),
    setStocking: (st: StockingStyleId) => document.querySelector<HTMLButtonElement>(`[data-stocking="${st}"]`)?.click(),
    setRenderMode: (m: RenderMode) => document.querySelector<HTMLButtonElement>(`[data-render="${m}"]`)?.click(),
    setTool: (t: ToolMode) => document.querySelector<HTMLButtonElement>(`[data-tool="${t}"]`)?.click(),
    setTheme: (th: StudioThemeId) => document.querySelector<HTMLButtonElement>(`[data-theme="${th}"]`)?.click(),
    setLang: (l: 'zh' | 'en') => hud.setLanguage(l),
    setPreviewCursor: (x: number, y: number, visible = true) => controller.setPreviewCursor(x, y, visible),
    setAngle: (theta: number) => {
      camTarget.theta = THREE.MathUtils.clamp(theta, THETA_MIN, THETA_MAX);
      camCurrent.theta = camTarget.theta;
      hud.syncAngleSlider(camTarget.theta);
    },
    coolDown: () => erythema.coolDown(),
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    controller.resizeFx();
  });

  let prevTime = performance.now();
  let telemetryAccum = 0;

  // Handheld camera micro-motion: layered low-frequency sine phases give the
  // frame a living "shot on a real DSLR in the studio" feel (≈1.2Hz sway +
  // ≈2.7Hz micro-bob, amplitude kept far below any nausea threshold).
  let handPhaseA = Math.random() * Math.PI * 2;
  let handPhaseB = Math.random() * Math.PI * 2;
  let handRecover = 1.0;

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsedSec = now * 0.001;

    if (demoEnabled) {
      demoTimer -= dt;
      if (demoTimer <= 0) {
        const isRight = demoSide % 2 === 1;
        const uvX = isRight ? 0.67 + (Math.random() - 0.5) * 0.05 : 0.33 + (Math.random() - 0.5) * 0.05;
        const uvY = 0.52 + (Math.random() - 0.5) * 0.07;
        const force = 0.75 + Math.random() * 0.55;
        triggerSyntheticSlap(uvX, uvY, force, isRight ? -0.85 : 0.85);
        demoSide += 1;
        demoTimer = 0.62 + Math.random() * 0.30;
      }
    }

    softBody.step(dt, params);
    erythema.step(dt);

    // Smooth real-time morphing between real female buttock shapes!
    const morphLerp = 1 - Math.exp(-dt * 8.0);
    morphCurrent.lerp(morphTarget, morphLerp);

    shaderMaterial.uniforms.uTime.value = elapsedSec;
    shaderMaterial.uniforms.uLeftDisp.value.copy(softBody.leftDisp);
    shaderMaterial.uniforms.uRightDisp.value.copy(softBody.rightDisp);
    shaderMaterial.uniforms.uMorphWeights.value.copy(morphCurrent);

    bodyMesh.position.y = Math.sin(elapsedSec * 1.25) * 0.007;

    const lerpFactor = 1 - Math.exp(-dt * 9.0);
    camCurrent.theta += (camTarget.theta - camCurrent.theta) * lerpFactor;
    camCurrent.phi += (camTarget.phi - camCurrent.phi) * lerpFactor;
    camCurrent.radius += (camTarget.radius - camCurrent.radius) * lerpFactor;

    cameraPunch *= Math.exp(-dt * 15.0);
    const portraitScale = camera.aspect < 0.78 ? Math.min(1.48, 0.86 / Math.max(0.44, camera.aspect)) : 1.0;
    const rEff = camCurrent.radius * portraitScale - cameraPunch;
    const sinPhi = Math.sin(camCurrent.phi);
    camera.position.set(
      rEff * sinPhi * Math.sin(camCurrent.theta),
      camCurrent.lookY + rEff * Math.cos(camCurrent.phi),
      rEff * sinPhi * Math.cos(camCurrent.theta)
    );

    // Handheld sway: organic phase drift (never repeating), recovered smoothly
    // after any user orbit/zoom input so control always feels tight.
    handPhaseA += dt * (7.4 + Math.sin(elapsedSec * 0.21) * 1.3);
    handPhaseB += dt * (16.8 + Math.sin(elapsedSec * 0.13 + 2.0) * 2.6);
    handRecover += (1.0 - handRecover) * Math.min(1.0, dt * 2.2);
    const swayX =
      (Math.sin(handPhaseA) * 0.0015 + Math.sin(handPhaseB * 0.73 + 0.6) * 0.0007) * handRecover;
    const swayY =
      (Math.sin(handPhaseA * 0.81 + 1.3) * 0.0010 + Math.sin(handPhaseB * 1.17) * 0.0006) * handRecover;
    camera.position.x += swayX * rEff;
    camera.position.y += swayY * rEff;
    camera.lookAt(0, camCurrent.lookY + swayY * 0.4, 0.06);

    renderer.render(scene, camera);
    controller.renderFx(dt);

    if (comboCount > 0 && now - lastComboTime > 2600) comboCount = 0;

    telemetryAccum += dt;
    if (telemetryAccum >= 0.05) {
      telemetryAccum = 0;
      hud.updateTelemetry(
        softBody.peakGForce,
        softBody.currentEnergy,
        erythema.simulatedTemp,
        comboCount
      );
    }
  };

  requestAnimationFrame(animate);
}

void bootstrap();
