/* Formato de cada tipo de kart. A hierarquia e igual pra todos, so muda o perfil da carcaca,
da cabine e algumas medidas.

Os perfis sao desenhados de lado: x da Shape = frente do kart, y = altura.
Origem no chao, no meio do entre-eixos. Tudo em metros.
*/

/**
 * @typedef {object} KartShape
 * @property {(s: import('three').Shape) => void} body perfil lateral da carcaca
 * @property {(s: import('three').Shape) => void} cabin perfil lateral da cabine (vidros)
 * @property {number} bodyWidth largura da carcaca, sem as rodas (m)
 * @property {number} cabinWidth largura da cabine (m)
 * @property {number} wheelRadius (m)
 * @property {number} wheelWidth (m)
 * @property {{ z: number, y: number }} seat base do piloto (m)
 * @property {number} plateY altura da placa de numero na traseira (m)
 * @property {{ y: number, z: number }} wing centro do aerofolio traseiro, no espaco do chassi (m)
 * @property {{ x: number, y: number }} exhaust lado (+ = esquerda) e altura do escapamento
 * @property {{ y: number, z: number }} hub centro do volante. Fica acima da carcaca pra dar pra ver o
 *   volante e os bracos
 */

/** @type {Record<import('../physics/kartState.js').KartTypeName, KartShape>} */

export const KART_SHAPES = {
  // esportivo pequeno: baixo, traseira redonda e cabine mais pra tras
  sport: {
    body(s) {
      s.moveTo(-1.42, 0.17);
      s.lineTo(1.38, 0.17);
      s.quadraticCurveTo(1.52, 0.18, 1.5, 0.34); // bico
      s.lineTo(0.45, 0.56); // capo
      s.lineTo(-0.75, 0.6);
      s.bezierCurveTo(-1.4, 0.6, -1.56, 0.42, -1.5, 0.26); // traseira arredondada
      s.quadraticCurveTo(-1.48, 0.17, -1.42, 0.17);
    },
    cabin(s) {
      s.moveTo(0.42, 0.52);
      s.lineTo(-0.08, 0.98); // para-brisa inclinado
      s.lineTo(-0.5, 0.99);
      s.bezierCurveTo(-0.85, 0.98, -1.1, 0.8, -1.22, 0.55); // vidro traseiro "fastback"
      s.lineTo(0.42, 0.52);
    },
    bodyWidth: 1.3,
    cabinWidth: 1.06,
    wheelRadius: 0.3,
    wheelWidth: 0.28,
    seat: { z: -0.45, y: 0.3 },
    plateY: 0.4,
    wing: { y: 0.78, z: -1.38 },
    exhaust: { x: 0.42, y: 0.3 },
    hub: { y: 0.74, z: 0.0 },
  },

  // sedan: mais alto e quadradao
  sedan: {
    body(s) {
      s.moveTo(-1.6, 0.2);
      s.lineTo(1.6, 0.2);
      s.lineTo(1.66, 0.44);
      s.lineTo(1.6, 0.7); // frente quase vertical
      s.lineTo(0.72, 0.78); // capo reto
      s.lineTo(-1.25, 0.8);
      s.lineTo(-1.62, 0.76); // porta-malas
      s.lineTo(-1.66, 0.42);
      s.lineTo(-1.6, 0.2);
    },
    cabin(s) {
      s.moveTo(0.74, 0.74);
      s.lineTo(0.3, 1.3);
      s.lineTo(-0.6, 1.3); // teto reto
      s.lineTo(-1.04, 0.78);
      s.lineTo(-1.04, 0.74);
      s.lineTo(0.74, 0.74);
    },
    bodyWidth: 1.36,
    cabinWidth: 1.2,
    wheelRadius: 0.32,
    wheelWidth: 0.3,
    seat: { z: -0.12, y: 0.4 },
    plateY: 0.55,
    wing: { y: 1.02, z: -1.52 },
    exhaust: { x: 0.45, y: 0.34 },
    hub: { y: 0.98, z: 0.25 },
  },

  // hatch tipo Gol: curto, teto ate o fim e traseira reta
  gol: {
    body(s) {
      s.moveTo(-1.42, 0.2);
      s.lineTo(1.42, 0.2);
      s.lineTo(1.5, 0.36);
      s.lineTo(1.46, 0.56); // frente baixa e curta
      s.lineTo(0.72, 0.7); // capo curto
      s.lineTo(-0.9, 0.86);
      s.lineTo(-1.42, 0.88); // tampa do hatch
      s.lineTo(-1.48, 0.5); // traseira quase reta
      s.lineTo(-1.42, 0.2);
    },
    cabin(s) {
      s.moveTo(0.7, 0.66);
      s.lineTo(0.18, 1.24); // para-brisa
      s.lineTo(-1.12, 1.26); // teto
      s.lineTo(-1.34, 0.86); // vidro traseiro quase vertical
      s.lineTo(0.7, 0.66);
    },
    bodyWidth: 1.28,
    cabinWidth: 1.08,
    wheelRadius: 0.3,
    wheelWidth: 0.26,
    seat: { z: -0.2, y: 0.38 },
    plateY: 0.5,
    wing: { y: 1.12, z: -1.36 },
    exhaust: { x: 0.4, y: 0.32 },
    hub: { y: 0.96, z: 0.15 },
  },

  // picape antiga (anos 50/60): capo comprido, cabine pequena e cacamba mais baixa
  ford: {
    body(s) {
      s.moveTo(-1.7, 0.2);
      s.lineTo(1.66, 0.2);
      s.lineTo(1.74, 0.46);
      s.lineTo(1.68, 0.76); // grade
      s.lineTo(0.95, 0.84); // capo longo
      s.lineTo(-0.28, 0.84); // fim do capo
      s.lineTo(-0.34, 0.58); // desce pra cacamba
      s.lineTo(-1.66, 0.58); // cacamba
      s.lineTo(-1.72, 0.4);
      s.lineTo(-1.7, 0.2);
    },
    cabin(s) {
      s.moveTo(0.8, 0.8);
      s.lineTo(0.42, 1.3); // para-brisa inclinado
      s.lineTo(-0.02, 1.3); // teto curto
      s.lineTo(-0.3, 0.84); // vidro traseiro
      s.lineTo(0.8, 0.8);
    },
    bodyWidth: 1.36,
    cabinWidth: 1.12,
    wheelRadius: 0.34,
    wheelWidth: 0.32,
    seat: { z: 0.2, y: 0.5 },
    plateY: 0.4,
    wing: { y: 0.84, z: -1.58 },
    exhaust: { x: 0.45, y: 0.3 },
    hub: { y: 1.04, z: 0.5 },
  },
};
