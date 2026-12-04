var Thread = Java.type('java.lang.Thread');
var System = Java.type('java.lang.System');
var Runnable = Java.type('java.lang.Runnable');
var THREAD_NAME = 'npc-fast-tick';
var JOBS_KEY = 'fastTickJobs';
var THREAD_KEY = 'fastTickThread';
var BUSY_KEY = 'fastTickBusy';
var ERROR_KEY = 'fastTickError';
var SLEEP_MS = 20;
function interruptThread(thread) {
  if (!thread) {
    return;
  }
  try {
    thread.interrupt();
  } catch (err) {}
}
function threadsNamed(name) {
  var found = [];
  var threads = Java.from(Thread.getAllStackTraces().keySet().toArray());
  for (var i = 0; i < threads.length; i++) {
    var thread = threads[i];
    if (thread && thread.getName() === name && thread !== Thread.currentThread()) {
      found.push(thread);
    }
  }
  return found;
}
function stopThreadsNamed(name) {
  var threads = threadsNamed(name);
  for (var i = 0; i < threads.length; i++) {
    interruptThread(threads[i]);
  }
}
function getJobs(world) {
  return world.getTempdata().get(JOBS_KEY) || [];
}
function setJobs(world, jobs) {
  world.getTempdata().put(JOBS_KEY, jobs);
}
function getServer(world) {
  var level = world.getMCLevel();
  // m_7654_ = net.minecraft.server.level.ServerLevel#getServer
  return level.m_7654_();
}
function isThreadAlive(thread) {
  return !!(thread && thread.isAlive && thread.isAlive());
}
function resolveJobEntity(world, job) {
  if (job.entity && job.entity.isAlive && job.entity.isAlive()) {
    return job.entity;
  }
  if (job.uuid) {
    var found = world.getEntity(job.uuid);
    if (found && found.isAlive()) {
      return found;
    }
  }
  return null;
}
function runDueJobs(world, dt) {
  var jobs = getJobs(world);
  var kept = [];
  var now = System.nanoTime();
  for (var i = 0; i < jobs.length; i++) {
    var job = jobs[i];
    var entity = resolveJobEntity(world, job);
    if (!entity || !entity.isAlive()) {
      if (job.seenAlive) {
        continue;
      }
      kept.push(job);
      continue;
    }
    job.entity = entity;
    job.seenAlive = true;
    var periodNs = (job.periodMs || SLEEP_MS) * 1e6;
    if (job.lastRun && now - job.lastRun < periodNs) {
      kept.push(job);
      continue;
    }
    job.lastRun = now;
    try {
      job.onTick(entity, dt);
    } catch (err) {
      world.getTempdata().put(ERROR_KEY, job.id + ': ' + String(err));
    }
    kept.push(job);
  }
  setJobs(world, kept);
  if (!kept.length) {
    stopScheduler(world);
  }
}
function startScheduler(world) {
  var server = getServer(world);
  var thread = new Thread(new Runnable({
    run: function run() {
      try {
        var lastNanos = System.nanoTime();
        var _loop = function _loop() {
          if (!server) {
            return 1; // break
          }
          var now = System.nanoTime();
          var dt = Math.max(0.001, Math.min(0.05, (now - lastNanos) / 1e9));
          lastNanos = now;
          var busy = world.getTempdata().get(BUSY_KEY);
          if (!busy || now - busy > 250 * 1e6) {
            world.getTempdata().put(BUSY_KEY, now);
            server.execute(function () {
              try {
                runDueJobs(world, dt);
              } finally {
                world.getTempdata().remove(BUSY_KEY);
              }
            });
          }
          Thread.sleep(SLEEP_MS);
        };
        while (!Thread.currentThread().isInterrupted()) {
          if (_loop()) break;
        }
      } catch (err) {
        if (String(err).indexOf('InterruptedException') === -1) {
          world.getTempdata().put(ERROR_KEY, String(err));
        }
      }
    }
  }));
  thread.setName(THREAD_NAME);
  thread.setDaemon(true);
  world.getTempdata().put(THREAD_KEY, thread);
  thread.start();
}
function stopScheduler(world) {
  var stored = world.getTempdata().get(THREAD_KEY);
  interruptThread(stored);
  world.getTempdata().remove(THREAD_KEY);
  stopThreadsNamed(THREAD_NAME);
}
function ensureScheduler(world) {
  var living = threadsNamed(THREAD_NAME);
  if (living.length > 1) {
    for (var i = 1; i < living.length; i++) {
      interruptThread(living[i]);
    }
  }
  if (living.length >= 1 && living[0].isAlive()) {
    world.getTempdata().put(THREAD_KEY, living[0]);
    return;
  }
  var stored = world.getTempdata().get(THREAD_KEY);
  if (isThreadAlive(stored)) {
    return;
  }
  stopScheduler(world);
  startScheduler(world);
}
function subscribe(world, id, entityOrUuid, periodMs, onTick) {
  var entity = null;
  var uuid = entityOrUuid;
  if (entityOrUuid && entityOrUuid.getUUID) {
    entity = entityOrUuid;
    uuid = entityOrUuid.getUUID();
  }
  var jobs = getJobs(world);
  for (var i = 0; i < jobs.length; i++) {
    if (jobs[i].id === id) {
      jobs[i].uuid = uuid;
      jobs[i].entity = entity;
      jobs[i].periodMs = periodMs || SLEEP_MS;
      jobs[i].onTick = onTick;
      setJobs(world, jobs);
      ensureScheduler(world);
      return;
    }
  }
  jobs.push({
    id: id,
    uuid: uuid,
    entity: entity,
    periodMs: periodMs || SLEEP_MS,
    lastRun: 0,
    onTick: onTick
  });
  setJobs(world, jobs);
  ensureScheduler(world);
}

/**
 * Oakside Park (Slender: The Eight Pages) — Shared World, Landmark, Page & Audio Configuration.
 * Verified against live Minecraft 1.20.1 world coordinates (.agent/landmarks.json).
 */
var PARK_BOUNDS = {
  minX: -95,
  maxX: 95,
  minZ: -95,
  maxZ: 95,
  fenceCoord: 96,
  stalkMinX: -92,
  stalkMaxX: 92,
  stalkMinZ: -92,
  stalkMaxZ: 92,
  bedrockY: -63
};
var HOLDING_CHAMBER = {
  x: 0.5,
  y: -62,
  z: 112.5
};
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
var SLENDERMAN_NAME = 'Slenderman';
var SLENDERMAN_CLONE_TAB = 1;
var ENTITY_TYPE_NPC = 2;
var GAME_PHASE = {
  LOBBY: 'LOBBY',
  INTRO: 'INTRO',
  HUNTING: 'HUNTING',
  EIGHTH_PAGE_SILENCE: 'EIGHTH_PAGE_SILENCE',
  VICTORY: 'VICTORY',
  JUMPSCARE_DEFEAT: 'JUMPSCARE_DEFEAT'
};
function getNpcApi(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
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
function clearTrackedLightBlocks(world, lightBlocks) {
  if (!world) {
    return;
  }
  var coords = [];
  if (lightBlocks && lightBlocks.length) {
    for (var i = 0; i < lightBlocks.length; i++) {
      if (lightBlocks[i]) {
        coords.push(lightBlocks[i]);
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
            if (parsed[j]) {
              coords.push(parsed[j]);
            }
          }
        }
      }
      stored.remove(STORED_LIGHT_BLOCKS_KEY);
    }
  } catch (err) {}
  for (var k = 0; k < coords.length; k++) {
    var pos = coords[k];
    try {
      var b = world.getBlock(pos.x, pos.y, pos.z);
      if (b && b.getName() === 'minecraft:light') {
        b.remove();
      }
    } catch (err) {}
  }
}
/**
 * Resets match fields in-place on the live state object while preserving slendermanUuid
 * and any registered jumpscare callback.
 */
