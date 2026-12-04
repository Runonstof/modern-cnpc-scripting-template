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
function unsubscribe(world, id) {
  var jobs = getJobs(world);
  var kept = [];
  for (var i = 0; i < jobs.length; i++) {
    if (jobs[i].id !== id) {
      kept.push(jobs[i]);
    }
  }
  setJobs(world, kept);
  if (!kept.length) {
    stopScheduler(world);
  }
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
var SPAWN_CONFIG = {
  x: 0.5,
  y: -59,
  z: 88.5,
  yaw: 180,
  pitch: 0
};
var HOLDING_CHAMBER = {
  x: 0.5,
  y: -62,
  z: 112.5
};
var FLASHLIGHT_CUSTOM_MODEL_DATA = 9;
var LANDMARKS = [{
  id: 1,
  key: 'bathroom_complex',
  name: 'The Tiled Bathroom Complex',
  center: {
    x: 22,
    padY: -56,
    z: 18
  },
  footprint: {
    minX: 13,
    maxX: 31,
    minZ: 10,
    maxZ: 26
  },
  isIndoor: true,
  pageAnchor: {
    x: 21,
    y: -54,
    z: 18,
    facing: 'west',
    backingBlock: {
      x: 22,
      y: -54,
      z: 18,
      expectedMaterial: 'minecraft:quartz_bricks'
    },
    playerStandSpot: {
      x: 19,
      y: -55,
      z: 18,
      floorBlockY: -56
    }
  }
}, {
  id: 2,
  key: 'gnarled_tree',
  name: 'The Ancient Gnarled Dead Tree',
  center: {
    x: -14,
    padY: -57,
    z: -22
  },
  footprint: {
    minX: -23,
    maxX: -5,
    minZ: -31,
    maxZ: -13
  },
  isIndoor: false,
  pageAnchor: {
    x: -14,
    y: -55,
    z: -19,
    facing: 'south',
    backingBlock: {
      x: -14,
      y: -55,
      z: -20,
      expectedMaterial: 'minecraft:stripped_dark_oak_wood'
    },
    playerStandSpot: {
      x: -14,
      y: -56,
      z: -17,
      floorBlockY: -57
    }
  }
}, {
  id: 3,
  key: 'fuel_silos',
  name: 'Rusted Industrial Fuel Silos',
  center: {
    x: -62,
    padY: -56,
    z: -58
  },
  footprint: {
    minX: -73,
    maxX: -51,
    minZ: -69,
    maxZ: -47
  },
  isIndoor: false,
  pageAnchor: {
    x: -61,
    y: -54,
    z: -63,
    facing: 'west',
    backingBlock: {
      x: -60,
      y: -54,
      z: -63,
      expectedMaterial: 'minecraft:red_terracotta'
    },
    playerStandSpot: {
      x: -63,
      y: -55,
      z: -63,
      floorBlockY: -56
    }
  }
}, {
  id: 4,
  key: 'cross_walls',
  name: 'The Cross-Shaped Bunker Walls',
  center: {
    x: 62,
    padY: -58,
    z: -12
  },
  footprint: {
    minX: 52,
    maxX: 72,
    minZ: -22,
    maxZ: -2
  },
  isIndoor: false,
  pageAnchor: {
    x: 59,
    y: -56,
    z: -11,
    facing: 'south',
    backingBlock: {
      x: 59,
      y: -56,
      z: -12,
      expectedMaterial: 'minecraft:mossy_stone_bricks'
    },
    playerStandSpot: {
      x: 59,
      y: -57,
      z: -9,
      floorBlockY: -58
    }
  }
}, {
  id: 5,
  key: 'logging_camp',
  name: 'Abandoned Logging Camp & Timber Stacks',
  center: {
    x: -64,
    padY: -59,
    z: -12
  },
  footprint: {
    minX: -75,
    maxX: -53,
    minZ: -22,
    maxZ: -2
  },
  isIndoor: false,
  pageAnchor: {
    x: -56,
    y: -57,
    z: -11,
    facing: 'west',
    backingBlock: {
      x: -55,
      y: -57,
      z: -11,
      expectedMaterial: 'minecraft:spruce_planks'
    },
    playerStandSpot: {
      x: -58,
      y: -58,
      z: -11,
      floorBlockY: -59
    }
  }
}, {
  id: 6,
  key: 'drainage_tunnel',
  name: 'The Concrete Drainage Tunnel',
  center: {
    x: -4,
    padY: -59,
    z: -68
  },
  footprint: {
    minX: -15,
    maxX: 7,
    minZ: -76,
    maxZ: -60
  },
  isIndoor: true,
  pageAnchor: {
    x: -4,
    y: -57,
    z: -70,
    facing: 'south',
    backingBlock: {
      x: -4,
      y: -57,
      z: -71,
      expectedMaterial: 'minecraft:gray_concrete'
    },
    playerStandSpot: {
      x: -4,
      y: -58,
      z: -68,
      floorBlockY: -59
    }
  }
}, {
  id: 7,
  key: 'abandoned_campsite',
  name: 'Rusted Pickup Truck & Abandoned Campsite',
  center: {
    x: 58,
    padY: -58,
    z: 56
  },
  footprint: {
    minX: 48,
    maxX: 68,
    minZ: 47,
    maxZ: 65
  },
  isIndoor: false,
  pageAnchor: {
    x: 60,
    y: -56,
    z: 51,
    facing: 'south',
    backingBlock: {
      x: 60,
      y: -56,
      z: 50,
      expectedMaterial: 'minecraft:spruce_planks'
    },
    playerStandSpot: {
      x: 60,
      y: -57,
      z: 53,
      floorBlockY: -58
    }
  }
}, {
  id: 8,
  key: 'rock_spires',
  name: 'Jagged Monolith Rock Spires',
  center: {
    x: -58,
    padY: -56,
    z: 52
  },
  footprint: {
    minX: -68,
    maxX: -48,
    minZ: 42,
    maxZ: 62
  },
  isIndoor: false,
  pageAnchor: {
    x: -58,
    y: -54,
    z: 54,
    facing: 'south',
    backingBlock: {
      x: -58,
      y: -54,
      z: 53,
      expectedMaterial: 'minecraft:deepslate'
    },
    playerStandSpot: {
      x: -58,
      y: -55,
      z: 56,
      floorBlockY: -56
    }
  }
}, {
  id: 9,
  key: 'watchtower',
  name: 'Decrepit Wooden Watchtower / Ranger Shack',
  center: {
    x: -18,
    padY: -57,
    z: 32
  },
  footprint: {
    minX: -28,
    maxX: -8,
    minZ: 22,
    maxZ: 42
  },
  cabinFloorY: -53,
  isIndoor: true,
  pageAnchor: {
    x: -18,
    y: -51,
    z: 28,
    facing: 'south',
    backingBlock: {
      x: -18,
      y: -51,
      z: 27,
      expectedMaterial: 'minecraft:spruce_planks'
    },
    playerStandSpot: {
      x: -18,
      y: -52,
      z: 30,
      floorBlockY: -53
    }
  }
}, {
  id: 10,
  key: 'generator_shed',
  name: 'Collapsed Generator Shed & Radio Mast',
  center: {
    x: 60,
    padY: -56,
    z: -60
  },
  footprint: {
    minX: 49,
    maxX: 71,
    minZ: -71,
    maxZ: -49
  },
  isIndoor: true,
  pageAnchor: {
    x: 57,
    y: -54,
    z: -64,
    facing: 'south',
    backingBlock: {
      x: 57,
      y: -54,
      z: -65,
      expectedMaterial: 'minecraft:bricks'
    },
    playerStandSpot: {
      x: 57,
      y: -55,
      z: -62,
      floorBlockY: -56
    }
  }
}];
var PAGE_DESIGNS = [{
  pageNumber: 1,
  customModelData: 1,
  title: 'FOLLOWS',
  texture: 'slenderman:item/page_1'
}, {
  pageNumber: 2,
  customModelData: 2,
  title: 'NO NO NO NO NO NO',
  texture: 'slenderman:item/page_2'
}, {
  pageNumber: 3,
  customModelData: 3,
  title: "DON'T LOOK / OR IT TAKES YOU",
  texture: 'slenderman:item/page_3'
}, {
  pageNumber: 4,
  customModelData: 4,
  title: 'LEAVE ME ALONE',
  texture: 'slenderman:item/page_4'
}, {
  pageNumber: 5,
  customModelData: 5,
  title: 'HELP ME',
  texture: 'slenderman:item/page_5'
}, {
  pageNumber: 6,
  customModelData: 6,
  title: "CAN'T RUN",
  texture: 'slenderman:item/page_6'
}, {
  pageNumber: 7,
  customModelData: 7,
  title: 'ALWAYS WATCHES / NO EYES',
  texture: 'slenderman:item/page_7'
}, {
  pageNumber: 8,
  customModelData: 8,
  title: 'NO ESCAPE (8 / 8)',
  texture: 'slenderman:item/page_8'
}];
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
function getNpcApi$3(apiOverride) {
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
  var api = getNpcApi$3(API);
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
 * Convenience check for whether the flashlight is currently in a temporary flicker blackout.
 */
function isFlashlightBlackedOut(world) {
  var state = getState(world);
  return Date.now() < (state.flashlightBlackoutUntilMs || 0);
}
/**
 * Registers an optional callback invoked immediately when static reaches 1.0 and triggers JUMPSCARE_DEFEAT.
 */
function setJumpscareHandler(world, callback) {
  var state = getState(world);
  state.onJumpscare = typeof callback === 'function' ? callback : null;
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
 * Flashlight Item, Battery Drain, Electromagnetic Interference, Zero-Orphan Dynamic Light Beam,
 * and Finite Sprint / Stamina / Exhaustion Engine for Slender: The Eight Pages (Oakside Park).
 */
var Blocks = Java.type('net.minecraft.world.level.block.Blocks');
var BlockStateProperties = Java.type('net.minecraft.world.level.block.state.properties.BlockStateProperties');
var Integer = Java.type('java.lang.Integer');
var DEG_TO_RAD$2 = Math.PI / 180;
var PLAYER_EYE_HEIGHT$2 = 1.62;
var BEAM_STEP_BLOCKS = 0.45;
var BEAM_MAX_DIST = 13.5;
var BATTERY_DRAIN_PER_SEC = 1.0 / 540.0; // ~9 minutes active beam life
var TOGGLE_DEBOUNCE_MS = 150;
var PAGE_CLICK_GUARD_MS = 250;
var FLASHLIGHT_SLOT = 0;
var FLASHLIGHT_SCRIPT_PATH = 'items/flashlight.js';
function getNpcApi$2(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
function clamp$2(val, minVal, maxVal) {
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
  var api = getNpcApi$2(apiOverride);
  var bat = clamp$2(Number(battery != null ? battery : 1.0), 0.0, 1.0);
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
  var bat = clamp$2(Number(state.battery != null ? state.battery : 1.0), 0.0, 1.0);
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
function placeMcLightBlock(world, x, y, z, level) {
  var clampedLevel = Math.max(1, Math.min(15, Math.round(level)));
  var mcLevel = world.getMCLevel();
  var mcPos = world.getMCBlockPos(x, y, z);
  // f_152480_ = net.minecraft.world.level.block.Blocks#LIGHT
  var lightBlock = Blocks.f_152480_;
  // m_49966_ = net.minecraft.world.level.block.Block#defaultBlockState
  var defaultLightState = lightBlock.m_49966_();
  // f_61422_ = net.minecraft.world.level.block.state.properties.BlockStateProperties#LEVEL
  var levelProp = BlockStateProperties.f_61422_;
  // m_61124_ = net.minecraft.world.level.block.state.StateHolder#setValue
  var desiredState = defaultLightState.m_61124_(levelProp, Integer.valueOf(clampedLevel));
  // m_7731_ = net.minecraft.world.level.Level#setBlock
  mcLevel.m_7731_(mcPos, desiredState, 3);
}
function persistLightCoords(world, lightBlocks) {
  var stored = world.getStoreddata();
  if (!stored) {
    return;
  }
  if (!lightBlocks || !lightBlocks.length) {
    if (stored.has(STORED_LIGHT_BLOCKS_KEY)) {
      stored.remove(STORED_LIGHT_BLOCKS_KEY);
    }
    return;
  }
  var minimal = [];
  for (var i = 0; i < lightBlocks.length; i++) {
    var lb = lightBlocks[i];
    minimal.push({
      x: lb.x,
      y: lb.y,
      z: lb.z
    });
  }
  stored.put(STORED_LIGHT_BLOCKS_KEY, JSON.stringify(minimal));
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
function isBeamRayPassable(blockName) {
  if (!blockName) {
    return true;
  }
  if (blockName === 'minecraft:air' || blockName === 'minecraft:cave_air' || blockName === 'minecraft:void_air' || blockName === 'minecraft:light' || blockName === 'minecraft:barrier' || blockName === 'customnpcs:npcscripted' || blockName === 'minecraft:grass' || blockName === 'minecraft:tall_grass' || blockName === 'minecraft:fern' || blockName === 'minecraft:large_fern' || blockName === 'minecraft:dead_bush' || blockName === 'minecraft:vine' || blockName === 'minecraft:glow_lichen' || blockName === 'minecraft:moss_carpet' || blockName === 'minecraft:brown_mushroom' || blockName === 'minecraft:red_mushroom' || blockName === 'minecraft:iron_bars' || blockName === 'minecraft:chain') {
    return true;
  }
  if (blockName.indexOf('sign') !== -1 || blockName.indexOf('carpet') !== -1 || blockName.indexOf('button') !== -1 || blockName.indexOf('pressure_plate') !== -1 || blockName.indexOf('glass') !== -1) {
    return true;
  }
  return false;
}
function computeElectromagneticFlickerDrop(state, now) {
  if (state.staticLevel <= 0.35 && state.battery >= 0.15) {
    state._flickerOffUntilMs = 0;
    return false;
  }
  if (now < (state._flickerOffUntilMs || 0)) {
    return true;
  }
  if (now < (state._nextFlickerRollMs || 0)) {
    return false;
  }
  state._nextFlickerRollMs = now + 130;
  var prob = 0;
  if (state.staticLevel > 0.35) {
    prob += (state.staticLevel - 0.32) * 0.48;
  }
  if (state.battery < 0.15) {
    prob += (0.15 - state.battery) * 2.4;
  }
  if (Math.random() < prob) {
    state._flickerOffUntilMs = now + 55 + Math.floor(Math.random() * 95);
    return true;
  }
  return false;
}
/**
 * 50ms directional flashlight beam raymarch & zero-orphan minecraft:light placement.
 */
function updateFlashlightBeam(world, player, dtSeconds) {
  if (!world || !player || !player.isAlive()) {
    clearAllFlashlightLights(world);
    return;
  }
  var state = getState(world);
  var dt = clamp$2(Number(dtSeconds) || 0.05, 0.005, 0.25);
  var phase = state.phase;
  var now = Date.now();
  if (phase === GAME_PHASE.VICTORY || phase === GAME_PHASE.JUMPSCARE_DEFEAT) {
    clearAllFlashlightLights(world);
    return;
  }
  // Drain battery during active match phases when switched ON
  var drainsBattery = phase === GAME_PHASE.INTRO || phase === GAME_PHASE.HUNTING || phase === GAME_PHASE.EIGHTH_PAGE_SILENCE;
  if (state.flashlightOn && drainsBattery) {
    state.battery = Math.max(0.0, state.battery - BATTERY_DRAIN_PER_SEC * dt);
    if (state.battery <= 0.0) {
      state.battery = 0.0;
      state.flashlightOn = false;
      player.playSound(SOUNDS.FLASHLIGHT_CLICK, 0.9, 0.72);
      clearAllFlashlightLights(world);
      syncFlashlightItemDurability(world, player, true);
      return;
    }
    syncFlashlightItemDurability(world, player, false);
  }
  // Determine whether the beam should emit right now
  var captureCutout = phase === GAME_PHASE.EIGHTH_PAGE_SILENCE && state.eighthCaptureDone;
  var shouldEmit = state.flashlightOn && state.battery > 0 && !captureCutout && !isFlashlightBlackedOut(world) && !computeElectromagneticFlickerDrop(state, now);
  if (!shouldEmit) {
    if (state.lightBlocks && state.lightBlocks.length > 0) {
      clearAllFlashlightLights(world);
    }
    return;
  }
  // Build quick lookup map of currently tracked light blocks
  var oldList = state.lightBlocks || [];
  var oldMap = {};
  for (var i = 0; i < oldList.length; i++) {
    var op = oldList[i];
    if (op) {
      oldMap[op.x + ',' + op.y + ',' + op.z] = op;
    }
  }
  var yawRad = player.getRotation() * DEG_TO_RAD$2;
  var pitchRad = player.getPitch() * DEG_TO_RAD$2;
  var vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  var vy = -Math.sin(pitchRad);
  var vz = Math.cos(yawRad) * Math.cos(pitchRad);
  var ex = player.getX();
  var ey = player.getY() + PLAYER_EYE_HEIGHT$2;
  var ez = player.getZ();
  var steps = Math.floor(BEAM_MAX_DIST / BEAM_STEP_BLOCKS);
  var airCandidates = [];
  var prevBx = -999999;
  var prevBy = -999999;
  var prevBz = -999999;
  for (var s = 1; s <= steps; s++) {
    var dist = s * BEAM_STEP_BLOCKS;
    var bx = Math.floor(ex + vx * dist);
    var by = Math.floor(ey + vy * dist);
    var bz = Math.floor(ez + vz * dist);
    if (bx === prevBx && by === prevBy && bz === prevBz) {
      continue;
    }
    prevBx = bx;
    prevBy = by;
    prevBz = bz;
    if (by < -63 || by > 20) {
      break;
    }
    var block = world.getBlock(bx, by, bz);
    var bName = block ? block.getName() : 'minecraft:air';
    var key = bx + ',' + by + ',' + bz;
    if (bName === 'minecraft:air' || bName === 'minecraft:cave_air' || !!oldMap[key]) {
      airCandidates.push({
        x: bx,
        y: by,
        z: bz,
        dist: dist,
        key: key
      });
    }
    if (!isBeamRayPassable(bName)) {
      break;
    }
  }
  var desired = [];
  var desiredMap = {};
  var tipLevel = state.battery < 0.18 ? 9 : 14;
  if (airCandidates.length > 0) {
    var tip = airCandidates[airCandidates.length - 1];
    desired.push({
      x: tip.x,
      y: tip.y,
      z: tip.z,
      level: tipLevel,
      key: tip.key
    });
    desiredMap[tip.key] = true;
    if (airCandidates.length >= 4 && tip.dist >= 4.0) {
      var mid = airCandidates[Math.floor(airCandidates.length * 0.5)];
      if (mid && !desiredMap[mid.key]) {
        var midLevel = Math.max(6, tipLevel - 3);
        desired.push({
          x: mid.x,
          y: mid.y,
          z: mid.z,
          level: midLevel,
          key: mid.key
        });
        desiredMap[mid.key] = true;
      }
    }
  }
  // 1. Remove any previous light block NOT in the new desired set
  for (var r = 0; r < oldList.length; r++) {
    var oldPos = oldList[r];
    if (!oldPos) {
      continue;
    }
    var oKey = oldPos.x + ',' + oldPos.y + ',' + oldPos.z;
    if (!desiredMap[oKey]) {
      setMcBlockAirIfLight(world, oldPos.x, oldPos.y, oldPos.z);
    }
  }
  // 2. Place/update desired light blocks (only into air or our tracked light blocks)
  var placed = [];
  var sigParts = [];
  for (var d = 0; d < desired.length; d++) {
    var target = desired[d];
    var curBlock = world.getBlock(target.x, target.y, target.z);
    var curName = curBlock ? curBlock.getName() : '';
    if (curName !== 'minecraft:air' && curName !== 'minecraft:cave_air' && curName !== 'minecraft:light') {
      continue;
    }
    var existing = oldMap[target.key];
    if (!existing || curName !== 'minecraft:light' || existing.level !== target.level) {
      placeMcLightBlock(world, target.x, target.y, target.z, target.level);
    }
    placed.push({
      x: target.x,
      y: target.y,
      z: target.z,
      level: target.level
    });
    sigParts.push(target.key);
  }
  state.lightBlocks = placed;
  var nextSig = sigParts.join(';');
  if (state._lastLightSig !== nextSig) {
    state._lastLightSig = nextSig;
    persistLightCoords(world, placed);
  }
}
/**
 * Finite Sprint, Stamina Ceiling (by page count), Hunger-based Adventure Sprint Lock,
 * and Heavy Exhaustion Breathing Audio.
 */
function updateStamina(world, player, dtSeconds) {
  if (!world || !player || !player.isAlive()) {
    return;
  }
  var state = getState(world);
  var dt = clamp$2(Number(dtSeconds) || 0.05, 0.005, 0.25);
  var phase = state.phase;
  if (phase === GAME_PHASE.LOBBY || phase === GAME_PHASE.VICTORY || phase === GAME_PHASE.JUMPSCARE_DEFEAT) {
    state.stamina = 1.0;
    state.sprintExhausted = false;
    state._stamLastX = player.getX();
    state._stamLastZ = player.getZ();
    if (player.getHunger() !== 18) {
      player.setHunger(18);
    }
    return;
  }
  var pages = Math.max(0, Number(state.pagesCollected) || 0);
  var maxStamina = 1.0;
  if (pages >= 7) {
    maxStamina = 0.75;
  } else if (pages >= 5) {
    maxStamina = 0.85;
  }
  var px = player.getX();
  var pz = player.getZ();
  var moveDist = 0;
  if (typeof state._stamLastX === 'number' && typeof state._stamLastZ === 'number') {
    var dx = px - state._stamLastX;
    var dz = pz - state._stamLastZ;
    moveDist = Math.sqrt(dx * dx + dz * dz);
  }
  state._stamLastX = px;
  state._stamLastZ = pz;
  if (player.isSprinting() && !state.sprintExhausted) {
    state.stamina = Math.max(0.0, state.stamina - 0.11 * dt);
  } else if (moveDist > 0.02) {
    state.stamina = Math.min(maxStamina, state.stamina + 0.055 * dt);
  } else {
    state.stamina = Math.min(maxStamina, state.stamina + 0.09 * dt);
  }
  state.stamina = clamp$2(state.stamina, 0.0, maxStamina);
  if (state.stamina <= 0.05) {
    state.sprintExhausted = true;
    if (player.getHunger() !== 6) {
      player.setHunger(6);
    }
    if (player.isSprinting()) {
      var mcPlayer = player.getMCEntity();
      if (mcPlayer) {
        // m_6858_ = net.minecraft.world.entity.Entity#setSprinting
        mcPlayer.m_6858_(false);
      }
    }
  }
  if (state.sprintExhausted) {
    if (state.stamina >= 0.25) {
      state.sprintExhausted = false;
      player.setHunger(18);
    } else {
      if (player.getHunger() !== 6) {
        player.setHunger(6);
      }
      var now = Date.now();
      if (phase !== GAME_PHASE.EIGHTH_PAGE_SILENCE && now - (state._lastBreathMs || 0) >= 3400) {
        state._lastBreathMs = now;
        player.playSound(SOUNDS.BREATHING, 0.78, 1.0);
      }
    }
  } else if (player.getHunger() !== 18) {
    player.setHunger(18);
  }
}

/**
 * Authentic Psychological Stalking AI Engine for Slender: The Eight Pages (Oakside Park).
 * Handles 5-tier page aggression envelopes, 3D view-cone + true block raymarch LOS,
 * unblinking LivingEntity mannequin facing, smart tree-peeking stalk-position solver,
 * unseen creeping, shock stings, flashlight flicker blackouts, and sanity/static math.
 */
var DEG_TO_RAD$1 = Math.PI / 180;
var RAD_TO_DEG = 180 / Math.PI;
var PLAYER_EYE_HEIGHT$1 = 1.62;
var SLENDER_FACE_HEIGHT = 2.35;
function clamp$1(val, minVal, maxVal) {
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
function resolveCloseJumpscareSpot(world, px, py, pz, baseYawRad, distMeters) {
  var baseFloorY = Math.round(py) - 1;
  var angleDegs = [0, 35, -35, 70, -70, 110, -110, 145, -145, 180];
  var radii = [distMeters, Math.max(1.05, distMeters * 0.8)];
  for (var rIdx = 0; rIdx < radii.length; rIdx++) {
    var r = radii[rIdx];
    for (var aIdx = 0; aIdx < angleDegs.length; aIdx++) {
      var yaw = baseYawRad + angleDegs[aIdx] * DEG_TO_RAD$1;
      var cx = clamp$1(px + -Math.sin(yaw) * r, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6);
      var cz = clamp$1(pz + Math.cos(yaw) * r, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6);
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
    x: clamp$1(px + -Math.sin(baseYawRad) * distMeters, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6),
    y: py,
    z: clamp$1(pz + Math.cos(baseYawRad) * distMeters, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6)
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
  var yawRad = player.getRotation() * DEG_TO_RAD$1;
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
  var ddy = spot.y + SLENDER_FACE_HEIGHT - (py + PLAYER_EYE_HEIGHT$1);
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
var PAGE_SCRIPT_PATH = 'blocks/slender-page.js';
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
function getNpcApi$1(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
function shuffleCopy(arr) {
  var copy = arr.slice();
  for (var i = copy.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}
function facingToYaw(facing) {
  if (facing === 'south') {
    return 0;
  }
  if (facing === 'north') {
    return 180;
  }
  if (facing === 'west') {
    return 90;
  }
  if (facing === 'east') {
    return -90;
  }
  return 0;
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
  var api = getNpcApi$1(API);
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
  var api = getNpcApi$1(API);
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
 * Removes all scripted page anchor blocks across all 10 landmarks and kills all slender_page_display entities.
 */
function cleanupAllPages(world, API) {
  if (!world) {
    return;
  }
  getNpcApi$1(API);
  var state = getState(world);
  for (var i = 0; i < LANDMARKS.length; i++) {
    var anchor = LANDMARKS[i].pageAnchor;
    try {
      var b = world.getBlock(anchor.x, anchor.y, anchor.z);
      if (b && !b.isAir()) {
        b.remove();
      }
    } catch (err) {}
  }
  if (state.activePages && state.activePages.length) {
    for (var j = 0; j < state.activePages.length; j++) {
      var entry = state.activePages[j];
      if (entry && entry.displayUuid) {
        try {
          var ent = world.getEntity(String(entry.displayUuid));
          if (ent && ent.isAlive()) {
            ent.despawn();
          }
        } catch (err) {}
      }
    }
  }
  try {
    var rawAll = world.getAllEntities(-1);
    if (rawAll) {
      var all = Java.from(rawAll);
      for (var k = 0; k < all.length; k++) {
        var _ent = all[k];
        if (_ent && _ent.isAlive && _ent.isAlive() && _ent.hasTag && _ent.hasTag(PAGE_DISPLAY_TAG)) {
          _ent.despawn();
        }
      }
    }
  } catch (err) {}
  state.activePages = [];
}
/**
 * Shuffles the 10 verified Oakside Park landmarks to pick 8 random sites, shuffles page designs 1..8,
 * places invisible/passable glint=2 scripted anchor blocks, and spawns flush 64x64 item_display entities.
 */
function spawnRandomEightPages(world, API) {
  var api = getNpcApi$1(API);
  var state = getState(world);
  cleanupAllPages(world, api);
  var chosenLandmarks = shuffleCopy(LANDMARKS).slice(0, 8);
  var shuffledDesigns = shuffleCopy(PAGE_DESIGNS);
  var spawnedPages = [];
  for (var i = 0; i < 8; i++) {
    var lm = chosenLandmarks[i];
    var design = shuffledDesigns[i];
    var anchor = lm.pageAnchor;
    // 1. Place customnpcs:npcscripted and re-fetch BlockScriptedWrapper (IBlockScripted)
    world.getBlock(anchor.x, anchor.y, anchor.z).setBlock('customnpcs:npcscripted');
    var sb = world.getBlock(anchor.x, anchor.y, anchor.z);
    if (sb && typeof sb.setIsPassible === 'function') {
      sb.setIsPassible(true);
      sb.setHardness(-1);
      sb.setResistance(-1);
      sb.setLight(2);
      sb.setModel('minecraft:barrier');
      sb.setScale(0.01, 0.01, 0.01);
      var teNbt = sb.getBlockEntityNBT();
      var scriptTab = api.stringToNbt('{Script:"",Console:[],ScriptList:[{Line:"' + PAGE_SCRIPT_PATH + '"}]}');
      teNbt.setList('Scripts', [scriptTab]);
      teNbt.setBoolean('ScriptEnabled', true);
      teNbt.putString('ScriptLanguage', 'ECMAScript');
      sb.setTileEntityNBT(teNbt);
      var sd = sb.getStoreddata();
      if (sd) {
        sd.put('landmarkId', lm.id);
        sd.put('pageNumber', design.pageNumber);
      }
    }
    // 2. Spawn flush 64x64 paper item_display 0.03 blocks off the backingBlock face
    var dx = anchor.backingBlock.x - anchor.x;
    var dz = anchor.backingBlock.z - anchor.z;
    var dispX = anchor.x + 0.5 + dx * 0.47;
    var dispY = anchor.y + 0.5;
    var dispZ = anchor.z + 0.5 + dz * 0.47;
    var yaw = facingToYaw(anchor.facing);
    var disp = world.createEntity('minecraft:item_display');
    disp.setPosition(dispX, dispY, dispZ);
    disp.setRotation(yaw);
    disp.setPitch(0);
    disp.addTag(PAGE_DISPLAY_TAG);
    disp.spawn();
    var dnbt = disp.getEntityNbt();
    var displayPayload = api.stringToNbt('{item_display:"fixed",' + 'item:{id:"minecraft:paper",Count:1b,tag:{CustomModelData:' + design.customModelData + '}},' + 'transformation:{translation:[0.0f,0.0f,0.0f],left_rotation:[0.0f,0.0f,0.0f,1.0f],scale:[0.68f,0.82f,0.02f],right_rotation:[0.0f,0.0f,0.0f,1.0f]}}');
    dnbt.merge(displayPayload);
    disp.setEntityNbt(dnbt);
    // Re-assert exact position & facing after setEntityNbt merge
    disp.setPosition(dispX, dispY, dispZ);
    disp.setRotation(yaw);
    disp.setPitch(0);
    spawnedPages.push({
      index: i,
      landmarkId: lm.id,
      landmarkKey: lm.key,
      landmarkName: lm.name,
      anchor: {
        x: anchor.x,
        y: anchor.y,
        z: anchor.z,
        facing: anchor.facing
      },
      displayPos: {
        x: dispX,
        y: dispY,
        z: dispZ,
        yaw: yaw
      },
      pageNumber: design.pageNumber,
      customModelData: design.customModelData,
      title: design.title,
      displayUuid: disp.getUUID(),
      collected: false
    });
  }
  state.activePages = spawnedPages;
  return spawnedPages;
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
  var api = getNpcApi$1(API);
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
 * Game Director Lifecycle, Horror Static Feedback, Actionbar HUD, Jumpscare/Victory Sequences,
 * and Atmospheric VHS CustomGUIs (660, 661, 662, 663) for Slender: The Eight Pages (Oakside Park).
 */
var Component = Java.type('net.minecraft.network.chat.Component');
var RelativeMovement = Java.type('net.minecraft.world.entity.RelativeMovement');
var GUI_ID_TITLE = 660;
var GUI_ID_JUMPSCARE = 661;
var GUI_ID_GAME_OVER = 662;
var GUI_ID_VICTORY = 663;
var START_ITEM_SLOT = 4;
var TEX_LOBBY_BG = 'slenderman:textures/gui/lobby_bg.png';
var TEX_STATIC_1 = 'slenderman:textures/gui/static_overlay_1.png';
var TEX_STATIC_2 = 'slenderman:textures/gui/static_overlay_2.png';
var TEX_JUMPSCARE = 'slenderman:textures/gui/jumpscare_slender.png';
var COMP_BG_RECT = 101;
var COMP_STATIC_RECT = 102;
var COMP_OUTER_STATIC = 108;
var COMP_JUMPSCARE_MAIN = 110;
var COMP_JUMPSCARE_STATIC = 111;
function getNpcApi(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}
function clamp(val, minVal, maxVal) {
  return Math.max(minVal, Math.min(maxVal, val));
}
function formatDuration(ms) {
  var totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  var mins = Math.floor(totalSec / 60);
  var secs = totalSec % 60;
  var mm = mins < 10 ? '0' + mins : String(mins);
  var ss = secs < 10 ? '0' + secs : String(secs);
  return mm + ':' + ss;
}
/**
 * Teleports a ServerPlayer with exact client-side yaw/pitch synchronization.
 */
function teleportPlayerExact(player, x, y, z, yaw, pitch) {
  if (!player) {
    return;
  }
  var mcPlayer = player.getMCEntity();
  if (mcPlayer) {
    // f_8906_ = net.minecraft.server.level.ServerPlayer#connection
    var conn = mcPlayer.f_8906_;
    if (conn) {
      // m_9774_ = net.minecraft.server.network.ServerGamePacketListenerImpl#teleport
      conn.m_9774_(x, y, z, yaw, pitch);
      return;
    }
  }
  player.setPosition(x, y, z);
  player.setRotation(yaw);
  player.setPitch(pitch);
}
/**
 * Applies a smooth relative camera yaw/pitch tremor without snapping player X/Y/Z motion.
 */
function nudgePlayerCameraTremor(player, deltaYaw, deltaPitch) {
  if (!player) {
    return;
  }
  var mcPlayer = player.getMCEntity();
  if (!mcPlayer) {
    return;
  }
  // f_8906_ = net.minecraft.server.level.ServerPlayer#connection
  var conn = mcPlayer.f_8906_;
  if (!conn) {
    return;
  }
  // f_263752_ = net.minecraft.world.entity.RelativeMovement#ALL
  var relAll = RelativeMovement.f_263752_;
  // m_9780_ = net.minecraft.server.network.ServerGamePacketListenerImpl#teleport
  conn.m_9780_(0.0, 0.0, 0.0, deltaYaw, deltaPitch, relAll);
}
/**
 * Sends a zero-overhead actionbar packet directly to the player's HUD.
 */
function sendActionbar(player, message) {
  if (!player) {
    return;
  }
  var mcPlayer = player.getMCEntity();
  if (!mcPlayer) {
    return;
  }
  // m_237113_ = net.minecraft.network.chat.Component#literal
  var textComp = Component.m_237113_(String(message || ''));
  // m_5661_ = net.minecraft.world.entity.player.Player#displayClientMessage
  mcPlayer.m_5661_(textComp, true);
}
function isStartItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    var nbt = item.getNbt();
    return !!(nbt && nbt.has('SlenderStartItem') && nbt.getBoolean('SlenderStartItem'));
  } catch (err) {
    return false;
  }
}
function isCollectedPagesItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    var nbt = item.getNbt();
    return !!(nbt && nbt.has('SlenderCollectedPages') && nbt.getBoolean('SlenderCollectedPages'));
  } catch (err) {
    return false;
  }
}
function giveLobbyStarterItem(world, player) {
  if (!world || !player) {
    return null;
  }
  var item = world.createItem('minecraft:paper', 1);
  item.setCustomName('§c§lEnter Oakside Park §7[Right-Click]');
  item.setLore(['§7Slender: The Eight Pages', '§8Collect all §f8 Pages §8hidden in the woods.', '§8Do §cNOT §8stare at him.', '', '§eRight-click to open Title Screen']);
  var tag = item.getNbt();
  tag.setInteger('CustomModelData', 1);
  tag.setBoolean('SlenderStartItem', true);
  player.getInventory().setSlot(START_ITEM_SLOT, item);
  player.updatePlayerInventory();
  return item;
}
function clearPlayerInventory(world, player) {
  var inv = player.getInventory();
  var air = world.createItem('minecraft:air', 1);
  var size = inv.getSize();
  for (var i = 0; i < size; i++) {
    var cur = inv.getSlot(i);
    if (cur && !cur.isEmpty()) {
      inv.setSlot(i, air);
    }
  }
}
function ensureSlenderGamerules(world, API) {
  var api = getNpcApi(API);
  api.executeCommand(world, 'gamerule sendCommandFeedback false');
  api.executeCommand(world, 'gamerule commandBlockOutput false');
  api.executeCommand(world, 'gamerule doDaylightCycle false');
  api.executeCommand(world, 'gamerule doWeatherCycle false');
  api.executeCommand(world, 'gamerule doMobSpawning false');
  api.executeCommand(world, 'gamerule doPatrolSpawning false');
  api.executeCommand(world, 'gamerule doTraderSpawning false');
  api.executeCommand(world, 'gamerule doInsomnia false');
  api.executeCommand(world, 'gamerule mobGriefing false');
  api.executeCommand(world, 'gamerule naturalRegeneration false');
  api.executeCommand(world, 'gamerule keepInventory true');
  api.executeCommand(world, 'gamerule fallDamage false');
  api.executeCommand(world, 'weather clear');
  api.executeCommand(world, 'time set 18000');
}
/**
 * Restores a Dropped/Tossed protected Slender item (Flashlight, Starter Item, Collected Pages).
 */
function restoreProtectedLoadout(world, player, API) {
  if (!world || !player) {
    return;
  }
  var state = getState(world);
  var inv = player.getInventory();
  if (!isFlashlightItem(inv.getSlot(FLASHLIGHT_SLOT))) {
    giveFlashlightItem(world, player, API);
  }
  if (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) {
    if (!isStartItem(inv.getSlot(START_ITEM_SLOT))) {
      giveLobbyStarterItem(world, player);
    }
  } else if (state.pagesCollected > 0) {
    if (!isCollectedPagesItem(inv.getSlot(COLLECTED_PAGES_SLOT))) {
      syncCollectedPagesItem(world, player, state._lastPageCmd || 1);
    }
  }
}
// ============================================================================
// CUSTOM GUIS (660 Title, 661 Jumpscare/Static Overlay, 662 Game Over, 663 Win)
// ============================================================================
/**
 * Opens Title Screen ICustomGui (id = 660) with [ Begin Night ] button (id = 1).
 */
function openTitleGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  state._lastGuiOpenMs = Date.now();
  var gui = api.createCustomGui(GUI_ID_TITLE, 256, 256, false, player);
  gui.setDoesPauseGame(false);
  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);
  var hdr = gui.addLabel(201, '§f§lSLENDER: THE EIGHT PAGES', 8, 26, 240, 16, 0xffffff);
  hdr.setCentered(true);
  hdr.setScale(1.15);
  var sub = gui.addLabel(202, '§c— OAKSIDE PARK —', 16, 46, 224, 14, 0xcccccc);
  sub.setCentered(true);
  var l1 = gui.addLabel(203, '§7Find all §f8 Pages §7nailed across 10 landmarks.', 12, 78, 232, 12, 0xbbbbbb);
  l1.setCentered(true);
  var l2 = gui.addLabel(204, '§7Do §cNOT §7look directly at him in the trees.', 12, 96, 232, 12, 0xbbbbbb);
  l2.setCentered(true);
  var l3 = gui.addLabel(205, '§8[§eF §8/ §eRight-Click§8] Toggle Flashlight', 12, 122, 232, 12, 0x999999);
  l3.setCentered(true);
  var l4 = gui.addLabel(206, '§8Conserve battery & sprint stamina.', 12, 138, 232, 12, 0x999999);
  l4.setCentered(true);
  gui.addButton(1, '§c§l[ Begin Night ]', 53, 178, 150, 20);
  gui.addButton(2, '§7[ Stay at Gate ]', 68, 204, 120, 18);
  player.showCustomGui(gui);
  return gui;
}
/**
 * Opens Full-Screen Non-Pausing Jumpscare / VHS Static Overlay ICustomGui (id = 661).
 */
function openJumpscareOverlayGui(player, API, isWhiteoutStaticOnly) {
  if (!player) {
    return null;
  }
  var api = getNpcApi(API);
  var gui = api.createCustomGui(GUI_ID_JUMPSCARE, 256, 256, false, player);
  gui.setDoesPauseGame(false);
  // Wide outer static backdrop covering widescreen borders around the centered 256x256 portrait
  var outer = gui.addTexturedRect(COMP_OUTER_STATIC, TEX_STATIC_2, -160, -80, 256, 256);
  outer.setScale(2.25);
  var mainTex = isWhiteoutStaticOnly ? TEX_STATIC_2 : TEX_JUMPSCARE;
  gui.addTexturedRect(COMP_JUMPSCARE_MAIN, mainTex, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_JUMPSCARE_STATIC, TEX_STATIC_1, 0, 0, 256, 256);
  if (isWhiteoutStaticOnly) {
    var cap = gui.addLabel(220, '§f§k||||||§r §f§l8 / 8§r §f§k||||||', 16, 118, 224, 16, 0xffffff);
    cap.setCentered(true);
    cap.setScale(1.25);
  }
  player.showCustomGui(gui);
  return gui;
}
/**
 * Alternates Jumpscare GUI 661 textures between jumpscare_slender.png and static_overlay_2.png
 * to create a violent VHS frame-tearing effect during the 1500ms capture.
 */
function pulseJumpscareGuiFrame(player, frameIndex, isWhiteoutStaticOnly) {
  if (!player) {
    return;
  }
  var gui = player.getCustomGui();
  if (!gui || gui.getID() !== GUI_ID_JUMPSCARE) {
    return;
  }
  try {
    var mainComp = gui.getComponent(COMP_JUMPSCARE_MAIN);
    var overComp = gui.getComponent(COMP_JUMPSCARE_STATIC);
    if (isWhiteoutStaticOnly) {
      if (mainComp) {
        mainComp.setTexture(frameIndex % 2 === 0 ? TEX_STATIC_2 : TEX_STATIC_1);
      }
      if (overComp) {
        overComp.setTexture(frameIndex % 2 === 0 ? TEX_STATIC_1 : TEX_STATIC_2);
      }
    } else {
      if (mainComp) {
        mainComp.setTexture(frameIndex % 3 === 1 ? TEX_STATIC_2 : TEX_JUMPSCARE);
      }
      if (overComp) {
        overComp.setTexture(frameIndex % 2 === 0 ? TEX_STATIC_2 : TEX_STATIC_1);
      }
    }
    gui.update();
  } catch (err) {}
}
/**
 * Opens Game Over ICustomGui (id = 662) after Jumpscare Defeat.
 */
function openGameOverGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  var endMs = state.matchEndTimeMs || Date.now();
  var startMs = state.matchStartTimeMs || endMs;
  var elapsedStr = formatDuration(Math.max(0, endMs - startMs));
  var pages = Math.max(0, Number(state.pagesCollected) || 0);
  var closest = state.closestDistReached < 900 ? state.closestDistReached.toFixed(1) + 'm' : '—';
  var gui = api.createCustomGui(GUI_ID_GAME_OVER, 256, 256, false, player);
  gui.setDoesPauseGame(false);
  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);
  var title = gui.addLabel(201, '§4§lSIGNAL LOST', 16, 30, 224, 18, 0xff3333);
  title.setCentered(true);
  title.setScale(1.45);
  var sub = gui.addLabel(202, '§8TAPE CORRUPTED — OAKSIDE PARK', 16, 54, 224, 12, 0x888888);
  sub.setCentered(true);
  var pLbl = gui.addLabel(203, '§fPages Collected: §c§l' + pages + ' / 8', 16, 88, 224, 14, 0xffffff);
  pLbl.setCentered(true);
  var tLbl = gui.addLabel(204, '§7Survival Time: §f' + elapsedStr, 16, 110, 224, 14, 0xcccccc);
  tLbl.setCentered(true);
  var cLbl = gui.addLabel(205, '§8Closest Stalk Distance: §7' + closest, 16, 130, 224, 12, 0x999999);
  cLbl.setCentered(true);
  gui.addButton(1, '§c§l[ Try Again ]', 53, 170, 150, 20);
  gui.addButton(2, '§7[ Return to Park Gate ]', 53, 196, 150, 20);
  player.showCustomGui(gui);
  return gui;
}
/**
 * Opens Victory ICustomGui (id = 663) after surviving all 8 pages.
 */
function openVictoryGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  var endMs = state.matchEndTimeMs || Date.now();
  var startMs = state.matchStartTimeMs || endMs;
  var elapsedStr = formatDuration(Math.max(0, endMs - startMs));
  var closest = state.closestDistReached < 900 ? state.closestDistReached.toFixed(1) + 'm' : '—';
  var peakStatic = Math.round(clamp(state.peakStaticDuringHunt > 0 ? state.peakStaticDuringHunt : state.maxStaticReached || 0, 0, 1) * 100);
  var gui = api.createCustomGui(GUI_ID_VICTORY, 256, 256, false, player);
  gui.setDoesPauseGame(false);
  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);
  var hdr = gui.addLabel(201, '§f§l8 / 8 PAGES COLLECTED', 12, 26, 232, 16, 0xffffff);
  hdr.setCentered(true);
  hdr.setScale(1.2);
  var sub = gui.addLabel(202, '§a§lYOU SURVIVED OAKSIDE PARK', 12, 48, 232, 14, 0x66ff88);
  sub.setCentered(true);
  var tLbl = gui.addLabel(203, '§7Completion Time: §f§l' + elapsedStr, 16, 84, 224, 14, 0xdddddd);
  tLbl.setCentered(true);
  var dLbl = gui.addLabel(204, '§7Closest Slenderman Distance: §f' + closest, 16, 106, 224, 14, 0xcccccc);
  dLbl.setCentered(true);
  var sLbl = gui.addLabel(205, '§7Peak Static Survived: §c' + peakStatic + '%', 16, 128, 224, 14, 0xcccccc);
  sLbl.setCentered(true);
  gui.addButton(1, '§a§l[ Play Again ]', 53, 172, 150, 20);
  gui.addButton(2, '§7[ Return to Park Gate ]', 53, 198, 150, 20);
  player.showCustomGui(gui);
  return gui;
}
// ============================================================================
// MATCH LIFECYCLE (LOBBY, START MATCH, JUMPSCARE, VICTORY)
// ============================================================================
/**
 * Transitions cleanly to LOBBY at the South Park Entrance Gate with Adventure Mode,
 * Slot 0 Flashlight, Slot 4 Starter Item, zero light blocks, and Slenderman parked in chamber.
 */
function enterLobby(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var api = getNpcApi(API);
  clearAllFlashlightLights(world);
  cleanupAllPages(world, api);
  stopAllSlenderSounds(world, player, api);
  var state = resetMatchState(world, GAME_PHASE.LOBBY);
  state.flashlightOn = false;
  state.activePlayerName = player.getName();
  try {
    player.closeGui();
  } catch (err) {}
  ensureSlenderGamerules(world, api);
  clearPlayerDarkness(player);
  var npc = ensureSlenderman(world, api);
  parkSlendermanInChamber(world, npc);
  player.setGamemode(2);
  player.setMaxHealth(20);
  player.setHealth(20);
  player.setHunger(18);
  player.setSpawnpoint(0, -59, 88);
  teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
  clearPlayerInventory(world, player);
  giveFlashlightItem(world, player, api);
  giveLobbyStarterItem(world, player);
  sendActionbar(player, '§8Oakside Park Gate §7• §eRight-click §cEnter Oakside Park §7or Noticeboard to begin');
  return state;
}
/**
 * Starts a fresh match: resets state to INTRO, randomizes 8-of-10 pages & designs,
 * parks Slenderman for 0-page glimpse stalking, equips Flashlight ON, and slams the Park Gate!
 */
function startNewMatch(world, player, API) {
  if (!world || !player) {
    return null;
  }
  var api = getNpcApi(API);
  clearAllFlashlightLights(world);
  stopAllSlenderSounds(world, player, api);
  var state = resetMatchState(world, GAME_PHASE.INTRO);
  state.matchStartTimeMs = Date.now();
  state.flashlightOn = true;
  state.battery = 1.0;
  state.stamina = 1.0;
  state.sprintExhausted = false;
  state.activePlayerName = player.getName();
  try {
    player.closeGui();
  } catch (err) {}
  ensureSlenderGamerules(world, api);
  var pName = player.getName();
  clearPlayerDarkness(player);
  spawnRandomEightPages(world, api);
  var npc = ensureSlenderman(world, api);
  parkSlendermanInChamber(world, npc);
  player.setGamemode(2);
  player.setMaxHealth(20);
  player.setHealth(20);
  player.setHunger(18);
  player.setSpawnpoint(0, -59, 88);
  teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
  clearPlayerInventory(world, player);
  giveFlashlightItem(world, player, api);
  player.playSound(SOUNDS.GATE_CLANK, 1.0, 1.0);
  player.playSound(SOUNDS.FLASHLIGHT_CLICK, 0.9, 1.08);
  syncAmbientMusic(world, player, api);
  api.executeCommand(world, 'title ' + pName + ' times 10 45 20');
  api.executeCommand(world, 'title ' + pName + ' subtitle {"text":"Collect all 8 pages","color":"gray"}');
  api.executeCommand(world, 'title ' + pName + ' title {"text":"OAKSIDE PARK","color":"white"}');
  return state;
}
/**
 * Begins the immediate Jumpscare Defeat presentation (idempotent — safe when invoked by
 * both setJumpscareHandler callback and the 50ms phase poll).
 */
function beginJumpscarePresentation(world, player, npcOverride, API) {
  if (!world || !player) {
    return;
  }
  var state = getState(world);
  if (state._jumpscareAudioGuiStarted) {
    return;
  }
  state._jumpscareAudioGuiStarted = true;
  var api = getNpcApi(API);
  var now = Date.now();
  state.phase = GAME_PHASE.JUMPSCARE_DEFEAT;
  state.jumpscareTriggered = true;
  state.staticLevel = 1.0;
  if (!state.jumpscareStartMs) {
    state.jumpscareStartMs = now;
  }
  if (!state.matchEndTimeMs) {
    state.matchEndTimeMs = now;
  }
  clearAllFlashlightLights(world);
  stopAllSlenderSounds(world, player, api);
  var npc = npcOverride || ensureSlenderman(world, api);
  teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.35);
  var pName = player.getName();
  api.executeCommand(world, 'playsound ' + SOUNDS.JUMPSCARE + ' master ' + pName + ' ~ ~ ~ 1.0 1.0 1.0');
  teleportPlayerExact(player, player.getX(), player.getY(), player.getZ(), state.jumpscareTargetYaw || player.getRotation(), state.jumpscareTargetPitch || 0);
  openJumpscareOverlayGui(player, api, false);
}
/**
 * Forces a Jumpscare Defeat immediately (for !slender jumpscare testing or direct trigger).
 */
function triggerJumpscareDefeat(world, player, API) {
  var api = getNpcApi(API);
  var state = getState(world);
  state._jumpscareAudioGuiStarted = false;
  state._gameOverGuiOpened = false;
  state.jumpscareStartMs = Date.now();
  state.matchEndTimeMs = state.jumpscareStartMs;
  if (!state.matchStartTimeMs) {
    state.matchStartTimeMs = state.jumpscareStartMs;
  }
  var npc = ensureSlenderman(world, api);
  beginJumpscarePresentation(world, player, npc, api);
}
/**
 * Forces the 8/8 Eighth Page Silence -> Victory sequence (or immediate Victory GUI if instant=true).
 */
function triggerVictorySequence(world, player, API, instant) {
  var api = getNpcApi(API);
  var state = getState(world);
  var now = Date.now();
  if (!state.matchStartTimeMs) {
    state.matchStartTimeMs = now - 60000;
  }
  state.pagesCollected = 8;
  state.matchEndTimeMs = now;
  state.peakStaticDuringHunt = state.maxStaticReached || 0.0;
  cleanupAllPages(world, api);
  stopAllSlenderSounds(world, player, api);
  if (instant) {
    clearAllFlashlightLights(world);
    state.phase = GAME_PHASE.VICTORY;
    state._eighthOverlayStarted = true;
    state._victoryGuiOpened = true;
    parkSlendermanInChamber(world, ensureSlenderman(world, api));
    teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
    clearPlayerInventory(world, player);
    giveFlashlightItem(world, player, api);
    giveLobbyStarterItem(world, player);
    openVictoryGui(world, player, api);
    return;
  }
  state.phase = GAME_PHASE.EIGHTH_PAGE_SILENCE;
  state.eighthPageCollectedMs = now;
  state.eighthCaptureDone = false;
  state._eighthOverlayStarted = false;
  state._victoryGuiOpened = false;
  player.playSound(SOUNDS.PAGE_PICKUP, 1.0, 0.92);
}
// ============================================================================
// 50MS HORROR FEEDBACK, STATIC AUDIO, HUD & SEQUENCE TICKER
// ============================================================================
function buildSegmentedBar(ratio, segments, activeColor, emptyColor) {
  var clamped = clamp(Number(ratio) || 0, 0, 1);
  var filled = Math.round(clamped * segments);
  var out = activeColor;
  for (var i = 0; i < filled; i++) {
    out += '▮';
  }
  out += emptyColor;
  for (var j = filled; j < segments; j++) {
    out += '▯';
  }
  return out;
}
function renderActionbarHud(world, player, state) {
  var bat = clamp(state.battery, 0, 1);
  var blackedOut = isFlashlightBlackedOut(world);
  var batColor = '§e';
  var batTag = '';
  if (!state.flashlightOn) {
    batColor = '§8';
    batTag = ' §8[OFF]';
  } else if (blackedOut) {
    batColor = '§c';
    batTag = ' §c[FLICKER]';
  } else if (bat < 0.18) {
    batColor = '§c';
    batTag = ' §c[LOW]';
  }
  var batBar = buildSegmentedBar(bat, 8, batColor, '§8');
  var stamColor = state.sprintExhausted ? '§c' : state.stamina < 0.35 ? '§6' : '§b';
  var stamBar = buildSegmentedBar(state.stamina, 8, stamColor, '§8');
  var stamTag = state.sprintExhausted ? ' §c[WINDED]' : '';
  var pageColor = state.pagesCollected >= 7 ? '§c§l' : '§f';
  var hud = '§7Flashlight ' + batBar + batTag + '   §8|   §7Stamina ' + stamBar + stamTag + '   §8|   §7Pages: ' + pageColor + state.pagesCollected + '§7/8';
  if (state.staticLevel > 0.1) {
    var kLen = state.staticLevel > 0.65 ? '||||' : state.staticLevel > 0.35 ? '||' : '|';
    var warnColor = state.staticLevel > 0.55 ? '§4§l' : '§c';
    hud = warnColor + '§k' + kLen + '§r  ' + hud + '  ' + warnColor + '§k' + kLen + '§r';
  }
  sendActionbar(player, hud);
}
function updateStaticFeedback(world, player, state, api, now) {
  var pName = player.getName();
  var s = clamp(Number(state.staticLevel) || 0, 0, 1);
  // 1. Camcorder Static Audio on 'voice' channel
  if (s > 0.08) {
    var wantHeavy = s > 0.55;
    var vol = Math.min(1.0, 0.16 + s * 0.84);
    var volChanged = Math.abs(vol - (state._lastStaticSoundVol || 0)) >= 0.22;
    var tierChanged = wantHeavy !== !!state._lastStaticWasHeavy;
    var loopExpired = now >= (state._nextStaticSoundMs || 0);
    if (!state._staticPlaying || tierChanged || volChanged || loopExpired) {
      if (state._staticPlaying && (tierChanged || volChanged)) {
        api.executeCommand(world, 'stopsound ' + pName + ' voice');
      }
      var soundId = wantHeavy ? SOUNDS.STATIC_HEAVY : SOUNDS.STATIC_LOOP;
      var volStr = vol.toFixed(2);
      api.executeCommand(world, 'playsound ' + soundId + ' voice ' + pName + ' ~ ~ ~ ' + volStr + ' 1.0 ' + volStr);
      state._staticPlaying = true;
      state._lastStaticWasHeavy = wantHeavy;
      state._lastStaticSoundVol = vol;
      state._nextStaticSoundMs = now + (wantHeavy ? 2750 : 3750);
    }
  } else if (state._staticPlaying) {
    api.executeCommand(world, 'stopsound ' + pName + ' voice');
    state._staticPlaying = false;
    state._lastStaticSoundVol = 0;
    state._nextStaticSoundMs = 0;
  }
  // 2. Darkness vignette effect at staticLevel > 0.25
  if (s > 0.25) {
    if (now >= (state._nextDarknessRefreshMs || 0)) {
      state._nextDarknessRefreshMs = now + 850;
      state._hasDarknessApplied = true;
      api.executeCommand(world, 'effect give ' + pName + ' minecraft:darkness 2 0 true');
    }
  } else if (state._hasDarknessApplied && s <= 0.12) {
    state._hasDarknessApplied = false;
    clearPlayerDarkness(player);
  }
  // 3. Subtle camera yaw/pitch tremor at staticLevel > 0.65
  if (s > 0.65) {
    var intensity = (s - 0.65) / 0.35;
    var dYaw = (Math.random() - 0.5) * 3.0 * intensity;
    var dPitch = (Math.random() - 0.5) * 2.0 * intensity;
    nudgePlayerCameraTremor(player, dYaw, dPitch);
  }
}
/**
 * Primary 50ms Director tick handling Ambient Music, Static Feedback, Actionbar HUD,
 * Jumpscare Defeat 1500ms camera lock -> Game Over GUI, and 8th Page Silence -> Victory GUI.
 */
function tickDirectorUIAndAudio(world, player, API) {
  if (!world || !player || !player.isAlive()) {
    return;
  }
  var api = getNpcApi(API);
  var state = getState(world);
  var now = Date.now();
  var phase = state.phase;
  // Void rescue safety net (< -63)
  if (player.getY() < -63) {
    teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
    player.setHealth(20);
  }
  // LOBBY or VICTORY: keep sounds stopped
  if (phase === GAME_PHASE.LOBBY || phase === GAME_PHASE.VICTORY) {
    if (state.currentAmbientStage !== null || state._staticPlaying) {
      stopAllSlenderSounds(world, player, api);
    }
    return;
  }
  // JUMPSCARE_DEFEAT: 1500ms camera lock + alternating VHS overlay -> Game Over GUI (662)
  if (phase === GAME_PHASE.JUMPSCARE_DEFEAT) {
    if (!state._jumpscareAudioGuiStarted) {
      beginJumpscarePresentation(world, player, getSlendermanNpc(world), api);
    }
    var elapsedJs = now - (state.jumpscareStartMs || now);
    if (elapsedJs < 1500) {
      var jitterYaw = (Math.random() - 0.5) * 1.8;
      var jitterPitch = (Math.random() - 0.5) * 1.4;
      teleportPlayerExact(player, player.getX(), player.getY(), player.getZ(), (state.jumpscareTargetYaw || player.getRotation()) + jitterYaw, (state.jumpscareTargetPitch || 0) + jitterPitch);
      if (Math.floor(elapsedJs / 100) !== state._lastJsFrameBucket) {
        state._lastJsFrameBucket = Math.floor(elapsedJs / 100);
        pulseJumpscareGuiFrame(player, state._lastJsFrameBucket, false);
      }
      return;
    }
    if (!state._gameOverGuiOpened) {
      state._gameOverGuiOpened = true;
      clearAllFlashlightLights(world);
      clearPlayerDarkness(player);
      parkSlendermanInChamber(world, getSlendermanNpc(world));
      openGameOverGui(world, player, api);
    }
    return;
  }
  // EIGHTH_PAGE_SILENCE: 0..4500ms dead silence -> 4500..5400ms VHS static capture -> VICTORY GUI (663)
  if (phase === GAME_PHASE.EIGHTH_PAGE_SILENCE) {
    if (!state.eighthPageCollectedMs) {
      state.eighthPageCollectedMs = now;
    }
    var elapsed8 = now - state.eighthPageCollectedMs;
    if (elapsed8 < 4500) {
      if (now - (state._lastHudAtMs || 0) >= 150) {
        state._lastHudAtMs = now;
        renderActionbarHud(world, player, state);
      }
      return;
    }
    // 4500..5400ms: 900ms white/VHS static capture!
    if (elapsed8 < 5400) {
      if (!state._eighthOverlayStarted) {
        state._eighthOverlayStarted = true;
        clearAllFlashlightLights(world);
        var npc = ensureSlenderman(world, api);
        if (!state.eighthCaptureDone) {
          teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.4);
          state.eighthCaptureDone = true;
        }
        var pName = player.getName();
        api.executeCommand(world, 'playsound ' + SOUNDS.STATIC_HEAVY + ' master ' + pName + ' ~ ~ ~ 1.0 1.0 1.0');
        openJumpscareOverlayGui(player, api, true);
      }
      teleportPlayerExact(player, player.getX(), player.getY(), player.getZ(), state.jumpscareTargetYaw || player.getRotation(), state.jumpscareTargetPitch || 0);
      var bucket8 = Math.floor((elapsed8 - 4500) / 90);
      if (bucket8 !== state._lastEighthFrameBucket) {
        state._lastEighthFrameBucket = bucket8;
        pulseJumpscareGuiFrame(player, bucket8, true);
      }
      return;
    }
    // >= 5400ms: Transition cleanly to VICTORY!
    if (!state._victoryGuiOpened) {
      state._victoryGuiOpened = true;
      state.phase = GAME_PHASE.VICTORY;
      clearAllFlashlightLights(world);
      stopAllSlenderSounds(world, player, api);
      clearPlayerDarkness(player);
      parkSlendermanInChamber(world, getSlendermanNpc(world));
      player.setHealth(20);
      player.setHunger(18);
      teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
      clearPlayerInventory(world, player);
      giveFlashlightItem(world, player, api);
      giveLobbyStarterItem(world, player);
      openVictoryGui(world, player, api);
    }
    return;
  }
  // INTRO or HUNTING: Catch fatal static saturation immediately if Director ticks ahead of AI
  if (state.staticLevel >= 1.0 && !state.jumpscareTriggered) {
    beginJumpscarePresentation(world, player, getSlendermanNpc(world), api);
    return;
  }
  // INTRO or HUNTING: Ambient stage music + Static feedback + Crisp Actionbar HUD
  syncAmbientMusic(world, player, api);
  updateStaticFeedback(world, player, state, api, now);
  if (now - (state._lastHudAtMs || 0) >= 150) {
    state._lastHudAtMs = now;
    renderActionbarHud(world, player, state);
  }
}

/**
 * Slender: The Eight Pages (Oakside Park) — Primary Player Game Director (`players/slender-game.js`).
 * Drives the 50ms fast-tick loop for directional flashlight beam, finite stamina & exhaustion,
 * escalating horror audio, camcorder static & HUD, dual-path page collection, CustomGUIs,
 * lobby noticeboard / starter item, void/damage safety, and `!slender` chat commands.
 */
var DIRECTOR_JOB_ID = 'slender-director';
var DIRECTOR_PERIOD_MS = 50;
var DIRECTOR_API_KEY = 'slenderDirectorApi';
var KEY_GLFW_F = 70;
var KEY_LWJGL_F = 33;
function publishDirectorApi(world, force) {
  var temp = world.getTempdata();
  if (force || !temp.has(DIRECTOR_API_KEY)) {
    temp.put(DIRECTOR_API_KEY, {
      enterLobby: enterLobby,
      startNewMatch: startNewMatch,
      toggleFlashlight: toggleFlashlight,
      updateFlashlightBeam: updateFlashlightBeam,
      clearAllFlashlightLights: clearAllFlashlightLights,
      updateStamina: updateStamina,
      spawnRandomEightPages: spawnRandomEightPages,
      cleanupAllPages: cleanupAllPages,
      collectPage: collectPage,
      openTitleGui: openTitleGui,
      openGameOverGui: openGameOverGui,
      openVictoryGui: openVictoryGui,
      triggerJumpscareDefeat: triggerJumpscareDefeat,
      triggerVictorySequence: triggerVictorySequence
    });
  }
}
function registerJumpscareHook(world, API) {
  setJumpscareHandler(world, function (w, player, npc) {
    beginJumpscarePresentation(w, player, npc, API);
  });
}
function onDirectorFastTick(player, schedulerDt) {
  if (!player || !player.isAlive()) {
    return;
  }
  var world = player.getWorld();
  var state = getState(world);
  var now = Date.now();
  var realDt = schedulerDt || 0.05;
  if (state._lastDirectorTickMs > 0) {
    realDt = Math.max(0.005, Math.min(0.20, (now - state._lastDirectorTickMs) / 1000));
  }
  state._lastDirectorTickMs = now;
  if (!state.activePlayerName) {
    state.activePlayerName = player.getName();
  }
  updateFlashlightBeam(world, player, realDt);
  updateStamina(world, player, realDt);
  tickDirectorUIAndAudio(world, player, null);
}
function isNoticeboardBlock(bx, by, bz) {
  return bx >= -6 && bx <= -3 && by >= -60 && by <= -56 && bz >= 82 && bz <= 86;
}
function init(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  var state = getState(world);
  state.activePlayerName = player.getName();
  // Strict Zero-Orphan recovery on script init/reload (clears storeddata 'slenderLightBlocks' too)
  clearAllFlashlightLights(world);
  publishDirectorApi(world, true);
  registerJumpscareHook(world, e.API);
  var npc = ensureSlenderman(world, e.API);
  if (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) {
    state.flashlightOn = false;
    clearAllFlashlightLights(world);
    parkSlendermanInChamber(world, npc);
    restoreProtectedLoadout(world, player, e.API);
  }
  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);
}
function login(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  clearAllFlashlightLights(world);
  publishDirectorApi(world, true);
  registerJumpscareHook(world, e.API);
  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);
  var state = getState(world);
  if (state.phase === GAME_PHASE.LOBBY) {
    enterLobby(world, player, e.API);
  }
}
function logout(e) {
  if (!e || !e.player) {
    return;
  }
  var world = e.player.getWorld();
  unsubscribe(world, DIRECTOR_JOB_ID);
  clearAllFlashlightLights(world);
}
function tick(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  publishDirectorApi(world, false);
  registerJumpscareHook(world, e.API);
  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);
}
function interact(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  var state = getState(world);
  state.activePlayerName = player.getName();
  // 1. Dual-path effortless page collection during INTRO / HUNTING
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    var pageEntry = null;
    if (e.type === 2 && e.target && typeof e.target.getX === 'function') {
      pageEntry = findPageEntryAtBlock(world, e.target.getX(), e.target.getY(), e.target.getZ(), null);
    }
    if (!pageEntry) {
      pageEntry = findPageEntryInPlayerCone(world, player);
    }
    if (pageEntry) {
      safeCancel(e);
      collectPage(world, player, pageEntry, e.API);
      return;
    }
    // Prevent vanilla 1.20.1 sign-edit GUI from opening on decorative park signs
    if (e.type === 2 && e.target && typeof e.target.getName === 'function') {
      if (String(e.target.getName()).indexOf('_sign') !== -1) {
        safeCancel(e);
        return;
      }
    }
  }
  // 2. Starter Item ("Enter Oakside Park") opens Title Screen GUI (id = 660)
  var mainhand = player.getMainhandItem();
  if (isStartItem(mainhand)) {
    safeCancel(e);
    openTitleGui(world, player, e.API);
    return;
  }
  // 3. Park Entrance Noticeboard signs around (-5, -59, 84) open Title Screen GUI
  if ((state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) && e.type === 2 && e.target && typeof e.target.getX === 'function') {
    var bx = e.target.getX();
    var by = e.target.getY();
    var bz = e.target.getZ();
    if (isNoticeboardBlock(bx, by, bz) || String(e.target.getName()).indexOf('_sign') !== -1) {
      safeCancel(e);
      openTitleGui(world, player, e.API);
    }
  }
}
function attack(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  var state = getState(world);
  // Dual-path left-click effortless page collection
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    var pageEntry = null;
    if (e.type === 2 && e.target && typeof e.target.getX === 'function') {
      pageEntry = findPageEntryAtBlock(world, e.target.getX(), e.target.getY(), e.target.getZ(), null);
    }
    if (!pageEntry) {
      pageEntry = findPageEntryInPlayerCone(world, player);
    }
    if (pageEntry) {
      safeCancel(e);
      collectPage(world, player, pageEntry, e.API);
      return;
    }
  }
  if (isStartItem(player.getMainhandItem())) {
    safeCancel(e);
    openTitleGui(world, player, e.API);
  }
}
function keyPressed(e) {
  if (!e || !e.player) {
    return;
  }
  if (e.openGui !== false) {
    return;
  }
  if (e.isCtrlPressed || e.isAltPressed || e.isMetaPressed) {
    return;
  }
  if (e.key === KEY_GLFW_F || e.key === KEY_LWJGL_F) {
    var world = e.player.getWorld();
    var state = getState(world);
    state.activePlayerName = e.player.getName();
    toggleFlashlight(world, e.player, 'key_f');
  }
}
function customGuiButton(e) {
  if (!e || !e.gui || !e.player) {
    return;
  }
  var guiId = e.gui.getID();
  var btnId = e.buttonId;
  var world = e.player.getWorld();
  if (guiId === GUI_ID_TITLE) {
    if (btnId === 1) {
      startNewMatch(world, e.player, e.API);
    } else if (btnId === 2) {
      e.player.closeGui();
    }
    return;
  }
  if (guiId === GUI_ID_GAME_OVER) {
    if (btnId === 1) {
      startNewMatch(world, e.player, e.API);
    } else if (btnId === 2) {
      enterLobby(world, e.player, e.API);
    }
    return;
  }
  if (guiId === GUI_ID_VICTORY) {
    if (btnId === 1) {
      startNewMatch(world, e.player, e.API);
    } else if (btnId === 2) {
      enterLobby(world, e.player, e.API);
    }
  }
}
function customGuiClosed(e) {
  if (!e || !e.gui || !e.player) {
    return;
  }
  var guiId = e.gui.getID();
  var world = e.player.getWorld();
  var state = getState(world);
  // If the player dismissed Game Over with ESC instead of clicking a button, return cleanly to Gate
  if (guiId === GUI_ID_GAME_OVER && state.phase === GAME_PHASE.JUMPSCARE_DEFEAT && state._gameOverGuiOpened) {
    enterLobby(world, e.player, e.API);
    return;
  }
  if (guiId === GUI_ID_VICTORY && state.phase === GAME_PHASE.VICTORY) {
    enterLobby(world, e.player, e.API);
  }
}
function damaged(e) {
  if (!e || !e.player) {
    return;
  }
  var player = e.player;
  var world = player.getWorld();
  var state = getState(world);
  if (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY || state.phase === GAME_PHASE.JUMPSCARE_DEFEAT || state.phase === GAME_PHASE.EIGHTH_PAGE_SILENCE) {
    e.damage = 0;
    safeCancel(e);
    return;
  }
  if (player.getY() < -63) {
    e.damage = 0;
    safeCancel(e);
    teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
    player.setHealth(20);
    return;
  }
  // Prevent accidental fall/environmental death from breaking match state
  if (player.getHealth() - e.damage <= 1.0) {
    e.damage = 0;
    safeCancel(e);
    player.setHealth(20);
    if (player.getY() < -62) {
      teleportPlayerExact(player, SPAWN_CONFIG.x, SPAWN_CONFIG.y, SPAWN_CONFIG.z, SPAWN_CONFIG.yaw, SPAWN_CONFIG.pitch);
    }
  }
}
function died(e) {
  if (!e || !e.player) {
    return;
  }
  var world = e.player.getWorld();
  clearAllFlashlightLights(world);
}
function safeCancel(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
}
function broken(e) {
  if (!e || !e.player) {
    return;
  }
  if (e.player.getGamemode() !== 1) {
    safeCancel(e);
  }
}
function toss(e) {
  if (!e || !e.player || !e.item) {
    return;
  }
  if (isFlashlightItem(e.item) || isStartItem(e.item) || isCollectedPagesItem(e.item)) {
    safeCancel(e);
    restoreProtectedLoadout(e.player.getWorld(), e.player, e.API);
  }
}
function chat(e) {
  if (!e || !e.player || typeof e.message !== 'string') {
    return;
  }
  var raw = e.message.replace(/^\s+|\s+$/g, '');
  var lower = raw.toLowerCase();
  if (lower.indexOf('!slender') !== 0) {
    return;
  }
  safeCancel(e);
  var player = e.player;
  var world = player.getWorld();
  var state = getState(world);
  var parts = lower.split(/\s+/);
  var sub = parts[1] || 'status';
  if (sub === 'start') {
    startNewMatch(world, player, e.API);
    player.message('§a[Slender] §7Night started in Oakside Park — §f8 pages §7randomized.');
    return;
  }
  if (sub === 'lobby') {
    enterLobby(world, player, e.API);
    player.message('§e[Slender] §7Returned to South Park Entrance Gate (LOBBY).');
    return;
  }
  if (sub === 'jumpscare') {
    triggerJumpscareDefeat(world, player, e.API);
    player.message('§c[Slender] §7Triggered Jumpscare Defeat sequence.');
    return;
  }
  if (sub === 'win') {
    var instant = parts[2] === 'now';
    triggerVictorySequence(world, player, e.API, instant);
    player.message(instant ? '§a[Slender] §7Opened Victory summary screen.' : '§a[Slender] §7Triggered 8/8 Eighth Page Silence -> Victory sequence.');
    return;
  }
  if (sub === 'status') {
    var batPct = Math.round((state.battery || 0) * 100);
    var stamPct = Math.round((state.stamina || 0) * 100);
    var statPct = Math.round((state.staticLevel || 0) * 100);
    var distStr = state.distToPlayer < 900 ? state.distToPlayer.toFixed(1) + 'm' : 'chamber';
    var elapsed = state.matchStartTimeMs ? formatDuration((state.matchEndTimeMs || Date.now()) - state.matchStartTimeMs) : '00:00';
    player.message('§8[§cSlender§8] §7Phase: §f' + state.phase + ' §8| §7Pages: §f' + state.pagesCollected + '/8 §8| §7Time: §f' + elapsed);
    player.message('§8[§cSlender§8] §7Flashlight: §e' + (state.flashlightOn ? 'ON' : 'OFF') + ' (' + batPct + '%) §8| §7Stamina: §b' + stamPct + '% §8| §7Static: §c' + statPct + '% §8| §7Slender: §f' + distStr + ' §8| §7Lights: §f' + (state.lightBlocks ? state.lightBlocks.length : 0));
    return;
  }
  player.message('§e[Slender] §7Commands: §f!slender start §8| §f!slender lobby §8| §f!slender status §8| §f!slender jumpscare §8| §f!slender win');
}

