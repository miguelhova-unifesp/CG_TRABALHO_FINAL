// Replay dos ultimos segundos: buffer circular de SNAPSHOTS do estado dos karts (mais simples e robusto que
// re-simular por inputs: nao depende de a fisica e a IA reproduzirem bit a bit depois de pausas/reinicios).
// Pre-alocado (Float32Array), sem alocar por passo. Grava 1 quadro por passo de simulacao (60 Hz); a
// reproducao interpola entre quadros e preenche objetos KartState-like que o modelo e as particulas leem
// como qualquer outro kart (regra 3: so leitura).
import { Vector3 } from 'three';
import { DT, REPLAY } from '../config/tuning.js';

// campos gravados por kart, nesta ordem
const F = {
  x: 0, z: 1, heading: 2, steer: 3, vx: 4, vz: 5, forward: 6, driftAmount: 7,
  drifting: 8, miniturboLevel: 9, boostTime: 10, boostLevel: 11,
};
const FIELDS = 12;

/**
 * @param {{ karts: number, seconds?: number }} options
 */
export function createReplayBuffer({ karts, seconds = REPLAY.seconds }) {
  const capacity = Math.max(2, Math.round(seconds / DT));
  const data = new Float32Array(capacity * karts * FIELDS);
  let head = 0; // proximo quadro a escrever
  let length = 0; // quadros validos (<= capacity)

  /** Estados de reproducao (um por kart), preenchidos por sample(). */
  const states = Array.from({ length: karts }, () => ({
    type: 'sport',
    position: new Vector3(),
    prevPosition: new Vector3(),
    heading: 0,
    prevHeading: 0,
    velocity: new Vector3(),
    forwardSpeed: 0,
    steerAngle: 0,
    prevSteerAngle: 0,
    driftAmount: 0,
    drifting: false,
    miniturboLevel: 0,
    boostTime: 0,
    boostLevel: 0,
  }));

  const at = (frame, kart) => ((((head - length + frame) % capacity) + capacity) % capacity * karts + kart) * FIELDS;

  return {
    /** Estados de reproducao; `type` de cada um deve ser copiado do kart real por quem usa. */
    states,
    get length() {
      return length;
    },
    /** Duracao gravada (s). */
    get duration() {
      return Math.max(0, (length - 1) * DT);
    },
    get capacity() {
      return capacity;
    },

    /** Grava 1 quadro com o estado atual de todos os karts. */
    record(kartStates) {
      for (let k = 0; k < karts; k++) {
        const s = kartStates[k];
        const o = (head * karts + k) * FIELDS;
        data[o + F.x] = s.position.x;
        data[o + F.z] = s.position.z;
        data[o + F.heading] = s.heading;
        data[o + F.steer] = s.steerAngle;
        data[o + F.vx] = s.velocity.x;
        data[o + F.vz] = s.velocity.z;
        data[o + F.forward] = s.forwardSpeed;
        data[o + F.driftAmount] = s.driftAmount;
        data[o + F.drifting] = s.drifting ? 1 : 0;
        data[o + F.miniturboLevel] = s.miniturboLevel;
        data[o + F.boostTime] = s.boostTime;
        data[o + F.boostLevel] = s.boostLevel;
      }
      head = (head + 1) % capacity;
      if (length < capacity) length++;
    },

    /**
     * Preenche `states` com o instante `t` (s desde o quadro mais antigo), interpolando entre quadros.
     * @param {number} t
     * @returns {boolean} false se nao ha nada gravado
     */
    sample(t) {
      if (length === 0) return false;
      const f = Math.min(length - 1, Math.max(0, t / DT));
      const i0 = Math.floor(f);
      const i1 = Math.min(length - 1, i0 + 1);
      const a = f - i0;
      const lerp = (u, v) => u + (v - u) * a;
      for (let k = 0; k < karts; k++) {
        const p = at(i0, k);
        const q = at(i1, k);
        const s = states[k];
        s.position.set(lerp(data[p + F.x], data[q + F.x]), 0, lerp(data[p + F.z], data[q + F.z]));
        s.prevPosition.copy(s.position);
        s.heading = s.prevHeading = lerp(data[p + F.heading], data[q + F.heading]); // heading nao tem wrap: lerp direto
        s.steerAngle = s.prevSteerAngle = lerp(data[p + F.steer], data[q + F.steer]);
        s.velocity.set(lerp(data[p + F.vx], data[q + F.vx]), 0, lerp(data[p + F.vz], data[q + F.vz]));
        s.forwardSpeed = lerp(data[p + F.forward], data[q + F.forward]);
        s.driftAmount = lerp(data[p + F.driftAmount], data[q + F.driftAmount]);
        const n = a < 0.5 ? p : q; // inteiros/booleanos: o quadro mais proximo
        s.drifting = data[n + F.drifting] > 0.5;
        s.miniturboLevel = data[n + F.miniturboLevel];
        s.boostTime = data[n + F.boostTime];
        s.boostLevel = data[n + F.boostLevel];
      }
      return true;
    },

    /** Esvazia (reiniciar a corrida). */
    clear() {
      head = 0;
      length = 0;
      data.fill(0);
    },
  };
}
