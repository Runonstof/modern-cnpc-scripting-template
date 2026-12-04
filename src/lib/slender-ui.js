/**
 * Game Director Lifecycle, Horror Static Feedback, Actionbar HUD, Jumpscare/Victory Sequences,
 * and Atmospheric VHS CustomGUIs (660, 661, 662, 663) for Slender: The Eight Pages (Oakside Park).
 */

import { teleportInFrontOfPlayerForJumpscare } from '~/lib/slender-ai';
import { SOUNDS, SPAWN_CONFIG } from '~/lib/slender-config';
import {
  clearAllFlashlightLights,
  FLASHLIGHT_SLOT,
  giveFlashlightItem,
  isFlashlightItem,
} from '~/lib/slender-flashlight';
import {
  cleanupAllPages,
  clearPlayerDarkness,
  COLLECTED_PAGES_SLOT,
  spawnRandomEightPages,
  stopAllSlenderSounds,
  syncAmbientMusic,
  syncCollectedPagesItem,
} from '~/lib/slender-pages';
import {
  ensureSlenderman,
  GAME_PHASE,
  getSlendermanNpc,
  getState,
  isFlashlightBlackedOut,
  parkSlendermanInChamber,
  resetMatchState,
} from '~/lib/slender-state';

const Component = Java.type('net.minecraft.network.chat.Component');
const RelativeMovement = Java.type('net.minecraft.world.entity.RelativeMovement');

export const GUI_ID_TITLE = 660;
export const GUI_ID_JUMPSCARE = 661;
export const GUI_ID_GAME_OVER = 662;
export const GUI_ID_VICTORY = 663;

export const START_ITEM_SLOT = 4;

const TEX_LOBBY_BG = 'slenderman:textures/gui/lobby_bg.png';
const TEX_STATIC_1 = 'slenderman:textures/gui/static_overlay_1.png';
const TEX_STATIC_2 = 'slenderman:textures/gui/static_overlay_2.png';
const TEX_JUMPSCARE = 'slenderman:textures/gui/jumpscare_slender.png';

const COMP_BG_RECT = 101;
const COMP_STATIC_RECT = 102;
const COMP_OUTER_STATIC = 108;
const COMP_JUMPSCARE_MAIN = 110;
const COMP_JUMPSCARE_STATIC = 111;

function getNpcApi(apiOverride) {
  if (apiOverride) {
    return apiOverride;
  }
  return Java.type('noppes.npcs.api.NpcAPI').Instance();
}

function clamp(val, minVal, maxVal) {
  return Math.max(minVal, Math.min(maxVal, val));
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const mm = mins < 10 ? '0' + mins : String(mins);
  const ss = secs < 10 ? '0' + secs : String(secs);
  return mm + ':' + ss;
}

/**
 * Teleports a ServerPlayer with exact client-side yaw/pitch synchronization.
 */
export function teleportPlayerExact(player, x, y, z, yaw, pitch) {
  if (!player) {
    return;
  }
  const mcPlayer = player.getMCEntity();
  if (mcPlayer) {
    // f_8906_ = net.minecraft.server.level.ServerPlayer#connection
    const conn = mcPlayer.f_8906_;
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
export function nudgePlayerCameraTremor(player, deltaYaw, deltaPitch) {
  if (!player) {
    return;
  }
  const mcPlayer = player.getMCEntity();
  if (!mcPlayer) {
    return;
  }
  // f_8906_ = net.minecraft.server.level.ServerPlayer#connection
  const conn = mcPlayer.f_8906_;
  if (!conn) {
    return;
  }
  // f_263752_ = net.minecraft.world.entity.RelativeMovement#ALL
  const relAll = RelativeMovement.f_263752_;
  // m_9780_ = net.minecraft.server.network.ServerGamePacketListenerImpl#teleport
  conn.m_9780_(0.0, 0.0, 0.0, deltaYaw, deltaPitch, relAll);
}

/**
 * Sends a zero-overhead actionbar packet directly to the player's HUD.
 */
export function sendActionbar(player, message) {
  if (!player) {
    return;
  }
  const mcPlayer = player.getMCEntity();
  if (!mcPlayer) {
    return;
  }
  // m_237113_ = net.minecraft.network.chat.Component#literal
  const textComp = Component.m_237113_(String(message || ''));
  // m_5661_ = net.minecraft.world.entity.player.Player#displayClientMessage
  mcPlayer.m_5661_(textComp, true);
}

export function isStartItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    const nbt = item.getNbt();
    return !!(nbt && nbt.has('SlenderStartItem') && nbt.getBoolean('SlenderStartItem'));
  } catch (err) {
    return false;
  }
}

