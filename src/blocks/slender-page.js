/**
 * Scripted Page Anchor Block Entry Script (`blocks/slender-page.js`).
 * Effortlessly collects the page on either right-click (`interact`) or left-click (`clicked`).
 */

import { collectPage, findPageEntryAtBlock } from '~/lib/slender-pages';

function tryCollectFromBlockEvent(e) {
  if (!e || !e.block || !e.player) {
    return false;
  }
  const block = e.block;
  const world = block.getWorld();
  let lmFallback = null;
  try {
    const sd = block.getStoreddata();
    if (sd && sd.has('landmarkId')) {
      lmFallback = sd.get('landmarkId');
    }
  } catch (err) {}

  const entry = findPageEntryAtBlock(
    world,
    block.getX(),
    block.getY(),
    block.getZ(),
    lmFallback
  );
  if (!entry) {
    return false;
  }
  return collectPage(world, e.player, entry, e.API);
}

export function interact(e) {
  if (e && typeof e.setCanceled === 'function') {
    if (typeof e.isCancelable !== 'function' || e.isCancelable()) {
      e.setCanceled(true);
    }
  }
  tryCollectFromBlockEvent(e);
}

export function clicked(e) {
  tryCollectFromBlockEvent(e);
}