function resetMatchState(world, phase) {
  var state = getState(world);
  var nextPhase = phase || GAME_PHASE.LOBBY;
  var preservedUuid = state.slendermanUuid || readStoredSlendermanUuid(world);
  var preservedOnJumpscare = state.onJumpscare || null;
  clearTrackedLightBlocks(world, state.lightBlocks);
  state.phase = nextPhase;
  state.pagesCollected = 0;
  state.activePages = [];
  state.staticLevel = 0.0;
  state.maxStaticReached = 0.0;
  state.closestDistReached = 999;
  state.battery = 1.0;
  state.flashlightOn = nextPhase === GAME_PHASE.INTRO || nextPhase === GAME_PHASE.HUNTING;
  state.flashlightBlackoutUntilMs = 0;
  state.stamina = 1.0;
  state.sprintExhausted = false;
  state.slendermanUuid = preservedUuid;
  state.distToPlayer = 999;
  state.isObserved = false;
  state.hasLOS = false;
  state.viewDot = -1;
  state.justTeleported = false;
  state.nextTeleportAtMs = 0;
  state.lastTeleportMs = 0;
  state.lastStingMs = 0;
  state.glimpseHideAtMs = 0;
  state.matchStartTimeMs = nextPhase === GAME_PHASE.INTRO || nextPhase === GAME_PHASE.HUNTING ? Date.now() : 0;
  state.eighthPageCollectedMs = 0;
  state.eighthCaptureDone = false;
  state.jumpscareTriggered = false;
  state.jumpscareStartMs = 0;
  state.jumpscareTargetYaw = 0;
  state.jumpscareTargetPitch = 0;
  state.currentAmbientStage = null;
  state.lightBlocks = [];
  state.collectedTitles = [];
  state.lastPageCollectMs = 0;
  state.matchEndTimeMs = 0;
  state.peakStaticDuringHunt = 0.0;
  state.onJumpscare = preservedOnJumpscare;
  state._lastAiPages = 0;
  state._lastAiTickMs = 0;
  state._prevShockCond = false;
  state._wasLookingAtSpawn = false;
  state._glimpseSeen = false;
  state._lastPx = null;
  state._lastPz = null;
  state._jumpscareAudioGuiStarted = false;
  state._gameOverGuiOpened = false;
  state._eighthOverlayStarted = false;
  state._victoryGuiOpened = false;
  state._lastLightSig = '';
  var activePlayer = getActivePlayer(world);
  state.activePlayerName = activePlayer ? activePlayer.getName() : null;
  world.getTempdata().put(STATE_KEY, state);
  return state;
}
/**
 * Saves Slenderman's entity UUID to both runtime state and persistent world storeddata.
 */
function setSlendermanUuid(world, uuid) {
  var state = getState(world);
  var normalized = uuid ? String(uuid) : null;
  state.slendermanUuid = normalized;
  var stored = world.getStoreddata();
  if (normalized) {
    stored.put(STORED_UUID_KEY, normalized);
  } else if (stored.has(STORED_UUID_KEY)) {
    stored.remove(STORED_UUID_KEY);
  }
  return normalized;
}
function isSlendermanEntity(entity) {
  if (!entity || !entity.isAlive || !entity.isAlive()) {
    return false;
  }
  try {
    if (entity.getName && entity.getName() === SLENDERMAN_NAME) {
      return true;
    }
    if (entity.getDisplay && entity.getDisplay().getName() === SLENDERMAN_NAME) {
      return true;
    }
  } catch (err) {}
  return false;
}
function findAllSlendermanNpcs(world) {
  var matches = [];
  var raw = world.getAllEntities(ENTITY_TYPE_NPC);
  if (!raw) {
    return matches;
  }
  var entities = Java.from(raw);
  for (var i = 0; i < entities.length; i++) {
    var ent = entities[i];
    if (isSlendermanEntity(ent)) {
      matches.push(ent);
    }
  }
  return matches;
}
/**
 * Resolves the live Slenderman NPC by UUID if alive; falls back to scanning loaded NPCs
 * for name === 'Slenderman', deduplicating stray extras and updating slendermanUuid.
 */
function getSlendermanNpc(world) {
  var state = getState(world);
  var candidateUuid = state.slendermanUuid || readStoredSlendermanUuid(world);
  if (candidateUuid) {
    try {
      var byUuid = world.getEntity(candidateUuid);
      if (isSlendermanEntity(byUuid)) {
        if (state.slendermanUuid !== candidateUuid) {
          setSlendermanUuid(world, candidateUuid);
        }
        return byUuid;
      }
    } catch (err) {}
  }
  var all = findAllSlendermanNpcs(world);
  if (!all.length) {
    return null;
  }
  var primary = all[0];
  for (var i = 1; i < all.length; i++) {
    try {
      all[i].despawn();
    } catch (err) {}
  }
  setSlendermanUuid(world, primary.getUUID());
  return primary;
}
/**
 * Returns the single live Slenderman NPC, deduplicating any stray duplicates, or spawns one
 * fresh from MC Cloner tab 1 ('Slenderman') at HOLDING_CHAMBER if none exists.
 */
function ensureSlenderman(world, API) {
  var state = getState(world);
  var all = findAllSlendermanNpcs(world);
  if (all.length > 0) {
    var primary = null;
    if (state.slendermanUuid) {
      for (var i = 0; i < all.length; i++) {
        if (all[i].getUUID() === state.slendermanUuid) {
          primary = all[i];
          break;
        }
      }
    }
    if (!primary) {
      primary = all[0];
    }
    for (var _i = 0; _i < all.length; _i++) {
      if (all[_i].getUUID() !== primary.getUUID()) {
        try {
          all[_i].despawn();
        } catch (err) {}
      }
    }
    setSlendermanUuid(world, primary.getUUID());
    return primary;
  }
  var api = getNpcApi(API);
  var spawned = api.getClones().spawn(HOLDING_CHAMBER.x, HOLDING_CHAMBER.y, HOLDING_CHAMBER.z, SLENDERMAN_CLONE_TAB, SLENDERMAN_NAME, world);
  if (spawned) {
    setSlendermanUuid(world, spawned.getUUID());
    if (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) {
      parkSlendermanInChamber(world, spawned);
    }
  }
  return spawned || null;
}
/**
 * Teleports Slenderman into the isolated bedrock Holding Chamber (0.5, -62, 112.5)
 * and sets display visibility to 1 (invisible).
 */
