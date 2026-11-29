# 物竞 WUJING · 软体实验室 / Soft-Body Lab

Real-time 3D WebGL viscoelastic soft-body physics, photorealistic human skin & lingerie/hosiery optical shader, and 3-material studio Foley audio engine — built for [vyagent.com](https://vyagent.com).

- **Live**: [https://wujing.vyagent.com](https://wujing.vyagent.com)
- **Site**: [https://vyagent.com](https://vyagent.com)
- **X / Twitter**: [@ethlostmoney](https://x.com/ethlostmoney)

---

## Highlights / 核心特性

- **Dual-Layer Viscoelastic Soft-Body Physics**: Coupled bilateral 3D harmonic oscillators (with volume-preserving Poisson radial bulge) + `72×72` GPU-sampled 2D damped elastic surface wave PDE & lateral skin shear.
- **4-Stage Microvascular Erythema**: Transient capillary blanching → delayed anatomical impact bloom → cumulative subsurface flush → gradual physiological recovery, aligned 1:1 with live cursor orientation.
- **Photorealistic Skin & Textiles**:
  - 3 photographed CC0 skin tones (`Warm / Fair / Deep`) with Penner Pre-Integrated 6-Gaussian SSS, 42× epidermal pores, Langer's micro-facets, and Poly Haven Studio HDRI lighting.
  - 4 anatomical morph shapes (`Heart / Round / Natural / Athletic`).
  - 5 physical lingerie layers (`Bare / Lace Thong / Cotton Brief / Silk Bikini / Boyshort`) with cleft bridging, 3D embroidery/weave relief, ruched drapery, and elastic indentation.
  - 6 sheer hosiery layers (`Black Thigh / Black Sheer / White Thigh / White Sheer / Fishnet`) with Beer-Lambert / pearl-nylon optics.
- **3 Studio Tools & 48kHz Foley Audio**: Hand (`手掌`), Black Leather Paddle (`皮拍`), and Black Riding Crop (`小黑棍`) with photorealistic custom velocity-tilted cursors, distinct multi-velocity Foley impact banks, garment-coupled damping, and subtle vocal reactions.
- **Photographic f/1.4 Bokeh Scenes & Bilingual UI**: Parisian Suite (`套房`), Daylight Loft (`画室`), Candlelit Velvet (`丝绒`), plus instant `中 / EN` toggle, Wireframe / Stress Heatmap scientific modes, and Clean Capture mode (`H`).

## Development / 本地开发

```bash
npm install
npm run dev
```

## Build & Deploy (Cloudflare Workers Static Assets) / 构建与部署

```bash
npm run build
npx wrangler deploy
```

## Asset Credits / 素材致谢

- 3D female anatomical base mesh & morphs and 2048px skin textures: **MakeHuman** (CC0 Public Domain)
- Studio HDRI lighting environment: **Poly Haven** `studio_small_09` (CC0 Public Domain)
- Audio source credits: see [`public/audio/CREDITS.md`](./public/audio/CREDITS.md)
