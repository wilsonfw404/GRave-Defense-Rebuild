import type { EnemyTemplate, TowerTemplate } from '../engine/types.ts';
import type { Language } from './i18n.ts';
import { getEnemyDisplayName } from './i18n.ts';

export const TOWER_CLASS_LABELS: Record<string, { zh: string; en: string }> = {
  MineTower: { zh: '地雷陷阱', en: 'Mine Trap' },
  SimpleTower: { zh: '單體直擊', en: 'Direct Fire' },
  PierceTower: { zh: '貫穿砲擊', en: 'Piercing Shot' },
  SplashTargetTower: { zh: '追蹤濺射', en: 'Homing Splash' },
  NetTower: { zh: '對空捕網', en: 'Anti-Air Net' },
  RangeTower: { zh: '範圍電擊', en: 'Area Pulse' },
  MoneyTower: { zh: '金幣收割', en: 'Gold Harvester' },
  RangeSlowTower: { zh: '範圍緩速', en: 'Area Slow' },
  SlowTower: { zh: '單體極凍', en: 'Single Freeze' },
  SplashArcTower: { zh: '扇形火焰', en: 'Flame Splash' },
  PowerTower: { zh: '增益光環', en: 'Boost Aura' },
  SplashTargetSlowTower: { zh: '範圍冰凍', en: 'Splash Freeze' },
  LaserTower: { zh: '多重雷射', en: 'Multi-Beam Laser' },
  SplashTargetFireTower: { zh: '燃燒火海', en: 'Napalm Burn' },
  ChainTower: { zh: '連鎖閃電', en: 'Chain Lightning' },
  MineNetTower: { zh: '防空捕網地雷', en: 'Anti-Air Net Mine' },
};

export function getTowerClassLabel(towerClass: string, lang: Language): string {
  const entry = TOWER_CLASS_LABELS[towerClass];
  if (!entry) return towerClass;
  return lang === 'zh' ? entry.zh : entry.en;
}

export const TOWER_DESCRIPTIONS_ZH: Record<number, string> = {
  0: '科學家發現老式反步兵地雷對付變異體相當有效，並為每顆地雷加裝了強化電漿彈頭與原子定時器。地雷是非常強大且高效的武器，對付成群步行敵人尤其致命。科學萬歲！！',
  1: '相對輕巧的小口徑機槍。由於結構簡單且易於升級，廣受軍方採用。每分鐘射速超過 5000 發，可同時打擊遠距離的地面與空中目標，但受限於口徑較小，單發傷害偏低。',
  2: '改良版重型機槍。採用更大口徑的彈藥，單發威力大幅提升；但因裝藥量相同，有效射程相對較短。',
  3: '經典可靠的加農火砲。具備高精準度與巨大砲彈，對付皮厚緩慢的怪物格外有效；唯一的缺點是射速偏慢。',
  4: '有什麼比一發火箭更棒？兩發火箭！！這座發射器外表看似簡陋，但無論陸、海、空目標，火箭都能精準追蹤命中——而且周圍敵人也會受到爆炸濺射傷害！',
  5: '漫長的戰事證明，部分防空武器難以有效壓制飛行變異體。攔截網加農砲能發射堅韌的捕網纏住空中敵人並將其拉落地面，使地面砲塔也能集火射擊。萬歲！！',
  6: '直接出自尼古拉·特斯拉實驗室的尖端武器，源自其大氣無線輸電實驗。高壓閃電會灼燒敵人並波及周圍目標，但只能在極近距離發揮威力。加大馬力！！',
  7: '聯準會最新發明：印鈔機！它能收集附近遭擊殺敵人的能量並轉化為額外金幣收益。太讚啦！！',
  8: '由陸軍研發實驗室打造的大氣急凍裝置。雖不會對範圍內敵人造成傷害，但能將敵軍大幅減速至寸步難行！',
  9: '砲管裡的急凍室。發射極低溫液體使單一目標幾乎完全動彈不得。升滿級後可造成驚人傷害，但射速極為緩慢。',
  10: '玩火往往下場悽慘，但現在你可以把這份焦脆的結局送給敵人！噴射出的燃燒液體能瞬間將目標區域內的一切化為灰燼！',
  11: '人類早在西元前七世紀便開始使用魚叉。儘管軍事科技日新月異，這項古老武器的本質始終不變。魚叉砲極適合遠距離狙殺單一空中目標，並造成高額單發傷害。',
  12: '誕生於最高機密實驗室的裝置。無人知曉其確切原理，但它能大幅提升範圍內所有砲塔的傷害與射速。務必將它部署在能覆蓋最多砲塔的位置！',
  13: '一般彈道武器只擅長對付慢速變異體，而霜凍加農砲能讓你輕鬆壓制高速敵軍。它會發射一顆觸地爆裂的冰凍球，凍結爆炸半徑內的所有生物。請勿在家模仿……',
  14: '最多可同時發射 5 道純粹的高能雷射光束，對付成群血薄的高速敵人極為有效。開切啦！',
  15: '只為單一目的而生的大口徑重砲：大規模毀滅！凝固汽油彈加農砲對密集敵群極具殺傷力，命中後會在廣大區域形成持續燃燒的火海，讓死亡之火傾瀉而下！',
  16: '想像一下全面強化的特斯拉線圈。一旦放電，高壓雷弧會在敵群之間連續跳躍多次，造成毀滅性的連鎖傷害。',
  17: '所有空中變異體顫抖吧！你們再也沒有安全之地！這款全新的防空地雷不僅能重創飛行敵人，還會用捕網將牠們拖落地面，讓地面砲塔一舉殲滅！是既經濟又高效的一勞永逸防空利器！',
};

