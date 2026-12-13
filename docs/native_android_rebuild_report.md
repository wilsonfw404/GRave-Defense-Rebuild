# GRave Defense HD — 原生 Android 64-bit 重建與交接技術報告

> **目的**：本報告提供給下一階段接手實作原生 64-bit Android App（**不走 PWA、不依賴瀏覽器**）的新工作階段（Session）與本機環境準備使用。內容皆依據本機實測結果與已完成之逆向規格撰寫。

---

## 一、目前電腦（PC）軟硬體與環境盤點

| 項目 | 目前實測狀態 | 說明／建議 |
|---|---|---|
| 作業系統 | **Windows 11 Pro for Workstations (10.0.26300, 64-bit)** | 完整支援 Android 開發與 WSL / NDK |
| CPU / RAM | **AMD Ryzen 7 7840H** / **27.7 GB RAM** | 效能充裕，可順暢執行 Android Studio / Gradle / NDK 編譯與模擬器 |
| 可用磁碟空間 | **C 槽 `42.1 GB`** / **D 槽 `297.6 GB`** | Android Studio / SDK / AVD 已安裝於 `D:\AndroidStudio` |
| Node.js / npm | `v26.13.0` / `11.20.0` | 已就緒 |
| Python | `Python 3.12.10`（`D:\python\interpreter\Scripts\python.exe`） | 已就緒（含 `capstone`，可跑解包與資產腳本） |
| Git | `2.48.1.windows.1` | 已就緒 |
| Java (JDK) | **Oracle JDK `25.0.1 LTS`**（`C:\Program Files\Java\jdk-25`）與 Android Studio JBR `25.0.4`（`D:\AndroidStudio\IDE\jbr`） | ⚠️ **注意**：尚未安裝獨立 JDK 17 或 JDK 21；若專案使用 Gradle 8 / AGP 8.x 仍建議補裝 JDK 21（或改用支援 JDK 25 之新版 Gradle / AGP） |
| `winget` | `v1.30.320` | 已就緒，可直接命令列安裝工具 |
| Android Studio / SDK | **已安裝**（`D:\AndroidStudio\IDE\bin\studio64.exe`，版本 `2026.2.2.9`） | 已就緒：`ANDROID_HOME=D:\AndroidStudio\Sdk`、Platform `android-35` 與 `android-37.0`、Build-Tools `36.0.0`、Platform-Tools `37.0.1`（含 `adb`） |
| Android Emulator / AVD | **已安裝且硬體加速就緒**（Emulator `37.2.13`、`WHPX(10.0.26300)` 可用） | `ANDROID_AVD_HOME=D:\AndroidStudio\avd`；已建置 AVD `Medium_Phone`（`android-37.0`、`google_apis_playstore`、`x86_64`、`2048 MB RAM`）。注意若含原生 C++/NDK 函式庫，除實機 `arm64-v8a` 外，本機模擬器測試需含 `x86_64` |
| C++ NDK / CMake / VS | **尚未安裝**（`D:\AndroidStudio\Sdk` 無 `ndk`、`cmake`） | 若選 **C++20 NDK + SDL2/Raylib** 路線則為必要項目 |
| Godot 4 | **尚未安裝** | 若選 **Godot 4** 路線則為必要項目 |

---

## 二、建立純原生 Android App（無 PWA）之本機必備需求

無論選擇哪條「無 PWA 原生 `.apk`」路線，本機都需先補齊以下開發套件：

### 1. 基礎必備（所有 Android 原生路線共通）
1. **JDK 17 或 JDK 21（若使用 Gradle 8 / AGP 8.x 建議補裝 Eclipse Temurin JDK 21 LTS）**
   - 目前本機為 Oracle JDK `25.0.1` 與 Android Studio `2026.2.2.9` 內建 JBR `25.0.4`（尚未安裝 JDK 17 / 21）。
   - 若要以 CLI（`winget`）安裝獨立 JDK 21：
     ```powershell
     winget install EclipseAdoptium.Temurin.21.JDK
     ```
