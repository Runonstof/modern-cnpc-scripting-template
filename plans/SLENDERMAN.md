# Orchestrator Execution Plan: *Slender — The Eight Pages* (Minecraft 1.20.1 + CustomNPCs)

> **Target Reader**: Autonomous Orchestrator Agent (with self-spawned Subagents)
> **Recommended Orchestrator Model & Effort**: **Gemini 4 Carbon — High Effort** (`gemini-4-carbon-high`, Effort `1.00` / High, running in Cursor **Agent** mode)
> **Objective**: Transform the current empty void world (`saves/Slenderman`, containing only a small stone starting platform) into a complete, atmospheric, terrifying, and replayable remake of ***Slender: The Eight Pages*** inside Minecraft `1.20.1` (Forge) using CustomNPCs, `Load My Resources`, and curated `1.20.1` Forge ambience mods — **entirely autonomously and self-verified, without asking the user to restart Minecraft, enable scripts, or manually test.**

---

## 1. Environment, Paths & Critical Platform Facts

Read these exact paths and pre-verified technical constraints before taking any action:

- **MultiMC Executable**: `D:\Programs\MultiMC\MultiMC.exe`
- **MultiMC Instance Name**: `"1.20.12"`
  - **CRITICAL VERSION NOTE**: The folder is named `1.20.12` **only** because the instance name `1.20.1` was already taken. The actual game version is **Minecraft `1.20.1`** running **Forge `47.4.0`** (MCP `20230612.114412`, Java `22.0.1`). Whenever downloading mods, **filter strictly on `Minecraft 1.20.1` + `Forge`**.
- **Minecraft Instance Root (`.minecraft`)**: `D:\Programs\MultiMC\instances\1.20.12\.minecraft`
- **Mods Folder**: `D:\Programs\MultiMC\instances\1.20.12\.minecraft\mods`
- **Client Resources Folder (`Load My Resources`)**: `D:\Programs\MultiMC\instances\1.20.12\.minecraft\resources`
  - Create this folder if absent. `Load My Resources` (`LMRPackResources` extending `PathPackResources`) resolves client assets at:
    `D:\Programs\MultiMC\instances\1.20.12\.minecraft\resources\assets\<namespace>\<path>`
    *(e.g., `resources\assets\slenderman\textures\entity\slenderman.png`, `resources\assets\slenderman\sounds.json`, `resources\assets\slenderman\sounds\*.ogg`)*.
- **World Save Folder**: `D:\Programs\MultiMC\instances\1.20.12\.minecraft\saves\Slenderman`
  - **Starting World Assumption**: Assume the world is **The Void** containing **only a small stone platform** around `(8, -61, 8)` (player standing at `y = -60`). You must plan and construct the entire playable world, terrain, forest, boundaries, and landmarks from scratch.
- **CustomNPCs Scripts Workspace** *(run all `npm` and `node bin/...` commands from here)*:
  `D:\Programs\MultiMC\instances\1.20.12\.minecraft\saves\Slenderman\customnpcs\scripts`
- **World Launch Script**:
  `D:\Programs\MultiMC\instances\1.20.12\.minecraft\saves\Slenderman\customnpcs\scripts\bin\start-world.bat`
  *(Executes `D:\Programs\MultiMC\MultiMC.exe -l "1.20.12" -w "Slenderman"` to boot directly into the `Slenderman` singleplayer world.)*
- **Agent Scratchpad Folder (`.agent/`)**:
  `D:\Programs\MultiMC\instances\1.20.12\.minecraft\saves\Slenderman\customnpcs\scripts\.agent`
  *(Already gitignored via `.agent/.gitignore`. Store ALL progress trackers, spatial blueprints, NPC UUIDs, landmark coordinate registries, temporary `/js` probe scripts, and asset generator scripts here — never in `bin/` or tracked root folders.)*
- **Local Vanilla Client Assets Jar** *(for extracting exact 1.20.1 Enderman UV templates)*:
  `D:\Programs\MultiMC\libraries\net\minecraft\client\1.20.1-20230612.114412\client-1.20.1-20230612.114412-extra.jar`
  *(Contains `assets/minecraft/textures/entity/enderman/enderman.png` and `assets/minecraft/textures/entity/enderman/enderman_eyes.png`.)*

### Pre-Discovered Instance Traps (Must Fix in Phase 1)

