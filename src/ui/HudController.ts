import { I18N, LANG_ORDER, type LangId } from '../i18n';
import type {
  GluteShapeId,
  PantyStyleId,
  PhysicsParams,
  RenderMode,
  SkinToneId,
  StockingStyleId,
  ToolMode,
} from '../types';

export type StudioThemeId = 'suite' | 'ivory' | 'velvet';

export interface HudCallbacks {
  onSkinToneChange: (skin: SkinToneId) => void;
  onGluteShapeChange: (shape: GluteShapeId) => void;
  onPantyChange: (panty: PantyStyleId) => void;
  onStockingChange: (stocking: StockingStyleId) => void;
  onRenderModeChange: (mode: RenderMode) => void;
  onThemeChange: (theme: StudioThemeId) => void;
  onToolChange: (tool: ToolMode) => void;
  onAngleChange: (theta: number) => void;
  onSoundToggle: (enabled: boolean) => void;
  onDemoToggle: (enabled: boolean) => void;
  onCoolDown: () => void;
  onParamsChange: (params: PhysicsParams) => void;
}

export class HudController {
  private readonly valGForce = document.getElementById('val-gforce');
  private readonly valEnergy = document.getElementById('val-energy');
  private readonly valTemp = document.getElementById('val-temp');
  private readonly valCombo = document.getElementById('val-combo');

  private readonly drawer = document.getElementById('lab-drawer')!;
  private readonly popover = document.getElementById('wardrobe-popover')!;
  private readonly btnWardrobe = document.getElementById('btn-wardrobe')!;
  private readonly summaryEl = document.getElementById('wardrobe-summary')!;
  private readonly pillSwatch = document.getElementById('pill-swatch')!;

  private readonly btnLang = document.getElementById('btn-lang');
  private readonly btnSound = document.getElementById('btn-sound')!;
  private readonly btnDemo = document.getElementById('btn-demo')!;
  private readonly btnParams = document.getElementById('btn-params')!;
  private readonly btnShare = document.getElementById('btn-share');
  private readonly sharePopover = document.getElementById('share-popover');
  private readonly btnShareX = document.getElementById('btn-share-x');
  private readonly btnShareCopy = document.getElementById('btn-share-copy');
  private readonly lblShareCopy = document.getElementById('lbl-share-copy');
  private readonly btnShareNative = document.getElementById('btn-share-native');
  private readonly btnRestoreHud = document.getElementById('btn-restore-hud')!;
  private copyResetTimer: number | null = null;
  private readonly rngAngle = document.getElementById('rng-angle') as HTMLInputElement;
  private readonly lblAngle = document.getElementById('lbl-angle')!;

  private readonly rngStiffness = document.getElementById('rng-stiffness') as HTMLInputElement;
  private readonly rngDamping = document.getElementById('rng-damping') as HTMLInputElement;
  private readonly rngWaveSpeed = document.getElementById('rng-wavespeed') as HTMLInputElement;
  private readonly rngDenier = document.getElementById('rng-denier') as HTMLInputElement;
  private readonly rngGloss = document.getElementById('rng-gloss') as HTMLInputElement;
  private readonly rngErythema = document.getElementById('rng-erythema') as HTMLInputElement;

  private readonly lblStiffness = document.getElementById('lbl-stiffness')!;
  private readonly lblDamping = document.getElementById('lbl-damping')!;
  private readonly lblWaveSpeed = document.getElementById('lbl-wavespeed')!;
  private readonly lblDenier = document.getElementById('lbl-denier')!;
  private readonly lblGloss = document.getElementById('lbl-gloss')!;
  private readonly lblErythema = document.getElementById('lbl-erythema')!;

  private lang: LangId = 'zh';
  private soundEnabled = true;
  private demoEnabled = false;
  private cleanMode = false;
  private curSkin: SkinToneId = 'asian';
  private curShape: GluteShapeId = 'heart';
  private curPanty: PantyStyleId = 'thong';
  private curStocking: StockingStyleId = 'thigh_black';

  private params: PhysicsParams;
  private cb: HudCallbacks;

