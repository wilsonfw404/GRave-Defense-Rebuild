# GRave Defense HD — Web Rebuild Bug 稽核報告

掃描範圍：`src/engine/`、`src/store/`、`src/audio/`、`src/render/`、`src/components/`、`src/hooks/`、`src/utils/`、`public/`（含 `sw.js`、資料檔與素材清單）與建置設定。

現有自動化驗證狀態（稽核當下）：
- `npm run verify:engine`：通過（Exit 0）
- `npx tsc -b --noEmit`：無型別錯誤（Exit 0）

---

## 高嚴重度（功能失效／狀態錯誤）

### 1. PWA 離線資源包無法快取任何地圖背景圖，且對 404 仍回報完成
- **位置**：
  - `public/sw.js`（第 138–189 行）
  - `public/assets/audio/manifest.json`
- **問題說明**：
  - `game_data.json` 中的 `m.background` **沒有副檔名**，且 15 張全景地圖以逗號分隔（例如 `"airfield,airfield_1"`）。`warmManifestAssets` 直接請求 `./assets/maps/${m.background}`，導致全部地圖請求皆回傳 HTTP 404。
  - `public/assets/audio/manifest.json` 仍列有不存在的 `menu_sound: "/assets/audio/music/menu_sound.mp3"`，預下載時同樣會 404。
  - `Promise.allSettled` 迴圈中，無論 `fetch` 成功、404 或拋出錯誤，`completed += 1` 都會無條件遞增，導致介面錯誤顯示「已完成全離線快取」。
- **建議修正**：
  - 將 `m.background` 以逗號拆分後，分別嘗試 `.jpg` / `.png`（或直接由建置階段產生實際存在的地圖檔案清單）。
  - 移除 `public/assets/audio/manifest.json` 中不存在的 `menu_sound`（或補齊音檔）。
  - 僅在 `response.ok` 或已命中快取時才計入成功數，並回報失敗項目數量。

### 2. 建塔面板「✦ 輔助（Support）」篩選條件名稱錯誤，漏掉 5 種輔助砲塔
- **位置**：`src/components/InspectorPanel.tsx`（第 56–64 行）
- **問題說明**：
  - `isSupportTowerClass` 比對 `'Net'`、`'Slow'`、`'RangeSlow'`，但實際資料與 `src/engine/types.ts`（第 5–22 行）的 `tower_class` 值為 `'NetTower'`、`'SlowTower'`、`'RangeSlowTower'`（另外亦漏列 `'SplashTargetSlowTower'` 與 `'MineNetTower'`）。
  - 玩家切換至「✦ 輔助」篩選時，只會顯示 `PowerTower` 與 `MoneyTower`。
- **建議修正**：
  - 將比對條件改為 `'PowerTower'`、`'MoneyTower'`、`'NetTower'`、`'SlowTower'`、`'RangeSlowTower'`、`'SplashTargetSlowTower'`、`'MineNetTower'`。

### 3. 神風敢死隊（`TYPE_EXPLODE`）自爆摧毀砲塔後，同幀已毀砲塔仍會繼續開火
- **位置**：`src/engine/simulation.ts`（第 626–649 行、第 1201–1603 行）
- **問題說明**：
  - `handleCreepDeath` 會以 `state.towers = state.towers.filter(...)` 替換陣列，但 `stepTowers` 的 `for (const tower of state.towers)` 仍繼續走訪舊陣列參考，造成同一幀排在後面的已毀砲塔仍會攻擊、發射投射物或引爆地雷。
  - 若爆炸摧毀的是當前正在執行多目標攻擊的 `ChainTower` / `LaserTower` / `SplashArcTower` / `RangeTower` 自身，其內層迴圈也會繼續對後續目標造成傷害並累加戰績。
- **建議修正**：
  - 維護本幀 `destroyedUids` 集合，在 `stepTowers` 外層與多目標內層迴圈跳過已被摧毀的砲塔（並延後到迴圈結束統一過濾 `state.towers`）。

### 4. 「戰役地圖」視窗開啟時，若目前關卡不在第一個分頁，出擊按鈕會誤判為未解鎖
- **位置**：`src/components/CampaignDialog.tsx`（第 48–63 行、第 119–126 行、第 423–432 行）
- **問題說明**：
  - 開啟視窗時，`useEffect` 會把 `previewMapId` 設為目前遊玩的地圖（例如位於 Bonus 戰役的 Map 20），但 `selectedCampaignTab` 預設仍停在 `0`（Gold 戰役）。
  - 此時 `activeGroup.mapIds.indexOf(20)` 回傳 `-1`，導致 `isMapUnlocked` 回傳 `false`，正在遊玩的關卡反而出現「出擊此關卡」按鈕被停用。
