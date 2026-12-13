// Boot and the one loop: input is read every frame, the enemy phase steps forward
// on a timer, and the renderer paints what is there. The game moves between five
// screens: title, play, paused, won and lost.
//
// ?seed=N fixes the hit and miss rolls. ?shot=title|battle|combat|victory (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, advanceOrder, attackUnit, attackableTargets, endUnitTurn, isOver, living, moveUnit, reachableTiles, resetWorld, stepEnemyPhase, unitAt, EVENT_ATTACK, EVENT_HEAL, EVENT_KILL } from './world.js';
import {
  ACTION_CONFIRM, ACTION_END_ROUND, ACTION_MUTE, ACTION_NEXT_UNIT, ACTION_PAUSE,
  ACTION_RESTART, ACTION_WAIT, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_LOST, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

// A handle for play-testing from the browser console; the game reads nothing here.
window.__emberWorld = world;

const view = {
  screen: SCREEN_TITLE,
  selected: null,
  cursor: null,
  time: 0,
  muted: false,
};

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

let best = readBest();

function runShot(name) {
  const scene = stageShot(name, world);
  view.screen = scene.screen;
  view.selected = scene.selected;
  if (scene.best > 0) best = scene.best;
  let painted = 0;
  function paint() {
    renderer.draw(world, view, best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    resetWorld(world);
    view.screen = SCREEN_PLAY;
    view.selected = world.units.find((u) => u.side === 'warden' && u.hp > 0) ?? null;
    announce('Playing. Your wardens move first.');
  }

  function finishGame() {
    if (world.phase === 'won') {
      view.screen = SCREEN_WON;
      audio.win();
      if (best === 0 || world.round < best) {
        best = world.round;
        saveBest(best);
      }
      announce(`Victory in ${world.round} rounds.`);
    } else if (world.phase === 'lost') {
      view.screen = SCREEN_LOST;
      audio.lose();
      announce('Defeat. The frost takes the garden.');
    }
  }

  function playAttackSound(events, attacker) {
    if (events & EVENT_KILL) audio.kill();
    else if (events & EVENT_ATTACK) {
      if (attacker.kind === 'mage' || attacker.kind === 'shard') audio.magic();
      else audio.attack();
    }
    if (events & EVENT_HEAL) audio.heal();
  }

  function handleClick(tile) {
    audio.unlock();
    if (view.screen === SCREEN_TITLE) {
      startGame();
      return;
    }
    if (view.screen === SCREEN_PAUSED) {
      view.screen = SCREEN_PLAY;
      return;
    }
    if (view.screen !== SCREEN_PLAY || world.phase !== 'play' || isOver(world)) return;
    const active = world.units.find((u) => u.id === world.activeId);
    const clicked = unitAt(world, tile.x, tile.y);
    if (clicked && clicked.side === 'warden') {
      view.selected = clicked;
      audio.select();
      return;
    }
    if (!active || active.side !== 'warden') return;
    if (clicked && clicked.side === 'enemy') {
      const targets = attackableTargets(world, active);
      if (targets.includes(clicked)) {
        const events = attackUnit(world, active, clicked);
        playAttackSound(events, active);
        if (isOver(world)) finishGame();
        else if (active.attacked) endUnitTurn(world);
      }
      return;
    }
    if (!active.moved) {
      const tiles = reachableTiles(world, active);
      if (tiles.some((t) => t.x === tile.x && t.y === tile.y)) {
        moveUnit(world, active, tile.x, tile.y);
        audio.move();
        view.selected = active;
      }
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      view.muted = audio.toggleMute();
      announce(view.muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART) {
      if (view.screen !== SCREEN_TITLE) startGame();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (view.screen === SCREEN_TITLE) startGame();
      else if (view.screen === SCREEN_PAUSED) view.screen = SCREEN_PLAY;
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (view.screen === SCREEN_PLAY) {
        view.screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (view.screen === SCREEN_PAUSED) {
        view.screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (view.screen !== SCREEN_PLAY || world.phase !== 'play' || isOver(world)) return;
    if (actions & ACTION_NEXT_UNIT) {
      const wardens = living(world, 'warden');
      if (wardens.length > 0) {
        const idx = wardens.indexOf(view.selected);
        view.selected = wardens[(idx + 1) % wardens.length];
        audio.select();
      }
    }
    if (actions & ACTION_WAIT) {
      const active = world.units.find((u) => u.id === world.activeId);
      if (active && active.side === 'warden') {
        endUnitTurn(world);
        view.selected = world.units.find((u) => u.id === world.activeId && u.side === 'warden') ?? view.selected;
      }
    }
    if (actions & ACTION_END_ROUND) {
      for (const u of living(world, 'warden')) {
        u.acted = true;
        u.moved = true;
        u.attacked = true;
      }
      advanceOrder(world);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (frame.last ?? now)) / 1000 || STEP);
    frame.last = now;
    view.time += dt;
    for (const f of world.floats) f.life -= dt * 0.9;
    world.floats = world.floats.filter((f) => f.life > 0);
    view.cursor = input.hoverTile();
    for (const tile of input.takeClicks()) handleClick(tile);
    handleActions();
    if (view.screen === SCREEN_PLAY && world.phase === 'enemy') {
      const events = stepEnemyPhase(world, dt);
      if (events) {
        playAttackSound(events, { kind: 'wisp' });
        if (isOver(world)) finishGame();
      }
    }
    if (view.screen === SCREEN_PLAY && world.phase !== 'enemy') {
      const active = world.units.find((u) => u.id === world.activeId);
      if (active && active.side === 'warden' && !view.selected) view.selected = active;
    }
    renderer.draw(world, view, best);
  }

  // Leaving the tab pauses a running game rather than letting the enemy phase run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && view.screen === SCREEN_PLAY) {
      view.screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Wardens. Click or press Enter to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
