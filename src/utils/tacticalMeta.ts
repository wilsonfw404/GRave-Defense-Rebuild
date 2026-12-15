import { parseEnemyBehaviorType } from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate, GameState } from '../engine/types.ts';
import type { Language } from './i18n.ts';

export type ThreatBadgeTone = 'boss' | 'danger' | 'ice' | 'warn' | 'air' | 'spawn' | 'heal';

export interface ThreatBadge {
  id: string;
  label: string;
  shortLabel: string;
  symbol: string;
  tone: ThreatBadgeTone;
  description: string;
  priority: number;
}

/** 原版大型 Boss 單位 ID（Dracula / Frankenstein / Mutant Queen / Alien Queen / Zombie Santa） */
export const BOSS_ENEMY_IDS = new Set<number>([10, 11, 12, 20, 24]);

export function isBossEnemyId(enemyId: number): boolean {
  return BOSS_ENEMY_IDS.has(enemyId);
}

export function getEnemyThreatBadges(enemy: EnemyTemplate, lang: Language = 'zh'): ThreatBadge[] {
  const badges: ThreatBadge[] = [];
  const behavior = parseEnemyBehaviorType(enemy);
  const isEn = lang === 'en';

  if (BOSS_ENEMY_IDS.has(enemy.id)) {
    badges.push({
      id: 'boss',
      label: 'Boss',
      shortLabel: 'Boss',
      symbol: '★',
      tone: 'boss',
      description: isEn
        ? 'High-HP boss unit; leaking will severely damage the Vault HP pool'
        : '高血量頭目單位，漏怪將重創基地血量池',
      priority: 100,
    });
  }

  switch (behavior) {
    case 'TYPE_EXPLODE':
      badges.push({
        id: 'explode',
        label: isEn ? 'Explodes Towers' : '自爆毀塔',
        shortLabel: isEn ? 'Boom' : '自爆',
        symbol: '✕',
        tone: 'danger',
        description: isEn
          ? 'Explodes on death within 70px destroying nearby towers — eliminate at long range'
          : '死亡時於 70px 範圍內自爆並摧毀鄰近砲塔，建議遠程優先擊殺',
        priority: 95,
      });
      break;
    case 'TYPE_LOCK':
      badges.push({
        id: 'lock',
        label: isEn ? 'Freezes Towers' : '冰凍鎖塔',
        shortLabel: isEn ? 'Lock' : '鎖塔',
        symbol: '❄',
        tone: 'ice',
        description: isEn
          ? 'Freezes towers within 70px for 6s on death, blocking fire & upgrades'
          : '死亡時冰凍 70px 內砲塔 6 秒使其無法開火或升級',
        priority: 85,
      });
      break;
    case 'TYPE_DOWNGRADE':
      badges.push({
        id: 'downgrade',
        label: isEn ? 'Downgrades' : '降級干擾',
        shortLabel: isEn ? 'Down' : '降級',
        symbol: '▼',
        tone: 'warn',
        description: isEn
          ? 'Disrupts and downgrades towers within 70px on death'
          : '死亡時干擾 70px 內砲塔，使其降級或鎖定',
        priority: 82,
      });
      break;
    case 'TYPE_SPAWN':
      badges.push({
        id: 'spawn',
        label: isEn ? 'Summoner' : '召喚子怪',
        shortLabel: isEn ? 'Spawn' : '召喚',
        symbol: '◎',
        tone: 'spawn',
        description: isEn
          ? 'Periodically spawns additional minions along the path'
          : '行進期間會持續召喚額外子怪',
        priority: 75,
      });
      break;
    case 'TYPE_TRANSPORT':
      badges.push({
        id: 'transport',
        label: isEn ? 'Drops Creeps' : '亡語放怪',
        shortLabel: isEn ? 'Drop' : '放怪',
        symbol: '◈',
        tone: 'spawn',
        description: isEn
          ? 'Releases ground mutants upon being shot down'
          : '遭擊落後會釋放攜帶的地面變種怪',
        priority: 70,
      });
      break;
    case 'TYPE_HEAL':
      badges.push({
        id: 'heal',
        label: isEn ? 'Heal Aura' : '治療光環',
        shortLabel: isEn ? 'Heal' : '治療',
        symbol: '+',
        tone: 'heal',
        description: isEn
          ? 'Periodically restores HP to nearby enemies'
          : '週期性為周圍怪物恢復血量',
        priority: 65,
      });
      break;
    default:
      break;
  }

  if (enemy.layer === 'air') {
    badges.push({
      id: 'air',
      label: isEn ? 'Air Unit' : '空中單位',
      shortLabel: isEn ? 'Air' : '空中',
      symbol: '▲',
      tone: 'air',
      description: isEn
        ? 'Flying unit; can only be targeted by Air or Ground+Air towers'
        : '飛行單位，僅能由對空或地空砲塔攻擊',
      priority: 60,
    });
  }

  return badges.sort((a, b) => b.priority - a.priority);
}

