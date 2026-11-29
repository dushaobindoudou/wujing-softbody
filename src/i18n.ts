import type { GluteShapeId, PantyStyleId, SkinToneId, StockingStyleId } from './types';

export type LangId = 'zh' | 'en';

export interface I18nDict {
  pageTitle: string;
  brandSub: string;
  renderStudio: string;
  renderWireframe: string;
  renderHeatmap: string;
  renderStudioTitle: string;
  renderWireframeTitle: string;
  renderHeatmapTitle: string;
  themeSuite: string;
  themeIvory: string;
  themeVelvet: string;
  themeSuiteTitle: string;
  themeIvoryTitle: string;
  themeVelvetTitle: string;
  drawerTitle: string;
  sliderAngle: string;
  sliderStiffness: string;
  sliderDamping: string;
  sliderWaveSpeed: string;
  sliderDenier: string;
  sliderGloss: string;
  sliderErythema: string;
  wardrobeSmall: string;
  labelSkin: string;
  labelShape: string;
  labelPanty: string;
  labelStocking: string;
  toolPalm: string;
  toolPaddle: string;
  toolCane: string;
  toolPalmTitle: string;
  toolPaddleTitle: string;
  toolCaneTitle: string;
  btnSoundTitle: string;
  btnDemoTitle: string;
  btnCool: string;
  btnCoolTitle: string;
  btnParamsTitle: string;
  btnCleanTitle: string;
  btnRestoreHud: string;
  langToggleLabel: string;
  langToggleTitle: string;
  skin: Record<SkinToneId, string>;
  shape: Record<GluteShapeId, string>;
  panty: Record<PantyStyleId, string>;
  pantyChipNone: string;
  stocking: Record<StockingStyleId, string>;
}

export const I18N: Record<LangId, I18nDict> = {
  zh: {
    pageTitle: '物竞 WUJING · 软体实验室 | vyagent.com',
    brandSub: '物竞 · 软体实验室',
    renderStudio: '实景',
    renderWireframe: '线框',
    renderHeatmap: '热力图',
    renderStudioTitle: '写实影棚 (R)',
    renderWireframeTitle: '形变线框 (W)',
    renderHeatmapTitle: '应力热力图 (E)',
    themeSuite: '套房',
    themeIvory: '画室',
    themeVelvet: '丝绒',
    themeSuiteTitle: '暖奢套房实景',
    themeIvoryTitle: '法式柔光画室',
    themeVelvetTitle: '暗夜丝绒烛光',
    drawerTitle: '力学与光学参数',
    sliderAngle: '左右视角',
    sliderStiffness: '软体弹性 (Stiffness)',
    sliderDamping: '晃动阻尼 (Damping)',
    sliderWaveSpeed: '波纹速度 (Wave)',
    sliderDenier: '丝袜丹尼尔 (Denier)',
    sliderGloss: '肌肤光泽 (Gloss)',
    sliderErythema: '充血显红 (Erythema)',
    wardrobeSmall: '穿搭与体态',
    labelSkin: '肤色',
    labelShape: '臀型',
    labelPanty: '内裤',
    labelStocking: '丝袜',
    toolPalm: '手掌',
    toolPaddle: '皮拍',
    toolCane: '小黑棍',
    toolPalmTitle: '手掌：挥拍或轻点 (1)',
    toolPaddleTitle: '黑色皮拍：强力厚重 (2)',
    toolCaneTitle: '小黑棍：清脆抽击 (3)',
    btnSoundTitle: '开关音效',
    btnDemoTitle: '自动节拍演示',
    btnCool: '复原',
    btnCoolTitle: '一键消红复原',
    btnParamsTitle: '力学与视角微调',
    btnCleanTitle: '纯净录屏模式 (H)',
    btnRestoreHud: '恢复界面 (H)',
    langToggleLabel: 'EN',
    langToggleTitle: 'Switch to English',
    skin: { asian: '亚洲', caucasian: '欧美', black: '黑人' },
    shape: { heart: '蜜桃心', round: '饱满圆', square: '自然方', athletic: '紧致翘' },
    panty: { none: '素肌', thong: '蕾丝丁字', brief: '纯棉三角', bikini: '丝绸系带', boyshort: '运动平角' },
    pantyChipNone: '无',
    stocking: {
      none: '光腿',
      thigh_black: '长筒黑丝',
      pantyhose_black: '连裤黑丝',
      thigh_white: '长筒白丝',
      pantyhose_white: '连裤白丝',
      fishnet: '渔网袜',
    },
  },
  en: {
    pageTitle: 'WUJING · Soft-Body Lab | vyagent.com',
    brandSub: 'Soft-Body Lab',
    renderStudio: 'Studio',
    renderWireframe: 'Wire',
    renderHeatmap: 'Heat',
    renderStudioTitle: 'Photorealistic Studio (R)',
    renderWireframeTitle: 'Deformation Wireframe (W)',
    renderHeatmapTitle: 'Elastic Stress Heatmap (E)',
    themeSuite: 'Suite',
    themeIvory: 'Loft',
    themeVelvet: 'Velvet',
    themeSuiteTitle: 'Parisian Suite Bokeh',
    themeIvoryTitle: 'Daylight Loft Studio',
    themeVelvetTitle: 'Candlelit Velvet Boudoir',
    drawerTitle: 'Physics & Optics',
    sliderAngle: 'Camera Angle',
    sliderStiffness: 'Softness / Stiffness',
    sliderDamping: 'Jiggle Damping',
    sliderWaveSpeed: 'Wave Velocity',
    sliderDenier: 'Hosiery Denier',
    sliderGloss: 'Skin Sheen',
    sliderErythema: 'Flush Intensity',
    wardrobeSmall: 'Styling & Form',
    labelSkin: 'Tone',
    labelShape: 'Form',
    labelPanty: 'Brief',
    labelStocking: 'Sheer',
    toolPalm: 'Hand',
    toolPaddle: 'Paddle',
    toolCane: 'Crop',
    toolPalmTitle: 'Hand: Swipe or Tap (1)',
    toolPaddleTitle: 'Black Leather Paddle (2)',
    toolCaneTitle: 'Black Riding Crop (3)',
    btnSoundTitle: 'Toggle Audio',
    btnDemoTitle: 'Auto Rhythm Demo',
    btnCool: 'Reset',
    btnCoolTitle: 'Clear Marks & Reset',
    btnParamsTitle: 'Physics & Optics Tuning',
    btnCleanTitle: 'Clean Capture Mode (H)',
    btnRestoreHud: 'Show UI (H)',
    langToggleLabel: '中',
    langToggleTitle: '切换为中文',
    skin: { asian: 'Warm', caucasian: 'Fair', black: 'Deep' },
    shape: { heart: 'Heart', round: 'Round', square: 'Natural', athletic: 'Athletic' },
    panty: { none: 'Bare', thong: 'Lace Thong', brief: 'Cotton Brief', bikini: 'Silk Bikini', boyshort: 'Boyshort' },
    pantyChipNone: 'None',
    stocking: {
      none: 'Bare',
      thigh_black: 'Black Thigh',
      pantyhose_black: 'Black Sheer',
      thigh_white: 'White Thigh',
      pantyhose_white: 'White Sheer',
      fishnet: 'Fishnet',
    },
  },
};
