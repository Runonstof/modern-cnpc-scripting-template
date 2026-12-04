/**
 * Oakside Park (Slender: The Eight Pages) — Shared World, Landmark, Page & Audio Configuration.
 * Verified against live Minecraft 1.20.1 world coordinates (.agent/landmarks.json).
 */

export const PARK_BOUNDS = {
  minX: -95,
  maxX: 95,
  minZ: -95,
  maxZ: 95,
  fenceCoord: 96,
  stalkMinX: -92,
  stalkMaxX: 92,
  stalkMinZ: -92,
  stalkMaxZ: 92,
  bedrockY: -63,
};

export const SPAWN_CONFIG = {
  x: 0.5,
  y: -59,
  z: 88.5,
  yaw: 180,
  pitch: 0,
};

export const HOLDING_CHAMBER = {
  x: 0.5,
  y: -62,
  z: 112.5,
};

export const FLASHLIGHT_CUSTOM_MODEL_DATA = 9;

export const LANDMARKS = [
  {
    id: 1,
    key: 'bathroom_complex',
    name: 'The Tiled Bathroom Complex',
    center: { x: 22, padY: -56, z: 18 },
    footprint: { minX: 13, maxX: 31, minZ: 10, maxZ: 26 },
    isIndoor: true,
    pageAnchor: {
      x: 21,
      y: -54,
      z: 18,
      facing: 'west',
      backingBlock: { x: 22, y: -54, z: 18, expectedMaterial: 'minecraft:quartz_bricks' },
      playerStandSpot: { x: 19, y: -55, z: 18, floorBlockY: -56 },
    },
  },
  {
    id: 2,
    key: 'gnarled_tree',
    name: 'The Ancient Gnarled Dead Tree',
    center: { x: -14, padY: -57, z: -22 },
    footprint: { minX: -23, maxX: -5, minZ: -31, maxZ: -13 },
    isIndoor: false,
    pageAnchor: {
      x: -14,
      y: -55,
      z: -19,
      facing: 'south',
      backingBlock: { x: -14, y: -55, z: -20, expectedMaterial: 'minecraft:stripped_dark_oak_wood' },
      playerStandSpot: { x: -14, y: -56, z: -17, floorBlockY: -57 },
    },
  },
  {
    id: 3,
    key: 'fuel_silos',
    name: 'Rusted Industrial Fuel Silos',
    center: { x: -62, padY: -56, z: -58 },
    footprint: { minX: -73, maxX: -51, minZ: -69, maxZ: -47 },
    isIndoor: false,
    pageAnchor: {
      x: -61,
      y: -54,
      z: -63,
      facing: 'west',
      backingBlock: { x: -60, y: -54, z: -63, expectedMaterial: 'minecraft:red_terracotta' },
      playerStandSpot: { x: -63, y: -55, z: -63, floorBlockY: -56 },
    },
  },
  {
    id: 4,
    key: 'cross_walls',
    name: 'The Cross-Shaped Bunker Walls',
    center: { x: 62, padY: -58, z: -12 },
    footprint: { minX: 52, maxX: 72, minZ: -22, maxZ: -2 },
    isIndoor: false,
    pageAnchor: {
      x: 59,
      y: -56,
      z: -11,
      facing: 'south',
      backingBlock: { x: 59, y: -56, z: -12, expectedMaterial: 'minecraft:mossy_stone_bricks' },
      playerStandSpot: { x: 59, y: -57, z: -9, floorBlockY: -58 },
    },
  },
  {
    id: 5,
    key: 'logging_camp',
    name: 'Abandoned Logging Camp & Timber Stacks',
    center: { x: -64, padY: -59, z: -12 },
    footprint: { minX: -75, maxX: -53, minZ: -22, maxZ: -2 },
    isIndoor: false,
    pageAnchor: {
      x: -56,
      y: -57,
      z: -11,
      facing: 'west',
      backingBlock: { x: -55, y: -57, z: -11, expectedMaterial: 'minecraft:spruce_planks' },
      playerStandSpot: { x: -58, y: -58, z: -11, floorBlockY: -59 },
    },
  },
  {
    id: 6,
    key: 'drainage_tunnel',
    name: 'The Concrete Drainage Tunnel',
    center: { x: -4, padY: -59, z: -68 },
    footprint: { minX: -15, maxX: 7, minZ: -76, maxZ: -60 },
    isIndoor: true,
    pageAnchor: {
      x: -4,
      y: -57,
      z: -70,
      facing: 'south',
      backingBlock: { x: -4, y: -57, z: -71, expectedMaterial: 'minecraft:gray_concrete' },
      playerStandSpot: { x: -4, y: -58, z: -68, floorBlockY: -59 },
    },
  },
  {
    id: 7,
    key: 'abandoned_campsite',
    name: 'Rusted Pickup Truck & Abandoned Campsite',
    center: { x: 58, padY: -58, z: 56 },
    footprint: { minX: 48, maxX: 68, minZ: 47, maxZ: 65 },
    isIndoor: false,
    pageAnchor: {
      x: 60,
      y: -56,
      z: 51,
      facing: 'south',
      backingBlock: { x: 60, y: -56, z: 50, expectedMaterial: 'minecraft:spruce_planks' },
      playerStandSpot: { x: 60, y: -57, z: 53, floorBlockY: -58 },
    },
  },
  {
    id: 8,
    key: 'rock_spires',
    name: 'Jagged Monolith Rock Spires',
    center: { x: -58, padY: -56, z: 52 },
    footprint: { minX: -68, maxX: -48, minZ: 42, maxZ: 62 },
    isIndoor: false,
    pageAnchor: {
      x: -58,
      y: -54,
      z: 54,
      facing: 'south',
      backingBlock: { x: -58, y: -54, z: 53, expectedMaterial: 'minecraft:deepslate' },
      playerStandSpot: { x: -58, y: -55, z: 56, floorBlockY: -56 },
    },
  },
  {
    id: 9,
    key: 'watchtower',
    name: 'Decrepit Wooden Watchtower / Ranger Shack',
    center: { x: -18, padY: -57, z: 32 },
    footprint: { minX: -28, maxX: -8, minZ: 22, maxZ: 42 },
    cabinFloorY: -53,
    isIndoor: true,
    pageAnchor: {
      x: -18,
      y: -51,
      z: 28,
      facing: 'south',
      backingBlock: { x: -18, y: -51, z: 27, expectedMaterial: 'minecraft:spruce_planks' },
      playerStandSpot: { x: -18, y: -52, z: 30, floorBlockY: -53 },
    },
  },
  {
    id: 10,
    key: 'generator_shed',
    name: 'Collapsed Generator Shed & Radio Mast',
    center: { x: 60, padY: -56, z: -60 },
    footprint: { minX: 49, maxX: 71, minZ: -71, maxZ: -49 },
    isIndoor: true,
    pageAnchor: {
      x: 57,
      y: -54,
      z: -64,
      facing: 'south',
      backingBlock: { x: 57, y: -54, z: -65, expectedMaterial: 'minecraft:bricks' },
      playerStandSpot: { x: 57, y: -55, z: -62, floorBlockY: -56 },
    },
  },
];