export function getTowerDescription(
  tower: Pick<TowerTemplate, 'numeric_id' | 'description'>,
  lang: Language,
): string {
  if (lang === 'en') return tower.description;
  return TOWER_DESCRIPTIONS_ZH[tower.numeric_id] ?? tower.description;
}

function formatSeconds(ms: number): string {
  return String(Number((ms / 1000).toFixed(2)));
}

export function formatTowerExtraParams(
  towerClass: string,
  params: number[] | null,
  lang: Language,
): string {
  if (!params || params.length === 0) return '—';
  const isZh = lang === 'zh';

  switch (towerClass) {
    case 'MineTower': {
      const fuseMs = params[0] ?? 1500;
      const sec = formatSeconds(fuseMs);
      return isZh ? `引信 ${sec} 秒` : `Fuse ${sec}s`;
    }
    case 'NetTower': {
      const netDurMs = params[0] ?? 7000;
      const sec = formatSeconds(netDurMs);
      return isZh ? `捕網落地 ${sec} 秒` : `Net ${sec}s`;
    }
    case 'RangeSlowTower': {
      const slowPct = params[0] ?? 50;
      const durMs = params[1] ?? 250;
      return isZh ? `緩速 ${slowPct}%（持續 ${durMs}ms）` : `Slow ${slowPct}% (${durMs}ms)`;
    }
    case 'SlowTower': {
      const slowPct = params[0] ?? 99;
      const durMs = params[1] ?? 4000;
      const procPct = params[2] ?? 100;
      const sec = formatSeconds(durMs);
      return isZh
        ? `${procPct}% 機率緩速 ${slowPct}%（${sec} 秒）`
        : `${procPct}% proc, ${slowPct}% slow (${sec}s)`;
    }
    case 'SplashTargetSlowTower': {
      const slowPct = params[0] ?? 90;
      const mainDurMs = params[1] ?? 7000;
      const splashDurMs = params[2] ?? 6000;
      const mainSec = formatSeconds(mainDurMs);
      const splashSec = formatSeconds(splashDurMs);
      return isZh
        ? `緩速 ${slowPct}%（主目標 ${mainSec} 秒／濺射 ${splashSec} 秒）`
        : `Slow ${slowPct}% (Main ${mainSec}s / Splash ${splashSec}s)`;
    }
    case 'LaserTower': {
      const maxTargets = params[0] ?? 2;
      return isZh ? `同時鎖定最多 ${maxTargets} 個目標` : `Up to ${maxTargets} targets`;
    }
    case 'SplashTargetFireTower': {
      const dmgPerTick = params[0] ?? 8;
      const tickMs = params[1] ?? 40;
      const durMs = params[2] ?? 4000;
      const sec = formatSeconds(durMs);
      return isZh
        ? `火海持續 ${sec} 秒（每 ${tickMs}ms 造成 ${dmgPerTick} 傷害）`
        : `Burn ${sec}s (${dmgPerTick} DMG / ${tickMs}ms)`;
    }
    case 'ChainTower': {
      const maxTargets = params[0] ?? 3;
      return isZh ? `連鎖跳躍最多 ${maxTargets} 個目標` : `Chains up to ${maxTargets} targets`;
    }
    case 'MineNetTower': {
      const fuseMs = params[0] ?? 500;
      const netDurMs = params[1] ?? 7000;
      const fuseSec = formatSeconds(fuseMs);
      const netSec = formatSeconds(netDurMs);
      return isZh
        ? `引信 ${fuseSec} 秒，捕網落地 ${netSec} 秒`
        : `Fuse ${fuseSec}s, Net ${netSec}s`;
    }
    default:
      return JSON.stringify(params);
  }
}

