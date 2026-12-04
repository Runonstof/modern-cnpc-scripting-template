/**
 * Oakside Park (Slender: The Eight Pages) — Shared World, Landmark, Page & Audio Configuration.
 * Verified against live Minecraft 1.20.1 world coordinates (.agent/landmarks.json).
 */
var FLASHLIGHT_CUSTOM_MODEL_DATA = 9;
var SOUNDS = {
  AMBIENT_WIND: 'slenderman:ambient_wind',
  AMBIENT_STAGE1: 'slenderman:ambient_stage1',
  AMBIENT_STAGE2: 'slenderman:ambient_stage2',
  AMBIENT_STAGE3: 'slenderman:ambient_stage3',
  AMBIENT_STAGE4: 'slenderman:ambient_stage4',
  STATIC_LOOP: 'slenderman:static_loop',
  STATIC_HEAVY: 'slenderman:static_heavy',
  SCARE_STING: 'slenderman:scare_sting',
  PAGE_PICKUP: 'slenderman:page_pickup',
  FLASHLIGHT_CLICK: 'slenderman:flashlight_click',
  BREATHING: 'slenderman:breathing',
  JUMPSCARE: 'slenderman:jumpscare',
  GATE_CLANK: 'slenderman:gate_clank'
};

function _typeof(o) {
  "@babel/helpers - typeof";

  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) {
    return typeof o;
  } : function (o) {
    return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
  }, _typeof(o);
}

var STATE_KEY = 'slenderGameState';
var STORED_UUID_KEY = 'slendermanUuid';
var STORED_LIGHT_BLOCKS_KEY = 'slenderLightBlocks';
var GAME_PHASE = {
  LOBBY: 'LOBBY',
  INTRO: 'INTRO',
  HUNTING: 'HUNTING',
  EIGHTH_PAGE_SILENCE: 'EIGHTH_PAGE_SILENCE',
  VICTORY: 'VICTORY',
  JUMPSCARE_DEFEAT: 'JUMPSCARE_DEFEAT'
};
function readStoredSlendermanUuid(world) {
  if (!world) {
    return null;
  }
  var stored = world.getStoreddata();
  if (!stored || !stored.has(STORED_UUID_KEY)) {
    return null;
  }
  var raw = stored.get(STORED_UUID_KEY);
  return raw ? String(raw) : null;
}
function createDefaultState(world) {
  return {
    phase: GAME_PHASE.LOBBY,
    pagesCollected: 0,
    activePages: [],
    staticLevel: 0.0,
    maxStaticReached: 0.0,
    closestDistReached: 999,
    battery: 1.0,
    flashlightOn: false,
    flashlightBlackoutUntilMs: 0,
    stamina: 1.0,
    sprintExhausted: false,
    slendermanUuid: readStoredSlendermanUuid(world),
    distToPlayer: 999,
    isObserved: false,
    hasLOS: false,
    viewDot: -1,
    justTeleported: false,
    nextTeleportAtMs: 0,
    lastTeleportMs: 0,
    lastStingMs: 0,
    glimpseHideAtMs: 0,
    matchStartTimeMs: 0,
    eighthPageCollectedMs: 0,
    eighthCaptureDone: false,
    jumpscareTriggered: false,
    jumpscareStartMs: 0,
    jumpscareTargetYaw: 0,
    jumpscareTargetPitch: 0,
    activePlayerName: null,
    currentAmbientStage: null,
    lightBlocks: [],
    collectedTitles: [],
    lastPageCollectMs: 0,
    matchEndTimeMs: 0,
    peakStaticDuringHunt: 0.0,
    onJumpscare: null,
    // Internal AI & Director tracking fields
    _lastAiPages: 0,
    _lastAiTickMs: 0,
    _prevShockCond: false,
    _wasLookingAtSpawn: false,
    _glimpseSeen: false,
    _lastPx: null,
    _lastPz: null,
    _moveDirX: 0,
    _moveDirZ: -1,
    _jumpscareAudioGuiStarted: false,
    _gameOverGuiOpened: false,
    _eighthOverlayStarted: false,
    _victoryGuiOpened: false
  };
}
/**
 * Returns (and lazily initializes) the shared Slender game state object on world tempdata.
 */
