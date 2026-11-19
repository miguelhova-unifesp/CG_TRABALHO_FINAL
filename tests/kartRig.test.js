import { describe, expect, it } from 'vitest';
import { KART_ANIM, KART_RIG, KART_TYPES } from '../src/config/tuning.js';
import { getKartGeometries } from '../src/kart/kartModel.js';
import { createRig, handPosition, shoulderPosition, steeringWheelSpin } from '../src/kart/kartRig.js';
import { KART_SHAPES } from '../src/kart/kartShapes.js';

const TYPES = Object.keys(KART_TYPES);
const hand = (rig, side, spin) => handPosition(rig, side, spin, { x: 0, y: 0, z: 0 });
const shoulder = (rig, side) => shoulderPosition(rig, side, { x: 0, y: 0, z: 0 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Altura maxima da carcaca perto de z (m): o "topo" que o volante precisa superar para aparecer. */
function bodyTopAt(type, z, window = 0.12) {
  const pos = getKartGeometries(type).body.attributes.position;
  let top = 0;
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i) - z) < window) top = Math.max(top, pos.getY(i));
  return top;
}

describe('volante e maos: geometria', () => {
  it.each(TYPES)('%s: as maos ficam sempre no aro (distancia ao cubo = raio) para qualquer giro', (type) => {
    const rig = createRig(type);
    for (const spin of [-1.6, -0.7, 0, 0.4, 1.2, 2.5]) {
      for (const side of [1, -1]) {
        const h = hand(rig, side, spin);
        expect(dist(h, rig.hub)).toBeCloseTo(KART_RIG.rimRadius, 9);
      }
    }
  });

  it('com o volante reto as maos sao simetricas (espelho em x) e "10 e 2" (acima do cubo)', () => {
    const rig = createRig('sport');
    const l = hand(rig, 1, 0);
    const r = hand(rig, -1, 0);
    expect(l.x).toBeCloseTo(-r.x, 9);
    expect(l.y).toBeCloseTo(r.y, 9);
    expect(l.z).toBeCloseTo(r.z, 9);
    expect(l.y).toBeGreaterThan(rig.hub.y);
    expect(l.x).toBeGreaterThan(0); // mao esquerda no +X
  });

  it('virar a esquerda (esterco +) gira o volante no sentido anti-horario do piloto: mao esquerda desce, direita sobe', () => {
    const rig = createRig('sedan');
    const spin = steeringWheelSpin(0.4, KART_ANIM.steeringRatio);
    expect(spin).toBeLessThan(0);
    expect(hand(rig, 1, spin).y).toBeLessThan(hand(rig, 1, 0).y);
    expect(hand(rig, -1, spin).y).toBeGreaterThan(hand(rig, -1, 0).y);
    // virar a direita faz o contrario
    const right = steeringWheelSpin(-0.4, KART_ANIM.steeringRatio);
    expect(hand(rig, 1, right).y).toBeGreaterThan(hand(rig, 1, 0).y);
  });

  it('giro de volante = esterco visual x relacao; esterco maximo da ~80 graus de volante (nao da voltas)', () => {
    expect(steeringWheelSpin(0, 3)).toBeCloseTo(0, 12);
    expect(steeringWheelSpin(0.2, KART_ANIM.steeringRatio)).toBeCloseTo(-0.2 * KART_ANIM.steeringRatio, 12);
    const maxSpin = Math.abs(steeringWheelSpin(0.45, KART_ANIM.steeringRatio));
    expect(maxSpin).toBeGreaterThan(1.0);
    expect(maxSpin).toBeLessThan(1.8);
  });

  it.each(TYPES)('%s: o comprimento do braco (ombro -> mao) fica razoavel em todo o curso do volante', (type) => {
    const rig = createRig(type);
    for (const spin of [-1.5, -0.75, 0, 0.75, 1.5]) {
      for (const side of [1, -1]) {
        const len = dist(shoulder(rig, side), hand(rig, side, spin));
        expect(len).toBeGreaterThan(0.25);
        expect(len).toBeLessThan(0.8);
      }
    }
  });

  it('ombros sao espelho um do outro, na altura do banco + shoulderUp', () => {
    const rig = createRig('gol');
    const l = shoulder(rig, 1);
    const r = shoulder(rig, -1);
    expect(l.x).toBe(-r.x);
    expect(l.y).toBe(KART_SHAPES.gol.seat.y + KART_RIG.shoulderUp);
    expect(l.z).toBe(KART_SHAPES.gol.seat.z);
  });
});

describe('pecas novas: ficam onde aparecem, nos 4 tipos', () => {
  it.each(TYPES)('%s: o cubo do volante fica acima do topo da carcaca (o volante nao fica enterrado)', (type) => {
    const rig = createRig(type);
    const top = bodyTopAt(type, rig.hub.z);
    expect(rig.hub.y - KART_RIG.rimRadius * Math.cos(rig.tilt)).toBeGreaterThan(top);
  });

  it.each(TYPES)('%s: o volante esta dentro da cabine (entre o para-brisa e o teto) e na frente do piloto', (type) => {
    const rig = createRig(type);
    const cabin = getKartGeometries(type).cabin;
    cabin.computeBoundingBox();
    expect(rig.hub.z).toBeGreaterThan(cabin.boundingBox.min.z);
    expect(rig.hub.z).toBeLessThan(cabin.boundingBox.max.z);
    expect(rig.hub.y + KART_RIG.rimRadius).toBeLessThan(cabin.boundingBox.max.y);
    expect(rig.hub.z).toBeGreaterThan(KART_SHAPES[type].seat.z);
  });

  it.each(TYPES)('%s: os suportes do aerofolio tocam o topo da traseira (nao flutua nem atravessa)', (type) => {
    const { wing } = KART_SHAPES[type];
    const postBottom = wing.y - 0.22;
    const top = bodyTopAt(type, wing.z, 0.2);
    expect(postBottom).toBeGreaterThan(top - 0.14);
    expect(postBottom).toBeLessThan(top + 0.06);
    // e fica na traseira, dentro do comprimento da carcaca
    const box = getKartGeometries(type).body.boundingBox;
    expect(wing.z).toBeGreaterThan(box.min.z);
    expect(wing.z).toBeLessThan(box.min.z + 0.4);
  });

  it.each(TYPES)('%s: a geometria do aerofolio cabe na largura da carcaca', (type) => {
    const g = getKartGeometries(type).wing;
    g.computeBoundingBox();
    expect(g.boundingBox.max.x).toBeLessThanOrEqual(KART_SHAPES[type].bodyWidth / 2 + 0.05);
    expect(g.boundingBox.min.x).toBeGreaterThanOrEqual(-KART_SHAPES[type].bodyWidth / 2 - 0.05);
  });

  it.each(TYPES)('%s: o escapamento fica na traseira, ao lado da placa, na altura da carcaca', (type) => {
    const { exhaust, plateY } = KART_SHAPES[type];
    expect(Math.abs(exhaust.x)).toBeGreaterThan(0.25); // nao encosta na placa (centro)
    expect(Math.abs(exhaust.x)).toBeLessThan(KART_SHAPES[type].bodyWidth / 2);
    expect(exhaust.y).toBeGreaterThan(0.2);
    expect(exhaust.y).toBeLessThan(plateY + 0.2);
  });
});
