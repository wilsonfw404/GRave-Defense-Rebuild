import type {
  EnemyTemplate,
  MapTemplate,
  RankEntry,
  StoryCampaignEntry,
  StoryMapEntry,
  TowerTemplate,
} from '../engine/types.ts';

export type Language = 'zh' | 'en';

/**
 * 18 種砲塔道地正體中文對照表（修正原版簡體與誤譯，如「急射小机枪」→「急射小機槍」、「净加农炮」→「攔截網加農砲」、「冰冻跑」→「低溫加農砲」）。
 */
export const TOWER_NAMES_ZH: Record<number, string> = {
  0: 'P1 地雷',
  1: '急射小機槍',
  2: '火神砲',
  3: '機關砲',
  4: '火箭發射器',
  5: '攔截網加農砲',
  6: '特斯拉線圈',
  7: '金錢塔樓',
  8: '冰凍器',
  9: '低溫加農砲',
  10: '噴火器',
  11: '魚叉砲',
  12: '助推器',
  13: '霜凍加農砲',
  14: '雷射塔',
  15: '凝固汽油彈加農砲',
  16: '霹靂雷電塔',
  17: '攔截網地雷',
};

/**
 * 29 種怪物道地正體中文對照表（修正原版簡體並補齊原版遺漏之節日／特殊怪物名稱）。
 */
export const ENEMY_NAMES_ZH: Record<number, string> = {
  0: '悚然蠕蟲',
  1: '幽靈',
  2: '邪惡殭屍',
  3: '木乃伊',
  4: '骷髏',
  5: '吸血蝙蝠',
  6: '鬼魂',
  7: '美洲豹',
  8: '石像鬼',
  9: '地獄殭屍',
  10: '德古拉',
  11: '科學怪人',
  12: '異形皇后',
  13: '神風敢死隊',
  14: '螳螂異形',
  15: '古魯姆',
  16: '死神',
  17: '屍巫',
  18: '霜凍蜘蛛',
  19: '載人龍',
  20: '外星女王',
  21: '步行機甲蟲',
  22: '飛翔機甲蟲',
  23: '暗影技師',
  24: '殭屍聖誕老人',
  25: '邪惡精靈',
  26: '復活節彩蛋怪',
  27: '機械兔',
  28: '古魯姆（強化）',
};

/**
 * 44 張地圖道地正體中文對照表。
 */
export const MAP_NAMES_ZH: Record<number, string> = {
  0: '村莊',
  1: '墓地',
  2: '舊廠區',
  3: '被毀的建築物',
  4: '城市',
  5: '海灘',
  6: '公園',
  7: '下水道',
  8: '又一座城市清理完畢',
  9: '軍事基地',
  10: '鈾礦',
  11: '古老的船',
  12: '亞馬遜！！！',
  13: '永恆之冰',
  14: '假日恐怖事件！',
  15: '迪斯可舞者！',
  16: '金錢，逃亡！',
  17: '城堡',
  18: '神秘森林……',
  19: '沙漠突襲！',
  20: '太空夢魘！！！',
  21: '殭屍 OZ',
  22: '國家事變',
  23: '河岸防線',
  24: '被毀的工廠',
  25: '倖存者海岸',
  26: '亞馬遜村莊',
  27: '漂泊的荷蘭人',
  28: '52 區',
  29: '沙漠大逃亡！',
  30: '深深的恐懼',
  31: '仙境（諸神黃昏）',
  32: '長城',
  33: '海怪灣',
  34: '西藏謎境',
  35: '警局圍城戰',
  36: '秘密實驗室：時間傳送門',
  37: '挪威海岸（諾曼第登陸）',
  38: '空軍基地決戰',
  39: '聖誕夜驚魂',
  40: '復活節怪獸',
  98: '測試地圖 2.0',
  99: '測試地圖',
  255: '除錯保留地圖 #255',
};

/** 修正原版 game_data.json 中的非 UTF-8 亂碼地圖英文名 */
export const MAP_NAMES_EN_OVERRIDES: Record<number, string> = {
  31: 'Ragnarök',
  255: 'Debug Reserved Map #255',
};

export const CAMPAIGN_NAMES_ZH: Record<number, string> = {
  0: '黃金戰役',
  1: '獎勵戰役',
  2: '白銀戰役',
};

export const RANK_NAMES_ZH: Record<number, string> = {
  0: '尚無軍銜',
  1: '列兵',
  2: '下士',
  3: '中士',
  4: '中尉',
  5: '上尉',
  6: '少校',
  7: '上校',
  8: '將軍',
  9: '元帥',
};

export const BONUS_NAMES_ZH: Record<number, string> = {
  0: '黃金',
  1: '生命值',
  2: '升級套件',
  3: '炸藥',
  4: '冷凍方塊',
  5: '聖誕禮物',
};

export const BONUS_NAMES_EN: Record<number, string> = {
  0: 'Gold',
  1: 'Life',
  2: 'Upgrade Kit',
  3: 'Dynamite',
  4: 'Freezing Cube',
  5: 'Christmas Present',
};

export function getTowerDisplayName(
  tpl: Pick<TowerTemplate, 'numeric_id' | 'name' | 'name_zh'>,
  lang: Language,
): string {
  if (lang === 'en') return tpl.name;
  return TOWER_NAMES_ZH[tpl.numeric_id] ?? tpl.name_zh ?? tpl.name;
}

