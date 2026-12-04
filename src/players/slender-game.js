/**
 * Slender: The Eight Pages (Oakside Park) — Primary Player Game Director (`players/slender-game.js`).
 * Drives the 50ms fast-tick loop for directional flashlight beam, finite stamina & exhaustion,
 * escalating horror audio, camcorder static & HUD, dual-path page collection, CustomGUIs,
 * lobby noticeboard / starter item, void/damage safety, and `!slender` chat commands.
 */

import { subscribe, unsubscribe } from '~/lib/fast-tick';
import { SPAWN_CONFIG } from '~/lib/slender-config';
import {
  clearAllFlashlightLights,
  isFlashlightItem,
  toggleFlashlight,
  updateFlashlightBeam,
  updateStamina,
} from '~/lib/slender-flashlight';
import {
  cleanupAllPages,
  collectPage,
  findPageEntryAtBlock,
  findPageEntryInPlayerCone,
  spawnRandomEightPages,
} from '~/lib/slender-pages';
import {
  ensureSlenderman,
  GAME_PHASE,
  getState,
  parkSlendermanInChamber,
  setJumpscareHandler,
} from '~/lib/slender-state';
import {
  beginJumpscarePresentation,
  enterLobby,
  formatDuration,
  GUI_ID_GAME_OVER,
  GUI_ID_TITLE,
  GUI_ID_VICTORY,
  isCollectedPagesItem,
  isStartItem,
  openGameOverGui,
  openTitleGui,
  openVictoryGui,
  restoreProtectedLoadout,
  startNewMatch,
  teleportPlayerExact,
  tickDirectorUIAndAudio,
  triggerJumpscareDefeat,
  triggerVictorySequence,
} from '~/lib/slender-ui';

const DIRECTOR_JOB_ID = 'slender-director';
const DIRECTOR_PERIOD_MS = 50;
const DIRECTOR_API_KEY = 'slenderDirectorApi';

const KEY_GLFW_F = 70;
const KEY_LWJGL_F = 33;

function publishDirectorApi(world, force) {
  const temp = world.getTempdata();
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
      triggerVictorySequence: triggerVictorySequence,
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
  const world = player.getWorld();
  const state = getState(world);
  const now = Date.now();
  let realDt = schedulerDt || 0.05;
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

export function init(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  const state = getState(world);
  state.activePlayerName = player.getName();

  // Strict Zero-Orphan recovery on script init/reload (clears storeddata 'slenderLightBlocks' too)
  clearAllFlashlightLights(world);

  publishDirectorApi(world, true);
  registerJumpscareHook(world, e.API);

  const npc = ensureSlenderman(world, e.API);
  if (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) {
    state.flashlightOn = false;
    clearAllFlashlightLights(world);
    parkSlendermanInChamber(world, npc);
    restoreProtectedLoadout(world, player, e.API);
  }

  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);
}

export function login(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  clearAllFlashlightLights(world);
  publishDirectorApi(world, true);
  registerJumpscareHook(world, e.API);
  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);

  const state = getState(world);
  if (state.phase === GAME_PHASE.LOBBY) {
    enterLobby(world, player, e.API);
  }
}

export function logout(e) {
  if (!e || !e.player) {
    return;
  }
  const world = e.player.getWorld();
  unsubscribe(world, DIRECTOR_JOB_ID);
  clearAllFlashlightLights(world);
}

export function tick(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  publishDirectorApi(world, false);
  registerJumpscareHook(world, e.API);
  subscribe(world, DIRECTOR_JOB_ID, player, DIRECTOR_PERIOD_MS, onDirectorFastTick);
}

