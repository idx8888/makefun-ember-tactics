// Ember Wardens: everything the player sees, painted on one canvas. The board sits
// left, the turn order runs under the title bar, and the sidebar shows the selected
// unit, the battle log and the terrain legend. All art is drawn at runtime.
import { COLS, ROWS, TERRAIN, WARDEN_KINDS, ENEMY_KINDS, moveCost } from './config.js';
import {
  activeUnit, attackableTargets, hitChance, isOver, living, reachableTiles, terrainAt,
} from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WON = 'won';
export const SCREEN_LOST = 'lost';

const W = 1280;
const H = 800;
const TILE = 74;
const BOARD_X = 24;
const BOARD_Y = 128;
const SIDE_X = 800;
const SIDE_W = 456;

export { W as VIEW_W, H as VIEW_H, TILE, BOARD_X, BOARD_Y };

/** Turn-order chips: id, side, name, colour, acted. */
export function orderChips(world) {
  return world.order
    .map((id) => world.units.find((u) => u.id === id))
    .filter((u) => u && u.hp > 0)
    .map((u) => ({ id: u.id, side: u.side, label: u.name[0], name: u.name, color: u.color, acted: u.acted }));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
  fit();
  window.addEventListener('resize', fit);

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function tileCenter(x, y) {
    return { px: BOARD_X + x * TILE + TILE / 2, py: BOARD_Y + y * TILE + TILE / 2 };
  }

  function drawTile(x, y, time) {
    const px = BOARD_X + x * TILE;
    const py = BOARD_Y + y * TILE;
    const t = terrainAt(x, y);
    ctx.fillStyle = t === TERRAIN.FROST ? '#274b63' : t === TERRAIN.GARDEN ? '#3d5a2c' : '#2e4a2a';
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    // Grass tufts and frost sparkle keep the board readable, never noisy.
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    if ((x * 7 + y * 13) % 3 === 0) ctx.fillRect(px + 10, py + 12, 4, 4);
    if ((x * 5 + y * 11) % 4 === 0) ctx.fillRect(px + TILE - 16, py + TILE - 14, 4, 4);
    if (t === TERRAIN.FROST) {
      ctx.fillStyle = 'rgba(190,233,255,0.6)';
      ctx.beginPath(); ctx.arc(px + 24, py + 24, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 46, py + 36, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 36, py + 52, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(190,233,255,0.25)';
      ctx.fillRect(px + TILE - 22, py + 14, 6, 6);
    } else if (t === TERRAIN.GARDEN) {
      ctx.fillStyle = '#7a5a34';
      ctx.fillRect(px + 8, py + TILE - 18, TILE - 16, 8);
      ctx.fillStyle = '#c96a8a';
      ctx.beginPath(); ctx.arc(px + 22, py + 26, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8b64c';
      ctx.beginPath(); ctx.arc(px + 44, py + 20, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8fd0ff';
      ctx.beginPath(); ctx.arc(px + 54, py + 34, 4, 0, Math.PI * 2); ctx.fill();
    } else if (t === TERRAIN.BRAZIER) {
      const flicker = 0.7 + 0.3 * Math.sin(time * 6 + x * 2 + y);
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(px + 22, py + 44, TILE - 44, 16);
      ctx.fillStyle = `rgba(255,${Math.round(140 * flicker + 60)},40,${0.85 * flicker})`;
      ctx.beginPath();
      ctx.moveTo(px + TILE / 2, py + 14);
      ctx.quadraticCurveTo(px + TILE / 2 + 14, py + 34, px + TILE / 2, py + 46);
      ctx.quadraticCurveTo(px + TILE / 2 - 14, py + 34, px + TILE / 2, py + 14);
      ctx.fill();
    } else if (t === TERRAIN.WALL) {
      ctx.fillStyle = '#5b6068';
      ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
      ctx.fillStyle = '#767c86';
      ctx.fillRect(px + 4, py + 4, TILE - 8, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(px + 4, py + TILE - 14, TILE - 8, 10);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }

  /** Each class has its own silhouette so the board reads at a glance. */
  function drawUnitFigure(u, px, py, time) {
    const bob = u.side === 'enemy' ? Math.sin(time * 2 + u.id) * 3 : 0;
    const cy = py + bob;
    ctx.save();
    ctx.translate(px, cy);
    if (u.icon === 'sword') {
      ctx.fillStyle = u.color;
      ctx.beginPath(); ctx.arc(0, -4, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2c22';
      ctx.fillRect(-13, -2, 26, 20);
      ctx.fillStyle = '#d8d8e0';
      ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(-9, 6); ctx.lineTo(9, 6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8e8f0'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(14, -14); ctx.lineTo(24, -26); ctx.stroke();
    } else if (u.icon === 'bow') {
      ctx.fillStyle = u.color;
      ctx.beginPath(); ctx.arc(0, -4, 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(-6, 2, 18, -1.2, 1.2); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(-6, 18); ctx.stroke();
      ctx.fillStyle = '#3a2c22'; ctx.fillRect(-12, 0, 24, 16);
    } else if (u.icon === 'staff') {
      ctx.fillStyle = u.color;
      ctx.beginPath(); ctx.arc(0, -4, 14, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(10, 20); ctx.lineTo(16, -18); ctx.stroke();
      ctx.fillStyle = '#ff9df5';
      ctx.beginPath(); ctx.arc(16, -22, 7 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a2c22'; ctx.fillRect(-12, 0, 24, 16);
    } else if (u.icon === 'lantern') {
      ctx.fillStyle = u.color;
      ctx.beginPath(); ctx.arc(0, -4, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      roundRect(-8, -14, 16, 22, 4); ctx.fill();
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath(); ctx.arc(0, -3, 4.5 + Math.sin(time * 4) * 1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -20); ctx.stroke();
      ctx.fillStyle = '#3a2c22'; ctx.fillRect(-12, 8, 24, 12);
    } else if (u.icon === 'wisp') {
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.quadraticCurveTo(16, -24, 16, -8);
      ctx.quadraticCurveTo(16, 8, 8, 14);
      ctx.lineTo(4, 6); ctx.lineTo(0, 14); ctx.lineTo(-4, 6); ctx.lineTo(-8, 14);
      ctx.quadraticCurveTo(-16, 8, -16, -8);
      ctx.quadraticCurveTo(-16, -24, 0, -24);
      ctx.fill();
      ctx.fillStyle = '#12303f';
      ctx.beginPath(); ctx.arc(-5, -10, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(5, -10, 3, 0, Math.PI * 2); ctx.fill();
    } else if (u.icon === 'shard') {
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.moveTo(0, -26); ctx.lineTo(14, -2); ctx.lineTo(0, 22); ctx.lineTo(-14, -2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(7, -2); ctx.lineTo(0, 4); ctx.lineTo(-7, -2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#12303f';
      ctx.beginPath(); ctx.arc(-4, -6, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -6, 2.5, 0, Math.PI * 2); ctx.fill();
    } else { // brute
      ctx.fillStyle = u.color;
      roundRect(-17, -20, 34, 36, 8); ctx.fill();
      ctx.fillStyle = '#dfeeff';
      ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(-26, -26); ctx.lineTo(-12, -22); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(16, -14); ctx.lineTo(26, -26); ctx.lineTo(12, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#12303f';
      ctx.beginPath(); ctx.arc(-6, -8, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(6, -8, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12303f'; ctx.fillRect(-8, 2, 16, 3);
    }
    ctx.restore();
  }

  function drawUnit(u, time, selected, isActive) {
    const { px, py } = tileCenter(u.x, u.y);
    // Team ring and HP bar.
    ctx.strokeStyle = u.side === 'warden' ? '#ffb02e' : '#7fd4ff';
    ctx.lineWidth = isActive ? 4 : 2.5;
    ctx.beginPath(); ctx.arc(px, py + 2, 27, 0, Math.PI * 2); ctx.stroke();
    if (selected) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py + 2, 31 + Math.sin(time * 5) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    drawUnitFigure(u, px, py, time);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(px - 20, py - 34, 40, 6);
    ctx.fillStyle = u.hp / u.maxHp > 0.5 ? '#7ddc5a' : u.hp / u.maxHp > 0.25 ? '#ffb02e' : '#ff5a4e';
    ctx.fillRect(px - 20, py - 34, 40 * Math.max(0, u.hp / u.maxHp), 6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${u.hp}`, px, py - 37);
  }

  function drawTopBar(world, screen) {
    ctx.fillStyle = '#1a120c';
    ctx.fillRect(0, 0, W, 64);
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('EMBER WARDENS', 24, 42);
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '14px sans-serif';
    ctx.fillText('turn-based tactics in the ruined garden', 278, 41);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px sans-serif';
    const phase = world.phase === 'enemy' ? 'Enemy turn…' : world.phase === 'won' ? 'Victory' : world.phase === 'lost' ? 'Defeat' : 'Your turn';
    ctx.fillText(`Round ${world.round}  ·  ${phase}`, W - 24, 30);
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Wardens ${living(world, 'warden').length}  ·  Frost ${living(world, 'enemy').length}`, W - 24, 52);
    ctx.textAlign = 'left';
  }

  function drawOrderBar(world) {
    ctx.fillStyle = '#241a12';
    ctx.fillRect(0, 64, W, 48);
    ctx.fillStyle = '#c9b8a3';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('TURN ORDER', 24, 93);
    const chips = orderChips(world);
    chips.forEach((chip, i) => {
      const cx = 140 + i * 52;
      const cy = 88;
      const isActive = chip.id === world.activeId;
      ctx.globalAlpha = chip.acted ? 0.35 : 1;
      ctx.fillStyle = chip.color;
      ctx.beginPath(); ctx.arc(cx, cy, isActive ? 17 : 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a120c';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(chip.label, cx, cy + 5);
      if (isActive) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '13px sans-serif';
    ctx.fillText('fastest acts first — the white ring is the unit whose turn it is', 140 + chips.length * 52 + 12, 93);
  }

  function drawRanges(world, selected) {
    if (!selected || isOver(world)) return;
    const reach = reachableTiles(world, selected);
    for (const t of reach) {
      ctx.fillStyle = 'rgba(90,160,255,0.42)';
      ctx.fillRect(BOARD_X + t.x * TILE + 2, BOARD_Y + t.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(140,190,255,0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(BOARD_X + t.x * TILE + 3, BOARD_Y + t.y * TILE + 3, TILE - 6, TILE - 6);
    }
    // Attack range from the unit's current tile, in red — only where a foe stands.
    const targets = attackableTargets(world, selected);
    for (const foe of targets) {
      ctx.fillStyle = 'rgba(255,70,50,0.45)';
      ctx.fillRect(BOARD_X + foe.x * TILE + 2, BOARD_Y + foe.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ff6a55';
      ctx.lineWidth = 2;
      ctx.strokeRect(BOARD_X + foe.x * TILE + 3, BOARD_Y + foe.y * TILE + 3, TILE - 6, TILE - 6);
    }
    // The full attack ring, faint, so the range reads even with no foe in it.
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const d = Math.abs(x - selected.x) + Math.abs(y - selected.y);
        if (d > selected.range || d === 0) continue;
        if (selected.range > 1 && !hasLineOfSightCheck(selected, x, y)) continue;
        ctx.fillStyle = 'rgba(255,70,50,0.20)';
        ctx.fillRect(BOARD_X + x * TILE + 2, BOARD_Y + y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
    function hasLineOfSightCheck(u, x, y) {
      const dx = x - u.x;
      const dy = y - u.y;
      const steps = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i < steps; i += 1) {
        const tx = Math.round(u.x + (dx * i) / steps);
        const ty = Math.round(u.y + (dy * i) / steps);
        if (terrainAt(tx, ty) === TERRAIN.WALL) return false;
      }
      return true;
    }
  }

  function drawCursor(world, view) {
    if (!view.cursor || view.screen !== SCREEN_PLAY || isOver(world)) return;
    const { x, y } = view.cursor;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(BOARD_X + x * TILE + 1, BOARD_Y + y * TILE + 1, TILE - 2, TILE - 2);
    // Damage preview over a foe the selected unit can hit.
    const selected = view.selected;
    const foe = world.units.find((u) => u.hp > 0 && u.x === x && u.y === y && u.side === 'enemy');
    if (selected && foe && selected.side === 'warden') {
      const targets = attackableTargets(world, selected);
      if (targets.includes(foe)) {
        const chance = hitChance(world, selected, foe);
        const label = `${selected.damage} dmg · ${chance}% hit${terrainAt(foe.x, foe.y) === TERRAIN.GARDEN ? ' · cover!' : ''}`;
        ctx.font = 'bold 15px sans-serif';
        const w = ctx.measureText(label).width + 20;
        const bx = Math.min(Math.max(BOARD_X + x * TILE - w / 2 + TILE / 2, 8), W - w - 8);
        const by = BOARD_Y + y * TILE - 34;
        ctx.fillStyle = 'rgba(10,8,6,0.92)';
        roundRect(bx, by, w, 26, 6); ctx.fill();
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#ffd76a';
        ctx.textAlign = 'center';
        ctx.fillText(label, bx + w / 2, by + 18);
        ctx.textAlign = 'left';
      }
    }
  }

  function drawFloats(world) {
    ctx.textAlign = 'center';
    for (const f of world.floats) {
      const { px, py } = tileCenter(f.x, f.y);
      const rise = (1 - f.life) * 34;
      ctx.globalAlpha = Math.min(1, f.life * 1.6);
      ctx.font = 'bold 22px sans-serif';
      ctx.fillStyle = f.kind === 'damage' ? '#ff6a55' : f.kind === 'miss' ? '#cfd8e3' : f.kind === 'heal' ? '#7ddc5a' : '#ffb02e';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, px, py - 20 - rise);
      ctx.fillText(f.text, px, py - 20 - rise);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawSidebar(world, view) {
    ctx.fillStyle = '#1e150e';
    roundRect(SIDE_X, BOARD_Y, SIDE_W, ROWS * TILE, 10);
    ctx.fill();
    ctx.strokeStyle = '#3a2c22';
    ctx.lineWidth = 1;
    ctx.stroke();
    let y = BOARD_Y + 28;
    const selected = view.selected;
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(selected ? 'SELECTED UNIT' : 'HOW TO PLAY', SIDE_X + 20, y);
    y += 30;
    if (selected) {
      const kind = WARDEN_KINDS[selected.kind] ?? ENEMY_KINDS[selected.kind];
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`${selected.name} — ${selected.title}`, SIDE_X + 20, y);
      y += 26;
      ctx.fillStyle = '#c9b8a3';
      ctx.font = '15px sans-serif';
      ctx.fillText(`HP ${selected.hp}/${selected.maxHp}   Move ${selected.move}   Range ${selected.range}   Damage ${selected.damage}`, SIDE_X + 20, y);
      y += 26;
      const notes = {
        knight: 'A steady blade. Melee attacks never miss.',
        archer: 'Long bow, 85% to hit. Walls block her line of sight.',
        mage: 'Heavy blast, 85% to hit. Splashes 2 damage to neighbours.',
        bearer: 'Her lantern mends the weakest wounded ally beside her.',
        wisp: 'Drifts in close and chills. Weak alone, bold in numbers.',
        shard: 'Throws ice from afar. Keep it out of line of sight.',
        brute: 'Slow, heavy, hits for 5. Do not let it reach your mage.',
      };
      ctx.fillStyle = '#e8dcc8';
      ctx.font = '14px sans-serif';
      wrapText(notes[selected.kind] ?? '', SIDE_X + 20, y, SIDE_W - 40, 19);
      y += 44;
      ctx.fillStyle = '#c9b8a3';
      ctx.font = '14px sans-serif';
      const targets = selected.side === 'warden' ? attackableTargets(world, selected).length : 0;
      ctx.fillText(selected.attacked ? 'Has attacked this turn.' : targets > 0 ? `Can attack ${targets} foe${targets > 1 ? 's' : ''} — click one.` : selected.moved ? 'Moved. Click a red tile to attack, or W to wait.' : 'Click a blue tile to move, a red tile to attack.', SIDE_X + 20, y);
    } else {
      ctx.fillStyle = '#e8dcc8';
      ctx.font = '15px sans-serif';
      const lines = [
        'Click one of your wardens, then click a blue',
        'tile to move or a red tile to attack. Each',
        'unit moves once and attacks once per round.',
        'Frost costs 2 move. Garden beds give cover.',
        'Braziers heal wardens standing beside them.',
        'Defeat all five frost foes to win the garden.',
      ];
      for (const line of lines) {
        ctx.fillText(line, SIDE_X + 20, y);
        y += 22;
      }
      y += 8;
    }
    y += 22;
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('BATTLE LOG', SIDE_X + 20, y);
    y += 26;
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '14px sans-serif';
    for (const entry of world.log) {
      ctx.fillText(`• ${entry}`, SIDE_X + 20, y);
      y += 21;
    }
    // Terrain legend at the foot of the sidebar.
    const ly = BOARD_Y + ROWS * TILE - 78;
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('TERRAIN', SIDE_X + 20, ly);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#7fd4ff'; ctx.fillText('■ Frost — 2 move to cross', SIDE_X + 20, ly + 22);
    ctx.fillStyle = '#c96a8a'; ctx.fillText('■ Garden bed — −15% to be hit', SIDE_X + 20, ly + 42);
    ctx.fillStyle = '#ff9d2e'; ctx.fillText('■ Brazier — heals wardens beside it', SIDE_X + 20, ly + 62);
    // Controls line under the board.
    ctx.fillStyle = '#8a7a68';
    ctx.font = '13px sans-serif';
    ctx.fillText('Click select / move / attack  ·  Tab next unit  ·  W wait  ·  E end round  ·  R restart  ·  M mute', BOARD_X, BOARD_Y + ROWS * TILE + 26);
  }

  function wrapText(text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        line = word;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y);
  }

  function drawEmbers(time, count, w, h) {
    for (let i = 0; i < count; i += 1) {
      const seed = i * 137.5;
      const x = (seed * 1.7 + time * 12) % w;
      const y = h - ((seed * 2.3 + time * 30) % (h + 40)) + 20;
      const flicker = 0.4 + 0.6 * Math.abs(Math.sin(time * 3 + i));
      ctx.globalAlpha = 0.25 + 0.5 * flicker;
      ctx.fillStyle = i % 3 === 0 ? '#7fd4ff' : '#ffb02e';
      ctx.beginPath();
      ctx.arc(x, y, i % 3 === 0 ? 2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTitle(world, time, best) {
    ctx.fillStyle = '#14100b';
    ctx.fillRect(0, 0, W, H);
    drawEmbers(time, 90, W, H);
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMBER WARDENS', W / 2, 240);
    ctx.fillStyle = '#e8dcc8';
    ctx.font = '26px sans-serif';
    ctx.fillText('A turn-based tactics battle in the ruined garden', W / 2, 292);
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '18px sans-serif';
    ctx.fillText('Four ember-kin wardens. Five frost foes. One last brazier to defend.', W / 2, 330);
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Click or press Enter to begin', W / 2, 420);
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '16px sans-serif';
    ctx.fillText('Mouse: select · move · attack      Keys: Tab next unit · W wait · E end round · R restart · M mute', W / 2, 480);
    ctx.fillText('Frost costs 2 move · Garden beds give cover · Braziers heal wardens', W / 2, 512);
    if (best > 0) {
      ctx.fillStyle = '#7ddc5a';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText(`Best victory: ${best} rounds`, W / 2, 560);
    }
    ctx.textAlign = 'left';
  }

  function drawEnd(world, time, won, best) {
    ctx.fillStyle = 'rgba(10,8,6,0.72)';
    ctx.fillRect(0, 0, W, H);
    const panelW = 780;
    const panelH = 340;
    const px = (W - panelW) / 2;
    const py = (H - panelH) / 2 - 20;
    ctx.fillStyle = won ? '#2a1f08' : '#141c26';
    roundRect(px, py, panelW, panelH, 14);
    ctx.fill();
    ctx.strokeStyle = won ? '#ffb02e' : '#7fd4ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = won ? '#ffd76a' : '#bfe9ff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(won ? 'THE GARDEN BURNS BRIGHT' : 'THE FROST TAKES THE GARDEN', W / 2, py + 84);
    ctx.fillStyle = '#e8dcc8';
    ctx.font = '19px sans-serif';
    ctx.fillText(
      won ? 'Every frost foe is scattered. The last brazier stays lit.' : 'The wardens have fallen. The frost creeps over the beds.',
      W / 2, py + 124,
    );
    const s = world.stats;
    ctx.fillStyle = '#c9b8a3';
    ctx.font = '17px sans-serif';
    ctx.fillText(`Rounds ${world.round}  ·  Foes defeated ${s.kills}  ·  Wardens lost ${s.wardensLost}`, W / 2, py + 168);
    ctx.fillText(`Damage dealt ${s.damageDealt}  ·  Hit rate ${s.shotsFired ? Math.round((100 * s.shotsHit) / s.shotsFired) : 0}%`, W / 2, py + 196);
    if (won && best > 0) {
      ctx.fillStyle = '#7ddc5a';
      ctx.fillText(`Best victory: ${best} rounds`, W / 2, py + 224);
    }
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Press R to play again', W / 2, py + 280);
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10,8,6,0.66)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.fillStyle = '#e8dcc8';
    ctx.font = '19px sans-serif';
    ctx.fillText('Press P or click to carry on', W / 2, H / 2 + 30);
    ctx.textAlign = 'left';
  }

  /** Paint one frame: world state, screen overlay, and the HUD. */
  function draw(world, view, best) {
    const time = view.time;
    ctx.fillStyle = '#14100b';
    ctx.fillRect(0, 0, W, H);
    if (view.screen === SCREEN_TITLE) {
      drawTitle(world, time, best);
      return;
    }
    drawTopBar(world, view.screen);
    drawOrderBar(world);
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) drawTile(x, y, time);
    }
    drawRanges(world, view.selected);
    drawCursor(world, view);
    const active = activeUnit(world);
    for (const u of world.units) {
      if (u.hp <= 0) continue;
      drawUnit(u, time, view.selected === u, active === u);
    }
    drawFloats(world);
    drawSidebar(world, view);
    if (view.screen === SCREEN_PAUSED) drawPaused();
    else if (view.screen === SCREEN_WON) drawEnd(world, time, true, best);
    else if (view.screen === SCREEN_LOST) drawEnd(world, time, false, best);
  }

  return { draw, fit, tileCenter };
}
