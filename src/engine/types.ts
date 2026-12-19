export type TargetingLayer = 'ground' | 'air' | 'ground_and_air';

export type CreepLayer = 'ground' | 'air';

export type TowerClass =
  | 'SimpleTower'
  | 'PierceTower'
  | 'SplashTargetTower'
  | 'RangeTower'
  | 'RangeSlowTower'
  | 'SlowTower'
  | 'SplashArcTower'
  | 'SplashTargetSlowTower'
  | 'SplashTargetFireTower'
  | 'ChainTower'
  | 'LaserTower'
  | 'MineTower'
  | 'NetTower'
  | 'MineNetTower'
  | 'MoneyTower'
  | 'PowerTower'
  | (string & {});

export interface TowerLevelData {
  level: number;
  cost: number;
  damage: number;
  range: number;
  fire_rate: number;
  cooldown_ms: number;
  splash_radius: number | null;
  special?: string;
  extra_params: number[] | null;
}

export interface TowerTemplate {
  id: string;
  numeric_id: number;
  name: string;
  name_zh: string | null;
  type_id: number;
  tower_class: TowerClass;
  targeting: TargetingLayer;
  description: string;
  levels: TowerLevelData[];
}

export interface EnemyTemplate {
  id: number;
  name: string;
  name_zh: string | null;
  hp: number;
  speed: number;
  speed_scaled: number;
  speed_tier: number;
  reward: number;
  layer: CreepLayer;
  type_id: number;
  traits: string[];
  extra_params: number[];
  view: string;
  description: string;
}

export interface WaveSpawnData {
  enemy_id: string | number;
  count: number;
  interval: number;
  delay: number | null;
  random_enemy_ids?: Array<string | number>;
  reuse_rolled_flag?: number;
}

export interface WaveData {
  wave: number;
  wave_delay_ms: number;
  creep_interval_ms: number;
  path_ids: number[];
  spawns: WaveSpawnData[];
}

export interface MapGridSize {
  width_px: number;
  height_px: number;
  tile_size_px: number;
  tile_cols: number;
  tile_rows: number;
  spatial_cell_px: number;
  spatial_cols: number;
  spatial_rows: number;
}

export interface DifficultyMultipliers {
  levels: string[];
  creeps_hp_pct: number[];
  creeps_speed_pct: number[];
}

export interface BonusRule {
  bonus_id: number;
  time_ms: number;
  value: number;
  value_range: number;
  value_time_ms: number;
  action_time_ms: number;
  action_speed: number;
  creep_ids: number[];
  frequency_by_difficulty: number[];
}

