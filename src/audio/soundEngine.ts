import { createDefaultAudioSettings } from '../engine/storage.ts';
import type { AudioSettings, GameSpeed, SoundTrigger } from '../engine/types.ts';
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

/** 高頻／持續型戰鬥音效：限制同時間僅播放 1 道並加長冷卻，避免多塔疊加刺耳雜訊 */
const SUSTAINED_OR_BRIGHT_SFX = new Set<string>([
  'faza2',
  'hot_gun',
  'cold_tower',
  'creo',
  'napalm',
]);

/** 各類音效專屬增益係數（平衡原版 WAV 錄音電平差異） */
const SFX_GAIN_SCALE: Record<string, number> = {
  faza2: 0.28,
  hot_gun: 0.3,
  cold_tower: 0.3,
  creo: 0.32,
  napalm: 0.36,
  shot: 0.36,
  shot_big: 0.38,
  double_shot: 0.36,
  arrow: 0.36,
  rocket: 0.4,
  explosion: 0.46,
};

/** 依原版 WAV 長度（400~910ms）校準的單音效冷卻時間（毫秒） */
const SFX_COOLDOWN_MS: Record<string, number> = {
  faza2: 260,
  hot_gun: 260,
  cold_tower: 245,
  creo: 240,
  napalm: 240,
  rocket: 195,
  explosion: 170,
  shot: 165,
  shot_big: 170,
  double_shot: 165,
  arrow: 165,
};

interface ActiveVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  channel: 'sfx' | 'enemy' | 'ui';
  sfxName: string;
  priority: number;
  startedAtMs: number;
  stopping: boolean;
}

const MAX_VOICES_BY_CHANNEL: Record<'sfx' | 'enemy' | 'ui', number> = {
  sfx: 4,
  enemy: 2,
  ui: 3,
};

class WebSoundEngine {
  private ctx: AudioContext | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private combatBus: GainNode | null = null;
  private enemyBus: GainNode | null = null;
  private uiBus: GainNode | null = null;

