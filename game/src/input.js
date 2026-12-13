// Ember Wardens: mouse and keyboard input, turned into a small set of actions
// the main loop reads each frame. Clicks carry the board tile they hit.
import { BOARD_X, BOARD_Y, TILE, VIEW_W, VIEW_H } from './render.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_WAIT = 4;
export const ACTION_END_ROUND = 8;
export const ACTION_RESTART = 16;
export const ACTION_MUTE = 32;
export const ACTION_NEXT_UNIT = 64;

/** Map a client position on the canvas to a board tile, or null off the board. */
export function tileFromClient(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const lx = ((clientX - rect.left) / rect.width) * VIEW_W;
  const ly = ((clientY - rect.top) / rect.height) * VIEW_H;
  const x = Math.floor((lx - BOARD_X) / TILE);
  const y = Math.floor((ly - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x > 9 || y > 7) return null;
  return { x, y };
}

export function createInput(canvas) {
  let actions = 0;
  let clicks = [];

  function onKey(event) {
    if (event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ') actions |= ACTION_CONFIRM;
    else if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') actions |= ACTION_PAUSE;
    else if (event.key === 'w' || event.key === 'W') actions |= ACTION_WAIT;
    else if (event.key === 'e' || event.key === 'E') actions |= ACTION_END_ROUND;
    else if (event.key === 'r' || event.key === 'R') actions |= ACTION_RESTART;
    else if (event.key === 'm' || event.key === 'M') actions |= ACTION_MUTE;
    else if (event.key === 'Tab') {
      event.preventDefault();
      actions |= ACTION_NEXT_UNIT;
    }
  }

  function onClick(event) {
    const tile = tileFromClient(canvas, event.clientX, event.clientY);
    if (tile) clicks.push(tile);
    else actions |= ACTION_CONFIRM;
  }

  function onMove(event) {
    const tile = tileFromClient(canvas, event.clientX, event.clientY);
    canvas.__hoverTile = tile;
  }

  canvas.addEventListener('click', onClick);
  canvas.addEventListener('mousemove', onMove);
  window.addEventListener('keydown', onKey);

  return {
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
    hoverTile() {
      return canvas.__hoverTile ?? null;
    },
  };
}