export function getEnemyDisplayName(
  enemy: Pick<EnemyTemplate, 'id' | 'name' | 'name_zh'>,
  lang: Language,
): string {
  if (lang === 'en') return enemy.name;
  return ENEMY_NAMES_ZH[enemy.id] ?? enemy.name_zh ?? enemy.name;
}

export function getMapDisplayName(
  map: Pick<MapTemplate, 'numeric_id' | 'name' | 'name_zh'>,
  storyMap: StoryMapEntry | undefined,
  lang: Language,
): string {
  if (lang === 'en') {
    return (
      MAP_NAMES_EN_OVERRIDES[map.numeric_id] ??
      storyMap?.name_en ??
      (map.name || `Map ${map.numeric_id}`)
    );
  }
  return (
    MAP_NAMES_ZH[map.numeric_id] ??
    storyMap?.name_zh ??
    map.name_zh ??
    MAP_NAMES_EN_OVERRIDES[map.numeric_id] ??
    map.name ??
    `地圖 ${map.numeric_id}`
  );
}

export function getCampaignDisplayName(
  idx: number,
  storyCampaign: StoryCampaignEntry | undefined,
  lang: Language,
): string {
  if (lang === 'en') return storyCampaign?.name_en || `Campaign ${idx + 1}`;
  return CAMPAIGN_NAMES_ZH[idx] ?? storyCampaign?.name_zh ?? storyCampaign?.name_en ?? `戰役 ${idx + 1}`;
}

export function getRankDisplayName(
  rank: Pick<RankEntry, 'id' | 'name' | 'name_zh'>,
  lang: Language,
): string {
  if (lang === 'en') return rank.name;
  return RANK_NAMES_ZH[rank.id] ?? rank.name_zh ?? rank.name;
}

export function getRankDisplayNameById(
  rankId: number,
  fallbackEn: string,
  fallbackZh: string | undefined,
  lang: Language,
): string {
  if (lang === 'en') return fallbackEn;
  return RANK_NAMES_ZH[rankId] ?? fallbackZh ?? fallbackEn;
}

export function getBonusDisplayName(
  bonusId: number,
  fallbackName: string,
  fallbackZh: string | null | undefined,
  lang: Language,
): string {
  if (lang === 'en') return BONUS_NAMES_EN[bonusId] ?? fallbackName;
  return BONUS_NAMES_ZH[bonusId] ?? fallbackZh ?? fallbackName;
}

export function formatTargetLayer(targeting: string, lang: Language): string {
  if (lang === 'en') {
    if (targeting === 'ground_and_air') return 'Ground & Air';
    if (targeting === 'air') return 'Air Only';
    return 'Ground Only';
  }
  if (targeting === 'ground_and_air') return '地 + 空';
  if (targeting === 'air') return '僅空中';
  return '僅地面';
}

export function formatCreepLayer(layer: 'ground' | 'air', lang: Language): string {
  if (lang === 'en') return layer === 'air' ? 'Air' : 'Ground';
  return layer === 'air' ? '空中' : '地面';
}

export function formatDifficultyLabel(name: string, lang: Language): string {
  if (lang === 'en') return name;
  switch (name.toLowerCase()) {
    case 'casual':
      return '休閒 (Casual)';
    case 'normal':
      return '普通 (Normal)';
    case 'hard':
      return '困難 (Hard)';
    case 'insane':
      return '瘋狂 (Insane)';
    default:
      return name;
  }
}

/**
 * 將引擎層回傳的狀態訊息在英文介面下做輕量顯示層轉換（不更動 src/engine/）。
 */
export function localizeEngineMessage(message: string, lang: Language): string {
  if (lang === 'zh') return message;
  const needGoldMatch = message.match(/金幣不足（需要\s*(\d+)）/);
  if (needGoldMatch) return `Not enough gold (need $${needGoldMatch[1]})`;
  if (message.includes('砲塔建造／升級中')) return 'Tower is currently constructing or upgrading';
  if (message.includes('被冰凍鎖定')) return 'Tower is frozen/locked and cannot be upgraded';
  if (message.includes('地雷引信啟動中')) return 'Mine fuse is armed';
  if (message.includes('已達最高等級')) return 'Tower is already at max level (Lv.5)';
  if (message.includes('已無待出波次')) return 'No upcoming waves left';
  if (message.includes('該波已開始')) return 'Next wave has already started';
  if (message.includes('此槽位已有砲塔')) return 'Slot is already occupied';
  if (message.includes('此關卡未開放')) return 'Tower is locked on this map';
  if (message.includes('遊戲已結束')) return 'Match has already ended';
  if (message.includes('請先選擇一座砲塔')) return 'Select a tower first';
  if (message.includes('引擎尚未就緒')) return 'Engine is not ready yet';
  if (message.includes('道具已消失')) return 'Drop has disappeared';
  if (message.includes('道具已過期')) return 'Drop has expired';
  const freeUpgradeMatch = message.match(/免費升級\s*×(\d+)/);
  if (freeUpgradeMatch) return `Free Upgrade ×${freeUpgradeMatch[1]}`;
  if (message.includes('範圍內無可升級塔')) return 'No upgradeable towers in range';
  if (message.includes('炸藥引爆')) return 'Dynamite detonated!';
  const slowMatch = message.match(/全場緩速\s*(\d+)%/);
  if (slowMatch) return `Freeze field (${slowMatch[1]}% slow)`;
  return message;
}
