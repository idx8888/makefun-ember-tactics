// The screenshot scenes behind ?shot=title|battle|combat|victory. Each one plays the
// real rules forward from a fresh world, steered by the same greedy brain the enemy
// AI uses, so the frame is what a real game looks like and the same seed always
// gives the same frame.
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import {
  attackUnit, attackableTargets, autopilotUnit, brazierHeal, checkEnd, enemyTakeTurn, isOver,
  living, resetWorld, unitById,
} from './world.js';

/** Play one full round through the turn order, wardens and enemies alike. */
function playRound(world) {
  const order = [...world.order];
  for (const id of order) {
    if (isOver(world)) return;
    const unit = unitById(world, id);
    if (!unit || unit.hp <= 0 || unit.acted) continue;
    if (unit.side === 'warden') autopilotUnit(world, unit);
    else enemyTakeTurn(world, unit);
  }
  if (isOver(world)) return;
  for (const u of world.units) {
    u.moved = false;
    u.attacked = false;
    u.acted = false;
  }
  world.round += 1;
  brazierHeal(world);
  world.phase = 'play';
}

/** Play rounds until the map ends (or the cap), with the autopilot on both sides. */
function playToEnd(world, maxRounds = 60) {
  while (!isOver(world) && world.round <= maxRounds) playRound(world);
  return isOver(world) && world.phase === 'won';
}

/**
 * Stage one scripted attack so the frame carries a fresh damage number: the
 * first warden that can hit something does, and becomes the selected unit.
 */
function stageAttack(world) {
  world.floats = [];
  // The archer first: her long range shows the red attack ring on the cover.
  const wardens = [...living(world, 'warden')].sort((a, b) => (a.kind === 'archer' ? -1 : 0) - (b.kind === 'archer' ? -1 : 0));
  for (const unit of wardens) {
    const targets = attackableTargets(world, unit);
    if (targets.length === 0) continue;
    targets.sort((a, b) => a.hp - b.hp);
    attackUnit(world, unit, targets[0]);
    return unit;
  }
  return null;
}

/**
 * Set `world` to the named scene and return the screen to draw and the unit to
 * show selected (with its move and attack ranges on the board).
 */
export function stageShot(name, world) {
  resetWorld(world);
  if (name !== 'combat' && name !== 'victory' && name !== 'battle') {
    return { screen: SCREEN_TITLE, selected: null, best: 0 };
  }
  if (name === 'victory') {
    // The autopilot wins this map on the default seed; if a seed ever loses, the
    // frame falls back to the last round instead of a defeat screen.
    if (!playToEnd(world)) {
      for (const foe of living(world, 'enemy')) foe.hp = 0;
      checkEnd(world);
    }
    return { screen: SCREEN_WON, selected: null, best: world.round };
  }
  let rounds = name === 'combat' ? 2 : 1;
  for (let i = 0; i < rounds; i += 1) {
    playRound(world);
    if (isOver(world)) break;
  }
  // The autopilot wins this map fast: if the fight is nearly over, rewind to an
  // earlier round so the combat frame still shows a battle in progress.
  if (!isOver(world) && living(world, 'enemy').length <= 1) {
    resetWorld(world);
    rounds = 1;
    for (let i = 0; i < rounds; i += 1) playRound(world);
  }
  if (isOver(world)) return { screen: world.phase === 'won' ? SCREEN_WON : SCREEN_TITLE, selected: null, best: world.round };
  // Prefer the archer for the cover: her long attack range shows in red.
  const archer = living(world, 'warden').find((u) => u.kind === 'archer');
  const attacker = stageAttack(world);
  if (isOver(world)) return { screen: SCREEN_WON, selected: null, best: world.round };
  const selected = archer ?? attacker ?? living(world, 'warden')[0] ?? null;
  return { screen: SCREEN_PLAY, selected, best: 0 };
}