- **建議修正**：
  - 開啟視窗時同步尋找包含 `currentHud.mapId` 的戰役分頁並切換 `selectedCampaignTab`；且在判定 `isMapUnlocked` 時，應以實際包含 `previewMap.numeric_id` 的戰役序列為準。

### 5. 不支援 `closedby="none"` 的瀏覽器上，按 `Escape` 會誤關結算／續玩對話框導致卡死
- **位置**：`src/components/GameDialogs.tsx`（第 335–341 行、第 1716–1722 行）
- **問題說明**：
  - `OutcomeDialog` 與 `ResumeMatchDialog` 僅設定 HTML 屬性 `closedby="none"`，未加上 `onCancel={(e) => e.preventDefault()}`。
  - 在不支援 `closedby` 的瀏覽器（例如 Safari 或較舊版 Firefox / Chrome）按 `Escape` 會原生關閉 `<dialog>`：`OutcomeDialog` 會失去重玩／下一關按鈕；`ResumeMatchDialog` 則會留在 `pendingResumeSnapshot !== null` 的暫停狀態且所有快捷鍵被封鎖。
- **建議修正**：
  - 為兩個對話框皆補上 `onCancel={(e) => e.preventDefault()}`（必要時在 `close` 事件檢查狀態防止意外關閉）。

---

## 中嚴重度（數值誤顯示／行為異常）

### 6. `splash_radius` 在建塔卡片與圖鑑表格被誤顯示為像素半徑（`px`）
- **位置**：
  - `src/components/InspectorPanel.tsx`（第 748–752 行）
  - `src/components/WikiDialog.tsx`（第 463–484 行）
- **問題說明**：
  - 依 `src/engine/rules/sharedRules.ts`（第 91–104 行）與 `docs/reverse_engineering_spec.md`（第 88 行），`templates.group.bin` 中的 `splash_radius` 欄位實為**次要／濺射傷害**（或 `PowerTower` 的攻速加成 `%`），真正的濺射半徑是 `range / 2`。
  - 選取砲塔後的數值面板顯示正確，但建塔卡片與 Wiki 表格卻印成 `濺射 30px` / `20px`；且 Wiki 表格對 `PowerTower`、`MoneyTower` 也顯示了無意義的 `DPS` 欄位。
- **建議修正**：
  - 依 `tower_class` 分流顯示文案（`PowerTower` 顯示攻速加成 `%`、其餘具濺射塔顯示次要傷害與 `range / 2` 半徑）。

### 7. 無盡生存模式的 `unk_bytes` 索引在 `WavesDialog` 中與模擬引擎相反
- **位置**：`src/components/WavesDialog.tsx`（第 252–253 行；對照 `src/engine/simulation.ts` 第 425–426 行與 `docs/reverse_engineering_spec.md` 第 32–36 行）
- **問題說明**：
  - 模擬引擎與逆向規格皆為 `unk_bytes[1]` = HP%、`unk_bytes[0]` = Reward%；但 `WavesDialog.tsx` 寫反成 `unk_bytes[0]` = HP%、`unk_bytes[1]` = Reward%。（目前資料中各圖兩值皆相等，屬於潛在錯誤。）
- **建議修正**：
  - 對調 `WavesDialog.tsx` 第 252–253 行的索引，與 `simulation.ts` 保持一致（或抽到 `sharedRules.ts` 共用函式）。

### 8. 戰役通關數分母寫死為 `41`，且計入了特殊／測試地圖
- **位置**：
  - `src/components/CampaignDialog.tsx`（第 266 行）
  - `src/components/GameDialogs.tsx`（第 1468 行）
- **問題說明**：
  - `campaign_sequences` 合計只有 **40** 張地圖（22 + 9 + 9）；Map 34（`Tibet Puzzle`）雖標記 `is_test_or_special: false`，卻不在任何戰役序列中且缺少 `tibet.jpg` / `tibet_1.jpg`。
  - 統計時直接取 `Object.keys(progress.completedMaps).length`，會計入測試圖 `98`、`99`、`255`，因此可能出現 `42 / 41` 甚至 `44 / 41`。
- **建議修正**：
  - 以 `campaign_sequences` 內的所有不重複 `map_ids` 作為分子過濾集合與分母計算來源。

### 9. 投射物飛行期間原砲塔被賣掉或炸毀，濺射目標層級會退回「對地 + 對空」
- **位置**：`src/engine/simulation.ts`（第 1682–1684 行、第 1735 行）
- **問題說明**：
  - 投射物命中時才查詢 `state.towers.find(t => t.uid === proj.towerUid)` 取得 `targeting`；若原砲塔已不存在，預設值會退回 `'ground_and_air'`，使純對地砲塔的飛行砲彈意外濺射到空中怪。
