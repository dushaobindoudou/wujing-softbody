import * as THREE from 'three';
import type { SkinPBRTextures } from '../textures/skinTextures';
import type { FabricTextures } from '../textures/fabricTextures';

const vertexShader = /* glsl */ `
  attribute vec2 aSimUv;
  attribute vec4 aSoftness; // x: wave compliance, y: left bulk, z: right bulk, w: posterior mask
  attribute vec3 aMorphRound;
  attribute vec3 aMorphSquare;
  attribute vec3 aMorphAthletic;

  uniform sampler2D uWaveTex;
  uniform float uGridSize;
  uniform vec3 uLeftDisp;
  uniform vec3 uRightDisp;
  uniform vec3 uMorphWeights; // x=round, y=square, z=athletic (all 0 = heart)
  uniform int uPantyStyle;    // 0=none, 1=thong, 2=brief, 3=bikini, 4=boyshort
  uniform int uStockingStyle; // 0=none, 1=thigh_black, 2=pantyhose_black, 3=thigh_white, 4=pantyhose_white, 5=fishnet

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vBaseNormal;
  varying vec2 vSkinUv;
  varying vec2 vSimUv;
  varying vec4 vSoftness;
  varying float vWaveH;
  varying float vStress;
  varying float vStretch;

  vec4 sampleWaveBilinear(vec2 uv) {
    vec2 clamped = clamp(uv, vec2(0.005), vec2(0.995));
    vec2 f = clamped * (uGridSize - 1.0);
    vec2 i0 = floor(f);
    vec2 frac = f - i0;
    vec2 inv = 1.0 / vec2(uGridSize);

    vec4 c00 = texture2D(uWaveTex, (i0 + vec2(0.5, 0.5)) * inv);
    vec4 c10 = texture2D(uWaveTex, (i0 + vec2(1.5, 0.5)) * inv);
    vec4 c01 = texture2D(uWaveTex, (i0 + vec2(0.5, 1.5)) * inv);
    vec4 c11 = texture2D(uWaveTex, (i0 + vec2(1.5, 1.5)) * inv);

    return mix(mix(c00, c10, frac.x), mix(c01, c11, frac.x), frac.y);
  }

  // Physical garment displacement:
  //   1. Soft flesh indentation ("勒肉感") along elastic bands
  //   2. Cloth thickness elevation & raised hem ridge
  //   3. Realistic gluteal-cleft cloth bridging for brief/bikini/boyshort (so fabric stretches naturally instead of vacuum-sucking like paint!)
  vec3 computeGarmentDisplacement(vec3 p, vec3 n) {
    float indent = 0.0;
    float cleftBridgeZ = 0.0;
    float ax = abs(p.x);

    // 1. Thigh-high stocking top band gently hugging upper-mid thigh
    if (uStockingStyle == 1 || uStockingStyle == 3 || uStockingStyle == 5) {
      float cuffY = -0.68 + 0.015 * cos(p.x * 3.0);
      float dy = p.y - cuffY;
      float squeeze = exp(-pow(dy / 0.024, 2.0));
      float bulgeAbove = exp(-pow((dy - 0.044) / 0.044, 2.0));
      indent += (-0.0064 * squeeze + 0.0046 * bulgeAbove);
    }

    // 2. Panty waistband indentation + physical cloth loft + cleft bridging
    if (uPantyStyle != 0) {
      float waistY = (uPantyStyle == 4)
        ? 0.45 - 0.03 * exp(-pow(ax / 0.38, 2.0))
        : (uPantyStyle == 1 || uPantyStyle == 3)
          ? 0.34 + 0.14 * smoothstep(0.16, 0.86, ax)
          : 0.40 + 0.08 * smoothstep(0.20, 0.88, ax);

      float dyW = p.y - waistY;
      float wSqueeze = exp(-pow(dyW / 0.020, 2.0));
      float wBulgeAbove = exp(-pow((dyW - 0.038) / 0.038, 2.0));
      indent += (-0.0056 * wSqueeze + 0.0036 * wBulgeAbove);

      float postMask = smoothstep(-0.10, 0.22, p.z);

      if (uPantyStyle == 2) {
        // Cotton brief: cloth thickness + gentle tension bridging across upper/mid cleft
        float legCutY = -0.43 + 0.70 * pow(smoothstep(0.05, 0.88, ax), 1.15);
        float inCloth = smoothstep(0.015, -0.015, p.y - waistY) * smoothstep(-0.015, 0.015, p.y - legCutY);
        float hemRidge = (exp(-pow(dyW / 0.014, 2.0)) + exp(-pow((p.y - legCutY) / 0.014, 2.0))) * 0.0032;
        indent += inCloth * 0.0045 + hemRidge * inCloth;
        float cleftZone = exp(-pow(ax / 0.145, 2.0)) * inCloth * postMask * smoothstep(-0.42, 0.02, p.y);
        cleftBridgeZ += cleftZone * 0.028;
      } else if (uPantyStyle == 3) {
        // Silk bikini: slender raised fabric + modest cleft bridging
        float triBot = -0.43 + 0.78 * pow(smoothstep(0.04, 0.56, ax), 1.10);
        float inTri = smoothstep(0.015, -0.015, p.y - (waistY + 0.01)) * smoothstep(-0.015, 0.015, p.y - triBot) * postMask;
        indent += inTri * 0.0038;
        float cleftZone = exp(-pow(ax / 0.125, 2.0)) * inTri * smoothstep(-0.38, 0.05, p.y);
        cleftBridgeZ += cleftZone * 0.016;
      } else if (uPantyStyle == 4) {
        // Athletic boyshort: thicker modal jersey + raised waistband + strong smooth cleft span
        float hemY = -0.34 + 0.06 * smoothstep(0.15, 0.86, ax);
        float inShort = smoothstep(0.015, -0.015, p.y - waistY) * smoothstep(-0.015, 0.015, p.y - hemY);
        float wbLift = exp(-pow((p.y - (waistY - 0.042)) / 0.036, 2.0)) * 0.0038;
        float hemLift = exp(-pow((p.y - hemY) / 0.015, 2.0)) * 0.0032;
        indent += inShort * 0.0055 + (wbLift + hemLift) * inShort;
        float cleftZone = exp(-pow(ax / 0.155, 2.0)) * inShort * postMask * smoothstep(-0.36, 0.08, p.y);
        cleftBridgeZ += cleftZone * 0.036;
      }
    }

    return n * indent + vec3(0.0, 0.0, cleftBridgeZ);
  }

  void main() {
    vSkinUv = uv;
    vSimUv = aSimUv;
    vSoftness = aSoftness;

    // Smoothly blend real MakeHuman anatomical morph targets (heart -> round / square / athletic)
    vec3 morphedPos =
      position +
      aMorphRound * uMorphWeights.x +
      aMorphSquare * uMorphWeights.y +
      aMorphAthletic * uMorphWeights.z;
    vLocalPos = morphedPos;

    vec4 wave = sampleWaveBilinear(aSimUv);
    float waveH = wave.r;
    vec2 shear = wave.gb;
    float stress = wave.a;

    // 1. Bilateral coupled bulk displacement
    vec3 bulk = uLeftDisp * aSoftness.y + uRightDisp * aSoftness.z;

    // Volume-preserving Poisson radial bulge when compressed along -Z
    float compL = max(0.0, -uLeftDisp.z) * aSoftness.y;
    float compR = max(0.0, -uRightDisp.z) * aSoftness.z;
    vec2 radialL = normalize(vec2(morphedPos.x + 0.42, morphedPos.y + 0.02) + vec2(1e-4));
    vec2 radialR = normalize(vec2(morphedPos.x - 0.42, morphedPos.y + 0.02) + vec2(1e-4));
    vec3 poissonBulge = vec3(radialL * compL + radialR * compR, 0.0) * 0.36;

    // 2. Surface elastic wave along outward normal + lateral skin-drag shear
    float compliance = aSoftness.x;
    vec3 waveDisp = normal * (waveH * 0.24 * compliance);
    vec3 shearDisp = vec3(shear.x, shear.y, 0.0) * (0.14 * compliance);

    // 3. Physical garment thickness, elastic indentation & cleft tension bridging
    vec3 garmentDisp = computeGarmentDisplacement(morphedPos, normal);
    vec3 displaced = morphedPos + garmentDisp + bulk + poissonBulge + waveDisp + shearDisp;

    float bulkMag = length(bulk);
    vWaveH = waveH * compliance;
    vStress = max(stress * compliance, bulkMag * 4.5);
    vStretch = clamp(abs(waveH) * 2.8 * compliance + bulkMag * 2.6, 0.0, 1.0);

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPos.xyz;
    vBaseNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  uniform sampler2D uWaveTex;
  uniform sampler2D uErythemaTex;
  uniform sampler2D uSSSLut;
  uniform sampler2D uMicroMap;
  uniform sampler2D uSkinMap;
  uniform sampler2D uDermisField;
  uniform sampler2D uSkinGrain;
  uniform sampler2D uSkinPhoto;
  uniform sampler2D uEnvSoft;
  uniform sampler2D uNylonTex;
  uniform sampler2D uSatinTex;
  uniform sampler2D uCottonTex;
  uniform sampler2D uModalTex;
  uniform sampler2D uFishnetTex;
  uniform sampler2D uLaceTex;

  uniform float uGridSize;
  uniform float uTime;

  uniform int uSkinTone;      // 0=asian, 1=caucasian, 2=black
  uniform int uPantyStyle;    // 0=none, 1=thong, 2=brief, 3=bikini, 4=boyshort
  uniform int uStockingStyle; // 0=none, 1=thigh_black, 2=pantyhose_black, 3=thigh_white, 4=pantyhose_white, 5=fishnet
  uniform int uRenderMode;    // 0=studio, 1=wireframe, 2=heatmap

  uniform float uDenier;       // 8..80
  uniform float uGloss;        // 0.15..1.0
  uniform float uErythemaGain; // 0..2.0
  uniform vec2 uHoverUv;       // soft hovering palm shadow position in simUv
  uniform float uHoverActive;  // 0..1 hover shadow visibility
  uniform vec3 uStudioFill;    // ambient studio cyclorama bounce tint (slate-teal / warm-cream / dark)

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vBaseNormal;
  varying vec2 vSkinUv;
  varying vec2 vSimUv;
  varying vec4 vSoftness;
  varying float vWaveH;
  varying float vStress;
  varying float vStretch;

  const float PI = 3.14159265359;
  const float TAU = 6.28318530718;

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  vec4 sampleWave(vec2 uv) {
    vec2 clamped = clamp(uv, vec2(0.005), vec2(0.995));
    vec2 f = clamped * (uGridSize - 1.0);
    vec2 i0 = floor(f);
    vec2 frac = f - i0;
    vec2 inv = 1.0 / vec2(uGridSize);

    vec4 c00 = texture2D(uWaveTex, (i0 + vec2(0.5, 0.5)) * inv);
    vec4 c10 = texture2D(uWaveTex, (i0 + vec2(1.5, 0.5)) * inv);
    vec4 c01 = texture2D(uWaveTex, (i0 + vec2(0.5, 1.5)) * inv);
    vec4 c11 = texture2D(uWaveTex, (i0 + vec2(1.5, 1.5)) * inv);

    return mix(mix(c00, c10, frac.x), mix(c01, c11, frac.x), frac.y);
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // ============================================================
  // Reference-fabric knit tools (ported from the reverse-engineered
  // fabric lab): anti-aliased band functions draw real knitting loops
  // at any scale; value noise gives yarn slubs & marl.
  // ============================================================
  float knitBand(float phase) {
    return cos(phase * TAU) * exp(-3.2 * pow(fwidth(phase), 2.0));
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
      mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x),
      f.y
    );
  }

  // High-density nylon knit: knit loops, filament shading, slubs & wale stripes.
  // x=knit density, y=loop filament, z=slub yarn unevenness, w=wale stripe.
  vec4 knitDetailRef(vec2 uv) {
    vec2 yarn = uv * vec2(242.0, 660.0);
    float knit =
      knitBand(yarn.y + 0.24 * cos(TAU * yarn.x)) * 0.55 +
      knitBand(2.0 * yarn.x + abs(fract(yarn.y) - 0.5)) * 0.45;
    vec2 footprint = fwidth(yarn);
    float resolved = 1.0 - smoothstep(0.19, 0.58, max(footprint.x, footprint.y));
    float course = fract(yarn.y);
    float needle = abs(fract(yarn.x + 0.5) - 0.5);
    float yarnPath = 0.09 + 0.27 * sin(3.14159 * course);
    float filament = exp(-pow((needle - yarnPath) / 0.090, 2.0));
    float slub = (valueNoise(vec2(uv.x * 47.0, uv.y * 1160.0)) - 0.5) * exp(-fwidth(uv.y) * 410.0);
    return vec4(knit, resolved * (filament - 0.30), slub, knitBand(uv.x * 157.0 + 0.10 * sin(TAU * uv.y * 12.0)));
  }

  // Elongated studio reflections follow the knit direction (wale = leg axis,
  // course = circumferential) — the silky "pulled nylon" streak.
  float stripReflection(vec3 L, vec3 V, vec3 N, vec3 wale, vec3 course, float width, float lengthwise) {
    vec3 H = normalize(L + V);
    vec2 slope = vec2(dot(H, course) / width, dot(H, wale) / lengthwise);
    return exp(-dot(slope, slope)) * smoothstep(-0.15, 0.30, dot(N, L)) * smoothstep(0.16, 0.70, dot(N, H));
  }

  // Reference panty knit: real loop courses around the pelvis + marl yarn blend.
  // x=fiber loop intensity (for albedo & normal bump), y=marl yarn blending,
  // z=loop normal bump along course direction.
  vec3 pantyKnitDetail(vec2 posXY) {
    vec2 yarn = vec2(posXY.x * 708.0, posXY.y * 297.0);
    float wale = knitBand(yarn.x + 0.19 * cos(TAU * yarn.y));
    float course = knitBand(yarn.y + 0.23 * cos(TAU * yarn.x));
    float fiber = 0.60 * wale + 0.40 * course;
    vec2 tex = vec2(posXY.x * 150.0, posXY.y * 46.0);
    float marl =
      0.55 * (valueNoise(tex * vec2(2.0, 4.0)) - 0.5) +
      0.45 * (valueNoise(tex * vec2(1.5, 11.0)) - 0.5);
    return vec3(fiber, marl, wale * 0.048 + course * 0.030);
  }

  vec3 turboHeatmap(float x) {
    x = clamp(x, 0.0, 1.0);
    vec3 c0 = vec3(0.06, 0.07, 0.22);
    vec3 c1 = vec3(0.07, 0.48, 0.86);
    vec3 c2 = vec3(0.11, 0.86, 0.64);
    vec3 c3 = vec3(0.99, 0.84, 0.20);
    vec3 c4 = vec3(0.98, 0.16, 0.36);

    if (x < 0.25) return mix(c0, c1, x / 0.25);
    if (x < 0.50) return mix(c1, c2, (x - 0.25) / 0.25);
    if (x < 0.75) return mix(c2, c3, (x - 0.50) / 0.25);
    return mix(c3, c4, (x - 0.75) / 0.25);
  }

  // Sample pre-convolved real Poly Haven Studio HDRI (silky softbox radiance, ZERO harsh chrome lamp blotches!)
  vec2 dirToEquirect(vec3 d) {
    float phi = atan(d.z, d.x) + 1.85;
    float u = fract(phi / (2.0 * PI) + 0.5);
    float v = clamp(asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5, 0.02, 0.98);
    return vec2(u, v);
  }

  vec3 sampleStudioDiffuse(vec3 n) {
    return texture2D(uEnvSoft, dirToEquirect(n)).rgb * 2.2;
  }

  vec3 sampleStudioSpec(vec3 r, float roughness) {
    vec2 uv = dirToEquirect(r);
    vec3 softSpec = texture2D(uEnvSoft, uv).rgb * 2.2;
    return softSpec;
  }

  // --- GGX Microfacet PBR ---
  float D_GGX(float NdotH, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-5);
  }

  float G_SchlickGGX(float NdotV, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
  }

  float G_Smith(float NdotV, float NdotL, float roughness) {
    return G_SchlickGGX(NdotV, roughness) * G_SchlickGGX(NdotL, roughness);
  }

  vec3 F_Schlick(float cosTheta, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  }

  vec3 evalSoftboxDualGGX(
    vec3 N, vec3 V, vec3 L,
    float rBroad, float rSharp,
    float f0Val, float softboxWidth, float specWeight
  ) {
    float NdotL = max(dot(N, L), 0.0);
    if (NdotL <= 0.0001) return vec3(0.0);
    float NdotV = max(dot(N, V), 0.001);
    vec3 H = normalize(V + L);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);

    float rb = clamp(rBroad + softboxWidth, 0.28, 0.98);
    float rs = clamp(rSharp + softboxWidth * 0.85, 0.22, 0.90);

    float normB = (rBroad * rBroad) / (rb * rb);
    float normS = (rSharp * rSharp) / (rs * rs);

    vec3 F = F_Schlick(HdotV, vec3(f0Val));
    float spec1 = (D_GGX(NdotH, rb) * G_Smith(NdotV, NdotL, rb)) / max(4.0 * NdotV * NdotL, 0.001) * mix(1.0, normB, 0.45);
    float spec2 = (D_GGX(NdotH, rs) * G_Smith(NdotV, NdotL, rs)) / max(4.0 * NdotV * NdotL, 0.001) * mix(1.0, normS, 0.55);

    return F * (spec1 * 0.68 + spec2 * 0.32) * NdotL * specWeight;
  }

  void computeDetailedFrame(
    vec3 Nbase, vec3 pos, vec2 simUv, vec2 skinUv, float compliance, float microNormalGain,
    out vec3 outN, out vec3 outT, out vec3 outB, out float outCavity, out float outRoughVar, out float outWaveLap
  ) {
    vec3 dp1 = dFdx(pos);
    vec3 dp2 = dFdy(pos);

    // Tangent frame 1: Distortion-free MakeHuman anatomical UV frame for silky skin pores
    vec2 sUv1 = dFdx(skinUv);
    vec2 sUv2 = dFdy(skinUv);
    vec3 dp2perp = cross(dp2, Nbase);
    vec3 dp1perp = cross(Nbase, dp1);
    vec3 Ts = dp2perp * sUv1.x + dp1perp * sUv2.x;
    vec3 Bs = dp2perp * sUv1.y + dp1perp * sUv2.y;
    float invSkin = inversesqrt(max(dot(Ts, Ts), dot(Bs, Bs)) + 1e-6);
    Ts *= invSkin;
    Bs *= invSkin;
    outT = Ts;
    outB = Bs;

    // Tangent frame 2: Posterior wave UV frame for elastic ripple normal slopes
    vec2 wUv1 = dFdx(simUv);
    vec2 wUv2 = dFdy(simUv);
    vec3 Tw = dp2perp * wUv1.x + dp1perp * wUv2.x;
    vec3 Bw = dp2perp * wUv1.y + dp1perp * wUv2.y;
    float invWave = inversesqrt(max(dot(Tw, Tw), dot(Bw, Bw)) + 1e-6);
    Tw *= invWave;
    Bw *= invWave;

    float eps = 1.0 / uGridSize;
    float hC = sampleWave(simUv).r;
    float hL = sampleWave(simUv - vec2(eps, 0.0)).r;
    float hR = sampleWave(simUv + vec2(eps, 0.0)).r;
    float hD = sampleWave(simUv - vec2(0.0, eps)).r;
    float hU = sampleWave(simUv + vec2(0.0, eps)).r;

    float dhdu = (hR - hL) * 0.5 * 7.2 * compliance;
    float dhdv = (hU - hD) * 0.5 * 7.2 * compliance;
    outWaveLap = (hL + hR + hD + hU - 4.0 * hC) * compliance;

    // 2-Scale Human Skin Microstructure calibrated to MakeHuman posterior UV density (~0.25 UV span):
    // Crisp pinpoint epidermal pores (42x) + fine criss-cross dermal micro-lines (16x)
    vec4 microFine = texture2D(uMicroMap, skinUv * 42.0);
    vec4 microMed  = texture2D(uMicroMap, skinUv * 16.0 + vec2(0.37, 0.19));
    vec2 mNorm = ((microFine.rg * 2.0 - 1.0) * 0.68 + (microMed.rg * 2.0 - 1.0) * 0.32) * microNormalGain;
    outCavity = mix(microMed.b, microFine.b, 0.72);
    outRoughVar = mix(microFine.a, microMed.a, 0.62);

    outN = normalize(Nbase - Tw * dhdu - Bw * dhdv - Ts * mNorm.x - Bs * mNorm.y);
  }

  // Subtle 5-tap editorial skin retouch filter: removes low-res JPEG blotches on raw photo textures
  // while preserving organic anatomical shading (crisp skin pores are supplied cleanly by uMicroMap!)
  vec3 sampleRetouchedSkin(vec2 uv, float smoothRadius) {
    vec3 c0 = texture2D(uSkinMap, uv).rgb;
    if (smoothRadius <= 0.0001) return toLinear(c0);
    vec3 c1 = texture2D(uSkinMap, uv + vec2( smoothRadius,  smoothRadius * 0.5)).rgb;
    vec3 c2 = texture2D(uSkinMap, uv + vec2(-smoothRadius, -smoothRadius * 0.5)).rgb;
    vec3 c3 = texture2D(uSkinMap, uv + vec2(-smoothRadius * 0.5,  smoothRadius)).rgb;
    vec3 c4 = texture2D(uSkinMap, uv + vec2( smoothRadius * 0.5, -smoothRadius)).rgb;
    vec3 avg = (c0 * 0.32 + (c1 + c2 + c3 + c4) * 0.17);
    return toLinear(avg);
  }

  // ============================================================
  // Reference-project skin field modulation (ported from the reverse-engineered
  // fabric lab): dermis is a packed field texture (R=perfusion/blood flow,
  // G=pigmentation, B=follicle height) that breathes life into the flat photo
  // albedo; grain supplies real skin micro-normals; photo adds macro detail.
  // ============================================================
  vec3 modulateSkinFields(vec3 albedoLin, vec2 skinUv) {
    // Multi-scale dermis field calibrated to posterior UV patch (~0.25 UV span):
    // organic capillary blood perfusion + subtle melanin/freckle drift + micro-follicle pores!
    vec3 dFine = texture2D(uDermisField, skinUv * 4.8 + vec2(0.11, 0.23)).rgb;
    vec3 dBroad = texture2D(uDermisField, skinUv * 1.8 + vec2(0.37, 0.41)).rgb;
    float blood = (dFine.r - 0.5) * 1.15 + (dBroad.r - 0.5) * 0.90;
    float pigment = (dFine.g - 0.5) * 0.92 + (dBroad.g - 0.5) * 0.56;
    float follicle = max(0.0, 0.545 - dFine.b);

    // Living capillary warmth + organic melanin variation + subtle dark pore follicles
    albedoLin *= 1.0 + blood * vec3(0.068, -0.095, -0.082);
    albedoLin *= 1.0 - pigment * vec3(0.105, 0.132, 0.122);
    albedoLin *= 1.0 - follicle * vec3(0.24, 0.28, 0.25) * 0.62;

    // 2-scale photographed real skin grain & micro-tonal variation (eliminates flat CG porcelain!)
    float detailMed  = texture2D(uSkinPhoto, skinUv * 5.8).r - 0.502;
    float detailFine = texture2D(uSkinPhoto, skinUv * 16.5 + vec2(0.23, 0.61)).r - 0.502;
    albedoLin *= 1.0 + detailMed * 0.22 + detailFine * 0.14;

    return clamp(albedoLin, 0.0, 1.2);
  }

  // Real skin-grain micro-normals + organic criss-cross Langer's epidermal micro-facets
  // (breaks up smooth CG surfaces into genuine velvety human skin texture like the photographed hand!)
  vec2 grainNormalSlope(vec2 skinUv, out float outMicroFacet) {
    vec3 gFine = texture2D(uSkinGrain, skinUv * 32.0).rgb;
    vec3 gMed  = texture2D(uSkinGrain, skinUv * 13.0 + vec2(0.31, 0.17)).rgb;

    // Subtle organic criss-cross epidermal micro-lines (Langer's tension diamond facets)
    vec2 wUv = skinUv * 185.0 + (gMed.rg - 0.5) * 4.5;
    float d1 = sin(wUv.x * 0.86 + wUv.y * 0.52);
    float d2 = sin(wUv.x * 0.55 - wUv.y * 0.84);
    float facet = d1 * d2; // fine diamond skin micro-facets
    outMicroFacet = clamp(facet * 0.5 + 0.5, 0.0, 1.0);

    vec2 facetGrad = vec2(
      cos(wUv.x * 0.86 + wUv.y * 0.52) * d2 * 0.86 + d1 * cos(wUv.x * 0.55 - wUv.y * 0.84) * 0.55,
      cos(wUv.x * 0.86 + wUv.y * 0.52) * d2 * 0.52 - d1 * cos(wUv.x * 0.55 - wUv.y * 0.84) * 0.84
    ) * 0.11;

    vec2 slope = (gFine.rg - 0.502) * 0.78 + (gMed.rg - 0.502) * 0.36 + facetGrad;
    return slope;
  }

  // Anatomical blush distribution for the posterior: natural rosy warmth on the
  // lower-glute sweep, inner thighs and sacral area — before any slap erythema.
  vec3 anatomicalSkinWarmth() {
    float ax = abs(vLocalPos.x);
    // Lower-glute natural rosy sweep (just above the infragluteal fold)
    float gluteBlush =
      exp(-pow((vLocalPos.y + 0.10) / 0.34, 2.0)) *
      smoothstep(0.10, 0.42, vLocalPos.z) *
      smoothstep(0.62, 0.18, ax);
    // Inner-thigh delicate warmth
    float innerThigh =
      exp(-pow(vLocalPos.x / 0.15, 2.0)) *
      smoothstep(-0.30, -0.85, vLocalPos.y);
    // Subtle golden tone on the lumbar / upper posterior
    float golden = 0.16 * smoothstep(0.40, 0.95, vLocalPos.y) * smoothstep(0.02, 0.40, vLocalPos.z);

    float warmth = 0.30 * gluteBlush + 0.22 * innerThigh;
    return vec3(
      warmth * vec3(0.055, -0.045, -0.040) +
      golden * vec3(0.018, 0.006, -0.012)
    );
  }

  // Subtle anatomical AO reinforcing cleft, inner thighs, and delicate sacral dimples of Venus
  float computeAnatomyAO() {
    float cleftAO =
      exp(-pow(vLocalPos.x / 0.095, 2.0)) *
      smoothstep(0.42, 0.14, vLocalPos.y) *
      smoothstep(-0.52, -0.24, vLocalPos.y) *
      smoothstep(0.02, 0.30, vLocalPos.z);

    float innerThighAO =
      exp(-pow(vLocalPos.x / 0.13, 2.0)) *
      smoothstep(-0.38, -0.78, vLocalPos.y);

    float dimpleAO =
      exp(-pow((abs(vLocalPos.x) - 0.19) / 0.075, 2.0) - pow((vLocalPos.y - 0.56) / 0.068, 2.0)) *
      smoothstep(0.02, 0.26, vLocalPos.z);

    return clamp(1.0 - 0.22 * cleftAO - 0.20 * innerThighAO - 0.11 * dimpleAO, 0.54, 1.0);
  }

  // ============================================================
  // BAKED REAL FABRIC TEXTILES (seamless woven tiles, mipmapped)
  // ============================================================
  // Sample dense French Chantilly lace coverage [0=open hole, ~0.35=fine bobbinet tulle, 0.72..1.0=embroidered floral filigree]
  float sampleLaceRaw(vec2 posXY, bool _light) {
    vec2 lUv = posXY * 5.2;
    vec3 col = texture2D(uLaceTex, lUv).rgb;
    return clamp(smoothstep(0.04, 0.88, col.r), 0.0, 1.0);
  }

  float sampleLaceCoverage(bool light) {
    return sampleLaceRaw(vLocalPos.xy, light);
  }

  // 3D embroidered lace thread normal relief gradient
  vec2 sampleLaceGrad(bool light) {
    float e = 0.0022;
    float lx = sampleLaceRaw(vLocalPos.xy + vec2(e, 0.0), light) - sampleLaceRaw(vLocalPos.xy - vec2(e, 0.0), light);
    float ly = sampleLaceRaw(vLocalPos.xy + vec2(0.0, e), light) - sampleLaceRaw(vLocalPos.xy - vec2(0.0, e), light);
    return vec2(lx, ly);
  }

  float sampleFishnetAt(vec2 posXY) {
    vec3 col = texture2D(uFishnetTex, vec2(posXY.x * 30.0, posXY.y * 40.0)).rgb;
    return clamp(dot(col, vec3(0.299, 0.587, 0.114)) * 1.48, 0.0, 1.0);
  }

  float sampleFishnetCoverage() {
    return sampleFishnetAt(vLocalPos.xy);
  }

  vec2 sampleFishnetGrad() {
    float e = 0.0014;
    float gx = sampleFishnetAt(vLocalPos.xy + vec2(e, 0.0)) - sampleFishnetAt(vLocalPos.xy - vec2(e, 0.0));
    float gy = sampleFishnetAt(vLocalPos.xy + vec2(0.0, e)) - sampleFishnetAt(vLocalPos.xy - vec2(0.0, e));
    return vec2(gx, gy);
  }

  float sampleNylonWeave() {
    vec3 col = texture2D(uNylonTex, vec2(vLocalPos.x * 190.0, vLocalPos.y * 190.0)).rgb;
    return clamp(dot(col, vec3(0.299, 0.587, 0.114)) * 1.35, 0.0, 1.18);
  }

  float sampleClothWeaveAt(vec2 posXY, float fabricId) {
    vec3 col;
    if (fabricId < 0.5) {
      col = texture2D(uLaceTex, posXY * 5.2).rgb;
    } else if (fabricId < 1.5) {
      // Ribbed combed cotton: clear vertical 2x1 knit wales at authentic fashion scale!
      col = texture2D(uCottonTex, vec2(posXY.x * 22.0, posXY.y * 18.0)).rgb;
    } else if (fabricId < 2.5) {
      // Fine woven silk charmeuse bias twill
      col = texture2D(uSatinTex, vec2(posXY.x * 38.0 + posXY.y * 14.0, posXY.y * 38.0 - posXY.x * 14.0)).rgb;
    } else {
      // Heather athletic modal interlock jersey
      col = texture2D(uModalTex, vec2(posXY.x * 26.0, posXY.y * 24.0)).rgb;
    }
    return clamp(dot(col, vec3(0.299, 0.587, 0.114)) * 1.42, 0.0, 1.4);
  }

  float sampleClothWeave(float fabricId) {
    return sampleClothWeaveAt(vLocalPos.xy, fabricId);
  }

  // Procedural fabric tension & ruched drapery height field (breaks up smooth body-paint look!)
  float evalClothDrapery(vec2 p, float fabricId) {
    float ax = abs(p.x);
    if (fabricId > 1.5 && fabricId < 2.5) {
      // Silk bikini: gorgeous ruched center-back gather + radiating fan-shaped silk pleats across both cheeks!
      float ang = atan(p.y - 0.06, ax + 0.055);
      float ruche = sin(ang * 14.0 + ax * 8.5) * exp(-ax * 2.2) * smoothstep(-0.38, 0.25, p.y);
      float hipPull = sin((p.y - 0.34 * ax) * 28.0) * smoothstep(0.18, 0.65, ax) * 0.42;
      return (ruche * 0.85 + hipPull * 0.45);
    } else if (fabricId < 1.5 && fabricId > 0.5) {
      // Cotton brief: gentle organic tension wrinkles along hip & under-cheek curves
      float f1 = sin((p.y + ax * 0.62) * 24.0 + sin(p.x * 9.0) * 0.6) * 0.38;
      float f2 = sin((p.y - ax * 0.35) * 34.0) * 0.22;
      float cleftSoft = exp(-pow(ax / 0.16, 2.0)) * sin(p.y * 26.0) * 0.26;
      return (f1 + f2 + cleftSoft) * smoothstep(-0.44, -0.10, p.y);
    } else {
      // Boyshort: subtle horizontal tension creases under glute fold + center seam puckering
      float underFold = exp(-pow((p.y + 0.24) / 0.09, 2.0)) * sin((p.y + 0.24) * 78.0 + ax * 4.5) * 0.45;
      float seamGather = exp(-pow(ax / 0.055, 2.0)) * sin(p.y * 42.0) * 0.24;
      return underFold + seamGather;
    }
  }

  vec2 evalClothDraperyGrad(vec2 p, float fabricId) {
    float e = 0.004;
    float dx = evalClothDrapery(p + vec2(e, 0.0), fabricId) - evalClothDrapery(p - vec2(e, 0.0), fabricId);
    float dy = evalClothDrapery(p + vec2(0.0, e), fabricId) - evalClothDrapery(p - vec2(0.0, e), fabricId);
    return vec2(dx, dy) / (2.0 * e);
  }

  // Twin-needle topstitching dash pattern along hem/seam edges
  float evalStitchDash(float coord, float distToLine, float lineHalfW) {
    float line = 1.0 - smoothstep(lineHalfW * 0.5, lineHalfW, abs(distToLine));
    float dash = smoothstep(0.32, 0.55, abs(sin(coord * 210.0)));
    return line * dash;
  }

  vec4 evalPantyLayer(vec3 p) {
    if (uPantyStyle == 0) return vec4(0.0);

    float ax = abs(p.x);
    float postMask = smoothstep(-0.25, 0.16, p.z);

    if (uPantyStyle == 1) {
      // === 1. DELICATE FRENCH CHANTILLY LACE THONG ===
      float topY = 0.34 + 0.14 * smoothstep(0.14, 0.86, ax);
      float bandHalfH = 0.044 + 0.020 * exp(-pow(ax / 0.22, 2.0));
      float dBand = abs(p.y - topY) - bandHalfH;
      float scallop = 0.0048 * sin(p.x * 92.0);
      float bandShape = 1.0 - smoothstep(-0.003, 0.005, dBand + scallop);

      float tTop = topY - bandHalfH * 0.22;
      float stringHalfW = mix(0.0085, 0.125, pow(smoothstep(0.16, tTop, p.y), 1.38));
      float dString = ax - stringHalfW;
      float stringY = smoothstep(-0.50, -0.36, p.y) * smoothstep(topY + 0.015, topY - 0.015, p.y);
      float stringShape = (1.0 - smoothstep(-0.0025, 0.0045, dString)) * stringY * postMask;

      float rawMask = max(bandShape, stringShape);
      float dEdge = min(abs(dBand + scallop), max(dString, p.y - tTop));
      // Soften cast shadow inside the deep gluteal cleft so the cleft never looks crushed pitch-black!
      float cleftDamp = smoothstep(0.02, 0.11, ax);
      float edgeShadow = (1.0 - smoothstep(0.0, 0.020, dEdge)) * smoothstep(-0.52, -0.36, p.y) * (1.0 - rawMask) * mix(0.28, 1.0, cleftDamp);

      // Cast real subtle lace embroidery drop-shadow onto the skin directly underneath!
      float laceTex = sampleLaceCoverage(false);
      float laceUnderShadow = sampleLaceRaw(p.xy + vec2(0.003, 0.004), false) * rawMask * 0.26 * mix(0.35, 1.0, cleftDamp);
      float picotTrim = smoothstep(0.011, 0.002, abs(dBand + scallop)) * bandShape;
      // Sleek matte-satin elastic micro-band along upper waist edge
      float satinTrim = smoothstep(0.008, 0.002, abs(p.y - (topY + bandHalfH - 0.005))) * bandShape;

      float lowerCleftMask = smoothstep(0.22, 0.08, p.y);
      float solidString = (1.0 - smoothstep(0.007, 0.016, ax)) * stringShape * lowerCleftMask;

      float alpha = rawMask * clamp(0.24 + laceTex * 0.72 + picotTrim * 0.80 + satinTrim * 0.80 + solidString * 0.72, 0.0, 0.92);
      float shadowTotal = clamp(edgeShadow * 0.34 + laceUnderShadow, 0.0, 0.42);
      return vec4(alpha, shadowTotal, clamp(picotTrim + satinTrim + solidString * 0.85, 0.0, 1.0), 0.0);
    }

    if (uPantyStyle == 2) {
      // === 2. MATTE RIBBED COMBED COTTON CHEEKY BRIEF ===
      float waistY = 0.40 + 0.08 * smoothstep(0.20, 0.88, ax);
      float legCutY = -0.43 + 0.70 * pow(smoothstep(0.05, 0.88, ax), 1.15);
      float dTop = p.y - waistY;
      float dBot = legCutY - p.y;
      float dShape = max(dTop, dBot);

      float mask = 1.0 - smoothstep(-0.003, 0.004, dShape);
      // Distinct 1.8cm ribbed elastic waistband + folded leg-opening binding
      float waistBand = (1.0 - smoothstep(0.0, 0.042, abs(dTop))) * smoothstep(-0.045, -0.002, dTop) * mask;
      float legTrim = (1.0 - smoothstep(0.0, 0.022, abs(dBot))) * mask;
      float trim = clamp(waistBand + legTrim, 0.0, 1.0);
      float shadow = (1.0 - smoothstep(0.0, 0.026, abs(dShape))) * (1.0 - mask) * 0.44;
      return vec4(mask, shadow, trim, 1.0);
    }

    if (uPantyStyle == 3) {
      // === 3. BORDEAUX SILK CHARMEUSE RUCHED TIE-SIDE BIKINI ===
      float waistY = 0.33 + 0.14 * smoothstep(0.16, 0.88, ax);
      // Delicate dual-cord silk hip strap + subtle outer hip tie knot flare
      float dStrap = abs(p.y - waistY) - 0.015;
      float strapMask = 1.0 - smoothstep(-0.002, 0.003, dStrap);

      float triBot = -0.43 + 0.78 * pow(smoothstep(0.04, 0.56, ax), 1.10);
      float dTri = max(p.y - (waistY + 0.012), triBot - p.y);
      float triMask = (1.0 - smoothstep(-0.003, 0.004, dTri)) * postMask;

      float mask = max(strapMask, triMask);
      float trim = strapMask + (1.0 - smoothstep(0.0, 0.017, abs(dTri))) * triMask;
      float dEdge = min(abs(dStrap), abs(dTri));
      float shadow = (1.0 - smoothstep(0.0, 0.024, dEdge)) * (1.0 - mask) * 0.42;
      return vec4(mask, shadow, clamp(trim, 0.0, 1.0), 2.0);
    }

    // === 4. SCULPTED ATHLETIC MODAL BOYSHORT ===
    float waistY = 0.45 - 0.03 * exp(-pow(ax / 0.38, 2.0));
    float hemY = -0.34 + 0.06 * smoothstep(0.15, 0.86, ax);
    float dTop = p.y - waistY;
    float dBot = hemY - p.y;
    float dShape = max(dTop, dBot);

    float mask = 1.0 - smoothstep(-0.003, 0.004, dShape);
    float bandMask = (1.0 - smoothstep(-0.003, 0.004, abs(p.y - (waistY - 0.044)) - 0.044)) * mask;
    float shadow = (1.0 - smoothstep(0.0, 0.026, abs(dShape))) * (1.0 - mask) * 0.44;
    return vec4(mask, shadow, bandMask, 3.0);
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 baseN = normalize(vBaseNormal);
    float ao = computeAnatomyAO();

    // --- RENDER MODE 1: WIREFRAME + ELASTIC DEFORMATION LAB ---
    if (uRenderMode == 1) {
      vec3 N, dT, dB;
      float cav, rv, wLap;
      computeDetailedFrame(baseN, vWorldPos, vSimUv, vSkinUv, vSoftness.x, 0.0, N, dT, dB, cav, rv, wLap);

      vec2 gridUv = vec2(vLocalPos.x * 11.5, vLocalPos.y * 11.5);
      vec2 grid = abs(fract(gridUv - 0.5) - 0.5) / max(fwidth(gridUv), vec2(0.0005));
      float line = 1.0 - min(min(grid.x, grid.y), 1.0);

      vec2 majorUv = gridUv * 0.25;
      vec2 majorG = abs(fract(majorUv - 0.5) - 0.5) / max(fwidth(majorUv), vec2(0.0005));
      float majorLine = 1.0 - min(min(majorG.x, majorG.y), 1.0);

      float stressGlow = clamp(vStress * 1.15, 0.0, 1.0);
      vec3 wireCol = mix(vec3(0.14, 0.80, 0.94), vec3(1.0, 0.24, 0.58), stressGlow);
      float ndv = max(0.0, dot(N, V));
      vec3 bodyFill = mix(vec3(0.035, 0.045, 0.085), vec3(0.15, 0.07, 0.20), stressGlow) +
                      vec3(0.09, 0.24, 0.34) * pow(1.0 - ndv, 2.5);

      vec3 finalWire = mix(
        bodyFill * (0.65 + 0.35 * ao),
        wireCol * (1.1 + 0.75 * stressGlow),
        clamp(line * 0.65 + majorLine * 0.62, 0.0, 1.0)
      );
      gl_FragColor = vec4(finalWire, 1.0);
      return;
    }

    // --- RENDER MODE 2: SCIENTIFIC STRESS & ELASTIC WAVE HEATMAP ---
    if (uRenderMode == 2) {
      vec3 N, dT, dB;
      float cav, rv, wLap;
      computeDetailedFrame(baseN, vWorldPos, vSimUv, vSkinUv, vSoftness.x, 0.0, N, dT, dB, cav, rv, wLap);

      float waveEnergy = clamp(vStress * 0.95 + abs(vWaveH) * 5.2, 0.0, 1.0);
      vec3 heat = turboHeatmap(waveEnergy);

      float ring = abs(fract(vWaveH * 28.0) - 0.5) * 2.0;
      float isoLine = smoothstep(0.84, 0.98, ring) * smoothstep(0.04, 0.24, waveEnergy);
      float shade = (0.48 + 0.52 * clamp(dot(N, normalize(vec3(0.45, 0.62, 0.68))), 0.0, 1.0)) * (0.68 + 0.32 * ao);
      float rim = pow(1.0 - max(0.0, dot(N, V)), 2.6);

      vec2 gUv = vec2(vLocalPos.x * 6.0, vLocalPos.y * 6.0);
      vec2 g = abs(fract(gUv - 0.5) - 0.5) / max(fwidth(gUv), vec2(0.001));
      float gLine = (1.0 - min(min(g.x, g.y), 1.0)) * 0.14;

      vec3 col = heat * shade + vec3(1.0, 0.98, 0.92) * isoLine * 0.55 + vec3(0.32, 0.72, 1.0) * rim * 0.24 + gLine;
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // =========================================================================
    // RENDER MODE 0: REAL PHOTOGRAPHED HUMAN SKIN + POLY HAVEN STUDIO HDRI IBL!
    // =========================================================================

    // 1. Sample REAL 2048x2048 MakeHuman CC0 photographed female skin with minimal blur
    //    (keeps crisp photographic skin detail on light/Asian skin while still smoothing dark-skin JPEG blocks!)
    float retouchR = (uSkinTone == 2) ? 0.0042 : 0.0007;
    vec3 skinAlbedoLin = sampleRetouchedSkin(vSkinUv, retouchR);

    // 1b. Multi-scale dermis perfusion/pigment/follicle + real photographed skin grain modulation
    skinAlbedoLin = modulateSkinFields(skinAlbedoLin, vSkinUv);
    // 1c. Natural anatomical rosy warmth (lower-glute + inner thigh + lumbar gold)
    skinAlbedoLin *= 1.0 + anatomicalSkinWarmth();

    // 2. 2-Scale Voronoi skin micro-pores + live elastic wave normal slope + crisp dermal micro-relief
    vec3 N, skinT, skinB;
    float poreCavity, roughVar, waveLap;
    computeDetailedFrame(baseN, vWorldPos, vSimUv, vSkinUv, vSoftness.x, 0.38, N, skinT, skinB, poreCavity, roughVar, waveLap);

    // 2b. High-frequency photographic skin-grain + Langer's epidermal micro-facets layered over Voronoi pores
    float microFacet;
    vec2 grainSlope = grainNormalSlope(vSkinUv, microFacet);
    N = normalize(N - skinT * grainSlope.x - skinB * grainSlope.y);
    // Subtle micro-facet tonal texture in albedo (genuine matte-velvet human epidermis, NOT airbrushed!)
    skinAlbedoLin *= mix(0.955, 1.035, microFacet);

    // Organic capillary mottling from the real dermis field (pigment channel)
    float dermisPigment = texture2D(uDermisField, vSkinUv * 2.4 + vec2(0.13, 0.29)).g;
    float curvature = clamp(0.28 + 0.34 * (vSoftness.y + vSoftness.z) + 0.14 * (1.0 - ao), 0.16, 0.74);

    // Ethnicity-calibrated optical skin parameters:
    // Soft velvety-matte human epidermal sheen (matches the real photographed hand — ZERO plastic specular spots!)
    vec3 sssTintLin;
    vec3 erythemaFlushLin;
    vec3 erythemaPrintLin;
    float baseRoughBroad;
    float baseRoughSharp;
    float specScaleBase;
    float vellusStrength;

    if (uSkinTone == 0) {
      // Natural warm living Asian skin (balanced warmth, zero muddy dark shadow)
      skinAlbedoLin *= vec3(0.91, 0.85, 0.80);
      sssTintLin = toLinear(vec3(0.94, 0.34, 0.22));
      erythemaFlushLin = toLinear(vec3(0.76, 0.22, 0.21));
      erythemaPrintLin = toLinear(vec3(0.65, 0.10, 0.14));
      baseRoughBroad = 0.64;
      baseRoughSharp = 0.32;
      specScaleBase = 0.44;
      vellusStrength = 0.15;
    } else if (uSkinTone == 1) {
      // Natural luminous rose-ivory Caucasian skin
      skinAlbedoLin *= vec3(0.93, 0.88, 0.86);
      sssTintLin = toLinear(vec3(0.98, 0.30, 0.24));
      erythemaFlushLin = toLinear(vec3(0.82, 0.21, 0.23));
      erythemaPrintLin = toLinear(vec3(0.72, 0.09, 0.14));
      baseRoughBroad = 0.66;
      baseRoughSharp = 0.34;
      specScaleBase = 0.40;
      vellusStrength = 0.17;
    } else {
      // Radiant velvety deep espresso-cocoa melanin (soft natural satin, zero harsh plastic dot!)
      skinAlbedoLin *= vec3(0.88, 0.82, 0.79);
      sssTintLin = toLinear(vec3(0.42, 0.16, 0.09));
      erythemaFlushLin = toLinear(vec3(0.44, 0.12, 0.12));
      erythemaPrintLin = toLinear(vec3(0.52, 0.10, 0.12));
      baseRoughBroad = 0.56;
      baseRoughSharp = 0.26;
      specScaleBase = 0.68;
      vellusStrength = 0.08;
    }

    // 3. 4-Stage Microvascular Erythema + Organic Capillary Mottling + Subtle Dermal Welt Swell Bump!
    vec4 eryth = texture2D(uErythemaTex, vSimUv);
    float postMask = smoothstep(0.04, 0.42, vSoftness.w);
    // Multi-scale biological capillary mottling breaks up smooth print boundaries organically
    float capMottle = 0.66 + 0.34 * dermisPigment + 0.22 * poreCavity;
    float sharpPrint = eryth.r * 1.42 * uErythemaGain * postMask * capMottle;
    float diffuseFlush = eryth.g * 1.45 * uErythemaGain * postMask;
    float blanch = eryth.b * postMask;

    // Microscopic raised welt normal perturbation along freshly slapped erythema edge
    float eStep = 1.0 / 256.0;
    float eL = texture2D(uErythemaTex, vSimUv - vec2(eStep, 0.0)).r;
    float eR = texture2D(uErythemaTex, vSimUv + vec2(eStep, 0.0)).r;
    float eD = texture2D(uErythemaTex, vSimUv - vec2(0.0, eStep)).r;
    float eU = texture2D(uErythemaTex, vSimUv + vec2(0.0, eStep)).r;
    N = normalize(N - skinT * ((eR - eL) * 0.22 * postMask) - skinB * ((eU - eD) * 0.22 * postMask));

    skinAlbedoLin = mix(skinAlbedoLin, skinAlbedoLin * 1.20 + vec3(0.025), clamp(blanch * 0.42, 0.0, 0.42));
    skinAlbedoLin = mix(skinAlbedoLin, erythemaFlushLin, clamp(diffuseFlush * 0.48, 0.0, 0.70));
    skinAlbedoLin = mix(skinAlbedoLin, erythemaPrintLin, clamp(sharpPrint * 0.68, 0.0, 0.82));

    // Subtle temporary micro-crease shading when elastic impact wave compresses flesh!
    float waveCreaseAO = clamp(1.0 + waveLap * 1.8, 0.86, 1.06);

    // 4. Garment contact shadows cast softly onto adjacent skin
    vec4 pantyData = evalPantyLayer(vLocalPos);
    float pantyAlpha = pantyData.r;
    float pantyShadow = pantyData.g;

    float thighCuffShadow = 0.0;
    if (uStockingStyle == 1 || uStockingStyle == 3 || uStockingStyle == 5) {
      float cuffY = -0.68 + 0.015 * cos(vLocalPos.x * 3.0);
      thighCuffShadow = exp(-pow((vLocalPos.y - cuffY - 0.012) / 0.016, 2.0)) * smoothstep(-0.71, -0.67, vLocalPos.y) * 0.28;
    }
    float skinAO = ao * waveCreaseAO * (1.0 - pantyShadow) * (1.0 - thighCuffShadow) * mix(0.76, 1.0, poreCavity);

    // 5. Sculptural DSLR Portrait Studio Lighting (4.6:1 Key-Fill Sculpting + Living Red-Amber SSS Terminator!)
    // Directional upper-left softbox carves genuine 3D curvature & crisp pore micro-shadows (zero flat blown-out wash!)
    vec3 L_key = normalize(vec3(-0.50, 0.52, 0.69));
    vec3 C_key = vec3(1.18, 1.08, 1.00);

    vec3 L_fill = normalize(vec3(0.78, 0.16, 0.60));
    vec3 C_fill = vec3(0.22, 0.23, 0.26);

    vec3 L_rim = normalize(vec3(0.62, 0.48, -0.62));
    vec3 C_rim = vec3(0.82, 0.86, 0.94);

    vec3 L_rim2 = normalize(vec3(-0.76, 0.36, -0.54));
    vec3 C_rim2 = vec3(0.44, 0.46, 0.52);

    vec3 L_bounce = normalize(vec3(0.0, -0.78, 0.62));
    vec3 C_bounce = uStudioFill * 0.24 + vec3(0.06, 0.06, 0.07);

    vec3 sssKey = texture2D(uSSSLut, vec2(dot(N, L_key) * 0.5 + 0.5, curvature)).rgb;
    vec3 sssFill = texture2D(uSSSLut, vec2(dot(N, L_fill) * 0.5 + 0.5, curvature)).rgb;
    vec3 sssRim = texture2D(uSSSLut, vec2(dot(N, L_rim) * 0.5 + 0.5, curvature)).rgb;
    vec3 sssRim2 = texture2D(uSSSLut, vec2(dot(N, L_rim2) * 0.5 + 0.5, curvature)).rgb;
    float diffBounce = clamp((dot(N, L_bounce) + 0.35) / 1.35, 0.0, 1.0);

    // Subtle tactile hovering palm shadow gliding on the skin when cursor approaches!
    float hoverDist = length((vSimUv - uHoverUv) * vec2(1.0, 1.15));
    float hoverShadow = 1.0 - uHoverActive * exp(-pow(hoverDist / 0.11, 2.0)) * 0.18 * postMask;

    vec3 hdriIrradiance = mix(sampleStudioDiffuse(N), uStudioFill * 1.10, 0.34);
    // Living blood-rich subsurface warm glow right across the light-to-shadow terminator!
    float termKey = smoothstep(-0.34, 0.14, dot(N, L_key)) * (1.0 - smoothstep(0.04, 0.52, dot(N, L_key)));

    vec3 diffuseSkin =
      skinAlbedoLin * (
        C_key * sssKey +
        C_fill * sssFill +
        C_rim * sssRim * 0.16 +
        C_rim2 * sssRim2 * 0.12 +
        C_bounce * diffBounce +
        hdriIrradiance * 0.27
      ) * skinAO * hoverShadow +
      sssTintLin * C_key * termKey * 0.026 * skinAO * hoverShadow;

    // Dual-Lobe Human Epidermal Specular: broad soft studio-window velvet sheen (ZERO plastic round hot-spots!)
    float glossEff = clamp(uGloss + diffuseFlush * 0.14 + sharpPrint * 0.06, 0.14, 1.0);
    float rBroad = clamp(baseRoughBroad - (glossEff - 0.44) * 0.14 + (roughVar - 0.5) * 0.14, 0.42, 0.86);
    float rSharp = clamp(baseRoughSharp - (glossEff - 0.44) * 0.08 + (roughVar - 0.5) * 0.12 + (1.0 - microFacet) * 0.06, 0.22, 0.50);
    float specScale = (0.48 + glossEff * 0.74) * specScaleBase * mix(0.54, 1.0, poreCavity) * (0.42 + 0.58 * skinAO);

    vec3 R = reflect(-V, N);
    float NdotV = max(dot(N, V), 0.001);

    vec3 specSkin =
      C_key * evalSoftboxDualGGX(N, V, L_key, rBroad, rSharp, 0.026, 0.22, specScale) +
      C_fill * evalSoftboxDualGGX(N, V, L_fill, rBroad, rSharp, 0.026, 0.28, specScale * 0.50) +
      C_rim * evalSoftboxDualGGX(N, V, L_rim, rBroad, rSharp, 0.026, 0.22, specScale * 0.58) +
      C_rim2 * evalSoftboxDualGGX(N, V, L_rim2, rBroad, rSharp, 0.026, 0.24, specScale * 0.40) +
      sampleStudioSpec(R, rSharp + 0.18) * F_Schlick(NdotV, vec3(0.026)) * specScale * 0.38;

    // Microscopic vellus peach-fuzz rim halo along curved outer silhouette
    float vellus = pow(1.0 - NdotV, 3.4) * (0.35 + 0.65 * max(0.0, dot(N, L_rim) * 0.5 + 0.5));
    vec3 vellusGlow = mix(skinAlbedoLin * 1.9, vec3(0.95, 0.90, 0.88), 0.55) * vellus * vellusStrength;

    vec3 surfaceLit = diffuseSkin + specSkin + vellusGlow;

    // =========================================================================
    // 6. COMPOSITE WEARABLE PANTY LAYER (3D Woven Relief + Ruched Drapery + Charlie/Aniso BRDF!)
    // =========================================================================
    if (pantyAlpha > 0.005) {
      float fabricId = pantyData.a;
      float trimMask = pantyData.b;
      float ax = abs(vLocalPos.x);

      float cWeave = sampleClothWeave(fabricId);
      float fEps = (fabricId < 0.5) ? 0.0022 : 0.0018;
      float wX = sampleClothWeaveAt(vLocalPos.xy + vec2(fEps, 0.0), fabricId) - sampleClothWeaveAt(vLocalPos.xy - vec2(fEps, 0.0), fabricId);
      float wY = sampleClothWeaveAt(vLocalPos.xy + vec2(0.0, fEps), fabricId) - sampleClothWeaveAt(vLocalPos.xy - vec2(0.0, fEps), fabricId);

      // Procedural tension wrinkles & ruched drapery folds for non-lace fabrics
      float drapeH = (fabricId > 0.5) ? evalClothDrapery(vLocalPos.xy, fabricId) : 0.0;
      vec2 dGrad = (fabricId > 0.5) ? evalClothDraperyGrad(vLocalPos.xy, fabricId) : vec2(0.0);

      float bumpGain = (fabricId < 0.5) ? 0.42 : (fabricId < 1.5) ? 0.34 : (fabricId < 2.5) ? 0.14 : 0.24;
      float drapeGain = (fabricId > 1.5 && fabricId < 2.5) ? 0.042 : (fabricId < 1.5 && fabricId > 0.5) ? 0.016 : 0.014;

      // Subtle 3D rounded elastic hem bevel along waistband/leg trim catches studio rim light
      vec3 hemBevel = vec3(0.0, trimMask * 0.16, 0.0);
      vec3 clothN = normalize(
        N
        - skinT * (wX * bumpGain + dGrad.x * drapeGain)
        - skinB * (wY * bumpGain + dGrad.y * drapeGain)
        + hemBevel
      );
      vec3 clothR = reflect(-V, clothN);
      float cNdotV = max(dot(clothN, V), 0.001);

      vec3 clothLit;

      if (fabricId < 0.5) {
        // === 1. BLACK FRENCH CHANTILLY LACE THONG ===
        float motifPop = sampleLaceCoverage(false);
        vec3 clothAlbedo = toLinear(vec3(0.052, 0.047, 0.058)) * (0.78 + 0.52 * motifPop);
        // Delicate charcoal-satin waist trim & slender cleft string (catches soft studio light, never pitch-black!)
        clothAlbedo = mix(clothAlbedo, toLinear(vec3(0.092, 0.084, 0.098)), trimMask * 0.65);

        float ndlK = max(0.0, dot(clothN, L_key));
        float ndlF = max(0.0, dot(clothN, L_fill));
        float ndlR = max(0.0, dot(clothN, L_rim));
        float laceAO = mix(ao, 1.0, 0.52);
        vec3 cDiff = clothAlbedo * (C_key * ndlK + C_fill * ndlF + C_rim * ndlR * 0.28 + hdriIrradiance * 0.56) * laceAO;
        float laceSpecW = mix(0.32, 0.64, trimMask);
        vec3 cSpec =
          C_key * evalSoftboxDualGGX(clothN, V, L_key, 0.48, 0.28, 0.042, 0.22, laceSpecW) +
          C_rim * evalSoftboxDualGGX(clothN, V, L_rim, 0.48, 0.28, 0.042, 0.18, laceSpecW * 0.85) +
          sampleStudioSpec(clothR, 0.46) * F_Schlick(cNdotV, vec3(0.042)) * laceSpecW * 0.42;
        float fuzz = pow(1.0 - cNdotV, 2.5) * 0.12;
        clothLit = cDiff + cSpec + (clothAlbedo + vec3(0.08)) * fuzz;

      } else if (fabricId < 1.5) {
        // === 2. MATTE RIBBED COMBED COTTON CHEEKY BRIEF (Zero plastic shine! Authentic Charlie cotton fuzz!) ===
        float waistY = 0.40 + 0.08 * smoothstep(0.20, 0.88, ax);
        float legCutY = -0.43 + 0.70 * pow(smoothstep(0.05, 0.88, ax), 1.15);

        // Warm soft pearl-heather oatmeal combed cotton with visible 2x1 knit wales
        float ribMod = 0.84 + 0.28 * cWeave;
        vec3 cottonBase = toLinear(vec3(0.78, 0.75, 0.72)) * ribMod;

        // Reference knit loops + marl yarn blend give the cotton real jersey texture
        vec3 knitDetail = pantyKnitDetail(vLocalPos.xy);
        cottonBase *= 1.0 + knitDetail.y * 0.14;
        clothN = normalize(clothN - skinT * (knitDetail.z * 0.6) - skinB * (knitDetail.x * 0.05));
        float knitLoopShade = 1.0 - knitDetail.x * 0.10;

        // Distinct ribbed elastic waistband (fine horizontal elastic tension + twin-needle topstitch)
        float wbDist = waistY - vLocalPos.y;
        float inWaistBand = smoothstep(0.044, 0.036, wbDist) * smoothstep(-0.002, 0.004, wbDist);
        float wbRib = 0.90 + 0.14 * sin(vLocalPos.x * 165.0);
        vec3 wbCol = toLinear(vec3(0.73, 0.70, 0.67)) * wbRib;
        float wbSeamShadow = exp(-pow((wbDist - 0.040) / 0.005, 2.0)) * 0.22;
        float stitchWaist = evalStitchDash(vLocalPos.x, wbDist - 0.036, 0.0038) + evalStitchDash(vLocalPos.x, wbDist - 0.008, 0.0035);

        // Folded leg-opening binding with twin-needle topstitching
        float legDist = vLocalPos.y - legCutY;
        float inLegTrim = smoothstep(0.022, 0.015, legDist) * smoothstep(-0.002, 0.004, legDist);
        float stitchLeg = evalStitchDash(vLocalPos.x * 1.3 + vLocalPos.y, legDist - 0.014, 0.0038);
        float legSeamShadow = exp(-pow((legDist - 0.018) / 0.005, 2.0)) * 0.18;

        // Subtle recessed center-back seam
        float centerSeam = exp(-pow(ax / 0.005, 2.0)) * 0.12;

        vec3 clothAlbedo = mix(cottonBase, wbCol, inWaistBand * 0.88);
        clothAlbedo = mix(clothAlbedo, toLinear(vec3(0.74, 0.71, 0.68)), inLegTrim * 0.45);
        clothAlbedo *= (1.0 - wbSeamShadow - legSeamShadow - centerSeam) * knitLoopShade;
        // Subtle brighter cotton thread topstitch dots
        clothAlbedo = mix(clothAlbedo, toLinear(vec3(0.88, 0.86, 0.84)), clamp((stitchWaist + stitchLeg) * 0.55, 0.0, 0.65));

        // Soft drapery AO inside cloth creases + relaxed cleft AO (cloth bridges smoothly!)
        float drapeAO = clamp(1.0 + drapeH * 0.14, 0.84, 1.08);
        float clothAO = mix(ao, 1.0, 0.34) * drapeAO;

        // Wrap diffuse (cotton scatters light softly through micro-fibers!) + Charlie grazing peach-fuzz sheen, ZERO glossy specular!
        float ndlK = clamp((dot(clothN, L_key) + 0.18) / 1.18, 0.0, 1.0);
        float ndlF = clamp((dot(clothN, L_fill) + 0.22) / 1.22, 0.0, 1.0);
        float ndlR = clamp((dot(clothN, L_rim) + 0.15) / 1.15, 0.0, 1.0);
        float ndlR2 = clamp((dot(clothN, L_rim2) + 0.15) / 1.15, 0.0, 1.0);

        vec3 cDiff = clothAlbedo * (C_key * ndlK * 0.86 + C_fill * ndlF * 0.85 + C_rim * ndlR * 0.24 + C_rim2 * ndlR2 * 0.16 + hdriIrradiance * 0.50) * clothAO;
        // Authentic Charlie velvet-cotton micro-fuzz rim glow (soft grazing scatter!)
        float charlieSheen = pow(1.0 - cNdotV, 2.4) * (0.28 + 0.72 * max(0.0, dot(clothN, L_key) * 0.5 + 0.5));
        vec3 fuzzCol = mix(clothAlbedo, vec3(0.95, 0.92, 0.90), 0.35) * charlieSheen * 0.22;
        clothLit = cDiff + fuzzCol;

      } else if (fabricId < 2.5) {
        // === 3. BORDEAUX SILK CHARMEUSE RUCHED TIE-SIDE BIKINI (Liquid Anisotropic Silk + Pleat Folds!) ===
        float waistY = 0.33 + 0.14 * smoothstep(0.16, 0.88, ax);
        float triBot = -0.43 + 0.78 * pow(smoothstep(0.04, 0.56, ax), 1.10);

        // Deep Bordeaux-garnet base shifting to luminous ruby-rose at grazing silk sheen angles!
        vec3 deepWine = toLinear(vec3(0.32, 0.032, 0.078));
        vec3 sheenRuby = toLinear(vec3(0.76, 0.16, 0.26));
        float fresSilk = pow(1.0 - cNdotV, 1.85);
        vec3 clothAlbedo = mix(deepWine, sheenRuby, fresSilk * 0.65) * (0.90 + 0.18 * cWeave);

        // Ruched center-back seam crease & folded satin edge piping
        float centerRucheSeam = exp(-pow(ax / 0.008, 2.0)) * 0.28;
        float edgePiping = (exp(-pow((vLocalPos.y - triBot) / 0.011, 2.0)) + exp(-pow((vLocalPos.y - waistY) / 0.011, 2.0)));
        float silkStitch = evalStitchDash(vLocalPos.x * 1.2 + vLocalPos.y, vLocalPos.y - triBot - 0.011, 0.0032);
        clothAlbedo *= (1.0 - centerRucheSeam);
        clothAlbedo = mix(clothAlbedo, sheenRuby * 0.75, clamp(edgePiping * 0.32 + silkStitch * 0.22, 0.0, 0.45));

        float drapeAO = clamp(1.0 + drapeH * 0.22, 0.72, 1.16);
        float clothAO = mix(ao, 1.0, 0.22) * drapeAO;

        // Anisotropic silk charmeuse woven sheen (two orthogonal stretched silk fiber bands!)
        vec3 Hk = normalize(L_key + V);
        vec3 Hr = normalize(L_rim + V);
        vec3 silkT = normalize(skinT * 0.82 + skinB * 0.57); // bias-cut silk grain
        float tDotHk = dot(silkT, Hk);
        float tDotHr = dot(silkT, Hr);
        float anisoK = pow(max(0.0, sqrt(max(0.0, 1.0 - tDotHk * tDotHk))), 22.0) * max(0.0, dot(clothN, L_key));
        float anisoR = pow(max(0.0, sqrt(max(0.0, 1.0 - tDotHr * tDotHr))), 16.0) * max(0.0, dot(clothN, L_rim));

        float ndlK = max(0.0, dot(clothN, L_key));
        float ndlF = max(0.0, dot(clothN, L_fill));
        float ndlR = max(0.0, dot(clothN, L_rim));
        vec3 cDiff = clothAlbedo * (C_key * ndlK + C_fill * ndlF + C_rim * ndlR * 0.28 + hdriIrradiance * 0.42) * clothAO;

        // Tinted silk specular (real dyed silk has colored + neutral dual reflection!)
        vec3 silkSpecTint = mix(vec3(1.0, 0.88, 0.90), sheenRuby * 2.2, 0.48);
        vec3 cSpec =
          (C_key * evalSoftboxDualGGX(clothN, V, L_key, 0.34, 0.20, 0.048, 0.16, 0.65) +
           C_rim * evalSoftboxDualGGX(clothN, V, L_rim, 0.36, 0.22, 0.048, 0.14, 0.55) +
           C_key * anisoK * 0.42 +
           C_rim * anisoR * 0.34 +
           sampleStudioSpec(clothR, 0.32) * F_Schlick(cNdotV, vec3(0.048)) * 0.45) * silkSpecTint * clothAO;

        clothLit = cDiff + cSpec + sheenRuby * pow(1.0 - cNdotV, 2.8) * 0.18;

      } else {
        // === 4. SCULPTED ATHLETIC HEATHER-SLATE MODAL BOYSHORT (Ribbed Waistband + Flatlock Seams + Peach-Skin Fuzz!) ===
        float waistY = 0.45 - 0.03 * exp(-pow(ax / 0.38, 2.0));
        float hemY = -0.34 + 0.06 * smoothstep(0.15, 0.86, ax);
        float wbDist = waistY - vLocalPos.y;
        float hemDist = vLocalPos.y - hemY;

        // Rich heather-graphite charcoal modal jersey (distinct marled weave, NOT flat grey paint!)
        vec3 modalBase = toLinear(vec3(0.185, 0.182, 0.208)) * (0.80 + 0.38 * cWeave);

        // Reference knit loops + marl yarn blend: modal is a true interlock jersey!
        vec3 knitDetail = pantyKnitDetail(vLocalPos.xy * 1.3);
        modalBase *= 1.0 + knitDetail.y * 0.22;
        clothN = normalize(clothN - skinT * (knitDetail.z * 0.7) - skinB * (knitDetail.x * 0.06));
        float knitLoopShade = 1.0 - knitDetail.x * 0.12;

        // Wide architectural elastic waistband (0.088 tall) with vertical micro-rib elastic texture & refined twin cream stripes
        float inBand = trimMask;
        float elasticRib = 0.86 + 0.26 * (sin(vLocalPos.x * 230.0) * 0.5 + 0.5);
        vec3 bandCol = toLinear(vec3(0.125, 0.122, 0.142)) * elasticRib;
        float stripe1 = smoothstep(0.0055, 0.0018, abs(wbDist - 0.022));
        float stripe2 = smoothstep(0.0040, 0.0015, abs(wbDist - 0.066));
        bandCol = mix(bandCol, toLinear(vec3(0.84, 0.81, 0.78)), clamp(stripe1 * 0.82 + stripe2 * 0.45, 0.0, 0.85));
        float bandJoinShadow = exp(-pow((wbDist - 0.088) / 0.006, 2.0)) * 0.30;

        // Contoured center-back flatlock seam + double-stitched bottom leg hem!
        float centerFlatlock = exp(-pow(ax / 0.006, 2.0)) * 0.22;
        float centerStitchL = evalStitchDash(vLocalPos.y, ax - 0.0085, 0.0028);
        float legHemBand = smoothstep(0.024, 0.018, hemDist) * smoothstep(-0.002, 0.004, hemDist);
        float legHemShadow = exp(-pow((hemDist - 0.022) / 0.005, 2.0)) * 0.22;
        float legStitch = evalStitchDash(vLocalPos.x * 1.4, hemDist - 0.017, 0.0032);

        vec3 clothAlbedo = mix(modalBase, bandCol, inBand);
        clothAlbedo = mix(clothAlbedo, modalBase * 0.92, legHemBand * 0.45);
        clothAlbedo *= (1.0 - bandJoinShadow - centerFlatlock - legHemShadow) * knitLoopShade;
        clothAlbedo = mix(clothAlbedo, toLinear(vec3(0.38, 0.37, 0.42)), clamp((centerStitchL + legStitch) * 0.42, 0.0, 0.5));

        float drapeAO = clamp(1.0 + drapeH * 0.16, 0.84, 1.08);
        float clothAO = mix(ao, 1.0, 0.36) * drapeAO;

        float ndlK = clamp((dot(clothN, L_key) + 0.16) / 1.16, 0.0, 1.0);
        float ndlF = clamp((dot(clothN, L_fill) + 0.20) / 1.20, 0.0, 1.0);
        float ndlR = clamp((dot(clothN, L_rim) + 0.15) / 1.15, 0.0, 1.0);
        float ndlR2 = clamp((dot(clothN, L_rim2) + 0.15) / 1.15, 0.0, 1.0);

        vec3 cDiff = clothAlbedo * (C_key * ndlK * 0.88 + C_fill * ndlF * 0.85 + C_rim * ndlR * 0.26 + C_rim2 * ndlR2 * 0.18 + hdriIrradiance * 0.46) * clothAO;
        // Soft velvety peach-skin modal Charlie rim sheen (zero plastic gloss!)
        float modalFuzz = pow(1.0 - cNdotV, 2.3) * (0.30 + 0.70 * max(0.0, dot(clothN, L_rim) * 0.5 + 0.5));
        vec3 fuzzCol = (clothAlbedo * 1.6 + vec3(0.06, 0.06, 0.07)) * modalFuzz * 0.30;
        clothLit = cDiff + fuzzCol;
      }

      surfaceLit = mix(surfaceLit, clothLit, pantyAlpha);
    }

    // =========================================================================
    // 7. COMPOSITE LEG STOCKINGS / PANTYHOSE LAYER (True Optical Beer-Lambert & Pearl Translucent Nylon!)
    // =========================================================================
    if (uStockingStyle != 0) {
      bool isThighHigh = (uStockingStyle == 1 || uStockingStyle == 3 || uStockingStyle == 5);
      bool isBlack = (uStockingStyle == 1 || uStockingStyle == 2 || uStockingStyle == 5);
      bool isFishnet = (uStockingStyle == 5);

      float cuffY = -0.68 + 0.015 * cos(vLocalPos.x * 3.0);
      float scallopCuff = 0.0048 * sin(vLocalPos.x * 84.0);
      float legRegion = isThighHigh
        ? (1.0 - smoothstep(cuffY - 0.004, cuffY + 0.004, vLocalPos.y + scallopCuff))
        : 1.0;

      if (legRegion > 0.005) {
        float laceBandZone = isThighHigh
          ? smoothstep(cuffY - 0.118, cuffY - 0.090, vLocalPos.y) * legRegion
          : 0.0;

        if (isFishnet) {
          // 3D Braided Fishnet Mesh: real cast micro-shadow on skin + 3D cylindrical cord normal specular!
          float netAlpha = sampleFishnetCoverage();
          float netCastShadow = sampleFishnetAt(vLocalPos.xy + vec2(0.0022, 0.0028)) * legRegion * (1.0 - netAlpha) * 0.36;
          vec2 fGrad = sampleFishnetGrad();
          vec3 cordN = normalize(N - skinT * (fGrad.x * 0.45) - skinB * (fGrad.y * 0.45));

          // Apply subtle dark cord drop-shadow onto the exposed skin inside the diamond openings!
          vec3 shadowedSkin = surfaceLit * (1.0 - netCastShadow);

          vec3 netThreadCol = toLinear(vec3(0.032, 0.030, 0.038));
          vec3 netLit = netThreadCol * (C_key * max(0.0, dot(cordN, L_key)) + C_fill * max(0.0, dot(cordN, L_fill)) + hdriIrradiance * 0.34) +
                        C_key * evalSoftboxDualGGX(cordN, V, L_key, 0.42, 0.24, 0.042, 0.18, 0.56) +
                        C_rim * evalSoftboxDualGGX(cordN, V, L_rim, 0.44, 0.26, 0.042, 0.18, 0.44);

          vec3 fishnetOut = mix(shadowedSkin, netLit, clamp(netAlpha * legRegion, 0.0, 1.0));

          if (laceBandZone > 0.01) {
            float lp = sampleLaceCoverage(false);
            float lpShadow = sampleLaceRaw(vLocalPos.xy + vec2(0.003, 0.004), false) * 0.34;
            vec2 lg = sampleLaceGrad(false);
            vec3 laceN = normalize(N - skinT * (lg.x * 0.38) - skinB * (lg.y * 0.38));
            float cuffSeam = exp(-pow((vLocalPos.y - (cuffY - 0.105)) / 0.005, 2.0)) * 0.72;
            vec3 laceCol = toLinear(vec3(0.032, 0.030, 0.040)) * (0.76 + 0.52 * lp) * (C_key * max(0.0, dot(laceN, L_key)) + hdriIrradiance * 0.32) +
                           C_key * evalSoftboxDualGGX(laceN, V, L_key, 0.48, 0.28, 0.038, 0.20, 0.34);
            fishnetOut *= (1.0 - laceBandZone * lpShadow * (1.0 - lp));
            fishnetOut = mix(fishnetOut, laceCol, laceBandZone * clamp(0.24 + lp * 0.76 + cuffSeam, 0.0, 0.96));
          }
          surfaceLit = mix(surfaceLit, fishnetOut, legRegion);
        } else {
          // Real micro plain-weave nylon knit tile (cylindrical yarn shading)
          float weave = sampleNylonWeave();

          // Reference-fabric programmatic knit: loops/slubs/wales + view-angle
          // density model (yarn packs tighter at grazing angles, stretches thin under load).
          vec4 knitRef = knitDetailRef(vLocalPos.xy);
          float facing = clamp(abs(dot(N, V)), 0.02, 1.0);
          float knitDensity = 1.0 - pow(1.0 - clamp(0.246 + 0.0060 * uDenier, 0.05, 0.9), 1.0 / max(0.20, pow(facing, 0.71)));
          float knitRefDetail = knitRef.x * 0.05 + knitRef.z * 0.16 + knitRef.w * 0.03;
          // wale = leg axis (skinB ~ vertical), course = circumferential (skinT)
          vec3 knitWale = normalize(skinB + N * dot(N, skinB) * -1.0);
          vec3 knitCourse = normalize(skinT - N * dot(N, skinT));
          if (length(knitWale) < 0.001) knitWale = normalize(vec3(0.0, 1.0, 0.0) - N * dot(N, vec3(0.0, 1.0, 0.0)));

          float denierNorm = clamp(uDenier / 80.0, 0.08, 1.0);
          float stretchThin = clamp(vStretch * 0.42 + (vSoftness.y + vSoftness.z) * 0.22, 0.0, 0.48);
          float pWaist = (!isThighHigh) ? smoothstep(0.66, 0.74, vLocalPos.y) : 0.0;

          if (isBlack) {
            // Editorial 20D Black Stocking Optics:
            // Luminous sheer skin peek at perpendicular centers + razor-crisp deep charcoal-black Fresnel silhouette rim
            // + silky vertical anisotropic sheen along the curved legs & glutes!
            float rimFactor = pow(1.0 - NdotV, 1.75);
            float pathLen = mix(1.0, 5.6, rimFactor);
            float density = clamp(
              0.76 + denierNorm * 1.72 - stretchThin * 0.88 + pWaist * 2.4 + knitDensity * 1.9 + knitRefDetail * 3.0,
              0.28, 4.8
            );
            float transmittance = exp(-density * pathLen);

            vec3 rawTrans = surfaceLit * transmittance * (0.95 + 0.10 * weave);
            float tLuma = dot(rawTrans, vec3(0.299, 0.587, 0.114));
            vec3 transmitted = mix(rawTrans, vec3(tLuma), 0.12);

            // Elongated nylon streak: reference strip reflection along the knit
            // wale/course + subtle vertical anisotropic sheen
            vec3 anisoH = normalize(L_key + V);
            float vertBand = pow(max(0.0, 1.0 - abs(dot(N, normalize(vec3(0.0, 1.0, 0.0))))), 1.4);
            float silkSheenStreak = pow(max(0.0, dot(N, anisoH)), 14.0) * vertBand * (0.16 + uGloss * 0.26);
            float stripStreak =
              stripReflection(L_key, V, N, knitWale, knitCourse, 0.34, 0.13) * (0.9 + 0.5 * knitRef.y) +
              stripReflection(L_rim, V, N, knitWale, knitCourse, 0.36, 0.15) * (0.5 + 0.4 * knitRef.y);

            vec3 fiberAlb = toLinear(vec3(0.024, 0.024, 0.030)) * (0.88 + 0.22 * weave + knitRef.z * 0.4);
            float silkGloss = clamp(uGloss + 0.14, 0.2, 1.0);
            float overPantyDamp = mix(1.0, 0.52, pantyAlpha);
            vec3 nylonSpec =
              (C_key * evalSoftboxDualGGX(N, V, L_key, 0.40, 0.24, 0.046, 0.24, (0.50 + silkGloss * 0.68)) +
               C_rim * evalSoftboxDualGGX(N, V, L_rim, 0.42, 0.26, 0.046, 0.20, (0.45 + silkGloss * 0.56)) +
               sampleStudioSpec(R, 0.36) * F_Schlick(NdotV, vec3(0.046)) * (0.44 + silkGloss * 0.40) +
               vec3(0.72, 0.76, 0.82) * silkSheenStreak +
               vec3(0.85, 0.88, 0.95) * stripStreak * 0.85) * overPantyDamp;

            vec3 nylonDiff = fiberAlb * (C_key * max(0.0, dot(N, L_key)) + C_fill * max(0.0, dot(N, L_fill)) + hdriIrradiance * 0.26) * ao;
            vec3 blackStocking = transmitted + (nylonDiff + nylonSpec) * (1.0 - transmittance * 0.46);
            blackStocking *= mix(1.0, 0.62, pow(1.0 - NdotV, 3.2));

            if (laceBandZone > 0.01) {
              float lp = sampleLaceCoverage(false);
              float lpShadow = sampleLaceRaw(vLocalPos.xy + vec2(0.003, 0.004), false) * 0.32;
              vec2 lg = sampleLaceGrad(false);
              vec3 laceN = normalize(N - skinT * (lg.x * 0.38) - skinB * (lg.y * 0.38));
              float cuffSeam = exp(-pow((vLocalPos.y - (cuffY - 0.105)) / 0.005, 2.0)) * 0.70;
              vec3 laceCol = toLinear(vec3(0.032, 0.030, 0.040)) * (0.76 + 0.52 * lp) * (C_key * max(0.0, dot(laceN, L_key)) + hdriIrradiance * 0.34) + nylonSpec * 0.28;
              blackStocking *= (1.0 - laceBandZone * lpShadow * (1.0 - lp));
              blackStocking = mix(blackStocking, laceCol, laceBandZone * clamp(0.24 + lp * 0.76 + cuffSeam, 0.0, 0.96));
            }

            surfaceLit = mix(surfaceLit, blackStocking, legRegion);
          } else {
            // === TRUE PEARL-SHEER WHITE NYLON STOCKINGS (Kubelka-Munk Translucent Skin Peek + Luminous Milk-White Fresnel Rim!) ===
            float rimFactor = pow(1.0 - NdotV, 1.65);
            float pathLen = mix(1.0, 5.2, rimFactor);
            // At 24D: warm rosy skin & lingerie underneath glow clearly through center (~68% transmitted!),
            // while grazing thigh/hip edges stack into a silky pearlescent milk-white Fresnel rim!
            float density = clamp(
              0.14 + denierNorm * 1.28 - stretchThin * 0.36 + pWaist * 1.65 + knitDensity * 0.9 + knitRefDetail * 1.6,
              0.10, 3.6
            );
            float transmittance = exp(-density * pathLen);
            float opacity = clamp(1.0 - transmittance, 0.12, 0.92);

            // Subtle vertical anisotropic silk highlight streak along white nylon leg curve
            vec3 anisoH = normalize(L_key + V);
            float vertBand = pow(max(0.0, 1.0 - abs(dot(N, normalize(vec3(0.0, 1.0, 0.0))))), 1.4);
            float whiteSheenStreak = pow(max(0.0, dot(N, anisoH)), 16.0) * vertBand * (0.14 + uGloss * 0.22);
            float whiteStrip =
              stripReflection(L_key, V, N, knitWale, knitCourse, 0.32, 0.12) * (0.8 + 0.5 * knitRef.y) +
              stripReflection(L_rim, V, N, knitWale, knitCourse, 0.34, 0.14) * (0.45 + 0.4 * knitRef.y);

            // Warm ivory-pearl nylon yarn color (subtle woven texture, NOT chalky overblown white!)
            vec3 whiteFiber = toLinear(vec3(0.84, 0.81, 0.82)) * (0.90 + 0.18 * weave + knitRef.z * 0.5);
            vec3 wDiff = whiteFiber * (C_key * clamp((dot(N, L_key) + 0.22) / 1.22, 0.0, 1.0) +
                                       C_fill * max(0.0, dot(N, L_fill)) +
                                       C_rim * max(0.0, dot(N, L_rim)) * 0.28 +
                                       hdriIrradiance * 0.42) * ao;
            float overPantyDamp = mix(1.0, 0.62, pantyAlpha);
            vec3 wSpec =
              (C_key * evalSoftboxDualGGX(N, V, L_key, 0.38, 0.22, 0.042, 0.22, 0.40 + uGloss * 0.44) +
               C_rim * evalSoftboxDualGGX(N, V, L_rim, 0.40, 0.24, 0.042, 0.18, 0.40) +
               sampleStudioSpec(R, 0.38) * F_Schlick(NdotV, vec3(0.042)) * 0.34 +
               vec3(0.95, 0.94, 0.96) * whiteSheenStreak +
               vec3(0.97, 0.96, 0.99) * whiteStrip * 0.75) * overPantyDamp;

            // Warm skin & lingerie shine through center, transitioning smoothly to pearlescent ivory-white toward edges!
            vec3 transmittedSkin = surfaceLit * (0.95 + 0.10 * weave);
            float edgePearl = mix(0.56, 0.92, rimFactor);
            vec3 whiteStocking = mix(transmittedSkin, wDiff, opacity * edgePearl) + wSpec * (0.45 + 0.55 * opacity);

            if (laceBandZone > 0.01) {
              float lp = sampleLaceCoverage(true);
              // Subtle dark drop shadow cast by the white lace filigree onto the warm skin underneath -> makes ivory lace POP in 3D!
              float lpShadow = sampleLaceRaw(vLocalPos.xy + vec2(0.003, 0.004), true) * 0.28;
              vec2 lg = sampleLaceGrad(true);
              vec3 laceN = normalize(N - skinT * (lg.x * 0.40) - skinB * (lg.y * 0.40));
              float cuffSeam = exp(-pow((vLocalPos.y - (cuffY - 0.105)) / 0.005, 2.0)) * 0.62;
              vec3 laceBase = mix(surfaceLit * (1.0 - lpShadow), whiteStocking, 0.38);
              vec3 laceThread = toLinear(vec3(0.95, 0.93, 0.92)) * (0.86 + 0.24 * lp) *
                                (C_key * max(0.0, dot(laceN, L_key)) + C_fill * max(0.0, dot(laceN, L_fill)) + hdriIrradiance * 0.50) * ao +
                                wSpec * 0.46;
              vec3 whiteCuff = mix(laceBase, laceThread, clamp(0.16 + lp * 0.84 + cuffSeam, 0.0, 0.96));
              whiteStocking = mix(whiteStocking, whiteCuff, laceBandZone);
            }

            surfaceLit = mix(surfaceLit, whiteStocking, legRegion);
          }
        }
      }
    }

    // 8. Photographic Finishing: Filmic ACES Tone Mapping + Subtle DSLR Optical Micro-Grain
    vec3 mapped = (surfaceLit * (2.51 * surfaceLit + 0.03)) / (surfaceLit * (2.43 * surfaceLit + 0.59) + 0.14);
    vec3 srgb = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));

    float grain = (hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5) * 0.013;
    srgb = clamp(srgb + vec3(grain), 0.0, 1.0);

    gl_FragColor = vec4(srgb, 1.0);
  }
`;

