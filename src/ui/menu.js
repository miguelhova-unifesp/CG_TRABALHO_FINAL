// Menu inicial (HTML/CSS por cima do canvas): titulo, escolha do carro com preview 3D e barras de atributos,
// cor/numero opcionais, "Comecar corrida" e a tela de controles. O preview 3D NAO e um canvas proprio: o
// elemento `previewEl` e uma janela transparente e o jogo desenha o kart giratorio ali (viewport + scissor
// do mesmo renderer, ver game.js). Este modulo so cuida do DOM e da selecao.
import { KART_COLORS, KART_LOOKS, KART_TYPES } from '../config/tuning.js';
import { CAR_INFO, STAT_LABELS, carStats } from './carInfo.js';
import { cssHex } from './format.js';

const CONTROLS = [
  ['W / ↑', 'Acelerar'],
  ['S / ↓', 'Frear e dar ré (quase parado)'],
  ['A D / ← →', 'Esterçar'],
  ['Espaço (segurar + virar)', 'Drift: solte para disparar o miniturbo'],
  ['R', 'Respawn (volta ao último ponto alcançado)'],
  ['C', 'Câmera: 3ª pessoa / 1ª pessoa'],
  ['Esc ou P', 'Pausar'],
  ['Enter', 'Confirmar (menu, resultado)'],
  ['Gamepad', 'Analógico = esterço · RT/A acelera · LT/B freia · RB/X drift · Y respawn · LB câmera · Start pausa'],
];

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * @param {{
 *   onStart: (selection: { type: string, color: number, number: number, wing: boolean }) => void,
 *   onChange: (selection: { type: string, color: number, number: number, wing: boolean }) => void,
 *   parent?: HTMLElement,
 * }} options
 */