export const CREEP_TYPE_LABELS: Record<string, { zh: string; en: string }> = {
  TYPE_SIMPLE: { zh: '一般行進', en: 'Standard' },
  TYPE_EXPLODE: { zh: '自爆毀塔', en: 'Explodes Towers' },
  TYPE_HEAL: { zh: '治療光環', en: 'Heal Aura' },
  TYPE_LOCK: { zh: '冰凍鎖塔', en: 'Freezes Towers' },
  TYPE_TRANSPORT: { zh: '亡語放怪', en: 'Drops Unit' },
  TYPE_SPAWN: { zh: '召喚子怪', en: 'Spawns Minions' },
  TYPE_DOWNGRADE: { zh: '降級干擾', en: 'Downgrades Towers' },
};

export function getCreepTypeLabel(creepType: string, lang: Language): string {
  const entry = CREEP_TYPE_LABELS[creepType];
  if (!entry) return creepType;
  return lang === 'zh' ? entry.zh : entry.en;
}

export const SPEED_TIER_LABELS_ZH: Record<string, string> = {
  'Very slow': '極慢',
  Slow: '慢',
  Average: '中等',
  Fast: '快',
  'Very fast': '極快',
};

export function formatSpeedTierLabel(tierLabel: string, lang: Language): string {
  if (lang === 'en') return tierLabel;
  return SPEED_TIER_LABELS_ZH[tierLabel] ?? tierLabel;
}