function parkSlendermanInChamber(world, npc) {
  var targetNpc = npc || getSlendermanNpc(world);
  var state = getState(world);
  state.isObserved = false;
  state.hasLOS = false;
  state.viewDot = -1;
  state.distToPlayer = 999;
  state.justTeleported = false;
  state.glimpseHideAtMs = 0;
  state._glimpseSeen = false;
  state._prevShockCond = false;
  state._wasLookingAtSpawn = false;
  if (!targetNpc || !targetNpc.isAlive()) {
    return false;
  }
  var dx = targetNpc.getX() - HOLDING_CHAMBER.x;
  var dy = targetNpc.getY() - HOLDING_CHAMBER.y;
  var dz = targetNpc.getZ() - HOLDING_CHAMBER.z;
  if (dx * dx + dy * dy + dz * dz > 0.25) {
    targetNpc.setPosition(HOLDING_CHAMBER.x, HOLDING_CHAMBER.y, HOLDING_CHAMBER.z);
  }
  targetNpc.setMotionX(0);
  targetNpc.setMotionY(0);
  targetNpc.setMotionZ(0);
  var display = targetNpc.getDisplay();
  if (display && display.getVisible() !== 1) {
    display.setVisible(1);
    targetNpc.updateClient();
  }
  return true;
}
/**
 * Triggers a temporary flashlight beam blackout/flicker for durationMs milliseconds.
 */
function triggerFlashlightFlicker(world, durationMs) {
  var state = getState(world);
  var dur = Math.max(0, Number(durationMs) || 0);
  var until = Date.now() + dur;
  state.flashlightBlackoutUntilMs = Math.max(state.flashlightBlackoutUntilMs || 0, until);
  return state.flashlightBlackoutUntilMs;
}
/**
 * Resolves the primary online player from world.getAllPlayers().
 */
function getActivePlayer(world) {
  var rawPlayers = world.getAllPlayers();
  if (!rawPlayers) {
    return null;
  }
  var players = Java.from(rawPlayers);
  if (!players.length) {
    return null;
  }
  var temp = world.getTempdata();
  var state = temp.get(STATE_KEY);
  if (state && state.activePlayerName) {
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      if (p && p.isAlive() && p.getName() === state.activePlayerName) {
        return p;
      }
    }
  }
  for (var _i2 = 0; _i2 < players.length; _i2++) {
    if (players[_i2] && players[_i2].isAlive()) {
      if (state) {
        state.activePlayerName = players[_i2].getName();
      }
      return players[_i2];
    }
  }
  return players[0];
}

/**
 * Authentic Psychological Stalking AI Engine for Slender: The Eight Pages (Oakside Park).
 * Handles 5-tier page aggression envelopes, 3D view-cone + true block raymarch LOS,
 * unblinking LivingEntity mannequin facing, smart tree-peeking stalk-position solver,
 * unseen creeping, shock stings, flashlight flicker blackouts, and sanity/static math.
 */
var DEG_TO_RAD = Math.PI / 180;
var RAD_TO_DEG = 180 / Math.PI;
var PLAYER_EYE_HEIGHT = 1.62;
var SLENDER_CHEST_HEIGHT = 2.2;
var SLENDER_MID_HEIGHT = 1.5;
var SLENDER_FACE_HEIGHT = 2.35;
var SLENDER_EYE_HEIGHT = 2.72;
/**
 * Returns the stalking aggression parameters for the current collected page count (0..7+).
 */
function getAggressionProfile(pages) {
  var count = Math.max(0, Number(pages) || 0);
  if (count <= 0) {
    return {
      minIntervalMs: 25000,
      maxIntervalMs: 35000,
      minDist: 44,
      maxDist: 60,
      behindProb: 0.30,
      creepSpeed: 0.0,
      staticMult: 0.40,
      blackoutAmbushProb: 0.0,
      isGlimpse: true
    };
  }
  if (count <= 2) {
    return {
      minIntervalMs: 11000,
      maxIntervalMs: 15000,
      minDist: 28,
      maxDist: 44,
      behindProb: 0.85,
      creepSpeed: 0.0,
      staticMult: 0.85,
      blackoutAmbushProb: 0.0,
      isGlimpse: false
    };
  }
  if (count <= 4) {
    return {
      minIntervalMs: 7500,
      maxIntervalMs: 11000,
      minDist: 18,
      maxDist: 32,
      behindProb: 0.65,
      creepSpeed: 1.6,
      staticMult: 1.15,
      blackoutAmbushProb: 0.0,
      isGlimpse: false
    };
  }
  if (count <= 6) {
    return {
      minIntervalMs: 4500,
      maxIntervalMs: 7500,
      minDist: 11,
      maxDist: 22,
      behindProb: 0.50,
      creepSpeed: 2.7,
      staticMult: 1.45,
      blackoutAmbushProb: 0.18,
      isGlimpse: false
    };
  }
  return {
    minIntervalMs: 2500,
    maxIntervalMs: 4500,
    minDist: 7,
    maxDist: 15,
    behindProb: 0.40,
    creepSpeed: 3.6,
    staticMult: 1.85,
    blackoutAmbushProb: 0.30,
    isGlimpse: false
  };
}
function randRange(minVal, maxVal) {
  return minVal + Math.random() * (maxVal - minVal);
}
function clamp(val, minVal, maxVal) {
  return Math.max(minVal, Math.min(maxVal, val));
}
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
 * Blocks that Slenderman's 3.48m body can stand/walk inside without clipping.
 */
function isPassableBodyBlock(block) {
  if (!block || block.isAir()) {
    return true;
  }
  var name = block.getName();
  if (name === 'minecraft:air' || name === 'minecraft:cave_air' || name === 'minecraft:void_air' || name === 'minecraft:light' || name === 'minecraft:grass' || name === 'minecraft:tall_grass' || name === 'minecraft:fern' || name === 'minecraft:large_fern' || name === 'minecraft:dead_bush' || name === 'minecraft:brown_mushroom' || name === 'minecraft:red_mushroom' || name === 'minecraft:moss_carpet' || name === 'minecraft:vine' || name === 'minecraft:glow_lichen') {
    return true;
  }
  if (name.indexOf('carpet') !== -1 || name.indexOf('button') !== -1 || name.indexOf('pressure_plate') !== -1 || name.indexOf('sign') !== -1) {
    return true;
  }
  return false;
}
/**
 * True if blockName is a legitimate solid floor material (rejects leaves, fences, walls, slabs, stairs, roofs, water, logs).
 */