1. **`Load My Resources` JAR Version Mismatch**:
   - Currently in `.minecraft\mods\` is `loadmyresources_forge_1.0.4_MC_1.19.3.jar` (built for MC `1.19.3`, calling a 5-arg `Pack$Info` constructor removed in `1.20.1`).
   - **Action**: Delete `loadmyresources_forge_1.0.4_MC_1.19.3.jar` and download the **MC `1.20.1` Forge** build of `Load My Resources` (plus `Konkrete` for `1.20.1` Forge if listed as a dependency on Modrinth) into `.minecraft\mods\`. Verify `[LOAD MY RESOURCES]` registration in `.minecraft\logs\latest.log` on launch.
2. **Singleplayer Background Pause (`options.txt`)**:
   - `.minecraft\options.txt` currently has `pauseOnLostFocus:true` and `renderClouds:"true"`.
   - **Action**: While Minecraft is closed, set `pauseOnLostFocus:false` (critical so the integrated server never pauses while running unfocused in the background!) and `renderClouds:"false"` (so vanilla white clouds never float through dark trees or break void-world immersion), and set `darknessEffectScale:1.0` and moody `gamma` (`0.2`–`0.35`).
3. **Leftover Template Scripts in `player_scripts.json` & `forge_scripts.json`**:
   - `customnpcs/scripts/player_scripts.json` currently loads leftover template scripts including **`players/godmode.js`** (which cancels all player damage!), `players/magma-staff.js`, and `players/pickup-staff.js`, and `forge_scripts.json` loads `forge/villager-trade.js`.
   - **Action**: Remove those leftover entries from `player_scripts.json` and `forge_scripts.json` while **keeping `debug/ai-integration.js` and `players/script-manager.js`**, and add your new Slenderman player script (`players/slender-game.js`).
4. **PowerShell, HTTP Timeout & Audio Encoding Constraints**:
   - **Shell**: Windows PowerShell may reject `&&` in older shell sessions; chain commands cleanly or run separate steps.
   - **`execute.js` Timeout**: `bin/execute.js` enforces `REQUEST_TIMEOUT_MS = 15000` (15 seconds). Any world-building `/js` script **must** execute in chunked batches (`<= 5` seconds per invocation) so HTTP requests never time out.
   - **Ogg Vorbis Audio**: Minecraft strictly requires **Ogg Vorbis (`.ogg`)** sound files (`Mono` 1-channel for positional 3D attenuation; `.wav`/`.mp3` will fail). `ffmpeg` is not pre-installed globally on `PATH` — install `ffmpeg-static` inside `.agent/` (or download a standalone `ffmpeg.exe` into `.agent/tools/`) to encode synthesized/processed audio into valid mono `.ogg` files.
   - **Project Conventions**: Follow `customnpcs/scripts/AGENTS.md`, `CAVEATS.md`, and `KNOWN_RECIPES.md` at all times (use `node bin/get-class-info.js`, `node bin/mcp.js` with Searge comments above every obfuscated call, targeted `npm run build -- <entry>`, `node bin/execute.js reload`, and `npc.reset()`).

---

## 2. Orchestrator Protocol, Progress Tracking & Subagent Architecture

### 2.1 Core Orchestrator Responsibilities

You are the **Orchestrator Agent**. You must **not** write massive world-generation scripts, pixel-art encoders, audio synthesizers, and 1,000-line gameplay systems monolithically in your own context. Instead, you **must spawn specialized Subagents** to perform concrete engineering, asset creation, world building, NPC scripting, and QA tasks.

As Orchestrator, you directly own:
1. **Master Progress & State Registry** in `customnpcs/scripts/.agent/`:
   - `.agent/PROGRESS.md`: Live checklist of phases, active/completed subagents, decisions, resolved issues, and verification gate timestamps. Update this immediately before and after every phase.
   - `.agent/state.json`: Canonical JSON registry storing world bounds, spawn coordinates, all 10 landmark definitions & exact page-anchor coordinates, Slenderman clone tab/name & live entity UUID, installed mod filenames, asset resource IDs, and verification pass/fail statuses.
2. **Exclusive Process & Reload Serialization**:
   - Never allow two subagents to restart Minecraft, edit `player_scripts.json`, or run `node bin/execute.js reload` simultaneously. Coordinate Minecraft launches/restarts between subagent waves.
3. **Independent Verification Gates**:
   - Never blindly trust a subagent's summary. After each subagent finishes, verify its file outputs, build logs, `logs/latest.log`, `npclogs`, or live in-world state before advancing.

### 2.2 Subagent Types & Gemini 4 Model Selection Policy

When spawning subagents via Cursor's `Task` tool, explicitly set both `subagent_type` and `model` according to task complexity:

1. **Cursor `subagent_type` Selection**:
   - **`generalPurpose`**: **Mandatory for all implementation, asset-generation, world-building, NPC/script engineering, and in-game QA subagents (`Subagent 1` through `Subagent 7`)**, because they require file editing (`Write`/`StrReplace`) and `Shell` access (`npm`, `node bin/execute.js`, `node bin/mcp.js`, Modrinth downloads).
   - **`explore`** *(specify thoroughness `"quick"` or `"medium"`)*: Use **only** for fast, read-only codebase or API documentation reconnaissance when needed.

2. **Gemini 4 Tiered Model Policy** *(verify against `<available_subagent_models>` in your session prompt before calling `Task`)*:
   - **Flagship Deep-Reasoning Tier — Gemini 4 Carbon (High)** (`model: "gemini-4-carbon-high"`):
     Use for **high-complexity architectural design, 3D vector/LOS stalking math, tricky CustomNPCs NBT/clone/thread synchronization, multi-script game loop integration, and adversarial root-cause QA**.
   - **Fast Concrete Workhorse (Flash-Class Tier) — Gemini 4 Neon (High)** (`model: "gemini-4-neon-high"`):
     Use for **well-scoped concrete engineering and heavy throughput work** once the spec/blueprint exists — mod REST downloads & config edits, procedural PNG pixel-art + Ogg Vorbis audio synthesis scripts, batched terrain/forest generation, and building the 10 voxel landmarks.
   - **Ultra-Fast Lightweight Tier (Flash-Lite Class) — Gemini 4 Hydrogen (High)** (`model: "gemini-4-hydrogen-high"`):
     Use for **quick read-only `explore` lookups, log checks, or simple repetitive batch runners** that follow an already-written script.

| Role / Subagent | `subagent_type` | Recommended Gemini 4 Model | `Task` `model` Slug | Why This Tier |
| :--- | :--- | :--- | :--- | :--- |
| **Orchestrator (Parent Agent)** | *(Main Session)* | **Gemini 4 Carbon (High Effort)** | `gemini-4-carbon-high` | Multi-wave state tracking, lifecycle arbitration, cross-system debugging & QA gating |
| **Subagent 1: Mod & Config Bootstrapper** | `generalPurpose` | **Gemini 4 Neon (High)** *(Flash tier)* | `gemini-4-neon-high` | Concrete Modrinth API queries, jar downloads, `options.txt` & JSON cleanup |
| **Subagent 2: Assets & Horror Audio Producer** | `generalPurpose` | **Gemini 4 Neon (High)** *(Flash tier)* | `gemini-4-neon-high` | Concrete Node scripts generating `64x32` skins, 8 page PNGs/JSONs & mono `.ogg` audio |
| **Subagent 3A: Spatial World Planner** | `generalPurpose` | **Gemini 4 Carbon (High)** | `gemini-4-carbon-high` | Spatial geometry, sightline planning, non-overlapping footprints & valid anchor design |
| **Subagent 3B: Terrain & Forest Builder** | `generalPurpose` | **Gemini 4 Neon (High)** *(or Hydrogen)* | `gemini-4-neon-high` | High-throughput batched `<5s` `/js` execution of the pre-designed `.agent/map-plan.json` |
| **Subagent 4: 10 Landmarks Builder** | `generalPurpose` | **Gemini 4 Neon (High)** *(Flash tier)* | `gemini-4-neon-high` | Concrete voxel structure scripting & page-anchor placement from blueprint |
| **Subagent 5: Slenderman NPC & Stalking AI** | `generalPurpose` | **Gemini 4 Carbon (High)** | `gemini-4-carbon-high` | Hardest logic: `CAVEATS.md` NBT/clones, `fast-tick` concurrency, 3D frustum/LOS & AI math |
| **Subagent 6: Game Director, Pages, Light & UI** | `generalPurpose` | **Gemini 4 Carbon (High)** | `gemini-4-carbon-high` | Multi-script state machine, zero-orphan raycast `minecraft:light`, CustomGUI & audio tiers |
| **Subagent 7: Autonomous 10-Gate QA Runner** | `generalPurpose` | **Gemini 4 Carbon (High)** | `gemini-4-carbon-high` | End-to-end simulation, log/NBT error diagnosis, edge-case verification & clean handoff |
| **Ad-hoc Docs / API Recon (Optional)** | `explore` | **Gemini 4 Hydrogen (High)** *(Flash-Lite)* | `gemini-4-hydrogen-high` | Fast, low-cost read-only lookups |

### 2.3 Subagent Roster & Execution Wave Graph

Spawn subagents in the following structured waves (parallelizing independent offline work in Wave 1 via simultaneous `Task` tool calls in a single turn, then sequencing/coordinating in-world waves):

- **Wave 1 — Parallel Foundation & Offline Production** *(run simultaneously while Minecraft is stopped)*:
  1. **`Subagent 1: Environment & Ambience Mod Bootstrapper`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-neon-high"`
     - Audits `.minecraft\mods\`, replaces the `1.19.3` `Load My Resources` jar with the `1.20.1` Forge release (+ `Konkrete` if needed), queries Modrinth API for `1.20.1` Forge ambience/building mods (see Section 4.2), downloads verified `.jar`s + required dependencies, tunes `.minecraft\options.txt`, and cleans leftover template scripts in `player_scripts.json` / `forge_scripts.json`.
  2. **`Subagent 2: Custom Assets & Horror Soundscape Producer`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-neon-high"`
     - Builds `D:\Programs\MultiMC\instances\1.20.12\.minecraft\resources\assets\...`: extracts `1.20.1` `enderman.png` into `.agent/`, paints the custom Slenderman Enderman-UV texture, generates the transparent `enderman_eyes.png` override, creates 8 unique hand-drawn page textures + JSON models, creates HUD/static/jumpscare textures, synthesizes/encodes all mono `.ogg` horror sounds + `sounds.json`, and writes `.agent/assets-manifest.json`.
  3. **`Subagent 3A: Spatial World Planner`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-carbon-high"`
     - Designs the full `200 x 200` **Oakside Park** spatial layout in `.agent/map-plan.json` (terrain elevation noise parameters, enclosed perimeter fence/cliffs, Spawn Gate, interconnected footpath graph, tree exclusion zones, and exact footprints + page-anchor coordinates/facings for all **10 iconic landmarks**).