export const ENEMY_DESCRIPTIONS_ZH: Record<number, string> = {
  0: '變異的巨型蚯蚓。牠們受某種邪惡而神祕的呼喚驅使而離開棲息地。行動迅速，但只有成群結隊時才具威脅。',
  1: '因遭受大量輻射，部分人類化作失去塵世羈絆的靈質團塊。沒有實體讓牠們得以高速飛行，但也使其極為脆弱。',
  2: '外表宛如腐朽屍體、失去大腦機能的活體生物。移動緩慢卻相當耐打，沒有任何特殊抗性。',
  3: '將醜陋腐敗的身軀藏於繃帶之下的類人變異體。層層繃帶與乾癟身軀賦予牠們極快的速度與強韌體質。',
  4: '失去皮膚與內臟的變異人類，宛如每個孩子噩夢中披著破舊甲冑的怪物。因本身脆弱且緩慢，骷髏偏好成群結隊進攻。',
  5: '變異的巨型吸血蝙蝠。由於體型龐大，很容易成為防空火力的活靶。',
  6: '細胞失去不透明度且能高速移動的變異體，外貌酷似古老傳說中的鬼魂。因缺乏特殊能力，容易消滅。',
  7: '殘暴且充滿惡意的猛獸，天生的獵豹身軀賦予牠驚人的奔跑速度。',
  8: '宛如中世紀歐洲工匠所敬畏的未知魔獸活石像。堅硬的石質外皮讓牠極難擊殺，且在空中飛行速度飛快。',
  9: '極度強悍的步行變異體，彷彿直接從地獄爬出。擁有極高的生命值，是非常危險的敵人，唯一弱點是移動較慢。',
  10: '傳說化為現實——變異體部族最強大的將軍！牠不僅名字源自著名吸血鬼，還擁有驚人的生命值與極快的飛行速度。',
  11: '要是法蘭肯斯坦博士早知道大自然會重演他的瘋狂實驗就好了！這頭變異巨怪毫無預警地降臨世間，準備撕碎路徑上的一切！極度強壯且行動神速。',
  12: '統治只服從鐵腕的變異體可不是輕鬆事。因此大自然藉助輻射之力，賦予異形皇后巨型利爪、裝甲身軀與六條飛快的節肢。誰敢不跪服？一腳踩扁！',
  13: '極度詭異且危險的角色。自誕生起就受過訓練，總在瀕死之際按下紅色按鈕引爆，對防線造成最大破壞。務必保護好你的砲塔，牠們正處於極大危險之中！',
  14: '前所未見的神祕飛行生物——究竟是外星造物還是變異的海洋鬼蝠魟？切勿被牠緩慢的外表蒙騙，牠非常危險且極具破壞力。',
  15: '源自變異森林猿猴的「古魯姆」。強壯、敏捷又狡猾，千萬別讓牠靠近，牠還有一雙巨大尖爪！其實牠狩獵的不是人類，而是戰利品！每次搜刮屍體都會低語：「它在哪裡？我的寶貝在哪裡？我的寶貝！！」',
  16: '因畏懼陽光而於夜間從墳墓現身，揮舞鐮刀收割靈魂獻給邪惡主人。擁有龐大的生命值，誓要將死亡帶給全人類！務必敬畏死神！',
  17: '遭活活燒死的亡靈女巫化作的怨靈，極為強悍且飛行迅速。',
  18: '速度快但血量低，卻極度危險。死亡時會向四周噴灑濃稠黏膩的冰霜蛛網，使周圍砲塔暫時癱瘓數秒無法運作。',
  19: '人工培育的飛行巨龍，背上載有一名變異體騎手。當巨龍遭擊落後，背上的變異體將會落地繼續進攻，請做好準備！',
  20: '截然不同的生物——這不是變異體，而是外星人！！外星女王不僅體質強悍，還會沿路產卵孵化子怪。不趁早消滅她，你就會被她與她的後代徹底淹沒！！！',
  21: '標準型外星異形幼體。血量薄弱但行動迅速，成群結隊時才具威脅。',
  22: '高速飛行的外星生物，隨時可能從任何方向俯衝而下。盯緊天空！',
  23: '與活體有機物融合的蘇聯人造衛星——前所未見的新世代變異體，致命程度更勝以往！最大威脅在於遭擊毀後能使鄰近砲塔降級或遭到鎖定，務必儘速擊落！',
  24: '這隻邪惡變異體找到了聖誕老人的魔法戰袍並冒充起聖誕老人！魔法戰袍賦予牠驚人防禦力，而且牠還能從禮物袋裡不斷掏出「邪惡精靈」！好消息是這套裝備重達 150 磅，讓牠的移動速度大幅減慢！',
  25: '詭異的小怪物，藏身於聖誕老人的禮物袋裡，伺機跳出來嚇壞所有小孩！速度極快。',
  26: '乍看之下，你完全不會懷疑這顆復活節「彩蛋」有什麼異樣，直到牠露出真面目！速度極快。',
  27: '專門設計來取代復活節兔子並徹底搞砸慶典的機械怪獸！',
  28: '強化版的「古魯姆」，源自變異森林猿猴。更加強壯、敏捷又狡猾，千萬別讓牠靠近！牠揮舞著巨大尖爪搜刮戰利品，總在嘴裡低語：「它在哪裡？我的寶貝在哪裡？我的寶貝！！」',
};

export function getEnemyDescription(
  enemy: Pick<EnemyTemplate, 'id' | 'description'>,
  lang: Language,
): string {
  if (lang === 'en') return enemy.description;
  return ENEMY_DESCRIPTIONS_ZH[enemy.id] ?? enemy.description;
}

