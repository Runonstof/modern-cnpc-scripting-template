/**
 * 8-of-10 Landmark Page Randomizer, Flush 64x64 ItemDisplay Spawner, Dual-Path Effortless Collection,
 * and Stage-Synchronized Ambient Audio Controller for Slender: The Eight Pages (Oakside Park).
 */

import { hasClearRay3D } from '~/lib/slender-ai';
import { LANDMARKS, PAGE_DESIGNS, SOUNDS } from '~/lib/slender-config';
import { GAME_PHASE, getState } from '~/lib/slender-state';

const MobEffects = Java.type('net.minecraft.world.effect.MobEffects');

const DEG_TO_RAD = Math.PI / 180;
const PLAYER_EYE_HEIGHT = 1.62;
const COLLECT_MAX_DIST = 3.8;
const COLLECT_MIN_DOT = 0.8;

export const PAGE_DISPLAY_TAG = 'slender_page_display';
export const PAGE_SCRIPT_PATH = 'blocks/slender-page.js';
export const COLLECTED_PAGES_SLOT = 8;

/**
 * Silently removes minecraft:darkness from the player without command-feedback chat spam.
 */
export function clearPlayerDarkness(player) {
  if (!player) {
    return;
  }
  const mcPlayer = player.getMCEntity();
  if (mcPlayer) {
    // f_216964_ = net.minecraft.world.effect.MobEffects#DARKNESS
    const darkness = MobEffects.f_216964_;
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

function shuffleCopy(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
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
export function getDesiredAmbientTrack(state) {
  if (!state) {
    return null;
  }
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return null;
  }
  const pages = Math.max(0, Number(state.pagesCollected) || 0);
  if (pages <= 0) {
    return { key: 'WIND', sound: SOUNDS.AMBIENT_WIND, durationMs: 16000 };
  }
  if (pages <= 2) {
    return { key: 'STAGE1', sound: SOUNDS.AMBIENT_STAGE1, durationMs: 14400 };
  }
  if (pages <= 4) {
    return { key: 'STAGE2', sound: SOUNDS.AMBIENT_STAGE2, durationMs: 14400 };
  }
  if (pages <= 6) {
    return { key: 'STAGE3', sound: SOUNDS.AMBIENT_STAGE3, durationMs: 14400 };
  }
  if (pages === 7) {
    return { key: 'STAGE4', sound: SOUNDS.AMBIENT_STAGE4, durationMs: 12000 };
  }
  return null;
}

/**
 * Immediately halts all ambient music drones and camcorder static loops for the player/world.
 */
export function stopAllSlenderSounds(world, player, API) {
  if (!world) {
    return;
  }
  const api = getNpcApi(API);
  const state = getState(world);
  const selector = player && player.getName ? player.getName() : '@a';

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
export function syncAmbientMusic(world, player, API) {
  if (!world || !player || !player.isAlive()) {
    return;
  }
  const api = getNpcApi(API);
  const state = getState(world);
  const now = Date.now();
  const pName = player.getName();
  const desired = getDesiredAmbientTrack(state);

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
    api.executeCommand(
      world,
      'playsound ' + desired.sound + ' record ' + pName + ' ~ ~ ~ 0.85 1.0 0.85'
    );
    state._ambientNextLoopAtMs = now + desired.durationMs;
  }
}

/**
 * Removes all scripted page anchor blocks across all 10 landmarks and kills all slender_page_display entities.
 */
export function cleanupAllPages(world, API) {
  if (!world) {
    return;
  }
  const api = getNpcApi(API);
  const state = getState(world);

  for (let i = 0; i < LANDMARKS.length; i++) {
    const anchor = LANDMARKS[i].pageAnchor;
    try {
      const b = world.getBlock(anchor.x, anchor.y, anchor.z);
      if (b && !b.isAir()) {
        b.remove();
      }
    } catch (err) {}
  }

  if (state.activePages && state.activePages.length) {
    for (let j = 0; j < state.activePages.length; j++) {
      const entry = state.activePages[j];
      if (entry && entry.displayUuid) {
        try {
          const ent = world.getEntity(String(entry.displayUuid));
          if (ent && ent.isAlive()) {
            ent.despawn();
          }
        } catch (err) {}
      }
    }
  }

  try {
    const rawAll = world.getAllEntities(-1);
    if (rawAll) {
      const all = Java.from(rawAll);
      for (let k = 0; k < all.length; k++) {
        const ent = all[k];
        if (ent && ent.isAlive && ent.isAlive() && ent.hasTag && ent.hasTag(PAGE_DISPLAY_TAG)) {
          ent.despawn();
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
export function spawnRandomEightPages(world, API) {
  const api = getNpcApi(API);
  const state = getState(world);

  cleanupAllPages(world, api);

  const chosenLandmarks = shuffleCopy(LANDMARKS).slice(0, 8);
  const shuffledDesigns = shuffleCopy(PAGE_DESIGNS);
  const spawnedPages = [];

  for (let i = 0; i < 8; i++) {
    const lm = chosenLandmarks[i];
    const design = shuffledDesigns[i];
    const anchor = lm.pageAnchor;

    // 1. Place customnpcs:npcscripted and re-fetch BlockScriptedWrapper (IBlockScripted)
    world.getBlock(anchor.x, anchor.y, anchor.z).setBlock('customnpcs:npcscripted');
    const sb = world.getBlock(anchor.x, anchor.y, anchor.z);

    if (sb && typeof sb.setIsPassible === 'function') {
      sb.setIsPassible(true);
      sb.setHardness(-1);
      sb.setResistance(-1);
      sb.setLight(2);
      sb.setModel('minecraft:barrier');
      sb.setScale(0.01, 0.01, 0.01);

      const teNbt = sb.getBlockEntityNBT();
      const scriptTab = api.stringToNbt(
        '{Script:"",Console:[],ScriptList:[{Line:"' + PAGE_SCRIPT_PATH + '"}]}'
      );
      teNbt.setList('Scripts', [scriptTab]);
      teNbt.setBoolean('ScriptEnabled', true);
      teNbt.putString('ScriptLanguage', 'ECMAScript');
      sb.setTileEntityNBT(teNbt);

      const sd = sb.getStoreddata();
      if (sd) {
        sd.put('landmarkId', lm.id);
        sd.put('pageNumber', design.pageNumber);
      }
    }

    // 2. Spawn flush 64x64 paper item_display 0.03 blocks off the backingBlock face
    const dx = anchor.backingBlock.x - anchor.x;
    const dz = anchor.backingBlock.z - anchor.z;
    const dispX = anchor.x + 0.5 + dx * 0.47;
    const dispY = anchor.y + 0.5;
    const dispZ = anchor.z + 0.5 + dz * 0.47;
    const yaw = facingToYaw(anchor.facing);

    const disp = world.createEntity('minecraft:item_display');
    disp.setPosition(dispX, dispY, dispZ);
    disp.setRotation(yaw);
    disp.setPitch(0);
    disp.addTag(PAGE_DISPLAY_TAG);
    disp.spawn();

    const dnbt = disp.getEntityNbt();
    const displayPayload = api.stringToNbt(
      '{item_display:"fixed",' +
        'item:{id:"minecraft:paper",Count:1b,tag:{CustomModelData:' +
        design.customModelData +
        '}},' +
        'transformation:{translation:[0.0f,0.0f,0.0f],left_rotation:[0.0f,0.0f,0.0f,1.0f],scale:[0.68f,0.82f,0.02f],right_rotation:[0.0f,0.0f,0.0f,1.0f]}}'
    );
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
        facing: anchor.facing,
      },
      displayPos: {
        x: dispX,
        y: dispY,
        z: dispZ,
        yaw: yaw,
      },
      pageNumber: design.pageNumber,
      customModelData: design.customModelData,
      title: design.title,
      displayUuid: disp.getUUID(),
      collected: false,
    });
  }

  state.activePages = spawnedPages;
  return spawnedPages;
}

/**
 * Looks up an uncollected pageEntry at block coordinates (bx, by, bz) or by landmarkId.
 */
export function findPageEntryAtBlock(world, bx, by, bz, landmarkIdFallback) {
  const state = getState(world);
  const pages = state.activePages || [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (!p || p.collected) {
      continue;
    }
    if (p.anchor.x === bx && p.anchor.y === by && p.anchor.z === bz) {
      return p;
    }
  }
  if (landmarkIdFallback != null) {
    const lmId = Number(landmarkIdFallback);
    for (let j = 0; j < pages.length; j++) {
      const p2 = pages[j];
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
export function findPageEntryInPlayerCone(world, player) {
  if (!world || !player) {
    return null;
  }
  const state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return null;
  }
  const pages = state.activePages || [];
  if (!pages.length) {
    return null;
  }

  const yawRad = player.getRotation() * DEG_TO_RAD;
  const pitchRad = player.getPitch() * DEG_TO_RAD;
  const vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  const vy = -Math.sin(pitchRad);
  const vz = Math.cos(yawRad) * Math.cos(pitchRad);

  const ex = player.getX();
  const ey = player.getY() + PLAYER_EYE_HEIGHT;
  const ez = player.getZ();

  let bestEntry = null;
  let bestScore = -999;

  for (let i = 0; i < pages.length; i++) {
    const entry = pages[i];
    if (!entry || entry.collected) {
      continue;
    }

    const ax = entry.anchor.x + 0.5;
    const ay = entry.anchor.y + 0.5;
    const az = entry.anchor.z + 0.5;

    const dxA = ax - ex;
    const dyA = ay - ey;
    const dzA = az - ez;
    const distA = Math.sqrt(dxA * dxA + dyA * dyA + dzA * dzA);

    const dxD = entry.displayPos.x - ex;
    const dyD = entry.displayPos.y - ey;
    const dzD = entry.displayPos.z - ez;
    const distD = Math.sqrt(dxD * dxD + dyD * dyD + dzD * dzD);

    const minDist = Math.min(distA, distD);
    if (minDist > COLLECT_MAX_DIST) {
      continue;
    }

    const dotA = distA > 1e-4 ? (vx * dxA + vy * dyA + vz * dzA) / distA : 1.0;
    const dotD = distD > 1e-4 ? (vx * dxD + vy * dyD + vz * dzD) / distD : 1.0;
    const bestDot = Math.max(dotA, dotD);

    if (bestDot <= COLLECT_MIN_DOT) {
      continue;
    }

    if (!hasClearRay3D(world, ex, ey, ez, ax, ay, az)) {
      continue;
    }

    const score = bestDot * 2.0 - minDist * 0.25;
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
export function syncCollectedPagesItem(world, player, customModelData) {
  if (!world || !player) {
    return;
  }
  const state = getState(world);
  const count = Math.max(0, Number(state.pagesCollected) || 0);
  if (count <= 0) {
    player.getInventory().setSlot(COLLECTED_PAGES_SLOT, world.createItem('minecraft:air', 1));
    return;
  }
  const cmd = Number(customModelData) || state._lastPageCmd || 1;
  state._lastPageCmd = cmd;

  const stack = world.createItem('minecraft:paper', count);
  stack.setCustomName('§f§lCollected Pages (' + count + '/8)');
  const titles = state.collectedTitles && state.collectedTitles.length ? state.collectedTitles : [];
  stack.setLore(titles.slice());
  const tag = stack.getNbt();
  tag.setInteger('CustomModelData', cmd);
  tag.setBoolean('SlenderCollectedPages', true);

  player.getInventory().setSlot(COLLECTED_PAGES_SLOT, stack);
  player.updatePlayerInventory();
}

function despawnPageDisplay(world, pageEntry, api) {
  let removed = false;
  if (pageEntry.displayUuid) {
    try {
      const ent = world.getEntity(String(pageEntry.displayUuid));
      if (ent && ent.isAlive()) {
        ent.despawn();
        removed = true;
      }
    } catch (err) {}
  }
  if (!removed && pageEntry.displayPos) {
    try {
      const pos = api.getIPos(
        pageEntry.displayPos.x,
        pageEntry.displayPos.y,
        pageEntry.displayPos.z
      );
      const nearby = world.getNearbyEntities(pos, 2, -1);
      if (nearby) {
        const arr = Java.from(nearby);
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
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
export function collectPage(world, player, pageEntry, API) {
  if (!world || !player || !pageEntry || pageEntry.collected) {
    return false;
  }
  const state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return false;
  }

  const api = getNpcApi(API);
  const now = Date.now();

  // Mark collected immediately to prevent double-counting on simultaneous block + player events
  pageEntry.collected = true;
  state.lastPageCollectMs = now;

  // Remove scripted anchor block
  try {
    const anchorBlock = world.getBlock(
      pageEntry.anchor.x,
      pageEntry.anchor.y,
      pageEntry.anchor.z
    );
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
  state.collectedTitles.push(
    '§8#' + state.pagesCollected + ' §7— §f' + pageEntry.title + ' §8(' + pageEntry.landmarkName + ')'
  );

  // Update hotbar Slot 8 stack
  syncCollectedPagesItem(world, player, pageEntry.customModelData);

  // Crisp on-screen Pages: X / 8 subtitle
  const pName = player.getName();
  const subColor = state.pagesCollected >= 8 ? 'dark_red' : state.pagesCollected >= 6 ? 'red' : 'white';
  api.executeCommand(world, 'title ' + pName + ' times 5 35 10');
  api.executeCommand(
    world,
    'title ' +
      pName +
      ' subtitle ' +
      JSON.stringify({ text: 'Pages: ' + state.pagesCollected + ' / 8', color: subColor })
  );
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