  private muted = false;
  private settings: AudioSettings = createDefaultAudioSettings();
  private lastPlayedAt: Record<string, number> = {};
  private lastGlobalShotAt = 0;
  private lastGlobalEnemyAt = 0;
  private activeVoices = new Set<ActiveVoice>();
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
    this.stopCombatVoices();
    if (this.bgmAudio && !this.bgmAudio.paused) {
      this.bgmAudio.pause();
    }
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopCombatVoices();
    }
    this.syncBgmPlayback();
  }

  setAudioSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    this.syncBgmPlayback();
  }

  /** 暫停、重開關卡或靜音時，平滑淡出殘留的戰鬥與怪物音效，避免爆音與殘響干擾 */
  stopCombatVoices(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const voice of this.activeVoices) {
      if (voice.channel === 'ui' || voice.stopping) continue;
      this.fadeOutAndStopVoice(voice, now, 0.055);
    }
  }

  private fadeOutAndStopVoice(voice: ActiveVoice, nowSec: number, fadeSec: number): void {
    if (voice.stopping) return;
    voice.stopping = true;
    try {
      voice.gain.gain.cancelScheduledValues(nowSec);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), nowSec);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, nowSec + fadeSec);
      voice.src.stop(nowSec + fadeSec + 0.01);
    } catch {
      this.activeVoices.delete(voice);
    }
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
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // 建立動態壓縮限幅母線，防止多塔齊射時波形疊加破音
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 16;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.14;
      compressor.connect(ctx.destination);
      this.masterCompressor = compressor;

      // 戰鬥音效高頻柔化（稍微壓低 3.8kHz 以上尖銳瞬態，長時間遊玩更耐聽）
      const combatShelf = ctx.createBiquadFilter();
      combatShelf.type = 'highshelf';
      combatShelf.frequency.value = 3800;
      combatShelf.gain.value = -3.0;
      combatShelf.connect(compressor);

      const combatBus = ctx.createGain();
      combatBus.gain.value = 1;
      combatBus.connect(combatShelf);
      this.combatBus = combatBus;

      const enemyBus = ctx.createGain();
      enemyBus.gain.value = 1;
      enemyBus.connect(compressor);
      this.enemyBus = enemyBus;

      const uiBus = ctx.createGain();
      uiBus.gain.value = 1;
      uiBus.connect(compressor);
      this.uiBus = uiBus;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getBusDestination(ctx: AudioContext, channel: 'sfx' | 'enemy' | 'ui'): AudioNode {
    if (channel === 'sfx') return this.combatBus ?? this.masterCompressor ?? ctx.destination;
    if (channel === 'enemy') return this.enemyBus ?? this.masterCompressor ?? ctx.destination;
    return this.uiBus ?? this.masterCompressor ?? ctx.destination;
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

  private countActiveVoices(channel?: 'sfx' | 'enemy' | 'ui', sfxName?: string): number {
    let count = 0;
    for (const v of this.activeVoices) {
      if (v.stopping) continue;
      if (channel && v.channel !== channel) continue;
      if (sfxName && v.sfxName !== sfxName) continue;
      count += 1;
    }
    return count;
  }

  private findOldestStealableVoice(
    channel: 'sfx' | 'enemy' | 'ui',
    maxPriority: number,
  ): ActiveVoice | null {
    let oldest: ActiveVoice | null = null;
    for (const v of this.activeVoices) {
      if (v.stopping || v.channel !== channel || v.priority > maxPriority) continue;
      if (!oldest || v.startedAtMs < oldest.startedAtMs) {
        oldest = v;
      }
    }
    return oldest;
  }

  private resolveTowerSfxName(trigger: SoundTrigger): string {
    const { kind, towerTemplateId } = trigger;
    return (
      (towerTemplateId !== undefined ? TOWER_SFX_MAP[towerTemplateId] : undefined) ??
      (kind === 'cannon'
        ? 'double_shot'
        : kind === 'zap' || kind === 'laser'
          ? 'faza2'
          : 'shot')
    );
  }

  private resolveEnemySfxName(trigger: SoundTrigger): string {
    return (
      (trigger.enemyTemplateId !== undefined ? ENEMY_SFX_MAP[trigger.enemyTemplateId] : undefined) ??
      'creep_zombie'
    );
  }

  private playBufferOrFallback(
    sfxName: string,
    channel: 'sfx' | 'enemy' | 'ui',
    minGapMs: number,
    throttleKey: string,
    fallbackKind: SoundTrigger['kind'],
    gainScale = 0.5,
    options?: {
      priority?: number;
      maxSameInstances?: number;
      pitchJitter?: number;
      ignoreCrowdingDuck?: boolean;
    },
  ): boolean {
    const vol = this.getEffectiveGain(channel);
    if (vol <= 0.001) return false;

    const nowMs = performance.now();
    if (minGapMs > 0 && nowMs - (this.lastPlayedAt[throttleKey] ?? 0) < minGapMs) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;

    const priority = options?.priority ?? (channel === 'ui' ? 3 : channel === 'enemy' ? 1 : 0);
    const maxSame =
      options?.maxSameInstances ??
      (channel === 'enemy' ? 1 : SUSTAINED_OR_BRIGHT_SFX.has(sfxName) ? 1 : 2);

    if (this.countActiveVoices(channel, sfxName) >= maxSame) {
      return false;
    }

    const channelCap = MAX_VOICES_BY_CHANNEL[channel];
    const activeInChannel = this.countActiveVoices(channel);
    if (activeInChannel >= channelCap) {
      // 高優先度音效（爆炸或 UI）允許平滑取代最舊的低優先度砲火聲道，低優先度則直接略過
      const victim = priority > 0 ? this.findOldestStealableVoice(channel, priority - 1) : null;
      if (victim) {
        this.fadeOutAndStopVoice(victim, ctx.currentTime, 0.025);
      } else {
        return false;
      }
    }

    this.lastPlayedAt[throttleKey] = nowMs;

    // 依當下同時發聲的戰鬥／怪物聲道數動態做 1 / sqrt(N) 柔化，確保 20 座砲塔與 2 座砲塔響度平衡
    let crowdFactor = 1;
    if (!options?.ignoreCrowdingDuck && channel !== 'ui') {
      const combatLoad =
        this.countActiveVoices('sfx') + this.countActiveVoices('enemy') * 0.6;
      crowdFactor = 1 / Math.sqrt(1 + combatLoad * 0.95);
    }

    const buf = this.bufferCache.get(sfxName);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;

      // 細微音高隨機化（±5%），消除相同 WAV 重疊時的金屬相位共振感
      const jitter = options?.pitchJitter ?? 0;
      if (jitter > 0) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
      }

      const gain = ctx.createGain();
      const targetGain = Math.max(0.001, vol * gainScale * crowdFactor);
      gain.gain.setValueAtTime(targetGain, ctx.currentTime);
      src.connect(gain);
      gain.connect(this.getBusDestination(ctx, channel));

      const voice: ActiveVoice = {
        src,
        gain,
        channel,
        sfxName,
        priority,
        startedAtMs: nowMs,
        stopping: false,
      };
      this.activeVoices.add(voice);
      src.onended = () => {
        this.activeVoices.delete(voice);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // 忽略已斷開節點錯誤
        }
      };

      src.start();
      return true;
    }

    void this.loadSfxBuffer(sfxName, ctx);
    this.playSynthFallback(ctx, fallbackKind, vol * crowdFactor, channel);
    return true;
  }

  playUi(sfxName: 'select' | 'update' | 'money' | 'wave' = 'select'): void {
    this.userUnlocked = true;
    this.syncBgmPlayback();
    this.playBufferOrFallback(sfxName, 'ui', 55, `ui:${sfxName}`, 'build', 0.5, {
      priority: 3,
      maxSameInstances: 2,
      ignoreCrowdingDuck: true,
    });
  }

  playPreview(channel: 'bgm' | 'sfx' | 'enemy' | 'ui'): void {
    this.userUnlocked = true;
    this.syncBgmPlayback();
    if (channel === 'bgm') return;
    if (channel === 'sfx') {
      this.playBufferOrFallback('shot_big', 'sfx', 0, 'preview:sfx', 'cannon', 0.5, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    } else if (channel === 'enemy') {
      this.playBufferOrFallback('creep_zombie', 'enemy', 0, 'preview:enemy', 'kill', 0.45, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    } else {
      this.playBufferOrFallback('select', 'ui', 0, 'preview:ui', 'build', 0.55, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    }
  }

  /**
   * 批次處理單幀積累的引擎音效事件：
   * 1. 優先播放重要事件（勝負／波次／漏怪／道具）與爆炸。
   * 2. 對多塔齊射與同幀大量擊殺去重，並以「最久未播過」優先排序，保留多樣武器層次又不吵雜。
   */
  playBatch(triggers: SoundTrigger[], gameSpeed: GameSpeed = 1): void {
    if (triggers.length === 0) return;
    if (triggers.length === 1) {
      this.play(triggers[0], gameSpeed);
      return;
    }

    const events: SoundTrigger[] = [];
    let explosionTrigger: SoundTrigger | null = null;
    const shotBySfx = new Map<string, SoundTrigger>();
    const killBySfx = new Map<string, SoundTrigger>();

    for (const tr of triggers) {
      if (
        tr.kind === 'win' ||
        tr.kind === 'lose' ||
        tr.kind === 'wave' ||
        tr.kind === 'leak' ||
        tr.kind === 'build' ||
        tr.kind === 'sell' ||
        tr.kind === 'bonus'
      ) {
        events.push(tr);
      } else if (tr.kind === 'explosion') {
        if (!explosionTrigger) explosionTrigger = tr;
      } else if (tr.kind === 'kill') {
        const sfxName = this.resolveEnemySfxName(tr);
        if (!killBySfx.has(sfxName)) killBySfx.set(sfxName, tr);
      } else {
        const sfxName = this.resolveTowerSfxName(tr);
        if (!shotBySfx.has(sfxName)) shotBySfx.set(sfxName, tr);
      }
    }

    for (const ev of events) {
      this.play(ev, gameSpeed);
    }

    if (explosionTrigger) {
      this.play(explosionTrigger, gameSpeed);
    }

    if (shotBySfx.size > 0) {
      const sortedShots = Array.from(shotBySfx.entries()).sort(
        ([sfxA], [sfxB]) =>
          (this.lastPlayedAt[`sfx:${sfxA}`] ?? 0) - (this.lastPlayedAt[`sfx:${sfxB}`] ?? 0),
      );
      for (const [, tr] of sortedShots) {
        if (this.play(tr, gameSpeed)) {
          break;
        }
      }
    }

    if (killBySfx.size > 0) {
      const sortedKills = Array.from(killBySfx.entries()).sort(
        ([sfxA], [sfxB]) =>
          (this.lastPlayedAt[`kill:${sfxA}`] ?? 0) - (this.lastPlayedAt[`kill:${sfxB}`] ?? 0),
      );
      for (const [, tr] of sortedKills) {
        if (this.play(tr, gameSpeed)) {
          break;
        }
      }
    }
  }

  play(trigger: SoundTrigger, gameSpeed: GameSpeed = 1): boolean {
    const { kind, towerTemplateId, bonusId } = trigger;
    const speedPaceMult = gameSpeed === 3 ? 1.45 : gameSpeed === 2 ? 1.22 : 1;

    if (kind === 'win' || kind === 'lose') {
      const vol = this.getEffectiveGain('ui');
      if (vol <= 0.001) return false;
      const nowMs = performance.now();
      if (nowMs - (this.lastPlayedAt[kind] ?? 0) < 250) return false;
      this.lastPlayedAt[kind] = nowMs;
      this.stopCombatVoices();
      const ctx = this.ensureContext();
      if (ctx) {
        this.playSynthFallback(ctx, kind, vol, 'ui');
        return true;
      }
      return false;
    }

    if (kind === 'wave') {
      return this.playBufferOrFallback('wave', 'ui', 500, 'wave', 'bonus', 0.5, {
        priority: 3,
        maxSameInstances: 1,
        ignoreCrowdingDuck: true,
      });
    }

    if (kind === 'build') {
      return this.playBufferOrFallback('update', 'ui', 60, 'build', 'build', 0.52, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    }

    if (kind === 'sell') {
      return this.playBufferOrFallback('money', 'ui', 60, 'sell', 'sell', 0.52, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    }

    if (kind === 'leak') {
      return this.playBufferOrFallback('life', 'ui', 220, 'leak', 'leak', 0.55, {
        priority: 3,
        maxSameInstances: 1,
        ignoreCrowdingDuck: true,
      });
    }

    if (kind === 'bonus') {
      if (towerTemplateId === 7) {
        return this.playBufferOrFallback('money', 'ui', 650, 'money_tower', 'bonus', 0.36, {
          priority: 2,
          maxSameInstances: 1,
        });
      }
      const sfxName = (bonusId !== undefined ? BONUS_SFX_MAP[bonusId] : undefined) ?? 'money';
      return this.playBufferOrFallback(sfxName, 'ui', 90, `bonus:${sfxName}`, 'bonus', 0.55, {
        priority: 3,
        ignoreCrowdingDuck: true,
      });
    }

    if (kind === 'kill') {
      const nowMs = performance.now();
      const globalEnemyGap = Math.round(190 * speedPaceMult);
      if (nowMs - this.lastGlobalEnemyAt < globalEnemyGap) return false;

      const sfxName = this.resolveEnemySfxName(trigger);
      const played = this.playBufferOrFallback(
        sfxName,
        'enemy',
        Math.round(340 * speedPaceMult),
        `kill:${sfxName}`,
        'kill',
        0.34,
        {
          priority: 1,
          maxSameInstances: 1,
          pitchJitter: 0.06,
        },
      );
      if (played) {
        this.lastGlobalEnemyAt = nowMs;
      }
      return played;
    }

    if (kind === 'explosion') {
      return this.playBufferOrFallback(
        'explosion',
        'sfx',
        Math.round((SFX_COOLDOWN_MS.explosion ?? 170) * speedPaceMult),
        'explosion',
        'explosion',
        SFX_GAIN_SCALE.explosion ?? 0.46,
        {
          priority: 1,
          maxSameInstances: 2,
          pitchJitter: 0.05,
        },
      );
    }

    // 砲塔開火音效（'shoot', 'cannon', 'laser', 'zap'）：套用全域開火節拍與多聲道控管
    const nowMs = performance.now();
    const globalShotGap = gameSpeed === 3 ? 130 : gameSpeed === 2 ? 110 : 85;
    if (nowMs - this.lastGlobalShotAt < globalShotGap) return false;

    const towerSfx = this.resolveTowerSfxName(trigger);
    const baseCooldown = SFX_COOLDOWN_MS[towerSfx] ?? 170;
    const minGap = Math.round(baseCooldown * speedPaceMult);
    const gainScale = SFX_GAIN_SCALE[towerSfx] ?? 0.36;

    const played = this.playBufferOrFallback(
      towerSfx,
      'sfx',
      minGap,
      `sfx:${towerSfx}`,
      kind,
      gainScale,
      {
        priority: 0,
        maxSameInstances: SUSTAINED_OR_BRIGHT_SFX.has(towerSfx) ? 1 : 2,
        pitchJitter: 0.05,
      },
    );
    if (played) {
      this.lastGlobalShotAt = nowMs;
    }
    return played;
  }

  private playSynthFallback(
    ctx: AudioContext,
    kind: SoundTrigger['kind'],
    channelGain: number,
    channel: 'sfx' | 'enemy' | 'ui',
  ): void {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(this.getBusDestination(ctx, channel));
    const scale = Math.max(0.01, channelGain);

    switch (kind) {
      case 'shoot':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(160, t + 0.05);
        gain.gain.setValueAtTime(0.035 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        osc.start(t);
        osc.stop(t + 0.06);
        break;
      case 'cannon':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(170, t);
        osc.frequency.exponentialRampToValueAtTime(55, t + 0.14);
        gain.gain.setValueAtTime(0.06 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.start(t);
        osc.stop(t + 0.16);
        break;
      case 'laser':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(920, t);
        osc.frequency.exponentialRampToValueAtTime(640, t + 0.06);
        gain.gain.setValueAtTime(0.03 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.start(t);
        osc.stop(t + 0.07);
        break;
      case 'zap':
        osc.type = 'square';
        osc.frequency.setValueAtTime(760, t);
        osc.frequency.exponentialRampToValueAtTime(240, t + 0.09);
        gain.gain.setValueAtTime(0.03 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.start(t);
        osc.stop(t + 0.1);
        break;
      case 'explosion':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.22);
        gain.gain.setValueAtTime(0.08 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.start(t);
        osc.stop(t + 0.25);
        break;
      case 'kill':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.exponentialRampToValueAtTime(990, t + 0.07);
        gain.gain.setValueAtTime(0.03 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.start(t);
        osc.stop(t + 0.085);
        break;
      case 'build':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(560, t + 0.09);
        gain.gain.setValueAtTime(0.07 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.start(t);
        osc.stop(t + 0.11);
        break;
      case 'sell':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.exponentialRampToValueAtTime(1320, t + 0.1);
        gain.gain.setValueAtTime(0.06 * scale, t);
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
        gain.gain.setValueAtTime(0.07 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.start(t);
        osc.stop(t + 0.23);
        break;
      case 'leak':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(210, t);
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.18);
        gain.gain.setValueAtTime(0.07 * scale, t);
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
        gain.gain.setValueAtTime(0.08 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.start(t);
        osc.stop(t + 0.56);
        break;
      case 'lose':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(80, t + 0.45);
        gain.gain.setValueAtTime(0.08 * scale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        osc.start(t);
        osc.stop(t + 0.5);
        break;
    }
  }
}

export const soundEngine = new WebSoundEngine();