function getState(world) {
  var temp = world.getTempdata();
  var state = temp.get(STATE_KEY);
  if (!state || _typeof(state) !== 'object') {
    state = createDefaultState(world);
    temp.put(STATE_KEY, state);
    return state;
  }
  if (!state.slendermanUuid) {
    var recovered = readStoredSlendermanUuid(world);
    if (recovered) {
      state.slendermanUuid = recovered;
    }
  }
  return state;
}

/**
 * Flashlight Item, Battery Drain, Electromagnetic Interference, Zero-Orphan Dynamic Light Beam,
 * and Finite Sprint / Stamina / Exhaustion Engine for Slender: The Eight Pages (Oakside Park).
 */
var Blocks = Java.type('net.minecraft.world.level.block.Blocks');
Java.type('net.minecraft.world.level.block.state.properties.BlockStateProperties');
Java.type('java.lang.Integer');
var TOGGLE_DEBOUNCE_MS = 150;
var PAGE_CLICK_GUARD_MS = 250;
var FLASHLIGHT_SLOT = 0;
var FLASHLIGHT_SCRIPT_PATH = 'items/flashlight.js';
function getNpcApi$1(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
function clamp(val, minVal, maxVal) {
  return Math.max(minVal, Math.min(maxVal, val));
}
function batteryBarColor(battery) {
  if (battery > 0.45) {
    return 0xf5d76e;
  }
  if (battery > 0.18) {
    return 0xe67e22;
  }
  return 0xc0392b;
}
/**
 * Checks whether an IItemStack is our scripted Slender Flashlight item.
 */
function isFlashlightItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    var nbt = item.getNbt();
    if (nbt && nbt.has('SlenderFlashlight') && nbt.getBoolean('SlenderFlashlight')) {
      return true;
    }
  } catch (err) {}
  return false;
}
/**
 * Configures an existing customnpcs:scripted_item wrapper with the Flashlight model,
 * attached script ('items/flashlight.js'), custom name, lore, and battery durability bar.
 */
function configureFlashlightStack(item, battery, apiOverride) {
  if (!item || item.isEmpty()) {
    return item;
  }
  var api = getNpcApi$1(apiOverride);
  var bat = clamp(Number(battery != null ? battery : 1.0), 0.0, 1.0);
  if (typeof item.setTexture === 'function') {
    // CustomNPCs 1.20.1 ItemScripted resolves setTexture(<registered item id>) + stack CustomModelData
    // through ItemRenderer overrides -> slenderman:models/item/flashlight.json (32x32 handheld model).
    item.setTexture('minecraft:paper');
    item.setMaxStackSize(1);
    item.setDurabilityShow(true);
    item.setDurabilityValue(Math.max(0.01, bat));
    item.setDurabilityColor(batteryBarColor(bat));
  }
  if (typeof item.getMCNbt === 'function' && typeof item.setMCNbt === 'function') {
    var capInbt = api.getINbt(item.getMCNbt());
    var tab = api.stringToNbt('{Script:"",Console:[],ScriptList:[{Line:"' + FLASHLIGHT_SCRIPT_PATH + '"}]}');
    capInbt.setList('Scripts', [tab]);
    capInbt.setBoolean('ScriptEnabled', true);
    capInbt.putString('ScriptLanguage', 'ECMAScript');
    item.setMCNbt(capInbt.getMCNBT());
    if (typeof item.saveScriptData === 'function') {
      item.saveScriptData();
    }
  }
  item.setCustomName('§eFlashlight §7[Right-Click / F]');
  item.setLore(['§7Tactical Park Flashlight', '§8Right-click or press §fF §8to toggle', '§8Conserve battery in the dark.']);
  var tag = item.getNbt();
  tag.setInteger('CustomModelData', FLASHLIGHT_CUSTOM_MODEL_DATA);
  tag.setBoolean('SlenderFlashlight', true);
  return item;
}
/**
 * Creates the scripted Flashlight item and places it in hotbar Slot 0.
 */
function giveFlashlightItem(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var state = getState(world);
  var item = world.createItem('customnpcs:scripted_item', 1);
  configureFlashlightStack(item, state.battery, API);
  player.getInventory().setSlot(FLASHLIGHT_SLOT, item);
  player.updatePlayerInventory();
  state._lastSyncedFlashlightBattery = state.battery;
  return item;
}
/**
 * Updates the durability bar on Slot 0's Flashlight only when battery changes noticeably,
 * avoiding 20Hz inventory-packet held-item re-equip bobbing.
 */
