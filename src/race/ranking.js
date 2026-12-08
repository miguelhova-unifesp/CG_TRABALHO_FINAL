// Posicoes durante a corrida. Primeiro quem ja terminou (pelo tempo), depois quem passou mais
// checkpoints, depois quem andou mais no trecho atual. Se empatar, ganha quem passou no checkpoint
// antes, e no ultimo caso o indice do kart.

/**
 * Negativo se a esta na frente de b, positivo se b esta na frente.
 * @param {import('./lapTracker.js').LapTracker} a
 * @param {import('./lapTracker.js').LapTracker} b
 */
export function compareProgress(a, b, ia = 0, ib = 1) {
  if (a.finished !== b.finished) return a.finished ? -1 : 1;
  if (a.finished) return a.finishTime !== b.finishTime ? a.finishTime - b.finishTime : ia - ib;
  if (a.cpCount !== b.cpCount) return b.cpCount - a.cpCount;
  if (a.segment !== b.segment) return b.segment - a.segment;
  if (a.lastCpTime !== b.lastCpTime) return a.lastCpTime - b.lastCpTime;
  return ia - ib;
}

/**
 * @param {import('./lapTracker.js').LapTracker[]} trackers um por kart
 * @param {number[]} order saida: indices dos karts do 1o ao ultimo
 * @param {number[]} positions saida: positions[kart] = 1..n
 */
export function rankKarts(trackers, order, positions) {
  const n = trackers.length;
  for (let i = 0; i < n; i++) order[i] = i;
  // insertion sort mesmo, sao so 4 karts
  for (let i = 1; i < n; i++) {
    const v = order[i];
    let j = i - 1;
    while (j >= 0 && compareProgress(trackers[order[j]], trackers[v], order[j], v) > 0) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = v;
  }
  for (let r = 0; r < n; r++) positions[order[r]] = r + 1;
}
