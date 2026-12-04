/**
 * Scripted Flashlight Item Entry Script (`items/flashlight.js`).
 * Toggles the directional flashlight beam on right-click (`interact`), with debounce
 * and automatic guard when right-clicking a Slender page or Lobby Noticeboard.
 */

import {
  configureFlashlightStack,
  giveFlashlightItem,
  isFlashlightItem,
  toggleFlashlight,
} from '~/lib/slender-flashlight';
import { collectPage, findPageEntryInPlayerCone } from '~/lib/slender-pages';
import { GAME_PHASE, getState } from '~/lib/slender-state';

function safeCancel(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
}

export function init(e) {
  if (!e || !e.item) {
    return;
  }
  if (isFlashlightItem(e.item)) {
    return;
  }
  configureFlashlightStack(e.item, 1.0, e.API);
}

export function interact(e) {
  if (!e || !e.player) {
    return;
  }
  safeCancel(e);
  const world = e.player.getWorld();
  const state = getState(world);
  state.activePlayerName = e.player.getName();

  // Prioritize collecting a page in crosshair cone over toggling flashlight off mid-grab
  if (state.phase === GAME_PHASE.INTRO || state.phase === GAME_PHASE.HUNTING) {
    const pageEntry = findPageEntryInPlayerCone(world, e.player);
    if (pageEntry && collectPage(world, e.player, pageEntry, e.API)) {
      return;
    }
  }

  toggleFlashlight(world, e.player, 'item_interact');
}

export function toss(e) {
  if (!e || !e.player) {
    return;
  }
  safeCancel(e);
  giveFlashlightItem(e.player.getWorld(), e.player, e.API);
}