- **建議修正**：
  - 在建立 `ProjectileInstance` 時即快照寫入 `targeting` 欄位，落地結算直接讀取。

### 10. 捕網（`NetTower` / `MineNetTower`）無法刷新已被拉落空中怪的落地時間
- **位置**：`src/engine/simulation.ts`（第 1254 行、第 1687 行）
- **問題說明**：
  - 條件檢查 `layer === 'air'` 而非 `originalLayer === 'air'`，導致已經被網落（`layer === 'ground'`）的飛行怪再次被捕網命中時，不會延長 `netUntilMs`。
- **建議修正**：
  - 改檢查 `originalLayer === 'air'`，並以 `Math.max(creep.netUntilMs, state.elapsedMs + netDur)` 更新到期時間。

### 11. `collectMapDrop` 未檢查遊戲是否已結束
- **位置**：`src/engine/simulation.ts`（第 1958–1971 行）
- **問題說明**：
  - 在 `phase === 'won'` 或 `'lost'` 時呼叫仍會修改金幣、生命值、冰凍力場、免費升級與音效佇列。
- **建議修正**：
  - 函式開頭加入 `if (state.phase !== 'playing') return { ok: false, reason: '遊戲已結束' };`。

### 12. 舊版戰局快照缺少 `announcedWaveNumber` 時會讓路徑提示永久失效
- **位置**：
  - `src/engine/storage.ts`（第 331–369 行）
  - `src/engine/simulation.ts`（第 937 行）
- **問題說明**：
  - `parseActiveMatchSnapshot` 未驗證或補上預設的 `announcedWaveNumber`。若載入舊版快照使該欄位為 `undefined`，`waveNumber > undefined` 永遠為 `false`，波次來襲前的旗幟與路徑提示將不再顯示。
- **建議修正**：
  - 在 `parseActiveMatchSnapshot` 中若 `announcedWaveNumber` 非有效數值，則預設補為 `s.currentWave`。

### 13. `soundEngine.playBatch` 播放 `win` / `lose` 後仍會繼續播放同幀戰鬥音效
- **位置**：`src/audio/soundEngine.ts`（第 592–622 行）
- **問題說明**：
  - 第 593 行播放 `win` / `lose` 時已呼叫 `stopCombatVoices()`，但函式未提早返回，第 596–622 行接著又會播出同幀的 `explosion`、開火與擊殺音效。
- **建議修正**：
  - 若 `events` 內含 `win` 或 `lose`，播放完成後即 `return`。

### 14. `BattlefieldRenderer` 的 `groundCreepLayer` 閒置，地面怪永遠繪製在砲塔上方
- **位置**：`src/render/BattlefieldRenderer.ts`（第 149–151 行、第 1668–1683 行）
- **問題說明**：
  - 雖建立了 `groundCreepLayer` → `towerLayer` → `airCreepLayer` 的圖層順序，但所有怪物（含地面怪與隧道內怪物）都被加入 `airCreepLayer`，造成地面怪覆蓋於砲塔上方。
- **建議修正**：
  - 依 `creep.layer` 分別加入或重排至 `groundCreepLayer` 與 `airCreepLayer`。

### 15. 全螢幕／快捷設定與視窗鍵盤／暫停互動問題
- **快捷設定彈窗按 `Escape` 會連帶開啟遊戲暫停選單或取消選塔**：
  - `src/components/TopBar.tsx`（第 106–110 行）與 `src/App.tsx`（第 487–496 行）的 `Escape` 監聽會在同一次按鍵同時觸發。
- **結算畫面（`OutcomeDialog`）開啟時全域快捷鍵仍會運作**：
  - `src/App.tsx`（第 380–392 行）未檢查 `hud.phase !== 'playing'`，按 `W`、`C`、`M`、`F` 等鍵仍會在背景觸發介面。
- **關閉遊戲選單會強制解除先前已手動暫停的狀態**：
  - `src/App.tsx`（第 325–335 行）未像 `openConfirmAction` 一樣保存開啟選單前的 `paused` 狀態。

### 16. `PixiBoard` 缺少 `app.init()` 失敗處理，且切換地圖時重建整個 WebGL `Application`
- **位置**：`src/components/PixiBoard.tsx`（第 372–409 行、第 793–808 行）
- **問題說明**：
  - `void setup()` 缺少 `.catch(...)` 錯誤處理，WebGL 初始化失敗時只會留下黑畫面與未處理的 Promise Rejection。
  - `useEffect` 依賴陣列包含 `map`，即使 `BattlefieldRenderer` 本身支援切換地圖，每次換關仍會銷毀並重新建立整顆 Pixi `Application`（長期反覆換關可能耗盡 WebGL context）。