function isValidFloorBlockName(name) {
  if (!name) {
    return false;
  }
  if (name === 'minecraft:air' || name === 'minecraft:cave_air' || name === 'minecraft:void_air' || name === 'minecraft:light' || name === 'minecraft:barrier' || name === 'minecraft:water' || name === 'minecraft:lava' || name === 'customnpcs:npcscripted') {
    return false;
  }
  if (name.indexOf('leaves') !== -1 || name.indexOf('iron_bars') !== -1 || name.indexOf('_wall') !== -1 || name.indexOf('fence') !== -1 || name.indexOf('slab') !== -1 || name.indexOf('stairs') !== -1 || name.indexOf('_log') !== -1 || name.indexOf('_wood') !== -1 || name.indexOf('trapdoor') !== -1 || name.indexOf('_door') !== -1 || name.indexOf('cauldron') !== -1 || name.indexOf('campfire') !== -1 || name.indexOf('lantern') !== -1 || name.indexOf('chain') !== -1 || name.indexOf('carpet') !== -1 || name.indexOf('sign') !== -1 || name.indexOf('lever') !== -1 || name.indexOf('button') !== -1 || name === 'minecraft:grass' || name === 'minecraft:tall_grass' || name === 'minecraft:fern' || name === 'minecraft:large_fern' || name === 'minecraft:dead_bush' || name === 'minecraft:brown_mushroom' || name === 'minecraft:red_mushroom' || name === 'minecraft:vine') {
    return false;
  }
  return true;
}
function isTrunkMaterial(name) {
  if (!name) {
    return false;
  }
  return name.indexOf('_log') !== -1 || name.indexOf('_wood') !== -1 || name.indexOf('basalt') !== -1;
}
function isWallCoverMaterial(name) {
  if (!name) {
    return false;
  }
  return name.indexOf('bricks') !== -1 || name.indexOf('concrete') !== -1 || name.indexOf('terracotta') !== -1 || name.indexOf('planks') !== -1 || name.indexOf('deepslate') !== -1 || name.indexOf('stone') !== -1 || name.indexOf('tuff') !== -1 || name.indexOf('quartz') !== -1 || name.indexOf('calcite') !== -1;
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
 * Computes 3D view-cone dot product, distance, true line-of-sight, and observation state.
 */
function computeObservation(world, player, npc) {
  var yawRad = player.getRotation() * DEG_TO_RAD;
  var pitchRad = player.getPitch() * DEG_TO_RAD;
  var vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  var vy = -Math.sin(pitchRad);
  var vz = Math.cos(yawRad) * Math.cos(pitchRad);
  var ex = player.getX();
  var ey = player.getY() + PLAYER_EYE_HEIGHT;
  var ez = player.getZ();
  var nx = npc.getX();
  var ny = npc.getY();
  var nz = npc.getZ();
  var tx = nx;
  var ty = ny + SLENDER_CHEST_HEIGHT;
  var tz = nz;
  var dx = tx - ex;
  var dy = ty - ey;
  var dz = tz - ez;
  var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  var ux = 0;
  var uy = 0;
  var uz = 1;
  if (dist > 1e-4) {
    var inv = 1.0 / dist;
    ux = dx * inv;
    uy = dy * inv;
    uz = dz * inv;
  }
  var dot = vx * ux + vy * uy + vz * uz;
  var display = npc.getDisplay();
  var visible = display ? display.getVisible() : 1;
  var hasLOS = false;
  if (dist < 68) {
    var rayChest = hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_CHEST_HEIGHT, nz);
    var rayMid = rayChest ? true : hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_MID_HEIGHT, nz);
    if (rayChest || rayMid) {
      hasLOS = true;
    } else if (visible === 0 && player.canSeeEntity(npc)) {
      hasLOS = hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_EYE_HEIGHT, nz);
    }
  }
  var isObserved = visible === 0 && hasLOS && dot > 0.45 && dist < 38;
  return {
    dist: dist,
    dot: dot,
    hasLOS: hasLOS,
    isObserved: isObserved,
    visible: visible,
    vx: vx,
    vy: vy,
    vz: vz,
    ux: ux,
    uy: uy,
    uz: uz
  };
}
/**
 * Rotates Slenderman's wrapper yaw AND underlying MC LivingEntity head/body yaw immediately
 * so his blank alabaster face and charcoal suit stare dead-on at the player with zero head-lag.
 */
function facePlayerImmediate(npc, player) {
  if (!npc || !player) {
    return 0;
  }
  var dx = player.getX() - npc.getX();
  var dz = player.getZ() - npc.getZ();
  var yaw = Math.atan2(-dx, dz) * RAD_TO_DEG;
  npc.setRotation(yaw);
  var mcEntity = npc.getMCEntity();
  if (mcEntity) {
    // m_146922_ = net.minecraft.world.entity.Entity#setYRot
    mcEntity.m_146922_(yaw);
    // f_19859_ = net.minecraft.world.entity.Entity#yRotO
    mcEntity.f_19859_ = yaw;
    // m_5616_ = net.minecraft.world.entity.LivingEntity#setYHeadRot
    mcEntity.m_5616_(yaw);
    // f_20886_ = net.minecraft.world.entity.LivingEntity#yHeadRotO
    mcEntity.f_20886_ = yaw;
    // m_5618_ = net.minecraft.world.entity.LivingEntity#setYBodyRot
    mcEntity.m_5618_(yaw);
    // f_20884_ = net.minecraft.world.entity.LivingEntity#yBodyRotO
    mcEntity.f_20884_ = yaw;
  }
  return yaw;
}
function hasFourBlockClearance(world, bx, groundY, bz) {
  for (var cy = groundY + 1; cy <= groundY + 4; cy++) {
    var b = world.getBlock(bx, cy, bz);
    if (!isPassableBodyBlock(b)) {
      return false;
    }
  }
  return true;
}
function isRoofOrDisallowedElevation(bx, groundY, bz) {
  // Natural Oakside Park terrain is [-60, -54]; only Watchtower elevated cabin floor is -53.
  if (groundY > -53) {
    return true;
  }
  if (groundY === -53) {
    var inWatchtowerCabin = bx >= -22 && bx <= -14 && bz >= 27 && bz <= 35;
    if (!inWatchtowerCabin) {
      return true;
    }
  }
  // Reject bathroom_complex roof / partition tops (floor is -56)
  if (bx >= 13 && bx <= 31 && bz >= 10 && bz <= 26 && groundY > -55) {
    return true;
  }
  // Reject generator_shed roof / equipment tops (floor is -56)
  if (bx >= 49 && bx <= 71 && bz >= -71 && bz <= -49 && groundY > -55) {
    return true;
  }
  // Reject drainage_tunnel embankment roof so Slenderman stalks inside the tunnel bore (-59)
  if (bx >= -11 && bx <= 3 && bz >= -76 && bz <= -60 && groundY > -57) {
    return true;
  }
  return false;
}
/**
 * Scans downward y = -48..-62 for a valid walkable solid floor with >= 4 vertical blocks of passable clearance,
 * strictly rejecting tree canopies, roofs, fences, walls, slabs, stairs, logs, water, and barriers.
 */
