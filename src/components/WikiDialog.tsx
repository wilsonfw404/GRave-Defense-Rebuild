import { BookOpen, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getTowerDps } from '../engine/rules/sharedRules.ts';
import type { EnemyTemplate, MapTemplate, TowerTemplate } from '../engine/types.ts';
import { useGameStore } from '../store/useGameStore.ts';
import { MapThumbnail } from './MapThumbnail.tsx';

type WikiTab = 'towers' | 'enemies' | 'maps' | 'bonuses' | 'rules';

function getTowerStatusLabel(_towerClass: string): { label: string; kind: 'done' | 'm2' | 'm3' } {
  return { label: '已實作', kind: 'done' };
}

function formatTargetLayer(targeting: string): string {
  if (targeting === 'ground_and_air') return '地 + 空';
  if (targeting === 'air') return '僅空中';
  return '僅地面';
}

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
  const restartMatch = useGameStore((s) => s.restartMatch);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [activeTab, setActiveTab] = useState<WikiTab>('towers');
  const [query, setQuery] = useState('');
  const [layerFilter, setLayerFilter] = useState<'all' | 'ground' | 'air' | 'ground_and_air'>('all');
  const [enemyFilter, setEnemyFilter] = useState<'all' | 'ground' | 'air' | 'special'>('all');
  const [mapFilter, setMapFilter] = useState<'all' | 'campaign' | 'special'>('all');
  const [selectedTowerId, setSelectedTowerId] = useState<number>(1);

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
      return (
        t.name.toLowerCase().includes(q) ||
        (t.name_zh ?? '').toLowerCase().includes(q) ||
        t.tower_class.toLowerCase().includes(q) ||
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
      return (
        e.name.toLowerCase().includes(q) ||
        (e.name_zh ?? '').toLowerCase().includes(q) ||
        creepType.toLowerCase().includes(q) ||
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
      return (
        m.name.toLowerCase().includes(q) ||
        (m.name_zh ?? '').toLowerCase().includes(q) ||
        m.background.toLowerCase().includes(q) ||
        String(m.numeric_id) === q
      );
    });
  }, [catalog, mapFilter, q]);

  if (!catalog) return null;

  const bonuses =
    (catalog.raw.economy_and_rules.upgrades_or_skills.find(
      (u) => u.id === 'map_drop_bonuses',
    )?.entries as Array<Record<string, unknown>> | undefined) ?? [];

  const ranks =
    (catalog.raw.economy_and_rules.upgrades_or_skills.find((u) => u.id === 'ranks')
      ?.entries as Array<Record<string, unknown>> | undefined) ?? [];

  const tabs: Array<{ id: WikiTab; label: string; count: number }> = [
    { id: 'towers', label: '砲塔圖鑑', count: catalog.raw.towers.length },
    { id: 'enemies', label: '怪物圖鑑', count: catalog.raw.enemies.length },
    { id: 'maps', label: '地圖與波次', count: catalog.raw.maps.length },
    { id: 'bonuses', label: '戰場掉落物', count: bonuses.length },
    { id: 'rules', label: '軍銜與規則', count: ranks.length },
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
              GRave Defense HD — 全物件百科圖鑑（Wiki）
            </h1>
            <p className="wiki-subtitle">
              資料即時讀取自 <code>game_data.json</code>（{catalog.raw.towers.length} 砲塔 ·{' '}
              {catalog.raw.enemies.length} 怪物 · {catalog.raw.maps.length} 地圖 ·{' '}
              {bonuses.length} 掉落物 · {ranks.length} 軍銜）
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn-control"
          onClick={() => dialogRef.current?.close()}
          aria-label="關閉物件圖鑑"
        >
          <X size={16} />
          <span>關閉</span>
        </button>
      </header>

      <div className="wiki-toolbar">
        <div
          className="wiki-tablist"
          role="tablist"
          aria-label="圖鑑分類"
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
              placeholder="搜尋名稱、ID、類型…"
              aria-label="搜尋圖鑑物件"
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
                ['all', '全部目標'],
                ['ground', '僅地面'],
                ['air', '僅空中'],
                ['ground_and_air', '地 + 空'],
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
            <div className="wiki-list" role="listbox" aria-label="砲塔列表">
              {filteredTowers.map((t) => {
                const status = getTowerStatusLabel(t.tower_class);
                const isSelected = selectedTower?.numeric_id === t.numeric_id;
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
                            alt={t.name}
                            className="mini-tower-icon"
                          />
                        )}
                        <strong>
                          #{t.numeric_id} {t.name_zh || t.name}
                        </strong>
                      </span>
                      <span className={`status-badge status-${status.kind}`}>{status.label}</span>
                    </div>
                    <div className="wiki-item-sub">
                      <span>{t.name}</span>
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
                      #{selectedTower.numeric_id} {selectedTower.name_zh || selectedTower.name}{' '}
                      <span className="tower-en-name">({selectedTower.name})</span>
                    </h2>
                    <div className="slot-coord">
                      類別：<code>{selectedTower.tower_class}</code> · 目標：
                      <strong>{formatTargetLayer(selectedTower.targeting)}</strong> · type_id:{' '}
                      {selectedTower.type_id}
                    </div>
                  </div>
                  {(() => {
                    const st = getTowerStatusLabel(selectedTower.tower_class);
                    return <span className={`status-badge status-${st.kind}`}>{st.label}</span>;
                  })()}
                </div>

                <p className="panel-desc">{selectedTower.description}</p>

                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="tower-levels-caption"
                  className="table-wrapper"
                >
                  <table className="wiki-table">
                    <caption id="tower-levels-caption" className="sr-only">
                      {selectedTower.name} 各等級數值表
                    </caption>
                    <thead>
                      <tr>
                        <th>等級</th>
                        <th>費用（累計）</th>
                        <th>傷害</th>
                        <th>射程</th>
                        <th>冷卻 / 射速</th>
                        <th>DPS</th>
                        <th>濺射</th>
                        <th>extra_params</th>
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
                              ${lv.cost}{' '}
                              <span className="muted-sep">(${cumulative})</span>
                            </td>
                            <td>{lv.damage}</td>
                            <td>{lv.range}px</td>
                            <td>
                              {lv.cooldown_ms}ms ({lv.fire_rate.toFixed(2)}/s)
                            </td>
                            <td>{getTowerDps(lv).toFixed(1)}</td>
                            <td>{lv.splash_radius ? `${lv.splash_radius}px` : '—'}</td>
                            <td>
                              <code>
                                {lv.extra_params ? JSON.stringify(lv.extra_params) : '—'}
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
                ['all', '全部怪物'],
                ['ground', '地面單位'],
                ['air', '空中單位'],
                ['special', '特殊機制怪'],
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
                全 29 種怪物圖鑑數值表
              </caption>
              <thead>
                <tr>
                  <th>ID / 名稱</th>
                  <th>層級</th>
                  <th>HP</th>
                  <th>速度 (px/s)</th>
                  <th>賞金</th>
                  <th>行為類型</th>
                  <th>extra_params / 說明</th>
                </tr>
              </thead>
              <tbody>
                {filteredEnemies.map((e) => {
                  const creepType = getEnemyCreepType(e);
                  return (
                    <tr key={e.id}>
                      <th>
                        <div className="tower-card-title-wrap">
                          {spriteManifest?.mutants[String(e.id)]?.[0] && (
                            <img
                              src={spriteManifest.mutants[String(e.id)][0]}
                              alt={e.name}
                              className="mini-mutant-icon"
                            />
                          )}
                          <div>
                            #{e.id} {e.name_zh || e.name}
                            <div className="table-sub">{e.name}</div>
                          </div>
                        </div>
                      </th>
                      <td>
                        <span className={`layer-pill layer-${e.layer}`}>
                          {e.layer === 'air' ? '空中' : '地面'}
                        </span>
                      </td>
                      <td>{e.hp}</td>
                      <td>
                        {e.speed} <span className="muted-sep">({getEnemySpeedLabel(e)})</span>
                      </td>
                      <td>${e.reward}</td>
                      <td>
                        <code>{creepType}</code>
                      </td>
                      <td className="wiki-desc-cell">
                        {e.extra_params.length > 0 && (
                          <div>
                            <code>{JSON.stringify(e.extra_params)}</code>
                          </div>
                        )}
                        <span className="muted-sep">{e.description}</span>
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
                ['all', '全部地圖 (44)'],
                ['campaign', '戰役地圖 (0–40)'],
                ['special', '特殊 / 測試圖 (98, 99, 255)'],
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
            {filteredMaps.map((m: MapTemplate) => (
              <article key={m.numeric_id} className="wiki-map-card">
                <MapThumbnail
                  background={m.background}
                  alt={`${m.name} 背景預覽`}
                  className="wiki-map-thumb"
                />
                <div className="wiki-map-info">
                  <div className="wiki-item-top">
                    <strong>
                      Map {m.numeric_id}: {storyData?.maps[String(m.numeric_id)]?.name_zh || m.name_zh || m.name}
                    </strong>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => {
                        restartMatch({ mapId: m.numeric_id });
                        dialogRef.current?.close();
                      }}
                    >
                      開戰
                    </button>
                  </div>
                  <div className="slot-coord">
                    {storyData?.maps[String(m.numeric_id)]?.name_en || m.name} ·{' '}
                    {m.grid_size.width_px}×{m.grid_size.height_px} · <code>{m.background}</code>
                  </div>
                  <div className="wiki-map-stats">
                    <span>起始金 ${m.starting_cash}</span>
                    <span>基地 {m.starting_lives_hp} HP</span>
                    <span>{m.waves.length} 波</span>
                    <span>{Object.keys(m.paths).length} 路徑</span>
                    <span>{m.tower_slots.length} 槽位</span>
                  </div>
                  <div className="wiki-map-sub">
                    可用砲塔：{m.towers_enabled.map((id) => `#${id}`).join(', ') || '無'} · 難度 HP%{' '}
                    <code>[{m.difficulty_multipliers.creeps_hp_pct.join('/')}]</code>
                  </div>
                </div>
              </article>
            ))}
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
            {bonuses.map((b) => (
              <article key={String(b.id)} className="wiki-detail-card">
                <div className="panel-header-row">
                  <span className="tower-card-title-wrap">
                    {spriteManifest?.bonuses[String(b.id)] && (
                      <img
                        src={spriteManifest.bonuses[String(b.id)]}
                        alt={String(b.name)}
                        className="mini-tower-icon"
                      />
                    )}
                    <h2 className="panel-title">
                      #{String(b.id)} {String(b.name_zh || b.name)}
                    </h2>
                  </span>
                  <span className="status-badge status-done">已實作</span>
                </div>
                <div className="slot-coord">
                  <code>{String(b.type)}</code> · view: <code>{String(b.view)}</code>
                </div>
                <p className="panel-desc">{String(b.description)}</p>
              </article>
            ))}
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
              <h2 className="panel-title">玩家軍銜系統（10 階）</h2>
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="ranks-table-caption"
                className="table-wrapper"
              >
                <table className="wiki-table">
                  <caption id="ranks-table-caption" className="sr-only">
                    軍銜積分與獎勵表
                  </caption>
                  <thead>
                    <tr>
                      <th>階級</th>
                      <th>英文 / 中文</th>
                      <th>所需積分</th>
                      <th>獎勵加成</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranks.map((r) => (
                      <tr key={String(r.id)}>
                        <th>#{String(r.id)}</th>
                        <td>
                          {String(r.name_zh || r.name)}{' '}
                          <span className="muted-sep">({String(r.name)})</span>
                        </td>
                        <td>{String(r.required_points)}</td>
                        <td>+{String(r.bonus)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="wiki-detail-card">
              <h2 className="panel-title">戰役順序與待實作 Unknowns</h2>
              <div className="wiki-unknowns-list">
                {catalog.raw.economy_and_rules.campaign_sequences.map((seq, i) => (
                  <div key={i} className="wiki-rule-box">
                    <strong>戰役章節 {i + 1}（{seq.map_ids.length} 關）</strong>
                    <div className="slot-coord">Map IDs: {seq.map_ids.join(' → ')}</div>
                  </div>
                ))}
                {catalog.raw.unknowns.map((unk, i) => (
                  <div key={i} className="wiki-rule-box">
                    <strong>{unk.field}</strong>
                    <div className="slot-coord">{unk.source}</div>
                    <p className="panel-desc">{unk.blocker}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}