export function collectWaveThreatBadges(
  enemies: EnemyTemplate[],
  lang: Language = 'zh',
): ThreatBadge[] {
  const byId = new Map<string, ThreatBadge>();
  for (const enemy of enemies) {
    for (const badge of getEnemyThreatBadges(enemy, lang)) {
      if (!byId.has(badge.id)) {
        byId.set(badge.id, badge);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.priority - a.priority);
}

export interface TowerMvpEntry {
  uid: number;
  templateId: number;
  slotIndex: number;
  levelIndex: number;
  totalDamage: number;
  kills: number;
  investedCost: number;
  damagePerGold: number;
}

export interface TowerTypeShareEntry {
  templateId: number;
  count: number;
  totalDamage: number;
  kills: number;
  investedCost: number;
  damagePct: number;
}

export interface MatchBattleReport {
  totalDamage: number;
  totalInvestedGold: number;
  remainingCash: number;
  damagePerGold: number;
  towerCount: number;
  elapsedMs: number;
  mvpTowers: TowerMvpEntry[];
  damageByType: TowerTypeShareEntry[];
}

export function buildMatchBattleReport(state: GameState): MatchBattleReport {
  let totalDamage = 0;
  let totalInvestedGold = 0;

  const byType = new Map<
    number,
    { count: number; totalDamage: number; kills: number; investedCost: number }
  >();

  const mvpCandidates: TowerMvpEntry[] = [];

  for (const tower of state.towers) {
    const dmg = Math.max(0, tower.totalDamage);
    const cost = Math.max(0, tower.investedCost);
    totalDamage += dmg;
    totalInvestedGold += cost;

    mvpCandidates.push({
      uid: tower.uid,
      templateId: tower.templateId,
      slotIndex: tower.slotIndex,
      levelIndex: tower.levelIndex,
      totalDamage: dmg,
      kills: tower.kills,
      investedCost: cost,
      damagePerGold: cost > 0 ? dmg / cost : 0,
    });

    const cur = byType.get(tower.templateId) ?? {
      count: 0,
      totalDamage: 0,
      kills: 0,
      investedCost: 0,
    };
    cur.count += 1;
    cur.totalDamage += dmg;
    cur.kills += tower.kills;
    cur.investedCost += cost;
    byType.set(tower.templateId, cur);
  }

  mvpCandidates.sort(
    (a, b) =>
      b.totalDamage - a.totalDamage ||
      b.kills - a.kills ||
      b.investedCost - a.investedCost ||
      a.slotIndex - b.slotIndex,
  );

  const damageByType: TowerTypeShareEntry[] = Array.from(byType.entries())
    .map(([templateId, item]) => ({
      templateId,
      count: item.count,
      totalDamage: item.totalDamage,
      kills: item.kills,
      investedCost: item.investedCost,
      damagePct: totalDamage > 0 ? (item.totalDamage / totalDamage) * 100 : 0,
    }))
    .sort(
      (a, b) =>
        b.totalDamage - a.totalDamage ||
        b.kills - a.kills ||
        b.count - a.count ||
        a.templateId - b.templateId,
    );

  return {
    totalDamage,
    totalInvestedGold,
    remainingCash: state.cash,
    damagePerGold: totalInvestedGold > 0 ? totalDamage / totalInvestedGold : 0,
    towerCount: state.towers.length,
    elapsedMs: state.elapsedMs,
    mvpTowers: mvpCandidates.slice(0, 5),
    damageByType,
  };
}

export function formatDurationClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n);
  if (rounded >= 1000000) return `${(rounded / 1000000).toFixed(2)}M`;
  if (rounded >= 10000) return `${(rounded / 1000).toFixed(1)}k`;
  return rounded.toLocaleString('en-US');
}
