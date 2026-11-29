export type SkinToneId = 'asian' | 'caucasian' | 'black';

export type GluteShapeId = 'heart' | 'round' | 'square' | 'athletic';

export type PantyStyleId = 'none' | 'thong' | 'brief' | 'bikini' | 'boyshort';

export type StockingStyleId =
  | 'none'
  | 'thigh_black'
  | 'pantyhose_black'
  | 'thigh_white'
  | 'pantyhose_white'
  | 'fishnet';

export type RenderMode = 'studio' | 'wireframe' | 'heatmap';

export type MaterialPresetId = 'skin' | 'black_stocking' | 'white_stocking' | 'yoga' | 'peach';

export interface MaterialConfig {
  id: MaterialPresetId;
  label: string;
  shaderMode: number;
  usePeachMesh: boolean;
  defaultPhysics: PhysicsParams;
}

export const MATERIAL_CONFIGS: Record<MaterialPresetId, MaterialConfig> = {
  skin: {
    id: 'skin',
    label: '裸肌',
    shaderMode: 0,
    usePeachMesh: false,
    defaultPhysics: { stiffness: 0.90, damping: 0.18, waveSpeed: 1.0, denier: 20, gloss: 0.44, erythemaGain: 1.18 },
  },
  black_stocking: {
    id: 'black_stocking',
    label: '黑丝',
    shaderMode: 1,
    usePeachMesh: false,
    defaultPhysics: { stiffness: 1.00, damping: 0.20, waveSpeed: 1.0, denier: 20, gloss: 0.55, erythemaGain: 1.25 },
  },
  white_stocking: {
    id: 'white_stocking',
    label: '白丝',
    shaderMode: 2,
    usePeachMesh: false,
    defaultPhysics: { stiffness: 0.98, damping: 0.19, waveSpeed: 1.0, denier: 50, gloss: 0.48, erythemaGain: 1.30 },
  },
  yoga: {
    id: 'yoga',
    label: '瑜伽裤',
    shaderMode: 3,
    usePeachMesh: false,
    defaultPhysics: { stiffness: 1.05, damping: 0.22, waveSpeed: 1.05, denier: 20, gloss: 0.35, erythemaGain: 1.10 },
  },
  peach: {
    id: 'peach',
    label: '水蜜桃',
    shaderMode: 4,
    usePeachMesh: true,
    defaultPhysics: { stiffness: 0.92, damping: 0.18, waveSpeed: 1.0, denier: 20, gloss: 0.52, erythemaGain: 1.20 },
  },
};

export type ToolMode = 'palm' | 'paddle' | 'cane';

export type CameraPresetId = 'hero' | 'back' | 'left34' | 'right34';

export interface PhysicsParams {
  stiffness: number;     // 0.55 - 1.75
  damping: number;       // 0.10 - 0.50
  waveSpeed: number;     // 0.60 - 1.55
  denier: number;        // 8 - 80 (stocking denier)
  gloss: number;         // 0.15 - 1.0 (skin natural oil / stocking sheen)
  erythemaGain: number;  // 0.0 - 2.0 (microvascular redness visibility)
}

export interface GluteShapeConfig {
  id: GluteShapeId;
  label: string;
  desc: string;
  defaultStiffness: number;
  defaultDamping: number;
}

export const GLUTE_SHAPES: Record<GluteShapeId, GluteShapeConfig> = {
  heart: {
    id: 'heart',
    label: '蜜桃心',
    desc: 'A型 · 上窄下丰饱满水滴感',
    defaultStiffness: 0.90,
    defaultDamping: 0.18,
  },
  round: {
    id: 'round',
    label: '饱满圆',
    desc: 'O型 · 上下匀称立体圆翘',
    defaultStiffness: 0.98,
    defaultDamping: 0.19,
  },
  square: {
    id: 'square',
    label: '自然方',
    desc: 'H型 · 自然直髋真实微凹',
    defaultStiffness: 1.04,
    defaultDamping: 0.21,
  },
  athletic: {
    id: 'athletic',
    label: '紧致翘',
    desc: 'V型 · 高位紧实运动线条',
    defaultStiffness: 1.24,
    defaultDamping: 0.25,
  },
};

export interface SkinToneConfig {
  id: SkinToneId;
  label: string;
  shaderId: number;
  defaultGloss: number;
  defaultErythema: number;
}

export const SKIN_TONES: Record<SkinToneId, SkinToneConfig> = {
  asian: {
    id: 'asian',
    label: '亚洲暖白',
    shaderId: 0,
    defaultGloss: 0.44,
    defaultErythema: 1.18,
  },
  caucasian: {
    id: 'caucasian',
    label: '欧美白皙',
    shaderId: 1,
    defaultGloss: 0.40,
    defaultErythema: 1.32,
  },
  black: {
    id: 'black',
    label: '黑人深棕',
    shaderId: 2,
    defaultGloss: 0.56,
    defaultErythema: 0.95,
  },
};

export const PANTY_SHADER_IDS: Record<PantyStyleId, number> = {
  none: 0,
  thong: 1,
  brief: 2,
  bikini: 3,
  boyshort: 4,
};

export const STOCKING_SHADER_IDS: Record<StockingStyleId, number> = {
  none: 0,
  thigh_black: 1,
  pantyhose_black: 2,
  thigh_white: 3,
  pantyhose_white: 4,
  fishnet: 5,
};

export interface SlapEvent {
  uvX: number;
  uvY: number;
  force: number;
  dirX: number;
  dirY: number;
  angle: number;
  tool: ToolMode;
  side: 'left' | 'right' | 'center';
  screenX: number;
  screenY: number;
}
