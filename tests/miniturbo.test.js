import { describe, expect, it } from 'vitest';
import { DRIFT, DT, KART_TYPES, MINITURBO } from '../src/config/tuning.js';
import { collideKarts } from '../src/physics/collisions.js';
import { stepKart } from '../src/physics/kartPhysics.js';
import { createKartState, resetKartState } from '../src/physics/kartState.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples, samplePose } from '../src/track/trackGeometry.js';
import { createTrackQuery } from '../src/track/trackQuery.js';

const asphalt = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: true, index: 0 }) };
const grass = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: false, index: 0 }) };
const input = (throttle, steer, drift, brake = 0) => ({ throttle, brake, steer, drift });

function atSpeed(type = 'sport', steps = 300) {
  const s = createKartState({ type, x: 0, z: 0, heading: 0 });
  for (let i = 0; i < steps; i++) stepKart(s, input(1, 0, false), asphalt);
  return s;
}
function steps(s, inp, n, surface = asphalt) {
  for (let i = 0; i < n; i++) stepKart(s, inp, surface);
  return s;
}
/** Quantos passos de drift (steer para a direita) ate o nivel pedido. */
function stepsToLevel(type, level) {
  const s = atSpeed(type);
  let n = 0;
  while (s.miniturboLevel < level && n < 2000) {
    stepKart(s, input(1, 1, true), asphalt);
    n++;
  }
  return n * DT;
}

describe('carga do miniturbo', () => {
  it('so carrega durante o drift; sem o botao fica em 0', () => {
    const s = atSpeed();
    steps(s, input(1, 1, false), 120);
    expect(s.miniturboCharge).toBe(0);
    expect(s.miniturboLevel).toBe(0);
    steps(s, input(1, 1, true), 30);
    expect(s.miniturboCharge).toBeGreaterThan(0);
  });

  it('a carga cresce com o tempo e passa pelos 3 niveis em ordem (sport ~0.8 s / 1.7 s / 2.8 s)', () => {
    const t = [1, 2, 3].map((l) => stepsToLevel('sport', l));
    expect(t[0]).toBeGreaterThan(0.5);
    expect(t[0]).toBeLessThan(1.2);
    expect(t[1]).toBeGreaterThan(t[0] + 0.4);
    expect(t[1]).toBeLessThan(2.4);
    expect(t[2]).toBeGreaterThan(t[1] + 0.4);
    expect(t[2]).toBeLessThan(3.8);
  });

  it('o nivel vem dos limiares de MINITURBO.thresholds e para no 3', () => {
    const s = atSpeed();
    for (let i = 0; i < 600; i++) {
      stepKart(s, input(1, 1, true), asphalt);
      const expected = MINITURBO.thresholds.filter((th) => s.miniturboCharge >= th).length;
      expect(s.miniturboLevel).toBe(expected);
    }
    expect(s.miniturboLevel).toBe(3);
  });

  it('proporcional a deriva: o drift mais aberto (contra-esterco) carrega mais devagar', () => {
    const charge = (steer) => {
      const s = steps(atSpeed(), input(1, 1, true), 20);
      steps(s, input(1, steer, true), 120);
      return s.miniturboCharge;
    };
    expect(charge(1)).toBeGreaterThan(charge(-1));
  });

  it('o sedan (menos deriva) carrega mais devagar que o sport', () => {
    expect(stepsToLevel('sedan', 1)).toBeGreaterThan(stepsToLevel('sport', 1));
  });
});