function syncFlashlightItemDurability(world, player, force) {
  if (!world || !player) {
    return;
  }
  var state = getState(world);
  var bat = clamp(Number(state.battery != null ? state.battery : 1.0), 0.0, 1.0);
  var prev = typeof state._lastSyncedFlashlightBattery === 'number' ? state._lastSyncedFlashlightBattery : -1;
  if (!force && Math.abs(bat - prev) < 0.03) {
    return;
  }
  var inv = player.getInventory();
  var slotItem = inv.getSlot(FLASHLIGHT_SLOT);
  if (!isFlashlightItem(slotItem) || typeof slotItem.setDurabilityValue !== 'function') {
    return;
  }
  slotItem.setDurabilityShow(true);
  slotItem.setDurabilityValue(bat <= 0 ? 0.0 : Math.max(0.01, bat));
  slotItem.setDurabilityColor(batteryBarColor(bat));
  inv.setSlot(FLASHLIGHT_SLOT, slotItem);
  state._lastSyncedFlashlightBattery = bat;
}
function setMcBlockAirIfLight(world, x, y, z) {
  try {
    var b = world.getBlock(x, y, z);
    if (!b || b.getName() !== 'minecraft:light') {
      return;
    }
    var mcLevel = world.getMCLevel();
    var mcPos = world.getMCBlockPos(x, y, z);
    // f_50016_ = net.minecraft.world.level.block.Blocks#AIR
    var airBlock = Blocks.f_50016_;
    // m_49966_ = net.minecraft.world.level.block.Block#defaultBlockState
    var airState = airBlock.m_49966_();
    // m_7731_ = net.minecraft.world.level.Level#setBlock
    mcLevel.m_7731_(mcPos, airState, 3);
  } catch (err) {}
}
/**
 * Strict Zero-Orphan cleanup: removes all tracked dynamic minecraft:light blocks from both
 * runtime state.lightBlocks and persistent world.getStoreddata().get('slenderLightBlocks').
 */
function clearAllFlashlightLights(world) {
  if (!world) {
    return 0;
  }
  var state = getState(world);
  var seen = {};
  var toClear = [];
  if (state.lightBlocks && state.lightBlocks.length) {
    for (var i = 0; i < state.lightBlocks.length; i++) {
      var p = state.lightBlocks[i];
      if (!p) {
        continue;
      }
      var key = p.x + ',' + p.y + ',' + p.z;
      if (!seen[key]) {
        seen[key] = true;
        toClear.push(p);
      }
    }
  }
  try {
    var stored = world.getStoreddata();
    if (stored && stored.has(STORED_LIGHT_BLOCKS_KEY)) {
      var raw = stored.get(STORED_LIGHT_BLOCKS_KEY);
      if (raw) {
        var parsed = JSON.parse(String(raw));
        if (parsed && parsed.length) {
          for (var j = 0; j < parsed.length; j++) {
            var sp = parsed[j];
            if (!sp) {
              continue;
            }
            var skey = sp.x + ',' + sp.y + ',' + sp.z;
            if (!seen[skey]) {
              seen[skey] = true;
              toClear.push(sp);
            }
          }
        }
      }
      stored.remove(STORED_LIGHT_BLOCKS_KEY);
    }
  } catch (err) {}
  var cleared = 0;
  for (var k = 0; k < toClear.length; k++) {
    var pos = toClear[k];
    try {
      var b = world.getBlock(pos.x, pos.y, pos.z);
      if (b && b.getName() === 'minecraft:light') {
        setMcBlockAirIfLight(world, pos.x, pos.y, pos.z);
        cleared++;
      }
    } catch (err) {}
  }
  state.lightBlocks = [];
  state._lastLightSig = '';
  return cleared;
}
/**
 * Toggles the flashlight ON/OFF with a 150ms debounce and page-collection click guard.
 */
