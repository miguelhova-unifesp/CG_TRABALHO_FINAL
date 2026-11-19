// Textos e barras de atributos dos 4 carros do menu. As barras saem dos numeros de KART_TYPES
// (config/tuning.js): nada e digitado a mao, entao ajustar o tuning ja atualiza o menu.
import { DRIFT, KART_TYPES } from '../config/tuning.js';

export const CAR_INFO = {
  sport: { name: 'Sport', blurb: 'Baixo e ágil: o que mais acelera e o que mais derrapa de lado. Um bom carro para aprender o drift.' },
  sedan: { name: 'Sedan', blurb: 'Aderente e previsível: curva firme e o drift mais contido. Fácil de levar, mais lento na reta.' },
  gol: { name: 'Gol', blurb: 'Hatch compacto: entra no drift com pouca velocidade e carrega o turbo rápido. Em troca, é o mais lento na reta.' },
  ford: { name: 'Ford', blurb: 'Picape baixa: o mais rápido na reta, mas acelera devagar. Drift estável e longo, com turbo lento.' },
};

/** Barras do menu, na ordem de exibicao. */
export const STAT_LABELS = [
  ['speed', 'Velocidade'],
  ['accel', 'Aceleração'],
  ['grip', 'Aderência'],
  ['drift', 'Facilidade de drift'],
  ['turbo', 'Carga do turbo'],
];

const types = Object.keys(KART_TYPES);
const entrySpeed = (t) => DRIFT.minSpeed * KART_TYPES[t].drift.minSpeedScale;

/**
 * Atributos do tipo, cada um em (0, 1], relativos ao melhor dos 4 (o melhor vale 1).
 * `drift` = facilidade de entrar (menor velocidade minima de drift = maior).
 * @param {import('../physics/kartState.js').KartTypeName} type
 */
export function carStats(type) {
  const k = KART_TYPES[type];
  const best = (f) => Math.max(...types.map((t) => f(KART_TYPES[t])));
  return {
    speed: k.maxSpeed / best((x) => x.maxSpeed),
    accel: k.engineAccel / best((x) => x.engineAccel),
    grip: k.lateralGrip / best((x) => x.lateralGrip),
    drift: Math.min(...types.map(entrySpeed)) / entrySpeed(type),
    turbo: k.drift.chargeRate / best((x) => x.drift.chargeRate),
  };
}
