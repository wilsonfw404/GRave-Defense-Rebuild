# GRave Defense HD — Web Rebuild 現代化改造提案（Modernization Proposal）

> **適用範圍**：本提案旨在將 2011 年代原版 Android 塔防《GRave Defense HD》升級為具備現代遊戲手感、資訊透明度與 Web App 體驗的作品，同時**完整保留原版核心玩法、數值平衡與確定性模擬引擎**。

---

## 0. 目前實作進度總覽

| 階段 | 狀態 | 完成項目 | 備註 |
| --- | --- | --- | --- |
| **Phase A：戰術資訊可視化與現代 QoL** | ✅ 已完成 | A1, A2, A3, A4 | 已通過 `verify:engine`（12/12）、`npm run build` 與 5 種裝置尺寸實測（0 Console 錯誤） |
| **Phase B：視覺表現與打擊感升級** | ⏳ 待實作 | —（B1～B5 待開發） | 預計於下個里程碑實作 |
| **Phase C：正體中文本地化、流暢操作與無障礙** | ✅ 已完成 | C1, C2, C3 | 已通過 `verify:engine`（12/12）、`npm run build` 與 5 種裝置尺寸實測（0 Console 錯誤） |
| **Phase D：現代 Web 平台、存檔生態與確定性重播** | ⏳ 待實作 | —（D1～D4 待開發） | 預計於最後里程碑實作 |

---

## 1. 核心設計原則（Core Invariants）

1. **零改動核心規則與平衡性**：
   - `src/engine/` 維持 **100% 純 TypeScript**（零 `react`、`window`、`document`、`pixi.js` 相依）。
   - 不更動原版 18 種砲塔數值、29 種怪物行為、44 張地圖波次、3000ms 建造／升級時間、80% 出售退費與確定性 60Hz Fixed Timestep（`Mulberry32` PRNG）。
   - 所有既有測試（`npm run verify:engine`）必須持續全數通過。
2. **純表現層與體驗層升級（Non-Invasive Polish）**：
   - 現代化項目主要實作於 `src/render/`、`src/components/`、`src/store/`、`src/audio/`、`src/utils/` 與 PWA 層。
3. **保留「純原味模式」切換能力**：
   - 視覺特效（HD 光暈、螢幕震動、環境微粒子）、自動暫停、觸覺震動、快捷輪盤等皆納入可切換設定，尊重偏好原汁原味或低效能裝置的玩家（並遵循 `prefers-reduced-motion`）。

---

## 2. 四大現代化階段與功能規格

### Phase A：戰術資訊可視化與現代 QoL（優先度：最高）— ✅ 已完成

解決老牌塔防最常見的「資訊不透明、需要憑感覺試錯」痛點，在不改變任何數值的情況下大幅提升策略清晰度。

| 編號 | 狀態 | 功能項目 | 具體設計 | 涉及模組 |
| --- | --- | --- | --- | --- |
| A1 | ✅ 已完成 | **建塔即時射程與光環預覽** | 滑鼠懸停／鍵盤聚焦（或觸控點選預覽、再點建造）建塔卡片時，在目前選中槽位即時繪製該砲塔 Lv.1 半透明射程圈與幽靈精靈圖（含金幣不足預覽）；若為 `PowerTower`（助推器）或 `MoneyTower`（金錢塔樓），同步以發光連線與覆蓋摘要標示受覆蓋的相鄰砲塔（一般砲塔位於既有助推器光環內時亦同步連線提示）。 | `useGameStore.ts`, `InspectorPanel.tsx`, `BattlefieldRenderer.ts`, `PixiBoard.tsx` |
| A2 | ✅ 已完成 | **下一波路徑預覽與威脅警示** | 懸停或點擊下一波預告條與頂部波次指標時，在畫布上預覽下一波進攻路徑、行進箭頭（暫停時亦可運作）與出怪口紅旗，並為特殊怪物標註威脅徽章（`Boss`、`自爆毀塔`、`冰凍鎖塔`、`降級干擾`、`召喚子怪`、`亡語放怪`、`治療光環`、`空中單位`）。 | `tacticalMeta.ts`, `InspectorPanel.tsx`, `TopBar.tsx`, `BattlefieldRenderer.ts`, `PixiBoard.tsx` |
| A3 | ✅ 已完成 | **結算 MVP 戰報與輸出分析** | 於 `OutcomeDialog`（勝利與戰敗皆呈現）利用既有的 `tower.totalDamage`、`tower.kills` 與 `tower.investedCost`，顯示經濟效率摘要（總輸出、砲塔總投資、傷／金幣效率、耗時與餘金）、本局輸出排行 Top 5（MVP）與各砲塔類型傷害佔比長條圖。 | `tacticalMeta.ts`, `GameDialogs.tsx`, `useGameStore.ts`, `styles.css` |
| A4 | ✅ 已完成 | **切分頁自動暫停與防誤觸** | 監聽 `document.visibilitychange`，切換分頁或手機鎖屏時自動暫停並提示恢復；重開關卡、切換難度／模式與低血量（`< 35%`）提前呼叫下一波／出售砲塔皆具備防誤觸二次確認，並於暫停選單提供「切分頁暫停」與「防誤觸確認」獨立開關。 | `App.tsx`, `GameDialogs.tsx`, `TopBar.tsx`, `types.ts`, `storage.ts` |