function toggleFlashlight(world, player, source) {
  if (!world || !player) {
    return false;
  }
  var state = getState(world);
  var now = Date.now();
  if (now - (state._lastFlashlightToggleMs || 0) < TOGGLE_DEBOUNCE_MS) {
    return state.flashlightOn;
  }
  // Skip toggling if this exact right-click just collected a page or opened a lobby sign GUI
  if (source === 'item_interact') {
    if (now - (state.lastPageCollectMs || 0) < PAGE_CLICK_GUARD_MS) {
      return state.flashlightOn;
    }
    if (now - (state._lastGuiOpenMs || 0) < PAGE_CLICK_GUARD_MS) {
      return state.flashlightOn;
    }
    if (typeof player.getCustomGui === 'function' && player.getCustomGui() != null) {
      return state.flashlightOn;
    }
  }
  state._lastFlashlightToggleMs = now;
  if (state.battery <= 0) {
    state.flashlightOn = false;
    clearAllFlashlightLights(world);
    player.playSound(SOUNDS.FLASHLIGHT_CLICK, 0.85, 0.72);
    syncFlashlightItemDurability(world, player, true);
    return false;
  }
  state.flashlightOn = !state.flashlightOn;
  player.playSound(SOUNDS.FLASHLIGHT_CLICK, 0.9, state.flashlightOn ? 1.08 : 0.86);
  if (!state.flashlightOn) {
    clearAllFlashlightLights(world);
  }
  syncFlashlightItemDurability(world, player, true);
  return state.flashlightOn;
}

/**
 * Authentic Psychological Stalking AI Engine for Slender: The Eight Pages (Oakside Park).
 * Handles 5-tier page aggression envelopes, 3D view-cone + true block raymarch LOS,
 * unblinking LivingEntity mannequin facing, smart tree-peeking stalk-position solver,
 * unseen creeping, shock stings, flashlight flicker blackouts, and sanity/static math.
 */
/**
 * Blocks that do NOT occlude 3D line-of-sight (thin foliage, dynamic light blocks, page anchors, grates).
 */
function isPassableForLOS(blockName) {
  if (!blockName) {
    return true;
  }
  if (blockName === 'minecraft:air' || blockName === 'minecraft:cave_air' || blockName === 'minecraft:void_air' || blockName === 'minecraft:light' || blockName === 'minecraft:barrier' || blockName === 'customnpcs:npcscripted') {
    return true;
  }
  // Leaves and solid trunks/walls MUST block LOS
  if (blockName.indexOf('leaves') !== -1) {
    return false;
  }
  if (blockName === 'minecraft:grass' || blockName === 'minecraft:tall_grass' || blockName === 'minecraft:fern' || blockName === 'minecraft:large_fern' || blockName === 'minecraft:dead_bush' || blockName === 'minecraft:brown_mushroom' || blockName === 'minecraft:red_mushroom' || blockName === 'minecraft:moss_carpet' || blockName === 'minecraft:vine' || blockName === 'minecraft:glow_lichen' || blockName === 'minecraft:cobweb' || blockName === 'minecraft:iron_bars' || blockName === 'minecraft:chain' || blockName === 'minecraft:lever' || blockName === 'minecraft:tripwire' || blockName === 'minecraft:string') {
    return true;
  }
  if (blockName.indexOf('carpet') !== -1 || blockName.indexOf('sign') !== -1 || blockName.indexOf('button') !== -1 || blockName.indexOf('pressure_plate') !== -1 || blockName.indexOf('_fence') !== -1 || blockName.indexOf('glass') !== -1 || blockName.indexOf('torch') !== -1 || blockName.indexOf('flower') !== -1 || blockName.indexOf('sapling') !== -1) {
    return true;
  }
  return false;
}
/**
 * Fast 3D voxel step raymarch from (x0,y0,z0) to (x1,y1,z1).
 * Ignores thin passable blocks (light, grass, fern, npcscripted) while blocking on solid walls, trunks, and leaves.
 */
function hasClearRay3D(world, x0, y0, z0, x1, y1, z1) {
  var dx = x1 - x0;
  var dy = y1 - y0;
  var dz = z1 - z0;
  var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.25) {
    return true;
  }
  var stepSize = 0.35;
  var steps = Math.ceil(dist / stepSize);
  var invSteps = 1.0 / steps;
  var sx = dx * invSteps;
  var sy = dy * invSteps;
  var sz = dz * invSteps;
  var prevBx = -999999;
  var prevBy = -999999;
  var prevBz = -999999;
  var endBx = Math.floor(x1);
  var endBy = Math.floor(y1);
  var endBz = Math.floor(z1);
  var cx = x0;
  var cy = y0;
  var cz = z0;
  for (var i = 1; i < steps; i++) {
    cx += sx;
    cy += sy;
    cz += sz;
    var bx = Math.floor(cx);
    var by = Math.floor(cy);
    var bz = Math.floor(cz);
    if (bx === prevBx && by === prevBy && bz === prevBz) {
      continue;
    }
    prevBx = bx;
    prevBy = by;
    prevBz = bz;
    if (bx === endBx && by === endBy && bz === endBz) {
      continue;
    }
    var block = world.getBlock(bx, by, bz);
    if (!block || block.isAir()) {
      continue;
    }
    if (!isPassableForLOS(block.getName())) {
      return false;
    }
  }
  return true;
}

