# Game Remake Planning & Fast Multi-Agent Execution (`GAME_PLANNING.md`)

Read this guide whenever **authoring a new game execution plan** (`plans/<GAME>.md`) or **orchestrating / executing a multi-agent game build** in Minecraft `1.20.1` + CustomNPCs (e.g. remaking *Call of Duty Zombies*, *Slender*, *Prop Hunt*, *FNaF*, arena shooters, dungeon crawlers, or minigames from a Void world).

---

## 1. Planner Pre-Flight Recon (Before Writing `plans/<GAME>.md`)

Never write a plan from assumptions. Perform one batched pre-flight inspection of the MultiMC instance first:

1. **Verify Real MC & Loader Versions**: Read `../../mmc-pack.json` and `../../instance.cfg` (or `.minecraft/logs/latest.log`). Instance folder names (like `1.20.12`) often differ from the actual game version (`Minecraft 1.20.1` + `Forge 47.4.0`). Filter all Modrinth queries strictly on the real `game_versions` and `loaders`.
2. **Audit Existing `.minecraft/` State**:
   - `.minecraft/mods/`: Check existing jars so the plan keeps `CustomNPCs` and `Load My Resources` intact and lists only compatible mods + required library dependencies.
   - `.minecraft/options.txt`: Require `pauseOnLostFocus:false` (critical so singleplayer integrated server never freezes in the background!), `renderClouds:"false"` (for void/enclosed maps), and `soundCategory_music:0.0` (when custom music/ambience is used).
   - `player_scripts.json` & `forge_scripts.json`: Require removing leftover template scripts (especially **`players/godmode.js`**, which cancels all player damage, plus `magma-staff.js`, `pickup-staff.js`, `villager-trade.js`) while **keeping `debug/ai-integration.js` and `players/script-manager.js`**.
3. **Verify CustomNPCs API & Subagent Models**:
   - Batch-check relevant API classes with a single `node bin/get-class-info.js ...` call and check `docs-llm/customnpcs/events.md`, `CAVEATS.md`, and `KNOWN_RECIPES.md`.
   - Inspect `<available_subagent_models>` in the current session prompt before recommending `Task` `model` slugs (slugs evolve over time — pick the current flagship reasoning slug for Orchestrator, 3D/AI/game-loop architecture, and QA, and the current fast workhorse/Flash-tier slug for mods, procedural assets, and voxel builders).

---

## 2. Anti-Bottleneck & Throughput Rules (Mandatory for Planners & Subagents)

Empirical telemetry from a full remake build (`192 min` total, where in-game Minecraft placement of `825,928` blocks took `< 11 seconds` while `90%+` of wall-clock time went to LLM streaming, `[resource_exhausted]` retries, and sequential micro-probes) established four hard rules:

### Rule 1 — Hard `20 KB` (`~500` Lines) Ceiling Per `Write` Call
- **Never** design a subagent task or script that writes a `50–90 KB` monolithic file in one `Write` call. Streaming `20,000+` output tokens in one turn takes `4–6` minutes and frequently triggers API rate-limit stalls (`[resource_exhausted]`, costing `30–50` minutes in backoff retries).
- **Split Voxel Structure / Room Builders**:
  - Group detailed structures/rooms into batches of **at most `3–5` structures per file/subagent** (`< 15 KB` per `.agent/build-<zone>.js`).
  - For multi-room maps (e.g. *CoD Zombies* wings, *Slender* landmarks), let `2` parallel subagents generate modular zone scripts offline, then execute them sequentially against the live server in `< 1s` via a shared `3 KB` runner.
- **Modular QA Suite (`.agent/qa/`)**:
  - Never write one `60–80 KB` `run-all-qa.js` monolith. Create a `< 3 KB` runner `.agent/qa/run-qa.js` importing small `.agent/qa/gate-01.js` .. `gate-10.js` modules (`< 8 KB` each). Fixing one gate then edits a `5 KB` file instead of regenerating `75 KB` and triggering context-compaction.