export function isCollectedPagesItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    const nbt = item.getNbt();
    return !!(nbt && nbt.has('SlenderCollectedPages') && nbt.getBoolean('SlenderCollectedPages'));
  } catch (err) {
    return false;
  }
}

export function giveLobbyStarterItem(world, player) {
  if (!world || !player) {
    return null;
  }
  const item = world.createItem('minecraft:paper', 1);
  item.setCustomName('§c§lEnter Oakside Park §7[Right-Click]');
  item.setLore([
    '§7Slender: The Eight Pages',
    '§8Collect all §f8 Pages §8hidden in the woods.',
    '§8Do §cNOT §8stare at him.',
    '',
    '§eRight-click to open Title Screen',
  ]);
  const tag = item.getNbt();
  tag.setInteger('CustomModelData', 1);
  tag.setBoolean('SlenderStartItem', true);
  player.getInventory().setSlot(START_ITEM_SLOT, item);
  player.updatePlayerInventory();
  return item;
}

function clearPlayerInventory(world, player) {
  const inv = player.getInventory();
  const air = world.createItem('minecraft:air', 1);
  const size = inv.getSize();
  for (let i = 0; i < size; i++) {
    const cur = inv.getSlot(i);
    if (cur && !cur.isEmpty()) {
      inv.setSlot(i, air);
    }
  }
}

export function ensureSlenderGamerules(world, API) {
  const api = getNpcApi(API);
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
export function restoreProtectedLoadout(world, player, API) {
  if (!world || !player) {
    return;
  }
  const state = getState(world);
  const inv = player.getInventory();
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
export function openTitleGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const api = getNpcApi(API);
  const state = getState(world);
  state._lastGuiOpenMs = Date.now();

  const gui = api.createCustomGui(GUI_ID_TITLE, 256, 256, false, player);
  gui.setDoesPauseGame(false);

  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);

  const hdr = gui.addLabel(201, '§f§lSLENDER: THE EIGHT PAGES', 8, 26, 240, 16, 0xffffff);
  hdr.setCentered(true);
  hdr.setScale(1.15);

  const sub = gui.addLabel(202, '§c— OAKSIDE PARK —', 16, 46, 224, 14, 0xcccccc);
  sub.setCentered(true);

  const l1 = gui.addLabel(
    203,
    '§7Find all §f8 Pages §7nailed across 10 landmarks.',
    12,
    78,
    232,
    12,
    0xbbbbbb
  );
  l1.setCentered(true);

  const l2 = gui.addLabel(
    204,
    '§7Do §cNOT §7look directly at him in the trees.',
    12,
    96,
    232,
    12,
    0xbbbbbb
  );
  l2.setCentered(true);

  const l3 = gui.addLabel(
    205,
    '§8[§eF §8/ §eRight-Click§8] Toggle Flashlight',
    12,
    122,
    232,
    12,
    0x999999
  );
  l3.setCentered(true);

  const l4 = gui.addLabel(
    206,
    '§8Conserve battery & sprint stamina.',
    12,
    138,
    232,
    12,
    0x999999
  );
  l4.setCentered(true);

  gui.addButton(1, '§c§l[ Begin Night ]', 53, 178, 150, 20);
  gui.addButton(2, '§7[ Stay at Gate ]', 68, 204, 120, 18);

  player.showCustomGui(gui);
  return gui;
}

/**
 * Opens Full-Screen Non-Pausing Jumpscare / VHS Static Overlay ICustomGui (id = 661).
 */
