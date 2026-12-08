// Controle de voltas. Em vez de caixas de colisao, usamos a posicao ao longo da pista (s): assim um
// kart rapido nao tem como "pular" um checkpoint. Os checkpoints tem que ser passados em ordem e o 0
// e a linha de chegada. Se o s pular muito num passo so (respawn, atalho) nao conta nada.
//
//   cpCount   quantos checkpoints ja passou (cruzar a largada conta 1)
//   laps      voltas completas
//   next      proximo checkpoint esperado (0 = a linha)
import { DT, RACE } from '../config/tuning.js';
import { arcDelta } from './respawn.js';

/**
 * @typedef {object} LapTracker
 * @property {number} totalLaps
 * @property {number} next proximo checkpoint esperado
 * @property {boolean} started ja cruzou a linha de largada (a volta 1 comecou)
 * @property {number} cpCount checkpoints validados
 * @property {number} laps voltas completas
 * @property {number} lapStart tempo (s de corrida) em que a volta atual comecou
 * @property {number[]} lapTimes tempo de cada volta completa (s)
 * @property {number} lastCpArc s do ultimo checkpoint
 * @property {number} lastCpTime quando passou nele (usado pra desempatar)
 * @property {number} segment quanto andou desde o ultimo checkpoint (m). Negativo no grid, antes da linha
 * @property {boolean} finished completou totalLaps
 * @property {number} finishTime tempo (s de corrida) em que cruzou a linha pela ultima vez
 * @property {number} prevS arco no passo anterior
 */

/**
 * @param {import('../track/trackLayout.js').TrackLayout} layout
 * @param {number} totalLaps
 * @param {number} s arco inicial (vaga do grid)
 * @returns {LapTracker}
 */
export function createLapTracker(layout, totalLaps, s = 0) {
  const t = { layout, totalLaps, lapTimes: [] };
  resetLapTracker(t, s);
  return t;
}

// zera tudo (reiniciar)
export function resetLapTracker(t, s) {
  t.next = 0;
  t.started = false;
  t.cpCount = 0;
  t.laps = 0;
  t.lapStart = 0;
  t.lapTimes.length = 0;
  t.lastCpArc = 0;
  t.lastCpTime = 0;
  t.finished = false;
  t.finishTime = 0;
  t.prevS = s;
  t.segment = arcDelta(t.layout.length, 0, s);
}

// depois de um respawn: so atualiza o s, sem contar checkpoint
export function resyncLapTracker(t, s) {
  t.prevS = s;
  t.segment = arcDelta(t.layout.length, t.lastCpArc, s);
}

/**
 * Atualiza o progresso e confere se passou pelo proximo checkpoint.
 * @param {LapTracker} t
 * @param {number} s arco atual (m)
 * @param {number} now tempo de corrida ao fim deste passo (s)
 * @returns {0 | 1 | 2} 0 = nada, 1 = checkpoint (ou largada) validado, 2 = volta completada
 */
export function updateLapTracker(t, s, now) {
  const { length: L, checkpoints } = t.layout;
  const prev = t.prevS;
  t.prevS = s;
  const d = arcDelta(L, prev, s);
  let result = 0;

  if (!t.finished && d > 0 && d <= RACE.maxStepArc) {
    const target = checkpoints[t.next];
    let ahead = (target - prev) % L; // quanto faltava pro checkpoint no passo anterior
    if (ahead < 0) ahead += L;
    if (ahead <= d) {
      const when = now - DT + (ahead / d) * DT; // momento exato em que cruzou (interpolado)
      t.cpCount++;
      t.lastCpArc = target;
      t.lastCpTime = when;
      result = 1;
      if (t.next === 0) {
        if (t.started) {
          t.laps++;
          t.lapTimes.push(when - t.lapStart);
          result = 2;
          if (t.laps >= t.totalLaps) {
            t.finished = true;
            t.finishTime = when;
          }
        } else {
          t.started = true; // primeira vez cruzando a linha: comeca a volta 1
        }
        t.lapStart = when;
      }
      t.next = (t.next + 1) % checkpoints.length;
    }
  }
  t.segment = arcDelta(L, t.lastCpArc, s);
  return result;
}

/**
 * Distancia total desde a largada (m). E negativa no grid.
 * @param {LapTracker} t
 */
export function raceDistance(t) {
  const spacing = t.layout.length / t.layout.checkpoints.length;
  return t.cpCount === 0 ? t.segment : (t.cpCount - 1) * spacing + t.segment;
}