- **Orchestrator Gate 1 — First Autonomous Boot & Environment Verification**:
  - Launch Minecraft via `bin\start-world.bat` (background), poll `node bin/execute.js js "player.getName()"` until online, inspect `.minecraft\logs\latest.log` to verify all mods + `Load My Resources` + `sounds.json` + textures loaded cleanly with zero crashes or missing-resource errors, and lock horror gamerules & midnight time.

- **Wave 2 — World & Landmark Construction in the Void**:
  4. **`Subagent 3B: Terrain, Perimeter & Horror Forest Builder`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-neon-high"`
     - Reads `.agent/map-plan.json`, writes batched builder scripts under `.agent/build-terrain-*.js`, and constructs the `200 x 200` island foundation over the void, organic rolling forest floor, impassable chain-link + cliff + outer-treeline boundary, winding dirt/gravel footpaths, Park Entrance Gate, and ~400 tall bare-trunk horror trees (`13–22` blocks tall with high canopies blocking sky light while keeping ground sightlines open).
  5. **`Subagent 4: Iconic Landmarks & Page-Anchor Builder`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-neon-high"`
     - Constructs all **10 distinct Oakside Park landmarks** at their planned coordinates, verifies physical walkability, doorways, interior lighting/darkness, and exact backing blocks for every landmark's candidate Page Anchor, and outputs both `.agent/landmarks.json` and `src/lib/slender-config.js`.

- **Wave 3 — Slenderman CustomNPC, AI & Complete Game Loop**:
  6. **`Subagent 5: Slenderman CustomNPC, Cloner & Stalking AI Engineer`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-carbon-high"`
     - Spawns and configures the Slenderman `ICustomNpc` (`minecraft:enderman` model, `slenderman:textures/entity/slenderman.png` skin, silent voice lines, immunities, hidden nametag), applies `CAVEATS.md` NBT + `reset()` + model refresh rules, stores and verifies `"Slenderman"` in **MC Cloner** (`tab 1`), records UUID/metadata in `.agent/slenderman-npc.json`, and implements `src/npcs/slenderman.js` + `src/lib/slender-ai.js`.
  7. **`Subagent 6: Game Director, 8 Pages, Flashlight, Stamina & UI Engineer`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-carbon-high"`
     - Implements `src/lib/slender-state.js`, `src/players/slender-game.js`, `src/blocks/slender-page.js`, and `src/items/flashlight.js` (8-of-10 page randomization & right-click collection, raycast `minecraft:light` flashlight + battery + proximity flicker, finite sprint stamina + panting audio, 4-stage escalating ambient soundtrack, static HUD/camera-lock jumpscare GUI, Start/Game-Over/Victory menus, and debug commands).
     - Builds touched entries, wires `player_scripts.json`, reloads via `node bin/execute.js reload`, and resets live Slenderman NPC.

- **Wave 4 — Autonomous End-to-End QA & Final Polish**:
  8. **`Subagent 7: Autonomous QA & Self-Verification Runner`** — `subagent_type: "generalPurpose"`, `model: "gemini-4-carbon-high"`
     - Executes the full 10-Gate Verification Suite (Section 8) via `node bin/execute.js` and `npclogs`, fixes any discovered edge cases (or reports back to Orchestrator for targeted subagent fixes), runs a complete simulated round (`0/8` -> `8/8` + jumpscare test + clean reset), and leaves the world saved at the Park Entrance ready for the human player.

---

## 3. How the Game Works (*Slender: The Eight Pages* Mechanics)

### 3.1 Match Flow & Game States

Manage global game state cleanly in `src/lib/slender-state.js` (persisting critical flags/UUIDs in `world.storeddata` and high-frequency runtime objects in `world.tempdata`):

1. **`LOBBY / READY`**:
   - Player stands at the **South Park Entrance Gate** in **Adventure Mode (`gamemode 2`)** with full health (`20`), hunger set for controlled stamina (`18`), empty clean inventory except **Slot 0: Flashlight** (plus a `[Start Game]` prompt item or automatic atmospheric CustomGUI on login/right-click of the Entrance Gate sign).
   - Slenderman is hidden/parked out of sight (either in a sealed bedrock holding chamber far below spawn at `(0, -63, 0)` with `display.setVisible(1)` or spawned fresh from MC Cloner `tab 1, "Slenderman"` on match start).
2. **`INTRO` (`0/8 Pages`)**:
   - Clear any leftover pages from prior rounds. Randomly select **8 out of the 10 landmarks** (Fisher-Yates shuffle) and place unique Pages `1..8` on their anchor walls/trunks.
   - Reset `pagesCollected = 0`, `staticLevel = 0.0`, `battery = 1.0`, `stamina = 1.0`.
   - Play gate-latch clank sound, display minimalist title/overlay: **`Collect all 8 pages`** (subtitle: *Right-click or press F to toggle Flashlight*).
3. **`HUNTING` (`1/8` through `7/8 Pages`)**:
   - Player explores the pitch-black forest and landmarks using the Flashlight and limited Sprint stamina.
   - Each page collected plays `slenderman:page_pickup`, removes that page from the world, displays **`Pages: X / 8`**, advances the ominous background audio stage, and tightens Slenderman's stalking distance, teleport frequency, unseen creep speed, and static lethality.
4. **`EIGHTH_PAGE_SILENCE` -> `VICTORY` (`8/8 Pages`)**:
   - True to the original *Slender: The Eight Pages*: the instant Page `8/8` is collected, **all ambient drones and wind cut to dead silence**!
   - After `4–5` tense seconds of silence while the player walks in the dark, Slenderman executes a scripted final static capture directly in front of the player, fading from white static into the **Victory Screen (`8 / 8 Pages Collected — You Survived Oakside Park`)** with stats (time elapsed, lowest sanity/closest call) and a **`[Play Again]`** button.
