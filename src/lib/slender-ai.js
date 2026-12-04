/**
 * Authentic Psychological Stalking AI Engine for Slender: The Eight Pages (Oakside Park).
 * Handles 5-tier page aggression envelopes, 3D view-cone + true block raymarch LOS,
 * unblinking LivingEntity mannequin facing, smart tree-peeking stalk-position solver,
 * unseen creeping, shock stings, flashlight flicker blackouts, and sanity/static math.
 */

import { HOLDING_CHAMBER, PARK_BOUNDS, SOUNDS } from '~/lib/slender-config';
import {
  GAME_PHASE,
  getActivePlayer,
  getState,
  parkSlendermanInChamber,
  triggerFlashlightFlicker,
} from '~/lib/slender-state';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const PLAYER_EYE_HEIGHT = 1.62;
const SLENDER_CHEST_HEIGHT = 2.2;
const SLENDER_MID_HEIGHT = 1.5;
const SLENDER_FACE_HEIGHT = 2.35;
const SLENDER_EYE_HEIGHT = 2.72;

/**
 * Returns the stalking aggression parameters for the current collected page count (0..7+).
 */
export function getAggressionProfile(pages) {
  const count = Math.max(0, Number(pages) || 0);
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
      isGlimpse: true,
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
      isGlimpse: false,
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
      isGlimpse: false,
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
      isGlimpse: false,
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
    isGlimpse: false,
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
export function isPassableForLOS(blockName) {
  if (!blockName) {
    return true;
  }
  if (
    blockName === 'minecraft:air' ||
    blockName === 'minecraft:cave_air' ||
    blockName === 'minecraft:void_air' ||
    blockName === 'minecraft:light' ||
    blockName === 'minecraft:barrier' ||
    blockName === 'customnpcs:npcscripted'
  ) {
    return true;
  }
  // Leaves and solid trunks/walls MUST block LOS
  if (blockName.indexOf('leaves') !== -1) {
    return false;
  }
  if (
    blockName === 'minecraft:grass' ||
    blockName === 'minecraft:tall_grass' ||
    blockName === 'minecraft:fern' ||
    blockName === 'minecraft:large_fern' ||
    blockName === 'minecraft:dead_bush' ||
    blockName === 'minecraft:brown_mushroom' ||
    blockName === 'minecraft:red_mushroom' ||
    blockName === 'minecraft:moss_carpet' ||
    blockName === 'minecraft:vine' ||
    blockName === 'minecraft:glow_lichen' ||
    blockName === 'minecraft:cobweb' ||
    blockName === 'minecraft:iron_bars' ||
    blockName === 'minecraft:chain' ||
    blockName === 'minecraft:lever' ||
    blockName === 'minecraft:tripwire' ||
    blockName === 'minecraft:string'
  ) {
    return true;
  }
  if (
    blockName.indexOf('carpet') !== -1 ||
    blockName.indexOf('sign') !== -1 ||
    blockName.indexOf('button') !== -1 ||
    blockName.indexOf('pressure_plate') !== -1 ||
    blockName.indexOf('_fence') !== -1 ||
    blockName.indexOf('glass') !== -1 ||
    blockName.indexOf('torch') !== -1 ||
    blockName.indexOf('flower') !== -1 ||
    blockName.indexOf('sapling') !== -1
  ) {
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
  const name = block.getName();
  if (
    name === 'minecraft:air' ||
    name === 'minecraft:cave_air' ||
    name === 'minecraft:void_air' ||
    name === 'minecraft:light' ||
    name === 'minecraft:grass' ||
    name === 'minecraft:tall_grass' ||
    name === 'minecraft:fern' ||
    name === 'minecraft:large_fern' ||
    name === 'minecraft:dead_bush' ||
    name === 'minecraft:brown_mushroom' ||
    name === 'minecraft:red_mushroom' ||
    name === 'minecraft:moss_carpet' ||
    name === 'minecraft:vine' ||
    name === 'minecraft:glow_lichen'
  ) {
    return true;
  }
  if (
    name.indexOf('carpet') !== -1 ||
    name.indexOf('button') !== -1 ||
    name.indexOf('pressure_plate') !== -1 ||
    name.indexOf('sign') !== -1
  ) {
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
  if (
    name === 'minecraft:air' ||
    name === 'minecraft:cave_air' ||
    name === 'minecraft:void_air' ||
    name === 'minecraft:light' ||
    name === 'minecraft:barrier' ||
    name === 'minecraft:water' ||
    name === 'minecraft:lava' ||
    name === 'customnpcs:npcscripted'
  ) {
    return false;
  }
  if (
    name.indexOf('leaves') !== -1 ||
    name.indexOf('iron_bars') !== -1 ||
    name.indexOf('_wall') !== -1 ||
    name.indexOf('fence') !== -1 ||
    name.indexOf('slab') !== -1 ||
    name.indexOf('stairs') !== -1 ||
    name.indexOf('_log') !== -1 ||
    name.indexOf('_wood') !== -1 ||
    name.indexOf('trapdoor') !== -1 ||
    name.indexOf('_door') !== -1 ||
    name.indexOf('cauldron') !== -1 ||
    name.indexOf('campfire') !== -1 ||
    name.indexOf('lantern') !== -1 ||
    name.indexOf('chain') !== -1 ||
    name.indexOf('carpet') !== -1 ||
    name.indexOf('sign') !== -1 ||
    name.indexOf('lever') !== -1 ||
    name.indexOf('button') !== -1 ||
    name === 'minecraft:grass' ||
    name === 'minecraft:tall_grass' ||
    name === 'minecraft:fern' ||
    name === 'minecraft:large_fern' ||
    name === 'minecraft:dead_bush' ||
    name === 'minecraft:brown_mushroom' ||
    name === 'minecraft:red_mushroom' ||
    name === 'minecraft:vine'
  ) {
    return false;
  }
  return true;
}

function isTrunkMaterial(name) {
  if (!name) {
    return false;
  }
  return (
    name.indexOf('_log') !== -1 ||
    name.indexOf('_wood') !== -1 ||
    name.indexOf('basalt') !== -1
  );
}

function isWallCoverMaterial(name) {
  if (!name) {
    return false;
  }
  return (
    name.indexOf('bricks') !== -1 ||
    name.indexOf('concrete') !== -1 ||
    name.indexOf('terracotta') !== -1 ||
    name.indexOf('planks') !== -1 ||
    name.indexOf('deepslate') !== -1 ||
    name.indexOf('stone') !== -1 ||
    name.indexOf('tuff') !== -1 ||
    name.indexOf('quartz') !== -1 ||
    name.indexOf('calcite') !== -1
  );
}

/**
 * Fast 3D voxel step raymarch from (x0,y0,z0) to (x1,y1,z1).
 * Ignores thin passable blocks (light, grass, fern, npcscripted) while blocking on solid walls, trunks, and leaves.
 */
export function hasClearRay3D(world, x0, y0, z0, x1, y1, z1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.25) {
    return true;
  }

  const stepSize = 0.35;
  const steps = Math.ceil(dist / stepSize);
  const invSteps = 1.0 / steps;
  const sx = dx * invSteps;
  const sy = dy * invSteps;
  const sz = dz * invSteps;

  let prevBx = -999999;
  let prevBy = -999999;
  let prevBz = -999999;
  const endBx = Math.floor(x1);
  const endBy = Math.floor(y1);
  const endBz = Math.floor(z1);

  let cx = x0;
  let cy = y0;
  let cz = z0;

  for (let i = 1; i < steps; i++) {
    cx += sx;
    cy += sy;
    cz += sz;
    const bx = Math.floor(cx);
    const by = Math.floor(cy);
    const bz = Math.floor(cz);
    if (bx === prevBx && by === prevBy && bz === prevBz) {
      continue;
    }
    prevBx = bx;
    prevBy = by;
    prevBz = bz;
    if (bx === endBx && by === endBy && bz === endBz) {
      continue;
    }
    const block = world.getBlock(bx, by, bz);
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
export function computeObservation(world, player, npc) {
  const yawRad = player.getRotation() * DEG_TO_RAD;
  const pitchRad = player.getPitch() * DEG_TO_RAD;
  const vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  const vy = -Math.sin(pitchRad);
  const vz = Math.cos(yawRad) * Math.cos(pitchRad);

  const ex = player.getX();
  const ey = player.getY() + PLAYER_EYE_HEIGHT;
  const ez = player.getZ();

  const nx = npc.getX();
  const ny = npc.getY();
  const nz = npc.getZ();

  const tx = nx;
  const ty = ny + SLENDER_CHEST_HEIGHT;
  const tz = nz;

  const dx = tx - ex;
  const dy = ty - ey;
  const dz = tz - ez;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  let ux = 0;
  let uy = 0;
  let uz = 1;
  if (dist > 1e-4) {
    const inv = 1.0 / dist;
    ux = dx * inv;
    uy = dy * inv;
    uz = dz * inv;
  }

  const dot = vx * ux + vy * uy + vz * uz;
  const display = npc.getDisplay();
  const visible = display ? display.getVisible() : 1;

  let hasLOS = false;
  if (dist < 68) {
    const rayChest = hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_CHEST_HEIGHT, nz);
    const rayMid = rayChest
      ? true
      : hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_MID_HEIGHT, nz);
    if (rayChest || rayMid) {
      hasLOS = true;
    } else if (visible === 0 && player.canSeeEntity(npc)) {
      hasLOS = hasClearRay3D(world, ex, ey, ez, nx, ny + SLENDER_EYE_HEIGHT, nz);
    }
  }

  const isObserved = visible === 0 && hasLOS && dot > 0.45 && dist < 38;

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
    uz: uz,
  };
}

/**
 * Rotates Slenderman's wrapper yaw AND underlying MC LivingEntity head/body yaw immediately
 * so his blank alabaster face and charcoal suit stare dead-on at the player with zero head-lag.
 */
export function facePlayerImmediate(npc, player) {
  if (!npc || !player) {
    return 0;
  }
  const dx = player.getX() - npc.getX();
  const dz = player.getZ() - npc.getZ();
  const yaw = Math.atan2(-dx, dz) * RAD_TO_DEG;

  npc.setRotation(yaw);
  const mcEntity = npc.getMCEntity();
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
  for (let cy = groundY + 1; cy <= groundY + 4; cy++) {
    const b = world.getBlock(bx, cy, bz);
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
    const inWatchtowerCabin = bx >= -22 && bx <= -14 && bz >= 27 && bz <= 35;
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
export function resolveStalkGroundY(world, bx, bz) {
  if (
    bx < PARK_BOUNDS.stalkMinX ||
    bx > PARK_BOUNDS.stalkMaxX ||
    bz < PARK_BOUNDS.stalkMinZ ||
    bz > PARK_BOUNDS.stalkMaxZ
  ) {
    return null;
  }

  // Inside the drainage tunnel bore, check the lower tunnel floor first
  const inTunnelFootprint = bx >= -11 && bx <= 3 && bz >= -76 && bz <= -60;
  const startY = inTunnelFootprint ? -57 : -48;

  for (let y = startY; y >= -62; y--) {
    if (isRoofOrDisallowedElevation(bx, y, bz)) {
      continue;
    }
    const floorBlock = world.getBlock(bx, y, bz);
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
  let bonus = 0;
  const checkY = groundY + 2;
  for (let ox = -2; ox <= 2; ox++) {
    for (let oz = -2; oz <= 2; oz++) {
      if (ox === 0 && oz === 0) {
        continue;
      }
      const distManhattan = Math.abs(ox) + Math.abs(oz);
      if (distManhattan > 3) {
        continue;
      }
      const b = world.getBlock(bx + ox, checkY, bz + oz);
      if (!b || b.isAir()) {
        continue;
      }
      const name = b.getName();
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
  const yawRad = player.getRotation() * DEG_TO_RAD;
  const lookX = -Math.sin(yawRad);
  const lookZ = Math.cos(yawRad);

  if (state && typeof state._moveDirX === 'number' && typeof state._moveDirZ === 'number') {
    const mx = state._moveDirX;
    const mz = state._moveDirZ;
    const mLen = Math.sqrt(mx * mx + mz * mz);
    if (mLen > 0.25) {
      const bx = lookX * 0.55 + (mx / mLen) * 0.45;
      const bz = lookZ * 0.55 + (mz / mLen) * 0.45;
      const bLen = Math.sqrt(bx * bx + bz * bz);
      if (bLen > 1e-4) {
        return { x: bx / bLen, z: bz / bLen };
      }
    }
  }
  return { x: lookX, z: lookZ };
}

/**
 * Samples 28 candidate (x, z) points in [minDist, maxDist] within PARK_BOUNDS (-92..92),
 * enforcing roof/canopy rejection, 4-block vertical clearance, anti-pop-in LOS filtering,
 * and tree-peek cover scoring.
 */
export function findStalkPosition(world, player, pages, allowBlackoutAmbush) {
  const state = getState(world);
  const profile = getAggressionProfile(pages);
  const refDir = getPlayerReferenceDirection(player, state);
  const baseAngle = Math.atan2(refDir.z, refDir.x);

  const yawRad = player.getRotation() * DEG_TO_RAD;
  const pitchRad = player.getPitch() * DEG_TO_RAD;
  const vx = -Math.sin(yawRad) * Math.cos(pitchRad);
  const vy = -Math.sin(pitchRad);
  const vz = Math.cos(yawRad) * Math.cos(pitchRad);

  const px = player.getX();
  const py = player.getY();
  const pz = player.getZ();
  const ex = px;
  const ey = py + PLAYER_EYE_HEIGHT;
  const ez = pz;

  let best = null;
  const totalSamples = 28;

  for (let i = 0; i < totalSamples; i++) {
    const isBehind = Math.random() < profile.behindProb;
    const degOffset = isBehind ? randRange(110, 180) : randRange(45, 105);
    const sign = Math.random() < 0.5 ? -1 : 1;
    const theta = baseAngle + sign * degOffset * DEG_TO_RAD;
    const radius = randRange(profile.minDist, profile.maxDist);

    let rawX = px + Math.cos(theta) * radius;
    let rawZ = pz + Math.sin(theta) * radius;

    // Reflect inward if sampling near perimeter fence so candidates stay in the woods
    if (rawX < PARK_BOUNDS.stalkMinX || rawX > PARK_BOUNDS.stalkMaxX) {
      rawX = px - Math.cos(theta) * radius;
    }
    if (rawZ < PARK_BOUNDS.stalkMinZ || rawZ > PARK_BOUNDS.stalkMaxZ) {
      rawZ = pz - Math.sin(theta) * radius;
    }

    const bx = Math.floor(clamp(rawX, PARK_BOUNDS.stalkMinX, PARK_BOUNDS.stalkMaxX));
    const bz = Math.floor(clamp(rawZ, PARK_BOUNDS.stalkMinZ, PARK_BOUNDS.stalkMaxZ));

    const cx = bx + 0.5;
    const cz = bz + 0.5;
    const hdx = cx - px;
    const hdz = cz - pz;
    const hDist = Math.sqrt(hdx * hdx + hdz * hdz);
    if (hDist < Math.max(5.0, profile.minDist * 0.72) || hDist > profile.maxDist + 4.0) {
      continue;
    }

    const groundY = resolveStalkGroundY(world, bx, bz);
    if (groundY === null) {
      continue;
    }

    const cy = groundY + 1;
    const dx = cx - ex;
    const dy = cy + SLENDER_CHEST_HEIGHT - ey;
    const dz = cz - ez;
    const dist3D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const candDot = (vx * dx + vy * dy + vz * dz) / dist3D;

    const canSee =
      hasClearRay3D(world, ex, ey, ez, cx, cy + SLENDER_CHEST_HEIGHT, cz) ||
      hasClearRay3D(world, ex, ey, ez, cx, cy + SLENDER_MID_HEIGHT, cz);

    let usedBlackoutAmbush = false;
    if (candDot > 0.30 && canSee) {
      if (!allowBlackoutAmbush) {
        continue;
      }
      usedBlackoutAmbush = true;
    }

    let score = 10.0 + Math.random() * 4.0;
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
        usedBlackoutAmbush: usedBlackoutAmbush,
      };
    }
  }

  // Fallback sweep strictly behind player if tight terrain rejected all 28 samples
  if (!best) {
    for (let j = 0; j < 12; j++) {
      const deg = 135 + (j % 6) * 15 * (j % 2 === 0 ? 1 : -1);
      const theta = baseAngle + deg * DEG_TO_RAD;
      const r = (profile.minDist + profile.maxDist) * 0.5;
      const bx = Math.floor(
        clamp(px + Math.cos(theta) * r, PARK_BOUNDS.stalkMinX, PARK_BOUNDS.stalkMaxX)
      );
      const bz = Math.floor(
        clamp(pz + Math.sin(theta) * r, PARK_BOUNDS.stalkMinZ, PARK_BOUNDS.stalkMaxZ)
      );
      const groundY = resolveStalkGroundY(world, bx, bz);
      if (groundY === null) {
        continue;
      }
      const cx = bx + 0.5;
      const cy = groundY + 1;
      const cz = bz + 0.5;
      const dx = cx - ex;
      const dy = cy + SLENDER_CHEST_HEIGHT - ey;
      const dz = cz - ez;
      const dist3D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const candDot = (vx * dx + vy * dy + vz * dz) / dist3D;
      const canSee = hasClearRay3D(world, ex, ey, ez, cx, cy + SLENDER_CHEST_HEIGHT, cz);
      if (candDot > 0.30 && canSee && !allowBlackoutAmbush) {
        continue;
      }
      best = {
        x: cx,
        y: cy,
        z: cz,
        groundY: groundY,
        dist: dist3D,
        dot: candDot,
        hasLOS: canSee,
        score: 1.0,
        usedBlackoutAmbush: candDot > 0.30 && canSee,
      };
      break;
    }
  }

  return best;
}

function resolveCreepGroundY(world, bx, bz, curGroundY) {
  if (
    bx < PARK_BOUNDS.stalkMinX ||
    bx > PARK_BOUNDS.stalkMaxX ||
    bz < PARK_BOUNDS.stalkMinZ ||
    bz > PARK_BOUNDS.stalkMaxZ
  ) {
    return null;
  }
  const candidates = [curGroundY, curGroundY + 1, curGroundY - 1];
  for (let i = 0; i < candidates.length; i++) {
    const gy = candidates[i];
    if (gy < -62 || isRoofOrDisallowedElevation(bx, gy, bz)) {
      continue;
    }
    const floorBlock = world.getBlock(bx, gy, bz);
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
  const nx = npc.getX();
  const ny = npc.getY();
  const nz = npc.getZ();
  const px = player.getX();
  const pz = player.getZ();

  const hdx = px - nx;
  const hdz = pz - nz;
  const hDist = Math.sqrt(hdx * hdx + hdz * hdz);
  if (hDist <= 1.75) {
    return false;
  }

  const step = Math.min(creepSpeed * dt, hDist - 1.72);
  if (step <= 0.001) {
    return false;
  }

  const baseAngle = Math.atan2(hdz, hdx);
  const curGroundY = Math.round(ny) - 1;
  const steerOffsets = [0, 0.65, -0.65, 1.15, -1.15];

  for (let i = 0; i < steerOffsets.length; i++) {
    const ang = baseAngle + steerOffsets[i];
    const tx = clamp(nx + Math.cos(ang) * step, PARK_BOUNDS.stalkMinX + 0.5, PARK_BOUNDS.stalkMaxX + 0.5);
    const tz = clamp(nz + Math.sin(ang) * step, PARK_BOUNDS.stalkMinZ + 0.5, PARK_BOUNDS.stalkMaxZ + 0.5);
    const bx = Math.floor(tx);
    const bz = Math.floor(tz);
    const nextGroundY = resolveCreepGroundY(world, bx, bz, curGroundY);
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
  const baseFloorY = Math.round(py) - 1;
  const angleDegs = [0, 35, -35, 70, -70, 110, -110, 145, -145, 180];
  const radii = [distMeters, Math.max(1.05, distMeters * 0.8)];

  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const r = radii[rIdx];
    for (let aIdx = 0; aIdx < angleDegs.length; aIdx++) {
      const yaw = baseYawRad + angleDegs[aIdx] * DEG_TO_RAD;
      const cx = clamp(px + -Math.sin(yaw) * r, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6);
      const cz = clamp(pz + Math.cos(yaw) * r, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6);
      const bx = Math.floor(cx);
      const bz = Math.floor(cz);

      for (let dy = 1; dy >= -2; dy--) {
        const gy = baseFloorY + dy;
        const floor = world.getBlock(bx, gy, bz);
        if (!floor || floor.isAir() || !isValidFloorBlockName(floor.getName())) {
          continue;
        }
        const b1 = world.getBlock(bx, gy + 1, bz);
        const b2 = world.getBlock(bx, gy + 2, bz);
        const b3 = world.getBlock(bx, gy + 3, bz);
        if (isPassableBodyBlock(b1) && isPassableBodyBlock(b2) && isPassableBodyBlock(b3)) {
          return { x: cx, y: gy + 1, z: cz };
        }
      }
    }
  }

  return {
    x: clamp(px + -Math.sin(baseYawRad) * distMeters, PARK_BOUNDS.minX + 0.6, PARK_BOUNDS.maxX - 0.6),
    y: py,
    z: clamp(pz + Math.cos(baseYawRad) * distMeters, PARK_BOUNDS.minZ + 0.6, PARK_BOUNDS.maxZ - 0.6),
  };
}

/**
 * Teleports Slenderman cleanly in front of the player (clamped to walkable ground without clipping walls),
 * makes him visible, faces the player, and writes jumpscareTargetYaw/Pitch onto game state.
 */
export function teleportInFrontOfPlayerForJumpscare(world, player, npc, distMeters) {
  const state = getState(world);
  const d = Number(distMeters) > 0 ? Number(distMeters) : 1.35;

  const px = player.getX();
  const py = player.getY();
  const pz = player.getZ();
  const yawRad = player.getRotation() * DEG_TO_RAD;

  const spot = resolveCloseJumpscareSpot(world, px, py, pz, yawRad, d);

  if (npc && npc.isAlive()) {
    npc.setPosition(spot.x, spot.y, spot.z);
    npc.setMotionX(0);
    npc.setMotionY(0);
    npc.setMotionZ(0);
    const display = npc.getDisplay();
    if (display && display.getVisible() !== 0) {
      display.setVisible(0);
    }
    facePlayerImmediate(npc, player);
    npc.updateClient();
  }

  const ddx = spot.x - px;
  const ddy = spot.y + SLENDER_FACE_HEIGHT - (py + PLAYER_EYE_HEIGHT);
  const ddz = spot.z - pz;
  const hLen = Math.sqrt(ddx * ddx + ddz * ddz) || 0.001;
  const targetYaw = Math.atan2(-ddx, ddz) * RAD_TO_DEG;
  const targetPitch = Math.atan2(-ddy, hLen) * RAD_TO_DEG;

  state.jumpscareTargetYaw = targetYaw;
  state.jumpscareTargetPitch = targetPitch;
  state.distToPlayer = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);

  return {
    x: spot.x,
    y: spot.y,
    z: spot.z,
    yaw: targetYaw,
    pitch: targetPitch,
  };
}

function updatePlayerMovementTracking(player, state) {
  const px = player.getX();
  const pz = player.getZ();
  if (state._lastPx !== null && state._lastPz !== null) {
    const dx = px - state._lastPx;
    const dz = pz - state._lastPz;
    const stepLen = Math.sqrt(dx * dx + dz * dz);
    if (stepLen > 0.03 && stepLen < 4.0) {
      state._moveDirX = state._moveDirX * 0.6 + (dx / stepLen) * 0.4;
      state._moveDirZ = state._moveDirZ * 0.6 + (dz / stepLen) * 0.4;
    }
  }
  state._lastPx = px;
  state._lastPz = pz;
}

/**
 * Primary 50ms stalking AI tick invoked by Slenderman's fast-tick loop.
 */
export function tickSlendermanAI(world, npc, dtSeconds) {
  if (!world || !npc || !npc.isAlive()) {
    return;
  }

  const state = getState(world);
  const now = Date.now();
  const dt = clamp(Number(dtSeconds) || 0.05, 0.005, 0.25);

  const player = getActivePlayer(world);
  if (!player || !player.isAlive()) {
    return;
  }

  updatePlayerMovementTracking(player, state);

  const phase = state.phase;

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
    const display = npc.getDisplay();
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
    const elapsedSilence = now - state.eighthPageCollectedMs;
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
  const pages = Math.max(0, Number(state.pagesCollected) || 0);
  const profile = getAggressionProfile(pages);

  // Tighten teleport cadence immediately whenever a new page is picked up
  if (state._lastAiPages !== pages) {
    state._lastAiPages = pages;
    state.glimpseHideAtMs = 0;
    state._glimpseSeen = false;
    const tightenedNext = now + randRange(profile.minIntervalMs * 0.45, profile.maxIntervalMs * 0.75);
    if (!state.nextTeleportAtMs || state.nextTeleportAtMs > tightenedNext) {
      state.nextTeleportAtMs = tightenedNext;
    }
  }

  if (!state.nextTeleportAtMs || state.nextTeleportAtMs <= 0) {
    state.nextTeleportAtMs = now + randRange(profile.minIntervalMs, profile.maxIntervalMs);
  }

  let obs = computeObservation(world, player, npc);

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
    const rollBlackout =
      profile.blackoutAmbushProb > 0 && Math.random() < profile.blackoutAmbushProb;

    // Never awkwardly vanish right while the player is actively staring at Slenderman unless blackout ambush triggers
    if (obs.isObserved && !rollBlackout && !profile.isGlimpse) {
      state.nextTeleportAtMs = now + 350;
    } else {
      const targetPos = findStalkPosition(world, player, pages, rollBlackout);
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

        const display = npc.getDisplay();
        if (display && display.getVisible() !== 0) {
          display.setVisible(0);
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
          state.nextTeleportAtMs =
            now + 6000 + randRange(profile.minIntervalMs, profile.maxIntervalMs);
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
  const shockCond = obs.visible === 0 && obs.hasLOS && obs.dot > 0.55 && obs.dist < 22;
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
    state.staticLevel +=
      dt * profile.staticMult * Math.pow(Math.max(0.12, 1.0 - obs.dist / 40.0), 1.6) * 0.85;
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
  if (
    state.staticLevel >= 1.0 &&
    !state.jumpscareTriggered &&
    (phase === GAME_PHASE.INTRO || phase === GAME_PHASE.HUNTING)
  ) {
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