function resolveStalkGroundY(world, bx, bz) {
  if (bx < PARK_BOUNDS.stalkMinX || bx > PARK_BOUNDS.stalkMaxX || bz < PARK_BOUNDS.stalkMinZ || bz > PARK_BOUNDS.stalkMaxZ) {
    return null;
  }
  // Inside the drainage tunnel bore, check the lower tunnel floor first
  var inTunnelFootprint = bx >= -11 && bx <= 3 && bz >= -76 && bz <= -60;
  var startY = inTunnelFootprint ? -57 : -48;
  for (var y = startY; y >= -62; y--) {
    if (isRoofOrDisallowedElevation(bx, y, bz)) {
      continue;
    }
    var floorBlock = world.getBlock(bx, y, bz);
    if (!floorBlock || floorBlock.isAir()) {
      continue;
    }
    if (!isValidFloorBlockName(floorBlock.getName())) {
      continue;
    }
    if (!hasFourBlockClearance(world, bx, y, bz)) {
      continue;
    }
    return y;
  }
  return null;
}
function scoreTreePeekAndCover(world, bx, groundY, bz) {
  var bonus = 0;
  var checkY = groundY + 2;
  for (var ox = -2; ox <= 2; ox++) {
    for (var oz = -2; oz <= 2; oz++) {
      if (ox === 0 && oz === 0) {
        continue;
      }
      var distManhattan = Math.abs(ox) + Math.abs(oz);
      if (distManhattan > 3) {
        continue;
      }
      var b = world.getBlock(bx + ox, checkY, bz + oz);
      if (!b || b.isAir()) {
        continue;
      }
      var name = b.getName();
      if (isTrunkMaterial(name)) {
        bonus += distManhattan <= 2 ? 12 : 5;
        return Math.min(bonus, 18);
      }
      if (isWallCoverMaterial(name)) {
        bonus += distManhattan <= 2 ? 8 : 3;
      }
    }
  }
  return Math.min(bonus, 16);
}
function getPlayerReferenceDirection(player, state) {
  var yawRad = player.getRotation() * DEG_TO_RAD;
  var lookX = -Math.sin(yawRad);
  var lookZ = Math.cos(yawRad);
  if (state && typeof state._moveDirX === 'number' && typeof state._moveDirZ === 'number') {
    var mx = state._moveDirX;
    var mz = state._moveDirZ;
    var mLen = Math.sqrt(mx * mx + mz * mz);
    if (mLen > 0.25) {
      var bx = lookX * 0.55 + mx / mLen * 0.45;
      var bz = lookZ * 0.55 + mz / mLen * 0.45;
      var bLen = Math.sqrt(bx * bx + bz * bz);
      if (bLen > 1e-4) {
        return {
          x: bx / bLen,
          z: bz / bLen
        };
      }
    }
  }
  return {
    x: lookX,
    z: lookZ
  };
}
/**
 * Samples 28 candidate (x, z) points in [minDist, maxDist] within PARK_BOUNDS (-92..92),
 * enforcing roof/canopy rejection, 4-block vertical clearance, anti-pop-in LOS filtering,
 * and tree-peek cover scoring.
 */
