import type {
  BonusCatalogEntry,
  GameDataCatalog,
  RankEntry,
  RawGameData,
} from './types.ts';

/**
 * 將原始 game_data.json 建立為 O(1) 查詢的唯讀索引目錄。
 */
export function buildGameDataCatalog(raw: RawGameData): GameDataCatalog {
  const towersById = new Map(raw.towers.map((t) => [t.numeric_id, t]));
  const enemiesById = new Map(raw.enemies.map((e) => [Number(e.id), e]));
  const mapsById = new Map(raw.maps.map((m) => [m.numeric_id, m]));

  const rankGroup = raw.economy_and_rules.upgrades_or_skills.find(
    (u) => u.id === 'ranks',
  );
  const ranks: RankEntry[] = (rankGroup?.entries ?? []).map((r) => ({
    id: Number(r.id ?? 0),
    name: String(r.name ?? ''),
    name_zh: String(r.name_zh ?? ''),
    required_points: Number(r.required_points ?? 0),
    bonus: Number(r.bonus ?? 0),
  }));

  const bonusGroup = raw.economy_and_rules.upgrades_or_skills.find(
    (u) => u.id === 'map_drop_bonuses',
  );
  const bonusesById = new Map<number, BonusCatalogEntry>();
  for (const entry of bonusGroup?.entries ?? []) {
    const id = Number(entry.id ?? 0);
    bonusesById.set(id, {
      id,
      type_id: Number(entry.type_id ?? id),
      type: String(entry.type ?? ''),
      name: String(entry.name ?? ''),
      name_zh: entry.name_zh ? String(entry.name_zh) : null,
      description: String(entry.description ?? ''),
      view: String(entry.view ?? ''),
    });
  }

  return {
    raw,
    towersById,
    enemiesById,
    mapsById,
    ranks,
    bonusesById,
  };
}
