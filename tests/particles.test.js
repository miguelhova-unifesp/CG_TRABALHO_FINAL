import { Object3D, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { PARTICLES } from '../src/config/tuning.js';
import { createParticles } from '../src/render/particles.js';
import { createKartState } from '../src/physics/kartState.js';

/** Modelo minimo com os nos que o emissor usa (o real precisa de DOM para as texturas). */
function fakeKart() {
  const state = createKartState({ type: 'sport', x: 0, z: 0, heading: 0.3 });
  state.velocity.set(2, 0, 20);
  const nodes = { wheelRL: new Object3D(), wheelRR: new Object3D(), exhaust: new Object3D() };
  nodes.wheelRL.position.set(0.8, 0.3, -1.05);
  nodes.wheelRR.position.set(-0.8, 0.3, -1.05);
  nodes.exhaust.position.set(0.4, 0.3, -1.5);
  const root = new Object3D();
  root.rotation.y = 0.3;
  return { state, model: { root, nodes } };
}

const alive = (p) => {
  const a = p.geometry.attributes.aAlpha;
  let n = 0;
  for (let i = 0; i < a.count; i++) if (a.array[i] > 0) n++;
  return n;
};

describe('particulas do miniturbo', () => {
  const setup = () => {
    const scene = new Scene();
    const particles = createParticles(scene);
    return { scene, particles, points: scene.getObjectByName('miniturboParticles') };
  };

  it('sem drift carregado nem boost nao emite nada', () => {
    const { particles, points } = setup();
    const kart = fakeKart();
    for (let i = 0; i < 30; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBe(0);
  });

  it('faiscas so com drift e carga nivel >= 1; a cor e a do nivel', () => {
    const { particles, points } = setup();
    const kart = fakeKart();
    kart.state.drifting = true;
    kart.state.miniturboLevel = 0;
    for (let i = 0; i < 30; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBe(0);
    kart.state.miniturboLevel = 2;
    for (let i = 0; i < 30; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBeGreaterThan(10);
    const c = points.geometry.attributes.aColor.array;
    const hex = PARTICLES.levelColors[1];
    const i = [...points.geometry.attributes.aAlpha.array].findIndex((a) => a > 0);
    expect(c[i * 3]).toBeCloseTo(((hex >> 16) & 255) / 255, 5);
    expect(c[i * 3 + 2]).toBeCloseTo((hex & 255) / 255, 5);
  });

  it('chama so durante o boost e as particulas morrem sozinhas', () => {
    const { particles, points } = setup();
    const kart = fakeKart();
    kart.state.boostTime = 0.5;
    kart.state.boostLevel = 3;
    for (let i = 0; i < 20; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBeGreaterThan(10);
    kart.state.boostTime = 0;
    for (let i = 0; i < 60; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBe(0);
  });

  it('o pool tem tamanho fixo (ring buffer) e nada fica NaN', () => {
    const { particles, points } = setup();
    const kart = fakeKart();
    kart.state.drifting = true;
    kart.state.miniturboLevel = 3;
    kart.state.boostTime = 1;
    kart.state.boostLevel = 3;
    for (let i = 0; i < 600; i++) particles.update([kart], 0.05);
    expect(points.geometry.attributes.position.count).toBe(PARTICLES.capacity);
    for (const name of ['position', 'aSize', 'aAlpha', 'aColor']) {
      expect(Array.from(points.geometry.attributes[name].array).every(Number.isFinite)).toBe(true);
    }
  });

  it('clear() apaga tudo (reiniciar a corrida) e dispose() tira da cena', () => {
    const { scene, particles, points } = setup();
    const kart = fakeKart();
    kart.state.boostTime = 1;
    kart.state.boostLevel = 1;
    for (let i = 0; i < 10; i++) particles.update([kart], 1 / 60);
    expect(alive(points)).toBeGreaterThan(0);
    particles.clear();
    expect(alive(points)).toBe(0);
    particles.dispose();
    expect(scene.getObjectByName('miniturboParticles')).toBeUndefined();
  });
});