### Rule 2 — Split `map-spec.json` (`< 15 KB`) from `map-bulk.json` (`> 50 KB`)
- Spatial planners must output **two** files instead of one `300+ KB` JSON:
  1. **`.agent/map-spec.json` (`< 15 KB`)**: Bounds, deterministic `groundY(x, z)` formula, spawn, rooms/zones/landmarks, doors/barricades, weapon wall-buys, spawner coords, and anchors. Downstream subagents read this in **one** `Read` call.
  2. **`.agent/map-bulk.json`**: Hundreds of trees, scatter props, or precomputed tile arrays. Read **only** by Node builder scripts via `fs.readFileSync`, **never** paginated into an LLM's context window.

### Rule 3 — Batch All Lookups & Live `/js` Probes
- Never run `20–30` sequential one-liner `Shell` turns to discover obfuscated names or NBT layouts (each turn adds `15–25s` of LLM latency):
  - Pass all Searge queries in **one** command: `node bin/mcp.js ClassA#m1 ClassB#m2 ClassC#f1`
  - Pass all CustomNPCs type queries in **one** command: `node bin/get-class-info.js ICustomNpc INPCDisplay IItemScripted ICustomGui`
  - Combine live in-game NBT/API experiments into **one** `.agent/probe-mechanics.js` script and run `node bin/execute.js js .agent/probe-mechanics.js` once.

### Rule 4 — PowerShell Script Hygiene & `< 4s` `/js` Batches
- Windows PowerShell strips nested double quotes in `node -e "..."`. Always write helper scripts to `.agent/<task>.js` via `Write` and execute `node .agent/<task>.js`.
- `bin/execute.js` has a `15000ms` HTTP timeout; keep every `/js` payload under **`<= 4` seconds** and always include an explicit `return ...;` statement in statement bodies.

---

## 3. Standard Multi-Wave Execution Architecture

Structure every game plan (`plans/<GAME>.md`) into 4 coordinated waves owned by an **Orchestrator Agent**:

- **Orchestrator Responsibilities**:
  - Maintains `.agent/PROGRESS.md` (phase & gate checklist) and `.agent/state.json` (canonical registry of bounds, spawn, rooms/anchors, clone names/UUIDs, item `CustomModelData` IDs, sound IDs, and gate results).
  - **Exclusive Serialization**: Never allow two subagents to start/stop Minecraft, edit `player_scripts.json`, or run `node bin/execute.js reload` concurrently.
  - **Independent Verification**: Spot-check `latest.log`, `npclogs`, and live `/js` state after every wave rather than trusting subagent summaries blindly.
- **Wave 1 — Parallel Offline Foundation** *(run simultaneously while Minecraft is stopped)*:
  - `Subagent 1 (Workhorse tier)`: Modrinth `1.20.1` Forge mod downloads (SHA1-verified + recursive `required` dependencies), mod config files, `options.txt` tuning, and `player_scripts.json` / `forge_scripts.json` cleanup (add new player scripts only in Wave 3 after transpiling).
  - `Subagent 2 (Workhorse tier)`: Procedural PNG textures (skins, weapons/items, HUD/GUI overlays), `CustomModelData` item models + atlas JSON, and `ffmpeg-static` mono `.ogg` sound synthesis/encoding into `.minecraft/resources/<namespace>/`.
  - `Subagent 3A (Reasoning tier)`: Spatial architecture producing `.agent/map-spec.json` (`< 15 KB`) + `.agent/map-bulk.json` + mathematical invariant verifier (non-overlapping rooms, walkable clearances, sightlines, valid spawn/anchor vectors).
- **Orchestrator Gate 1 — First Autonomous Boot & Asset Verification**:
  - Boot via `bin\start-world.bat` (background), poll `node bin/execute.js js "player.getName()"`, verify zero mod crashes in `latest.log`, verify `ResourceManager` resolves 100% of custom textures/sounds, and lock gamerules.
- **Wave 2 — Void-to-Map Construction**:
  - Anchor player in Creative near map center `(0.5, y, 0.5)` so all chunks stay inside `simulationDistance`.
  - `Subagent 3B (Workhorse tier)`: Batched foundation, terrain/floors, perimeter enclosure/skybox occlusion, paths/corridors, and bulk props from `map-bulk.json`.
  - `Subagent 4A / 4B (Workhorse tier, `< 20 KB` per file)`: Detailed rooms/landmarks/barricades/stations from `map-spec.json`, in-world walkability/doorway verification, `saveEverything`, and `src/lib/<game>-config.js`.
