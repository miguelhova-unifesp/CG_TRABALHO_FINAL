// HUD de corrida (HTML/CSS + um canvas 2D para o mini-mapa). So le o que o jogo manda em `update(view)`;
// escreve no DOM apenas quando o valor muda (sem refluxo por frame).
import { MINITURBO } from '../config/tuning.js';
import { cssHex, formatTime, ordinal } from './format.js';
import { createMinimapLayout } from './minimapLayout.js';

const LEVEL_COLORS = ['#6aa9ff', '#ff9a2e', '#c77dff']; // azul, laranja, roxo (como as faiscas)
const MAP_SIZE = 180;

function el(tag, className, parent) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent?.append(e);
  return e;
}

/**
 * @param {{ trackX: ArrayLike<number>, trackZ: ArrayLike<number>, parent?: HTMLElement }} options
 *   pontos da linha central (waypoints) para desenhar o mini-mapa
 */
export function createHud({ trackX, trackZ, parent = document.body }) {
  const layer = el('div', 'ui-layer hidden', parent);
  const root = el('div', 'hud', layer);

  const pos = el('div', 'hud-pos', root);
  const lap = el('div', 'hud-lap', root);
  const time = el('div', 'hud-time', root);
  const score = el('div', 'hud-score', root);
  const speed = el('div', 'hud-speed', root);
  const turbo = el('div', 'turbo', root);
  const center = el('div', 'hud-center', root);
  const popup = el('div', 'hud-popup', root);
  const replay = el('div', 'hud-replay hidden', root);
  replay.innerHTML = '● REPLAY<small>Enter ou Esc para pular</small>';
  const pause = el('div', 'hud-pause hidden', root);
  pause.innerHTML = 'PAUSADO<small>Esc ou P continua</small>';

  const scoreMain = el('b', '', score);
  const scoreCombo = el('div', 'hud-combo', score);
  const scorePending = el('div', '', score);

  const turboTrack = el('div', 'turbo-track', turbo);
  const turboFill = el('div', 'turbo-fill', turboTrack);
  const total = MINITURBO.thresholds[MINITURBO.thresholds.length - 1];
  for (const th of MINITURBO.thresholds) {
    const mark = el('div', 'turbo-mark', turboTrack);
    mark.style.left = `${(th / total) * 100}%`;
  }
  const turboLabel = el('div', 'turbo-label', turbo);

  // mini-mapa: a pista e desenhada uma vez numa imagem; por frame so os karts
  const mapCanvas = el('canvas', 'minimap', root);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  mapCanvas.width = mapCanvas.height = MAP_SIZE * dpr;
  const g = mapCanvas.getContext('2d');
  const layout = createMinimapLayout(trackX, trackZ, MAP_SIZE, 12);
  const base = document.createElement('canvas');
  base.width = base.height = MAP_SIZE * dpr;
  {
    const b = base.getContext('2d');
    b.scale(dpr, dpr);
    b.lineCap = b.lineJoin = 'round';
    const path = () => {
      b.beginPath();
      for (let i = 0; i <= trackX.length; i++) {
        const k = i % trackX.length;
        if (i === 0) b.moveTo(layout.toX(trackX[k]), layout.toY(trackZ[k]));
        else b.lineTo(layout.toX(trackX[k]), layout.toY(trackZ[k]));
      }
    };
    b.strokeStyle = 'rgba(255,255,255,0.25)';
    b.lineWidth = 9;
    path();
    b.stroke();
    b.strokeStyle = 'rgba(40,46,60,0.95)';
    b.lineWidth = 6;
    path();
    b.stroke();
    // linha de chegada
    const x = layout.toX(trackX[0]);
    const y = layout.toY(trackZ[0]);
    b.fillStyle = '#fff';
    b.fillRect(x - 5, y - 1.5, 10, 3);
  }

  const last = {};
  /** textContent so quando mudou. */
  function setText(key, node, value) {
    if (last[key] !== value) {
      node.textContent = value;
      last[key] = value;
    }
  }
  function setHtml(key, node, value) {
    if (last[key] !== value) {
      node.innerHTML = value;
      last[key] = value;
    }
  }

  let popupUntil = 0;

  return {
    show() {
      layer.classList.remove('hidden');
    },
    hide() {
      layer.classList.add('hidden');
      popup.style.opacity = '0';
      popupUntil = 0;
      for (const k of Object.keys(last)) delete last[k];
    },
    /** Modo replay: so o selo "REPLAY" e o mini-mapa. */
    setReplay(on) {
      root.classList.toggle('replay', on);
      replay.classList.toggle('hidden', !on);
    },
    /** Popup do centro ("+174 DRIFT x3") por ~1,6 s (relogio da tela: so UI). */
    popup(text, color) {
      popup.textContent = text;
      popup.style.color = color;
      popup.style.opacity = '1';
      popupUntil = performance.now() + 1600;
    },
    /**
     * @param {{
     *   paused: boolean, countdown: number, go: boolean, finished: boolean, position: number, positionOf: number,
     *   lap: number, laps: number, time: number, bestLap: number | null, speedKmh: number, charge: number,
     *   level: number, boost: number, boostLevel: number, score: number, combo: number, pending: number,
     *   map: Array<{ x: number, z: number, heading: number, color: number, player: boolean }>,
     * }} v
     */
    update(v) {
      if (popupUntil && performance.now() > popupUntil) {
        popup.style.opacity = '0';
        popupUntil = 0;
      }
      setHtml('pos', pos, `${v.position}<small>º/${v.positionOf}</small>`);
      setText('lap', lap, `Volta ${v.lap}/${v.laps}`);
      setHtml('time', time, `${formatTime(v.time)}<small>Melhor volta ${formatTime(v.bestLap)}</small>`);
      setText('score', scoreMain, `${v.score} pts`);
      setText('combo', scoreCombo, v.combo > 1 ? `COMBO x${v.combo}` : '');
      setText('pending', scorePending, v.pending >= 10 ? `drift +${Math.round(v.pending)}` : '');
      setHtml('speed', speed, `${Math.round(v.speedKmh)}<small>km/h</small>`);

      // miniturbo: barra = carga / ultimo limiar; cor do nivel; durante o boost a barra mostra o tempo que resta
      const boosting = v.boost > 0;
      turbo.classList.toggle('boost', boosting);
      const frac = boosting ? v.boost : Math.min(1, v.charge / total);
      const color = LEVEL_COLORS[(boosting ? v.boostLevel : v.level) - 1] ?? '#8fa3c0';
      turboFill.style.width = `${Math.round(frac * 100)}%`;
      if (last.turboColor !== color) {
        turboFill.style.background = color;
        last.turboColor = color;
      }
      setText('turbo', turboLabel, boosting ? `TURBO ${v.boostLevel}!` : v.level > 0 ? `MINITURBO ${v.level} (solte o drift)` : 'MINITURBO');

      let big = '';
      let sub = '';
      if (v.countdown > 0) big = String(v.countdown);
      else if (v.go) big = 'VAI!';
      else if (v.finished) {
        big = 'BANDEIRADA!';
        sub = `${ordinal(v.position)} lugar`;
      }
      setHtml('center', center, big ? `${big}${sub ? `<small>${sub}</small>` : ''}` : '');
      pause.classList.toggle('hidden', !v.paused);

      // mini-mapa
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
      g.drawImage(base, 0, 0, MAP_SIZE, MAP_SIZE);
      for (const k of v.map) {
        const x = layout.toX(k.x);
        const y = layout.toY(k.z);
        g.fillStyle = cssHex(k.color);
        g.strokeStyle = '#fff';
        g.lineWidth = k.player ? 2 : 1;
        g.beginPath();
        g.arc(x, y, k.player ? 5.5 : 4, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (k.player) {
          // seta do nariz: frente do kart = (sin h, cos h) no mundo -> (-sin h, -cos h) na tela (X espelhado, Z para cima)
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x - Math.sin(k.heading) * 11, y - Math.cos(k.heading) * 11);
          g.strokeStyle = '#fff';
          g.stroke();
        }
      }
    },
    dispose() {
      layer.remove();
    },
  };
}
