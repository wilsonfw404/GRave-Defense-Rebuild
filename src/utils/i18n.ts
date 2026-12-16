import type {
  EnemyTemplate,
  Language,
  MapTemplate,
  RankEntry,
  StoryCampaignEntry,
  StoryData,
  StoryMapEntry,
  StoryRankEntry,
  TowerTemplate,
} from '../engine/types.ts';

export type { Language };

export function pickLang<T>(lang: Language, tw: T, cn: T, en: T): T {
  if (lang === 'en') return en;
  if (lang === 'zh-CN') return cn;
  return tw;
}

export function isChineseLang(lang: Language): boolean {
  return lang !== 'en';
}

export const LANGUAGE_OPTIONS: Array<{ value: Language; shortLabel: string; label: string }> = [
  { value: 'zh-TW', shortLabel: '繁中', label: '正體中文' },
  { value: 'zh-CN', shortLabel: '简中', label: '简体中文' },
  { value: 'en', shortLabel: 'EN', label: 'English' },
];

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

export const TOWER_NAMES_ZH_CN: Record<number, string> = {
  0: 'P1 地雷',
  1: '急射小机枪',
  2: '火神炮',
  3: '机关炮',
  4: '火箭发射器',
  5: '拦截网加农炮',
  6: '特斯拉线圈',
  7: '金钱塔楼',
  8: '冰冻器',
  9: '低温加农炮',
  10: '喷火器',
  11: '鱼叉炮',
  12: '助推器',
  13: '霜冻加农炮',
  14: '激光塔',
  15: '凝固汽油弹加农炮',
  16: '霹雳雷电塔',
  17: '拦截网地雷',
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

export const ENEMY_NAMES_ZH_CN: Record<number, string> = {
  0: '悚然蠕虫',
  1: '幽灵',
  2: '邪恶僵尸',
  3: '木乃伊',
  4: '骷髅',
  5: '吸血蝙蝠',
  6: '鬼魂',
  7: '美洲豹',
  8: '石像鬼',
  9: '地狱僵尸',
  10: '德古拉',
  11: '科学怪人',
  12: '异形皇后',
  13: '神风敢死队',
  14: '螳螂异形',
  15: '古鲁姆',
  16: '死神',
  17: '尸巫',
  18: '霜冻蜘蛛',
  19: '载人龙',
  20: '外星女王',
  21: '步行机甲虫',
  22: '飞翔机甲虫',
  23: '暗影技师',
  24: '僵尸圣诞老人',
  25: '邪恶精灵',
  26: '复活节彩蛋怪',
  27: '机械兔',
  28: '古鲁姆（强化）',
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

export const MAP_NAMES_ZH_CN: Record<number, string> = {
  0: '村庄',
  1: '墓地',
  2: '旧厂区',
  3: '被毁的建筑物',
  4: '城市',
  5: '海滩',
  6: '公园',
  7: '下水道',
  8: '又一座城市清理完毕',
  9: '军事基地',
  10: '铀矿',
  11: '古老的船',
  12: '亚马逊！！！',
  13: '永恒之冰',
  14: '假日恐怖事件！',
  15: '迪斯科舞者！',
  16: '金钱，逃亡！',
  17: '城堡',
  18: '神秘森林……',
  19: '沙漠突袭！',
  20: '太空梦魇！！！',
  21: '僵尸 OZ',
  22: '国家事变',
  23: '河岸防线',
  24: '被毁的工厂',
  25: '幸存者海岸',
  26: '亚马逊村庄',
  27: '漂泊的荷兰人',
  28: '52 区',
  29: '沙漠大逃亡！',
  30: '深深的恐惧',
  31: '仙境（诸神黄昏）',
  32: '长城',
  33: '海怪湾',
  34: '西藏谜境',
  35: '警局围城战',
  36: '秘密实验室：时间传送门',
  37: '挪威海岸（诺曼底登陆）',
  38: '空军基地决战',
  39: '圣诞夜惊魂',
  40: '复活节怪兽',
  98: '测试地图 2.0',
  99: '测试地图',
  255: '调试保留地图 #255',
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

export const CAMPAIGN_NAMES_ZH_CN: Record<number, string> = {
  0: '黄金战役',
  1: '奖励战役',
  2: '白银战役',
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

export const RANK_NAMES_ZH_CN: Record<number, string> = {
  0: '尚无军衔',
  1: '列兵',
  2: '下士',
  3: '中士',
  4: '中尉',
  5: '上尉',
  6: '少校',
  7: '上校',
  8: '将军',
  9: '元帅',
};

export const BONUS_NAMES_ZH: Record<number, string> = {
  0: '黃金',
  1: '生命值',
  2: '升級套件',
  3: '炸藥',
  4: '冷凍方塊',
  5: '聖誕禮物',
};

export const BONUS_NAMES_ZH_CN: Record<number, string> = {
  0: '黄金',
  1: '生命值',
  2: '升级套件',
  3: '炸药',
  4: '冷冻方块',
  5: '圣诞礼物',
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
  if (lang === 'zh-CN') return TOWER_NAMES_ZH_CN[tpl.numeric_id] ?? tpl.name_zh ?? tpl.name;
  return TOWER_NAMES_ZH[tpl.numeric_id] ?? tpl.name_zh ?? tpl.name;
}

export function getEnemyDisplayName(
  enemy: Pick<EnemyTemplate, 'id' | 'name' | 'name_zh'>,
  lang: Language,
): string {
  if (lang === 'en') return enemy.name;
  if (lang === 'zh-CN') return ENEMY_NAMES_ZH_CN[enemy.id] ?? enemy.name_zh ?? enemy.name;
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
  if (lang === 'zh-CN') {
    return (
      MAP_NAMES_ZH_CN[map.numeric_id] ??
      storyMap?.name_zh_cn ??
      map.name_zh ??
      MAP_NAMES_EN_OVERRIDES[map.numeric_id] ??
      map.name ??
      `地图 ${map.numeric_id}`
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

export function getMapDescription(
  map: Pick<MapTemplate, 'description'>,
  storyMap: StoryMapEntry | undefined,
  lang: Language,
): string {
  if (lang === 'en') return storyMap?.desc_en || map.description;
  if (lang === 'zh-CN') {
    return storyMap?.desc_zh_cn || storyMap?.desc_zh || storyMap?.desc_en || map.description;
  }
  return storyMap?.desc_zh || storyMap?.desc_en || map.description;
}

export function getCampaignDisplayName(
  idx: number,
  storyCampaign: StoryCampaignEntry | undefined,
  lang: Language,
): string {
  if (lang === 'en') return storyCampaign?.name_en || `Campaign ${idx + 1}`;
  if (lang === 'zh-CN') {
    return (
      CAMPAIGN_NAMES_ZH_CN[idx] ??
      storyCampaign?.name_zh_cn ??
      storyCampaign?.name_zh ??
      storyCampaign?.name_en ??
      `战役 ${idx + 1}`
    );
  }
  return (
    CAMPAIGN_NAMES_ZH[idx] ?? storyCampaign?.name_zh ?? storyCampaign?.name_en ?? `戰役 ${idx + 1}`
  );
}

export function getCampaignWinText(
  storyCampaign: StoryCampaignEntry,
  lang: Language,
): string {
  if (lang === 'en') return storyCampaign.win_en;
  if (lang === 'zh-CN') return storyCampaign.win_zh_cn || storyCampaign.win_zh || storyCampaign.win_en;
  return storyCampaign.win_zh || storyCampaign.win_en;
}

export function getRankDisplayName(
  rank: Pick<RankEntry, 'id' | 'name' | 'name_zh'>,
  lang: Language,
): string {
  if (lang === 'en') return rank.name;
  if (lang === 'zh-CN') return RANK_NAMES_ZH_CN[rank.id] ?? rank.name_zh ?? rank.name;
  return RANK_NAMES_ZH[rank.id] ?? rank.name_zh ?? rank.name;
}

export function getRankDisplayNameById(
  rankId: number,
  fallbackEn: string,
  fallbackZh: string | undefined,
  lang: Language,
  fallbackZhCn?: string,
): string {
  if (lang === 'en') return fallbackEn;
  if (lang === 'zh-CN') return RANK_NAMES_ZH_CN[rankId] ?? fallbackZhCn ?? fallbackZh ?? fallbackEn;
  return RANK_NAMES_ZH[rankId] ?? fallbackZh ?? fallbackEn;
}

export function getRankDescription(
  rankStory: StoryRankEntry | undefined,
  lang: Language,
): string {
  if (!rankStory) return '';
  if (lang === 'en') return rankStory.desc_en;
  if (lang === 'zh-CN') return rankStory.desc_zh_cn || rankStory.desc_zh || rankStory.desc_en;
  return rankStory.desc_zh || rankStory.desc_en;
}

export function getOutcomeCaption(
  outcome: StoryData['outcome'] | undefined,
  isWin: boolean,
  lang: Language,
): string {
  if (isWin) {
    return pickLang(
      lang,
      outcome?.win_caption_zh || '任務完成！',
      outcome?.win_caption_zh_cn || '任务完成！',
      outcome?.win_caption_en || 'Mission Accomplished!',
    );
  }
  return pickLang(
    lang,
    outcome?.lose_caption_zh || '任務失敗！',
    outcome?.lose_caption_zh_cn || '任务失败！',
    outcome?.lose_caption_en || 'Mission Failed!',
  );
}

export function getOutcomeLoseDesc(
  outcome: StoryData['outcome'] | undefined,
  lang: Language,
): string {
  return pickLang(
    lang,
    outcome?.lose_desc_zh || '基地生命值池已歸零。調整砲塔配置或升級節奏再挑戰一次！',
    outcome?.lose_desc_zh_cn || '基地生命值池已归零。调整炮塔配置或升级节奏再挑战一次！',
    outcome?.lose_desc_en || 'Your Vault has fallen.',
  );
}

export function getBonusDisplayName(
  bonusId: number,
  fallbackName: string,
  fallbackZh: string | null | undefined,
  lang: Language,
): string {
  if (lang === 'en') return BONUS_NAMES_EN[bonusId] ?? fallbackName;
  if (lang === 'zh-CN') return BONUS_NAMES_ZH_CN[bonusId] ?? fallbackZh ?? fallbackName;
  return BONUS_NAMES_ZH[bonusId] ?? fallbackZh ?? fallbackName;
}

export function formatTargetLayer(targeting: string, lang: Language): string {
  if (lang === 'en') {
    if (targeting === 'ground_and_air') return 'Ground & Air';
    if (targeting === 'air') return 'Air Only';
    return 'Ground Only';
  }
  if (lang === 'zh-CN') {
    if (targeting === 'ground_and_air') return '地 + 空';
    if (targeting === 'air') return '仅空中';
    return '仅地面';
  }
  if (targeting === 'ground_and_air') return '地 + 空';
  if (targeting === 'air') return '僅空中';
  return '僅地面';
}

export function formatCreepLayer(layer: 'ground' | 'air', lang: Language): string {
  if (lang === 'en') return layer === 'air' ? 'Air' : 'Ground';
  return layer === 'air' ? '空中' : '地面';
}

export function getDifficultyShortLabel(name: string, lang: Language): string {
  if (lang === 'en') return name;
  switch (name.toLowerCase()) {
    case 'casual':
      return lang === 'zh-CN' ? '休闲' : '休閒';
    case 'normal':
      return '普通';
    case 'hard':
      return lang === 'zh-CN' ? '困难' : '困難';
    case 'insane':
      return lang === 'zh-CN' ? '疯狂' : '瘋狂';
    default:
      return name;
  }
}

export function formatDifficultyLabel(name: string, lang: Language): string {
  if (lang === 'en') return name;
  switch (name.toLowerCase()) {
    case 'casual':
      return lang === 'zh-CN' ? '休闲 (Casual)' : '休閒 (Casual)';
    case 'normal':
      return '普通 (Normal)';
    case 'hard':
      return lang === 'zh-CN' ? '困难 (Hard)' : '困難 (Hard)';
    case 'insane':
      return lang === 'zh-CN' ? '疯狂 (Insane)' : '瘋狂 (Insane)';
    default:
      return name;
  }
}

/**
 * 將引擎層回傳的狀態訊息與浮動戰鬥文字轉換為指定顯示語言（不更動 src/engine/）。
 */
export function localizeEngineMessage(message: string, lang: Language): string {
  if (lang === 'zh-TW') return message;

  const needGoldMatch = message.match(/金幣不足（需要\s*(\d+)）/);
  if (needGoldMatch) {
    return lang === 'zh-CN'
      ? `金币不足（需要 ${needGoldMatch[1]}）`
      : `Not enough gold (need $${needGoldMatch[1]})`;
  }

  const soldMatch = message.match(/已出售，退還\s*(\d+)\s*金幣/);
  if (soldMatch) {
    return lang === 'zh-CN'
      ? `已出售，退还 ${soldMatch[1]} 金币`
      : `Sold (+$${soldMatch[1]})`;
  }

  const freeUpgradeMatch = message.match(/免費升級\s*×(\d+)/);
  if (freeUpgradeMatch) {
    return lang === 'zh-CN'
      ? `免费升级 ×${freeUpgradeMatch[1]}`
      : `Free Upgrade ×${freeUpgradeMatch[1]}`;
  }

  const slowMatch = message.match(/全場緩速\s*(\d+)%/);
  if (slowMatch) {
    return lang === 'zh-CN'
      ? `全场减速 ${slowMatch[1]}%`
      : `Freeze field (${slowMatch[1]}% slow)`;
  }

  const upgradingMatch = message.match(/Lv\.(\d+)\s*升級中/);
  if (upgradingMatch) {
    return lang === 'zh-CN'
      ? `Lv.${upgradingMatch[1]} 升级中`
      : `Lv.${upgradingMatch[1]} Upgrading`;
  }

  if (message.includes('砲塔建造／升級中')) {
    return lang === 'zh-CN'
      ? '炮塔建造／升级中'
      : 'Tower is currently constructing or upgrading';
  }
  if (message.includes('被冰凍鎖定')) {
    return lang === 'zh-CN'
      ? '炮塔被冰冻锁定中，无法升级'
      : 'Tower is frozen/locked and cannot be upgraded';
  }
  if (message.includes('砲塔忙碌或被鎖定中')) {
    return lang === 'zh-CN'
      ? '炮塔忙碌或被锁定中，目前无法升级'
      : 'Tower is busy or locked and cannot be upgraded';
  }
  if (message.includes('地雷引信啟動中')) {
    return lang === 'zh-CN' ? '地雷引信启动中' : 'Mine fuse is armed';
  }
  if (message.includes('已達最高等級')) {
    return lang === 'zh-CN'
      ? '已达最高等级（Lv.5）'
      : 'Tower is already at max level (Lv.5)';
  }
  if (message.includes('已無待出波次') || message.includes('所有波次皆已進行或完成')) {
    return lang === 'zh-CN' ? '所有波次皆已进行或完成' : 'No upcoming waves left';
  }
  if (message.includes('該波已開始')) {
    return lang === 'zh-CN' ? '该波已开始' : 'Next wave has already started';
  }
  if (message.includes('此槽位已有砲塔') || message.includes('此建築格已有砲塔')) {
    return lang === 'zh-CN' ? '此建筑格已有炮塔' : 'Slot is already occupied';
  }
  if (message.includes('此關卡未開放') || message.includes('此關卡尚未解鎖該砲塔')) {
    return lang === 'zh-CN' ? '此关卡尚未解锁该炮塔' : 'Tower is locked on this map';
  }
  if (message.includes('遊戲已結束')) {
    return lang === 'zh-CN'
      ? '游戏已结束，请重新开始或切换关卡'
      : 'Match has already ended';
  }
  if (message.includes('請先選擇一座砲塔')) {
    return lang === 'zh-CN' ? '请先选择一座炮塔' : 'Select a tower first';
  }
  if (message.includes('引擎尚未就緒')) {
    return lang === 'zh-CN' ? '引擎尚未就绪' : 'Engine is not ready yet';
  }
  if (message.includes('找不到地圖資料')) {
    return lang === 'zh-CN' ? '找不到地图数据' : 'Map data not found';
  }
  if (message.includes('無效的建築格位置')) {
    return lang === 'zh-CN' ? '无效的建筑格位置' : 'Invalid slot position';
  }
  if (message.includes('無效的砲塔類型')) {
    return lang === 'zh-CN' ? '无效的炮塔类型' : 'Invalid tower type';
  }
  if (message.includes('該位置沒有砲塔')) {
    return lang === 'zh-CN' ? '该位置没有炮塔' : 'No tower on this slot';
  }
  if (message.includes('找不到砲塔模板')) {
    return lang === 'zh-CN' ? '找不到炮塔模板' : 'Tower template not found';
  }
  if (message.includes('道具已消失')) {
    return lang === 'zh-CN' ? '道具已消失' : 'Drop has disappeared';
  }
  if (message.includes('道具已過期')) {
    return lang === 'zh-CN' ? '道具已过期' : 'Drop has expired';
  }
  if (message === '+道具') {
    return lang === 'zh-CN' ? '+道具' : '+Drop';
  }
  if (message.includes('範圍內無可升級塔')) {
    return lang === 'zh-CN' ? '范围内无可升级塔' : 'No upgradeable towers in range';
  }
  if (message.includes('炸藥引爆')) {
    return lang === 'zh-CN' ? '炸药引爆!' : 'Dynamite detonated!';
  }
  if (message === '摧毀!') {
    return lang === 'zh-CN' ? '摧毁!' : 'Destroyed!';
  }
  if (message === '鎖定!') {
    return lang === 'zh-CN' ? '锁定!' : 'Locked!';
  }
  if (message === '降級 -1') {
    return lang === 'zh-CN' ? '降级 -1' : 'Downgraded -1';
  }
  if (message === '干擾鎖定') {
    return lang === 'zh-CN' ? '干扰锁定' : 'Jammed!';
  }
  if (message === '落地!') {
    return lang === 'zh-CN' ? '落地!' : 'Grounded!';
  }

  return message;
}
