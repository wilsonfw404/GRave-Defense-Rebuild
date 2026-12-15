import { createDefaultAudioSettings } from '../engine/storage.ts';
import type { AudioSettings, SoundTrigger } from '../engine/types.ts';
import { resolveAssetUrl } from '../utils/assetUrl.ts';

export type AudioChannel = 'bgm' | 'sfx' | 'enemy' | 'ui';
export type MusicTrack = 'level_bg';

const TOWER_SFX_MAP: Record<number, string> = {
  0: 'explosion',
  1: 'shot',
  2: 'shot_big',
  3: 'double_shot',
  4: 'rocket',
  5: 'arrow',
  6: 'faza2',
  7: 'money',
  8: 'cold_tower',
  9: 'creo',
  10: 'hot_gun',
  11: 'arrow',
  13: 'creo',
  14: 'faza2',
  15: 'napalm',
  16: 'faza2',
  17: 'explosion',
};

const ENEMY_SFX_MAP: Record<number, string> = {
  0: 'creep_worm',
  1: 'creep_zombie',
  2: 'creep_zombie',
  3: 'creep_mummy',
  4: 'creep_zombie',
  5: 'creep_vampire',
  6: 'creep_zombie',
  7: 'creep_oborot',
  8: 'creep_gargul',
  9: 'creep_zombie',
  10: 'creep_death',
  11: 'creep_death',
  12: 'creep_queen',
  13: 'kamikaze',
  14: 'mantus',
  15: 'creep_death',
  16: 'creep_death',
  17: 'creep_queen',
  18: 'kamikaze',
  19: 'mantus',
  20: 'creep_queen',
  21: 'creep_worm',
  22: 'creep_vampire',
  23: 'creep_gargul',
  24: 'creep_santa',
  25: 'creep_elf',
  26: 'creep_egg',
  27: 'creep_robobunny',
  28: 'creep_death',
};

const BONUS_SFX_MAP: Record<number, string> = {
  0: 'money',
  1: 'life',
  2: 'update',
  3: 'explosion',
  4: 'cold_tower',
  5: 'present',
};

const CORE_PRELOAD_SFX = [
  'select',
  'update',
  'money',
  'life',
  'wave',
  'explosion',
  'shot',
  'shot_big',
  'double_shot',
  'rocket',
  'arrow',
  'faza2',
  'hot_gun',
  'napalm',
  'cold_tower',
  'creo',
  'present',
];

class WebSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private settings: AudioSettings = createDefaultAudioSettings();
  private lastPlayedAt: Record<string, number> = {};
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private bgmAudio: HTMLAudioElement | null = null;
  private readonly currentTrack: MusicTrack = 'level_bg';
  private userUnlocked = false;
  private unlockBound = false;
  private unloadBound = false;

  constructor() {
    this.bindUnlockListeners();
    this.bindUnloadListeners();
  }

  private bindUnlockListeners(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const onUnlock = () => {
      this.userUnlocked = true;
      const ctx = this.ensureContext();
      if (ctx) {
        for (const name of CORE_PRELOAD_SFX) {
          void this.loadSfxBuffer(name, ctx);
        }
      }
      this.syncBgmPlayback();
      window.removeEventListener('pointerdown', onUnlock, true);
      window.removeEventListener('keydown', onUnlock, true);
    };
    window.addEventListener('pointerdown', onUnlock, true);
    window.addEventListener('keydown', onUnlock, true);
  }

  private bindUnloadListeners(): void {
    if (this.unloadBound || typeof window === 'undefined') return;
    this.unloadBound = true;
    const onTeardown = () => {
      this.stopBgmForTeardown();
    };
    window.addEventListener('pagehide', onTeardown);
    window.addEventListener('beforeunload', onTeardown);
  }

  private stopBgmForTeardown(): void {
    if (this.bgmAudio && !this.bgmAudio.paused) {
      this.bgmAudio.pause();
    }
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncBgmPlayback();
  }

  setAudioSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    this.syncBgmPlayback();
  }

  private getEffectiveGain(channel: AudioChannel): number {
    if (this.muted) return 0;
    const master = Math.max(0, Math.min(1, this.settings.masterVolume));
    if (master <= 0.001) return 0;
    let ch = 1;
    switch (channel) {
      case 'bgm':
        ch = this.settings.bgmVolume;
        break;
      case 'sfx':
        ch = this.settings.sfxVolume;
        break;
      case 'enemy':
        ch = this.settings.enemyVolume;
        break;
      case 'ui':
        ch = this.settings.uiVolume;
        break;
    }
    return master * Math.max(0, Math.min(1, ch));
  }

  private syncBgmPlayback(): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    const targetVol = this.getEffectiveGain('bgm');

    if (!this.bgmAudio) {
      if (targetVol <= 0.001 || !this.userUnlocked) return;
      const audio = new Audio(resolveAssetUrl(`/assets/audio/music/${this.currentTrack}.mp3`));
      audio.loop = true;
      audio.preload = 'auto';
      audio.setAttribute('data-track', this.currentTrack);
      this.bgmAudio = audio;
    }

    this.bgmAudio.volume = Math.max(0, Math.min(1, targetVol));
    if (targetVol <= 0.001) {
      if (!this.bgmAudio.paused) {
        this.bgmAudio.pause();
      }
      return;
    }

    if (this.userUnlocked && this.bgmAudio.paused) {
      void this.bgmAudio.play().catch(() => {
        // 忽略瀏覽器自動播放限制
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private loadSfxBuffer(name: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(name);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loadingBuffers.get(name);
    if (inflight) return inflight;

    const url = resolveAssetUrl(`/assets/audio/sfx/${name}.wav`);
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (decoded) this.bufferCache.set(name, decoded);
        this.loadingBuffers.delete(name);
        return decoded;
      })
      .catch(() => {
        this.loadingBuffers.delete(name);
        return null;
      });

    this.loadingBuffers.set(name, p);
    return p;
  }

  private playBufferOrFallback(
    sfxName: string,
    channel: AudioChannel,
    minGapMs: number,
    throttleKey: string,
    fallbackKind: SoundTrigger['kind'],
    gainScale = 0.65,
  ): void {
    const vol = this.getEffectiveGain(channel);
    if (vol <= 0.001) return;

    const nowMs = performance.now();
    if (nowMs - (this.lastPlayedAt[throttleKey] ?? 0) < minGapMs) return;
    this.lastPlayedAt[throttleKey] = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const buf = this.bufferCache.get(sfxName);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = vol * gainScale;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      return;
    }

    void this.loadSfxBuffer(sfxName, ctx);
    this.playSynthFallback(ctx, fallbackKind, vol);
  }

  playUi(sfxName: 'select' | 'update' | 'money' | 'wave' = 'select'): void {
    this.userUnlocked = true;
    this.syncBgmPlayback();
    this.playBufferOrFallback(sfxName, 'ui', 55, `ui:${sfxName}`, 'build', 0.55);
  }

  playPreview(channel: 'bgm' | 'sfx' | 'enemy' | 'ui'): void {
    this.userUnlocked = true;
    this.syncBgmPlayback();
    if (channel === 'bgm') return;
    if (channel === 'sfx') {
      this.playBufferOrFallback('shot_big', 'sfx', 0, 'preview:sfx', 'cannon', 0.65);
    } else if (channel === 'enemy') {
      this.playBufferOrFallback('creep_zombie', 'enemy', 0, 'preview:enemy', 'kill', 0.65);
    } else {
      this.playBufferOrFallback('select', 'ui', 0, 'preview:ui', 'build', 0.65);
    }
  }

  play(trigger: SoundTrigger): void {
    const { kind, towerTemplateId, enemyTemplateId, bonusId } = trigger;

    if (kind === 'win' || kind === 'lose') {
      const vol = this.getEffectiveGain('ui');
      if (vol <= 0.001) return;
      const nowMs = performance.now();
      if (nowMs - (this.lastPlayedAt[kind] ?? 0) < 250) return;
      this.lastPlayedAt[kind] = nowMs;
      const ctx = this.ensureContext();
      if (ctx) this.playSynthFallback(ctx, kind, vol);
      return;
    }

    if (kind === 'wave') {
      this.playBufferOrFallback('wave', 'ui', 500, 'wave', 'bonus', 0.55);
      return;
    }

    if (kind === 'build') {
      this.playBufferOrFallback('update', 'ui', 60, 'build', 'build', 0.6);
      return;
    }

    if (kind === 'sell') {
      this.playBufferOrFallback('money', 'ui', 60, 'sell', 'sell', 0.6);
      return;
    }

    if (kind === 'leak') {
      this.playBufferOrFallback('life', 'ui', 160, 'leak', 'leak', 0.6);
      return;
    }

    if (kind === 'bonus') {
      if (towerTemplateId === 7) {
        this.playBufferOrFallback('money', 'ui', 500, 'money_tower', 'bonus', 0.45);
        return;
      }
      const sfxName = (bonusId !== undefined ? BONUS_SFX_MAP[bonusId] : undefined) ?? 'money';
      this.playBufferOrFallback(sfxName, 'ui', 80, `bonus:${sfxName}`, 'bonus', 0.65);
      return;
    }

    if (kind === 'kill') {
      const sfxName =
        (enemyTemplateId !== undefined ? ENEMY_SFX_MAP[enemyTemplateId] : undefined) ??
        'creep_zombie';
      this.playBufferOrFallback(sfxName, 'enemy', 95, `kill:${sfxName}`, 'kill', 0.52);
      return;
    }

    if (kind === 'explosion') {
      this.playBufferOrFallback('explosion', 'sfx', 75, 'explosion', 'explosion', 0.65);
      return;
    }

    // Tower shots ('shoot', 'cannon', 'laser', 'zap')
    const towerSfx =
      (towerTemplateId !== undefined ? TOWER_SFX_MAP[towerTemplateId] : undefined) ??
      (kind === 'cannon'
        ? 'double_shot'
        : kind === 'zap' || kind === 'laser'
          ? 'faza2'
          : 'shot');
    const minGap =
      towerSfx === 'shot' || towerSfx === 'shot_big' || towerSfx === 'faza2' || towerSfx === 'cold_tower'
        ? 95
        : 75;
    this.playBufferOrFallback(towerSfx, 'sfx', minGap, `sfx:${towerSfx}`, kind, 0.55);
  }

  private playSynthFallback(
    ctx: AudioContext,
    kind: SoundTrigger['kind'],
    channelGain: number,
  ): void {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const scale = Math.max(0.01, channelGain);

    switch (kind) {
      case 'shoot':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(160, t + 0.05);
        gain.gain.setValueAtTime(0.05 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        osc.start(t);
        osc.stop(t + 0.06);
        break;
      case 'cannon':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(170, t);
        osc.frequency.exponentialRampToValueAtTime(55, t + 0.14);
        gain.gain.setValueAtTime(0.09 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.start(t);
        osc.stop(t + 0.16);
        break;
      case 'laser':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(920, t);
        osc.frequency.exponentialRampToValueAtTime(640, t + 0.06);
        gain.gain.setValueAtTime(0.04 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.start(t);
        osc.stop(t + 0.07);
        break;
      case 'zap':
        osc.type = 'square';
        osc.frequency.setValueAtTime(760, t);
        osc.frequency.exponentialRampToValueAtTime(240, t + 0.09);
        gain.gain.setValueAtTime(0.045 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.start(t);
        osc.stop(t + 0.1);
        break;
      case 'explosion':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.22);
        gain.gain.setValueAtTime(0.11 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.start(t);
        osc.stop(t + 0.25);
        break;
      case 'kill':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.exponentialRampToValueAtTime(990, t + 0.07);
        gain.gain.setValueAtTime(0.04 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.start(t);
        osc.stop(t + 0.085);
        break;
      case 'build':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(560, t + 0.09);
        gain.gain.setValueAtTime(0.08 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.start(t);
        osc.stop(t + 0.11);
        break;
      case 'sell':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.exponentialRampToValueAtTime(1320, t + 0.1);
        gain.gain.setValueAtTime(0.07 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.start(t);
        osc.stop(t + 0.12);
        break;
      case 'bonus':
      case 'wave':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523, t);
        osc.frequency.setValueAtTime(659, t + 0.06);
        osc.frequency.setValueAtTime(784, t + 0.12);
        gain.gain.setValueAtTime(0.08 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.start(t);
        osc.stop(t + 0.23);
        break;
      case 'leak':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(210, t);
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.18);
        gain.gain.setValueAtTime(0.09 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.start(t);
        osc.stop(t + 0.21);
        break;
      case 'win':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523, t);
        osc.frequency.setValueAtTime(659, t + 0.1);
        osc.frequency.setValueAtTime(784, t + 0.2);
        osc.frequency.setValueAtTime(1046, t + 0.3);
        gain.gain.setValueAtTime(0.09 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.start(t);
        osc.stop(t + 0.56);
        break;
      case 'lose':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(80, t + 0.45);
        gain.gain.setValueAtTime(0.09 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        osc.start(t);
        osc.stop(t + 0.5);
        break;
    }
  }
}

export const soundEngine = new WebSoundEngine();
