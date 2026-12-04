/**
 * Flashlight Item, Battery Drain, Electromagnetic Interference, Zero-Orphan Dynamic Light Beam,
 * and Finite Sprint / Stamina / Exhaustion Engine for Slender: The Eight Pages (Oakside Park).
 */

import { FLASHLIGHT_CUSTOM_MODEL_DATA, SOUNDS } from '~/lib/slender-config';
import {
  GAME_PHASE,
  getState,
  isFlashlightBlackedOut,
  STORED_LIGHT_BLOCKS_KEY,
} from '~/lib/slender-state';

const Blocks = Java.type('net.minecraft.world.level.block.Blocks');
const BlockStateProperties = Java.type(
  'net.minecraft.world.level.block.state.properties.BlockStateProperties'
);
const Integer = Java.type('java.lang.Integer');

const DEG_TO_RAD = Math.PI / 180;
const PLAYER_EYE_HEIGHT = 1.62;
const BEAM_STEP_BLOCKS = 0.45;
const BEAM_MAX_DIST = 13.5;
const BATTERY_DRAIN_PER_SEC = 1.0 / 540.0; // ~9 minutes active beam life
const TOGGLE_DEBOUNCE_MS = 150;
const PAGE_CLICK_GUARD_MS = 250;

export const FLASHLIGHT_SLOT = 0;
export const FLASHLIGHT_SCRIPT_PATH = 'items/flashlight.js';

