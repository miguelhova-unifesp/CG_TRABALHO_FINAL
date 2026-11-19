// Simulacao da corrida sem DOM e sem render: o jogo e os testes usam a mesma. Um step() = DT.
// Ordem do passo (regra 3, fluxo em uma direcao):
//   inputs (ja preenchidos por quem chama) -> fisica de cada kart (inclui rails) -> kart x kart
//   -> consulta da pista na posicao final -> regras de corrida (respawn; voltas/pontuacao nas proximas fases)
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
 *   (teclado ou IA - mesma estrutura, regra 4)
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
 *     com `ai`, o kart e dirigido por uma IA com esse perfil; sem ele, quem chama preenche `input`
 * }} options
 */
export function createRaceSim({ query, layout, entries }) {
  /** @type {SimKart[]} */
  const karts = entries.map(({ type, slot, ai }) => {
    const g = layout.grid[slot];
    const state = createKartState({ type, x: g.x, z: g.z, heading: g.heading });
    const respawn = createRespawnRecord();
    resetRespawnRecord(respawn, layout, g.s);
    respawn.offset = slot & 1 ? 1 : -1; // lado do grid (+ = esquerda); a 1a consulta da pista corrige
    return { state, input: createKartInput(), respawn, slot, type, profile: ai ?? null, driver: makeDriver(type, slot, ai) };
  });
  const states = karts.map((k) => k.state);
  const info = { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 };
  let steps = 0;
  /** Com `locked`, todos os inputs saem zerados (contagem da largada: ninguem se move antes do "VAI"). */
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
      // a IA decide como o jogador: so escreve o KartInput (regra 4), uma vez por passo, antes da fisica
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
    /** Passos simulados desde a criacao (ou desde o ultimo reset). */
    get steps() {
      return steps;
    },
    get locked() {
      return locked;
    },
    set locked(value) {
      locked = value;
    },
    /** Pedido manual de respawn (tecla R), aplicado no proximo step(). */
    requestRespawn(index) {
      karts[index].respawn.requested = true;
    },
    /** Passa a dirigir o kart `index` com uma IA (o jogador depois da bandeirada). */
    attachDriver(index, profile) {
      const k = karts[index];
      k.profile = profile;
      k.driver = makeDriver(k.type, k.slot, profile);
    },
    /**
     * Volta tudo para o grid: estados, inputs, registros de respawn e IAs (recriadas com a mesma seed:
     * a mesma configuracao repete a mesma corrida). Nao aloca karts novos.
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
