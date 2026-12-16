import { BookOpen, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getTowerDps } from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate, MapTemplate, TowerTemplate } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';
import {
  formatCreepLayer,
  formatTargetLayer,
  getBonusDisplayName,
  getCampaignDisplayName,
  getEnemyDisplayName,
  getMapDisplayName,
  getRankDisplayNameById,
  getTowerDisplayName,
  isChineseLang,
  pickLang,
} from '../utils/i18n.ts';
import {
  formatEnemyExtraParams,
  formatSpeedTierLabel,
  formatTowerExtraParams,
  getBonusDescription,
  getBonusTypeLabel,
  getCreepTypeLabel,
  getEnemyDescription,
  getTowerClassLabel,
  getTowerDescription,
  localizeUnknownNote,
} from '../utils/wikiI18n.ts';
import { MapThumbnail } from './MapThumbnail.tsx';

type WikiTab = 'towers' | 'enemies' | 'maps' | 'bonuses' | 'rules';

function getEnemyCreepType(enemy: EnemyTemplate): string {
  const found = enemy.traits.find((t) => t.startsWith('creep_type:'));
  return found ? found.replace('creep_type:', '') : 'TYPE_SIMPLE';
}

function getEnemySpeedLabel(enemy: EnemyTemplate): string {
  const found = enemy.traits.find((t) => t.startsWith('speed_tier:'));
  return found ? found.replace('speed_tier:', '') : String(enemy.speed_tier);
}