export function interact(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  const state = getState(world);
  state.activePlayerName = player.getName();

  // 1. Dual-path effortless page collection during INTRO / HUNTING
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    let pageEntry = null;
    if (e.type === 2 && e.target && typeof e.target.getX === 'function') {
      pageEntry = findPageEntryAtBlock(
        world,
        e.target.getX(),
        e.target.getY(),
        e.target.getZ(),
        null
      );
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
  const mainhand = player.getMainhandItem();
  if (isStartItem(mainhand)) {
    safeCancel(e);
    openTitleGui(world, player, e.API);
    return;
  }

  // 3. Park Entrance Noticeboard signs around (-5, -59, 84) open Title Screen GUI
  if (
    (state.phase === GAME_PHASE.LOBBY || state.phase === GAME_PHASE.VICTORY) &&
    e.type === 2 &&
    e.target &&
    typeof e.target.getX === 'function'
  ) {
    const bx = e.target.getX();
    const by = e.target.getY();
    const bz = e.target.getZ();
    if (isNoticeboardBlock(bx, by, bz) || String(e.target.getName()).indexOf('_sign') !== -1) {
      safeCancel(e);
      openTitleGui(world, player, e.API);
    }
  }
}

export function attack(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  const state = getState(world);

  // Dual-path left-click effortless page collection
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    let pageEntry = null;
    if (e.type === 2 && e.target && typeof e.target.getX === 'function') {
      pageEntry = findPageEntryAtBlock(
        world,
        e.target.getX(),
        e.target.getY(),
        e.target.getZ(),
        null
      );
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

export function keyPressed(e) {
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
    const world = e.player.getWorld();
    const state = getState(world);
    state.activePlayerName = e.player.getName();
    toggleFlashlight(world, e.player, 'key_f');
  }
}

export function customGuiButton(e) {
  if (!e || !e.gui || !e.player) {
    return;
  }
  const guiId = e.gui.getID();
  const btnId = e.buttonId;
  const world = e.player.getWorld();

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

export function customGuiClosed(e) {
  if (!e || !e.gui || !e.player) {
    return;
  }
  const guiId = e.gui.getID();
  const world = e.player.getWorld();
  const state = getState(world);

  // If the player dismissed Game Over with ESC instead of clicking a button, return cleanly to Gate
  if (guiId === GUI_ID_GAME_OVER && state.phase === GAME_PHASE.JUMPSCARE_DEFEAT && state._gameOverGuiOpened) {
    enterLobby(world, e.player, e.API);
    return;
  }
  if (guiId === GUI_ID_VICTORY && state.phase === GAME_PHASE.VICTORY) {
    enterLobby(world, e.player, e.API);
  }
}

export function damaged(e) {
  if (!e || !e.player) {
    return;
  }
  const player = e.player;
  const world = player.getWorld();
  const state = getState(world);

  if (
    state.phase === GAME_PHASE.LOBBY ||
    state.phase === GAME_PHASE.VICTORY ||
    state.phase === GAME_PHASE.JUMPSCARE_DEFEAT ||
    state.phase === GAME_PHASE.EIGHTH_PAGE_SILENCE
  ) {
    e.damage = 0;
    safeCancel(e);
    return;
  }

  if (player.getY() < -63) {
    e.damage = 0;
    safeCancel(e);
    teleportPlayerExact(
      player,
      SPAWN_CONFIG.x,
      SPAWN_CONFIG.y,
      SPAWN_CONFIG.z,
      SPAWN_CONFIG.yaw,
      SPAWN_CONFIG.pitch
    );
    player.setHealth(20);
    return;
  }

  // Prevent accidental fall/environmental death from breaking match state
  if (player.getHealth() - e.damage <= 1.0) {
    e.damage = 0;
    safeCancel(e);
    player.setHealth(20);
    if (player.getY() < -62) {
      teleportPlayerExact(
        player,
        SPAWN_CONFIG.x,
        SPAWN_CONFIG.y,
        SPAWN_CONFIG.z,
        SPAWN_CONFIG.yaw,
        SPAWN_CONFIG.pitch
      );
    }
  }
}

export function died(e) {
  if (!e || !e.player) {
    return;
  }
  const world = e.player.getWorld();
  clearAllFlashlightLights(world);
}

function safeCancel(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
}

export function broken(e) {
  if (!e || !e.player) {
    return;
  }
  if (e.player.getGamemode() !== 1) {
    safeCancel(e);
  }
}

export function toss(e) {
  if (!e || !e.player || !e.item) {
    return;
  }
  if (isFlashlightItem(e.item) || isStartItem(e.item) || isCollectedPagesItem(e.item)) {
    safeCancel(e);
    restoreProtectedLoadout(e.player.getWorld(), e.player, e.API);
  }
}

export function chat(e) {
  if (!e || !e.player || typeof e.message !== 'string') {
    return;
  }
  const raw = e.message.replace(/^\s+|\s+$/g, '');
  const lower = raw.toLowerCase();
  if (lower.indexOf('!slender') !== 0) {
    return;
  }

  safeCancel(e);

  const player = e.player;
  const world = player.getWorld();
  const state = getState(world);
  const parts = lower.split(/\s+/);
  const sub = parts[1] || 'status';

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
    const instant = parts[2] === 'now';
    triggerVictorySequence(world, player, e.API, instant);
    player.message(
      instant
        ? '§a[Slender] §7Opened Victory summary screen.'
        : '§a[Slender] §7Triggered 8/8 Eighth Page Silence -> Victory sequence.'
    );
    return;
  }

  if (sub === 'status') {
    const batPct = Math.round((state.battery || 0) * 100);
    const stamPct = Math.round((state.stamina || 0) * 100);
    const statPct = Math.round((state.staticLevel || 0) * 100);
    const distStr = state.distToPlayer < 900 ? state.distToPlayer.toFixed(1) + 'm' : 'chamber';
    const elapsed = state.matchStartTimeMs
      ? formatDuration((state.matchEndTimeMs || Date.now()) - state.matchStartTimeMs)
      : '00:00';
    player.message(
      '§8[§cSlender§8] §7Phase: §f' +
        state.phase +
        ' §8| §7Pages: §f' +
        state.pagesCollected +
        '/8 §8| §7Time: §f' +
        elapsed
    );
    player.message(
      '§8[§cSlender§8] §7Flashlight: §e' +
        (state.flashlightOn ? 'ON' : 'OFF') +
        ' (' +
        batPct +
        '%) §8| §7Stamina: §b' +
        stamPct +
        '% §8| §7Static: §c' +
        statPct +
        '% §8| §7Slender: §f' +
        distStr +
        ' §8| §7Lights: §f' +
        (state.lightBlocks ? state.lightBlocks.length : 0)
    );
    return;
  }

  player.message(
    '§e[Slender] §7Commands: §f!slender start §8| §f!slender lobby §8| §f!slender status §8| §f!slender jumpscare §8| §f!slender win'
  );
}