describe('boost ao soltar', () => {
  it('soltar com carga dispara o boost do nivel, so naquele passo, e zera a carga', () => {
    for (const level of [1, 2, 3]) {
      const s = atSpeed();
      while (s.miniturboLevel < level) stepKart(s, input(1, 1, true), asphalt);
      stepKart(s, input(1, 1, true), asphalt);
      expect(s.boostStarted).toBe(0);
      stepKart(s, input(1, 0, false), asphalt); // soltou
      expect(s.boostStarted).toBe(level);
      expect(s.driftEnded).toBe(true);
      expect(s.boostLevel).toBe(level);
      expect(s.miniturboCharge).toBe(0);
      expect(s.miniturboLevel).toBe(0);
      stepKart(s, input(1, 0, false), asphalt);
      expect(s.boostStarted).toBe(0);
      expect(s.driftEnded).toBe(false);
    }
  });

  it('soltar sem carga (nivel 0) nao da boost, mas conta como fim de drift', () => {
    const s = steps(atSpeed(), input(1, 1, true), 10);
    expect(s.miniturboLevel).toBe(0);
    stepKart(s, input(1, 1, false), asphalt);
    expect(s.driftEnded).toBe(true);
    expect(s.boostStarted).toBe(0);
    expect(s.boostTime).toBe(0);
  });

  it('o boost acelera alem de maxSpeed, mais forte e mais longo nos niveis altos', () => {
    const top = (level) => {
      const s = atSpeed();
      while (s.miniturboLevel < level) stepKart(s, input(1, 1, true), asphalt);
      stepKart(s, input(1, 0, false), asphalt);
      let max = 0;
      let n = 0;
      while (s.boostTime > 0 && n < 600) {
        stepKart(s, input(1, 0, false), asphalt);
        max = Math.max(max, s.forwardSpeed);
        n++;
      }
      return { max, time: n * DT };
    };
    const base = atSpeed().forwardSpeed;
    const [a, b, c] = [1, 2, 3].map(top);
    expect(a.max).toBeGreaterThan(base + 1);
    expect(b.max).toBeGreaterThan(a.max);
    expect(c.max).toBeGreaterThan(b.max);
    expect(c.max).toBeLessThanOrEqual(KART_TYPES.sport.maxSpeed + MINITURBO.speedBonus[2] + 1e-9);
    expect(a.time).toBeCloseTo(MINITURBO.duration[0], 1);
    expect(c.time).toBeCloseTo(MINITURBO.duration[2], 1);
  });

  it('o boost empurra mesmo sem acelerar e termina sozinho (a velocidade volta ao normal)', () => {
    const s = atSpeed();
    while (s.miniturboLevel < 2) stepKart(s, input(1, 1, true), asphalt);
    const v0 = s.forwardSpeed;
    stepKart(s, input(0, 0, false), asphalt);
    steps(s, input(0, 0, false), 20);
    expect(s.forwardSpeed).toBeGreaterThan(v0 - 1); // sem acelerar, sem perder: o boost segura
    steps(s, input(1, 0, false), 240);
    expect(s.boostTime).toBe(0);
    expect(s.boostLevel).toBe(0);
    expect(s.forwardSpeed).toBeLessThan(KART_TYPES.sport.maxSpeed);
  });

  it('um boost fraco nao substitui um forte em andamento', () => {
    const s = atSpeed();
    while (s.miniturboLevel < 3) stepKart(s, input(1, 1, true), asphalt);
    stepKart(s, input(1, 0, false), asphalt);
    expect(s.boostLevel).toBe(3);
    steps(s, input(1, 0, false), 5);
    // novo drift curto ate o nivel 1 e solta: nao rebaixa
    steps(s, input(1, 0, false), 0);
    s.driftLatch = false;
    while (s.miniturboLevel < 1) stepKart(s, input(1, 1, true), asphalt);
    stepKart(s, input(1, 0, false), asphalt);
    if (s.boostTime > 0) expect(s.boostLevel).toBe(3);
  });
});