---

### Phase B：視覺表現與打擊感升級（PixiJS v8 渲染層）— ⏳ 待實作

保留原版經典復古精靈素材的辨識度，透過現代 2D 光影、動態回饋與場景氛圍讓畫面脫離十多年前的靜態感。

| 編號 | 狀態 | 功能項目 | 具體設計 | 涉及模組 |
| --- | --- | --- | --- | --- |
| B1 | ⏳ 待實作 | **HD 光影特效（可開關）** | 運用 PixiJS v8 Additive 混合模式強化雷射光束、閃電鏈（Thunderbolt）、火焰噴射與爆炸火光光暈，並加入輕量火花／煙霧物件池粒子。 | `BattlefieldRenderer.ts` |
| B2 | ⏳ 待實作 | **可選輕量畫面銳化（CAS）** | 在已解放原生高解析渲染的基礎上，提供可開關的輕量對比自適應銳化（Contrast Adaptive Sharpening）濾鏡，不更動原始貼圖檔即可進一步強化底圖與精靈邊緣清晰度，零體積負擔且避免 AI 超解析的油畫感或錯位風險。 | `BattlefieldRenderer.ts`, `GameDialogs.tsx`, `storage.ts` |
| B3 | ⏳ 待實作 | **受擊延遲血條與微幅震動** | 怪物扣血時呈現現代遊戲常見的白色延遲扣血殘影條（Damage Trail）；炸藥／地雷／Kamikaze 自爆或漏怪時觸發輕微鏡頭震動（Screen Shake，遵循 `prefers-reduced-motion` 且可關閉）；基地 HP `< 25%` 時於邊緣呈現微紅心跳警示暗角。 | `BattlefieldRenderer.ts`, `styles.css` |
| B4 | ⏳ 待實作 | **Boss 登場電影式血條** | 當 Alien Queen、Santa 等大型 Boss 進場時，於畫布上方浮現專屬 Boss 名稱與動態血條橫幅。 | `useGameStore.ts`, `PixiBoard.tsx` / `TopBar.tsx` |
| B5 | ⏳ 待實作 | **地圖主題環境氛圍粒子** | 依關卡背景主題（墓地、工廠、雪地、城市等）疊加極低成本的環境微粒子（飄雪、灰燼、微塵、薄霧），賦予靜態地圖空間層次感。 | `BattlefieldRenderer.ts` |

---

### Phase C：正體中文本地化、流暢操作與無障礙 — ✅ 已完成

修正早期資料中混雜簡繁用語的問題，並針對桌機與平板／手機提供更直覺的操作手段。

| 編號 | 狀態 | 功能項目 | 具體設計 | 涉及模組 |
| --- | --- | --- | --- | --- |
| C1 | ✅ 已完成 | **正體中文名詞統一與全介面雙語** | 建立前端顯示層詞彙對照表（`src/utils/i18n.ts`），統一全部 18 種砲塔、29 種怪物、44 張地圖（並修正 `Ragnarök` 編碼）、3 大戰役、10 階軍銜與 6 種掉落物之正體中文名稱（如「急射小机枪」→「急射小機槍」、「净加农炮」→「攔截網加農砲」、「冰冻跑」→「低溫加農砲」、「凝固汽油弹加农炮」→「凝固汽油彈加農砲」），並補齊 HUD、按鈕、選單、圖鑑與戰役對話框的完整中／英雙語切換（原版 `story_data.json` 長篇劇情段落維持原文）。 | `src/utils/i18n.ts`, `tacticalMeta.ts`, `TopBar.tsx`, `InspectorPanel.tsx`, `GameDialogs.tsx`, `WikiDialog.tsx`, `CampaignDialog.tsx`, `PixiBoard.tsx`, `App.tsx` |
| C2 | ✅ 已完成 | **戰場環形快捷輪盤（Radial Menu，可選）** | 選取空槽位或已建砲塔時，於槽位周邊展開半透明環形快捷操作（空槽位快速建造前 6 種可用砲塔並連動 A1 射程預覽；已建砲塔快速升級、出售與關閉），座標與鏡頭縮放平移同步，靠近四邊與角落時自動反轉展開扇形避免裁切；可於暫停選單開關。 | `PixiBoard.tsx`, `GameDialogs.tsx`, `types.ts`, `storage.ts`, `useGameStore.ts`, `styles.css` |
| C3 | ✅ 已完成 | **進階鍵盤導覽、觸覺震動與色盲友善** | 支援 `+`/`-`/`0` 縮放、方向鍵與縮放後 `WASD` 平移視野、`Tab`/`Shift+Tab` 輪流選取可升級砲塔（縮放時自動置中鏡頭）；新增 `src/utils/haptics.ts` 透過 `navigator.vibrate()` 提供可開關的輕微觸覺回饋；於畫布與介面補齊入口方向三角形、終點十字盾徽、空中單位羽翼／菱形與威脅徽章幾何符號，不單靠顏色區分。 | `App.tsx`, `PixiBoard.tsx`, `BattlefieldRenderer.ts`, `src/utils/haptics.ts`, `useGameStore.ts`, `InspectorPanel.tsx`, `WikiDialog.tsx` |