5. **`CAUGHT / JUMPSCARE_DEFEAT`**:
   - Triggered whenever `staticLevel >= 1.0` or Slenderman closes within fatal grab range (`< 2.0` blocks).
   - Executes a `1.5s` camera-locked turn-around jumpscare onto Slenderman's faceless head accompanied by `slenderman:jumpscare` full-blast static and flashing jumpscare overlay GUI, followed by the **Game Over Screen (`Pages Collected: X / 8`)** with **`[Try Again]`**.
   - Clicking `[Try Again]` or `[Play Again]` cleanly resets all entities, removes temporary `minecraft:light` blocks, reshuffles 8 new pages across the 10 landmarks, resets player stats/inventory/position to the Entrance Gate, and starts a fresh night with zero manual cleanup.

### 3.2 The Eight Pages (Placement, Rendering & Interaction)

- **Landmarks > Pages (`8 of 10`)**: Never hardcode the exact same 8 spots every game. Having 10 landmarks with 8 active pages per match forces genuine dread-filled searching inside landmarks (like checking the Bathroom stalls) without knowing in advance if a page is there.
- **Visual & Physical Representation**:
  - Place a CustomNPCs **Scripted Block (`customnpcs:npcscripted`)** at the landmark's anchor coordinate (the air block immediately in front of a solid tree trunk, tiled wall, concrete pillar, or silo wall):
    - Attach block script `blocks/slender-page.js`.
    - Configure `setIsPassible(true)`, `setHardness(-1)`, `setResistance(-1)`, `setLight(2)` (a barely-perceptible ghostly glint `level=2` so a sweeping flashlight catches the white paper against dark bark/stone without illuminating the room).
    - Render the unique creepy hand-scrawled page artwork (`slenderman:page_1` .. `slenderman:page_8`) flush against the wall using either `IBlockScripted.setModel(...)` + `setScale(...)` + `setRotation(...)` **or** a paired `minecraft:item_display` entity (`Fixed` display context, scaled to `~0.65 x 0.80 x 0.02` flush `0.02` blocks off the wall face, tagged `slender_page_display` so reset always cleans all displays).
- **8 Distinct Page Designs**:
  1. Stick-figure Slenderman towering among vertical tree lines (`"FOLLOWS"`)
  2. Frantic scratched `"NO NO NO NO NO NO"` circling a blank oval face
  3. `"DON'T LOOK... OR IT TAKES YOU"` with crossed-out eyes
  4. `"LEAVE ME ALONE"` in jagged charcoal strokes
  5. `"HELP ME"` surrounded by tall dark pines
  6. `"CAN'T RUN"` with tangled tendrils reaching from a suit silhouette
  7. `"ALWAYS WATCHES — NO EYES"` with hollow sockets
  8. Chaotic spiral scribble & tall figure outside a schematic forest fence
- **Collection**: Right-clicking the page block (or right-clicking while looking directly at a page within `3.5` blocks via `PlayerEvent.InteractEvent` fallback so thin hitboxes are effortless to click!) collects it immediately, prevents duplicate triggers, updates `pagesCollected`, and optionally places a lore-viewable Page item into hotbar slot `8` (showing collected count stack `1..8`).

### 3.3 Flashlight Beam, Battery & Interference

- **Item**: Custom scripted item (`src/items/flashlight.js`) in hotbar Slot `0` using custom texture `slenderman:item/flashlight`. Toggled via right-click (`interact`) or pressing `F` (`keyPressed` key code check in `src/players/slender-game.js`), playing `slenderman:flashlight_click`.
- **Real Directional Beam (`minecraft:light` Raycast)**:
  - Vanilla torches illuminate feet radially; a real horror flashlight illuminates **what you point at** down a dark corridor!
  - In a `50ms` `fast-tick.js` job while the flashlight is `ON`:
    - Raycast `8–14` blocks along the player's look vector (`rayTraceBlock` + step-back `1` block toward player eye into an `isAir()` cell, plus an optional secondary dim mid-beam cell if needed).
    - Place `minecraft:light` (`level = 13` normally, `level = 8` on low battery, `level = 0..5` erratic during Slenderman interference!).
    - **Mandatory Cleanup Invariant**: Store exact coordinates of active temporary `minecraft:light` block(s) in `world.tempdata` AND `world.storeddata`. On every beam move, toggle off, round reset, script `init`, or logout, verify the block at the previous coordinate is `minecraft:light` and replace it with `minecraft:air` so orphan invisible lights **never** pollute the map.
- **Battery & Flicker**:
  - ~`540` seconds (`9` minutes) total active battery life (forces players to click the flashlight off briefly when orienting or conserved late-game).
  - Below `15%` battery: periodic brief blink flickers. At `0%`: beam clicks off permanently for the rest of the round.
  - Whenever Slenderman teleports within `18` blocks or `staticLevel > 0.35`: trigger short `100–250ms` electromagnetic flashlight flickers!

### 3.4 Finite Sprint, Stamina & Exhaustion

- Track `stamina` (`0.0 .. 1.0`) every `100ms`:
  - Sprinting (`player.isSprinting()`) drains stamina (`~0.11 / sec`, draining fully in ~`9` seconds of continuous sprinting).
  - Walking drains `0`; standing still regenerates slightly faster (`~0.09 / sec`) than walking (`~0.055 / sec`).
  - Maximum stamina ceiling subtly drops from `1.0` down to `0.75` at `6–7` pages as panic sets in.
- **Enforcement**:
  - Set `/gamerule naturalRegeneration false` so hunger never heals or fluctuates randomly.
  - When `stamina <= 0.05` (exhausted), set `player.setHunger(6)` (vanilla Minecraft cleanly disables sprinting at `<= 6` food shanks!) and lock sprint re-entry until `stamina >= 0.25`, playing subtle `slenderman:breathing` heavy-panting audio while winded. When `stamina >= 0.25`, restore `player.setHunger(18)`.

---

## 4. Ambience, Mod Installation Strategy & Custom Resources

### 4.1 World Ambience & Gamerules

Lock the world into perpetual, oppressive midnight horror immediately in Phase 1 and enforce on `init`:
- `time set 18000` (dead overhead midnight) + `gamerule doDaylightCycle false`
- `weather clear` + `gamerule doWeatherCycle false`
- `gamerule doMobSpawning false`, `doPatrolSpawning false`, `doTraderSpawning false`, `doInsomnia false`, `mobGriefing false`
- `gamerule naturalRegeneration false`, `keepInventory true`, `showDeathMessages false`, `sendCommandFeedback false`, `commandBlockOutput false`, `announceAdvancements false`
- Despawn/kill all non-CustomNPC vanilla mobs (`slime`, `bat`, stray drops) across loaded chunks.

### 4.2 Allowed Mod Installations (Minecraft `1.20.1` + `Forge` ONLY)

You **may and should install Forge `1.20.1` mods** into `D:\Programs\MultiMC\instances\1.20.12\.minecraft\mods` to achieve genuine pitch-black forest horror, dense close fog, acoustic reverb, and fast world-building!

