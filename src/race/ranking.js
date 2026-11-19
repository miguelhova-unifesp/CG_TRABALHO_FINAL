// Posicoes em tempo real. Ordem: quem ja terminou (pelo tempo de chegada), depois por
// (checkpoints validados = voltas completas e ultimo checkpoint, progresso no trecho), e o empate
// (progresso identico) fica com quem validou o ultimo checkpoint antes; ultimo recurso: indice do kart.
// Sem alocar: preenche `order` e `positions` que quem chama reutiliza.

/**
 * -1 se a vem antes de b, 1 se b vem antes, 0 nunca (o indice desempata).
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
  // insercao: n = 4, estavel e sem alocar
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
