// Pontos de controle das pistas. Tudo da pista e gerado a partir deles, entao pra mudar o tracado
// e so mexer aqui. FINAL_TRACK e a do jogo, TEST_TRACK e uma menor que alguns testes ainda usam.

/**
 * @typedef {object} TrackData
 * @property {string} name
 * @property {number} width largura do asfalto (m)
 * @property {Array<[number, number]>} controlPoints pontos [x, z] no plano y = 0 (m), curva fechada
 * @property {{ position: [number, number], heading: number }} start pose de largada (m, rad)
 * @property {{ start: number, end: number }} [tunnel] trecho coberto pelo tunel, em comprimento de
 *   arco desde a linha de chegada (m)
 */

/** @type {TrackData} */
export const TEST_TRACK = {
  name: 'teste',
  width: 12,
  controlPoints: [
    [0, -40], // comeco da reta (sentido +Z)
    [0, 20],
    [0, 70],
    [-20, 110], // curva ampla a direita
    [-60, 125],
    [-100, 105],
    [-108, 60],
    [-38, -40], // fim da reta de volta
    [-33, -70], // grampo (raio ~11 m)
    [-17, -80],
    [-1, -68],
  ],
  start: { position: [0, 0], heading: 0 },
};

/**
 * Pista do jogo, ~1.230 m, sentido horario vendo de cima.
 * Reta principal -> curvona pra direita -> sequencia de S -> grampo (a curva mais fechada, ~14,6 m)
 * -> reta de volta -> curva pro sul -> tunel -> ultima curva e volta pra reta.
 * A chegada fica no primeiro ponto (s = 0) e o grid logo atras.
 * @type {TrackData}
 */
export const FINAL_TRACK = {
  name: 'final',
  width: 12,
  controlPoints: [
    [0, -64.8], // linha de largada/chegada (s = 0)
    [0, 10.8],
    [0, 86.4], // fim da reta (~150 m)
    [-16.2, 145.8], // curvona a direita (raio ~55 m)
    [-59.4, 178.2],
    [-118.8, 185.8],
    [-167.4, 167.4],
    [-194.4, 129.6], // os S
    [-181.4, 88.6],
    [-200.9, 48.6],
    [-185.8, 8.6],
    [-151.2, -19.4],
    [-102.6, -25.9],
    [-62.6, -28.1],
    [-38.9, -45.4], // grampo
    [-43.2, -71.3],
    [-71.3, -82.1],
    [-118.8, -79.9], // reta de volta
    [-172.8, -86.4],
    [-196.6, -118.8], // curva pro sul
    [-178.2, -156.6],
    [-108, -167.4], // reta do tunel
    [-43.2, -167.4],
    [-10.8, -149], // ultima curva
    [0, -118.8],
  ],
  start: { position: [0, -64.8], heading: 0 },
  tunnel: { start: 995, end: 1115 },
};