**Mod Discovery & Verification Rules**:
1. Query the official **Modrinth v2 API** (no auth required) filtering strictly on `loaders=["forge"]` and `game_versions=["1.20.1"]`:
   `https://api.modrinth.com/v2/project/<slug-or-id>/version?loaders=%5B%22forge%22%5D&game_versions=%5B%221.20.1%22%5D`
2. Inspect `dependencies` (`dependency_type === "required"`) on the chosen version JSON and download every required library mod (also filtered to `1.20.1` + `forge`).
3. Recommended mod candidates to evaluate & install:
   - **Mandatory Fix**: `Load My Resources` (`load-my-resources`, `1.20.1` Forge) + `Konkrete` (`konkrete`, `1.20.1` Forge) — replaces broken `loadmyresources_forge_1.0.4_MC_1.19.3.jar`.
   - **True Pitch-Black Night**: `True Darkness` Forge port / `Total Darkness` / `Hardcore Darkness` (any verified `1.20.1` Forge darkness mod on Modrinth so unlit `light=0` forest floor is genuinely black rather than vanilla bright blue-grey). Configure its `.toml`/`.json` config in `.minecraft\config\` so moonless/midnight `0` block-light is near-black while block-light (`minecraft:light` flashlight beam!) cuts cleanly through the dark!
   - **Dense Black Night Fog**: `Fog Overrides` or `Fog Looks Good Now` (`1.20.1` Forge) — configure overworld/night fog color to pitch-black (`#030406`) and pull fog end distance in (`~28–38` blocks) so distant tree trunks silhouette into darkness and completely hide park borders. *(Fallback/Complement: `minecraft:darkness` potion effect pulses + reduced render/fog distance.)*
   - **Horror Acoustics**: `Sound Physics Remastered` (`sound-physics-remastered`, `1.20.1` Forge) — gives footsteps and stings eerie echo/reverb inside the tiled Bathroom Complex and Concrete Tunnel, and muffles sound through walls!
   - **Fast World Construction (Optional)**: `WorldEdit` (`worldedit`, `1.20.1` Forge) — optional accelerator for terrain/brushes alongside CustomNPCs `/js` batch builders.
4. **Crash Safety Rule**: After placing jars in `.minecraft\mods\`, boot via `bin\start-world.bat` and verify `.minecraft\logs\latest.log`. If any optional mod throws a Mixin conflict or fails to load, cleanly stop Minecraft, remove the offending jar, and re-verify before proceeding.

### 4.3 Custom Assets in `.minecraft\resources\`

`Subagent 2` must build a complete, self-contained asset tree under `D:\Programs\MultiMC\instances\1.20.12\.minecraft\resources\assets\`:

1. **Slenderman Texture & Eye Suppression**:
   - Extract `assets/minecraft/textures/entity/enderman/enderman.png` (`64x32`) from `client-1.20.1-20230612.114412-extra.jar` into `.agent/enderman-template.png` to verify exact Enderman pixel UV boxes.
   - Programmatically generate (via a Node PNG script in `.agent/gen-textures.js`) a crisp, shaded `64x32` Slenderman texture at:
     - `resources/assets/slenderman/textures/entity/slenderman.png`
     - *(Also copy to `resources/assets/minecraft/textures/entity/enderman/enderman.png` as a rock-solid renderer fallback since zero vanilla Endermen exist in this world.)*
   - **Visual details**: Alabaster/bone-white faceless head (`#E6E6EA` with subtle concave eye-socket/cheekbone shadow gradients, **no eyes or mouth**), charcoal-black tailored suit jacket (`#111216`) with lapel shading, white dress shirt collar triangle (`#F0F0F4`), deep crimson tie (`#8F1115`), dark suit sleeves with 1px white cuffs, black trousers.
   - **CRITICAL `enderman_eyes.png` Override**: `EndermanRenderer` renders an emissive glowing purple eye layer (`EnderEyesLayer`) over `minecraft:enderman` models using `minecraft:textures/entity/enderman/enderman_eyes.png`! Write a **100% transparent (`rgba(0,0,0,0)`) `64x32` PNG** to:
     `resources/assets/minecraft/textures/entity/enderman/enderman_eyes.png`
     so purple Enderman eyes **never** appear on Slenderman's blank white face!
2. **8 Page Textures, Flashlight Texture & Static/Jumpscare Overlays**:
   - `resources/assets/slenderman/textures/item/page_1.png` .. `page_8.png` (`32x32` or `64x64` weathered off-white paper with frayed edges and distinct creepy charcoal sketches/text per page) + `resources/assets/slenderman/models/item/page_1.json` .. `page_8.json` (`item/generated`).
   - `resources/assets/slenderman/textures/item/flashlight.png` + `models/item/flashlight.json`.
   - `resources/assets/slenderman/textures/gui/static_overlay_1.png`, `static_overlay_2.png`, `jumpscare_slender.png` (`256x256` semi-transparent TV scanline/noise static & stark close-up faceless Slenderman portrait for `ICustomGui` jumpscare/HUD overlays).
3. **Horror Audio (`resources/assets/slenderman/sounds.json` + Mono `.ogg` Files)**:
   - Synthesize/process high-impact horror audio in `.agent/gen-audio.js` and encode to **1-channel Mono Ogg Vorbis (`.ogg`)** in `resources/assets/slenderman/sounds/`:
     - `ambient_wind.ogg` (`0` pages: hollow nocturnal forest wind)
     - `ambient_stage1.ogg` (`1–2` pages: deep `55Hz` resonant heartbeat drum `thump... thump...` every `2.4s`)
     - `ambient_stage2.ogg` (`3–4` pages: heartbeat drum + low dissonant sub-bass brass/wind drone)
     - `ambient_stage3.ogg` (`5–6` pages: adds eerie metallic industrial whine / tension strings)
     - `ambient_stage4.ogg` (`7` pages: relentless distorted pulsing dread)
     - `static_loop.ogg` / `static_heavy.ogg` (harsh analog VHS/radio static crackle & hum)
     - `scare_sting.ogg` (sharp jarring dissonant piano-cluster + screech sting on sudden Slenderman sighting)
     - `page_pickup.ogg` (crisp paper grab/tear)
     - `flashlight_click.ogg` (mechanical switch click)
     - `breathing.ogg` (muffled exhausted panting)
     - `jumpscare.ogg` (explosive distorted static scream burst on capture)
   - Register all sound events cleanly in `resources/assets/slenderman/sounds.json` (use `"stream": true` only on long `>15s` ambient loops, and `"stream": false` on low-latency stings, clicks, and static bursts).

---

## 5. Building the World: Void -> *Oakside Park*

Because the world starts as **void with only a small stone surface around `(8, -61, 8)`**, `Subagent 3A`, `Subagent 3B`, and `Subagent 4` must design and build the entire park systematically.

### 5.1 Spatial Architecture (`.agent/map-plan.json`)

- **Playable Park Footprint**: `200 x 200` blocks (`x: -100..100`, `z: -100..100`), surrounded by an outer `16`-block visual buffer border (`-116..116`).
- **Vertical Profile**:
  - Solid `minecraft:bedrock` floor at `y = -63`, `deepslate`/`stone`/`dirt` fill up to surface elevation `y = -60 .. -53` driven by smooth 2D multi-octave value/simplex noise so the forest has subtle rises, dips, and natural sightline breaks (flatten smoothly around landmark footprints and footpaths!).