function findStalkPosition(world, player, pages, allowBlackoutAmbush) {
  var state = getState(world);
  var profile = getAggressionProfile(pages);
  var refDir = getPlayerReferenceDirection(player, state);
  var baseAngle = Math.atan2(refDir.z, refDir.x);
  var yawRad = player.getRotation() * DEG_TO_RAD;
  var pitchRad = player.getPitch() * DEG_TO_RAD;
  var vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  var vy = -Math.sin(pitchRad);
  var vz = Math.cos(yawRad) * Math.cos(pitchRad);
  var px = player.getX();
  var py = player.getY();
  var pz = player.getZ();
  var ex = px;
  var ey = py + PLAYER_EYE_HEIGHT;
  var ez = pz;
  var best = null;
  var totalSamples = 28;
  for (var i = 0; i < totalSamples; i++) {
    var isBehind = Math.random() < profile.behindProb;
    var degOffset = isBehind ? randRange(110, 180) : randRange(45, 105);
    var sign = Math.random() < 0.5 ? -1 : 1;
    var theta = baseAngle + sign * degOffset * DEG_TO_RAD;
    var radius = randRange(profile.minDist, profile.maxDist);
    var rawX = px + Math.cos(theta) * radius;
    var rawZ = pz + Math.sin(theta) * radius;
    // Reflect inward if sampling near perimeter fence so candidates stay in the woods
    if (rawX < PARK_BOUNDS.stalkMinX || rawX > PARK_BOUNDS.stalkMaxX) {
      rawX = px - Math.cos(theta) * radius;
    }
    if (rawZ < PARK_BOUNDS.stalkMinZ || rawZ > PARK_BOUNDS.stalkMaxZ) {
      rawZ = pz - Math.sin(theta) * radius;
    }
    var bx = Math.floor(clamp(rawX, PARK_BOUNDS.stalkMinX, PARK_BOUNDS.stalkMaxX));
    var bz = Math.floor(clamp(rawZ, PARK_BOUNDS.stalkMinZ, PARK_BOUNDS.stalkMaxZ));
    var cx = bx + 0.5;
    var cz = bz + 0.5;
    var hdx = cx - px;
    var hdz = cz - pz;
    var hDist = Math.sqrt(hdx * hdx + hdz * hdz);
    if (hDist < Math.max(5.0, profile.minDist * 0.72) || hDist > profile.maxDist + 4.0) {
      continue;
    }
    var groundY = resolveStalkGroundY(world, bx, bz);
    if (groundY === null) {
      continue;
    }
    var cy = groundY + 1;
    var dx = cx - ex;
    var dy = cy + SLENDER_CHEST_HEIGHT - ey;
    var dz = cz - ez;
    var dist3D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    var candDot = (vx * dx + vy * dy + vz * dz) / dist3D;
    var canSee = hasClearRay3D(world, ex, ey, ez, cx, cy + SLENDER_CHEST_HEIGHT, cz) || hasClearRay3D(world, ex, ey, ez, cx, cy + SLENDER_MID_HEIGHT, cz);
    var usedBlackoutAmbush = false;
    if (candDot > 0.30 && canSee) {
      if (!allowBlackoutAmbush) {
        continue;
      }
      usedBlackoutAmbush = true;
    }
    var score = 10.0 + Math.random() * 4.0;
    score += scoreTreePeekAndCover(world, bx, groundY, bz);
    // Reward positions outside current view cone that DO have clear sightline when player turns around
    if (canSee && candDot <= 0.20) {
      score += 7.0;
    }
    // Slight preference for matching local elevation near player
    if (Math.abs(cy - py) <= 4) {
      score += 3.0;
    }
    if (!best || score > best.score) {
      best = {
        x: cx,
        y: cy,
        z: cz,
        groundY: groundY,
        dist: dist3D,
        dot: candDot,
        hasLOS: canSee,
        score: score,
        usedBlackoutAmbush: usedBlackoutAmbush
      };
    }
  }
  // Fallback sweep strictly behind player if tight terrain rejected all 28 samples
  if (!best) {
    for (var j = 0; j < 12; j++) {
      var deg = 135 + j % 6 * 15 * (j % 2 === 0 ? 1 : -1);
      var _theta = baseAngle + deg * DEG_TO_RAD;
      var r = (profile.minDist + profile.maxDist) * 0.5;
      var _bx = Math.floor(clamp(px + Math.cos(_theta) * r, PARK_BOUNDS.stalkMinX, PARK_BOUNDS.stalkMaxX));
      var _bz = Math.floor(clamp(pz + Math.sin(_theta) * r, PARK_BOUNDS.stalkMinZ, PARK_BOUNDS.stalkMaxZ));
      var _groundY = resolveStalkGroundY(world, _bx, _bz);
      if (_groundY === null) {
        continue;
      }
      var _cx = _bx + 0.5;
      var _cy = _groundY + 1;
      var _cz = _bz + 0.5;
      var _dx = _cx - ex;
      var _dy = _cy + SLENDER_CHEST_HEIGHT - ey;
      var _dz = _cz - ez;
      var _dist3D = Math.sqrt(_dx * _dx + _dy * _dy + _dz * _dz) || 1;
      var _candDot = (vx * _dx + vy * _dy + vz * _dz) / _dist3D;
      var _canSee = hasClearRay3D(world, ex, ey, ez, _cx, _cy + SLENDER_CHEST_HEIGHT, _cz);
      if (_candDot > 0.30 && _canSee && !allowBlackoutAmbush) {
        continue;
      }
      best = {
        x: _cx,
        y: _cy,
        z: _cz,
        groundY: _groundY,
        dist: _dist3D,
        dot: _candDot,
        hasLOS: _canSee,
        score: 1.0,
        usedBlackoutAmbush: _candDot > 0.30 && _canSee
      };
      break;
    }
  }
  return best;
}
function resolveCreepGroundY(world, bx, bz, curGroundY) {
  if (bx < PARK_BOUNDS.stalkMinX || bx > PARK_BOUNDS.stalkMaxX || bz < PARK_BOUNDS.stalkMinZ || bz > PARK_BOUNDS.stalkMaxZ) {
    return null;
  }
  var candidates = [curGroundY, curGroundY + 1, curGroundY - 1];
  for (var i = 0; i < candidates.length; i++) {
    var gy = candidates[i];
    if (gy < -62 || isRoofOrDisallowedElevation(bx, gy, bz)) {
      continue;
    }
    var floorBlock = world.getBlock(bx, gy, bz);
    if (!floorBlock || floorBlock.isAir()) {
      continue;
    }
    if (!isValidFloorBlockName(floorBlock.getName())) {
      continue;
    }
    if (!hasFourBlockClearance(world, bx, gy, bz)) {
      continue;
    }
    return gy;
  }
  return null;
}
function tryUnseenCreep(world, npc, player, creepSpeed, dt) {
  var nx = npc.getX();
  var ny = npc.getY();
  var nz = npc.getZ();
  var px = player.getX();
  var pz = player.getZ();
  var hdx = px - nx;
  var hdz = pz - nz;
  var hDist = Math.sqrt(hdx * hdx + hdz * hdz);
  if (hDist <= 1.75) {
    return false;
  }
  var step = Math.min(creepSpeed * dt, hDist - 1.72);
  if (step <= 0.001) {
    return false;
  }
  var baseAngle = Math.atan2(hdz, hdx);
  var curGroundY = Math.round(ny) - 1;
  var steerOffsets = [0, 0.65, -0.65, 1.15, -1.15];
  for (var i = 0; i < steerOffsets.length; i++) {
    var ang = baseAngle + steerOffsets[i];
    var tx = clamp(nx + Math.cos(ang) * step, PARK_BOUNDS.stalkMinX + 0.5, PARK_BOUNDS.stalkMaxX + 0.5);
    var tz = clamp(nz + Math.sin(ang) * step, PARK_BOUNDS.stalkMinZ + 0.5, PARK_BOUNDS.stalkMaxZ + 0.5);
    var bx = Math.floor(tx);
    var bz = Math.floor(tz);
    var nextGroundY = resolveCreepGroundY(world, bx, bz, curGroundY);
    if (nextGroundY !== null) {
      npc.setPosition(tx, nextGroundY + 1, tz);
      npc.setMotionX(0);
      npc.setMotionY(0);
      npc.setMotionZ(0);
      return true;
    }
  }
  return false;
}
function resolveCloseJumpscareSpot(world, px, py, pz, baseYawRad, distMeters) {
  var baseFloorY = Math.round(py) - 1;
  var angleDegs = [0, 35, -35, 70, -70, 110, -110, 145, -145, 180];
  var radii = [distMeters, Math.max(1.05, distMeters * 0.8)];
  for (var rIdx = 0; rIdx < radii.length; rIdx++) {
    var r = radii[rIdx];
    for (var aIdx = 0; aIdx < angleDegs.length; aIdx++) {
      var yaw = baseYawRad + angleDegs[aIdx] * DEG_TO_RAD;
      var cx = clamp(px + -Math.sin(yaw) * r, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6);
      var cz = clamp(pz + Math.cos(yaw) * r, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6);
      var bx = Math.floor(cx);
      var bz = Math.floor(cz);
      for (var dy = 1; dy >= -2; dy--) {
        var gy = baseFloorY + dy;
        var floor = world.getBlock(bx, gy, bz);
        if (!floor || floor.isAir() || !isValidFloorBlockName(floor.getName())) {
          continue;
        }
        var b1 = world.getBlock(bx, gy + 1, bz);
        var b2 = world.getBlock(bx, gy + 2, bz);
        var b3 = world.getBlock(bx, gy + 3, bz);
        if (isPassableBodyBlock(b1) && isPassableBodyBlock(b2) && isPassableBodyBlock(b3)) {
          return {
            x: cx,
            y: gy + 1,
            z: cz
          };
        }
      }
    }
  }
  return {
    x: clamp(px + -Math.sin(baseYawRad) * distMeters, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6),
    y: py,
    z: clamp(pz + Math.cos(baseYawRad) * distMeters, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6)
  };
}
/**
 * Teleports Slenderman cleanly in front of the player (clamped to walkable ground without clipping walls),
 * makes him visible, faces the player, and writes jumpscareTargetYaw/Pitch onto game state.
 */
function teleportInFrontOfPlayerForJumpscare(world, player, npc, distMeters) {
  var state = getState(world);
  var d = Number(distMeters) > 0 ? Number(distMeters) : 1.35;
  var px = player.getX();
  var py = player.getY();
  var pz = player.getZ();
  var yawRad = player.getRotation() * DEG_TO_RAD;
  var spot = resolveCloseJumpscareSpot(world, px, py, pz, yawRad, d);
  if (npc && npc.isAlive()) {
    npc.setPosition(spot.x, spot.y, spot.z);
    npc.setMotionX(0);
    npc.setMotionY(0);
    npc.setMotionZ(0);
    var display = npc.getDisplay();
    if (display && display.getVisible() !== 0) {
      display.setVisible(0);
    }
    facePlayerImmediate(npc, player);
    npc.updateClient();
  }
  var ddx = spot.x - px;
  var ddy = spot.y + SLENDER_FACE_HEIGHT - (py + PLAYER_EYE_HEIGHT);
  var ddz = spot.z - pz;
  var hLen = Math.sqrt(ddx * ddx + ddz * ddz) || 0.001;
  var targetYaw = Math.atan2(-ddx, ddz) * RAD_TO_DEG;
  var targetPitch = Math.atan2(-ddy, hLen) * RAD_TO_DEG;
  state.jumpscareTargetYaw = targetYaw;
  state.jumpscareTargetPitch = targetPitch;
  state.distToPlayer = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
  return {
    x: spot.x,
    y: spot.y,
    z: spot.z,
    yaw: targetYaw,
    pitch: targetPitch
  };
}
function updatePlayerMovementTracking(player, state) {
  var px = player.getX();
  var pz = player.getZ();
  if (state._lastPx !== null && state._lastPz !== null) {
    var dx = px - state._lastPx;
    var dz = pz - state._lastPz;
    var stepLen = Math.sqrt(dx * dx + dz * dz);
    if (stepLen > 0.03 && stepLen < 4.0) {
      state._moveDirX = state._moveDirX * 0.6 + dx / stepLen * 0.4;
      state._moveDirZ = state._moveDirZ * 0.6 + dz / stepLen * 0.4;
    }
  }
  state._lastPx = px;
  state._lastPz = pz;
}
/**
 * Primary 50ms stalking AI tick invoked by Slenderman's fast-tick loop.
 */
