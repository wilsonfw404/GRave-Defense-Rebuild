# GRave Defense HD — Reverse Engineering Specification (ARM32 `1.15.2`)

Source binaries analyzed:
- Primary executable: `D:\fun\code\REA\_extracted\GRave_Defense_HD.s3e.bin` (Marmalade SDK `XE3U` ARM32; `IMAGE_BASE = 0x4a000000`, `FILE_BASE = 0x1ca89`, `va = 0x4a000000 + img_off`, `file_off = 0x1ca89 + img_off`).
- Data templates: `D:\fun\code\REA\_extracted\unpacked_templates\templates\templates.group.bin` & `D:\fun\code\GRave Defense Rebuild\public\data\game_data.json`.

---

## 1. Simulation Loop, Speed, Movement, Waves & Survival

### 1.1 Fixed-Timestep & Speed Multiplier (`World::Update` @ `0x07a7b8`)
- Game speed shift `[World+0x20]`: `0` (`1x`) or `1` (`2x`).
- Elapsed simulation clock `[World+0x24]`: advances by `(dt << speed_shift)` ms (`dt * 1` for `1x`, `dt * 2` for `2x`).
- Fixed tick accumulator `[World+0x38]` (`60 Hz`, `1000/60 ≈ 16.6667 ms`):
  - `steps_base = ((dt * 60 + acc - 1000) / 1000) + 1` (clamped to `1` if `steps_base > 100` or `<= 0`).
  - `steps = steps_base << speed_shift`.
- Per-step execution order (`0x07a8bc..0x07a97c`):
  1. Bonus/World misc & UI update (`0x06a490`)
  2. `Waves::Update` (`0x025554`)
  3. Deferred creep spawns (`0x06f9e0` — Carrier Dragon / Alien Queen / Zombie Santa children)
  4. `Creep::Update` (`0x074068`) — movement, area tunnel check (`0x074414`), Death heal, Queen/Santa periodic spawn, death handling
  5. `World::UpdateTowers` (`0x06f0cc` -> `0x03fd20`)
  6. `FirePatch::Update` (`0x0794b0`)
  7. End-of-tick death queue (`[World+0x74]` / `[World+0x78]`, used by `MoneyTower`), entity cleanup (`0x06bedc`)
  8. Victory / Survival next-cycle check (`0x07a980..0x07a9c0`).

### 1.2 Creep Stats, Movement & Tunnel/Area Rules
- **Difficulty scaling** (`0x00c1dc`, `0x00c220`):
  - **Truncated integer math**:
    - `hp = Math.trunc((template.hp * creeps_hp_pct[diff]) / 100)`
    - `speedScaled = Math.trunc((template.speed_scaled * creeps_speed_pct[diff]) / 100)` where `speed_scaled = Math.trunc(speed * 1000 / 60)`.
  - **Survival scaling** (`0x00bd58..0x00bdd0`) for `survivalCycle = [World+0x170] > 0`:
    - `map.survival_params.unk_bytes[1]` (`[Map+0x15] = 20`) = `+20%` HP per cycle:
      `hp = Math.trunc((hp * (100 + survivalCycle * 20)) / 100)`
    - `map.survival_params.unk_bytes[0]` (`[Map+0x14] = 20`) = `+20%` Cash reward per cycle:
      `reward = Math.trunc((template.reward * (100 + survivalCycle * 20)) / 100)`
- **Path movement** (`Creep::Move` @ `0x00b248..0x00b3a4`):
  - `segProgress += currentSpeedScaled` (60 Hz tick, `1000` fixed units per pixel, where `1000 / 60 = 16.6667` -> scaled speed equals `speed_px_per_sec * 1000 / 60`).
  - Segment length `seg.lenScaled = round(dist * 1000)`. When `segProgress > seg.lenScaled`, advances `segIdx` and subtracts `seg.lenScaled`.
  - When `segIdx >= numSegments`: creep leaks at exit, subtracting **remaining HP** (`creep.hp`) from player lives (`0x06f424`), no cash reward.
