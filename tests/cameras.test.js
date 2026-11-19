import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { FIRST_PERSON, KART_TYPES, TV } from '../src/config/tuning.js';
import { createFirstPersonCamera } from '../src/render/camera.js';
import { chooseTvShot } from '../src/render/tvCamera.js';
import { KART_SHAPES } from '../src/kart/kartShapes.js';

describe('camera em 1a pessoa', () => {
  it('o olho fica no capacete do piloto e a mira aponta para a frente do nariz (todos os tipos)', () => {
    for (const type of Object.keys(KART_TYPES)) {
      const cam = createFirstPersonCamera(16 / 9);
      const root = new Object3D();
      root.position.set(10, 0, -5);
      root.rotation.y = 0.7;
      cam.update(root, type);
      const seat = KART_SHAPES[type].seat;
      const eye = cam.camera.position;
      // acima do banco, na altura da cabeca, e na posicao do banco ao longo do nariz
      expect(eye.y).toBeGreaterThan(seat.y + 0.5);
      expect(eye.y).toBeLessThan(seat.y + 0.8);
      expect(eye.x).toBeCloseTo(10 + Math.sin(0.7) * seat.z, 6);
      expect(eye.z).toBeCloseTo(-5 + Math.cos(0.7) * seat.z, 6);
      // a direcao de visao e o nariz (heading), levemente para baixo
      const dir = cam.camera.getWorldDirection(eye.clone());
      expect(dir.x).toBeCloseTo(Math.sin(0.7) * Math.cos(Math.atan(FIRST_PERSON.lookDown / FIRST_PERSON.lookAhead)), 2);
      expect(dir.z).toBeCloseTo(Math.cos(0.7) * Math.cos(Math.atan(FIRST_PERSON.lookDown / FIRST_PERSON.lookAhead)), 2);
      expect(dir.y).toBeLessThan(0);
    }
  });

  it('acompanha o kart: girar o heading gira a camera', () => {
    const cam = createFirstPersonCamera(1);
    const root = new Object3D();
    cam.update(root, 'sport');
    const a = cam.camera.getWorldDirection(cam.camera.position.clone());
    root.rotation.y = Math.PI / 2;
    cam.update(root, 'sport');
    const b = cam.camera.getWorldDirection(cam.camera.position.clone());
    expect(a.z).toBeGreaterThan(0.9);
    expect(b.x).toBeGreaterThan(0.9);
  });
});

describe('escolha da tomada da TV', () => {
  const L = 1232;
  it('perto da linha de chegada (antes e depois) a camera fica no portico', () => {
    expect(chooseTvShot(1, 10, L).finish).toBe(true);
    expect(chooseTvShot(1, L - 20, L).finish).toBe(true);
    expect(chooseTvShot(1, TV.finishDistance + 5, L).finish).toBe(false);
    expect(chooseTvShot(1, L - TV.finishDistance - 5, L).finish).toBe(false);
  });

  it('longe da linha troca de tomada a cada cutSeconds, alternando o lado, e a tomada e estavel entre cortes', () => {
    const a = chooseTvShot(0.5, 600, L);
    const same = chooseTvShot(TV.cutSeconds - 0.1, 600, L);
    const b = chooseTvShot(TV.cutSeconds + 0.1, 600, L);
    const c = chooseTvShot(2 * TV.cutSeconds + 0.1, 600, L);
    expect(same.key).toBe(a.key);
    expect(b.key).not.toBe(a.key);
    expect(b.side).toBe(-a.side);
    expect(c.side).toBe(a.side);
    expect(new Set([a.shot, b.shot, c.shot]).size).toBe(Math.min(3, TV.shots.length));
    for (const t of [a, b, c]) expect(t.shot).toBeLessThan(TV.shots.length);
  });
});

describe('TV: tunel', () => {
  const L = 1232;
  const tunnel = { start: 995, end: 1115 };

  it('dentro do tunel (e perto dele) a camera segue o kart por tras em vez de ficar ao lado', () => {
    for (const s of [1000, 1050, 1110, tunnel.start - 5, tunnel.end + 5]) {
      const pick = chooseTvShot(1, s, L, tunnel);
      expect(pick.follow, `s=${s}`).toBe(true);
      expect(pick.finish).toBe(false);
    }
  });

  it('tomada lateral cujo ponto cairia dentro do tunel tambem vira "seguir"', () => {
    const shot0 = TV.shots[0];
    const s = tunnel.start - shot0.ahead - 2; // o kart ainda esta fora, mas a tomada ficaria dentro do tunel
    expect(chooseTvShot(0.5, s, L, tunnel).follow).toBe(true);
  });

  it('longe do tunel continua nas tomadas laterais; sem tunel nunca segue', () => {
    expect(chooseTvShot(1, 600, L, tunnel).follow).toBe(false);
    expect(chooseTvShot(1, 1050, L, null).follow).toBe(false);
  });
});