function getNpcApi(apiOverride) {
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
export function isFlashlightItem(item) {
  if (!item || item.isEmpty()) {
    return false;
  }
  try {
    const nbt = item.getNbt();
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
export function configureFlashlightStack(item, battery, apiOverride) {
  if (!item || item.isEmpty()) {
    return item;
  }
  const api = getNpcApi(apiOverride);
  const bat = clamp(Number(battery != null ? battery : 1.0), 0.0, 1.0);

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
    const capInbt = api.getINbt(item.getMCNbt());
    const tab = api.stringToNbt(
      '{Script:"",Console:[],ScriptList:[{Line:"' + FLASHLIGHT_SCRIPT_PATH + '"}]}'
    );
    capInbt.setList('Scripts', [tab]);
    capInbt.setBoolean('ScriptEnabled', true);
    capInbt.putString('ScriptLanguage', 'ECMAScript');
    item.setMCNbt(capInbt.getMCNBT());
    if (typeof item.saveScriptData === 'function') {
      item.saveScriptData();
    }
  }

  item.setCustomName('§eFlashlight §7[Right-Click / F]');
  item.setLore([
    '§7Tactical Park Flashlight',
    '§8Right-click or press §fF §8to toggle',
    '§8Conserve battery in the dark.',
  ]);

  const tag = item.getNbt();
  tag.setInteger('CustomModelData', FLASHLIGHT_CUSTOM_MODEL_DATA);
  tag.setBoolean('SlenderFlashlight', true);

  return item;
}

/**
 * Creates the scripted Flashlight item and places it in hotbar Slot 0.
 */
export function giveFlashlightItem(world, player, API) {
  if (!world || !player) {
    return null;
  }
  const state = getState(world);
  const item = world.createItem('customnpcs:scripted_item', 1);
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
export function syncFlashlightItemDurability(world, player, force) {
  if (!world || !player) {
    return;
  }
  const state = getState(world);
  const bat = clamp(Number(state.battery != null ? state.battery : 1.0), 0.0, 1.0);
  const prev =
    typeof state._lastSyncedFlashlightBattery === 'number'
      ? state._lastSyncedFlashlightBattery
      : -1;
  if (!force && Math.abs(bat - prev) < 0.03) {
    return;
  }

  const inv = player.getInventory();
  const slotItem = inv.getSlot(FLASHLIGHT_SLOT);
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
    const b = world.getBlock(x, y, z);
    if (!b || b.getName() !== 'minecraft:light') {
      return;
    }
    const mcLevel = world.getMCLevel();
    const mcPos = world.getMCBlockPos(x, y, z);
    // f_50016_ = net.minecraft.world.level.block.Blocks#AIR
    const airBlock = Blocks.f_50016_;
    // m_49966_ = net.minecraft.world.level.block.Block#defaultBlockState
    const airState = airBlock.m_49966_();
    // m_7731_ = net.minecraft.world.level.Level#setBlock
    mcLevel.m_7731_(mcPos, airState, 3);
  } catch (err) {}
}

function placeMcLightBlock(world, x, y, z, level) {
  const clampedLevel = Math.max(1, Math.min(15, Math.round(level)));
  const mcLevel = world.getMCLevel();
  const mcPos = world.getMCBlockPos(x, y, z);
  // f_152480_ = net.minecraft.world.level.block.Blocks#LIGHT
  const lightBlock = Blocks.f_152480_;
  // m_49966_ = net.minecraft.world.level.block.Block#defaultBlockState
  const defaultLightState = lightBlock.m_49966_();
  // f_61422_ = net.minecraft.world.level.block.state.properties.BlockStateProperties#LEVEL
  const levelProp = BlockStateProperties.f_61422_;
  // m_61124_ = net.minecraft.world.level.block.state.StateHolder#setValue
  const desiredState = defaultLightState.m_61124_(levelProp, Integer.valueOf(clampedLevel));
  // m_7731_ = net.minecraft.world.level.Level#setBlock
  mcLevel.m_7731_(mcPos, desiredState, 3);
}

function persistLightCoords(world, lightBlocks) {
  const stored = world.getStoreddata();
  if (!stored) {
    return;
  }
  if (!lightBlocks || !lightBlocks.length) {
    if (stored.has(STORED_LIGHT_BLOCKS_KEY)) {
      stored.remove(STORED_LIGHT_BLOCKS_KEY);
    }
    return;
  }
  const minimal = [];
  for (let i = 0; i < lightBlocks.length; i++) {
    const lb = lightBlocks[i];
    minimal.push({ x: lb.x, y: lb.y, z: lb.z });
  }
  stored.put(STORED_LIGHT_BLOCKS_KEY, JSON.stringify(minimal));
}

/**
 * Strict Zero-Orphan cleanup: removes all tracked dynamic minecraft:light blocks from both
 * runtime state.lightBlocks and persistent world.getStoreddata().get('slenderLightBlocks').
 */
export function clearAllFlashlightLights(world) {
  if (!world) {
    return 0;
  }
  const state = getState(world);
  const seen = {};
  const toClear = [];

  if (state.lightBlocks && state.lightBlocks.length) {
    for (let i = 0; i < state.lightBlocks.length; i++) {
      const p = state.lightBlocks[i];
      if (!p) {
        continue;
      }
      const key = p.x + ',' + p.y + ',' + p.z;
      if (!seen[key]) {
        seen[key] = true;
        toClear.push(p);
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
            const sp = parsed[j];
            if (!sp) {
              continue;
            }
            const skey = sp.x + ',' + sp.y + ',' + sp.z;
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

  let cleared = 0;
  for (let k = 0; k < toClear.length; k++) {
    const pos = toClear[k];
    try {
      const b = world.getBlock(pos.x, pos.y, pos.z);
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
export function toggleFlashlight(world, player, source) {
  if (!world || !player) {
    return false;
  }
  const state = getState(world);
  const now = Date.now();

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
  if (
    blockName === 'minecraft:air' ||
    blockName === 'minecraft:cave_air' ||
    blockName === 'minecraft:void_air' ||
    blockName === 'minecraft:light' ||
    blockName === 'minecraft:barrier' ||
    blockName === 'customnpcs:npcscripted' ||
    blockName === 'minecraft:grass' ||
    blockName === 'minecraft:tall_grass' ||
    blockName === 'minecraft:fern' ||
    blockName === 'minecraft:large_fern' ||
    blockName === 'minecraft:dead_bush' ||
    blockName === 'minecraft:vine' ||
    blockName === 'minecraft:glow_lichen' ||
    blockName === 'minecraft:moss_carpet' ||
    blockName === 'minecraft:brown_mushroom' ||
    blockName === 'minecraft:red_mushroom' ||
    blockName === 'minecraft:iron_bars' ||
    blockName === 'minecraft:chain'
  ) {
    return true;
  }
  if (
    blockName.indexOf('sign') !== -1 ||
    blockName.indexOf('carpet') !== -1 ||
    blockName.indexOf('button') !== -1 ||
    blockName.indexOf('pressure_plate') !== -1 ||
    blockName.indexOf('glass') !== -1
  ) {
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

  let prob = 0;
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
export function updateFlashlightBeam(world, player, dtSeconds) {
  if (!world || !player || !player.isAlive()) {
    clearAllFlashlightLights(world);
    return;
  }

  const state = getState(world);
  const dt = clamp(Number(dtSeconds) || 0.05, 0.005, 0.25);
  const phase = state.phase;
  const now = Date.now();

  if (phase === GAME_PHASE.VICTORY || phase === GAME_PHASE.JUMPSCARE_DEFEAT) {
    clearAllFlashlightLights(world);
    return;
  }

  // Drain battery during active match phases when switched ON
  const drainsBattery =
    phase === GAME_PHASE.INTRO ||
    phase === GAME_PHASE.HUNTING ||
    phase === GAME_PHASE.EIGHTH_PAGE_SILENCE;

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
  const captureCutout = phase === GAME_PHASE.EIGHTH_PAGE_SILENCE && state.eighthCaptureDone;
  const shouldEmit =
    state.flashlightOn &&
    state.battery > 0 &&
    !captureCutout &&
    !isFlashlightBlackedOut(world) &&
    !computeElectromagneticFlickerDrop(state, now);

  if (!shouldEmit) {
    if (state.lightBlocks && state.lightBlocks.length > 0) {
      clearAllFlashlightLights(world);
    }
    return;
  }

  // Build quick lookup map of currently tracked light blocks
  const oldList = state.lightBlocks || [];
  const oldMap = {};
  for (let i = 0; i < oldList.length; i++) {
    const op = oldList[i];
    if (op) {
      oldMap[op.x + ',' + op.y + ',' + op.z] = op;
    }
  }

  const yawRad = player.getRotation() * DEG_TO_RAD;
  const pitchRad = player.getPitch() * DEG_TO_RAD;
  const vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  const vy = -Math.sin(pitchRad);
  const vz = Math.cos(yawRad) * Math.cos(pitchRad);

  const ex = player.getX();
  const ey = player.getY() + PLAYER_EYE_HEIGHT;
  const ez = player.getZ();

  const steps = Math.floor(BEAM_MAX_DIST / BEAM_STEP_BLOCKS);
  const airCandidates = [];
  let prevBx = -999999;
  let prevBy = -999999;
  let prevBz = -999999;

  for (let s = 1; s <= steps; s++) {
    const dist = s * BEAM_STEP_BLOCKS;
    const bx = Math.floor(ex + vx * dist);
    const by = Math.floor(ey + vy * dist);
    const bz = Math.floor(ez + vz * dist);

    if (bx === prevBx && by === prevBy && bz === prevBz) {
      continue;
    }
    prevBx = bx;
    prevBy = by;
    prevBz = bz;

    if (by < -63 || by > 20) {
      break;
    }

    const block = world.getBlock(bx, by, bz);
    const bName = block ? block.getName() : 'minecraft:air';
    const key = bx + ',' + by + ',' + bz;

    if (bName === 'minecraft:air' || bName === 'minecraft:cave_air' || !!oldMap[key]) {
      airCandidates.push({ x: bx, y: by, z: bz, dist: dist, key: key });
    }

    if (!isBeamRayPassable(bName)) {
      break;
    }
  }

  const desired = [];
  const desiredMap = {};
  const tipLevel = state.battery < 0.18 ? 9 : 14;

  if (airCandidates.length > 0) {
    const tip = airCandidates[airCandidates.length - 1];
    desired.push({ x: tip.x, y: tip.y, z: tip.z, level: tipLevel, key: tip.key });
    desiredMap[tip.key] = true;

    if (airCandidates.length >= 4 && tip.dist >= 4.0) {
      const mid = airCandidates[Math.floor(airCandidates.length * 0.5)];
      if (mid && !desiredMap[mid.key]) {
        const midLevel = Math.max(6, tipLevel - 3);
        desired.push({ x: mid.x, y: mid.y, z: mid.z, level: midLevel, key: mid.key });
        desiredMap[mid.key] = true;
      }
    }
  }

  // 1. Remove any previous light block NOT in the new desired set
  for (let r = 0; r < oldList.length; r++) {
    const oldPos = oldList[r];
    if (!oldPos) {
      continue;
    }
    const oKey = oldPos.x + ',' + oldPos.y + ',' + oldPos.z;
    if (!desiredMap[oKey]) {
      setMcBlockAirIfLight(world, oldPos.x, oldPos.y, oldPos.z);
    }
  }

  // 2. Place/update desired light blocks (only into air or our tracked light blocks)
  const placed = [];
  const sigParts = [];
  for (let d = 0; d < desired.length; d++) {
    const target = desired[d];
    const curBlock = world.getBlock(target.x, target.y, target.z);
    const curName = curBlock ? curBlock.getName() : '';
    if (
      curName !== 'minecraft:air' &&
      curName !== 'minecraft:cave_air' &&
      curName !== 'minecraft:light'
    ) {
      continue;
    }
    const existing = oldMap[target.key];
    if (!existing || curName !== 'minecraft:light' || existing.level !== target.level) {
      placeMcLightBlock(world, target.x, target.y, target.z, target.level);
    }
    placed.push({ x: target.x, y: target.y, z: target.z, level: target.level });
    sigParts.push(target.key);
  }

  state.lightBlocks = placed;
  const nextSig = sigParts.join(';');
  if (state._lastLightSig !== nextSig) {
    state._lastLightSig = nextSig;
    persistLightCoords(world, placed);
  }
}

/**
 * Finite Sprint, Stamina Ceiling (by page count), Hunger-based Adventure Sprint Lock,
 * and Heavy Exhaustion Breathing Audio.
 */
export function updateStamina(world, player, dtSeconds) {
  if (!world || !player || !player.isAlive()) {
    return;
  }

  const state = getState(world);
  const dt = clamp(Number(dtSeconds) || 0.05, 0.005, 0.25);
  const phase = state.phase;

  if (
    phase === GAME_PHASE.LOBBY ||
    phase === GAME_PHASE.VICTORY ||
    phase === GAME_PHASE.JUMPSCARE_DEFEAT
  ) {
    state.stamina = 1.0;
    state.sprintExhausted = false;
    state._stamLastX = player.getX();
    state._stamLastZ = player.getZ();
    if (player.getHunger() !== 18) {
      player.setHunger(18);
    }
    return;
  }

  const pages = Math.max(0, Number(state.pagesCollected) || 0);
  let maxStamina = 1.0;
  if (pages >= 7) {
    maxStamina = 0.75;
  } else if (pages >= 5) {
    maxStamina = 0.85;
  }

  const px = player.getX();
  const pz = player.getZ();
  let moveDist = 0;
  if (typeof state._stamLastX === 'number' && typeof state._stamLastZ === 'number') {
    const dx = px - state._stamLastX;
    const dz = pz - state._stamLastZ;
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

  state.stamina = clamp(state.stamina, 0.0, maxStamina);

  if (state.stamina <= 0.05) {
    state.sprintExhausted = true;
    if (player.getHunger() !== 6) {
      player.setHunger(6);
    }
    if (player.isSprinting()) {
      const mcPlayer = player.getMCEntity();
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
      const now = Date.now();
      if (
        phase !== GAME_PHASE.EIGHTH_PAGE_SILENCE &&
        now - (state._lastBreathMs || 0) >= 3400
      ) {
        state._lastBreathMs = now;
        player.playSound(SOUNDS.BREATHING, 0.78, 1.0);
      }
    }
  } else if (player.getHunger() !== 18) {
    player.setHunger(18);
  }
}