  constructor(initialParams: PhysicsParams, cb: HudCallbacks) {
    this.params = { ...initialParams };
    this.cb = cb;

    try {
      const saved = localStorage.getItem('wujing_lang') as LangId | null;
      if (saved && LANG_ORDER.includes(saved)) {
        this.lang = saved;
      } else if (typeof navigator !== 'undefined') {
        const nav = (navigator.language || '').toLowerCase();
        if (nav.startsWith('ja')) this.lang = 'ja';
        else if (nav.startsWith('ko')) this.lang = 'ko';
        else if (nav.startsWith('zh')) this.lang = 'zh';
        else this.lang = 'en';
      }
    } catch {
      // Ignore storage access errors
    }

    this.bindUI();
    this.syncSliders(this.params);
    this.applyLanguage(this.lang);
  }

  public setLanguage(next: LangId): void {
    this.lang = next;
    try {
      localStorage.setItem('wujing_lang', next);
    } catch {
      // Ignore storage access errors
    }
    this.applyLanguage(next);
  }

  private applyLanguage(lang: LangId): void {
    const dict = I18N[lang];
    document.documentElement.lang =
      lang === 'zh' ? 'zh-CN' : lang === 'ja' ? 'ja' : lang === 'ko' ? 'ko' : 'en';
    document.title = dict.pageTitle;

    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n as keyof typeof dict;
      const val = dict[key];
      if (typeof val === 'string') el.textContent = val;
    });

    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
      const key = el.dataset.i18nTitle as keyof typeof dict;
      const val = dict[key];
      if (typeof val === 'string') el.title = val;
    });

    document.querySelectorAll<HTMLElement>('[data-i18n-skin]').forEach((el) => {
      const id = el.dataset.i18nSkin as SkinToneId;
      el.textContent = dict.skin[id];
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-shape]').forEach((el) => {
      const id = el.dataset.i18nShape as GluteShapeId;
      el.textContent = dict.shape[id];
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-panty]').forEach((el) => {
      const id = el.dataset.i18nPanty as PantyStyleId;
      el.textContent = id === 'none' ? dict.pantyChipNone : dict.panty[id];
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-stocking]').forEach((el) => {
      const id = el.dataset.i18nStocking as StockingStyleId;
      el.textContent = dict.stocking[id];
    });

    this.updateSummary();
  }

  private updateSummary(): void {
    const dict = I18N[this.lang];
    this.summaryEl.textContent = `${dict.skin[this.curSkin]} · ${dict.shape[this.curShape]} · ${dict.panty[this.curPanty]} · ${dict.stocking[this.curStocking]}`;
    this.pillSwatch.className = `pill-swatch ${
      this.curSkin === 'asian'
        ? 'swatch-asian'
        : this.curSkin === 'caucasian'
          ? 'swatch-caucasian'
          : 'swatch-black-skin'
    }`;
  }

  private bindUI(): void {
    // Language toggle (ZH -> EN -> JA -> KO)
    this.btnLang?.addEventListener('click', () => {
      const idx = LANG_ORDER.indexOf(this.lang);
      const next = LANG_ORDER[(idx + 1) % LANG_ORDER.length];
      this.setLanguage(next);
    });
    // Wardrobe popover toggle
    this.btnWardrobe.addEventListener('click', () => {
      const hidden = this.popover.classList.toggle('hidden');
      this.btnWardrobe.classList.toggle('open', !hidden);
    });

    // Skin Tone buttons
    document.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-skin]', btn);
        this.curSkin = btn.dataset.skin as SkinToneId;
        this.updateSummary();
        this.cb.onSkinToneChange(this.curSkin);
      });
    });

    // Glute Shape buttons
    document.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-shape]', btn);
        this.curShape = btn.dataset.shape as GluteShapeId;
        this.updateSummary();
        this.cb.onGluteShapeChange(this.curShape);
      });
    });

    // Panty style buttons
    document.querySelectorAll<HTMLButtonElement>('[data-panty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-panty]', btn);
        this.curPanty = btn.dataset.panty as PantyStyleId;
        this.updateSummary();
        this.cb.onPantyChange(this.curPanty);
      });
    });

    // Leg stocking style buttons
    document.querySelectorAll<HTMLButtonElement>('[data-stocking]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-stocking]', btn);
        this.curStocking = btn.dataset.stocking as StockingStyleId;
        this.updateSummary();
        this.cb.onStockingChange(this.curStocking);
      });
    });

    // Render mode buttons
    document.querySelectorAll<HTMLButtonElement>('[data-render]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-render]', btn);
        this.cb.onRenderModeChange(btn.dataset.render as RenderMode);
      });
    });

    // Studio backdrop theme buttons
    document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-theme]', btn);
        const theme = btn.dataset.theme as StudioThemeId;
        document.body.classList.remove('theme-suite', 'theme-ivory', 'theme-velvet');
        document.body.classList.add(`theme-${theme}`);
        this.cb.onThemeChange(theme);
      });
    });

    // Tool buttons
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActive('[data-tool]', btn);
        this.cb.onToolChange(btn.dataset.tool as ToolMode);
      });
    });

    // Angle slider
    this.rngAngle.addEventListener('input', () => {
      const val = parseFloat(this.rngAngle.value);
      this.syncAngleSlider(val);
      this.cb.onAngleChange(val);
    });

    // Sound toggle (toggles crisp inline SVG icons via .muted class)
    this.btnSound.addEventListener('click', () => {
      this.soundEnabled = !this.soundEnabled;
      this.btnSound.classList.toggle('muted', !this.soundEnabled);
      this.cb.onSoundToggle(this.soundEnabled);
    });

    // Auto demo toggle (toggles Play/Pause inline SVG icons via .active class)
    this.btnDemo.addEventListener('click', () => {
      this.demoEnabled = !this.demoEnabled;
      this.btnDemo.classList.toggle('active', this.demoEnabled);
      this.cb.onDemoToggle(this.demoEnabled);
    });

    // Cool down / Reset
    document.getElementById('btn-cool')!.addEventListener('click', () => {
      this.cb.onCoolDown();
    });

    // Physics drawer toggle
    this.btnParams.addEventListener('click', () => {
      const hidden = this.drawer.classList.toggle('hidden');
      this.btnParams.classList.toggle('active', !hidden);
      if (!hidden) {
        this.sharePopover?.classList.add('hidden');
        this.btnShare?.classList.remove('active');
      }
    });
    document.getElementById('btn-close-drawer')!.addEventListener('click', () => {
      this.drawer.classList.add('hidden');
      this.btnParams.classList.remove('active');
    });

    // Overseas-first Share popover (X / Copy Link / Mobile Native Share)
    const shareUrl = 'https://wujing.vyagent.com/';
    const closeShare = () => {
      this.sharePopover?.classList.add('hidden');
      this.btnShare?.classList.remove('active');
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      this.btnShareNative?.classList.remove('hidden');
    }

    this.btnShare?.addEventListener('click', (e) => {
      e.stopPropagation();
      const hidden = this.sharePopover?.classList.toggle('hidden') ?? true;
      this.btnShare?.classList.toggle('active', !hidden);
      if (!hidden) {
        this.drawer.classList.add('hidden');
        this.btnParams.classList.remove('active');
      }
    });

    this.btnShareX?.addEventListener('click', () => {
      const dict = I18N[this.lang];
      const intent = `https://x.com/intent/tweet?text=${encodeURIComponent(dict.shareTweetText)}&url=${encodeURIComponent(shareUrl)}`;
      window.open(intent, '_blank', 'noopener,noreferrer');
      closeShare();
    });

    this.btnShareCopy?.addEventListener('click', async () => {
      const dict = I18N[this.lang];
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
        } else {
          const ta = document.createElement('textarea');
          ta.value = shareUrl;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
      } catch {
        // Ignore clipboard denial
      }
      if (this.lblShareCopy) this.lblShareCopy.textContent = dict.shareCopied;
      this.btnShareCopy?.classList.add('copied');
      if (this.copyResetTimer !== null) window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = window.setTimeout(() => {
        if (this.lblShareCopy) this.lblShareCopy.textContent = I18N[this.lang].shareCopy;
        this.btnShareCopy?.classList.remove('copied');
        closeShare();
      }, 1100);
    });

    this.btnShareNative?.addEventListener('click', async () => {
      const dict = I18N[this.lang];
      try {
        await navigator.share({
          title: dict.pageTitle,
          text: dict.shareTweetText,
          url: shareUrl,
        });
      } catch {
        // User cancelled native share sheet
      }
      closeShare();
    });

    document.addEventListener('pointerdown', (e) => {
      if (!this.sharePopover || this.sharePopover.classList.contains('hidden')) return;
      const target = e.target as Node | null;
      if (target && !this.sharePopover.contains(target) && !this.btnShare?.contains(target)) {
        closeShare();
      }
    });

    // Clean recording mode
    const toggleClean = () => {
      this.cleanMode = !this.cleanMode;
      document.body.classList.toggle('clean-mode', this.cleanMode);
      this.btnRestoreHud.classList.toggle('hidden', !this.cleanMode);
    };
    document.getElementById('btn-clean')!.addEventListener('click', toggleClean);
    this.btnRestoreHud.addEventListener('click', toggleClean);

    window.addEventListener('keydown', (e) => {
      if (e.key === 'h' || e.key === 'H') toggleClean();
      else if (e.key === '1') {
        document.querySelector<HTMLButtonElement>('[data-tool="palm"]')?.click();
      } else if (e.key === '2') {
        document.querySelector<HTMLButtonElement>('[data-tool="paddle"]')?.click();
      } else if (e.key === '3') {
        document.querySelector<HTMLButtonElement>('[data-tool="cane"]')?.click();
      } else if (e.key === 'r' || e.key === 'R') {
        document.querySelector<HTMLButtonElement>('[data-render="studio"]')?.click();
      } else if (e.key === 'w' || e.key === 'W') {
        document.querySelector<HTMLButtonElement>('[data-render="wireframe"]')?.click();
      } else if (e.key === 'e' || e.key === 'E') {
        document.querySelector<HTMLButtonElement>('[data-render="heatmap"]')?.click();
      }
    });

    const onSliderInput = () => {
      this.params.stiffness = parseFloat(this.rngStiffness.value);
      this.params.damping = parseFloat(this.rngDamping.value);
      this.params.waveSpeed = parseFloat(this.rngWaveSpeed.value);
      this.params.denier = parseFloat(this.rngDenier.value);
      this.params.gloss = parseFloat(this.rngGloss.value);
      this.params.erythemaGain = parseFloat(this.rngErythema.value);
      this.updateLabels();
      this.cb.onParamsChange({ ...this.params });
    };

    [
      this.rngStiffness,
      this.rngDamping,
      this.rngWaveSpeed,
      this.rngDenier,
      this.rngGloss,
      this.rngErythema,
    ].forEach((input) => input.addEventListener('input', onSliderInput));
  }

  private setActive(selector: string, activeEl: HTMLElement): void {
    document.querySelectorAll(selector).forEach((el) => el.classList.remove('active'));
    activeEl.classList.add('active');
  }

  public syncAngleSlider(theta: number): void {
    this.rngAngle.value = theta.toFixed(2);
    const deg = Math.round((theta * 180) / Math.PI);
    this.lblAngle.textContent = `${deg >= 0 ? '+' : ''}${deg}°`;
  }

  public syncSliders(params: PhysicsParams): void {
    this.params = { ...params };
    this.rngStiffness.value = String(params.stiffness);
    this.rngDamping.value = String(params.damping);
    this.rngWaveSpeed.value = String(params.waveSpeed);
    this.rngDenier.value = String(params.denier);
    this.rngGloss.value = String(params.gloss);
    this.rngErythema.value = String(params.erythemaGain);
    this.updateLabels();
  }

  private updateLabels(): void {
    this.lblStiffness.textContent = this.params.stiffness.toFixed(2);
    this.lblDamping.textContent = this.params.damping.toFixed(2);
    this.lblWaveSpeed.textContent = this.params.waveSpeed.toFixed(2);
    this.lblDenier.textContent = `${Math.round(this.params.denier)}D`;
    this.lblGloss.textContent = this.params.gloss.toFixed(2);
    this.lblErythema.textContent = this.params.erythemaGain.toFixed(2);
  }

  public updateTelemetry(gForce: number, energyPct: number, tempC: number, combo: number): void {
    if (this.valGForce) this.valGForce.textContent = gForce.toFixed(1);
    if (this.valEnergy) this.valEnergy.textContent = String(Math.round(energyPct));
    if (this.valTemp) this.valTemp.textContent = tempC.toFixed(1);
    if (this.valCombo) this.valCombo.textContent = `×${combo}`;
  }
}