function tickSlendermanAI(world, npc, dtSeconds) {
  if (!world || !npc || !npc.isAlive()) {
    return;
  }
  var state = getState(world);
  var now = Date.now();
  var dt = clamp(Number(dtSeconds) || 0.05, 0.005, 0.25);
  var player = getActivePlayer(world);
  if (!player || !player.isAlive()) {
    return;
  }
  updatePlayerMovementTracking(player, state);
  var phase = state.phase;
  // LOBBY or VICTORY: keep Slenderman parked silently in the bedrock Holding Chamber
  if (phase === GAME_PHASE.LOBBY || phase === GAME_PHASE.VICTORY) {
    parkSlendermanInChamber(world, npc);
    return;
  }
  // JUMPSCARE_DEFEAT: hold visible mannequin stare during 1.5s capture, then stay parked once Game Over GUI opens
  if (phase === GAME_PHASE.JUMPSCARE_DEFEAT) {
    if (state._gameOverGuiOpened) {
      parkSlendermanInChamber(world, npc);
      return;
    }
    var display = npc.getDisplay();
    if (display && display.getVisible() !== 0) {
      display.setVisible(0);
      npc.updateClient();
    }
    facePlayerImmediate(npc, player);
    state.staticLevel = 1.0;
    return;
  }
  // EIGHTH_PAGE_SILENCE: eerie 4.5s total silence in chamber, then sudden 1.4m capture ambush
  if (phase === GAME_PHASE.EIGHTH_PAGE_SILENCE) {
    if (!state.eighthPageCollectedMs || state.eighthPageCollectedMs <= 0) {
      state.eighthPageCollectedMs = now;
    }
    var elapsedSilence = now - state.eighthPageCollectedMs;
    if (elapsedSilence < 4500) {
      state.staticLevel = 0.0;
      parkSlendermanInChamber(world, npc);
      return;
    }
    if (!state.eighthCaptureDone) {
      teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.4);
      state.staticLevel = 1.0;
      state.maxStaticReached = 1.0;
      state.eighthCaptureDone = true;
      triggerFlashlightFlicker(world, 300);
      return;
    }
    facePlayerImmediate(npc, player);
    state.staticLevel = 1.0;
    return;
  }
  // INTRO or HUNTING: full psychological stalking AI
  var pages = Math.max(0, Number(state.pagesCollected) || 0);
  var profile = getAggressionProfile(pages);
  // Tighten teleport cadence immediately whenever a new page is picked up
  if (state._lastAiPages !== pages) {
    state._lastAiPages = pages;
    state.glimpseHideAtMs = 0;
    state._glimpseSeen = false;
    var tightenedNext = now + randRange(profile.minIntervalMs * 0.45, profile.maxIntervalMs * 0.75);
    if (!state.nextTeleportAtMs || state.nextTeleportAtMs > tightenedNext) {
      state.nextTeleportAtMs = tightenedNext;
    }
  }
  if (!state.nextTeleportAtMs || state.nextTeleportAtMs <= 0) {
    state.nextTeleportAtMs = now + randRange(profile.minIntervalMs, profile.maxIntervalMs);
  }
  var obs = computeObservation(world, player, npc);
  // 0-page distant glimpse vanish check (3.5s after glimpsed OR 6.0s after spawning)
  if (profile.isGlimpse && obs.visible === 0 && state.glimpseHideAtMs > 0) {
    if (!state._glimpseSeen && obs.hasLOS && obs.dot > 0.35 && obs.dist < 64) {
      state._glimpseSeen = true;
      state.glimpseHideAtMs = Math.min(state.glimpseHideAtMs, now + 3500);
    }
    if (now >= state.glimpseHideAtMs) {
      parkSlendermanInChamber(world, npc);
      state.nextTeleportAtMs = now + randRange(profile.minIntervalMs, profile.maxIntervalMs);
      obs = computeObservation(world, player, npc);
    }
  }
  // Scheduled Stalking Teleport
  if (now >= state.nextTeleportAtMs) {
    var rollBlackout = profile.blackoutAmbushProb > 0 && Math.random() < profile.blackoutAmbushProb;
    // Never awkwardly vanish right while the player is actively staring at Slenderman unless blackout ambush triggers
    if (obs.isObserved && !rollBlackout && !profile.isGlimpse) {
      state.nextTeleportAtMs = now + 350;
    } else {
      var targetPos = findStalkPosition(world, player, pages, rollBlackout);
      if (targetPos) {
        if (targetPos.usedBlackoutAmbush || rollBlackout) {
          triggerFlashlightFlicker(world, 220);
        }
        if (targetPos.dist < 18) {
          triggerFlashlightFlicker(world, 180);
        }
        npc.setPosition(targetPos.x, targetPos.y, targetPos.z);
        npc.setMotionX(0);
        npc.setMotionY(0);
        npc.setMotionZ(0);
        var _display = npc.getDisplay();
        if (_display && _display.getVisible() !== 0) {
          _display.setVisible(0);
        }
        facePlayerImmediate(npc, player);
        npc.updateClient();
        state.lastTeleportMs = now;
        state.justTeleported = true;
        state._wasLookingAtSpawn = false;
        state._prevShockCond = false;
        if (profile.isGlimpse) {
          state.glimpseHideAtMs = now + 6000;
          state._glimpseSeen = false;
          state.nextTeleportAtMs = now + 6000 + randRange(profile.minIntervalMs, profile.maxIntervalMs);
        } else {
          state.glimpseHideAtMs = 0;
          state.nextTeleportAtMs = now + randRange(profile.minIntervalMs, profile.maxIntervalMs);
        }
        obs = computeObservation(world, player, npc);
      } else {
        state.nextTeleportAtMs = now + 1200;
      }
    }
  }
  // Unseen Creeping (pages >= 3): glides silently when unseen, freezes instantly when observed
  if (obs.visible === 0 && profile.creepSpeed > 0 && !obs.isObserved && obs.dist > 1.7) {
    if (tryUnseenCreep(world, npc, player, profile.creepSpeed, dt)) {
      obs = computeObservation(world, player, npc);
    }
  }
  // Unblinking Mannequin Facing whenever active/visible
  if (obs.visible === 0) {
    facePlayerImmediate(npc, player);
  }
  // Publish live observation metrics to shared game state
  state.distToPlayer = obs.visible === 0 ? obs.dist : 999;
  state.isObserved = obs.isObserved;
  state.hasLOS = obs.visible === 0 ? obs.hasLOS : false;
  state.viewDot = obs.dot;
  // Shock Sting on sudden close visual discovery after teleport
  var shockCond = obs.visible === 0 && obs.hasLOS && obs.dot > 0.55 && obs.dist < 22;
  if (shockCond && !state._prevShockCond && state.justTeleported) {
    if (now - (state.lastStingMs || 0) > 18000) {
      player.playSound(SOUNDS.SCARE_STING, 1.0, 1.0);
      state.lastStingMs = now;
      triggerFlashlightFlicker(world, 160);
    }
    state.justTeleported = false;
  }
  if (obs.isObserved) {
    state._wasLookingAtSpawn = true;
  } else if (state._wasLookingAtSpawn && obs.dot < 0.25) {
    state.justTeleported = false;
    state._wasLookingAtSpawn = false;
  }
  state._prevShockCond = shockCond;
  // Static / Sanity Accumulation & Recovery
  if (obs.visible === 0 && obs.dist < state.closestDistReached) {
    state.closestDistReached = obs.dist;
  }
  if (obs.isObserved) {
    state.staticLevel += dt * profile.staticMult * Math.pow(Math.max(0.12, 1.0 - obs.dist / 40.0), 1.6) * 0.85;
  }
  if (obs.dist < 4.5 && obs.visible === 0) {
    state.staticLevel += dt * (4.5 - obs.dist) * 0.28;
  }
  if (obs.dist < 2.0 && obs.visible === 0) {
    state.staticLevel = 1.0;
  }
  if (state.staticLevel < 1.0 && !obs.isObserved && (obs.visible !== 0 || obs.dist >= 5.5)) {
    state.staticLevel = Math.max(0, state.staticLevel - dt * 0.14);
  }
  state.staticLevel = clamp(state.staticLevel, 0.0, 1.0);
  if (state.staticLevel > state.maxStaticReached) {
    state.maxStaticReached = state.staticLevel;
  }
  // Trigger Jumpscare Defeat when static saturates at 1.0
  if (state.staticLevel >= 1.0 && !state.jumpscareTriggered && (phase === GAME_PHASE.INTRO || phase === GAME_PHASE.HUNTING)) {
    state.staticLevel = 1.0;
    state.maxStaticReached = 1.0;
    state.jumpscareTriggered = true;
    state.phase = GAME_PHASE.JUMPSCARE_DEFEAT;
    if (!state.jumpscareStartMs) {
      state.jumpscareStartMs = now;
    }
    teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.35);
    triggerFlashlightFlicker(world, 350);
    if (typeof state.onJumpscare === 'function') {
      try {
        state.onJumpscare(world, player, npc, state);
      } catch (err) {}
    }
  }
}