export interface MapArea {
  flags: number[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Point2D = [number, number];

export interface MapTemplate {
  id: string;
  numeric_id: number;
  is_test_or_special: boolean;
  name: string;
  name_zh: string | null;
  description: string;
  background: string;
  grid_size: MapGridSize;
  starting_cash: number;
  starting_lives_hp: number;
  sell_refund_ratio: number;
  scores_difficulty: number;
  towers_enabled: number[];
  new_towers: number[];
  new_creeps: number[];
  new_bonuses: number[];
  difficulty_multipliers: DifficultyMultipliers;
  bonus_rules: BonusRule[];
  survival_params?: {
    tail_wave_window: number;
    unk_bytes: number[];
    extra_ids: number[];
  };
  waypoints: Point2D[];
  paths: Record<string, Point2D[]>;
  tower_slots: Point2D[];
  areas: MapArea[];
  waves: WaveData[];
}

export interface RankEntry {
  id: number;
  name: string;
  name_zh: string;
  required_points: number;
  bonus: number;
}

export interface BonusCatalogEntry {
  id: number;
  type_id: number;
  type: string;
  name: string;
  name_zh: string | null;
  description: string;
  view: string;
}

export interface RawGameData {
  meta: {
    source_apk: string;
    version: string;
    coordinate_system: string;
    stats: Record<string, number>;
  };
  economy_and_rules: {
    sell_refund_ratio: number;
    game_speeds: number[];
    difficulty_tiers: string[];
    campaign_sequences: Array<{
      map_ids: number[];
      extra_ids: number[];
      open_count: number;
    }>;
    upgrades_or_skills: Array<{
      id: string;
      name: string;
      max_level?: number;
      upgrade_duration_ms_global_param?: number;
      entries?: Array<Record<string, unknown>>;
    }>;
  };
  towers: TowerTemplate[];
  enemies: EnemyTemplate[];
  maps: MapTemplate[];
  unknowns: Array<{
    field: string;
    source: string;
    blocker: string;
  }>;
}

export type Language = 'zh-TW' | 'zh-CN' | 'en';

export interface StoryCampaignEntry {
  id: number;
  name_en: string;
  name_zh: string;
  name_zh_cn?: string;
  win_en: string;
  win_zh: string;
  win_zh_cn?: string;
}

export interface StoryMapEntry {
  name_en: string;
  name_zh: string;
  name_zh_cn?: string;
  desc_en: string;
  desc_zh: string;
  desc_zh_cn?: string;
}

export interface StoryRankEntry {
  name_en: string;
  name_zh: string;
  name_zh_cn?: string;
  desc_en: string;
  desc_zh: string;
  desc_zh_cn?: string;
}

export interface StoryAwardEntry {
  id: number;
  name_en: string;
  name_zh: string;
  name_zh_cn?: string;
  desc_en: string;
  desc_zh: string;
  desc_zh_cn?: string;
}

export interface StoryData {
  campaigns: StoryCampaignEntry[];
  maps: Record<string, StoryMapEntry>;
  ranks: Record<string, StoryRankEntry>;
  awards: StoryAwardEntry[];
  outcome: {
    win_caption_en: string;
    win_caption_zh: string;
    win_caption_zh_cn?: string;
    lose_caption_en: string;
    lose_caption_zh: string;
    lose_caption_zh_cn?: string;
    lose_desc_en: string;
    lose_desc_zh: string;
    lose_desc_zh_cn?: string;
  };
  tutorial: Record<string, { en: string; zh: string; zh_cn?: string }>;
}

export interface SpriteAnimFrameLayer {
  url: string;
  flags: number;
  dx: number;
  dy: number;
  w: number;
  h: number;
}

export interface SpriteAnimationDef {
  durMs: number;
  frames: SpriteAnimFrameLayer[][];
}

export interface SpriteManifest {
  slot: string;
  towers: Record<
    string,
    {
      turrets: string[];
      icons: string[];
      /** 原版 commondesc.bin 砲塔旋轉樞軸（HD 貼圖像素座標 `[pivotX, pivotY]`） */
      turretPivots?: Array<[number, number]>;
    }
  >;
  mutants: Record<string, string[]>;
  bonuses: Record<string, string>;
  flags: { spawn: string; exit: string };
  mineOrb: string;
  animations?: Record<string, SpriteAnimationDef>;
  beamSprites?: { laser: string; chain: string; pierce: string };
}

export interface GameDataCatalog {
  raw: RawGameData;
  towersById: Map<number, TowerTemplate>;
  enemiesById: Map<number, EnemyTemplate>;
  mapsById: Map<number, MapTemplate>;
  ranks: RankEntry[];
  bonusesById: Map<number, BonusCatalogEntry>;
}

export type GamePhase = 'playing' | 'won' | 'lost';

export type TowerBuildState = 'active' | 'constructing' | 'upgrading' | 'locked' | 'armed';

export interface TowerInstance {
  uid: number;
  templateId: number;
  slotIndex: number;
  x: number;
  y: number;
  /** 0-indexed level (0 = Lv1, 4 = Lv5) */
  levelIndex: number;
  /** Total gold invested across build + upgrades */
  investedCost: number;
  /** Remaining cooldown before next shot (ms) */
  cooldownMs: number;
  /** Facing angle in radians for turret rotation */
  angleRad: number;
  /** Current target creep uid */
  targetCreepUid: number | null;
  /** Current simultaneous beam targets for LaserTower */
  laserTargetUids: number[];
  /** Total damage dealt by this tower */
  totalDamage: number;
  /** Total kills scored */
  kills: number;
  /** C++ [Tower+0x4c] lifecycle state: active / constructing / upgrading / locked / armed */
  buildState: TowerBuildState;
  /** Timestamp (elapsedMs) when current buildState started (3000 ms for build/upgrade) */
  stateStartedAtMs: number;
  /** State to restore when temporary Lock expires */
  preLockState: TowerBuildState;
  /** Timestamp (elapsedMs) until which tower is locked/frozen */
  lockedUntilMs: number;
  /** Legacy field kept 0 for permanent downgrade; used if temporary UI notice needed */
  downgradedUntilMs: number;
  /** Timestamp (elapsedMs) when mine detonates (0 = idle) */
  armedAtMs: number;
  /** Current passive booster damage percentage (100 = base, 120..200 = boosted) */
  damageBoostPct: number;
  /** Current passive booster fire rate percentage (100 = base, 120..200 = boosted) */
  rateBoostPct: number;
  /** Derived damage multiplier (damageBoostPct / 100) for UI compatibility */
  damageBoostMult: number;
  /** Timestamp (elapsedMs) when tower last fired / triggered attack animation */
  lastFiredAtMs?: number;
  /** Animation ID from commondesc.bin for the last shot */
  lastFiredAnimId?: number;
}

export type CreepBehaviorType =
  | 'TYPE_SIMPLE'
  | 'TYPE_EXPLODE'
  | 'TYPE_HEAL'
  | 'TYPE_LOCK'
  | 'TYPE_TRANSPORT'
  | 'TYPE_SPAWN'
  | 'TYPE_DOWNGRADE';

export interface SlowEffectEntry {
  sourceKey: string;
  pct: number;
  untilMs: number;
}

export interface CreepInstance {
  uid: number;
  templateId: number;
  name: string;
  nameZh: string | null;
  layer: CreepLayer;
  originalLayer: CreepLayer;
  /** Timestamp (elapsedMs) until which air creep is forced to ground by NetTower/MineNetTower (0 = none) */
  netUntilMs: number;
  creepType: CreepBehaviorType;
  hp: number;
  maxHp: number;
  /** Logical pixels per second (difficulty adjusted) */
  speedPxPerSec: number;
  /** C++ 60Hz fixed-point speed scaled units (trunc(speed_scaled * pct / 100)) */
  baseSpeedScaled: number;
  reward: number;
  pathId: string;
  waypointIndex: number;
  /** Scaled progress along current segment (in 1/1000 px units? Wait: px * 1000) */
  segmentProgress: number;
  x: number;
  y: number;
  distanceTraveled: number;
  angleRad: number;
  hitFlashMs: number;
  /** Active max slow percentage (0..99) */
  slowPct: number;
  slowUntilMs: number;
  slowEffects: SlowEffectEntry[];
  /** Burning DOT state (deprecated single-target DOT kept 0; Napalm spawns FirePatchInstance) */
  burnTicksLeft: number;
  burnTickIntervalMs: number;
  burnNextTickMs: number;
  burnDamagePerTick: number;
  burnSourceTowerUid: number | null;
  /** Last periodic ability trigger timestamp (Heal / Spawn) */
  abilityCooldownMs: number;
  /** C++ [Creep+0x88] area flag (1 inside tunnel, 0 outside) */
  areaFlag: number;
  /** True if creep is protected/hidden inside area (areaFlag >= creepLayerNum) */
  underTunnel: boolean;
}

export interface ProjectileInstance {
  uid: number;
  towerUid: number;
  towerClass: TowerClass;
  towerTemplateId?: number;
  towerLevelIndex?: number;
  x: number;
  y: number;
  startX?: number;
  startY?: number;
  targetX: number;
  targetY: number;
  targetCreepUid: number;
  speedPxPerSec: number;
  damage: number;
  secondaryDamage: number;
  splashRadius: number;
  slowPct: number;
  slowDurationMs: number;
  splashSlowDurationMs: number;
  netDurationMs: number;
  firePatch?: {
    damagePerTick: number;
    tickIntervalMs: number;
    durationMs: number;
  };
  color: number;
}

export interface FirePatchInstance {
  uid: number;
  towerUid: number;
  x: number;
  y: number;
  radius: number;
  damagePerTick: number;
  tickIntervalMs: number;
  nextTickMs: number;
  expiresAtMs: number;
}

export interface DeferredCreepSpawn {
  spawnAtMs: number;
  enemyId: number;
  pathId: string;
  waypointIndex: number;
  segmentProgress: number;
  distanceTraveled: number;
  x: number;
  y: number;
}

export interface DeadCreepEvent {
  reward: number;
  x: number;
  y: number;
}

export interface MapDropInstance {
  uid: number;
  bonusId: number;
  x: number;
  y: number;
  expiresAtMs: number;
  value: number;
  valueRange: number;
  valueTimeMs: number;
  actionTimeMs: number;
}

export interface ActiveFreezeField {
  uid: number;
  x: number;
  y: number;
  radius: number;
  expiresAtMs: number;
  slowPct: number;
}

export interface FxEvent {
  uid: number;
  kind:
    | 'muzzle'
    | 'explosion'
    | 'hit'
    | 'leak'
    | 'kill'
    | 'build'
    | 'sell'
    | 'chain'
    | 'beam'
    | 'flame'
    | 'heal'
    | 'lock'
    | 'bonus'
    | 'pierce'
    | 'net';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  points?: Point2D[];
  radius: number;
  ttlMs: number;
  maxTtlMs: number;
  text?: string;
  color: number;
  animId?: number;
  angleRad?: number;
  towerTemplateId?: number;
  towerLevelIndex?: number;
}

export interface PathHintInstance {
  uid: number;
  pathId: string;
  startWaypointIndex: number;
  startSegmentProgress: number;
  startedAtMs: number;
  durationMs: number;
}

export interface ScheduledSpawn {
  waveNumber: number;
  spawnTimeMs: number;
  enemyId: number;
  pathId: string;
  spawned: boolean;
}

export interface SoundTrigger {
  kind:
    | 'shoot'
    | 'cannon'
    | 'laser'
    | 'zap'
    | 'explosion'
    | 'kill'
    | 'build'
    | 'sell'
    | 'bonus'
    | 'leak'
    | 'wave'
    | 'win'
    | 'lose';
  towerTemplateId?: number;
  enemyTemplateId?: number;
  bonusId?: number;
}

export type GameSpeed = 1 | 2 | 3;

export interface GameState {
  mapId: number;
  difficultyIndex: number;
  mode: 'campaign' | 'survival';
  survivalCycle: number;
  sandboxUnlockAllTowers: boolean;
  /** App.props[8]: permanent +cash% perk (default 0) */
  propsCashBonusPct: number;
  /** App.props[7]: permanent +lives% perk (default 0) */
  propsLivesBonusPct: number;
  phase: GamePhase;
  paused: boolean;
  gameSpeed: GameSpeed;
  elapsedMs: number;
  cash: number;
  livesHp: number;
  maxLivesHp: number;
  score: number;
  kills: number;
  leaks: number;
  currentWave: number;
  /** 已顯示過來襲旗幟與路徑提示的最高波次編號（避免重複顯示） */
  announcedWaveNumber: number;
  totalWaves: number;
  nextWaveTimeMs: number | null;
  selectedSlotIndex: number | null;
  rngState: number;
  nextUid: number;
  towers: TowerInstance[];
  creeps: CreepInstance[];
  projectiles: ProjectileInstance[];
  firePatches: FirePatchInstance[];
  deferredSpawns: DeferredCreepSpawn[];
  diedThisTick: DeadCreepEvent[];
  drops: MapDropInstance[];
  freezeFields: ActiveFreezeField[];
  fxEvents: FxEvent[];
  soundQueue: SoundTrigger[];
  spawnQueue: ScheduledSpawn[];
  pathHints: PathHintInstance[];
}

export interface MapCompletionRecord {
  bestScore: number;
  bestHpPct: number;
  bestDifficulty: number;
  clears: number;
}

export interface AudioSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  enemyVolume: number;
  uiVolume: number;
}

export interface PlayerProgress {
  totalPoints: number;
  completedMaps: Record<number, MapCompletionRecord>;
  unlockedAllCampaigns: boolean;
  language: Language;
  muted: boolean;
  audio: AudioSettings;
  /** 上次遊玩的地圖 ID（預設 0），重開／放棄中斷進度時沿用 */
  lastMapId: number;
  /** 上次遊玩的難度索引（0=Casual, 1=Normal, 2=Hard, 3=Insane；預設 1） */
  lastDifficultyIndex: number;
  /** 切換瀏覽器分頁或鎖屏時自動暫停（預設開啟） */
  autoPauseOnHide: boolean;
  /** 重開關卡、切換難度／模式或低血量敏感操作時顯示防誤觸確認（預設開啟） */
  confirmDangerousActions: boolean;
  /** 選取戰場槽位時於周邊展開半透明環形快捷輪盤（預設開啟） */
  radialMenuEnabled: boolean;
  /** 行動裝置操作觸覺震動回饋（預設開啟） */
  hapticsEnabled: boolean;
  /** 自動拾取場上掉落的黃金與生命值道具（預設開啟） */
  autoPickupResources: boolean;
  /** Phase B1：HD 光影特效（Additive 光暈與火花／煙霧粒子，預設開啟） */
  hdEffectsEnabled: boolean;
  /** Phase B2：可選輕量畫面銳化（CAS 對比自適應銳化濾鏡，預設開啟） */
  casSharpenEnabled: boolean;
  /** Phase B3：爆炸與漏怪微幅鏡頭震動（遵循 prefers-reduced-motion，預設開啟） */
  screenShakeEnabled: boolean;
  /** Phase B5：地圖主題環境氛圍粒子（飄雪、灰燼、螢火、薄霧等，預設開啟） */
  ambientParticlesEnabled: boolean;
}

export type GameActionResult =
  | { ok: true; message?: string }
  | { ok: false; reason: string };