export function formatEnemyExtraParams(
  creepType: string,
  params: number[],
  enemiesById: Map<number, EnemyTemplate>,
  lang: Language,
): string | null {
  if (params.length === 0) return null;
  const isZh = lang === 'zh';

  switch (creepType) {
    case 'TYPE_EXPLODE': {
      const radius = params[0] ?? 70;
      return isZh
        ? `死亡自爆半徑 ${radius}px（摧毀鄰近砲塔）`
        : `Death blast ${radius}px radius (destroys nearby towers)`;
    }
    case 'TYPE_HEAL': {
      const radius = params[0] ?? 80;
      const intervalMs = params[1] ?? 3000;
      const healAmt = params[2] ?? 45;
      const sec = formatSeconds(intervalMs);
      return isZh
        ? `半徑 ${radius}px，每 ${sec} 秒為周圍友軍恢復 ${healAmt} 生命值`
        : `${radius}px aura, heals nearby allies +${healAmt} HP every ${sec}s`;
    }
    case 'TYPE_LOCK': {
      const radius = params[0] ?? 70;
      const durMs = params[1] ?? 6000;
      const sec = formatSeconds(durMs);
      return isZh
        ? `死亡冰凍半徑 ${radius}px 內砲塔 ${sec} 秒`
        : `Freezes towers within ${radius}px for ${sec}s on death`;
    }
    case 'TYPE_DOWNGRADE': {
      const radius = params[0] ?? 70;
      const durMs = params[1] ?? 6000;
      const sec = formatSeconds(durMs);
      return isZh
        ? `死亡使半徑 ${radius}px 內砲塔降級 1 階（Lv.1 則鎖定 ${sec} 秒）`
        : `Downgrades towers within ${radius}px by 1 level (or locks Lv.1 for ${sec}s)`;
    }
    case 'TYPE_TRANSPORT': {
      const delayMs = params[0] ?? 600;
      const childId = params[1] ?? 9;
      const sec = formatSeconds(delayMs);
      const childTpl = enemiesById.get(childId);
      const childName = childTpl
        ? getEnemyDisplayName(childTpl, lang)
        : isZh
          ? `怪物 #${childId}`
          : `Enemy #${childId}`;
      return isZh
        ? `擊落後 ${sec} 秒釋放「#${childId} ${childName}」`
        : `Releases #${childId} ${childName} ${sec}s after death`;
    }
    case 'TYPE_SPAWN': {
      const intervalMs = params[0] ?? 4000;
      const delayMs = params[1] ?? 3000;
      const childIds = params.slice(3);
      const intSec = formatSeconds(intervalMs);
      const delaySec = formatSeconds(delayMs);
      const names = childIds.map((cid) => {
        const childTpl = enemiesById.get(cid);
        const cname = childTpl
          ? getEnemyDisplayName(childTpl, lang)
          : isZh
            ? `怪物 #${cid}`
            : `Enemy #${cid}`;
        return `#${cid} ${cname}`;
      });
      const listStr = names.join(' / ');
      return isZh
        ? `每 ${intSec} 秒（孵化 ${delaySec} 秒）召喚「${listStr}」`
        : `Every ${intSec}s (${delaySec}s hatch) spawns ${listStr}`;
    }
    default:
      return JSON.stringify(params);
  }
}

export const BONUS_TYPE_LABELS: Record<string, { zh: string; en: string }> = {
  TYPE_MONEY: { zh: '金幣補給', en: 'Gold Bonus' },
  TYPE_LIFE: { zh: '基地回血', en: 'Vault Heal' },
  TYPE_UPGRADE: { zh: '範圍升級', en: 'Area Upgrade' },
  TYPE_EXPLODE: { zh: '範圍引爆', en: 'Area Blast' },
  TYPE_FREEZE: { zh: '全場緩速', en: 'Freeze Field' },
  TYPE_RANDOM: { zh: '隨機效果', en: 'Random Bonus' },
};

export function getBonusTypeLabel(type: string, lang: Language): string {
  const entry = BONUS_TYPE_LABELS[type];
  if (!entry) return type;
  return lang === 'zh' ? entry.zh : entry.en;
}

export const BONUS_DESCRIPTIONS_ZH: Record<number, string> = {
  0: '建造與升級砲塔都需要金幣；沒有金幣幾乎不可能存活。變異體有時會掉落黃金（真不知道牠們要金幣做什麼？），務必緊盯戰場畫面、及時點擊拾取！',
  1: '為了避免漏網的變異體擊破基地，必須維持充足的生命值。留意遭擊敗的變異體所掉落的醫療包，點擊即可補充基地生命值！',
  2: '歡呼吧！是升級套件！拾取後能將周圍一小範圍內的所有砲塔免費升級一階，非常稀有！',
  3: '炸藥對付成群變異體極為有效。點擊觸發後會立刻引爆，對爆炸半徑內的所有敵人造成巨額傷害。',
  4: '啟動冷凍方塊後會釋放冰凍力場，大幅減緩敵軍移動速度。力場僅持續短暫時間，且方塊很快就會消失，手腳要快！',
  5: '來自開發團隊的聖誕好禮，開啟後可能獲得任意一種戰場掉落加成！',
};