/**
 * Slenderman CustomNPC Entry Script (`npcs/slenderman.js`).
 * Enforces complete vanilla silence, invulnerability, and binds the 50ms fast-tick stalking AI.
 */
var FAST_TICK_JOB_ID = 'slenderman-ai';
var FAST_TICK_PERIOD_MS = 50;
var AI_API_KEY = 'slenderAiApi';
function publishAiApi(world, force) {
  var temp = world.getTempdata();
  if (force || !temp.has(AI_API_KEY)) {
    temp.put(AI_API_KEY, {
      GAME_PHASE: GAME_PHASE,
      getState: getState,
      resetMatchState: resetMatchState,
      getSlendermanNpc: getSlendermanNpc,
      ensureSlenderman: ensureSlenderman,
      parkSlendermanInChamber: parkSlendermanInChamber,
      triggerFlashlightFlicker: triggerFlashlightFlicker,
      getAggressionProfile: getAggressionProfile,
      hasClearRay3D: hasClearRay3D,
      computeObservation: computeObservation,
      facePlayerImmediate: facePlayerImmediate,
      resolveStalkGroundY: resolveStalkGroundY,
      findStalkPosition: findStalkPosition,
      teleportInFrontOfPlayerForJumpscare: teleportInFrontOfPlayerForJumpscare,
      tickSlendermanAI: tickSlendermanAI
    });
  }
}
function enforceSilenceAndImmobilize(npc) {
  if (!npc || !npc.isAlive()) {
    return;
  }
  var advanced = npc.getAdvanced();
  if (advanced) {
    for (var s = 0; s <= 4; s++) {
      advanced.setSound(s, '');
    }
  }
  var ai = npc.getAi();
  if (ai) {
    ai.setMovingType(0);
    ai.setStandingType(1);
    ai.setReturnsHome(false);
    ai.setWalkingSpeed(0);
    ai.setRetaliateType(3);
  }
  var stats = npc.getStats();
  if (stats) {
    stats.setAggroRange(0);
  }
  var mcEntity = npc.getMCEntity();
  if (mcEntity) {
    // m_20067_ = net.minecraft.world.entity.Entity#isSilent
    var alreadySilent = mcEntity.m_20067_();
    if (!alreadySilent) {
      // m_20225_ = net.minecraft.world.entity.Entity#setSilent
      mcEntity.m_20225_(true);
    }
  }
}
function onFastTick(npc, schedulerDt) {
  if (!npc || !npc.isAlive()) {
    return;
  }
  var world = npc.getWorld();
  var state = getState(world);
  var now = Date.now();
  var realDt = schedulerDt || 0.05;
  if (state._lastAiTickMs > 0) {
    realDt = Math.max(0.005, Math.min(0.20, (now - state._lastAiTickMs) / 1000));
  }
  state._lastAiTickMs = now;
  tickSlendermanAI(world, npc, realDt);
}
function init(e) {
  var npc = e.npc;
  var world = npc.getWorld();
  enforceSilenceAndImmobilize(npc);
  setSlendermanUuid(world, npc.getUUID());
  publishAiApi(world, true);
  subscribe(world, FAST_TICK_JOB_ID, npc, FAST_TICK_PERIOD_MS, onFastTick);
}
function tick(e) {
  var npc = e.npc;
  var world = npc.getWorld();
  var mcEntity = npc.getMCEntity();
  if (mcEntity) {
    // m_20067_ = net.minecraft.world.entity.Entity#isSilent
    if (!mcEntity.m_20067_()) {
      // m_20225_ = net.minecraft.world.entity.Entity#setSilent
      mcEntity.m_20225_(true);
    }
  }
  var state = getState(world);
  if (state.slendermanUuid !== npc.getUUID()) {
    setSlendermanUuid(world, npc.getUUID());
  }
  publishAiApi(world, false);
  subscribe(world, FAST_TICK_JOB_ID, npc, FAST_TICK_PERIOD_MS, onFastTick);
}
function safeCancel(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
}
function damaged(e) {
  if (e) {
    e.damage = 0;
    e.clearTarget = true;
    safeCancel(e);
  }
}
function interact(e) {
  safeCancel(e);
}
function collide(e) {
  if (!e || !e.entity || !e.npc) {
    return;
  }
  var world = e.npc.getWorld();
  var state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return;
  }
  var typeName = String(e.entity.getTypeName ? e.entity.getTypeName() : '');
  if (typeName.indexOf('player') !== -1) {
    tickSlendermanAI(world, e.npc, 0.05);
  }
}

