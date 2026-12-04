/**
 * Oakside Park (Slender: The Eight Pages) — Shared World, Landmark, Page & Audio Configuration.
 * Verified against live Minecraft 1.20.1 world coordinates (.agent/landmarks.json).
 */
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
 * 8-of-10 Landmark Page Randomizer, Flush 64x64 ItemDisplay Spawner, Dual-Path Effortless Collection,
 * and Stage-Synchronized Ambient Audio Controller for Slender: The Eight Pages (Oakside Park).
 */
var MobEffects = Java.type('net.minecraft.world.effect.MobEffects');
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
 * Looks up an uncollected pageEntry at block coordinates (bx, by, bz) or by landmarkId.
 */
function findPageEntryAtBlock(world, bx, by, bz, landmarkIdFallback) {
  var state = getState(world);
  var pages = state.activePages || [];
  for (var i = 0; i < pages.length; i++) {
    var p = pages[i];
    if (!p || p.collected) {
      continue;
    }
    if (p.anchor.x === bx && p.anchor.y === by && p.anchor.z === bz) {
      return p;
    }
  }
  if (landmarkIdFallback != null) {
    var lmId = Number(landmarkIdFallback);
    for (var j = 0; j < pages.length; j++) {
      var p2 = pages[j];
      if (p2 && !p2.collected && p2.landmarkId === lmId) {
        return p2;
      }
    }
  }
  return null;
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
 * Scripted Page Anchor Block Entry Script (`blocks/slender-page.js`).
 * Effortlessly collects the page on either right-click (`interact`) or left-click (`clicked`).
 */
function tryCollectFromBlockEvent(e) {
  if (!e || !e.block || !e.player) {
    return false;
  }
  var block = e.block;
  var world = block.getWorld();
  var lmFallback = null;
  try {
    var sd = block.getStoreddata();
    if (sd && sd.has('landmarkId')) {
      lmFallback = sd.get('landmarkId');
    }
  } catch (err) {}
  var entry = findPageEntryAtBlock(world, block.getX(), block.getY(), block.getZ(), lmFallback);
  if (!entry) {
    return false;
  }
  return collectPage(world, e.player, entry, e.API);
}
function interact(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
  tryCollectFromBlockEvent(e);
}
function clicked(e) {
  tryCollectFromBlockEvent(e);
}

