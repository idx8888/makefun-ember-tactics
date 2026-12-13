// Ember Wardens: board, terrain and unit definitions.
// The game is a turn-based tactics duel on a ruined garden grid: four ember-kin
// wardens defend the last brazier against frost wisps. Terrain changes the plan:
// frost costs double to cross, garden beds give cover, braziers heal friends.
export const COLS = 10;
export const ROWS = 8;

/** One fixed step of the simulation, in seconds. */
export const STEP = 1 / 60;

/** Seconds an enemy action pauses the board while it resolves. */
export const ENEMY_PAUSE = 0.55;

/** Terrain codes used by the map strings below. */
export const TERRAIN = {
  GRASS: '.',
  WALL: 'W',
  FROST: 'F',
  GARDEN: 'G',
  BRAZIER: 'B',
};

/** The ruined garden. Wardens start at the bottom, wisps at the top. */
export const MAP = [
  'W..G....W',
  '..F..F...',
  '.G..B..G.',
  '..........',
  '...F.F....',
  '.G....B.G.',
  '..F..F...',
  'W..G....W',
];

/** Move cost of entering a tile (Infinity is impassable). */
export function moveCost(terrain) {
  if (terrain === TERRAIN.WALL) return Infinity;
  if (terrain === TERRAIN.FROST) return 2;
  return 1;
}

/** Hit-chance penalty for a defender standing on this terrain. */
export function coverPenalty(terrain) {
  return terrain === TERRAIN.GARDEN ? 15 : 0;
}

/** HP a friendly unit regains at the start of its side's turn beside a brazier. */
export const BRAZIER_HEAL = 2;

/** Warden kinds: name, colour, silhouette key, stats. */
export const WARDEN_KINDS = {
  knight: { name: 'Asha', title: 'Ember Knight', hp: 14, move: 4, range: 1, damage: 5, speed: 5, color: '#ff7a2f', icon: 'sword' },
  archer: { name: 'Rin', title: 'Flame Archer', hp: 9, move: 3, range: 3, damage: 4, speed: 6, color: '#ffb02e', icon: 'bow' },
  mage: { name: 'Vex', title: 'Cinder Mage', hp: 8, move: 3, range: 2, damage: 6, speed: 4, color: '#e05cff', icon: 'staff' },
  bearer: { name: 'Luma', title: 'Lantern Bearer', hp: 11, move: 4, range: 1, damage: 3, speed: 5, color: '#ffd76a', icon: 'lantern' },
};

/** Enemy kinds. */
export const ENEMY_KINDS = {
  wisp: { name: 'Frost Wisp', hp: 6, move: 3, range: 1, damage: 3, speed: 5, color: '#7fd4ff', icon: 'wisp' },
  shard: { name: 'Ice Shard', hp: 5, move: 2, range: 3, damage: 3, speed: 6, color: '#bfe9ff', icon: 'shard' },
  brute: { name: 'Rime Brute', hp: 12, move: 2, range: 1, damage: 5, speed: 3, color: '#5aa8e8', icon: 'brute' },
};

/** Where each side deploys, in order. */
export const WARDEN_DEPLOY = [
  { kind: 'knight', x: 2, y: 7 },
  { kind: 'archer', x: 4, y: 7 },
  { kind: 'mage', x: 6, y: 7 },
  { kind: 'bearer', x: 8, y: 6 },
];
export const ENEMY_DEPLOY = [
  { kind: 'wisp', x: 2, y: 0 },
  { kind: 'wisp', x: 5, y: 0 },
  { kind: 'wisp', x: 8, y: 1 },
  { kind: 'shard', x: 4, y: 1 },
  { kind: 'brute', x: 6, y: 0 },
];

/** Hit chance: melee is sure, ranged can miss, cover helps the defender. */
export const MELEE_HIT = 100;
export const RANGED_HIT = 85;

/** Mage splash: damage to enemies adjacent to the main target. */
export const MAGE_SPLASH = 2;
/** Bearer kindle: HP her attack restores to the weakest adjacent ally. */
export const BEARER_HEAL = 3;

/** Local-storage key for the best result (fewest rounds to win). */
export const BEST_KEY = 'ember-wardens-best-rounds';