/**
 * 8-of-10 Landmark Page Randomizer, Flush 64x64 ItemDisplay Spawner, Dual-Path Effortless Collection,
 * and Stage-Synchronized Ambient Audio Controller for Slender: The Eight Pages (Oakside Park).
 */
var MobEffects = Java.type('net.minecraft.world.effect.MobEffects');
var DEG_TO_RAD = Math.PI / 180;
var PLAYER_EYE_HEIGHT = 1.62;
var COLLECT_MAX_DIST = 3.8;
var COLLECT_MIN_DOT = 0.8;
var PAGE_DISPLAY_TAG = 'slender_page_display';
var COLLECTED_PAGES_SLOT = 8;
/**
 * Silently removes minecraft:darkness from the player without command-feedback chat spam.
 */
function clearPlayerDarkness(player) {
  if (!player) {
    return;
  }
  var mcPlayer = player.getMCEntity();
  if (mcPlayer) {
    // f_216964_ = net.minecraft.world.effect.MobEffects#DARKNESS
    var darkness = MobEffects.f_216964_;
    // m_21195_ = net.minecraft.world.entity.LivingEntity#removeEffect
    mcPlayer.m_21195_(darkness);
  }
}
function getNpcApi(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
/**
 * Returns the desired ambient horror drone track & exact loop duration (ms) for the current game state,
 * or null when silent (LOBBY, EIGHTH_PAGE_SILENCE, VICTORY, JUMPSCARE_DEFEAT).
 */
function getDesiredAmbientTrack(state) {
  if (!state) {
    return null;
  }
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return null;
  }
  var pages = Math.max(0, Number(state.pagesCollected) || 0);
  if (pages <= 0) {
    return {
      key: 'WIND',
      sound: SOUNDS.AMBIENT_WIND,
      durationMs: 16000
    };
  }
  if (pages <= 2) {
    return {
      key: 'STAGE1',
      sound: SOUNDS.AMBIENT_STAGE1,
      durationMs: 14400
    };
  }
  if (pages <= 4) {
    return {
      key: 'STAGE2',
      sound: SOUNDS.AMBIENT_STAGE2,
      durationMs: 14400
    };
  }
  if (pages <= 6) {
    return {
      key: 'STAGE3',
      sound: SOUNDS.AMBIENT_STAGE3,
      durationMs: 14400
    };
  }
  if (pages === 7) {
    return {
      key: 'STAGE4',
      sound: SOUNDS.AMBIENT_STAGE4,
      durationMs: 12000
    };
  }
  return null;
}
/**
 * Immediately halts all ambient music drones and camcorder static loops for the player/world.
 */
