import { describe, expect, it } from 'vitest';
import { DRIFT, KART_TYPES, STEERING } from '../src/config/tuning.js';
import { getKartGeometries } from '../src/kart/kartModel.js';
import { KART_SHAPES } from '../src/kart/kartShapes.js';
import { stepKart } from '../src/physics/kartPhysics.js';
import { createKartState } from '../src/physics/kartState.js';

const TYPES = Object.keys(KART_TYPES);
const asphalt = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: true, index: 0 }) };
const input = (throttle, steer, drift, brake = 0) => ({ throttle, brake, steer, drift });

function atSpeed(type, steps = 300) {
  const s = createKartState({ type, x: 0, z: 0, heading: 0 });
  for (let i = 0; i < steps; i++) stepKart(s, input(1, 0, false), asphalt);
  return s;
}
function slip(s) {
  const vL = s.velocity.x * Math.cos(s.heading) - s.velocity.z * Math.sin(s.heading);
  return Math.abs(Math.atan2(vL, s.forwardSpeed));
}
/** Tempo (s) de drift para chegar ao nivel de miniturbo, steer para dentro. */
function timeToLevel(type, level) {
  const s = atSpeed(type);
  let n = 0;
  while (s.miniturboLevel < level && n < 3000) {
    stepKart(s, input(1, 1, true), asphalt);
    n++;
  }
  return n / 60;
}
function topSpeed(type) {
  return atSpeed(type, 1800).forwardSpeed;
}
function timeTo20(type) {
  const s = createKartState({ type, x: 0, z: 0, heading: 0 });
  let n = 0;
  while (s.forwardSpeed < 20 && n < 3000) {
    stepKart(s, input(1, 0, false), asphalt);
    n++;
  }
  return n / 60;
}

describe('os 4 tipos: dados', () => {
  it('sao sport, sedan, gol e ford, cada um com forma, 3 parametros, capsula e bloco de drift', () => {
    expect(TYPES).toEqual(['sport', 'sedan', 'gol', 'ford']);
    expect(Object.keys(KART_SHAPES).sort()).toEqual([...TYPES].sort());
    for (const type of TYPES) {
      const k = KART_TYPES[type];
      for (const key of ['maxSpeed', 'engineAccel', 'lateralGrip', 'wheelBase', 'collisionRadius', 'collisionHalfSpan']) {
        expect(k[key], `${type}.${key}`).toBeGreaterThan(0);
      }
      expect(Object.keys(k.drift).sort()).toEqual(['chargeRate', 'gripScale', 'minSpeedScale', 'retentionScale', 'steerScale']);
      for (const v of Object.values(k.drift)) expect(v).toBeGreaterThan(0);
    }
  });

  it('sport e sedan mantem os multiplicadores de drift em 1 (fisica de antes dos novos tipos)', () => {
    for (const type of ['sport', 'sedan']) {
      expect(Object.values(KART_TYPES[type].drift).every((v) => v === 1)).toBe(true);
    }
  });

  it('os tipos sao diferentes entre si nos 3 parametros e no drift', () => {
    const sig = (t) => JSON.stringify([KART_TYPES[t].maxSpeed, KART_TYPES[t].engineAccel, KART_TYPES[t].lateralGrip]);
    expect(new Set(TYPES.map(sig)).size).toBe(4);
    const sigDrift = (t) => JSON.stringify(KART_TYPES[t].drift);
    expect(new Set(TYPES.map(sigDrift)).size).toBeGreaterThanOrEqual(3);
  });
});