- **Net expiration** (`0x00b254..0x00b270`, `0x00b3ac`):
  - When `0 < netExpireMs <= world.elapsedMs`, `creep.layer` is restored to `template.layer` (`2` = `'air'`), and `netExpireMs = 0`.
- **`AreaTemplate` (Tunnels)** (`0x074414..0x0744bc`):
  - Default `creep.areaFlag = 0` (`[Creep+0x88]`). If creep `(x, y)` lies inside any map `Area` rect `[x0, x1, y0, y1]`, `creep.areaFlag = area.flags[0]`? Wait: `0x074464` loads `int` from `[area+0x10]` (`area_layer_threshold = 1` for tunnels in `flags = [-1, 1, 0, 0]`).
  - Whenever `creep.areaFlag >= creep.layer` (`1 >= 1` for ground creeps in tunnel; `1 < 2` for air creeps flying *over* tunnel):
    - Tower targeting (`0x03cf58`) rejects the creep (`areaFlag < creep.layer` required) — **unlocked towers re-target or hold; locked target drops**.
    - Splash / Chain / FirePatch / FreezeBonus / ExplodeBonus / Death Heal (`0x079574`, `0x00aa90`, `0x00438c`) **skip** creeps with `areaFlag > 0`.
    - Active creep abilities (`0x00b3f8`) do not tick while `areaFlag > 0`.
    - Renderer (`0x06e948`) hides ground creeps inside tunnels.