export function createSoftBodyMaterial(
  waveTexture: THREE.DataTexture,
  erythemaTexture: THREE.DataTexture,
  skinTextures: SkinPBRTextures,
  fabricTextures: FabricTextures,
  initialSkinMap: THREE.Texture,
  dermisField: THREE.Texture,
  skinGrain: THREE.Texture,
  skinPhoto: THREE.Texture,
  studioEnvSoft: THREE.DataTexture,
  gridSize: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uWaveTex: { value: waveTexture },
      uErythemaTex: { value: erythemaTexture },
      uSSSLut: { value: skinTextures.sssLut },
      uMicroMap: { value: skinTextures.microMap },
      uSkinMap: { value: initialSkinMap },
      uDermisField: { value: dermisField },
      uSkinGrain: { value: skinGrain },
      uSkinPhoto: { value: skinPhoto },
      uEnvSoft: { value: studioEnvSoft },
      uNylonTex: { value: fabricTextures.nylonKnit },
      uSatinTex: { value: fabricTextures.satin },
      uCottonTex: { value: fabricTextures.cotton },
      uModalTex: { value: fabricTextures.modal },
      uFishnetTex: { value: fabricTextures.fishnet },
      uLaceTex: { value: fabricTextures.lace },
      uGridSize: { value: gridSize },
      uTime: { value: 0 },
      uLeftDisp: { value: new THREE.Vector3() },
      uRightDisp: { value: new THREE.Vector3() },
      uMorphWeights: { value: new THREE.Vector3(0, 0, 0) },
      uSkinTone: { value: 0 },
      uPantyStyle: { value: 1 },
      uStockingStyle: { value: 1 },
      uRenderMode: { value: 0 },
      uDenier: { value: 20 },
      uGloss: { value: 0.44 },
      uErythemaGain: { value: 1.18 },
      uHoverUv: { value: new THREE.Vector2(0.5, 0.5) },
      uHoverActive: { value: 0.0 },
      uStudioFill: { value: new THREE.Color(0x5c4a3e) },
    },
    side: THREE.FrontSide,
  });
}