2. **Android Studio（含 SDK Manager）與 Android Emulator — ✅ 已完成**
   - **Android Studio**：已安裝於 `D:\AndroidStudio\IDE`（版本 `2026.2.2.9`，build `AI-262.10968.63.2622.16840690`）。
   - **Android SDK**（`D:\AndroidStudio\Sdk`）已具備：
     - **Android SDK Platform 35**（Android 15）與 **Platform 37.0**（Android 17）
     - **Android SDK Build-Tools 36.0.0**
     - **Android SDK Platform-Tools 37.0.1**（內含 `adb`，用於模擬器與 USB 真機安裝除錯）
     - **Android Emulator 37.2.13** + **AVD `Medium_Phone`**（`android-37.0` / `google_apis_playstore` / `x86_64`、`WHPX` 硬體加速就緒）
3. **使用者環境變數 — ✅ 已完成設定**：
   - `ANDROID_HOME = D:\AndroidStudio\Sdk`
   - `ANDROID_AVD_HOME = D:\AndroidStudio\avd`
   - `Path` 已加入：`D:\AndroidStudio\Sdk\platform-tools`、`D:\AndroidStudio\Sdk\emulator`

### 2. 依選擇的技術棧額外需要的工具

| 路線選擇 | 技術架構 | 是否含 WebView | 額外需求 |
|---|---|---|---|
| **路線 A（純原生、零重寫引擎風險最快）** | **Kotlin `MainActivity` + `WebViewAssetLoader`**（或 Capacitor `@capacitor/android`）將離線 Vite `dist/` 包進原生 `.apk`（`arm64-v8a`） | 有（離線本機資源載入，**非 PWA**，不靠瀏覽器） | 無額外工具（只需上方 Android SDK + JDK 21 + Node.js） |
| **路線 B1（100% 零 WebView 原生 Kotlin）** | **Kotlin + LibGDX**（或 Jetpack Compose + Canvas/SurfaceView）移植 `src/engine/` | **無（100% 原生）** | 無額外工具（只需 Android Studio + SDK + JDK 21；桌面除錯版也能用同份 JVM 跑） |
| **路線 B2（100% 零 WebView 原生 C++）** | **C++20 + Android NDK (`GameActivity`) + SDL2/SDL3 或 Raylib + Oboe** | **無（100% 原生機器碼）** | 在 Android Studio SDK Manager 的 *SDK Tools* 勾選 **NDK (Side by side)** 與 **CMake**；下載 SDL2 / SDL3 Android 原始碼或 Raylib |
| **路線 B3（跨平台原生引擎）** | **Godot 4（GDScript / C#）** | **無（100% 原生）** | 安裝 Godot 4 (`winget install GodotEngine.GodotEngine`) + Godot Android Export Templates + JDK 17/21 + Android SDK |

> **USB 真機測試需求**：若要在實機安裝 `.apk`，手機需開啟「開發人員選項 → USB 偵錯」，接上電腦後執行 `adb devices` 確認連線即可。

---

## 三、為什麼不能直接「拿 REA 把 2012 年原版 APK 轉成 64-bit」？

1. **原版架構為已停產的 Marmalade SDK**：
   - 原版 APK（`D:\fun\code\REA\com.artofbytes.gravedefence.hd_1.15.2_paid.apk`）核心並非一般 NDK `.so`，而是打包在 `assets/GRave Defense HD.s3e`（專有 ARMv5/32-bit 執行檔），透過 32-bit `lib/armeabi/libhd.so` 執行，且呼叫大量 Marmalade 私有 API（`IwGx`, `IwUI`, `IwSound`, `s3e*`）與失效 SDK（Scoreloop / Flurry / AdWhirl）。
2. **無原廠原始碼與 32-bit 結構偏移問題**：
   - 沒有原始 C++ 專案與 Marmalade SDK 原始碼，無法將 `.s3e` 與 `libhd.so` 直接重新編譯成現代 Android 要求的 `arm64-v8a`（64-bit）；且反組譯結構體中大量固定 32-bit 4-byte 指標偏移無法靠自動 lifter 安全升轉 64-bit。
