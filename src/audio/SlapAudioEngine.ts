import type { PantyStyleId, SlapEvent, StockingStyleId } from '../types';

type SampleName =
  | 'palm_1' | 'palm_2' | 'palm_3' | 'palm_4'
  | 'paddle_1' | 'paddle_2' | 'paddle_3'
  | 'cane_1' | 'cane_2' | 'cane_3'
  | 'voice_soft_a' | 'voice_soft_b' | 'voice_soft_c'
  | 'voice_gasp_a' | 'voice_gasp_b' | 'voice_gasp_c'
  | 'voice_pain_a' | 'voice_pain_b'
  | 'breath_in' | 'breath_out'
  | 'cloth_slide'
  | 'room_studio_ir';

const ASSETS: SampleName[] = [
  'palm_1', 'palm_2', 'palm_3', 'palm_4',
  'paddle_1', 'paddle_2', 'paddle_3',
  'cane_1', 'cane_2', 'cane_3',
  'voice_soft_a', 'voice_soft_b', 'voice_soft_c',
  'voice_gasp_a', 'voice_gasp_b', 'voice_gasp_c',
  'voice_pain_a', 'voice_pain_b',
  'breath_in', 'breath_out',
  'cloth_slide',
  'room_studio_ir',
];

const PALM_TIERS: SampleName[] = ['palm_1', 'palm_2', 'palm_3', 'palm_4'];
const PADDLE_TIERS: SampleName[] = ['paddle_1', 'paddle_2', 'paddle_3'];
const CANE_TIERS: SampleName[] = ['cane_1', 'cane_2', 'cane_3'];

interface MixSettings {
  impact: number;
  voice: number;
  room: number;
}

/**
 * Studio-mastered 3-material Foley & intimate human vocal audio engine:
 *   1. Palm (手掌): 4-tier velocity bank — instantaneous (<2ms) bare-skin air-seal "啪!",
 *      4-finger staggered micro-flam, cupped-palm Helmholtz cavity & viscoelastic recoil.
 *   2. Black Leather Paddle (皮拍): 3-tier bank — subtle heavy swing whoosh, dense wide
 *      pebbled-cowhide flat slam & deep weighty flesh compression thud (zero hollow wood!).
 *   3. Black Riding Crop / Cane (小黑棍): 3-tier bank — crisp 42ms aerodynamic rod swish ("嗖—"),
 *      blistering <0.8ms folded-leather popper crack & dry high-tension skin sting.
 *   4. Garment acoustic coupling: bare skin / silk / sheer nylon / cotton / modal dynamically
 *      shape spectral damping & fabric friction rustle.
 *   5. Intimate human female vocal feedback: trimmed crisp onset, warm chest EQ (no shrill
 *      screech), round-robin non-repeating pool, natural neural reaction latency & follow-up breath.
 */
