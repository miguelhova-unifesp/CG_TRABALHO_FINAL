import { describe, expect, it } from 'vitest';
import { createAiDriver } from '../src/ai/aiDriver.js';
import { AI_PROFILES, DT, KART_TYPES } from '../src/config/tuning.js';
import { createKartInput, createKartState } from '../src/physics/kartState.js';
import { createRaceSim } from '../src/race/raceSim.js';
import { arcDelta } from '../src/race/respawn.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples, samplePose } from '../src/track/trackGeometry.js';
import { createTrackLayout } from '../src/track/trackLayout.js';
import { createTrackQuery } from '../src/track/trackQuery.js';

const samples = buildTrackSamples(FINAL_TRACK);
const query = createTrackQuery(samples);
const layout = createTrackLayout(samples, FINAL_TRACK);
const L = layout.length;
const LAPS = 3;
const TIME_LIMIT = 210; // s - 3 voltas de ~1.230 m: as IAs levem ~150-170 s

/**
 * Corre ate todas terminarem `laps` voltas (ou estourar o tempo). O progresso e o arco acumulado
 * (sem caixa de colisao: a mesma ideia dos checkpoints por arco). Cada kart comeca atras da linha.
 */
function race(entries, { laps = LAPS, limit = TIME_LIMIT, setup } = {}) {
  const sim = createRaceSim({ query, layout, entries });
  setup?.(sim);
  const n = sim.karts.length;
  const progress = sim.karts.map((k) => -(L - layout.grid[k.slot].s));
  const last = sim.karts.map((k) => k.respawn.s);
  const out = sim.karts.map(() => ({ finish: 0, walls: 0, kartHits: 0, respawns: 0, reverse: 0, drift: 0, boosts: 0, brake: 0 }));
  for (let i = 0; i < limit * 60 && out.slice(0, n).some((o, j) => sim.karts[j].driver && !o.finish); i++) {
    sim.step();
    sim.karts.forEach((k, j) => {
      const d = arcDelta(L, last[j], k.respawn.s);
      last[j] = k.respawn.s;
      if (!k.respawn.respawned) progress[j] += d;
      const o = out[j];
      o.walls += k.state.hitWall ? 1 : 0;
      o.kartHits += k.state.hitKart ? 1 : 0;
      o.respawns += k.respawn.respawned ? 1 : 0;
      o.reverse += k.driver?.debug.mode === 'reverse' ? 1 : 0;
      o.drift += k.state.drifting ? 1 : 0;
      o.boosts += k.state.boostStarted ? 1 : 0;
      o.brake += k.input.brake > 0 ? 1 : 0;
      if (!o.finish && progress[j] >= laps * L) o.finish = sim.steps * DT;
    });
  }
  return { sim, out, progress };
}

const types3 = ['sedan', 'gol', 'ford'];
const aiEntries = (types, slots = [0, 2, 3], profiles = AI_PROFILES) =>
  types.map((type, i) => ({ type, slot: slots[i], ai: profiles[i % profiles.length] }));

