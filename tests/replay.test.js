import { describe, expect, it } from 'vitest';
import { DT } from '../src/config/tuning.js';
import { createKartState } from '../src/physics/kartState.js';
import { createReplayBuffer } from '../src/race/replay.js';

/** Karts de mentira que andam em linha reta e giram: x = 10 i, heading = 0.1 i (sem wrap). */
function fakeKarts(n = 2) {
  return Array.from({ length: n }, (_, k) => createKartState({ type: 'sport', x: 0, z: k * 5, heading: 0 }));
}
function drive(karts, i) {
  karts.forEach((s, k) => {
    s.position.set(10 * i + k, 0, 5 * k);
    s.heading = 0.1 * i;
    s.steerAngle = 0.01 * i;
    s.velocity.set(1, 0, 20);
    s.forwardSpeed = 20;
    s.driftAmount = 0.5;
    s.drifting = i % 2 === 0;
    s.miniturboLevel = i % 4;
    s.boostTime = 0.5;
    s.boostLevel = 2;
  });
}

describe('replay: buffer circular de snapshots', () => {
  it('capacidade = seconds x 60 quadros; grava 1 por passo e nunca passa disso', () => {
    const buf = createReplayBuffer({ karts: 2, seconds: 1 });
    expect(buf.capacity).toBe(60);
    const karts = fakeKarts();
    for (let i = 0; i < 25; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    expect(buf.length).toBe(25);
    expect(buf.duration).toBeCloseTo(24 * DT, 9);
    for (let i = 25; i < 500; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    expect(buf.length).toBe(60);
    expect(buf.duration).toBeCloseTo(59 * DT, 9);
  });

  it('guarda so os ULTIMOS quadros: o 1o quadro reproduzido e o mais antigo ainda no buffer', () => {
    const buf = createReplayBuffer({ karts: 2, seconds: 1 });
    const karts = fakeKarts();
    for (let i = 0; i < 200; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    buf.sample(0);
    expect(buf.states[0].position.x).toBeCloseTo(10 * (200 - 60), 3); // quadro 140
    buf.sample(buf.duration);
    expect(buf.states[0].position.x).toBeCloseTo(10 * 199, 3);
    expect(buf.states[1].position.x).toBeCloseTo(10 * 199 + 1, 3);
    expect(buf.states[1].position.z).toBeCloseTo(5, 6);
  });

  it('interpola entre quadros (posicao, heading sem wrap, esterco, velocidade)', () => {
    const buf = createReplayBuffer({ karts: 1, seconds: 1 });
    const karts = fakeKarts(1);
    for (let i = 0; i < 10; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    buf.sample(3.5 * DT);
    const s = buf.states[0];
    expect(s.position.x).toBeCloseTo(35, 3);
    expect(s.heading).toBeCloseTo(0.35, 5);
    expect(s.steerAngle).toBeCloseTo(0.035, 5);
    expect(s.velocity.z).toBeCloseTo(20, 4);
    expect(s.prevPosition.x).toBe(s.position.x); // visual: sem segunda interpolacao
    expect(s.prevHeading).toBe(s.heading);
  });

  it('campos inteiros/booleanos vem do quadro mais proximo; fora do intervalo, limita nas pontas', () => {
    const buf = createReplayBuffer({ karts: 1, seconds: 1 });
    const karts = fakeKarts(1);
    for (let i = 0; i < 10; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    buf.sample(4 * DT);
    expect(buf.states[0].drifting).toBe(true); // quadro 4 (par)
    expect(buf.states[0].miniturboLevel).toBe(0);
    buf.sample(5 * DT);
    expect(buf.states[0].drifting).toBe(false);
    expect(buf.states[0].miniturboLevel).toBe(1);
    expect(buf.states[0].boostLevel).toBe(2);
    buf.sample(-5);
    expect(buf.states[0].position.x).toBeCloseTo(0, 6);
    buf.sample(99);
    expect(buf.states[0].position.x).toBeCloseTo(90, 3);
  });

  it('vazio: sample devolve false; clear() esvazia (reiniciar a corrida)', () => {
    const buf = createReplayBuffer({ karts: 2, seconds: 1 });
    expect(buf.sample(0)).toBe(false);
    const karts = fakeKarts();
    drive(karts, 3);
    buf.record(karts);
    expect(buf.sample(0)).toBe(true);
    buf.clear();
    expect(buf.length).toBe(0);
    expect(buf.duration).toBe(0);
    expect(buf.sample(0)).toBe(false);
  });

  it('~10 s a 60 Hz de 4 karts cabem num buffer pequeno e fixo (sem crescer)', () => {
    const buf = createReplayBuffer({ karts: 4 });
    expect(buf.capacity).toBe(600);
    const karts = fakeKarts(4);
    for (let i = 0; i < 5000; i++) {
      drive(karts, i);
      buf.record(karts);
    }
    expect(buf.length).toBe(600);
    expect(buf.duration).toBeCloseTo(599 * DT, 6);
  });

  it('nao altera o estado real dos karts (so le)', () => {
    const buf = createReplayBuffer({ karts: 2, seconds: 1 });
    const karts = fakeKarts();
    drive(karts, 7);
    const before = JSON.stringify(karts);
    buf.record(karts);
    buf.sample(0);
    expect(JSON.stringify(karts)).toBe(before);
  });
});