export class SlapAudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private mixBus!: GainNode;
  private dryBus!: GainNode;
  private wetBus!: GainNode;
  private convolver!: ConvolverNode;
  private comp!: DynamicsCompressorNode;
  private shaper!: WaveShaperNode;
  private buffers = new Map<SampleName, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private lastVoiceAt = -10;
  private lastVoiceName: SampleName | null = null;
  private activeVoiceGain: GainNode | null = null;
  private activeVoiceSrc: AudioBufferSourceNode | null = null;
  private activeSources = 0;

  public enabled = true;
  public mix: MixSettings = { impact: 1.0, voice: 0.78, room: 0.30 };
  public loaded = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.expose();
      this.buildGraph();
      void this.loadBank();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private expose(): void {
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__WUJING_AUDIO__ = this;
    }
  }

  private buildGraph(): void {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = 1.0;

    // Gentle analog tape warmth soft-clipper preserves fast transient punch without digital harshness
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = (Math.tanh(x * 1.28) / Math.tanh(1.28)) * 0.94;
    }
    this.shaper.curve = curve;
    this.shaper.oversample = '4x';

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -8;
    this.comp.knee.value = 6;
    this.comp.ratio.value = 2.8;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.12;

    this.mixBus = ctx.createGain();
    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;

    this.convolver = ctx.createConvolver();
    this.wetBus = ctx.createGain();
    this.wetBus.gain.value = this.mix.room;

    this.mixBus.connect(this.dryBus);
    this.dryBus.connect(this.shaper);
    this.mixBus.connect(this.convolver);
    this.convolver.connect(this.wetBus);
    this.wetBus.connect(this.shaper);
    this.shaper.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(ctx.destination);
  }

  private async loadBank(): Promise<void> {
    if (this.loading) return this.loading;
    const ctx = this.ctx!;
    const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/') + 'audio/';
    this.loading = Promise.all(
      ASSETS.map(async (name) => {
        try {
          const res = await fetch(`${base}${name}.wav`);
          if (!res.ok) throw new Error(`${name} ${res.status}`);
          const decoded = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, decoded);
        } catch (err) {
          console.warn(`[audio] Missing sample ${name}`, err);
        }
      })
    ).then(() => {
      const ir = this.buffers.get('room_studio_ir');
      if (ir) this.convolver.buffer = ir;
      this.loaded = this.buffers.size >= ASSETS.length - 1;
    });
    return this.loading;
  }

  public setMix(next: Partial<MixSettings>): void {
    Object.assign(this.mix, next);
    if (this.ctx) {
      this.wetBus.gain.setTargetAtTime(this.mix.room, this.ctx.currentTime, 0.05);
    }
  }

  private materialProfile(panty: PantyStyleId, stocking: StockingStyleId) {
    const fullHose = stocking === 'pantyhose_black' || stocking === 'pantyhose_white';
    const fullCotton = panty === 'brief' || panty === 'boyshort';
    const silkBikini = panty === 'bikini';
    const thighHose = stocking === 'thigh_black' || stocking === 'thigh_white';

    if (fullCotton) {
      return { cutoff: 3800, gainDb: -2.8, cloth: 0.50, clothHp: 900, clothRate: 0.96 };
    }
    if (fullHose) {
      return { cutoff: 7600, gainDb: -1.6, cloth: 0.58, clothHp: 2400, clothRate: 1.14 };
    }
    if (silkBikini) {
      return { cutoff: 11800, gainDb: -0.9, cloth: 0.34, clothHp: 2800, clothRate: 1.18 };
    }
    if (thighHose) {
      return { cutoff: 13500, gainDb: -0.6, cloth: 0.24, clothHp: 2400, clothRate: 1.08 };
    }
    return { cutoff: 18500, gainDb: 0.0, cloth: 0.0, clothHp: 1200, clothRate: 1.0 };
  }

  private forceT(force: number): number {
    return Math.min(1, Math.max(0, (force - 0.22) / 1.38));
  }

  private playSample(
    name: SampleName,
    when: number,
    gain: number,
    rate: number,
    destination: AudioNode,
    opts: { offset?: number; pan?: number; lowpass?: number; highpass?: number; monophonicVoice?: boolean } = {}
  ): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || gain <= 0.0005) return;

    // Monophonic vocal choke: gently fade out any prior vocal clip so one human throat never overlaps itself
    if (opts.monophonicVoice && this.activeVoiceGain && this.activeVoiceSrc) {
      try {
        const chokeAt = Math.max(ctx.currentTime, when - 0.015);
        this.activeVoiceGain.gain.cancelScheduledValues(chokeAt);
        this.activeVoiceGain.gain.setValueAtTime(this.activeVoiceGain.gain.value, chokeAt);
        this.activeVoiceGain.gain.linearRampToValueAtTime(0.0001, chokeAt + 0.035);
        this.activeVoiceSrc.stop(chokeAt + 0.045);
      } catch {
        /* already ended */
      }
      this.activeVoiceGain = null;
      this.activeVoiceSrc = null;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    let node: AudioNode = src;
    if (opts.highpass) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = opts.highpass;
      hp.Q.value = 0.7;
      node.connect(hp);
      node = hp;
    }
    if (opts.lowpass && opts.lowpass < 18000) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lowpass;
      lp.Q.value = 0.65;
      node.connect(lp);
      node = lp;
    }
    if (opts.pan && Math.abs(opts.pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, opts.pan));
      node.connect(panner);
      node = panner;
    }

    const g = ctx.createGain();
    g.gain.value = gain;
    node.connect(g);
    g.connect(destination);

    if (opts.monophonicVoice) {
      this.activeVoiceGain = g;
      this.activeVoiceSrc = src;
    }

    this.activeSources++;
    src.onended = () => {
      this.activeSources--;
      if (this.activeVoiceSrc === src) {
        this.activeVoiceSrc = null;
        this.activeVoiceGain = null;
      }
      try {
        g.disconnect();
        src.disconnect();
      } catch {
        /* noop */
      }
    };
    src.start(when, opts.offset ?? 0);
  }

  /** Equal-power crossfade across a multi-velocity sample tier array */
  private playTierCrossfade(
    tiers: SampleName[],
    t: number,
    when: number,
    gain: number,
    pan: number,
    lowpass: number,
    rateSpread = 0.045
  ): void {
    const pos = t * (tiers.length - 1);
    const i = Math.min(tiers.length - 2, Math.floor(pos));
    const f = pos - i;
    const gA = Math.cos(f * Math.PI * 0.5);
    const gB = Math.sin(f * Math.PI * 0.5);
    const baseRate = 1.0 + (Math.random() - 0.5) * rateSpread;

    this.playSample(tiers[i], when, gain * gA, baseRate * 0.995, this.mixBus, { pan, lowpass });
    if (gB > 0.02) {
      this.playSample(tiers[i + 1], when, gain * gB, baseRate * 1.005, this.mixBus, { pan, lowpass });
    }
  }

  private pickVoice(pool: SampleName[]): SampleName {
    const filtered = pool.filter((n) => n !== this.lastVoiceName);
    const list = filtered.length > 0 ? filtered : pool;
    const picked = list[Math.floor(Math.random() * list.length)];
    this.lastVoiceName = picked;
    return picked;
  }

  public playSlap(ev: SlapEvent, panty: PantyStyleId, stocking: StockingStyleId): void {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.loaded) {
      if (!this.loading) void this.loadBank();
      return;
    }

    const now = ctx.currentTime + 0.004;
    const t = this.forceT(ev.force);
    const profile = this.materialProfile(panty, stocking);
    const pan = Math.max(-0.52, Math.min(0.52, (ev.uvX - 0.5) * 1.15));

    const impactGain = (0.50 + 0.58 * Math.pow(t, 0.72)) * this.mix.impact;
    const matGain = Math.pow(10, profile.gainDb / 20);

    // 1. Primary 3-Material Impact Layer (distinct physical timbres!)
    let contactDelay = 0.0;
    if (ev.tool === 'cane') {
      // Riding crop / black cane: 42ms aerodynamic swish -> sharp whip-crack!
      contactDelay = 0.040;
      this.playTierCrossfade(CANE_TIERS, t, now, impactGain * 1.04 * matGain, pan, Math.min(profile.cutoff, 17500), 0.06);
    } else if (ev.tool === 'paddle') {
      // Heavy pebbled black leather paddle: 28ms swing -> thick flat leather slam & weighty thud!
      contactDelay = 0.026;
      this.playTierCrossfade(PADDLE_TIERS, t, now, impactGain * 1.06 * matGain, pan, Math.min(profile.cutoff, 14500), 0.045);
    } else {
      // Bare human palm: crisp instantaneous skin-on-skin "啪!" + 4-finger flam + warm cavity!
      contactDelay = 0.002;
      this.playTierCrossfade(PALM_TIERS, t, now, impactGain * 1.02 * matGain, pan, profile.cutoff, 0.055);
    }

    // 2. Subtle Fabric / Nylon Friction Swish when hitting clothed / stockinged skin
    if (profile.cloth > 0 && t > 0.16) {
      this.playSample(
        'cloth_slide',
        now + contactDelay + 0.006,
        impactGain * profile.cloth * 0.30,
        profile.clothRate * (0.95 + Math.random() * 0.10),
        this.mixBus,
        {
          pan,
          highpass: profile.clothHp,
          lowpass: 9500,
          offset: Math.random() * 0.12,
        }
      );
    }

    // 3. Intimate, Natural Human Female Vocal Reaction (studio-clean CC0, monophonic choke, silky air)
    const minCooldown = ev.tool === 'cane' ? 0.60 : 0.70;
    const voiceReady = this.mix.voice > 0.02 && now - this.lastVoiceAt > minCooldown;

    if (voiceReady) {
      // Light taps give soft breathy reaction ~50% of the time; harder hits / cane react reliably
      const caneBoost = ev.tool === 'cane' ? 0.18 : ev.tool === 'paddle' ? 0.10 : 0.0;
      const effT = Math.min(1.0, t + caneBoost);
      const triggerChance = effT < 0.35 ? 0.52 : 0.68 + 0.28 * effT;

      if (Math.random() < triggerChance) {
        // Natural human startle reflex latency (~56–96ms after actual skin contact)
        const reflexDelay = contactDelay + 0.056 + Math.random() * 0.040;
        let sample: SampleName;
        let vGain: number;

        if (effT < 0.36) {
          // Light pat: delicate breathy sigh / soft restrained "mm..."
          sample = this.pickVoice(['voice_soft_a', 'voice_soft_b', 'voice_soft_c']);
          vGain = this.mix.voice * (0.42 + 0.18 * effT);
        } else if (effT < 0.72) {
          // Medium slap / firm paddle: crisp tender "Ah~" / startled breathy gasp / soft "uh~"
          sample = this.pickVoice(['voice_gasp_a', 'voice_gasp_b', 'voice_gasp_c', 'voice_soft_c']);
          vGain = this.mix.voice * (0.50 + 0.20 * effT);
        } else {
          // Heavy slap / sharp black cane: authentic restrained flinch & breathless "ooh~/ah~"
          sample = this.pickVoice(['voice_pain_a', 'voice_pain_b', 'voice_gasp_a', 'voice_gasp_c']);
          vGain = this.mix.voice * (0.56 + 0.22 * effT);
        }

        const voiceRate = 0.975 + Math.random() * 0.05;
        this.playSample(sample, now + reflexDelay, vGain, voiceRate, this.mixBus, {
          pan: pan * 0.16,
          lowpass: 8400,
          monophonicVoice: true,
        });
        this.lastVoiceAt = now;

        // Subtle silky ASMR exhale after heavier hits (gives lifelike physical presence)
        if (effT > 0.58 && Math.random() < 0.55) {
          this.playSample('breath_out', now + reflexDelay + 0.36 + Math.random() * 0.06, vGain * 0.36, 0.98 + Math.random() * 0.04, this.mixBus, {
            pan: pan * 0.12,
            lowpass: 6200,
          });
        }
      }
    }
  }

  public get stats() {
    return { loaded: this.loaded, samples: this.buffers.size, active: this.activeSources };
  }
}