describe('cancelamentos', () => {
  const charged = () => {
    const s = atSpeed();
    while (s.miniturboLevel < 2) stepKart(s, input(1, 1, true), asphalt);
    return s;
  };

  it('frear no drift: cancela, sem boost', () => {
    const s = charged();
    stepKart(s, input(0, 1, true, 1), asphalt);
    expect(s.driftEnded).toBe(true);
    expect(s.boostStarted).toBe(0);
    expect(s.boostTime).toBe(0);
    expect(s.miniturboCharge).toBe(0);
  });

  it('sair do asfalto: cancela, sem boost', () => {
    const s = charged();
    stepKart(s, input(1, 1, true), grass);
    expect(s.driftEnded).toBe(true);
    expect(s.boostTime).toBe(0);
    expect(s.miniturboCharge).toBe(0);
  });

  it('cair abaixo de exitSpeed: cancela', () => {
    const s = charged();
    for (let i = 0; i < 3000 && s.drifting; i++) stepKart(s, input(0, 1, true), asphalt);
    expect(s.drifting).toBe(false);
    expect(s.forwardSpeed).toBeLessThan(DRIFT.exitSpeed);
    expect(s.boostTime).toBe(0);
    expect(s.miniturboCharge).toBe(0);
  });

  it('soltar o botao E frear no mesmo passo: cancela (frear vence)', () => {
    const s = charged();
    stepKart(s, input(0, 0, false, 1), asphalt);
    expect(s.boostStarted).toBe(0);
  });

  it('bater no rail zera a carga (e o drift continua a carregar do zero)', () => {
    const samples = buildTrackSamples(FINAL_TRACK);
    const query = createTrackQuery(samples);
    const p = samplePose(samples, 40, 3.5);
    const s = createKartState({ type: 'sport', x: p.x, z: p.z, heading: p.heading });
    for (let i = 0; i < 300; i++) stepKart(s, input(1, 0, false), query);
    // drift para a esquerda empurra contra o rail esquerdo
    s.miniturboCharge = 30;
    s.miniturboLevel = 2;
    resetFlags(s);
    let hit = false;
    for (let i = 0; i < 200 && !hit; i++) {
      stepKart(s, input(1, -1, true), query);
      hit = s.hitWall;
    }
    expect(hit).toBe(true);
    expect(s.miniturboLevel).toBeLessThan(2);
    expect(s.miniturboCharge).toBeLessThan(30);
  });

  it('bater em outro kart zera a carga dos dois', () => {
    const a = charged();
    const b = createKartState({ type: 'sedan', x: a.position.x + 1.5, z: a.position.z + 3, heading: Math.PI });
    b.velocity.set(0, 0, -20);
    b.miniturboCharge = 12;
    b.miniturboLevel = 1;
    a.position.set(0, 0, 0);
    b.position.set(0, 0, 3);
    a.velocity.set(0, 0, 25);
    collideKarts([a, b]);
    expect(a.hitKart).toBe(true);
    expect(a.miniturboCharge).toBe(0);
    expect(b.miniturboCharge).toBe(0);
    expect(b.miniturboLevel).toBe(0);
  });

  it('reset do kart limpa carga e boost', () => {
    const s = charged();
    stepKart(s, input(1, 0, false), asphalt);
    resetKartState(s, 0, 0, 0);
    expect(s.miniturboCharge).toBe(0);
    expect(s.miniturboLevel).toBe(0);
    expect(s.boostTime).toBe(0);
    expect(s.boostLevel).toBe(0);
  });
});

function resetFlags(s) {
  s.hitWall = false;
}

describe('o miniturbo nao muda o drift', () => {
  it('ate soltar, a trajetoria do drift e identica com ou sem carga (ela nao realimenta a fisica)', () => {
    const a = steps(atSpeed(), input(1, 1, true), 200);
    const b = atSpeed();
    for (let i = 0; i < 200; i++) {
      stepKart(b, input(1, 1, true), asphalt);
      b.miniturboCharge = 0; // apagando a carga a cada passo
      b.miniturboLevel = 0;
    }
    expect(b.position.x).toBe(a.position.x);
    expect(b.position.z).toBe(a.position.z);
    expect(b.heading).toBe(a.heading);
  });

  it('determinismo: mesma sequencia (com drifts e boosts) = mesmo estado', () => {
    const run = () => {
      const s = atSpeed();
      for (let k = 0; k < 6; k++) {
        steps(s, input(1, k % 2 ? -1 : 1, true), 90 + k * 20);
        steps(s, input(1, 0, false), 80);
      }
      return s;
    };
    expect(run()).toEqual(run());
  });
});
