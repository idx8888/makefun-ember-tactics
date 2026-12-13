// Ember Wardens: the board state and the rules. No drawing here, no input here:
// createWorld builds a fresh battle, and the functions below move units, resolve
// attacks, run the enemy AI and decide when the map ends.
import {
  BRAZIER_HEAL, COLS, ROWS, ENEMY_DEPLOY, ENEMY_KINDS, ENEMY_PAUSE, MAP, MAGE_SPLASH,
  BEARER_HEAL, MELEE_HIT, RANGED_HIT, TERRAIN, WARDEN_DEPLOY, WARDEN_KINDS, coverPenalty, moveCost,
} from './config.js';

export const EVENT_NONE = 0;
export const EVENT_ATTACK = 1;
export const EVENT_KILL = 2;
export const EVENT_WON = 4;
export const EVENT_LOST = 8;
export const EVENT_HEAL = 16;

let nextId = 1;

/** Build a unit record from a kind table and a deploy slot. */
function makeUnit(side, kind, x, y) {
  const table = side === 'warden' ? WARDEN_KINDS[kind] : ENEMY_KINDS[kind];
  return {
    id: nextId++, side, kind, name: table.name, title: table.title ?? table.name,
    color: table.color, icon: table.icon,
    hp: table.hp, maxHp: table.hp, move: table.move, range: table.range,
    damage: table.damage, speed: table.speed,
    x, y, moved: false, attacked: false, acted: false,
  };
}

/** A fresh battle: units deployed, turn order by speed, round 1. */
export function createWorld(random) {
  nextId = 1;
  const world = {
    random,
    round: 1,
    phase: 'play', // play | enemy | won | lost
    units: [],
    order: [],
    activeId: null,
    floats: [],
    log: [],
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, wardensLost: 0, shotsFired: 0, shotsHit: 0 },
    enemyQueue: [],
    enemyTimer: 0,
    over: null, // { won, rounds, kills, lost }
  };
  world.units = [
    ...WARDEN_DEPLOY.map((d) => makeUnit('warden', d.kind, d.x, d.y)),
    ...ENEMY_DEPLOY.map((d) => makeUnit('enemy', d.kind, d.x, d.y)),
  ];
  world.order = [...world.units]
    .sort((a, b) => b.speed - a.speed
      || (a.side === 'warden' ? 0 : 1) - (b.side === 'warden' ? 0 : 1)
      || a.id - b.id)
    .map((u) => u.id);
  world.activeId = world.order[0];
  return world;
}

/** Reset a world to a fresh battle with the same random source. */
export function resetWorld(world) {
  const fresh = createWorld(world.random);
  Object.assign(world, fresh);
}

export function terrainAt(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return TERRAIN.WALL;
  return MAP[y][x];
}

export function unitAt(world, x, y) {
  return world.units.find((u) => u.alive !== false && u.hp > 0 && u.x === x && u.y === y) ?? null;
}

export function unitById(world, id) {
  return world.units.find((u) => u.id === id) ?? null;
}

export function activeUnit(world) {
  return world.activeId === null ? null : unitById(world, world.activeId);
}

export function living(world, side) {
  return world.units.filter((u) => u.hp > 0 && u.side === side);
}

export function isOver(world) {
  return world.phase === 'won' || world.phase === 'lost';
}

/** Manhattan distance between two tiles. */
export function dist(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** Straight-line sight for ranged attacks: a wall between the tiles blocks it. */
export function hasLineOfSight(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 1; i < steps; i += 1) {
    const x = Math.round(ax + (dx * i) / steps);
    const y = Math.round(ay + (dy * i) / steps);
    if (terrainAt(x, y) === TERRAIN.WALL) return false;
  }
  return true;
}