---

## 低嚴重度／介面體驗與程式碼品質問題

- **下一波預覽 HP 未套用難度／生存倍率**：`src/components/InspectorPanel.tsx`（第 446 行）直接顯示原始 `enemy.hp`（`WavesDialog` 已有正確換算）。
- **基地生命值百分比未夾制在 `100%`**：`LifeBonus` 最多可補超過 `maxLivesHp + 100`（`src/engine/simulation.ts` 第 1989 行），導致 `src/store/useGameStore.ts`（第 491–494 行）的 `bestHpPct`（重整前）與 `src/App.tsx`（第 76–79 行）確認對話框可能顯示超過 `100%`。
- **霜凍加農砲（`#13`，`color = 0x60a5fa`、`animId = 78`）爆炸粒子誤用火焰與黑煙**：`src/render/BattlefieldRenderer.ts`（第 1883–1884 行、第 2274–2275 行）的 `isCryoFx` 漏判 `0x60a5fa` 與 `animId === 78`。
- **`CampaignDialog` 缺少 `useLightDismissFallback` 且部分危險操作缺少確認**：
  - `src/components/CampaignDialog.tsx`（第 65–74 行）在不支援 `closedby` 的瀏覽器點擊外部無法關閉。
  - `CampaignDialog.tsx` 第 215 行「重置存檔」會直接清空全部進度無二次確認；`CampaignDialog` 與 `WikiDialog` 的出擊按鈕也繞過 `confirmDangerousActions`。
- **`MapThumbnail` 載入失敗狀態未隨 `background` 屬性重設**：`src/components/MapThumbnail.tsx`（第 20–28 行），且未像 `BattlefieldRenderer` 提供 `.png` 退回。
- **結算戰報統計僅包含當下仍存活的砲塔**：`src/utils/tacticalMeta.ts`（第 212–251 行）未計入已出售、被自爆炸毀或引爆自毀的地雷傷害與投資金額。
- **其他細節**：
  - `src/engine/simulation.ts`（第 493 行）：`applySlowEffect` 傳入 `untilMs - 1` 而非 `state.elapsedMs` 給 `syncCreepSlowState`。
  - `src/engine/simulation.ts`（第 1237–1240 行）：`PowerTower` 的 `damageBoostPct` 僅套用至主目標 `damage`，未套用至 `secDmg`（建議後續再對照原版 ARM32 反編譯結果確認）。
  - `src/engine/simulation.ts`（第 1298 行）：`MineNetTower` 引信預設值為 `1500`（與資料及 `src/utils/wikiI18n.ts` 的 `500` 不一致；目前 JSON 皆有填值故未觸發）。
  - `src/store/useGameStore.ts`（第 538–545 行）：`tickFrame` 的自動存檔未檢查 `!get().pendingResumeSnapshot`。
  - `src/render/BattlefieldRenderer.ts`（第 1319–1326 行與第 1611–1619 行）：`freezeFields` 被重複繪製兩次。
  - `src/render/BattlefieldRenderer.ts`（第 1495–1594 行）：`towerOverlaySpritePool` 與 `towerSpritePool` 混用同一個 `towerLayer`，後建立砲塔可能遮蓋先建立砲塔的狀態圖示。
  - `src/components/WikiDialog.tsx`（第 144–152 行）：搜尋砲塔時若先前選取的 ID 不在搜尋結果內，右側詳細卡仍停在舊砲塔。
  - `src/utils/pwa.ts`（第 29–35 行）：`initPwaSupport` 清理後未重設 `initialized = false`。
  - `src/components/InspectorPanel.tsx`（第 922 行）：單發傷害顯示使用 `Math.round(...)`，但引擎實戰計算使用 `Math.trunc(...)`（`simulation.ts` 第 1237 行）。
  - `src/components/InspectorPanel.tsx`（第 253–258 行）：建塔預覽的助推器光環提示未檢查 Booster 是否處於 `active` 狀態。
  - `src/App.tsx`（第 411–415 行）：全域攔截 `Tab` 鍵會干擾網頁鍵盤焦點巡覽（無障礙性）。
  - 補充說明：`src/engine/simulation.ts`（第 538–540 行）在 `totalWeight > 100` 時的掉落倍率公式確實忠實還原原版 C++ `0x02560c` 行為（非重製版 Bug）。
