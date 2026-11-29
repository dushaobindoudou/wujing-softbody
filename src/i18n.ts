import type { GluteShapeId, PantyStyleId, SkinToneId, StockingStyleId } from './types';

export type LangId = 'zh' | 'en' | 'ja' | 'ko';

export const LANG_ORDER: LangId[] = ['zh', 'en', 'ja', 'ko'];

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
  btnShareTitle: string;
  shareX: string;
  shareCopy: string;
  shareCopied: string;
  shareNative: string;
  shareTweetText: string;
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
    btnShareTitle: '分享给朋友',
    shareX: '分享到 X',
    shareCopy: '复制链接',
    shareCopied: '已复制链接',
    shareNative: '更多分享…',
    shareTweetText: '发现一个纯浏览器 60fps 实时 3D WebGL 软体物理实验室，手感和音效绝了 👀 by @ethlostmoney #WebGL #ThreeJS',
    btnCleanTitle: '纯净录屏模式 (H)',
    btnRestoreHud: '恢复界面 (H)',
    langToggleLabel: '中文',
    langToggleTitle: '切换语言 (中 / EN / 日本語 / 한국어)',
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
    btnShareTitle: 'Share',
    shareX: 'Post on X',
    shareCopy: 'Copy Link',
    shareCopied: 'Link Copied',
    shareNative: 'More…',
    shareTweetText: 'Pure browser 60fps 3D WebGL soft-body physics lab — turn sound ON 👀 by @ethlostmoney #WebGL #ThreeJS',
    btnCleanTitle: 'Clean Capture Mode (H)',
    btnRestoreHud: 'Show UI (H)',
    langToggleLabel: 'EN',
    langToggleTitle: 'Switch Language (EN / 日本語 / 한국어 / 中文)',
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
  ja: {
    pageTitle: 'WUJING · 3Dソフトボディ物理ラボ | vyagent.com',
    brandSub: 'ソフトボディ物理ラボ',
    renderStudio: '実写',
    renderWireframe: 'ワイヤー',
    renderHeatmap: '熱マップ',
    renderStudioTitle: 'フォトリアルスタジオ (R)',
    renderWireframeTitle: '変形ワイヤーフレーム (W)',
    renderHeatmapTitle: '応力ヒートマップ (E)',
    themeSuite: 'スイート',
    themeIvory: 'アトリエ',
    themeVelvet: 'ベルベット',
    themeSuiteTitle: 'パリススイート',
    themeIvoryTitle: '自然光スタジオ',
    themeVelvetTitle: 'キャンドルベルベット',
    drawerTitle: '物理・光学パラメータ',
    sliderAngle: 'カメラ角度',
    sliderStiffness: '弾力性 (Stiffness)',
    sliderDamping: '揺れ減衰 (Damping)',
    sliderWaveSpeed: '波紋速度 (Wave)',
    sliderDenier: 'デニール (Denier)',
    sliderGloss: '肌のツヤ (Gloss)',
    sliderErythema: '赤み強度 (Erythema)',
    wardrobeSmall: 'スタイル設定',
    labelSkin: '肌色',
    labelShape: 'ライン',
    labelPanty: 'インナー',
    labelStocking: 'タイツ',
    toolPalm: '手のひら',
    toolPaddle: 'パドル',
    toolCane: 'ステッキ',
    toolPalmTitle: '手のひら：スワイプまたはタップ (1)',
    toolPaddleTitle: 'レザーパドル (2)',
    toolCaneTitle: 'ライディングクロップ (3)',
    btnSoundTitle: '音声オン/オフ',
    btnDemoTitle: '自動デモ再生',
    btnCool: 'リセット',
    btnCoolTitle: '赤みをリセット',
    btnParamsTitle: '物理パラメータ調整',
    btnShareTitle: 'シェア',
    shareX: 'X でシェア',
    shareCopy: 'リンクをコピー',
    shareCopied: 'コピーしました',
    shareNative: 'その他…',
    shareTweetText: 'ブラウザだけで60fps動くリアル3D WebGLソフトボディ物理シミュレーター、音声オン推奨 👀 by @ethlostmoney #WebGL #ThreeJS',
    btnCleanTitle: 'UI非表示モード (H)',
    btnRestoreHud: 'UIを表示 (H)',
    langToggleLabel: '日本語',
    langToggleTitle: '言語切替 (日本語 / 한국어 / 中文 / EN)',
    skin: { asian: 'ナチュラル', caucasian: 'フェア', black: 'ディープ' },
    shape: { heart: 'ハート', round: 'ラウンド', square: 'ナチュラル', athletic: 'アスリート' },
    panty: { none: 'なし', thong: 'レースT', brief: 'コットン', bikini: 'シルク紐', boyshort: 'ボクサー' },
    pantyChipNone: 'なし',
    stocking: {
      none: '素足',
      thigh_black: '黒ニーハイ',
      pantyhose_black: '黒ストッキング',
      thigh_white: '白ニーハイ',
      pantyhose_white: '白ストッキング',
      fishnet: '網タイツ',
    },
  },
  ko: {
    pageTitle: 'WUJING · 3D 소프트바디 물리 랩 | vyagent.com',
    brandSub: '소프트바디 물리 랩',
    renderStudio: '스튜디오',
    renderWireframe: '와이어',
    renderHeatmap: '히트맵',
    renderStudioTitle: '실사 스튜디오 (R)',
    renderWireframeTitle: '변형 와이어프레임 (W)',
    renderHeatmapTitle: '응력 히트맵 (E)',
    themeSuite: '스위트',
    themeIvory: '아틀리에',
    themeVelvet: '벨벳',
    themeSuiteTitle: '파리지앵 스위트',
    themeIvoryTitle: '자연광 스튜디오',
    themeVelvetTitle: '캔들 벨벳 룸',
    drawerTitle: '물리 · 광학 설정',
    sliderAngle: '카메라 각도',
    sliderStiffness: '탄성 (Stiffness)',
    sliderDamping: '흔들림 감쇠 (Damping)',
    sliderWaveSpeed: '파동 속도 (Wave)',
    sliderDenier: '스타킹 데니어 (Denier)',
    sliderGloss: '피부 광택 (Gloss)',
    sliderErythema: '홍조 강도 (Erythema)',
    wardrobeSmall: '스타일 · 체형',
    labelSkin: '피부톤',
    labelShape: '라인',
    labelPanty: '이너',
    labelStocking: '스타킹',
    toolPalm: '손바닥',
    toolPaddle: '패들',
    toolCane: '케인',
    toolPalmTitle: '손바닥: 스와이프 또는 탭 (1)',
    toolPaddleTitle: '블랙 레더 패들 (2)',
    toolCaneTitle: '블랙 라이딩 크롭 (3)',
    btnSoundTitle: '사운드 켜기/끄기',
    btnDemoTitle: '자동 리듬 데모',
    btnCool: '초기화',
    btnCoolTitle: '자국 초기화',
    btnParamsTitle: '물리 파라미터 조정',
    btnShareTitle: '공유하기',
    shareX: 'X에 공유',
    shareCopy: '링크 복사',
    shareCopied: '복사되었습니다',
    shareNative: '더 보기…',
    shareTweetText: '브라우저에서 60fps로 돌아가는 실시간 3D WebGL 소프트바디 물리 시뮬레이터, 소리 켜고 해보세요 👀 by @ethlostmoney #WebGL #ThreeJS',
    btnCleanTitle: 'UI 숨기기 (H)',
    btnRestoreHud: 'UI 표시 (H)',
    langToggleLabel: '한국어',
    langToggleTitle: '언어 변경 (한국어 / 中文 / EN / 日本語)',
    skin: { asian: '웜톤', caucasian: '페어', black: '딥톤' },
    shape: { heart: '하트', round: '라운드', square: '내추럴', athletic: '탄탄함' },
    panty: { none: '없음', thong: '레이스 T', brief: '코튼 브리프', bikini: '실크 비키니', boyshort: '보이쇼츠' },
    pantyChipNone: '없음',
    stocking: {
      none: '맨다리',
      thigh_black: '블랙 오버니',
      pantyhose_black: '블랙 팬티스타킹',
      thigh_white: '화이트 오버니',
      pantyhose_white: '화이트 팬티스타킹',
      fishnet: '망사 스타킹',
    },
  },
};
