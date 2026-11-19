// Pontos de controle da CatmullRomCurve3 que define a pista (regra 5: para mudar a pista, mude os pontos).
// FINAL_TRACK e a pista do jogo; TEST_TRACK (11 pontos) fica para os testes antigos.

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
    [0, -40], // inicio da reta principal (sentido +Z)
    [0, 20],
    [0, 70],
    [-20, 110], // curva ampla a direita
    [-60, 125],
    [-100, 105],
    [-108, 60],
    [-38, -40], // fim da reta diagonal de volta
    [-33, -70], // grampo (raio ~11 m na linha central)
    [-17, -80],
    [-1, -68],
  ],
  start: { position: [0, 0], heading: 0 },
};

/**
 Pista final (~1.230 m, 25 pontos, largura 12 m). Sentido horario visto de cima:
 reta principal (largada/chegada em s = 0, sentido +Z) -> curva ampla a direita (raio ~55 m) -> 3 "S"
 encadeados (raio ~16-20 m) -> grampo de 180 graus (raio ~14,6 m, a curva mais fechada) -> reta de volta
 -> curva para o sul -> tunel na reta de baixo -> curva final de saida para a reta principal.
 A largada fica no 1o ponto: a linha de chegada e s = 0 e o grid fica atras dela.
 Testes em tests/finalTrack.test.js (raio minimo, folga entre trechos, rails sem dobrar).
 @type {TrackData}
 */
export const FINAL_TRACK = {
  name: 'final',
  width: 12,
  controlPoints: [
    [0, -64.8], // linha de largada/chegada (s = 0)
    [0, 10.8],
    [0, 86.4], // fim da reta principal (~150 m)
    [-16.2, 145.8], // curva ampla a direita (raio ~55 m)
    [-59.4, 178.2],
    [-118.8, 185.8],
    [-167.4, 167.4],
    [-194.4, 129.6], // "S" encadeados descendo
    [-181.4, 88.6],
    [-200.9, 48.6],
    [-185.8, 8.6],
    [-151.2, -19.4],
    [-102.6, -25.9],
    [-62.6, -28.1],
    [-38.9, -45.4], // grampo de 180 graus
    [-43.2, -71.3],
    [-71.3, -82.1],
    [-118.8, -79.9], // reta de volta
    [-172.8, -86.4],
    [-196.6, -118.8], // curva para o sul/leste
    [-178.2, -156.6],
    [-108, -167.4], // reta de baixo: tunel
    [-43.2, -167.4],
    [-10.8, -149], // curva final de saida para a reta principal
    [0, -118.8],
  ],
  start: { position: [0, -64.8], heading: 0 },
  tunnel: { start: 995, end: 1115 },
};
