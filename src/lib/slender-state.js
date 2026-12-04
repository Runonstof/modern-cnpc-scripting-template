/**
 * Shared Game State Foundation for Slender: The Eight Pages (Oakside Park).
 * Canonical runtime state lives on world.getTempdata().get('slenderGameState')
 * with persistent recovery keys on world.getStoreddata().
 */

import { HOLDING_CHAMBER } from '~/lib/slender-config';

export const STATE_KEY = 'slenderGameState';
export const STORED_UUID_KEY = 'slendermanUuid';
export const STORED_LIGHT_BLOCKS_KEY = 'slenderLightBlocks';
export const SLENDERMAN_NAME = 'Slenderman';
export const SLENDERMAN_CLONE_TAB = 1;

const ENTITY_TYPE_NPC = 2;

export const GAME_PHASE = {
  LOBBY: 'LOBBY',
  INTRO: 'INTRO',
  HUNTING: 'HUNTING',
  EIGHTH_PAGE_SILENCE: 'EIGHTH_PAGE_SILENCE',
  VICTORY: 'VICTORY',
  JUMPSCARE_DEFEAT: 'JUMPSCARE_DEFEAT',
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
  const stored = world.getStoreddata();
  if (!stored || !stored.has(STORED_UUID_KEY)) {
    return null;
  }
  const raw = stored.get(STORED_UUID_KEY);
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
    _victoryGuiOpened: false,
  };
}

/**
 * Returns (and lazily initializes) the shared Slender game state object on world tempdata.
 */