export function createMenu({ onStart, onChange, parent = document.body }) {
  const types = Object.keys(KART_TYPES);
  const selection = { type: 'sport', color: KART_LOOKS.sport.color, number: KART_LOOKS.sport.number, wing: KART_LOOKS.sport.wing };
  const touched = { color: false, number: false, wing: false }; // o jogador mexeu: trocar de carro mantem a escolha

  const layer = el('div', 'ui-layer');
  const root = el('div', 'menu');
  layer.append(root);
  const card = el('div', 'menu-card');
  const head = el('div', 'panel');
  const title = el('h1');
  title.innerHTML = 'KART RACING <span>3D</span>';
  head.append(title);
  card.append(head);

  // carros
  const grid = el('div', 'car-grid');
  const carButtons = new Map();
  for (const type of types) {
    const b = el('button', 'car');
    b.type = 'button';
    b.append(CAR_INFO[type].name);
    b.append(el('small', '', `#${KART_LOOKS[type].number}`));
    b.addEventListener('click', () => pickType(type));
    carButtons.set(type, b);
    grid.append(b);
  }
  card.append(grid);

  // preview + atributos
  const body = el('div', 'menu-body');
  const previewEl = el('div', 'preview');
  const side = el('div', 'stats panel');
  const bars = new Map();
  for (const [key, label] of STAT_LABELS) {
    const row = el('div', 'stat');
    const bar = el('div', 'bar');
    const fill = el('i');
    bar.append(fill);
    row.append(el('span', '', label), bar);
    bars.set(key, fill);
    side.append(row);
  }
  const blurb = el('p', 'blurb');
  side.append(blurb);
  body.append(previewEl, side);
  card.append(body);

  // cor e numero
  const custom = el('div', 'custom panel');
  const swatches = el('div', 'swatches');
  const swatchButtons = new Map();
  for (const color of KART_COLORS) {
    const s = el('button', 'swatch');
    s.type = 'button';
    s.style.background = cssHex(color);
    s.title = 'Cor do kart';
    s.addEventListener('click', () => {
      selection.color = color;
      touched.color = true;
      refresh();
    });
    swatchButtons.set(color, s);
    swatches.append(s);
  }
  const numberInput = el('input');
  numberInput.type = 'number';
  numberInput.min = '0';
  numberInput.max = '99';
  numberInput.addEventListener('input', () => {
    const n = Math.max(0, Math.min(99, Math.round(Number(numberInput.value))));
    if (Number.isFinite(n) && numberInput.value !== '') {
      selection.number = n;
      touched.number = true;
      refresh(false);
    }
  });
  const wingLabel = el('label', 'check');
  const wingInput = el('input');
  wingInput.type = 'checkbox';
  wingInput.addEventListener('change', () => {
    selection.wing = wingInput.checked;
    touched.wing = true;
    refresh(false);
  });
  wingLabel.append(wingInput, document.createTextNode(' Aerofólio'));
  custom.append(el('span', '', 'Cor'), swatches, el('span', '', 'Número'), numberInput, wingLabel);
  card.append(custom);

  // botoes
  const actions = el('div', 'actions');
  const start = el('button', 'btn primary');
  start.type = 'button';
  start.innerHTML = 'Começar corrida <kbd>Enter</kbd>';
  start.addEventListener('click', () => onStart({ ...selection }));
  const controlsBtn = el('button', 'btn', 'Controles');
  controlsBtn.type = 'button';
  controlsBtn.addEventListener('click', () => setControls(true));
  actions.append(start, controlsBtn);
  card.append(actions);
  root.append(card);

  // tela de controles
  const overlay = el('div', 'controls-overlay hidden');
  const cc = el('div', 'controls-card');
  cc.append(el('h2', '', 'Controles'));
  const table = el('table');
  for (const [key, what] of CONTROLS) {
    const tr = el('tr');
    tr.append(el('td', '', key), el('td', '', what));
    table.append(tr);
  }
  cc.append(table);
  const back = el('button', 'btn', 'Voltar');
  back.type = 'button';
  back.innerHTML = 'Voltar <kbd>Esc</kbd>';
  back.addEventListener('click', () => setControls(false));
  cc.append(back);
  overlay.append(cc);
  root.append(overlay);
  parent.append(layer);

  let controlsOpen = false;
  function setControls(open) {
    controlsOpen = open;
    overlay.classList.toggle('hidden', !open);
  }

  function refresh(updateInput = true) {
    for (const [type, b] of carButtons) b.classList.toggle('selected', type === selection.type);
    for (const [color, b] of swatchButtons) b.classList.toggle('selected', color === selection.color);
    const stats = carStats(selection.type);
    for (const [key, fill] of bars) fill.style.width = `${Math.round(stats[key] * 100)}%`;
    blurb.textContent = CAR_INFO[selection.type].blurb;
    if (updateInput) numberInput.value = String(selection.number);
    wingInput.checked = selection.wing;
    onChange({ ...selection });
  }

  function pickType(type) {
    selection.type = type;
    if (!touched.color) selection.color = KART_LOOKS[type].color;
    if (!touched.number) selection.number = KART_LOOKS[type].number;
    if (!touched.wing) selection.wing = KART_LOOKS[type].wing;
    refresh();
  }

  function onKeyDown(e) {
    if (layer.classList.contains('hidden')) return;
    if (e.code === 'Escape' && controlsOpen) {
      setControls(false);
      return;
    }
    if (controlsOpen) return;
    const typing = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
    if (e.code === 'Enter') {
      e.preventDefault();
      onStart({ ...selection });
    } else if (!typing && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
      e.preventDefault();
      const i = types.indexOf(selection.type);
      pickType(types[(i + (e.code === 'ArrowRight' ? 1 : types.length - 1)) % types.length]);
    }
  }
  window.addEventListener('keydown', onKeyDown);
  refresh();

  return {
    selection,
    /** Janela do preview 3D (o jogo desenha o kart nela). */
    previewEl,
    show() {
      layer.classList.remove('hidden');
      setControls(false);
    },
    hide() {
      layer.classList.add('hidden');
    },
    get visible() {
      return !layer.classList.contains('hidden');
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      layer.remove();
    },
  };
}