export function getBonusDescription(
  bonusId: number,
  fallbackEn: string,
  lang: Language,
): string {
  if (lang === 'en') return fallbackEn;
  return BONUS_DESCRIPTIONS_ZH[bonusId] ?? fallbackEn;
}

export const UNKNOWN_NOTES_ZH: Record<
  string,
  { field: string; source: string; blocker: string }
> = {
  'TowerTemplate.extra_params detailed semantics per subclass': {
    field: '砲塔各子類別特殊參數（extra_params）細部語意',
    source: '原版資料 templates/templates.group.bin（區段 4）與 GRave Defense HD.s3e',
    blocker:
      '所有各等級原始數值陣列（extra_params）皆已完整擷取，C++ 子類別名稱（SimpleTower 至 MoneyRangeTower）亦已驗證；不過其中 6 個子類別（如低溫加農砲 [99, 4000, 100]、霜凍加農砲 [90, 7000, 6000]、凝固汽油彈加農砲 [8, 40, 4000, -1, 66, 86, 87]、攔截網地雷 [500, 7000]、雷射塔 [2..5]）的個別欄位計算公式尚未逐一完成端到端反編譯驗證。',
  },
  'CreepTemplate.extra_params detailed formulas for Heal/Transport/Spawn': {
    field: '怪物治療／載運／召喚技能特殊參數（extra_params）細部公式',
    source: '原版資料 templates/templates.group.bin（區段 1）與 GRave Defense HD.s3e',
    blocker:
      '數值皆已完整擷取（死神：[80, 3000, 45]；載人龍：[600, 9]；外星女王：[4000, 3000, 84, 21, 22]；殭屍聖誕老人：[4000, 3000, 90, 25]）；各元素之確切對應角色（冷卻間隔、作用半徑、召喚怪物 ID 與動畫 ID）仍需對照各怪物子類別的更新迴圈作最終確認。',
  },
  'MapTemplate.survival_params (`sub1` bytes `[5, 20, 20]` and `extra_ids`)': {
    field: '地圖生存模式參數（survival_params 中 sub1 位元組 [5, 20, 20] 與 extra_ids）',
    source: '原版資料 templates/templates.group.bin（區段 3）與 GRave Defense HD.s3e (0x25efc)',
    blocker:
      '第 0 位元組（5）已確認用於生存模式／波次設定中的尾波視窗扣除（總波數 - 5，位於 0x25f0c）；第 1–2 位元組（20, 20）與 extra_ids 的確切用途尚未完整追蹤。',
  },
  'AreaTemplate (`rects` flags `[-1, 1, 0, 0]`) & `App.props[7..8]` permanent bonuses': {
    field: '地圖區域旗標（AreaTemplate rects [-1, 1, 0, 0]）與全域永久加成（App.props[7..8]）',
    source: '原版資料 templates/templates.group.bin（區段 6）與 GRave Defense HD.s3e (0x74414, 0x75b4c)',
    blocker:
      '當怪物進入 AreaTemplate 矩形區域時會設定狀態旗標 [Creep+136]（用於隧道／橋下遮蔽判定）；App.props[7] 與 props[8] 會為起始金幣與生命值提供百分比加成，但其確切解鎖來源（軍銜獎勵、內購或成就）尚未完成端到端追蹤。',
  },
  'maps.dz (textures) and rdata/maps.bin (spritesheets)': {
    field: '地圖貼圖封裝檔（maps.dz）與精靈圖集（rdata/maps.bin）',
    source: '原版資源 assets/maps.dz、assets/rdata/maps.bin',
    blocker:
      'maps.dz 僅收錄 90 張 .jpg／.png 關卡背景圖，rdata/maps.bin 收錄 14 張精靈圖集（512×512／256×256 RGBA PNG）；因所有遊戲數值資料皆位於 templates.group.bin，故原始遊戲資料 JSON 中未重複記錄像素切片中繼資料。',
  },
};

export function localizeUnknownNote(
  unk: { field: string; source: string; blocker: string },
  lang: Language,
): { field: string; source: string; blocker: string } {
  if (lang === 'en') return unk;
  return UNKNOWN_NOTES_ZH[unk.field] ?? unk;
}
