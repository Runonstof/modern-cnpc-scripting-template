/**
 * Slenderman CustomNPC Entry Script (`npcs/slenderman.js`).
 * Enforces complete vanilla silence, invulnerability, and binds the 50ms fast-tick stalking AI.
 */

import { subscribe } from '~/lib/fast-tick';
import {
  computeObservation,
  facePlayerImmediate,
  findStalkPosition,
  getAggressionProfile,
  hasClearRay3D,
  resolveStalkGroundY,
  teleportInFrontOfPlayerForJumpscare,
  tickSlendermanAI,
} from '~/lib/slender-ai';
import {
  ensureSlenderman,
  GAME_PHASE,
  getSlendermanNpc,
  getState,
  parkSlendermanInChamber,
  resetMatchState,
  setSlendermanUuid,
  triggerFlashlightFlicker,
} from '~/lib/slender-state';

const FAST_TICK_JOB_ID = 'slenderman-ai';
const FAST_TICK_PERIOD_MS = 50;
const AI_API_KEY = 'slenderAiApi';

function publishAiApi(world, force) {
  const temp = world.getTempdata();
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
      tickSlendermanAI: tickSlendermanAI,
    });
  }
}

function enforceSilenceAndImmobilize(npc) {
  if (!npc || !npc.isAlive()) {
    return;
  }

  const advanced = npc.getAdvanced();
  if (advanced) {
    for (let s = 0; s <= 4; s++) {
      advanced.setSound(s, '');
    }
  }

  const ai = npc.getAi();
  if (ai) {
    ai.setMovingType(0);
    ai.setStandingType(1);
    ai.setReturnsHome(false);
    ai.setWalkingSpeed(0);
    ai.setRetaliateType(3);
  }

  const stats = npc.getStats();
  if (stats) {
    stats.setAggroRange(0);
  }

  const mcEntity = npc.getMCEntity();
  if (mcEntity) {
    // m_20067_ = net.minecraft.world.entity.Entity#isSilent
    const alreadySilent = mcEntity.m_20067_();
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
  const world = npc.getWorld();
  const state = getState(world);
  const now = Date.now();
  let realDt = schedulerDt || 0.05;
  if (state._lastAiTickMs > 0) {
    realDt = Math.max(0.005, Math.min(0.20, (now - state._lastAiTickMs) / 1000));
  }
  state._lastAiTickMs = now;
  tickSlendermanAI(world, npc, realDt);
}

export function init(e) {
  const npc = e.npc;
  const world = npc.getWorld();
  enforceSilenceAndImmobilize(npc);
  setSlendermanUuid(world, npc.getUUID());
  publishAiApi(world, true);
  subscribe(world, FAST_TICK_JOB_ID, npc, FAST_TICK_PERIOD_MS, onFastTick);
}

export function tick(e) {
  const npc = e.npc;
  const world = npc.getWorld();
  const mcEntity = npc.getMCEntity();
  if (mcEntity) {
    // m_20067_ = net.minecraft.world.entity.Entity#isSilent
    if (!mcEntity.m_20067_()) {
      // m_20225_ = net.minecraft.world.entity.Entity#setSilent
      mcEntity.m_20225_(true);
    }
  }
  const state = getState(world);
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

export function damaged(e) {
  if (e) {
    e.damage = 0;
    e.clearTarget = true;
    safeCancel(e);
  }
}

export function interact(e) {
  safeCancel(e);
}

export function collide(e) {
  if (!e || !e.entity || !e.npc) {
    return;
  }
  const world = e.npc.getWorld();
  const state = getState(world);
  if (state.phase !== GAME_PHASE.INTRO && state.phase !== GAME_PHASE.HUNTING) {
    return;
  }
  const typeName = String(e.entity.getTypeName ? e.entity.getTypeName() : '');
  if (typeName.indexOf('player') !== -1) {
    tickSlendermanAI(world, e.npc, 0.05);
  }
}