3. **正確的 Vibe Coding 解法（AI Clean-Room Decompilation & Native Rebuild）**：
   - 使用 **REA MCP**（與 `Ghidra` / `jadx` / `apktool`）將舊版邏輯、公式、精靈動畫表、關卡波次資料完全逆向解包成**乾淨的規格＋標準資產（JSON / PNG）＋可測試純邏輯引擎**，再於現代原生引擎中實作並編譯為正統 `arm64-v8a` `.apk`。

---

## 四、已完成盤點（下一輪可直接使用，勿重做）

所有前期最耗時的逆向工程與資產還原已集中在 `D:\fun\code\GRave Defense Rebuild`：

1. **完整原版 C++ 逆向規格書**：
   - `docs/reverse_engineering_spec.md`（涵蓋 33 FPS / `30ms` 模擬步長、`1x`/`2x` 邏輯、全 18 座砲塔 / 16 個子類別公式、全 29 種怪物 / 7 個特殊行為類別、`AreaTemplate` 隧道免疫、掉落物規則、軍銜計分與生存模式公式）。
2. **結構化遊戲資料與劇情**：
   - `public/data/game_data.json`（18 塔、29 怪、44 張地圖、900 波次、522 條路徑、經濟與難度倍率）。
   - `public/data/story_data.json`（43 張地圖劇情、3 大戰役、10 軍銜名言、46 項成就之中英雙語資料）。
3. **解包並校準完成的圖像資產**：
   - `public/assets/maps/`（90 張地圖背景，含 640×480 雙拼圖）。
   - `public/assets/extracted/common/r_000.png .. r_452.png`（**已從 `rdata/common.bin` 完整切割出的全部 453 張原版 PNG 圖素**，包含子彈、爆炸／火焰／電流特效與路徑箭頭）。
   - `public/assets/sprites/` + `public/assets/sprites/manifest.json`（已根據 `templates.group.bin` 與 `rdata/commondesc.bin` 91 組動畫精確校對過全部 29 種怪物與 18 座砲塔，包含修正後之 `#2 邪惡殭屍`、`#11 科學怪人`、`#17 捕網地雷` 等）。
4. **可參考／直接翻譯的純邏輯模擬引擎**：
   - `src/engine/{types.ts, loader.ts, rng.ts, storage.ts, simulation.ts, rules/sharedRules.ts}`（純 TypeScript、無 DOM 依賴、已通過 `scripts/verify-engine.ts` 全數 11 項回歸驗證）。

---

## 五、實測發現之待補缺口（下一輪實作清單）

在網頁版試玩驗證中，目前與原版相比尚有以下 **4 項視覺／互動功能** 待透過 REA 確認細節並補齊（無論先在 Web 版補齊或直接寫進原生 App 都適用）：

1. **原版子彈精靈貼圖（Bullets / Projectiles）**：
   - 現況：`src/render/BattlefieldRenderer.ts` 目前僅繪製幾何圓點。
   - 來源：`D:\fun\code\REA\_extracted\assets\rdata\commondesc.bin` 中的 `anim[0..33]`（如 `r_092..103`、`r_223..285`、`r_379..397`）皆已解包於 `public/assets/extracted/common/`；需用 REA 反組譯 `TowerTemplate` / `Shot` 確認 18 座塔各自的發射與砲口火光 `animId`。
2. **原版攻擊／狀態／死亡特效（Effects）**：
   - 現況：爆炸、連鎖閃電、雷射、火焰噴射、蜘蛛鎖塔、死亡治療與神風自爆目前以簡單幾何圖形呈現。
   - 來源：`commondesc.bin` 的 `anim[64..90]`（`r_212..262`、`r_352..446`）已有完整序列幀與時長（`ms`），需用 REA 確認觸發對應表並串接精靈序列動畫。