- **Wave 3 — NPCs, Weapons/Items, AI & Game Director**:
  - `Subagent 5 (Reasoning tier)`: Shared state module (`src/lib/<game>-state.js`), NPC templates + MC Cloner persistence (`CAVEATS.md` protocol: write NBT -> `npc.reset()` -> re-apply `display.setModel(...)` -> `clones.remove` + `clones.set` -> despawn template -> verify fresh `clones.spawn` + `npclogs read`), and `50ms` `fast-tick.js` AI/combat/pathing.
  - `Subagent 6 (Reasoning tier)`: Player Game Director (`src/players/<game>.js`), scripted weapons/items (`src/items/*`), interactive blocks/stations (`src/blocks/*`), wave/objective state machine, HUD/CustomGUIs, audio controller, `player_scripts.json` wiring, targeted `npm run build -- ...`, `execute.js reload`, and `npc.reset()`.
- **Wave 4 — Modular Multi-Gate QA & Pristine Handoff**:
  - `Subagent 7 (Reasoning tier)`: Modular `.agent/qa/gate-*.js` verification of mods/assets, gamerules, map containment, anchors/stations, clones, weapons/mechanics, AI/waves, win/gameover loops, and final clean `LOBBY` reset at spawn in Adventure Mode (`gamemode 2`) followed by `saveEverything`.

---

## 4. Pre-Verified MC `1.20.1` + CustomNPCs + `Load My Resources` Recipes

Include or reference these proven `1.20.1` Forge (`47.4.0`) facts in plans so subagents never waste turns reverse-engineering them:

1. **`Load My Resources` (`1.0.4`) Exact Folder Layout**:
   - Modrinth's official `1.20.1` Forge build is `loadmyresources_forge_1.0.4_MC_1.19.3.jar` (`mods.toml` targets `[1.19.3,)`) + `konkrete`. Do **not** delete it thinking it is `1.19.3`-only.
   - **CRITICAL PATH**: `LMRPackResources` resolves `CLIENT_RESOURCES` at **`.minecraft/resources/<namespace>/<path>`** (e.g. `.minecraft/resources/mygame/sounds.json`, `.minecraft/resources/minecraft/models/item/paper.json`), **NOT** `.minecraft/resources/assets/<namespace>/<path>`!
   - Always write `.minecraft/resources/pack.mcmeta` (`{"pack":{"pack_format":15,"description":"Custom Resources"}}`).
   - **Hot-Reload Client Assets Without Restarting**:
     ```javascript
     var MC = Java.type('net.minecraft.client.Minecraft');
     var Runnable = Java.type('java.lang.Runnable');
     // m_91087_ = net.minecraft.client.Minecraft#getInstance
     var mc = MC.m_91087_();
     mc.execute(new Runnable({ run: function () {
       // m_91088_ = net.minecraft.client.Minecraft#reloadResourcePacks
       mc.m_91088_();
     } }));
     ```
   - Verify live resolution via `mc.m_91098_().m_213713_(new ResourceLocation('ns:path')).isPresent()` (`m_91098_` = `getResourceManager`, `m_213713_` = `getResource`).

2. **Scripted Items, Custom Weapons & Textures (`customnpcs:scripted_item`)**:
   - In CustomNPCs `1.20.1`, the scripted item ID is **`customnpcs:scripted_item`** (not `npcscripteditem`), storing `Scripts`, `ScriptEnabled: 1b`, `DurabilityShow`, and `DurabilityValue` inside `ForgeCaps["customnpcs:itemscripteddata"]`.
   - Custom item/weapon textures: add `CustomModelData` overrides in `.minecraft/resources/minecraft/models/item/paper.json` (or `carrot_on_a_stick.json` / `iron_horse_armor.json`) pointing to `<ns>:item/<weapon>`, include `.minecraft/resources/minecraft/atlases/blocks.json` (`{"sources":[{"type":"directory","source":"item","prefix":"item/"}]}`), and set `itemScripted.setTexture('minecraft:paper')` with `{CustomModelData: N}` on the stack NBT. Works in 1st/3rd person, GUI slots, and `minecraft:item_display`!

