// Tela de resultado: VITORIA/DERROTA, classificacao, tempos por volta, pontuacao detalhada por categoria,
// recorde pessoal (com "NOVO RECORDE") e os botoes Reiniciar (mesmo carro) e Menu.
import { cssHex, formatTime, ordinal } from './format.js';

function el(tag, className, parent) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  parent?.append(e);
  return e;
}
const cell = (tr, text, className = '') => {
  const td = el('td', className, tr);
  td.textContent = text;
  return td;
};
const box = (parent, title) => {
  const b = el('div', 'res-box', parent);
  el('h3', '', b).textContent = title;
  return b;
};

/**
 * @param {{ onRestart: () => void, onMenu: () => void, parent?: HTMLElement }} options
 */
export function createResults({ onRestart, onMenu, parent = document.body }) {
  const layer = el('div', 'ui-layer hidden', parent);
  const root = el('div', 'results', layer);
  let card = null;

  function build({ result, names, colors, playerIndex, records, laps }) {
    card?.remove();
    card = el('div', 'res-card', root);
    const win = result.victory;
    const v = el('h2', `verdict ${win ? 'win' : 'lose'}`, card);
    v.textContent = win ? 'VITÓRIA!' : 'DERROTA';
    el('p', 'verdict-sub', card).textContent = win
      ? 'Você terminou em 1º lugar'
      : `Você terminou em ${ordinal(result.playerPosition)} lugar`;

    const grid = el('div', 'res-grid', card);
    const left = el('div', '', grid);
    const right = el('div', '', grid);
    left.style.cssText = right.style.cssText = 'display:flex;flex-direction:column;gap:14px';

    // classificacao
    const standings = box(left, 'Classificação');
    const st = el('table', '', standings);
    const head = el('tr', '', st);
    for (const [t, cls] of [['', ''], ['Piloto', ''], ['Tempo', 'num'], ['Melhor volta', 'num'], ['Pontos', 'num']]) {
      const th = el('th', cls, head);
      th.textContent = t;
    }
    for (const row of result.standings) {
      const tr = el('tr', row.kart === playerIndex ? 'me' : '', st);
      cell(tr, ordinal(row.position));
      const who = cell(tr, `${names[row.kart]}${row.kart === playerIndex ? ' (você)' : ''}`);
      who.style.borderLeft = `5px solid ${cssHex(colors[row.kart])}`;
      who.style.paddingLeft = '8px';
      cell(tr, `${formatTime(row.finishTime)}${row.estimated ? '*' : ''}`, 'num');
      cell(tr, row.bestLap ? formatTime(row.bestLap) : '--', 'num');
      cell(tr, String(row.score.total), 'num');
    }
    if (result.standings.some((r) => r.estimated)) {
      const note = el('div', '', standings);
      note.style.cssText = 'margin-top:6px;font-size:12px;color:#a9b3c4';
      note.textContent = '* tempo estimado (não terminou)';
    }

    // voltas do jogador
    const lapsBox = box(left, 'Suas voltas');
    const lt = el('table', '', lapsBox);
    const me = result.standings.find((r) => r.kart === playerIndex);
    for (let i = 0; i < laps; i++) {
      const tr = el('tr', '', lt);
      cell(tr, `Volta ${i + 1}`);
      const time = me.lapTimes[i];
      const td = cell(tr, time !== undefined ? formatTime(time) : '--', 'num');
      if (time !== undefined && time === me.bestLap) {
        td.append(Object.assign(el('span', 'badge'), { textContent: 'MELHOR' }));
      }
    }
    if (result.fastestLap) {
      const f = el('div', '', lapsBox);
      f.style.cssText = 'margin-top:8px;font-size:13px;color:#a9b3c4';
      const mine = result.fastestLap.kart === playerIndex;
      f.textContent = `Volta mais rápida da corrida: ${names[result.fastestLap.kart]} · ${formatTime(result.fastestLap.time)}${mine ? ' (sua!)' : ''}`;
    }

    // pontuacao detalhada
    const p = result.playerScore;
    const pts = box(right, 'Sua pontuação');
    const pt = el('table', '', pts);
    const line = (label, value, neg = false) => {
      const tr = el('tr', '', pt);
      cell(tr, label);
      cell(tr, `${neg && value > 0 ? '−' : value > 0 && !neg ? '+' : ''}${value}`, `num${neg && value > 0 ? ' neg' : ''}`);
    };
    line(`Posição (${ordinal(p.position)})`, p.positionPoints);
    line('Volta mais rápida', p.fastestLapBonus);
    line(`Drift (${p.drifts} drifts, ${p.turbos} com turbo, combo máx. x${p.bestCombo})`, p.driftPoints);
    line(`Batidas (rail ${p.wallHits}, kart ${p.kartHits})`, p.collisionPenalty, true);
    line(`Fora do asfalto (${p.offTrackTime.toFixed(1)} s)`, p.offTrackPenalty, true);
    const total = el('tr', 'total', pt);
    cell(total, 'Total');
    cell(total, `${p.total} pts`, 'num');

    // recordes pessoais
    const rec = box(right, 'Recorde pessoal');
    const rt = el('table', '', rec);
    const recLine = (label, value, isNew, previous) => {
      const tr = el('tr', '', rt);
      cell(tr, label);
      const td = cell(tr, value, 'num');
      if (isNew) td.append(Object.assign(el('span', 'badge'), { textContent: 'NOVO RECORDE!' }));
      else if (previous) td.title = previous;
    };
    recLine('Melhor tempo de corrida', formatTime(records.records.bestTime), records.newBestTime);
    recLine('Melhor volta', formatTime(records.records.bestLap), records.newBestLap);
    recLine('Melhor pontuação', records.records.bestScore !== null ? `${records.records.bestScore} pts` : '--', records.newBestScore);
    if (records.saved === false) {
      const w = el('div', '', rec);
      w.style.cssText = 'margin-top:6px;font-size:12px;color:#a9b3c4';
      w.textContent = 'Não foi possível salvar o recorde neste navegador (vale só nesta sessão).';
    }

    const actions = el('div', 'res-actions', card);
    const restart = el('button', 'btn primary', actions);
    restart.type = 'button';
    restart.innerHTML = 'Reiniciar <kbd>Enter</kbd>';
    restart.addEventListener('click', onRestart);
    const menu = el('button', 'btn', actions);
    menu.type = 'button';
    menu.innerHTML = 'Menu <kbd>Esc</kbd>';
    menu.addEventListener('click', onMenu);
  }

  return {
    /**
     * @param {{
     *   result: import('../race/race.js').RaceResult, names: string[], colors: number[], playerIndex: number,
     *   records: ReturnType<ReturnType<typeof import('../race/records.js').createRecords>['submit']>, laps: number,
     * }} data
     */
    show(data) {
      build(data);
      layer.classList.remove('hidden');
    },
    hide() {
      layer.classList.add('hidden');
    },
    get visible() {
      return !layer.classList.contains('hidden');
    },
    dispose() {
      layer.remove();
    },
  };
}