3. **點擊顯示敵人路徑（Click-to-Show Enemy Path）**：
   - 現況：目前僅有全域「戰術路徑疊層」靜態線段開關。
   - 原版機制：於 `GRave_Defense_HD.s3e.bin` `0x073a8c..0x073bc0` 已觀察到會根據 `PathTemplate` 沿路徑點播放 `anim[34]`（`r_398.png` 移動箭頭精靈）。需補上反組譯點擊出怪紅旗／路徑觸發條件並實作動態沿路滑行箭頭指示。
4. **遊戲內暫停選單（In-Game Menu）**：
   - 原版事件：`ButtonPause` / `OnClickPause` → `menu_game`（包含「繼續遊戲」、「重新開始（含防誤觸確認）」、「音效／語言／顯示設定」、「切換戰役地圖」、「圖鑑與軍銜成就」）。
5. **（選配）原版 ADPCM 音效轉檔**：
   - 目前 Web 版使用程式合成音效（`src/audio/soundEngine.ts`）；原版 `resources.dz` 內含 `sound.group.bin`（`CIwSoundDataADPCM`）及 `assets/sound/music/{level_bg, menu_sound}`，若有需要可用 Python 解碼為 `.wav`/`.ogg` 匯入原生專案。

---

## 六、給下一階段 Session 的建議啟動步驟與複製提示詞

### 本機環境現況與剩餘準備事項
1. ✅ **已完成**：**Android Studio**（`D:\AndroidStudio\IDE`）、**Android SDK**（`D:\AndroidStudio\Sdk`，含 Platform `35` / `37.0`、Build-Tools `36.0.0`、Platform-Tools `37.0.1`）、**Android Emulator + `Medium_Phone` AVD**（`D:\AndroidStudio\avd`），以及 `ANDROID_HOME`、`ANDROID_AVD_HOME`、`Path` 環境變數皆已就緒。
2. ⚠️ **視選用架構而定之項目**：
   - 若專案採用 **Gradle 8 / AGP 8.x**，建議先執行 `winget install EclipseAdoptium.Temurin.21.JDK` 安裝 **JDK 21**（或改用支援 JDK 25 之新版 Gradle / AGP）。
   - 若選用 **C++20 NDK** 路線，請於 Android Studio SDK Manager 的 *SDK Tools* 補裝 **NDK (Side by side)** 與 **CMake**（並注意本機 `Medium_Phone` AVD 為 `x86_64`，測試需含 `x86_64`，正式打包發佈則為 `arm64-v8a`）。

### 可直接複製貼給下一個新工作階段（Session）的提示詞範本

> 我們要將 `D:\fun\code\GRave Defense Rebuild` 的 **GRave Defense HD** 做成 **不走 PWA、不依賴瀏覽器的純原生 64-bit (`arm64-v8a`) Android App (`.apk`)**。
>
> 請先閱讀：
> - `D:\fun\code\GRave Defense Rebuild\docs\native_android_rebuild_report.md`
> - `D:\fun\code\GRave Defense Rebuild\docs\reverse_engineering_spec.md`
>
> 本機工作目標（請依序執行）：
> 1. 檢查我本機的 `ANDROID_HOME`、Android Studio / SDK / NDK / JDK 17或21 環境是否就緒。
> 2. 使用 REA MCP 針對 `D:\fun\code\REA\_extracted\GRave_Defense_HD.s3e.bin` 與 `commondesc.bin` 補齊規格：確認 18 座砲塔各自的子彈/砲口 `animId`、所有爆炸/火焰/電擊/鎖塔/治療/死亡特效動畫幀對應表、以及點擊出怪點顯示移動箭頭路徑（`0x073a8c` / `r_398`）與遊戲內選單（`menu_game`）完整規則。
> 3. 採用 **[請於此填入您選擇的架構：例如 Kotlin + LibGDX / C++20 NDK + SDL2 / Kotlin WebViewAssetLoader 離線原生殼]** 建立原生 Android 專案，整合 `public/data/{game_data.json, story_data.json}` 與 `public/assets/` 圖素，實作核心引擎、子彈精靈、特效動畫、點擊顯示路徑與遊戲內選單，並編譯產出 64-bit `.apk`。