function stopAllSlenderSounds(world, player, API) {
  if (!world) {
    return;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  var selector = player && player.getName ? player.getName() : '@a';
  api.executeCommand(world, 'stopsound ' + selector + ' record');
  api.executeCommand(world, 'stopsound ' + selector + ' voice');
  api.executeCommand(world, 'stopsound ' + selector + ' ambient');
  api.executeCommand(world, 'stopsound ' + selector + ' master ' + SOUNDS.STATIC_LOOP);
  api.executeCommand(world, 'stopsound ' + selector + ' master ' + SOUNDS.STATIC_HEAVY);
  state.currentAmbientStage = null;
  state._ambientNextLoopAtMs = 0;
  state._nextStaticSoundMs = 0;
  state._lastStaticSoundVol = 0;
  state._staticPlaying = false;
}
/**
 * Keeps the escalating stage ambient horror music looping seamlessly on the 'record' sound source
 * with minimumVolume=0.85 so it stays audible anywhere in Oakside Park.
 */
function syncAmbientMusic(world, player, API) {
  if (!world || !player || !player.isAlive()) {
    return;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  var now = Date.now();
  var pName = player.getName();
  var desired = getDesiredAmbientTrack(state);
  if (!desired) {
    if (state.currentAmbientStage !== null) {
      api.executeCommand(world, 'stopsound ' + pName + ' record');
      state.currentAmbientStage = null;
      state._ambientNextLoopAtMs = 0;
    }
    return;
  }
  if (state.currentAmbientStage !== desired.key) {
    api.executeCommand(world, 'stopsound ' + pName + ' record');
    state.currentAmbientStage = desired.key;
    state._ambientNextLoopAtMs = 0;
  }
  if (now >= (state._ambientNextLoopAtMs || 0)) {
    api.executeCommand(world, 'playsound ' + desired.sound + ' record ' + pName + ' ~ ~ ~ 0.85 1.0 0.85');
    state._ambientNextLoopAtMs = now + desired.durationMs;
  }
}
/**
 * Dual-path ray/cone check: finds an uncollected page within 3.8m of player eyes
 * when looking toward the page anchor/display with dot > 0.80 and unobstructed 3D sightline.
 */
function findPageEntryInPlayerCone(world, player) {
  if (!world || !player) {
    return null;
  }
  var state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return null;
  }
  var pages = state.activePages || [];
  if (!pages.length) {
    return null;
  }
  var yawRad = player.getRotation() * DEG_TO_RAD;
  var pitchRad = player.getPitch() * DEG_TO_RAD;
  var vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  var vy = -Math.sin(pitchRad);
  var vz = Math.cos(yawRad) * Math.cos(pitchRad);
  var ex = player.getX();
  var ey = player.getY() + PLAYER_EYE_HEIGHT;
  var ez = player.getZ();
  var bestEntry = null;
  var bestScore = -999;
  for (var i = 0; i < pages.length; i++) {
    var entry = pages[i];
    if (!entry || entry.collected) {
      continue;
    }
    var ax = entry.anchor.x + 0.5;
    var ay = entry.anchor.y + 0.5;
    var az = entry.anchor.z + 0.5;
    var dxA = ax - ex;
    var dyA = ay - ey;
    var dzA = az - ez;
    var distA = Math.sqrt(dxA * dxA + dyA * dyA + dzA * dzA);
    var dxD = entry.displayPos.x - ex;
    var dyD = entry.displayPos.y - ey;
    var dzD = entry.displayPos.z - ez;
    var distD = Math.sqrt(dxD * dxD + dyD * dyD + dzD * dzD);
    var minDist = Math.min(distA, distD);
    if (minDist > COLLECT_MAX_DIST) {
      continue;
    }
    var dotA = distA > 1e-4 ? (vx * dxA + vy * dyA + vz * dzA) / distA : 1.0;
    var dotD = distD > 1e-4 ? (vx * dxD + vy * dyD + vz * dzD) / distD : 1.0;
    var bestDot = Math.max(dotA, dotD);
    if (bestDot <= COLLECT_MIN_DOT) {
      continue;
    }
    if (!hasClearRay3D(world, ex, ey, ez, ax, ay, az)) {
      continue;
    }
    var score = bestDot * 2.0 - minDist * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }
  return bestEntry;
}
/**
 * Syncs hotbar Slot 8 with the player's collected pages stack.
 */
function syncCollectedPagesItem(world, player, customModelData) {
  if (!world || !player) {
    return;
  }
  var state = getState(world);
  var count = Math.max(0, Number(state.pagesCollected) || 0);
  if (count <= 0) {
    player.getInventory().setSlot(COLLECTED_PAGES_SLOT, world.createItem('minecraft:air', 1));
    return;
  }
  var cmd = Number(customModelData) || state._lastPageCmd || 1;
  state._lastPageCmd = cmd;
  var stack = world.createItem('minecraft:paper', count);
  stack.setCustomName('§f§lCollected Pages (' + count + '/8)');
  var titles = state.collectedTitles && state.collectedTitles.length ? state.collectedTitles : [];
  stack.setLore(titles.slice());
  var tag = stack.getNbt();
  tag.setInteger('CustomModelData', cmd);
  tag.setBoolean('SlenderCollectedPages', true);
  player.getInventory().setSlot(COLLECTED_PAGES_SLOT, stack);
  player.updatePlayerInventory();
}
function despawnPageDisplay(world, pageEntry, api) {
  var removed = false;
  if (pageEntry.displayUuid) {
    try {
      var ent = world.getEntity(String(pageEntry.displayUuid));
      if (ent && ent.isAlive()) {
        ent.despawn();
        removed = true;
      }
    } catch (err) {}
  }
  if (!removed && pageEntry.displayPos) {
    try {
      var pos = api.getIPos(pageEntry.displayPos.x, pageEntry.displayPos.y, pageEntry.displayPos.z);
      var nearby = world.getNearbyEntities(pos, 2, -1);
      if (nearby) {
        var arr = Java.from(nearby);
        for (var i = 0; i < arr.length; i++) {
          var e = arr[i];
          if (e && e.isAlive() && e.hasTag && e.hasTag(PAGE_DISPLAY_TAG)) {
            e.despawn();
          }
        }
      }
    } catch (err) {}
  }
}
/**
 * Idempotent page collection handler invoked by either scripted block click/interact
 * or player cone ray-check click/interact.
 */
function collectPage(world, player, pageEntry, API) {
  if (!world || !player || !pageEntry || pageEntry.collected) {
    return false;
  }
  var state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return false;
  }
  var api = getNpcApi(API);
  var now = Date.now();
  // Mark collected immediately to prevent double-counting on simultaneous block + player events
  pageEntry.collected = true;
  state.lastPageCollectMs = now;
  // Remove scripted anchor block
  try {
    var anchorBlock = world.getBlock(pageEntry.anchor.x, pageEntry.anchor.y, pageEntry.anchor.z);
    if (anchorBlock && !anchorBlock.isAir()) {
      anchorBlock.remove();
    }
  } catch (err) {}
  // Despawn flush item_display
  despawnPageDisplay(world, pageEntry, api);
  // Increment count & record collected lore
  state.pagesCollected = Math.min(8, (Number(state.pagesCollected) || 0) + 1);
  if (!state.collectedTitles) {
    state.collectedTitles = [];
  }
  state.collectedTitles.push('§8#' + state.pagesCollected + ' §7— §f' + pageEntry.title + ' §8(' + pageEntry.landmarkName + ')');
  // Update hotbar Slot 8 stack
  syncCollectedPagesItem(world, player, pageEntry.customModelData);
  // Crisp on-screen Pages: X / 8 subtitle
  var pName = player.getName();
  var subColor = state.pagesCollected >= 8 ? 'dark_red' : state.pagesCollected >= 6 ? 'red' : 'white';
  api.executeCommand(world, 'title ' + pName + ' times 5 35 10');
  api.executeCommand(world, 'title ' + pName + ' subtitle ' + JSON.stringify({
    text: 'Pages: ' + state.pagesCollected + ' / 8',
    color: subColor
  }));
  api.executeCommand(world, 'title ' + pName + ' title {"text":""}');
  if (state.pagesCollected < 8) {
    state.phase = GAME_PHASE.HUNTING;
    player.playSound(SOUNDS.PAGE_PICKUP, 1.0, 1.0);
    syncAmbientMusic(world, player, api);
  } else {
    // 8/8 collected -> Eerie total dead silence before final capture!
    state.phase = GAME_PHASE.EIGHTH_PAGE_SILENCE;
    state.eighthPageCollectedMs = now;
    state.matchEndTimeMs = now;
    state.peakStaticDuringHunt = state.maxStaticReached || 0.0;
    state.eighthCaptureDone = false;
    state._eighthOverlayStarted = false;
    state._victoryGuiOpened = false;
    stopAllSlenderSounds(world, player, api);
    clearPlayerDarkness(player);
    player.playSound(SOUNDS.PAGE_PICKUP, 1.0, 0.92);
  }
  return true;
}

/**
 * Scripted Flashlight Item Entry Script (`items/flashlight.js`).
 * Toggles the directional flashlight beam on right-click (`interact`), with debounce
 * and automatic guard when right-clicking a Slender page or Lobby Noticeboard.
 */
function safeCancel(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
}
function init(e) {
  if (!e || !e.item) {
    return;
  }
  if (isFlashlightItem(e.item)) {
    return;
  }
  configureFlashlightStack(e.item, 1.0, e.API);
}
function interact(e) {
  if (!e || !e.player) {
    return;
  }
  safeCancel(e);
  var world = e.player.getWorld();
  var state = getState(world);
  state.activePlayerName = e.player.getName();
  // Prioritize collecting a page in crosshair cone over toggling flashlight off mid-grab
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    var pageEntry = findPageEntryInPlayerCone(world, e.player);
    if (pageEntry && collectPage(world, e.player, pageEntry, e.API)) {
      return;
    }
  }
  toggleFlashlight(world, e.player, 'item_interact');
}
function toss(e) {
  if (!e || !e.player) {
    return;
  }
  safeCancel(e);
  giveFlashlightItem(e.player.getWorld(), e.player, e.API);
}