export const PAGE_DESIGNS = [
  {
    pageNumber: 1,
    customModelData: 1,
    title: 'FOLLOWS',
    texture: 'slenderman:item/page_1',
  },
  {
    pageNumber: 2,
    customModelData: 2,
    title: 'NO NO NO NO NO NO',
    texture: 'slenderman:item/page_2',
  },
  {
    pageNumber: 3,
    customModelData: 3,
    title: "DON'T LOOK / OR IT TAKES YOU",
    texture: 'slenderman:item/page_3',
  },
  {
    pageNumber: 4,
    customModelData: 4,
    title: 'LEAVE ME ALONE',
    texture: 'slenderman:item/page_4',
  },
  {
    pageNumber: 5,
    customModelData: 5,
    title: 'HELP ME',
    texture: 'slenderman:item/page_5',
  },
  {
    pageNumber: 6,
    customModelData: 6,
    title: "CAN'T RUN",
    texture: 'slenderman:item/page_6',
  },
  {
    pageNumber: 7,
    customModelData: 7,
    title: 'ALWAYS WATCHES / NO EYES',
    texture: 'slenderman:item/page_7',
  },
  {
    pageNumber: 8,
    customModelData: 8,
    title: 'NO ESCAPE (8 / 8)',
    texture: 'slenderman:item/page_8',
  },
];

export const SOUNDS = {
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
  GATE_CLANK: 'slenderman:gate_clank',
};