export function openJumpscareOverlayGui(player, API, isWhiteoutStaticOnly) {
  if (!player) {
    return null;
  }
  const api = getNpcApi(API);
  const gui = api.createCustomGui(GUI_ID_JUMPSCARE, 256, 256, false, player);
  gui.setDoesPauseGame(false);

  // Wide outer static backdrop covering widescreen borders around the centered 256x256 portrait
  const outer = gui.addTexturedRect(COMP_OUTER_STATIC, TEX_STATIC_2, -160, -80, 256, 256);
  outer.setScale(2.25);

  const mainTex = isWhiteoutStaticOnly ? TEX_STATIC_2 : TEX_JUMPSCARE;
  gui.addTexturedRect(COMP_JUMPSCARE_MAIN, mainTex, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_JUMPSCARE_STATIC, TEX_STATIC_1, 0, 0, 256, 256);

  if (isWhiteoutStaticOnly) {
    const cap = gui.addLabel(
      220,
      '§f§k||||||§r §f§l8 / 8§r §f§k||||||',
      16,
      118,
      224,
      16,
      0xffffff
    );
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
export function pulseJumpscareGuiFrame(player, frameIndex, isWhiteoutStaticOnly) {
  if (!player) {
    return;
  }
  const gui = player.getCustomGui();
  if (!gui || gui.getID() !== GUI_ID_JUMPSCARE) {
    return;
  }
  try {
    const mainComp = gui.getComponent(COMP_JUMPSCARE_MAIN);
    const overComp = gui.getComponent(COMP_JUMPSCARE_STATIC);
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
export function openGameOverGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const api = getNpcApi(API);
  const state = getState(world);

  const endMs = state.matchEndTimeMs || Date.now();
  const startMs = state.matchStartTimeMs || endMs;
  const elapsedStr = formatDuration(Math.max(0, endMs - startMs));
  const pages = Math.max(0, Number(state.pagesCollected) || 0);
  const closest =
    state.closestDistReached < 900 ? state.closestDistReached.toFixed(1) + 'm' : '—';

  const gui = api.createCustomGui(GUI_ID_GAME_OVER, 256, 256, false, player);
  gui.setDoesPauseGame(false);

  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);

  const title = gui.addLabel(201, '§4§lSIGNAL LOST', 16, 30, 224, 18, 0xff3333);
  title.setCentered(true);
  title.setScale(1.45);

  const sub = gui.addLabel(202, '§8TAPE CORRUPTED — OAKSIDE PARK', 16, 54, 224, 12, 0x888888);
  sub.setCentered(true);

  const pLbl = gui.addLabel(
    203,
    '§fPages Collected: §c§l' + pages + ' / 8',
    16,
    88,
    224,
    14,
    0xffffff
  );
  pLbl.setCentered(true);

  const tLbl = gui.addLabel(
    204,
    '§7Survival Time: §f' + elapsedStr,
    16,
    110,
    224,
    14,
    0xcccccc
  );
  tLbl.setCentered(true);

  const cLbl = gui.addLabel(
    205,
    '§8Closest Stalk Distance: §7' + closest,
    16,
    130,
    224,
    12,
    0x999999
  );
  cLbl.setCentered(true);

  gui.addButton(1, '§c§l[ Try Again ]', 53, 170, 150, 20);
  gui.addButton(2, '§7[ Return to Park Gate ]', 53, 196, 150, 20);

  player.showCustomGui(gui);
  return gui;
}

/**
 * Opens Victory ICustomGui (id = 663) after surviving all 8 pages.
 */
export function openVictoryGui(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const api = getNpcApi(API);
  const state = getState(world);

  const endMs = state.matchEndTimeMs || Date.now();
  const startMs = state.matchStartTimeMs || endMs;
  const elapsedStr = formatDuration(Math.max(0, endMs - startMs));
  const closest =
    state.closestDistReached < 900 ? state.closestDistReached.toFixed(1) + 'm' : '—';
  const peakStatic = Math.round(
    clamp(
      state.peakStaticDuringHunt > 0 ? state.peakStaticDuringHunt : state.maxStaticReached || 0,
      0,
      1
    ) * 100
  );

  const gui = api.createCustomGui(GUI_ID_VICTORY, 256, 256, false, player);
  gui.setDoesPauseGame(false);

  gui.addTexturedRect(COMP_BG_RECT, TEX_LOBBY_BG, 0, 0, 256, 256);
  gui.addTexturedRect(COMP_STATIC_RECT, TEX_STATIC_1, 0, 0, 256, 256);

  const hdr = gui.addLabel(201, '§f§l8 / 8 PAGES COLLECTED', 12, 26, 232, 16, 0xffffff);
  hdr.setCentered(true);
  hdr.setScale(1.2);

  const sub = gui.addLabel(202, '§a§lYOU SURVIVED OAKSIDE PARK', 12, 48, 232, 14, 0x66ff88);
  sub.setCentered(true);

  const tLbl = gui.addLabel(
    203,
    '§7Completion Time: §f§l' + elapsedStr,
    16,
    84,
    224,
    14,
    0xdddddd
  );
  tLbl.setCentered(true);

  const dLbl = gui.addLabel(
    204,
    '§7Closest Slenderman Distance: §f' + closest,
    16,
    106,
    224,
    14,
    0xcccccc
  );
  dLbl.setCentered(true);

  const sLbl = gui.addLabel(
    205,
    '§7Peak Static Survived: §c' + peakStatic + '%',
    16,
    128,
    224,
    14,
    0xcccccc
  );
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
export function enterLobby(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const api = getNpcApi(API);

  clearAllFlashlightLights(world);
  cleanupAllPages(world, api);
  stopAllSlenderSounds(world, player, api);

  const state = resetMatchState(world, GAME_PHASE.LOBBY);
  state.flashlightOn = false;
  state.activePlayerName = player.getName();

  try {
    player.closeGui();
  } catch (err) {}

  ensureSlenderGamerules(world, api);
  clearPlayerDarkness(player);

  const npc = ensureSlenderman(world, api);
  parkSlendermanInChamber(world, npc);

  player.setGamemode(2);
  player.setMaxHealth(20);
  player.setHealth(20);
  player.setHunger(18);
  player.setSpawnpoint(0, -59, 88);

  teleportPlayerExact(
    player,
    SPAWN_CONFIG.x,
    SPAWN_CONFIG.y,
    SPAWN_CONFIG.z,
    SPAWN_CONFIG.yaw,
    SPAWN_CONFIG.pitch
  );

  clearPlayerInventory(world, player);
  giveFlashlightItem(world, player, api);
  giveLobbyStarterItem(world, player);

  sendActionbar(
    player,
    '§8Oakside Park Gate §7• §eRight-click §cEnter Oakside Park §7or Noticeboard to begin'
  );

  return state;
}

/**
 * Starts a fresh match: resets state to INTRO, randomizes 8-of-10 pages & designs,
 * parks Slenderman for 0-page glimpse stalking, equips Flashlight ON, and slams the Park Gate!
 */
export function startNewMatch(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const api = getNpcApi(API);

  clearAllFlashlightLights(world);
  stopAllSlenderSounds(world, player, api);

  const state = resetMatchState(world, GAME_PHASE.INTRO);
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
  const pName = player.getName();
  clearPlayerDarkness(player);

  spawnRandomEightPages(world, api);

  const npc = ensureSlenderman(world, api);
  parkSlendermanInChamber(world, npc);

  player.setGamemode(2);
  player.setMaxHealth(20);
  player.setHealth(20);
  player.setHunger(18);
  player.setSpawnpoint(0, -59, 88);

  teleportPlayerExact(
    player,
    SPAWN_CONFIG.x,
    SPAWN_CONFIG.y,
    SPAWN_CONFIG.z,
    SPAWN_CONFIG.yaw,
    SPAWN_CONFIG.pitch
  );

  clearPlayerInventory(world, player);
  giveFlashlightItem(world, player, api);

  player.playSound(SOUNDS.GATE_CLANK, 1.0, 1.0);
  player.playSound(SOUNDS.FLASHLIGHT_CLICK, 0.9, 1.08);
  syncAmbientMusic(world, player, api);

  api.executeCommand(world, 'title ' + pName + ' times 10 45 20');
  api.executeCommand(
    world,
    'title ' + pName + ' subtitle {"text":"Collect all 8 pages","color":"gray"}'
  );
  api.executeCommand(
    world,
    'title ' + pName + ' title {"text":"OAKSIDE PARK","color":"white"}'
  );

  return state;
}

/**
 * Begins the immediate Jumpscare Defeat presentation (idempotent — safe when invoked by
 * both setJumpscareHandler callback and the 50ms phase poll).
 */
export function beginJumpscarePresentation(world, player, npcOverride, API) {
  if (!world || !player) {
    return;
  }
  const state = getState(world);
  if (state._jumpscareAudioGuiStarted) {
    return;
  }
  state._jumpscareAudioGuiStarted = true;

  const api = getNpcApi(API);
  const now = Date.now();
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

  const npc = npcOverride || ensureSlenderman(world, api);
  teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.35);

  const pName = player.getName();
  api.executeCommand(
    world,
    'playsound ' + SOUNDS.JUMPSCARE + ' master ' + pName + ' ~ ~ ~ 1.0 1.0 1.0'
  );

  teleportPlayerExact(
    player,
    player.getX(),
    player.getY(),
    player.getZ(),
    state.jumpscareTargetYaw || player.getRotation(),
    state.jumpscareTargetPitch || 0
  );

  openJumpscareOverlayGui(player, api, false);
}

/**
 * Forces a Jumpscare Defeat immediately (for !slender jumpscare testing or direct trigger).
 */
export function triggerJumpscareDefeat(world, player, API) {
  const api = getNpcApi(API);
  const state = getState(world);
  state._jumpscareAudioGuiStarted = false;
  state._gameOverGuiOpened = false;
  state.jumpscareStartMs = Date.now();
  state.matchEndTimeMs = state.jumpscareStartMs;
  if (!state.matchStartTimeMs) {
    state.matchStartTimeMs = state.jumpscareStartMs;
  }
  const npc = ensureSlenderman(world, api);
  beginJumpscarePresentation(world, player, npc, api);
}

/**
 * Forces the 8/8 Eighth Page Silence -> Victory sequence (or immediate Victory GUI if instant=true).
 */
export function triggerVictorySequence(world, player, API, instant) {
  const api = getNpcApi(API);
  const state = getState(world);
  const now = Date.now();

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
    teleportPlayerExact(
      player,
      SPAWN_CONFIG.x,
      SPAWN_CONFIG.y,
      SPAWN_CONFIG.z,
      SPAWN_CONFIG.yaw,
      SPAWN_CONFIG.pitch
    );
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
  const clamped = clamp(Number(ratio) || 0, 0, 1);
  const filled = Math.round(clamped * segments);
  let out = activeColor;
  for (let i = 0; i < filled; i++) {
    out += '▮';
  }
  out += emptyColor;
  for (let j = filled; j < segments; j++) {
    out += '▯';
  }
  return out;
}

function renderActionbarHud(world, player, state) {
  const bat = clamp(state.battery, 0, 1);
  const blackedOut = isFlashlightBlackedOut(world);
  let batColor = '§e';
  let batTag = '';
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
  const batBar = buildSegmentedBar(bat, 8, batColor, '§8');

  const stamColor = state.sprintExhausted ? '§c' : state.stamina < 0.35 ? '§6' : '§b';
  const stamBar = buildSegmentedBar(state.stamina, 8, stamColor, '§8');
  const stamTag = state.sprintExhausted ? ' §c[WINDED]' : '';

  const pageColor = state.pagesCollected >= 7 ? '§c§l' : '§f';
  let hud =
    '§7Flashlight ' +
    batBar +
    batTag +
    '   §8|   §7Stamina ' +
    stamBar +
    stamTag +
    '   §8|   §7Pages: ' +
    pageColor +
    state.pagesCollected +
    '§7/8';

  if (state.staticLevel > 0.1) {
    const kLen = state.staticLevel > 0.65 ? '||||' : state.staticLevel > 0.35 ? '||' : '|';
    const warnColor = state.staticLevel > 0.55 ? '§4§l' : '§c';
    hud =
      warnColor +
      '§k' +
      kLen +
      '§r  ' +
      hud +
      '  ' +
      warnColor +
      '§k' +
      kLen +
      '§r';
  }

  sendActionbar(player, hud);
}

function updateStaticFeedback(world, player, state, api, now) {
  const pName = player.getName();
  const s = clamp(Number(state.staticLevel) || 0, 0, 1);

  // 1. Camcorder Static Audio on 'voice' channel
  if (s > 0.08) {
    const wantHeavy = s > 0.55;
    const vol = Math.min(1.0, 0.16 + s * 0.84);
    const volChanged = Math.abs(vol - (state._lastStaticSoundVol || 0)) >= 0.22;
    const tierChanged = wantHeavy !== !!state._lastStaticWasHeavy;
    const loopExpired = now >= (state._nextStaticSoundMs || 0);

    if (!state._staticPlaying || tierChanged || volChanged || loopExpired) {
      if (state._staticPlaying && (tierChanged || volChanged)) {
        api.executeCommand(world, 'stopsound ' + pName + ' voice');
      }
      const soundId = wantHeavy ? SOUNDS.STATIC_HEAVY : SOUNDS.STATIC_LOOP;
      const volStr = vol.toFixed(2);
      api.executeCommand(
        world,
        'playsound ' + soundId + ' voice ' + pName + ' ~ ~ ~ ' + volStr + ' 1.0 ' + volStr
      );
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
    const intensity = (s - 0.65) / 0.35;
    const dYaw = (Math.random() - 0.5) * 3.0 * intensity;
    const dPitch = (Math.random() - 0.5) * 2.0 * intensity;
    nudgePlayerCameraTremor(player, dYaw, dPitch);
  }
}

/**
 * Primary 50ms Director tick handling Ambient Music, Static Feedback, Actionbar HUD,
 * Jumpscare Defeat 1500ms camera lock -> Game Over GUI, and 8th Page Silence -> Victory GUI.
 */
export function tickDirectorUIAndAudio(world, player, API) {
  if (!world || !player || !player.isAlive()) {
    return;
  }
  const api = getNpcApi(API);
  const state = getState(world);
  const now = Date.now();
  const phase = state.phase;

  // Void rescue safety net (< -63)
  if (player.getY() < -63) {
    teleportPlayerExact(
      player,
      SPAWN_CONFIG.x,
      SPAWN_CONFIG.y,
      SPAWN_CONFIG.z,
      SPAWN_CONFIG.yaw,
      SPAWN_CONFIG.pitch
    );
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
    const elapsedJs = now - (state.jumpscareStartMs || now);
    if (elapsedJs < 1500) {
      const jitterYaw = (Math.random() - 0.5) * 1.8;
      const jitterPitch = (Math.random() - 0.5) * 1.4;
      teleportPlayerExact(
        player,
        player.getX(),
        player.getY(),
        player.getZ(),
        (state.jumpscareTargetYaw || player.getRotation()) + jitterYaw,
        (state.jumpscareTargetPitch || 0) + jitterPitch
      );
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
    const elapsed8 = now - state.eighthPageCollectedMs;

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
        const npc = ensureSlenderman(world, api);
        if (!state.eighthCaptureDone) {
          teleportInFrontOfPlayerForJumpscare(world, player, npc, 1.4);
          state.eighthCaptureDone = true;
        }
        const pName = player.getName();
        api.executeCommand(
          world,
          'playsound ' + SOUNDS.STATIC_HEAVY + ' master ' + pName + ' ~ ~ ~ 1.0 1.0 1.0'
        );
        openJumpscareOverlayGui(player, api, true);
      }
      teleportPlayerExact(
        player,
        player.getX(),
        player.getY(),
        player.getZ(),
        state.jumpscareTargetYaw || player.getRotation(),
        state.jumpscareTargetPitch || 0
      );
      const bucket8 = Math.floor((elapsed8 - 4500) / 90);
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
      teleportPlayerExact(
        player,
        SPAWN_CONFIG.x,
        SPAWN_CONFIG.y,
        SPAWN_CONFIG.z,
        SPAWN_CONFIG.yaw,
        SPAWN_CONFIG.pitch
      );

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
