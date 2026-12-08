// Simulacao da corrida, sem nada de DOM ou render (assim os testes usam a mesma coisa que o jogo).
// Cada step() avanca DT, nessa ordem:
//   inputs -> fisica de cada kart -> colisao entre karts -> posicao na pista -> respawn
import { createAiDriver } from '../ai/aiDriver.js';
import { AI } from '../config/tuning.js';
import { collideKarts } from '../physics/collisions.js';
import { stepKart } from '../physics/kartPhysics.js';
import { createKartInput, createKartState, resetKartState } from '../physics/kartState.js';
import { createRespawnRecord, resetRespawnRecord, updateRespawn } from './respawn.js';

/**
 * @typedef {object} SimKart
 * @property {import('../physics/kartState.js').KartState} state
 * @property {import('../physics/kartState.js').KartInput} input preenchido antes de cada step()
 *   (pelo teclado ou pela IA)
 * @property {import('./respawn.js').RespawnRecord} respawn
 * @property {number} slot vaga do grid
 * @property {string} type tipo do kart
 * @property {object | null} profile perfil de IA (null = jogador)
 * @property {ReturnType<typeof createAiDriver> | null} driver IA que preenche `input` (null = jogador)
 */

/**
 * @param {{
 *   query: { surfaceAt: Function },
 *   layout: import('../track/trackLayout.js').TrackLayout,
 *   entries: Array<{ type: string, slot: number, ai?: (typeof import('../config/tuning.js').AI_PROFILES)[number] }>,
 *     se tiver `ai` o kart e da IA, senao quem chama tem que preencher o input
 * }} options
 */
export function createRaceSim({ query, layout, entries }) {
  /** @type {SimKart[]} */
  const karts = entries.map(({ type, slot, ai }) => {
    const g = layout.grid[slot];
    const state = createKartState({ type, x: g.x, z: g.z, heading: g.heading });
    const respawn = createRespawnRecord();
    resetRespawnRecord(respawn, layout, g.s);
    respawn.offset = slot & 1 ? 1 : -1; // so um chute inicial, o primeiro passo ja corrige
    return { state, input: createKartInput(), respawn, slot, type, profile: ai ?? null, driver: makeDriver(type, slot, ai) };
  });
  const states = karts.map((k) => k.state);
  const info = { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 };
  let steps = 0;
  // com `locked` os inputs sao zerados (usado na contagem)
  let locked = false;

  function makeDriver(type, slot, profile) {
    return profile ? createAiDriver({ type, profile, layout, seed: AI.seed + slot }) : null;
  }

  function step() {
    if (locked) {
      for (const k of karts) {
        k.input.throttle = k.input.brake = k.input.steer = 0;
        k.input.drift = false;
      }
    } else {
      // a IA so preenche o input, igual o teclado
      for (const k of karts) if (k.driver) k.driver.update(k.input, k.state, k.respawn, karts);
    }
    for (const k of karts) stepKart(k.state, k.input, query);
    collideKarts(states);
    for (const k of karts) {
      query.surfaceAt(k.state.position.x, k.state.position.z, k.state.trackIndex, info);
      if (updateRespawn(k.respawn, k.state, k.input, info, layout, states)) k.driver?.reset();
    }
    steps++;
  }

  return {
    karts,
    step,
    // passos desde o inicio (ou do ultimo reset)
    get steps() {
      return steps;
    },
    get locked() {
      return locked;
    },
    set locked(value) {
      locked = value;
    },
    // respawn manual, acontece no proximo step()
    requestRespawn(index) {
      karts[index].respawn.requested = true;
    },
    // coloca uma IA no kart (usado no jogador depois que ele termina)
    attachDriver(index, profile) {
      const k = karts[index];
      k.profile = profile;
      k.driver = makeDriver(k.type, k.slot, profile);
    },
    /**
     * Volta todo mundo pro grid. As IAs sao recriadas com a mesma seed, entao a corrida se repete igual.
     */
    reset() {
      for (const k of karts) {
        const g = layout.grid[k.slot];
        resetKartState(k.state, g.x, g.z, g.heading);
        Object.assign(k.input, createKartInput());
        resetRespawnRecord(k.respawn, layout, g.s);
        k.respawn.offset = k.slot & 1 ? 1 : -1;
        k.profile = entries.find((e) => e.slot === k.slot)?.ai ?? null;
        k.driver = makeDriver(k.type, k.slot, k.profile);
      }
      steps = 0;
      locked = false;
    },
  };
}