### 1.3 Wave Spawner, Early Wave Call & Survival
- **Cumulative wave timers** (`Wave::Wave` @ `0x066ce8`, `Wave::Update` @ `0x066d24`, `Waves::Init` @ `0x025a14`):
  - Each wave `i` has `nextSpawnTimeMs = baseTimeMs + wave.wave_delay_ms` cumulatively on map start (waves do **NOT** wait for all creeps from prior waves to die; if a wave runs past the next wave's start time, they overlap).
  - Inside a started wave, each expanded creep entry spawns when `world.elapsedMs >= wave.nextSpawnTimeMs`, advancing `nextSpawnTimeMs = world.elapsedMs + wave.creep_interval_ms` (plus per-spawn `delay` if specified).
  - `random_enemy_ids` / `reuse_rolled_flag` (`Wave::Update` @ `0x07d270..0x07d324`): when `reuse_rolled_flag != 0` and `currentCreepIndex > refIdx` (`refIdx = enemy_ids[0]`), reuses `wave.rolledEnemyIds[refIdx]` (the 0-based earlier creep in the same wave); otherwise rolls uniformly from `random_enemy_ids` per spawn.
- **Call Next Wave Early** (`0x068698` -> `0x025280`):
  - Computes `minDelta = min(wave.nextSpawnTimeMs - world.elapsedMs)` across all unstarted waves.
  - Subtracts `minDelta` from every unstarted wave's `nextSpawnTimeMs`.
  - **Grants NO cash bonus**.
- **Survival mode** (`World::Update` @ `0x07a9a0` -> `0x025efc`):
  - When all current waves have finished spawning AND `aliveCreeps == 0` AND mode is Survival:
    - Increments `survivalCycle` (`[World+0x170]`).
    - Generates `tail_wave_window` (`5`) new waves copied from `[max(0, n - 5) .. n - 1]`.
    - Path selection (`survival_params.extra_ids`): if empty, uses wave's `path_ids`; if `len == 1`, forces `extra_ids[0]`; if `len > 1`, picks randomly per creep/wave from `extra_ids`.

---

## 2. Towers: Lifecycle, Targeting & All 16 Subclasses

### 2.1 Build / Upgrade Timer, Lock & Rotation (`Tower::Update` @ `0x03fd20`, `0x03dbc8`)
- **Tower states (`[Tower+0x4c]`)**:
  - `0`: `Active`
  - `1`: `Constructing` (every newly built Lv.1 tower starts in state `1` at `0x03f8b4`)
  - `2`: `Upgrading` (`0x03dc24`, deducts `levels[nextLevel].cost` unless triggered free by `UpgradeBonus`)
  - `4`: `Locked` (Frost Spider / Zputnik on Lv.1)
  - `5`: `MineArmed` (Mine fuse counting down)
- **Construction & Upgrade Duration (`[0x4a1c5f0c] = 3000 ms`)**:
  - At `0x03fd50..0x03fefc`: both `Constructing (1)` and `Upgrading (2)` remain inactive for **`3000 ms`**.
  - On completion (`elapsed - startMs >= 3000`): upgrades increment level (`0x03dfc8`), transition to `Active (0)`, and set `lastFireTimeMs = elapsed - effectiveCooldownMs` so the tower can fire immediately.
- **Boosted Cooldown** (`0x03d790`, `0x03fd6c`):
  - `effectiveCooldown = Math.trunc((baseCooldownMs * 100) / rateBoostPct)` (where `rateBoostPct = 100` unboosted, up to `200` with Lv.5 Booster).
- **Target Locking & Acquisition** (`0x02f034`, `0x03df38`, `0x03cf24`):
  - **Locks onto current target** until it dies, moves out of range, becomes un-targetable by `target_mode` (e.g., Net expired on air enemy), or enters a tunnel (`areaFlag >= layer`).
  - When acquiring a new target, selects the valid creep in range with the **furthest path progress** (`(segmentIndex, segmentProgress)` descending — "First").
  - **Turret turn check** (`0x028388..0x028490`): turret turns smoothly toward target angle; fires once `|angleDiff| <= 0x38` in 4096-circle (`≈ 4.92°`).

### 2.2 Tower Subclasses (All 18 Towers)
Notice: in `game_data.json`, `[TowerTemplate+0x70]` was named `splash_radius`, whereas in C++ it holds **secondary/splash damage** (or fire-rate boost % for `PowerTower`, or bonus cash multiplier for `MoneyTower`). **Actual splash/pierce/bounce radius for Cannon, Rocket, Flamethrower, Frost, Napalm, and Thunderbolt is always `range / 2` (`[Tower+0x20] / 4`)!**

| `type_id` | Class | Towers (`numeric_id`) | Verified C++ Mechanic |
|---|---|---|---|
| `0` | `SimpleTower` (`0x02f464`) | Minigun (1), Vulcan (2), Harpoon (11) | Single-target damage (`damage`). |
| `1` | `RangeTower` (`0x02afa8`) | Tesla coil (6) | Instant AoE shock hitting **all** valid creeps within `range` for `damage` (no turret rotation needed). |
| `2` | `PierceTower` (`0x02a6a4`, `0x02a850`) | Cannon (3) | Primary target takes `damage`; ray-pierce hits **all** valid ground creeps within `range / 2` of tower, in front of turret (`dot > 0`), and within **15 px perpendicular half-width** (`\|perpDist\| <= 15`) for secondary damage (`splash_radius` = `30..35`). |
| `3` | `MoneyTower` (`0x029c14`) | Money Tower (7) | Every `cooldown_ms` (`100 ms`), scans creeps that died this tick (`[World+0x74]`) within `range`; for each dead creep in range, awards `+Math.trunc(creep.reward * Math.trunc(tower.damage * dmgBoostPct / 100) / 100)` cash. **Multiple MoneyTowers stack independently**, and Booster buffs `damage`! |
| `4` | `MineTower` (`0x02931c`) | Mine P1 (0) | Dormant until valid ground creep enters `range`; arms fuse for `extra_params[0] = 1500 ms` (`state = 5`), then detonates dealing `damage` to all valid ground creeps in `range` and **destroys itself** (single-use). |
| `5` | `NetTower` (`0x029f20`) | Net Cannon (5) | Air-only (`targeting = 'air'`); deals `damage` and calls `0x00a59c(creep, 1, extra_params[0])` setting `creep.layer = 'ground'` for `7000 ms` without stopping movement. |
| `6` | `LaserTower` (`0x0231b0`, `0x023450`) | Laser (14) | Sorts valid creeps in range by progress descending, locks up to `extra_params[0]` (`2..5`) targets, deals continuous beam `damage` every `cooldown_ms` (`100`/`80 ms`). |
| `7` | `PowerTower` (`0x02aba4`) | Booster (12) | Passive aura within `range`: grants `dmgBoostPct = 100 + damage` and `rateBoostPct = 100 + splash_radius` (`20..100%`). **Takes MAX across overlapping Boosters (`0x03e8a8`), does NOT stack additively.** Also buffs MoneyTower & Freezer cooldown! |
| `8` | `SplashArcTower` (`0x0307b0`) | Flamethrower (10) | Primary target takes `damage`; splashes all valid ground creeps within **`range / 2` of target** (`0x0307e4` -> `0x0282b8`) for secondary damage (`splash_radius` = `40..50`). |
| `9` | `SplashTargetTower` (`0x031710`) | Rocket launcher (4) | Primary target takes `damage`; splashes all valid creeps (matching `targeting`) within **`range / 2` of target** for secondary damage (`splash_radius` = `30..35`). |
| `10` | `SlowTower` (`0x02f4a4`) | Cryo-cannon (9) | **Single-target only** (inherits `SimpleTower`, no splash); deals `damage` and slows primary target by `extra_params[0]%` (`99%` -> `1%` speed) for `extra_params[1] = 4000 ms` (`extra_params[2] = 100%` proc chance). |
| `11` | `RangeSlowTower` (`0x02adfc`) | Freezer (8) | Every `cooldown_ms` (`200 ms`), applies `extra_params[0]%` (`50/60/75%`) slow for `extra_params[1] = 250 ms` to all valid creeps in `range`. |
| `12` | `SplashTargetSlowTower` (`0x031330`) | Frost cannon (13) | Primary takes `damage` + `extra_params[0]%` (`90%`) slow for `extra_params[1] = 7000 ms`; all valid ground creeps within **`range / 2` of target** take secondary damage (`30..35`) + `90%` slow for `extra_params[2] = 6000 ms`. |
| `13` | `SplashTargetFireTower` (`0x030af4`) | Napalm Cannon (15) | Primary takes `damage` (`600..700`); spawns a **FirePatch** at `(target.x, target.y)` with radius **`range / 2`**, lifetime `extra_params[2] = 4000 ms`, tick interval `extra_params[1] = 40 ms`, dealing `extra_params[0] = 8` damage per tick (`200 DPS`) to ground creeps not in tunnels. |
| `14` | `ChainTower` (`0x005d9c`) | Thunderbolt (16) | Hits primary target for **full `damage`**, then chains up to `extra_params[0]` (`3..7`) total targets by picking nearest unhit valid creep within **`range / 2` (`(range/2)^2`)** of previous target, dealing **full `damage` (NO decay)**. `extra_params[1] = 100 ms` is arc FX stagger. |
| `15` | `MineNetTower` (`0x028ff8`) | Net Mine (17) | Air-only; triggers fuse `extra_params[0] = 500 ms` (`state = 5`), detonates across `range` dealing `damage`, converts hit air creeps to `'ground'` for `extra_params[1] = 7000 ms`, then destroys itself. |

*(Unused in `game_data.json`: case `17` = `MoneyRangeTower` @ `0x0299e4`, which spawns `MoneyBonus` drops inside range.)*

---

## 3. Creep Subclasses (`Creep::OnDeath` @ `0x0094a0`, `Creep::Update` @ `0x00b3ec`)

Note: Slow effects from different sources are stored in a sorted list (`0x00a5d0`); the strongest active slow (`max(slowPct)`) determines speed: `currentSpeed = Math.trunc((speedScaled * (100 - maxSlowPct)) / 100)`.

| `type_id` | C++ Handler | Enemies | Exact C++ Behavior |
|---|---|---|---|
| `0` | `TYPE_SIMPLE` | 22 enemies | Standard path follower. |
| `1` | `TYPE_EXPLODE` | Kamikaze (`ep=[70]`) | **On death** (`0x0095bc`): calls **`Tower::Destroy` (`0x03dcbc`)** on towers within `70 px`. **On Casual (`difficulty == 0`), destroys ONLY the single closest tower; on Normal/Hard/Insane (`difficulty >= 1`), destroys ALL towers within `70 px`.** |
| `2` | `TYPE_LOCK` | Frost Spider (`ep=[70, 6000]`) | **On death** (`0x00961c`): locks all towers within `70 px` (`state = 4`) for `6000 ms`. |
| `4` | `TYPE_HEAL` | Death (`ep=[80, 3000, 45]`) | **Periodic** (`0x009710`, skipped if `areaFlag > 0`): every `3000 ms`, heals allies within `80 px` (excluding creeps with `areaFlag > 0`) by `+45 HP` capped at `maxHp`. |
| `5` | `TYPE_TRANSPORT` | Carrier Dragon (`ep=[600, 9]`) | **On death** (`0x0094e0`): schedules **1** deferred creep (`ep[1] = 9` Hell Zombie) via `0x071a2c` after **`600 ms` (`ep[0]`)** at the parent's exact `(pathId, segIdx, segProgress)`. |
| `6` | `TYPE_SPAWN` | Alien Queen (`[4000, 3000, 84, 21, 22]`), Zombie Santa (`[4000, 3000, 90, 25]`) | **Periodic** (`0x00a050`, skipped if `areaFlag > 0`): every `ep[0] = 4000 ms`, schedules 1 deferred child creep after `ep[1] = 3000 ms`, picking ID uniformly from `ep[3..]` (`[21, 22]` or `[25]`) at parent's `(pathId, segIdx, segProgress)`. |
| `7` | `TYPE_DOWNGRADE` | Zputnik (`ep=[70, 6000]`) | **On death** (`0x00954c`): calls **`Tower::Downgrade` (`0x03e234`)**. **On Casual (`difficulty == 0`), hits ONLY the single closest tower in `70 px`; on Normal+, hits ALL towers in `70 px`.** If `tower.level > 1`, permanently downgrades by `-1` level; if `tower.level == 1`, locks tower (`state = 4`) for `6000 ms`! |

---

## 4. Bonus Drops, `App.props`, Rank Scoring & Assets

### 4.1 Bonus Drop Selection (`0x02560c` called from `0x0747a0`)
When a creep dies (not leaked):
1. Collect all `map.bonus_rules` entries whose `creep_ids` contains `creep.templateId`.
2. Sum `w = rule.frequency_by_difficulty[difficulty]` (`0..3`) into `totalWeight`.
3. Roll `r = rand() % 100` (`0..99`). If `totalWeight > 100`, scale `r = r * Math.trunc(totalWeight / 100)`.
4. Find first cumulative interval containing `r`; if `r >= totalWeight`, no bonus drops.
5. Spawned bonus lasts `rule.time_ms` (`4000`–`5000 ms` uncollected before expiring). If `bonus_id == 5` (`Christmas Present`, `0x004b08`), resolves randomly (`rand() & 3`) to one of `{0: Money, 1: Life, 2: Upgrade, 3: Explode}`.

### 4.2 Bonus Activation Effects (`0x004fe4..0x0054b4`, `0x00435c..0x0043b0`)
- `0` (`TYPE_MONEY`): grants `+rule.value` cash.
- `1` (`TYPE_LIFE`): grants `+rule.value` lives HP.
- `2` (`TYPE_UPGRADE`): upgrades all eligible towers (`level < 5`, not constructing/upgrading/locked/armed) within `rule.value_range` (`60..70 px`) **for free** (`0x03dbc8(tower, 1)`), starting the 3000 ms upgrade timer.
- `3` (`TYPE_EXPLODE`): hits **ground creeps only** (`layer == 'ground'`, `areaFlag <= 0`) within `rule.value_range` (`60..90 px`), dealing `rule.value` (`10000`) lethal damage (`0x00437c`).
- `4` (`TYPE_FREEZE`): slows all visible creeps within `rule.value_range` (`100 px`) by `(100 - rule.value)%` (`0x004364`, `value = 50` -> `50%` slow, `value = 0` -> wait `100%` freeze!) for `rule.action_time_ms` ms.

### 4.3 `App.props[7..8]`, `RankTemplate` & Asset Mapping
- **`App.props` (`0x075b48..0x075bb4`)**: loaded from `propsdata.bin` (persistent IAP/profile perks, default `0`). `props[8]` (`[app+0x108]+0x10`) adds `+Math.trunc(starting_cash * pct / 100)` cash; `props[7]` (`[app+0x108]+0x0e`) adds `+Math.trunc(starting_lives * pct / 100)` lives.
- **`RankTemplate` (`0x0334d0`, `0x039bd0`, `0x001188`)**: Player Rank (`Not ranked` 0 .. `Marshal` 1300) is determined strictly by total accumulated **Achievement points** (`AchievTemplate` campaign/survival points summed into `[profile+0xb8]`), NOT per-match kill/life score! Note: `RankUI` shows thresholds `[0, 20, 50, 100, 200, 400, 600, 800, 1000, 1300]`.
- **Sprite / Sound Assets**:
  - Sprites in `public/assets/sprites/manifest.json` map 1:1 to `slot.png`, 18 towers (`turrets` & `icons`), 29 mutants (walk frames + view names matching `templates.group.bin`), 6 bonus icons, 2 flags, and `mine_orb.png`.
  - Tower sound names embedded in `templates.group.bin`: `shot`, `shot_big`, `double_shot`, `rocket`, `arrow`, `faza2`, `money`, `cold_tower`, `creo`, `hot_gun`, `snow`, `napalm`, `explosion`.

---

## 5. Summary of Discrepancies Fixed in Phase 2 (`src/engine/simulation.ts`)
1. **Added 3000 ms construction & upgrade timer (`state = Constructing / Upgrading`)** with immediate fire readiness upon completion + `UpgradeBonus` free upgrade support.
2. **Tower Targeting**: Implemented target-locking + tunnel exclusion (`areaFlag >= layer`) + Booster cooldown acceleration (`Math.trunc(cd * 100 / rateBoostPct)`), taking MAX across overlapping Boosters instead of additive/unboosted cooldown.
3. **Tower Subclasses Fixed**:
   - `PierceTower` (Cannon): ray pierce (`range / 2` from tower, `dot > 0`, `|perpDist| <= 15`, `splash_radius` secondary dmg).
   - `SplashTarget*` & `SplashArcTower`: exact `range / 2` splash radius around target using `splash_radius` as secondary damage.
   - `SlowTower` (Cryo-cannon): single-target `99%` slow `4000 ms` (no splash slow).
   - `SplashTargetFireTower` (Napalm): persistent `FirePatch` (`range / 2`, `4000 ms`, `40 ms` ticks, `8` dmg/tick).
   - `NetTower` / `MineNetTower`: switches air creep `layer` to `'ground'` for `7000 ms` without stopping movement.
   - `MineTower` / `MineNetTower`: armed fuse (`1500 ms` / `500 ms`), single-use self-destruct.
   - `MoneyTower`: per-kill-in-range stacking cash aura boosted by `PowerTower`.
   - `ChainTower` (Thunderbolt): `range / 2` bounce radius, nearest unhit, no damage decay.
   - `LaserTower`: simultaneous multi-target beams (`2..5`) sorted by path progress.
4. **Creep Subclasses & Areas**:
   - `Kamikaze` destroys towers in `70 px` (closest 1 on Casual, all on Normal+).
   - `Frost Spider` locks on death (`70 px`, `6000 ms`); `Zputnik` downgrades (or locks Lv.1) on death (closest 1 on Casual, all on Normal+).
   - `Carrier Dragon` schedules 1 `Hell Zombie` (`id=9`) after `600 ms`; `Alien Queen` / `Zombie Santa` schedule 1 child after `3000 ms` every `4000 ms`.
   - `AreaTemplate` tunnels hide & protect ground creeps (`areaFlag >= layer`).
5. **Waves, Early Call & Survival**:
   - Cumulative wave timing, early-wave shift with `0` cash bonus, Survival endless loop (`tail_wave_window = 5`, `+20%` HP & reward per cycle, `extra_ids` path selection).
6. **Bonuses**: Weighted random roll (`rand() % 100`), `Christmas Present` `{0..3}`, `TYPE_EXPLODE` ground-only & tunnel-respecting, `TYPE_FREEZE` `(100 - value)%`, `TYPE_UPGRADE` free 3s upgrade.