3. **Scripted Blocks (`customnpcs:npcscripted`) & Safe Event Cancellation**:
   - `world.setBlock(pos, 'customnpcs:npcscripted')` returns a generic `BlockWrapper`; re-fetch `world.getBlock(x, y, z)` to obtain `IBlockScripted`.
   - Hide the default block model while keeping a clickable outline via `setIsPassible(true)`, `setModel('minecraft:barrier')`, `setScale(0.01, 0.01, 0.01)`, `setHardness(-1)`, `setResistance(-1)`.
   - **CRITICAL**: Forge's `BlockEvent$BreakEvent` (`broken(e)`) on `TileScripted` has `isCancelable() === false` — calling `e.setCanceled(true)` unconditionally throws `UnsupportedOperationException`! Always guard:
     ```javascript
     if (e && typeof e.isCancelable === 'function' && e.isCancelable()) {
       e.setCanceled(true);
     }
     ```

4. **`ICustomGui` Component ID Partitioning**:
   - `ITexturedRect`, `ILabel`, and `IButton` share **one** component ID map per `ICustomGui`. Partition IDs strictly (e.g. Buttons `1..99`, TexturedRects `100..199`, Labels `200..299`) so components never overwrite each other.

5. **High-Speed Voxel Construction (`800k+` Blocks in `~10s`)**:
   - Resolve `BlockState`s once (`block.m_49966_()`, `defaultBlockState`) and place via `ServerLevel#m_7731_(pos, state, flags)` (`flags = 2` for terrain/fill; `flags = 3` for connected `iron_bars`, `fence`, `wall`, `pane`, `stairs`). Always set `persistent=true` (`BlockStateProperties.f_61422_` on `LeavesBlock` / check via `bin/mcp.js`) on placed leaves so canopies never decay, and set `BlockStateProperties.f_61422_` (`LEVEL` — verify exact `f_xxxxx_` field via `bin/mcp.js`!) on `Blocks.f_152480_` (`minecraft:light`).

6. **Audio, Silent Cleanup & Known `1.20.1` Mod Compatibility**:
   - **Audio**: Encode synthesized/processed audio to **1-channel Mono `44.1kHz` Ogg Vorbis (`.ogg`)** via `ffmpeg-static` installed inside an isolated `.agent/asset-tools/` folder (never modify `customnpcs/scripts/package.json`). In `sounds.json`, set `"stream": true` **only** on loops `> 10s`, and `"stream": false` on gunshots, stings, clicks, and UI sounds. Use `/stopsound <player> record` to cut long ambient/round tracks instantaneously.
   - **Silent Entity & Effect Cleanup**: Never spam chat with `/effect clear` or `/kill @e[tag=...]` when 0 targets match; remove effects via `mcPlayer.m_21195_(effect)` (`LivingEntity#removeEffect`) and remove tagged displays by iterating entities and calling `ent.despawn()`.
   - **Enderman-Model Eye Override**: When using `minecraft:enderman` for a custom NPC without purple glowing eyes, place a `100%` transparent `64x32` PNG at `.minecraft/resources/minecraft/textures/entity/enderman/enderman_eyes.png` and silence the entity (`advanced.setSound(0..4, '')` + `mcEntity.m_20225_(true)` `Entity#setSilent`).
   - **Verified `1.20.1` Forge Ambience Mods**: `darkness-1.20.1-1.0.2.jar` (`True Darkness Biomes`), `foglooksmodernnow-1.2.1.jar` (`Fog Looks Modern Now`), and `sound-physics-remastered` (+ `cloth-config`) work cleanly on Forge `47.4.0`. **Avoid** `fogoverrides-1.20.1-2.3.0.jar` (crashes on `FogRenderer$FogData` `IllegalAccessError`).
   - **Graceful Shutdown (When Changing `mods/`)**: Save via `world.getMCLevel().m_7654_().m_195514_(false, true, true)` (`MinecraftServer#saveEverything`) and stop cleanly on the client render thread via `Minecraft.m_91087_().m_91395_()` (`Minecraft#stop`), waiting for `ThreadedAnvilChunkStorage: All dimensions are saved` in `latest.log` before touching `.minecraft/mods/`.