/** Tiles the unit can reach this turn (BFS over move cost, never through units). */
export function reachableTiles(world, unit) {
  const start = `${unit.x},${unit.y}`;
  const cost = new Map([[start, 0]]);
  const queue = [{ x: unit.x, y: unit.y }];
  const tiles = [];
  while (queue.length > 0) {
    const cur = queue.shift();
    const spent = cost.get(`${cur.x},${cur.y}`);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const step = moveCost(terrainAt(nx, ny));
      if (!Number.isFinite(step) || spent + step > unit.move) continue;
      if (unitAt(world, nx, ny)) continue;
      const key = `${nx},${ny}`;
      if (cost.has(key)) continue;
      cost.set(key, spent + step);
      queue.push({ x: nx, y: ny });
      tiles.push({ x: nx, y: ny, cost: spent + step });
    }
  }
  return tiles;
}

/** Cheapest path to a tile, or null when it cannot be reached this turn. */
export function findPath(world, unit, tx, ty) {
  const start = `${unit.x},${unit.y}`;
  const cost = new Map([[start, 0]]);
  const prev = new Map();
  const queue = [{ x: unit.x, y: unit.y }];
  while (queue.length > 0) {
    const cur = queue.shift();
    const spent = cost.get(`${cur.x},${cur.y}`);
    if (cur.x === tx && cur.y === ty) {
      const path = [];
      let key = `${tx},${ty}`;
      while (key !== start) {
        const [x, y] = key.split(',').map(Number);
        path.unshift({ x, y });
        key = prev.get(key);
      }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const step = moveCost(terrainAt(nx, ny));
      if (!Number.isFinite(step) || spent + step > unit.move) continue;
      if (unitAt(world, nx, ny) && !(nx === tx && ny === ty)) continue;
      const key = `${nx},${ny}`;
      if (cost.has(key)) continue;
      cost.set(key, spent + step);
      prev.set(key, `${cur.x},${cur.y}`);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/** Enemies the unit could attack from where it stands (range + sight). */
export function attackableTargets(world, unit, fx = unit.x, fy = unit.y) {
  const foes = living(world, unit.side === 'warden' ? 'enemy' : 'warden');
  return foes.filter((foe) => {
    const d = dist(fx, fy, foe.x, foe.y);
    if (d > unit.range || d === 0) return false;
    if (unit.range > 1 && !hasLineOfSight(fx, fy, foe.x, foe.y)) return false;
    return true;
  });
}

/** Hit chance for this attacker against this defender, in percent. */
export function hitChance(world, attacker, defender) {
  if (attacker.range === 1) return MELEE_HIT;
  const cover = coverPenalty(terrainAt(defender.x, defender.y));
  return Math.max(5, RANGED_HIT - cover);
}

export function addFloat(world, x, y, text, kind) {
  world.floats.push({ x, y, text, kind, life: 1 });
}

export function addLog(world, text) {
  world.log.unshift(text);
  if (world.log.length > 7) world.log.length = 7;
}

/** Move a unit to a reachable tile. Returns true when it moved. */
export function moveUnit(world, unit, x, y) {
  if (unit.moved || isOver(world)) return false;
  const tiles = reachableTiles(world, unit);
  if (!tiles.some((t) => t.x === x && t.y === y)) return false;
  unit.x = x;
  unit.y = y;
  unit.moved = true;
  return true;
}

/** Resolve one attack. Returns an event mask; writes floats and the log. */
export function attackUnit(world, attacker, defender) {
  if (attacker.attacked || isOver(world)) return EVENT_NONE;
  attacker.attacked = true;
  world.stats.shotsFired += 1;
  const chance = hitChance(world, attacker, defender);
  const roll = world.random.next() * 100;
  let events = EVENT_ATTACK;
  if (roll >= chance) {
    addFloat(world, defender.x, defender.y, 'MISS', 'miss');
    addLog(world, `${attacker.name} missed ${defender.name} (${chance}% hit).`);
    return events;
  }
  world.stats.shotsHit += 1;
  let damage = attacker.damage;
  defender.hp = Math.max(0, defender.hp - damage);
  if (attacker.side === 'warden') world.stats.damageDealt += damage;
  else world.stats.damageTaken += damage;
  addFloat(world, defender.x, defender.y, `-${damage}`, 'damage');
  addLog(world, `${attacker.name} hit ${defender.name} for ${damage}.`);
  if (defender.hp === 0) {
    events |= EVENT_KILL;
    if (defender.side === 'enemy') world.stats.kills += 1;
    else world.stats.wardensLost += 1;
    addLog(world, `${defender.name} falls.`);
  }
  // The Cinder Mage's blast scorches neighbours of the target.
  if (attacker.kind === 'mage' && defender.hp >= 0) {
    for (const other of living(world, defender.side)) {
      if (other === defender || dist(other.x, other.y, defender.x, defender.y) !== 1) continue;
      other.hp = Math.max(0, other.hp - MAGE_SPLASH);
      if (attacker.side === 'warden') world.stats.damageDealt += MAGE_SPLASH;
      addFloat(world, other.x, other.y, `-${MAGE_SPLASH}`, 'splash');
      if (other.hp === 0) {
        events |= EVENT_KILL;
        if (other.side === 'enemy') world.stats.kills += 1;
        else world.stats.wardensLost += 1;
        addLog(world, `${other.name} falls to the blast.`);
      }
    }
  }
  // The Lantern Bearer kindles the weakest wounded ally beside her.
  if (attacker.kind === 'bearer') {
    const allies = living(world, 'warden').filter(
      (a) => a !== attacker && a.hp < a.maxHp && dist(a.x, a.y, attacker.x, attacker.y) === 1,
    );
    allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    if (allies.length > 0) {
      const ally = allies[0];
      ally.hp = Math.min(ally.maxHp, ally.hp + BEARER_HEAL);
      addFloat(world, ally.x, ally.y, `+${BEARER_HEAL}`, 'heal');
      addLog(world, `${attacker.name}'s lantern mends ${ally.name} (+${BEARER_HEAL}).`);
      events |= EVENT_HEAL;
    }
  }
  checkEnd(world);
  return events;
}

/** Braziers warm the wardens beside them at the start of the wardens' round. */
export function brazierHeal(world) {
  for (const unit of living(world, 'warden')) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (terrainAt(unit.x + dx, unit.y + dy) === TERRAIN.BRAZIER && unit.hp < unit.maxHp) {
        unit.hp = Math.min(unit.maxHp, unit.hp + BRAZIER_HEAL);
        addFloat(world, unit.x, unit.y, `+${BRAZIER_HEAL}`, 'heal');
        addLog(world, `${unit.name} warms by the brazier (+${BRAZIER_HEAL}).`);
        break;
      }
    }
  }
}

/** Finish the active unit's turn and hand the board to the next unit in order. */
export function endUnitTurn(world) {
  const unit = activeUnit(world);
  if (unit) {
    unit.acted = true;
    unit.moved = true;
    unit.attacked = true;
  }
  advanceOrder(world);
}

/** Advance the turn order; start a new round when every living unit has acted. */
export function advanceOrder(world) {
  if (isOver(world)) return;
  const alive = world.order.filter((id) => {
    const u = unitById(world, id);
    return u && u.hp > 0;
  });
  const next = alive.find((id) => {
    const u = unitById(world, id);
    return u && !u.acted;
  });
  if (next !== undefined) {
    world.activeId = next;
    const unit = unitById(world, next);
    if (unit.side === 'enemy') beginEnemyPhase(world);
    return;
  }
  // A round ends: clear flags, warm the wardens, and start the next round.
  for (const u of world.units) {
    u.moved = false;
    u.attacked = false;
    u.acted = false;
  }
  world.round += 1;
  brazierHeal(world);
  world.activeId = alive[0] ?? null;
  if (world.activeId !== null) {
    const unit = unitById(world, world.activeId);
    if (unit && unit.side === 'enemy') beginEnemyPhase(world);
  }
}

/** Queue the living enemies, in turn order, and let the loop play them out. */
export function beginEnemyPhase(world) {
  world.phase = 'enemy';
  world.enemyQueue = world.order
    .map((id) => unitById(world, id))
    .filter((u) => u && u.side === 'enemy' && u.hp > 0 && !u.acted);
  world.enemyTimer = 0.2;
}

/**
 * One enemy's turn, played by the AI: strike the weakest foe in range, else walk
 * toward the nearest warden and strike if the walk brings one in range.
 * Returns the events it caused, for sound and animation.
 */
export function enemyTakeTurn(world, enemy) {
  let events = EVENT_NONE;
  let target = attackableTargets(world, enemy);
  if (target.length === 0) {
    // Walk toward the nearest warden, ending on the closest reachable tile.
    const foes = living(world, 'warden');
    if (foes.length === 0) return events;
    foes.sort((a, b) => dist(enemy.x, enemy.y, a.x, a.y) - dist(enemy.x, enemy.y, b.x, b.y));
    const goal = foes[0];
    const tiles = reachableTiles(world, enemy);
    let best = null;
    let bestDist = Infinity;
    for (const t of tiles) {
      const d = dist(t.x, t.y, goal.x, goal.y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (best) {
      enemy.x = best.x;
      enemy.y = best.y;
      enemy.moved = true;
    }
    target = attackableTargets(world, enemy);
  }
  if (target.length > 0) {
    target.sort((a, b) => a.hp - b.hp || b.damage - a.damage);
    events |= attackUnit(world, enemy, target[0]);
  }
  enemy.acted = true;
  enemy.moved = true;
  enemy.attacked = true;
  return events;
}

/** The same greedy brain, driving a warden: used by the screenshot autopilot. */
export function autopilotUnit(world, unit) {
  let target = attackableTargets(world, unit);
  if (target.length === 0) {
    const foes = living(world, 'enemy');
    if (foes.length === 0) return;
    foes.sort((a, b) => dist(unit.x, unit.y, a.x, a.y) - dist(unit.x, unit.y, b.x, b.y));
    const goal = foes[0];
    const tiles = reachableTiles(world, unit);
    let best = null;
    let bestDist = Infinity;
    for (const t of tiles) {
      const d = dist(t.x, t.y, goal.x, goal.y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (best) {
      unit.x = best.x;
      unit.y = best.y;
      unit.moved = true;
    }
    target = attackableTargets(world, unit);
  }
  if (target.length > 0) {
    target.sort((a, b) => a.hp - b.hp);
    attackUnit(world, unit, target[0]);
  }
  unit.acted = true;
  unit.moved = true;
  unit.attacked = true;
}

/** Step the enemy phase forward by dt seconds; returns events to play sounds for. */
export function stepEnemyPhase(world, dt) {
  if (world.phase !== 'enemy') return EVENT_NONE;
  world.enemyTimer -= dt;
  if (world.enemyTimer > 0) return EVENT_NONE;
  const enemy = world.enemyQueue.shift();
  if (!enemy) {
    world.phase = 'play';
    advanceOrder(world);
    return EVENT_NONE;
  }
  const events = enemyTakeTurn(world, enemy);
  world.enemyTimer = ENEMY_PAUSE;
  return events;
}

/** Decide whether the map has ended, and record the result. */
export function checkEnd(world) {
  if (living(world, 'enemy').length === 0) {
    world.phase = 'won';
    world.over = { won: true, rounds: world.round, kills: world.stats.kills, lost: world.stats.wardensLost };
  } else if (living(world, 'warden').length === 0) {
    world.phase = 'lost';
    world.over = { won: false, rounds: world.round, kills: world.stats.kills, lost: world.stats.wardensLost };
  }
}