export function getState(world) {
  const temp = world.getTempdata();
  let state = temp.get(STATE_KEY);
  if (!state || typeof state !== 'object') {
    state = createDefaultState(world);
    temp.put(STATE_KEY, state);
    return state;
  }
  if (!state.slendermanUuid) {
    const recovered = readStoredSlendermanUuid(world);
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
  const coords = [];
  if (lightBlocks && lightBlocks.length) {
    for (let i = 0; i < lightBlocks.length; i++) {
      if (lightBlocks[i]) {
        coords.push(lightBlocks[i]);
      }
    }
  }
  try {
    const stored = world.getStoreddata();
    if (stored && stored.has(STORED_LIGHT_BLOCKS_KEY)) {
      const raw = stored.get(STORED_LIGHT_BLOCKS_KEY);
      if (raw) {
        const parsed = JSON.parse(String(raw));
        if (parsed && parsed.length) {
          for (let j = 0; j < parsed.length; j++) {
            if (parsed[j]) {
              coords.push(parsed[j]);
            }
          }
        }
      }
      stored.remove(STORED_LIGHT_BLOCKS_KEY);
    }
  } catch (err) {}

  for (let k = 0; k < coords.length; k++) {
    const pos = coords[k];
    try {
      const b = world.getBlock(pos.x, pos.y, pos.z);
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
export function resetMatchState(world, phase) {
  const state = getState(world);
  const nextPhase = phase || GAME_PHASE.LOBBY;
  const preservedUuid = state.slendermanUuid || readStoredSlendermanUuid(world);
  const preservedOnJumpscare = state.onJumpscare || null;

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
  state.matchStartTimeMs =
    nextPhase === GAME_PHASE.INTRO || nextPhase === GAME_PHASE.HUNTING ? Date.now() : 0;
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

  const activePlayer = getActivePlayer(world);
  state.activePlayerName = activePlayer ? activePlayer.getName() : null;

  world.getTempdata().put(STATE_KEY, state);
  return state;
}

/**
 * Saves Slenderman's entity UUID to both runtime state and persistent world storeddata.
 */
export function setSlendermanUuid(world, uuid) {
  const state = getState(world);
  const normalized = uuid ? String(uuid) : null;
  state.slendermanUuid = normalized;
  const stored = world.getStoreddata();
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
  const matches = [];
  const raw = world.getAllEntities(ENTITY_TYPE_NPC);
  if (!raw) {
    return matches;
  }
  const entities = Java.from(raw);
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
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
export function getSlendermanNpc(world) {
  const state = getState(world);
  const candidateUuid = state.slendermanUuid || readStoredSlendermanUuid(world);
  if (candidateUuid) {
    try {
      const byUuid = world.getEntity(candidateUuid);
      if (isSlendermanEntity(byUuid)) {
        if (state.slendermanUuid !== candidateUuid) {
          setSlendermanUuid(world, candidateUuid);
        }
        return byUuid;
      }
    } catch (err) {}
  }

  const all = findAllSlendermanNpcs(world);
  if (!all.length) {
    return null;
  }
  const primary = all[0];
  for (let i = 1; i < all.length; i++) {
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
export function ensureSlenderman(world, API) {
  const state = getState(world);
  const all = findAllSlendermanNpcs(world);

  if (all.length > 0) {
    let primary = null;
    if (state.slendermanUuid) {
      for (let i = 0; i < all.length; i++) {
        if (all[i].getUUID() === state.slendermanUuid) {
          primary = all[i];
          break;
        }
      }
    }
    if (!primary) {
      primary = all[0];
    }
    for (let i = 0; i < all.length; i++) {
      if (all[i].getUUID() !== primary.getUUID()) {
        try {
          all[i].despawn();
        } catch (err) {}
      }
    }
    setSlendermanUuid(world, primary.getUUID());
    return primary;
  }

  const api = getNpcApi(API);
  const spawned = api
    .getClones()
    .spawn(
      HOLDING_CHAMBER.x,
      HOLDING_CHAMBER.y,
      HOLDING_CHAMBER.z,
      SLENDERMAN_CLONE_TAB,
      SLENDERMAN_NAME,
      world
    );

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
export function parkSlendermanInChamber(world, npc) {
  const targetNpc = npc || getSlendermanNpc(world);
  const state = getState(world);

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

  const dx = targetNpc.getX() - HOLDING_CHAMBER.x;
  const dy = targetNpc.getY() - HOLDING_CHAMBER.y;
  const dz = targetNpc.getZ() - HOLDING_CHAMBER.z;
  if (dx * dx + dy * dy + dz * dz > 0.25) {
    targetNpc.setPosition(HOLDING_CHAMBER.x, HOLDING_CHAMBER.y, HOLDING_CHAMBER.z);
  }
  targetNpc.setMotionX(0);
  targetNpc.setMotionY(0);
  targetNpc.setMotionZ(0);

  const display = targetNpc.getDisplay();
  if (display && display.getVisible() !== 1) {
    display.setVisible(1);
    targetNpc.updateClient();
  }
  return true;
}

/**
 * Triggers a temporary flashlight beam blackout/flicker for durationMs milliseconds.
 */
export function triggerFlashlightFlicker(world, durationMs) {
  const state = getState(world);
  const dur = Math.max(0, Number(durationMs) || 0);
  const until = Date.now() + dur;
  state.flashlightBlackoutUntilMs = Math.max(state.flashlightBlackoutUntilMs || 0, until);
  return state.flashlightBlackoutUntilMs;
}

/**
 * Convenience check for whether the flashlight is currently in a temporary flicker blackout.
 */
export function isFlashlightBlackedOut(world) {
  const state = getState(world);
  return Date.now() < (state.flashlightBlackoutUntilMs || 0);
}

/**
 * Registers an optional callback invoked immediately when static reaches 1.0 and triggers JUMPSCARE_DEFEAT.
 */
export function setJumpscareHandler(world, callback) {
  const state = getState(world);
  state.onJumpscare = typeof callback === 'function' ? callback : null;
}

/**
 * Resolves the primary online player from world.getAllPlayers().
 */
export function getActivePlayer(world) {
  const rawPlayers = world.getAllPlayers();
  if (!rawPlayers) {
    return null;
  }
  const players = Java.from(rawPlayers);
  if (!players.length) {
    return null;
  }
  const temp = world.getTempdata();
  const state = temp.get(STATE_KEY);
  if (state && state.activePlayerName) {
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p && p.isAlive() && p.getName() === state.activePlayerName) {
        return p;
      }
    }
  }
  for (let i = 0; i < players.length; i++) {
    if (players[i] && players[i].isAlive()) {
      if (state) {
        state.activePlayerName = players[i].getName();
      }
      return players[i];
    }
  }
  return players[0];
}