- **Impassable Perimeter Enclosure**:
  - At `|x| = 96` and `|z| = 96`, build a continuous `5`-block-tall **rusted chain-link security fence** (`minecraft:iron_bars` with weathered `cobblestone_wall` / `polished_andesite` posts every `6` blocks, topped with angled `iron_bars` overhang so players cannot jump out).
  - Outside the fence (`97..116`), build rising dark cliff embankments (`deepslate`, `tuff`, `podzol`) densely packed with tall dark spruce/oak trees so the void skybox horizon is **100% occluded in every direction**.
- **Tall Bare-Trunk Horror Forest**:
  - **CRITICAL SCALE RULE**: Do **not** spam tiny 5-block vanilla oak saplings — low leaves block player movement and clip Slenderman's 3-block-tall Enderman model!
  - Procedurally place **~380–450 custom tall forest trees** (`14–22` blocks tall):
    - Trunks (`spruce_log`, `dark_oak_log`, `stripped_dark_oak_log`) completely clear of leaves from ground `y` up to at least `y + 7` (`7+` blocks of vertical trunk clearance!).
    - Dense interlocking `spruce_leaves` / `dark_oak_leaves` (`persistent=true`) overhead from `y + 8` to `y + 20`, creating a claustrophobic cathedral of vertical dark trunks in the flashlight beam while blocking starlight overhead!
  - Scatter organic forest floor detail (`podzol`, `coarse_dirt`, `rooted_dirt`, `moss_block`, `mud`, fallen mossy logs, mossy boulders, `fern`, `dead_bush`, `tall_grass` kept sparse enough not to obstruct page clicking).
- **Winding Footpath Network**:
  - Carve `3–4` block wide organic winding paths (`packed_mud`, `coarse_dirt`, `gravel`) forming loops, forks, and dead-end spurs connecting the **South Park Entrance Gate (`x = 0, z = 88`)** to the vicinity of all 10 landmarks, with occasional weathered oak signposts.

### 5.2 Spawn Zone + The 10 Iconic Page Landmarks

Build **1 Spawn Entrance** (never holds a page) + **10 Page-Eligible Landmarks** spaced `>= 32` blocks apart across all quadrants and the park interior. Record every landmark's bounding box and exact **Page Anchor (`{ x, y, z, facing }`)** in `.agent/landmarks.json` and `src/lib/slender-config.js`:

0. **South Park Entrance Gate (Spawn Zone — `(0, y, 88)`)**: Padlocked chain-link double gate, weathered wooden park noticeboard (`"OAKSIDE PARK — CLOSED AFTER DUSK"`), flickering/dead lamp post, safe starting clearing.
1. **The Tiled Bathroom Complex** *(Indoor Maze)*: Weathered concrete/stone-brick building with two entrances, central divider wall, tiled diorite/quartz floor, narrow toilet stalls (`iron_door`s ajar), cracked mirrors, claustrophobic blind corners. *(Page anchor: interior central tile wall.)*
2. **The Ancient Gnarled Dead Tree**: Colossal custom `18`-block twisted dead dark-oak/basalt tree with gnarled root buttresses in a sunken clearing. *(Page anchor: main trunk hollow at eye height.)*
3. **Rusted Industrial Fuel Silos**: Four `10`-block-tall cylindrical red/brown terracotta & iron-block tanks inside a fenced concrete pad creating tight alleyways between tanks. *(Page anchor: inner curved wall of Tank #2.)*
4. **The Cross-Shaped Bunker Walls**: Two intersecting `14`-block-long, `4`-block-high mossy stone-brick/concrete walls forming 4 blind quadrants. *(Page anchor: near the center cross intersection.)*
5. **Abandoned Logging Camp & Timber Stacks**: Three long horizontal stacks of felled `stripped_spruce_log` timber on wooden trestles beside a dilapidated open-sided saw shed. *(Page anchor: saw-shed timber post or log-stack end.)*
6. **The Concrete Drainage Tunnel**: `18`-block-long dark arched concrete/stone culvert pipe (`5x5` cross-section) half-buried in an earth embankment with iron-bar grates at the sides. *(Page anchor: mid-tunnel interior concrete wall.)*
7. **Rusted Pickup Truck & Abandoned Campsite**: Detailed abandoned voxel pickup truck on gravel pullout, cold extinguished `campfire`, overturned picnic tables, tattered tent. *(Page anchor: rear/side of truck cab or camp notice post.)*
8. **Jagged Monolith Rock Spires**: Cluster of towering `12`-block craggy `deepslate`, `tuff`, and `andesite` rock pillars forming narrow canyon crevices. *(Page anchor: flat face of central monolith.)*
9. **Decrepit Wooden Watchtower / Ranger Shack**: Elevated weathered spruce/dark-oak ranger cabin on stilts with creaky stairs and blown-out windows. *(Page anchor: interior cabin back wall.)*
10. **Collapsed Generator Shed & Radio Mast**: Fenced brick/iron transformer shed with a `28`-block-tall skeletal `iron_bars` radio mast rising just above the canopy (faint unlit silhouette landmark). *(Page anchor: exterior/interior generator housing wall.)*

> **Batching Requirement**: Perform all block placement via chunked scripts in `.agent/` (e.g., `20 x 20` or `32 x 32` column strips per `node bin/execute.js js` call, taking `< 4` seconds per batch) so `execute.js` never hits its `15s` HTTP timeout!

---

## 6. Slenderman CustomNPC & Authentic Stalking AI

### 6.1 Creating & Cloning the Slenderman CustomNPC

Slenderman **must** be a **CustomNPC (`ICustomNpc`)** configured cleanly and saved into the **MC Cloner**:

1. **Display & Model Configuration**:
   - Spawn template NPC via `API.spawnNPC(world.getMCLevel(), x, y, z)`.
   - `display.setName("Slenderman")`
   - `display.setShowName(1)` (`1` = completely invisible nametag — never give away his position through trees!)
   - `display.setBossbar(0)` (`0` = hidden)
   - `display.setModel("minecraft:enderman")` (~`3` blocks tall, long eerie limbs)
   - `display.setSize(6)` (towering `~3.4m` silhouette — verify clearance `< 4.0` blocks so he fits through tall forest trunks and doorways, or dynamically set `size = 5` if entering low indoor ceilings!)
   - `display.setSkinTexture("slenderman:textures/entity/slenderman.png")`
   - `display.setHasLivingAnimation(false)` (eerie unnatural mannequin stillness!)
2. **Stats, AI & Silent Audio**:
   - `stats.setMaxHealth(10000)`, `npc.setHealth(10000)`, `stats.setRespawnType(3)` (`No` auto-respawn duplicates), `stats.setAggroRange(0)` (disable default zombie-style melee aggro AI so script controls 100% of his stalking!).
   - `stats.setImmune(0..5, true)` (immune to potions, fall, sun, fire, drowning, cobwebs) and `stats.setResistance(3, 2.0)` (full knockback immunity).
   - `ai.setMovingType(0)` (`Standing`), `ai.setStandingType(1)` (`NoRotation` — script drives smooth exact yaw toward player), `ai.setReturnsHome(false)`, `ai.setWalkingSpeed(0)`.
   - **CRITICAL SILENCE**: Clear all `INPCAdvanced` sounds (`advanced.setSound(0..4, "")` for Idle, Angry, Hurt, Death, Step) AND verify NBT sound strings are empty so Slenderman **never** emits vanilla Enderman `"vwoop"` / `"stare"` sounds!
3. **Attach Script, Flush NBT & Save to MC Cloner (Follow `CAVEATS.md` Strictly!)**:
   - Attach `npcs/slenderman.js` via `npcAddScript(npc, "npcs/slenderman.js")` (`src/lib/npc-scripts.js`).
   - Verify/write raw entity NBT keys (`Texture`, `Size`, `NpcModelData`, `ShowName`, `ScriptEnabled`), call **`npc.reset()`** once, then re-call **`display.setModel("minecraft:enderman")`** and `npc.updateClient()` so the client renderer rebuilds the Enderman mesh with the Slenderman texture.
   - Save into MC Cloner:
     1. `API.getClones().remove(1, "Slenderman")`
     2. `API.getClones().set(1, "Slenderman", npc)`
     3. Despawn the setup entity, **spawn a fresh instance via `API.getClones().spawn(x, y, z, 1, "Slenderman", world)`**, and verify `getModel()`, `Texture`, `Size`, and `Scripts` on the freshly spawned clone! Save its UUID and clone details to `.agent/slenderman-npc.json`.

### 6.2 Controller Architecture (Single Teleporting NPC + Player Director)

Use a clean **Single-Slenderman NPC + Player Game Director** architecture:
- **`src/players/slender-game.js` (Director)**: Owns match state, page spawning, flashlight, stamina, ambient music stages, HUD/menus, and ensures the single live `"Slenderman"` CustomNPC exists (spawning from `API.getClones().spawn(..., 1, "Slenderman", world)` if missing/unloaded and storing its UUID in `world.tempdata` & `world.storeddata`).
- **`src/npcs/slenderman.js` (Slenderman Brain)**: Runs on the Slenderman CustomNPC itself via `src/lib/fast-tick.js` (`50ms` period on the server thread — **do not rely solely on CustomNPCs' 10-tick `tick` hook**!). Computes LOS, view-cone angle, mannequin facing, teleport scheduling, unseen creeping, and sanity/static pressure, writing live telemetry (`distToPlayer`, `isLookedAt`, `staticLevel`, `lastTeleportTime`) into `src/lib/slender-state.js`.

### 6.3 Authentic Slenderman Behavior Specification

Slenderman must feel **psychological, uncanny, and faithful to *Slender: The Eight Pages*** — **never** running around swinging arms like a vanilla zombie!

1. **Unblinking Mannequin Facing & Freeze-When-Observed**:
   - Continuously face the player (`yaw = atan2(-dx, dz) * 180 / PI`) so whenever the player turns their flashlight onto him, he is already standing dead still staring straight at them.
   - While **inside the player's camera FOV and unobstructed (`isObserved === true`)**, Slenderman **freezes in place** — he does not walk or visibly pop away in clear light (unless doing a synchronized `150ms` flashlight-blackout blink teleport at high page counts).
2. **Page-Scaled Aggression Envelope (`0..8 Pages`)**:

   | Pages | Teleport Interval | Target Distance (`min..max`) | Behind vs Ahead-Flank Bias | Unseen Creep Speed | Static Multiplier |
   | :--- | :--- | :--- | :--- | :--- | :--- |
   | **`0`** | Rare (`25–35s`) | `44..60m` (distant glimpse) | `70%` peripheral / vanishes after `3s` | `0` | `0.4x` |
   | **`1–2`** | `11–15s` | `28..44m` | `85%` behind player (`110°–180°`) | `0` | `0.85x` |
   | **`3–4`** | `7.5–11s` | `18..32m` | `65%` behind, `35%` flank-ambush (`55°–100°` off travel vector behind trees!) | Slow step (`1.6 m/s` unseen) | `1.15x` |
   | **`5–6`** | `4.5–7.5s` | `11..22m` | `50%` behind, `50%` predictive path ambush | Steady creep (`2.7 m/s` unseen) | `1.45x` |
   | **`7`** | `2.5–4.5s` | `7..15m` | Aggressive surround + brief blackout blinks | Relentless (`3.6 m/s` unseen) | `1.85x` |
   | **`8`** | Scripted (`4.5s` silence) | `1.3m` final capture | Direct front/turn-around | — | Instant Endgame |

3. **Smart Stalk-Position Solver (`findStalkPosition`)**:
   - Sample `24` candidate `(x, z)` points within `[minDist, maxDist]` biased by desired angle relative to player look/movement vector and **clamped strictly inside park fence bounds (`-92..92`)**.
   - Scan downward from `y = -48` to `-62` to find **true walkable ground** (reject `leaves`, `iron_bars`, roof blocks, water/air!).
   - Require `4` vertical blocks of passable clearance (`y+1 .. y+4` air/passable) so his `3m+` model never clips into ceilings or tree branches.
   - **Tree-Peek Scoring Bonus**: Prefer candidate spots within `1.5–2.5` blocks of a tree trunk or wall corner so Slenderman naturally lurks half-silhouetted beside trunks!
   - **Anti-Pop-In Rule**: Reject any candidate currently inside the player's unobstructed camera frustum (`dot > 0.30 && canSeePosition`), **unless** executing a rare `6–7` page ambush synchronized with a `4-tick` flashlight blackout + static snap!
4. **View-Cone Dot Product, Shock Sting & Static/Sanity Math**:
   - Compute unit vector $\hat{v}_{\text{look}}$ from player `pitch` & `rotation` (yaw), and unit vector $\hat{u}_{\text{toNpc}}$ from player eye `(px, py + 1.62, pz)` to Slenderman chest/head `(nx, ny + 2.2, nz)`.
   - `dot = vx*ux + vy*uy + vz*uz`, `hasLOS = player.canSeeEntity(npc)`.
   - **Observed Condition**: `hasLOS && dot > 0.45 && dist < 38`.
   - **Shock Sting Trigger**: When `hasLOS && dot > 0.55 && dist < 22` transitions from `false -> true` after a teleport (and `now - lastStingTime > 18000ms`), fire `player.playSound("slenderman:scare_sting", 1.0, 1.0)`!
   - **Static Accumulation (`dt` seconds)**:
     - If `isObserved`: `staticLevel += dt * staticMultiplier * Math.pow(Math.max(0.12, 1.0 - dist / 40.0), 1.6) * 0.85` (staring at `6m` kills in `~1.3s`; glancing at `25m` builds tension over `~5s` so quick shoulder-checks are survivable!).
     - If `dist < 4.5` (even looking away!): `staticLevel += dt * (4.5 - dist) * 0.28` (prevents staring at the ground to cheese him!).
     - If `dist < 2.0`: `staticLevel = 1.0` (physical grab!).
     - Otherwise (`!isObserved && dist >= 5.5`): `staticLevel = Math.max(0, staticLevel - dt * 0.14)`.

---

## 7. Autonomous World Lifecycle Playbook (Zero User Restarts)

You have full control to start, reload, stop, and restart the world without asking the user:

1. **Check If World Is Already Running**:
   - Run `node bin/execute.js js "player.getName()"` from `customnpcs/scripts`.
   - If it succeeds (`"ok": true`), `ai-integration` is live on `127.0.0.1:25575`!
2. **Start World Cold**:
   - Ensure `options.txt` has `pauseOnLostFocus:false`.
   - Start `bin\start-world.bat` in the background (non-blocking).
   - Poll `node bin/execute.js js "player.getName()"` every `4–5` seconds (up to `90` seconds; MultiMC + Forge `1.20.1` typically finishes booting the world in `~25–35s`). If boot fails, inspect `D:\Programs\MultiMC\instances\1.20.12\.minecraft\logs\latest.log` and `crash-reports\`.
3. **Hot-Reload CustomNPCs Scripts (Fast Iteration — `< 1s`)**:
   - Build only touched entries: `npm run build -- npcs/slenderman players/slender-game blocks/slender-page items/flashlight`
   - Reload scripts in-game: `node bin/execute.js reload "Updated Slenderman stalking AI and page loop"`
   - Reset living NPCs so NBT/job/script state flushes: `node bin/execute.js js "var e = world.getEntity(tempdata.get('slendermanUuid')); if (e) e.reset(); true"`
4. **Hot-Reload Client Assets (`resources/` Textures & Sounds — No Full Restart Needed!)**:
   - After adding/editing `.png`, `.json`, or `.ogg` files under `.minecraft\resources\assets\`, trigger Minecraft's client resource reload (`F3+T` equivalent) on the render thread via `/js` (use reflection on `net.minecraft.client.Minecraft` (`m_91087_()`) to invoke its `CompletableFuture`-returning resource reload method on the client thread, or perform a clean restart below), then check `.minecraft\logs\latest.log` for `Reloading ResourceManager` and verify zero `Missing sound` / `Missing textures` warnings!
5. **Graceful Save & Restart (Required Only When `.minecraft\mods\` Changes)**:
   - **Never** `taskkill /F` an unsaved world!
   - If the world is online, save & halt cleanly via `/js` (look up `MinecraftServer#saveEverything` (`m_195514_`) and `MinecraftServer#halt` (`m_7570_`) via `node bin/mcp.js`, invoke `server.m_195514_(false, true, true)` followed by client/server stop), then wait until `.minecraft\logs\latest.log` logs `ThreadedAnvilChunkStorage: All dimensions are saved` and the instance's `javaw.exe` exits cleanly.
   - Apply mod changes, then relaunch via `bin\start-world.bat` and poll `/js` until back online.

---

## 8. Mandatory 10-Gate Self-Verification Checklist

Before concluding the mission, `Subagent 7` and the Orchestrator **must** execute all 10 verification gates via `node bin/execute.js`, `npclogs`, and log inspection, recording actual measured outputs in `.agent/PROGRESS.md`:

- [ ] **Gate 1 — Mod & Resource Integrity**: `.minecraft\logs\latest.log` shows `Load My Resources` (`1.20.1`) + installed ambience mods loaded cleanly, `ResourceManager` registered `slenderman` assets, and **zero** `Missing textures` or `Missing sound` errors for `slenderman:*` resources.
- [ ] **Gate 2 — Horror Ambience & Gamerules**: Verified via `/js` that `world.getTime() === 18000`, `doDaylightCycle === false`, `doMobSpawning === false`, `naturalRegeneration === false`, `pauseOnLostFocus:false`, and zero stray vanilla mobs exist.
- [ ] **Gate 3 — Void Containment & Terrain Integrity**: Automated `/js` grid scan across `-96..96` confirms zero exposed void holes (`y = -63` bedrock intact), perimeter iron-bar fence forms a closed unbroken loop, and Park Entrance spawn is safe and obstructed from void views.
- [ ] **Gate 4 — All 10 Landmarks & Page Anchors**: Automated `/js` check teleports a probe across all `10` landmarks in `.agent/landmarks.json`, confirming every landmark structure is built, its page anchor block is passable air backed immediately by a solid wall/trunk block, and a standing player spot (`2` blocks clear) exists within `2.5` blocks of every anchor.
- [ ] **Gate 5 — Slenderman CustomNPC & MC Cloner**: Spawning `"Slenderman"` fresh from `API.getClones().spawn(x, y, z, 1, "Slenderman", world)` yields an `ICustomNpc` with `model === "minecraft:enderman"`, custom `slenderman` skin texture persisted in NBT, `showName === 1`, silent sound slots, `npcs/slenderman.js` attached, and **empty error logs** in `node bin/execute.js npclogs read <uuid>`.
- [ ] **Gate 6 — Flashlight & Zero-Orphan-Light Guarantee**: Toggling flashlight `ON`, rotating player yaw/pitch across multiple angles via `/js`, and toggling `OFF` places `minecraft:light` along the look ray while active and leaves **zero** `minecraft:light` blocks anywhere in the world when toggled `OFF` or reset.
- [ ] **Gate 7 — 8-of-10 Page Randomization & Collection Progression**: Starting two consecutive rounds via `/js` confirms two shuffled subsets of `8` pages spawn across the `10` landmarks; simulating right-click interaction on spawned pages increments `pagesCollected` (`1/8` -> `7/8`), removes each collected page cleanly, and advances ambient audio tiers.
- [ ] **Gate 8 — Slenderman Stalking AI, Freeze & LOS Static**: Automated `/js` test verifies:
  1. Slenderman teleports to valid ground positions (`4` blocks vertical air clearance, never on tree leaves or outside the fence) closer to the player at `6` pages than at `1` page.
  2. Aiming the player directly at Slenderman with clear LOS freezes Slenderman's movement, fires `scare_sting` (once per cooldown), and steadily increases `staticLevel` toward `1.0`.
  3. Breaking LOS causes `staticLevel` to decay smoothly.
- [ ] **Gate 9 — Jumpscare Defeat & `8/8` Victory Sequences**:
  1. Driving `staticLevel` to `1.0` triggers the camera-snap jumpscare, plays `slenderman:jumpscare`, opens the Game Over GUI, and `[Try Again]` resets cleanly.
  2. Collecting the `8th` page cuts ambient audio to silence and completes the `8/8` Victory sequence cleanly.
- [ ] **Gate 10 — Pristine Player Handoff**: Trigger one final clean reset (`LOBBY / READY`), remove all temporary debug entities/markers, verify zero console errors across player/block/item/NPC scripts, place the player at the **South Park Entrance Gate** in Adventure Mode facing into Oakside Park with the Flashlight ready, and save chunks cleanly (`saveEverything`) so the world is immediately playable!
