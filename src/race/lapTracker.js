// Voltas e checkpoints por PROGRESSO ao longo da spline (arco s), nao por caixa de colisao: um kart rapido
// nunca "pula" um checkpoint e nao ha o que atravessar. Os checkpoints (TrackLayout.checkpoints, em arco)
// so contam EM ORDEM; o 0 e a linha de chegada (s = 0). Atalhos, respawns e andar para tras nao
// geram checkpoint: saltos de arco acima de RACE.maxStepArc em um passo so ressincronizam.
//
//   cpCount   checkpoints validados desde o inicio (cruzar a linha de largada = 1)
//   laps      voltas completas (cruzar a linha de novo depois de passar por todos os checkpoints)
//   next      indice do proximo checkpoint esperado (0 = a propria linha)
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
 * @property {number} lastCpArc arco do ultimo checkpoint validado (0 = a linha, antes de cruzar)
 * @property {number} lastCpTime tempo em que o validou (desempate no ranking)
 * @property {number} segment progresso desde o ultimo checkpoint validado (m; negativo = ainda atras dele,
 *   ex.: no grid, antes da linha)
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

/** Volta ao inicio (reiniciar a corrida). */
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

/** Respawn/teleporte: so troca a referencia de arco, sem contar nada. */
export function resyncLapTracker(t, s) {
  t.prevS = s;
  t.segment = arcDelta(t.layout.length, t.lastCpArc, s);
}

/**
 * Um passo: atualiza o progresso e valida o checkpoint esperado se o kart o cruzou para frente.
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
    let ahead = (target - prev) % L; // distancia (para frente) do passo anterior ate o checkpoint esperado
    if (ahead < 0) ahead += L;
    if (ahead <= d) {
      const when = now - DT + (ahead / d) * DT; // instante do cruzamento, interpolado dentro do passo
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
          t.started = true; // 1o cruzamento da linha: comeca a volta 1 (nao e uma volta completa)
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
 * Distancia percorrida desde a linha de largada (m): negativa no grid, 0 ao cruzar a linha, cresce
 * continuamente. Mesma base do ranking.
 * @param {LapTracker} t
 */
export function raceDistance(t) {
  const spacing = t.layout.length / t.layout.checkpoints.length;
  return t.cpCount === 0 ? t.segment : (t.cpCount - 1) * spacing + t.segment;
}