---

### Phase D：現代 Web 平台、存檔生態與確定性重播 — ⏳ 待實作

充分發揮零後端純 Web 架構與確定性引擎的獨特優勢。

| 編號 | 狀態 | 功能項目 | 具體設計 | 涉及模組 |
| --- | --- | --- | --- | --- |
| D1 | ⏳ 待實作 | **跨裝置存檔匯出／匯入** | 將 `PlayerProgress`（44 關通關紀錄、軍銜積分、音效與偏好設定）提供一鍵複製 Base64／JSON 備份碼與匯入還原，解決單機 `localStorage` 換裝置遺失問題。 | `storage.ts`, `CampaignDialog.tsx`, `GameDialogs.tsx` |
| D2 | ⏳ 待實作 | **PWA 完整離線支援（Service Worker）** | 在既有 `manifest.webmanifest` 與圖示基礎上，加入輕量 Service Worker 快取核心資源、精靈與音檔（Stale-While-Revalidate + 版本自動更新提示），支援真正離線遊玩。 | `public/sw.js`, `src/main.tsx` |
| D3 | ⏳ 待實作 | **戰局中途自動存檔與續玩（Resume）** | 每過一波或操作後將目前戰局快照（或初始種子 + 指令序列）自動存至 `localStorage`，重整頁面或關閉 App 後可選擇「繼續上次對戰」。 | `useGameStore.ts`, `storage.ts`, `GameDialogs.tsx` |
| D4 | ⏳ 待實作 | **確定性戰局重播（Replay）與分享碼** | 記錄 `{ tick, action }` 指令流（單局僅數 KB），通關後可重播戰局（支援 `1x/2x/4x` 倍速檢視）或匯出分享碼供他人於同引擎下 100% 精準重現。 | `src/store/replay.ts`, `useGameStore.ts`, `GameDialogs.tsx` |

---

## 3. 建議執行順序與里程碑

1. **Milestone 1（Phase A + Phase C）— ✅ 已完成**：
   - 建塔即時射程與光環預覽（A1）、下一波路徑預覽與威脅警示（A2）、結算 MVP 戰報與輸出分析（A3）、切分頁自動暫停與防誤觸確認（A4）。
   - 正體中文名詞統一與全介面雙語（C1）、戰場環形快捷輪盤（C2）、進階鍵盤導覽、觸覺震動與色盲友善圖形（C3）。
2. **Milestone 2（Phase B）— ⏳ 待實作**：
   - HD 光影特效（B1）、可選輕量畫面銳化 CAS（B2）、受擊延遲血條與螢幕震動（B3）、Boss 登場橫幅血條（B4）與地圖環境微粒子（B5），全附效能／純原味開關。
3. **Milestone 3（Phase D）— ⏳ 待實作**：
   - 跨裝置存檔匯入匯出（D1）、PWA 離線 Service Worker（D2）、戰局中途續玩（D3）與確定性戰局重播及分享碼（D4）。

---

## 4. 驗證與品質把關

每個 Milestone 完成後皆須通過以下檢核：
- [x] **Milestone 1（Phase A + Phase C）引擎純淨度與回歸測試**：`npm run verify:engine` 12/12 全數通過，且 `src/engine/` 維持零 DOM／Pixi／React 相依。
- [x] **Milestone 1（Phase A + Phase C）靜態型別與建置**：`npm run build`（`tsc -b && vite build`）零錯誤。
- [x] **Milestone 1（Phase A + Phase C）跨裝置實測**：於桌面（`1280×800`）、全螢幕模式、手機直向（`390×844`）、手機橫向（`844×390`）與平板（`768×1024`）實際驗證畫面無遮擋、零 Console 錯誤且操作流暢。
- [ ] **Milestone 2（Phase B）完整檢核**：待實作完成後驗證。
- [ ] **Milestone 3（Phase D）完整檢核**：待實作完成後驗證。