export function WikiDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const catalog = useGameStore((s) => s.catalog);
  const storyData = useGameStore((s) => s.storyData);
  const spriteManifest = useGameStore((s) => s.spriteManifest);
  const language = useGameStore((s) => s.progress.language);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [activeTab, setActiveTab] = useState<WikiTab>('towers');
  const [query, setQuery] = useState('');
  const [layerFilter, setLayerFilter] = useState<'all' | 'ground' | 'air' | 'ground_and_air'>('all');
  const [enemyFilter, setEnemyFilter] = useState<'all' | 'ground' | 'air' | 'special'>('all');
  const [mapFilter, setMapFilter] = useState<'all' | 'campaign' | 'special'>('all');
  const [selectedTowerId, setSelectedTowerId] = useState<number>(1);
  const lang = language;
  const isZh = isChineseLang(lang);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    let cleanupOutside: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupOutside = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupOutside?.();
    };
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const q = query.trim().toLowerCase();

  const filteredTowers = useMemo(() => {
    if (!catalog) return [];
    return catalog.raw.towers.filter((t) => {
      if (layerFilter !== 'all' && t.targeting !== layerFilter) return false;
      if (!q) return true;
      const twName = getTowerDisplayName(t, 'zh-TW').toLowerCase();
      const cnName = getTowerDisplayName(t, 'zh-CN').toLowerCase();
      const twClass = getTowerClassLabel(t.tower_class, 'zh-TW').toLowerCase();
      const cnClass = getTowerClassLabel(t.tower_class, 'zh-CN').toLowerCase();
      const enClass = getTowerClassLabel(t.tower_class, 'en').toLowerCase();
      const twDesc = getTowerDescription(t, 'zh-TW').toLowerCase();
      const cnDesc = getTowerDescription(t, 'zh-CN').toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        twName.includes(q) ||
        cnName.includes(q) ||
        (t.name_zh ?? '').toLowerCase().includes(q) ||
        t.tower_class.toLowerCase().includes(q) ||
        twClass.includes(q) ||
        cnClass.includes(q) ||
        enClass.includes(q) ||
        twDesc.includes(q) ||
        cnDesc.includes(q) ||
        String(t.numeric_id) === q
      );
    });
  }, [catalog, layerFilter, q]);

  const selectedTower: TowerTemplate | null = useMemo(() => {
    if (!catalog) return null;
    return (
      catalog.towersById.get(selectedTowerId) ??
      filteredTowers[0] ??
      catalog.raw.towers[0] ??
      null
    );
  }, [catalog, selectedTowerId, filteredTowers]);

  const filteredEnemies = useMemo(() => {
    if (!catalog) return [];
    return catalog.raw.enemies.filter((e) => {
      const creepType = getEnemyCreepType(e);
      if (enemyFilter === 'ground' && e.layer !== 'ground') return false;
      if (enemyFilter === 'air' && e.layer !== 'air') return false;
      if (enemyFilter === 'special' && creepType === 'TYPE_SIMPLE') return false;
      if (!q) return true;
      const twName = getEnemyDisplayName(e, 'zh-TW').toLowerCase();
      const cnName = getEnemyDisplayName(e, 'zh-CN').toLowerCase();
      const twType = getCreepTypeLabel(creepType, 'zh-TW').toLowerCase();
      const cnType = getCreepTypeLabel(creepType, 'zh-CN').toLowerCase();
      const enType = getCreepTypeLabel(creepType, 'en').toLowerCase();
      const twDesc = getEnemyDescription(e, 'zh-TW').toLowerCase();
      const cnDesc = getEnemyDescription(e, 'zh-CN').toLowerCase();
      return (
        e.name.toLowerCase().includes(q) ||
        twName.includes(q) ||
        cnName.includes(q) ||
        (e.name_zh ?? '').toLowerCase().includes(q) ||
        creepType.toLowerCase().includes(q) ||
        twType.includes(q) ||
        cnType.includes(q) ||
        enType.includes(q) ||
        twDesc.includes(q) ||
        cnDesc.includes(q) ||
        String(e.id) === q
      );
    });
  }, [catalog, enemyFilter, q]);

  const filteredMaps = useMemo(() => {
    if (!catalog) return [];
    return catalog.raw.maps.filter((m) => {
      if (mapFilter === 'campaign' && m.is_test_or_special) return false;
      if (mapFilter === 'special' && !m.is_test_or_special) return false;
      if (!q) return true;
      const st = storyData?.maps[String(m.numeric_id)];
      const twName = getMapDisplayName(m, st, 'zh-TW').toLowerCase();
      const cnName = getMapDisplayName(m, st, 'zh-CN').toLowerCase();
      const enName = getMapDisplayName(m, st, 'en').toLowerCase();
      return (
        enName.includes(q) ||
        twName.includes(q) ||
        cnName.includes(q) ||
        (m.name_zh ?? '').toLowerCase().includes(q) ||
        m.background.toLowerCase().includes(q) ||
        String(m.numeric_id) === q
      );
    });
  }, [catalog, storyData, mapFilter, q]);

  if (!catalog) return null;

  const bonuses =
    (catalog.raw.economy_and_rules.upgrades_or_skills.find(
      (u) => u.id === 'map_drop_bonuses',
    )?.entries as Array<Record<string, unknown>> | undefined) ?? [];

  const ranks =
    (catalog.raw.economy_and_rules.upgrades_or_skills.find((u) => u.id === 'ranks')
      ?.entries as Array<Record<string, unknown>> | undefined) ?? [];

  const tabs: Array<{ id: WikiTab; label: string; count: number }> = [
    {
      id: 'towers',
      label: pickLang(lang, '砲塔圖鑑', '炮塔图鉴', 'Towers'),
      count: catalog.raw.towers.length,
    },
    {
      id: 'enemies',
      label: pickLang(lang, '怪物圖鑑', '怪物图鉴', 'Enemies'),
      count: catalog.raw.enemies.length,
    },
    {
      id: 'maps',
      label: pickLang(lang, '地圖與波次', '地图与波次', 'Maps'),
      count: catalog.raw.maps.length,
    },
    {
      id: 'bonuses',
      label: pickLang(lang, '戰場掉落物', '战场掉落物', 'Drops'),
      count: bonuses.length,
    },
    {
      id: 'rules',
      label: pickLang(lang, '軍銜與規則', '军衔与规则', 'Ranks & Rules'),
      count: ranks.length,
    },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((t) => t.id === activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <header className="wiki-header">
        <div className="wiki-title-group">
          <BookOpen size={20} />
          <div>
            <h1 id={titleId} className="dialog-title">
              {pickLang(
                lang,
                'GRave Defense HD — 全物件百科圖鑑（Wiki）',
                'GRave Defense HD — 全物件百科图鉴（Wiki）',
                'GRave Defense HD — Encyclopedia Wiki',
              )}
            </h1>
            <p className="wiki-subtitle">
              {lang === 'zh-TW' ? (
                <>
                  資料即時讀取自 <code>game_data.json</code>（{catalog.raw.towers.length} 砲塔 ·{' '}
                  {catalog.raw.enemies.length} 怪物 · {catalog.raw.maps.length} 地圖 ·{' '}
                  {bonuses.length} 掉落物 · {ranks.length} 軍銜）
                </>
              ) : lang === 'zh-CN' ? (
                <>
                  数据实时读取自 <code>game_data.json</code>（{catalog.raw.towers.length} 炮塔 ·{' '}
                  {catalog.raw.enemies.length} 怪物 · {catalog.raw.maps.length} 地图 ·{' '}
                  {bonuses.length} 掉落物 · {ranks.length} 军衔）
                </>
              ) : (
                <>
                  Live data from <code>game_data.json</code> ({catalog.raw.towers.length} Towers ·{' '}
                  {catalog.raw.enemies.length} Enemies · {catalog.raw.maps.length} Maps ·{' '}
                  {bonuses.length} Drops · {ranks.length} Ranks)
                </>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn-control"
          onClick={() => dialogRef.current?.close()}
          aria-label={pickLang(lang, '關閉物件圖鑑', '关闭物件图鉴', 'Close Wiki')}
        >
          <X size={16} />
          <span>{pickLang(lang, '關閉', '关闭', 'Close')}</span>
        </button>
      </header>

      <div className="wiki-toolbar">
        <div
          className="wiki-tablist"
          role="tablist"
          aria-label={pickLang(lang, '圖鑑分類', '图鉴分类', 'Wiki categories')}
          onKeyDown={handleTabKeyDown}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`wiki-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              className="wiki-tab"
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="wiki-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        {activeTab !== 'bonuses' && activeTab !== 'rules' && (
          <label className="wiki-search">
            <Search size={14} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={pickLang(lang, '搜尋名稱、ID、類型…', '搜索名称、ID、类型…', 'Search name, ID, class…')}
              aria-label={pickLang(lang, '搜尋圖鑑物件', '搜索图鉴物件', 'Search wiki entries')}
            />
          </label>
        )}
      </div>

      <div className="wiki-body">
        {/* 1. 砲塔圖鑑 */}
        <section
          role="tabpanel"
          aria-labelledby="wiki-tab-towers"
          hidden={activeTab !== 'towers'}
          className="wiki-panel"
        >
          <div className="wiki-filter-row">
            {(
              [
                ['all', pickLang(lang, '全部目標', '全部目标', 'All Targets')],
                ['ground', pickLang(lang, '■ 僅地面', '■ 仅地面', '■ Ground Only')],
                ['air', pickLang(lang, '▲ 僅空中', '▲ 仅空中', '▲ Air Only')],
                ['ground_and_air', pickLang(lang, '◆ 地 + 空', '◆ 地 + 空', '◆ Ground & Air')],
              ] as const
            ).map(([val, text]) => (
              <button
                key={val}
                type="button"
                className={`filter-chip ${layerFilter === val ? 'is-active' : ''}`}
                onClick={() => setLayerFilter(val)}
              >
                {text}
              </button>
            ))}
          </div>

          <div className="wiki-split">
            <div
              className="wiki-list"
              role="listbox"
              aria-label={pickLang(lang, '砲塔列表', '炮塔列表', 'Tower list')}
            >
              {filteredTowers.map((t) => {
                const isSelected = selectedTower?.numeric_id === t.numeric_id;
                const displayName = getTowerDisplayName(t, language);
                return (
                  <button
                    key={t.numeric_id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`wiki-list-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedTowerId(t.numeric_id)}
                  >
                    <div className="wiki-item-top">
                      <span className="tower-card-title-wrap">
                        {spriteManifest?.towers[String(t.numeric_id)]?.icons[0] && (
                          <img
                            src={spriteManifest.towers[String(t.numeric_id)].icons[0]}
                            alt={displayName}
                            className="mini-tower-icon"
                          />
                        )}
                        <strong>
                          #{t.numeric_id} {displayName}
                        </strong>
                      </span>
                      <span className="status-badge status-done">
                        {pickLang(lang, '已實作', '已实现', 'Ready')}
                      </span>
                    </div>
                    <div className="wiki-item-sub">
                      <span>{getTowerClassLabel(t.tower_class, language)}</span>
                      <span>${t.levels[0]?.cost}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedTower && (
              <div className="wiki-detail-card">
                <div className="panel-header-row">
                  <div>
                    <h2 className="panel-title">
                      #{selectedTower.numeric_id} {getTowerDisplayName(selectedTower, language)}{' '}
                      {isZh && <span className="tower-en-name">({selectedTower.name})</span>}
                    </h2>
                    <div className="slot-coord">
                      {pickLang(lang, '類別：', '类别：', 'Class: ')}
                      <code title={selectedTower.tower_class}>
                        {getTowerClassLabel(selectedTower.tower_class, language)}
                      </code>{' '}
                      · {pickLang(lang, '目標：', '目标：', 'Target: ')}
                      <strong>{formatTargetLayer(selectedTower.targeting, language)}</strong> ·{' '}
                      {pickLang(lang, '類型編號：', '类型编号：', 'Type ID: ')}
                      {selectedTower.type_id}
                    </div>
                  </div>
                  <span className="status-badge status-done">
                    {pickLang(lang, '已實作', '已实现', 'Ready')}
                  </span>
                </div>

                <p className="panel-desc">{getTowerDescription(selectedTower, language)}</p>

                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="tower-levels-caption"
                  className="table-wrapper"
                >
                  <table className="wiki-table">
                    <caption id="tower-levels-caption" className="sr-only">
                      {getTowerDisplayName(selectedTower, language)}{' '}
                      {pickLang(lang, '各等級數值表', '各等级数值表', 'level stats table')}
                    </caption>
                    <thead>
                      <tr>
                        <th>{pickLang(lang, '等級', '等级', 'Level')}</th>
                        <th>{pickLang(lang, '費用（累計）', '费用（累计）', 'Cost (Total)')}</th>
                        <th>{pickLang(lang, '傷害', '伤害', 'DMG')}</th>
                        <th>{pickLang(lang, '射程', '射程', 'Range')}</th>
                        <th>{pickLang(lang, '冷卻 / 射速', '冷却 / 射速', 'CD / ROF')}</th>
                        <th>{pickLang(lang, '每秒傷害', '每秒伤害', 'DPS')}</th>
                        <th>{pickLang(lang, '濺射', '溅射', 'Splash')}</th>
                        <th>{pickLang(lang, '特殊效果', '特殊效果', 'Special')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedTower.levels.map((lv, idx) => {
                        const cumulative = selectedTower.levels
                          .slice(0, idx + 1)
                          .reduce((acc, x) => acc + x.cost, 0);
                        return (
                          <tr key={lv.level}>
                            <th>Lv.{lv.level}</th>
                            <td>
                              ${lv.cost} <span className="muted-sep">(${cumulative})</span>
                            </td>
                            <td>{lv.damage}</td>
                            <td>{lv.range}px</td>
                            <td>
                              {lv.cooldown_ms}ms ({lv.fire_rate.toFixed(2)}/s)
                            </td>
                            <td>{getTowerDps(lv).toFixed(1)}</td>
                            <td>{lv.splash_radius ? `${lv.splash_radius}px` : '—'}</td>
                            <td>
                              <code title={lv.extra_params ? JSON.stringify(lv.extra_params) : undefined}>
                                {formatTowerExtraParams(
                                  selectedTower.tower_class,
                                  lv.extra_params,
                                  language,
                                )}
                              </code>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 2. 怪物圖鑑 */}
        <section
          role="tabpanel"
          aria-labelledby="wiki-tab-enemies"
          hidden={activeTab !== 'enemies'}
          className="wiki-panel"
        >
          <div className="wiki-filter-row">
            {(
              [
                ['all', pickLang(lang, '全部怪物', '全部怪物', 'All Enemies')],
                ['ground', pickLang(lang, '■ 地面單位', '■ 地面单位', '■ Ground')],
                ['air', pickLang(lang, '▲ 空中單位', '▲ 空中单位', '▲ Air')],
                ['special', pickLang(lang, '★ 特殊機制怪', '★ 特殊机制怪', '★ Special')],
              ] as const
            ).map(([val, text]) => (
              <button
                key={val}
                type="button"
                className={`filter-chip ${enemyFilter === val ? 'is-active' : ''}`}
                onClick={() => setEnemyFilter(val)}
              >
                {text}
              </button>
            ))}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="enemies-table-caption"
            className="table-wrapper"
          >
            <table className="wiki-table">
              <caption id="enemies-table-caption" className="sr-only">
                {pickLang(lang, '全 29 種怪物圖鑑數值表', '全 29 种怪物图鉴数值表', 'All 29 enemies stats table')}
              </caption>
              <thead>
                <tr>
                  <th>{pickLang(lang, 'ID / 名稱', 'ID / 名称', 'ID / Name')}</th>
                  <th>{pickLang(lang, '層級', '层级', 'Layer')}</th>
                  <th>{pickLang(lang, '生命值', '生命值', 'HP')}</th>
                  <th>{pickLang(lang, '速度 (px/s)', '速度 (px/s)', 'Speed (px/s)')}</th>
                  <th>{pickLang(lang, '賞金', '赏金', 'Bounty')}</th>
                  <th>{pickLang(lang, '行為類型', '行为类型', 'Behavior')}</th>
                  <th>{pickLang(lang, '特殊機制與說明', '特殊机制与说明', 'Special & Description')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredEnemies.map((e) => {
                  const creepType = getEnemyCreepType(e);
                  const displayName = getEnemyDisplayName(e, language);
                  const specialText = formatEnemyExtraParams(
                    creepType,
                    e.extra_params,
                    catalog.enemiesById,
                    language,
                  );
                  return (
                    <tr key={e.id}>
                      <th>
                        <div className="tower-card-title-wrap">
                          {spriteManifest?.mutants[String(e.id)]?.[0] && (
                            <img
                              src={spriteManifest.mutants[String(e.id)][0]}
                              alt={displayName}
                              className="mini-mutant-icon"
                            />
                          )}
                          <div>
                            #{e.id} {displayName}
                            {isZh && <div className="table-sub">{e.name}</div>}
                          </div>
                        </div>
                      </th>
                      <td>
                        <span className={`layer-pill layer-${e.layer}`}>
                          <span aria-hidden="true">{e.layer === 'air' ? '▲' : '■'}</span>{' '}
                          {formatCreepLayer(e.layer, language)}
                        </span>
                      </td>
                      <td>{e.hp}</td>
                      <td>
                        {e.speed}{' '}
                        <span className="muted-sep">
                          ({formatSpeedTierLabel(getEnemySpeedLabel(e), language)})
                        </span>
                      </td>
                      <td>${e.reward}</td>
                      <td>
                        <code title={creepType}>{getCreepTypeLabel(creepType, language)}</code>
                      </td>
                      <td className="wiki-desc-cell">
                        {specialText && (
                          <div>
                            <code title={JSON.stringify(e.extra_params)}>{specialText}</code>
                          </div>
                        )}
                        <span className="muted-sep">{getEnemyDescription(e, language)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. 地圖圖鑑 */}
        <section
          role="tabpanel"
          aria-labelledby="wiki-tab-maps"
          hidden={activeTab !== 'maps'}
          className="wiki-panel"
        >
          <div className="wiki-filter-row">
            {(
              [
                ['all', pickLang(lang, '全部地圖 (44)', '全部地图 (44)', 'All Maps (44)')],
                ['campaign', pickLang(lang, '戰役地圖 (0–40)', '战役地图 (0–40)', 'Campaign (0–40)')],
                [
                  'special',
                  pickLang(lang, '特殊 / 測試圖 (98, 99, 255)', '特殊 / 测试图 (98, 99, 255)', 'Special / Test (98, 99, 255)'),
                ],
              ] as const
            ).map(([val, text]) => (
              <button
                key={val}
                type="button"
                className={`filter-chip ${mapFilter === val ? 'is-active' : ''}`}
                onClick={() => setMapFilter(val)}
              >
                {text}
              </button>
            ))}
          </div>

          <div className="wiki-map-grid">
            {filteredMaps.map((m: MapTemplate) => {
              const st = storyData?.maps[String(m.numeric_id)];
              const displayName = getMapDisplayName(m, st, language);
              const enName = getMapDisplayName(m, st, 'en');
              return (
                <article key={m.numeric_id} className="wiki-map-card">
                  <MapThumbnail
                    background={m.background}
                    alt={`${displayName} ${pickLang(lang, '背景預覽', '背景预览', 'preview')}`}
                    className="wiki-map-thumb"
                  />
                  <div className="wiki-map-info">
                    <div className="wiki-item-top">
                      <strong>
                        {pickLang(lang, `地圖 ${m.numeric_id}：`, `地图 ${m.numeric_id}：`, `Map ${m.numeric_id}: `)}
                        {displayName}
                      </strong>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() => {
                          restartMatch({ mapId: m.numeric_id });
                          dialogRef.current?.close();
                        }}
                      >
                        {pickLang(lang, '開戰', '开战', 'Play')}
                      </button>
                    </div>
                    <div className="slot-coord">
                      {isZh ? `${enName} · ` : ''}
                      {m.grid_size.width_px}×{m.grid_size.height_px} ·{' '}
                      {pickLang(lang, '背景：', '背景：', 'BG: ')}
                      <code>{m.background}</code>
                    </div>
                    <div className="wiki-map-stats">
                      <span>
                        {pickLang(lang, `起始金 $${m.starting_cash}`, `起始金 $${m.starting_cash}`, `Cash $${m.starting_cash}`)}
                      </span>
                      <span>
                        {pickLang(
                          lang,
                          `基地 ${m.starting_lives_hp} 生命`,
                          `基地 ${m.starting_lives_hp} 生命`,
                          `Vault ${m.starting_lives_hp} HP`,
                        )}
                      </span>
                      <span>
                        {m.waves.length} {pickLang(lang, '波', '波', 'waves')}
                      </span>
                      <span>
                        {Object.keys(m.paths).length} {pickLang(lang, '路徑', '路径', 'paths')}
                      </span>
                      <span>
                        {m.tower_slots.length} {pickLang(lang, '槽位', '槽位', 'slots')}
                      </span>
                    </div>
                    <div className="wiki-map-sub">
                      {pickLang(lang, '可用砲塔：', '可用炮塔：', 'Towers: ')}
                      {m.towers_enabled.map((id) => `#${id}`).join(', ') ||
                        pickLang(lang, '無', '无', 'None')}{' '}
                      · {pickLang(lang, '難度血量倍率', '难度血量倍率', 'HP%')}{' '}
                      <code>[{m.difficulty_multipliers.creeps_hp_pct.join('/')}]</code>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4. 戰場掉落物 */}
        <section
          role="tabpanel"
          aria-labelledby="wiki-tab-bonuses"
          hidden={activeTab !== 'bonuses'}
          className="wiki-panel"
        >
          <div className="wiki-bonus-grid">
            {bonuses.map((b) => {
              const bid = Number(b.id);
              const bonusName = getBonusDisplayName(
                bid,
                String(b.name),
                b.name_zh ? String(b.name_zh) : null,
                language,
              );
              return (
                <article key={String(b.id)} className="wiki-detail-card">
                  <div className="panel-header-row">
                    <span className="tower-card-title-wrap">
                      {spriteManifest?.bonuses[String(b.id)] && (
                        <img
                          src={spriteManifest.bonuses[String(b.id)]}
                          alt={bonusName}
                          className="mini-tower-icon"
                        />
                      )}
                      <h2 className="panel-title">
                        #{String(b.id)} {bonusName}
                      </h2>
                    </span>
                    <span className="status-badge status-done">
                      {pickLang(lang, '已實作', '已实现', 'Ready')}
                    </span>
                  </div>
                  <div className="slot-coord">
                    {pickLang(lang, '類型：', '类型：', 'Type: ')}
                    <code title={String(b.type)}>
                      {getBonusTypeLabel(String(b.type), language)}
                    </code>{' '}
                    · {pickLang(lang, '圖示：', '图标：', 'Sprite: ')}
                    <code>{String(b.view)}</code>
                  </div>
                  <p className="panel-desc">
                    {getBonusDescription(bid, String(b.description), language)}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 5. 軍銜、規則與未知項目 */}
        <section
          role="tabpanel"
          aria-labelledby="wiki-tab-rules"
          hidden={activeTab !== 'rules'}
          className="wiki-panel"
        >
          <div className="wiki-rules-grid">
            <div className="wiki-detail-card">
              <h2 className="panel-title">
                {pickLang(lang, '玩家軍銜系統（10 階）', '玩家军衔系统（10 阶）', 'Player Rank System (10 Tiers)')}
              </h2>
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="ranks-table-caption"
                className="table-wrapper"
              >
                <table className="wiki-table">
                  <caption id="ranks-table-caption" className="sr-only">
                    {pickLang(lang, '軍銜積分與獎勵表', '军衔积分与奖励表', 'Rank points & bonus table')}
                  </caption>
                  <thead>
                    <tr>
                      <th>{pickLang(lang, '階級', '阶级', 'Tier')}</th>
                      <th>{pickLang(lang, '中文 / 英文', '中文 / 英文', 'Rank Name')}</th>
                      <th>{pickLang(lang, '所需積分', '所需积分', 'Points')}</th>
                      <th>{pickLang(lang, '獎勵加成', '奖励加成', 'Bonus')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranks.map((r) => {
                      const rid = Number(r.id);
                      const zhRank = getRankDisplayNameById(
                        rid,
                        String(r.name),
                        r.name_zh ? String(r.name_zh) : undefined,
                        language,
                      );
                      return (
                        <tr key={String(r.id)}>
                          <th>#{String(r.id)}</th>
                          <td>
                            {isZh ? (
                              <>
                                {zhRank} <span className="muted-sep">({String(r.name)})</span>
                              </>
                            ) : (
                              String(r.name)
                            )}
                          </td>
                          <td>{String(r.required_points)}</td>
                          <td>+{String(r.bonus)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="wiki-detail-card">
              <h2 className="panel-title">
                {pickLang(lang, '戰役順序與技術註記', '战役顺序与技术注记', 'Campaign Sequences & Notes')}
              </h2>
              <div className="wiki-unknowns-list">
                {catalog.raw.economy_and_rules.campaign_sequences.map((seq, i) => (
                  <div key={i} className="wiki-rule-box">
                    <strong>
                      {getCampaignDisplayName(i, storyData?.campaigns[i], language)}
                      {pickLang(
                        lang,
                        `（${seq.map_ids.length} 關）`,
                        `（${seq.map_ids.length} 关）`,
                        ` (${seq.map_ids.length} Maps)`,
                      )}
                    </strong>
                    <div className="slot-coord">
                      {pickLang(lang, '關卡順序：', '关卡顺序：', 'Map IDs: ')}
                      {seq.map_ids.join(' → ')}
                    </div>
                  </div>
                ))}
                {catalog.raw.unknowns.map((unk, i) => {
                  const note = localizeUnknownNote(unk, language);
                  return (
                    <div key={i} className="wiki-rule-box">
                      <strong>{note.field}</strong>
                      <div className="slot-coord">{note.source}</div>
                      <p className="panel-desc">{note.blocker}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}