describe('a IA e o jogador: mesma interface (regra 4)', () => {
  it('so escreve o KartInput ({ throttle, brake, steer, drift }) em faixas validas e nao toca no estado', () => {
    const state = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const driver = createAiDriver({ type: 'sport', profile: AI_PROFILES[0], layout, seed: 1 });
    const input = createKartInput();
    const g = layout.grid[1];
    state.position.set(g.x, 0, g.z);
    state.heading = g.heading;
    const before = JSON.stringify(state);
    const progress = { s: g.s, offset: 0 };
    driver.update(input, state, progress, [{ state, respawn: progress }]);
    expect(JSON.stringify(state)).toBe(before); // le o estado, nunca escreve
    expect(Object.keys(input).sort()).toEqual(['brake', 'drift', 'steer', 'throttle']);
    expect(input.throttle).toBeGreaterThanOrEqual(0);
    expect(input.throttle).toBeLessThanOrEqual(1);
    expect(input.brake).toBeGreaterThanOrEqual(0);
    expect(input.brake).toBeLessThanOrEqual(1);
    expect(Math.abs(input.steer)).toBeLessThanOrEqual(1);
    expect(typeof input.drift).toBe('boolean');
  });

  it('durante uma corrida os inputs da IA ficam sempre validos e finitos', () => {
    const sim = createRaceSim({ query, layout, entries: aiEntries(types3) });
    for (let i = 0; i < 60 * 40; i++) {
      sim.step();
      for (const { input } of sim.karts) {
        expect(Number.isFinite(input.throttle + input.brake + input.steer)).toBe(true);
        expect(Math.abs(input.steer)).toBeLessThanOrEqual(1);
        expect(input.throttle).toBeGreaterThanOrEqual(0);
        expect(input.throttle).toBeLessThanOrEqual(1);
        expect(input.brake).toBeGreaterThanOrEqual(0);
        expect(input.brake).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('as 3 IAs completam 3 voltas sozinhas na pista final', () => {
  const { out, sim } = race(aiEntries(types3));

  it('todas terminam em tempo razoavel, sem respawn (nenhuma ficou presa)', () => {
    for (const [j, o] of out.entries()) {
      expect(o.finish, `kart ${j} terminou`).toBeGreaterThan(0);
      expect(o.finish).toBeGreaterThan(110); // nao e "teleporte": 3 x 1.232 m no maximo a ~33 m/s
      expect(o.finish).toBeLessThan(TIME_LIMIT);
      expect(o.respawns).toBe(0);
      expect(o.reverse * DT).toBeLessThan(8); // a re e para casos raros, nao o jeito de andar
    }
  });

  it('batem pouco nos rails (a IA freia antes das curvas)', () => {
    for (const o of out) expect(o.walls).toBeLessThanOrEqual(6);
  });

  it('usam drift e miniturbo nas curvas fechadas', () => {
    expect(out.reduce((a, o) => a + o.drift, 0) * DT).toBeGreaterThan(20);
    expect(out.reduce((a, o) => a + o.boosts, 0)).toBeGreaterThanOrEqual(3);
  });

  it('ninguem sai da pista (os rails seguram) e tudo continua finito', () => {
    for (const k of sim.karts) expect(Number.isFinite(k.state.position.x + k.state.position.z)).toBe(true);
  });
});

describe.each(Object.keys(KART_TYPES))('IA sozinha com o %s', (type) => {
  it('completa 3 voltas, sem respawn, para os 3 perfis', () => {
    for (const profile of AI_PROFILES) {
      const { out } = race([{ type, slot: 1, ai: profile }]);
      expect(out[0].finish, `${type}/${profile.name}`).toBeGreaterThan(0);
      expect(out[0].respawns).toBe(0);
      expect(out[0].walls).toBeLessThanOrEqual(4);
    }
  });
});

describe('determinismo (regra 6)', () => {
  it('mesma configuracao = mesmos tempos e mesmo estado final de todos os karts', () => {
    const a = race(aiEntries(types3));
    const b = race(aiEntries(types3));
    expect(a.out.map((o) => o.finish)).toEqual(b.out.map((o) => o.finish));
    expect(a.out).toEqual(b.out);
    a.sim.karts.forEach((k, i) => expect(k.state).toEqual(b.sim.karts[i].state));
  });

  it('a seed (vaga) muda o erro de esterco: outro slot = outra corrida, mas ainda completa', () => {
    const a = race([{ type: 'sport', slot: 1, ai: AI_PROFILES[1] }]);
    const b = race([{ type: 'sport', slot: 3, ai: AI_PROFILES[1] }]);
    expect(a.out[0].finish).not.toBe(b.out[0].finish);
    expect(b.out[0].finish).toBeGreaterThan(0);
  });
});

describe('personalidades', () => {
  it('mesmo carro: agressivo termina antes que equilibrado, que termina antes que cauteloso', () => {
    const t = AI_PROFILES.map((profile) => race([{ type: 'sport', slot: 1, ai: profile }]).out[0].finish);
    expect(t[0]).toBeLessThan(t[1]);
    expect(t[1]).toBeLessThan(t[2]);
    expect(AI_PROFILES.map((p) => p.name)).toEqual(['agressivo', 'equilibrado', 'cauteloso']);
  });

  it('perfil com drift = 0 nunca derrapa (e ainda completa a corrida)', () => {
    const { out } = race([{ type: 'sport', slot: 1, ai: { ...AI_PROFILES[0], drift: 0 } }]);
    expect(out[0].drift).toBe(0);
    expect(out[0].finish).toBeGreaterThan(0);
  });

  it('os 3 perfis tem parametros diferentes entre si', () => {
    for (const key of ['cornerMargin', 'topSpeed', 'lookBase', 'lineOffset', 'steerNoise', 'drift', 'avoidance']) {
      expect(new Set(AI_PROFILES.map((p) => p[key])).size, key).toBe(3);
    }
  });
});

describe('velocidade-alvo pela curvatura e drift', () => {
  /** Uma volta da IA sozinha, anotando velocidade/freio/drift por trecho de arco. */
  function lapProfile(type, profile) {
    const sim = createRaceSim({ query, layout, entries: [{ type, slot: 1, ai: profile }] });
    const k = sim.karts[0];
    const info = { brakeBefore: 0, driftHairpin: 0, hairpinSteps: 0, vApex: 99, vStraight: 0 };
    let travelled = 0;
    let prev = k.respawn.s;
    for (let i = 0; i < 60 * 140; i++) {
      sim.step();
      travelled += arcDelta(L, prev, k.respawn.s);
      prev = k.respawn.s;
      if (travelled < L) continue; // volta de aquecimento: pula a 1a (largada)
      if (travelled > 2 * L) break;
      const s = k.respawn.s;
      if (s > 600 && s < 710 && k.input.brake > 0) info.brakeBefore++;
      if (s > 725 && s < 760) {
        info.hairpinSteps++;
        info.driftHairpin += k.state.drifting ? 1 : 0;
        info.vApex = Math.min(info.vApex, k.state.forwardSpeed);
      }
      if (s > 60 && s < 140) info.vStraight = Math.max(info.vStraight, k.state.forwardSpeed);
    }
    return info;
  }

  it('sem drift: freia antes do grampo e passa por ele bem mais devagar do que na reta', () => {
    const i = lapProfile('sport', { ...AI_PROFILES[1], drift: 0 });
    expect(i.brakeBefore).toBeGreaterThan(10);
    expect(i.vApex).toBeLessThan(0.6 * i.vStraight);
    expect(i.vApex).toBeGreaterThan(3); // nunca "para" na curva
  });

  it.each(Object.keys(KART_TYPES))('%s: com drift derrapa o grampo e mantem a velocidade nele', (type) => {
    const slow = lapProfile(type, { ...AI_PROFILES[1], drift: 0 });
    const i = lapProfile(type, AI_PROFILES[1]);
    expect(i.driftHairpin / i.hairpinSteps).toBeGreaterThan(0.6);
    expect(i.vApex).toBeGreaterThan(0.75 * i.vStraight); // o drift quase nao perde velocidade
    expect(i.vApex).toBeGreaterThan(slow.vApex + 5);
  });
});

describe('desvio de outros karts e recuperacao', () => {
  const place = (state, s, lateral, headingOffset = 0, speed = 0) => {
    const p = samplePose(samples, s, lateral);
    state.position.set(p.x, 0, p.z);
    state.prevPosition.copy(state.position);
    state.heading = state.prevHeading = p.heading + headingOffset;
    state.velocity.set(Math.sin(state.heading) * speed, 0, Math.cos(state.heading) * speed);
    state.forwardSpeed = speed;
  };
  const scenario = (setupFn, seconds) => {
    const sim = createRaceSim({
      query,
      layout,
      entries: [{ type: 'sport', slot: 1, ai: AI_PROFILES[1] }, { type: 'sedan', slot: 0 }],
    });
    setupFn(sim.karts[0].state, sim.karts[1].state);
    const log = { kartHits: 0, respawns: 0, reverse: 0, passed: false, maxProgress: 0 };
    let travelled = 0;
    let prev = sim.karts[0].respawn.s;
    const startS = prev;
    for (let i = 0; i < seconds * 60; i++) {
      sim.step();
      const k = sim.karts[0];
      travelled += arcDelta(L, prev, k.respawn.s);
      prev = k.respawn.s;
      log.kartHits += k.state.hitKart ? 1 : 0;
      log.respawns += k.respawn.respawned ? 1 : 0;
      log.reverse += k.driver.debug.mode === 'reverse' ? 1 : 0;
    }
    return { ...log, travelled, startS };
  };

  it('kart parado no meio da reta: passa por ele sem encostar', () => {
    const r = scenario((a, b) => {
      place(a, 1150, 0);
      place(b, 40, 0);
    }, 12);
    expect(r.kartHits).toBe(0);
    expect(r.respawns).toBe(0);
    expect(r.travelled).toBeGreaterThan(200); // passou do kart parado e seguiu
  });

  it.each([
    ['de frente para o rail', 5.2, Math.PI / 2],
    ['de costas para a pista', 0, Math.PI],
    ['atravessado na grama', 9, 1.2],
  ])('preso/virado (%s): volta para a pista sozinho, sem respawn', (_name, lateral, turn) => {
    const r = scenario((a, b) => {
      place(a, 300, lateral, turn, lateral > 6 ? 4 : 0);
      place(b, 700, 0);
    }, 15);
    expect(r.respawns).toBe(0);
    expect(r.travelled).toBeGreaterThan(150);
  });

  it('a IA ve o kart do jogador a frente: o desvio lateral anda para o lado oposto', () => {
    const sim = createRaceSim({
      query,
      layout,
      entries: [{ type: 'sport', slot: 1, ai: AI_PROFILES[1] }, { type: 'sedan', slot: 0 }],
    });
    place(sim.karts[0].state, 1150, 0, 0, 20);
    place(sim.karts[1].state, 1180, 0.5); // 30 m a frente, um pouco a esquerda: desvia para a direita
    const offsets = [];
    for (let i = 0; i < 90; i++) {
      sim.step();
      offsets.push(sim.karts[0].respawn.offset);
    }
    expect(Math.min(...offsets)).toBeLessThan(-1.5);
  });
});