describe('os 4 tipos: modelo', () => {
  it.each(TYPES)('%s: a capsula de colisao cobre a carcaca e as rodas', (type) => {
    const k = KART_TYPES[type];
    const box = getKartGeometries(type).body.boundingBox;
    const shape = KART_SHAPES[type];
    const length = box.max.z - box.min.z;
    const width = shape.bodyWidth + 2 * (shape.wheelWidth - 0.02);
    expect(2 * (k.collisionHalfSpan + k.collisionRadius)).toBeGreaterThanOrEqual(length - 0.35);
    expect(2 * (k.collisionHalfSpan + k.collisionRadius)).toBeLessThanOrEqual(length + 0.45);
    expect(2 * k.collisionRadius).toBeGreaterThanOrEqual(width - 0.15);
  });

  it.each(TYPES)('%s: rodas dentro do comprimento da carcaca e piloto dentro da cabine', (type) => {
    const shape = KART_SHAPES[type];
    const g = getKartGeometries(type);
    const half = KART_TYPES[type].wheelBase / 2;
    expect(half + shape.wheelRadius).toBeLessThan(g.body.boundingBox.max.z);
    expect(-half - shape.wheelRadius).toBeGreaterThan(g.body.boundingBox.min.z);
    // a cabeca + capacete ficam abaixo do teto da cabine (o capacete nao fura o vidro)
    g.cabin.computeBoundingBox();
    const headTop = shape.seat.y + 0.4 + 0.09 + 0.04 + 0.14;
    expect(headTop).toBeLessThanOrEqual(g.cabin.boundingBox.max.y);
    expect(shape.seat.z).toBeGreaterThan(g.cabin.boundingBox.min.z);
    expect(shape.seat.z).toBeLessThan(g.cabin.boundingBox.max.z);
  });

  it('silhuetas diferentes: comprimento e altura da carcaca nao se repetem', () => {
    const dims = TYPES.map((t) => {
      const b = getKartGeometries(t).body.boundingBox;
      return `${(b.max.z - b.min.z).toFixed(1)}x${b.max.y.toFixed(2)}`;
    });
    expect(new Set(dims).size).toBe(4);
  });

  it('gol: traseira quase vertical; ford: picape com cacamba mais baixa que a cabine', () => {
    const rear = (type) => {
      const pts = [];
      const body = getKartGeometries(type).body.attributes.position;
      const zMin = getKartGeometries(type).body.boundingBox.min.z;
      for (let i = 0; i < body.count; i++) if (body.getZ(i) < zMin + 0.12) pts.push(body.getY(i));
      return Math.max(...pts) - Math.min(...pts); // altura da face traseira
    };
    expect(rear('gol')).toBeGreaterThan(0.55); // traseira alta e reta
    expect(rear('gol')).toBeGreaterThan(rear('sport') + 0.2);
    expect(rear('ford')).toBeLessThan(rear('gol')); // cacamba baixa
    const f = getKartGeometries('ford');
    f.cabin.computeBoundingBox();
    expect(f.body.boundingBox.max.y).toBeGreaterThan(0.8); // capo alto...
    expect(f.cabin.boundingBox.min.z).toBeGreaterThan(-0.45); // ...cabine recuada curta, cacamba atras
  });
});

describe('os 4 tipos: os 3 parametros na pratica', () => {
  it('velocidade final: ford > sport > sedan > gol', () => {
    const v = Object.fromEntries(TYPES.map((t) => [t, topSpeed(t)]));
    expect(v.ford).toBeGreaterThan(v.sport);
    expect(v.sport).toBeGreaterThan(v.sedan);
    expect(v.sedan).toBeGreaterThan(v.gol);
  });

  it('aceleracao: sport mais rapido; ford (picape pesada) o mais lento para chegar a 20 m/s', () => {
    const t = Object.fromEntries(TYPES.map((x) => [x, timeTo20(x)]));
    expect(t.sport).toBeLessThan(t.gol);
    expect(t.sport).toBeLessThan(t.sedan);
    expect(t.ford).toBeGreaterThan(t.sedan);
  });

  it.each(TYPES)('%s: andar em reta e determinista e as 4 fisicas ficam finitas', (type) => {
    const a = atSpeed(type, 600);
    const b = atSpeed(type, 600);
    expect(a).toEqual(b);
    expect(Number.isFinite(a.forwardSpeed)).toBe(true);
  });
});

describe('os 4 tipos: drift diferente', () => {
  it.each(TYPES)('%s: entra no drift, derrapa bem mais que a curva normal e quase nao perde velocidade', (type) => {
    const normal = atSpeed(type);
    for (let i = 0; i < 180; i++) stepKart(normal, input(1, 1, false), asphalt);
    const d = atSpeed(type);
    const v0 = d.velocity.length();
    for (let i = 0; i < 180; i++) stepKart(d, input(1, 1, true), asphalt);
    expect(d.drifting).toBe(true);
    expect(slip(d)).toBeGreaterThan(3 * slip(normal));
    expect(d.velocity.length()).toBeGreaterThan(0.95 * v0);
  });

  it('a velocidade nunca aumenta por causa do drift (sem acelerar), em nenhum tipo', () => {
    for (const type of TYPES) {
      const s = atSpeed(type);
      for (let i = 0; i < 30; i++) stepKart(s, input(1, 1, true), asphalt);
      let v = s.velocity.length();
      for (let i = 0; i < 120; i++) {
        stepKart(s, input(0, 1, true), asphalt);
        expect(s.velocity.length()).toBeLessThanOrEqual(v + 1e-9);
        v = s.velocity.length();
      }
    }
  });

  it('gol entra no drift a menos velocidade que os outros (e ford so mais rapido)', () => {
    const minEntry = (type) => {
      for (let v = 2; v < 20; v += 0.25) {
        const k = createKartState({ type, x: 0, z: 0, heading: 0 });
        k.velocity.set(0, 0, v);
        k.forwardSpeed = v;
        stepKart(k, input(0, 1, true), asphalt);
        if (k.drifting) return v;
      }
      return Infinity;
    };
    expect(minEntry('sport')).toBeCloseTo(DRIFT.minSpeed, 0);
    expect(minEntry('gol')).toBeLessThan(minEntry('sport') - 1);
    expect(minEntry('ford')).toBeGreaterThan(minEntry('sport'));
  });

  it('gol carrega o turbo mais rapido; ford e o mais lento e o mais estavel (menos deriva, arco mais largo)', () => {
    const t1 = Object.fromEntries(TYPES.map((t) => [t, timeToLevel(t, 1)]));
    expect(t1.gol).toBeLessThan(t1.sport);
    expect(t1.sport).toBeLessThan(t1.sedan);
    expect(t1.ford).toBeGreaterThan(t1.sedan);
    const level3 = Object.fromEntries(TYPES.map((t) => [t, timeToLevel(t, 3)]));
    expect(level3.ford).toBeLessThan(6); // ainda alcancavel num drift longo
    expect(level3.gol).toBeLessThan(level3.sport);

    const slipOf = (type) => {
      const s = atSpeed(type);
      for (let i = 0; i < 120; i++) stepKart(s, input(1, 1, true), asphalt);
      return slip(s);
    };
    expect(slipOf('ford')).toBeLessThan(slipOf('sedan'));
    expect(slipOf('ford')).toBeLessThan(slipOf('gol'));

    const radius = (type) => {
      const s = atSpeed(type);
      for (let i = 0; i < 60; i++) stepKart(s, input(1, 1, true), asphalt);
      const h0 = s.heading;
      for (let i = 0; i < 120; i++) stepKart(s, input(1, 1, true), asphalt);
      return (s.velocity.length() * 2) / Math.abs(s.heading - h0);
    };
    expect(radius('ford')).toBeGreaterThan(radius('gol'));
    expect(radius('ford')).toBeGreaterThan(radius('sport'));
  });

  it('a direcao do drift de cada tipo respeita o limite do pneu (maxSteer)', () => {
    for (const type of TYPES) {
      const s = atSpeed(type);
      for (let i = 0; i < 120; i++) {
        stepKart(s, input(1, 1, true), asphalt);
        expect(Math.abs(s.steerAngle)).toBeLessThanOrEqual(STEERING.maxSteer);
      }
    }
  });
});
